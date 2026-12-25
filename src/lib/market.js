import { T } from "./i18n.js";
// Preços de mercado (poe.ninja, API de economia do PoE2). Respostas em cache para não sobrecarregar o serviço.

const BASE = "https://poe.ninja/poe2/api/economy";
const UA = "OverlayPOE2 (+https://github.com/MiguelGiambastiani/OverlayPOE2)";
const OVERVIEW_TTL = 15 * 60 * 1000;
const LEAGUES_TTL = 6 * 60 * 60 * 1000;

export const MARKET_TYPES = [
  ["Currency", "Currency"],
  ["Essences", "Essences"],
  ["Delirium", "Delirium"],
  ["Breach", "Breach"],
  ["Abyss", "Abyss"],
  ["AtziriTemple", "Atziri's Temple"],
  ["Ritual", "Ritual"],
  ["Fragments", "Fragments"],
  ["Runes", "Runes"],
  ["SoulCores", "Soul Cores"],
  ["Idols", "Idols"],
  ["UncutGems", "Uncut Gems"],
  ["Expedition", "Expedition"],
  ["LineageSupportGems", "Lineage Gems"],
  ["Forgemarks", "Forgemarks"],
];

export function iconUrl(src) {
  if (!src || typeof src !== "string") return "";
  if (/^https?:\/\//i.test(src)) return src;
  if (src.startsWith("//")) return `https:${src}`;
  return `https://web.poecdn.com/${src.replace(/^\//, "")}`;
}

/** Histórico: aceita lista simples ou objeto ({ data|dataPoints|points|values, totalChange }). */
export function normalizeSpark(sp) {
  let pts = [];
  let change = null;
  if (Array.isArray(sp)) pts = sp;
  else if (sp && typeof sp === "object") {
    pts = sp.data || sp.dataPoints || sp.points || sp.values || Object.values(sp).find(Array.isArray) || [];
    if (typeof sp.totalChange === "number") change = sp.totalChange;
    else if (typeof sp.change === "number") change = sp.change;
  }
  pts = pts.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null));
  const real = pts.filter((v) => v !== null);
  if (change === null && real.length >= 2 && real[0] !== 0) change = ((real[real.length - 1] - real[0]) / Math.abs(real[0])) * 100;
  return { points: pts, change };
}

/** "greater-jewellers-orb" -> "Greater Jewellers Orb" (quando a API não traz o nome). */
export function prettify(id) {
  return String(id).replace(/[-_]+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Volume em unidades negociadas: o valor total (na moeda base) dividido pelo preço. */
function units(l) {
  if (l.volumePrimaryValue == null) return Math.max(0, Number(l.volume) || 0);
  const total = Number(l.volumePrimaryValue);
  const price = Number(l.primaryValue ?? l.value ?? 0);
  return price > 0 && Number.isFinite(total) ? Math.max(0, total / price) : 0;
}

/** Resposta do exchange overview -> { primary, primaryIcon, rows[] }. Tolerante a variações de formato. */
export function parseOverview(json) {
  const core = json?.core || {};
  const items = new Map();
  for (const it of [...(core.items || []), ...(Array.isArray(json?.items) ? json.items : [])]) if (it && it.id !== undefined) items.set(String(it.id), it);
  const primaryId = core.primary !== undefined ? String(core.primary) : "";
  const primary = items.get(primaryId) || {};
  const rows = [];
  for (const l of json?.lines || []) {
    const id = String(l.id ?? l.detailsId ?? "");
    if (!id) continue;
    const it = items.get(id) || {};
    const spark = normalizeSpark(l.sparkline ?? l.sparkLine);
    rows.push({
      id,
      name: it.name || l.name || prettify(id),
      icon: iconUrl(it.image || it.icon || l.icon),
      price: Number(l.primaryValue ?? l.value ?? 0),
      volume: units(l),
      change: spark.change,
      spark: spark.points,
    });
  }
  const icons = {};
  for (const [k, it] of items) icons[k] = iconUrl(it.image || it.icon);
  return { primary: primary.name || primaryId, primaryIcon: iconUrl(primary.image || primary.icon), rows, icons };
}

export function formatNum(n) {
  if (!Number.isFinite(n)) return "–";
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(abs >= 1e4 ? 1 : 2).replace(/\.?0+$/, "")}K`;
  if (abs >= 100) return String(Math.round(n));
  if (abs >= 10) return n.toFixed(1).replace(/\.0$/, "");
  return n.toFixed(2).replace(/\.?0+$/, "");
}

/** Preço na moeda base; abaixo de 1 mostra "quantos por 1 da base" (ex.: 3,13 ↔ 1). */
export function formatPrice(price) {
  if (!(price > 0)) return { text: "–", inverted: false };
  if (price >= 1) return { text: formatNum(price), inverted: false };
  return { text: `${formatNum(1 / price)} ↔ 1`, inverted: true };
}

export function formatChange(c) {
  if (c === null || c === undefined || !Number.isFinite(c)) return "";
  return `${c > 0 ? "+" : ""}${formatNum(c)}%`;
}

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Escolhe a liga do poe.ninja que corresponde à liga do trade (a primeira só quando nenhuma foi escolhida). */
export function pickLeague(leagues, wanted) {
  const list = (Array.isArray(leagues) ? leagues : leagues?.leagues || []).map((l) => (typeof l === "string" ? { id: l, name: l } : l));
  if (!list.length) return null;
  const w = norm(wanted || "").replace(/\bthe\b/g, "").replace(/\s+/g, " ").trim();
  const hit = list.find((l) => norm(l.id || l.name).replace(/\bthe\b/g, "").replace(/\s+/g, " ").trim() === w);
  if (w && !hit) return null;
  const chosen = hit || list[0];
  return chosen.id || chosen.name;
}

export function sortRows(rows, key = "price", dir = -1) {
  const val = (r) => (key === "name" ? r.name.toLowerCase() : key === "change" ? r.change ?? -Infinity : key === "volume" ? r.volume : r.price);
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
}

export function createMarketClient(fetchFn, storage) {
  const pending = new Map();
  let until = 0;
  const paused = () => Object.assign(new Error(T("O poe.ninja pediu uma pausa. Tente de novo em alguns minutos.")), { status: 429 });
  function get(url, key, ttl) {
    if (!pending.has(key)) pending.set(key, load(url, key, ttl).finally(() => pending.delete(key)));
    return pending.get(key);
  }
  async function load(url, key, ttl) {
    try {
      const saved = JSON.parse(storage.getItem(key) || "null");
      if (saved && Date.now() - saved.t < ttl) return { data: saved.data, t: saved.t };
    } catch {}
    try { until = Math.max(until, Number(storage.getItem("market:pause")) || 0); } catch {}
    if (Date.now() < until) throw paused();
    const res = await fetchFn(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 429) {
      const retry = res.headers?.get("retry-after");
      const deadline = Number(retry) > 0 ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
      until = Math.max(until, deadline > Date.now() ? deadline : Date.now() + 120000);
      try { storage.setItem("market:pause", String(until)); } catch {}
      throw paused();
    }
    if (!res.ok) throw new Error(T("O poe.ninja respondeu HTTP {s}.", { s: res.status }));
    const data = await res.json();
    const t = Date.now();
    try { storage.setItem(key, JSON.stringify({ t, data })); } catch {}
    return { data, t };
  }
  return {
    async league(wanted) {
      const { data } = await get(`${BASE}/leagues`, "market:leagues", LEAGUES_TTL);
      const id = pickLeague(data, wanted);
      if (!id) throw new Error(T("Liga indisponível no poe.ninja."));
      return id;
    },
    async overview(league, type) {
      const url = `${BASE}/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`;
      const { data, t } = await get(url, `market:${league}:${type}`, OVERVIEW_TTL);
      return { ...parseOverview(data), updated: t };
    },
  };
}

export function sparkSvg(points, change) {
  const pts = (points || []).filter((v) => v !== null);
  if (pts.length < 2) return "";
  const w = 80, h = 26;
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const d = pts.map((v, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
  const color = change == null ? "#9a8f7e" : change >= 0 ? "#7fd28a" : "#e5604f";
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

