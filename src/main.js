import { clearOldDiagnostics, recordCounts } from "./lib/diagnostics.js";
import { parseItem, buildStatIndex, matchMods, findBaseType, cleanMarkup, buildFilterIndex, matchProps, resolveBase, mergeSameStat, normalizeLang } from "./lib/parser.js";
import { buildQuery, shouldAutoSearch, applyQuickSearch, elementalTotal, elementCount } from "./lib/query.js";
import { createTradeClient, baseTypesFrom, defaultLeague } from "./lib/trade.js";
import { propertyLabel, modText, timeAgo, listingMods, listingFlags, modCountText } from "./lib/format.js";
import { OPTIONS, getSetting, setSetting, fillSelect, fillLeagueSelect } from "./lib/settings.js";
import { createMarketClient, sparkSvg, formatChange } from "./lib/market.js";
import { loadNames, reverseNames, norm } from "./lib/names.js";
import { parseStack, findMarketItem, getRefs, pickCurrency, cardAmount } from "./lib/pricecard.js";
import { T, Tmsg, translateDom, reloadOnUiChange, followGameLanguage } from "./lib/i18n.js";

clearOldDiagnostics(localStorage);
followGameLanguage(); // o price check fala o idioma do jogo
translateDom();
reloadOnUiChange();

const tauri = window.__TAURI__;
const win = tauri.window.getCurrentWindow();
const { LogicalSize, LogicalPosition } = tauri.dpi;

// Raros e mágicos só pesquisam no botão (cada clique em mod não gasta consulta do trade).
let autoSearching = false;
let timer = null;
let blockedUntil = 0;
let lastSearch = 0;
const trade = createTradeClient((url, init) => tauri.http.fetch(url, init), localStorage, { lang: () => getSetting("lang") });

const $ = (id) => document.getElementById(id);
const el = { panel: $("panel"), content: $("content"), card: $("card"), lines: $("lines"), controls: $("controls"), results: $("results"), tip: $("tip"), status: $("status"), league: $("league"), search: $("search") };

const W = 440;
const maxH = Math.floor(window.screen.availHeight * 0.92);
el.panel.style.maxHeight = `${maxH - 2}px`;

const state = { item: null, mods: [], props: [], searchId: "", ids: [], listings: [], total: 0, token: 0, anyBase: false, rarityOn: true, broad: false };
let data = null;
let positioned = false;
let capture = 0;
let loadingPage = null;

function invalidate() {
  clearTimeout(timer);
  state.token++;
  state.item = null;
  state.ids = [];
  state.listings = [];
  el.tip.hidden = el.results.hidden = el.controls.hidden = el.card.hidden = $("mcard").hidden = true;
  return ++capture;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const setStatus = (t) => { el.status.textContent = t; };

/* a janela acompanha a altura do conteúdo */
new ResizeObserver(() => {
  const h = Math.min(Math.ceil(el.panel.getBoundingClientRect().height) + 2, maxH);
  win.setSize(new LogicalSize(W, h)).catch(() => {});
}).observe(el.panel);

/* ---------- dados do trade ---------- */
async function loadData() {
  if (data && data.lang === getSetting("lang")) return data;
  setStatus(T("Carregando dados do trade…"));
  const [stats, items, filters] = await Promise.all([
    trade.stats(),
    trade.items(),
    trade.filters().catch(() => ({ result: [] })), // sem isso só os status de cima ficam sem filtro
  ]);
  const baseTypes = baseTypesFrom(items);
  data = { lang: getSetting("lang"), statIndex: buildStatIndex(stats), baseTypes, knownBases: new Set(baseTypes), filterIndex: buildFilterIndex(filters) };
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
    if (state.item && autoSearching) scheduleSearch(150);
  });
}

/* ---------- price check ---------- */
// Enviar ao menu apenas o código de etapa da consulta atual, nunca texto ou erros brutos.
let priceAttempt = 0;
function reportPrice(id, stage) {
  if (id !== capture || !priceAttempt) return;
  tauri.event.emit("price-stage", [priceAttempt, stage]).catch(() => {});
}

async function showOverlay(id) {
  // ajusta a altura antes de mostrar, para não aparecer com o tamanho da vez anterior
  const h = Math.min(Math.ceil(el.panel.getBoundingClientRect().height) + 2, maxH);
  await win.setSize(new LogicalSize(W, h)).catch(() => {});
  if (id !== capture) return;
  try { await win.show(); }
  catch { reportPrice(id, "panel_error"); return; }
  reportPrice(id, "shown");
  if (id === capture) tauri.core.invoke("restore_game_focus").catch(() => {}); // o teclado volta para o jogo; clique no overlay para usá-lo
}

async function runPriceCheck(event) {
  const id = invalidate();
  priceAttempt = event?.payload || 0;
  let text = "";
  try { text = await tauri.clipboardManager.readText(); }
  catch {
    if (id !== capture) return;
    reportPrice(id, "read_error");
    setStatus(T("Não foi possível ler a cópia do item."));
    return;
  }
  if (id !== capture) return;
  text = normalizeLang(text, getSetting("lang"));
  let item = parseItem(text);
  if (!item) {
    reportPrice(id, "invalid");
    // Nada copiado (mouse fora de um item): não abre a janela. Se já estava aberta, só avisa.
    setStatus(T("Nenhum item copiado. Passe o mouse sobre o item e use o atalho."));
    return;
  }

  reportPrice(id, "parsed");
  await leaguesReady;
  if (id !== capture) return;
  if (!positioned) {
    positioned = true;
    win.setPosition(new LogicalPosition(16, 16)).catch(() => {});
  }
  if (item.rarity === "Currency") {
    const hit = await marketLookup(item, id);
    if (id !== capture) return;
    if (hit) { await showMarketCard(item, text, hit, id); return; }
  }
  $("mcard").hidden = true;
  loadFilters();
  el.tip.hidden = true;
  state.anyBase = false;
  state.rarityOn = true;
  state.broad = getSetting("broad") === "1"; // lembra a última escolha
  state.token++;
  try {
    const { statIndex, baseTypes, knownBases, filterIndex } = await loadData();
    if (id !== capture) return;
    if (item.rarity === "Magic") item = { ...item, baseType: findBaseType(item.name, baseTypes) };
    item = resolveBase(item, knownBases, filterIndex);
    state.mods = mergeSameStat(matchMods(item.mods, statIndex, { local: item.hasLocal }));
    state.props = matchProps(item.props, filterIndex);
  } catch (e) {
    if (id !== capture) return;
    state.mods = [];
    state.props = matchProps(item.props, { byLabel: new Map(), categories: new Map() });
    setStatus(T("Não consegui carregar os dados do trade: {e}", { e: Tmsg(e.message) }));
  }
  state.item = item;
  state.elemental = { enabled: false, total: elementalTotal(state.mods), min: null };
  $("extra").open = false;
  $("extra").hidden = !state.mods.some(m => !m.hidden && elementCount(m));
  renderExtra();
  addHeadProps(item);
  const quick = !shouldAutoSearch(item);
  if (quick) applyQuickSearch(item, state.mods, state.props); // pesquisa rápida: já marca o que importa
  state.ids = []; state.listings = [];
  el.results.hidden = true;
  renderCard();
  el.controls.hidden = false;

  autoSearching = !quick;
  lastSearch = 0;
  const searching = runSearch(); // a pesquisa começa já, sem esperar a janela aparecer
  await showOverlay(id);
  await searching;
}

/* ---------- cartão do item ---------- */
const groupOf = (k) => (k === "rune" ? "r" : ["implicit", "enchant", "skill"].includes(k) ? "i" : "e");
const fmt = (n) => String(Number(n.toFixed(8)));

function renderCard() {
  const it = state.item;
  el.card.hidden = false;
  $("plate").className = `plate rarity-${it.rarity}`;
  const shownBase = it.baseTypeRaw || it.baseType;
  const pb = $("plate-base");
  const pn = $("plate-name");
  const canToggle = !!(it.anyCategory && it.baseType && it.rarity !== "Unique");
  const baseTip = T(state.anyBase ? "Desmarcado: pesquisa qualquer item dessa categoria. Clique para pesquisar só esta base." : "Marcado: pesquisa só esta base. Clique para pesquisar toda a categoria.");
  const check = `<span class="bchk">${state.anyBase ? "" : "✔"}</span>`;
  pn.className = "plate-name";
  pn.title = "";
  if (canToggle && it.name === shownBase) {
    // item Normal: o nome é a própria base, então o nome vira o botão
    pn.className = `plate-name tog ${state.anyBase ? "off" : "on"}`;
    pn.innerHTML = `${check}${esc(it.name)}`;
    pn.title = baseTip;
    pb.className = "plate-base";
    pb.textContent = "";
    pb.title = "";
  } else if (canToggle) {
    pn.textContent = it.name;
    pb.className = `plate-base tog ${state.anyBase ? "off" : "on"}`;
    pb.innerHTML = `${check}${esc(shownBase)}`;
    pb.title = baseTip;
  } else {
    pn.textContent = it.name;
    pb.className = "plate-base";
    pb.textContent = it.name !== shownBase ? shownBase : "";
    pb.title = "";
  }
  const mc = modCountText(state.mods);
  $("modcount").textContent = mc;
  $("modcount").hidden = !mc;
  const br = $("broad");
  br.hidden = !mc;
  br.innerHTML = `<span class="bchk">${state.broad ? "✔" : ""}</span>${T("Busca ampla (−10%)")}`;
  br.className = `broad tog ${state.broad ? "on" : "off"}`;
  br.title = T("Aceita valores até 10% menores nos modificadores marcados, para achar anúncios parecidos.");
  const flags = [it.corrupted ? `<span class="flag corrupted">${T("Corrompido")}</span>` : "", it.mirrored ? `<span class="flag mirrored">${T("Espelhado")}</span>` : ""].join("");
  $("flags").innerHTML = flags;
  $("flags").hidden = !flags;
  renderLines();
}

/* ---------- itens sem modificadores (moedas, ômens, fragmentos…): preço de mercado do poe.ninja ---------- */
const mkt = createMarketClient((url, init) => tauri.http.fetch(url, init), localStorage);

async function marketLookup(item, id) {
  try {
    setStatus(T("Consultando o mercado…"));
    const league = await mkt.league(el.league.value || getSetting("league"));
    const names = [item.name];
    if (getSetting("lang") === "pt") {
      const map = await loadNames(() => trade.nameSources());
      const en = reverseNames(map)[norm(item.name)];
      if (en) names.push(en);
    }
    const hit = await findMarketItem(mkt, league, names, localStorage, () => id === capture);
    if (!hit || id !== capture) return null;
    return { ...hit, league, refs: await getRefs(mkt, league) };
  } catch {
    return null; // sem poe.ninja: cai na pesquisa normal do trade
  }
}

async function showMarketCard(item, text, { row, ov, league, refs }, id) {
  const stack = parseStack(text)?.n || 1;
  const total = row.price * stack;
  const cur = pickCurrency(total, refs, row.id);
  const lang = getSetting("lang");
  const currency = cur && ({ divine: "Divine", chaos: "Chaos", exalted: "Exalted" })[cur.id];
  const ch = row.change;
  const cls = ch == null ? "" : ch >= 0 ? "up" : "down";
  const img = (src) => (src ? `<img src="${esc(src)}" alt="" />` : "");
  const time = new Date(ov.updated).toLocaleTimeString(getSetting("lang") === "pt" ? "pt-BR" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  $("mcard").innerHTML =
    `<div class="mk-plate">${img(row.icon)}<span>${esc(item.name)}</span></div>` +
    `<div class="mk-stock">${esc(T("Pilha: {n}", { n: stack }))}</div>` +
    `<div class="mk-box"><div>` +
    (cur ? `<div class="mk-total">${stack} <span class="eq">⇄</span> ${cardAmount(total / cur.per, lang)}${img(cur.icon)}</div>` +
      `<div class="mk-unit">${stack} × ${cardAmount(row.price / cur.per, lang, true)} ${currency}</div>`
      : T("Cotação indisponível.")) + "</div>" +
    `<div class="mk-hist">${sparkSvg(row.spark, ch)}<div class="row"><span class="${cls}">${esc(formatChange(ch))}</span><span class="lbl">${esc(T("últimos 7 dias"))}</span></div></div></div>` +
    `<div class="mk-src">${esc(T("poe.ninja · atualizado {t}", { t: time }))}</div>`;
  // cancela qualquer pesquisa em andamento e esconde a parte de trade
  clearTimeout(timer);
  autoSearching = false;
  state.item = null;
  state.token++;
  el.card.hidden = true;
  el.controls.hidden = true;
  el.results.hidden = true;
  el.tip.hidden = true;
  $("mcard").hidden = false;
  setStatus(T("Liga {l}", { l: league }));
  await showOverlay(id);
}

const KIND_TAG = { desecrated: "DES", fractured: "FRAC", crafted: "CRAFT" };
const KIND_NAME = { desecrated: "Desecrado", fractured: "Fraturado", crafted: "Criado" };

const HEAD_LABELS = new Set(["Quality", "Sockets", "Item Level", "Requires Level"]);
const isWaystoneItem = (it) => /^Waystone\b/i.test(it.baseTypeRaw || it.baseType || "");

/** Item Level e Requires Level viram status pesquisáveis, junto de Quality e Sockets (bloco do topo). */
function addHeadProps(item) {
  if (isWaystoneItem(item)) return;
  const extra = [];
  if (item.ilvl) extra.push({ label: "Item Level", value: item.ilvl, percent: false, text: `Item Level: ${item.ilvl}`, exact: false });
  if (item.reqLevel) extra.push({ label: "Requires Level", value: item.reqLevel, percent: false, text: `Requires Level: ${item.reqLevel}`, exact: true });
  state.props = state.props.concat(matchProps(extra, { byLabel: new Map(), categories: new Map() }));
}

function renderExtra() {
  const res = state.elemental;
  $("extra-active").hidden = !res.enabled;
  $("extra-active").textContent = T("Total elemental ativo");
  const hint = T("Soma fogo, frio e raio. Desmarque para restaurar os filtros individuais.");
  $("extra-filters").innerHTML = $("extra").hidden ? "" :
    `<div class="line elemental${res.enabled ? " on" : ""}" title="${esc(hint)}">
      <label><input type="checkbox" data-elemental="toggle" ${res.enabled ? "checked" : ""} />${esc(T("Total de resistências elementais"))} <strong>${res.total}%</strong></label>
      ${res.enabled ? `<input class="min" type="number" step="any" data-elemental="min" aria-label="${T("Mínimo de resistência elemental total")}" value="${res.min ?? res.total}" />` : ""}
    </div>`;
}

function renderLines() {
  const it = state.item;
  const head = {};
  const rest = [];
  state.props.forEach((p, i) => (HEAD_LABELS.has(p.label) && !isWaystoneItem(it) ? (head[p.label] = [p, i]) : rest.push([p, i])));
  const propCell = ([p, i], full) => {
    const end = p.enabled && p.min !== null ? `<input class="min" type="number" step="any" data-pmin="${i}" value="${p.min}" title="${T("Valor mínimo")}" />` : "";
    const title = T(p.filterId ? "Clique para pesquisar por este status" : "O trade não tem filtro para este status");
    const label = propertyLabel(p);
    return `<div class="line k-prop hc${full ? " full" : ""}${p.filterId ? " can" : ""}${p.enabled ? " on" : ""}" data-p="${i}" title="${title}"><span class="lt">${esc(label)}</span><span class="lend">${end}</span></div>`;
  };
  const rarityOk = ["Rare", "Magic", "Normal"].includes(it.rarity) && it.ilvl !== null;
  const rarity = T(({ Rare: "Raro", Magic: "Mágico", Normal: "Normal" })[it.rarity] || it.rarity);
  const rarityCell = rarityOk
    ? `<div class="line k-prop hc can${isWaystoneItem(it) ? " full rar-c" : ""}${state.rarityOn ? " on" : ""}" data-rar="1" title="${esc(T("Marcado: só {r}. Desmarcado: qualquer raridade que não seja única.", { r: rarity }))}"><span class="lt">${T("Raridade")}: ${esc(rarity)}</span><span class="lend"></span></div>`
    : "";
  const left = [rarityCell, head.Quality && propCell(head.Quality)].filter(Boolean);
  const right = [head["Requires Level"] && propCell(head["Requires Level"]), head["Item Level"] && propCell(head["Item Level"])].filter(Boolean);
  let html = "";
  for (let r = 0; r < Math.max(left.length, right.length); r++) html += (left[r] || `<div></div>`) + (right[r] || `<div></div>`);
  if (head.Sockets) html += propCell(head.Sockets, true);
  html = html ? `<div class="headgrid">${html}</div><div class="sep"></div>` : "";
  let prev = null;
  if (rest.length) html += `<div class="headgrid propgrid">${rest.map((r) => propCell(r)).join("")}</div>`;
  if (rest.length && state.mods.length) html += `<div class="sep"></div>`;
  state.mods.forEach((m, i) => {
    if (m.hidden) return;
    const covered = state.elemental.enabled && elementCount(m) > 0;
    const g = groupOf(m.kind);
    if (prev !== null && g !== prev) html += `<div class="sep"></div>`;
    prev = g;
    const tier = m.tier ? `<span class="tier ${m.affix || ""} t${Math.min(m.tier, 9)}" title="${esc(m.modName || "")} · tier ${m.tier}">${m.tierLabel || `${m.affix || ""}${m.tier}`}</span>` : "";
    let badge = "";
    if (KIND_TAG[m.kind]) {
      const tog = m.normalId && !covered ? " tog" : "";
      const off = m.asNormal ? " off" : "";
      const name = T(KIND_NAME[m.kind]);
      const title = m.normalId
        ? (m.asNormal ? T("{n}: pesquisando como mod normal. Clique para pesquisar só {n}.", { n: name }) : T("{n}: clique para pesquisar como mod normal (qualquer um).", { n: name }))
        : name;
      badge = `<span class="kb k-${m.kind}${tog}${off}" data-toggle="${i}" title="${esc(title)}">${KIND_TAG[m.kind]}</span>`;
    }
    const roll = m.range ? `${T("Faixa")} ${fmt(m.range[0])}–${fmt(m.range[1])}` : "";
    const end = covered ? "Σ" : m.enabled && m.min !== null
      ? `<input class="min" type="number" step="any" data-min="${i}" value="${m.min}" title="${esc(T("Valor mínimo. {r}", { r: roll }))}" />`
      : m.range ? `<span class="rng">${fmt(m.range[0])}–${fmt(m.range[1])}</span>` : "";
    const classes = covered ? " covered" : (m.statId ? " can" : "") + (m.enabled ? " on" : "");
    const info = covered ? ` title="${T("Incluído no total de resistências elementais")}"` : "";
    html += `<div class="line k-${esc(m.kind)}${classes}" data-i="${i}"${info}><span class="lside">${tier}${badge}</span><span class="lt">${esc(m.presetId ? m.value + " " + T(m.value === 1 ? "uso restante" : "usos restantes") : m.text)}</span><span class="lend">${end}</span></div>`;
  });
  el.lines.innerHTML = html;
}

$("broad").addEventListener("click", () => {
  state.broad = !state.broad;
  setSetting("broad", state.broad ? "1" : "0");
  renderCard();
});

for (const id of ["plate-base", "plate-name"]) {
  $(id).addEventListener("click", () => {
    if (!$(id).classList.contains("tog")) return;
    state.anyBase = !state.anyBase;
    renderCard();
  });
}

el.lines.addEventListener("click", (e) => {
  if (e.target.closest("input")) return;
  const tog = e.target.closest(".kb.tog");
  if (tog) {
    const m = state.mods[Number(tog.dataset.toggle)];
    m.asNormal = !m.asNormal;
    renderLines();
    return;
  }
  if (e.target.closest("[data-rar]")) {
    state.rarityOn = !state.rarityOn;
    renderLines();
    return;
  }
  const line = e.target.closest(".line.can");
  if (!line) return;
  const m = line.dataset.p !== undefined ? state.props[Number(line.dataset.p)] : state.mods[Number(line.dataset.i)];
  m.enabled = !m.enabled;
  renderLines();
  if (autoSearching) scheduleSearch();
});
function elementalChanged() {
  // Não manter anúncios individuais na tela depois de escolher o total, ou vice-versa.
  state.token++;
  el.tip.hidden = el.results.hidden = true;
  state.ids = [];
  state.listings = [];
  setStatus(T("Filtros alterados. Clique em Pesquisar."));
}
$("extra-filters").addEventListener("change", (e) => {
  if (e.target.dataset.elemental !== "toggle" || !state.item) return;
  state.elemental.enabled = e.target.checked;
  elementalChanged();
  renderExtra();
  $("extra-filters").querySelector("input[type=checkbox]")?.focus({ preventScroll: true });
  renderLines();
  if (autoSearching) scheduleSearch(1500);
});
$("extra-filters").addEventListener("input", (e) => {
  const t = e.target;
  const value = t.value === "" ? null : Number(t.value);
  if (t.dataset.elemental === "min" && state.item) {
    state.elemental.min = value;
    elementalChanged();
    if (autoSearching) scheduleSearch(1500);
  }
});
el.lines.addEventListener("input", (e) => {
  const t = e.target;
  const value = t.value === "" ? null : Number(t.value);
  if (t.dataset.pmin !== undefined) state.props[Number(t.dataset.pmin)].min = value;
  else if (t.dataset.min !== undefined) state.mods[Number(t.dataset.min)].min = value;
  else return;
  if (autoSearching) scheduleSearch(900);
});

/* ---------- pesquisa ---------- */

function scheduleSearch(ms = 700) {
  clearTimeout(timer);
  timer = setTimeout(runSearch, ms);
}
el.search.addEventListener("click", () => { clearTimeout(timer); runSearch(); });

async function runSearch() {
  if (!state.item) return;
  const now = Date.now();
  if (now < blockedUntil) return setStatus(T("O trade pediu uma pausa. Espere {s} s.", { s: Math.ceil((blockedUntil - now) / 1000) }));
  if (now - lastSearch < 1500) {
    if (el.results.hidden) scheduleSearch(1500 - (now - lastSearch));
    return;
  }
  lastSearch = now;
  const my = ++state.token;
  let timing = "";
  el.results.hidden = false;
  el.results.innerHTML = `<div class="msg">${T("Pesquisando…")}</div>`;
  setStatus(T("Pesquisando no trade…"));
  try {
    const resFilter = state.elemental;
    const elementalMin = resFilter.enabled ? (resFilter.min ?? resFilter.total) : undefined;
    const body = buildQuery(state.item, state.mods, { status: getSetting("status"), currency: getSetting("currency"), indexed: getSetting("indexed"), anyBase: state.anyBase, rarityOn: state.rarityOn, broad: state.broad, elementalMin }, state.props);
    const league = el.league.value || "Standard";
    const t0 = performance.now();
    const res = await trade.search(league, body);
    const t1 = performance.now();
    if (my !== state.token) return;
    el.results.innerHTML = `<div class="msg">${esc(T("{n} resultados. Carregando anúncios…", { n: res.total || 0 }))}</div>`;
    const first = await trade.listings(res.id, (res.result || []).slice(0, 10));
    const t2 = performance.now();
    timing = T(" · busca {a}s + anúncios {b}s", { a: ((t1 - t0) / 1000).toFixed(1), b: ((t2 - t1) / 1000).toFixed(1) });
    if (my !== state.token) return; // uma pesquisa mais nova já começou
    Object.assign(state, { searchId: res.id, ids: res.result || [], listings: first, total: res.total || 0 });
    recordCounts(localStorage, state.mods, state.props, res.total ?? 0);
    renderResults();
    setStatus(T("Liga {l}", { l: league }) + timing);
  } catch (e) {
    if (my !== state.token) return;
    el.results.innerHTML = `<div class="msg">${esc(Tmsg(e.message))}</div>`;
    if (e.retryAfter) blockedUntil = Date.now() + e.retryAfter * 1000;
    setStatus(T("Falha na pesquisa."));
  }
}

async function loadMore() {
  const my = state.token;
  if (loadingPage === my) return;
  const next = state.ids.slice(state.listings.length, state.listings.length + 10);
  if (!next.length) return;
  try {
    loadingPage = my;
    const page = await trade.listings(state.searchId, next);
    if (my !== state.token) return;
    state.listings = state.listings.concat(page);
    renderResults();
  } catch (e) {
    if (my === state.token) setStatus(Tmsg(e.message));
  } finally {
    if (loadingPage === my) loadingPage = null;
  }
}

const CUR = { exalted: "ex", divine: "div", chaos: "chaos", mirror: "mirror", annul: "annul", regal: "regal", alch: "alch" };

function renderResults() {
  if (!state.listings.length) {
    el.results.innerHTML = `<div class="msg">${T("Nenhum resultado com esses filtros.")}</div>`;
    return;
  }
  const rows = state.listings
    .map((e, i) => {
      const p = e.listing?.price;
      const price = p ? `${esc(p.amount)} ${esc(CUR[p.currency] || p.currency)}` : T("sem preço");
      const acc = e.listing?.account?.name || "";
      const marks = listingFlags(e.item).map((f) => `<span class="mk ${f.key}" title="${f.title}">${f.text}</span>`).join("");
      return `<tr data-i="${i}"><td class="c-pr ${esc(p?.currency || "")}">${price}</td><td class="c-lv">${e.item?.ilvl ?? ""}</td><td class="c-fl">${marks}</td><td class="c-ac">${esc(acc)}</td><td class="c-tm">${esc(timeAgo(e.listing?.indexed))}</td><td class="c-go">${e.listing?.fee != null ? `<button class="go" data-go="${i}" title="${T("Viajar para o hideout do vendedor (compra direta)")}">⌂</button>` : ""}</td></tr>`;
    })
    .join("");
  const more = state.ids.length > state.listings.length ? `<button class="more" id="more">${T("Carregar mais ({a} de {b})", { a: state.listings.length, b: state.ids.length })}</button>` : "";
  el.results.innerHTML =
    `<div class="msg">${esc(T("{n} resultados", { n: state.total }))}</div>` +
    `<table class="res"><thead><tr><th class="c-pr">${T("Preço")}</th><th class="c-lv">iLvl</th><th class="c-fl"></th><th>${T("Conta")}</th><th class="c-tm" style="text-align:right">${T("Anunciado")}</th><th class="c-go"></th></tr></thead><tbody>${rows}</tbody></table>` +
    more;
}
el.results.addEventListener("click", async (e) => {
  if (e.target.id === "more") return loadMore();
  const btn = e.target.closest("button.go");
  if (!btn) return;
  const entry = state.listings[Number(btn.dataset.go)];
  const token = entry?.listing?.hideout_token;
  if (!trade.hasSession()) return setStatus(T("Para viajar ao hideout, entre com sua conta em Opções → Geral → Conta do Path of Exile."));
  if (!token) return setStatus(T("O trade não mandou o token de hideout deste anúncio (a sessão pode ter expirado). Atualize a busca ou entre de novo em Opções."));
  const my = state.token;
  btn.disabled = true;
  setStatus(T("Pedindo para viajar ao hideout de {n}…", { n: entry.listing.account?.name || T("vendedor") }));
  try {
    await trade.hideout(token, el.league.value || "Standard", state.searchId);
    if (my === state.token) setStatus(T("Pedido enviado. Confira no jogo."));
  } catch (err) {
    if (my === state.token) setStatus(T("Não consegui viajar: {e}", { e: Tmsg(err.message) }));
  } finally {
    btn.disabled = false;
  }
});

/* ---------- tooltip com o item completo ---------- */
function fillValues(name, values, mode) {
  const vals = (values || []).map((v) => cleanMarkup(Array.isArray(v) ? v[0] : v));
  if (mode === 3) return name.replace(/%(\d+)/g, (_, n) => vals[Number(n)] ?? "");
  return vals.length ? `${name}: ${vals.join(", ")}` : name;
}

function tipHtml(entry) {
  const it = entry.item || {};
  const modsHtml = listingMods(it).map((m) => `<div class="m mod-${m.kind}">${KIND_TAG[m.kind] ? `<span class="kb k-${m.kind}">${KIND_TAG[m.kind]}</span> ` : ""}${esc(m.text)}</div>`).join("");
  const props = (it.properties || []).map((p) => `<div class="prop">${esc(fillValues(cleanMarkup(p.name || ""), p.values, p.displayMode))}</div>`).join("");
  const reqs = (it.requirements || []).map((p) => esc(fillValues(cleanMarkup(p.name || ""), p.values, p.displayMode))).join(", ");
  const socks = Array.isArray(it.sockets) && it.sockets.length ? `<div class="req">${T("Sockets de runa: {n}", { n: it.sockets.length })}</div>` : "";
  const mcount = modCountText(listingMods(it));
  const parts = [
    props,
    reqs ? `<div class="req">${T("Requer: {r}", { r: reqs })}</div>` : "",
    socks,
    modsHtml,
    mcount ? `<div class="modcount">${esc(mcount)}</div>` : "",
  ].filter(Boolean);
  const p = entry.listing?.price;
  const seller = entry.listing?.account?.name ? `${esc(entry.listing.account.name)}${p ? ` · ${esc(p.amount)} ${esc(CUR[p.currency] || p.currency)}` : ""}` : "";
  const states = [it.corrupted ? `<div class="corrupt">${T("Corrompido")}</div>` : "", it.duplicated ? `<div class="mirror">${T("Espelhado")}</div>` : ""].join("");
  return `<div class="tn rarity-${esc(it.rarity || "Normal")}">${esc(cleanMarkup(it.name || it.typeLine || ""))}</div>` +
    (it.name ? `<div class="tb">${esc(cleanMarkup(it.typeLine || ""))}</div>` : "") +
    parts.map((x) => `<div class="tsep"></div>${x}`).join("") +
    (states ? `<div class="tsep"></div>${states}` : "") +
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
tauri.event.listen("price-check", runPriceCheck);
tauri.event.listen("price-empty", () => {
  invalidate();
  setStatus(T("Nenhum item copiado. Passe o mouse sobre o item e use o atalho."));
});
function closePanel() { invalidate(); win.hide(); }
$("hide").addEventListener("click", closePanel);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });

loadFilters();
const leaguesReady = fillLeagueSelect(el.league, trade, defaultLeague, () => {
  invalidate();
  setStatus(T("Liga alterada. Consulte o item de novo."));
}).then(() => setStatus(T("Pronto.")));
