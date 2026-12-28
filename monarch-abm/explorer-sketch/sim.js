/* sim.js: model core for the migration sketch (no graphics; runs in the browser or in Node).
 *
 * The population is a density on a Lambert azimuthal equal-area grid (20 km cells),
 * so every cell has the same area and cell values are proportional to animals per km².
 *
 * One movement rule drives everything. Each sub-step, migrants in cell i move to one of
 * its 8 neighbours with probability
 *
 *     P(i -> k) ∝ vonMises sector mass(k | heading_i, κ) × habitat(neighbour k)^β
 *
 * applied to the whole population at once (a Markov chain on the grid). Individual agents
 * are sampled from exactly the same probabilities, so the glowing field and the dots are
 * two views of one model, and should agree.
 *
 * This is a toy: populations, habitat layers and parameter values are hypothetical.
 */
(function (root) {
  'use strict';

  // ---- grid (must match build_data.R) --------------------------------------
  const G = { R: 6371.0088, lat0: 40, lon0: -98, cell: 20, x0: -4200, x1: 4200, y0: -3600, y1: 4000 };
  G.nx = Math.round((G.x1 - G.x0) / G.cell);
  G.ny = Math.round((G.y1 - G.y0) / G.cell);
  G.n = G.nx * G.ny;
  const D2R = Math.PI / 180, S0 = Math.sin(G.lat0 * D2R), C0 = Math.cos(G.lat0 * D2R);

  // spherical Lambert azimuthal equal-area projection, km
  function fwd(lon, lat) {
    const p = lat * D2R, dl = (lon - G.lon0) * D2R, cp = Math.cos(p), sp = Math.sin(p), cdl = Math.cos(dl);
    const k = Math.sqrt(2 / (1 + S0 * sp + C0 * cp * cdl));
    return [G.R * k * cp * Math.sin(dl), G.R * k * (C0 * sp - S0 * cp * cdl)];
  }
  function inv(x, y) {
    const rho = Math.hypot(x, y);
    if (rho < 1e-9) return [G.lon0, G.lat0];
    const c = 2 * Math.asin(Math.min(1, rho / (2 * G.R))), sc = Math.sin(c), cc = Math.cos(c);
    return [G.lon0 + Math.atan2(x * sc, rho * C0 * cc - y * S0 * sc) / D2R,
            Math.asin(cc * S0 + (y * sc * C0) / rho) / D2R];
  }
  const cellX = c => G.x0 + (c + 0.5) * G.cell;
  const cellY = r => G.y1 - (r + 0.5) * G.cell;

  // ---- parameters: ranges and meaning (each species sets its own defaults below) ----
  const PARAMS = [
    { id: 'goal', group: 'Navigation', label: 'Compass to goal', min: 0, max: 1, step: 0.05,
      help: '0 = hold a fixed compass heading (vector navigation). 1 = head for the nearest wintering area (true navigation).' },
    { id: 'heading', group: 'Navigation', label: 'Compass heading', min: 120, max: 240, step: 1, unit: '°',
      help: 'Preferred direction, clockwise from true north.' },
    { id: 'kappa', group: 'Navigation', label: 'Heading precision (κ)', min: 0.3, max: 8, step: 0.1,
      help: 'Von Mises concentration of chosen headings. Higher = straighter paths.' },
    { id: 'wind', group: 'Navigation', label: 'Westerly wind drift', min: 0, max: 1, step: 0.05,
      help: 'Eastward push relative to the migrants’ own heading.' },
    { id: 'flightKm', group: 'Movement', label: 'Distance per day', min: 20, max: 240, step: 20, unit: ' km',
      help: 'Ground covered on a migrating day before lingering.' },
    { id: 'linger', group: 'Movement', label: 'Stopover lingering', min: 0, max: 0.9, step: 0.05,
      help: 'Share of migrants that stay put each step in the best habitat.' },
    { id: 'habPull', group: 'Habitat', label: 'Habitat attraction (β)', min: 0, max: 3, step: 0.1,
      help: 'Exponent on habitat quality when choosing the next cell.' },
    { id: 'waterAvoid', group: 'Habitat', label: 'Avoid open ocean', min: 0, max: 1, step: 0.05,
      help: 'Reluctance to fly out over sea; migrants over sea also die faster.' },
    { id: 'winterLat', group: 'Timing', label: 'Winter freeze line', min: 28, max: 42, step: 0.5, unit: '°N',
      help: 'Migrants can settle for winter only south of this. The freeze moves south through autumn.' },
    { id: 'departPeak', group: 'Timing', label: 'Departure peak', min: 5, max: 100, step: 1, date: true,
      help: 'Day most migrants leave the breeding grounds; frozen-out ones leave anyway.' },
    { id: 'departSd', group: 'Timing', label: 'Departure spread', min: 2, max: 30, step: 1, unit: ' days',
      help: 'Standard deviation of departure dates.' },
  ];

  // ---- species: everything that differs between them ----
  // habitat, roost, breed: names of the grid layers (see build_data.R) used for movement, wintering and breeding
  // roostMin: poorest roost quality worth settling in; settleRamp: degrees south of the freeze line for full settling
  // hubs: wintering areas that goal-directed migrants aim for: name, lon, lat, and optionally reach (default 1;
  //       0.5 = only draws migrants that are less than half as far from it as from the others)
  // population: hypothetical size
  const SPECIES = {
    monarch: {
      name: 'Monarchs', noun: 'monarchs', population: 200e6, title: 'Monarch migration sketch',
      blurb: 'Monarch butterflies flowing from their summer range to Mexico and coastal California.',
      habitat: 'mhab', roost: 'mroost', breed: 'mbreed', roostMin: 0.05, settleRamp: 1,
      hubs: [['Oyamel forests', -100.25, 19.6], ['California coast', -120.65, 35.15, 0.5]],
      defaults: { goal: 0.5, heading: 225, kappa: 1.8, wind: 0.2, flightKm: 100, linger: 0.3, habPull: 1.5, waterAvoid: 0.9, winterLat: 39, departPeak: 18, departSd: 10 },
      presets: [['Baseline', {}], ['Compass only', { goal: 0 }], ['Goal-directed', { goal: 1 }],
        ['Windy autumn', { wind: 0.6 }], ['Scattered headings', { kappa: 0.8 }], ['Late start', { departPeak: 45 }]],
      labels: [['Corn Belt', -92, 42], ['Great Lakes', -83.5, 45.3], ['Texas funnel', -98.5, 31], ['Sierra Madre', -101, 25.3],
        ['Oyamel forests', -100.3, 18.2], ['Pismo Beach', -122.6, 34.6]],
      tint: [196, 150, 62], view: [-99, 36],
    },
    waterfowl: {
      name: 'Waterfowl', noun: 'birds', population: 10e6, title: 'Waterfowl flyway sketch',
      blurb: 'A duck population flowing south from its breeding wetlands ahead of the freeze.',
      habitat: 'wet', roost: 'wet', breed: 'wbreed', roostMin: 0.2, settleRamp: 8,
      hubs: [['Louisiana coast', -91.5, 29.8], ['Texas coast', -95.5, 28.8], ['Mississippi valley', -91, 33.5],
        ['Central Valley', -121.6, 38.8], ['Tamaulipas', -97.6, 24.5], ['Chesapeake', -76.3, 38.3], ['Sinaloa', -107.5, 24.5]],
      defaults: { goal: 0.3, heading: 165, kappa: 2.5, wind: 0.2, flightKm: 100, linger: 0.5, habPull: 1.5, waterAvoid: 0.8, winterLat: 37, departPeak: 45, departSd: 14 },
      presets: [['Baseline', {}], ['Compass only', { goal: 0 }], ['Goal-directed', { goal: 1 }],
        ['Windy autumn', { wind: 0.7, kappa: 1.6 }], ['Late, harsh winter', { departPeak: 75, winterLat: 32 }]],
      labels: [['Prairie potholes', -104, 51.5], ['Mississippi valley', -90.5, 35], ['Gulf Coast', -92, 28.4],
        ['Central Valley', -121, 37.2], ['Chesapeake', -74.6, 38.4], ['Hudson Bay', -86, 59.5]],
      tint: [47, 160, 138], view: [-97, 44],
    },
  };
  const DEFAULT_SPECIES = 'monarch';

  // grid.js holds one base64 string per grid row: that row's bytes for each layer in turn
  function decodeGrid(grid) {
    if (grid.rows.length !== G.ny) throw new Error('grid.js has the wrong number of rows');
    const out = Object.fromEntries(grid.layers.map(k => [k, new Uint8Array(G.n)]));
    grid.rows.forEach((str, r) => {
      const b = atob(str);
      grid.layers.forEach((k, j) => { for (let c = 0; c < G.nx; c++) out[k][r * G.nx + c] = b.charCodeAt(j * G.nx + c); });
    });
    return out;
  }

  const SEASON = 150;                 // days, 1 Sep to 28 Jan
  const OCEAN_MORT = 0.006;           // per sub-step over open ocean
  const DAILY_MORT = 0.0004;          // background, per day
  const SETTLE = 0.3;                 // max per-sub-step chance of settling at a wintering site
  const DIRS = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]]; // N, NE, E … NW (row, col)
  const MOVE = DIRS.map(([r, c]) => (r && c ? Math.SQRT1_2 : 1)); // diagonal hops are √2 longer: take them less often so speed is direction-independent

  const MONTHS = [['Sep', 30], ['Oct', 31], ['Nov', 30], ['Dec', 31], ['Jan', 31], ['Feb', 28]];
  function dayLabel(d) {
    d = Math.floor(d);
    for (const [m, len] of MONTHS) { if (d < len) return `${m} ${d + 1}`; d -= len; }
    return 'Mar 1';
  }
  const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const freezeLat = (day, winterLat) => 66 - (66 - winterLat) * smooth(day / 135);
  function normCdf(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }
  function rng(seed) { // mulberry32: small, fast, seedable, so runs are reproducible
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class Model {
    constructor(layers, species = DEFAULT_SPECIES, params = {}, nAgents = 3000, seed = 7) {
      const n = G.n;
      this.layers = layers;
      this.type = layers.type;
      this.lat = new Float32Array(n); this.lon = new Float32Array(n); this.north = new Float32Array(n);
      for (let r = 0, i = 0; r < G.ny; r++) for (let c = 0; c < G.nx; c++, i++) {
        const x = cellX(c), y = cellY(r), [lon, lat] = inv(x, y), [x2, y2] = fwd(lon, lat + 0.05);
        this.lat[i] = lat; this.lon[i] = lon;
        this.north[i] = Math.atan2(x2 - x, y2 - y) / D2R; // grid bearing of true north
      }
      for (const k of ['breed', 'mig', 'win', 'buf', 'qual', 'roost', 'qualNow', 'pull', 'settle', 'init', 'exit']) this[k] = new Float32Array(n);
      this.P = new Float32Array(n * 8);
      this.hbin = new Uint16Array(n);
      this.cum = new Float64Array(n);
      this.seed = seed;
      this.nA = nAgents;
      this.ar = new Int32Array(nAgents); this.ac = new Int32Array(nAgents);
      this.jx = new Float32Array(nAgents); this.jy = new Float32Array(nAgents);
      this.as = new Uint8Array(nAgents); this.adep = new Float32Array(nAgents); // state: 0 breeding, 1 migrating, 2 wintering, 3 dead
      this.setSpecies(species, params);
    }

    // switch species: load its layers and defaults, then restart the season
    setSpecies(id, params = {}) {
      const sp = SPECIES[id], { layers, qual, roost, init, cum } = this;
      this.species = id; this.sp = sp;
      this.p = { ...sp.defaults, ...params };
      let s = 0, mx = 0;
      for (let i = 0; i < G.n; i++) {
        qual[i] = layers[sp.habitat][i] / 255; roost[i] = layers[sp.roost][i] / 255;
        init[i] = layers[sp.breed][i]; s += init[i];
      }
      for (let i = 0, a = 0; i < G.n; i++) { init[i] /= s; mx = Math.max(mx, init[i]); a += init[i]; cum[i] = a; }
      this.initMax = mx;
      this.buildDirTable();
      this.reset();
    }

    // T[bin*8 + k] = probability mass of a von Mises(heading = bin°, κ) in the 45° sector around direction k
    buildDirTable() {
      const k = this.p.kappa, T = (this.T = new Float32Array(360 * 8));
      for (let b = 0; b < 360; b++) {
        let tot = 0;
        for (let s = 0; s < 8; s++) {
          let m = 0;
          for (let j = 0; j < 45; j++) m += Math.exp(k * (Math.cos((45 * s - 22 + j - b) * D2R) - 1));
          T[b * 8 + s] = m; tot += m;
        }
        for (let s = 0; s < 8; s++) T[b * 8 + s] /= tot;
      }
      this.kappaBuilt = k;
    }

    // heading of each cell: blend of compass heading, direction to the nearest wintering hub, and wind
    buildHeadings() {
      const { goal: g, heading, wind, winterLat } = this.p, { north, hbin, sp } = this;
      let hubs = sp.hubs.filter(h => h[2] < winterLat + 1.5);
      if (!hubs.length) hubs = sp.hubs;
      const hxy = hubs.map(h => [...fwd(h[1], h[2]), h[3] || 1]);
      for (let r = 0, i = 0; r < G.ny; r++) for (let c = 0; c < G.nx; c++, i++) {
        const x = cellX(c), y = cellY(r);
        let best = Infinity, dist = 0, gx = 0, gy = 0;
        for (const [hx, hy, reach] of hxy) {
          const d = Math.hypot(hx - x, hy - y);
          if (d / reach < best) { best = d / reach; dist = d; gx = hx - x; gy = hy - y; }
        }
        if (dist > 30) { gx /= dist; gy /= dist; } else { gx = gy = 0; }
        const a = (heading + north[i]) * D2R, w = (90 + north[i]) * D2R;
        const vx = (1 - g) * Math.sin(a) + g * gx + wind * Math.sin(w);
        const vy = (1 - g) * Math.cos(a) + g * gy + wind * Math.cos(w);
        hbin[i] = ((Math.round(Math.atan2(vx, vy) / D2R) % 360) + 360) % 360;
      }
      this.headDirty = false;
    }

    // transition probabilities to the 8 neighbours (what's left over stays put)
    buildTransitions() {
      const { habPull: b, linger, waterAvoid, winterLat } = this.p, { roostMin, settleRamp } = this.sp;
      const { type, qual, roost, lat, qualNow, pull, settle, exit, P, T, hbin } = this, nx = G.nx, fz = this.freezeLat;
      const plain = Math.pow(0.23, b), oceanW = plain * (1 - 0.97 * waterAvoid);
      for (let i = 0; i < G.n; i++) {
        const land = type[i] !== 0;
        qualNow[i] = land ? (lat[i] < fz ? qual[i] : 0.15 * qual[i]) : 0; // frozen ground is poor habitat
        pull[i] = land ? Math.pow(0.15 + qualNow[i], b) : oceanW;
        // settling gets likelier the farther south of the freeze line a site is
        settle[i] = land && roost[i] > roostMin ? SETTLE * roost[i] * smooth((winterLat - lat[i]) / settleRamp) : 0;
      }
      // the map edge is open: migrants heading off the grid leave the model (counted as lost)
      const w = new Float64Array(8), out = new Uint8Array(8);
      for (let r = 0, i = 0; r < G.ny; r++) for (let c = 0; c < G.nx; c++, i++) {
        const base = hbin[i] * 8, lin = linger * qualNow[i];
        let tot = 0, ex = 0;
        for (let k = 0; k < 8; k++) {
          const rr = r + DIRS[k][0], cc = c + DIRS[k][1];
          out[k] = rr < 0 || rr >= G.ny || cc < 0 || cc >= nx ? 1 : 0;
          w[k] = T[base + k] * (out[k] ? oceanW : pull[rr * nx + cc]);
          tot += w[k];
        }
        for (let k = 0; k < 8; k++) {
          const q = tot > 0 ? ((1 - lin) * MOVE[k] * w[k]) / tot : 0;
          if (out[k]) { ex += q; P[i * 8 + k] = 0; } else P[i * 8 + k] = q;
        }
        exit[i] = ex;
      }
      this.transDirty = false;
    }

    setParams(q) {
      const old = this.p;
      this.p = { ...old, ...q };
      if (this.p.kappa !== this.kappaBuilt) this.buildDirTable();
      if (['goal', 'heading', 'wind', 'winterLat'].some(k => this.p[k] !== old[k])) this.headDirty = true;
      this.transDirty = true;
      // new departure schedule: redraw waiting agents' dates from it, given they haven't left yet
      if (this.p.departPeak !== old.departPeak || this.p.departSd !== old.departSd) {
        for (let a = 0; a < this.nA; a++) if (this.as[a] === 0) this.adep[a] = this.drawDeparture(this.day);
      }
    }
    // departure day from the normal distribution, given it isn't before day `from` (as in the field's hazard)
    drawDeparture(from) {
      const { p, rand: rnd } = this;
      let t = from, tries = 0;
      do {
        t = p.departPeak + p.departSd * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
      } while (t < from && ++tries < 200);
      return Math.max(t, from);
    }
    ensure() {
      if (this.headDirty) this.buildHeadings();
      if (this.transDirty) this.buildTransitions();
    }

    reset() {
      const rnd = (this.rand = rng(this.seed));
      this.day = 0; this.lost = 0;
      this.freezeLat = freezeLat(0, this.p.winterLat);
      this.breed.set(this.init); this.mig.fill(0); this.win.fill(0);
      const { cum } = this, nx = G.nx;
      for (let a = 0; a < this.nA; a++) {
        const u = rnd() * cum[G.n - 1];
        let lo = 0, hi = G.n - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < u) lo = mid + 1; else hi = mid; }
        this.ar[a] = Math.floor(lo / nx); this.ac[a] = lo % nx;
        this.jx[a] = rnd(); this.jy[a] = rnd();
        this.adep[a] = this.drawDeparture(0);
        this.as[a] = 0;
      }
      this.headDirty = this.transDirty = true;
      this.history = [this.totals()];
    }

    stepDay() {
      if (this.day >= SEASON) return false;
      const { p, lat, breed, mig } = this, d = this.day, rnd = this.rand;
      const fz = freezeLat(d, p.winterLat);
      if (Math.abs(fz - this.freezeLat) > 0.25) { this.freezeLat = fz; this.transDirty = true; }
      this.ensure();

      // departures: daily hazard of a normal departure-date distribution; frozen-out animals leave now
      const z0 = (d - p.departPeak) / p.departSd, z1 = (d + 1 - p.departPeak) / p.departSd;
      const surv = 1 - normCdf(z0), h = surv > 1e-9 ? (normCdf(z1) - normCdf(z0)) / surv : 1;
      for (let i = 0; i < G.n; i++) {
        const b = breed[i];
        if (b > 0) { const t = b * (lat[i] > this.freezeLat ? 1 : h); breed[i] -= t; mig[i] += t; }
      }
      for (let a = 0; a < this.nA; a++) {
        if (this.as[a] === 0 && (this.adep[a] < d + 1 || lat[this.ar[a] * G.nx + this.ac[a]] > this.freezeLat)) this.as[a] = 1;
      }

      const steps = Math.max(1, Math.round(p.flightKm / G.cell));
      for (let s = 0; s < steps; s++) { this.flow(); this.moveAgents(); }

      // background mortality
      let dead = 0;
      for (const arr of [this.breed, this.mig, this.win]) {
        for (let i = 0; i < G.n; i++) { const t = arr[i] * DAILY_MORT; arr[i] -= t; dead += t; }
      }
      this.lost += dead;
      for (let a = 0; a < this.nA; a++) if (this.as[a] < 3 && rnd() < DAILY_MORT) this.as[a] = 3;

      this.day++;
      this.history.push(this.totals());
      return true;
    }

    // one sub-step of the population field: settle, ocean losses, then move
    flow() {
      const { mig, buf, P, settle, win, type, exit } = this, nx = G.nx;
      const off = DIRS.map(([r, c]) => r * nx + c);
      buf.fill(0);
      let lost = 0;
      for (let i = 0; i < G.n; i++) {
        let m = mig[i];
        if (m === 0) continue;
        const s = settle[i];
        if (s) { const t = m * s; win[i] += t; m -= t; }
        if (type[i] === 0) { const t = m * OCEAN_MORT; lost += t; m -= t; }
        let moved = exit[i];
        lost += m * moved;
        for (let k = 0, b = i * 8; k < 8; k++) {
          const q = P[b + k];
          if (q) { buf[i + off[k]] += m * q; moved += q; }
        }
        buf[i] += m * (1 - moved);
      }
      this.buf = mig; this.mig = buf; this.lost += lost;
    }

    // the same sub-step for individual agents, sampling from the same probabilities
    moveAgents() {
      const { P, settle, type, as, ar, ac, exit } = this, nx = G.nx, rnd = this.rand;
      for (let a = 0; a < this.nA; a++) {
        if (as[a] !== 1) continue;
        const i = ar[a] * nx + ac[a];
        if (settle[i] && rnd() < settle[i]) { as[a] = 2; continue; }
        if (type[i] === 0 && rnd() < OCEAN_MORT) { as[a] = 3; continue; }
        const u = rnd();
        let acc = exit[i];
        if (u < acc) { as[a] = 3; continue; } // flew off the map
        for (let k = 0, b = i * 8; k < 8; k++) {
          acc += P[b + k];
          if (u < acc) { ar[a] += DIRS[k][0]; ac[a] += DIRS[k][1]; break; }
        }
      }
    }

    totals() {
      let b = 0, m = 0, w = 0;
      for (let i = 0; i < G.n; i++) { b += this.breed[i]; m += this.mig[i]; w += this.win[i]; }
      const c = [0, 0, 0, 0];
      for (let a = 0; a < this.nA; a++) c[this.as[a]]++;
      return { day: this.day, breed: b, mig: m, win: w, lost: this.lost, agents: c.map(v => v / this.nA) };
    }

    agentLonLat(a) {
      return inv(G.x0 + (this.ac[a] + this.jx[a]) * G.cell, G.y1 - (this.ar[a] + this.jy[a]) * G.cell);
    }
  }

  const api = { G, fwd, inv, decodeGrid, Model, PARAMS, SPECIES, DEFAULT_SPECIES, SEASON, dayLabel, freezeLat };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Flyway = api;
})(typeof self !== 'undefined' ? self : this);
