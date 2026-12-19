import test from "node:test";
import assert from "node:assert/strict";
import { parseItem, buildStatIndex, matchMods, findBaseType, cleanMarkup } from "../src/lib/parser.js";
import { buildQuery, shouldAutoSearch, priceText } from "../src/lib/query.js";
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
