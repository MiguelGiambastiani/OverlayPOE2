// Cliente da API de trade do PoE2. O fetch é injetado (o do Tauri, que não sofre com CORS).

const BASE = "https://www.pathofexile.com/api/trade2";
const UA = "OverlayPOE2/0.2 (+https://github.com/MiguelGiambastiani/OverlayPOE2)";
const DAY = 24 * 60 * 60 * 1000;

export function createTradeClient(fetchFn, storage) {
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
      throw new Error(`Muitas consultas ao trade. Espere ${wait || "alguns"} s e tente de novo.`);
    }
    if (!res.ok) {
      let why = "";
      try {
        const body = await res.json();
        why = body?.error?.message ? ` ${body.error.message}` : "";
      } catch {}
      throw new Error(`O trade respondeu HTTP ${res.status}.${why}`);
    }
    return res.json();
  }

  async function cached(name, path) {
    const key = `cache:${name}`;
    try {
      const saved = JSON.parse(storage.getItem(key) || "null");
      if (saved && Date.now() - saved.t < DAY) return saved.data;
    } catch {}
    const data = await request(`${BASE}${path}`);
    try {
      storage.setItem(key, JSON.stringify({ t: Date.now(), data }));
    } catch {}
    return data;
  }

  return {
    stats: () => cached("stats", "/data/stats"),
    items: () => cached("items", "/data/items"),
    filters: () => cached("filters", "/data/filters"),
    leagues: () => cached("leagues", "/data/leagues"),

    async search(league, body) {
      return request(`${BASE}/search/poe2/${encodeURIComponent(league)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    },

    hasSession: () => Object.keys(sessionHeaders()).length > 0,

    /** Viajar para o hideout do vendedor (um clique = um pedido, o mesmo botão do site de trade). */
    async hideout(token) {
      return request(`${BASE}/whisper`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
    },

    async listings(searchId, ids) {
      if (!ids.length) return [];
      const batch = ids.slice(0, 10).join(",");
      const data = await request(`${BASE}/fetch/${batch}?query=${searchId}&realm=poe2`);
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
