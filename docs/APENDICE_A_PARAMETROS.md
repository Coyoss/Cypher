# Apêndice A — Parâmetros da detecção padronizada (proposta para o TCC)

Versão 1.0.0. Conferir e adaptar ao manuscrito final. Os pesos são escolhas heurísticas de engenharia herdadas da versão original; não são probabilidades, coeficientes treinados ou parâmetros estatisticamente validados. Esta revisão adicionou limites de evidência, sem otimização por tentativa e erro para atingir a meta de 98%. Os dados usados não são uma validação confirmatória independente.

| ID | Peso bruto | Condição |
|---|---:|---|
| no-https | 15 | URL HTTP |
| ip-host | 20 | Host IP |
| long-url | 10 | Origem + caminho acima de 90 caracteres |
| many-subdomains | 10 | Pelo menos 3 subdomínios |
| special-chars | 10 | Pelo menos 3 caracteres especiais no host + caminho |
| many-hyphens | 10 | Pelo menos 3 hífens em host desconhecido |
| url-shortener | 20 | Serviço de encurtamento listado |
| free-hosting | 15 | Plataforma de hospedagem listada, host não reconhecido |
| brand-impersonation | 30 | Marca conhecida usada como token em domínio não reconhecido |
| typosquat | 35 | Similaridade por Levenshtein (até 1 edição; até 2 para nomes com 8+ caracteres), mínimo 5 caracteres |
| suspicious-keyword | 12 | Termo de autenticação/urgência delimitado na origem ou caminho, domínio não reconhecido |
| embedded-credentials | 45 | URL com credenciais embutidas |
| idn-domain | 10 | Rótulo punycode em host não reconhecido |
| external-credential-form | 25 | Campo de senha com formulário direcionado a outro domínio registrável |
| hidden-iframe | 15 | Iframe invisível ou de dimensões muito pequenas |
| meta-refresh-redirect | 15 | Meta refresh para domínio registrável diferente |
| insecure-credentials | 55 | Solicitação de credenciais em HTTP |
| credential-pressure | 30 | Campo de senha ou OTP combinado com texto de urgência/ameaça previsto na regex |
| credential-brand-mismatch | 55 | Campo de senha/OTP e marca conhecida no título em domínio não reconhecido |
| reputation-match | 100 | Correspondência em reputação ou lista local de demonstração |

## Regra de decisão

1. Somar pesos dos indicadores efetivamente presentes. O worker valida IDs, deduplica indicadores de conteúdo, substitui pesos e razões pelo catálogo local. A análise lexical é refeita no worker.
2. Se não houver indicador forte (marca/typosquat, credenciais embutidas, credenciais sem HTTPS, pressão com credenciais, divergência de marca no formulário ou reputação), limitar a pontuação a 14. Exceção: hospedagem listada junto a excesso de hífens ou palavra-chave permite pontuação até 74.
3. Se a única evidência forte for similaridade de marca e os demais sinais forem apenas comprimento, subdomínios, caracteres especiais ou IDN, limitar a pontuação a 14.
4. Classificar a pontuação efetiva: 0–9 sem indícios relevantes, 10–14 baixo, 15–74 médio, >=75 alto. Banner a partir de médio; evento submit interceptado em alto. Uma correspondência de reputação não equivale à comprovação por análise forense.

Justificativa: sinais de infraestrutura e apresentação são inespecíficos. A política conservadora reduz alarmes indevidos, mas perde sensibilidade em análise exclusivamente lexical. Os limiares de 10, 15 e 75 foram preservados da versão anterior; não há estudo que demonstre sua optimalidade. O conjunto de desenvolvimento/validação é herdado e não representa prevalência real. A meta de 98% é um critério do projeto, cuja origem científica/institucional não consta no ZIP; não deve ser descrita como requisito aprovado pela instituição sem fonte. A meta falhou nesta versão.

Exemplos esperados: página HTTPS legítima com senha e destino próprio: 0; HTTP público: 15 bruto limitado a 14; phishing simulado HTTPS com 25 + 30 + 15 = 70 (médio); o mesmo em HTTP, acrescentando 15 + 55 = 140 (alto). Valores assumem localhost e ausência de outros indicadores. A demonstração visual em localhost foi relatada pelo autor e registrada em capturas; os testes integrais de navegador permanecem pendentes.
