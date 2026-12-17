/**
 * lib/heuristics.js
 * "Motor de Heurísticas" (seção 4.8.1): agrega os indicadores produzidos
 * pelo Analisador de URLs, pelos sinais de conteúdo do Content Script e
 * pelo Módulo de Reputação em um único score de risco, classificando a
 * página em estados internos de risco segundo uma política padronizada.
 */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});

  // Política única: nenhum parâmetro ou preferência do usuário altera os limiares.
  const THRESHOLDS = Object.freeze({ baixo: 10, medio: 15, alto: 75 });

  // Authoritative content rules, shared by the collector and the service worker.
  const CONTENT_RULES = Object.freeze({
    "external-credential-form": {weight:25,reason:"Um formulário de dados sensíveis tem destino em outro domínio."},
    "external-form": {weight:8,reason:"Um formulário tem destino em outro domínio; pode ser um serviço legítimo."},
    "hidden-iframe": {weight:15,reason:"A página contém iframe oculto; isso também pode ocorrer em sites legítimos."},
    "external-iframe": {weight:5,reason:"A página incorpora conteúdo de outro domínio, o que pode ser legítimo."},
    "meta-refresh-redirect": {weight:15,reason:"A página declara um redirecionamento automático para outro domínio."},
    "insecure-credentials": {weight:55,reason:"A página solicita dados sensíveis sem HTTPS ou declara envio por HTTP."},
    "credential-pressure": {weight:30,reason:"Solicitação de dados sensíveis associada a ameaça ou urgência."},
    "credential-brand-mismatch": {weight:55,reason:"Formulário de acesso com marca no título em domínio não reconhecido como oficial."},
    "link-destination-mismatch": {weight:20,reason:"Um link exibe um domínio diferente de seu destino real."},
    "shortened-link": {weight:5,reason:"A página contém link encurtado; o destino final não foi consultado."},
    "link-pressure": {weight:15,reason:"Um link externo ou encurtado está associado a uma mensagem de urgência."},
    "transparent-overlay": {weight:15,reason:"Um elemento interativo quase transparente pode sobrepor conteúdo da página."},
    "sensitive-context": {weight:10,reason:"Há campos sensíveis em uma página cujo endereço apresenta indícios de imitação ou mistura de alfabetos."},
  });
  for (const rule of Object.values(CONTENT_RULES)) Object.freeze(rule);
  PG.CONTENT_RULES = CONTENT_RULES;

  const REPUTATION_MATCH_WEIGHT = 100;

  function classify(score) {
    const t = THRESHOLDS;
    if (score >= t.alto) return "alto";
    if (score >= t.medio) return "medio";
    if (score >= t.baixo) return "baixo";
    return "nenhum";
  }

  /**
   * @param {object} params
   * @param {number} params.lexicalScore
   * @param {Array} params.lexicalIndicators
   * @param {Array} params.contentIndicators
   * @param {boolean} params.reputationMatch
   * @returns {{totalScore:number, level:string, indicators:Array}}
   */
  function computeRisk({ lexicalScore, lexicalIndicators, contentIndicators, reputationMatch }) {
    const contentScore = (contentIndicators || []).reduce((acc, i) => acc + i.weight, 0);
    const reputationScore = reputationMatch ? REPUTATION_MATCH_WEIGHT : 0;

    const indicators = [...(lexicalIndicators || []), ...(contentIndicators || [])];
    if (reputationMatch) {
      indicators.unshift({
        id: "reputation-match",
        weight: REPUTATION_MATCH_WEIGHT,
        reason: "O endereço ou domínio corresponde a uma entrada de reputação.",
      });
    }

    const rawScore = (lexicalIndicators || []).reduce((sum, i) => sum + i.weight, 0) + contentScore + reputationScore;
    // Contextual evidence is required: common URL and DOM features alone are not phishing evidence.
    const ids = new Set(indicators.map(i => i.id));
    const strong = new Set(['brand-impersonation','typosquat','idn-confusable-brand','embedded-credentials','insecure-credentials','credential-brand-mismatch','reputation-match']);
    const credentialContext = ids.has('credential-pressure') || ids.has('credential-brand-mismatch');
    const hasStrong = indicators.some(i => strong.has(i.id)) ||
      (credentialContext && ids.has('external-credential-form'));
    // Hosting is not suspicious by itself; pair it with an address pattern
    // indicative of disposable campaigns (hyphens or authentication wording).
    const contextualPair = (ids.has('free-hosting') && (ids.has('many-hyphens') || ids.has('suspicious-keyword'))) ||
      (ids.has('idn-mixed-scripts') && (ids.has('sensitive-context') || ids.has('suspicious-keyword') && ids.has('external-credential-form'))) ||
      (ids.has('link-destination-mismatch') && (ids.has('link-pressure') || ids.has('credential-pressure') || ids.has('transparent-overlay') || ids.has('external-credential-form'))) ||
      (ids.has('external-credential-form') && (ids.has('meta-refresh-redirect') || ids.has('transparent-overlay') || ids.has('sensitive-context'))) ||
      (ids.has('url-shortener') && (ids.has('link-destination-mismatch') || ids.has('meta-refresh-redirect') && ids.has('credential-pressure')));
    const totalScore = hasStrong
      ? Math.max(rawScore, ids.has("credential-brand-mismatch") && (credentialContext && ids.has("external-credential-form") || ids.has("credential-pressure")) ? THRESHOLDS.alto : 0)
      : contextualPair
        ? Math.min(rawScore, THRESHOLDS.alto - 1)
        : Math.min(rawScore, THRESHOLDS.medio - 1);
    // A single brand similarity is ambiguous; require an independent signal for an alert.
    const identityIndicators = new Set(["brand-impersonation", "typosquat", "idn-confusable-brand"]);
    const nonSupportingUrlIndicators = new Set([
      "brand-impersonation",
      "typosquat",
      "long-url",
      "many-subdomains",
      "special-chars",
      "idn-domain",
      "idn-mixed-scripts",
      "idn-confusable-label",
      "idn-confusable-brand",
    ]);
    const identityWithoutSupportingUrlSignal =
      indicators.some((indicator) => identityIndicators.has(indicator.id)) &&
      !(lexicalIndicators || []).some(
        (indicator) => !nonSupportingUrlIndicators.has(indicator.id)
      );
    const strongContent = ids.has('sensitive-context') || ids.has('credential-brand-mismatch') || ids.has('insecure-credentials') || (credentialContext && ids.has('external-credential-form'));
    const identityOnly = !reputationMatch && !strongContent && identityWithoutSupportingUrlSignal;
    let effectiveScore = identityOnly ? Math.min(totalScore, THRESHOLDS.medio - 1) : totalScore;
    // Multiple correlated Unicode flags are one identity signal, never high risk on their own.
    if (ids.has('idn-confusable-brand') && !reputationMatch && !ids.has('insecure-credentials') &&
        !ids.has('embedded-credentials') && !ids.has('credential-brand-mismatch') &&
        !(ids.has('external-credential-form') && ids.has('credential-pressure'))) {
      effectiveScore = Math.min(effectiveScore, THRESHOLDS.alto - 1);
    }
    const level = classify(effectiveScore);

    return { totalScore: effectiveScore, level, indicators };
  }

  PG.computeRisk = computeRisk;
  PG.RISK_THRESHOLDS = THRESHOLDS;
})(typeof self !== "undefined" ? self : this);
