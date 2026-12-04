/**
 * lib/reputation.js
 * "Módulo de Reputação" (seção 4.8.1): consulta a API pública do
 * Google Safe Browsing (v4) para verificar se o domínio já foi
 * catalogado como malicioso.
 *
 * Quando nenhuma chave de API está configurada — ou a consulta falha,
 * por exemplo por ausência de conexão — o módulo cai para uma lista
 * local reduzida (RNF04, funcionamento offline), suficiente para
 * demonstrar o funcionamento da extensão durante os testes técnicos da
 * seção 5.4 sem depender de credenciais pagas.
 */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});
  const cache = new Map();
  const pending = new Map();
  const SAFE_BROWSING_ENDPOINT = "https://safebrowsing.googleapis.com/v4/threatMatches:find";

  function checkLocalBlocklist(hostname) {
    const registrable = PG.getRegistrableDomain(hostname);
    const hit = PG.LOCAL_DEMO_BLOCKLIST.some(
      (d) => hostname === d || hostname.endsWith(`.${d}`) || registrable === d
    );
    return { isMalicious: hit, source: "local-demo" };
  }

  async function checkSafeBrowsing(url, apiKey) {
    const body = {
      client: { clientId: "cypher-tcc-extension", clientVersion: "1.0.0" },
      threatInfo: {
        threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
        platformTypes: ["ANY_PLATFORM"],
        threatEntryTypes: ["URL"],
        threatEntries: [{ url }],
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(
        `${SAFE_BROWSING_ENDPOINT}?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );

      if (!res.ok) throw new Error(`Safe Browsing respondeu ${res.status}`);
      const data = await res.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Invalid reputation response");
      }
      const hasMatches = Object.hasOwn(data, "matches");
      const invalidResponse = (hasMatches && !Array.isArray(data.matches)) ||
        (!hasMatches && Object.keys(data).length > 0);
      if (invalidResponse) throw new Error("Invalid reputation response");

      const isMalicious = Array.isArray(data.matches) && data.matches.length > 0;
      return { isMalicious, source: "safe-browsing", status: "checked" };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * @param {string} url
   * @param {string} hostname
   * @param {string} apiKey — pode ser vazio
   * @returns {Promise<{isMalicious:boolean, source:string}>}
   */
  async function checkReputation(raw, hostname, apiKey) {
    const local = checkLocalBlocklist(hostname);
    if (local.isMalicious) return { ...local, status: "demo" };

    const isLocalHost =
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".example") ||
      hostname.endsWith(".test") ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]";
    if (isLocalHost) {
      return {
        isMalicious: false,
        source: "local",
        status: apiKey ? "local-only" : "unconfigured",
      };
    }
    if (!apiKey) return { isMalicious: false, source: "unavailable", status: "unconfigured" };

    const safeUrl = new URL(raw);
    safeUrl.hash = "";
    safeUrl.username = "";
    safeUrl.password = "";
    const key = safeUrl.href;
    const saved = cache.get(key);

    if (saved && saved.expires > Date.now()) return saved.value;
    // Share an in-flight request for the same URL to avoid duplicate API calls.
    if (pending.has(key)) return pending.get(key);

    const task = (async () => {
      try {
        const value = await checkSafeBrowsing(safeUrl.href, apiKey);
        if (cache.size >= 500) cache.delete(cache.keys().next().value);
        cache.set(key, { value, expires: Date.now() + 60000 });
        return value;
      } catch (error) {
        return {
          isMalicious: false,
          source: "unavailable",
          status: error.name === "AbortError" ? "timeout" : "error",
        };
      }
    })();

    pending.set(key, task);
    try {
      return await task;
    } finally {
      pending.delete(key);
    }
  }

  PG.checkReputation = checkReputation;
})(typeof self !== "undefined" ? self : this);
