const fs = require('fs');
const p = 'dist/index.html';
let s = fs.readFileSync(p, 'utf8');
const ts = Date.now();
s = s.replace(/(src|href)="(\/assets\/[^"?]+)(\?v=\d+)?"/g, (m, attr, path) => `${attr}="${path}?v=${ts}"`);
fs.writeFileSync(p, s);
console.log('inject-version: v=' + ts);
