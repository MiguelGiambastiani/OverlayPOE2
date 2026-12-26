import test from "node:test";
import assert from "node:assert/strict";

test("menu testa o atalho sem cópia automática e só muda para Ctrl+D após registro aceito", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const nodes = new Map(), events = new Map(), saved = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      addEventListener(name, fn) { this[name] = fn; },
      querySelectorAll: () => [], classList: { toggle() {} },
    });
    return nodes.get(id);
  };
  let allow = false, report;
  const calls = [];
  globalThis.localStorage = {
    getItem: key => saved.get(key) ?? null, setItem: (k,v) => saved.set(k,v), removeItem: key => saved.delete(key),
  };
  globalThis.document = { getElementById: node, querySelector: node, querySelectorAll: () => [], addEventListener() {} };
  globalThis.window = {
    addEventListener() {},
    __TAURI__: {
      window: { getCurrentWindow: () => ({}) }, app: { getVersion: async () => "teste" },
      event: { listen: (key, fn) => events.set(key, fn) },
      clipboardManager: { writeText: async value => { report = JSON.parse(value); } },
      http: { fetch: async () => ({ ok: true, json: async () => ({ result: [{id:"A"}] }) }) },
      core: { invoke: async (cmd, args) => {
        calls.push([cmd, args]);
        if (cmd === "shortcut_status") return [true, true];
        if (cmd === "set_shortcuts" && !allow) throw Error("ocupado");
      } },
    },
  };
  try {
    await import("../src/menu.js");
    await node("probe-start").click();
    assert.deepEqual(calls.at(-1), ["shortcut_status", { price: "Alt+KeyE" }]);
    assert.match(node("probe-result").textContent, /20 segundos/);
    assert.equal(report, undefined);
    events.get("price-stage")({payload: [1, "unchanged"]});
    assert.match(node("probe-result").textContent, /Ctrl\+Alt\+C/);
    await node("copy-diag").click();
    assert.deepEqual(report.priceProbe, { attempts: 1, stage: "unchanged" });
    await node("probe-ctrl").click();
    assert.equal(saved.has("s:hotkeyPrice"), false);
    assert.equal(node("k-price").textContent, "Alt + E");
    allow = true;
    await node("probe-ctrl").click();
    assert.deepEqual(calls.at(-1), ["set_shortcuts", { price: "Ctrl+KeyD", menu: "Ctrl+Shift+Space" }]);
    assert.equal(saved.get("s:hotkeyPrice"), "Ctrl+KeyD");
    assert.equal(node("k-price").textContent, "Ctrl + D");
    assert.equal(node("probe-ctrl").hidden, true);
    await node("probe-start").click();
    t.mock.timers.tick(20001);
    assert.match(node("probe-result").textContent, /Nenhum acionamento recebido/);
    await new Promise(resolve => setImmediate(resolve));
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.localStorage;
  }
});
