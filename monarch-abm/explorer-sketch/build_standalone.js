// build_standalone.js: packs the sketch into one HTML file that runs offline in any browser.
// Usage: node build_standalone.js  ->  standalone/migration-sketch.html
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

let html = read('index.html');

// inline every <script src="..."></script>
html = html.replace(/<script src="([^"]+)"><\/script>/g, (tag, src) => {
  const js = read(src);
  if (/<\/script/i.test(js)) throw new Error(`${src} contains "</script" and cannot be inlined`);
  return `<script>\n${js}\n</script>`;
});

// embed the font
const font = fs.readFileSync(path.join(dir, 'lib/hanken-grotesk-latin.woff2')).toString('base64');
html = html.replace(/url\(lib\/hanken-grotesk-latin\.woff2\)/g, () => `url(data:font/woff2;base64,${font})`);

// nothing may still point at another file
const head = html.slice(0, html.indexOf('<script>'));
const leftover = head.match(/(src|href)="(?!data:|#)[^"]*"|url\((?!data:)[^)]*\)/g);
if (leftover) throw new Error(`still references other files: ${leftover.join(', ')}`);

fs.mkdirSync(path.join(dir, 'standalone'), { recursive: true });
const out = path.join(dir, 'standalone', 'migration-sketch.html');
fs.writeFileSync(out, html);
console.log(`wrote ${path.relative(dir, out)} (${(fs.statSync(out).size / 1e6).toFixed(2)} MB)`);
