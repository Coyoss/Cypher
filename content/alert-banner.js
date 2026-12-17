/**
 * content/alert-banner.js
 * "Gerenciador de Alertas" (seção 4.8.1): apresenta mensagens visuais ao
 * usuário quando a página acessada ultrapassa o limiar de risco, com
 * severidade proporcional ao score calculado pelo Motor de Heurísticas.
 */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});

  const LEVEL_LABEL = { medio: "Risco médio", alto: "Risco alto" };
  const LEVEL_MESSAGE = {
    medio: "Esta página apresenta características associadas a tentativas de phishing. Verifique o endereço antes de continuar.",
    alto: "Esta página apresenta fortes indícios de ser uma tentativa de phishing ou engenharia social. Evite inserir senhas ou dados pessoais.",
  };

  function removeExistingBanner() {
    const existing = document.getElementById("cypher-alert-banner");
    if (existing) existing.remove();
  }

  /**
   * @param {"medio"|"alto"} level
   * @param {Array<{reason:string}>} indicators
   * @param {function} onDismiss
   * @param {function} onReportFalsePositive
   */
  function showAlertBanner(level, indicators, onDismiss, onReportFalsePositive, totalScore) {
    removeExistingBanner();
    if (!document.body) return;

    const container = document.createElement("div");
    container.id = "cypher-alert-banner";

    const root=container.attachShadow({mode:'closed'});
    const sheet=new CSSStyleSheet();sheet.replaceSync(PG.BANNER_CSS);root.adoptedStyleSheets=[sheet];
    container.setAttribute('role','alert');
    const bar = document.createElement("div");
    bar.className = `pg-bar pg-level-${level}`;

    const icon = document.createElement("span");
    icon.className = "pg-icon";

    const text = document.createElement("div");
    text.className = "pg-text";
    const title = document.createElement("p");
    title.className = "pg-title";
    title.textContent = "Cypher — " + LEVEL_LABEL[level];
    const subtitle = document.createElement("p");
    subtitle.className = "pg-subtitle";
    subtitle.textContent = LEVEL_MESSAGE[level];
    text.appendChild(title);
    text.appendChild(subtitle);

    const actions = document.createElement("div");
    actions.className = "pg-actions";

    const detailsBtn = document.createElement("button");
    detailsBtn.className = "pg-link";
    detailsBtn.type = "button";
    detailsBtn.textContent = "Ver detalhes";
    detailsBtn.setAttribute("aria-expanded","false");

    const falsePositiveBtn = document.createElement("button");
    falsePositiveBtn.className = "pg-link";
    falsePositiveBtn.type = "button";
    falsePositiveBtn.textContent = "Reportar falso positivo";

    const dismissBtn = document.createElement("button");
    dismissBtn.className = "pg-dismiss";
    dismissBtn.type = "button";
    dismissBtn.textContent = "Entendi";

    actions.appendChild(detailsBtn);
    actions.appendChild(falsePositiveBtn);
    actions.appendChild(dismissBtn);

    bar.appendChild(icon);
    bar.appendChild(text);
    bar.appendChild(actions);

    const details = document.createElement("div");
    details.className = "pg-details";
    const list = document.createElement("ul");
    indicators.forEach((ind) => {
      const li = document.createElement("li");
      li.textContent = ind.reason;
      list.appendChild(li);
    });
    if (Number.isFinite(totalScore) && totalScore >= 15) {
      const score = document.createElement("p");
      score.textContent = `Pontuação de risco: ${totalScore} pontos (aviso a partir de 15). Não é uma porcentagem. Os sinais são combinados por regras de contexto.`;
      details.appendChild(score);
    }
    details.appendChild(list);

    root.appendChild(bar);
    root.appendChild(details);
    document.documentElement.appendChild(container);

    detailsBtn.addEventListener("click", () => {
      details.classList.toggle("pg-open");
      detailsBtn.setAttribute(
        "aria-expanded",
        String(details.classList.contains("pg-open"))
      );
      detailsBtn.textContent = details.classList.contains("pg-open") ? "Ocultar detalhes" : "Ver detalhes";
    });

    dismissBtn.addEventListener("click", () => {
      removeExistingBanner();
      if (onDismiss) onDismiss();
    });

    falsePositiveBtn.addEventListener("click", () => {
      falsePositiveBtn.disabled = true;
      if (onReportFalsePositive) {
        onReportFalsePositive((result) => {
          falsePositiveBtn.textContent = result?.ok
            ? "Reportado localmente"
            : "Não foi possível registrar";
          falsePositiveBtn.disabled = !!result?.ok;
        });
      }
    });
  }

  PG.showAlertBanner = showAlertBanner;
  PG.removeExistingBanner = removeExistingBanner;
})(window);
