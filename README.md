# Cypher — Anti-Phishing | v1.0.0

O Cypher é uma extensão de navegador desenvolvida para auxiliar na identificação e prevenção de ataques de phishing. Utiliza uma abordagem híbrida baseada na análise heurística de URLs, na inspeção do conteúdo das páginas e na consulta local de reputação pelo OpenPhish e integração opcional com Google Safe Browsing.

Projeto desenvolvido por Gabriel Rocha Martins como Trabalho de Conclusão de Curso de Engenharia de Software na Unilins.

## 1. Principais funcionalidades

- Análise automática de páginas HTTP e HTTPS.
- Identificação de padrões suspeitos em URLs e de possíveis imitações de marcas.
- Inspeção de formulários, redirecionamentos e outros indicadores presentes no DOM.
- Reputação OpenPhish consultada localmente e Google Safe Browsing opcional, configurado pelo desenvolvedor.
- Detecção local de IDN/Punycode, caracteres confundíveis e mistura de alfabetos, com correlação de sinais.
- Inspeção de destinos de formulários, campos sensíveis, links divergentes, iframes e sobreposições, sem leitura de valores digitados.
- Alertas com classificação de risco e descrição dos indicadores encontrados.
- Guarda de downloads, histórico de detecções e configuração de exceções.

## 2. Instalação (Chrome / Edge Chromium)

1. Extraia o ZIP e localize a pasta `Cypher`, que contém o arquivo `manifest.json`.
2. Acesse `chrome://extensions/` no Chrome ou `edge://extensions/` no Edge.
3. Ative o modo desenvolvedor e clique em **Carregar sem compactação**.
4. Selecione a pasta `Cypher` e fixe o ícone da extensão na barra de ferramentas.
5. Abra uma página HTTP ou HTTPS para iniciar a análise. Ao atualizar a extensão, recarregue também as abas abertas.

## 3. Funcionamento e arquitetura

O Cypher utiliza JavaScript, WebExtensions e Manifest V3. A análise da URL começa durante a navegação; os indicadores de conteúdo são incorporados quando o DOM fica disponível. A consulta de reputação, quando configurada, complementa a análise local.

| Componente | Responsabilidade |
| --- | --- |
| `background.js` | Coordenação das análises, mensagens, estado por aba e downloads. |
| `lib/url-analyzer.js` | Análise de URLs, domínios registráveis e padrões de marcas. |
| `content/` | Inspeção do DOM e apresentação do banner de alerta com Shadow DOM. |
| `lib/heuristics.js` | Pontuação, correlação de indicadores e classificação de risco. |
| `lib/reputation.js` | Consulta ao Google Safe Browsing. |
| `lib/threat-feed.js` | Lista OpenPhish consultada localmente, com validade limitada. |
| `lib/download-guard.js` | Avaliação de downloads e apoio à confirmação do usuário. |
| `lib/storage.js` | Armazenamento local e de sessão. |
| `popup/` e `options/` | Interface, indicadores, histórico, exceções e configurações. |

As fontes de reputação são configuradas pelo desenvolvedor em `lib/developer-config.js`. O OpenPhish está ativo e consulta localmente a lista pública baixada. A integração com o Google Safe Browsing requer uma chave e está desativada na configuração padrão. A interface não solicita chaves ou configurações técnicas. Uma correspondência positiva em qualquer fonte acrescenta 100 pontos; em caso de indisponibilidade, as heurísticas locais continuam funcionando.

## 4. Classificação de risco

| Pontuação efetiva | Classificação | Banner |
| --- | --- | --- |
| 0–9 | Nenhum indício relevante | Não |
| 10–14 | Baixo | Não |
| 15–74 | Médio | Sim |
| 75 ou mais | Alto | Sim |

O motor de decisão considera a gravidade e a correlação dos indicadores. Sinais comuns isolados, como ausência de HTTPS ou iframes ocultos, não são suficientes para gerar um alerta de risco médio ou alto. A pontuação efetiva pode ser inferior à soma dos pesos brutos e não representa uma probabilidade de phishing.

Os indicadores e seus pesos estão documentados em `docs/APENDICE_A_PARAMETROS.md`.

## 5. Demonstração

Com Python 3 instalado, execute na pasta `Cypher`:

```sh
python test-pages/demo-server.py
```

| Página de teste | Resultado esperado |
| --- | --- |
| `http://localhost:8765/pagina-publica.html` | Risco baixo, sem banner. |
| `http://localhost:8765/pagina-phishing-simulada.html` | Risco alto, com banner de alerta. |

Para uma demonstração exclusivamente local, defina `enableThreatFeed: false` e `safeBrowsingApiKey: ""` em `lib/developer-config.js` antes de carregar a extensão. Não utilize credenciais reais nas páginas simuladas. O roteiro de demonstração está disponível em `docs/ROTEIRO_BANCA.md`.

## 6. Resultados experimentais e limites

A avaliação de 10/12/2026 utilizou uma partição fixa de 10.000 URLs arquivadas da PhiUSIIL (6.000 para desenvolvimento, 2.000 para calibração e 2.000 para teste). O procedimento avaliou apenas a análise de URL, sem navegação, DOM ou reputação. A amostra de teste continha 1.000 URLs de cada classe.

| Corte | VP | FN | FP | VN | Sensibilidade | FPR | Precisão | Acurácia |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 (experimental) | 835 | 165 | 7 | 993 | 83,5% | 0,7% | 99,17% | 91,40% |
| 15 (operacional) | 55 | 945 | 0 | 1000 | 5,5% | 0% | 100% | 52,75% |

Os arquivos `metricas.csv`, `resultados.json` e `pontuacoes-teste.jsonl` registram essa avaliação. A taxa de exibição de banners não foi medida. O número de falsos positivos se refere à amostra avaliada.

## 7. Segurança e privacidade

- A análise de URL e DOM é realizada localmente e não lê valores digitados em formulários.
- Quando habilitada, a consulta externa envia ao Google a URL com caminho e parâmetros, sem fragmento ou credenciais embutidas.
- O histórico local é limitado a 300 registros e pode ser limpo nas configurações.
- Não há coleta remota própria. A ativação da API deve observar os termos do provedor e o consentimento do usuário.
- Evite embutir uma chave no pacote da extensão, pois ela pode ser extraída. Revogue ou rotacione chaves expostas. Para distribuição pública, avalie os termos da API, a arquitetura de reputação e a política de privacidade.
- A lista de confundíveis está incorporada ao código; não há consulta Unicode externa nem expansão automática de links encurtados.

## 8. Limitações

O Cypher é uma camada complementar de proteção e pode apresentar falsos positivos e negativos. A ausência de alerta não garante que uma página seja segura. A extensão não substitui um antivírus ou as proteções nativas do navegador.

Páginas dinâmicas, conteúdo em frames e campanhas inéditas podem limitar a detecção. A inspeção por amostragem tem limites de elementos e texto; não percorre Shadow DOM de terceiros, nem o conteúdo interno de iframes. A interceptação de formulários não impede todas as formas de transmissão de dados, e downloads rápidos podem terminar antes da pausa. O Chrome foi utilizado na demonstração manual; a compatibilidade integral com o Edge e a eficácia integrada ainda requerem validação.

## 9. Testes

Execute `npm test` com Node.js 18 ou superior (81 testes). Execute `npm run test:dom` com Python, Playwright e Chromium (34 cenários). Os testes DOM usam documentos sintéticos em `about:blank`, com URL contextual injetada e worker simulado; não instalam a extensão nem acessam páginas externas. Execute `npm run evaluate -- caminho.json` para avaliar um conjunto rotulado independente, sem visitar URLs. O formato é um array JSON com campos `url` e `phishing` (booleano). Consulte [Documentação técnica](docs/DOCUMENTACAO_TECNICA.md) e [Interface e validação](docs/INTERFACE_E_VALIDACAO.md).

## 10. Autor e licença

**Gabriel Rocha Martins** — Engenharia de Software, Unilins.

Código sob licença MIT. Public Suffix List sob licença MPL 2.0. Dados Unicode derivados do ICU: veja `docs/UNICODE-LICENSE.txt` e o gerador em `tools/generate-unicode.py`.
