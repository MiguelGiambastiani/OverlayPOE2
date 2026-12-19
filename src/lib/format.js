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
