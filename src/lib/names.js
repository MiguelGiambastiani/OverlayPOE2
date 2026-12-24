// Nomes de itens em português para o Market Prices, a partir dos dados do próprio trade (en × pt).

export const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

export function imgStem(url) {
  const m = String(url || "").split("?")[0].match(/([^/]+?)\.[a-z0-9]+$/i);
  return m ? m[1].toLowerCase() : "";
}

const groups = (json) => (Array.isArray(json?.result) ? json.result : []);

/** Mapa { "nome em inglês" | "img:arquivo" → nome em português } (só entradas que diferem). */
export function buildNameMap(enStatic, ptStatic, enItems, ptItems) {
  const map = {};
  const put = (k, v) => { if (k && v && k !== norm(v) && !(k in map)) map[k] = v; };

  const ptById = new Map();
  for (const g of groups(ptStatic)) for (const e of g.entries || []) ptById.set(e.id, e);
  for (const g of groups(enStatic)) {
    for (const e of g.entries || []) {
      const p = ptById.get(e.id);
      if (!p?.text) continue;
      put(norm(e.text), p.text);
      const st = imgStem(e.image);
      if (st) map[`img:${st}`] = p.text;
    }
  }

  const ptG = new Map(groups(ptItems).map((g) => [g.id, g]));
  for (const g of groups(enItems)) {
    const p = ptG.get(g.id);
    const a = g.entries || [], b = p?.entries || [];
    if (!p || a.length !== b.length) continue;
    a.forEach((e, i) => {
      const en = e.name || e.text || e.type;
      const pt = b[i].name || b[i].text || b[i].type;
      put(norm(en), pt);
    });
  }
  return map;
}

export function translateRow(row, map) {
  if (!map) return row;
  const name = map[norm(row.name)] || map[`img:${imgStem(row.icon)}`];
  return name ? { ...row, name } : row;
}

const WEEK = 7 * 24 * 60 * 60 * 1000;
let namesP = null;
/** Mapa en→pt (cache de 7 dias no localStorage); null se não conseguir baixar. */
export function loadNames(nameSources) {
  return (namesP ||= (async () => {
    try {
      const saved = JSON.parse(localStorage.getItem("market:ptnames") || "null");
      if (saved && Date.now() - saved.t < WEEK) return saved.map;
    } catch {}
    const [a, b, c, d] = await nameSources();
    const map = buildNameMap(a, b, c, d);
    try { localStorage.setItem("market:ptnames", JSON.stringify({ t: Date.now(), map })); } catch {}
    return map;
  })().catch(() => { namesP = null; return null; }));
}

/** pt normalizado → en normalizado (para achar no poe.ninja um item copiado do jogo em português). */
export function reverseNames(map) {
  const rev = {};
  for (const [en, pt] of Object.entries(map || {})) if (!en.startsWith("img:")) rev[norm(pt)] = en;
  return rev;
}
