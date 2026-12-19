import { createTradeClient, defaultLeague } from "./lib/trade.js";
import { OPTIONS, getSetting, setSetting, fillSelect, fillLeagueSelect } from "./lib/settings.js";

const tauri = window.__TAURI__;
const win = tauri.window.getCurrentWindow();
const $ = (id) => document.getElementById(id);

const titles = { home: "Início", price: "Price check" };
document.querySelectorAll(".nav").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".page").forEach((p) => (p.hidden = p.id !== `page-${btn.dataset.page}`));
    $("page-title").textContent = titles[btn.dataset.page];
  })
);

tauri.app.getVersion().then((v) => ($("version").textContent = `Versão ${v}`));
tauri.event.listen("update-status", (e) => ($("update-status").textContent = e.payload));
$("check-update").addEventListener("click", () => {
  $("update-status").textContent = "Procurando atualizações…";
  tauri.core.invoke("check_updates");
});

$("hide").addEventListener("click", () => win.hide());
document.addEventListener("keydown", (e) => { if (e.key === "Escape") win.hide(); });

const trade = createTradeClient((url, init) => tauri.http.fetch(url, init), localStorage);
fillLeagueSelect($("s-league"), trade, defaultLeague);
for (const key of ["currency", "status", "indexed"]) {
  const sel = $(`s-${key}`);
  fillSelect(sel, OPTIONS[key], getSetting(key));
  sel.addEventListener("change", () => setSetting(key, sel.value));
}
