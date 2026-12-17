/**
 * lib/download-guard.js
 * Extensão do "Motor de Heurísticas" para o domínio de downloads: a
 * verificação de confiabilidade de um site deixa de se basear apenas na
 * URL e passa a considerar também o comportamento de download —
 * arquivos baixados automaticamente, sem clique do usuário, e tipos de
 * arquivo tipicamente usados para distribuir malware via engenharia
 * social (ex.: anexos "boleto.exe", falsos atualizadores, etc.).
 */
(function (global) {
  "use strict";

  const PG = (global.Cypher = global.Cypher || {});

  const RISKY_EXTENSIONS = [
    "exe", "msi", "scr", "bat", "cmd", "com", "pif", "vbs", "vbe", "js",
    "jse", "ws", "wsf", "wsc", "wsh", "ps1", "ps1xml", "psc1", "msh",
    "msh1", "msh2", "mshxml", "msh1xml", "msh2xml", "reg", "hta", "cpl",
    "jar", "apk", "dmg", "pkg", "lnk", "dll", "iso",
  ];

  function extractExtension(filenameOrUrl) {
    if (!filenameOrUrl) return "";
    const clean = filenameOrUrl.split(/[?#]/)[0];
    const match = clean.match(/\.([a-z0-9]+)$/i);
    return match ? match[1].toLowerCase() : "";
  }

  function isRiskyExtension(filenameOrUrl) {
    return RISKY_EXTENSIONS.includes(extractExtension(filenameOrUrl));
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

  function matchesDownloadIntent(gesture, download) {
    const target = normalizeGestureUrl(download.url);
    const direct = !!target && !!gesture.downloadUrl && normalizeGestureUrl(gesture.downloadUrl) === target;
    const referrer = !!gesture.pageUrl && !!download.referrer && sameReferrerPage(gesture.pageUrl, download.referrer);
    return !!(direct || (referrer && gesture.kind === "download-control"));
  }
  PG.matchesDownloadIntent = matchesDownloadIntent;
  PG.RISKY_EXTENSIONS = RISKY_EXTENSIONS;
  PG.extractExtension = extractExtension;
  PG.isRiskyExtension = isRiskyExtension;
})(typeof self !== "undefined" ? self : this);
