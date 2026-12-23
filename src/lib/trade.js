// Cliente da API de trade do PoE2. O fetch é injetado (o do Tauri, que não sofre com CORS).

const BASE = "https://www.pathofexile.com/api/trade2";
const UA = "OverlayPOE2/0.2 (+https://github.com/MiguelGiambastiani/OverlayPOE2)";
const DAY = 24 * 60 * 60 * 1000;

// Endereços testados para o trade em português (o primeiro que responder é guardado).
export const PT_BASES = ["https://br.pathofexile.com/api/trade2", "https://pathofexile2.com/br/api/trade2"];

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

  async function request(url, init = {}) {
    const res = await fetchFn(url, { ...init, headers: { ...headers, ...sessionHeaders(), ...(init.headers || {}) } });
    if (res.status === 429) {
      const wait = res.headers.get("retry-after");
      const err = new Error(`Muitas consultas ao trade. Espere ${wait || "alguns"} s e tente de novo.`);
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
      throw new Error(`O trade respondeu HTTP ${res.status}.${why}`);
    }
    return res.json();
  }

  const read = (k) => { try { return (storage.getItem(k) || "").trim(); } catch { return ""; } };

  /** Endereço da API: inglês = fixo; português = o informado em Opções ou o primeiro de PT_BASES que responder. */
  async function probePt() {
    const tried = [];
    const manual = read("s:tradeBasePt");
    for (const base of manual ? [manual] : PT_BASES) {
      try {
        const res = await fetchFn(`${base}/data/leagues`, { headers });
        const ok = res.ok && Array.isArray((await res.json())?.result);
        tried.push(`${base} → ${ok ? "ok" : `HTTP ${res.status}`}`);
        if (ok) {
          try { storage.setItem("tradeBase:pt", base); } catch {}
          return { base, tried };
        }
      } catch (e) {
        tried.push(`${base} → ${e?.message || e}`);
      }
    }
    const err = new Error(`Não consegui acessar o trade em português (${tried.join("; ")}). Volte o idioma para English em Opções.`);
    throw err;
  }
  async function base() {
    if (lang() !== "pt") return BASE;
    return read("s:tradeBasePt") || read("tradeBase:pt") || (await probePt()).base;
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
      });
    },

    async listings(searchId, ids) {
      if (!ids.length) return [];
      const batch = ids.slice(0, 10).join(",");
      const data = await request(`${await base()}/fetch/${batch}?query=${searchId}&realm=poe2`);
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
