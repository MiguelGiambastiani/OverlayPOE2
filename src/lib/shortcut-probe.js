import { T } from "./i18n.js";

// Lista fechada. O relatório nunca recebe o conteúdo de um item, uma janela ou um erro.
const stages = {
  received: [1, "Atalho recebido. Conferindo a janela do jogo…"],
  outside: [2, "Atalho recebido fora do PoE2. Volte ao jogo e tente novamente."],
  focus: [3, "O jogo perdeu o foco. Clique no jogo e repita a consulta."],
  sent: [2, "Atalho recebido. Aguardando a cópia do jogo…"],
  clipboard: [3, "O Windows não informou se houve uma nova cópia."],
  unchanged: [3, "A cópia não mudou. Deixe o ponteiro sobre o item e teste Ctrl+Alt+C manualmente."],
  copied: [3, "A cópia mudou. Aguardando o painel de preço…"],
  read_error: [4, "Não foi possível ler a cópia do item."],
  invalid: [4, "O texto copiado não foi reconhecido como item. Confira o idioma do jogo."],
  parsed: [4, "Item reconhecido. Preparando o painel…"],
  panel_error: [5, "O painel de preço não pôde ser aberto."],
  shown: [5, "O painel de preço abriu com o item reconhecido."],
};

const testStates = {
  idle: "Nenhuma tentativa nesta sessão.",
  waiting: "Volte ao PoE2 e use o atalho sobre um item em até 20 segundos.",
  timeout: "Nenhum acionamento recebido em 20 segundos. Se você apertou o atalho, teste outra combinação.",
  unregistered: "O atalho configurado não está registrado. Tente restaurá-lo ou usar outra combinação.",
  unknown: "Não foi possível conferir o registro do atalho.",
};

export function probeMessage(stage) {
  return T(stages[stage]?.[1] || testStates[stage] || testStates.idle);
}

export function createProbe(render, clock = globalThis) {
  let last = 0;
  let stage = "idle";
  let timer;
  let floor = 0;
  const paint = next => {
    stage = next;
    render(stage, last);
  };
  function reset() {
    clock.clearTimeout(timer);
    floor = last;
    paint("idle");
  }
  return {
    reset,
    start(registered) {
      reset();
      if (registered !== true) return paint(registered === false ? "unregistered" : "unknown");
      paint("waiting");
      // Este temporizador só muda a mensagem. Não aciona teclas nem acessa o jogo.
      timer = clock.setTimeout(() => paint("timeout"), 20000);
    },
    receive(payload) {
      if (!Array.isArray(payload)) return;
      const [id, next] = payload;
      if (!Number.isSafeInteger(id) || id <= floor || id < last) return;
      if (typeof next !== "string" || !Object.hasOwn(stages, next)) return;
      if (id === last && stages[next][0] <= (stages[stage]?.[0] || 0)) return;
      clock.clearTimeout(timer);
      last = id;
      paint(next);
    },
    snapshot: () => ({ attempts: last, stage }),
  };
}
