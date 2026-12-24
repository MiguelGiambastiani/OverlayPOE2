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
- Botão de hideout (⌂) só em anúncios de compra direta (`listing.fee != null`): um clique = um pedido `POST /api/trade2/whisper` com `hideout_token`. Exige o cookie POESESSID que o usuário cola em Opções (guardado só no localStorage; nunca logar nem commitar). Header `Cookie` depende da feature `unsafe-headers` do `tauri-plugin-http`.
- Idiomas: `ui` (idioma do overlay: menu e Market Prices incl. nomes dos itens; pt/en) e `lang` (idioma do jogo: price check, textos e itens; en/pt). `src/lib/i18n.js`: `T("frase em português")` com dicionário EN; o price check chama `followGameLanguage()`. Frase nova = `T()` + entrada em `EN`.
- Regra do dono: toda mudança nova (item novo, correção de modificador, novo texto na interface) precisa ser verificada nos dois idiomas do jogo (en/pt) e nos dois idiomas do overlay. Itens sem modificadores (Rarity Currency) mostram o cartão de preço do poe.ninja (`src/lib/pricecard.js`) em vez da busca do trade; em pt o nome é convertido para inglês pelo mapa do trade (`names.js`).
