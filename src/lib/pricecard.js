// Cartão de preço de mercado (poe.ninja) para itens sem modificadores: moedas, ômens, fragmentos etc.
import { norm } from "./names.js";

/** "Stack Size: 6/10" (ou "Tamanho da Pilha: 6/10") → { n: 6, max: 10 }; null se não tiver. */
export function parseStack(text) {
  const m = String(text || "").match(/^(?:Stack Size|Tamanho d[aeo] (?:Pilha|Monte)|Pilha):\s*([\d.,\s]+?)\s*\/\s*([\d.,\s]+)\s*$/im);
  if (!m) return null;
  const num = (s) => Number(s.replace(/[.,\s]/g, ""));
  return { n: num(m[1]), max: num(m[2]) };
}

// ordem de busca: as categorias mais comuns primeiro
const ORDER = ["Currency", "Fragments", "Abyss", "Delirium", "Breach", "Ritual", "Expedition", "Essences", "Runes", "SoulCores", "Idols", "UncutGems", "LineageSupportGems", "Forgemarks", "Verisium"];

/** Procura o item pelo nome (inglês) em todas as categorias do poe.ninja. */
export async function findMarketItem(client, league, names, storage = localStorage, active = () => true) {
  const want = new Set(names.filter(Boolean).map(norm));
  if (!want.size) return null;
  const key = `pc:type:${league}:${[...want][0]}`;
  let hint = "";
  try { hint = storage.getItem(key) || ""; } catch {}
  const order = hint ? [hint, ...ORDER.filter((t) => t !== hint)] : ORDER;
  for (const type of order) {
    if (!active()) return null;
    let ov;
    try { ov = await client.overview(league, type); } catch (error) {
      if (error.status === 429) throw error;
      continue;
    }
    const row = ov.rows.find((r) => want.has(norm(r.name)));
    if (row) {
      try { storage.setItem(key, type); } catch {}
      return { row, type, ov };
    }
  }
  return null;
}

/** Preço do chaos e do exalted em divine, e os ícones das três moedas. */
export async function getRefs(client, league) {
  const ov = await client.overview(league, "Currency");
  const val = (id) => ov.rows.find((r) => r.id === id)?.price || 0;
  return { chaos: val("chaos"), exalted: val("exalted"), icons: ov.icons || {}, primaryIcon: ov.primaryIcon };
}

/** Moeda para mostrar um valor (em divine): divine a partir de 2; abaixo disso chaos; abaixo de 2 chaos, exalted. */
export function pickCurrency(valueDiv, refs) {
  if (!refs || !(refs.chaos > 0) || !(refs.exalted > 0) || valueDiv >= 2) return { per: 1, icon: refs?.primaryIcon || refs?.icons?.divine || "" };
  if (valueDiv / refs.chaos >= 2) return { per: refs.chaos, icon: refs.icons.chaos };
  return { per: refs.exalted, icon: refs.icons.exalted };
}
