import { T } from "./i18n.js";
import { USES_PSEUDO } from "./parser.js";
// Monta a busca do trade do PoE2 e formata os resultados.

const EQUIPMENT_RARITIES = new Set(["Rare", "Magic", "Normal"]);

export function buildQuery(item, mods, opts = {}, props = []) {
  const query = { status: { option: opts.status || "online" } };

  if (item.rarity === "Unique" && item.name !== item.baseType) {
    query.name = item.name;
    query.type = item.baseType;
  } else if (item.baseType) {
    query.type = item.baseType;
  }

  const f = {};
  // Base desmarcada: pesquisa todas as armas/peças da mesma categoria (ex.: qualquer cajado).
  if (opts.anyBase && item.anyCategory && item.rarity !== "Unique") {
    delete query.type;
    f.type_filters = { filters: { category: { option: item.anyCategory } } };
  }
  // Waystone: "Waystone (Tier 15)" é uma base por tier; pesquisamos pela categoria e deixamos o filtro de tier decidir.
  const tierProp = props.find((p) => p.filterId === "map_tier" && p.exact);
  const isWaystone = /^Waystone\b/i.test(item.baseTypeRaw || item.baseType || "");
  if (isWaystone && tierProp) {
    delete query.type;
    f.type_filters = { filters: { category: { option: "map.waystone" } } };
    if (!tierProp.enabled) {
      (f.map_filters ||= { filters: {} }).filters.map_tier = { min: Number(tierProp.value), max: Number(tierProp.value) };
    }
  }
  if (EQUIPMENT_RARITIES.has(item.rarity) && item.ilvl !== null) {
    // Raridade marcada: só a raridade do item. Desmarcada (ou sem opção): qualquer não-única.
    const option = opts.rarityOn ? item.rarity.toLowerCase() : "nonunique";
    (f.type_filters ||= { filters: {} }).filters.rarity = { option };
  }
  if (item.category && !isWaystone) {
    f.type_filters ||= { filters: {} };
    f.type_filters.filters.category = { option: item.category };
  }

  const tradeFilters = {};
  if (opts.currency && opts.currency !== "any") tradeFilters.price = { option: opts.currency };
  if (opts.indexed && opts.indexed !== "any") tradeFilters.indexed = { option: opts.indexed };
  if (Object.keys(tradeFilters).length) f.trade_filters = { filters: tradeFilters };

  // status de cima do item (Pack Size, Item Rarity, Waystone Tier…)
  for (const p of props) {
    if (!p.enabled || !p.filterId) continue;
    const range = {};
    if (p.min !== null && p.min !== "" && !Number.isNaN(Number(p.min))) range.min = Number(p.min);
    if (p.exact && range.min !== undefined) range.max = range.min;
    (f[p.group] ||= { filters: {} }).filters[p.filterId] = range;
  }
  if (Object.keys(f).length) query.filters = f;

  // O trade compara o TOTAL do status no item: dois mods com o mesmo id (ex.: +165 e +38 de vida) viram um filtro somado.
  const byId = new Map();
  for (const m of mods.filter((x) => x.enabled && x.statId && !x.hidden)) {
    const id = m.asNormal && m.normalId ? m.normalId : m.statId;
    const has = m.min !== null && m.min !== "" && !Number.isNaN(Number(m.min));
    const cur = byId.get(id) || { sum: 0, has: false };
    if (has) { cur.sum += Number(m.min); cur.has = true; }
    byId.set(id, cur);
  }
  const filters = [...byId].map(([id, c]) => {
    const x = { id, disabled: false };
    // "Busca ampla": aceita até 10% abaixo do valor marcado, para achar itens parecidos
    if (c.has) {
      const sum = Number(c.sum.toFixed(8));
      const lower = Number.isInteger(sum) ? Math.floor(sum * 0.9) : Number((sum * 0.9).toFixed(8));
      x.value = { min: opts.broad && id !== USES_PSEUDO ? lower : sum };
    }
    return x;
  });
  if (filters.length) query.stats = [{ type: "and", filters }];

  return { query, sort: { price: "asc" } };
}

/** Itens que já pesquisam sozinhos, sem escolher mods. */
export function shouldAutoSearch(item) {
  return !["Rare", "Magic"].includes(item.rarity);
}

const SHORT = { exalted: "ex", divine: "div", chaos: "chaos", mirror: "mirror", annul: "annul", regal: "regal", alch: "alch" };

export function priceText(listing) {
  const p = listing?.price;
  if (!p) return T("sem preço");
  return `${p.amount} ${SHORT[p.currency] || p.currency}`;
}

const QUICK_KINDS = new Set(["explicit", "desecrated", "fractured", "crafted"]);

/**
 * Seleção da pesquisa rápida (atalho): marca todos os modificadores de afixo do item
 * (waystone: marca os status em vez dos mods, menos "Revives Available").
 */
export function applyQuickSearch(item, mods, props) {
  const waystone = /^Waystone\b/i.test(item.baseTypeRaw || item.baseType || "");
  if (waystone) {
    for (const p of props) if (p.filterId && !/^revives/i.test(p.label)) p.enabled = true;
    return;
  }
  const tablet = mods.some(m => m.defaultUses !== undefined) || /tablet/i.test(item.itemClass || "");
  for (const m of mods) {
    if (!m.statId || m.hidden) continue;
    if (QUICK_KINDS.has(m.kind)) m.enabled = true;
    // O mínimo de usos já vem configurado, conforme a raridade.
    else if (tablet && m.kind === "implicit" && !m.presetId) m.enabled = true;
  }
}
