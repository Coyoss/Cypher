/**
 * lib/levenshtein.js
 * Distância de edição (Levenshtein) usada pelo Analisador de URLs para
 * detectar domínios visualmente semelhantes a domínios legítimos
 * (typosquatting), conforme seção 4.8 do TCC.
 */
(function (global) {
  "use strict";

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;

    let prevRow = new Array(b.length + 1);
    let currRow = new Array(b.length + 1);

    for (let j = 0; j <= b.length; j++) prevRow[j] = j;

    for (let i = 1; i <= a.length; i++) {
      currRow[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        currRow[j] = Math.min(
          currRow[j - 1] + 1,      // inserção
          prevRow[j] + 1,          // remoção
          prevRow[j - 1] + cost    // substituição
        );
      }
      [prevRow, currRow] = [currRow, prevRow];
    }
    return prevRow[b.length];
  }

  global.Cypher = global.Cypher || {};
  global.Cypher.levenshtein = levenshtein;
})(typeof self !== "undefined" ? self : this);
