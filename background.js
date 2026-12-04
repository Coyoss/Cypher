/**
 * background.js
 * Service worker (Manifest V3). Recebe os sinais capturados pelo Content
 * Script, consulta o Módulo de Reputação, aciona o Motor de Heurísticas
 * para calcular o score final e devolve o veredito para exibição pelo
 * Gerenciador de Alertas. Também mantém o Banco de Configurações
 * (histórico e preferências) e o badge do ícone da extensão.
 */

importScripts(
  "lib/levenshtein.js",
  "lib/known-domains.js",
  "lib/public-suffixes.js",
  "lib/url-analyzer.js",
  "lib/heuristics.js",
  "lib/reputation.js",
  "lib/developer-config.js",
  "lib/threat-feed.js",
  "lib/storage.js",
  "lib/download-guard.js"
);

const PG = self.Cypher;

// Tempo curto para relacionar um controle acionado com o download que ele inicia.
const GESTURE_WINDOW_MS = 4000;
const userGestureByTab = new Map(); // tabId -> ações recentes e confiáveis do usuário
const pendingDownloads = new Map(); // downloadId -> { filename, url, tabId, reasons, createdAt }

const BADGE_COLORS = {
  nenhum: "#0F6E56",
  baixo: "#0F6E56",
  medio: "#854F0B",
  alto: "#791F1F",
};

// Cache em memória do último resultado por aba, usado pelo popup.
// É reconstruído automaticamente a cada análise; se o service worker for
// suspenso, chrome.storage.session restaura os resultados e downloads pendentes.
const lastResultByTab = new Map();
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {});

// Restore session-only state after the MV3 service worker is suspended or restarted.
const ready = chrome.storage.session
  .get(["results", "pending"])
  .then((data) => {
    for (const [tabId, result] of data.results || []) {
      if (result.urlKey) lastResultByTab.set(tabId, result);
    }
    for (const [downloadId, download] of data.pending || []) {
      pendingDownloads.set(downloadId, {
        ...download,
        url: PG.storage.redact(download.url),
        filename: String(download.filename).split(/[\\/]/).pop(),
      });
    }
  })
  .catch(() => {});

// Serialize writes so overlapping event handlers cannot overwrite newer state.
let stateQueue = Promise.resolve();
function persistState() {
  const task = stateQueue.then(() =>
    chrome.storage.session.set({
      results: [...lastResultByTab],
      pending: [...pendingDownloads],
    })
  );
  stateQueue = task.catch(console.error);
  return task;
}

function normalizeGestureUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}

function sameReferrerPage(pageUrl, referrer) {
  try {
    // Cross-origin referrer policies may send only the origin instead of the full page URL.
    const page = new URL(pageUrl);
    const source = new URL(referrer);
    page.hash = "";
    source.hash = "";
    if (page.href === source.href) return true;
    return source.pathname === "/" && !source.search && page.origin === source.origin;
  } catch {
    return false;
  }
}

function rememberUserGesture(tabId, gesture) {
  const now = Date.now();
  const recent = (userGestureByTab.get(tabId) || []).filter(
    (item) => now - item.time <= GESTURE_WINDOW_MS
  );

  recent.push({
    time: now,
    pageUrl: gesture.pageUrl,
    downloadUrl: gesture.url,
    kind: gesture.kind,
  });

  // Keep a short bounded list so repeated clicks and multi-file actions are handled.
  userGestureByTab.set(tabId, recent.slice(-8));
}

function findRecentUserGesture(download) {
  const now = Date.now();
  const downloadUrl = normalizeGestureUrl(download.url);
  const candidates = [];

  for (const [tabId, gestures] of userGestureByTab) {
    const recent = gestures.filter((gesture) => now - gesture.time <= GESTURE_WINDOW_MS);
    if (recent.length) userGestureByTab.set(tabId, recent);
    else userGestureByTab.delete(tabId);

    for (const gesture of recent) {
      const directLinkMatch =
        gesture.downloadUrl &&
        normalizeGestureUrl(gesture.downloadUrl) === downloadUrl;
      const referrerMatch =
        gesture.pageUrl &&
        download.referrer &&
        sameReferrerPage(gesture.pageUrl, download.referrer);

      if (directLinkMatch || referrerMatch) {
        candidates.push({ tabId, gesture });
      }
    }
  }

  candidates.sort((left, right) => right.gesture.time - left.gesture.time);
  return candidates[0] || null;
}

const generations=new Map();
const openingLookups = new Map();

function updateBadge(tabId, level) {
  const text = level === "nenhum" || level === "baixo" ? "" : "!";
  chrome.action.setBadgeText({ tabId, text }).catch(()=>{});
  chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLORS[level] || BADGE_COLORS.nenhum }).catch(()=>{});
}

async function handleAnalyzePage(payload, sender, sendResponse) {
  await ready;
  const {url}=payload;
  // The background owns authoritative weights and text; content-script payloads are never trusted.
  const contentWeights = {
    "external-credential-form": 25,
    "hidden-iframe": 15,
    "meta-refresh-redirect": 15,
    "insecure-credentials": 55,
    "credential-pressure": 30,
    "credential-brand-mismatch": 55,
  };
  const contentReasons = {
    "external-credential-form": "Um formulário de senha tem destino em outro domínio.",
    "hidden-iframe": "A página contém iframe oculto; isso também pode ocorrer em sites legítimos.",
    "meta-refresh-redirect": "A página redireciona automaticamente para outro domínio.",
    "insecure-credentials": "A página solicita credenciais sem HTTPS.",
    "credential-pressure": "Solicitação de credenciais associada a ameaça ou urgência.",
    "credential-brand-mismatch":
      "Formulário de acesso com marca no título em domínio não reconhecido como oficial.",
  };
  const seen=new Set();
  const contentIndicators = (Array.isArray(payload.contentIndicators)
    ? payload.contentIndicators
    : [])
    .slice(0, 50)
    .filter((item) => {
      if (
        !item ||
        !Object.hasOwn(contentWeights, item.id) ||
        seen.has(item.id) ||
        typeof item.reason !== "string"
      ) {
        return false;
      }
      seen.add(item.id);
      return true;
    })
    .map((item) => ({
      id: item.id,
      weight: contentWeights[item.id],
      reason: contentReasons[item.id],
    }));

  // Accept analysis only from the top frame and only for the sender's own origin.
  if (
    !sender.tab ||
    (sender.frameId != null && sender.frameId !== 0) ||
    typeof url !== "string" ||
    !/^https?:/.test(url) ||
    new URL(url).origin !== new URL(sender.url).origin
  ) {
    throw new Error("Invalid origin");
  }
  const lexical=PG.analyzeUrl(url);
  const {score:lexicalScore,indicators:lexicalIndicators,meta}=lexical;
  const generation=(generations.get(sender.tab.id)||0)+1;generations.set(sender.tab.id,generation);
  const config = await PG.storage.getConfig();
  const tabId = sender.tab.id;
  if (generations.get(tabId) !== generation) {
    sendResponse({ stale: true });
    return;
  }

  if (!config.enabled) {
    openingLookups.delete(tabId);
    lastResultByTab.delete(sender.tab.id); updateBadge(sender.tab.id,"nenhum"); await persistState().catch(()=>{});
    sendResponse({ disabled: true });
    return;
  }

  const registrableDomain = meta && meta.registrableDomain;
  if (registrableDomain && config.disabledSites.includes(registrableDomain)) {
    openingLookups.delete(tabId);
    lastResultByTab.delete(sender.tab.id); updateBadge(sender.tab.id,"nenhum"); await persistState().catch(()=>{});
    sendResponse({ disabled: true });
    return;
  }

  const hostname = meta ? meta.hostname : new URL(url).hostname;
  const previousLookup = openingLookups.get(tabId);
  const lookup = previousLookup?.url === url
    ? previousLookup.result
    : Promise.all([PG.checkReputation(url, hostname, config.safeBrowsingApiKey), PG.checkThreatFeed(url)])
      .catch(() => [
        { isMalicious: false, source: 'unavailable', status: 'error' },
        { isMalicious: false, status: 'error' }
      ]);
  // Start reputation while computing the local verdict, then reuse it in the final phase.
  if (payload.localOnly) openingLookups.set(tabId, { url, result: lookup });
  else openingLookups.delete(tabId);
  const [remote,feed]=payload.localOnly
    ? [{isMalicious:false,source:'local',status:'pending'},{isMalicious:false,status:'pending'}]
    : await lookup;
  const reputation={...(feed.isMalicious?feed:remote),feedStatus:feed.status};

  if(generations.get(sender.tab.id)!==generation){sendResponse({stale:true});return;}
  const current=await PG.storage.getConfig();
  if(generations.get(sender.tab.id)!==generation){sendResponse({stale:true});return;}
  if(!current.enabled || current.disabledSites.includes(registrableDomain)){sendResponse({disabled:true});return;}
  const { totalScore, level, indicators } = PG.computeRisk({
    lexicalScore,
    lexicalIndicators,
    contentIndicators,
    reputationMatch: reputation.isMalicious,
  });

  const urlKey=await PG.storage.fingerprint(url);
  if(generations.get(sender.tab.id)!==generation){sendResponse({stale:true});return;}
  if (sender.tab && sender.tab.id != null) {
    updateBadge(sender.tab.id, level);
    lastResultByTab.set(sender.tab.id, {
      url: PG.storage.redact(url), urlKey,
      domain: registrableDomain || hostname,
      level,
      totalScore,
      indicators,
      reputationSource: reputation.source, reputationStatus: reputation.status, feedStatus: reputation.feedStatus,
      timestamp: Date.now(),
    });
  }

  await persistState().catch(console.error);
  if (level === "alto" && reputation.isMalicious) {
    chrome.notifications
      .create(`cypher-risk-${sender.tab.id}`, {
        type: "basic",
        iconUrl: "icons/icon128-danger.png",
        title: "Cypher: ameaça identificada",
        message:
          "Uma base de reputação identificou risco nesta página. Evite fornecer dados.",
      })
      .catch(console.error);
  }
  if (!payload.localOnly && (level === "medio" || level === "alto")) {
    await PG.storage.addHistoryEntry({
      entryType: "page",
      url,
      domain: registrableDomain || hostname,
      score: totalScore,
      level,
      indicators: indicators.map((i) => ({ id: i.id, reason: i.reason, weight: i.weight })),
      reputationSource: reputation.source, reputationStatus: reputation.status,
      timestamp: Date.now(),
      falsePositive: false,
    }).catch(console.error);
  }

  sendResponse({ level, totalScore, indicators, reputationSource: reputation.source, reputationStatus: reputation.status, feedStatus: reputation.feedStatus });
}

// ---------------------------------------------------------------------
// Bloqueio de downloads automáticos (não solicitados pelo usuário)
// ---------------------------------------------------------------------
// Complementa a análise de URL: a confiabilidade de um site passa a
// considerar também seu comportamento — um site que dispara downloads
// sem ação do usuário é, por si, um forte indicador de risco, mesmo que
// sua URL não apresente nenhuma característica suspeita isoladamente.

function notificationIdFor(downloadId) {
  return `pg-download-${downloadId}`;
}

async function handleDownloadCreated(item) {
  const config = await PG.storage.getConfig();
  await ready;
  if (!config.enabled || !config.blockAutomaticDownloads) return;

  const filename = item.filename ? item.filename.split(/[\\/]/).pop() : "arquivo";

  if (item.byExtensionId === chrome.runtime.id) return;

  // Chrome's DownloadItem has no user-gesture flag; correlate a recent trusted
  // activation with its direct URL or referrer instead of comparing URL alone.
  const hasRecentGesture = !!findRecentUserGesture(item);

  // Intent is the sole blocking criterion: requested downloads continue regardless of file type or score.
  if (hasRecentGesture) return;

  const reasons = [
    "Não foi identificada uma ação direta do usuário imediatamente antes deste download.",
  ];

  try { await chrome.downloads.pause(item.id); } catch { console.warn('Download could not be paused',item.id);return; }

  pendingDownloads.set(item.id, {
    filename,
    url: PG.storage.redact(item.url),
    tabId: null,
    reasons,
    createdAt: Date.now(),
  });

  await persistState().catch(console.error);
  await PG.storage.addHistoryEntry({
    entryType: "download",
    url: item.url,
    domain: (() => {
      try { return new URL(item.url).hostname; } catch (e) { return "—"; }
    })(),
    score: reasons.length * 20,
    level: reasons.length > 1 ? "alto" : "medio",
    indicators: reasons.map((r) => ({ id: "download", reason: r, weight: 20 })),
    timestamp: Date.now(),
    falsePositive: false,
  }).catch(console.error);

  await chrome.notifications.create(notificationIdFor(item.id), {
    type: "basic",
    iconUrl: "icons/icon128-warning.png",
    title: "Cypher — download em espera",
    message: `"${filename}" foi pausado para sua confirmação.\n${reasons[0] || ""}`,
    buttons: [{ title: "Permitir" }, { title: "Bloquear" }],
    priority: 2,
  }).catch(console.error);
}

const resolvingDownloads=new Set();
async function resolveDownload(downloadId, allow) {
  if(!Number.isInteger(downloadId) || downloadId<0 || typeof allow!=='boolean')throw new Error('Invalid download decision');
  await ready;
  if(!pendingDownloads.has(downloadId))throw new Error("Unknown download");
  if(resolvingDownloads.has(downloadId))throw new Error('Download decision already in progress');
  resolvingDownloads.add(downloadId);
  const pending = pendingDownloads.get(downloadId);
  try {
    if(allow) await chrome.downloads.resume(downloadId);
    else await chrome.downloads.cancel(downloadId);
  } finally { resolvingDownloads.delete(downloadId); }
  pendingDownloads.delete(downloadId);
  await persistState().catch(console.error);
  chrome.notifications.clear(notificationIdFor(downloadId));

  return pending;
}

chrome.downloads.onCreated.addListener((item) => {
  handleDownloadCreated(item).catch(console.error);
});

chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  const match = notificationId.match(/^pg-download-(\d+)$/);
  if (!match) return;
  const downloadId = Number(match[1]);
  resolveDownload(downloadId, buttonIndex === 0).catch(console.error);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;
  if(message.payload==null)message={...message,payload:{}};
    if (
      sender.tab &&
      !sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`) &&
      !["PG_ANALYZE_PAGE", "PG_USER_GESTURE", "PG_ALERT_DISMISSED", "PG_FALSE_POSITIVE"].includes(
        message.type
      )
    ) {
      return false;
    }

  switch (message.type) {
    case "PG_ANALYZE_PAGE":
      handleAnalyzePage(message.payload||{}, sender, sendResponse).catch(()=>sendResponse({error:"Analysis unavailable"}));
      return true; // resposta assíncrona

    case "PG_USER_GESTURE":
        try {
          const pageUrl = message.payload?.pageUrl;
          if (
            !sender.tab ||
            !Number.isInteger(sender.tab.id) ||
            typeof pageUrl !== "string" ||
            new URL(pageUrl).origin !== new URL(sender.url).origin
          ) {
            return false;
          }

          const linkUrl = message.payload.url;
          const kind = message.payload.kind;
          if (
            (kind !== "link" && kind !== "control") ||
            (linkUrl != null && typeof linkUrl !== "string")
          ) {
            return false;
          }

          rememberUserGesture(sender.tab.id, {
            pageUrl,
            url: linkUrl,
            kind,
          });
        } catch {
          return false;
        }
      return false;

    case "PG_GET_PENDING_DOWNLOADS": {
      ready.then(()=>sendResponse({downloads:[...pendingDownloads].map(([id,d])=>({id,...d}))}));
      return true;
    }

    case "PG_RESOLVE_DOWNLOAD": {
      resolveDownload(message.payload.id,message.payload.allow).then(()=>sendResponse({ok:true})).catch(()=>sendResponse({ok:false}));
      return true;
    }

    case "PG_ALERT_DISMISSED":
      // Reservado para telemetria local futura (ex.: tempo até dispensa).
      sendResponse({ ok: true });
      return false;

    case "PG_FALSE_POSITIVE":
      try {
        if (
          !sender.tab ||
          typeof message.payload.url !== "string" ||
          new URL(message.payload.url).origin !== new URL(sender.url).origin
        ) {
          throw new Error("Invalid origin");
        }
      } catch {
        sendResponse({ ok: false });
        return false;
      }
      PG.storage.markFalsePositiveByUrl(message.payload.url).then(count => sendResponse({ ok: count > 0 })).catch(()=>sendResponse({ok:false}));
      return true;

    case "PG_GET_TAB_STATUS": {
      const tabId = message.payload.tabId;
      ready.then(()=>PG.storage.getConfig()).then(async(config)=>{
        const {safeBrowsingApiKey,...publicConfig}=config;
        const cached=lastResultByTab.get(tabId)||null;
        const matches=message.payload.url ? cached?.urlKey===await PG.storage.fingerprint(message.payload.url).catch(()=>null) : true;
        sendResponse({cached:matches?cached:null,config:publicConfig});
      }).catch(()=>sendResponse({error:"Status unavailable"}));
      return true;
    }

    case "PG_SET_ENABLED": {
      PG.storage.setConfig({ enabled: !!message.payload.enabled }).then((updated) => {
        sendResponse({ ok: true, enabled: updated.enabled });
      }).catch(()=>sendResponse({ok:false}));
      return true;
    }

    case "PG_SAVE_OPTIONS": {
      PG.storage
        .setConfig({
          blockAutomaticDownloads: message.payload.blockAutomaticDownloads,
        })
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    case "PG_CLEAR_HISTORY": {
      PG.storage.clearHistory().then(()=>sendResponse({ok:true})).catch(()=>sendResponse({ok:false}));return true;
    }
    case "PG_TOGGLE_SITE": {
      const { domain, disabled } = message.payload;
      if(typeof domain!=="string" || !domain || typeof disabled!=="boolean" || domain.length>253){sendResponse({ok:false});return false;}
      PG.storage.getConfig().then((config) => {
        const set = new Set(config.disabledSites);
        if (disabled) set.add(domain);
        else set.delete(domain);
        return PG.storage.setConfig({ disabledSites: Array.from(set) }).then((updated) => {
          sendResponse({ ok: true, disabledSites: updated.disabledSites });
        });
      }).catch(()=>sendResponse({ok:false}));
      return true;
    }

    default:
      return false;
  }
});

// Scripts declarados no manifesto entram em novas navegações. Abas existentes
// podem precisar de injeção quando a extensão é instalada ou reativada.
const pageAttachments = new Map();
function ensurePageAnalysis(tab, messageType = 'PG_ANALYSIS_PING', inject = true) {
  if (!Number.isInteger(tab?.id) || !/^https?:\/\//.test(tab.url || '')) return;
  if (pageAttachments.has(tab.id)) {
    if (messageType === 'PG_ANALYSIS_PING') return pageAttachments.get(tab.id);
    return pageAttachments.get(tab.id).then(() => ensurePageAnalysis(tab, messageType, inject));
  }
  const task = (async () => {
    try {
      const response = await chrome.tabs.sendMessage(tab.id, {type: messageType}, {frameId: 0});
      if (response?.ok) return;
    } catch {
      // No content script is listening yet.
    }
    if (!inject || !chrome.scripting || !(await PG.storage.getConfig()).enabled) return;
    const files = chrome.runtime.getManifest().content_scripts[0].js;
    try {
      await chrome.scripting.executeScript({target: {tabId: tab.id, frameIds: [0]}, files});
    } catch {
      // The tab may have closed, navigated, or denied site access.
    }
  })().finally(() => pageAttachments.delete(tab.id));
  pageAttachments.set(tab.id, task);
  return task;
}

async function ensureOpenPages(messageType, inject) {
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(tabs.map(tab => ensurePageAnalysis(tab, messageType, inject)));
}

// Limpa o badge ao trocar de aba para evitar exibir o estado da aba anterior.
chrome.tabs.onActivated.addListener(({ tabId }) => {
  updateBadge(tabId,lastResultByTab.get(tabId)?.level||"nenhum");
  chrome.tabs.get?.(tabId).then(tab => ensurePageAnalysis(tab)).catch(() => {});
});

// Libera memória referente a abas fechadas.
chrome.tabs.onRemoved.addListener((tabId) => {
  userGestureByTab.delete(tabId);
  lastResultByTab.delete(tabId);
  openingLookups.delete(tabId);
  generations.delete(tabId);
  ready.then(persistState).catch(console.error);
});

chrome.tabs.onUpdated.addListener((tabId,change,tab)=>{
  if(change.status==='loading'){
    ready.then(() => {
      lastResultByTab.delete(tabId);
      openingLookups.delete(tabId);
      generations.set(tabId, (generations.get(tabId) || 0) + 1);
      updateBadge(tabId, "nenhum");
      return persistState();
    }).catch(console.error);
  }else if(change.status==='complete'){
    ready.then(()=>{
      if(!lastResultByTab.has(tabId) && !openingLookups.has(tabId)){
        return ensurePageAnalysis(tab,'PG_CONFIG_CHANGED');
      }
    }).catch(console.error);
  }
});
chrome.downloads.onChanged.addListener((delta) => {
  if (delta.state && ["complete", "interrupted"].includes(delta.state.current)) {
    ready
      .then(() => {
        pendingDownloads.delete(delta.id);
        return persistState();
      })
      .catch(console.error);
  }
});

// A downloaded reputation feed can stop known URLs before their page scripts run.
let refreshQueue = Promise.resolve();
function refreshRules() {
  refreshQueue = refreshQueue.then(() => PG.refreshNavigationRules()).catch(console.error);
  return refreshQueue;
}

if (chrome.alarms) {
  chrome.alarms.create("cypher-feed", { periodInMinutes: 60 });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "cypher-feed") refreshRules();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.pg_config) return;

    refreshRules();
    // Local storage is restricted to trusted extension contexts; explicitly notify content scripts.
    ensureOpenPages(
      "PG_CONFIG_CHANGED",
      changes.pg_config.newValue?.enabled !== false
    ).catch(() => {});

    if (changes.pg_config.newValue?.enabled === false) {
      openingLookups.clear();
      ready
        .then(() => {
          for (const tabId of lastResultByTab.keys()) updateBadge(tabId, "nenhum");
          lastResultByTab.clear();
          return persistState();
        })
        .catch(() => {});
    }
  });

  ready.then(refreshRules).catch(console.error);
}

chrome.runtime.onInstalled?.addListener(async () => {
  await PG.storage.migrate().catch(console.error);
  await ensureOpenPages().catch(console.error);
});
chrome.runtime.onStartup?.addListener(() => ensureOpenPages().catch(console.error));
