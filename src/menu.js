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
const titles = { home: T("Início"), market: "Market Prices", options: T("Opções") };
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
    say((await applyShortcuts({ [key]: DEFAULTS[key] })) ? T("Atalho restaurado.") : "", false);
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
fillLeagueSelect($("s-league"), trade, defaultLeague);
for (const key of ["currency", "status", "indexed"]) {
  const sel = $(`s-${key}`);
  fillSelect(sel, OPTIONS[key], getSetting(key));
  sel.addEventListener("change", () => setSetting(key, sel.value));
}

/* ---------- diagnóstico ---------- */
function readCache(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(`cache:${key}`) || "null");
    return raw?.data ?? raw;
  } catch { return null; }
}
$("copy-diag").addEventListener("click", async () => {
  const out = [];
  out.push(`Versão: ${$("version").textContent}`);
  out.push(`Amostra poe.ninja: ${localStorage.getItem("market:sample") || "(nenhuma)"}`);
  try {
    const [pOk, mOk] = await invoke("shortcut_status");
    out.push(`Atalhos registrados: price check=${pOk} menu=${mOk} (${getSetting("hotkeyPrice")} / ${getSetting("hotkeyMenu")})`);
  } catch (e) { out.push(`Atalhos: erro ${e}`); }
  out.push(`Último Alt+E recebido: ${localStorage.getItem("pclog") || "(nunca chegou ao overlay)"}`);
  try {
    const raw = JSON.parse(localStorage.getItem("pcraw") || "[]");
    raw.forEach((t, i) => out.push(`--- Texto copiado ${i + 1} ---\n${t}`));
  } catch {}
  out.push(`Idioma: ${getSetting("lang")} · trade pt: ${localStorage.getItem("tradeBase:pt") || "(não testado)"} · teste: ${localStorage.getItem("langprobe") || "-"}`);
  out.push(`Último price check:\n${localStorage.getItem("diag") || "(nenhum ainda)"}`);
  const filters = readCache("filters");
  const groups = filters?.result || filters;
  if (Array.isArray(groups)) {
    out.push("Filtros do trade:");
    for (const g of groups) {
      for (const f of g.filters || []) out.push(`${g.id}: ${f.id} = ${f.text}${f.minMax ? " [minMax]" : ""}`);
    }
  }
  try {
    await tauri.clipboardManager.writeText(out.join("\n"));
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
market.home();

/* aviso quando o Windows não aceitou o atalho (outro programa usa a mesma combinação) */
async function checkShortcuts() {
  try {
    const [pOk, mOk] = await invoke("shortcut_status");
    const bad = [!pOk && T("price check"), !mOk && T("menu")].filter(Boolean);
    if (bad.length) say(T("Outro programa já usa o atalho do {x}. Troque a combinação aqui em Atalhos.", { x: bad.join(uiLang() === "en" ? " and " : " e do ") }), true);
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
    const { base, tried } = await trade.probePt();
    $("lang-msg").textContent = T("Funcionou: {b}", { b: base });
    localStorage.setItem("langprobe", tried.join("; "));
  } catch (e) {
    $("lang-msg").textContent = String(e.message || e);
    localStorage.setItem("langprobe", String(e.message || e));
  }
});

/* ---------- idioma do overlay ---------- */
fillSelect($("s-ui"), OPTIONS.ui, getSetting("ui"));
$("s-ui").addEventListener("change", () => {
  setSetting("ui", $("s-ui").value);
  location.reload(); // o price check recarrega sozinho (evento storage)
});
