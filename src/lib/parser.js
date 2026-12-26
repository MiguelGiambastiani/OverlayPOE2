// Lê o texto copiado de um item do PoE2 (Ctrl+C) e o transforma em dados.

import { STAT_ALIASES } from "./stat-aliases.js";

export const USES_PSEUDO = "pseudo.pseudo_number_of_uses_remaining";
const TAG_RE = /\s*\((implicit|enchant|rune|crafted|fractured|desecrated)\)\s*$/i;
const SKIP_RE = /^(Corrupted|Unidentified|Mirrored|Split|Note:|Requires|Sockets:|Quality|Place into|Right click|Shift click)/i;

/** Tira a marcação "[Stat|texto]" / "[texto]" que a API do PoE2 usa nos textos. */
export function cleanMarkup(s) {
  return String(s)
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2")
    .replace(/\[([^\]]+)\]/g, "$1");
}

/** Troca os números por # e remove os "+", para comparar com os textos de stats da API. */
export function statKey(s) {
  return cleanMarkup(s)
    .replace(/\d+(?:\.\d+)?/g, "#")
    .replace(/\+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// "50(40-50)" -> valor 50 com faixa 40-50
const RANGE_RE = /(\d+(?:\.\d+)?)\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g;

/** "{ Prefix Modifier "Hale" (Tier: 3) — Life }" -> { affix: "P", tier: 3, modName: "Hale", kind } */
export function parseModHeader(line) {
  const inner = line.replace(/^\{\s*/, "").replace(/\s*\}$/, "");
  const tier = inner.match(/\(Tier:\s*(\d+)\)/i);
  const name = inner.match(/"([^"]+)"/);
  let kind = null;
  if (/desecrated/i.test(inner)) kind = "desecrated";
  else if (/fractured/i.test(inner)) kind = "fractured";
  else if (/crafted/i.test(inner)) kind = "crafted";
  else if (/enchant/i.test(inner)) kind = "enchant";
  else if (/rune|augment/i.test(inner)) kind = "rune";
  else if (/implicit/i.test(inner)) kind = "implicit";
  return {
    affix: /prefix/i.test(inner) ? "P" : /suffix/i.test(inner) ? "S" : null,
    tier: tier ? Number(tier[1]) : null,
    modName: name ? name[1] : null,
    kind,
  };
}

function numbersIn(line) {
  return (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
}

const PROP_RE = /^([A-Za-z][A-Za-z' ]*?):\s*([+-]?\d+(?:[.,]\d+)?)\s*(%?)\s*(?:\(.*\))?$/;
const PROP_SKIP = /^(Level|Str|Dex|Int|Item Level|Stack Size)$/i;

// Reconhece bônus fixos mesmo sem nível do item ou sem correspondência no catálogo.
// A linha completa evita incluir resistência máxima, de monstros ou condicional.
function resistanceElements(key) {
  if (/^#% (?:to all (?:elemental )?resistances|a todas as resistências(?: elementais)?)$/.test(key)) return 3;
  const types = key.match(/^#% to ((?:fire|cold|lightning|chaos)(?: and (?:fire|cold|lightning|chaos))?) resistances?$/)
    || key.match(/^#% (?:à|a|de) resistência a (?:dano )?((?:de )?(?:fogo|frio|gelo|elétrico|raio|caos)(?: e (?:de )?(?:fogo|frio|gelo|elétrico|raio|caos))?)$/);
  if (!types) return 0;
  return types[1].split(/ and | e /).filter(t => !/chaos|caos/.test(t)).length;
}

export function parseItem(raw) {
  if (!raw) return null;
  const text = String(raw).replace(/\r/g, "").trim();
  if (!/^Item Class:/m.test(text) || !/^Rarity:/m.test(text)) return null;

  const sections = text
    .split(/\n-{4,}\n/)
    .map((s) => s.split("\n").map((l) => l.trim()).filter(Boolean));

  let itemClass = "";
  let rarity = "";
  const names = [];
  for (const l of sections[0]) {
    if (l.startsWith("Item Class:")) itemClass = l.slice(11).trim();
    else if (l.startsWith("Rarity:")) rarity = l.slice(7).trim();
    else names.push(l);
  }
  if (!names.length) return null;

  let name = names[0];
  let baseType = names[0];
  if ((rarity === "Rare" || rarity === "Unique") && names.length >= 2) baseType = names[1];
  // "Waystone (Tier 15)" -> base "Waystone" + status "Waystone Tier: 15"
  const baseTypeRaw = baseType;
  const tierMatch = baseType.match(/^(.*?)\s*\(Tier (\d+)\)$/i);
  if (tierMatch) baseType = tierMatch[1];

  let ilvl = null;
  let ilvlSection = -1;
  sections.forEach((sec, i) => {
    for (const l of sec) {
      const m = l.match(/^Item Level:\s*(\d+)/);
      if (m && ilvl === null) {
        ilvl = Number(m[1]);
        ilvlSection = i;
      }
    }
  });

  const props = [];
  if (tierMatch) props.push({ label: `${tierMatch[1]} Tier`, value: Number(tierMatch[2]), percent: false, text: `${tierMatch[1]} Tier`, exact: true });
  const sockLine = raw.split(/\r?\n/).map((l) => l.match(/^Sockets:\s*((?:[A-Z]\s*)+)$/)).find(Boolean);
  const sockCount = sockLine ? sockLine[1].trim().split(/\s+/).length : 0;
  if (sockCount > 0) props.push({ label: "Sockets", value: sockCount, percent: false, text: "Sockets: " + sockCount, exact: true });
  const propLimit = ilvlSection >= 0 ? ilvlSection : sections.length;
  for (const sec of sections.slice(1, propLimit)) {
    if (/^Requirements:?$/i.test(sec[0])) continue;
    for (const l of sec) {
      const m = l.match(PROP_RE);
      if (!m || PROP_SKIP.test(m[1].trim()) || /^monster level$/i.test(m[1].trim())) continue;
      props.push({
        label: m[1].trim(),
        value: Number(m[2].replace(",", ".")),
        percent: m[3] === "%",
        text: l.replace(/\s*\((augmented|unmodifiable)\)/gi, ""),
        exact: false,
      });
    }
  }

  let quality = null;
  let reqLevel = null;
  for (const sec of sections.slice(1)) {
    for (const l of sec) {
      const q = l.match(/^Quality:\s*\+?(\d+)%/);
      if (q && quality === null) quality = Number(q[1]);
      const r = l.match(/^Level:\s*(\d+)/) || l.match(/^Requires:?\s*Level\s*(\d+)/i);
      if (r && reqLevel === null) reqLevel = Number(r[1]);
    }
  }

  const mods = [];
  let headerId = 0;
  if (ilvlSection >= 0 || ["Unique", "Rare", "Normal", "Magic"].includes(rarity)) {
    for (const sec of sections.slice(Math.max(1, ilvlSection + 1))) {
      let meta = null;
      for (const line of sec) {
        // Uma assinatura de ambientação pode conter números ou continuar na linha seguinte.
        // Preservar penalidades numéricas como "-20% to Fire Resistance".
        if (rarity === "Unique" && /^[-–—]\s+\p{L}/u.test(line)) break;
        if (line.startsWith("{")) {
          meta = parseModHeader(line);
          headerId++;
          continue;
        }
        if (SKIP_RE.test(line)) continue;
        const tag = line.match(TAG_RE);
        let kind = tag ? tag[1].toLowerCase() : meta?.kind || "explicit";
        if (/^Grants Skill:/i.test(line)) kind = "skill";
        const ranges = [];
        const clean = line
          .replace(TAG_RE, "")
          .replace(RANGE_RE, (_, v, a, b) => {
            ranges.push([Number(a), Number(b)]);
            return v;
          })
          .trim();
        const key = statKey(clean);
        const elements = resistanceElements(key.replace(/^[-−]/, ""));
        if (ilvlSection < 0 && !elements) continue;
        const nums = numbersIn(clean);
        if (elements && /^[-−]/.test(key)) nums[0] *= -1;
        const avg = (arr) => arr.reduce((x, y) => x + y, 0) / arr.length;
        mods.push({
          raw: line,
          text: clean,
          kind,
          key: elements ? key.replace(/^[-−]/, "") : key,
          elements,
          value: nums.length ? avg(nums) : null,
          affix: meta?.affix ?? null,
          tier: meta?.tier ?? null,
          modName: meta?.modName ?? null,
          gid: meta ? `h${headerId}` : null, // linhas do mesmo cabeçalho são um único modificador (híbrido)
          range: ranges.length ? [avg(ranges.map((r) => r[0])), avg(ranges.map((r) => r[1]))] : null,
          hasNumber: nums.length > 0,
          // Só arredondamos médias de múltiplos valores inteiros (ex. dano 5 a 10).
          integerRange: nums.length > 1 && nums.every(Number.isInteger),
        });
      }
    }
  }

  // Tablet: "Adds X to a Map" + "N uses remaining" -> o implícito do tipo de tablet e os usos restantes (pesquisável)
  for (let i = 0; i < mods.length; i++) {
    const m = mods[i];
    const next = mods[i + 1];
    if (/^(Adds .* to a Map|Empowers the Map Boss of a Map)$/i.test(m.text) && next && /^\d+ uses? remaining$/i.test(next.text)) {
      m.kind = "implicit";
      m.key = statKey(`${m.text} # uses remaining`);
    }
    if (/^\d+ uses? remaining$/i.test(m.text)) {
      m.kind = "implicit";
      m.presetId = USES_PSEUDO;
      m.value = Number(m.text.match(/\d+/)[0]);
      if (/tablet|tábua|tabuleta/i.test(itemClass + " " + baseType)) {
        m.defaultUses = rarity === "Unique" ? m.value : 10;
      }
      m.hasNumber = true;
      m.range = null;
    }
  }

  const corrupted = /^Corrupted$/m.test(text);
  const mirrored = /^Mirrored$/m.test(text);
  const advanced = /^\{.*\}$/m.test(text); // cópia avançada traz tier de cada mod
  // armadura/arma: os mods de defesa/dano "planos" são locais (no trade: "... (Local)")
  const hasLocal = /^(Energy Shield|Armour|Evasion Rating|Attacks per Second|Physical Damage|Elemental Damage|Block chance):/im.test(text);
  return { hasLocal, itemClass, rarity, name, baseType, baseTypeRaw, ilvl, quality, reqLevel, advanced, corrupted, mirrored, props, mods };
}

const KIND_TO_TYPES = {
  implicit: ["implicit"],
  rune: ["rune", "explicit", "implicit"],
  skill: ["skill", "implicit", "explicit"],
  enchant: ["enchant"],
  fractured: ["fractured", "explicit"],
  desecrated: ["desecrated", "explicit"],
  crafted: ["explicit"],
  explicit: ["explicit", "desecrated", "fractured"],
};

/** Monta um índice tipo -> (texto normalizado -> id) a partir do JSON de /data/stats. */
export function buildStatIndex(statsJson) {
  const index = new Map();
  for (const group of statsJson?.result || []) {
    for (const e of group.entries || []) {
      const type = e.type || group.id;
      if (!index.has(type)) index.set(type, new Map());
      const key = statKey(e.text || "");
      const map = index.get(type);
      if (!map.has(key)) map.set(key, e.id);
    }
  }
  return index;
}

const SPECIAL_TYPES = { desecrated: "desecrated", fractured: "fractured", crafted: "crafted" };

/**
 * Descobre o id do filtro de cada mod. Mods especiais (desecrated, fractured, crafted) têm um id
 * próprio e também o id do mod comum (normalId), para poder pesquisar "como se fosse explicit".
 */
export function matchMods(mods, index, opts = {}) {
  const out = [];
  for (const mod of mods) {
    let statId = null;
    let normalId = null;
    const special = SPECIAL_TYPES[mod.kind];
    if (mod.presetId) {
      statId = mod.presetId;
    } else if (special) {
      statId = (opts.local && index.get(special)?.get(`${mod.key} (local)`)) || index.get(special)?.get(mod.key) || null;
      normalId = (opts.local && index.get("explicit")?.get(`${mod.key} (local)`)) || index.get("explicit")?.get(mod.key) || null;
      if (!statId) {
        statId = normalId;
        normalId = null;
      } else if (normalId === statId) {
        normalId = null;
      }
    } else {
      for (const type of KIND_TO_TYPES[mod.kind] || ["explicit"]) {
        // em armadura/arma, prefere a versão "(Local)" do modificador quando o trade tem as duas
        const id = (opts.local && index.get(type)?.get(`${mod.key} (local)`)) || index.get(type)?.get(mod.key);
        if (id) {
          statId = id;
          break;
        }
      }
    }
    // textos alternativos de mapa/tablet que o trade escreve diferente
    if (!statId) {
      const al = (t) => STAT_ALIASES[t]?.[mod.key];
      statId = (mod.kind === "implicit" ? al("implicit") || al("explicit") : al("explicit") || al("implicit")) || null;
    }
    if (!statId && !mod.hasNumber && mod.kind === "explicit") continue; // texto de ambientação
    out.push({
      ...mod,
      statId,
      normalId,
      asNormal: false,
      min: mod.defaultUses ?? (statId && mod.value !== null ? (mod.integerRange ? Math.floor(mod.value) : mod.value) : null),
      enabled: mod.defaultUses !== undefined,
    });
  }
  return out;
}

/** Para itens mágicos ("Nome Base of X"), acha o tipo base entre os conhecidos. */
export function findBaseType(line, baseTypes) {
  let best = "";
  for (const b of baseTypes) {
    if (b.length > best.length && line.includes(b)) best = b;
  }
  return best || line;
}

const norm = (t) => cleanMarkup(String(t)).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Índice dos filtros do trade (JSON de /data/filters): rótulo -> { group, id }, e categorias. */
export function buildFilterIndex(filtersJson) {
  const byLabel = new Map();
  const categories = new Map();
  for (const group of filtersJson?.result || []) {
    for (const f of group.filters || []) {
      if (f.minMax && !byLabel.has(norm(f.text))) byLabel.set(norm(f.text), { group: group.id, id: f.id });
      if (f.id === "category") {
        for (const o of f.option?.options || []) if (o.id) categories.set(norm(o.text || o.id), o.id);
      }
    }
  }
  return { byLabel, categories };
}

// Nomes que o jogo mostra no item e que o trade pode chamar de outro jeito.
const PROP_ALIASES = {
  "item rarity": ["waystone item rarity", "map item rarity", "item rarity"],
  "pack size": ["waystone pack size", "map pack size", "pack size"],
  "revives available": ["revives", "waystone revives", "revives available"],
  "monster rarity": ["monster rarity", "rare monsters"],
};

function findFilter(label, index) {
  const key = norm(label);
  const exact = index.byLabel.get(key);
  if (exact) return exact;
  for (const alias of PROP_ALIASES[key] || []) {
    const hit = index.byLabel.get(alias);
    if (hit) return hit;
  }
  if (KNOWN_FILTERS[key]) return KNOWN_FILTERS[key];
  // aproximado: o nome do filtro termina com o nome do status ("Waystone Pack Size" ~ "Pack Size")
  let best = null;
  for (const [text, hit] of index.byLabel) {
    if ((text.endsWith(` ${key}`) || key.endsWith(` ${text}`)) && (!best || text.length < best.text.length)) {
      best = { text, hit };
    }
  }
  if (best) return best.hit;
  // ids reais do trade2 (confirmados no código do Exiled Exchange 2), usados quando o nome não bate
  return KNOWN_FILTERS[key] || null;
}

const KNOWN_FILTERS = {
  "pack size": { group: "map_filters", id: "map_packsize" },
  "item rarity": { group: "map_filters", id: "map_iir" },
  "revives available": { group: "map_filters", id: "map_revives" },
  sockets: { group: "equipment_filters", id: "rune_sockets" },
  "item level": { group: "type_filters", id: "ilvl" },
  "requires level": { group: "req_filters", id: "lvl" },
  "waystone tier": { group: "map_filters", id: "map_tier" },
  "waystone drop chance": { group: "map_filters", id: "map_bonus" },
};

/** Liga cada status do item ao filtro do trade (quando existe) e prepara o valor mínimo. */
export function matchProps(props, index) {
  return (props || []).map((p) => {
    const hit = findFilter(p.label, index);
    return {
      ...p,
      group: hit?.group ?? null,
      filterId: hit?.id ?? null,
      min: hit ? p.value : null,
      enabled: false,
    };
  });
}

/** Item de tipo desconhecido na lista de bases: tenta pesquisar pela categoria da classe do item. */
const CLASS_CATEGORY = {
  bows: "weapon.bow", crossbows: "weapon.crossbow", staves: "weapon.staff", quarterstaves: "weapon.warstaff",
  wands: "weapon.wand", sceptres: "weapon.sceptre", spears: "weapon.spear", flails: "weapon.flail",
  talismans: "weapon.talisman", daggers: "weapon.dagger", "one hand maces": "weapon.onemace", "two hand maces": "weapon.twomace",
  "body armours": "armour.chest", helmets: "armour.helmet", gloves: "armour.gloves", boots: "armour.boots",
  shields: "armour.shield", foci: "armour.focus", bucklers: "armour.buckler", quivers: "armour.quiver",
  rings: "accessory.ring", amulets: "accessory.amulet", belts: "accessory.belt",
  // português (nomes de classe do jogo; os não confirmados só ajudam, não atrapalham)
  peitorais: "armour.chest", elmos: "armour.helmet", luvas: "armour.gloves", botas: "armour.boots", escudos: "armour.shield",
  "anéis": "accessory.ring", amuletos: "accessory.amulet", cintos: "accessory.belt", arcos: "weapon.bow", bestas: "weapon.crossbow",
  varinhas: "weapon.wand", cetros: "weapon.sceptre", "lanças": "weapon.spear", adagas: "weapon.dagger", aljavas: "armour.quiver",
};

export function resolveBase(item, knownBases, index) {
  const resolved = resolveBase0(item, knownBases, index);
  const anyCategory = CLASS_CATEGORY[String(item.itemClass || "").toLowerCase()] || null;
  return anyCategory && !resolved.category ? { ...resolved, anyCategory } : resolved;
}

function resolveBase0(item, knownBases, index) {
  if (item.rarity === "Unique") return item;
  if (knownBases.has(item.baseTypeRaw)) return { ...item, baseType: item.baseTypeRaw };
  if (knownBases.has(item.baseType)) return item;
  const cls = norm(item.itemClass);
  const cat = index.categories.get(cls) || index.categories.get(cls.replace(/s$/, ""));
  return cat ? { ...item, baseType: "", category: cat } : item;
}

/**
 * Mods do mesmo status (ex.: "+165 to maximum Life" e "+38 to maximum Life") viram uma linha só, com o total,
 * como no trade. A segunda linha fica escondida (hidden) mas continua contando nos prefixos/sufixos.
 */
export function mergeSameStat(mods) {
  const first = new Map();
  for (const m of mods) {
    if (!m.statId || m.hidden || m.value === null || m.min === null || m.range === undefined) continue;
    if (m.kind === "implicit" || m.presetId) continue;
    const k = `${m.kind}|${m.statId}`;
    const f = first.get(k);
    if (!f) { first.set(k, m); continue; }
    const sum = f.value + m.value;
    f.text = f.text.replace(/\d+(?:\.\d+)?/, String(Math.round(sum * 100) / 100));
    f.value = sum;
    f.min = Number(((f.min ?? 0) + m.min).toFixed(8));
    f.range = f.range && m.range ? [f.range[0] + m.range[0], f.range[1] + m.range[1]] : null;
    f.tierLabel = [f.tierLabel || `${f.affix || ""}${f.tier || ""}`, `${m.affix || ""}${m.tier || ""}`].filter((x) => x && x !== "null").join("+");
    m.hidden = true;
  }
  return mods;
}

/**
 * Jogo em português: troca os rótulos do texto copiado pelos equivalentes em inglês (que o parser conhece).
 * Os textos dos modificadores e nomes ficam em português e são casados com os dados do trade em português.
 */
export function normalizeLang(text, lang) {
  if (lang !== "pt" || !text) return text;
  const rar = { Normal: "Normal", "Mágico": "Magic", Magico: "Magic", Raro: "Rare", "Único": "Unique", Unico: "Unique", Moeda: "Currency", "Gema": "Gem" };
  const lines = text.split(/\r?\n/).map((l) => {
    let m;
    if ((m = l.match(/^Classe do Item:\s*(.*)$/))) return `Item Class: ${m[1]}`;
    if ((m = l.match(/^Raridade:\s*(.*)$/))) {
      const value = m[1].trim().replace(/^(Únic|Unic|Rar|Mágic|Magic)a$/, "$1o");
      return `Rarity: ${rar[value] || value}`;
    }
    if ((m = l.match(/^N[íi]vel do Item:\s*(.*)$/))) return `Item Level: ${m[1]}`;
    if ((m = l.match(/^Qualidade:\s*(.*)$/))) return `Quality: ${m[1]}`;
    if ((m = l.match(/^Soquetes:\s*(.*)$/))) return `Sockets: ${m[1]}`;
    if ((m = l.match(/^Requer:\s*(.*)$/))) {
      const r = m[1].replace(/N[íi]vel/i, "Level").replace(/\bFor\b/g, "Str").replace(/\bDes\b/g, "Dex");
      return `Requires: ${r}`;
    }
    if (/^Corrompid[oa]$/i.test(l.trim())) return "Corrupted";
    if (/^Espelhad[oa]$/i.test(l.trim())) return "Mirrored";
    if (/^N[ãa]o Identificad[oa]$/i.test(l.trim())) return "Unidentified";
    if ((m = l.match(/^Rest(?:am|a)\s+(\d+)\s+utiliza[çc](?:ões|ão|oes|ao)$/i))) return `${m[1]} uses remaining`;
    if ((m = l.match(/^\{\s*Modificador de (Prefixo|Sufixo)(.*)\}$/))) {
      const rest = m[2].replace(/\((?:N[íi]vel|Tier):\s*(\d+)\)/i, "(Tier: $1)");
      return `{ ${m[1] === "Prefixo" ? "Prefix" : "Suffix"} Modifier${rest}}`;
    }
    if ((m = l.match(/^\{\s*Modificador (Impl[íi]cito|Desecrado|Fraturado|Criado)(.*)\}$/))) {
      const kind = { "Implícito": "Implicit", Implicito: "Implicit", Desecrado: "Desecrated", Fraturado: "Fractured", Criado: "Crafted" }[m[1]];
      return `{ ${kind} Modifier${m[2]}}`;
    }
    return l.replace(/(\d),(?=\d)/g, "$1.");
  });
  return lines.join("\n");
}
