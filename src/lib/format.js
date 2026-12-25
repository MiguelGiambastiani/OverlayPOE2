import { T } from "./i18n.js";
import { cleanMarkup } from "./parser.js";

/** Texto de um mod vindo da API: aceita string ou objeto (o formato já variou). */
export function modText(m) {
  if (m === null || m === undefined) return "";
  if (typeof m === "string") return cleanMarkup(m);
  if (typeof m === "object") {
    for (const k of ["text", "display", "description", "name", "mod", "line", "label"]) {
      if (typeof m[k] === "string" && m[k]) return cleanMarkup(m[k]);
    }
    return JSON.stringify(m).slice(0, 160); // formato desconhecido: mostra o dado bruto
  }
  return String(m);
}

export function timeAgo(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return T("agora");
  if (min < 60) return T("{n} min atrás", { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return T("{n}h atrás", { n: h });
  return T("{n}d atrás", { n: Math.round(h / 24) });
}

/** Grupos de mods de um anúncio, na ordem em que o jogo mostra. */
export const MOD_GROUPS = [
  ["enchantMods", "enchant"],
  ["implicitMods", "implicit"],
  ["runeMods", "rune"],
  ["craftedMods", "crafted"],
  ["fracturedMods", "fractured"],
  ["desecratedMods", "desecrated"],
  ["explicitMods", "explicit"],
];

const SPECIAL = new Set(["desecrated", "fractured", "crafted"]);

/** Tipo de um mod de anúncio: o trade pode listar tudo em explicitMods e marcar o tipo em domain/hash. */
export function modKind(m, groupKind) {
  if (m && typeof m === "object") {
    const d = String(m.domain || "").toLowerCase();
    if (SPECIAL.has(d)) return d;
    const h = String(m.hash || "").match(/^stat\.(\w+?)\./);
    if (h && SPECIAL.has(h[1])) return h[1];
  }
  return groupKind;
}

/** Mods do anúncio já classificados e sem repetição, na ordem do jogo: [{ kind, text }]. */
export function listingMods(item) {
  const it = item || {};
  const seen = new Map();
  const out = [];
  for (const [field, groupKind] of MOD_GROUPS) {
    for (const m of it[field] || []) {
      const text = modText(m);
      const kind = modKind(m, groupKind);
      const prev = seen.get(text);
      if (prev) {
        if (SPECIAL.has(kind) && !SPECIAL.has(prev.kind)) prev.kind = kind;
        continue;
      }
      const tier = m && typeof m === "object" ? String(m.mods?.[0]?.tier || "") : "";
      const name = m && typeof m === "object" ? String(m.mods?.[0]?.name || "") : "";
      const row = { kind, text, affix: /^[PS]/.test(tier) ? tier[0] : null, gid: name && tier ? `${name}|${tier}` : null };
      seen.set(text, row);
      out.push(row);
    }
  }
  const rank = (k) => MOD_GROUPS.findIndex(([, g]) => g === k);
  return out.sort((a, b) => rank(a.kind) - rank(b.kind));
}

/** Marcas de um anúncio: sockets, corrompido, espelhado, fractured, desecrated, crafted. */
export function listingFlags(item) {
  const it = item || {};
  const kinds = new Set(listingMods(it).map((m) => m.kind));
  const out = [];
  const socks = Array.isArray(it.sockets) ? it.sockets.length : 0;
  if (socks) out.push({ key: "sock", text: `◇${socks}`, title: T("Encaixes: {n}", { n: socks }) });
  if (it.corrupted) out.push({ key: "corrupted", text: "C", title: T("Corrompido") });
  if (it.duplicated) out.push({ key: "mirrored", text: "E", title: T("Espelhado") });
  if (it.fractured || kinds.has("fractured")) out.push({ key: "fractured", text: "F", title: T("Tem mod fractured") });
  if (it.desecrated || kinds.has("desecrated")) out.push({ key: "desecrated", text: "D", title: T("Tem mod desecrated") });
  if (kinds.has("crafted")) out.push({ key: "crafted", text: "Cr", title: T("Tem mod crafted") });
  return out;
}

const AFFIX_KINDS = new Set(["explicit", "desecrated", "fractured", "crafted"]);

/** "6 modificadores · 3 prefixos · 3 sufixos". Mods híbridos (várias linhas, um cabeçalho) contam uma vez. */
export function modCountText(rows) {
  const seen = new Set();
  const list = [];
  for (const r of rows || []) {
    if (!AFFIX_KINDS.has(r.kind)) continue;
    if (r.gid) {
      if (seen.has(r.gid)) continue;
      seen.add(r.gid);
    }
    list.push(r);
  }
  if (!list.length) return "";
  const p = list.filter((r) => r.affix === "P").length;
  const s = list.filter((r) => r.affix === "S").length;
  let t = T(list.length === 1 ? "{n} modificador" : "{n} modificadores", { n: list.length });
  if (p + s === list.length) t += ` · ${p} ${T(p === 1 ? "prefixo" : "prefixos")} · ${s} ${T(s === 1 ? "sufixo" : "sufixos")}`;
  return t;
}

const propertyNames = { "Item Level": "Nível do Item", "Requires Level": "Requer Nível", Quality: "Qualidade" };
export function propertyLabel(p) {
  if (p.label === "Sockets") return T("Encaixes: {n}", { n: p.value });
  const label = Object.hasOwn(propertyNames, p.label) && propertyNames[p.label];
  return label ? p.text.replace(p.label, T(label)) : p.text;
}
