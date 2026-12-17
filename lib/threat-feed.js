/** OpenPhish: consulta local por URL exata, sem transmitir histórico. */
(function (global) {
  "use strict";
  const PG = global.Cypher = global.Cypher || {};
  const KEY = "pg_threat_feed";
  const MAX_BYTES = 2_000_000, MAX_URLS = 20_000;
  const REFRESH = 12 * 3600000, EXPIRY = 24 * 3600000;
  let snapshot = null, pending = null, retryAfter = 0;
  function normalize(raw) {
    if (typeof raw !== "string" || raw.length > 4096) return null;
    try {
      const url = new URL(raw.trim());
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
      url.hash = "";
      return url.href;
    } catch { return null; }
  }
  function parse(text) {
    const urls = new Set();
    for (const line of text.split(/\r?\n/)) {
      const url = normalize(line);
      if (url) urls.add(url);
      if (urls.size >= MAX_URLS) break;
    }
    return urls;
  }
  async function fetchFeed() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch("https://openphish.com/feed.txt", {signal: controller.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error"});
      if (!response.ok || !response.body) throw new Error("Feed unavailable");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let size = 0, text = "";
      try {
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Feed too large"); }
          text += decoder.decode(value, {stream:true});
        }
        text += decoder.decode();
      } finally { reader.releaseLock(); }
      const urls = parse(text);
      if (!urls.size) throw new Error("Empty feed");
      snapshot = {at:Date.now(), urls};
      await chrome.storage.local.set({[KEY]:{at:snapshot.at, urls:[...urls]}});
    } finally { clearTimeout(timeout); }
  }
  async function load() {
    if (!snapshot) {
      const saved = (await chrome.storage.local.get(KEY))[KEY];
      if (saved && Number.isFinite(saved.at) && saved.at <= Date.now() && Array.isArray(saved.urls)) {
        snapshot = {at:saved.at, urls:new Set(saved.urls.slice(0,MAX_URLS).map(normalize).filter(Boolean))};
      }
    }
    if ((!snapshot || Date.now()-snapshot.at >= REFRESH) && Date.now() >= retryAfter) {
      try { await fetchFeed(); } catch { retryAfter = Date.now()+5*60000; }
    }
    return snapshot;
  }
  async function checkThreatFeed(raw, enabled) {
    if (!enabled) return {isMalicious:false,status:"disabled",source:"openphish"};
    try {
      if (!pending) pending = load().finally(() => { pending = null; });
      const feed = await pending;
      if (!feed || !feed.urls.size) return {isMalicious:false,status:"error",source:"openphish"};
      const fresh = Date.now()-feed.at < EXPIRY;
      return {isMalicious:fresh && feed.urls.has(normalize(raw)),status:fresh?"checked":"stale",source:"openphish"};
    } catch { return {isMalicious:false,status:"error",source:"openphish"}; }
  }
  async function checkCombinedReputation(raw, host, config) {
    const [google, feed] = await Promise.all([
      config.enableSafeBrowsing ? PG.checkReputation(raw, host, config.safeBrowsingApiKey) : Promise.resolve({isMalicious:false,status:"disabled",source:"unavailable"}),
      checkThreatFeed(raw, config.enableThreatFeed)
    ]);
    const primary = google.isMalicious ? google : feed.isMalicious ? feed : google.status === "checked" ? google : feed.status === "checked" ? feed : google.status !== "disabled" ? google : feed;
    return {...primary, feedStatus:feed.status, googleStatus:google.status};
  }
  PG.checkThreatFeed = checkThreatFeed;
  PG.checkCombinedReputation = checkCombinedReputation;
})(typeof self !== "undefined" ? self : this);
