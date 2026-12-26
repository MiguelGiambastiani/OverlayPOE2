import { clearOldDiagnostics, readCounts } from "./lib/diagnostics.js";
import { createProbe, probeMessage } from "./lib/shortcut-probe.js";
import { createTradeClient, defaultLeague } from "./lib/trade.js";
import { OPTIONS, DEFAULTS, getSetting, setSetting, fillSelect, fillLeagueSelect, comboLabel, comboFromEvent } from "./lib/settings.js";

const tauri = window.__TAURI__;
const win = tauri.window.getCurrentWindow();
const invoke = tauri.core.invoke;
const $ = (id) => document.getElementById(id);

/* ---------- navegação ---------- */
import { initMarket } from "./market-ui.js";
import { T, Tmsg, uiLang, translateDom, reloadOnUiChange } from "./lib/i18n.js";
translateDom();
reloadOnUiChange();
const titles = { home: T("Início"), market: T("Preços de mercado"), options: T("Opções") };
const market = initMarket({ fetchFn: (url, init) => tauri.http.fetch(url, init), $, nameSources: () => trade.nameSources() });
let marketLoaded = false;
document.querySelectorAll(".rbtn").forEach((btn) =>
  btn.addEventListener("click", () => {
    cancelRecord();
    const page = btn.dataset.page;
    document.querySelectorAll(".rbtn").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".page").forEach((p) => (p.hidden = p.id !== `page-${page}`));
    $("subnav").hidden = page !== "market";
    $("page-title").textContent = titles[page];
    if (page === "market" && !marketLoaded) { marketLoaded = true; market.show("Currency"); }
    if (page === "home") market.home();
  })
);

tauri.app.getVersion().then((v) => ($("version").textContent = `${T("Versão")} ${v}`));
tauri.event.listen("update-status", (e) => ($("update-status").textContent = Tmsg(e.payload)));
$("check-update").addEventListener("click", () => {
  $("update-status").textContent = T("Procurando atualizações…");
  invoke("check_updates");
});

/* ---------- barra "atualização disponível" ---------- */
function showUpdate(version) {
  $("updatebar").hidden = false;
  $("updatebar-text").textContent = version ? T("Atualização disponível (versão {v})", { v: version }) : T("Atualização disponível");
}
tauri.event.listen("update-available", (e) => showUpdate(e.payload));
invoke("pending_update").then((v) => { if (v) showUpdate(v); }).catch(() => {});
$("install-update").addEventListener("click", async () => {
  const btn = $("install-update");
  btn.disabled = true;
  $("updatebar-text").textContent = T("Baixando a atualização… o overlay vai reiniciar sozinho.");
  try {
    await invoke("install_update");
  } catch (e) {
    $("updatebar-text").textContent = Tmsg(String(e));
    btn.disabled = false;
  }
});
tauri.event.listen("click-through", (e) => {
  $("ct").hidden = !e.payload;
  document.body.classList.toggle("clickthrough", Boolean(e.payload));
});
$("hide").addEventListener("click", () => win.hide());
$("minimize").addEventListener("click", () => win.minimize());

/* ---------- abas das opções ---------- */
document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => {
    cancelRecord();
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".tabpane").forEach((p) => (p.hidden = p.id !== `tab-${tab.dataset.tab}`));
  })
);

/* ---------- atalhos ---------- */
const keyBtn = { hotkeyPrice: $("k-price"), hotkeyMenu: $("k-menu") };
let recording = null;
const probe = createProbe((stage, attempts) => {
  const result = $("probe-result");
  result.textContent = T("Acionamentos recebidos nesta sessão: {n}", { n: attempts }) + " · " + probeMessage(stage);
  result.classList.toggle("err", ["timeout", "unregistered", "unknown", "clipboard", "read_error", "focus", "unchanged", "invalid", "panel_error"].includes(stage));
});
probe.reset();
tauri.event.listen("price-stage", event => probe.receive(event.payload));
const shortcutStatus = () => invoke("shortcut_status", { price: getSetting("hotkeyPrice") });
$("probe-start").addEventListener("click", async () => {
  await cancelRecord();
  const status = await shortcutStatus().catch(() => null);
  probe.start(status?.[0]);
});
$("probe-ctrl").addEventListener("click", async () => {
  await cancelRecord();
  if (getSetting("hotkeyMenu") === "Ctrl+KeyD") return say(T("Esse atalho já é usado pelo outro comando."), true);
  if (await applyShortcuts({ hotkeyPrice: "Ctrl+KeyD" })) say(T("Atalho salvo."));
  renderKeys();
});

function kbd(combo) {
  return comboLabel(combo).split(" + ").map((k) => `<kbd>${k}</kbd>`).join(" + ");
}

function renderKeys() {
  for (const [key, btn] of Object.entries(keyBtn)) {
    btn.classList.toggle("rec", recording === key);
    btn.textContent = recording === key ? T("Aperte as teclas…") : comboLabel(getSetting(key));
  }
  $("home-price").innerHTML = kbd(getSetting("hotkeyPrice"));
  $("home-menu").innerHTML = kbd(getSetting("hotkeyMenu"));
  $("probe-guide").textContent = T("Após iniciar, volte ao jogo, passe o mouse sobre um item e pressione {key} uma vez. Volte aqui para ver o resultado.", { key: comboLabel(getSetting("hotkeyPrice")) });
  $("probe-ctrl").hidden = getSetting("hotkeyPrice") === "Ctrl+KeyD";
}

function say(text, isError) {
  const n = $("keys-msg");
  n.textContent = text;
  n.classList.toggle("err", Boolean(isError));
}

function pair(overrides = {}) {
  return { price: overrides.hotkeyPrice ?? getSetting("hotkeyPrice"), menu: overrides.hotkeyMenu ?? getSetting("hotkeyMenu") };
}

async function applyShortcuts(overrides) {
  try {
    await invoke("set_shortcuts", pair(overrides));
    if (overrides?.hotkeyPrice) probe.reset();
    for (const [k, v] of Object.entries(overrides || {})) setSetting(k, v);
    return true;
  } catch (e) {
    say(Tmsg(String(e)), true);
    return false;
  }
}

async function startRecord(key) {
  if (recording) await cancelRecord();
  recording = key;
  say("", false);
  renderKeys();
  await invoke("pause_shortcuts"); // senão o atalho atual dispararia em vez de ser gravado
}

async function cancelRecord() {
  if (!recording) return;
  recording = null;
  renderKeys();
  await applyShortcuts();
}

for (const [key, btn] of Object.entries(keyBtn)) btn.addEventListener("click", () => startRecord(key));
document.querySelectorAll("[data-reset]").forEach((b) =>
  b.addEventListener("click", async () => {
    await cancelRecord();
    const key = b.dataset.reset;
    const other = key === "hotkeyPrice" ? "hotkeyMenu" : "hotkeyPrice";
    if (DEFAULTS[key] === getSetting(other)) return say(T("Esse atalho padrão já está em uso pelo outro comando."), true);
    if (await applyShortcuts({ [key]: DEFAULTS[key] })) say(T("Atalho restaurado."));
    renderKeys();
  })
);

document.addEventListener("keydown", async (e) => {
  if (recording) {
    e.preventDefault();
    if (e.key === "Escape") return cancelRecord();
    const r = comboFromEvent(e);
    if (!r) return; // só modificador apertado até agora
    if (r.error) return say(r.error, true);
    const key = recording;
    const other = key === "hotkeyPrice" ? "hotkeyMenu" : "hotkeyPrice";
    if (r.combo === getSetting(other)) return say(T("Esse atalho já é usado pelo outro comando."), true);
    recording = null;
    const ok = await applyShortcuts({ [key]: r.combo });
    if (ok) say(T("Atalho salvo."), false);
    renderKeys();
    return;
  }
  if (e.key === "Escape") win.hide();
});
window.addEventListener("blur", () => cancelRecord());

// aplica os atalhos salvos (o app sempre começa com os padrões)
if (getSetting("hotkeyPrice") !== DEFAULTS.hotkeyPrice || getSetting("hotkeyMenu") !== DEFAULTS.hotkeyMenu) {
  applyShortcuts().then((ok) => { if (!ok) renderKeys(); });
}
renderKeys();

/* ---------- opções ---------- */
const trade = createTradeClient((url, init) => tauri.http.fetch(url, init), localStorage, { lang: () => getSetting("lang") });
fillLeagueSelect($("s-league"), trade, defaultLeague, () => market.changeLeague(marketLoaded)).then(() => market.home());
for (const key of ["currency", "status", "indexed"]) {
  const sel = $(`s-${key}`);
  fillSelect(sel, OPTIONS[key], getSetting(key));
  sel.addEventListener("change", () => setSetting(key, sel.value));
}

/* ---------- diagnóstico ---------- */
clearOldDiagnostics(localStorage);
$("copy-diag").addEventListener("click", async () => {
  let shortcuts = null;
  try { shortcuts = (await shortcutStatus()).map(Boolean); } catch {}
  const report = { version: await tauri.app.getVersion(), game: getSetting("lang") === "pt" ? "pt" : "en",
    ui: uiLang(), shortcuts, priceProbe: probe.snapshot(), lastSearch: readCounts(localStorage) };
  try {
    await tauri.clipboardManager.writeText(JSON.stringify(report, null, 2));
    $("diag-msg").textContent = T("Copiado. Cole no chat.");
  } catch (e) {
    $("diag-msg").textContent = T("Não consegui copiar: {e}", { e });
  }
});

/* ---------- conta ---------- */
const SESS_RE = /^[A-Za-z0-9]{16,64}$/;
const hasSession = () => SESS_RE.test((localStorage.getItem("s:poesessid") || "").trim());

async function renderSession() {
  const on = hasSession();
  $("sess-login").hidden = on;
  $("sess-clear").hidden = !on;
  if (!on) {
    $("acct-msg").textContent = T("Entre com sua conta para usar o botão de viajar ao hideout nas compras diretas.");
    return;
  }
  const saved = localStorage.getItem("s:poename");
  $("hello").textContent = saved ? T("Bem-vindo, {n}!", { n: saved.split("#")[0] }) : T("Bem-vindo!");
  $("acct-msg").textContent = saved ? T("Conta conectada: {n}", { n: saved }) : T("Conta conectada.");
  if (saved) return;
  const name = await trade.accountName();
  if (name && hasSession()) {
    localStorage.setItem("s:poename", name);
    $("acct-msg").textContent = T("Conta conectada: {n}", { n: name });
  }
}

$("sess-clear").addEventListener("click", () => {
  localStorage.removeItem("s:poesessid");
  localStorage.removeItem("s:poename");
  renderSession();
market.home();
});

$("sess-login").addEventListener("click", async () => {
  const btn = $("sess-login");
  btn.disabled = true;
  $("acct-msg").textContent = T("Faça login na janela que abriu…");
  try {
    const v = await tauri.core.invoke("poe_login");
    localStorage.setItem("s:poesessid", v);
    localStorage.removeItem("s:poename");
  } catch (e) {
    $("acct-msg").textContent = Tmsg(String(e));
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  renderSession();
market.home();
});
renderSession();

/* aviso quando o Windows não aceitou o atalho (outro programa usa a mesma combinação) */
async function checkShortcuts() {
  try {
    if (recording) return;
    const [pOk, mOk] = await shortcutStatus();
    const bad = [!pOk && T("price check"), !mOk && T("menu")].filter(Boolean);
    if (bad.length) say(T("Atalho não registrado para {x}. Restaure ou escolha outra combinação.", { x: bad.join(uiLang() === "en" ? " and " : " e ") }), true);
  } catch {}
}
setTimeout(checkShortcuts, 1500);

/* ---------- idioma ---------- */
function paintLang() {
  const pt = getSetting("lang") === "pt";
  $("test-lang").hidden = !pt;
}
fillSelect($("s-lang"), OPTIONS.lang, getSetting("lang"));
paintLang();
$("s-lang").addEventListener("change", () => {
  setSetting("lang", $("s-lang").value);
  paintLang();
  $("lang-msg").textContent = $("s-lang").value === "pt" ? T("Idioma do jogo alterado. Aperte Testar para conferir o trade em português.") : T("Idioma do jogo alterado para English.");
});
$("test-lang").addEventListener("click", async () => {
  $("lang-msg").textContent = T("Testando…");
  try {
    const { base } = await trade.probePt();
    $("lang-msg").textContent = T("Funcionou: {b}", { b: base });
  } catch (e) {
    $("lang-msg").textContent = String(e.message || e);
  }
});

/* ---------- idioma do overlay ---------- */
fillSelect($("s-ui"), OPTIONS.ui, getSetting("ui"));
$("s-ui").addEventListener("change", () => {
  setSetting("ui", $("s-ui").value);
  location.reload(); // o price check recarrega sozinho (evento storage)
});
