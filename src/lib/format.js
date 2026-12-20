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
  if (min < 1) return "agora";
  if (min < 60) return `${min} min atrás`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h atrás`;
  return `${Math.round(h / 24)}d atrás`;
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

/** Marcas de um anúncio: corrompido, espelhado, fractured, desecrated, crafted. */
export function listingFlags(item) {
  const it = item || {};
  const has = (k) => Array.isArray(it[k]) && it[k].length > 0;
  const out = [];
  const socks = Array.isArray(it.sockets) ? it.sockets.length : 0;
  if (socks) out.push({ key: "sock", text: `◇${socks}`, title: `${socks} sockets` });
  if (it.corrupted) out.push({ key: "corrupted", text: "C", title: "Corrompido" });
  if (it.duplicated) out.push({ key: "mirrored", text: "E", title: "Espelhado" });
  if (it.fractured || has("fracturedMods")) out.push({ key: "fractured", text: "F", title: "Tem mod fractured" });
  if (it.desecrated || has("desecratedMods")) out.push({ key: "desecrated", text: "D", title: "Tem mod desecrated" });
  if (has("craftedMods")) out.push({ key: "crafted", text: "Cr", title: "Tem mod crafted" });
  return out;
}
