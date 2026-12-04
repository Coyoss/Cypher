(function () {
  "use strict";

  const masterSection = document.getElementById("pg-master");
  const masterToggle = document.getElementById("pg-master-toggle");
  const masterLabel = document.getElementById("pg-master-label");
  const masterHint = document.getElementById("pg-master-hint");
  const contentEl = document.getElementById("pg-content");
  const disabledMessageEl = document.getElementById("pg-disabled-message");

  const statusEl = document.getElementById("pg-status");
  const domainEl = document.getElementById("pg-domain");
  const labelEl = document.getElementById("pg-status-label");
  const descEl = document.getElementById("pg-status-desc");
  const indicatorsSection = document.getElementById("pg-indicators-section");
  const indicatorsList = document.getElementById("pg-indicators-list");
  const downloadsSection = document.getElementById("pg-downloads-section");
  const downloadsList = document.getElementById("pg-downloads-list");
  const siteToggle = document.getElementById("pg-site-toggle");
  const toggleLabel = document.getElementById("pg-toggle-label");
  const openOptionsBtn = document.getElementById("pg-open-options");

  const LABELS = {
    nenhum: "Sem indícios relevantes",
    baixo: "Risco baixo",
    medio: "Risco médio",
    alto: "Risco alto", desconhecido: "Análise indisponível",
  };
  const DESCRIPTIONS = {
    nenhum: "Nenhum indício relevante foi identificado. Isso não garante que o site seja seguro.",
    baixo: "Indícios insuficientes para um alerta. Isso não garante segurança.",
    medio: "Foram encontrados sinais que merecem atenção. Verifique o endereço e os detalhes.",
    alto: "Fortes indícios de phishing. Evite inserir senhas ou dados pessoais.",
  };

  // Controle mestre — liga/desliga toda a proteção, para que uma pessoa sem
  // familiaridade com tecnologia consiga fazer isso sem sair do popup.
  function applyMasterState(enabled) {
    masterToggle.checked = enabled;
    masterSection.classList.toggle("pg-off", !enabled);
    masterLabel.textContent = enabled ? "Proteção ativada" : "Proteção desativada";
    masterHint.textContent = enabled
      ? "O Cypher está de olho nas páginas que você visita."
      : "A verificação de sites está pausada.";
    contentEl.hidden = !enabled;
    disabledMessageEl.hidden = enabled;
  }

  function setStatus(level, domain, indicators) {
    statusEl.className = `pg-status pg-level-${level}`;
    domainEl.textContent = domain || "—";
    labelEl.textContent = LABELS[level] || "Sem dados";
    descEl.textContent = DESCRIPTIONS[level] || "";

    if (indicators && indicators.length > 0) {
      indicatorsSection.hidden = false;
      indicatorsList.innerHTML = "";
      indicators.forEach((ind) => {
        const li = document.createElement("li");
        li.textContent = ind.reason;
        indicatorsList.appendChild(li);
      });
    } else {
      indicatorsSection.hidden = true;
    }
  }

  function registrableDomainFromUrl(urlStr) {
    try {
      const u = new URL(urlStr);
      return window.Cypher.getRegistrableDomain(u.hostname);
    } catch (e) {
      return null;
    }
  }

  function renderDownloads(downloads) {
    if (!downloads || downloads.length === 0) {
      downloadsSection.hidden = true;
      return;
    }
    downloadsSection.hidden = false;
    downloadsList.innerHTML = "";

    downloads.forEach((dl) => {
      const item = document.createElement("div");
      item.className = "pg-download-item";

      const name = document.createElement("p");
      name.className = "pg-download-name";
      name.textContent = dl.filename;

      const reason = document.createElement("p");
      reason.className = "pg-download-reason";
      reason.textContent = dl.reasons.join(" ");

      const actions = document.createElement("div");
      actions.className = "pg-download-actions";

      const allowBtn = document.createElement("button");
      allowBtn.className = "pg-allow";
      allowBtn.type = "button";
      allowBtn.textContent = "Permitir";

      const blockBtn = document.createElement("button");
      blockBtn.className = "pg-block-btn";
      blockBtn.type = "button";
      blockBtn.textContent = "Bloquear";

      allowBtn.addEventListener("click", () => {
        chrome.runtime.sendMessage({ type: "PG_RESOLVE_DOWNLOAD", payload: { id: dl.id, allow: true } }, (result) => {
          if(chrome.runtime.lastError || !result?.ok){reason.textContent="Não foi possível concluir a ação. Tente novamente.";return;}
          item.remove();
          if (!downloadsList.children.length) downloadsSection.hidden = true;
        });
      });
      blockBtn.addEventListener("click", () => {
        chrome.runtime.sendMessage({ type: "PG_RESOLVE_DOWNLOAD", payload: { id: dl.id, allow: false } }, (result) => {
          if(chrome.runtime.lastError || !result?.ok){reason.textContent="Não foi possível concluir a ação. Tente novamente.";return;}
          item.remove();
          if (!downloadsList.children.length) downloadsSection.hidden = true;
        });
      });

      actions.appendChild(allowBtn);
      actions.appendChild(blockBtn);
      item.appendChild(name);
      item.appendChild(reason);
      item.appendChild(actions);
      downloadsList.appendChild(item);
    });
  }

  chrome.runtime.sendMessage({ type: "PG_GET_PENDING_DOWNLOADS" }, (response) => {
    if (chrome.runtime.lastError || !response) return;
    renderDownloads(response.downloads);
  });

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    const isSupportedPage = !!(tab && tab.url && /^https?:/.test(tab.url));
    let domain = isSupportedPage ? registrableDomainFromUrl(tab.url) : null;

    if (!isSupportedPage) {
      setStatus("desconhecido", "Página não suportada", []);
      descEl.textContent = "A extensão analisa somente páginas HTTP e HTTPS.";
      siteToggle.disabled = true;
      toggleLabel.textContent = "Análise não disponível nesta página";
    }

    chrome.runtime.sendMessage(
      {
        type: "PG_GET_TAB_STATUS",
        payload: {
          tabId: tab ? tab.id : null,
          url: isSupportedPage ? tab.url : null,
        },
      },
      (response) => {
        if (chrome.runtime.lastError || !response?.config) {
          masterToggle.disabled = true;
          if (isSupportedPage) {
            setStatus("desconhecido", domain, []);
            descEl.textContent = "Análise indisponível. Recarregue a página.";
          }
          return;
        }

        const { cached, config } = response;
        applyMasterState(config.enabled);
        if (!isSupportedPage) return;

        if (cached) {
          setStatus(cached.level, cached.domain, cached.indicators);
          if (cached.reputationStatus === "demo") {
            descEl.textContent +=
              " Correspondência na lista local de demonstração; não é uma consulta externa.";
          } else if (cached.reputationStatus === "pending") {
            descEl.textContent += " Reputação ainda pendente; resultado local provisório.";
          } else if (
            cached.reputationStatus !== "checked" &&
            cached.feedStatus !== "checked"
          ) {
            descEl.textContent +=
              " Reputação externa não consultada ou indisponível; resultado local.";
          } else if (
            cached.feedStatus === "checked" &&
            cached.reputationStatus !== "checked"
          ) {
            descEl.textContent +=
              " Base OpenPhish consultada; a ausência de registro não garante segurança.";
          }
        } else {
          setStatus("desconhecido", domain, []);
          descEl.textContent = "Recarregue a página para que a extensão a analise.";
        }

      // O domínio registrável calculado pela extensão (Public Suffix List)
      // é o mesmo usado pelo background para a lista de sites desativados.
      if (cached && cached.domain) domain = cached.domain;
      const isDisabledHere = config.disabledSites.includes(domain);
      if (isDisabledHere) {
        setStatus("desconhecido", domain, []);
        descEl.textContent = "Análise desativada para este site.";
      }
      siteToggle.disabled = false;
      siteToggle.checked = !isDisabledHere;
      toggleLabel.textContent = isDisabledHere ? `Desativado para ${domain}` : "Analisar este site";

      siteToggle.addEventListener("change", () => {
        chrome.runtime.sendMessage(
          { type: "PG_TOGGLE_SITE", payload: { domain, disabled: !siteToggle.checked } },
          (result) => {
            if (chrome.runtime.lastError || !result?.ok) {
              siteToggle.checked = !siteToggle.checked;
              toggleLabel.textContent = "Não foi possível salvar a exceção";
              return;
            }
            toggleLabel.textContent = siteToggle.checked ? "Analisar este site" : `Desativado para ${domain}`;
            setStatus("desconhecido", domain, []);
            descEl.textContent = siteToggle.checked
              ? "Reanalisando. Reabra o popup para atualizar."
              : "Análise desativada para este site.";
          }
        );
      });
      }
    );
  });

  masterToggle.addEventListener("change", () => {
    const enabled = masterToggle.checked;
    masterToggle.disabled = true;
    chrome.runtime.sendMessage(
      { type: "PG_SET_ENABLED", payload: { enabled } },
      (result) => {
        masterToggle.disabled = false;
        if (chrome.runtime.lastError || !result?.ok) {
          applyMasterState(!enabled);
          masterHint.textContent = "Não foi possível alterar a proteção.";
          return;
        }

        applyMasterState(enabled);
        if (enabled) {
          setStatus("desconhecido", domainEl.textContent, []);
          descEl.textContent = "Reanalisando. Reabra o popup para atualizar.";
        }
      }
    );
  });

  openOptionsBtn.addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });
})();
