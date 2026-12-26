import test from "node:test";
import assert from "node:assert/strict";

// Painel real, com dados locais e eventos simulados. Nenhum atalho ou acesso ao jogo.
test("Alt+E sem cópia, troca de item, foco e avisos do atualizador", async () => {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      style: {}, querySelector: () => null, addEventListener(name, fn) { this[name] = fn; }, getBoundingClientRect: () => ({ height: 200 }),
    });
    return elements.get(id);
  }
  const events = new Map();
  const stages = [];
  const saved = new Map([["s:lang", "pt"]]);
  let reads = 0, visible = 0, focus = 0;
  let clipboard = "não é um item";
  const win = {
    setPosition: async () => {}, setSize: async () => {},
    show: async () => { visible++; },
  };
  let resolveCurrency, startCurrency;
  const started = new Promise(resolve => { startCurrency = resolve; });
  const response = body => ({ ok: true, json: async () => body });
  const queries = [];
  const fetch = async (url, init) => {
    if (url.endsWith("/data/stats")) return response({ result: [{ entries: [
      { type: "implicit", id: "implicit.stat_2901986750", text: "#% a todas as resistências elementais" },
      { type: "explicit", id: "explicit.stat_1671376347", text: "#% à resistência a dano elétrico" },
      { type: "crafted", id: "crafted.stat_3372524247", text: "#% à resistência a dano de fogo" },
    ] }] });
    if (url.endsWith("/leagues")) return response(url.includes("poe.ninja") ? ["A"] : { result: [{ id: "A" }] });
    if (url.includes("type=Currency")) {
      startCurrency();
      return new Promise(resolve => { resolveCurrency = resolve; });
    }
    if (url.includes("/search/")) {
      queries.push(JSON.parse(init.body).query);
      return response({ id: "sim", result: [], total: 0 });
    }
    return response({ result: [] });
  };
  globalThis.localStorage = {
    getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k)
  };
  globalThis.document = { getElementById: element, addEventListener() {} };
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.window = {
    addEventListener() {}, screen: { availHeight: 1080 },
    __TAURI__: {
      window: { getCurrentWindow: () => win }, dpi: { LogicalSize: class {}, LogicalPosition: class {} },
      core: { invoke: async cmd => { if (cmd === "restore_game_focus") focus++; } },
      app: { getVersion: async () => "teste" }, http: { fetch },
      event: { listen: (name, fn) => events.set(name, fn), emit: async (name, payload) => {
        assert.equal(name, "price-stage");
        stages.push(payload);
      } },
      clipboardManager: { readText: async () => { reads++; return clipboard; } },
    },
  };
  try {
    await import("../src/main.js");
    let press = 0;
    const price = () => events.get("price-check")({ payload: ++press });
    events.get("price-empty")();
    assert.equal(reads, 0);
    assert.equal(visible, 0);
    await price();
    assert.equal(visible, 0);
    assert.deepEqual(stages, [[1, "invalid"]]);
    assert.ok(![...saved.values()].join("").includes(clipboard));

    clipboard = "Classe do Item: Moedas\nRaridade: Moeda\nDivine Orb\n--------\nTamanho da Pilha: 3/10";
    const slow = price();
    await started;
    clipboard = "Classe do Item: Peitorais\nRaridade: Normal\nVeste de Seda\n--------\nNível do Item: 81";
    await price();
    resolveCurrency(response({ lines: [{ id: "divine", name: "Divine Orb", primaryValue: 1 }] }));
    await slow;
    assert.deepEqual(stages, [[1, "invalid"], [2, "parsed"], [3, "parsed"], [3, "shown"]]);
    assert.equal(visible, 1);
    assert.equal(focus, 1);
    assert.equal(element("mcard").hidden, true);
    assert.equal(element("card").hidden, false);
    assert.match(element("lines").innerHTML, /Nível do Item: 81/);
    assert.equal(element("extra").hidden, true);
    const status = element("status").textContent;
    assert.match(status, /Liga A/);
    events.get("update-status")?.({ payload: "Você está na versão mais recente." });
    assert.equal(element("status").textContent, status);
    events.get("price-empty")();
    assert.equal(element("card").hidden, true);
    assert.equal(reads, 3);

    clipboard = "Classe do Item: Anéis\nRaridade: Raro\nTeste\nAnel Prismático\n--------\nNível do Item: 79\n--------\n+9% a todas as resistências elementais (implicit)\n--------\n+36% à resistência a dano elétrico\n+34% à resistência a dano de fogo (crafted)";
    await price();
    const lines = element("lines");
    const extra = element("extra-filters");
    const toggle = checked => extra.change({ target: { dataset: { elemental: "toggle" }, checked } });
    assert.equal(element("extra").hidden, false);
    assert.equal(element("extra").open, false);
    element("extra").open = true;
    assert.doesNotMatch(lines.innerHTML, /Total de resistências elementais/);
    assert.match(extra.innerHTML, /Total de resistências elementais/);
    assert.match(extra.innerHTML, /97%/);
    assert.equal(queries.at(-1).stats[0].filters.length, 2);
    toggle(true);
    assert.equal(element("results").hidden, true);
    assert.match(extra.innerHTML, /value="97"/);
    assert.match(lines.innerHTML, /36% à resistência a dano elétrico/);
    assert.match(lines.innerHTML, /34% à resistência a dano de fogo/);
    assert.equal(lines.innerHTML.match(/ covered/g).length, 3);
    assert.doesNotMatch(lines.innerHTML, /data-min=/);
    extra.input({ target: { dataset: { elemental: "min" }, value: "70" } });
    element("extra").open = false;
    assert.equal(element("extra-active").hidden, false);
    element("search").click();
    await new Promise(resolve => setTimeout(resolve, 1600));
    assert.deepEqual(queries.at(-1).stats[0].filters, [
      { id: "pseudo.pseudo_total_elemental_resistance", disabled: false, value: { min: 70 } },
    ]);
    toggle(false);
    assert.match(lines.innerHTML, /value="36"/);
    assert.match(lines.innerHTML, /value="34"/);
    await price();
    assert.equal(queries.at(-1).stats[0].filters.length, 2);
    assert.equal(element("extra").open, false);
    assert.doesNotMatch(extra.innerHTML, /data-elemental="min"/);
    const oldFocus = focus;
    win.show = async () => { throw Error("private error"); };
    await price();
    assert.deepEqual(stages.at(-1), [6, "panel_error"]);
    assert.equal(focus, oldFocus);
    window.__TAURI__.clipboardManager.readText = async () => { throw Error("private error"); };
    await price();
    assert.deepEqual(stages.at(-1), [7, "read_error"]);
    assert.equal(element("card").hidden, true);
    assert.doesNotMatch(JSON.stringify(stages), /private|Classe do Item|Anel|não é um item/);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.localStorage;
    delete globalThis.ResizeObserver;
  }
});
