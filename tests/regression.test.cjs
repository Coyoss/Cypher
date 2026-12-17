const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root=path.resolve(__dirname,'..');
function context(extra={}) {
 const ctx=vm.createContext({URL, AbortController, TextDecoder, TextEncoder, setTimeout, clearTimeout, console, ...extra});ctx.self=ctx;ctx.window=ctx;
 for(const f of ['levenshtein','known-domains','public-suffixes','unicode-confusables','unicode-domain','url-analyzer','heuristics','download-guard','reputation','threat-feed']) vm.runInContext(fs.readFileSync(path.join(root,'lib',f+'.js'),'utf8'),ctx);
 return ctx;
}
const ctx=context(), PG=ctx.Cypher;
function risk(url,contentIndicators=[],reputationMatch=false){const a=PG.analyzeUrl(url);return PG.computeRisk({lexicalScore:a.score,lexicalIndicators:a.indicators,contentIndicators,reputationMatch});}
const indicator=(id,weight)=>({id,weight,reason:id});
for(const u of ['https://google.com/','https://accounts.google.com/signin','https://www.itau.com.br/','https://example.org/login','https://site.vercel.app/','http://localhost:8765/','https://bit.ly/foo','https://example.org/news/long-path']) test(`sem banner isolado: ${u}`,()=>assert.ok(['baixo','nenhum'].includes(risk(u).level)));
for(const u of ['https://paypal-login.example/','https://paypallogin.example/','https://loginpaypal.example/','https://google.example/verify','https://paypa1.example/login','https://google.com@example.org/']) test(`alerta contextual: ${u}`,()=>assert.ok(['medio','alto'].includes(risk(u).level)));
test('reputação positiva prevalece mesmo em host conhecido',()=>assert.equal(risk('https://google.com/',[],true).level,'alto'));
test('marca divergente com credencial é sinal médio',()=>assert.equal(risk('https://example.org/',[indicator('credential-brand-mismatch',55)]).level,'medio'));
test('marca divergente e pressão gera alto',()=>assert.equal(risk('https://example.org/',[indicator('credential-brand-mismatch',55),indicator('credential-pressure',30)]).level,'alto'));
test('marca divergente e formulário externo gera alto',()=>assert.equal(risk('https://example.org/',[indicator('credential-brand-mismatch',55),indicator('external-credential-form',25)]).level,'alto'));
test('formulário externo isolado não gera banner',()=>assert.equal(risk('https://example.org/',[indicator('external-credential-form',25)]).level,'baixo'));
test('domínio registrável com PSL',()=>assert.equal(PG.getRegistrableDomain('foo.bar.itau.com.br'),'itau.com.br'));
test('URL inválida não lança exceção',()=>assert.equal(PG.analyzeUrl('not a url').meta.invalid,true));
test('link exato para exe é permitido',()=>assert.equal(PG.matchesDownloadIntent({downloadUrl:'https://example.org/file.exe',kind:'link'}, {url:'https://example.org/file.exe'}),true));
test('clique em link comum não autoriza outro arquivo',()=>assert.equal(PG.matchesDownloadIntent({pageUrl:'https://example.org/home',downloadUrl:'https://example.org/help',kind:'link'}, {url:'https://example.org/file.exe',referrer:'https://example.org/home'}),false));
test('controle explícito permite download por CDN',()=>assert.equal(PG.matchesDownloadIntent({pageUrl:'https://example.org/home',kind:'download-control'}, {url:'https://cdn.example.org/file.zip',referrer:'https://example.org/'}),true));
test('gesto de origem diferente não autoriza download',()=>assert.equal(PG.matchesDownloadIntent({pageUrl:'https://example.org/home',kind:'download-control'}, {url:'https://cdn.example.org/file.zip',referrer:'https://other.example.org/'}),false));
test('URL inválida não corresponde por acidente',()=>assert.equal(PG.matchesDownloadIntent({downloadUrl:'bad',kind:'link'}, {url:'bad'}),false));
test('hosts locais e IPs não chegam à API',async()=>{let calls=0;const p=context({fetch:async()=>{calls++;throw Error()}}).Cypher;for(const host of ['localhost','192.168.1.1','127.0.0.2','[::1]','server.internal','foo.test','intranet']) assert.equal((await p.checkReputation(`http://${host}/`,host,'key')).status,'local-only');assert.equal(calls,0);});
test('API deduplica chamadas simultâneas e remove credenciais e fragmento',async()=>{let calls=0;const p=context({fetch:async(u,o)=>{calls++;assert.equal(JSON.parse(o.body).threatInfo.threatEntries[0].url,'https://example.org/path?q=1');return {ok:true,json:async()=>({})}}}).Cypher;const url='https://user:pass@example.org/path?q=1#hash';const results=await Promise.all([p.checkReputation(url,'example.org','key'),p.checkReputation(url,'example.org','key')]);assert.equal(calls,1);assert.ok(results.every(r=>r.status==='checked'&&!r.isMalicious));});
test('API com resposta inesperada não declara consulta válida',async()=>{const p=context({fetch:async()=>({ok:true,json:async()=>({error:'invalid'})})}).Cypher;assert.equal((await p.checkReputation('https://example.org/','example.org','key')).status,'error');});
function feedContext(saved,fetch){return context({chrome:{storage:{local:{get:async()=>({pg_threat_feed:saved}),set:async()=>{}}}},fetch}).Cypher;}
test('feed desativado não consulta rede',async()=>{const p=feedContext(null,()=>{throw Error('network forbidden')});assert.equal((await p.checkThreatFeed('https://example.org/',false)).status,'disabled');});
test('feed fresco corresponde somente à URL exata',async()=>{const p=feedContext({at:Date.now(),urls:['https://example.org/a']},()=>{throw Error('network forbidden')});assert.equal((await p.checkThreatFeed('https://example.org/a#x',true)).isMalicious,true);assert.equal((await p.checkThreatFeed('https://example.org/b',true)).isMalicious,false);});
test('feed expirado não sinaliza ameaça mesmo com URL presente',async()=>{const p=feedContext({at:Date.now()-25*3600000,urls:['https://example.org/a']},async()=>{throw Error('offline')});const r=await p.checkThreatFeed('https://example.org/a',true);assert.equal(r.status,'stale');assert.equal(r.isMalicious,false);});
test('feed positivo prevalece com Google desativado',async()=>{const p=feedContext({at:Date.now(),urls:['https://example.org/a']},()=>{throw Error('network forbidden')});const r=await p.checkCombinedReputation('https://example.org/a','example.org',{enableThreatFeed:true});assert.equal(r.source,'openphish');assert.equal(r.isMalicious,true);assert.equal(r.googleStatus,'disabled');});
test('manifesto referencia recursos existentes',()=>{const m=JSON.parse(fs.readFileSync(path.join(root,'manifest.json')));for(const f of [m.background.service_worker,m.options_page,m.action.default_popup,...m.content_scripts.flatMap(x=>x.js),...Object.values(m.icons)]) assert.ok(fs.existsSync(path.join(root,f)),f);});
module.exports={context,risk};
