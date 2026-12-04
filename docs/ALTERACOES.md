# Inventário de alterações

Comparação byte a byte com o ZIP original. Os arquivos restantes foram preservados. Dados de URLs e recursos gráficos originais foram mantidos; não foram visitados.

| Arquivo | Tipo | Finalidade |
|---|---|---|
| `README.md` | Alterado | Instalação, reprodução, privacidade, limites. |
| `background.js` | Alterado | Mensagens, razões canônicas, estado, privacidade, respostas de erro e atualização de configurações. |
| `content/alert-banner.css` | Alterado | Estilos responsivos e foco. |
| `content/alert-banner.js` | Alterado | Shadow DOM, confirmação de feedback e acessibilidade. |
| `content/banner-style.js` | Novo | CSS gerado para uso dentro de Shadow DOM sem recurso externo. |
| `content/content-heuristics.js` | Alterado | Leitura de texto apenas quando relevante e linguagem prudente. |
| `content/content-main.js` | Alterado | Reanálise, dispensa e comunicação de configuração. |
| `docs/APENDICE_A_PARAMETROS.md` | Novo | Pesos, gates, fundamentação e exemplos. |
| `docs/RELATORIO_TESTES.md` | Alterado | Relato medido e pendências. |
| `docs/ROTEIRO_BANCA.md` | Novo | Roteiro e checklist manual. |
| `docs/screenshots/alerta-phishing-HISTORICO-v1.png` | Novo | Imagem original identificada como histórica. |
| `lib/developer-config.js` | Alterado | Chave vazia e feed desativado por padrão. |
| `lib/heuristics.js` | Alterado | Gates de evidência e classificação prudente. |
| `lib/reputation.js` | Alterado | Offline por padrão, falhas de resposta e destinos de demonstração. |
| `lib/storage.js` | Alterado | Hashes, origem, feedback específico, migração e deduplicação. |
| `lib/url-analyzer.js` | Alterado | Normalização e palavras delimitadas, sem query/fragmento. |
| `manifest.json` | Alterado | Versão 1.0.0, recursos e permissões redundantes removidas. |
| `options/options.css` | Alterado | Foco e atributo hidden. |
| `options/options.html` | Alterado | Exceções e nomes acessíveis. |
| `options/options.js` | Alterado | Comandos serializados via worker e tratamento de erros. |
| `package.json` | Alterado | Versão e inclusão da suíte adicional. |
| `popup/popup.css` | Alterado | Foco e atributo hidden. |
| `popup/popup.html` | Alterado | Controles restaurados e nomes acessíveis. |
| `popup/popup.js` | Alterado | Estado, domínio PSL e tratamento de erros. |
| `test-pages/pagina-legitima.html` | Alterado | CSP impede envios. |
| `test-pages/pagina-phishing-simulada.html` | Alterado | CSP impede envios e aviso de simulação. |
| `test-pages/pagina-publica.html` | Novo | Cenário legítimo sem senha em HTTP. |
| `tests/auditoria-dados.json` | Alterado | Evidência regenerada pela execução dos testes. |
| `tests/browser-e2e.py` | Novo | Teste opcional de integração, bloqueado neste ambiente. |
| `tests/browser-results.json` | Novo | Registro da tentativa bloqueada. |
| `tests/chrome-harness.cjs` | Alterado | WebCrypto simulado com implementação Node. |
| `tests/demo-server-results.json` | Novo | Resultados HTTP observados. |
| `tests/demo-server.py` | Novo | Servidor restrito a loopback, CSP, POST negado. |
| `tests/execucao-testes.log` | Alterado | Evidência regenerada pela execução dos testes. |
| `tests/regression.test.cjs` | Alterado | Ajuste de expectativa de privacidade. |
| `tests/relatorio-testes.json` | Alterado | Evidência regenerada pela execução dos testes. |
| `tests/resultados-desenvolvimento.json` | Alterado | Evidência regenerada pela execução dos testes. |
| `tests/resultados-validacao.json` | Alterado | Evidência regenerada pela execução dos testes. |
| `tests/review.test.cjs` | Novo | 21 testes novos. |
| `tests/robustness.test.cjs` | Alterado | Novas expectativas da política e cache. |
| `tests/run-all.cjs` | Alterado | Inclusão da suíte e execução offline. |
| `docs/ALTERACOES.md` | Novo | Este inventário. |
| `docs/screenshots/alerta-phishing.png` | Removido do caminho anterior | Imagem histórica renomeada, não descartada. |

Registro adicional: `tests/baseline-original.log` — saída TAP da suíte original, executada antes das correções.
