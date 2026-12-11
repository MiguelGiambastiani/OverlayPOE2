# OverlayPOE2 — instruções para o Claude

- Overlay para Path of Exile 2 em Tauri 2. Frontend sem bundler em `src/` (usa `window.__TAURI__`, `withGlobalTauri: true`). Backend Rust em `src-tauri/src/lib.rs`.
- Conversa com o dono do repositório em português (pt-BR); textos da interface também em pt-BR.
- Commits vão direto para `main` (pedido do dono).
- Release: versão igual em `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e `package.json`; depois enviar tag `vX.Y.Z`. O workflow `release.yml` gera o .exe (NSIS) e o `latest.json` do updater.
- A chave pública do updater está em `tauri.conf.json`. A privada fica só nos secrets do GitHub — nunca commitar chaves.
- Nada de automação de jogo (macros, inputs automáticos): só leitura e exibição de informação, conforme os termos da GGG.
- Novas permissões de frontend vão em `src-tauri/capabilities/default.json`.
