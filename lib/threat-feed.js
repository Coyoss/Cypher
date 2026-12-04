/** Academic OpenPhish feed. Exact URL matching avoids blocking an entire shared host. */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});
  let loading;
  let nextLoad = 0;
  let current = { at: 0, urls: [] };

  function normalize(raw) {
    try {
      const url = new URL(raw);
      if (!/^https?:$/.test(url.protocol)) return null;
      url.hash = "";
      return url.href;
    } catch {
      return null;
    }
  }

  async function load() {
    const data = await chrome.storage.local.get("pg_threat_feed");
    const saved = data.pg_threat_feed;
    if (saved && Date.now() - saved.at < 12 * 3600000) return saved;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    try {
      const response = await fetch("https://openphish.com/feed.txt", {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Feed unavailable");

      const text = await response.text();
      if (text.length > 2000000) throw new Error("Feed too large");

      const urls = [
        ...new Set(text.split(/\r?\n/).map(normalize).filter(Boolean)),
      ].slice(0, 20000);
      if (!urls.length) throw new Error("Empty feed");

      const value = { at: Date.now(), urls };
      await chrome.storage.local.set({ pg_threat_feed: value });
      return value;
    } catch {
      // Keep the last known feed available if the network or response is unavailable.
      return saved || { at: 0, urls: [] };
    } finally {
      clearTimeout(timer);
    }
  }

  async function getFeed() {
    if (Date.now() <= nextLoad) return current;

    // Reuse an active load and briefly cache its result in memory.
    if (!loading) {
      loading = load()
        .then((value) => {
          current = value;
          nextLoad = Date.now() + 300000;
          return value;
        })
        .finally(() => {
          loading = null;
        });
    }

    return loading;
  }

  PG.checkThreatFeed = async function (url) {
    if (!PG.developerConfig?.enableAcademicFeed) {
      return { isMalicious: false, status: "disabled" };
    }

    const feed = await getFeed();
    const stale = Date.now() - feed.at > 24 * 3600000;
    return {
      isMalicious: !stale && feed.urls.includes(normalize(url)),
      source: "openphish",
      status: stale ? "stale" : "checked",
      updatedAt: feed.at,
    };
  };

  PG.refreshNavigationRules = async function () {
    if (!chrome.declarativeNetRequest) return;

    const config = await PG.storage.getConfig();
    let urls = [];

    if (config.enabled && PG.developerConfig?.enableAcademicFeed) {
      const feed = await getFeed();
      if (Date.now() - feed.at < 24 * 3600000) {
        urls = feed.urls.filter(
          (raw) =>
            !config.disabledSites.includes(
              PG.getRegistrableDomain(new URL(raw).hostname)
            )
        );
      }
    }

    const previous = await chrome.declarativeNetRequest.getDynamicRules();
    const rules = [];

    for (const url of urls.slice(0, 750)) {
      if (url.length > 1500) continue;

      // Escape each URL before building an anchored regex, so only that URL matches.
      const regex = `^${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
      const supported = await chrome.declarativeNetRequest.isRegexSupported({
        regex,
        isCaseSensitive: true,
      });
      if (!supported.isSupported) continue;

      rules.push({
        id: 10000 + rules.length,
        priority: 1,
        action: { type: "block" },
        condition: {
          regexFilter: regex,
          isUrlFilterCaseSensitive: true,
          resourceTypes: ["main_frame", "sub_frame"],
        },
      });
    }

    const latest = await PG.storage.getConfig();
    // Do not install rules from a stale configuration if preferences changed during the fetch.
    if (
      !latest.enabled ||
      JSON.stringify(latest.disabledSites) !== JSON.stringify(config.disabledSites)
    ) {
      rules.length = 0;
    }

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: previous
        .filter((rule) => rule.id >= 10000 && rule.id < 11000)
        .map((rule) => rule.id),
      addRules: rules,
    });

    return rules.length;
  };
})(self);
