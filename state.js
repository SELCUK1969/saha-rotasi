/* Uygulama durumu, kalıcılık, firma ekleme / çıkarma ve otomatik yeniden rotalama */
window.ZR = window.ZR || {};
(function (ZR) {
  const KEY = 'zr.state.v1';
  ZR.S = null;
  ZR.plans = {};      // dayId -> plan
  ZR.pending = {};    // dayId -> promise (hesaplanıyor)

  ZR.load = function () {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* bozuk kayıt */ }
    if (!st || !st.days) st = ZR.fresh();
    st.settings = Object.assign({}, ZR.DEFAULT_SETTINGS, st.settings || {});
    ZR.S = st; return st;
  };

  ZR.fresh = function () {
    const stops = {};
    ZR.SEED_STOPS.forEach(s => { stops[s.id] = Object.assign({ status: 'pending', visitNote: '' }, JSON.parse(JSON.stringify(s))); });
    return { v: ZR.SEED_VERSION, stops, days: JSON.parse(JSON.stringify(ZR.SEED_DAYS)), settings: Object.assign({}, ZR.DEFAULT_SETTINGS), dayId: null, tab: 'today', log: [] };
  };

  ZR.save = function () { try { localStorage.setItem(KEY, JSON.stringify(ZR.S)); } catch (e) { /* kota */ } };
  ZR.reset = function () { localStorage.removeItem(KEY); ZR.plans = {}; ZR.load(); ZR.save(); };

  ZR.dayIdx = id => ZR.S.days.findIndex(d => d.id === id);
  ZR.curIdx = function () {
    let i = ZR.dayIdx(ZR.S.dayId);
    if (i < 0) {
      i = ZR.S.days.findIndex(d => d.stops.some(id => ZR.S.stops[id].status === 'pending'));
      if (i < 0) i = 0;
      ZR.S.dayId = ZR.S.days[i].id;
    }
    return i;
  };
  ZR.inAnyDay = id => ZR.S.days.some(d => d.stops.includes(id));
  ZR.poolStops = () => Object.values(ZR.S.stops).filter(s => !ZR.inAnyDay(s.id));

  /* sıradaki durak (günde ilk bekleyen) */
  ZR.nextStop = function (day) { return day.stops.map(id => ZR.S.stops[id]).find(s => s.status === 'pending') || null; };
  ZR.dayProgress = function (day) {
    const all = day.stops.map(id => ZR.S.stops[id]).filter(s => s.status !== 'skipped');
    return { done: all.filter(s => s.status === 'done').length, total: all.length };
  };

  /* ---------- hesaplama (arka planda, önbellekli) ---------- */
  ZR.ensurePlan = function (idx, force) {
    const S = ZR.S, day = S.days[idx];
    const key = ZR.planKey(S, idx);
    const have = ZR.plans[day.id];
    if (!force && have && have.key === key) return Promise.resolve(have);
    if (ZR.pending[day.id] && ZR.pending[day.id].key === key) return ZR.pending[day.id].p;
    const p = ZR.computeDay(S, idx).then(r => { ZR.plans[day.id] = r; delete ZR.pending[day.id]; ZR.onPlan && ZR.onPlan(day.id); return r; })
      .catch(e => { delete ZR.pending[day.id]; console.warn('plan hatası', e); const r = { key, error: String(e), events: [], charges: [], warnings: ['Hesaplama hatası: ' + e.message], mi: 0, sec: 0 }; ZR.plans[day.id] = r; ZR.onPlan && ZR.onPlan(day.id); return r; });
    ZR.pending[day.id] = { key, p };
    return p;
  };
  ZR.planFresh = idx => { const p = ZR.plans[ZR.S.days[idx].id]; return p && p.key === ZR.planKey(ZR.S, idx) ? p : null; };

  /* tüm günleri sırayla hesapla (önce aktif gün) */
  let bg = false;
  ZR.computeAll = async function () {
    if (bg) return; bg = true;
    try {
      const order = ZR.S.days.map((_, i) => i);
      const cur = ZR.curIdx(); order.sort((a, b) => (a === cur ? -1 : b === cur ? 1 : a - b));
      for (const i of order) { await ZR.ensurePlan(i); await new Promise(r => setTimeout(r, 250)); }
    } finally { bg = false; }
  };

  /* ---------- değişiklikler ---------- */
  ZR.afterChange = async function (idx, opts) {
    ZR.save();
    ZR.onChange && ZR.onChange();
    if (idx != null && !(opts && opts.noOpt)) { try { if (await ZR.optimizeDay(ZR.S, idx)) { ZR.save(); } } catch (e) { console.warn(e); } ZR.onChange && ZR.onChange(); }
    ZR.computeAll();
  };

  ZR.confirmStop = function (id, note) {
    const s = ZR.S.stops[id]; s.status = 'done'; s.doneAt = new Date().toISOString(); if (note != null) s.visitNote = note;
    ZR.afterChange(null);
  };
  ZR.undoStop = function (id) { const s = ZR.S.stops[id]; s.status = 'pending'; delete s.doneAt; ZR.afterChange(ZR.dayIdx(ZR.S.dayId)); };
  ZR.skipStop = function (id) { ZR.S.stops[id].status = 'skipped'; ZR.afterChange(null); };

  ZR.moveStop = function (dayId, id, dir) {
    const d = ZR.S.days[ZR.dayIdx(dayId)], i = d.stops.indexOf(id), j = i + dir;
    if (j < 0 || j >= d.stops.length) return;
    d.stops.splice(i, 1); d.stops.splice(j, 0, id);
    ZR.afterChange(null);
  };

  /* rotadan çıkar → havuza; kalan duraklar otomatik yeniden sıralanır */
  ZR.removeFromRoute = function (id) {
    const di = ZR.S.days.findIndex(d => d.stops.includes(id));
    if (di < 0) return;
    const d = ZR.S.days[di]; d.stops = d.stops.filter(x => x !== id);
    const s = ZR.S.stops[id]; s.status = 'pending'; delete s.doneAt; s.pool = true;
    ZR.afterChange(di);
  };
  ZR.deleteStop = function (id) {
    ZR.S.days.forEach(d => { d.stops = d.stops.filter(x => x !== id); });
    delete ZR.S.stops[id]; ZR.afterChange(null);
  };
  /* rotaya ekle: dayId verilmezse en uygun gün seçilir. Döner: {idx, add} */
  ZR.addToRoute = function (id, dayId) {
    const s = ZR.S.stops[id]; let idx = dayId ? ZR.dayIdx(dayId) : -1, add = null;
    if (idx < 0) { const b = ZR.suggestDay(ZR.S, s); idx = b ? b.idx : ZR.curIdx(); add = b ? b.add : null; }
    const d = ZR.S.days[idx];
    ZR.S.days.forEach(x => { x.stops = x.stops.filter(y => y !== id); });
    d.stops.push(id); s.status = 'pending'; s.pool = false;
    ZR.afterChange(idx);
    return { idx, add };
  };
  ZR.newId = () => 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e3).toString(36);
  ZR.createStop = function (o) {
    const id = ZR.newId();
    ZR.S.stops[id] = Object.assign({ id, status: 'pending', visitNote: '', pri: 'Orta', phone: '', email: '', web: '', focus: '', note: '', custom: true }, o);
    return id;
  };
  ZR.optimizeNow = async function (idx) { const ch = await ZR.optimizeDay(ZR.S, idx); ZR.save(); ZR.onChange && ZR.onChange(); ZR.computeAll(); return ch; };

  ZR.setHotel = function (idx, h) { ZR.S.days[idx].hotel = h; ZR.afterChange(idx, { noOpt: false }); };
  ZR.setEnd = function (idx, end) { ZR.S.days[idx].end = end; ZR.S.days[idx].hotel = null; ZR.afterChange(idx); };

  /* uzun günü ara konaklama noktasında ikiye böl */
  ZR.splitDay = function (idx, hotel) {
    const d = ZR.S.days[idx];
    const nd = { id: 'd' + Date.now().toString(36), date: ZR.addDays(d.date, 1), title: d.title + ' (devam)', region: d.region, kind: 'transit', stops: [], end: d.end ? JSON.parse(JSON.stringify(d.end)) : null, hotel: d.hotel || null, note: 'Ara konaklamadan devam.' };
    if (!nd.end && !nd.hotel) { const last = ZR.dayStops(ZR.S, d).pop(); if (last) nd.end = { label: last.city + ', ' + last.st, lat: last.lat, lng: last.lng }; }
    d.hotel = hotel; d.end = null;
    d.title = d.title.replace(/ \(devam\)$/, '') + ' · ara konaklama';
    ZR.S.days.splice(idx + 1, 0, nd);
    for (let i = idx + 2; i < ZR.S.days.length; i++) { if (ZR.S.days[i].date <= ZR.S.days[i - 1].date) ZR.S.days[i].date = ZR.addDays(ZR.S.days[i - 1].date, 1); else break; }
    ZR.afterChange(null);
  };
  ZR.addDays = function (iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  /* yedek: dışa / içe aktar */
  ZR.exportJson = () => JSON.stringify({ stops: ZR.S.stops, days: ZR.S.days, settings: ZR.S.settings }, null, 1);
  ZR.importJson = function (txt) {
    const o = JSON.parse(txt); if (!o.stops || !o.days) throw new Error('Geçersiz yedek dosyası');
    ZR.S = Object.assign(ZR.fresh(), o); ZR.plans = {}; ZR.save();
  };
})(window.ZR);
