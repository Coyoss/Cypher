/** Local structural inspection; no input values, HTML serialization or network. */
(function (global) {
  "use strict";
  const PG = global.Cypher = global.Cypher || {};
  const LIMIT = 300, TEXT_LIMIT = 12000;
  const PRESSURE = /conta.{0,35}(bloquead|suspens)|verifi.{0,30}(imediat|urgente)|account.{0,35}(suspend|blocked)|(?:confirme|atualize|confirm|update).{0,40}(agora|imediat|now|urgente)|(?:últim[oa]|last).{0,20}(chance|prazo)|(?:senha|password|código|code).{0,30}(urgente|imediat|now)/i;
  const CREDENTIAL_SELECTOR = 'input:not([type="hidden" i]), textarea';
  const SENSITIVE_AUTOCOMPLETE = /^(?:current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp(?:-month|-year)?)$/;
  const SENSITIVE_NAME = /(?:^|[\s_\-])(?:cpf|cnpj|ssn|cvv|cvc|otp|pin|senha|password|card.?number|numero.?cartao|one.?time.?code|codigo.?verificacao)(?:$|[\s_\-])/i;
  const BRANDS = ['paypal','microsoft','google','facebook','instagram','netflix','nubank','bradesco','santander','apple','amazon','itau','picpay','shopee','dropbox','docusign','roblox'];
  function* bounded(nodes, limit = LIMIT) {
    for (let i=0; i<Math.min(nodes?.length || 0,limit); i++) yield nodes[i];
  }
  function webUrl(raw, base = document.baseURI || location.href) {
    try { const u = new URL(raw,base); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; }
  }
  function external(target) {
    return !!target && PG.getRegistrableDomain(target.hostname) !== PG.getRegistrableDomain(location.hostname);
  }
  function sensitive(field) {
    if (!field || field.disabled || field.type === 'hidden' || field.closest?.('[contenteditable]:not([contenteditable="false"])')) return false;
    if (field.tagName !== 'INPUT' && field.tagName !== 'TEXTAREA') return false;
    if (field.type === 'password') return true;
    const tokens = (field.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/);
    if(tokens.some(t => SENSITIVE_AUTOCOMPLETE.test(t))) return true;
    return ['name','id','aria-label','placeholder'].some(a => SENSITIVE_NAME.test((field.getAttribute(a)||'').slice(0,200)));
  }
  function formHasSensitive(form, visibleOnly = false) {
    return [...bounded(form?.elements)].some(field => sensitive(field) && (!visibleOnly || visible(field)));
  }
  // Read only bounded rendered text nodes; exclude editable/user input and script/style text.
  function safeText(root, max = TEXT_LIMIT) {
    if(!root) return '';
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    let text='', n, visited=0;
    while((n=walker.nextNode()) && visited++<Math.min(500, Math.max(25,Math.ceil(max/12))) && text.length<max) {
      const p=n.parentElement;
      if(!p || p.closest('script,style,noscript,template,input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],#cypher-alert-banner,[hidden],[aria-hidden="true"]')) continue;
      if (!visible(p)) continue;
      text += ' '+n.data.slice(0,max-text.length);
    }
    return text.trim();
  }
  function visible(node) {
    if(node.closest('[hidden],[aria-hidden="true"],#cypher-alert-banner')) return false;
    if (node.checkVisibility && !node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false;
    const s=getComputedStyle(node);
    return s.display!=='none'&&s.visibility!=='hidden'&&s.opacity!=='0'&&node.getClientRects().length>0;
  }
  function formTargets(form) {
    const raw = form.getAttribute('action');
    const targets = form.method==='dialog' ? [] : [webUrl(raw?.trim() || location.href)];
    for(const control of bounded(form.elements)) {
      if(control.disabled || !['submit','image'].includes(control.type) || !control.hasAttribute('formaction')) continue;
      if ((control.getAttribute('formmethod') || form.method).toLowerCase() === 'dialog') continue;
      targets.push(webUrl(control.getAttribute('formaction').trim() || location.href));
    }
    return targets.filter(Boolean);
  }
  function statedDomain(text) {
    // Only a label explicitly displaying an address, not a brand name or ordinary prose.
    const t=text.trim();
    if(!/^(?:https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]{2,}(?::\d+)?(?:[/?#][^\s]*)?$/iu.test(t)) return null;
    return webUrl(/^https?:\/\//i.test(t)?t:'https://'+t);
  }
  function collectContentIndicators() {
    const ids = new Set();
    const add = id => ids.add(id);
    const fields = [...bounded(document.querySelectorAll(CREDENTIAL_SELECTOR))].filter(field=>sensitive(field)&&visible(field));
    const hasSensitive = fields.length>0;
    const forms = new Set([...bounded(document.forms),...fields.map(f=>f.form).filter(Boolean)]);
    let formPressure = false;
    for(const form of forms) {
      const has = formHasSensitive(form,true);
      const targets = formTargets(form);
      if(targets.some(external)) add(has?'external-credential-form':'external-form');
      if(has && targets.some(u=>u.protocol==='http:')) add('insecure-credentials');
      if(has && PRESSURE.test(safeText(form,3000))) formPressure=true;
    }
    if(hasSensitive && location.protocol==='http:') add('insecure-credentials');
    let linkPressure=false;
    for(const link of bounded(document.querySelectorAll('a[href]'))) {
      if(!visible(link)) continue;
      const target=webUrl(link.getAttribute('href'));
      if(!target) continue;
      const text=safeText(link,400);
      const stated=statedDomain(text);
      const mismatch=stated && PG.getRegistrableDomain(stated.hostname)!==PG.getRegistrableDomain(target.hostname);
      const short=PG.isShortener(target.hostname);
      if(mismatch) add('link-destination-mismatch');
      if(short) add('shortened-link');
      if((mismatch||short||external(target)) && PRESSURE.test(text)) linkPressure=true;
      if(!linkPressure && (mismatch||short) && PRESSURE.test(safeText(link.parentElement,800))) linkPressure=true;
    }
    if(hasSensitive && (formPressure || PRESSURE.test(safeText(document.body)))) add('credential-pressure');
    if(linkPressure) add('link-pressure');
    for(const frame of bounded(document.querySelectorAll('iframe'))) {
      const s=getComputedStyle(frame), r=frame.getBoundingClientRect();
      const hidden=!visible(frame)|| (r.width<=2&&r.height<=2);
      if(hidden) add('hidden-iframe');
      const target=webUrl(frame.getAttribute('src')||'about:blank');
      if(external(target) && !hidden) add('external-iframe');
      if(external(target) && ['fixed','absolute'].includes(s.position) && Number(s.opacity)<0.15 && s.pointerEvents!=='none' && s.display!=='none' && s.visibility!=='hidden' && r.width>=100 && r.height>=50 && r.right>0 && r.bottom>0 && r.left<innerWidth && r.top<innerHeight) add('transparent-overlay');
    }
    // Transparent positioned interactive controls, not ordinary decorative overlays.
    for(const node of bounded(document.querySelectorAll('a[href],button,[role="button"],input[type="submit"],input[type="image"]'))) {
      const s=getComputedStyle(node);
      if(!['absolute','fixed'].includes(s.position)||Number(s.opacity)>=0.15||s.pointerEvents==='none'||s.display==='none'||s.visibility==='hidden') continue;
      const r=node.getBoundingClientRect();
      if(r.width>=100&&r.height>=50&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight) add('transparent-overlay');
    }
    for(const meta of bounded(document.querySelectorAll('meta[http-equiv="refresh" i]'),20)) {
      const match=(meta.getAttribute('content')||'').match(/^\s*\d+(?:\.\d+)?\s*;\s*url\s*=\s*(.+)$/i);
      if(match && external(webUrl(match[1].trim().replace(/^(['"])(.*)\1$/,'$2')))) add('meta-refresh-redirect');
    }
    const host=PG.normalizeHostname(location.hostname);
    if(hasSensitive&&!PG.isKnownHost(host)) {
      const title=(document.title||'').slice(0,500).toLowerCase();
      for(const brand of BRANDS) {
        if(!new RegExp(`(^|[^a-z])${brand}([^a-z]|$)`).test(title)) continue;
        const official=PG.KNOWN_DOMAINS.filter(d=>d.split('.')[0]===brand || (brand==='microsoft'&&/^(live|office|outlook|hotmail|microsoftonline|microsoft365|sharepoint|cloud)\./.test(d)) || (brand==='google'&&/^(gmail|youtube)\./.test(d)) || (brand==='apple'&&d==='icloud.com'));
        if(official.length&&!official.some(d=>host===d||host.endsWith('.'+d))) {add('credential-brand-mismatch');break;}
      }
    }
    // A normal login is not a risk indicator. Report sensitive fields only when identity is anomalous.
    if(hasSensitive && !PG.isKnownHost(host) && PG.analyzeUrl(location.href).indicators.some(i=>['idn-confusable-brand','idn-mixed-scripts','brand-impersonation','typosquat'].includes(i.id))) add('sensitive-context');
    return [...ids].sort().map(id=>({id,...PG.CONTENT_RULES[id]}));
  }
  PG.formHasSensitive=formHasSensitive;
  PG.safeStructuralText=safeText;
  PG.collectContentIndicators=collectContentIndicators;
})(window);
