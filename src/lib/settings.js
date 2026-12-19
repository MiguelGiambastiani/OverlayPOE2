// Configurações guardadas no localStorage (compartilhado entre o menu e o price check).

const DEFAULTS = { league: "", status: "online", currency: "any", indexed: "any" };

export const OPTIONS = {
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
  select.innerHTML = options.map(([v, label]) => `<option value="${v}">${label}</option>`).join("");
  select.value = current;
}

export async function fillLeagueSelect(select, trade, defaultLeague) {
  try {
    const json = await trade.leagues();
    const ids = (json.result || []).map((l) => l.id);
    const saved = getSetting("league");
    select.innerHTML = ids.map((id) => `<option>${id.replace(/[&<>"]/g, "")}</option>`).join("");
    select.value = ids.includes(saved) ? saved : defaultLeague(json);
  } catch {
    select.innerHTML = "<option>Standard</option>";
  }
  select.addEventListener("change", () => setSetting("league", select.value));
}
