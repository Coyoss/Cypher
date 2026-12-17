/** Local IDN inspection. RFC 3492 decoder; UTS #39-inspired skeleton and script checks. */
(function (global) {
  "use strict";
  const PG = global.Cypher = global.Cypher || {};
  function decodeLabel(label) {
    if (!label.startsWith('xn--')) return label;
    if (label.length > 63) return label;
    const input = label.slice(4), last = input.lastIndexOf('-');
    const out = last < 0 ? [] : Array.from(input.slice(0,last), c => c.codePointAt(0));
    let pos = last + 1, n = 128, i = 0, bias = 72;
    function adapt(delta, count, first) {
      delta = Math.floor(delta / (first ? 700 : 2));
      delta += Math.floor(delta / count);
      let k = 0;
      while (delta > 455) { delta = Math.floor(delta / 35); k += 36; }
      return k + Math.floor(36 * delta / (delta + 38));
    }
    while (pos < input.length) {
      const old = i; let w = 1;
      for (let k = 36; ; k += 36) {
        const c = input.charCodeAt(pos++);
        const digit = c >= 97 && c <= 122 ? c-97 : c >= 48 && c <= 57 ? c-22 : 36;
        if (digit >= 36 || !Number.isSafeInteger(i + digit*w)) return label;
        i += digit*w;
        const t = Math.max(1, Math.min(26, k-bias));
        if (digit < t) break;
        w *= 36-t;
        if (!Number.isSafeInteger(w)) return label;
      }
      bias = adapt(i-old, out.length+1, old===0);
      n += Math.floor(i/(out.length+1)); i %= out.length+1;
      if (n > 0x10ffff || (n>=0xd800 && n<=0xdfff)) return label;
      out.splice(i++,0,n);
    }
    return String.fromCodePoint(...out);
  }
  function skeleton(text) {
    return Array.from(text.normalize('NFD'), c => PG.CONFUSABLES[c] ?? c).join('').normalize('NFD');
  }
  const scripts = ['Latin','Cyrillic','Arabic','Greek','Hebrew','Han','Hiragana','Katakana','Hangul','Bopomofo','Devanagari','Bengali','Thai','Armenian','Georgian','Tamil','Telugu','Gujarati','Gurmukhi','Kannada','Malayalam','Sinhala','Ethiopic','Myanmar','Khmer','Lao','Tibetan'];
  const patterns = scripts.map(s => [s,new RegExp('\\p{Script_Extensions='+s+'}','u')]);
  function scriptSet(label) {
    const result = new Set();
    for (const c of label) {
      if (!/\p{Letter}|\p{Number}/u.test(c) || /[0-9]/.test(c)) continue;
      if (/\p{Script=Common}|\p{Script=Inherited}/u.test(c)) continue;
      const script = patterns.find(([,p])=>p.test(c));
      result.add(script ? script[0] : 'Other');
    }
    return result;
  }
  function mixed(set) {
    if(set.size<=1) return false;
    // Common combinations for Japanese, Chinese and Korean identifiers.
    return ![['Han','Hiragana','Katakana','Latin'],['Han','Bopomofo','Latin'],['Han','Hangul','Latin']].some(group=>[...set].every(s=>group.includes(s)));
  }
  const genericLabels = new Set(['www','web','m','mail','login','account','accounts','api','cdn','app','auth','secure','shop','blog','support','portal']);
  let brandIndex = null;
  function inspect(host, suffix, brands) {
    const labels = host.split('.');
    const decoded = labels.map(decodeLabel);
    const idn = labels.some((l,i)=>l!==decoded[i]);
    if (!idn) return {idn:false};
    const significant = decoded.slice(0, Math.max(0,labels.length-suffix.split('.').length));
    const sets = significant.map(scriptSet);
    const combined = new Set();
    significant.forEach((l,i)=>{if(!genericLabels.has(l)) for(const s of sets[i]) combined.add(s);});
    const mixedScripts = sets.some(mixed) || mixed(combined);
    if (!brandIndex) {
      brandIndex = new Map();
      for (const [brand, official] of brands) {
        const k=skeleton(brand);
        if (!brandIndex.has(k)) brandIndex.set(k,{brand,official});
      }
    }
    let confusable = null, asciiLookalike = false;
    for (const label of significant) {
      if (/^[\x00-\x7f]+$/.test(label)) continue;
      const key = skeleton(label);
      if (/^[a-z0-9-]+$/i.test(key) && key !== label) asciiLookalike = true;
      // U+04CF has a documented ICU skeleton of i; the vertical glyph may also resemble l.
      // Test this conservative visual alternative only against known brands.
      const hit=brandIndex.get(key) || (label.includes("\u04cf") ? brandIndex.get(skeleton(label.replace(/\u04cf/g,"l"))) : null);
      if(hit && label!==hit.brand && !confusable) confusable=hit;
    }
    return {idn, mixedScripts, confusable, asciiLookalike};
  }
  PG.inspectUnicodeDomain=inspect;
  PG.decodeIdnLabel=decodeLabel;
  PG.unicodeSkeleton=skeleton;
})(typeof self!=="undefined"?self:this);
