import { parseItem, buildStatIndex, matchMods, findBaseType, cleanMarkup, buildFilterIndex, matchProps, resolveBase, mergeSameStat } from "./lib/parser.js";
import { buildQuery, shouldAutoSearch, applyQuickSearch } from "./lib/query.js";
import { createTradeClient, baseTypesFrom, defaultLeague } from "./lib/trade.js";
import { modText, timeAgo, listingMods, listingFlags, modCountText } from "./lib/format.js";
import { OPTIONS, getSetting, setSetting, fillSelect, fillLeagueSelect } from "./lib/settings.js";

const tauri = window.__TAURI__;
const win = tauri.window.getCurrentWindow();
const { LogicalSize, LogicalPosition } = tauri.dpi;

// Raros e mágicos só pesquisam no botão (cada clique em mod não gasta consulta do trade).
let autoSearching = false;
let timer = null;
let blockedUntil = 0;
let lastSearch = 0;
const trade = createTradeClient((url, init) => tauri.http.fetch(url, init), localStorage);

const $ = (id) => document.getElementById(id);
const el = { panel: $("panel"), content: $("content"), card: $("card"), lines: $("lines"), controls: $("controls"), results: $("results"), tip: $("tip"), status: $("status"), league: $("league"), search: $("search") };

const W = 440;
const maxH = Math.floor(window.screen.availHeight * 0.92);
el.panel.style.maxHeight = `${maxH - 2}px`;

const state = { item: null, mods: [], props: [], searchId: "", ids: [], listings: [], total: 0, token: 0, anyBase: false, rarityOn: true, broad: false };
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
    if (state.item && autoSearching) scheduleSearch(150);
  });
}

/* ---------- price check ---------- */
async function showOverlay() {
  // ajusta a altura antes de mostrar, para não aparecer com o tamanho da vez anterior
  const h = Math.min(Math.ceil(el.panel.getBoundingClientRect().height) + 2, maxH);
  await win.setSize(new LogicalSize(W, h)).catch(() => {});
  await win.show().catch(() => {});
  tauri.core.invoke("restore_game_focus").catch(() => {}); // o teclado volta para o jogo; clique no overlay para usá-lo
}

async function runPriceCheck() {
  let text = "";
  try { text = await tauri.clipboardManager.readText(); } catch {}
  let item = parseItem(text);
  state.rawText = text;
  try {
    localStorage.setItem("pclog", JSON.stringify({ quando: new Date().toISOString(), copiado: text.length, item: Boolean(item), inicio: text.slice(0, 80) }));
    // guarda os 6 últimos textos copiados (para conferir idiomas/formatos novos)
    const raw = JSON.parse(localStorage.getItem("pcraw") || "[]");
    raw.unshift(text.slice(0, 3500));
    localStorage.setItem("pcraw", JSON.stringify(raw.slice(0, 6)));
  } catch {}
  if (!item && /^-{8}$/m.test(text) && text.length > 40) {
    // Veio um item, mas num idioma que o price check ainda não lê (ex.: jogo em português)
    state.item = null;
    el.card.hidden = true;
    el.controls.hidden = true;
    el.results.hidden = true;
    await showOverlay();
    setStatus("O jogo está em outro idioma. O price check só lê itens em inglês: no Path of Exile 2, vá em Opções → Idioma, escolha English e reinicie o jogo.");
    return;
  }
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
  state.anyBase = false;
  state.rarityOn = true;
  state.broad = false;
  state.token++;
  try {
    const { statIndex, baseTypes, knownBases, filterIndex } = await loadData();
    if (item.rarity === "Magic") item = { ...item, baseType: findBaseType(item.name, baseTypes) };
    item = resolveBase(item, knownBases, filterIndex);
    state.mods = mergeSameStat(matchMods(item.mods, statIndex, { local: item.hasLocal }));
    state.props = matchProps(item.props, filterIndex);
  } catch (e) {
    state.mods = [];
    state.props = matchProps(item.props, { byLabel: new Map(), categories: new Map() });
    setStatus(`Não consegui carregar os dados do trade: ${e.message}`);
  }
  state.item = item;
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
  await showOverlay();
  await searching;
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
  const pb = $("plate-base");
  const canToggle = !!(it.anyCategory && it.baseType && it.rarity !== "Unique");
  if (canToggle) {
    pb.className = `plate-base tog ${state.anyBase ? "off" : "on"}`;
    pb.innerHTML = `<span class="bchk">${state.anyBase ? "" : "✔"}</span>${esc(shownBase)}`;
    pb.title = state.anyBase ? "Desmarcado: pesquisa qualquer item dessa categoria. Clique para pesquisar só esta base." : "Marcado: pesquisa só esta base. Clique para pesquisar toda a categoria.";
  } else {
    pb.className = "plate-base";
    pb.textContent = it.name !== shownBase ? shownBase : "";
    pb.title = "";
  }
  const mc = modCountText(state.mods);
  $("modcount").textContent = mc;
  $("modcount").hidden = !mc;
  const br = $("broad");
  br.hidden = !mc;
  br.innerHTML = `<span class="bchk">${state.broad ? "✔" : ""}</span>Busca ampla (−10%)`;
  br.className = `broad tog ${state.broad ? "on" : "off"}`;
  br.title = "Aceita valores até 10% menores nos modificadores marcados, para achar anúncios parecidos.";
  const flags = [it.corrupted ? `<span class="flag corrupted">Corrompido</span>` : "", it.mirrored ? `<span class="flag mirrored">Espelhado</span>` : ""].join("");
  $("flags").innerHTML = flags;
  $("flags").hidden = !flags;
  renderLines();
}

const KIND_TAG = { desecrated: "DES", fractured: "FRAC", crafted: "CRAFT" };
const KIND_NAME = { desecrated: "Desecrated", fractured: "Fractured", crafted: "Crafted" };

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

function renderLines() {
  const it = state.item;
  const head = {};
  const rest = [];
  state.props.forEach((p, i) => (HEAD_LABELS.has(p.label) && !isWaystoneItem(it) ? (head[p.label] = [p, i]) : rest.push([p, i])));
  const propCell = ([p, i], full) => {
    const end = p.enabled && p.min !== null ? `<input class="min" type="number" data-pmin="${i}" value="${p.min}" title="Valor mínimo" />` : "";
    const title = p.filterId ? "Clique para pesquisar por este status" : "O trade não tem filtro para este status";
    return `<div class="line k-prop hc${full ? " full" : ""}${p.filterId ? " can" : ""}${p.enabled ? " on" : ""}" data-p="${i}" title="${title}"><span class="lt">${esc(p.text)}</span><span class="lend">${end}</span></div>`;
  };
  const rarityOk = ["Rare", "Magic", "Normal"].includes(it.rarity) && it.ilvl !== null;
  const rarityCell = rarityOk
    ? `<div class="line k-prop hc can${isWaystoneItem(it) ? " full rar-c" : ""}${state.rarityOn ? " on" : ""}" data-rar="1" title="Marcado: só ${esc(it.rarity)}. Desmarcado: qualquer raridade que não seja única."><span class="lt">Rarity: ${esc(it.rarity)}</span><span class="lend"></span></div>`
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
    const g = groupOf(m.kind);
    if (prev !== null && g !== prev) html += `<div class="sep"></div>`;
    prev = g;
    const tier = m.tier ? `<span class="tier ${m.affix || ""} t${Math.min(m.tier, 9)}" title="${esc(m.modName || "")} · tier ${m.tier}">${m.tierLabel || `${m.affix || ""}${m.tier}`}</span>` : "";
    let badge = "";
    if (KIND_TAG[m.kind]) {
      const tog = m.normalId ? " tog" : "";
      const off = m.asNormal ? " off" : "";
      const name = KIND_NAME[m.kind];
      const title = m.normalId
        ? (m.asNormal ? `${name}: pesquisando como mod normal. Clique para pesquisar só ${name}.` : `${name}: clique para pesquisar como mod normal (qualquer um).`)
        : name;
      badge = `<span class="kb k-${m.kind}${tog}${off}" data-toggle="${i}" title="${esc(title)}">${KIND_TAG[m.kind]}</span>`;
    }
    const roll = m.range ? `Roll ${fmt(m.range[0])}–${fmt(m.range[1])}` : "";
    const end = m.enabled && m.min !== null
      ? `<input class="min" type="number" data-min="${i}" value="${m.min}" title="Valor mínimo. ${roll}" />`
      : m.range ? `<span class="rng">${fmt(m.range[0])}–${fmt(m.range[1])}</span>` : "";
    html += `<div class="line k-${esc(m.kind)}${m.statId ? " can" : ""}${m.enabled ? " on" : ""}" data-i="${i}"><span class="lside">${tier}${badge}</span><span class="lt">${esc(m.text)}</span><span class="lend">${end}</span></div>`;
  });
  el.lines.innerHTML = html;
}

$("broad").addEventListener("click", () => {
  state.broad = !state.broad;
  renderCard();
});

$("plate-base").addEventListener("click", () => {
  if (!$("plate-base").classList.contains("tog")) return;
  state.anyBase = !state.anyBase;
  renderCard();
});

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
el.lines.addEventListener("input", (e) => {
  const t = e.target;
  const value = t.value === "" ? null : Number(t.value);
  if (t.dataset.pmin !== undefined) state.props[Number(t.dataset.pmin)].min = value;
  else if (t.dataset.min !== undefined) state.mods[Number(t.dataset.min)].min = value;
  else return;
  if (autoSearching) scheduleSearch(900);
});

/* ---------- diagnóstico (o menu copia isto para colar no chat) ---------- */
function saveDiag(body, res) {
  try {
    const diag = {
      quando: new Date().toISOString(),
      textoCopiado: state.rawText,
      status: state.props.map((p) => [p.label, p.value, p.filterId, p.group]),
      mods: state.mods.map((m) => [m.kind, m.text, m.statId, m.normalId, m.affix, m.tier]),
      busca: body,
      resposta: { total: res.total, id: res.id },
      primeirosAnuncios: state.listings.slice(0, 2),
    };
    localStorage.setItem("diag", JSON.stringify(diag).slice(0, 60000));
  } catch {}
}

/* ---------- pesquisa ---------- */

function scheduleSearch(ms = 700) {
  clearTimeout(timer);
  timer = setTimeout(runSearch, ms);
}
el.search.addEventListener("click", () => { clearTimeout(timer); runSearch(); });

async function runSearch() {
  if (!state.item) return;
  const now = Date.now();
  if (now < blockedUntil) return setStatus(`O trade pediu uma pausa. Espere ${Math.ceil((blockedUntil - now) / 1000)} s.`);
  if (now - lastSearch < 1500) return; // evita pesquisas coladas (clique duplo)
  lastSearch = now;
  const my = ++state.token;
  let timing = "";
  el.results.hidden = false;
  el.results.innerHTML = `<div class="msg">Pesquisando…</div>`;
  setStatus("Pesquisando no trade…");
  try {
    const body = buildQuery(state.item, state.mods, { status: getSetting("status"), currency: getSetting("currency"), indexed: getSetting("indexed"), anyBase: state.anyBase, rarityOn: state.rarityOn, broad: state.broad }, state.props);
    const league = el.league.value || "Standard";
    const t0 = performance.now();
    const res = await trade.search(league, body);
    const t1 = performance.now();
    if (my === state.token) el.results.innerHTML = `<div class="msg">${esc(res.total || 0)} resultados. Carregando anúncios…</div>`;
    const first = await trade.listings(res.id, (res.result || []).slice(0, 10));
    const t2 = performance.now();
    timing = ` · busca ${((t1 - t0) / 1000).toFixed(1)}s + anúncios ${((t2 - t1) / 1000).toFixed(1)}s`;
    if (my !== state.token) return; // uma pesquisa mais nova já começou
    Object.assign(state, { searchId: res.id, ids: res.result || [], listings: first, total: res.total || 0 });
    saveDiag(body, res);
    renderResults();
    setStatus(`Liga ${league}${timing}`);
  } catch (e) {
    if (my !== state.token) return;
    el.results.innerHTML = `<div class="msg">${esc(e.message)}</div>`;
    if (e.retryAfter) blockedUntil = Date.now() + e.retryAfter * 1000;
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
      const marks = listingFlags(e.item).map((f) => `<span class="mk ${f.key}" title="${f.title}">${f.text}</span>`).join("");
      return `<tr data-i="${i}"><td class="c-pr ${esc(p?.currency || "")}">${price}</td><td class="c-lv">${e.item?.ilvl ?? ""}</td><td class="c-fl">${marks}</td><td class="c-ac">${esc(acc)}</td><td class="c-tm">${esc(timeAgo(e.listing?.indexed))}</td><td class="c-go">${e.listing?.fee != null ? `<button class="go" data-go="${i}" title="Viajar para o hideout do vendedor (compra direta)">⌂</button>` : ""}</td></tr>`;
    })
    .join("");
  const more = state.ids.length > state.listings.length ? `<button class="more" id="more">Carregar mais (${state.listings.length} de ${state.ids.length})</button>` : "";
  el.results.innerHTML =
    `<div class="msg">${esc(state.total)} resultados</div>` +
    `<table class="res"><thead><tr><th class="c-pr">Preço</th><th class="c-lv">iLvl</th><th class="c-fl"></th><th>Conta</th><th class="c-tm" style="text-align:right">Anunciado</th><th class="c-go"></th></tr></thead><tbody>${rows}</tbody></table>` +
    more;
}
el.results.addEventListener("click", async (e) => {
  if (e.target.id === "more") return loadMore();
  const btn = e.target.closest("button.go");
  if (!btn) return;
  const entry = state.listings[Number(btn.dataset.go)];
  const token = entry?.listing?.hideout_token;
  if (!trade.hasSession()) return setStatus("Para viajar ao hideout, entre com sua conta em Opções → Conta do Path of Exile.");
  if (!token) return setStatus("O trade não mandou o token de hideout deste anúncio (a sessão pode ter expirado). Atualize a busca ou entre de novo em Opções.");
  btn.disabled = true;
  setStatus(`Pedindo para viajar ao hideout de ${entry.listing.account?.name || "vendedor"}…`);
  try {
    await trade.hideout(token, el.league.value || "Standard", state.searchId);
    setStatus("Pedido enviado. Confira no jogo.");
  } catch (err) {
    setStatus(`Não consegui viajar: ${err.message}`);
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
  const socks = Array.isArray(it.sockets) && it.sockets.length ? `<div class="req">Sockets de runa: ${it.sockets.length}</div>` : "";
  const mcount = modCountText(listingMods(it));
  const parts = [
    props,
    reqs ? `<div class="req">Requer: ${reqs}</div>` : "",
    socks,
    modsHtml,
    mcount ? `<div class="modcount">${esc(mcount)}</div>` : "",
  ].filter(Boolean);
  const p = entry.listing?.price;
  const seller = entry.listing?.account?.name ? `${esc(entry.listing.account.name)}${p ? ` · ${esc(p.amount)} ${esc(CUR[p.currency] || p.currency)}` : ""}` : "";
  const states = [it.corrupted ? `<div class="corrupt">Corrompido</div>` : "", it.duplicated ? `<div class="mirror">Espelhado</div>` : ""].join("");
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
tauri.event.listen("update-status", (e) => setStatus(e.payload));
tauri.event.listen("price-check", () => { runPriceCheck(); });
$("hide").addEventListener("click", () => win.hide());
document.addEventListener("keydown", (e) => { if (e.key === "Escape") win.hide(); });

loadFilters();
fillLeagueSelect(el.league, trade, defaultLeague).then(() => setStatus("Pronto."));
