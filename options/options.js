(function () {
  "use strict";

  const blockDownloadsInput = document.getElementById("pg-block-downloads");
  const saveBtn = document.getElementById("pg-save");
  const saveFeedback = document.getElementById("pg-save-feedback");

  const disabledSitesList = document.getElementById("pg-disabled-sites");
  const noDisabledSites = document.getElementById("pg-no-disabled-sites");

  const historyBody = document.getElementById("pg-history-body");
  const noHistory = document.getElementById("pg-no-history");
  const clearHistoryBtn = document.getElementById("pg-clear-history");

  const CONFIG_KEY = "pg_config";
  const HISTORY_KEY = "pg_history";

  const DEFAULTS = {
    enabled: true,
    disabledSites: [],
    blockAutomaticDownloads: true,
  };

  function loadConfig() {
    chrome.storage.local.get([CONFIG_KEY], (result) => {
      const config = { ...DEFAULTS, ...(result[CONFIG_KEY] || {}) };
      blockDownloadsInput.checked = config.blockAutomaticDownloads;
      renderDisabledSites(config.disabledSites || []);
    });
  }

  function renderDisabledSites(sites) {
    disabledSitesList.innerHTML = "";
    noDisabledSites.hidden = sites.length > 0;

    sites.forEach((domain) => {
      const li = document.createElement("li");
      li.className = "pg-chip";

      const span = document.createElement("span");
      span.textContent = domain;

      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "×";
      button.title = `Reativar análise em ${domain}`;
      button.addEventListener("click", () => {
        chrome.runtime.sendMessage(
          { type: "PG_TOGGLE_SITE", payload: { domain, disabled: false } },
          (response) => {
            if (chrome.runtime.lastError || !response?.ok) {
              saveFeedback.textContent = "Não foi possível remover a exceção.";
              return;
            }
            renderDisabledSites(response.disabledSites);
          }
        );
      });

      li.appendChild(span);
      li.appendChild(button);
      disabledSitesList.appendChild(li);
    });
  }

  function saveConfig() {
    chrome.runtime.sendMessage(
      {
        type: "PG_SAVE_OPTIONS",
        payload: {
          blockAutomaticDownloads: blockDownloadsInput.checked,
        },
      },
      (response) => {
        saveFeedback.textContent =
          chrome.runtime.lastError || !response?.ok
            ? "Não foi possível salvar."
            : "Configurações salvas.";
      }
    );
  }

  function formatTimestamp(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function renderHistory(history) {
    historyBody.innerHTML = "";
    noHistory.hidden = history.length > 0;

    history.forEach((entry) => {
      const row = document.createElement("tr");

      const when = document.createElement("td");
      when.textContent = formatTimestamp(entry.timestamp);

      const origin = document.createElement("td");
      origin.className = "pg-domain-cell";
      origin.textContent = entry.domain;

      const type = document.createElement("td");
      type.textContent = entry.entryType === "download" ? "Download" : "Página";

      const levelCell = document.createElement("td");
      const tag = document.createElement("span");
      tag.className = `pg-level-tag pg-${entry.level}`;
      tag.textContent = entry.level;
      levelCell.appendChild(tag);

      const score = document.createElement("td");
      score.textContent = entry.score;

      const falsePositive = document.createElement("td");
      falsePositive.textContent = entry.falsePositive ? "Sim" : "-";

      row.appendChild(when);
      row.appendChild(origin);
      row.appendChild(type);
      row.appendChild(levelCell);
      row.appendChild(score);
      row.appendChild(falsePositive);
      historyBody.appendChild(row);
    });
  }

  function loadHistory() {
    chrome.storage.local.get([HISTORY_KEY], (result) => {
      renderHistory(result[HISTORY_KEY] || []);
    });
  }

  saveBtn.addEventListener("click", saveConfig);

  clearHistoryBtn.addEventListener("click", () => {
    if (!confirm("Limpar todo o histórico? Esta ação não pode ser desfeita.")) return;

    chrome.runtime.sendMessage({ type: "PG_CLEAR_HISTORY" }, (response) => {
      if (chrome.runtime.lastError || !response?.ok) {
        saveFeedback.textContent = "Não foi possível limpar o histórico.";
        return;
      }
      loadHistory();
    });
  });

  // Keep settings and history in sync when the service worker changes local storage.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[CONFIG_KEY]) loadConfig();
    if (changes[HISTORY_KEY]) loadHistory();
  });

  loadConfig();
  loadHistory();
})();
