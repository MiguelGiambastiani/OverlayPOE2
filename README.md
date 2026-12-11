# OverlayPOE2

Overlay para Path of Exile 2, feito com [Tauri 2](https://tauri.app) (Rust + HTML/JS).

## Instalar

Baixe o `OverlayPOE2_x.y.z_x64-setup.exe` da [última Release](https://github.com/MiguelGiambastiani/OverlayPOE2/releases/latest) e rode.
Depois disso o overlay se atualiza sozinho toda vez que é aberto.

Deixe o jogo em **Janela sem bordas** (Windowed Fullscreen) para o overlay aparecer por cima.

## Atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl + Shift + Espaço` | Mostrar / ocultar o overlay |

O ícone na bandeja do Windows tem as opções de mostrar/ocultar, procurar atualizações e sair.

## Como uma versão nova é publicada

1. Aumentar a versão em `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml` (e `package.json`).
2. Commitar e enviar uma tag `vX.Y.Z` com a mesma versão.
3. O workflow `.github/workflows/release.yml` compila o `.exe` no Windows, assina a atualização e publica a Release com o `latest.json`.

Segredos necessários no repositório (Settings → Secrets and variables → Actions):

- `TAURI_SIGNING_PRIVATE_KEY`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

## Estrutura

```
src/                 interface do overlay (HTML/CSS/JS)
src-tauri/src/       código Rust: janela, atalhos, bandeja, auto-update
src-tauri/tauri.conf.json   configuração da janela, instalador e updater
```

## Regras do jogo

Seguir os termos da Grinding Gear Games: o overlay só mostra informação e nunca automatiza ações no jogo (uma tecla = no máximo uma ação).
