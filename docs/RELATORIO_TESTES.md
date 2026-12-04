# Relatório de execução — Cypher 1.0.0

Execução registrada em `2026-11-25T20:35:38.167Z`; Node `v22.16.0`, plataforma `linux`. Baseline da suíte original executada antes das alterações: 68/68 aprovados. Versão revisada: 89/89 aprovados, 0 falhas. A execução completa offline verificou sintaxe, recursos do manifesto, avaliação de URLs e auditoria; todos os checks técnicos passaram. A barreira de qualidade retornou 2 conforme esperado (meta não atingida). 

## Cenários e resultados

| Cenário | Esperado | Observado | Tipo |
|---|---|---|---|
| Estrutura, manifesto e sintaxe | Arquivos presentes e JS válido | Aprovado | Estático |
| URL de login, HTTP isolado, IP, encurtador e hospedagem isolados | Sem banner (nível baixo ou nenhum) | Aprovado | Simulado |
| Iframe, destino externo e meta refresh isolados | Risco baixo | Aprovado | Simulado |
| Pressão + formulário externo + iframe | Médio e motivos | Aprovado | Simulado |
| Lista local de demonstração | Alto | Aprovado | Simulado |
| Similaridade de marca isolada | Baixo | Aprovado | Simulado |
| Configuração sem chave / API HTTP inválida / timeout | Status explícito e não assume segurança | Aprovado | Simulado |
| Duplicação e navegação concorrente | Sem resultado obsoleto no estado | Aprovado | Simulado |
| Controles referenciados no HTML | Todos os IDs presentes | Aprovado | Estático |
| Histórico, migração e hash | Sem caminhos/credenciais em novos registros; feedback específico | Aprovado | Simulado |
| Downloads, pausa, retomada e falhas | Decisões coerentes, erros não simulam sucesso | Aprovado | Simulado |
| Fluxo cliente, SPA e submit em alto risco | Reanálise e interceptação no modelo simulado | Aprovado | Simulado |
| Servidor local: três páginas | HTTP 200 e CSP form-action none | 3/3 aprovadas | HTTP real local |
| POST local vazio | HTTP 405, sem coleta | Aprovado | HTTP real local |
| Instalação Chromium 144 | Worker registrado | Bloqueado por ExtensionInstallBlocklist *; ERR_BLOCKED_BY_ADMINISTRATOR | Tentativa real |
| Renderização, popup real e downloads reais | Operação visual comprovada | Não executado | Pendente |
| Google Safe Browsing/OpenPhish ao vivo | Resposta válida | Não executado, configuração offline | Pendente |
| Estudo com participantes | Protocolo e dados reais | Não executado | Pendente |

Cada teste unitário tem nome de cenário, asserts e status TAP em `tests/execucao-testes.log`. `tests/browser-results.json` documenta o bloqueio e `tests/demo-server-results.json` as requisições HTTP locais observadas. Não houve visita a URLs maliciosas, uso de chave ou acesso a serviços externos. A tentativa automatizada não produziu capturas. Posteriormente, o autor forneceu seis capturas reais da implementação antes da renumeração, disponíveis em docs/screenshots/validacao-manual/. A suíte de navegador entregue ainda não conseguiu passar da inicialização, de modo que seu restante também não foi validado.

## Avaliação lexical

| Conjunto | VP | FN | FP | VN | Detecção | FPR | Precisão | Acurácia |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Desenvolvimento | 149 | 151 | 0 | 300 | 49,7% | 0% | 100% | 74,8% |
| Validação herdada | 138 | 162 | 0 | 300 | 46,0% | 0% | 100% | 73,0% |

IC Wilson de 95% (validação): detecção 40.45–51.65%; FPR 0–1.26%. Intervalos pressupõem observações Bernoulli independentes; URLs de uma mesma campanha podem violar essa hipótese. Não há evidência de FPR zero na população.

A documentação original registrava 214 VP, 86 FN, 4 FP e 296 VN (71,3% detecção, 1,3% FPR, 98,2% precisão, 85% acurácia). A política revisada é mais conservadora, perdeu 25,3 pontos percentuais de detecção e reduziu 1,3 ponto de FPR nessa amostra. Não é uma melhoria global demonstrada. A análise não avalia DOM, alertas, bloqueios ou reputação ao vivo. Meta de 98% de detecção não atingida. A origem científica da meta não consta no material recebido.

A auditoria dos dados herdados não substitui nova verificação de rótulos. Há 24 domínios registráveis em comum entre conjuntos; a validação já havia sido inspecionada antes desta revisão. Novo conjunto temporal e por campanha, separado do desenvolvimento, é necessário. Medir também FPR em sites com login, SSO e hospedagem legítima, e tempo até exibição do alerta.

## Reprodução

`npm run test:all` (offline); `python tests/demo-server.py` (demonstração). Ver README para integração real e testes autorizados opcionais. O manuscrito foi revisado separadamente após a verificação manual.

## Verificação manual relatada pelo autor (25/11/2026)

Discord: sem indícios relevantes; VirusTotal: risco baixo por iframe oculto; nenhum banner nos sites legítimos visitados, segundo o autor. Localhost: banner de risco alto e cinco motivos no popup. Capturas 21 e 22 mostram o controle em posições distintas, mas o texto permanece “Proteção ativada”; a desativação efetiva não foi comprovada. chrome://extensions/ não é página HTTP/HTTPS analisável. Não foram comprovados bloqueio de submissão, downloads, reputação ao vivo ou taxa de detecção integral. A versão oficial 1.0.0 é a renumeração da implementação fotografada, com algoritmo preservado e testes automatizados reexecutados.
