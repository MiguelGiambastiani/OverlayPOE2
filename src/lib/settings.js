import { T } from "./i18n.js";
// Configurações guardadas no localStorage (compartilhado entre o menu e o price check).

export const DEFAULTS = { league: "", lang: "en", ui: "pt", broad: "0", status: "online", currency: "any", indexed: "any", hotkeyPrice: "Alt+KeyE", hotkeyMenu: "Ctrl+Shift+Space" };

export const OPTIONS = {
  ui: [["pt", "Português"], ["en", "English"]],
  lang: [["en", "English"], ["pt", "Português"]],
  status: [["online", "Online"], ["securable", "Compra direta"], ["any", "Qualquer"]],
  currency: [["any", "Moeda: todas"], ["exalted", "Exalted"], ["divine", "Divine"], ["chaos", "Chaos"]],
  indexed: [["any", "Data: todas"], ["1day", "1 dia"], ["3days", "3 dias"], ["1week", "1 semana"], ["2weeks", "2 semanas"], ["1month", "1 mês"]],
};

export function getSetting(key) {
  try {
    return localStorage.getItem(`s:${key}`) ?? DEFAULTS[key];
  } catch {
    return DEFAULTS[key];
  }
}

export function setSetting(key, value) {
  try {
    localStorage.setItem(`s:${key}`, value);
  } catch {}
}

export function fillSelect(select, options, current) {
  select.innerHTML = options.map(([v, label]) => `<option value="${v}">${T(label)}</option>`).join("");
  select.value = current;
}

export async function fillLeagueSelect(select, trade, defaultLeague, onChange = () => {}) {
  try {
    const json = await trade.leagues();
    const ids = (json.result || []).map((l) => l.id);
    const saved = getSetting("league");
    select.innerHTML = ids.map((id) => `<option>${id.replace(/[&<>"]/g, "")}</option>`).join("");
    select.value = ids.includes(saved) ? saved : defaultLeague(json);
    if (select.value && saved !== select.value) setSetting("league", select.value);
  } catch {
    select.replaceChildren(new Option(getSetting("league") || "Standard"));
  }
  select.addEventListener("change", () => {
    setSetting("league", select.value);
    onChange();
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== "s:league" || !event.newValue || select.value === event.newValue) return;
    if (![...select.options].some(o => o.value === event.newValue)) select.add(new Option(event.newValue));
    select.value = event.newValue;
    onChange();
  });
}

/** "Alt+KeyE" -> "Alt + E" */
export function comboLabel(combo) {
  return combo
    .split("+")
    .map((p) => (/^Key[A-Z]$/.test(p) ? p.slice(3) : /^Digit\d$/.test(p) ? p.slice(5) : p === "Space" ? T("Espaço") : p))
    .join(" + ");
}

const VALID_CODE = /^(Key[A-Z]|Digit\d|F([1-9]|1\d|2[0-4])|Space|Tab|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End|PageUp|PageDown|Arrow(Up|Down|Left|Right)|Numpad\d)$/;
const MODIFIER_CODES = ["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"];

/** Converte um keydown em "Ctrl+Alt+KeyE". Devolve null enquanto só há modificadores; { error } se inválido. */
export function comboFromEvent(e) {
  if (MODIFIER_CODES.includes(e.code)) return null;
  const mods = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super");
  if (!mods.length) return { error: T("Use Ctrl, Alt ou Shift junto com a tecla.") };
  if (!VALID_CODE.test(e.code)) return { error: T("Essa tecla não pode ser usada como atalho.") };
  return { combo: [...mods, e.code].join("+") };
}
