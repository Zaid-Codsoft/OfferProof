'use strict';
// Builds dist/index.html: one self-contained file with the engine, proof module and app inlined.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = read('page.html');
for (const [mark, file] of [['/*ENGINE*/', 'engine.js'], ['/*PROOF*/', 'proof.js'], ['/*APP*/', 'app.js']]) {
  if (!html.includes(mark)) throw new Error('Missing marker ' + mark);
  const src = read(file);
  if (src.includes('</script')) throw new Error(file + ' contains </script');
  html = html.replace(mark, () => src);
}
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), html);
// docs/ is the GitHub Pages copy (Pages can only serve / or /docs).
fs.mkdirSync(path.join(__dirname, 'docs'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'docs', 'index.html'), html);
fs.writeFileSync(path.join(__dirname, 'docs', '.nojekyll'), '');
console.log('dist/index.html', html.length, 'bytes');
