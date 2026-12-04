/**
 * Coleta sinais estruturais da página para complementar a análise da URL.
 * Estes sinais são evidências contextuais e não determinam o veredito sozinhos.
 */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});

  function sameRegistrableDomain(hostnameA, hostnameB) {
    return PG.getRegistrableDomain(hostnameA) === PG.getRegistrableDomain(hostnameB);
  }

  function analyzeForms(pageHostname) {
    const indicators = [];
    const forms = Array.from(document.forms || []);
    let externalCredentialForm = false;

    for (const form of forms) {
      const hasPasswordField = !!form.querySelector('input[type="password"]');
      if (!hasPasswordField) continue;

      let actionHostname = pageHostname;
      try {
        if (form.action) actionHostname = new URL(form.action, location.href).hostname;
      } catch {
        // Ignora destinos de formulário inválidos; outros sinais ainda podem ser usados.
      }

      if (actionHostname && !sameRegistrableDomain(actionHostname, pageHostname)) {
        externalCredentialForm = true;
      }
    }

    if (externalCredentialForm) {
      indicators.push({
        id: "external-credential-form",
        weight: 25,
        reason:
          "Um formulário de senha desta página envia os dados para um domínio diferente do exibido na barra de endereços.",
      });
    }

    return indicators;
  }

  function analyzeHiddenIframes() {
    const indicators = [];
    const iframes = Array.from(document.querySelectorAll("iframe"));
    const suspicious = iframes.filter((frame) => {
      const style = getComputedStyle(frame);
      const tinyOrInvisible =
        style.opacity === "0" ||
        style.visibility === "hidden" ||
        (frame.offsetWidth <= 2 && frame.offsetHeight <= 2);
      return tinyOrInvisible;
    });

    if (suspicious.length > 0) {
      indicators.push({
        id: "hidden-iframe",
        weight: 15,
        reason: `A página contém ${suspicious.length} iframe(s) oculto(s), um sinal contextual que também pode ocorrer em páginas legítimas.`,
      });
    }

    return indicators;
  }

  function analyzeMetaRefresh(pageHostname) {
    const indicators = [];
    const meta = document.querySelector('meta[http-equiv="refresh" i]');

    if (meta) {
      const content = meta.getAttribute("content") || "";
      const match = content.match(/url\s*=\s*(.+)$/i);

      if (match) {
        try {
          const target = new URL(match[1].trim(), location.href);
          if (!sameRegistrableDomain(target.hostname, pageHostname)) {
            indicators.push({
              id: "meta-refresh-redirect",
              weight: 15,
              reason: "A página realiza um redirecionamento automático para outro domínio.",
            });
          }
        } catch {
          // Ignora URLs de destino inválidas.
        }
      }
    }

    return indicators;
  }

  function analyzeIdentity() {
    const indicators = [];
    const credential = !!document.querySelector(
      'input[type="password"], input[autocomplete="one-time-code"]'
    );
    const text = credential
      ? (document.body?.innerText || "").slice(0, 80000).toLowerCase()
      : "";
    const title = (document.title || "").toLowerCase();

    if (credential && location.protocol === "http:") {
      indicators.push({
        id: "insecure-credentials",
        weight: 55,
        reason: "A página solicita credenciais sem HTTPS.",
      });
    }

    const pressurePattern =
      /conta.{0,35}(bloquead|suspens)|verifi.{0,30}(imediat|urgente)|account.{0,35}(suspend|blocked)/i;
    if (credential && pressurePattern.test(text)) {
      indicators.push({
        id: "credential-pressure",
        weight: 30,
        reason: "Solicitação de credenciais associada a ameaça ou urgência.",
      });
    }

    const host = location.hostname;
    if (credential && !PG.isKnownHost(host)) {
      const brands = [
        "paypal",
        "microsoft",
        "google",
        "facebook",
        "instagram",
        "netflix",
        "nubank",
        "bradesco",
        "santander",
      ];

      for (const brand of brands) {
        const brandInTitle = new RegExp(`(^|[^a-z])${brand}([^a-z]|$)`).test(title);
        if (!brandInTitle) continue;

        const officialDomains = PG.KNOWN_DOMAINS.filter(
          (domain) => domain.split(".")[0] === brand
        );
        const isOfficialHost = officialDomains.some(
          (domain) => host === domain || host.endsWith(`.${domain}`)
        );

        if (officialDomains.length && !isOfficialHost) {
          indicators.push({
            id: "credential-brand-mismatch",
            weight: 55,
            reason:
              "Formulário de acesso com marca no título em domínio não reconhecido como oficial.",
          });
          break;
        }
      }
    }

    return indicators;
  }

  function collectContentIndicators() {
    const pageHostname = location.hostname.toLowerCase();
    return [
      ...analyzeForms(pageHostname),
      ...analyzeIdentity(),
      ...analyzeHiddenIframes(),
      ...analyzeMetaRefresh(pageHostname),
    ];
  }

  PG.collectContentIndicators = collectContentIndicators;
})(window);
