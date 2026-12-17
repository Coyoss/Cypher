/* Offline evaluation. Input: JSON array [{url: string, phishing: boolean}]. Never visits URLs. */
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({URL});ctx.self=ctx;
for(const f of ['levenshtein','known-domains','public-suffixes','unicode-confusables','unicode-domain','url-analyzer','heuristics']) vm.runInContext(fs.readFileSync(path.join(__dirname,'..','lib',f+'.js'),'utf8'),ctx);
const input=process.argv[2];
if(!input){console.error('Uso: npm run evaluate -- caminho.json (array de objetos {url, phishing: boolean}).');process.exit(2);}
const data=JSON.parse(fs.readFileSync(input,'utf8'));
if(!Array.isArray(data)||!data.length)throw Error('Dataset vazio ou inválido');
const seen=new Set();let VP=0,VN=0,FP=0,FN=0;
for(const row of data){
 if(typeof row?.url!=='string'||typeof row.phishing!=='boolean')throw Error('Registro inválido');
 const u=new URL(row.url);if(!/^https?:$/.test(u.protocol))throw Error('Somente HTTP(S)');u.hash='';
 if(seen.has(u.href))throw Error('URL duplicada; deduplique antes da avaliação');seen.add(u.href);
 const a=ctx.Cypher.analyzeUrl(row.url),r=ctx.Cypher.computeRisk({lexicalScore:a.score,lexicalIndicators:a.indicators});
 const positive=['medio','alto'].includes(r.level);
 if(row.phishing){if(positive)VP++;else FN++;}else{if(positive)FP++;else VN++;}
}
const ratio=(a,b)=>b?a/b:null;
function wilson(k,n){if(!n)return null;const z=1.95996398454,p=k/n,d=1+z*z/n,m=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [Math.max(0,m-h),Math.min(1,m+h)];}
console.log(JSON.stringify({scope:'Análise lexical offline; limiar operacional de banner; sem DOM ou reputação',n:data.length,VP,VN,FP,FN,sensitivity:ratio(VP,VP+FN),falsePositiveRate:ratio(FP,FP+VN),precision:ratio(VP,VP+FP),accuracy:ratio(VP+VN,data.length),f1:ratio(2*VP,2*VP+FP+FN),sensitivityCI95:wilson(VP,VP+FN),falsePositiveRateCI95:wilson(FP,FP+VN)},null,2));
