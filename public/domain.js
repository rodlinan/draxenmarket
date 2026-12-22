export function normalizeText(value = "") {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").replace(/[^\p{L}\p{N}@.]+/gu, " ").trim();
}

const STOP_WORDS = new Set(["de", "del", "la", "el", "los", "las", "un", "una", "para", "por", "con"]);
const CATEGORY_INTENTS = new Map([["armadura", "Armaduras"], ["armaduras", "Armaduras"]]);

function searchTokens(query) {
  return normalizeText(query).split(/\s+/).filter((token) => token && !STOP_WORDS.has(token));
}

export function matchCatalog(item, query) {
  const tokens = searchTokens(query);
  if (!tokens.length) return true;
  const intents = tokens.map((token) => CATEGORY_INTENTS.get(token)).filter(Boolean);
  if (intents.length && !intents.includes(item.category)) return false;
  const terms = tokens.filter((token) => !CATEGORY_INTENTS.has(token));
  if (!terms.length) return true;
  const words = normalizeText([item.name, item.nameEn, item.id, item.searchAliases].join(" ")).split(/[^\p{L}\p{N}]+/u);
  return terms.every((token) => words.some((word) => word.startsWith(token)));
}

export function scoreCatalog(item, query) {
  const q = normalizeText(query);
  const name = normalizeText(item.name);
  const text = normalizeText([item.name, item.nameEn, item.id, item.searchAliases].join(" "));
  if (!q) return 0;
  const tokens = searchTokens(query);
  const intents = tokens.map((token) => CATEGORY_INTENTS.get(token)).filter(Boolean);
  const terms = tokens.filter((token) => !CATEGORY_INTENTS.has(token));
  if (intents.length) {
    const nameWords = name.split(/[^\p{L}\p{N}]+/u);
    const positions = terms.map((token) => nameWords.findIndex((word) => word.startsWith(token)));
    const matched = positions.filter((position) => position >= 0);
    const first = matched.length ? Math.min(...matched) : nameWords.length;
    const normalizedQuery = normalizeText(query).split(/\s+/);
    const hasDeBeforeTerm = normalizedQuery.some((word, index) => word === "de" && normalizedQuery[index + 1] && terms.includes(normalizedQuery[index + 1]));
    const followsDe = hasDeBeforeTerm && positions.some((position) => position > 0 && nameWords[position - 1] === "de");
    return 200 + matched.length * 10 - first + (followsDe ? 30 : 0);
  }
  if (name === q) return 100;
  if (name.startsWith(q)) return 80;
  if (name.includes(q)) return 60;
  const nameWords = name.split(/[^\p{L}\p{N}]+/u);
  const allWords = text.split(/[^\p{L}\p{N}]+/u);
  return tokens.filter((token) => nameWords.some((word) => word.startsWith(token))).length * 10
    + tokens.filter((token) => allWords.some((word) => word.startsWith(token))).length;
}

export function categoryForItem(itemId = "", meta = {}) {
  const id = String(itemId).toUpperCase();
  const shop = String(meta.shopcategory || "").toLowerCase();
  const sub = String(meta.subcategory1 || "").toLowerCase();
  const crafting = String(meta.craftingcategory || "").toLowerCase();
  if (shop === "weapons" || /(^|_)(1H|2H|MAIN|OFF)_/.test(id)) return "Armas";
  if (shop === "armors" || /_ARMOR_|_HEAD_|_SHOES_|_OFF_/.test(id)) return "Armaduras";
  if (shop === "mounts" || /_MOUNT_/.test(id)) return "Monturas";
  if (shop === "consumables" && (sub.includes("potion") || crafting.includes("potion") || id.includes("POTION"))) return "Pociones";
  if (shop === "consumables" && (sub.includes("food") || sub.includes("meal") || crafting.includes("food") || id.includes("MEAL"))) return "Comida";
  if (shop === "resources" || /_(ROCK|WOOD|ORE|HIDE|FIBER|FARM)_/.test(id)) return "Recursos";
  if (["bags", "capes", "tools", "accessories"].includes(shop)) return ({ bags: "Bolsas", capes: "Capas", tools: "Herramientas", accessories: "Accesorios" })[shop];
  if (shop === "consumables" && sub.includes("potion")) return "Pociones";
  if (/_(PLANKS|METALBAR|LEATHER|CLOTH|STONEBLOCK|RUNE|SOUL|RELIC)(_|$)/.test(id) || crafting.includes("refining")) return "Materiales";
  if (shop === "consumables" && /(_MEAL_|_FOOD_|_COOK)/.test(id)) return "Comida";
  if (/(_BAG$)/.test(id)) return "Bolsas";
  if (/(_CAPE$)/.test(id)) return "Capas";
  if (/(RING|NECKLACE|ARTIFACT)/.test(id)) return "Accesorios";
  return "Otros objetos comerciables";
}

export function tierFromId(id = "") {
  const m = String(id).match(/^T(\d+)_/i);
  return m ? Number(m[1]) : null;
}

export function zoneKind(type = "") {
  const t = String(type).toUpperCase();
  if (t.startsWith("PLAYERCITY_")) return "city";
  if (t.includes("SAFEAREA") || t === "STARTAREA" || t === "STARTINGCITY") return "blue";
  if (t.includes("YELLOW")) return "yellow";
  if (t.includes("RED")) return "red";
  if (t.includes("BLACK") || t.startsWith("OPENPVP_")) return "black";
  return "unknown";
}

export function zoneLabel(kind) {
  return ({ blue: "Azul", yellow: "Amarilla", red: "Roja", black: "Negra", city: "Ciudad segura", unknown: "Sin clasificar" })[kind] || "Sin clasificar";
}

export function isStale(dateValue, now = Date.now()) {
  if (!dateValue || String(dateValue).startsWith("0001-01-01")) return false;
  const date = new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(dateValue) ? dateValue : `${dateValue}Z`).getTime();
  return Number.isFinite(date) && now - date > 24 * 60 * 60 * 1000;
}

export function dijkstra(nodes, edges, start, end, mode = "shortest") {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  if (!nodeMap.has(start) || !nodeMap.has(end)) return null;
  const adjacency = new Map(nodes.map((n) => [n.id, []]));
  for (const edge of edges) {
    if (!adjacency.has(edge.from) || !adjacency.has(edge.to)) continue;
    const distance = Math.max(1, Number(edge.distance) || 1);
    adjacency.get(edge.from).push({ id: edge.to, distance });
    adjacency.get(edge.to).push({ id: edge.from, distance });
  }
  const distances = new Map([[start, 0]]);
  const previous = new Map();
  const remaining = new Set(nodeMap.keys());
  while (remaining.size) {
    let current = null;
    let best = Infinity;
    for (const id of remaining) {
      const d = distances.get(id) ?? Infinity;
      if (d < best) { best = d; current = id; }
    }
    if (current === null || best === Infinity) break;
    if (current === end) break;
    remaining.delete(current);
    const currentNode = nodeMap.get(current);
    for (const edge of adjacency.get(current) || []) {
      if (!remaining.has(edge.id)) continue;
      const kind = nodeMap.get(edge.id)?.zone || "unknown";
      const risk = mode === "safe" ? ({ blue: 1, city: 1, yellow: 1.35, unknown: 5, red: 18, black: 35 })[kind] : 1;
      const next = best + edge.distance * risk;
      if (next < (distances.get(edge.id) ?? Infinity)) {
        distances.set(edge.id, next);
        previous.set(edge.id, current);
      }
    }
  }
  if (!distances.has(end)) return null;
  const path = [];
  let at = end;
  while (at) { path.unshift(nodeMap.get(at)); if (at === start) break; at = previous.get(at); }
  return { path, weightedDistance: distances.get(end), hasRed: path.some((n) => n.zone === "red"), hasBlack: path.some((n) => n.zone === "black") };
}
