(function () {
  "use strict";

  const PG = window.Cypher;
  if (PG.pageAnalysisStarted) return;
  PG.pageAnalysisStarted = true;

  let version = 0;
  let timer;
  let lastSignature = "";
  let lastScan = 0;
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
          (done) => send({ type: "PG_FALSE_POSITIVE", payload: { url } }, done),
          current.totalScore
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

    lastScan = Date.now();
    const contentIndicators =
      document.readyState === "loading" ? [] : PG.collectContentIndicators();
    const signature = JSON.stringify([url, contentIndicators]);
    if (!force && signature === lastSignature) return;

    lastSignature = signature;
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
            current.reputationStatus === "checked"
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
    }, Math.max(250, 1000 - (Date.now() - lastScan)));
  }

  // Observe only mutations that can alter structural evidence. Never observe value attributes.
  const relevant = 'form,input,textarea,button,a[href],iframe,meta[http-equiv],base,title,style,link[rel="stylesheet"],[role="button"]';
  function relevantNode(node) {
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || el.closest('#cypher-alert-banner,[contenteditable]:not([contenteditable="false"]),[role="textbox"]')) return false;
    return !!(el.matches(relevant) || el.closest(relevant) || el.querySelector(relevant));
  }
  new MutationObserver((mutations) => {
    // On very busy pages, coalesce into one bounded scan per second.
    if (mutations.length > 200) { schedule(); return; }
    for (const mutation of mutations) {
      const el = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
      if (el?.closest('#cypher-alert-banner,[contenteditable]:not([contenteditable="false"]),[role="textbox"]')) continue;
      if (mutation.type !== 'attributes' && el?.closest('textarea')) continue;
      if (mutation.type === 'attributes') {
        if (relevantNode(mutation.target)) { schedule(); return; }
      } else if (mutation.type === 'childList') {
        if (el?.closest(relevant) || [...mutation.addedNodes, ...mutation.removedNodes].some(relevantNode)) { schedule(); return; }
        if (document.querySelector('input[type="password"],input[autocomplete],input[name],textarea[name]')) { schedule(); return; }
      } else if (mutation.type === 'characterData' && (el?.closest('a,form,title') || document.querySelector('input[type="password"],input[autocomplete],input[name],textarea[name]'))) {
        schedule(); return;
      }
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['action','type','src','content','autocomplete','formaction','formmethod','method','href','name','id','form','aria-label','placeholder','hidden','aria-hidden','style','class','disabled','http-equiv','role','contenteditable','rel','media','width','height'],
    characterData: true,
  });

  addEventListener("resize", schedule, {passive:true});
  document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(); });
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
    if (event.type === "auxclick" && event.button !== 1) return;
    const node = anchor || control;
    const label = [PG.safeStructuralText(node, 300), node.getAttribute("aria-label"), node.getAttribute("title"), (node.matches('input[type="button"],input[type="submit"]') ? node.getAttribute("value") : "")].filter(Boolean).join(" ").slice(0, 500);
    const explicit = anchor?.hasAttribute("download") || /\b(download|baixar|baixe|descarregar|exportar|export|salvar arquivo)\b/i.test(label);
    if (!anchor && !explicit) return;

    send({
      type: "PG_USER_GESTURE",
      payload: {
        pageUrl: location.href,
        url: anchor?.href || null,
        kind: explicit ? "download-control" : "link",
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
      if (current?.url === location.href && current?.level === "alto" &&
          (current.indicators.some(i => i.id === "reputation-match") || PG.formHasSensitive(event.target))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        rendered = "";
        PG.showAlertBanner(
          "alto",
          current.indicators,
          () => {},
          (done) =>
            send({ type: "PG_FALSE_POSITIVE", payload: { url: location.href } }, done),
          current.totalScore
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
