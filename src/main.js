import { parseItem, buildStatIndex, matchMods, findBaseType, cleanMarkup } from "./lib/parser.js";
import { buildQuery, shouldAutoSearch, priceText } from "./lib/query.js";
import { createTradeClient, baseTypesFrom, defaultLeague } from "./lib/trade.js";

const tauri = window.__TAURI__;
const { getVersion } = tauri.app;
const { listen } = tauri.event;
const { getCurrentWindow } = tauri.window;
const { LogicalSize } = tauri.dpi;
const win = getCurrentWindow();

const trade = createTradeClient((url, init) => tauri.http.fetch(url, init), localStorage);

const $ = (id) => document.getElementById(id);
const el = { panel: $("panel"), idle: $("idle"), item: $("item"), results: $("results"), tip: $("tip"), mods: $("mods"), status: $("status"), league: $("league"), search: $("search"), summary: $("summary") };

const W = 460;
let state = { item: null, mods: [], searchId: 0, listings: [] };
let data = null; // { statIndex, baseTypes }

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const setStatus = (t) => { el.status.textContent = t; };

/* ---------- tamanho da janela acompanha o conteúdo ---------- */
new ResizeObserver(() => {
  const h = Math.min(Math.ceil(el.panel.getBoundingClientRect().height) + 2, 720);
  win.setSize(new LogicalSize(W, h)).catch(() => {});
}).observe(el.panel);

/* ---------- dados do trade (stats, bases, ligas) ---------- */
async function loadData() {
  if (data) return data;
  setStatus("Carregando dados do trade…");
  const [stats, items] = await Promise.all([trade.stats(), trade.items()]);
  data = { statIndex: buildStatIndex(stats), baseTypes: baseTypesFrom(items) };
  return data;
}

async function loadLeagues() {
  try {
    const json = await trade.leagues();
    const ids = (json.result || []).map((l) => l.id);
    const saved = localStorage.getItem("league");
    el.league.innerHTML = ids.map((id) => `<option>${esc(id)}</option>`).join("");
    el.league.value = ids.includes(saved) ? saved : defaultLeague(json);
  } catch {
    el.league.innerHTML = "<option>Standard</option>";
  }
}
el.league.addEventListener("change", () => localStorage.setItem("league", el.league.value));

/* ---------- price check ---------- */
async function runPriceCheck() {
  el.idle.hidden = true;
  el.results.hidden = true;
  el.item.hidden = true;
  setStatus("Lendo o item…");

  let text = "";
  try { text = await tauri.clipboardManager.readText(); } catch {}
  let item = parseItem(text);
  if (!item) {
    el.idle.hidden = false;
    setStatus("Nenhum item copiado. Passe o mouse sobre o item e aperte Ctrl+D.");
    return;
  }

  try {
    const { statIndex, baseTypes } = await loadData();
    if (item.rarity === "Magic") item = { ...item, baseType: findBaseType(item.name, baseTypes) };
    state.item = item;
    state.mods = matchMods(item.mods, statIndex);
  } catch (e) {
    state.item = item;
    state.mods = [];
    setStatus(`Não consegui carregar os dados do trade: ${e.message}`);
  }
  renderItem();

  if (shouldAutoSearch(item)) await runSearch();
  else setStatus("Marque os mods e clique em Pesquisar.");
}

function renderItem() {
  const { item } = state;
  el.item.hidden = false;
  $("item-name").className = `item-name rarity-${item.rarity}`;
  $("item-name").textContent = item.name;
  $("item-base").textContent = [item.baseType !== item.name ? item.baseType : "", item.ilvl ? `iLvl ${item.ilvl}` : ""].filter(Boolean).join(" · ");

  el.mods.innerHTML = "";
  state.mods.forEach((m, i) => {
    const li = document.createElement("li");
    li.className = `mod${m.statId ? "" : " nomatch"}`;
    const kind = m.kind === "explicit" ? "" : m.kind;
    li.innerHTML = m.statId
      ? `<input type="checkbox" data-i="${i}" /><span class="kind">${esc(kind)}</span><span class="txt">${esc(m.text)}</span>` +
        (m.min !== null ? `<input type="number" data-min="${i}" value="${m.min}" />` : "")
      : `<span style="width:13px"></span><span class="kind">${esc(kind)}</span><span class="txt">${esc(m.text)}</span>`;
    el.mods.appendChild(li);
  });
  el.summary.textContent = state.mods.some((m) => m.statId) ? "" : "Sem mods filtráveis.";
}

el.mods.addEventListener("change", (e) => {
  const t = e.target;
  if (t.dataset.i !== undefined) {
    state.mods[Number(t.dataset.i)].enabled = t.checked;
    t.closest(".mod").classList.toggle("off", !t.checked);
  } else if (t.dataset.min !== undefined) {
    state.mods[Number(t.dataset.min)].min = t.value === "" ? null : Number(t.value);
  }
});

el.search.addEventListener("click", runSearch);

async function runSearch() {
  if (!state.item) return;
  el.search.disabled = true;
  el.results.hidden = false;
  el.results.innerHTML = `<div class="msg">Pesquisando…</div>`;
  setStatus("Pesquisando no trade…");
  try {
    const body = buildQuery(state.item, state.mods);
    const league = el.league.value || "Standard";
    const res = await trade.search(league, body);
    const entries = await trade.listings(res.id, res.result || []);
    state.listings = entries;
    renderResults(entries, res.total);
    setStatus(`Liga ${league}`);
  } catch (e) {
    el.results.innerHTML = `<div class="msg">${esc(e.message)}</div>`;
    setStatus("Falha na pesquisa.");
  } finally {
    el.search.disabled = false;
  }
}

function renderResults(entries, total) {
  if (!entries.length) {
    el.results.innerHTML = `<div class="msg">Nenhum resultado.</div>`;
    return;
  }
  el.results.innerHTML =
    `<div class="msg">${esc(total)} resultados (mostrando ${entries.length}, mais baratos primeiro)</div>` +
    entries
      .map((e, i) => {
        const it = e.item || {};
        const nm = cleanMarkup([it.name, it.typeLine].filter(Boolean).join(" "));
        return `<div class="row" data-i="${i}">${it.icon ? `<img src="${esc(it.icon)}" alt="" />` : ""}<span class="nm">${esc(nm)}</span><span class="lv">${it.ilvl ? esc(it.ilvl) : ""}</span><span class="pr">${esc(priceText(e.listing))}</span></div>`;
      })
      .join("");
}

/* ---------- tooltip com o item completo ---------- */
function fillValues(name, values, mode) {
  const vals = (values || []).map((v) => cleanMarkup(v[0]));
  if (mode === 3) return name.replace(/%(\d+)/g, (_, n) => vals[Number(n)] ?? "");
  return vals.length ? `${name}: ${vals.join(", ")}` : name;
}

function tipHtml(entry) {
  const it = entry.item || {};
  const block = (cls, arr) => (arr || []).map((m) => `<div class="${cls}">${esc(cleanMarkup(m))}</div>`).join("");
  const props = (it.properties || []).map((p) => `<div class="prop">${esc(fillValues(cleanMarkup(p.name), p.values, p.displayMode))}</div>`).join("");
  const reqs = (it.requirements || []).map((p) => esc(fillValues(cleanMarkup(p.name), p.values, p.displayMode))).join(", ");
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
  const seller = entry.listing?.account?.name ? `Vendedor: ${esc(entry.listing.account.name)}` : "";
  return `<div class="tn rarity-${esc(it.rarity || "Normal")}">${esc(cleanMarkup(it.name || it.typeLine || ""))}</div>` +
    (it.name ? `<div class="tb">${esc(cleanMarkup(it.typeLine || ""))}</div>` : "") +
    parts.map((p) => `<div class="sep"></div>${p}`).join("") +
    (seller ? `<div class="seller">${seller} · ${esc(priceText(entry.listing))}</div>` : "");
}

el.results.addEventListener("mouseover", (e) => {
  const row = e.target.closest(".row");
  if (!row) return;
  el.tip.innerHTML = tipHtml(state.listings[Number(row.dataset.i)]);
  el.tip.hidden = false;
});
el.results.addEventListener("mouseleave", () => { el.tip.hidden = true; });
el.results.addEventListener("mouseout", (e) => { if (!e.relatedTarget?.closest?.(".row")) el.tip.hidden = true; });

/* ---------- eventos gerais ---------- */
getVersion().then((v) => { $("version").textContent = `v${v}`; });
listen("update-status", (e) => setStatus(e.payload));
listen("price-check", () => { runPriceCheck(); });
$("hide").addEventListener("click", () => win.hide());
document.addEventListener("keydown", (e) => { if (e.key === "Escape") win.hide(); });

loadLeagues().then(() => setStatus("Pronto."));
