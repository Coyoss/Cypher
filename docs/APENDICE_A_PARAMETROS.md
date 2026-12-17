# Parâmetros de detecção — Cypher 1.0.0

A pontuação é heurística, não uma probabilidade. Limiar fixo preservado: 0–9 nenhum; 10–14 baixo; 15–74 médio (banner); ≥75 alto (banner e interceptação de eventos submit em formulários sensíveis, conforme a lógica de proteção). A soma bruta pode ser limitada pelo motor.

| ID URL/reputação | Peso bruto | Condição |
| --- | ---: | --- |
| no-https | 15 | HTTP |
| ip-host | 20 | IP |
| long-url | 10 | origem e caminho >90 caracteres |
| many-subdomains | 10 | ≥3 subdomínios |
| special-chars | 10 | ≥3 caracteres especiais no host/caminho |
| many-hyphens | 10 | ≥3 hífens em rótulos não Punycode, host não conhecido |
| url-shortener | 20 | host/domínio registrável na lista local |
| free-hosting | 15 | sufixo de hospedagem gratuita, host não conhecido |
| brand-impersonation | 30 | marca em host não conhecido |
| typosquat | 35 | distância de edição; rótulo Punycode não comparado como ASCII |
| suspicious-keyword | 12 | termo de autenticação/pressão no host/caminho, host não conhecido |
| embedded-credentials | 45 | credenciais embutidas na URL |
| idn-domain | 10 | Punycode no host não conhecido |
| idn-mixed-scripts | 15 | combinação incomum de alfabetos, sem considerar TLD e subdomínios genéricos na mistura entre rótulos |
| idn-confusable-label | 5 | rótulo não ASCII com esqueleto ASCII, sem correspondência de marca |
| idn-confusable-brand | 35 | esqueleto de rótulo coincide com marca local, ou alternativa visual de U+04CF |
| reputation-match | 100 | correspondência positiva de reputação |

| ID DOM | Peso bruto | Condição |
| --- | ---: | --- |
| external-credential-form | 25 | formulário com campo sensível visível e destino externo declarado |
| external-form | 8 | destino externo sem campo sensível visível |
| hidden-iframe | 15 | iframe oculto ou pequeno (≤2×2) |
| external-iframe | 5 | iframe externo visível |
| meta-refresh-redirect | 15 | meta refresh declarando destino externo |
| insecure-credentials | 55 | campo sensível visível em HTTP ou formulário com destino HTTP |
| credential-pressure | 30 | campo sensível visível e texto de urgência/ameaça |
| credential-brand-mismatch | 55 | marca no título e campo sensível em host não reconhecido |
| link-destination-mismatch | 20 | endereço textual explícito não corresponde ao domínio registrável do destino |
| shortened-link | 5 | link para encurtador da lista local |
| link-pressure | 15 | urgência no texto de link externo/encurtado ou no contexto próximo de link divergente/encurtado |
| transparent-overlay | 15 | controle interativo ou iframe externo quase transparente (opacidade <0,15), posicionado, com área mínima 100×50 e interseção com viewport |
| sensitive-context | 10 | campo sensível visível e sinal de imitação/mistura de alfabetos da URL |

Os pesos de DOM são centralizados em `lib/heuristics.js` e validados pelo worker. Cada ID é contado uma vez. A política aplica o teto 14 para sinais contextuais sem corroboração e 74 quando há pares contextuais, a menos que evidência forte autorize pontuação superior. Uma imitação de marca sem apoio independente permanece limitada a 14. Para homógrafo IDN, não se atinge risco alto sem reputação, credenciais inseguras/embutidas, marca divergente em formulário ou combinação formulário sensível externo + pressão. Os testes verificam as regras em cenários sintéticos. Os pesos foram definidos por critérios de engenharia.

Exemplos em HTTPS, sem reputação: IDN normal 10 (baixo); homógrafo misto de marca isolado 14 (baixo); homógrafo misto + campo sensível 70 (médio); link divergente isolado 14 (baixo); link divergente + urgência 35 (médio); formulário sensível externo + sobreposição 40 (médio); título com marca divergente + formulário sensível externo 80 (alto). Consulte `lib/heuristics.js` para a lógica completa.
