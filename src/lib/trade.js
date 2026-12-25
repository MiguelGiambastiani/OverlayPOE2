import { T } from "./i18n.js";
// Cliente da API de trade do PoE2. O fetch é injetado (o do Tauri, que não sofre com CORS).

const BASE = "https://www.pathofexile.com/api/trade2";
const UA = "OverlayPOE2/0.2 (+https://github.com/MiguelGiambastiani/OverlayPOE2)";
const DAY = 24 * 60 * 60 * 1000;

// Trade em português (confirmado funcionando).
export const PT_BASE = "https://br.pathofexile.com/api/trade2";

export function createTradeClient(fetchFn, storage, opts = {}) {
  const lang = () => {
    try { return opts.lang ? opts.lang() : "en"; } catch { return "en"; }
  };
  const headers = { "User-Agent": UA, Accept: "application/json" };

  // Cookie de sessão do usuário (opcional): com ele o trade devolve o token de "viajar para o hideout".
  function sessionHeaders() {
    try {
      const id = (storage.getItem("s:poesessid") || "").trim();
      return /^[A-Za-z0-9]{16,64}$/.test(id) ? { Cookie: `POESESSID=${id}` } : {};
    } catch {
      return {};
    }
  }

  async function request(url, init = {}, authenticated = false) {
    const res = await fetchFn(url, { ...init, headers: { ...headers, ...(authenticated ? sessionHeaders() : {}), ...(init.headers || {}) } });
    if (res.status === 429) {
      const wait = res.headers.get("retry-after");
      const err = new Error(T("Muitas consultas ao trade. Espere {w} s e tente de novo.", { w: wait || T("alguns") }));
      if (Number(wait) > 0) err.retryAfter = Number(wait);
      throw err;
    }
    if (!res.ok) {
      let why = "";
      try {
        const raw = await res.text();
        try {
          const body = JSON.parse(raw);
          why = body?.error?.message ? ` ${body.error.message}` : "";
        } catch {
          why = raw ? ` ${raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)}` : "";
        }
      } catch {}
      throw new Error(T("O trade respondeu HTTP {s}.{w}", { s: res.status, w: why }));
    }
    return res.json();
  }

  const read = (k) => { try { return (storage.getItem(k) || "").trim(); } catch { return ""; } };

  async function base() {
    return lang() === "pt" ? PT_BASE : BASE;
  }
  /** Teste do botão em Opções. */
  async function probePt() {
    const res = await fetchFn(`${PT_BASE}/data/leagues`, { headers });
    if (!res.ok) throw new Error(T("O trade em português respondeu HTTP {s}.", { s: res.status }));
    return { base: PT_BASE, tried: [`${PT_BASE} → ok`] };
  }

  async function cached(name, path) {
    const key = lang() === "pt" ? `cache:pt:${name}` : `cache:${name}`;
    try {
      const saved = JSON.parse(storage.getItem(key) || "null");
      if (saved && Date.now() - saved.t < DAY) return saved.data;
    } catch {}
    const data = await request(`${await base()}${path}`);
    try {
      storage.setItem(key, JSON.stringify({ t: Date.now(), data }));
    } catch {}
    return data;
  }

  return {
    stats: () => cached("stats", "/data/stats"),
    items: () => cached("items", "/data/items"),
    filters: () => cached("filters", "/data/filters"),
    // ligas: sempre pelo endereço em inglês (os ids são os mesmos)
    leagues: async () => {
      const key = "cache:leagues";
      try {
        const saved = JSON.parse(storage.getItem(key) || "null");
        if (saved && Date.now() - saved.t < DAY) return saved.data;
      } catch {}
      const data = await request(`${BASE}/data/leagues`);
      try { storage.setItem(key, JSON.stringify({ t: Date.now(), data })); } catch {}
      return data;
    },
    probePt,
    lang,
    /** static + items em inglês e português (para traduzir nomes do Market Prices). */
    async nameSources() {
      const get = (b, p) => request(`${b}${p}`);
      return Promise.all([get(BASE, "/data/static"), get(PT_BASE, "/data/static"), get(BASE, "/data/items"), get(PT_BASE, "/data/items")]);
    },

    async search(league, body) {
      return request(`${await base()}/search/poe2/${encodeURIComponent(league)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    },

    /** Nome da conta logada (ex.: Nome#1234), ou null se não deu para descobrir. */
    async accountName() {
      const h = sessionHeaders();
      if (!h.Cookie) return null;
      try {
        const r = await fetchFn("https://www.pathofexile.com/api/profile", { headers: { ...headers, ...h } });
        if (r.ok) {
          const j = await r.json();
          if (j && typeof j.name === "string" && j.name) return j.name;
        }
      } catch {}
      try {
        const r = await fetchFn("https://www.pathofexile.com/my-account", { headers: { "User-Agent": UA, Accept: "text/html", ...h } });
        if (r.ok) {
          const m = (await r.text()).match(/\/account\/view-profile\/([^"'?#<\s]+)/);
          if (m) return decodeURIComponent(m[1]).replace(/-(\d+)$/, "#$1");
        }
      } catch {}
      return null;
    },

    hasSession: () => Object.keys(sessionHeaders()).length > 0,

    /** Viajar para o hideout do vendedor (um clique = um pedido, o mesmo botão do site de trade). */
    async hideout(token, league = "", searchId = "") {
      const referer = league && searchId
        ? `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${searchId}`
        : "https://www.pathofexile.com/trade2";
      return request(`${await base()}/whisper`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.pathofexile.com",
          Referer: referer,
          "X-Requested-With": "XMLHttpRequest",
        },
        body: JSON.stringify({ token }),
      }, true);
    },

    async listings(searchId, ids) {
      if (!ids.length) return [];
      const batch = ids.slice(0, 10).join(",");
      const data = await request(`${await base()}/fetch/${batch}?query=${searchId}&realm=poe2`, {}, true);
      return data.result || [];
    },
  };
}

export function baseTypesFrom(itemsJson) {
  const set = new Set();
  for (const group of itemsJson?.result || []) {
    for (const e of group.entries || []) if (e.type) set.add(e.type);
  }
  return [...set];
}

export function defaultLeague(leaguesJson) {
  const list = (leaguesJson?.result || []).map((l) => l.id);
  return (
    list.find((id) => !/^(standard|hardcore|solo|ssf|hc)/i.test(id) && !/ssf|hardcore|hc/i.test(id)) ||
    list[0] ||
    "Standard"
  );
}
