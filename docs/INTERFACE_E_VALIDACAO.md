# Interface e validação do Cypher

- O popup exibe a pontuação efetiva calculada pelo worker e explica o limiar de 15 pontos para exibição do banner. O risco baixo aparece no popup sem acionar o banner.
- O banner é exibido para risco médio ou alto. Seus detalhes mostram a pontuação efetiva e os indicadores que contribuíram para a classificação.
- As configurações mostram o histórico de classificações, que registra o risco detectado em cada ocorrência. A pontuação indica o peso dos sinais avaliados e não representa uma probabilidade.

## Testes funcionais em 10/12/2026

Foram aprovados 81 testes automatizados em Node.js e 34 cenários sintéticos de DOM em Chromium com worker simulado. Os testes ocorreram sem acesso a URLs reais de phishing, sem consultas de reputação e sem instalação integrada da extensão.

Os resultados estão em [Node.js](test-results/npm-test.tap) e [Chromium](test-results/dom-browser.log).
