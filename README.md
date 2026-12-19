# OverlayPOE2

Overlay para Path of Exile 2, feito com [Tauri 2](https://tauri.app) (Rust + HTML/JS).

## Instalar

Baixe o `OverlayPOE2_x.y.z_x64-setup.exe` da [última Release](https://github.com/MiguelGiambastiani/OverlayPOE2/releases/latest) e rode.
Depois disso o overlay se atualiza sozinho toda vez que é aberto.

Deixe o jogo em **Janela sem bordas** (Windowed Fullscreen) para o overlay aparecer por cima.

## Atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl + D` | Price check: copia o item sob o mouse, mostra o overlay e pesquisa no trade |
| `Ctrl + Shift + Espaço` | Mostrar / ocultar o overlay |
| `Esc` | Ocultar o overlay |

O ícone na bandeja do Windows tem as opções de mostrar/ocultar, procurar atualizações e sair.

## Price check

Aperte `Ctrl + D` com o mouse sobre um item. O overlay lista os mods (implícitos, explícitos, runas) com caixa de marcar e valor mínimo editável; clique em **Pesquisar** e os 10 anúncios mais baratos aparecem em fila (nome, nível, preço). Passe o mouse numa linha para ver o item completo. Moedas, únicos e gemas pesquisam sozinhos. A liga é escolhida no canto da barra de cima.

O `Ctrl + D` envia um único `Ctrl + C` ao jogo para copiar o item (uma tecla = uma ação).

Testes da leitura do item e da busca: `node --test tests/price-check.test.mjs`.

## Como uma versão nova é publicada

1. Aumentar a versão em `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml` (e `package.json`).
2. Commitar e enviar uma tag `vX.Y.Z` com a mesma versão.
3. O workflow `.github/workflows/release.yml` compila o `.exe` no Windows, assina a atualização e publica a Release com o `latest.json`.

## Estrutura

```
src/                 interface do overlay (HTML/CSS/JS)
src-tauri/src/       código Rust: janela, atalhos, bandeja, auto-update
src-tauri/tauri.conf.json   configuração da janela, instalador e updater
```

## Regras do jogo

Seguir os termos da Grinding Gear Games: o overlay só mostra informação e nunca automatiza ações no jogo (uma tecla = no máximo uma ação).
