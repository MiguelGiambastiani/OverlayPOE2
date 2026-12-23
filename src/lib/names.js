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
