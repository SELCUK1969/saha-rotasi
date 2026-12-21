/* Planlama: gün uç noktaları, sıra optimizasyonu, EQS şarj planı, otel arama, zaman çizelgesi */
window.ZR = window.ZR || {};
(function (ZR) {
  const L = ZR;

  /* ---------- günün başlangıç / bitiş noktaları ---------- */
  L.stopPt = s => ({ lat: s.lat, lng: s.lng, label: s.name, city: s.city, address: s.address, approx: s.approx, id: s.id });

  L.dayStops = function (S, day, opts) {
    const o = opts || {};
    return day.stops.map(id => S.stops[id]).filter(s => s && (o.all || s.status !== 'skipped'));
  };

  L.dayEnd = function (S, day) {
    if (day.hotel) return { lat: day.hotel.lat, lng: day.hotel.lng, label: day.hotel.name, address: day.hotel.address, hotel: true };
    if (day.end) return { lat: day.end.lat, lng: day.end.lng, label: day.end.label };
    const st = L.dayStops(S, day);
    if (st.length) { const s = st[st.length - 1]; return { lat: s.lat, lng: s.lng, label: s.city + ', ' + s.st, auto: true }; }
    return null;
  };

  L.dayStart = function (S, idx) {
    if (idx <= 0) return { lat: L.BASE.lat, lng: L.BASE.lng, label: L.BASE.label };
    for (let i = idx - 1; i >= 0; i--) { const e = L.dayEnd(S, S.days[i]); if (e) return e; }
    return { lat: L.BASE.lat, lng: L.BASE.lng, label: L.BASE.label };
  };

  /* ---------- sıra optimizasyonu (gerçek sürüş süreleriyle) ---------- */
  function permutations(a) {
    if (a.length <= 1) return [a];
    const out = [];
    a.forEach((x, i) => permutations(a.slice(0, i).concat(a.slice(i + 1))).forEach(p => out.push([x].concat(p))));
    return out;
  }

  /* pending durakları yeniden sıralar; biten (done) duraklar başta sabit kalır */
  L.optimizeDay = async function (S, idx) {
    const day = S.days[idx];
    const done = day.stops.filter(id => S.stops[id].status === 'done');
    const skipped = day.stops.filter(id => S.stops[id].status === 'skipped');
    const pend = day.stops.filter(id => S.stops[id].status === 'pending');
    if (pend.length < 2) return false;
    const start = done.length ? S.stops[done[done.length - 1]] : L.dayStart(S, idx);
    const end = day.hotel || day.end ? L.dayEnd(S, day) : null;
    const pts = [start].concat(pend.map(id => S.stops[id]));
    if (end) pts.push(end);
    let M = await L.osrmTable(pts);
    const d = M ? M.dur : pts.map(a => pts.map(b => L.hav(a, b)));
    const n = pend.length;
    const cost = order => {
      let c = d[0][order[0] + 1];
      for (let i = 1; i < order.length; i++) c += d[order[i - 1] + 1][order[i] + 1];
      if (end) c += d[order[order.length - 1] + 1][n + 1];
      return c;
    };
    let best = null, bc = Infinity;
    if (n <= 8) {
      permutations([...Array(n).keys()]).forEach(p => { const c = cost(p); if (c < bc) { bc = c; best = p; } });
    } else { /* en yakın komşu + 2-opt */
      let ord = [], left = new Set([...Array(n).keys()]), cur = -1;
      while (left.size) { let b = null, bd = Infinity; left.forEach(j => { const dd = cur < 0 ? d[0][j + 1] : d[cur + 1][j + 1]; if (dd < bd) { bd = dd; b = j; } }); ord.push(b); left.delete(b); cur = b; }
      let improved = true;
      while (improved) { improved = false; for (let i = 0; i < n - 1; i++) for (let k = i + 1; k < n; k++) { const t = ord.slice(0, i).concat(ord.slice(i, k + 1).reverse(), ord.slice(k + 1)); if (cost(t) < cost(ord) - 1e-6) { ord = t; improved = true; } } }
      best = ord;
    }
    const newOrder = done.concat(best.map(i => pend[i]), skipped);
    const changed = newOrder.join() !== day.stops.join();
    day.stops = newOrder;
    return changed;
  };

  /* yeni firma için en uygun günü bul (ek mesafe en az) */
  L.suggestDay = function (S, stop) {
    let best = null;
    S.days.forEach((day, idx) => {
      if (day.kind === 'rest' || day.kind === 'base') return;
      const pend = day.stops.filter(id => S.stops[id].status === 'pending');
      if (day.stops.length && !pend.length && day.stops.every(id => S.stops[id].status !== 'pending')) return; // tamamlanmış gün
      const chain = [L.dayStart(S, idx)].concat(day.stops.map(id => S.stops[id]));
      const e = L.dayEnd(S, day); if (e && !e.auto) chain.push(e);
      let add = Infinity;
      if (chain.length === 1) add = L.hav(chain[0], stop) * 2;
      for (let i = 0; i < chain.length - 1; i++) add = Math.min(add, L.hav(chain[i], stop) + L.hav(stop, chain[i + 1]) - L.hav(chain[i], chain[i + 1]));
      if (chain.length > 1) add = Math.min(add, L.hav(chain[chain.length - 1], stop));
      add *= 1.25;
      if (!best || add < best.add - 0.01) best = { idx, add };
    });
    return best;
  };

  /* ---------- şarj istasyonu bulma ---------- */
  function tagNum(v) { const m = String(v || '').match(/[\d.]+/); return m ? parseFloat(m[0]) : null; }

  function parseStation(el) {
    const t = el.tags || {};
    const lat = el.lat != null ? el.lat : el.center && el.center.lat, lng = el.lon != null ? el.lon : el.center && el.center.lon;
    if (lat == null) return null;
    const txt = ((t.network || '') + ' ' + (t.brand || '') + ' ' + (t.operator || '') + ' ' + (t.name || '')).toLowerCase();
    const tesla = /tesla/.test(txt);
    let stalls = tagNum(t.capacity) || tagNum(t['socket:tesla_supercharger']) || tagNum(t['socket:nacs']);
    const out = t['socket:tesla_supercharger:output'] || t['charging_station:output'] || t['socket:nacs:output'] || t['socket:ccs:output'];
    return {
      id: el.type + el.id, lat, lng, tesla,
      name: t.name || (tesla ? 'Tesla Supercharger' : (t.operator || t.brand || 'DC hızlı şarj')),
      net: tesla ? 'Tesla Supercharger' : (t.network || t.operator || t.brand || 'DC hızlı şarj'),
      stalls: stalls || null, kw: tagNum(out),
      street: [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), city: t['addr:city'] || ''
    };
  }

  L.findChargers = async function (geom, cum, lo, hi, network) {
    const i0 = Math.max(0, cum.findIndex(c => c >= lo) - 1);
    let i1 = cum.findIndex(c => c >= hi); if (i1 < 0) i1 = geom.length - 1;
    if (i1 <= i0) return [];
    const line = L.simplify(geom, i0, i1, Math.max(3, (hi - lo) / 22), cum);
    const poly = line.map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(',');
    const around = '(around:3500,' + poly + ')';
    let ql = '[out:json][timeout:30];(' +
      'nwr["amenity"="charging_station"]["network"~"Tesla",i]' + around + ';' +
      'nwr["amenity"="charging_station"]["brand"~"Tesla",i]' + around + ';' +
      'nwr["amenity"="charging_station"]["operator"~"Tesla",i]' + around + ';';
    if (network === 'tesla+ea') ql += 'nwr["amenity"="charging_station"]["network"~"Electrify America",i]' + around + ';';
    ql += ');out center tags 80;';
    const els = await L.overpass(ql);
    const seen = new Set(), out = [];
    els.forEach(el => {
      const s = parseStation(el); if (!s || seen.has(s.id)) return; seen.add(s.id);
      if (s.stalls && s.stalls < 4) return;
      const pr = L.project(s, geom, i0, i1);
      if (pr.off > 2.6) return;
      s.pos = cum[pr.idx]; s.off = pr.off; out.push(s);
    });
    return out;
  };

  /* ---------- şarj planı ---------- */
  L.planCharging = async function (route, cum, S) {
    const total = route.mi, per = S.epa * S.winter;
    const plan = { charges: [], warnings: [], endSoc: 0 };
    let s = 0, soc = S.startSoc, guard = 0;
    while (guard++ < 12) {
      const reach = per * (soc - S.minSoc) / 100;
      if (s + reach >= total) { plan.endSoc = Math.round(soc - (total - s) / per * 100); break; }
      const lo = s + reach * 0.5, hi = s + reach;
      let cands = [];
      try { cands = await L.findChargers(route.geom, cum, lo, hi, S.network); }
      catch (e) { plan.warnings.push('Şarj verisi alınamadı (internet / Overpass). Haritadan "Tesla Supercharger" arayın.'); }
      cands = cands.filter(c => c.pos > s + 8 && c.pos <= hi);
      cands.forEach(c => { c.score = c.pos - (c.stalls && c.stalls < 6 ? 18 : 0) - (c.tesla ? 0 : 12) - c.off * 2; });
      cands.sort((a, b) => b.score - a.score);
      let pick = cands[0], virtual = false;
      if (!pick) {
        const pos = s + reach * 0.85; const idx = Math.max(0, cum.findIndex(c => c >= pos));
        pick = { id: 'v' + guard, name: 'Şarj noktası (aday bulunamadı)', net: '', lat: route.geom[idx][0], lng: route.geom[idx][1], pos, off: 0, stalls: null, virtual: true };
        virtual = true;
        plan.warnings.push('~' + Math.round(pos) + '. mil civarında haritada Tesla Supercharger bulunamadı; Google Maps\'te arayın.');
      }
      const arrSoc = Math.max(S.minSoc - 3, soc - (pick.pos - s) / per * 100);
      const dsoc = Math.max(5, S.chargeTo - arrSoc);
      pick.arrSoc = Math.round(arrSoc); pick.toSoc = S.chargeTo;
      pick.chargeMin = Math.round(dsoc / 100 * S.battKwh / S.avgKw * 60 + 4);
      pick.alts = virtual ? [] : cands.slice(1, 4);
      plan.charges.push(pick);
      soc = S.chargeTo; s = pick.pos;
    }
    return plan;
  };

  /* ---------- günü hesapla: rota + şarj + zaman çizelgesi ---------- */
  L.dayPoints = function (S, idx) {
    const day = S.days[idx];
    const start = L.dayStart(S, idx), end = L.dayEnd(S, day);
    const stops = L.dayStops(S, day);
    const pts = [Object.assign({ kind: 'start' }, start)];
    stops.forEach(s => pts.push(Object.assign({ kind: 'stop' }, L.stopPt(s))));
    if (end && !end.auto) pts.push(Object.assign({ kind: 'end' }, end));
    // art arda aynı yerde olan noktaları temizle (0 mil bacak)
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].kind === 'end' && L.hav(out[out.length - 1], pts[i]) < 0.25) { out[out.length - 1] = Object.assign({}, out[out.length - 1], { alsoEnd: true, endLabel: pts[i].label, hotel: pts[i].hotel }); continue; }
      out.push(pts[i]);
    }
    return out;
  };

  L.planKey = function (S, idx) {
    const day = S.days[idx];
    const pts = L.dayPoints(S, idx).map(p => p.lat.toFixed(3) + ',' + p.lng.toFixed(3)).join('|');
    return L.hashStr([pts, day.date, S.settings.epa, S.settings.winter, S.settings.startSoc, S.settings.minSoc, S.settings.chargeTo, S.settings.avgKw, S.settings.startTime, S.settings.visitMin, S.settings.network].join('~'));
  };

  L.computeDay = async function (S, idx) {
    const day = S.days[idx], st = S.settings;
    const pts = L.dayPoints(S, idx);
    const res = { key: L.planKey(S, idx), pts, events: [], charges: [], warnings: [], mi: 0, sec: 0 };
    if (pts.length < 2) { res.empty = true; res.events = pts.map(p => ({ type: p.kind, cum: 0, pt: p, sec: 0 })); return res; }
    let route = await L.osrmRoute(pts);
    if (!route) { route = L.fallbackRoute(pts); res.warnings.push('Rota sunucusuna ulaşılamadı: kuş uçuşu × 1,25 tahmini kullanıldı.'); }
    res.route = route; res.mi = route.mi; res.sec = route.sec;
    const cum = L.scaleCum(L.cumulative(route.geom), route.mi);
    res.cum = cum;
    // durak konumları (bacak sınırları)
    const legCum = [0]; route.legs.forEach(l => legCum.push(legCum[legCum.length - 1] + l.mi));
    const driveAt = c => {
      let acc = 0;
      for (let i = 0; i < route.legs.length; i++) {
        const l = route.legs[i];
        if (c <= legCum[i + 1] + 1e-6 || i === route.legs.length - 1) return acc + (l.mi ? (c - legCum[i]) / l.mi * l.sec : 0);
        acc += l.sec;
      }
      return acc;
    };
    const ev = pts.map((p, i) => ({ type: p.kind, pt: p, cum: legCum[i] || 0 }));
    if (route.mi > 25 || true) {
      const plan = await L.planCharging(route, cum, st);
      res.charges = plan.charges; res.warnings = res.warnings.concat(plan.warnings); res.endSoc = plan.endSoc;
      plan.charges.forEach(c => ev.push({ type: 'charge', cum: c.pos, st: c }));
    }
    if (!res.charges.length) {
      try { const nb = await L.findChargers(route.geom, cum, 0, route.mi, st.network); res.nearby = nb.sort((a, b) => (b.stalls || 0) - (a.stalls || 0)).slice(0, 4).sort((a, b) => a.pos - b.pos); } catch (e) { res.nearby = []; }
    }
    ev.sort((a, b) => a.cum - b.cum || (a.type === 'charge' ? 1 : -1) * 0);
    // zaman çizelgesi
    const [hh, mm] = st.startTime.split(':').map(Number);
    let t = new Date(day.date + 'T00:00:00'); t.setHours(hh, mm, 0, 0);
    let t0 = t.getTime(), dwell = 0, driveSec = 0;
    ev.forEach(e => {
      e.eta = t0 + (driveAt(e.cum) + dwell) * 1000;
      if (e.type === 'stop') { const s = S.stops[e.pt.id]; e.dwell = (s && s.visitMin || st.visitMin) * 60; dwell += e.dwell; }
      else if (e.type === 'charge') { e.dwell = e.st.chargeMin * 60; dwell += e.dwell; }
      else e.dwell = 0;
    });
    res.events = ev; res.dwellSec = dwell;
    res.totalSec = route.sec + dwell;
    res.endEta = t0 + res.totalSec * 1000;
    return res;
  };

  /* uzun günlerde ara konaklama noktası (≈ hedef sürüş saatinde) */
  L.midpoint = function (plan, hours) {
    if (!plan || !plan.route) return null;
    const target = hours * 3600, perMi = plan.route.sec / plan.route.mi;
    // şarj molaları dahil: kabaca sürüş süresi + şarj süreleri
    let want = plan.cum[plan.cum.length - 1];
    let acc = 0, pos = 0, charges = plan.charges.slice();
    for (const c of charges) { const drv = (c.pos - pos) * perMi; if (acc + drv > target) break; acc += drv + c.chargeMin * 60; pos = c.pos; }
    pos = Math.min(want * 0.97, pos + Math.max(0, target - acc) / perMi);
    let i = plan.cum.findIndex(c => c >= pos); if (i < 0) i = plan.cum.length - 1;
    return { lat: plan.route.geom[i][0], lng: plan.route.geom[i][1], mi: pos };
  };

  /* ---------- otel arama: ücretsiz kahvaltı zincirleri ---------- */
  L.HOTEL_BRANDS = [
    { re: /embassy suites/i, tier: 'A', label: 'Embassy Suites', note: 'Sıcak, sipariş üzerine hazırlanan ücretsiz kahvaltı + akşam ikramı' },
    { re: /drury/i, tier: 'A', label: 'Drury Inn / Plaza', note: 'Sıcak ücretsiz kahvaltı + akşam sıcak yemek' },
    { re: /homewood suites/i, tier: 'A', label: 'Homewood Suites', note: 'Sıcak ücretsiz kahvaltı, mutfaklı süit' },
    { re: /hampton inn/i, tier: 'A', label: 'Hampton Inn', note: 'Sıcak ücretsiz kahvaltı' },
    { re: /residence inn/i, tier: 'A', label: 'Residence Inn', note: 'Ücretsiz sıcak kahvaltı, mutfaklı süit' },
    { re: /staybridge/i, tier: 'A', label: 'Staybridge Suites', note: 'Ücretsiz kahvaltı' },
    { re: /hyatt (place|house)/i, tier: 'A', label: 'Hyatt Place / House', note: 'Ücretsiz sıcak kahvaltı' },
    { re: /holiday inn express/i, tier: 'B', label: 'Holiday Inn Express', note: 'Ücretsiz kahvaltı' },
    { re: /home2 suites/i, tier: 'B', label: 'Home2 Suites', note: 'Ücretsiz kahvaltı' },
    { re: /towneplace/i, tier: 'B', label: 'TownePlace Suites', note: 'Ücretsiz kahvaltı' },
    { re: /springhill/i, tier: 'B', label: 'SpringHill Suites', note: 'Ücretsiz kahvaltı' },
    { re: /fairfield/i, tier: 'B', label: 'Fairfield Inn', note: 'Ücretsiz kahvaltı' },
    { re: /(comfort|sleep) (inn|suites)/i, tier: 'B', label: 'Comfort / Sleep Inn', note: 'Ücretsiz kahvaltı' },
    { re: /la quinta/i, tier: 'B', label: 'La Quinta', note: 'Ücretsiz kahvaltı' },
    { re: /best western plus/i, tier: 'B', label: 'Best Western Plus', note: 'Ücretsiz kahvaltı' }
  ];

  L.findHotels = async function (anchor) {
    const names = 'Embassy Suites|Drury|Homewood Suites|Hampton Inn|Residence Inn|Staybridge|Hyatt Place|Hyatt House|Holiday Inn Express|Home2 Suites|TownePlace|SpringHill|Fairfield|Comfort Inn|Comfort Suites|Sleep Inn|La Quinta|Best Western Plus';
    for (const r of [6000, 18000, 40000]) {
      const a = '(around:' + r + ',' + anchor.lat.toFixed(5) + ',' + anchor.lng.toFixed(5) + ')';
      const ql = '[out:json][timeout:30];(nwr["tourism"="hotel"]["name"~"' + names + '",i]' + a + ';nwr["amenity"="charging_station"]' + a + ';);out center tags 500;';
      const els = await L.overpass(ql);
      const chargers = [], hotels = [];
      els.forEach(el => {
        const lat = el.lat != null ? el.lat : el.center && el.center.lat, lng = el.lon != null ? el.lon : el.center && el.center.lon;
        if (lat == null) return;
        const t = el.tags || {};
        if (t.amenity === 'charging_station') { chargers.push({ lat, lng, name: t.name || t.operator || t.brand || 'Şarj', tesla: /tesla/i.test((t.network || '') + (t.brand || '') + (t.operator || '')) }); return; }
        const b = L.HOTEL_BRANDS.find(x => x.re.test(t.name || '')); if (!b) return;
        hotels.push({
          id: el.type + el.id, name: t.name, lat, lng, tier: b.tier, brand: b.label, note: b.note,
          address: [t['addr:housenumber'], t['addr:street'], t['addr:city']].filter(Boolean).join(' '),
          mi: L.hav(anchor, { lat, lng }), phone: t.phone || t['contact:phone'] || '', web: t.website || t['contact:website'] || ''
        });
      });
      hotels.forEach(h => {
        const near = chargers.map(c => ({ c, d: L.hav(h, c) })).filter(x => x.d < 0.5).sort((a, b) => a.d - b.d)[0];
        if (near) { h.charger = near.c; h.chargerMi = near.d; }
      });
      if (hotels.length >= 3 || r === 40000) {
        hotels.sort((a, b) => (a.tier === b.tier ? 0 : a.tier === 'A' ? -1 : 1) || (b.charger ? 1 : 0) - (a.charger ? 1 : 0) || a.mi - b.mi);
        // aynı isim+yakın koordinat tekilleştir
        const seen = new Set();
        return hotels.filter(h => { const k = h.name + h.lat.toFixed(3) + h.lng.toFixed(3); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 10);
      }
    }
    return [];
  };
})(window.ZR);
