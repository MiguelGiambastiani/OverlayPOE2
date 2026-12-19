import { parseItem, buildStatIndex, matchMods, findBaseType, cleanMarkup, buildFilterIndex, matchProps, resolveBase } from "./lib/parser.js";
import { buildQuery, shouldAutoSearch } from "./lib/query.js";
import { createTradeClient, baseTypesFrom, defaultLeague } from "./lib/trade.js";
import { modText, timeAgo } from "./lib/format.js";
import { OPTIONS, getSetting, setSetting, fillSelect, fillLeagueSelect } from "./lib/settings.js";

const tauri = window.__TAURI__;
const win = tauri.window.getCurrentWindow();
const { LogicalSize, LogicalPosition } = tauri.dpi;

const trade = createTradeClient((url, init) => tauri.http.fetch(url, init), localStorage);

const $ = (id) => document.getElementById(id);
const el = { panel: $("panel"), content: $("content"), card: $("card"), lines: $("lines"), controls: $("controls"), results: $("results"), tip: $("tip"), status: $("status"), league: $("league"), search: $("search") };

const W = 440;
const maxH = Math.floor(window.screen.availHeight * 0.92);
el.panel.style.maxHeight = `${maxH - 2}px`;

const state = { item: null, mods: [], props: [], searchId: "", ids: [], listings: [], total: 0, token: 0 };
let data = null;
let positioned = false;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const setStatus = (t) => { el.status.textContent = t; };

/* a janela acompanha a altura do conteúdo */
new ResizeObserver(() => {
  const h = Math.min(Math.ceil(el.panel.getBoundingClientRect().height) + 2, maxH);
  win.setSize(new LogicalSize(W, h)).catch(() => {});
}).observe(el.panel);

/* ---------- dados do trade ---------- */
async function loadData() {
  if (data) return data;
  setStatus("Carregando dados do trade…");
  const [stats, items, filters] = await Promise.all([
    trade.stats(),
    trade.items(),
    trade.filters().catch(() => ({ result: [] })), // sem isso só os status de cima ficam sem filtro
  ]);
  const baseTypes = baseTypesFrom(items);
  data = { statIndex: buildStatIndex(stats), baseTypes, knownBases: new Set(baseTypes), filterIndex: buildFilterIndex(filters) };
  return data;
}

/* ---------- filtros (moeda, status, data) ---------- */
const filterIds = { currency: "f-currency", status: "f-status", indexed: "f-indexed" };
function loadFilters() {
  for (const [key, id] of Object.entries(filterIds)) fillSelect($(id), OPTIONS[key], getSetting(key));
}
for (const [key, id] of Object.entries(filterIds)) {
  $(id).addEventListener("change", () => {
    setSetting(key, $(id).value);
    if (state.item) scheduleSearch(150);
  });
}

/* ---------- price check ---------- */
async function showOverlay() {
  // ajusta a altura antes de mostrar, para não aparecer com o tamanho da vez anterior
  const h = Math.min(Math.ceil(el.panel.getBoundingClientRect().height) + 2, maxH);
  await win.setSize(new LogicalSize(W, h)).catch(() => {});
  win.show().catch(() => {});
  win.setFocus().catch(() => {});
}

async function runPriceCheck() {
  let text = "";
  try { text = await tauri.clipboardManager.readText(); } catch {}
  let item = parseItem(text);
  if (!item) {
    // Nada copiado (mouse fora de um item): não abre a janela. Se já estava aberta, só avisa.
    setStatus("Nenhum item copiado. Passe o mouse sobre o item e use o atalho.");
    return;
  }

  if (!positioned) {
    positioned = true;
    win.setPosition(new LogicalPosition(16, 16)).catch(() => {});
  }
  loadFilters();
  el.tip.hidden = true;
  state.token++;
  try {
    const { statIndex, baseTypes, knownBases, filterIndex } = await loadData();
    if (item.rarity === "Magic") item = { ...item, baseType: findBaseType(item.name, baseTypes) };
    item = resolveBase(item, knownBases, filterIndex);
    state.mods = matchMods(item.mods, statIndex);
    state.props = matchProps(item.props, filterIndex);
  } catch (e) {
    state.mods = [];
    state.props = matchProps(item.props, { byLabel: new Map(), categories: new Map() });
    setStatus(`Não consegui carregar os dados do trade: ${e.message}`);
  }
  state.item = item;
  state.ids = []; state.listings = [];
  el.results.hidden = true;
  renderCard();
  el.controls.hidden = false;

  await showOverlay();

  if (shouldAutoSearch(item)) runSearch();
  else setStatus("Clique nos mods que importam; a pesquisa roda sozinha.");
}

/* ---------- cartão do item ---------- */
const groupOf = (k) => (k === "rune" ? "r" : ["implicit", "enchant", "skill"].includes(k) ? "i" : "e");
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function renderCard() {
  const it = state.item;
  el.card.hidden = false;
  $("plate").className = `plate rarity-${it.rarity}`;
  $("plate-name").textContent = it.name;
  const shownBase = it.baseTypeRaw || it.baseType;
  $("plate-base").textContent = it.name !== shownBase ? shownBase : "";
  $("meta").textContent = [it.ilvl ? `iLvl ${it.ilvl}` : "", it.quality ? `Qualidade +${it.quality}%` : "", it.reqLevel ? `Requer nível ${it.reqLevel}` : ""].filter(Boolean).join(" · ");
  renderLines();
}

function renderLines() {
  let html = "";
  let prev = null;
  state.props.forEach((p, i) => {
    const min = p.enabled && p.min !== null ? `<input class="min" type="number" data-pmin="${i}" value="${p.min}" title="Valor mínimo" />` : "";
    html += `<div class="line k-prop${p.filterId ? " can" : ""}${p.enabled ? " on" : ""}" data-p="${i}"><span class="tier"></span><span class="lt">${esc(p.text)}</span>${min}</div>`;
  });
  if (state.props.length && state.mods.length) html += `<div class="sep"></div>`;
  state.mods.forEach((m, i) => {
    const g = groupOf(m.kind);
    if (prev !== null && g !== prev) html += `<div class="sep"></div>`;
    prev = g;
    const rng = m.range ? `<span class="rng">${fmt(m.range[0])}–${fmt(m.range[1])}</span>` : "";
    const min = m.enabled && m.min !== null ? `<input class="min" type="number" data-min="${i}" value="${m.min}" title="Valor mínimo" />` : "";
    const tier = m.tier ? `<span class="tier ${m.affix || ""} t${Math.min(m.tier, 9)}" title="${esc(m.modName || "")} · tier ${m.tier}">${m.affix || ""}${m.tier}</span>` : `<span class="tier"></span>`;
    html += `<div class="line k-${esc(m.kind)}${m.statId ? " can" : ""}${m.enabled ? " on" : ""}" data-i="${i}">${tier}<span class="lt">${esc(m.text)}</span>${rng}${min}</div>`;
  });
  el.lines.innerHTML = html;
}

el.lines.addEventListener("click", (e) => {
  if (e.target.closest("input")) return;
  const line = e.target.closest(".line.can");
  if (!line) return;
  const m = line.dataset.p !== undefined ? state.props[Number(line.dataset.p)] : state.mods[Number(line.dataset.i)];
  m.enabled = !m.enabled;
  renderLines();
  scheduleSearch();
});
el.lines.addEventListener("input", (e) => {
  const t = e.target;
  const value = t.value === "" ? null : Number(t.value);
  if (t.dataset.pmin !== undefined) state.props[Number(t.dataset.pmin)].min = value;
  else if (t.dataset.min !== undefined) state.mods[Number(t.dataset.min)].min = value;
  else return;
  scheduleSearch(900);
});

/* ---------- pesquisa ---------- */
let timer = null;
function scheduleSearch(ms = 700) {
  clearTimeout(timer);
  timer = setTimeout(runSearch, ms);
}
el.search.addEventListener("click", () => { clearTimeout(timer); runSearch(); });

async function runSearch() {
  if (!state.item) return;
  const my = ++state.token;
  el.results.hidden = false;
  el.results.innerHTML = `<div class="msg">Pesquisando…</div>`;
  setStatus("Pesquisando no trade…");
  try {
    const body = buildQuery(state.item, state.mods, { status: getSetting("status"), currency: getSetting("currency"), indexed: getSetting("indexed") }, state.props);
    const league = el.league.value || "Standard";
    const res = await trade.search(league, body);
    const first = await trade.listings(res.id, (res.result || []).slice(0, 10));
    if (my !== state.token) return; // uma pesquisa mais nova já começou
    Object.assign(state, { searchId: res.id, ids: res.result || [], listings: first, total: res.total || 0 });
    renderResults();
    setStatus(`Liga ${league}`);
  } catch (e) {
    if (my !== state.token) return;
    el.results.innerHTML = `<div class="msg">${esc(e.message)}</div>`;
    setStatus("Falha na pesquisa.");
  }
}

async function loadMore() {
  const next = state.ids.slice(state.listings.length, state.listings.length + 10);
  if (!next.length) return;
  try {
    state.listings = state.listings.concat(await trade.listings(state.searchId, next));
    renderResults();
  } catch (e) {
    setStatus(e.message);
  }
}

const CUR = { exalted: "ex", divine: "div", chaos: "chaos", mirror: "mirror", annul: "annul", regal: "regal", alch: "alch" };

function renderResults() {
  if (!state.listings.length) {
    el.results.innerHTML = `<div class="msg">Nenhum resultado com esses filtros.</div>`;
    return;
  }
  const rows = state.listings
    .map((e, i) => {
      const p = e.listing?.price;
      const price = p ? `${esc(p.amount)} ${esc(CUR[p.currency] || p.currency)}` : "sem preço";
      const acc = e.listing?.account?.name || "";
      return `<tr data-i="${i}"><td class="c-pr ${esc(p?.currency || "")}">${price}</td><td class="c-lv">${e.item?.ilvl ?? ""}</td><td class="c-ac">${esc(acc)}</td><td class="c-tm">${esc(timeAgo(e.listing?.indexed))}</td></tr>`;
    })
    .join("");
  const more = state.ids.length > state.listings.length ? `<button class="more" id="more">Carregar mais (${state.listings.length} de ${state.ids.length})</button>` : "";
  el.results.innerHTML =
    `<div class="msg">${esc(state.total)} resultados</div>` +
    `<table class="res"><thead><tr><th class="c-pr">Preço</th><th class="c-lv">iLvl</th><th>Conta</th><th class="c-tm" style="text-align:right">Anunciado</th></tr></thead><tbody>${rows}</tbody></table>` +
    more;
}
el.results.addEventListener("click", (e) => { if (e.target.id === "more") loadMore(); });

/* ---------- tooltip com o item completo ---------- */
function fillValues(name, values, mode) {
  const vals = (values || []).map((v) => cleanMarkup(Array.isArray(v) ? v[0] : v));
  if (mode === 3) return name.replace(/%(\d+)/g, (_, n) => vals[Number(n)] ?? "");
  return vals.length ? `${name}: ${vals.join(", ")}` : name;
}

function tipHtml(entry) {
  const it = entry.item || {};
  const block = (cls, arr) => (arr || []).map((m) => `<div class="m ${cls}">${esc(modText(m))}</div>`).join("");
  const props = (it.properties || []).map((p) => `<div class="prop">${esc(fillValues(cleanMarkup(p.name || ""), p.values, p.displayMode))}</div>`).join("");
  const reqs = (it.requirements || []).map((p) => esc(fillValues(cleanMarkup(p.name || ""), p.values, p.displayMode))).join(", ");
  const parts = [
    props,
    reqs ? `<div class="req">Requer: ${reqs}</div>` : "",
    block("mod-i", it.enchantMods),
    block("mod-i", it.implicitMods),
    block("mod-r", it.runeMods),
    block("mod-f", it.fracturedMods),
    block("mod-e", it.desecratedMods),
    block("mod-e", it.explicitMods),
  ].filter(Boolean);
  const p = entry.listing?.price;
  const seller = entry.listing?.account?.name ? `${esc(entry.listing.account.name)}${p ? ` · ${esc(p.amount)} ${esc(CUR[p.currency] || p.currency)}` : ""}` : "";
  return `<div class="tn rarity-${esc(it.rarity || "Normal")}">${esc(cleanMarkup(it.name || it.typeLine || ""))}</div>` +
    (it.name ? `<div class="tb">${esc(cleanMarkup(it.typeLine || ""))}</div>` : "") +
    parts.map((x) => `<div class="tsep"></div>${x}`).join("") +
    (seller ? `<div class="seller">${seller}</div>` : "");
}

el.results.addEventListener("mouseover", (e) => {
  const row = e.target.closest("tr[data-i]");
  if (!row) { el.tip.hidden = true; return; }
  el.tip.innerHTML = tipHtml(state.listings[Number(row.dataset.i)]);
  el.tip.hidden = false;
});
el.results.addEventListener("mouseleave", () => { el.tip.hidden = true; });

/* ---------- eventos gerais ---------- */
tauri.app.getVersion().then((v) => { $("version").textContent = `v${v}`; });
tauri.event.listen("update-status", (e) => setStatus(e.payload));
tauri.event.listen("price-check", () => { runPriceCheck(); });
$("hide").addEventListener("click", () => win.hide());
document.addEventListener("keydown", (e) => { if (e.key === "Escape") win.hide(); });

loadFilters();
fillLeagueSelect(el.league, trade, defaultLeague).then(() => setStatus("Pronto."));
