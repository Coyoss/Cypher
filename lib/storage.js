/** Local preferences and redacted history. Errors propagate instead of reporting false success. */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});
  const CONFIG_KEY = "pg_config";
  const HISTORY_KEY = "pg_history";
  const MAX_HISTORY = 300;

  const defaults = {
    enabled: true,
    disabledSites: [],
    blockAutomaticDownloads: true,
    enableThreatFeed: PG.developerConfig.enableThreatFeed === true,
    enableSafeBrowsing: Boolean(PG.developerConfig.safeBrowsingApiKey),
  };

  // Queues prevent two overlapping writes from replacing one another's updates.
  let historyQueue = Promise.resolve();
  let configQueue = Promise.resolve();

  function redact(raw) {
    try {
      const url = new URL(raw);
      return /^https?:$/.test(url.protocol) ? `${url.origin}/` : "";
    } catch {
      return "";
    }
  }

  // A digest lets the extension correlate a page without persisting its full URL.
  async function fingerprint(raw, stripQuery = false) {
    const url = new URL(raw);
    url.username = "";
    url.password = "";
    url.hash = "";
    if (stripQuery) url.search = "";

    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(url.href)
    );
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("");
  }

  function normalize(raw = {}) {
    const config = { ...defaults };
    for (const key of ["enabled"]) {
      if (typeof raw[key] === "boolean") config[key] = raw[key];
    }

    config.disabledSites = Array.isArray(raw.disabledSites)
      ? [
          ...new Set(
            raw.disabledSites
              .filter((value) => typeof value === "string" && value.length <= 253)
              .map((value) => PG.normalizeHostname(value))
              .filter(Boolean)
          ),
        ].slice(0, 500)
      : [];

    return config;
  }

  async function getConfig() {
    const saved = await chrome.storage.local.get(CONFIG_KEY);
    return {
      ...normalize(saved[CONFIG_KEY] || {}),
      safeBrowsingApiKey: PG.developerConfig.safeBrowsingApiKey || "",
    };
  }

  function setConfig(partial) {
    const task = configQueue.then(async () => {
      const current = await getConfig();
      const updated = normalize({ ...current, ...partial });
      await chrome.storage.local.set({ [CONFIG_KEY]: updated });
      return updated;
    });

    configQueue = task.catch(() => {});
    return task;
  }

  async function getHistory() {
    const saved = await chrome.storage.local.get(HISTORY_KEY);
    return Array.isArray(saved[HISTORY_KEY]) ? saved[HISTORY_KEY] : [];
  }

  function mutateHistory(transform) {
    const task = historyQueue.then(async () => {
      const history = await getHistory();
      const result = await transform(history);
      await chrome.storage.local.set({ [HISTORY_KEY]: result.history });
      return result.value;
    });

    historyQueue = task.catch(() => {});
    return task;
  }

  function addHistoryEntry(entry) {
    return mutateHistory(async (history) => {
      const pageKey = await fingerprint(entry.url, true).catch(() => null);
      const latest = history[0];

      // Avoid duplicate page records when repeated DOM checks return the same verdict.
      if (
        entry.entryType === "page" &&
        pageKey &&
        latest?.pageKey === pageKey &&
        latest.level === entry.level &&
        Date.now() - latest.timestamp < 60000
      ) {
        return { history, value: latest };
      }

      const value = {
        ...entry,
        pageKey,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        url: redact(entry.url),
      };
      return { history: [value, ...history].slice(0, MAX_HISTORY), value };
    });
  }

  function markFalsePositiveByUrl(url) {
    return mutateHistory(async (history) => {
      const pageKey = await fingerprint(url, true).catch(() => null);
      const matching = history.filter(
        (item) => pageKey && item.pageKey === pageKey && item.entryType !== "download"
      );
      const updated = history.map((item) =>
        matching.includes(item) ? { ...item, falsePositive: true } : item
      );
      return { history: updated, value: matching.length };
    });
  }

  function clearHistory() {
    return mutateHistory(() => ({ history: [], value: undefined }));
  }

  async function migrate() {
    const saved = await chrome.storage.local.get([CONFIG_KEY, HISTORY_KEY]);
    if (saved[CONFIG_KEY]) await setConfig({});
    await chrome.storage.local.remove("pg_api_key");

    if (Array.isArray(saved[HISTORY_KEY])) {
      await mutateHistory(async (history) => ({
        history: await Promise.all(
          history.map(async (item) => ({
            ...item,
            pageKey: item.pageKey || (await fingerprint(item.url, true).catch(() => null)),
            url: redact(item.url),
          }))
        ),
        value: undefined,
      }));
    }
  }

  PG.storage = {
    migrate,
    redact,
    fingerprint,
    getConfig,
    setConfig,
    getHistory,
    addHistoryEntry,
    markFalsePositiveByUrl,
    clearHistory,
  };
})(typeof self !== "undefined" ? self : this);
