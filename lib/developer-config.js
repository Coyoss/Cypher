/** Integrações opcionais, configuradas somente pelo desenvolvedor.
 * O OpenPhish baixa o feed público para consultas locais.
 * Safe Browsing fica sem chave por privacidade; nunca distribua uma chave privada.
 * Se habilitar Safe Browsing, informe o usuário de que a URL será transmitida ao Google.
 */
self.Cypher = self.Cypher || {};
self.Cypher.developerConfig = Object.freeze({
  safeBrowsingApiKey: "",
  enableThreatFeed: true,
});
