/* RECCE simulation engine. Shared by the batch simulation (Node) and the interactive demo (browser).
   Geography: real coordinates (Wikipedia / gazetteer, elevation-checked against SRTM terrain tiles).
   Everything else (inventories, demand, costs, closure durations) is SIMULATED with documented assumptions. */
(function (root) {
  'use strict';

  // ---------- Network (real places; facility sizes are illustrative) ----------
  const NODES = [
    { id: 'akal', name: 'Akal Charitable Hospital', place: 'Baru Sahib', kind: 'hub', type: 'Charitable hospital', beds: 200, field: true, lat: 30.756, lon: 77.299, opd: 450, cover: 28, veh: 5 },
    { id: 'rajgarh', name: 'Rajgarh', kind: 'fac', type: 'Civil hospital', beds: 110, field: true, lat: 30.850, lon: 77.300, opd: 70, cover: 14, veh: 3 },
    { id: 'habban', name: 'Habban', kind: 'fac', type: 'Primary health centre', lat: 30.905, lon: 77.245, approx: true, beds: 50, field: true, opd: 30, cover: 20, veh: 0 },
    { id: 'nohradhar', name: 'Nohradhar', kind: 'fac', type: 'Community health centre', beds: 60, field: true, lat: 30.814, lon: 77.420, opd: 80, cover: 15, veh: 2 },
    { id: 'haripurdhar', name: 'Haripurdhar', kind: 'fac', type: 'Primary health centre', lat: 30.770, lon: 77.531, opd: 35, cover: 8, veh: 0 },
    { id: 'kupvi', name: 'Kupvi', kind: 'fac', type: 'Community health centre', lat: 30.833, lon: 77.577, opd: 50, cover: 9, veh: 1 },
    { id: 'chopal', name: 'Chopal', kind: 'fac', type: 'Civil hospital', lat: 30.949, lon: 77.591, opd: 160, cover: 10, veh: 1 },
    { id: 'sangrah', name: 'Sangrah', kind: 'fac', type: 'Community health centre', beds: 50, field: true, lat: 30.696, lon: 77.426, opd: 90, cover: 10, veh: 1 },
    { id: 'renuka', name: 'Renuka ji', kind: 'fac', type: 'Community health centre', beds: 20, field: true, lat: 30.610, lon: 77.458, opd: 100, cover: 14, veh: 1 },
    { id: 'solan', name: 'Solan', kind: 'sup', type: 'Supplier: distributor hub on the NH-5 corridor', lat: 30.905, lon: 77.097 },
    { id: 'nahan', name: 'Nahan', kind: 'sup', type: 'Supplier: district HQ distributor', lat: 30.559, lon: 77.295 }
  ];
  // Road links. km: published figure where one exists, else straight-line x 1.8 (Himalayan winding factor,
  // calibrated on Solan-Rajgarh: 20.6 km straight vs ~40 km by road).
  const EDGES = [
    { id: 'solan-rajgarh', a: 'solan', b: 'rajgarh', km: 40, label: 'Solan to Rajgarh road', src: 'published ~40 km' },
    { id: 'rajgarh-akal', a: 'rajgarh', b: 'akal', label: 'Rajgarh to Baru Sahib' },
    { id: 'rajgarh-habban', a: 'rajgarh', b: 'habban', label: 'Rajgarh to Habban valley' },
    { id: 'rajgarh-nohradhar', a: 'rajgarh', b: 'nohradhar', label: 'Rajgarh to Nohradhar (via Sanora)' },
    { id: 'akal-nahan', a: 'akal', b: 'nahan', label: 'Baru Sahib to Nahan (southern link)' },
    { id: 'nohradhar-haripurdhar', a: 'nohradhar', b: 'haripurdhar', label: 'Nohradhar to Haripurdhar' },
    { id: 'haripurdhar-sangrah', a: 'haripurdhar', b: 'sangrah', label: 'Haripurdhar to Sangrah' },
    { id: 'haripurdhar-kupvi', a: 'haripurdhar', b: 'kupvi', label: 'Haripurdhar to Kupvi' },
    { id: 'kupvi-chopal', a: 'kupvi', b: 'chopal', label: 'Kupvi to Chopal' },
    { id: 'sangrah-renuka', a: 'sangrah', b: 'renuka', label: 'Sangrah to Renuka ji (Dadahu)' },
    { id: 'renuka-nahan', a: 'renuka', b: 'nahan', km: 38, label: 'Renuka ji to Nahan', src: 'published 38 km' },
    { id: 'nahan-solan', a: 'nahan', b: 'solan', label: 'NH-907A Nahan, Sarahan, Kumarhatti' },
    { id: 'chopal-solan', a: 'chopal', b: 'solan', km: 145, label: 'Chopal to Solan via Theog and Shimla', src: 'approx. 100 km Chopal-Shimla + 45 km Shimla-Solan' }
  ];
    // Fieldwork status reported by the researcher (director conversations, visits). Numbers on nodes remain simulated.
  const FIELD = {
    akal: { status: 'anchor', note: 'Anchor institution, visited' },
    rajgarh: { status: 'agreed', note: 'Agreed in principle after a conversation with the director' },
    habban: { status: 'agreed', note: 'Agreed in principle after a conversation with the director' },
    sangrah: { status: 'deferred', note: 'Deferred: the director asked for evidence of efficacy and efficiency first' },
    renuka: { status: 'agreed', note: 'Agreed in principle after a conversation with the director' },
    nohradhar: { status: 'agreed', note: 'Agreed in principle after a conversation with the director' }
  };
  const NODE = Object.fromEntries(NODES.map(n => [n.id, n]));
  function hav(a, b) {
    const R = 6371, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  EDGES.forEach(e => { if (!e.km) { e.km = Math.round(hav(NODE[e.a], NODE[e.b]) * 1.8); e.src = 'straight-line x 1.8'; } });

  // ---------- Supply categories (prices are indicative INR, not quotes) ----------
  const SKUS = [
    { id: 'asv', name: 'Anti-snake venom', unit: 'vials', lc: 'anti-snake venom', urg: 1.0, price: 600, per100: 0.4, lump: 10, floor: 20, hubRate: 3.0 },
    { id: 'oxy', name: 'Oxytocin 10 IU', unit: 'ampoules', lc: 'oxytocin', urg: 0.95, price: 12, per100: 2, lump: 1, floor: 10 },
    { id: 'ivf', name: 'IV fluid, RL 500 mL', unit: 'bags', lc: 'IV fluid', urg: 0.8, price: 35, per100: 12, lump: 1, floor: 20 },
    { id: 'rdt', name: 'Dengue/malaria test kits', unit: 'kits', lc: 'dengue/malaria tests', urg: 0.6, price: 70, per100: 8, lump: 1, floor: 10 },
    { id: 'wnd', name: 'Wound-care kits', unit: 'kits', lc: 'wound dressing', urg: 0.5, price: 180, per100: 5, lump: 1, floor: 10 }
  ];

  const P = {
    H: 576, warm: 336, truckKmh: 22, carKmh: 28, supplierProc: 36, reviewEvery: 7, remoteIso: 3, remoteConsolidation: 24, fillMin: 0.5, gapH: 24, safetyDays: 2, leadDays: 1.5, triggerDays: 2, targetDays: 5,
    reviewHour: 8, cycle: 6, feasibleH: 10, stockpileDays: 5, reserveDays: 2.5, reserveSites: ['akal', 'nohradhar'], committed: ['akal', 'rajgarh', 'habban', 'renuka', 'nohradhar'], committedReserves: ['akal', 'nohradhar'],
    cost: { delivFixed: 1200, rushFixed: 2500, delivKm: 18, xferFixed: 500, xferKm: 14, holdRate: 0.24, bufferRate: 0.24 + 0.25, coordAnnual: 220000, episodesPerYear: 8 }
  };

  // ---------- Scenarios (12; closure lengths sampled per run) ----------
  const BASELINE = { id: 's0', group: 'Reference', name: 'Normal monsoon fortnight, no closures', close: [] };
  const SCENARIOS = [
    { id: 's1', group: 'Isolated road closure', name: 'Solan to Rajgarh road closed', close: ['solan-rajgarh'], med: 48 },
    { id: 's2', group: 'Isolated road closure', name: 'Rajgarh to Nohradhar road closed', close: ['rajgarh-nohradhar'], med: 48 },
    { id: 's3', group: 'Isolated road closure', name: 'Haripurdhar to Sangrah road closed', close: ['haripurdhar-sangrah'], med: 48 },
    { id: 's4', group: 'Isolated road closure', name: 'Haripurdhar to Kupvi road closed', close: ['haripurdhar-kupvi'], med: 48 },
    { id: 's5', group: 'Isolated road closure', name: 'NH-907A blocked by rockfall', close: ['nahan-solan'], med: 72 },
    { id: 's6', group: 'Delayed supplier', name: 'Solan distributor delayed 3x', supDelay: { solan: 3 } },
    { id: 's7', group: 'Delayed supplier', name: 'Both distributors delayed, monsoon surge', supDelay: { solan: 3, nahan: 3 }, surge: { all: 1.3 } },
    { id: 's8', group: 'Simultaneous shortages', name: 'Snakebite and dengue surge in the east', surge: { haripurdhar: 2, kupvi: 2, nohradhar: 1.8, sangrah: 1.6 } },
    { id: 's9', group: 'Simultaneous shortages', name: 'Surge at Akal plus Rajgarh road closure', surge: { akal: 1.8, rajgarh: 1.5 }, close: ['solan-rajgarh'], med: 48 },
    { id: 's10', group: 'Loss of alternative routes', name: 'Both western supply roads closed', close: ['solan-rajgarh', 'nahan-solan'], med: 72 },
    { id: 's11', group: 'Loss of alternative routes', name: 'Eastern valleys cut off', close: ['rajgarh-nohradhar', 'haripurdhar-sangrah', 'chopal-solan'], med: 72 },
    { id: 's12', group: 'Region-wide event', name: 'Cloudburst: six roads closed, surge', close: ['solan-rajgarh', 'rajgarh-nohradhar', 'haripurdhar-sangrah', 'sangrah-renuka', 'nahan-solan', 'kupvi-chopal'], med: 96, surge: { all: 1.4 } }
  ];

  // ---------- RNG ----------
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function pois(r, lam) { if (lam <= 0) return 0; if (lam > 30) return Math.max(0, Math.round(lam + Math.sqrt(lam) * gauss(r))); let L = Math.exp(-lam), k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }

  const FAC = NODES.filter(n => n.kind !== 'sup');
  // Fieldwork: Nohradhar and Renuka ji do not stock anti-snake venom, so their snakebite patients are referred to Akal.
  const NO_ASV = ['nohradhar', 'renuka'];
  function dailyRate(n, s) {
    if (s.id === 'asv') { if (NO_ASV.includes(n.id)) return 0; if (n.id === 'akal') return s.hubRate + NO_ASV.reduce((a, id) => a + NODE[id].opd / 100 * s.per100, 0); }
    return n.opd / 100 * s.per100;
  }

  // shortest path (Dijkstra) on open edges
  function paths(open, kmh) {
    const adj = {}; NODES.forEach(n => adj[n.id] = []);
    EDGES.forEach(e => { if (open[e.id]) { adj[e.a].push([e.b, e]); adj[e.b].push([e.a, e]); } });
    return function (src) {
      const d = {}, prev = {}, done = {}; NODES.forEach(n => d[n.id] = Infinity); d[src] = 0;
      for (;;) { let u = null; for (const k in d) if (!done[k] && d[k] < Infinity && (u === null || d[k] < d[u])) u = k; if (u === null) break; done[u] = 1;
        for (const [v, e] of adj[u]) { const w = d[u] + e.km / kmh; if (w < d[v]) { d[v] = w; prev[v] = [u, e]; } } }
      return { d, route: to => { if (d[to] === Infinity) return null; const r = [to]; let x = to; while (x !== src) { x = prev[x][0]; r.unshift(x); } return r; } };
    };
  }
  const ALL_OPEN = Object.fromEntries(EDGES.map(e => [e.id, true]));
  const BASE = paths(ALL_OPEN, P.truckKmh);
  // isolation index: normal truck hours to nearest supplier
  FAC.forEach(n => { const r = BASE(n.id); n.iso = Math.min(r.d.solan, r.d.nahan); n.prefSup = r.d.solan <= r.d.nahan ? 'solan' : 'nahan'; });
  const isoSorted = FAC.filter(n => n.kind === 'fac').slice().sort((a, b) => b.iso - a.iso);
  const REMOTE = isoSorted.slice(0, 3).map(n => n.id);
  const isoMax = isoSorted[0].iso;
  function edgeBetween(a, b) { return EDGES.find(e => (e.a === a && e.b === b) || (e.a === b && e.b === a)); }

  // ---------- Draw stochastic inputs for one run (shared across strategies: common random numbers) ----------
  function drawInputs(sc, seed, opts) {
    const r = rng(seed); opts = opts || {};
    const start = P.warm + (opts.start != null ? opts.start : Math.floor(r() * 12));
    const closures = (sc.close || []).map(id => {
      let dur = opts.dur != null ? opts.dur : Math.round(sc.med * Math.exp(1.0 * gauss(r)));
      dur = Math.max(8, Math.min(216, dur));
      return { edge: id, start: start + Math.floor(r() * 6), end: 0, dur };
    });
    closures.forEach(c => c.end = c.start + c.dur);
    const demand = {}, init = {};
    FAC.forEach(n => {
      const m = sc.surge ? (sc.surge[n.id] || sc.surge.all || 1) : 1;
      SKUS.forEach(s => {
        const rate = dailyRate(n, s), k = n.id + ':' + s.id, arr = new Array(P.H);
        for (let t = 0; t < P.H; t++) { const mult = t >= start ? m : 1; const lam = rate * mult / 24 / s.lump; arr[t] = pois(r, lam) * s.lump; }
        demand[k] = arr;
        init[k] = 0.4 + 0.6 * r();
      });
    });
    return { start, closures, demand, init, seed };
  }

  // ---------- One run ----------
  function run(sc, strat, inp, trace) {
    const H = P.H, C = P.cost; const srng = rng(inp.seed * 7 + 13);
    const st = {}; // per node per sku
    const X = strat !== 'A' && strat !== 'B'; // runs the exchange
    const RES = strat === 'C' ? P.reserveSites : P.committedReserves;
    const MEM = strat === 'D' ? new Set(P.committed) : strat === 'E' ? new Set(P.committed.concat('sangrah')) : new Set(FAC.map(n => n.id));
    const nodes = FAC.map(n => n.id).concat(X ? RES.map(id => 'res:' + id) : []);
    const host = id => id.startsWith('res:') ? id.slice(4) : id;
    const veh = {}; FAC.forEach(n => veh[n.id] = { n: n.veh, busy: [] });
    let cost = { deliv: 0, xfer: 0, hold: 0, fixed: 0 }, credits = {}; FAC.forEach(n => credits[n.id] = 0);
    const totalRate = {}; SKUS.forEach(s => totalRate[s.id] = FAC.reduce((a, n) => a + dailyRate(n, s), 0));
    nodes.forEach(id => {
      SKUS.forEach(s => {
        const k = id + ':' + s.id;
        if (id.startsWith('res:')) { const q = Math.max(s.floor, Math.round((strat === 'D' || strat === 'E' ? FAC.filter(n => MEM.has(n.id)).reduce((a, n) => a + dailyRate(n, s), 0) : totalRate[s.id]) * P.reserveDays / RES.length)); st[k] = { on: q, S: q, s: q * 0.5, d: 0, buf: true, inbound: 0 }; return; }
        const n = NODE[id], d = dailyRate(n, s);
        const lead = (P.supplierProc + (n.iso > P.remoteIso ? P.remoteConsolidation : 0) + n.iso) / 24;
        const S = Math.max(s.id === 'asv' && NO_ASV.includes(id) ? 0 : s.floor, Math.round(d * Math.max(n.cover, P.reviewEvery + lead + P.safetyDays))), sP = Math.round(d * (P.safetyDays + lead));
        const extra = strat === 'B' ? Math.max(s.lump, Math.round(d * P.stockpileDays)) : 0;
        st[k] = { on: Math.round(S * inp.init[k]) + extra, S: S + extra, s: sP + extra, d, extra, dem: 0, served: 0, inbound: 0, need: null, out: null, outN: 0, outH: 0, peak: 0 };
      });
    });
    const open = Object.assign({}, ALL_OPEN);
    const ships = []; const needs = []; const outs = []; const log = []; const frames = [];
    let shipId = 0;
    const W0 = inp.start;
    function value(k) { const s = SKUS.find(x => x.id === k.split(':')[1]); return st[k].on * s.price; }

    function dispatch(kind, from, to, items, t, extraDelay, dest) {
      const sh = { id: ++shipId, kind, rush: false, from, to, dest: dest || to, items, at: from, ready: t + (extraDelay || 0), leg: null, km: 0, created: t, path: [from] };
      items.forEach(([sid, q]) => { st[(dest || to) + ':' + sid].inbound += q; });
      ships.push(sh); return sh;
    }
    function supplierFor(id, router) {
      const r = router(host(id));
      const n = NODE[host(id)];
      if (r.d.solan === Infinity && r.d.nahan === Infinity) return n.prefSup;
      return r.d.solan <= r.d.nahan ? 'solan' : 'nahan';
    }
    function order(id, t, router, skuList, why) {
      const items = [];
      SKUS.map(s => s.id).forEach(sid => {
        const x = st[id + ':' + sid]; const pos = x.on + x.inbound;
        if ((skuList ? pos < x.s : pos < 0.85 * x.S) || (skuList && skuList.includes(sid) && pos < x.S)) { const q = Math.ceil(x.S - pos); if (q > 0) items.push([sid, q]); }
      });
      if (!items.length) return;
      if (!skuList) items.forEach(it => { it[1] = Math.max(1, Math.round(it[1] * (P.fillMin + (1 - P.fillMin) * srng()))); });
      const sup = supplierFor(id, router);
      const delay = P.supplierProc * ((inp.delay && inp.delay[sup]) || 1) + (NODE[host(id)].iso > P.remoteIso ? P.remoteConsolidation : 0);
      const sh = dispatch('supply', sup, host(id), items, t, delay, id); sh.rush = !!skuList;
      if (trace && t >= W0 - 1 && !id.startsWith('res:')) log.push({ t, type: 'order', node: host(id), text: `${NODE[host(id)].name} orders from ${NODE[sup].name} distributor (${why})` });
    }

    let router = paths(open, P.truckKmh), carRouter = paths(open, P.carKmh);
    for (let t = 0; t < H; t++) {
      // closures
      let changed = false;
      inp.closures.forEach(c => {
        if (t === c.start) { open[c.edge] = false; changed = true; if (trace) log.push({ t, type: 'close', edge: c.edge, text: `Landslide closes ${EDGES.find(e => e.id === c.edge).label}` }); }
        if (t === c.end) { open[c.edge] = true; changed = true; if (trace) log.push({ t, type: 'open', edge: c.edge, text: `${EDGES.find(e => e.id === c.edge).label} reopened after ${c.dur} h` }); }
      });
      if (changed) { router = paths(open, P.truckKmh); carRouter = paths(open, P.carKmh); }
      // vehicles return
      FAC.forEach(n => { veh[n.id].busy = veh[n.id].busy.filter(x => x > t); });
      // move shipments
      for (const sh of ships) {
        if (sh.done) continue;
        if (sh.leg && t >= sh.leg.arr) { sh.at = sh.leg.to; sh.path.push(sh.at); sh.leg = null; }
        if (!sh.leg && sh.at === sh.to) {
          sh.done = true; sh.arr = t;
          const dest = sh.dest || sh.to;
          sh.items.forEach(([sid, q]) => { const x = st[dest + ':' + sid]; x.on += q; x.inbound -= q; if (x.need) { x.need.end = t; x.need = null; } });
          if (trace) log.push({ t, type: 'arrive', ship: sh.id, text: `${sh.kind === 'supply' ? 'Supplier delivery' : 'RECCE transfer'} reaches ${NODE[sh.to].name}` });
          continue;
        }
        if (!sh.leg && t >= sh.ready) {
          const rt = (sh.kind === 'supply' ? router : carRouter)(sh.at).route(sh.to);
          if (rt && rt.length > 1) {
            const e = edgeBetween(rt[0], rt[1]); const sp = sh.kind === 'supply' ? P.truckKmh : P.carKmh;
            sh.leg = { from: rt[0], to: rt[1], dep: t, arr: t + Math.max(1, Math.round(e.km / sp)), edge: e.id }; sh.km += e.km;
          } else if (!sh.stuck) { sh.stuck = t; if (trace) log.push({ t, type: 'stuck', text: `Shipment to ${NODE[sh.to].name} held at ${NODE[sh.at].name}: no open road` }); }
        }
      }
      // demand
      FAC.forEach(n => SKUS.forEach(s => {
        const k = n.id + ':' + s.id, x = st[k], q = inp.demand[k][t];
        if (x.S === 0) return;
        if (q) { const sv = Math.min(x.on, q); x.on -= sv; if (t >= W0) { x.dem += q; x.served += sv; } }
        // stockouts
        if (t >= W0) {
          if (x.on <= 0 && !x.out) { x.out = { k, start: t, end: null }; outs.push(x.out); if (trace) log.push({ t, type: 'stockout', node: n.id, text: `${n.name} runs out of ${s.lc}` }); }
          if (x.on > 0 && x.out) { x.out.end = t; x.out = null; }
        }
        // shortage signal
        const trig = Math.max(s.id === 'asv' ? s.lump : 1, x.d * P.triggerDays);
        if (t >= W0 && x.on < trig && !x.need) {
          x.need = { k, start: t, end: null }; needs.push(x.need);
          if (x.inbound <= 0) { if (X && MEM.has(n.id)) x.rushPending = true; else order(n.id, t, router, [s.id], 'shortage signal'); }
          if (trace) log.push({ t, type: 'request', node: n.id, sku: s.id, text: `${n.name} flags low ${s.lc} (${Math.max(0, Math.round(x.on))} ${s.unit} left)` });
        }
      }));
      // daily review
      if (t % 24 === P.reviewHour) nodes.forEach((id, i) => { if (Math.floor(t / 24) % P.reviewEvery === i % P.reviewEvery) order(id, t, router, null, 'weekly indent'); });
      // RECCE exchange
      if (X && t % P.cycle === 0) { exchange(t); flushRush(t); }
      // holding cost
      nodes.forEach(id => SKUS.forEach(s => { const x = st[id + ':' + s.id]; const v = x.on * s.price; if (!x.buf && t >= W0) cost.hold += v * C.holdRate / 8760; }));
      if (trace && (t >= W0 - 6)) frames.push(snapshot(t));
    }

    function exchange(t) {
      const reqs = [];
      FAC.filter(n => MEM.has(n.id)).forEach(n => SKUS.forEach(s => {
        const x = st[n.id + ':' + s.id]; const soon = x.inbound; // conservative: inbound counted only if not stuck
        const trig = Math.max(s.id === 'asv' ? s.lump : 1, x.d * P.triggerDays);
        if (x.S === 0 || !(x.on < trig)) return;
        const runOut = x.d ? x.on / (x.d / 24) : Infinity;
        const inb = ships.filter(sh => !sh.done && sh.dest === n.id && sh.items.some(i => i[0] === s.id));
        const eta = inb.length ? Math.min(...inb.map(sh => etaOf(sh, t))) : Infinity;
        if (eta > runOut + P.gapH || x.on < (s.id === 'asv' ? s.lump : 1)) {
          const bridge = Math.min(isFinite(eta) ? eta : 72, 96) / 24 + P.triggerDays;
          const want = Math.ceil(Math.max(trig, x.d * bridge) - x.on - (x.pendingX || 0));
          if (want > 0) reqs.push({ n, s, want, score: s.urg + 0.5 * (1 - x.on / trig) + 0.3 * n.iso / isoMax + (n.type.startsWith('Primary') ? 0.1 : 0) });
        }
      }));
      reqs.sort((a, b) => b.score - a.score);
      reqs.forEach(q => q.need0 = q.want);
      // bundle: a request also pulls in other low items for the same facility (one vehicle, several items)
      const byFac = {}; reqs.forEach(q => (byFac[q.n.id] = byFac[q.n.id] || []).push(q));
      FAC.forEach(n => { if (!byFac[n.id]) return; SKUS.forEach(s => { if (byFac[n.id].some(q => q.s.id === s.id)) return; const x = st[n.id + ':' + s.id]; if (x.on < x.d * (P.triggerDays + 1)) { const want = Math.ceil(x.d * P.targetDays - x.on - x.inbound); if (want > 0) reqs.push({ n, s, want, score: -1, topup: true }); } }); });
      const trips = {};
      for (const rq of reqs) {
        let need = rq.want;
        const r = carRouter(rq.n.id);
        const donors = nodes.filter(id => host(id) !== rq.n.id && (id.startsWith('res:') || MEM.has(id))).map(id => {
          const x = st[id + ':' + rq.s.id];
          const keep = x.buf ? 0 : Math.max(rq.s.id === 'asv' ? rq.s.lump : 0, x.d * (P.safetyDays + P.leadDays)) + (x.extra || 0);
          return { id, x, surplus: Math.floor(x.on - keep), h: r.d[host(id)] };
        }).filter(d => d.surplus >= (rq.s.id === 'asv' ? rq.s.lump : 1) && d.h <= P.feasibleH).sort((a, b) => a.h - b.h);
        rq.matched = 0;
        let used = 0; const minQ = Math.max(rq.s.lump, Math.ceil(rq.want * 0.3));
        for (const d of donors) {
          if (need <= 0 || used >= 2) break;
          if (d.surplus < Math.min(minQ, need) && !rq.topup) continue;
          const key = host(d.id) + '>' + rq.n.id;
          let trip = trips[key];
          if (!trip && rq.topup) continue;
          if (!trip) {
            const pool = veh[host(d.id)].n - veh[host(d.id)].busy.length > 0 ? host(d.id) : (veh[rq.n.id].n - veh[rq.n.id].busy.length > 0 ? rq.n.id : null);
            if (!pool) continue;
            const rt = 2 * Math.ceil(d.h) + 2; veh[pool].busy.push(t + rt);
            trip = trips[key] = dispatch('transfer', host(d.id), rq.n.id, [], t, 1); trip.donor = d.id;
            cost.xfer += C.xferFixed;
          }
          let q = Math.min(need, d.surplus); if (rq.s.lump > 1) q = Math.max(rq.s.lump, Math.floor(q / rq.s.lump) * rq.s.lump); q = Math.min(q, d.surplus);
          used++; rq.matched += q; d.x.on -= q; const ex = trip.items.find(i => i[0] === rq.s.id); if (ex) ex[1] += q; else trip.items.push([rq.s.id, q]); st[rq.n.id + ':' + rq.s.id].inbound += q; need -= q;
          if (!d.id.startsWith('res:')) { const cr = Math.round(q * rq.s.price * (1 + rq.s.urg) / 100); credits[d.id] += cr; credits[rq.n.id] -= cr; trip.credits = (trip.credits || 0) + cr; }
          if (trace) log.push({ t, type: 'match', from: host(d.id), to: rq.n.id, text: `${d.id.startsWith('res:') ? 'Strategic reserve at ' + NODE[host(d.id)].name : NODE[d.id].name} sends ${q} ${rq.s.unit} of ${rq.s.lc} to ${rq.n.name} (${Math.round(d.h * 10) / 10} h away)` });
        }
      }
    }

    function flushRush(t) {
      FAC.forEach(n => { const list = SKUS.filter(s => { const x = st[n.id + ':' + s.id]; return x.rushPending && x.inbound <= 0; }).map(s => s.id);
        SKUS.forEach(s => st[n.id + ':' + s.id].rushPending = false);
        if (list.length) order(n.id, t, router, list, 'no partner could cover the gap'); });
    }
    function etaOf(sh, t) {
      const rr = sh.kind === 'supply' ? router : carRouter;
      if (sh.leg) { const d = rr(sh.leg.to).d[sh.to]; return sh.leg.arr - t + d; }
      const d = rr(sh.at).d[sh.to]; return Math.max(0, sh.ready - t) + d;
    }
    function snapshot(t) {
      const f = { t, open: Object.assign({}, open), nodes: {}, ships: [], credits: Object.assign({}, credits) };
      FAC.forEach(n => { f.nodes[n.id] = SKUS.map(s => { const x = st[n.id + ':' + s.id]; if (x.S === 0) return null; return x.d ? x.on / x.d : x.on / s.floor * 5; }); });
      if (X) RES.forEach(id => { f.nodes['res:' + id] = SKUS.map(s => st['res:' + id + ':' + s.id].on / st['res:' + id + ':' + s.id].S); });
      ships.forEach(sh => { if (!sh.done && t >= sh.created) f.ships.push({ id: sh.id, kind: sh.kind, at: sh.at, to: sh.to, leg: sh.leg ? { from: sh.leg.from, to: sh.leg.to, p: (t - sh.leg.dep) / (sh.leg.arr - sh.leg.dep) } : null, stuck: !!sh.stuck && !sh.leg }); });
      return f;
    }

    // fixed annual costs allocated per disruption episode: carrying + expiry write-off of buffers/reserves, coordination
    let bufVal = 0; nodes.forEach(id => SKUS.forEach(s => { const x = st[id + ':' + s.id]; bufVal += (x.buf ? x.S : (x.extra || 0)) * s.price; }));
    cost.fixed = (bufVal * C.bufferRate + (X ? C.coordAnnual : 0)) / C.episodesPerYear;
    // costs for delivered shipments
    ships.forEach(sh => { if (sh.created < W0) return; if (sh.kind === 'supply') cost.deliv += (sh.rush ? C.rushFixed : C.delivFixed) + C.delivKm * sh.km; else cost.xfer += C.xferKm * 2 * sh.km; });
    // metrics
    const end = H;
    const needT = needs.map(n => (n.end == null ? end : n.end) - n.start);
    const ep = outs.map(o => (o.end == null ? end : o.end) - o.start);
    const fill = ids => { let d = 0, s = 0; ids.forEach(id => SKUS.forEach(k => { const x = st[id + ':' + k.id]; d += x.dem * k.price * k.urg; s += x.served * k.price * k.urg; })); return d ? s / d : 1; };
    const facIds = FAC.map(n => n.id);
    const fillAll = (() => { let d = 0, s = 0; facIds.forEach(id => SKUS.forEach(k => { const x = st[id + ':' + k.id]; d += x.dem; s += x.served; })); return d ? s / d : 1; })();
    const nonRemote = facIds.filter(id => !REMOTE.includes(id));
    const res = {
      needT, delivery: median(needT), nNeeds: needs.length,
      fill: fillAll, fillW: fill(facIds),
      stockout: ep.length ? ep.reduce((a, b) => a + b, 0) / ep.length : 0, nOut: ep.length, outHours: ep.reduce((a, b) => a + b, 0),
      equityGap: (fill(nonRemote) - fill(REMOTE)) * 100,
      cost, costTotal: cost.deliv + cost.xfer + cost.hold + cost.fixed,
      transfers: ships.filter(s => s.kind === 'transfer' && s.created >= W0).length, credits,
      perFac: Object.fromEntries(facIds.map(id => [id, fill([id])]))
    };
    if (trace) { res.frames = frames; res.log = log; res.ships = ships; }
    return res;
  }
  function median(a) { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }

  function runAll(sc, seed, opts) {
    const inp = drawInputs(sc, seed, opts); inp.delay = sc.supDelay;
    return { inp, A: run(sc, 'A', inp, opts && opts.trace), B: run(sc, 'B', inp, opts && opts.trace), C: run(sc, 'C', inp, opts && opts.trace), D: run(sc, 'D', inp, opts && opts.trace), E: run(sc, 'E', inp, opts && opts.trace) };
  }

  const API = { NO_ASV, FIELD, BASELINE, NODES, EDGES, SKUS, SCENARIOS, P, REMOTE, FAC, drawInputs, run, runAll, median, hav };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RECCE = API;
})(this);
