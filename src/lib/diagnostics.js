// O menu só exporta contagens. Não guardar o texto copiado, anúncios ou tokens.
const key = "diag:counts";
const fields = ["mods", "matched", "active", "properties", "results"];

export function clearOldDiagnostics(storage) {
  for (const k of ["pcraw", "pclog", "diag", "market:sample", "langprobe"]) {
    try { storage.removeItem(k); } catch {}
  }
}

export function recordCounts(storage, mods, props, total) {
  const counts = {
    mods: mods.length,
    matched: mods.filter(m => m.statId).length,
    active: mods.filter(m => m.enabled && !m.hidden).length,
    properties: props.filter(p => p.filterId).length,
    results: Number(total),
  };
  try { storage.setItem(key, JSON.stringify(counts)); } catch {}
}

export function readCounts(storage) {
  try {
    const saved = JSON.parse(storage.getItem(key));
    if (saved && fields.every(k => Number.isSafeInteger(saved[k]) && saved[k] >= 0)) {
      return Object.fromEntries(fields.map(k => [k, saved[k]]));
    }
  } catch {}
  return null;
}
