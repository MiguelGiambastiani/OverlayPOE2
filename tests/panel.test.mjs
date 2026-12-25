import test from "node:test";
import assert from "node:assert/strict";

// Painel real, com dados locais e eventos simulados. Nenhum atalho ou acesso ao jogo.
test("Alt+E sem cópia, troca de item, foco e avisos do atualizador", async () => {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      style: {}, addEventListener() {}, getBoundingClientRect: () => ({ height: 200 }),
    });
    return elements.get(id);
  }
  const events = new Map();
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
  const fetch = async (url) => {
    if (url.endsWith("/leagues")) return response(url.includes("poe.ninja") ? ["A"] : { result: [{ id: "A" }] });
    if (url.includes("type=Currency")) {
      startCurrency();
      return new Promise(resolve => { resolveCurrency = resolve; });
    }
    if (url.includes("/search/")) return response({ id: "sim", result: [], total: 0 });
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
      event: { listen: (name, fn) => events.set(name, fn) },
      clipboardManager: { readText: async () => { reads++; return clipboard; } },
    },
  };
  try {
    await import("../src/main.js");
    const price = events.get("price-check");
    events.get("price-empty")();
    assert.equal(reads, 0);
    assert.equal(visible, 0);
    await price();
    assert.equal(visible, 0);
    assert.ok(![...saved.values()].join("").includes(clipboard));

    clipboard = "Classe do Item: Moedas\nRaridade: Moeda\nDivine Orb\n--------\nTamanho da Pilha: 3/10";
    const slow = price();
    await started;
    clipboard = "Classe do Item: Peitorais\nRaridade: Normal\nVeste de Seda\n--------\nNível do Item: 81";
    await price();
    resolveCurrency(response({ lines: [{ id: "divine", name: "Divine Orb", primaryValue: 1 }] }));
    await slow;
    assert.equal(visible, 1);
    assert.equal(focus, 1);
    assert.equal(element("mcard").hidden, true);
    assert.equal(element("card").hidden, false);
    assert.match(element("lines").innerHTML, /Nível do Item: 81/);
    const status = element("status").textContent;
    assert.match(status, /Liga A/);
    events.get("update-status")?.({ payload: "Você está na versão mais recente." });
    assert.equal(element("status").textContent, status);
    events.get("price-empty")();
    assert.equal(element("card").hidden, true);
    assert.equal(reads, 3);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.localStorage;
    delete globalThis.ResizeObserver;
  }
});
