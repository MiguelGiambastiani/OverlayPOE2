// Monta a busca do trade do PoE2 e formata os resultados.

const EQUIPMENT_RARITIES = new Set(["Rare", "Magic", "Normal"]);

export function buildQuery(item, mods, opts = {}) {
  const query = { status: { option: opts.status || "online" } };

  if (item.rarity === "Unique" && item.name !== item.baseType) {
    query.name = item.name;
    query.type = item.baseType;
  } else {
    query.type = item.baseType;
  }

  if (EQUIPMENT_RARITIES.has(item.rarity) && item.ilvl !== null) {
    query.filters = { type_filters: { filters: { rarity: { option: "nonunique" } } } };
  }

  const tradeFilters = {};
  if (opts.currency && opts.currency !== "any") tradeFilters.price = { option: opts.currency };
  if (opts.indexed && opts.indexed !== "any") tradeFilters.indexed = { option: opts.indexed };
  if (Object.keys(tradeFilters).length) {
    query.filters = { ...(query.filters || {}), trade_filters: { filters: tradeFilters } };
  }

  const filters = mods
    .filter((m) => m.enabled && m.statId)
    .map((m) => {
      const f = { id: m.statId, disabled: false };
      if (m.min !== null && m.min !== "" && !Number.isNaN(Number(m.min))) {
        f.value = { min: Number(m.min) };
      }
      return f;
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
  if (!p) return "sem preço";
  return `${p.amount} ${SHORT[p.currency] || p.currency}`;
}
