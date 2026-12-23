import { dijkstra, isStale, normalizeText, scoreCatalog, zoneLabel } from "/domain.js";

const MODULES = [
  { id: "builds", title: "Builds", hint: "Equipos usados en kills reales" },
  { id: "guides", title: "Guías", hint: "Principiantes y videos" },
  { id: "kills", title: "Killboard", hint: "Ranking de kills por fama" },
  { id: "battles", title: "Batallas ZvZ", hint: "Jugadores, muertes y gremios" },
  { id: "market", title: "Mercado", hint: "Precios West por ciudad" },
  { id: "opportunities", title: "Oportunidades", hint: "Mejoras con recetas verificadas" },
  { id: "refining", title: "Refinamiento", hint: "Recetas y coste de insumos" },
  { id: "calculadoras", title: "Calculadoras", hint: "Armaduras, crafteo general, comidas y pociones" },
  { id: "crafting", title: "Crafteo", hint: "Materiales y precios actuales" },
  { id: "food", title: "Comida y pociones", hint: "Recetas del catálogo" },
  { id: "transport", title: "Transporte", hint: "Precios y peligro de ruta" },
  { id: "routes", title: "Rutas", hint: "Mapa real de conexiones" },
  { id: "ai", title: "DRAXEN AI", hint: "Consultas de precio de West" }
];
const MARKET_CATEGORIES = ["Armas", "Armaduras", "Monturas", "Comida", "Pociones", "Recursos", "Materiales", "Herramientas", "Bolsas", "Capas", "Accesorios", "Otros objetos comerciables"];
const QUALITY = [[1, "Normal"], [2, "Bueno"], [3, "Sobresaliente"], [4, "Excelente"], [5, "Obra maestra"]];
const PRICE_LOCATIONS = ["Bridgewatch", "Martlock", "Thetford", "Fort Sterling", "Lymhurst", "Caerleon", "Brecilien", "Mercado Negro", "Arthur's Rest", "Merlyn's Rest", "Morgana's Rest"];
const HOME_TEXT = "Las cotizaciones se consultan exclusivamente en Américas (West). La disponibilidad y antigüedad dependen de la última actualización de la fuente.";
const state = {
  route: "home", fromWelcome: false,
  modules: {},
  world: null,
  routes: null,
  routeMode: "safe",
  routeZoom: 1,
  chatBusy: false
};
const welcome = document.querySelector("#welcome");
const app = document.querySelector("#app");
const pageBody = document.querySelector("#page-body");
const mainContent = document.querySelector("#main-content");
const nav = document.querySelector("#main-nav");
const titles = { kills: "Killboard", battles: "Batallas ZvZ", builds: "Builds", guides: "Guías", home: "Menú principal", market: "Mercado", opportunities: "Oportunidades", refining: "Refinamiento", crafting: "Crafteo", food: "Comida y pociones", calculadoras: "Calculadoras", transport: "Transporte", routes: "Rutas", ai: "DRAXEN AI" };

function esc(value = "") { return String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]); }
function fmt(value) { return new Intl.NumberFormat("es-419", { maximumFractionDigits: 0 }).format(value); }
function idImage(id, size = "") { return `https://render.albiononline.com/v1/item/${encodeURIComponent(id)}${size ? `?size=${size}` : ""}`; }
function getState(key) { if (!state.modules[key]) state.modules[key] = { query: "", category: "", page: 0, results: [], total: 0, selected: null, family: [], quality: 1, enchant: 0, tier: null, prices: null, recipe: null, detailLoading: false, detailError: "", premium: false, city: "Bridgewatch", origin: "Martlock", destination: "Caerleon", quantity: 1, focus: false, stationFee: 0, quote: null, recipesByLevel: {} }; return state.modules[key]; }

async function api(path) {
  const response = await fetch(path, { headers: { "Accept": "application/json" } });
  let body;
  try { body = await response.json(); } catch { body = {}; }
  if (!response.ok) throw new Error(body.error || `Error HTTP ${response.status}`);
  return body;
}
function toast(message) {
  const el = document.createElement("div"); el.className = "toast"; el.textContent = message;
  document.querySelector("#toast-region").append(el); setTimeout(() => el.remove(), 4200);
}
function renderNav() {
  nav.innerHTML = `<button type="button" class="nav-link ${state.route === "home" ? "active" : ""}" data-route="home"><span class="nav-index">00</span>Menú principal</button>` + MODULES.map((m, i) => `<button type="button" class="nav-link ${state.route === m.id ? "active" : ""}" data-route="${m.id}"><span class="nav-index">${String(i + 1).padStart(2, "0")}</span>${esc(m.title)}</button>`).join("");
}
function setWelcomeDone() {
  state.fromWelcome = true; welcome.hidden = true; app.hidden = false; renderPage("home");
}
function navigate(route, push = true) {
  if (!titles[route]) route = "home";
  state.route = route;
  if (push) history.pushState({ route }, "", `#/${route}`);
  renderPage(route);
  document.querySelector("#sidebar").classList.remove("open");
  document.querySelector("#menu-toggle").setAttribute("aria-expanded", "false");
  mainContent.focus({ preventScroll: true });
}
function setTitle(route) {
  document.querySelector("#page-title").textContent = titles[route] || titles.home;
  document.querySelector("#page-kicker").textContent = route === "home" ? "DRAXEN MARKET" : `ALBION ONLINE · WEST / ${String(titles[route]).toUpperCase()}`;
  document.querySelector("#back-button").hidden = route === "home";
  document.querySelector("#breadcrumb").innerHTML = route === "home" ? `<span class="current">Inicio</span>` : `<button type="button" data-route="home">Inicio</button><span class="crumb-sep">›</span><span class="current">${esc(titles[route])}</span>`;
}
function renderHome() {
  pageBody.innerHTML = `<div class="hero"><img src="/assets/draxen-guild-logo.png" alt=""><div><h3>DRAXEN MARKET</h3><p>${esc(HOME_TEXT)}</p><button type="button" class="button button-primary" data-route="market">IR AL MERCADO</button></div></div><section class="section-block"><div class="section-title"><h3>Elige una sección</h3><p>Acceso independiente a cada herramienta</p></div><div class="menu-grid">${MODULES.map((m, i) => `<button class="menu-card" type="button" data-route="${m.id}"><span class="menu-card-no">${String(i + 1).padStart(2, "0")}</span><span><h3>${esc(m.title)}</h3><p>${esc(m.hint)}</p></span><span class="menu-card-arrow" aria-hidden="true">›</span></button>`).join("")}</div></section>`;
}
function categoriesFor(route) {
  if (route === "market" || route === "crafting" || route === "transport") return MARKET_CATEGORIES;
  if (route === "food") return ["Comida", "Pociones"];
  if (route === "refining") return ["Recursos", "Materiales"];
  if (route === "opportunities") return ["Armas", "Armaduras", "Bolsas", "Capas", "Accesorios", "Herramientas"];
  return [];
}
function categoryButtons(route, s) {
  const cats = categoriesFor(route);
  if (!cats.length) return "";
  return `<div class="category-list" aria-label="Filtrar por categoría">${cats.map((cat) => `<button type="button" class="category-chip ${s.category === cat ? "selected" : ""}" data-action="category" data-module="${route}" data-category="${esc(s.category === cat ? "" : cat)}">${esc(cat)}</button>`).join("")}</div>`;
}
function searchSection(route, s) {
  const placeholder = route === "market" ? "Buscar objeto, por ejemplo: caballo o armadura de m" : route === "food" ? "Buscar comida o poción" : "Buscar por nombre o términos relacionados";
  return `<section class="section-block"><div class="section-title"><h3>Buscar en el catálogo</h3><p>Coincidencias mientras escribes</p></div><form class="search-row" data-search-form="${route}"><div class="field"><label class="sr-only" for="query-${route}">Buscar objetos</label><input class="input" id="query-${route}" name="q" autocomplete="off" value="${esc(s.query)}" placeholder="${esc(placeholder)}" aria-label="Buscar objetos en ${esc(titles[route])}"></div><button class="button button-primary" type="submit">BUSCAR</button></form>${categoryButtons(route, s)}<div class="result-meta"><span id="count-${route}">${s.total ? `${fmt(s.total)} resultados` : "Escribe para buscar en el catálogo"}</span><span>Catálogo ao-data · ES</span></div><div id="results-${route}" class="item-grid" aria-live="polite">${s.results.length ? itemCards(s.results, route) : `<div class="empty-state"><strong>Inicia una búsqueda</strong>Prueba “caballo”, “armadura de m” o filtra por categoría.</div>`}</div><div id="more-${route}" class="form-actions"></div></section>`;
}
function itemCards(items, route) {
  if (!items.length) return `<div class="empty-state"><strong>No encontramos coincidencias</strong>Prueba un término más corto, sinónimos como “armadura” o revisa otra categoría.</div>`;
  return items.map((item) => `<button class="item-card" type="button" data-action="select-item" data-module="${route}" data-id="${esc(item.id)}"><img class="item-image" src="${esc(item.image || idImage(item.id))}" alt="" loading="lazy" onerror="this.hidden=true"><span><span class="item-name">${esc(item.name)}</span><span class="item-tier">${item.tier ? `T${item.tier}` : "Objeto"} · ${esc(item.category || "")}</span></span></button>`).join("");
}
function renderModule(route) {
  pageBody.classList.remove("item-view");
  const s = getState(route);
  let notice = `<div class="notice"><strong>Servidor fijado: Américas (West).</strong><p>Los precios sin actualización visible no se tratan como precios actuales; valor 0 significa que no hay dato.</p></div>`;
  if (route === "opportunities") notice += `<div class="notice warning"><strong>Ganancia neta no disponible.</strong><p>Se muestran mejoras y materiales solo cuando la receta fuente los confirma. No se aplica ninguna tarifa sin verificación del juego.</p></div>`;
  if (["refining", "crafting", "food"].includes(route)) notice += `<div class="notice warning"><strong>Costos de insumos únicamente.</strong><p>Las recetas vienen del dump de objetos. Devoluciones, bonificaciones de ciudad, impuestos y foco efectivo no se inventan ni se incluyen en el costo final.</p></div>`;
  if (route === "transport") notice += `<div class="notice warning"><strong>Estimación bruta.</strong><p>Se pueden consultar precios de origen/destino. No se incluyen impuestos, costos de transporte ni un beneficio neto no verificable.</p></div>`;
  if (route === "ai") notice = `<div class="notice warning"><strong>Asistente de precios — no usa un LLM en esta versión.</strong><p>Busca objetos y consulta precios reales de West sin consumir una API de IA. No inventa datos ni responde sobre recetas fuera de la fuente.</p></div>`;
  pageBody.innerHTML = `${notice}${searchSection(route, s)}<section class="section-block" id="detail-${route}"></section>`;
  if (s.selected) renderSelected(route);
}
function renderPage(route) {
  pageBody.classList.remove("item-view");
  if (route === "calculadoras") { location.href = "/calculadoras.html"; return; }
  setTitle(route); renderNav();
  if (route === "home") renderHome();
  else if (route === "routes") renderRoutes();
  else if (route === "ai") renderAI();
  else if (route === "builds") renderBuilds();
  else if (route === "guides") renderGuides();
  else if (route === "kills" || route === "battles") renderFeed(route);
  else renderModule(route);
}

async function loadCatalog(route, page = 0, append = false) {
  const s = getState(route);
  const resultEl = document.querySelector(`#results-${route}`);
  const countEl = document.querySelector(`#count-${route}`);
  const moreEl = document.querySelector(`#more-${route}`);
  if (!resultEl) return;
  s.query = document.querySelector(`#query-${route}`)?.value ?? s.query;
  s.page = page;
  resultEl.innerHTML = `<div class="loading">Buscando en el catálogo oficial…</div>`;
  if (countEl) countEl.textContent = "Consultando catálogo";
  try {
    const params = new URLSearchParams({ q: s.query, page: String(page), limit: "48" });
    if (s.category) params.set("category", s.category);
    const result = await api(`/api/catalog?${params}`);
    s.results = append ? s.results.concat(result.results) : result.results;
    s.total = result.total;
    resultEl.innerHTML = itemCards(append ? result.results : s.results, route);
    if (countEl) countEl.textContent = `${fmt(result.total)} coincidencias · ${s.results.length} mostradas`;
    if (moreEl) moreEl.innerHTML = result.hasMore ? `<button class="button button-secondary button-small" type="button" data-action="load-more" data-module="${route}">CARGAR MÁS RESULTADOS</button>` : "";
  } catch (error) {
    resultEl.innerHTML = `<div class="empty-state"><strong>Catálogo no disponible</strong>${esc(error.message)}<br>Comprueba tu conexión e intenta BUSCAR otra vez.</div>`;
    if (countEl) countEl.textContent = "Sin conexión a la fuente";
    if (moreEl) moreEl.innerHTML = "";
  }
}
const searchTimers = new Map();
function scheduleSearch(route) {
  clearTimeout(searchTimers.get(route));
  searchTimers.set(route, setTimeout(() => loadCatalog(route, 0, false), 230));
}
async function familyFor(item) {
  const params = new URLSearchParams({ family: item.family || item.id.replace(/^T\d+_/, ""), limit: "60" });
  const result = await api(`/api/catalog?${params}`);
  return result.results;
}
async function selectItem(route, id) {
  const s = getState(route);
  const item = s.results.find((candidate) => candidate.id === id) || (s.family || []).find((candidate) => candidate.id === id);
  if (!item) { toast("No se pudo reconocer el objeto en los resultados actuales."); return; }
  s.selected = item; s.family = [item]; s.tier = item.tier; s.enchant = 0; s.prices = null; s.recipe = null; s.quote = null; s.recipesByLevel = {}; s.detailLoading = true; s.detailError = "";
  renderSelected(route);
  try {
    s.family = await familyFor(item);
  } catch { s.family = [item]; }
  s.selected = s.family.find((candidate) => candidate.tier === item.tier) || item;
  s.tier = s.selected.tier;
  s.detailLoading = false;
  renderSelected(route);
  if (route === "market") await consultMarket(route);
  else if (["crafting", "refining", "food"].includes(route)) await consultRecipe(route);
  else if (route === "opportunities") await consultOpportunities(route);
  else if (route === "transport") await consultTransport(route);
}
function selectedId(route) {
  const s = getState(route);
  if (!s.selected) return "";
  return s.selected.id + (s.enchant ? `@${s.enchant}` : "");
}
function selectControls(route, s, market = false) {
  const tiers = [...new Map((s.family || []).filter((x) => x.tier).map((x) => [x.tier, x])).values()].sort((a, b) => a.tier - b.tier);
  const levels = s.selected?.enchantLevels || [];
  const tierSelect = `<div class="field"><label for="tier-${route}">Tier</label><select class="select" id="tier-${route}" data-action="tier" data-module="${route}">${tiers.length ? tiers.map((i) => `<option value="${i.tier}" ${i.tier === s.tier ? "selected" : ""}>T${i.tier}</option>`).join("") : `<option value="${s.selected?.tier || ""}">T${s.selected?.tier || "—"}</option>`}</select></div>`;
  const enchSelect = `<div class="field"><label for="ench-${route}">Encantamiento</label><select class="select" id="ench-${route}" data-action="enchant" data-module="${route}"><option value="0" ${s.enchant === 0 ? "selected" : ""}>.0 · Normal</option>${levels.map((level) => `<option value="${level}" ${s.enchant === level ? "selected" : ""}>.${level}</option>`).join("")}</select></div>`;
  const qualitySelect = market ? `<div class="field"><label for="quality-${route}">Calidad</label><select class="select" id="quality-${route}" data-action="quality" data-module="${route}">${QUALITY.slice(0, s.selected?.maxQuality || 5).map(([n, label]) => `<option value="${n}" ${s.quality === n ? "selected" : ""}>${label}</option>`).join("")}</select></div>` : "";
  return tierSelect + enchSelect + qualitySelect;
}
function renderSelected(route) {
  const s = getState(route); const root = document.querySelector(`#detail-${route}`); if (!root || !s.selected) return;
  if (route === "market") return renderMarketDetail(route);
  if (route === "opportunities") return renderOpportunityDetail(route);
  if (["crafting", "refining", "food"].includes(route)) return renderRecipeDetail(route);
  if (route === "transport") return renderTransportDetail(route);
}
function itemHeader(item) { return `<div class="product-header"><img class="item-image" src="${esc(item.image || idImage(item.id))}" alt="${esc(item.name)}" onerror="this.hidden=true"><div><h3>${esc(item.name)}</h3><p>${esc(item.id)} · ${item.tier ? `Tier ${item.tier}` : "Tier no indicado"}</p></div></div>`; }
function renderMarketDetail(route) {
  const s = getState(route); const root = document.querySelector(`#detail-${route}`); if (!root) return;
  pageBody.classList.add("item-view");
  const item = s.selected, id = selectedId(route);
  const tiers = [...new Set((s.family || []).map((x) => x.tier).filter(Boolean))].sort((a, b) => a - b);
  const chip = (action, value, on, label) => `<button type="button" class="chip${on ? " on" : ""}" data-action="${action}" data-value="${value}">${label}</button>`;
  root.innerHTML = `<button type="button" class="chip" data-action="item-back">‹ Buscar otro objeto</button>
  <div class="item-screen"><div class="item-card-big"><img src="${esc(idImage(id))}" alt="${esc(item.name)}" onerror="this.hidden=true">
  <h3>${esc(item.name)} <b>T${item.tier}.${s.enchant}</b></h3>
  <div class="chips">${tiers.map((t) => chip("tier-chip", t, t === item.tier, `T${t}`)).join("")}</div>
  <details class="ench"><summary>Encantamiento .${s.enchant}</summary><div class="chips">${[0, ...(item.enchantLevels || [])].map((l) => chip("ench-chip", l, l === s.enchant, `.${l}`)).join("")}</div></details>
  <label>Calidad <select class="select" data-action="quality" data-module="${route}">${QUALITY.slice(0, item.maxQuality || 5).map(([n, l]) => `<option value="${n}" ${s.quality === n ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
  <div class="price-board"><h2>PRECIOS</h2><div id="price-result-${route}">${s.prices ? priceTable(s.prices) : `<div class="loading">Cargando precios…</div>`}</div>
  <button type="button" class="button button-primary" data-action="market-price" data-module="${route}">Actualizar ahora</button></div></div><img class="corner-logo" src="/assets/draxen-guild-logo.png" alt="Draxen">`;
}
async function fetchPrices(ids, quality = 1) {
  const distinct = [...new Set(ids)].filter(Boolean);
  const chunks = [];
  for (let i = 0; i < distinct.length; i += 18) chunks.push(distinct.slice(i, i + 18));
  const bodies = await Promise.all(chunks.map((chunk) => api(`/api/prices?${new URLSearchParams({ ids: chunk.join(","), quality: String(quality) })}`)));
  return { rows: bodies.flatMap((b) => b.rows || []), locations: bodies[0]?.locations || [], history: bodies.flatMap((b) => b.history || []), fetchedAt: bodies.map((b) => b.fetchedAt).filter(Boolean).sort().at(-1), server: "West" };
}
function positive(value) { return Number(value) > 0 ? Number(value) : null; }
function priceTable(data) {
  const time = (d) => new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(d) ? d : `${d}Z`).getTime();
  const badge = (d) => { const h = (Date.now() - time(d)) / 3600000; const [c, l] = h < 1 ? ["fresh", "Reciente"] : h < 24 ? ["mid", "Hoy"] : ["old", "Antiguo"]; return `<small class="age-${c}">${l} · hace ${h < 1 ? Math.max(0, Math.floor(h * 60)) + " min" : esc(age(d))}</small>`; };
  const cell = (label, value, date, row) => {
    if (positive(value)) return `<div><em>${label}</em><strong>${fmt(value)}</strong>${badge(date)}</div>`;
    const past = (data.history || []).find((h) => h.location === row)?.data?.at(-1);
    return `<div><em>${label}</em>${past ? `<strong class="past">≈ ${fmt(past.avg_price)}</strong><small class="age-old">Promedio de ventas · ${esc(String(past.timestamp).slice(0, 10))}</small>` : `<span class="price-missing">Sin dato</span>`}</div>`;
  };
  const list = data.locations.map((loc) => {
    const r = data.rows.find((x) => x.city === loc.api) || {};
    return `<li><span class="city">${esc(loc.label)}</span>${loc.blackMarket ? `<div><em>Comprar</em><span class="price-missing">Solo venta</span></div>` : cell("Comprar", r.sell_price_min, r.sell_price_min_date, loc.api)}${cell("Vender ya", r.buy_price_max, r.buy_price_max_date, loc.api)}</li>`;
  }).join("");
  return `<ul class="city-list">${list}</ul><p class="inline-note">Albion Data Project (West), datos aportados por jugadores. Se consulta cada 3 min. Última consulta: ${esc(new Date(data.fetchedAt).toLocaleTimeString("es-419"))}</p>`;
}
function age(date) {
  if (!date || String(date).startsWith("0001-01-01")) return "sin fecha";
  const t = new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(date) ? date : `${date}Z`).getTime();
  if (!Number.isFinite(t)) return "fecha inválida";
  const hours = Math.max(0, Math.floor((Date.now() - t) / 3600000));
  return hours < 1 ? "< 1 h" : hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`;
}
async function consultMarket(route, silent = false) {
  const s = getState(route); if (!s.selected) return;
  const box = document.querySelector(`#price-result-${route}`); if (box && !silent) box.innerHTML = `<div class="loading">Consultando Albion Data Project · West…</div>`;
  try {
    const asked = selectedId(route) + s.quality;
    const data = await fetchPrices([selectedId(route)], s.quality);
    if (asked !== selectedId(route) + s.quality) return;
    s.prices = data;
    if (box) box.innerHTML = priceTable(data);
  } catch (error) {
    if (silent) return;
    s.prices = null;
    if (box) box.innerHTML = `<div class="notice error"><strong>No se pudieron cargar los precios.</strong><p>${esc(error.message)}</p></div>`;
  }
}
function moduleControls(route, s) {
  const cityOptions = PRICE_LOCATIONS.filter((c) => c !== "Mercado Negro").map((c) => `<option value="${esc(c)}" ${s.city === c ? "selected" : ""}>${esc(c)}</option>`).join("");
  const base = `<div class="field"><label for="qty-${route}">Cantidad</label><input class="input" id="qty-${route}" data-action="quantity" data-module="${route}" type="number" min="1" max="999999" value="${Math.max(1, Number(s.quantity) || 1)}"></div><div class="field"><label for="city-${route}">Ciudad de referencia</label><select class="select" id="city-${route}" data-action="city" data-module="${route}">${cityOptions}</select></div><label class="switch-row"><input type="checkbox" data-action="focus" data-module="${route}" ${s.focus ? "checked" : ""}><span>Usar foco <small class="muted-small">(no aplicado: retorno no verificado)</small></span></label>`;
  const station = route === "refining" ? `<div class="field"><label for="station-${route}">Tarifa de estación (plata, opcional)</label><input class="input" id="station-${route}" data-action="station-fee" data-module="${route}" type="number" min="0" step="1" value="${Math.max(0, Number(s.stationFee) || 0)}" placeholder="Vacío = excluida"></div>` : "";
  return `<div class="form-grid">${base}${station}</div>`;
}
function renderRecipeDetail(route) {
  const s = getState(route); const root = document.querySelector(`#detail-${route}`); if (!root || !s.selected) return;
  root.innerHTML = `<div class="product-panel"><div class="section-title">${itemHeader(s.selected)}<span class="tag">${esc(s.selected.category)}</span></div><div class="product-controls">${selectControls(route, s, false)}</div>${moduleControls(route, s)}<div class="form-actions"><button class="button button-primary" type="button" data-action="calc-recipe" data-module="${route}">CALCULAR INSUMOS</button><span class="inline-note">La cantidad usa el rendimiento indicado en receta.</span></div><div id="recipe-result-${route}">${s.detailLoading ? `<div class="loading">Cargando receta fuente…</div>` : s.recipe ? recipeSummary(s.recipe, s.quote, route, s) : `<div class="loading">Consulta la receta para ver materiales verificables.</div>`}</div></div>`;
}
function recipeSummary(data, quote, route, s) {
  if (!data.recipe) return `<div class="empty-state"><strong>Receta no disponible</strong>El dump de objetos no incluye una receta para este objeto y variante. No se estima coste.</div>`;
  const recipe = data.recipe;
  const batches = Math.ceil(Math.max(1, Number(s.quantity) || 1) / Math.max(1, recipe.yieldCount || 1));
  const materials = (data.materials || []).map((m) => {
    const amount = m.count * batches;
    const materialItem = m.item;
    const row = (quote?.rows || []).find((r) => r.item_id === m.id && r.city === cityApi(s.city));
    const unit = positive(row?.sell_price_min);
    return `<div class="recipe-line">${materialItem ? `<img class="item-image" src="${esc(materialItem.image)}" alt="" loading="lazy">` : `<span class="item-image" aria-hidden="true"></span>`}<span class="recipe-line-main"><strong>${esc(materialItem?.name || m.id)}</strong><small>${fmt(amount)} × ${unit ? `${fmt(unit)} plata/${fmt(1)}` : "sin precio en la ciudad elegida"}</small></span><span class="recipe-count">${unit ? `${fmt(amount * unit)} plata` : "—"}</span></div>`;
  }).join("");
  const subtotal = (data.materials || []).reduce((sum, m) => {
    const row = (quote?.rows || []).find((r) => r.item_id === m.id && r.city === cityApi(s.city));
    return sum + (positive(row?.sell_price_min) || 0) * m.count * batches;
  }, 0);
  const missing = (data.materials || []).some((m) => !positive((quote?.rows || []).find((r) => r.item_id === m.id && r.city === cityApi(s.city))?.sell_price_min));
  const fee = route === "refining" ? Math.max(0, Number(s.stationFee) || 0) : 0;
  const total = subtotal + fee;
  return `<div class="section-block"><h3>Receta del objeto</h3><p class="inline-note">Rendimiento documentado: ${fmt(recipe.yieldCount)} por elaboración · Cantidad elegida: ${fmt(s.quantity)} · Lotes necesarios: ${batches}. Requiere ${fmt(recipe.focus || 0)} de foco por lote en la fuente; no se convierte en devolución.</p><div class="recipe-list">${materials || `<div class="empty-state">La receta no enumera materiales.</div>`}</div><div class="summary-grid"><div class="metric"><span>Coste de insumos en ${esc(s.city)}</span><strong>${quote ? `${fmt(subtotal)} plata${missing ? "*" : ""}` : "Sin consultar"}</strong></div><div class="metric"><span>Tarifa manual de estación</span><strong>${route === "refining" && fee ? `${fmt(fee)} plata` : "No incluida"}</strong></div><div class="metric"><span>Subtotal disponible</span><strong>${quote ? `${fmt(total)} plata${missing ? "*" : ""}` : "Sin calcular"}</strong></div></div><p class="inline-note">${missing ? "* Hay insumos sin precio utilizable; el total es parcial y no se interpreta como total real." : ""} Este valor no incluye devolución de recursos, bonos de ciudad, impuestos ni ganancia neta. ${quote ? `Precios consultados en West · ${esc(quote.fetchedAt ? age(quote.fetchedAt) : "ahora")}.` : "Pulsa «Calcular insumos» para consultar precios."}</p></div>`;
}
function cityApi(city) { return city === "Mercado Negro" ? "Black Market" : city === "Arthur's Rest" ? "Arthurs Rest Smugglers Network" : city === "Merlyn's Rest" ? "Merlyns Rest Smugglers Network" : city === "Morgana's Rest" ? "Morganas Rest Smugglers Network" : city; }
async function getRecipe(id, level = 0) { return api(`/api/catalog/recipe?${new URLSearchParams({ id, level: String(level) })}`); }
async function consultRecipe(route) {
  const s = getState(route); if (!s.selected) return;
  s.detailLoading = true; renderRecipeDetail(route);
  try { s.recipe = await getRecipe(s.selected.id, s.enchant); s.quote = null; }
  catch (e) { s.recipe = null; s.detailError = e.message; }
  finally { s.detailLoading = false; renderRecipeDetail(route); }
}
async function calculateRecipe(route) {
  const s = getState(route); if (!s.selected) return;
  const target = document.querySelector(`#recipe-result-${route}`); if (target) target.innerHTML = `<div class="loading">Consultando receta y precios de insumos…</div>`;
  try {
    if (!s.recipe) s.recipe = await getRecipe(s.selected.id, s.enchant);
    const ids = [s.selected.id, ...(s.recipe.materials || []).map((m) => m.id)];
    s.quote = await fetchPrices(ids, 1);
    if (target) target.innerHTML = recipeSummary(s.recipe, s.quote, route, s);
  } catch (e) { if (target) target.innerHTML = `<div class="notice error"><strong>No se pudo completar el cálculo de insumos.</strong><p>${esc(e.message)}</p></div>`; }
}
function renderOpportunityDetail(route) {
  const s = getState(route); const root = document.querySelector(`#detail-${route}`); if (!root || !s.selected) return;
  const levels = (s.selected.enchantLevels || []).filter((n) => n >= 1 && n <= 3);
  root.innerHTML = `<div class="product-panel"><div class="section-title">${itemHeader(s.selected)}<span class="tag">Mejora desde .0</span></div><div class="product-controls">${selectControls(route, s, false)}<label class="switch-row"><input type="checkbox" data-action="premium" data-module="${route}" ${s.premium ? "checked" : ""}><span>Premium activado</span></label></div><div class="notice warning"><strong>Las tarifas aún no están verificadas.</strong><p>Las cantidades de materiales se leen de la receta de mejora. Premium cambia solo el estado del interruptor; no se calcula ganancia neta ni se aplica un porcentaje.</p></div><div class="form-actions"><button class="button button-primary" type="button" data-action="opportunities-calc" data-module="${route}">CONSULTAR MATERIALES Y PRECIOS</button></div><div id="opportunity-results">${s.detailLoading || !s.opportunitiesReady ? `<div class="loading">Leyendo mejoras del catálogo…</div>` : opportunityRows(s)}</div></div>`;
}
function opportunityRows(s) {
  const valid = (s.selected.enchantLevels || []).filter((n) => n >= 1 && n <= 3);
  if (!valid.length) return `<div class="empty-state"><strong>Este objeto no tiene mejoras verificadas</strong>No se encontraron niveles .1, .2 o .3 en su receta. No se ofrecen encantamientos que no estén en el catálogo.</div>`;
  return `<div class="section-block"><div class="price-table-wrap"><table><thead><tr><th>Mejora</th><th>Materiales de mejora</th><th>Comprar materiales en ${esc(s.city)}</th><th>Precio de venta en West</th></tr></thead><tbody>${valid.map((level) => {
    const r = s.recipesByLevel[level]; const materials = r?.recipe?.upgrade?.materials || [];
    const rows = s.quote?.rows || [];
    const base = rows.find((x) => x.item_id === `${s.selected.id}@${level}` && x.city === "Black Market");
    const best = rows.filter((x) => x.item_id === `${s.selected.id}@${level}` && Number(x.buy_price_max) > 0).sort((a, b) => b.buy_price_max - a.buy_price_max)[0];
    const materialCost = materials.reduce((sum, m) => { const p = rows.find((x) => x.item_id === m.id && x.city === cityApi(s.city)); return sum + m.count * (positive(p?.sell_price_min) || 0); }, 0);
    const missingCost = materials.some((m) => !positive(rows.find((x) => x.item_id === m.id && x.city === cityApi(s.city))?.sell_price_min));
    return `<tr><td>.0 → .${level}</td><td>${materials.length ? materials.map((m) => `${fmt(m.count)} ${esc(m.item?.name || m.id)}`).join("<br>") : "La receta no detalla material de mejora"}</td><td>${materials.length ? `${fmt(materialCost)} plata${missingCost ? " · parcial" : ""}` : "—"}</td><td>${best ? `${fmt(best.buy_price_max)} plata · ${esc(best.city)}${isStale(best.buy_price_max_date) ? " · antiguo" : ""}` : base?.buy_price_max ? `${fmt(base.buy_price_max)} plata · Mercado Negro` : "Sin dato"}</td></tr>`;
  }).join("")}</tbody></table></div><p class="inline-note">Los precios de salida son cotizaciones, no ganancias. No se descuentan tarifas ni se calcula neto. Las mejoras .4 no se ofrecen aquí.</p></div>`;
}
async function consultOpportunities(route) {
  const s = getState(route); if (!s.selected) return;
  const levels = (s.selected.enchantLevels || []).filter((n) => n >= 1 && n <= 3);
  s.detailLoading = true; s.opportunitiesReady = false; s.recipesByLevel = {}; renderOpportunityDetail(route);
  try {
    const responses = await Promise.all(levels.map(async (level) => [level, await getRecipe(s.selected.id, level)]));
    s.recipesByLevel = Object.fromEntries(responses);
    const ids = [s.selected.id, ...levels.map((level) => `${s.selected.id}@${level}`), ...responses.flatMap(([, r]) => r.recipe?.upgrade?.materials?.map((m) => m.id) || [])];
    s.quote = await fetchPrices(ids, 1);
  } catch (e) { s.detailError = e.message; s.recipesByLevel = Object.fromEntries(levels.map((level) => [level, null])); }
  s.detailLoading = false; s.opportunitiesReady = true; renderOpportunityDetail(route);
}
function renderTransportDetail(route) {
  const s = getState(route); const root = document.querySelector(`#detail-${route}`); if (!root || !s.selected) return;
  const locations = PRICE_LOCATIONS.map((c) => `<option value="${esc(c)}" ${s.origin === c ? "selected" : ""}>${esc(c)}</option>`).join("");
  const destinations = PRICE_LOCATIONS.map((c) => `<option value="${esc(c)}" ${s.destination === c ? "selected" : ""}>${esc(c)}</option>`).join("");
  root.innerHTML = `<div class="product-panel"><div class="section-title">${itemHeader(s.selected)}<span class="tag">West</span></div><div class="product-controls">${selectControls(route, s, false)}</div><div class="form-grid"><div class="field"><label for="trans-qty">Cantidad</label><input class="input" id="trans-qty" data-action="quantity" data-module="${route}" type="number" min="1" max="999999" value="${Math.max(1, Number(s.quantity) || 1)}"></div><div class="field"><label for="trans-origin">Origen</label><select class="select" id="trans-origin" data-action="origin" data-module="${route}">${locations}</select></div><div class="field"><label for="trans-destination">Destino</label><select class="select" id="trans-destination" data-action="destination" data-module="${route}">${destinations}</select></div></div><div class="form-actions"><button class="button button-primary" type="button" data-action="transport-calc" data-module="${route}">CONSULTAR OPERACIÓN</button></div><div id="transport-result">${s.quote ? transportSummary(s) : `<div class="loading">Consulta precios de origen y destino.</div>`}</div></div>`;
}
function transportSummary(s) {
  const rows = s.quote?.rows || [];
  const originRow = rows.find((r) => r.city === cityApi(s.origin));
  const destRow = rows.find((r) => r.city === cityApi(s.destination));
  const buy = positive(originRow?.sell_price_min); const sell = positive(destRow?.buy_price_max);
  const qty = Math.max(1, Number(s.quantity) || 1);
  let routeText = "No se pudo verificar la ruta en el mapa fuente.";
  const originMap = worldCityId(s.origin); const destMap = worldCityId(s.destination);
  if (originMap && destMap && state.world) {
    const path = dijkstra(state.world.nodes, state.world.edges, originMap, destMap, "shortest");
    if (path) routeText = `Ruta verificada: ${path.path.map((n) => esc(n.name)).join(" → ")}.`;
  }
  const risk = (state.routes?.safe || state.routes?.shortest);
  const danger = risk?.hasRed || risk?.hasBlack;
  return `<div class="section-block"><div class="summary-grid"><div class="metric"><span>Comprar ya · ${esc(s.origin)}</span><strong>${buy ? `${fmt(buy)} plata/u.` : "Sin dato"}</strong></div><div class="metric"><span>Vender ya · ${esc(s.destination)}</span><strong>${sell ? `${fmt(sell)} plata/u.` : "Sin dato"}</strong></div><div class="metric"><span>Cantidad</span><strong>${fmt(qty)}</strong></div></div>${buy && sell ? `<div class="summary-grid"><div class="metric"><span>Coste bruto de compra</span><strong>${fmt(buy * qty)} plata</strong></div><div class="metric"><span>Ingreso bruto posible</span><strong>${fmt(sell * qty)} plata</strong></div><div class="metric"><span>Diferencia antes de costes</span><strong>${fmt((sell - buy) * qty)} plata</strong></div></div>` : ""}<p class="inline-note">${routeText}</p>${danger ? `<div class="risk-alert">La alternativa de ruta calculada atraviesa zonas rojas o negras: revisa cada mapa antes de transportar.</div>` : `<div class="notice warning"><strong>No es una ganancia neta.</strong><p>No incluye impuestos ni costos de transporte, y el riesgo de ruta solo se muestra si el grafo conecta ambos destinos.</p></div>`}</div>`;
}
async function consultTransport(route) {
  const s = getState(route); if (!s.selected) return;
  const target = document.querySelector("#transport-result"); if (target) target.innerHTML = `<div class="loading">Consultando precios y mapa de West…</div>`;
  try {
    s.quote = await fetchPrices([selectedId(route)], 1);
    if (!state.world) state.world = await api("/api/world");
    const originId = worldCityId(s.origin), destId = worldCityId(s.destination);
    state.routes = originId && destId ? { shortest: dijkstra(state.world.nodes, state.world.edges, originId, destId, "shortest"), safe: dijkstra(state.world.nodes, state.world.edges, originId, destId, "safe") } : null;
    if (target) target.innerHTML = transportSummary(s);
  } catch (e) { if (target) target.innerHTML = `<div class="notice error"><strong>No se pudo consultar la operación.</strong><p>${esc(e.message)}</p></div>`; }
}
function cityMapName(city) { return city === "Mercado Negro" ? "Caerleon" : city; }
function worldCityId(city) { return state.world?.nodes.find((n) => normalizeText(n.name) === normalizeText(cityMapName(city)))?.id || null; }

function renderAI() {
  pageBody.innerHTML = `<div class="notice warning"><strong>Consultas de precio con datos verificables.</strong><p>Este chat resuelve búsquedas de objetos y compara cotizaciones de West. No usa IA generativa ni inventa respuestas; no se habilitó un servicio de IA facturable.</p></div><div class="chat-layout"><section class="chat-panel"><div class="chat-log" id="chat-log" aria-live="polite"><div class="chat-message assistant"><p>¿Qué objeto quieres consultar? Puedes escribir el nombre, por ejemplo “chaqueta de mercenario 4.2”.</p></div></div><form class="chat-form" id="chat-form"><label class="sr-only" for="chat-input">Escribe una consulta de precio</label><input class="input" id="chat-input" autocomplete="off" placeholder="Ej.: ¿Dónde vendo mejor la chaqueta de mercenario 4.2?"><button class="button button-primary" type="submit">CONSULTAR</button></form></section><aside class="panel chat-aside"><p class="chat-kicker">DRAXEN AI · PRECIOS WEST</p><h3>Consultas compatibles</h3><p class="inline-note">Identifica el objeto y su encantamiento, consulta cotizaciones por ciudad y muestra la hora de actualización. Si el nombre es ambiguo, te pedirá seleccionar el artículo correcto.</p><p class="inline-note">Los cálculos de impuestos, recetas y ganancias netas no están habilitados si faltan fórmulas verificadas.</p></aside></div>`;
}
function appendChat(role, html) { const log = document.querySelector("#chat-log"); if (!log) return; const node = document.createElement("div"); node.className = `chat-message ${role}`; node.innerHTML = html; log.append(node); log.scrollTop = log.scrollHeight; }
async function submitChat(text) {
  if (state.chatBusy) return;
  state.chatBusy = true;
  appendChat("user", `<p>${esc(text)}</p>`);
  const tierEnchant = text.match(/\bt?([2-8])(?:\s*\.\s*([0-4]))?\b/i);
  const query = normalizeText(text).replace(/\bt?[2-8](\s*\.\s*[0-4])?\b/g, " ").replace(/\b(donde|vendo|mejor|precio|vender|venta|cuanto|cuesta|esta|vale|hay|la|el|un|una|en|me|de|del|para|puedo|conviene|comprar)\b/g, " ").replace(/\./g, " ").replace(/\s+/g, " ").trim();
  appendChat("assistant", `<p>Buscando coincidencias en el catálogo de West…</p>`);
  try {
    const result = await api(`/api/catalog?${new URLSearchParams({ q: query, limit: "30" })}`);
    const candidates = result.results.filter((item) => !tierEnchant || item.tier === Number(tierEnchant[1])).slice(0, 5);
    const bestScore = candidates.length ? scoreCatalog(candidates[0], query) : 0;
    if (!candidates.length) appendChat("assistant", `<p>No encontré un objeto en el catálogo para “${esc(query)}”. Prueba con el nombre o una parte del nombre.</p>`);
    else if (candidates.length > 1 && bestScore < 60) appendChat("assistant", `<p>Encontré varios objetos. Selecciona cuál querías consultar:</p>${candidates.map((item) => `<button class="item-card" type="button" data-action="ai-select" data-id="${esc(item.id)}" data-enchant="${tierEnchant?.[2] || "0"}"><img class="item-image" src="${esc(item.image)}" alt="" loading="lazy"><span><span class="item-name">${esc(item.name)}</span><span class="item-tier">T${item.tier} · ${esc(item.id)}</span></span></button>`).join("")}`);
    else await answerPrice(candidates[0], Number(tierEnchant?.[2] || 0));
  } catch (e) { appendChat("assistant", `<p>No se pudo consultar el catálogo o los precios de West. ${esc(e.message)}</p>`); }
  finally { state.chatBusy = false; }
}
async function answerPrice(item, enchant) {
  const root = document.querySelector("#chat-log");
  const holder = document.createElement("div"); holder.className = "chat-message assistant"; holder.innerHTML = `<p>Identificado: ${esc(item.name)}${enchant ? ` .${enchant}` : ""}. Consultando ubicaciones de West…</p>`; root?.append(holder); if (root) root.scrollTop = root.scrollHeight;
  try {
    if (enchant && !item.enchantLevels.includes(enchant)) { holder.innerHTML = `<p>${esc(item.name)} no tiene la variante .${enchant} confirmada en el dump de recetas. No consulté ese encantamiento.</p>`; return; }
    const data = await fetchPrices([item.id + (enchant ? `@${enchant}` : "")], 1);
    const rows = data.rows || [];
    const sell = rows.filter((r) => Number(r.buy_price_max) > 0).sort((a, b) => b.buy_price_max - a.buy_price_max)[0];
    const buy = rows.filter((r) => r.city !== "Black Market" && Number(r.sell_price_min) > 0).sort((a, b) => a.sell_price_min - b.sell_price_min)[0];
    holder.innerHTML = `<p><strong>${esc(item.name)} · T${item.tier}${enchant ? `.${enchant}` : ".0"}</strong></p><img class="item-image" src="${esc(item.image)}" alt="${esc(item.name)}" onerror="this.hidden=true"><p>${sell ? `Mejor venta inmediata disponible: ${fmt(sell.buy_price_max)} plata en ${esc(labelForCity(sell.city))} (${age(sell.buy_price_max_date)}).` : "No hay precios de venta inmediata disponibles."}</p><p>${buy ? `Compra inmediata más barata: ${fmt(buy.sell_price_min)} plata en ${esc(labelForCity(buy.city))} (${age(buy.sell_price_min_date)}).` : "No hay precios de compra inmediata utilizables."}</p><p>0 significa sin dato. Tarifas e impuestos no incluidos; esto no es una ganancia neta.</p>`;
  } catch (e) { holder.innerHTML = `<p>No se pudieron obtener precios reales de West. ${esc(e.message)}</p>`; }
}
function labelForCity(city) { return city === "Black Market" ? "Mercado Negro" : city.replace("Arthurs Rest Smugglers Network", "Arthur's Rest").replace("Merlyns Rest Smugglers Network", "Merlyn's Rest").replace("Morganas Rest Smugglers Network", "Morgana's Rest"); }

function renderRoutes() {
  pageBody.innerHTML = `<div class="notice"><strong>Grafo del mundo desde ao-data · Américas (West).</strong><p>La forma/posición del mapa, conexiones y clase de zona provienen de cluster/world.json. La distancia compara coordenadas de los mapas, no un tiempo de viaje oficial.</p></div><section class="panel"><div class="form-grid"><div class="field"><label for="route-origin">Origen</label><select class="select" id="route-origin"><option value="">Selecciona un mapa</option></select></div><div class="field"><label for="route-dest">Destino</label><select class="select" id="route-dest"><option value="">Selecciona un mapa</option></select></div><div class="field"><label>&nbsp;</label><button class="button button-primary" type="button" data-action="route-calc">CALCULAR RUTAS</button></div></div><div class="route-summary" id="route-options"></div><div class="map-tools"><button class="button button-secondary button-small" type="button" data-action="zoom-out">−</button><button class="button button-secondary button-small" type="button" data-action="zoom-in">+</button><span class="inline-note">Zoom del mapa</span></div><div class="map-stage" id="map-stage"><div class="loading">Cargando coordenadas y conexiones reales…</div></div></section>`;
  loadWorld();
}
function routeColors(zone) { return ({ blue: "#4b8fe8", yellow: "#ddb85a", red: "#e3343a", black: "#818181", city: "#d7d7d7", unknown: "#5c5c5c" })[zone] || "#5c5c5c"; }
async function loadWorld() {
  try {
    state.world = await api("/api/world");
    fillMapSelectors();
    calculateRoutes();
  } catch (e) { const stage = document.querySelector("#map-stage"); if (stage) stage.innerHTML = `<div class="empty-state"><strong>No se pudo cargar el mapa fuente</strong>${esc(e.message)}<br>Reintenta más tarde; no se muestran conexiones simuladas.</div>`; }
}
function fillMapSelectors() {
  const sort = (a, b) => {
    const key = (n) => ({ "Martlock": "01", "Caerleon": "02", "Bridgewatch": "03", "Lymhurst": "04", "Thetford": "05", "Fort Sterling": "06", "Brecilien": "07" }[n.name] || `9${n.name}`);
    return key(a).localeCompare(key(b)) || a.name.localeCompare(b.name);
  };
  const nodes = [...state.world.nodes].sort(sort);
  for (const [selector, preferred] of [["#route-origin", "Martlock"], ["#route-dest", "Caerleon"]]) {
    const el = document.querySelector(selector); if (!el) continue;
    el.innerHTML = `<option value="">Selecciona un mapa</option>` + nodes.map((n) => `<option value="${esc(n.id)}" ${n.name === preferred ? "selected" : ""}>${esc(n.name)} · ${zoneLabel(n.zone)}</option>`).join("");
  }
}
function calculateRoutes() {
  if (!state.world) return;
  const start = document.querySelector("#route-origin")?.value; const end = document.querySelector("#route-dest")?.value;
  if (!start || !end) { state.routes = null; drawMap(null); return; }
  state.routes = { safe: dijkstra(state.world.nodes, state.world.edges, start, end, "safe"), shortest: dijkstra(state.world.nodes, state.world.edges, start, end, "shortest") };
  const current = state.routes[state.routeMode] || state.routes.safe || state.routes.shortest;
  const routesEl = document.querySelector("#route-options");
  if (routesEl) {
    const make = (key, label) => { const r = state.routes[key]; return `<button type="button" class="route-option ${state.routeMode === key ? "selected" : ""}" data-action="route-mode" data-mode="${key}" ${r ? "" : "disabled"}><strong>${label}</strong><small>${r ? `${r.path.length - 1} transiciones · ${r.path.filter((n) => n.zone === "red" || n.zone === "black").length} zonas letales en la ruta` : "No se encontró una ruta en el grafo disponible"}</small></button>`; };
    routesEl.innerHTML = make("safe", "Ruta más segura") + make("shortest", "Ruta más corta");
    if (current && (current.hasRed || current.hasBlack)) routesEl.innerHTML += `<div class="risk-alert">Atención: la ruta seleccionada atraviesa zonas ${current.hasRed ? "rojas" : ""}${current.hasRed && current.hasBlack ? " y " : ""}${current.hasBlack ? "negras" : ""}. Cruza bajo tu propio criterio.</div>`;
    if (current) routesEl.innerHTML += `<div class="route-list">${current.path.map((n) => `<span class="route-node ${esc(n.zone)}" title="${esc(n.type)}">${esc(n.name)} · ${zoneLabel(n.zone)}</span>`).join("")}</div>`;
  }
  drawMap(current);
}
let mapCache = null, mapView = null;
function mapLayout(world) {
  if (mapCache?.world === world) return mapCache;
  const linked = new Set(world.edges.flatMap((e) => [e.from, e.to]));
  const open = world.nodes.filter((n) => linked.has(n.id) && /^(OPENPVP|SAFEAREA|STARTINGCITY|PASSAGE|PLAYERCITY)/.test(n.type) && !/NOFURNITURE|HALL_OF_FAME|SMUGGLERSDEN/.test(n.type));
  const pos = new Map();
  const put = (n, x, y) => pos.set(n.id, { x, y, black: n.zone === "black", fixed: n.zone === "city" });
  open.filter((n) => n.w).forEach((n) => put(n, n.w[0] * 9, -n.w[1] * 9));
  for (let pass = 0; pass < 3; pass++) for (const n of open) {
    if (pos.has(n.id)) continue;
    const near = world.edges.filter((e) => e.from === n.id || e.to === n.id).map((e) => pos.get(e.from === n.id ? e.to : e.from)).filter(Boolean);
    if (near.length) put(n, near.reduce((t, p) => t + p.x, 0) / near.length + 25, near.reduce((t, p) => t + p.y, 0) / near.length + 25);
  }
  const nodes = open.filter((n) => pos.has(n.id));
  const edges = world.edges.filter((e) => pos.has(e.from) && pos.has(e.to));
  return (mapCache = { world, nodes, edges, pos });
}
function fitMap(points) {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const w = Math.max(500, Math.max(...xs) - Math.min(...xs) + 200), h = Math.max(400, Math.max(...ys) - Math.min(...ys) + 200);
  mapView = { x: (Math.min(...xs) + Math.max(...xs) - w) / 2, y: (Math.min(...ys) + Math.max(...ys) - h) / 2, w, h };
}
function applyView() {
  const svg = document.querySelector("#map-stage svg"); if (!svg) return;
  svg.setAttribute("viewBox", `${mapView.x} ${mapView.y} ${mapView.w} ${mapView.h}`);
  const unit = mapView.w / (svg.clientWidth || 900);
  svg.style.setProperty("--label", `${12 * unit}px`); svg.style.setProperty("--halo", `${3 * unit}px`);
  svg.classList.toggle("names", unit < 1.5);
}
function zoomMap(factor, cx = mapView.x + mapView.w / 2, cy = mapView.y + mapView.h / 2) {
  const w = Math.max(250, Math.min(12000, mapView.w * factor)); factor = w / mapView.w;
  mapView = { x: cx - (cx - mapView.x) * factor, y: cy - (cy - mapView.y) * factor, w, h: mapView.h * factor }; applyView();
}
function drawMap(selectedPath) {
  const stage = document.querySelector("#map-stage"); if (!stage || !state.world) return;
  const { nodes, edges, pos } = mapLayout(state.world);
  const path = (selectedPath?.path || []).filter((n) => pos.has(n.id));
  const onPath = new Set(path.map((n) => n.id)), ends = new Set([path[0]?.id, path.at(-1)?.id]);
  const lines = edges.map((e) => { const a = pos.get(e.from), b = pos.get(e.to); return Math.hypot(a.x - b.x, a.y - b.y) < 900 ? `<line x1="${a.x.toFixed()}" y1="${a.y.toFixed()}" x2="${b.x.toFixed()}" y2="${b.y.toFixed()}"/>` : ""; }).join("");
  const route = path.length ? `<polyline class="route-line" points="${path.map((n) => `${pos.get(n.id).x.toFixed()},${pos.get(n.id).y.toFixed()}`).join(" ")}"/>` : "";
  const dots = nodes.map((n) => { const p = pos.get(n.id), big = p.fixed || n.zone === "city"; return `<g class="node${big ? " major" : ""}${onPath.has(n.id) ? " on" : ""}" data-node="${esc(n.id)}" transform="translate(${p.x.toFixed()} ${p.y.toFixed()})"><title>${esc(n.name)}</title><circle r="${ends.has(n.id) ? 44 : big ? 36 : 24}" fill="${routeColors(n.zone)}"/><text y="-32">${esc(n.name)}</text></g>`; }).join("");
  stage.innerHTML = `<div class="map-tools"><button type="button" class="chip" data-map="in">＋ Agrandar</button><button type="button" class="chip" data-map="out">－ Reducir</button><button type="button" class="chip" data-map="all">Ver todo</button><button type="button" class="chip" data-map="full">⛶ Pantalla completa</button></div><svg class="world-map2" role="img" aria-label="Mapa de rutas de Albion">${lines}${route}${dots}</svg><p class="inline-note">Arrastra para moverte. Toca una zona para elegir el origen y otra para el destino. Posiciones tomadas de los archivos del juego.</p><div class="map-legend">${[["blue", "Zona azul"], ["yellow", "Zona amarilla"], ["red", "Zona roja"], ["black", "Zona negra"], ["city", "Ciudad"]].map(([z, l]) => `<span><i style="background:${routeColors(z)}"></i>${l}</span>`).join("")}<span><i style="background:#35f2e0"></i>Tu ruta</span></div>`;
  if (path.length) fitMap(path.map((n) => pos.get(n.id))); else fitMap([...pos.values()]);
  applyView();
  const svg = stage.querySelector("svg");
  const toMap = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  let drag = null;
  svg.addEventListener("wheel", (e) => { e.preventDefault(); const p = toMap(e); zoomMap(e.deltaY < 0 ? .8 : 1.25, p.x, p.y); }, { passive: false });
  svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0, node: e.target.closest("[data-node]")?.dataset.node }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener("pointermove", (e) => { if (!drag) return; const k = 1 / svg.getScreenCTM().a, dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; mapView.x -= dx * k; mapView.y -= dy * k; applyView(); });
  svg.addEventListener("pointerup", () => {
    if (drag?.node && drag.moved < 6) {
      const o = document.querySelector("#route-origin"); const d = [...document.querySelectorAll("select[id^=route-]")].find((x) => x !== o);
      if (!o.value || d.value) { o.value = drag.node; d.value = ""; svg.querySelectorAll(".node.on").forEach((x) => x.classList.remove("on")); svg.querySelector(".route-line")?.remove(); svg.querySelector(`[data-node="${drag.node}"]`).classList.add("on"); }
      else { d.value = drag.node; calculateRoutes(); }
    }
    drag = null;
  });
  stage.querySelector(".map-tools").addEventListener("click", (e) => { const a = e.target.dataset.map; if (a === "in") zoomMap(.65); if (a === "out") zoomMap(1.5); if (a === "all") { fitMap([...pos.values()]); applyView(); } if (a === "full") { if (document.fullscreenElement) document.exitFullscreen(); else stage.requestFullscreen?.(); } });
}

mainContent.addEventListener("click", async (event) => {
  const routeButton = event.target.closest("[data-route]");
  if (routeButton) { navigate(routeButton.dataset.route); return; }
  const button = event.target.closest("[data-action]"); if (!button) return;
  const action = button.dataset.action; const route = button.dataset.module;
  if (action === "category") { const s = getState(route); s.category = button.dataset.category; document.querySelectorAll(`[data-action="category"][data-module="${route}"]`).forEach((x) => { const cat = x.dataset.category; x.classList.toggle("selected", cat === s.category && !!cat); }); await loadCatalog(route); }
  if (action === "select-item") await selectItem(route, button.dataset.id);
  if (action === "load-more") await loadCatalog(route, getState(route).page + 1, true);
  const m = getState("market");
  if (action === "item-back") { m.selected = null; m.prices = null; renderModule("market"); }
  if (action === "tier-chip") { const next = m.family.find((x) => x.tier === Number(button.dataset.value)); if (next) { m.selected = next; m.tier = next.tier; m.enchant = 0; m.prices = null; renderSelected("market"); await consultMarket("market"); } }
  if (action === "ench-chip") { m.enchant = Number(button.dataset.value); m.prices = null; renderSelected("market"); await consultMarket("market"); }
  if (action === "market-price") await consultMarket(route);
  if (action === "calc-recipe") await calculateRecipe(route);
  if (action === "opportunities-calc") await consultOpportunities(route);
  if (action === "transport-calc") await consultTransport(route);
  if (action === "route-calc") calculateRoutes();
  if (action === "route-mode") { state.routeMode = button.dataset.mode; calculateRoutes(); }
  if (action === "ai-select") {
    const id = button.dataset.id; const enchant = Number(button.dataset.enchant || 0);
    try { const result = await api(`/api/catalog?q=${encodeURIComponent(id)}&limit=3`); const item = result.results.find((x) => x.id === id); if (!item) throw new Error("Objeto no localizado"); await answerPrice(item, enchant); }
    catch (e) { appendChat("assistant", `<p>${esc(e.message)}</p>`); }
  }
});
mainContent.addEventListener("submit", async (event) => {
  const search = event.target.closest("[data-search-form]");
  if (search) { event.preventDefault(); const route = search.dataset.searchForm; clearTimeout(searchTimers.get(route)); getState(route).query = document.querySelector(`#query-${route}`).value; await loadCatalog(route); return; }
  if (event.target.id === "chat-form") { event.preventDefault(); const input = document.querySelector("#chat-input"); const text = input?.value.trim(); if (!text) return; input.value = ""; await submitChat(text); }
});
mainContent.addEventListener("input", (event) => {
  const input = event.target;
  if (input.id?.startsWith("query-")) { const route = input.id.slice(6); getState(route).query = input.value; scheduleSearch(route); }
});
mainContent.addEventListener("change", async (event) => {
  const el = event.target; const action = el.dataset.action; const route = el.dataset.module; if (!action || !route) return;
  const s = getState(route);
  if (action === "tier") { s.tier = Number(el.value); const match = s.family.find((x) => x.tier === s.tier); if (match) { s.selected = match; s.prices = null; s.recipe = null; s.quote = null; s.enchant = 0; renderSelected(route); if (route === "market") await consultMarket(route); else if (["crafting", "refining", "food"].includes(route)) await consultRecipe(route); else if (route === "opportunities") await consultOpportunities(route); else if (route === "transport") await consultTransport(route); } }
  if (action === "quality") { s.quality = Number(el.value); s.prices = null; if (route === "market") await consultMarket(route); }
  if (action === "enchant") { s.enchant = Number(el.value); s.prices = null; s.quote = null; if (route === "market") await consultMarket(route); else if (["crafting", "refining", "food"].includes(route)) await consultRecipe(route); else if (route === "opportunities") await consultOpportunities(route); else if (route === "transport") await consultTransport(route); }
  if (action === "quantity") { s.quantity = Math.max(1, Math.min(999999, Number(el.value) || 1)); if (["crafting", "refining", "food"].includes(route) && s.recipe) { const box = document.querySelector(`#recipe-result-${route}`); if (box) box.innerHTML = recipeSummary(s.recipe, s.quote, route, s); } else if (route === "transport" && s.quote) { const box = document.querySelector("#transport-result"); if (box) box.innerHTML = transportSummary(s); } }
  if (action === "city") { s.city = el.value; if (["crafting", "refining", "food"].includes(route) && s.recipe) { s.quote = null; const box = document.querySelector(`#recipe-result-${route}`); if (box) box.innerHTML = recipeSummary(s.recipe, null, route, s); } }
  if (action === "origin") { s.origin = el.value; }
  if (action === "destination") { s.destination = el.value; }
  if (action === "focus") { s.focus = el.checked; }
  if (action === "station-fee") { s.stationFee = Math.max(0, Number(el.value) || 0); if (s.recipe) { const box = document.querySelector(`#recipe-result-${route}`); if (box) box.innerHTML = recipeSummary(s.recipe, s.quote, route, s); } }
  if (action === "premium") { s.premium = el.checked; const position = el.getBoundingClientRect(); toast(`Premium ${s.premium ? "activado" : "desactivado"}. No se aplica tarifa no verificada.`); }
});
document.querySelector("#continue-button").addEventListener("click", setWelcomeDone);
document.querySelector("#back-button").addEventListener("click", () => navigate("home"));
document.querySelector("#menu-toggle").addEventListener("click", (event) => { const side = document.querySelector("#sidebar"); const opened = side.classList.toggle("open"); event.currentTarget.setAttribute("aria-expanded", String(opened)); });
document.querySelector(".wordmark").addEventListener("click", () => navigate("home"));
window.addEventListener("popstate", () => { const route = location.hash.replace(/^#\//, "") || "home"; if (!welcome.hidden) setWelcomeDone(); navigate(route, false); });
if (location.hash) { const route = location.hash.replace(/^#\//, ""); setWelcomeDone(); navigate(route, false); }

setInterval(() => { if (!document.hidden && pageBody.classList.contains("item-view")) consultMarket("market", true); }, 180000);

async function renderFeed(route, silent = false) {
  if (!silent) pageBody.innerHTML = `<div class="loading">Cargando datos de Albion West…</div>`;
  try {
    const data = await api(`/api/feed?type=${route === "kills" ? "events" : "battles"}`);
    if (state.route !== route) return;
    const who = (p) => `<b>${esc(p?.Name || "—")}</b><small>${esc(p?.GuildName || "Sin gremio")} · IP ${Math.round(p?.AverageItemPower || 0)}</small>`;
    const when = (d) => esc(new Date(d).toLocaleString("es-419"));
    let cards;
    if (route === "kills") {
      const gear = (p) => [["Arma", "MainHand"], ["Secundaria", "OffHand"], ["Cabeza", "Head"], ["Pecho", "Armor"], ["Pies", "Shoes"], ["Capa", "Cape"], ["Comida", "Food"], ["Poción", "Potion"]].filter(([, k]) => p.Equipment?.[k]).map(([label, k]) => { const t = p.Equipment[k].Type; return `<figure><img src="${esc(idImage(t))}" alt="${esc(t)}" title="${esc(t)}" loading="lazy"><figcaption>${label}<br>T${esc(t.match(/^T(\d)/)?.[1] || "?")}.${esc(t.split("@")[1] || "0")}</figcaption></figure>`; }).join("") || "<small>Sin equipo registrado</small>";
      const side = (p, tag) => `<div class="side"><em>${tag}</em>${who(p)}<div class="gear">${gear(p)}</div></div>`;
      cards = duels(data.rows).map((k, i) => `<li class="build"><span class="rank">#${i + 1}</span> <b>${fmt(k.TotalVictimKillFame)} fama</b> <small>${when(k.TimeStamp)}</small><div class="duel">${side(k.Killer, "Ganó")}${side(k.Victim, "Murió")}</div></li>`);
    } else {
      cards = [...data.rows].sort((a, b) => Object.keys(b.players || {}).length - Object.keys(a.players || {}).length).map((b) => {
        const guilds = Object.values(b.guilds || {}).sort((x, y) => y.killFame - x.killFame).slice(0, 4).map((g) => `${esc(g.name)} (${g.kills}/${g.deaths})`).join(" · ");
        return `<li class="feed battle"><div><b>${Object.keys(b.players || {}).length} jugadores · ${b.totalKills || 0} muertes · ${fmt(b.totalFame || 0)} fama</b><small>${when(b.startTime)}</small><small>${guilds || "Sin gremios"} — kills/muertes</small></div></li>`;
      });
    }
    pageBody.innerHTML = `<p class="inline-note">${route === "kills" ? "Duelos 1v1 recientes: ambos con IP 1100 o más y al menos 50.000 de fama, ordenados por fama." : "Batallas recientes, ordenadas por cantidad de jugadores."} Se actualiza cada minuto. Fuente: API pública de Albion (West). Consultado: ${when(data.fetchedAt)}</p><ul class="feed-list">${cards.join("") || "<li>Sin datos por ahora.</li>"}</ul>`;
  } catch (e) {
    if (!silent) pageBody.innerHTML = `<div class="notice error">${esc(e.message)}</div>`;
  }
}
setInterval(() => { if (!document.hidden && (state.route === "kills" || state.route === "battles")) renderFeed(state.route, true); }, 60000);

const BUILD_TYPES = [["solo", "Solo (1)", 1, 1], ["small", "Grupo pequeño (2–7)", 2, 7], ["group", "Grupo (8–20)", 8, 20], ["zvz", "ZvZ (21+)", 21, 1e9]];
async function renderBuilds(type = "solo") {
  pageBody.innerHTML = `<div class="loading">Cargando builds…</div>`;
  try {
    const data = await api("/api/feed?type=events");
    if (state.route !== "builds") return;
    const [, , min, max] = BUILD_TYPES.find((t) => t[0] === type);
    const cards = data.rows.filter((k) => { const n = k.numberOfParticipants || 1; return n >= min && n <= max && k.Killer?.Equipment?.MainHand; }).map((k) => {
      const e = k.Killer.Equipment;
      const slots = [["Arma", e.MainHand], ["Secundaria", e.OffHand], ["Cabeza", e.Head], ["Pecho", e.Armor], ["Pies", e.Shoes], ["Capa", e.Cape], ["Comida", e.Food], ["Poción", e.Potion]];
      return `<li class="build"><b>IP ${Math.round(k.Killer.AverageItemPower || 0)}</b> · ${fmt(k.TotalVictimKillFame || 0)} fama<div>${slots.filter(([, i]) => i).map(([label, i]) => `<figure><img src="${esc(idImage(i.Type))}" alt="${esc(i.Type)}" title="${esc(i.Type)}" loading="lazy"><figcaption>${label}<br>T${esc(i.Type.match(/^T(\d)/)?.[1] || "?")}.${esc(i.Type.split("@")[1] || "0")}</figcaption></figure>`).join("")}</div></li>`;
    });
    pageBody.innerHTML = `<div class="chips">${BUILD_TYPES.map(([id, label]) => `<button type="button" class="chip${id === type ? " on" : ""}" data-build="${id}">${label}</button>`).join("")}</div><p class="inline-note">Equipos de quienes consiguieron las kills más recientes (West), agrupados por número de participantes. La API no informa las habilidades elegidas.</p><ul class="feed-list">${cards.join("") || "<li>No hay kills recientes de este tipo. Prueba más tarde.</li>"}</ul>`;
    pageBody.querySelectorAll("[data-build]").forEach((b) => b.addEventListener("click", () => renderBuilds(b.dataset.build)));
  } catch (e) { pageBody.innerHTML = `<div class="notice error">${esc(e.message)}</div>`; }
}
function renderGuides() {
  const start = ["Termina el tutorial y empieza en una ciudad real.", "Aprende en zonas azules y amarillas. En rojas y negras puedes perder lo que llevas.", "Nunca salgas con más de lo que puedas permitirte perder.", "Elige una o dos armas y sube su especialización antes de cambiar.", "Recolectar es una forma sencilla de ganar tu primera plata.", "Busca un gremio que ayude a novatos."];
  const videos = [["Principiantes", "guia principiantes"], ["Transporte", "guia transporte de recursos"], ["Refinamiento", "guia refinar"], ["Crafteo", "guia crafteo"], ["Corazones de facción", "guia transporte de corazones faccion"], ["Builds PvP", "builds pvp"]];
  pageBody.innerHTML = `<section class="section-block"><h3>Primeros pasos</h3><ol>${start.map((t) => `<li>${t}</li>`).join("")}</ol></section><section class="section-block"><h3>Videos en YouTube</h3><p class="inline-note">Cada botón abre una búsqueda ordenada por YouTube.</p><div class="chips">${videos.map(([label, q]) => `<a class="chip" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent("Albion Online " + q)}">▶ ${label}</a>`).join("")}</div></section>`;
}

function duels(rows) {
  return rows.filter((k) => k.numberOfParticipants === 1 && (k.groupMemberCount || 1) === 1 && k.Killer?.AverageItemPower >= 1100 && k.Victim?.AverageItemPower >= 1100 && k.TotalVictimKillFame >= 50000).sort((a, b) => b.TotalVictimKillFame - a.TotalVictimKillFame);
}
