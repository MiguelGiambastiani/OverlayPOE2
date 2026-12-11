const { getVersion } = window.__TAURI__.app;
const { listen } = window.__TAURI__.event;
const { getCurrentWindow } = window.__TAURI__.window;

const statusEl = document.getElementById("status");

getVersion().then((v) => {
  document.getElementById("version").textContent = `v${v}`;
});

listen("update-status", (event) => {
  statusEl.textContent = event.payload;
});

document.getElementById("hide").addEventListener("click", () => {
  getCurrentWindow().hide();
});
