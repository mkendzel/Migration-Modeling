/* app.js: globe rendering and controls for the migration sketch. The model itself lives in sim.js. */
{
  const F = window.Flyway, G = F.G, D2R = Math.PI / 180;
  const $ = id => document.getElementById(id);
  const status = $('status');
  const SKY = [143, 211, 255], PINK = [255, 92, 138];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEY = 'migration-sketch-v1';      // remembers slider settings, per species

  // ---------- controls, rendered from the model's parameter table ----------
  const groups = [...new Set(F.PARAMS.map(p => p.group))];
  $('controls').innerHTML = groups.map(g => `<fieldset><legend>${g}</legend>${F.PARAMS.filter(p => p.group === g).map(p => `
    <label class="ctl" for="p-${p.id}"><span>${p.label}</span><output id="o-${p.id}"></output>
      <input type="range" id="p-${p.id}" min="${p.min}" max="${p.max}" step="${p.step}">
      <small>${p.help}</small></label>`).join('')}</fieldset>`).join('');

  $('species').innerHTML = Object.entries(F.SPECIES).map(([id, sp]) => `<button type="button" data-id="${id}">${sp.name}</button>`).join('');

  const fmt = (p, v) => {
    if (p.date) return F.dayLabel(v);
    const dec = p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0;
    return Number(v).toFixed(dec) + (p.unit || '');
  };
  const showVal = id => { const p = F.PARAMS.find(q => q.id === id); $('o-' + id).textContent = fmt(p, $('p-' + id).value); };
  const setSliders = q => F.PARAMS.forEach(p => { $('p-' + p.id).value = q[p.id]; showVal(p.id); });

  function loadAll() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function loadSaved(species) {           // known parameters with usable values only
    const q = loadAll()[species] || {};
    return Object.fromEntries(F.PARAMS.filter(p => Number.isFinite(q[p.id])).map(p => [p.id, q[p.id]]));
  }
  function save(species, p) {
    try { localStorage.setItem(KEY, JSON.stringify({ ...loadAll(), [species]: p })); } catch (e) { /* storage unavailable: fine */ }
  }

  // ---------- data: grid.js and earth.js (written by build_data.R) are loaded as plain scripts,
  // so the page works when opened straight from disk, with no server and no internet ----------
  function start() {
    if (!window.THREE || !THREE.OrbitControls) { status.textContent = 'Could not load the 3D library (lib/three.min.js).'; return; }
    if (!window.FLYWAY_GRID || !window.FLYWAY_EARTH) { status.textContent = 'Map data missing: run build_data.R to make grid.js and earth.js.'; return; }
    try { build(F.decodeGrid(window.FLYWAY_GRID), window.FLYWAY_EARTH); }
    catch (err) { status.textContent = 'Could not start the model (' + err.message + ').'; }
  }

  function build(layers, earthUri) {
    const query = new URLSearchParams(location.search);     // testing aids: ?species=waterfowl&day=60
    const first = F.SPECIES[query.get('species')] ? query.get('species') : F.DEFAULT_SPECIES;
    const model = new F.Model(layers, first, loadSaved(first), 3000);

    // ---------- three.js scene ----------
    const canvas = $('globe'), stage = $('stage');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
    scene.add(camera);
    const sun = new THREE.DirectionalLight(0xffffff, 0.55);
    sun.position.set(-1.6, 1.3, 2);
    camera.add(sun);
    scene.add(new THREE.AmbientLight(0xffffff, 0.78));

    const xyz = (lon, lat, r) => {
      const ph = (lon + 180) * D2R, th = lat * D2R;
      return new THREE.Vector3(-Math.cos(ph) * Math.cos(th) * r, Math.sin(th) * r, Math.sin(ph) * Math.cos(th) * r);
    };

    // Earth
    const earthTex = new THREE.TextureLoader().load(earthUri);
    earthTex.encoding = THREE.sRGBEncoding;
    earthTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 160, 110), new THREE.MeshLambertMaterial({ map: earthTex })));

    // atmosphere rim
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.07, 96, 64), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ float i = pow(clamp(0.66 - dot(vN, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 3.0); gl_FragColor = vec4(0.56, 0.83, 1.0, 1.0) * min(i, 0.9); }',
      side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    })));

    // population field: a sphere patch whose texture is repainted from the model each simulated day
    const TX = { lon0: -180, lon1: -30, lat0: -2, lat1: 82, res: 0.15 };
    const TW = Math.round((TX.lon1 - TX.lon0) / TX.res), TH = Math.round((TX.lat1 - TX.lat0) / TX.res);
    const texIdx = new Int32Array(TW * TH);
    for (let j = 0, q = 0; j < TH; j++) {                       // row 0 = southern edge
      const lat = TX.lat0 + (j + 0.5) * TX.res;
      for (let i = 0; i < TW; i++, q++) {
        const [x, y] = F.fwd(TX.lon0 + (i + 0.5) * TX.res, lat);
        const c = Math.floor((x - G.x0) / G.cell), r = Math.floor((G.y1 - y) / G.cell);
        texIdx[q] = c >= 0 && c < G.nx && r >= 0 && r < G.ny ? r * G.nx + c : -1;
      }
    }
    const texData = new Uint8Array(TW * TH * 4);
    const fieldTex = new THREE.DataTexture(texData, TW, TH, THREE.RGBAFormat);
    fieldTex.magFilter = fieldTex.minFilter = THREE.LinearFilter;
    fieldTex.encoding = THREE.sRGBEncoding;
    scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(1.0015, 300, 170, (TX.lon0 + 180) * D2R, (TX.lon1 - TX.lon0) * D2R, (90 - TX.lat1) * D2R, (TX.lat1 - TX.lat0) * D2R),
      new THREE.MeshBasicMaterial({ map: fieldTex, transparent: true, depthWrite: false })));

    // population colour over a habitat tint
    const LOGK = Math.log1p(400);
    const tintA = Float32Array.from({ length: 256 }, (_, k) => 0.75 * Math.pow(k / 255, 1.3));
    function paintField() {
      const { mig, breed, win, qualNow } = model, ref = model.initMax, tint = model.sp.tint;
      for (let q = 0, o = 0; q < texIdx.length; q++, o += 4) {
        const i = texIdx[q];
        const mv = i < 0 ? 0 : mig[i], tot = i < 0 ? 0 : mv + breed[i] + win[i];
        const ha = i < 0 ? 0 : tintA[(qualNow[i] * 255) | 0];
        if (tot < ref * 2e-3) {
          texData[o] = tint[0]; texData[o + 1] = tint[1]; texData[o + 2] = tint[2]; texData[o + 3] = 255 * ha;
          continue;
        }
        const t = Math.min(1, Math.log1p((tot / ref) * 400) / LOGK), f = mv / tot, wv = t * t * t * t * 0.55;
        const s = Math.min(1, Math.max(0, (t - 0.1) / 0.45)), pa = 0.94 * s * s * (3 - 2 * s);
        const under = ha * (1 - pa), a = pa + under;
        for (let k = 0; k < 3; k++) {
          const c = SKY[k] + (PINK[k] - SKY[k]) * f;
          texData[o + k] = a > 0 ? ((c + (255 - c) * wv) * pa + tint[k] * under) / a : 0;
        }
        texData[o + 3] = 255 * a;
      }
      fieldTex.needsUpdate = true;
    }

    // individual animals
    const NA = model.nA, prev = new Float32Array(NA * 3), next = new Float32Array(NA * 3);
    const pGeo = new THREE.BufferGeometry();
    const pPos = new THREE.BufferAttribute(new Float32Array(NA * 3), 3), pCol = new THREE.BufferAttribute(new Float32Array(NA * 3), 3);
    pGeo.setAttribute('position', pPos); pGeo.setAttribute('color', pCol);
    const dot = document.createElement('canvas');
    dot.width = dot.height = 64;
    const dctx = dot.getContext('2d'), grad = dctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,.9)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = grad; dctx.fillRect(0, 0, 64, 64);
    scene.add(new THREE.Points(pGeo, new THREE.PointsMaterial({
      size: 0.014, sizeAttenuation: true, vertexColors: true, map: new THREE.CanvasTexture(dot),
      transparent: true, depthWrite: false, alphaTest: 0.05,
    })));
    const COLS = [[0.55, 0.7, 0.8], [1, 0.75, 0.82], [0.6, 0.86, 1], [0, 0, 0]];
    function placeAgents(first) {
      if (!first) prev.set(next);
      for (let a = 0; a < NA; a++) {
        const st = model.as[a], o = a * 3;
        if (st === 3) { next[o] = next[o + 1] = next[o + 2] = 0; prev[o] = prev[o + 1] = prev[o + 2] = 0; }
        else {
          const [lon, lat] = model.agentLonLat(a), v = xyz(lon, lat, 1.006);
          next[o] = v.x; next[o + 1] = v.y; next[o + 2] = v.z;
          if (first || (prev[o] === 0 && prev[o + 1] === 0 && prev[o + 2] === 0)) { prev[o] = v.x; prev[o + 1] = v.y; prev[o + 2] = v.z; }
        }
        pCol.array[o] = COLS[st][0]; pCol.array[o + 1] = COLS[st][1]; pCol.array[o + 2] = COLS[st][2];
      }
      pCol.needsUpdate = true;
    }
    function lerpAgents(t) {
      const arr = pPos.array;
      for (let k = 0; k < arr.length; k++) arr[k] = prev[k] + (next[k] - prev[k]) * t;
      pPos.needsUpdate = true;
    }

    // freeze line
    const fzMat = new THREE.LineDashedMaterial({ color: 0xd8f1ff, dashSize: 0.018, gapSize: 0.012, transparent: true, opacity: 0.75 });
    let fzLine = null, fzShown = null;
    function drawFreeze() {
      const lat = Math.round(model.freezeLat * 10) / 10;
      if (lat === fzShown) return;
      fzShown = lat;
      if (fzLine) { scene.remove(fzLine); fzLine.geometry.dispose(); }
      const pts = [];
      for (let lon = -168; lon <= -50; lon += 1) pts.push(xyz(lon, lat, 1.003));
      fzLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), fzMat);
      fzLine.computeLineDistances();
      scene.add(fzLine);
    }

    // place labels
    let labelEls = [];
    function setLabels() {
      $('labels').innerHTML = model.sp.labels.map(l => `<span>${l[0]}</span>`).join('') + '<span class="fz"></span>';
      labelEls = [...$('labels').children];
    }
    const tmp = new THREE.Vector3(), camDir = new THREE.Vector3();
    function placeLabels(w, h) {
      camDir.copy(camera.position).normalize();
      const all = model.sp.labels.map(l => [l[1], l[2]]).concat([[-63, model.freezeLat + 1.2]]);
      all.forEach(([lon, lat], k) => {
        const p = xyz(lon, lat, 1.01), el = labelEls[k];
        const vis = p.clone().normalize().dot(camDir);
        if (vis < 0.25) { el.style.display = 'none'; return; }
        tmp.copy(p).project(camera);
        el.style.display = '';
        el.style.left = ((tmp.x + 1) / 2) * w + 'px';
        el.style.top = ((1 - tmp.y) / 2) * h + 'px';
        el.style.opacity = Math.min(1, (vis - 0.25) * 4);
      });
      labelEls[labelEls.length - 1].textContent = `Freeze line ${model.freezeLat.toFixed(0)}°N`;
    }

    // ---------- readouts ----------
    const chart = $('chart'), cctx = chart.getContext('2d');
    function drawChart() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), w = chart.clientWidth, h = chart.clientHeight;
      if (chart.width !== Math.round(w * dpr)) { chart.width = Math.round(w * dpr); chart.height = Math.round(h * dpr); }
      cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cctx.clearRect(0, 0, w, h);
      const H = model.history, xs = d => (d / F.SEASON) * w;
      const layers = [['win', '#8fd3ff'], ['mig', '#ff5c8a'], ['breed', '#cfe6f5'], ['lost', '#5d6b78']];
      const base = new Float64Array(H.length);
      for (const [k, col] of layers) {
        cctx.beginPath();
        H.forEach((s, j) => cctx.lineTo(xs(s.day), h - (base[j] + s[k]) * h));
        for (let j = H.length - 1; j >= 0; j--) cctx.lineTo(xs(H[j].day), h - base[j] * h);
        cctx.closePath(); cctx.fillStyle = col; cctx.globalAlpha = k === 'breed' ? 0.55 : 0.9; cctx.fill();
        H.forEach((s, j) => { base[j] += s[k]; });
      }
      cctx.globalAlpha = 1;
    }
    const pct = v => (v * 100).toFixed(1) + '%';
    const count = v => { const n = v * model.sp.population; return (n >= 1e6 ? (n / 1e6).toFixed(1) + ' million ' : Math.round(n / 1e3) + ' thousand ') + model.sp.noun; };
    function readouts() {
      const s = model.history[model.history.length - 1];
      for (const k of ['mig', 'win', 'breed', 'lost']) { $('r-' + k).textContent = pct(s[k]); $('n-' + k).textContent = count(s[k]); }
      $('date').textContent = F.dayLabel(model.day);
      $('dayline').textContent = `Day ${model.day} of ${F.SEASON}`;
      $('agree').textContent = `Dots: 3,000 sampled ${model.sp.noun}. Migrating ${pct(s.agents[1])} vs field ${pct(s.mig)}, wintering ${pct(s.agents[2])} vs ${pct(s.win)}.`;
      drawChart();
    }

    // ---------- interaction ----------
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
    controls.minDistance = 1.3; controls.maxDistance = 7; controls.zoomSpeed = 0.7;

    let playing = !reduced, pace = Number($('pace').value), acc = 0, last = performance.now();
    const playBtn = $('play');
    const setPlaying = v => { playing = v; playBtn.textContent = v ? 'Pause' : (model.day >= F.SEASON ? 'Play again' : 'Play'); };
    playBtn.addEventListener('click', () => {
      if (model.day >= F.SEASON) { restart(); setPlaying(true); } else setPlaying(!playing);
    });
    $('restart').addEventListener('click', () => { restart(); });
    $('pace').addEventListener('change', e => { pace = Number(e.target.value); });
    document.addEventListener('keydown', e => {
      if (e.code === 'Space' && !/INPUT|SELECT|BUTTON|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); playBtn.click(); }
    });
    for (const p of F.PARAMS) {
      $('p-' + p.id).addEventListener('input', e => {
        model.setParams({ [p.id]: Number(e.target.value) });
        showVal(p.id); save(model.species, model.p);
      });
    }
    $('presets').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const q = { ...model.sp.defaults, ...model.sp.presets[Number(b.dataset.i)][1] };
      setSliders(q); model.setParams(q); save(model.species, model.p); restart(); setPlaying(true);
    });

    // everything on the page that depends on the species
    function showSpecies() {
      const sp = model.sp;
      for (const b of $('species').children) b.setAttribute('aria-pressed', String(b.dataset.id === model.species));
      document.title = $('title').textContent = sp.title;
      $('blurb').textContent = sp.blurb;
      $('popnote').textContent = `${sp.population / 1e6} million`;
      $('presets').innerHTML = sp.presets.map(([name], i) => `<button type="button" data-i="${i}">${name}</button>`).join('');
      setSliders(model.p); setLabels();
    }
    $('species').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.dataset.id === model.species) return;
      model.setSpecies(b.dataset.id, loadSaved(b.dataset.id));
      showSpecies(); restart(); setPlaying(true);
    });

    function restart() {
      model.reset(); placeAgents(true); lerpAgents(1); paintField(); drawFreeze(); readouts(); acc = 0;
      setPlaying(playing);
    }
    function tick() { model.stepDay(); placeAgents(false); paintField(); drawFreeze(); readouts(); }

    // size and initial view
    let W = 1, Hh = 1;
    const ro = new ResizeObserver(() => {
      W = stage.clientWidth; Hh = stage.clientHeight;
      renderer.setSize(W, Hh, false); camera.aspect = W / Hh; camera.updateProjectionMatrix();
    });
    ro.observe(stage);
    W = stage.clientWidth; Hh = stage.clientHeight;
    const aspect = W / Hh;
    camera.position.copy(xyz(...model.sp.view, Math.max(3.5, 1.05 / (Math.tan(17.5 * D2R) * Math.min(aspect, 1)))));
    camera.lookAt(0, 0, 0);

    showSpecies(); restart();
    const skip = Math.min(F.SEASON, Number(query.get('day')) || 0);
    if (skip) { for (let d = 0; d < skip; d++) model.stepDay(); placeAgents(true); lerpAgents(1); paintField(); drawFreeze(); readouts(); }
    setPlaying(playing);
    status.remove();

    function frame(now) {
      requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playing && model.day < F.SEASON) {
        acc += dt * pace;
        let n = 0;
        while (acc >= 1 && n < 2) { acc -= 1; tick(); n++; }
        if (acc > 1) acc = 1;
        if (model.day >= F.SEASON) setPlaying(false);
      }
      lerpAgents(playing ? Math.min(1, acc) : 1);
      controls.rotateSpeed = 0.12 + 0.18 * (camera.position.length() - 1);
      controls.update();
      placeLabels(W, Hh);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }

  start();
}
