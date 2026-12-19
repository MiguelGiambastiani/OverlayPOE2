# OverlayPOE2 — instruções para o Claude

- Overlay para Path of Exile 2 em Tauri 2. Frontend sem bundler em `src/` (usa `window.__TAURI__`, `withGlobalTauri: true`). Backend Rust em `src-tauri/src/lib.rs`.
- Conversa com o dono do repositório em português (pt-BR); textos da interface também em pt-BR.
- Commits vão direto para `main` (pedido do dono).
- Release: versão igual em `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e `package.json`; depois enviar para o `main`. O workflow `release.yml` publica sozinho a Release `vX.Y.Z` (.exe NSIS + `latest.json` do updater) quando a versão ainda não tem Release. Não dá para enviar tags daqui (o proxy recusa com 403).
- A chave pública do updater está em `tauri.conf.json`. A privada fica só nos secrets do GitHub — nunca commitar chaves.
- Nada de automação de jogo (macros, inputs automáticos): só leitura e exibição de informação, conforme os termos da GGG.
- Novas permissões de frontend vão em `src-tauri/capabilities/default.json`.
- Atalhos globais são configuráveis no menu (guardados no localStorage, aplicados pelo comando Rust `set_shortcuts` ao abrir o menu). Padrões: price check `Alt+E`, menu `Ctrl+Shift+Espaço`. O price check envia `Ctrl+Alt+C` (cópia avançada, traz tier dos mods) e só mostra a janela se a área de transferência trouxer um item.
- Testes: `node --test tests/price-check.test.mjs`.
