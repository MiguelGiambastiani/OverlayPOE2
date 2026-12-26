import test from "node:test";
import assert from "node:assert/strict";
import { mergeSameStat, parseItem, buildStatIndex, matchMods, findBaseType, cleanMarkup } from "../src/lib/parser.js";
import { buildQuery, shouldAutoSearch, priceText, elementalTotal, elementCount } from "../src/lib/query.js";
import { defaultLeague } from "../src/lib/trade.js";

const RARE = `Item Class: Body Armours
Rarity: Rare
Doom Shell
Plate Vest
--------
Armour: 123 (augmented)
--------
Requirements:
Level: 65
--------
Item Level: 80
--------
15% increased Rarity of Items found (implicit)
--------
+95 to maximum Life
+32% to Fire Resistance
Adds 5 to 10 Physical Damage
+12 to Dexterity (rune)
`;

const stats = { result: [
  { id: "explicit", entries: [
    { id: "explicit.stat_life", text: "# to maximum Life", type: "explicit" },
    { id: "explicit.stat_fire", text: "#% to [Fire|Fire] Resistance", type: "explicit" },
    { id: "explicit.stat_phys", text: "Adds # to # Physical Damage", type: "explicit" } ] },
  { id: "implicit", entries: [{ id: "implicit.stat_rarity", text: "#% increased Rarity of Items found", type: "implicit" }] },
  { id: "rune", entries: [{ id: "rune.stat_dex", text: "# to Dexterity", type: "rune" }] },
] };

test("lê cabeçalho e mods do item raro", () => {
  const it = parseItem(RARE);
  assert.equal(it.rarity, "Rare");
  assert.equal(it.name, "Doom Shell");
  assert.equal(it.baseType, "Plate Vest");
  assert.equal(it.ilvl, 80);
  assert.deepEqual(it.mods.map((m) => m.kind), ["implicit", "explicit", "explicit", "explicit", "rune"]);
});

test("liga cada mod ao id do trade e preenche o mínimo", () => {
  const mods = matchMods(parseItem(RARE).mods, buildStatIndex(stats));
  assert.deepEqual(mods.map((m) => m.statId), ["implicit.stat_rarity", "explicit.stat_life", "explicit.stat_fire", "explicit.stat_phys", "rune.stat_dex"]);
  assert.equal(mods[1].min, 95);
  assert.equal(mods[3].min, 7); // média de 5 e 10
});

test("monta a busca só com os mods marcados", () => {
  const item = parseItem(RARE);
  const mods = matchMods(item.mods, buildStatIndex(stats));
  mods[1].enabled = true;
  mods[2].enabled = true; mods[2].min = 40;
  const q = buildQuery(item, mods);
  assert.equal(q.query.type, "Plate Vest");
  assert.deepEqual(q.query.stats[0].filters.map((f) => [f.id, f.value.min]), [["explicit.stat_life", 95], ["explicit.stat_fire", 40]]);
  assert.equal(q.sort.price, "asc");
  assert.equal(shouldAutoSearch(item), false);
});

test("sem mods marcados não manda filtro de stats", () => {
  const item = parseItem(RARE);
  assert.equal(buildQuery(item, matchMods(item.mods, buildStatIndex(stats))).query.stats, undefined);
});

test("único pesquisa por nome e base", () => {
  const it = parseItem(`Item Class: Rings\nRarity: Unique\nPerfect Ring\nGold Ring\n--------\nItem Level: 70\n--------\nsome flavour text`);
  const q = buildQuery(it, []);
  assert.equal(q.query.name, "Perfect Ring");
  assert.equal(q.query.type, "Gold Ring");
  assert.equal(it.mods.length, 1); // texto de ambientação é descartado depois, em matchMods
  assert.equal(matchMods(it.mods, buildStatIndex(stats)).length, 0);
  assert.equal(shouldAutoSearch(it), true);
});

test("moeda pesquisa pelo nome", () => {
  const it = parseItem(`Item Class: Stackable Currency\nRarity: Currency\nExalted Orb\n--------\nStack Size: 3/20`);
  assert.equal(buildQuery(it, []).query.type, "Exalted Orb");
});

test("item mágico acha a base mais longa", () => {
  assert.equal(findBaseType("Sturdy Plate Vest of the Whale", ["Plate", "Plate Vest", "Vest"]), "Plate Vest");
});

test("texto que não é item é recusado", () => {
  assert.equal(parseItem(""), null);
  assert.equal(parseItem("qualquer coisa"), null);
});

test("utilitários", () => {
  assert.equal(cleanMarkup("+10 to [Strength|Strength] and [Life]"), "+10 to Strength and Life");
  assert.equal(priceText({ price: { amount: 5, currency: "exalted" } }), "5 ex");
  assert.equal(priceText(null), "sem preço");
  assert.equal(defaultLeague({ result: [{ id: "Standard" }, { id: "Hardcore" }, { id: "Fate of the Vaal" }] }), "Fate of the Vaal");
});

import { modText, timeAgo } from "../src/lib/format.js";

test("lê valores no formato 50(40-50) e guarda a faixa", () => {
  const it = parseItem(`Item Class: Staves\nRarity: Rare\nGlyph Gnarl\nRending Staff\n--------\nQuality: +20% (augmented)\n--------\nRequirements:\nLevel: 62\n--------\nItem Level: 81\n--------\nGrants Skill: Level 18 Soulrend\n--------\n+5 to Level of all Chaos Spell Skills\nGain 50(40-50)% of Damage as Extra Chaos Damage\nGain 33(28-35) Mana per enemy killed`);
  assert.equal(it.quality, 20);
  assert.equal(it.reqLevel, 62);
  assert.deepEqual(it.mods.map((m) => m.kind), ["skill", "explicit", "explicit", "explicit"]);
  assert.equal(it.mods[2].text, "Gain 50% of Damage as Extra Chaos Damage");
  assert.equal(it.mods[2].value, 50);
  assert.deepEqual(it.mods[2].range, [40, 50]);
  const idx = buildStatIndex({ result: [{ id: "explicit", entries: [{ id: "explicit.stat_chaos", text: "Gain #% of Damage as Extra Chaos Damage", type: "explicit" }, { id: "explicit.stat_mana", text: "Gain # Mana per enemy killed", type: "explicit" }] }] });
  assert.deepEqual(matchMods(it.mods, idx).filter((m) => m.statId).map((m) => m.statId), ["explicit.stat_chaos", "explicit.stat_mana"]);
});

test("filtros de moeda, status e data entram na busca", () => {
  const it = parseItem(RARE);
  const q = buildQuery(it, [], { status: "securable", currency: "divine", indexed: "1day" });
  assert.equal(q.query.status.option, "securable");
  assert.deepEqual(q.query.filters.trade_filters.filters, { price: { option: "divine" }, indexed: { option: "1day" } });
  assert.equal(q.query.filters.type_filters.filters.rarity.option, "nonunique");
  assert.equal(buildQuery(it, [], { currency: "any", indexed: "any" }).query.filters.trade_filters, undefined);
});

test("mod da API pode ser texto ou objeto", () => {
  assert.equal(modText("+10 to [Strength|Strength]"), "+10 to Strength");
  assert.equal(modText({ text: "+5 to Level" }), "+5 to Level");
  assert.match(modText({ foo: 1 }), /foo/);
  assert.equal(modText(null), "");
});

test("tempo relativo", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  assert.equal(timeAgo("2026-12-19T11:59:40Z", now), "agora");
  assert.equal(timeAgo("2026-12-19T11:30:00Z", now), "30 min atrás");
  assert.equal(timeAgo("2026-12-19T07:00:00Z", now), "5h atrás");
  assert.equal(timeAgo("2026-12-17T12:00:00Z", now), "2d atrás");
});

import { parseModHeader } from "../src/lib/parser.js";
import { comboLabel, comboFromEvent } from "../src/lib/settings.js";

test("cópia avançada: tier, prefixo/sufixo e tipo de cada mod", () => {
  const it = parseItem(`Item Class: Staves\nRarity: Rare\nGlyph Gnarl\nRending Staff\n--------\nItem Level: 81\n--------\n{ Implicit Modifier — Caster }\nGrants Skill: Level 18 Soulrend\n--------\n{ Prefix Modifier "Archmage's" (Tier: 1) — Caster }\n+5 to Level of all Chaos Spell Skills\n{ Suffix Modifier "of Speed" (Tier: 4) — Speed }\n41(35-45)% increased Cast Speed\n{ Desecrated Prefix Modifier "Ulaman's" (Tier: 2) — Damage }\n10(8-12)% increased Spell Damage\n5(4-6)% increased Mana Cost`);
  assert.equal(it.advanced, true);
  assert.deepEqual(it.mods.map((m) => [m.kind, m.affix, m.tier]), [["skill", null, null], ["explicit", "P", 1], ["explicit", "S", 4], ["desecrated", "P", 2], ["desecrated", "P", 2]]);
  assert.equal(it.mods[1].modName, "Archmage's");
  assert.equal(parseItem(RARE).advanced, false);
  assert.deepEqual(parseModHeader('{ Suffix Modifier "of the Whale" (Tier: 2) — Life }'), { affix: "S", tier: 2, modName: "of the Whale", kind: null });
});

test("atalhos: rótulo e captura de teclas", () => {
  assert.equal(comboLabel("Alt+KeyE"), "Alt + E");
  assert.equal(comboLabel("Ctrl+Shift+Space"), "Ctrl + Shift + Espaço");
  assert.deepEqual(comboFromEvent({ code: "KeyD", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false }), { combo: "Alt+KeyD" });
  assert.deepEqual(comboFromEvent({ code: "KeyD", ctrlKey: true, altKey: true, shiftKey: true, metaKey: false }), { combo: "Ctrl+Alt+Shift+KeyD" });
  assert.equal(comboFromEvent({ code: "AltLeft", altKey: true }), null);
  assert.ok(comboFromEvent({ code: "KeyD", altKey: false, ctrlKey: false, shiftKey: false, metaKey: false }).error);
  assert.ok(comboFromEvent({ code: "Escape", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false }).error);
});

import { buildFilterIndex, matchProps, resolveBase } from "../src/lib/parser.js";

const WAYSTONE = `Item Class: Waystones
Rarity: Rare
Ancestral Expedition
Waystone (Tier 15)
--------
Monster Level: 79
Revives Available: 0
Item Rarity: +15% (augmented)
Pack Size: +24% (augmented)
Monster Rarity: +23%
Waystone Drop Chance: +95% (augmented)
--------
Item Level: 82
--------
{ Prefix Modifier "Cruel" (Tier: 1) — Chaos }
Monsters deal 16(15-19)% of Damage as Extra Chaos
--------
Corrupted`;

const filtersJson = { result: [
  { id: "type_filters", filters: [{ id: "category", option: { options: [{ id: "map", text: "Waystone" }, { id: "weapon", text: "Any Weapon" }] } }] },
  { id: "map_filters", filters: [
    { id: "map_tier", text: "Waystone Tier", minMax: true },
    { id: "map_packsize", text: "Pack Size", minMax: true },
    { id: "map_iir", text: "Item Rarity", minMax: true },
    { id: "map_bonus", text: "Waystone Drop Chance", minMax: true },
    { id: "map_blighted", text: "Blighted", option: {} } ] },
] };

test("waystone: status de cima viram filtros pesquisáveis", () => {
  const it = parseItem(WAYSTONE);
  assert.equal(it.baseType, "Waystone");
  assert.equal(it.baseTypeRaw, "Waystone (Tier 15)");
  assert.deepEqual(it.props.map((p) => [p.label, p.value]), [["Waystone Tier", 15], ["Revives Available", 0], ["Item Rarity", 15], ["Pack Size", 24], ["Monster Rarity", 23], ["Waystone Drop Chance", 95]]);
  assert.equal(it.props[2].text, "Item Rarity: +15%");
  const idx = buildFilterIndex(filtersJson);
  const props = matchProps(it.props, idx);
  assert.deepEqual(props.map((p) => p.filterId), ["map_tier", "map_revives", "map_iir", "map_packsize", null, "map_bonus"]);
  props[0].enabled = true; props[3].enabled = true; props[3].min = 20;
  const q = buildQuery({ ...it, category: "map", baseType: "" }, [], {}, props).query;
  assert.equal(q.type, undefined);
  assert.deepEqual(q.filters.map_filters.filters, { map_tier: { min: 15, max: 15 }, map_packsize: { min: 20 } });
  assert.equal(q.filters.type_filters.filters.category.option, "map.waystone");
});

test("tipo desconhecido cai para a categoria da classe do item", () => {
  const it = parseItem(WAYSTONE);
  const idx = buildFilterIndex(filtersJson);
  assert.equal(resolveBase(it, new Set(["Waystone (Tier 15)"]), idx).baseType, "Waystone (Tier 15)");
  assert.equal(resolveBase(it, new Set(["Waystone"]), idx).baseType, "Waystone");
  const r = resolveBase(it, new Set(["Outra Base"]), idx);
  assert.equal(r.category, "map");
  assert.equal(r.baseType, "");
});

import { listingFlags } from "../src/lib/format.js";

test("listingFlags marca corrompido, espelhado e tipos de mod", () => {
  const f = listingFlags({ corrupted: true, duplicated: true, desecratedMods: ["x"], fracturedMods: ["y"], craftedMods: ["z"] });
  assert.deepEqual(f.map((x) => x.key), ["corrupted", "mirrored", "fractured", "desecrated", "crafted"]);
  assert.deepEqual(listingFlags({ explicitMods: ["a"] }), []);
});

test("parseItem detecta item corrompido", () => {
  assert.equal(parseItem(RARE).corrupted, false);
  assert.equal(parseItem(RARE.trimEnd() + "\n--------\nCorrupted\n").corrupted, true);
});

test("mod desecrated usa o id normal quando asNormal está ligado", () => {
  const st = { result: [{ id: "explicit", entries: [{ id: "explicit.stat_life", text: "# to maximum Life", type: "explicit" }] },
    { id: "desecrated", entries: [{ id: "desecrated.stat_life", text: "# to maximum Life", type: "desecrated" }] }] };
  const raw = `Item Class: Body Armours
Rarity: Rare
Doom Shell
Plate Vest
--------
Item Level: 80
--------
{ Desecrated Prefix Modifier "Of Test" (Tier: 1) }
+95(80-100) to maximum Life
`;
  const item = parseItem(raw);
  const mods = matchMods(item.mods, buildStatIndex(st));
  const m = mods.find((x) => x.kind === "desecrated");
  assert.ok(m, "mod desecrated reconhecido");
  assert.equal(m.statId, "desecrated.stat_life");
  assert.equal(m.normalId, "explicit.stat_life");
  m.enabled = true; m.min = 90;
  const idsOf = (mm) => buildQuery(item, [mm], {}).query.stats[0].filters.map((f) => f.id);
  assert.deepEqual(idsOf(m), ["desecrated.stat_life"]);
  assert.deepEqual(idsOf({ ...m, asNormal: true }), ["explicit.stat_life"]);
});


test("status da waystone sem filtro por nome caem nos ids conhecidos do trade2", () => {
  const idx = buildFilterIndex({ result: [] });
  const r = matchProps([{ label: "Pack Size", value: 30 }, { label: "Item Rarity", value: 14 }, { label: "Revives Available", value: 0 }, { label: "Monster Level", value: 79 }], idx);
  assert.deepEqual(r.map((x) => [x.group, x.filterId]), [["map_filters", "map_packsize"], ["map_filters", "map_iir"], ["map_filters", "map_revives"], [null, null]]);
});

test("waystone pesquisa por categoria e tier exato, sem base Tier N", () => {
  const item = { rarity: "Rare", ilvl: 81, baseType: "Waystone (Tier 15)", baseTypeRaw: "Waystone (Tier 15)" };
  const props = [{ label: "Waystone Tier", value: 15, exact: true, filterId: "map_tier", group: "map_filters", enabled: true, min: 14 }];
  const q = buildQuery(item, [], {}, props).query;
  assert.equal(q.type, undefined);
  assert.equal(q.filters.type_filters.filters.category.option, "map.waystone");
  assert.deepEqual(q.filters.map_filters.filters.map_tier, { min: 14, max: 14 });
  props[0].enabled = false;
  assert.deepEqual(buildQuery(item, [], {}, props).query.filters.map_filters.filters.map_tier, { min: 15, max: 15 });
});

test("sockets de runa viram status pesquisável", () => {
  const it = parseItem(`Item Class: Staves
Rarity: Rare
Glyph Gnarl
Rending Staff
--------
Sockets: S S S 
--------
Item Level: 81
--------
+5 to Level of all Chaos Spell Skills
`);
  const sk = it.props.find((p) => p.label === "Sockets");
  assert.equal(sk.value, 3);
  const [m] = matchProps([sk], buildFilterIndex({ result: [] }));
  assert.deepEqual([m.group, m.filterId], ["equipment_filters", "rune_sockets"]);
});

import { listingMods } from "../src/lib/format.js";
test("anúncio: tipo do mod vem de domain/hash mesmo dentro de explicitMods, sem repetir", () => {
  const item = {
    explicitMods: [
      { description: "+5 to Level of all Chaos Spell Skills", domain: "explicit", hash: "stat.explicit.stat_1" },
      { description: "Gain 50% of Damage as Extra Chaos Damage", domain: "desecrated", hash: "stat.desecrated.stat_2" },
      { description: "Gain 33 Mana per enemy killed", hash: "stat.fractured.stat_3" },
    ],
    craftedMods: ["41% increased Cast Speed"],
  };
  const m = listingMods(item);
  assert.deepEqual(m.map((x) => x.kind), ["crafted", "fractured", "desecrated", "explicit"]);
  assert.equal(m.length, 4);
  assert.deepEqual(listingFlags(item).map((f) => f.key), ["fractured", "desecrated", "crafted"]);
});

test("cliente do trade manda o cookie só quando há POESESSID válido e chama /whisper com o token", async () => {
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, headers: new Map(), json: async () => ({}) }; };
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const { createTradeClient } = await import("../src/lib/trade.js");
  const t = createTradeClient(fetchFn, storage);
  assert.equal(t.hasSession(), false);
  await t.hideout("tok");
  assert.equal(calls[0].init.headers.Cookie, undefined);
  store.set("s:poesessid", "abcdef0123456789abcdef0123456789");
  assert.equal(t.hasSession(), true);
  await t.hideout("tok");
  assert.equal(calls[1].init.headers.Cookie, "POESESSID=abcdef0123456789abcdef0123456789");
  assert.ok(calls[1].url.endsWith("/api/trade2/whisper"));
  assert.equal(calls[1].init.body, JSON.stringify({ token: "tok" }));
  store.set("s:poesessid", "inválido; x=y");
  assert.equal(t.hasSession(), false);
});

test("accountName lê o nome do perfil e cai para a página da conta", async () => {
  const { createTradeClient } = await import("../src/lib/trade.js");
  const store = new Map([["s:poesessid", "abcdef0123456789abcdef0123456789"]]);
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: () => {} };
  const ok = (body) => ({ ok: true, status: 200, headers: new Map(), json: async () => body, text: async () => String(body) });
  const a = createTradeClient(async () => ok({ name: "Fulano#1234" }), storage);
  assert.equal(await a.accountName(), "Fulano#1234");
  const b = createTradeClient(async (url) => (url.includes("/api/profile") ? { ok: false, status: 404 } : ok('<a href="/account/view-profile/Fulano-1234">')), storage);
  assert.equal(await b.accountName(), "Fulano#1234");
  store.clear();
  assert.equal(await createTradeClient(async () => ok({}), storage).accountName(), null);
});

import { modCountText } from "../src/lib/format.js";

test("mais opções depende da resistência, sem restrição de classe, raridade ou nível", () => {
  for (const [cls, rarity, mod, expected] of [
    ["Boots", "Rare", "+44% to Fire Resistance (fractured)", 44],
    ["Helmet", "Normal", "+12% to Cold Resistance (rune)", 12],
    ["Shields", "Magic", "+9% to all Elemental Resistances (implicit)", 27],
    ["Jewels", "Unique", "+7% to Cold and Lightning Resistances", 14],
    ["Amuletos", "Unique", "+10% à resistência a dano de fogo", 10],
    ["Luvas", "Rare", "+14% à resistência a dano de caos e elétrico", 14],
    ["Cintos", "Normal", "+8% a todas as resistências elementais (implicit)", 24],
    ["Armour", "Unique", "-12% to Fire Resistance\n+20% to Lightning Resistance", 8],
    ["Rings", "Rare", "+30% to Chaos Resistance\n+1% to Maximum Cold Resistance", 0],
  ]) {
    for (const level of ["", "Item Level: 70\n--------\n"]) {
      const it = parseItem("Item Class: " + cls + "\nRarity: " + rarity + "\nTest\n--------\n" + level + mod);
      const mods = matchMods(it.mods, new Map());
      assert.equal(mods.some(m => elementCount(m)), expected > 0, cls);
      assert.equal(elementalTotal(mods), expected, cls);
    }
  }
});

test("Vortex Finger: alterna entre os sufixos e o total sem duplicar filtros", () => {
  const it = parseItem("Item Class: Rings\nRarity: Rare\nVortex Finger\nPrismatic Ring\n--------\nItem Level: 79\n--------\n+9(7-10)% to all Elemental Resistances (implicit)\n--------\n+101 to maximum Life\n+36% to Lightning Resistance\n+34% to Fire Resistance (crafted)");
  const index = buildStatIndex({ result: [{ entries: [
    { type: "implicit", id: "implicit.stat_2901986750", text: "#% to all Elemental Resistances" },
    { type: "explicit", id: "explicit.life", text: "# to maximum Life" },
    { type: "explicit", id: "explicit.stat_1671376347", text: "#% to Lightning Resistance" },
    { type: "crafted", id: "crafted.stat_3372524247", text: "#% to Fire Resistance" },
  ] }] });
  const mods = mergeSameStat(matchMods(it.mods, index));
  applyQuickSearch(it, mods, []);
  const original = buildQuery(it, mods);
  assert.equal(original.query.stats[0].filters.length, 3);
  assert.equal(elementalTotal(mods), 97);
  for (const elementalMin of [97, 70]) {
    const filters = buildQuery(it, mods, { elementalMin }).query.stats[0].filters;
    assert.deepEqual(filters.map(f => [f.id, f.value.min]), [
      ["pseudo.pseudo_total_elemental_resistance", elementalMin], ["explicit.life", 101],
    ]);
  }
  assert.deepEqual(buildQuery(it, mods), original);
  assert.equal(buildQuery(it, mods, { elementalMin: 70, broad: true }).query.stats[0].filters[0].value.min, 63);
});

test("total soma mods duplos e repetidos, exclui caos puro, máximo e condicionais", () => {
  const mod = (id, value, kind = "explicit") => ({ kind, value, min: value, statId: kind + ".stat_" + id, text: String(value), range: null, enabled: true });
  const mods = mergeSameStat([
    mod(2915988346, 12), mod(3465022881, 10), mod(2923486259, 40),
    mod(4095671657, 5), mod(38301299, 20), mod(4220027924, 4, "rune"),
    mod(4220027924, 8, "rune"), mod(2901986750, 7, "fractured"),
  ]);
  assert.equal(elementalTotal(mods), 24 + 10 + 12 + 21);
  const filters = buildQuery({}, mods, { elementalMin: 67 }).query.stats[0].filters;
  assert.deepEqual(filters.map(f => f.id), ["pseudo.pseudo_total_elemental_resistance", "explicit.stat_2923486259", "explicit.stat_4095671657", "explicit.stat_38301299"]);
});

test("Seven-League Step: assinatura não conta em inglês ou português, penalidade continua", () => {
  for (const [header, speed, signature] of [
    ["Item Class: Boots\nRarity: Unique\nSeven-League Step\nFeatherweight Boots", "40% increased Movement Speed", "- Icius Perandus, Antiquities Collection, Item 202"],
    ["Classe do Item: Botas\nRaridade: Único\nPasso das Sete Léguas\nBotas Superleves", "Velocidade de movimento aumentada em 40%", "— Icius Perandus, Coleção de Antiguidades, Item 202"],
  ]) {
    const raw = header + "\n--------\nItem Level: 80\n--------\n" + speed + "\n--------\n\"...\"\n" + signature;
    const item = parseItem(normalizeLang(raw, "pt"));
    const mods = matchMods(item.mods, new Map());
    assert.deepEqual(mods.map(m => m.text), [speed]);
    assert.equal(modCountText(mods), "1 modificador");
    const penalty = parseItem(normalizeLang(raw.replace(signature, "-20% to Fire Resistance"), "pt"));
    assert.ok(penalty.mods.some(m => m.text.startsWith("-20%")));
  }
});
test("contagem de modificadores só conta afixos e mostra prefixos/sufixos", () => {
  assert.equal(modCountText([{ kind: "explicit", affix: "P" }, { kind: "fractured", affix: "S" }, { kind: "rune" }, { kind: "implicit" }]), "2 modificadores · 1 prefixo · 1 sufixo");
  assert.equal(modCountText([{ kind: "explicit", affix: null }]), "1 modificador");
  assert.equal(modCountText([{ kind: "implicit" }]), "");
});

test("base desmarcada pesquisa a categoria inteira", () => {
  const it = { rarity: "Rare", ilvl: 81, baseType: "Rending Staff", anyCategory: "weapon.staff" };
  assert.equal(buildQuery(it, [], {}).query.type, "Rending Staff");
  const q = buildQuery(it, [], { anyBase: true }).query;
  assert.equal(q.type, undefined);
  assert.equal(q.filters.type_filters.filters.category.option, "weapon.staff");
  assert.equal(q.filters.type_filters.filters.rarity.option, "nonunique");
});

test("resolveBase guarda a categoria da classe do item", () => {
  const it = parseItem(`Item Class: Staves\nRarity: Rare\nGlyph Gnarl\nRending Staff\n--------\nItem Level: 81\n--------\n+5 to Level of all Chaos Spell Skills\n`);
  const r = resolveBase(it, new Set(["Rending Staff"]), { byLabel: new Map(), categories: new Map() });
  assert.equal(r.anyCategory, "weapon.staff");
  assert.equal(r.baseType, "Rending Staff");
});

import { applyQuickSearch } from "../src/lib/query.js";
test("pesquisa rápida: marca mods de afixo; waystone marca status menos Revives", () => {
  const mods = [{ kind: "explicit", statId: "a" }, { kind: "desecrated", statId: "b" }, { kind: "rune", statId: "c" }, { kind: "implicit", statId: "d" }, { kind: "explicit", statId: null }];
  applyQuickSearch({ baseType: "Rending Staff" }, mods, []);
  assert.deepEqual(mods.map((m) => !!m.enabled), [true, true, false, false, false]);
  const props = [{ label: "Waystone Tier", filterId: "map_tier" }, { label: "Revives Available", filterId: "map_revives" }, { label: "Pack Size", filterId: "map_packsize" }, { label: "Algo", filterId: null }];
  const wm = [{ kind: "explicit", statId: "a" }];
  applyQuickSearch({ baseTypeRaw: "Waystone (Tier 15)" }, wm, props);
  assert.deepEqual(props.map((p) => !!p.enabled), [true, false, true, false]);
  assert.equal(!!wm[0].enabled, false);
});

test("mod híbrido (um cabeçalho, duas linhas) conta como um só modificador", () => {
  const it = parseItem(`Item Class: Staves
Rarity: Rare
Glyph Gnarl
Rending Staff
--------
Item Level: 81
--------
{ Prefix Modifier "Apocalyptic" (Tier: 1) }
+5 to Level of all Chaos Spell Skills
{ Crafted Suffix Modifier "of the Stars" (Tier: 1) }
Gain 13(11-16)% of Elemental Damage as Extra Cold Damage
41(39-47)% increased Cast Speed
`);
  const mods = matchMods(it.mods, new Map());
  assert.equal(mods.length, 3);
  assert.equal(modCountText(mods), "2 modificadores · 1 prefixo · 1 sufixo");
  const rows = listingMods({ explicitMods: [
    { description: "A", domain: "explicit", mods: [{ name: "X", tier: "P1" }] },
    { description: "B", domain: "crafted", mods: [{ name: "of the Stars", tier: "S1" }] },
    { description: "C", domain: "crafted", mods: [{ name: "of the Stars", tier: "S1" }] },
  ] });
  assert.equal(modCountText(rows), "2 modificadores · 1 prefixo · 1 sufixo");
});

test("raridade marcada pesquisa só a raridade do item; busca ampla baixa o mínimo em 10%", () => {
  const it = { rarity: "Rare", ilvl: 81, baseType: "Rending Staff" };
  assert.equal(buildQuery(it, [], { rarityOn: true }).query.filters.type_filters.filters.rarity.option, "rare");
  assert.equal(buildQuery(it, [], { rarityOn: false }).query.filters.type_filters.filters.rarity.option, "nonunique");
  const mods = [{ enabled: true, statId: "a", min: 50 }, { enabled: true, statId: "b", min: 5 }];
  assert.deepEqual(buildQuery(it, mods, {}).query.stats[0].filters.map((f) => f.value.min), [50, 5]);
  assert.deepEqual(buildQuery(it, mods, { broad: true }).query.stats[0].filters.map((f) => f.value.min), [45, 4]);
});

test("Item Level e Requires Level têm filtro do trade", () => {
  const r = matchProps([{ label: "Item Level", value: 81 }, { label: "Requires Level", value: 62, exact: true }], buildFilterIndex({ result: [] }));
  assert.deepEqual(r.map((x) => [x.group, x.filterId]), [["type_filters", "ilvl"], ["req_filters", "lvl"]]);
});

import { parseOverview, normalizeSpark, formatPrice, formatChange, pickLeague, sortRows } from "../src/lib/market.js";

test("market: parseOverview junta linhas, nomes e ícones", () => {
  const r = parseOverview({
    core: { primary: "divine", items: [{ id: "divine", name: "Divine Orb", image: "/a/d.png" }, { id: "chaos", name: "Chaos Orb", image: "/a/c.png" }] },
    lines: [{ id: "chaos", primaryValue: 0.2, volumePrimaryValue: 1500, sparkline: { data: [1, 2, null, 3], totalChange: 12.5 } }],
  });
  assert.equal(r.primary, "Divine Orb");
  assert.equal(r.rows[0].name, "Chaos Orb");
  assert.equal(r.rows[0].change, 12.5);
  assert.match(r.rows[0].icon, /^https:\/\/web\.poecdn\.com\//);
});
test("market: normalizeSpark calcula variação de lista simples", () => {
  assert.equal(normalizeSpark([10, 12, 15]).change, 50);
});
test("market: formatPrice inverte abaixo de 1", () => {
  assert.equal(formatPrice(4).text, "4");
  assert.equal(formatPrice(0.25).text, "4 ↔ 1");
  assert.equal(formatChange(-3.2), "-3.2%");
});
test("market: pickLeague e sortRows", () => {
  assert.equal(pickLeague([{ id: "Fate" }, { id: "Standard" }], "Standard"), "Standard");
  assert.equal(pickLeague([{ id: "Fate" }, { id: "Standard" }], "Outra"), null);
  assert.deepEqual(sortRows([{ name: "a", price: 1 }, { name: "b", price: 5 }], "price", -1).map((x) => x.name), ["b", "a"]);
});

test("market: nome pelo id, ícones do core e volume em unidades", () => {
  const r = parseOverview({
    core: { primary: "divine", items: [{ id: "divine", name: "Divine Orb", image: "https://x/d.webp" }] },
    items: [{ id: "mirror", name: "Mirror of Kalandra", image: "https://x/m.webp" }],
    lines: [{ id: "mirror", primaryValue: 100, volumePrimaryValue: 1000 }, { id: "greater-jewellers-orb", primaryValue: 0.5, volumePrimaryValue: 10 }],
  });
  assert.equal(r.rows[0].name, "Mirror of Kalandra");
  assert.equal(r.rows[0].volume, 10);
  assert.equal(r.rows[1].name, "Greater Jewellers Orb");
  assert.equal(r.icons.divine, "https://x/d.webp");
});

test("tablet: implícito do tipo, usos restantes e texto alternativo de mod de mapa", () => {
  const it = parseItem(`Item Class: Tablet
Rarity: Rare
Doom Tablet
Delirium Precursor Tablet
--------
Item Level: 79
--------
Adds a Mirror of Delirium to a Map
6 uses remaining
--------
{ Prefix Modifier "A" (Tier: 1) }
Map contains 3(2-3) additional Rare Chests
`);
  const mods = matchMods(it.mods, buildStatIndex({ result: [] }));
  assert.equal(mods[0].statId, "implicit.stat_3879011313");
  assert.equal(mods[1].statId, "pseudo.pseudo_number_of_uses_remaining");
  assert.equal(mods[1].value, 6);
  assert.equal(mods[1].min, 10);
  assert.equal(mods[1].enabled, true);
  assert.equal(mods[2].statId, "explicit.stat_231864447");
});

test("armadura: prefere o mod (Local) e soma mods do mesmo status", () => {
  const st = { result: [{ id: "explicit", entries: [
    { id: "explicit.g", text: "# to maximum Energy Shield", type: "explicit" },
    { id: "explicit.l", text: "# to maximum Energy Shield (Local)", type: "explicit" },
    { id: "explicit.life", text: "# to maximum Life", type: "explicit" }] }] };
  const it = parseItem(`Item Class: Helmets
Rarity: Rare
Woe Ward
Kamasan Tiara
--------
Energy Shield: 210
--------
Item Level: 84
--------
{ Prefix Modifier "A" (Tier: 1) }
+54(48-60) to maximum Energy Shield
{ Prefix Modifier "B" (Tier: 1) }
+165(150-170) to maximum Life
{ Prefix Modifier "C" (Tier: 2) }
+38(33-41) to maximum Life
`);
  assert.equal(it.hasLocal, true);
  const mods = mergeSameStat(matchMods(it.mods, buildStatIndex(st), { local: it.hasLocal }));
  assert.equal(mods[0].statId, "explicit.l");
  const life = mods.filter((m) => m.statId === "explicit.life");
  assert.equal(life[0].text, "+203 to maximum Life");
  assert.equal(life[0].tierLabel, "P1+P2");
  assert.equal(life[1].hidden, true);
  mods.forEach((m) => (m.enabled = true));
  const q = buildQuery(it, mods).query.stats[0].filters;
  assert.deepEqual(q.find((f) => f.id === "explicit.life").value, { min: 203 });
  assert.equal(q.length, 2);
});

import { normalizeLang } from "../src/lib/parser.js";
test("português: rótulos do texto copiado viram os do parser", () => {
  const pt = `Classe do Item: Peitorais
Raridade: Raro
Veste de Assassino
Veste de Seda
--------
Requer: Nível 65, 100 Int
--------
Nível do Item: 80
--------
{ Modificador de Prefixo "Hale" (Tier: 3) — Vida }
+50 de vida máxima
Restam 10 utilizações
Corrompido`;
  const out = normalizeLang(pt, "pt");
  assert.match(out, /^Item Class: Peitorais$/m);
  assert.match(out, /^Rarity: Rare$/m);
  assert.match(out, /^Item Level: 80$/m);
  assert.match(out, /^Requires: Level 65, 100 Int$/m);
  assert.match(out, /^\{ Prefix Modifier "Hale" \(Tier: 3\)/m);
  assert.match(out, /^10 uses remaining$/m);
  assert.match(out, /^Corrupted$/m);
  assert.equal(normalizeLang(pt, "en"), pt);
});

import { buildNameMap, translateRow } from "../src/lib/names.js";
test("nomes em português para o Market Prices", () => {
  const st = (t, img) => ({ result: [{ id: "c", entries: [{ id: "divine", text: t, image: img }] }] });
  const map = buildNameMap(st("Divine Orb", "/x/Art/Currency/DivineOrb.png"), st("Orbe Divino", "/x/Art/Currency/DivineOrb.png"), { result: [] }, { result: [] });
  assert.equal(translateRow({ name: "Divine Orb", icon: "" }, map).name, "Orbe Divino");
  assert.equal(translateRow({ name: "Outro", icon: "https://a/b/divineorb.webp" }, map).name, "Orbe Divino");
  assert.equal(translateRow({ name: "Nada", icon: "" }, map).name, "Nada");
});

import { T, Tmsg } from "../src/lib/i18n.js";
test("interface em português por padrão e em inglês quando s:ui=en", () => {
  assert.equal(T("Pesquisando…"), "Pesquisando…");
  globalThis.localStorage = { getItem: (k) => (k === "s:ui" ? "en" : null) };
  try {
    assert.equal(T("Pesquisando…"), "Searching…");
    assert.equal(T("{n} min atrás", { n: 5 }), "5 min ago");
    assert.equal(Tmsg("Erro ao procurar atualização: x"), "Error checking for updates: x");
    assert.equal(T("frase sem tradução"), "frase sem tradução");
  } finally { delete globalThis.localStorage; }
});

import { parseStack, findMarketItem, pickCurrency } from "../src/lib/pricecard.js";
import { reverseNames } from "../src/lib/names.js";
test("cartão de mercado: pilha, busca por nome e moeda de exibição", async () => {
  assert.deepEqual(parseStack("Item Class: Stackable Currency\n--------\nStack Size: 6/10\n--------"), { n: 6, max: 10 });
  assert.deepEqual(parseStack("Tamanho da Pilha: 1.234/5.000"), { n: 1234, max: 5000 });
  assert.equal(parseStack("Rarity: Rare"), null);
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const calls = [];
  const client = { overview: async (_l, type) => { calls.push(type); return { rows: type === "Abyss" ? [{ name: "Omen of Putrefaction", price: 1 }] : [] }; } };
  const hit = await findMarketItem(client, "L", ["Presságio da Putrefação", "Omen of Putrefaction"], storage);
  assert.equal(hit.type, "Abyss");
  calls.length = 0;
  await findMarketItem(client, "L", ["Presságio da Putrefação", "Omen of Putrefaction"], storage); // 2ª vez: vai direto na categoria lembrada
  assert.deepEqual(calls, ["Abyss"]);
  assert.equal(await findMarketItem({ overview: async () => ({ rows: [] }) }, "L", ["Nada"], { getItem: () => "", setItem() {} }), null);
  assert.equal(reverseNames({ "omen of putrefaction": "Presságio da Putrefação" })["presságio da putrefação"], "omen of putrefaction");
  const refs = { chaos: 0.04, exalted: 0.003, icons: { chaos: "c", exalted: "e" }, primaryIcon: "d" };
  assert.equal(pickCurrency(5, refs).icon, "d");
  assert.equal(pickCurrency(0.5, refs).icon, "c");
  assert.equal(pickCurrency(0.05, refs).icon, "e");
});

import { parseItem as pi2, resolveBase as rb2 } from "../src/lib/parser.js";
test("item Normal (nome = base) pode pesquisar só a base ou a categoria toda", () => {
  const txt = "Item Class: Body Armours\nRarity: Normal\nExceptional Wolfskin Mantle\n--------\nItem Level: 81\n";
  const it = rb2(pi2(txt), new Set(["Exceptional Wolfskin Mantle"]), { categories: new Map() });
  assert.equal(it.baseType, "Exceptional Wolfskin Mantle");
  assert.equal(it.anyCategory, "armour.chest");
  const pt = rb2(pi2(txt.replace("Body Armours", "Peitorais")), new Set(["Exceptional Wolfskin Mantle"]), { categories: new Map() });
  assert.equal(pt.anyCategory, "armour.chest");
});

import { clearOldDiagnostics, readCounts, recordCounts } from "../src/lib/diagnostics.js";
import { createMarketClient } from "../src/lib/market.js";
import { fillLeagueSelect } from "../src/lib/settings.js";

function memoryStore() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
}

test("diagnóstico descarta histórico legado e exporta apenas números permitidos", () => {
  const s = memoryStore();
  for (const key of ["pcraw", "pclog", "diag"]) s.setItem(key, "privado");
  clearOldDiagnostics(s);
  for (const key of ["pcraw", "pclog", "diag"]) assert.equal(s.getItem(key), null);
  recordCounts(s, [{ text: "privado", statId: "x", enabled: true }], [], 306);
  assert.doesNotMatch(s.getItem("diag:counts"), /privado/);
  s.setItem("diag:counts", JSON.stringify({ ...readCounts(s), hideout_token: "privado" }));
  assert.deepEqual(readCounts(s), { mods: 1, matched: 1, active: 1, properties: 0, results: 306 });
});

test("poe.ninja para no primeiro 429 e compartilha a pausa entre janelas", async () => {
  const s = memoryStore();
  let count = 0;
  const fetch = async () => { count++; return { status: 429, headers: { get: () => "60" } }; };
  await assert.rejects(findMarketItem(createMarketClient(fetch, s), "A", ["Missing"], s), { status: 429 });
  await assert.rejects(createMarketClient(fetch, s).overview("A", "Abyss"), { status: 429 });
  assert.equal(count, 1);
});

test("busca de moeda substituída interrompe a varredura de categorias", async () => {
  let calls = 0;
  const client = { overview: async () => { calls++; return { rows: [] }; } };
  assert.equal(await findMarketItem(client, "A", ["Missing"], memoryStore(), () => calls === 0), null);
  assert.equal(calls, 1);
});

test("liga sincroniza mudanças locais e da outra janela sem substituir liga ausente", async () => {
  const handlers = {};
  const addEventListener = (k, f) => { handlers[k] = f; };
  const select = { options: [{ value: "A" }, { value: "B" }], addEventListener };
  const leagues = async () => ({ result: [{ id: "A" }, { id: "B" }] });
  globalThis.window = { addEventListener };
  globalThis.localStorage = memoryStore();
  try {
    const changes = [];
    await fillLeagueSelect(select, { leagues }, defaultLeague, () => changes.push(select.value));
    select.value = "B";
    handlers.change();
    assert.equal(localStorage.getItem("s:league"), "B");
    handlers.storage({ key: "s:league", newValue: "A" });
    assert.deepEqual(changes, ["B", "A"]);
    assert.equal(pickLeague(["A", "B"], "C"), null);
  } finally { delete globalThis.window; delete globalThis.localStorage; }
});

test("mínimo decimal da regeneração é preservado em inglês e português", () => {
  for (const [lang, mod, stat] of [
    ["en", "20.4(18.1-23) Life Regeneration per second", "# Life Regeneration per second"],
    ["pt", "20,4(18,1-23) de Vida Regenerada por segundo", "# de Vida Regenerada por segundo"],
  ]) {
    const item = parseItem(normalizeLang("Item Class: Boots\nRarity: Rare\nDread Spark\nLuxurious Slippers\n--------\nItem Level: 84\n--------\n" + mod, lang));
    const index = buildStatIndex({ result: [{ id: "explicit", entries: [{ text: stat, id: "regen" }] }] });
    const mods = matchMods(item.mods, index);
    assert.equal(mods[0].min, 20.4);
    mods[0].enabled = true;
    assert.equal(buildQuery(item, mods).query.stats[0].filters[0].value.min, 20.4);
    assert.equal(buildQuery(item, mods, { broad: true }).query.stats[0].filters[0].value.min, 18.36);
  }
});

test("tablet raro em pt-BR exibe 6 usos e pesquisa com 10 até a edição", () => {
  const raw = "Classe do Item: Tablet\nRaridade: Raro\nTeste\nTablet\n--------\nSoquetes: S S\n--------\nNível do Item: 79\n--------\nRestam 6 utilizações";
  const item = parseItem(normalizeLang(raw, "pt"));
  assert.equal(item.props.find(p => p.label === "Sockets").text, "Sockets: 2");
  const [uses] = matchMods(item.mods, new Map());
  assert.equal(uses.value, 6);
  assert.equal(uses.enabled, true);
  assert.equal(buildQuery(item, [uses], { broad: true }).query.stats[0].filters[0].value.min, 10);
  uses.min = 6;
  assert.equal(buildQuery(item, [uses]).query.stats[0].filters[0].value.min, 6);
  uses.enabled = false;
  assert.equal(buildQuery(item, [uses]).query.stats, undefined);
});

test("tablets únicos mantêm os usos atuais, comuns e mágicos iniciam com 10", () => {
  for (const [rarity, line, min] of [["Unique","5 uses remaining",5], ["Única","Resta 1 utilização",1], ["Normal","3 uses remaining",10], ["Magic","7 uses remaining",10]]) {
    const raw = "Item Class: Tablets\nRarity: " + rarity + "\nCruel Hegemony\nOverseer Tablet\n--------\nItem Level: 80\n--------\n" + line;
    const pt = "Classe do Item: Tábuas\nRaridade: Única\nHegemonia Cruel\nTábua do Supervisor\n--------\nNível do Item: 80\n--------\n" + line;
    const item = parseItem(rarity === "Única" ? normalizeLang(pt, "pt") : raw);
    if (rarity === "Única") assert.equal(item.rarity, "Unique");
    const mods = matchMods(item.mods, new Map());
    if (!shouldAutoSearch(item)) applyQuickSearch(item, mods, []);
    assert.equal(buildQuery(item, mods, { broad: true }).query.stats[0].filters[0].value.min, min);
    mods[0].min = 2;
    assert.equal(buildQuery(item, mods).query.stats[0].filters[0].value.min, 2);
  }
});

test("32 Divine em Chaos, sem autocotação e com precisão por unidade", async () => {
  const { cardAmount } = await import("../src/lib/pricecard.js");
  const refs = { chaos: 1/24.6, exalted: 1/347 };
  for (const count of [1, 32]) {
    const quote = pickCurrency(count, refs, "divine");
    assert.equal(quote.id, "chaos");
    assert.equal(cardAmount(count / quote.per, "en"), count === 1 ? "24.6" : "787.2");
  }
  assert.equal(pickCurrency(5 * refs.chaos, refs, "chaos").id, "exalted");
  assert.equal(pickCurrency(refs.exalted, refs, "exalted").id, "chaos");
  assert.equal(pickCurrency(32, {}, "divine"), null);
  assert.equal(cardAmount(0.07047, "pt", true), "0,07047");
  assert.equal(cardAmount(64 * 0.07047, "pt"), "4,51");
});

test("mercado exibe volume em unidades, marca os favoritos e ignora a aba atrasada", async () => {
  const { initMarket } = await import("../src/market-ui.js");
  const nodes = {};
  const $ = id => nodes[id] ??= { value: "", addEventListener() {}, querySelectorAll: () => [] };
  const mock = memoryStore();
  mock.setItem("s:ui", "en");
  mock.setItem("market:favs", '["Currency|exalted"]');
  const json = data => ({ ok: true, json: async () => data });
  let unblock, started;
  const ready = new Promise(resolve => { started = resolve; });
  const fetchFn = async url => {
    if (url.endsWith("/leagues")) return json(["L"]);
    const type = new URL(url).searchParams.get("type");
    if (type === "Runes") {
      started();
      await new Promise(resolve => { unblock = resolve; });
    }
    return json({ lines: type === "Currency" ? [
      { id: "chaos", primaryValue: 0.04 },
      { id: "exalted", primaryValue: 0.01, volumePrimaryValue: 1 }
    ] : [{ id: type, primaryValue: 1 }] });
  };
  const { setTimeout, setInterval } = globalThis;
  try {
    globalThis.localStorage = mock;
    globalThis.document = { querySelector: $, querySelectorAll: () => [] };
    globalThis.setTimeout = globalThis.setInterval = () => 0;
    const market = initMarket({ fetchFn, $ });
    await market.show("__fav");
    assert.match($("mk-table").innerHTML, /class="star on"/);
    assert.ok($("mk-table").innerHTML.includes('<td class="c-vol">100</td>'));
    const slow = market.show("Runes");
    await ready;
    await market.show("Idols");
    unblock();
    await slow;
    assert.match($("mk-table").innerHTML, /data-id="Idols"/);
    assert.doesNotMatch($("mk-table").innerHTML, /data-id="Runes"/);
  } finally {
    Object.assign(globalThis, { setTimeout, setInterval });
    delete globalThis.localStorage;
    delete globalThis.document;
  }
});

test("sessão fica fora dos dados públicos e da busca em ambos os idiomas", async () => {
  const { createTradeClient } = await import("../src/lib/trade.js");
  for (const lang of ["pt", "en"]) {
    const storage = memoryStore();
    storage.setItem("s:poesessid", "abcdefghijklmnop");
    const calls = [];
    const client = createTradeClient(async (url, init) => {
      calls.push({ url, cookie: init.headers.Cookie });
      return { ok: true, status: 200, json: async () => ({ result: [] }) };
    }, storage, { lang: () => lang });
    await Promise.all([client.stats(), client.items(), client.filters(), client.leagues(), client.nameSources()]);
    await client.search("Standard", {});
    assert.ok(calls.every(c => c.cookie === undefined));
    await client.listings("id", ["one"]);
    assert.equal(calls.at(-1).cookie, "POESESSID=abcdefghijklmnop");
    storage.removeItem("s:poesessid");
    await client.listings("id", ["two"]);
    assert.equal(calls.at(-1).cookie, undefined);
  }
});

test("rótulos de equipamento e categorias mudam de idioma, IDs permanecem estáveis", async () => {
  const { propertyLabel } = await import("../src/lib/format.js");
  const { MARKET_TYPES } = await import("../src/lib/market.js");
  const level = { label: "Item Level", text: "Item Level: 84" };
  const sockets = { label: "Sockets", value: 2 };
  const names = () => Object.fromEntries(MARKET_TYPES.map(([id, label]) => [id, T(label)]));
  assert.equal(propertyLabel(level), "Nível do Item: 84");
  assert.equal(propertyLabel(sockets), "Encaixes: 2");
  assert.equal(names().Currency, "Moedas");
  assert.equal(names().AtziriTemple, "Templo de Atziri");
  globalThis.localStorage = memoryStore();
  localStorage.setItem("s:ui", "en");
  try {
    assert.equal(propertyLabel(level), "Item Level: 84");
    assert.equal(propertyLabel(sockets), "Sockets: 2");
    assert.equal(names().Currency, "Currency");
    assert.equal(names().AtziriTemple, "Atziri's Temple");
    assert.equal(names().SoulCores, "Soul Cores");
  } finally { delete globalThis.localStorage; }
});
