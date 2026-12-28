// Headless check of the model core: speed, mass conservation, agents vs. field, where animals end up.
// Usage: node test_sim.js [species] [parameter=value ...]     e.g. node test_sim.js monarch goal=1
const fs = require('fs');
const path = require('path');
const F = require('./sim.js');

const window = {};
new Function('window', fs.readFileSync(path.join(__dirname, 'grid.js'), 'utf8'))(window);
const layers = F.decodeGrid(window.FLYWAY_GRID);
const args = process.argv.slice(2);
const chosen = args.filter(a => F.SPECIES[a]);
const params = Object.fromEntries(args.filter(a => a.includes('=')).map(a => { const [k, v] = a.split('='); return [k, Number(v)]; }));
const pct = v => (100 * v).toFixed(1).padStart(5);

for (const id of chosen.length ? chosen : Object.keys(F.SPECIES)) {
  const m = new F.Model(layers, id, params, 3000);
  console.log(`\n=== ${F.SPECIES[id].name}  ${JSON.stringify(m.p)}`);
  console.log(' day  date   | field: breed   mig   win  lost | agents: breed   mig   win  lost');
  let worstMass = 0, worstGap = 0;
  const t = Date.now();
  while (m.day < F.SEASON) {
    m.stepDay();
    const s = m.history[m.history.length - 1], a = s.agents, f = [s.breed, s.mig, s.win, s.lost];
    worstMass = Math.max(worstMass, Math.abs(f[0] + f[1] + f[2] + f[3] - 1));
    f.forEach((v, k) => { worstGap = Math.max(worstGap, Math.abs(v - a[k])); });
    if (m.day % 15 === 0) console.log(`${String(m.day).padStart(4)}  ${F.dayLabel(m.day).padEnd(6)} |  ${f.map(pct).join(' ')} |  ${a.map(pct).join(' ')}`);
  }
  console.log(`${((Date.now() - t) / F.SEASON).toFixed(1)} ms/day | worst mass error ${worstMass.toExponential(1)} | worst agents-vs-field gap ${pct(worstGap).trim()} points`);
  // wintering share by nearest hub
  const share = {};
  for (let i = 0; i < F.G.n; i++) {
    if (!m.win[i]) continue;
    const [x, y] = F.fwd(m.lon[i], m.lat[i]);
    let best = Infinity, name = '';
    for (const [n, lon, lat] of F.SPECIES[id].hubs) { const [hx, hy] = F.fwd(lon, lat), d = Math.hypot(hx - x, hy - y); if (d < best) { best = d; name = n; } }
    share[name] = (share[name] || 0) + m.win[i];
  }
  console.log('wintering nearest to: ' + Object.entries(share).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v).trim()}%`).join(' | '));
}
