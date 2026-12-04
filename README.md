# Cypher — Anti-Phishing | v1.0.0

Protótipo acadêmico de extensão Manifest V3 para identificação de indícios de phishing. Projeto de Gabriel Rocha Martins, Engenharia de Software, Unilins. Revisão técnica do código existente; a aprovação acadêmica e a eficácia integral não estão comprovadas.

## 1. Instalação (Chrome / Edge Chromium)

1. Extraia o ZIP e localize a pasta `Cypher`, que contém `manifest.json`.
2. Abra `chrome://extensions` (Chrome) ou `edge://extensions` (Edge).
3. Ative o modo desenvolvedor; clique em **Carregar sem compactação** e selecione essa pasta. Se estiver atualizando uma instalação anterior, recarregue a extensão e as abas, ou use um perfil separado para a banca.
4. Fixe o ícone. Confira o service worker, os erros do manifesto e o popup. A instalação real ainda precisa ser verificada: o Chromium do ambiente de revisão proíbe extensões por política administrativa.
5. Abra uma página HTTP/HTTPS. Não interprete ausência de alerta como garantia de segurança.

## 2. Demonstração controlada, sem serviços externos

Com Python 3 disponível, no terminal na pasta `Cypher`:

```sh
python tests/demo-server.py
```

- `http://localhost:8765/pagina-publica.html`: página pública legítima simulada; espera-se risco baixo (HTTP sem solicitação de credenciais), sem banner.
- `http://localhost:8765/pagina-phishing-simulada.html`: espera-se risco alto pela combinação de credenciais sem HTTPS, pressão textual, destino externo simulado e iframe oculto. Não insira dados reais.


Veja `docs/ROTEIRO_BANCA.md` para o roteiro e checklist de aceitação. Os resultados visuais são **esperados**, não observados em navegador real nesta revisão.

## 3. Funcionamento e arquitetura

- `background.js`: service worker, mensagens, estado por aba, histórico, reputação e downloads.
- Downloads: somente os que não podem ser associados a uma interação recente do usuário são pausados. Tipo de arquivo e score heurístico da página não bloqueiam downloads solicitados.
- `lib/url-analyzer.js`: análise de domínio registrável (Public Suffix List), padrões de URL e marcas.
- `content/`: inicia a análise em páginas HTTP e HTTPS assim que abrem, se a proteção estiver ativa e o site não for uma exceção. A consulta de reputação configurada começa junto da análise da URL. Os sinais do conteúdo são incorporados quando o DOM fica disponível. O banner usa Shadow DOM fechado.
- `lib/heuristics.js`: pontuação padronizada e gates de evidência. Limiar baixo 10, médio 15, alto 75; não há seletor de sensibilidade. A pontuação efetiva pode ser menor que a soma bruta. Pontos não são probabilidades.
- `popup/` e `options/`: estado, indicadores, controle mestre, exceções e histórico, decisões de downloads.
- `lib/storage.js`: armazenamento local e de sessão; histórico limitado a 300 registros.
- `lib/reputation.js` e `lib/threat-feed.js`: integrações opcionais.

Sinais comuns isolados (HTTP, endereço IP, hospedagem gratuita, encurtador, iframe oculto, palavras de login) são limitados a risco baixo. Imitação/similaridade de marca isolada também é insuficiente. Hospedagem gratuita combinada com hífens excessivos ou termos de autenticação pode produzir risco médio. Evidências contextuais de credenciais, pressão, identidade divergente ou reputação podem elevar a pontuação. Consulte `docs/APENDICE_A_PARAMETROS.md` para pesos e limitações. A extensão tenta impedir eventos de submit em páginas classificadas como alto risco; isso não equivale a bloqueio universal de exfiltração.

## 4. Reputação e privacidade

A entrega está configurada **offline por padrão**, sem chave e sem download automático de feed. O histórico novo retém origem, domínio, indicadores fixos, momento e hash de correlação; o cache da sessão usa hash SHA-256 da URL (sem credenciais/fragmento) em vez da URL integral. Hashes não são anonimização; origens e horários ainda são dados de navegação. O código tenta migrar registros antigos na instalação/atualização. O usuário pode limpar o histórico nas configurações. O nome de um arquivo pendente pode ser armazenado na sessão. A leitura de dados de formulários não é necessária; não são lidos valores digitados.

**Safe Browsing:** a integração existente continua opcional. Não coloque chave real no pacote a compartilhar: código de extensão é inspecionável. Para teste autorizado isolado, use a variável de ambiente `SAFE_BROWSING_KEY` no avaliador (não publique terminal, logs ou a chave). A configuração de desenvolvimento `lib/developer-config.js` aceita uma chave restrita e descartável somente em uma cópia privada local; isso não é um mecanismo de segredo. Para distribuição, um backend próprio com autenticação e controle de abuso seria necessário para proteger a chave, fora do escopo desta revisão. A consulta envia URL com caminho e parâmetros ao Google, sem fragmento e credenciais embutidas. Consulte os termos do provedor e obtenha consentimento antes de ativar. Nenhuma consulta ao vivo foi executada.

**OpenPhish:** `enableAcademicFeed: true` em `lib/developer-config.js` ativa o feed acadêmico; consulte https://openphish.com/terms.html antes de usá-lo. A extensão consulta a lista localmente sem enviar URLs visitadas ao OpenPhish. A base tem validade e pode estar indisponível; no máximo 750 regras de navegação exata são geradas por atualização, sujeitas às APIs do Chromium. Regras persistentes podem permanecer até a próxima atualização bem-sucedida; valide expiração e desligamento em navegador real antes de depender do bloqueio. O feed não foi consultado ao vivo nesta revisão.

A permissão de acesso a HTTP/HTTPS é necessária para a análise automática. As permissões de downloads, notificações e regras declarativas foram preservadas devido às funções existentes. Não há coleta remota própria. Não são analisadas páginas internas do navegador, arquivos locais nem frames secundários via content script.

## 5. Testes reproduzíveis

Node.js >=18, sem dependências npm:

```sh
npm test
npm run test:all
npm run evaluate
npm run test:audit
npm run quality:gate
```

`test:all` executa testes simulados, avaliação offline, auditoria, sintaxe e recursos do manifesto. Não consulta serviços externos, mesmo se uma chave estiver presente no ambiente. O `quality:gate` retorna 2 quando a meta de 98% de detecção e até 2% de falsos positivos não é atingida. A rejeição é um resultado científico, não uma falha de execução dos testes. Para avaliar URLs com API de reputação opcional, somente com autorização explícita e `SAFE_BROWSING_KEY` definida; essa operação envia URLs à API e está fora do teste offline. Os arquivos de dados herdados contêm URLs potencialmente maliciosas como texto: **não clique nem visite**.

Teste de integração opcional (Python Playwright e OpenSSL, Chromium compatível com instalação de extensões): `python tests/browser-e2e.py /caminho/para/chromium`. Esse script é uma proposta de execução reproduzível, ainda não validada integralmente, e abre o popup como documento em uma aba, não na barra do navegador. Não altere políticas administrativas para executar. O fluxo da barra de ferramentas, downloads reais e acessibilidade dependem de verificação manual.

## 6. Evidências e limitações

- 93/93 testes automatizados e verificações estáticas aprovados na revisão de abertura da página. O pacote também registra quatro verificações HTTP do servidor local realizadas antes dessa revisão.
- Na amostra herdada de validação (300 phishing / 300 legítimas), análise textual: VP 138, FN 162, FP 0, VN 300; detecção 46%, precisão 100%, acurácia 73%, FPR 0%. A amostra original relatava 71,3% de detecção e 1,3% de FP. O trade-off precisa de validação independente.
- A instalação real no Chromium 144 foi bloqueada administrativamente. A tentativa está registrada; não há novas capturas reais. `docs/screenshots/alerta-phishing-HISTORICO-v1.png` é imagem herdada, não evidência da versão atual.
- Não há avaliação confirmatória independente: dados de validação herdados já foram inspecionados; 24 domínios registráveis se sobrepõem ao desenvolvimento. Rótulos e procedência não foram revalidados. A amostra balanceada não representa prevalência real.
- Sem consulta ao vivo, sem experimento com participantes, sem comprovação de eficácia integral, sem garantia de aprovação. Páginas dinâmicas, SSO, conteúdo em frames, páginas comprometidas e campanhas novas podem produzir erros. A extensão não substitui controles do navegador. Downloads rápidos podem terminar antes da pausa; exceções aplicam-se à análise de sites, não a todas as verificações de downloads.
- O manuscrito integral não acompanha este ZIP. Não foi possível verificar a concordância com o texto final do TCC ou normas institucionais.

Evidências: `docs/RELATORIO_TESTES.md`, `docs/APENDICE_A_PARAMETROS.md`, `docs/ALTERACOES.md`, `tests/relatorio-testes.json`, `tests/execucao-testes.log`, `tests/resultados-*.json`, `tests/browser-results.json`, `tests/demo-server-results.json`.

Código MIT. Public Suffix List MPL 2.0.
# Revisão de alertas do Cypher 1.0.0

Esta revisão reduz alertas indevidos em páginas com iframes ocultos e formulários de acesso. Texto de urgência ou menção a uma marca no título precisa ser corroborado por um formulário de senha com destino externo para disparar um alerta por esses sinais. Um iframe oculto ou um redirecionamento automático também deixa de corroborar, por si só, uma similaridade de domínio. A revisão parte do pacote Cypher 1.0.0 Final.

No Chrome, abra `chrome://extensions`. No Edge, abra `edge://extensions`. Desative a cópia anterior do Cypher e use **Carregar sem compactação** no modo de desenvolvedor. Selecione a pasta `Cypher` extraída deste ZIP, onde está o `manifest.json`. O Cypher inicia a análise nas abas HTTP e HTTPS já abertas às quais tem acesso. Também analisa novas navegações automaticamente.

