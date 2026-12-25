# OverlayPOE2

Overlay para Path of Exile 2, feito com [Tauri 2](https://tauri.app) (Rust + HTML/JS).

## Instalar

Baixe o `OverlayPOE2_x.y.z_x64-setup.exe` da [última Release](https://github.com/MiguelGiambastiani/OverlayPOE2/releases/latest) e rode.
Depois disso o overlay procura versões novas ao abrir e a cada 5 minutos. Quando acha, aparece uma barra no fim do menu com **Reiniciar para atualizar**.

Deixe o jogo em **Janela sem bordas** (Windowed Fullscreen) para o overlay aparecer por cima.

## Atalhos

| Atalho | Ação |
| --- | --- |
| `Alt + E` | Price check: copia o item sob o mouse e abre o overlay (só aparece se for um item) |
| `Ctrl + Shift + Espaço` | Abrir / fechar o menu |
| `Ctrl + Shift + O` | Alternar a passagem de cliques pelo menu |
| `Esc` | Ocultar o overlay |

O ícone na bandeja do Windows tem as opções de mostrar/ocultar, procurar atualizações e sair.

## Price check

Aperte `Alt + E` com o mouse sobre um item. O overlay mostra o item com os mods em linhas clicáveis: clique para incluir o mod na busca (o valor mínimo aparece ao lado e pode ser editado) e a pesquisa roda sozinha. Embaixo, a tabela com os anúncios mais baratos (preço, iLvl, conta, tempo), com "Carregar mais". Passe o mouse numa linha para ver o item completo. Dá para filtrar por moeda, status do vendedor e data. Os status de cima do item (Pack Size, Item Rarity, Waystone Tier, Armour…) também são clicáveis quando o trade tem filtro para eles. Moedas, únicos e gemas pesquisam sozinhos. A liga fica no canto da barra de cima.

O menu (`Ctrl + Shift + Espaço`) tem a tela inicial (atalhos e atualização) e, embaixo, **Atalhos** (trocar as teclas) e **Opções** (liga e filtros padrão).

O atalho envia um único `Ctrl + Alt + C` ao jogo, a cópia avançada que traz o tier de cada mod (P1, S2…). Uma tecla = uma ação.

Os atalhos podem ser trocados no menu, em **Atalhos**.

O Alt+E verifica o título da janela do jogo no Windows e aguarda uma nova cópia antes de ler a área de transferência. Ao trocar de liga, consulte o item de novo para evitar misturar cotações. Os diagnósticos incluem apenas versão, idiomas, registro dos atalhos e contagens da pesquisa.

Execute `node --test tests/price-check.test.mjs tests/panel.test.mjs` para testar leitura, busca, mercado e interface com eventos simulados.

## Como uma versão nova é publicada

1. Aumentar a versão em `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml` (e `package.json`).
2. Commitar e enviar para o `main`.
3. O workflow `.github/workflows/release.yml` vê que a versão é nova, compila o `.exe` no Windows, assina a atualização e publica a Release `vX.Y.Z` com o `latest.json`. Se a versão já foi publicada, ele não faz nada.

## Estrutura

```
src/                 interface do overlay (HTML/CSS/JS)
src-tauri/src/       código Rust: janela, atalhos, bandeja, auto-update
src-tauri/tauri.conf.json   configuração da janela, instalador e updater
```

## Regras do jogo

Seguir os termos da Grinding Gear Games: o overlay só mostra informação e nunca automatiza ações no jogo (uma tecla = no máximo uma ação).
