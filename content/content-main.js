(function () {
  "use strict";

  const PG = window.Cypher;
  if (PG.pageAnalysisStarted) return;
  PG.pageAnalysisStarted = true;

  let version = 0;
  let timer;
  let lastSignature = "";
  let lastAnalysis = 0;
  let current = null;
  let dismissed = "";
  let rendered = "";

  function send(message, callback = () => {}) {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        callback(chrome.runtime.lastError ? undefined : response);
      });
    } catch {
      callback(undefined);
    }
  }

  function renderCurrent() {
    if (!current || current.url !== location.href) return;

    const { url, level, indicators } = current;
    const key = JSON.stringify([url, level, indicators.map((item) => item.id).sort()]);

    if (["medio", "alto"].includes(level)) {
      if (key !== dismissed && key !== rendered && document.readyState !== "loading") {
        PG.showAlertBanner(
          level,
          indicators,
          () => {
            dismissed = key;
            rendered = "";
            send({ type: "PG_ALERT_DISMISSED" });
          },
          (done) => send({ type: "PG_FALSE_POSITIVE", payload: { url } }, done)
        );
        rendered = key;
      }
    } else {
      rendered = "";
      PG.removeExistingBanner();
    }
  }

  function analyze(force = false) {
    const url = location.href;
    if (!/^https?:/.test(url)) return;

    const contentIndicators =
      document.readyState === "loading" ? [] : PG.collectContentIndicators();
    const signature = JSON.stringify([url, contentIndicators]);
    if (!force && signature === lastSignature) return;

    lastSignature = signature;
    lastAnalysis = Date.now();
    const request = ++version;

    if (current?.url !== url) {
      if (current) PG.removeExistingBanner();
      current = null;
      dismissed = rendered = "";
    }

    // A local result appears first; the service worker then enriches it with reputation data.
    function requestAnalysis(localOnly, retry = 0) {
      send(
        {
          type: "PG_ANALYZE_PAGE",
          payload: { url, contentIndicators, localOnly },
        },
        (response) => {
          if (request !== version || url !== location.href) return;

          if (!response || response.stale) {
            if (retry < 3) {
              setTimeout(() => {
                if (request === version && url === location.href) {
                  requestAnalysis(localOnly, retry + 1);
                }
              }, 250 * (retry + 1));
            } else {
              lastSignature = "";
            }
            return;
          }

          if (response.disabled) {
            current = null;
            dismissed = rendered = "";
            PG.removeExistingBanner();
            return;
          }
          if (response.error) {
            current = null;
            return;
          }

          // Keep a checked reputation result if a later local-only response arrives.
          if (
            localOnly &&
            current?.level === "alto" &&
            (current.reputationStatus === "checked" || current.feedStatus === "checked")
          ) {
            requestAnalysis(false);
            return;
          }

          current = { ...response, url };
          renderCurrent();
          if (localOnly) requestAnalysis(false);
        }
      );
    }

    requestAnalysis(true);
  }

  function schedule() {
    if (timer) return;

    timer = setTimeout(() => {
      timer = null;
      analyze();
    }, Math.max(250, 1000 - (Date.now() - lastAnalysis)));
  }

  // Watch for DOM changes that can add or modify forms, frames, and redirects.
  new MutationObserver((mutations) => {
    if (mutations.some((mutation) => !mutation.target.closest?.("#cypher-alert-banner"))) {
      schedule();
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["action", "type", "src", "content"],
  });

  addEventListener("popstate", () => analyze(true));
  addEventListener("hashchange", () => analyze(true));

  // Some single-page applications change the address without firing navigation events.
  let observedUrl = location.href;
  setInterval(() => {
    if (observedUrl !== location.href) {
      observedUrl = location.href;
      PG.removeExistingBanner();
      analyze(true);
    }
  }, 1000);

  if (chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, respond) => {
      if (message?.type === "PG_CONFIG_CHANGED") {
        respond({ ok: true });
        analyze(true);
      } else if (message?.type === "PG_ANALYSIS_PING") {
        respond({ ok: true });
      }
    });
  } else {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pg_config) analyze(true);
    });
  }

  // Record trusted link and button activations; downloads can be started by either one.
  function recordDownloadIntent(event) {
    if (!event.isTrusted) return;

    const target =
      event.target instanceof Element ? event.target : event.target?.parentElement;
    const anchor = target?.closest("a[href]");
    const control = target?.closest(
      'button, input[type="button"], input[type="submit"], [role="button"]'
    );
    if (!anchor && !control) return;

    send({
      type: "PG_USER_GESTURE",
      payload: {
        pageUrl: location.href,
        url: anchor?.href || null,
        kind: anchor ? "link" : "control",
      },
    });
  }

  document.addEventListener("click", recordDownloadIntent, {
    capture: true,
    passive: true,
  });
  document.addEventListener("auxclick", recordDownloadIntent, {
    capture: true,
    passive: true,
  });

  // Prevent submitting credentials when the current page has a high-risk verdict.
  document.addEventListener(
    "submit",
    (event) => {
      if (event.isTrusted) {
        send({
          type: "PG_USER_GESTURE",
          payload: { pageUrl: location.href, url: null, kind: "control" },
        });
      }

      if (current?.url === location.href && current?.level === "alto") {
        event.preventDefault();
        event.stopImmediatePropagation();
        rendered = "";
        PG.showAlertBanner(
          "alto",
          current.indicators,
          () => {},
          (done) =>
            send({ type: "PG_FALSE_POSITIVE", payload: { url: location.href } }, done)
        );
      }
    },
    { capture: true }
  );

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        renderCurrent();
        analyze();
      },
      { once: true }
    );
  }

  analyze(true);
})();
