import { MARKET_TYPES, createMarketClient, formatPrice, formatNum, formatChange, sortRows, iconUrl } from "./lib/market.js";
import { getSetting } from "./lib/settings.js";

const FAV_KEY = "market:favs";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function loadFavs() {
  try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY) || "[]")); } catch { return new Set(); }
}
function saveFavs(set) {
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...set])); } catch {}
}

function sparkSvg(points, change) {
  const pts = (points || []).filter((v) => v !== null);
  if (pts.length < 2) return "";
  const w = 80, h = 26;
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const d = pts.map((v, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
  const color = change == null ? "#9a8f7e" : change >= 0 ? "#7fd28a" : "#e5604f";
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export function initMarket({ fetchFn, $ }) {
  const client = createMarketClient(fetchFn, localStorage);
  const favs = loadFavs();
  let leagueP = null;
  let current = "Currency";
  let rowsNow = [];
  let primaryNow = {};
  let sort = { key: "price", dir: -1 };
  const favKey = (type, id) => `${type}|${id}`;
  let refs = null; // preço do chaos e do exalted em divine + ícones
  const getRefs = async () => {
    if (refs) return refs;
    const ov = await client.overview(await getLeague(), "Currency");
    const val = (id) => ov.rows.find((r) => r.id === id)?.price || 0;
    refs = { chaos: val("chaos"), exalted: val("exalted"), icons: ov.icons || {} };
    return refs;
  };
  async function showRate() {
    try {
      refs = null;
      const r = await getRefs();
      if (!(r.exalted > 0)) return;
      const ic = (k) => (r.icons[k] ? `<img src="${esc(r.icons[k])}" alt="" />` : "");
      $("rate").innerHTML = `1 ${ic("divine")} <span class="eq">↔</span> ${esc(formatNum(1 / r.exalted))} ${ic("exalted")}`;
      $("rate").title = "Valor do Divine em Exalted (poe.ninja)";
      $("rate").hidden = false;
    } catch {}
  }
  setTimeout(showRate, 1500);
  setInterval(showRate, 15 * 60 * 1000 + 5000);
  const getLeague = () => (leagueP ||= client.league(getSetting("league")).catch((e) => { leagueP = null; throw e; }));

  const typesBox = $("mk-types");
  const catIcon = (id) => { try { return localStorage.getItem(`market:cat:${id}`) || ""; } catch { return ""; } };
  const icoHtml = (id) => (catIcon(id) ? `<img src="${esc(catIcon(id))}" alt="" />` : "◆");
  const paintIcons = () => typesBox.querySelectorAll(".sub").forEach((b) => (b.querySelector(".ico").innerHTML = icoHtml(b.dataset.mk)));
  typesBox.innerHTML = MARKET_TYPES.map(([id, label]) => `<button class="sub" data-mk="${id}"><span class="ico"></span>${esc(label)}</button>`).join("");
  paintIcons();
  // guarda o ícone do item mais negociado de cada categoria (uma vez só)
  function rememberIcon(type, rows) {
    if (catIcon(type)) return;
    const best = [...rows].filter((r) => r.icon).sort((a, b) => b.volume * b.price - a.volume * a.price)[0];
    if (best) { try { localStorage.setItem(`market:cat:${type}`, best.icon); } catch {} paintIcons(); }
  }
  let filling = false;
  async function fillIcons() {
    if (filling) return;
    filling = true;
    const league = await getLeague().catch(() => null);
    for (const [id] of MARKET_TYPES) {
      if (!league || catIcon(id)) continue;
      try { rememberIcon(id, (await client.overview(league, id)).rows); } catch {}
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  const subs = () => document.querySelectorAll("#subnav .sub");

  function setActive() {
    subs().forEach((b) => b.classList.toggle("active", b.dataset.mk === current));
  }

  function timeText(t) {
    return new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }

  const img = (src) => (src ? `<img src="${esc(src)}" alt="" />` : "");
  /** Divine a partir de 2 divine; abaixo disso chaos; abaixo de 2 chaos, exalted. */
  function priceHtml(r) {
    const one = (text, icon) => `<span class="pr">${esc(text)}${img(icon)}</span>`;
    if (!refs || !(refs.chaos > 0) || !(refs.exalted > 0) || r.price >= 2) return one(formatPrice(r.price).text, primaryNow.icon);
    const c = r.price / refs.chaos;
    if (c >= 2) return one(formatPrice(c).text, refs.icons.chaos);
    return one(formatPrice(r.price / refs.exalted).text, refs.icons.exalted);
  }

  function rowHtml(r, type) {
    const on = favs.has(favKey(type, r.id));
    const ch = r.change;
    const cls = ch == null ? "muted" : ch >= 0 ? "up" : "down";
    return `<tr class="r" data-id="${esc(r.id)}" data-type="${esc(r.type || type)}">
      <td class="c-item"><div class="it">${r.icon ? `<img src="${esc(r.icon)}" alt="" loading="lazy" />` : ""}<span title="${esc(r.name)}">${esc(r.name)}</span></div></td>
      <td class="c-price">${priceHtml(r)}</td>
      <td class="c-vol">${esc(formatNum(r.volume))}</td>
      <td class="c-his">${sparkSvg(r.spark, ch)}<span class="${cls}">${esc(formatChange(ch))}</span></td>
      <td class="c-act"><button class="star${on ? " on" : ""}" title="Favoritar">${on ? "★" : "☆"}</button></td></tr>`;
  }

  function renderTable() {
    const q = $("mk-q").value.trim().toLowerCase();
    let rows = rowsNow.filter((r) => !q || r.name.toLowerCase().includes(q));
    rows = sortRows(rows, sort.key, sort.dir);
    const arrow = (k) => (sort.key === k ? (sort.dir < 0 ? " ▾" : " ▴") : "");
    const body = rows.length ? rows.map((r) => rowHtml(r, current)).join("") : `<tr><td colspan="5" class="empty">Nenhum item.</td></tr>`;
    $("mk-table").innerHTML = `<table class="mk"><thead><tr>
      <th class="c-item" data-sort="name">Item${arrow("name")}</th><th class="c-price" data-sort="price">Preço${arrow("price")}</th>
      <th class="c-vol" data-sort="volume">Volume 24h${arrow("volume")}</th><th class="c-his" data-sort="change">Histórico${arrow("change")}</th><th class="c-act"></th></tr></thead><tbody>${body}</tbody></table>`;
  }

  async function load(type) {
    $("mk-table").innerHTML = `<p class="muted" style="padding:14px">Carregando…</p>`;
    const league = await getLeague();
    const [ov] = await Promise.all([client.overview(league, type), getRefs().catch(() => null)]);
    return { league, ov };
  }

  async function show(type) {
    current = type;
    setActive();
    const isFav = type === "__fav";
    $("mk-title").textContent = isFav ? "Favoritos" : (MARKET_TYPES.find((t) => t[0] === type) || [, type])[1];
    $("mk-sub").textContent = "";
    $("mk-q").value = "";
    try {
      if (!isFav) {
        const { league, ov } = await load(type);
        rowsNow = ov.rows;
        rememberIcon(type, ov.rows);
        fillIcons();
        primaryNow = { icon: ov.primaryIcon };
        $("mk-sub").textContent = `7d · ${league} · atualizado ${timeText(ov.updated)}`;
        renderTable();
        return;
      }
      const wanted = [...new Set([...favs].map((k) => k.split("|")[0]))];
      if (!wanted.length) {
        rowsNow = [];
        $("mk-table").innerHTML = `<p class="muted" style="padding:14px">Nenhum favorito ainda. Clique na estrela de um item.</p>`;
        return;
      }
      const league = await getLeague();
      await getRefs().catch(() => null);
      const all = [];
      for (const t of wanted) {
        const ov = await client.overview(league, t);
        primaryNow = { icon: ov.primaryIcon };
        for (const r of ov.rows) if (favs.has(favKey(t, r.id))) all.push({ ...r, type: t });
      }
      rowsNow = all;
      $("mk-sub").textContent = `7d · ${league}`;
      renderTable();
    } catch (e) {
      $("mk-table").innerHTML = `<p class="err" style="padding:14px">${esc(e.message || e)}</p>`;
    }
  }

  typesBox.addEventListener("click", (e) => { const b = e.target.closest(".sub"); if (b) show(b.dataset.mk); });
  document.querySelector('#subnav [data-mk="__fav"]').addEventListener("click", () => show("__fav"));
  $("mk-q").addEventListener("input", renderTable);
  $("mk-table").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort]");
    if (th) {
      const k = th.dataset.sort;
      sort = { key: k, dir: sort.key === k ? -sort.dir : k === "name" ? 1 : -1 };
      return renderTable();
    }
    const star = e.target.closest(".star");
    if (!star) return;
    const tr = star.closest("tr");
    const key = favKey(tr.dataset.type, tr.dataset.id);
    favs.has(key) ? favs.delete(key) : favs.add(key);
    saveFavs(favs);
    if (current === "__fav") rowsNow = rowsNow.filter((r) => favs.has(favKey(r.type, r.id)));
    renderTable();
  });

  /* início: mais subiram / caíram (Currency) */
  const mini = (r) => `<div class="mrow">${r.icon ? `<img src="${esc(r.icon)}" alt="" />` : ""}<span class="nm" title="${esc(r.name)}">${esc(r.name)}</span><span class="mp">${priceHtml(r)}</span><span class="${r.change >= 0 ? "up" : "down"}">${esc(formatChange(r.change))}</span></div>`;
  async function home() {
    try {
      const league = await getLeague();
      const [ov] = await Promise.all([client.overview(league, "Currency"), getRefs().catch(() => null)]);
      primaryNow = { icon: ov.primaryIcon };
      const mv = ov.rows.filter((r) => r.change != null && r.volume > 0);
      const sorted = sortRows(mv, "change", -1);
      $("home-up").innerHTML = sorted.slice(0, 5).map(mini).join("") || `<p class="muted">Sem dados.</p>`;
      $("home-down").innerHTML = sorted.slice(-5).reverse().map(mini).join("") || `<p class="muted">Sem dados.</p>`;
    } catch (e) {
      $("home-up").innerHTML = $("home-down").innerHTML = `<p class="muted">${esc(e.message || e)}</p>`;
    }
    const favRows = [...favs].slice(0, 5).map((k) => k.split("|")[1]);
    if (favRows.length) $("home-favs").innerHTML = favRows.map((id) => `<div class="mrow"><span class="nm">${esc(id)}</span></div>`).join("");
  }

  return { show, home, current: () => current };
}
