/**
 * lib/known-domains.js
 * Listas locais usadas pela extensão:
 *
 * 1) KNOWN_DOMAINS — domínios oficiais de marcas e serviços de alto valor
 *    (bancos, governo, e-commerce, e-mail, redes sociais, entregas e as
 *    marcas mais imitadas em campanhas de phishing). O Analisador de URLs
 *    usa essa lista para detectar typosquatting (distância de edição) e o
 *    uso do nome de uma marca em domínio que não pertence a ela.
 *
 * 2) GENERIC_BRAND_WORDS — nomes de marca que também são palavras comuns
 *    e, por isso, não são usados na detecção de imitação de marca.
 *
 * 3) FREE_HOSTING_SUFFIXES — plataformas de publicação gratuita, muito
 *    usadas para hospedar páginas de phishing descartáveis.
 *
 * 4) LOCAL_DEMO_BLOCKLIST — pequena lista local usada como fallback do
 *    Módulo de Reputação quando nenhuma chave da Google Safe Browsing API
 *    está configurada (RNF04 — funcionamento offline).
 */
(function (global) {
  "use strict";

  const KNOWN_DOMAINS = [
    // Bancos e instituições financeiras (BR)
    "bancodobrasil.com.br", "bb.com.br", "itau.com.br", "bradesco.com.br",
    "santander.com.br", "caixa.gov.br", "nubank.com.br", "inter.co",
    "picpay.com", "mercadopago.com.br", "sicredi.com.br", "sicoob.com.br",
    "c6bank.com.br", "bancopan.com.br", "serasa.com.br",
    // Governo
    "gov.br", "receita.fazenda.gov.br", "inss.gov.br",
    // E-commerce / pagamentos
    "amazon.fr", "amazon.com.au", "amazon.com.mx", "amazon.in", "ebay.co.uk", "shopee.co.id", "vinted.fr", "yahoo.co.jp",
    "amazon.com", "amazon.com.br", "mercadolivre.com.br", "paypal.com",
    "americanas.com.br", "magazineluiza.com.br", "shopee.com.br",
    "aliexpress.com", "olx.com.br", "ifood.com.br", "ebay.com", "walmart.com",
    "booking.com", "airbnb.com", "vinted.com",
    // E-mail / contas
    "gmail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com",
    "icloud.com", "office.com", "microsoftonline.com", "microsoft365.com",
    "cloud.microsoft", "sharepoint.com",
    // Redes sociais / mensageria
    "facebook.com", "instagram.com", "whatsapp.com", "twitter.com", "x.com",
    "linkedin.com", "tiktok.com", "telegram.org",
    // Streaming / tecnologia / jogos
    "netflix.com", "spotify.com", "google.com", "google.com.br",
    "youtube.com", "microsoft.com", "apple.com", "adobe.com", "dropbox.com",
    "docusign.com", "roblox.com", "steampowered.com", "steamcommunity.com",
    // Criptomoedas
    "coinbase.com", "binance.com", "metamask.io",
    // Bancos internacionais
    "chase.com", "wellsfargo.com", "bankofamerica.com",
    // Entregas
    "correios.com.br", "loggi.com", "dhl.com", "fedex.com", "ups.com", "usps.com",
  ];

  const GENERIC_BRAND_WORDS = ["inter", "live", "cloud", "office", "caixa", "booking"];

  const FREE_HOSTING_SUFFIXES = [
    "pages.dev", "workers.dev", "r2.dev", "vercel.app", "netlify.app",
    "github.io", "gitbook.io", "firebaseapp.com", "web.app", "replit.app",
    "repl.co", "glitch.me", "onrender.com", "herokuapp.com", "weebly.com",
    "wixsite.com", "webflow.io", "framer.app", "framer.website",
    "godaddysites.com", "square.site", "blogspot.com", "000webhostapp.com",
    "surge.sh", "azurewebsites.net", "web.core.windows.net", "ipfs.io",
    "dweb.link", "w3spaces.com", "glide.page", "carrd.co", "notion.site",
    "canva.site", "hostingersite.com", "sites.google.com",
  ];

  // Fallback local — NUNCA substitui uma base de reputação real em produção.
  const LOCAL_DEMO_BLOCKLIST = [
    "testsafebrowsing.appspot.com",
    "malware.testing.google.test",
    "phishing-test.example",
    "extensao-tcc-demo-phishing.example",
  ];

  global.Cypher = global.Cypher || {};
  global.Cypher.KNOWN_DOMAINS = KNOWN_DOMAINS;
  global.Cypher.GENERIC_BRAND_WORDS = GENERIC_BRAND_WORDS;
  global.Cypher.FREE_HOSTING_SUFFIXES = FREE_HOSTING_SUFFIXES;
  global.Cypher.LOCAL_DEMO_BLOCKLIST = LOCAL_DEMO_BLOCKLIST;
})(typeof self !== "undefined" ? self : this);
