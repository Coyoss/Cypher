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
        reason: "O endereço ou domínio corresponde a uma entrada de reputação (ou lista de demonstração).",
      });
    }

    const rawScore = (lexicalIndicators || []).reduce((sum, i) => sum + i.weight, 0) + contentScore + reputationScore;
    // Contextual evidence is required: common URL and DOM features alone are not phishing evidence.
    const ids = new Set(indicators.map(i => i.id));
    const strong = new Set(['brand-impersonation','typosquat','embedded-credentials','insecure-credentials','reputation-match']);
    const credentialContext = ids.has('credential-pressure') || ids.has('credential-brand-mismatch');
    const hasStrong = indicators.some(i => strong.has(i.id)) ||
      (credentialContext && ids.has('external-credential-form'));
    // Hosting is not suspicious by itself; pair it with an address pattern
    // indicative of disposable campaigns (hyphens or authentication wording).
    const contextualPair = ids.has('free-hosting') && (ids.has('many-hyphens') || ids.has('suspicious-keyword'));
    const totalScore = hasStrong
      ? rawScore
      : contextualPair
        ? Math.min(rawScore, THRESHOLDS.alto - 1)
        : Math.min(rawScore, THRESHOLDS.medio - 1);
    // A single brand similarity is ambiguous; require an independent signal for an alert.
    const identityIndicators = new Set(["brand-impersonation", "typosquat"]);
    const nonSupportingUrlIndicators = new Set([
      "brand-impersonation",
      "typosquat",
      "long-url",
      "many-subdomains",
      "special-chars",
      "idn-domain",
    ]);
    const identityWithoutSupportingUrlSignal =
      indicators.some((indicator) => identityIndicators.has(indicator.id)) &&
      !(lexicalIndicators || []).some(
        (indicator) => !nonSupportingUrlIndicators.has(indicator.id)
      );
    const strongContent = ids.has('insecure-credentials') || (credentialContext && ids.has('external-credential-form'));
    const identityOnly = !reputationMatch && !strongContent && identityWithoutSupportingUrlSignal;
    const effectiveScore = identityOnly ? Math.min(totalScore, THRESHOLDS.medio - 1) : totalScore;
    const level = classify(effectiveScore);

    return { totalScore: effectiveScore, level, indicators };
  }

  PG.computeRisk = computeRisk;
  PG.RISK_THRESHOLDS = THRESHOLDS;
})(typeof self !== "undefined" ? self : this);
