import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { categoryForItem, matchCatalog, scoreCatalog, tierFromId, zoneKind } from "./public/domain.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3000);
const SOURCES = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master";
const PRICE_BASE = "https://west.albion-online-data.com/api/v2/stats/prices";
const PRICE_LOCATIONS = [
  ["Bridgewatch", "Bridgewatch"], ["Martlock", "Martlock"], ["Thetford", "Thetford"],
  ["Fort Sterling", "Fort Sterling"], ["Lymhurst", "Lymhurst"], ["Caerleon", "Caerleon"],
  ["Brecilien", "Brecilien"], ["Mercado Negro", "Black Market"],
  ["Arthur's Rest", "Arthurs Rest Smugglers Network"],
  ["Merlyn's Rest", "Merlyns Rest Smugglers Network"],
  ["Morgana's Rest", "Morganas Rest Smugglers Network"]
];
const ENCHANT_LABELS = { 1: "Runas", 2: "Almas", 3: "Reliquias", 4: "Material de encantamiento nivel 4" };
let sourcePromise;
let sourceData;
let sourceLoadedAt = 0;
let worldPromise;
let worldData;
let worldLoadedAt = 0;
const priceCache = new Map();
const priceRequests = [];

async function getJson(url, timeout = 35000) {
  const response = await fetch(url, { headers: { "User-Agent": "DRAXEN-MARKET/0.1 (Albion West market helper)" }, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) {
    const error = new Error(`La fuente respondió HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function collectItemDefinitions(items, map) {
  for (const [type, value] of Object.entries(items || {})) {
    if (type.startsWith("@") || type === "shopcategories") continue;
    for (const entry of asArray(value)) {
      if (entry && !Array.isArray(entry) && entry["@uniquename"] && !map.has(entry["@uniquename"])) {
        map.set(entry["@uniquename"], entry);
      }
    }
  }
}

function categoryMetadata(meta) {
  return {
    shopcategory: meta?.["@shopcategory"],
    subcategory1: meta?.["@shopsubcategory1"],
    subcategory2: meta?.["@shopsubcategory2"],
    craftingcategory: meta?.["@craftingcategory"]
  };
}

function createRecord(formatted, definitions) {
  const id = formatted.UniqueName;
  if (!id || !/^T[2-8]_[A-Z0-9_]+$/.test(id)) return null;
  const meta = definitions.get(id) || {};
  if (meta["@showinmarketplace"] === "false") return null;
  const name = formatted.LocalizedNames?.["ES-ES"] || formatted.LocalizedNames?.["ES-MX"] || formatted.LocalizedNames?.["EN-US"] || id;
  const nameEn = formatted.LocalizedNames?.["EN-US"] || id;
  const category = categoryForItem(id, categoryMetadata(meta));
  const description = formatted.LocalizedDescriptions?.["ES-ES"] || "";
  const levels = asArray(meta.enchantments?.enchantment).map((e) => Number(e["@enchantmentlevel"])).filter((n) => n >= 1 && n <= 4).sort();
  return {
    id, name, nameEn, tier: tierFromId(id), category,
    family: id.replace(/^T\d+_/, ""),
    image: `https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png`,
    maxQuality: Number(meta["@maxqualitylevel"] || 5),
    enchantLevels: levels,
    searchAliases: [category, description, id.replaceAll("_", " "),
      category === "Armaduras" ? "armadura armaduras" : "",
      category === "Armaduras" && id.includes("_LEATHER_") ? "cuero" : "",
      category === "Armaduras" && id.includes("_PLATE_") ? "placas" : "",
      category === "Armaduras" && id.includes("_CLOTH_") ? "tela" : "",
      category === "Monturas" ? "montura monturas" : "",
      category === "Comida" ? "comida alimento" : "",
      category === "Pociones" ? "pocion pociones" : ""
    ].filter(Boolean).join(" ")
  };
}

async function getSourceData(force = false) {
  if (!force && sourceData && Date.now() - sourceLoadedAt < 6 * 60 * 60 * 1000) return sourceData;
  if (!force && sourcePromise) return sourcePromise;
  sourcePromise = (async () => {
    const [formatted, raw] = await Promise.all([
      getJson(`${SOURCES}/formatted/items.json`),
      getJson(`${SOURCES}/items.json`)
    ]);
    const definitions = new Map();
    collectItemDefinitions(raw.items, definitions);
    const recordMap = new Map();
    for (const item of formatted) {
      const record = createRecord(item, definitions);
      if (record && !recordMap.has(record.id)) recordMap.set(record.id, record);
    }
    const records = [...recordMap.values()];
    const byId = new Map(records.map((item) => [item.id, item]));
    sourceData = { records, byId, definitions, loadedAt: new Date().toISOString() };
    sourceLoadedAt = Date.now();
    return sourceData;
  })().catch((error) => {
    sourcePromise = null;
    throw error;
  });
  return sourcePromise;
}

const MARKET_CATEGORIES = ["Armas", "Armaduras", "Monturas", "Comida", "Pociones", "Recursos", "Materiales", "Herramientas", "Bolsas", "Capas", "Accesorios", "Otros objetos"];

async function getWorldData(force = false) {
  if (!force && worldData && Date.now() - worldLoadedAt < 12 * 60 * 60 * 1000) return worldData;
  if (!force && worldPromise) return worldPromise;
  worldPromise = (async () => {
    const dump = await getJson(`${SOURCES}/cluster/world.json`);
    const rawNodes = asArray(dump?.world?.clusters?.cluster);
    const include = (type = "") => /^(OPENPVP_|SAFEAREA|PLAYERCITY_|PASSAGE_|TUNNEL_|STARTAREA|STARTINGCITY)/i.test(type) && !/DUNGEON|ARENA|DEBUG|ISLAND|TUTORIAL/i.test(type);
    const clusters = rawNodes.filter((c) => c?.["@enabled"] !== "false" && include(c?.["@type"] || ""));
    const exitOwner = new Map();
    for (const c of rawNodes) {
      for (const ex of asArray(c.exits?.exit)) if (ex?.["@id"]) exitOwner.set(ex["@id"], c);
    }
    const nodeIds = new Set(clusters.map((c) => c["@id"]));
    const nodes = clusters.map((c) => {
      const origin = String(c["@origin"] || "0 0").split(/\s+/).map(Number);
      const size = String(c["@size"] || "0 0").split(/\s+/).map(Number);
      return {
        id: c["@id"], name: c["@displayname"] || c["@id"], type: c["@type"], zone: zoneKind(c["@type"]),
        w: c["@worldmapposition"] ? String(c["@worldmapposition"]).split(/\s+/).map(Number) : null,
        x: (origin[0] || 0) + (size[0] || 0) / 2,
        y: (origin[1] || 0) + (size[1] || 0) / 2
      };
    });
    const coord = new Map(nodes.map((n) => [n.id, n]));
    const edgeKeys = new Set();
    const edges = [];
    for (const c of clusters) {
      for (const ex of asArray(c.exits?.exit)) {
        if (ex?.["@targettype"] !== "Cluster") continue;
        const other = exitOwner.get(String(ex["@targetid"] || "").split("@")[0]);
        if (!other || !nodeIds.has(other["@id"]) || other["@id"] === c["@id"]) continue;
        const [from, to] = [c["@id"], other["@id"]].sort();
        const key = `${from}|${to}`;
        if (edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        const a = coord.get(from), b = coord.get(to);
        const distance = a.w && b.w ? Math.hypot(a.w[0] - b.w[0], a.w[1] - b.w[1]) : 50;
        edges.push({ from, to, distance: Math.max(1, distance) });
      }
    }
    worldData = { nodes, edges, loadedAt: new Date().toISOString(), source: `${SOURCES}/cluster/world.json` };
    worldLoadedAt = Date.now();
    return worldData;
  })().catch((error) => { worldPromise = null; throw error; });
  return worldPromise;
}

function getCraftingResources(requirements) {
  return asArray(requirements?.craftresource).map((r) => ({ id: r["@uniquename"], count: Number(r["@count"] || 0), enchantLevel: Number(r["@enchantmentlevel"] || 0) })).filter((r) => r.id && r.count > 0);
}
function makeRecipe(item, definitions, enchantLevel = 0) {
  const meta = definitions.get(item.id);
  if (!meta) return null;
  const baseReq = enchantLevel ? asArray(meta.enchantments?.enchantment).find((e) => Number(e["@enchantmentlevel"]) === enchantLevel)?.craftingrequirements : meta.craftingrequirements;
  if (!baseReq) return null;
  const yieldCount = Math.max(1, Number(baseReq["@amountcrafted"] || 1));
  const materials = getCraftingResources(baseReq);
  let upgrade = null;
  if (enchantLevel) {
    const enchant = asArray(meta.enchantments?.enchantment).find((e) => Number(e["@enchantmentlevel"]) === enchantLevel);
    const resources = asArray(enchant?.upgraderequirements?.upgraderesource).map((r) => ({ id: r["@uniquename"], count: Number(r["@count"] || 0) })).filter((r) => r.id && r.count > 0);
    if (resources.length) upgrade = { materials: resources, materialLabel: ENCHANT_LABELS[enchantLevel] || "Material de mejora" };
  }
  return { materials, yieldCount, focus: Number(baseReq["@craftingfocus"] || 0), time: Number(baseReq["@time"] || 0), silver: Number(baseReq["@silver"] || 0), upgrade };
}

const allowedMime = new Map([[".html", "text/html; charset=utf-8"], [".css", "text/css; charset=utf-8"], [".js", "text/javascript; charset=utf-8"], [".json", "application/json; charset=utf-8"], [".svg", "image/svg+xml"]]);
function respond(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(type.startsWith("application/json") ? JSON.stringify(body) : body);
}
function rateAllows() {
  const now = Date.now();
  while (priceRequests.length && now - priceRequests[0] > 5 * 60 * 1000) priceRequests.shift();
  const inMinute = priceRequests.filter((t) => now - t <= 60 * 1000).length;
  if (inMinute >= 175 || priceRequests.length >= 295) return false;
  priceRequests.push(now);
  return true;
}

async function handleApi(req, res, url) {
  if (url.pathname === "/api/health") return respond(res, 200, { ok: true, service: "draxen-market", server: "West" });
  if (url.pathname === "/api/catalog") {
    const data = await getSourceData(url.searchParams.get("refresh") === "1");
    const query = url.searchParams.get("q") || "";
    const category = url.searchParams.get("category") || "";
    const family = url.searchParams.get("family") || "";
    if (category && !MARKET_CATEGORIES.includes(category)) return respond(res, 400, { error: "Categoría no reconocida." });
    const page = Math.max(0, Math.min(10000, Number(url.searchParams.get("page") || 0)));
    const limit = Math.max(1, Math.min(60, Number(url.searchParams.get("limit") || 48)));
    let results = data.records.filter((item) => (!family || item.family === family) && (!category || item.category === category) && matchCatalog(item, query));
    results.sort((a, b) => scoreCatalog(b, query) - scoreCatalog(a, query) || a.name.localeCompare(b.name, "es"));
    const total = results.length;
    results = results.slice(page * limit, (page + 1) * limit);
    return respond(res, 200, { results, total, page, limit, hasMore: (page + 1) * limit < total, source: `${SOURCES}/formatted/items.json`, loadedAt: data.loadedAt, categories: MARKET_CATEGORIES });
  }
  if (url.pathname === "/api/catalog/recipe") {
    const id = url.searchParams.get("id") || "";
    const data = await getSourceData();
    const item = data.byId.get(id);
    if (!item) return respond(res, 404, { error: "El objeto no está disponible en el catálogo cargado." });
    const level = Number(url.searchParams.get("level") || 0);
    if (level && !item.enchantLevels.includes(level)) return respond(res, 400, { error: "Ese nivel de encantamiento no aparece en la receta del objeto." });
    const recipe = makeRecipe(item, data.definitions, level);
    return respond(res, 200, { item, level, recipe, materials: (recipe?.materials || []).map((m) => ({ ...m, item: data.byId.get(m.id) || null })), source: `${SOURCES}/items.json`, loadedAt: data.loadedAt });
  }
  if (url.pathname === "/api/prices") {
    const ids = [...new Set((url.searchParams.get("ids") || "").split(",").map((v) => v.trim()).filter(Boolean))];
    const quality = Number(url.searchParams.get("quality") || 1);
    if (!ids.length || ids.length > 18 || ids.some((id) => !/^T[2-8]_[A-Z0-9_]+(?:@[1-4])?$/.test(id))) return respond(res, 400, { error: "Selecciona uno o más IDs válidos del catálogo (máximo 18 por consulta)." });
    if (quality < 1 || quality > 5 || !Number.isInteger(quality)) return respond(res, 400, { error: "La calidad debe ser un valor entre 1 y 5." });
    const data = await getSourceData();
    for (const id of ids) {
      const baseId = id.replace(/@[1-4]$/, "");
      const item = data.byId.get(baseId);
      const level = Number(id.match(/@(\d)$/)?.[1] || 0);
      if (!item || (level && !item.enchantLevels.includes(level))) return respond(res, 400, { error: `El ID ${id} no está confirmado en los datos de objetos/encantamientos.` });
    }
    const cacheKey = `${ids.sort().join(",")}|${quality}`;
    const cached = priceCache.get(cacheKey);
    if (cached && Date.now() - cached.time < 30000) return respond(res, 200, { ...cached.body, cached: true });
    if (!rateAllows()) return respond(res, 429, { error: "Límite local de consultas alcanzado para proteger las cuotas del API. Espera un momento." });
    const idPath = ids.map(encodeURIComponent).join(",");
    const locations = PRICE_LOCATIONS.map((x) => x[1]).join(",");
    const endpoint = `${PRICE_BASE}/${idPath}.json?locations=${encodeURIComponent(locations)}&qualities=${quality}`;
    if (endpoint.length > 4096) return respond(res, 414, { error: "La solicitud supera la longitud máxima admitida." });
    let rows;
    try { rows = await getJson(endpoint, 18000); }
    catch (e) { return respond(res, e.status === 429 ? 429 : 502, { error: `No se pudieron obtener precios de Albion West: ${e.message}` }); }
    if (!Array.isArray(rows)) return respond(res, 502, { error: "La fuente de precios devolvió un formato no esperado." });
    const allowedLocations = new Set(PRICE_LOCATIONS.map(([, api]) => api));
    rows = rows.filter((row) => allowedLocations.has(row.city));
    let history = [];
    if (ids.length === 1 && rateAllows()) {
      try { history = await getJson(endpoint.replace("/prices/", "/history/") + "&time-scale=24", 12000); } catch { history = []; }
    }
    const body = { rows, history: Array.isArray(history) ? history : [], locations: PRICE_LOCATIONS.map(([label, api]) => ({ label, api, blackMarket: api === "Black Market" })), server: "West", source: endpoint, fetchedAt: new Date().toISOString(), cached: false };
    priceCache.set(cacheKey, { time: Date.now(), body });
    while (priceCache.size > 40) priceCache.delete(priceCache.keys().next().value);
    return respond(res, 200, body);
  }
  if (url.pathname === "/api/feed") {
    const type = url.searchParams.get("type") === "battles" ? "battles" : "events";
    const hit = priceCache.get(`feed:${type}`);
    if (hit && Date.now() - hit.time < 60000) return respond(res, 200, hit.body);
    const query = type === "battles" ? "battles?limit=30&sort=recent" : "events?limit=51";
    try {
      const base = "https://gameinfo.albiononline.com/api/gameinfo/";
      let rows;
      if (type === "battles") rows = await getJson(base + query, 20000);
      else {
        const pages = await Promise.allSettled([0, 51, 102, 153, 204, 255].map((offset) => getJson(`${base}${query}&offset=${offset}`, 20000)));
        const ok = pages.filter((p) => p.status === "fulfilled" && Array.isArray(p.value));
        if (!ok.length) throw new Error("sin respuesta");
        rows = [...new Map(ok.flatMap((p) => p.value).map((r) => [r.EventId, r])).values()];
      }
      const body = { rows: Array.isArray(rows) ? rows : [], fetchedAt: new Date().toISOString() };
      priceCache.set(`feed:${type}`, { time: Date.now(), body });
      return respond(res, 200, body);
    } catch (e) {
      if (hit) return respond(res, 200, hit.body);
      return respond(res, 502, { error: `La API de Albion no respondió: ${e.message}` });
    }
  }
  if (url.pathname === "/api/world") {
    const data = await getWorldData(url.searchParams.get("refresh") === "1");
    return respond(res, 200, data);
  }
  return respond(res, 404, { error: "Ruta API no encontrada." });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") return respond(res, 405, { error: "Método no permitido." });
    const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const file = path.resolve(PUBLIC, relative);
    if (!file.startsWith(`${PUBLIC}${path.sep}`) && file !== path.join(PUBLIC, "index.html")) return respond(res, 403, { error: "Ruta no permitida." });
    let bytes;
    try { bytes = await readFile(file); }
    catch { bytes = await readFile(path.join(PUBLIC, "index.html")); }
    const ext = path.extname(file) || ".html";
    res.writeHead(200, { "Content-Type": allowedMime.get(ext) || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600", "X-Content-Type-Options": "nosniff" });
    res.end(req.method === "HEAD" ? undefined : bytes);
  } catch (error) {
    console.error("Request error:", error);
    if (!res.headersSent) respond(res, 502, { error: error?.message || "Error al procesar la solicitud." });
    else res.end();
  }
});

server.listen(PORT, "0.0.0.0", () => console.log(`DRAXEN MARKET escuchando en 0.0.0.0:${PORT}`));
