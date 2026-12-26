// Idioma da interface do overlay (menu + price check). O texto-base está em português;
// em inglês cada frase é trocada pela tradução deste dicionário (chave = frase em português).

// Cada janela escolhe de onde vem o idioma: o menu usa "Idioma do overlay" (s:ui, padrão pt);
// o price check usa "Idioma do jogo" (s:lang, padrão en).
let KEY = "s:ui";
export function followGameLanguage() { KEY = "s:lang"; }
export function uiLang() {
  try {
    const v = localStorage.getItem(KEY);
    return (v || (KEY === "s:lang" ? "en" : "pt")) === "en" ? "en" : "pt";
  } catch { return KEY === "s:lang" ? "en" : "pt"; }
}

const EN = {
  "Mais opções": "More options",
  "Total elemental ativo": "Elemental total active",
  "Incluído no total de resistências elementais": "Included in total elemental resistance",
  "Total de resistências elementais": "Total Elemental Resistance",
  "Soma fogo, frio e raio. Desmarque para restaurar os filtros individuais.": "Adds fire, cold and lightning. Uncheck to restore individual filters.",
  "Mínimo de resistência elemental total": "Minimum total elemental resistance",
  "Filtros alterados. Clique em Pesquisar.": "Filters changed. Click Search.",
  "Cotação indisponível.": "Exchange rate unavailable.",
  "Liga indisponível no poe.ninja.": "League unavailable on poe.ninja.",
  "Liga alterada. Consulte o item de novo.": "League changed. Check the item again.",
  "O diagnóstico inclui versão, idiomas, estado dos atalhos, etapa da captura e contagens da última busca.": "Diagnostics include version, languages, shortcut status, capture stage and counts from the last search.",
  // menu: navegação
  "Início": "Home", "Atalhos": "Hotkeys", "Opções": "Settings", "Geral": "General", "Idioma": "Language", "Favoritos": "Favorites", "PESSOAL": "PERSONAL", "MERCADO": "MARKET",
  "Minimizar": "Minimize", "Fechar (Esc)": "Close (Esc)", "Ocultar (Esc)": "Hide (Esc)", "Versão": "Version",
  "CLICK-THROUGH · Ctrl+Shift+O para interagir": "CLICK-THROUGH · Ctrl+Shift+O to interact",
  "Valor do Divine em Exalted (poe.ninja)": "Divine value in Exalted (poe.ninja)",
  // menu: início
  "Bem-vindo!": "Welcome!", "Bem-vindo, {n}!": "Welcome, {n}!", "Pronto para a próxima aventura?": "Ready for the next adventure?",
  "Overlay ativo": "Overlay active",
  "Deixe o Path of Exile 2 em <b>Janela sem bordas</b> (Windowed Fullscreen) para o overlay aparecer por cima do jogo.": "Set Path of Exile 2 to <b>Windowed Fullscreen</b> so the overlay can appear on top of the game.",
  "Price check do item sob o mouse": "Price check the item under the mouse", "Abrir / fechar este menu": "Open / close this menu",
  "Modo click-through: o menu fica por cima e os cliques passam para o programa de trás": "Click-through mode: the menu stays on top and clicks go through to the program behind it",
  "Fechar a janela em foco": "Close the focused window",
  "Mais subiram": "Biggest gainers", "Mais caíram": "Biggest losers", "Carregando…": "Loading…",
  "Marque itens na página de preços de mercado.": "Star items on the Market Prices page.", "Sem conexão com o poe.ninja.": "Can't reach poe.ninja.", "Sem dados.": "No data.",
  "Volume est.": "Est. volume", "Quantidade estimada negociada, em unidades": "Estimated quantity traded in units",
  "Remover dos favoritos": "Remove from favorites", "Encaixes: {n}": "Sockets: {n}",
  "Raridade": "Rarity", "Raro": "Rare", "Mágico": "Magic", "Nível do Item": "Item Level",
  "Requer Nível": "Requires Level", "Qualidade": "Quality",
  "usos restantes": "uses remaining", "uso restante": "use remaining",
  "Fraturado": "Fractured", "Desecrado": "Desecrated", "Criado": "Crafted", "Faixa": "Roll",
  "Preços de mercado": "Market Prices", "Moedas": "Currency", "Essências": "Essences",
  "Delírio": "Delirium", "Fenda": "Breach", "Abismo": "Abyss", "Templo de Atziri": "Atziri's Temple",
  "Fragmentos": "Fragments", "Runas": "Runes", "Núcleos de Alma": "Soul Cores", "Ídolos": "Idols",
  "Gemas Brutas": "Uncut Gems", "Expedição": "Expedition", "Gemas de Linhagem": "Lineage Gems",
  "Marcas de Forja": "Forgemarks",
  // market
  "Pesquisar itens…": "Search items…", "Item": "Item", "Preço": "Price", "Volume 24h": "Volume 24h", "Histórico": "History", "Favoritar": "Favorite",
  "Nenhum item.": "No items.", "Nenhum favorito ainda. Clique na estrela de um item.": "No favorites yet. Click an item's star.",
  "Preços do poe.ninja (atualizam cerca de 1 vez por hora). Não é afiliado à Grinding Gear Games.": "Prices from poe.ninja (updated about once an hour). Not affiliated with Grinding Gear Games.",
  "7d · {l} · atualizado {t}": "7d · {l} · updated {t}", "7d · {l}": "7d · {l}",
  "O poe.ninja pediu uma pausa. Tente de novo em alguns minutos.": "poe.ninja asked for a pause. Try again in a few minutes.",
  "O poe.ninja respondeu HTTP {s}.": "poe.ninja answered HTTP {s}.",
  // menu: atalhos
  "Padrão": "Default", "Abrir / fechar menu": "Open / close menu", "Aperte as teclas…": "Press the keys…",
  "Clique no atalho e aperte a nova combinação (precisa de Ctrl, Alt ou Shift). <kbd>Esc</kbd> cancela.": "Click a shortcut and press the new combination (needs Ctrl, Alt or Shift). <kbd>Esc</kbd> cancels.",
  "Esse atalho padrão já está em uso pelo outro comando.": "That default shortcut is already used by the other command.",
  "Atalho restaurado.": "Shortcut restored.", "Esse atalho já é usado pelo outro comando.": "That shortcut is already used by the other command.", "Atalho salvo.": "Shortcut saved.",
  "Use Ctrl, Alt ou Shift junto com a tecla.": "Use Ctrl, Alt or Shift together with the key.", "Essa tecla não pode ser usada como atalho.": "That key can't be used as a shortcut.",
  "Espaço": "Space",
  "Atalho não registrado para {x}. Restaure ou escolha outra combinação.": "Shortcut not registered for {x}. Restore it or choose another combination.",
  "Teste do atalho de preço": "Price check shortcut test",
  "Testar por 20 segundos": "Test for 20 seconds",
  "Usar Ctrl+D": "Use Ctrl+D",
  "O teste só acompanha o atalho. Não grava texto copiado nem altera o jogo.": "The test only monitors the shortcut. It does not save copied text or change the game.",
  "Após iniciar, volte ao jogo, passe o mouse sobre um item e pressione {key} uma vez. Volte aqui para ver o resultado.": "After starting, return to the game, hover over an item and press {key} once. Come back here to see the result.",
  "Acionamentos recebidos nesta sessão: {n}": "Shortcut presses received this session: {n}",
  "Nenhuma tentativa nesta sessão.": "No attempts this session.",
  "Volte ao PoE2 e use o atalho sobre um item em até 20 segundos.": "Return to PoE2 and use the shortcut over an item within 20 seconds.",
  "Nenhum acionamento recebido em 20 segundos. Se você apertou o atalho, teste outra combinação.": "No shortcut received in 20 seconds. If you pressed the shortcut, try another combination.",
  "O atalho configurado não está registrado. Tente restaurá-lo ou usar outra combinação.": "The configured shortcut is not registered. Restore it or try a different combination.",
  "Não foi possível conferir o registro do atalho.": "Couldn't check shortcut registration.",
  "Atalho recebido. Conferindo a janela do jogo…": "Shortcut received. Checking the game window…",
  "Atalho recebido fora do PoE2. Volte ao jogo e tente novamente.": "Shortcut received outside PoE2. Return to the game and try again.",
  "O jogo perdeu o foco. Clique no jogo e repita a consulta.": "The game lost focus. Focus the game and try again.",
  "Atalho recebido. Aguardando a cópia do jogo…": "Shortcut received. Waiting for the game to copy…",
  "O Windows não informou se houve uma nova cópia.": "Windows could not confirm a new copy.",
  "A cópia não mudou. Deixe o ponteiro sobre o item e teste Ctrl+Alt+C manualmente.": "The clipboard did not change. Hover over the item and test Ctrl+Alt+C manually.",
  "A cópia mudou. Aguardando o painel de preço…": "Clipboard changed. Waiting for the price panel…",
  "Não foi possível ler a cópia do item.": "Couldn't read the copied item.",
  "O texto copiado não foi reconhecido como item. Confira o idioma do jogo.": "The copied text was not recognized as an item. Check the game language.",
  "Item reconhecido. Preparando o painel…": "Item recognized. Preparing the panel…",
  "O painel de preço não pôde ser aberto.": "Couldn't open the price panel.",
  "O painel de preço abriu com o item reconhecido.": "Price panel opened with the recognized item.",
  "price check e menu": "price check and menu", "price check": "price check", "menu": "menu",
  "Os dois atalhos não podem ser iguais.": "The two shortcuts can't be the same.",
  // menu: opções
  "Liga": "League", "Idioma do overlay": "Overlay language", "Idioma da interface": "Interface language",
  "Pilha: {n}": "Stack: {n}", "Consultando o mercado…": "Checking the market…", "últimos 7 dias": "last 7 days", "poe.ninja · atualizado {t}": "poe.ninja · updated {t}",
  "Idioma do Path of Exile 2": "Path of Exile 2 language", "Idioma do jogo": "Game language",
  "Deve ser o mesmo idioma do seu Path of Exile 2. Define os itens e os textos do price check (em português usa os dados do trade em português).": "Must match your Path of Exile 2 language. Sets the items and texts of the price check (Portuguese uses the Portuguese trade data).",
  "Testar trade em português": "Test Portuguese trade", "Testando…": "Testing…", "Funcionou: {b}": "Worked: {b}",
  "Idioma do jogo alterado. Aperte Testar para conferir o trade em português.": "Game language changed. Press Test to check the Portuguese trade.", "Idioma do jogo alterado para English.": "Game language changed to English.",
  "Menus, botões, avisos e nomes dos itens nos preços de mercado. O price check segue o idioma do jogo.": "Menus, buttons, messages and Market Prices item names. The price check follows the game language.",
  "Filtros padrão da pesquisa": "Default search filters", "Moeda do preço": "Price currency", "Status do vendedor": "Seller status", "Anunciado há": "Listed",
  "Também dá para trocar direto na janela do price check; vale para os dois.": "You can also change these in the price check window; it applies to both.",
  "Conta do Path of Exile": "Path of Exile account", "Entrar com a conta": "Sign in", "Sair da conta": "Sign out",
  "Entre com sua conta para usar o botão de viajar ao hideout nas compras diretas.": "Sign in to use the travel-to-hideout button on instant-buyout listings.",
  "Conta conectada: {n}": "Account connected: {n}", "Conta conectada.": "Account connected.", "Faça login na janela que abriu…": "Sign in in the window that opened…",
  "Atualizações": "Updates", "O overlay procura versões novas ao abrir e a cada 5 minutos.": "The overlay checks for new versions on start and every 5 minutes.",
  "Procurar atualizações": "Check for updates", "Atualização disponível": "Update available", "Atualização disponível (versão {v})": "Update available (version {v})",
  "Reiniciar para atualizar": "Restart to update", "Baixando a atualização… o overlay vai reiniciar sozinho.": "Downloading the update… the overlay will restart by itself.",
  "Procurando atualizações…": "Checking for updates…", "Você está na versão mais recente.": "You're on the latest version.",
  "Baixando atualização…": "Downloading update…", "Nenhuma atualização disponível.": "No update available.",
  "Atualização disponível: versão {v}.": "Update available: version {v}.", "Erro ao procurar atualização: {e}": "Error checking for updates: {e}",
  "Diagnóstico": "Diagnostics",
  "Copiar diagnóstico": "Copy diagnostics", "Copiado. Cole no chat.": "Copied. Paste it in the chat.", "Não consegui copiar: {e}": "Couldn't copy: {e}",
  // trade / price check
  "Carregando dados do trade…": "Loading trade data…", "Nenhum item copiado. Passe o mouse sobre o item e use o atalho.": "No item copied. Hover over the item and use the shortcut.",
  "Não consegui carregar os dados do trade: {e}": "Couldn't load the trade data: {e}",
  "Desmarcado: pesquisa qualquer item dessa categoria. Clique para pesquisar só esta base.": "Unchecked: searches any item in this category. Click to search only this base.",
  "Marcado: pesquisa só esta base. Clique para pesquisar toda a categoria.": "Checked: searches only this base. Click to search the whole category.",
  "Busca ampla (−10%)": "Broad search (−10%)", "Aceita valores até 10% menores nos modificadores marcados, para achar anúncios parecidos.": "Accepts values up to 10% lower on the checked modifiers, to find similar listings.",
  "Corrompido": "Corrupted", "Espelhado": "Mirrored", "Valor mínimo": "Minimum value", "Valor mínimo. {r}": "Minimum value. {r}",
  "Clique para pesquisar por este status": "Click to search by this stat", "O trade não tem filtro para este status": "The trade has no filter for this stat",
  "Marcado: só {r}. Desmarcado: qualquer raridade que não seja única.": "Checked: only {r}. Unchecked: any non-unique rarity.",
  "{n}: pesquisando como mod normal. Clique para pesquisar só {n}.": "{n}: searching as a normal mod. Click to search only {n}.",
  "{n}: clique para pesquisar como mod normal (qualquer um).": "{n}: click to search as a normal mod (any).",
  "Pesquisar": "Search", "Pesquisando…": "Searching…", "Pesquisando no trade…": "Searching the trade…", "Falha na pesquisa.": "Search failed.",
  "{n} resultados. Carregando anúncios…": "{n} results. Loading listings…", "{n} resultados": "{n} results", "Nenhum resultado com esses filtros.": "No results with these filters.",
  " · busca {a}s + anúncios {b}s": " · search {a}s + listings {b}s", "Liga {l}": "League {l}", "Liga": "League",
  "sem preço": "no price", "Conta": "Account", "Anunciado": "Listed", "Carregar mais ({a} de {b})": "Load more ({a} of {b})",
  "Viajar para o hideout do vendedor (compra direta)": "Travel to the seller's hideout (instant buyout)",
  "Para viajar ao hideout, entre com sua conta em Opções → Geral → Conta do Path of Exile.": "To travel to the hideout, sign in under Settings → General → Path of Exile account.",
  "O trade não mandou o token de hideout deste anúncio (a sessão pode ter expirado). Atualize a busca ou entre de novo em Opções.": "The trade didn't send a hideout token for this listing (the session may have expired). Refresh the search or sign in again in Settings.",
  "Pedindo para viajar ao hideout de {n}…": "Requesting travel to {n}'s hideout…", "vendedor": "seller", "Pedido enviado. Confira no jogo.": "Request sent. Check the game.", "Não consegui viajar: {e}": "Couldn't travel: {e}",
  "Sockets de runa: {n}": "Rune sockets: {n}", "Requer: {r}": "Requires: {r}",
  "O trade pediu uma pausa. Espere {s} s.": "The trade asked for a pause. Wait {s} s.",
  "Muitas consultas ao trade. Espere {w} s e tente de novo.": "Too many trade requests. Wait {w} s and try again.", "alguns": "a few",
  "O trade respondeu HTTP {s}.{w}": "The trade answered HTTP {s}.{w}", "O trade em português respondeu HTTP {s}.": "The Portuguese trade answered HTTP {s}.",
  "Iniciando…": "Starting…", "Pronto.": "Ready.", "Moeda: todas": "Currency: all", "Data: todas": "Date: all", "Moeda do preço": "Price currency",
  "Online": "Online", "Compra direta": "Instant buyout", "Qualquer": "Any", "1 dia": "1 day", "3 dias": "3 days", "1 semana": "1 week", "2 semanas": "2 weeks", "1 mês": "1 month",
  "agora": "now", "{n} min atrás": "{n} min ago", "{n}h atrás": "{n}h ago", "{n}d atrás": "{n}d ago",
  "Tem mod fractured": "Has a fractured mod", "Tem mod desecrated": "Has a desecrated mod", "Tem mod crafted": "Has a crafted mod",
  "{n} modificador": "{n} modifier", "{n} modificadores": "{n} modifiers", "prefixo": "prefix", "prefixos": "prefixes", "sufixo": "suffix", "sufixos": "suffixes",
  "Ocultar": "Hide",
};

const lookup = (pt) => (uiLang() === "en" ? EN[pt] ?? pt : pt);

/** Traduz uma frase em português; {chaves} são trocadas pelos valores de params. */
export function T(pt, params) {
  let s = lookup(pt);
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Mensagens vindas do Rust (updater etc.), com parte variável. */
const PATTERNS = [
  [/^Não consegui registrar o atalho \(talvez outro programa já use\):/u, () => "Couldn't register the shortcut. Try another combination."],
  [/^Erro ao procurar atualização: (.*)$/s, (m) => T("Erro ao procurar atualização: {e}", { e: m[1] })],
  [/^Atualização disponível: versão (.*)\.$/, (m) => T("Atualização disponível: versão {v}.", { v: m[1] })],
];
export function Tmsg(text) {
  const s = String(text ?? "");
  if (uiLang() !== "en") return s;
  if (EN[s]) return EN[s];
  for (const [re, f] of PATTERNS) { const m = s.match(re); if (m) return f(m); }
  return s;
}

/** Traduz o HTML estático (textos, title e placeholder) — chamado uma vez ao abrir a janela. */
export function translateDom(root = document) {
  if (uiLang() !== "en") return;
  document.documentElement.lang = "en";
  const walker = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue;
    const key = raw.trim();
    if (key && EN[key]) n.nodeValue = raw.replace(key, EN[key]);
  }
  // elementos com HTML interno (negrito, kbd)
  root.querySelectorAll("[data-i18n-html]").forEach((e) => { const k = e.dataset.i18nHtml; if (EN[k]) e.innerHTML = EN[k]; });
  root.querySelectorAll("[title],[placeholder]").forEach((e) => {
    for (const a of ["title", "placeholder"]) { const v = e.getAttribute(a); if (v && EN[v]) e.setAttribute(a, EN[v]); }
  });
  const t = root.querySelector("title"); // <title> da página
  if (t && EN[t.textContent]) t.textContent = EN[t.textContent];
}

/** Quando o idioma desta janela muda (em outra janela), ela recarrega. */
export function reloadOnUiChange() {
  window.addEventListener("storage", (e) => { if (e.key === KEY) location.reload(); });
}
