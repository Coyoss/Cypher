# Roteiro de demonstração e checklist de aceitação

## Preparação

- Use perfil de Chrome ou Edge de teste, sem dados pessoais. Instale a pasta descompactada e confira se não há erros em `chrome://extensions`. Fixe Cypher na barra.
- Execute `python tests/demo-server.py` na pasta do projeto. Não é necessária internet nem chave de API. Não utilize sites maliciosos reais. Não insira credenciais reais.
- Se possível, teste antes a variante `--https` com OpenSSL. O certificado autoassinado é apenas local.
- Abra `npm run test:all` no terminal, mantenha os resultados e mostre a saída, sem confundir aprovação da suíte com eficácia de detecção.

## Apresentação (4–5 minutos)

1. **Problema (40 s):** o phishing explora confiança e induz usuários a fornecer dados; Cypher oferece uma camada adicional de apoio, sem garantir segurança.
2. **Arquitetura (40 s):** Manifest V3, content script, service worker, motor de heurísticas, interface e histórico. Análise local por padrão; reputação opcional.
3. **Cenário legítimo (40 s):** `http://localhost:8765/pagina-publica.html`. Abra o popup; espera-se risco baixo sem banner. Em HTTPS, `pagina-legitima.html` demonstra um formulário normal sem alerta. Explique que campos de senha não são indício suficiente.
4. **Cenário simulado (60 s):** `http://localhost:8765/pagina-phishing-simulada.html`. Espera-se alerta alto. Clique em Ver detalhes; explique sinais, não submeta dados. Em HTTPS, espera-se médio. O formulário não envia dados mesmo se a extensão estiver desligada.
5. **Controles (40 s):** demonstre desligar/ligar a proteção; gerenciamento de exceção em localhost (afeta todos os cenários deste domínio); restaure a proteção antes de terminar. Abra configurações e mostre histórico. O relato de falso positivo é local e não altera pesos automaticamente.
6. **Resultados e limites (50 s):** 89 testes simulados aprovados, 4 verificações HTTP; 46% de detecção lexical, 0% de falsos positivos na amostra de 300 legítimas. O detector integral ainda não foi validado. Não confunda 100% de precisão com 100% de detecção.

## Verificação manual obrigatória antes da banca

Registre data, navegador/versão, esperado, observado e evidência (captura real), sem dados privados. Todos os itens abaixo estão pendentes nesta revisão por bloqueio administrativo do navegador de teste.

| Item | Resultado esperado | Observado |
|---|---|---|
| Carregamento MV3 | Service worker registrado sem erros | Pendente |
| Página HTTP pública | Baixo, sem banner | Pendente |
| Login legítimo HTTPS | Sem banner | Pendente |
| Simulação HTTP | Alto, razões exibidas | Pendente |
| Simulação HTTPS | Médio, razões exibidas | Pendente |
| Popup real na barra | Nível, domínio, razões, estado de reputação | Pendente |
| Detalhes e dispensa | Abre/fecha; dispensa persiste com mesmas evidências | Pendente |
| Falso positivo | Registro local marcado e confirmação coerente | Pendente |
| Proteção mestre | Desligar remove alerta e badge; ligar reanalisa | Pendente |
| Exceção por domínio | Sem análise; reativação restaura | Pendente |
| Preferências e histórico | Salvar, reabrir, limpar | Pendente |
| Navegação SPA | Resultados anteriores não se sobrepõem ao novo URL | Pendente |
| Teclado e zoom | Controles alcançáveis, texto legível, banner sem corte | Pendente |
| Download solicitado | Segue ao clicar em link/botão ou enviar formulário | Pendente |
| Download sem solicitação | Pausa para confirmação | Pendente |
| Reputação indisponível | Sem alegação de segurança; local funciona | Pendente no navegador |

Capturas sugeridas: extensão carregada, popup legítimo, banner simulado, detalhes abertos, configurações/histórico, terminal com testes. Salve como evidências da v1.0.0. A imagem histórica recebida não é prova da versão revisada.
