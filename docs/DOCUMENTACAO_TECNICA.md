# Documentação técnica do Cypher 1.0.0

A extensão utiliza Manifest V3 e limiares fixos de 10, 15 e 75 pontos. A análise orienta a apresentação de alertas e a avaliação de downloads.

## Implementação

- `lib/unicode-confusables.js`: tabela gerada localmente com a função de skeleton do ICU 76 (Unicode 16), aplicada a caracteres em NFD; gerador em `tools/generate-unicode.py`. A ferramenta Python usada no ambiente fornece normalização Unicode 15.1. A tabela é incorporada ao pacote, sem download em tempo de execução. Licença ICU em `docs/UNICODE-LICENSE.txt`.
- `lib/unicode-domain.js`: decodificação Punycode conforme RFC 3492, esqueleto NFD inspirado em UTS #39, comparação com o índice de marcas conhecidas, alternativa de semelhança visual U+04CF, identificação de alfabetos por propriedade Unicode e combinações usuais de Han/Hiragana/Katakana/Hangul/Bopomofo/Latin. Sufixo público não entra na mistura; rótulos comuns como `www`, `login` e `mail` são excluídos da comparação entre rótulos, não da verificação dentro de cada rótulo. A presença de letras árabes ou cirílicas por si só não representa fraude.
- `lib/url-analyzer.js`: normalização de hostname com WHATWG URL, IDNA, caixa e ponto final, comparação pelo PSL, não trata hífens estruturais de Punycode como suspeitos, não aplica Levenshtein ao texto codificado do rótulo, restringe comparação por distância ao comprimento plausível. Encurtadores são reconhecidos localmente por host/domínio registrável; não há expansão ativa nem visita ao destino.
- `content/content-heuristics.js`: análise de `action`, `formaction`, `form` e `baseURI`, diferenças de domínio registrável, HTTP declarado, campos password/OTP/cartão/CPF/CNPJ e outros identificados por metadados, links com domínio textual divergente, encurtadores, pressão contextual, iframe externo/oculto, meta refresh e controles interativos quase transparentes. A inspeção usa atributos estruturais e texto estático visível limitado, não lê `.value` de campos de entrada, não usa FormData nem registra teclas. Campo comum em login normal não é indício por si só.
- `content/content-main.js`: filtro de mutações e intervalo de aproximadamente um segundo entre varreduras agendadas; análise inicial e navegação podem forçar novas avaliações. Não observa `value`. Assinatura dos indicadores evita novas mensagens quando nada muda. Reage a atributos relevantes, mudanças de rota, redimensionamento e retorno à aba. A guarda de downloads identifica gestos do usuário. A interceptação de formulários de risco alto considera campos sensíveis.
- `lib/heuristics.js` / `background.js`: pesos e mensagens canônicos para sinais do DOM; deduplicação; correlações entre sinais e contenção de risco. Cache de resultados de reputação por aba/URL/configuração (60 s para verificação concluída, 15 s para indisponibilidade/outros estados), reduzindo repetição causada por mudanças do DOM. Consulta externa Google não está habilitada nesta distribuição.
- `lib/storage.js`: normalização de exceções por hostname, sem ampliar seu escopo ao domínio pai.
- `lib/developer-config.js`, `lib/threat-feed.js`, `lib/reputation.js` configuram a reputação. O OpenPhish baixa uma lista pública sem referrer e sem enviar URLs visitadas. Se habilitado, o Google Safe Browsing pode receber a URL pública com caminho e consulta. Os testes usam configuração sintética sem credenciais reais.
- `tests/` cobre regressões, Unicode, pontuação, privacidade e cenários DOM sintéticos.

## Resultados (10/12/2026)

| Etapa | Aprovados | Falhas | Escopo |
| --- | ---: | ---: | --- |
| `npm test` | 81 | 0 | Node.js, cenários automatizados |
| `python tests/dom-browser.py` | 34 | 0 | DOM real Chromium 144.0.7559.96, worker simulado |
| Total final | 115 | 0 | 81 + 34 testes; não são 115 páginas reais de phishing |

Node.js v22.16.0; Python 3.13; Chromium headless 144.0.7559.96. Os testes de navegador constroem HTML sintético em `about:blank` e injetam um contexto de URL, bloqueando requisições por roteamento. Validam o coletor real, motor real, banner real e MutationObserver em ambiente controlado, com API `chrome.runtime` simulada. Incluem interceptação de evento submit sintético; não enviam formulários reais. Os testes do worker simulam APIs do Chrome, downloads e fetch. Não foram acessadas URLs reais de phishing nem serviços de reputação.

O limite é 300 elementos por categoria, 20 meta tags, 500 nós de texto e 12.000 caracteres na amostra de texto principal. Seletores do navegador ainda podem percorrer a árvore inteira; não é garantia de tempo máximo.

A tentativa de carregar a extensão real no Chromium deste ambiente encontrou política administrativa de bloqueio de extensões e URLs (ExtensionInstallBlocklist e URLBlocklist). Nenhuma política foi alterada. Portanto, a instalação integrada, as notificações reais, as APIs reais, o Edge, a guarda real de downloads e CPU/memória de ponta a ponta continuam pendentes. O ambiente e o resultado da tentativa estão descritos em `docs/test-results/integracao-limite.txt`.

## Limitações e continuidade

- A análise de confundíveis é uma aproximação local inspirada no UTS #39, não certificação de conformidade integral. Não reproduz toda a resolução de Script_Extensions, regras bidirecionais de skeleton, todos os alfabetos, fontes, ou todos os homógrafos possíveis. O parser URL do navegador rejeita determinadas combinações árabe/latino dentro de um rótulo. A comparação de marcas usa a lista local e exclui hosts conhecidos; letras desconhecidas ou novos caracteres podem passar. IDNs legítimos podem receber risco baixo. A tabela derivada pode necessitar atualização com novas versões Unicode/ICU.
- DOM: amostragem, sem leitura de conteúdo de iframes internos/cross-origin ou Shadow DOM de sites; não intercepta fetch/XHR, form.submit() direto, scripts arbitrários, todos os redirecionamentos JavaScript ou envio antes do banner. A proteção de submit é complementar. Heurística de sobreposição não comprova clickjacking; textos fora da amostra, idiomas não cobertos e layouts dinâmicos podem não ser detectados. A associação de urgência é contextual e não comprova intenção. Terceiros legítimos (SSO, pagamentos, embeds) podem ter sinais; contenção reduz mas não elimina falsos positivos. Não há garantia de que sites não espelhem valores digitados em nós de texto arbitrários não identificados como editáveis; nenhum valor de input é consultado, nenhum texto bruto é enviado ao worker.
- O Google Safe Browsing está desativado na configuração padrão. O OpenPhish está ativo e não recebe os endereços visitados. Para testes completamente offline do pacote instalado, desative também o feed em `lib/developer-config.js`. Não foi realizada auditoria de tráfego em uma instalação real.
- Os pesos foram definidos por critérios de engenharia. A avaliação de eficácia em uso real requer um corpus externo representativo, com medições de falsos positivos, falsos negativos, desempenho e usabilidade.

## Referências técnicas

- Unicode Technical Standard #39 — Unicode Security Mechanisms: https://www.unicode.org/reports/tr39/ (confusables e mixed-script detection).
- ICU SpoofChecker / uspoof_getSkeletonUTF8: https://unicode-org.github.io/icu-docs/apidoc/released/icu4c/uspoof_8h.html
- RFC 3492 — Punycode: https://www.rfc-editor.org/rfc/rfc3492
- WHATWG URL: https://url.spec.whatwg.org/ ; PSL: https://publicsuffix.org/list/
