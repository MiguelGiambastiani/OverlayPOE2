import test from "node:test";
import assert from "node:assert/strict";
import { createProbe, probeMessage } from "../src/lib/shortcut-probe.js";

function harness() {
  let expire;
  const probe = createProbe(() => {}, {
    setTimeout(fn, ms) { assert.equal(ms, 20000); expire = fn; return 1; },
    clearTimeout() { expire = undefined; },
  });
  return { probe, stage: () => probe.snapshot().stage, tick: () => expire?.() };
}

test("atalho não registrado, registro indisponível e ausência de evento são distintos", () => {
  const { probe, stage, tick } = harness();
  probe.start(false);
  tick();
  assert.equal(stage(), "unregistered");
  probe.start(null);
  assert.equal(stage(), "unknown");
  probe.start(true);
  assert.equal(stage(), "waiting");
  tick();
  assert.equal(stage(), "timeout");
  probe.receive([1, "outside"]);
  assert.equal(stage(), "outside");
});

test("a tentativa mais recente prevalece e o relatório recusa conteúdo arbitrário", () => {
  const { probe, stage, tick } = harness();
  probe.start(true);
  probe.receive([1, "received"]);
  probe.receive([1, "focus"]);
  tick();
  assert.equal(stage(), "focus");
  probe.start(true);
  probe.receive([1, "shown"]);
  assert.equal(stage(), "waiting");
  probe.receive([2, "received"]);
  probe.receive([2, "sent"]);
  probe.receive([2, "unchanged"]);
  probe.receive([2, "received"]);
  probe.receive([3, "copied"]);
  probe.receive([3, "parsed"]);
  probe.receive([3, "shown"]);
  probe.receive([2, "invalid"]);
  probe.receive([4, "POESESSID"]);
  probe.receive([5, "constructor"]);
  probe.receive(["texto copiado", "read_error"]);
  tick();
  assert.deepEqual(probe.snapshot(), { attempts: 3, stage: "shown" });
});

test("todas as etapas do teste são traduzidas em português e inglês", () => {
  try {
    for (const code of ["idle", "waiting", "timeout", "unknown", "unregistered", "received", "outside",
      "focus", "sent", "clipboard", "unchanged", "copied", "read_error", "invalid", "parsed", "panel_error", "shown"]) {
      globalThis.localStorage = { getItem: () => "pt" };
      const pt = probeMessage(code);
      globalThis.localStorage = { getItem: () => "en" };
      assert.notEqual(probeMessage(code), pt, code);
    }
  } finally { delete globalThis.localStorage; }
});
