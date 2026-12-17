/**
 * lib/url-analyzer.js
 * Componente "Analisador de URLs" descrito na seção 4.8.1 do TCC.
 * Realiza a análise lexical da URL: protocolo HTTPS, IP no lugar do
 * domínio, comprimento, subdomínios, caracteres especiais, hífens em
 * excesso, encurtadores de links, hospedagem em plataformas gratuitas,
 * uso do nome de uma marca em domínio de terceiros e similaridade com
 * domínios legítimos (typosquatting via distância de Levenshtein).
 *
 * O domínio registrável é calculado com a Public Suffix List
 * (lib/public-suffixes.js), a mesma usada pelos navegadores.
 *
 * Retorna uma lista de indicadores, cada um com uma pontuação de risco
 * (usada pelo Motor de Heurísticas para compor o score final) e um motivo
 * legível, exibido posteriormente pelo Gerenciador de Alertas.
 */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});

  const SUSPICIOUS_KEYWORDS = [
    "login", "verify", "verificar", "secure", "seguro", "update", "atualizar",
    "confirm", "confirmar", "signin", "senha", "password", "recover",
    "recuperar", "suporte", "support", "conta", "account", "bloqueio",
    "blocked", "urgente", "urgent",
  ];

  // Serviços de encurtamento de links: escondem o destino real da URL,
  // recurso comum em mensagens de phishing e smishing.
  const URL_SHORTENERS = [
    "bit.ly", "bit.do", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd",
    "buff.ly", "cutt.ly", "rebrand.ly", "shorturl.at", "rb.gy", "tiny.cc",
    "did.li", "to.lk", "t.ly", "s.id", "v.gd", "encurtador.com.br", "abre.ai",
  ];

  function isShortener(hostname) {
    const host = normalizeHostname(hostname);
    return URL_SHORTENERS.includes(host) || URL_SHORTENERS.includes(getRegistrableDomain(host));
  }

  const MIN_BRAND_LENGTH = 4; // nomes curtos (bb, x, ups) geram coincidências
  const MIN_TYPO_LENGTH = 5;  // idem para a comparação por distância de edição

  // ------------------------------------------------------------ domínios
  function isIpAddress(hostname) {
    const ipv4 = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
    return ipv4.test(hostname) || hostname.includes(":");
  }

  function normalizeHostname(hostname) {
    const raw = String(hostname || "").trim().toLowerCase();
    if (!raw || /[\\/@?#\s]/.test(raw) || (raw.includes(":") && !/^\[[^\]]+\]$/.test(raw))) return "";
    try { return new URL("https://" + raw).hostname.replace(/\.$/, ""); } catch { return ""; }
  }

  /** Sufixo público mais longo do host, segundo a Public Suffix List. */
  function getPublicSuffix(hostname) {
    const rules = PG.PUBLIC_SUFFIX_RULES;
    const labels = normalizeHostname(hostname).split(".").filter(Boolean);
    if (!rules || labels.length === 0) return labels.slice(-1).join(".");
    for (let i = 0; i < labels.length; i++) {
      const candidate = labels.slice(i).join(".");
      if (rules.has("!" + candidate)) return labels.slice(i + 1).join(".");
      if (rules.has(candidate)) return candidate;
      if (i + 1 < labels.length && rules.has("*." + labels.slice(i + 1).join("."))) return candidate;
    }
    return labels[labels.length - 1]; // regra padrão "*"
  }

  /** Domínio registrável: sufixo público + um rótulo (ex.: itau.com.br). */
  function getRegistrableDomain(hostname) {
    const host = normalizeHostname(hostname);
    if (!host || isIpAddress(host)) return host;
    const suffix = getPublicSuffix(host);
    if (host === suffix) return host;
    const rest = host.slice(0, host.length - suffix.length - 1).split(".");
    return `${rest[rest.length - 1]}.${suffix}`;
  }

  /** Nome do domínio sem o sufixo público (ex.: "itau" em itau.com.br). */
  function brandLabel(domain) {
    const suffix = getPublicSuffix(domain);
    if (domain === suffix) return "";
    return domain.slice(0, domain.length - suffix.length - 1).split(".").pop();
  }

  function isKnownHost(hostname) {
    const host = normalizeHostname(hostname);
    return PG.KNOWN_DOMAINS.some((d) => host === d || host.endsWith("." + d));
  }

  let brandCache = null;
  function knownBrands() {
    if (!brandCache) {
      brandCache = new Map(); // nome da marca -> domínio oficial
      for (const d of PG.KNOWN_DOMAINS) {
        const b = brandLabel(d);
        if (b.length >= MIN_BRAND_LENGTH && !PG.GENERIC_BRAND_WORDS.includes(b) && !brandCache.has(b)) brandCache.set(b, d);
      }
    }
    return brandCache;
  }

  function freeHostingSuffix(hostname) {
    return PG.FREE_HOSTING_SUFFIXES.find((s) => hostname === s || hostname.endsWith("." + s)) || null;
  }

  function countSubdomains(hostname, registrableDomain) {
    const remainder = hostname.slice(0, hostname.length - registrableDomain.length);
    return remainder.split(".").filter(Boolean).length;
  }

  function countSpecialChars(str) {
    const matches = str.match(/[^a-zA-Z0-9.\-\/:]/g);
    return matches ? matches.length : 0;
  }

  // Marca conhecida usada como palavra do endereço (roblox.ly,
  // paypal-seguro.com, picpay.com.suporte.top, maga-zine-luiza.com).
  function impersonatedBrand(hostname) {
    const brands = knownBrands();
    const labels = hostname.split(".").filter(label => !label.startsWith("xn--"));
    const tokens = new Set();
    for (const label of labels) {
      tokens.add(label);
      tokens.add(label.replace(/-/g, ""));
      for (const part of label.split("-")) tokens.add(part);
    }
    for (const t of tokens) if (brands.has(t)) return { brand: t, official: brands.get(t) };
    const auth = "login|signin|verify|secure|security|account|support|update|confirm|recover|senha|conta|suporte|verificar|atualizar";
    for (const token of tokens) {
      if (token.length > 63) continue;
      for (const [brand, official] of brands) {
        if (brand.length < 5) continue;
        if (new RegExp(`^(?:${brand}(?:${auth})|(?:${auth})${brand})$`).test(token)) return { brand, official, compound: true };
      }
    }
    return null;
  }

  // Nome do domínio parecido com o de uma marca (paypa1.com, bradescco.com.br).
  function nearestBrand(registrableDomain) {
    const label = brandLabel(registrableDomain);
    if (label.length < MIN_TYPO_LENGTH) return null;
    let best = null;
    for (const [brand, official] of knownBrands()) {
      if (brand.length < MIN_TYPO_LENGTH || brand === label) continue;
      const limit = Math.max(brand.length, label.length) >= 8 ? 2 : 1;
      if (Math.abs(brand.length - label.length) > limit) continue;
      const d = PG.levenshtein(label, brand);
      if (d <= limit && (!best || d < best.distance)) best = { brand, official, distance: d };
    }
    return best;
  }

  // ------------------------------------------------------------ análise
  /**
   * @param {string} rawUrl
   * @returns {{score: number, indicators: Array<{id:string, weight:number, reason:string}>, meta: object}}
   */
  function analyzeUrl(rawUrl) {
    const indicators = [];
    let url;
    try {
      url = new URL(rawUrl);
    } catch (e) {
      return { score: 0, indicators: [], meta: { invalid: true } };
    }

    if (!/^https?:$/.test(url.protocol)) {
      return { score: 0, indicators: [], meta: { skipped: true } };
    }

    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    const registrableDomain = getRegistrableDomain(hostname);
    const fullUrl = url.origin + url.pathname;
    const known = isKnownHost(hostname);

    // 1) Protocolo HTTPS
    if (url.protocol !== "https:") {
      indicators.push({ id: "no-https", weight: 15, reason: "A página não utiliza HTTPS." });
    }

    // 2) Host é endereço IP
    if (isIpAddress(hostname)) {
      indicators.push({ id: "ip-host", weight: 20, reason: "O endereço acessado utiliza um IP em vez de um domínio." });
    }

    // 3) Comprimento excessivo da URL
    if (fullUrl.length > 90) {
      indicators.push({ id: "long-url", weight: 10, reason: "A URL é incomumente longa." });
    }

    // 4) Excesso de subdomínios
    const subCount = countSubdomains(hostname, registrableDomain);
    if (subCount >= 3) {
      indicators.push({ id: "many-subdomains", weight: 10, reason: `A URL possui ${subCount} subdomínios encadeados.` });
    }

    // 5) Caracteres especiais em excesso
    const specialCount = countSpecialChars(hostname + url.pathname);
    if (specialCount >= 3) {
      indicators.push({ id: "special-chars", weight: 10, reason: "A URL contém um número elevado de caracteres especiais." });
    }

    // 6) Hífens em excesso no endereço (nomes gerados ou combinados)
    if (!known && (hostname.split(".").filter(l => !l.startsWith("xn--")).join(".").match(/-/g) || []).length >= 3) {
      indicators.push({ id: "many-hyphens", weight: 10, reason: "O endereço contém muitos hífens, um sinal contextual que também pode ocorrer em sites legítimos." });
    }

    // 7) Encurtador de links (oculta o destino real)
    if (isShortener(hostname)) {
      indicators.push({
        id: "url-shortener",
        weight: 20,
        reason: "O link utiliza um serviço de encurtamento, que esconde o endereço de destino real.",
      });
    }

    // 8) Página em plataforma de hospedagem gratuita
    const hosting = freeHostingSuffix(hostname);
    if (hosting && !known) {
      indicators.push({
        id: "free-hosting",
        weight: 15,
        reason: `A página está hospedada em uma plataforma de publicação gratuita (${hosting}), o que, isoladamente, não indica fraude.`,
      });
    }

    // 9) Nome de marca em domínio que não pertence a ela
    let brandHit = null;
    if (!known) {
      brandHit = impersonatedBrand(hostname);
      if (brandHit) {
        indicators.push({
          id: "brand-impersonation",
          weight: 30,
          reason: `O endereço usa o nome "${brandHit.brand}", mas não pertence ao domínio oficial ${brandHit.official}.`,
        });
      }
    }

    // 10) Similaridade com domínio legítimo (typosquatting)
    if (!known && !brandHit && !brandLabel(registrableDomain).startsWith("xn--")) {
      const nearest = nearestBrand(registrableDomain);
      if (nearest) {
        indicators.push({
          id: "typosquat",
          weight: 35,
          reason: `O domínio "${registrableDomain}" é muito parecido com "${nearest.official}" (distância de edição = ${nearest.distance}).`,
        });
      }
    }

    // 11) Palavras-chave suspeitas combinadas com domínio desconhecido
    const lowerHref = fullUrl.toLowerCase();
    const hasSuspiciousKeyword = SUSPICIOUS_KEYWORDS.some((k) => lowerHref.split(/[^a-z0-9]+/).includes(k));
    if ((hasSuspiciousKeyword || brandHit?.compound) && !known) {
      indicators.push({
        id: "suspicious-keyword",
        weight: 12,
        reason: "A URL combina termos como \"login\"/\"verificar\"/\"confirmar\" com um domínio não reconhecido.",
      });
    }

    if (url.username || url.password) {
      indicators.push({
        id: "embedded-credentials",
        weight: 45,
        reason:
          "O endereço contém credenciais antes do domínio, podendo ocultar o destino real.",
      });
    }
    if (!known && hostname.split(".").some((label) => label.startsWith("xn--"))) {
      indicators.push({
        id: "idn-domain",
        weight: 10,
        reason: "Domínio internacionalizado: confira os caracteres do endereço.",
      });
    }
    if (!known && hostname.includes("xn--")) {
      const unicode = PG.inspectUnicodeDomain(hostname, getPublicSuffix(hostname), knownBrands());
      if (unicode.mixedScripts) indicators.push({id: "idn-mixed-scripts", weight: 15, reason: "O nome do domínio mistura alfabetos de forma incomum; confira o endereço."});
      if (unicode.asciiLookalike && !unicode.confusable) indicators.push({id: "idn-confusable-label", weight: 5, reason: "Parte do domínio usa caracteres semelhantes a letras ou números latinos; isso também pode ocorrer em nomes legítimos."});
      if (unicode.confusable) indicators.push({id: "idn-confusable-brand", weight: 35, reason: `Caracteres visualmente semelhantes fazem parte de um domínio parecido com ${unicode.confusable.official}; isso não comprova fraude.`});
    }
    const score = indicators.reduce((acc, i) => acc + i.weight, 0);

    return {
      score,
      indicators,
      meta: { hostname, registrableDomain, isKnown: known },
    };
  }

  PG.normalizeHostname = normalizeHostname;
  PG.isShortener = isShortener;
  PG.getPublicSuffix = getPublicSuffix;
  PG.getRegistrableDomain = getRegistrableDomain;
  PG.isKnownHost = isKnownHost;
  PG.URL_SHORTENERS = URL_SHORTENERS;
  PG.analyzeUrl = analyzeUrl;
})(typeof self !== "undefined" ? self : this);
