/* Coğrafi yardımcılar: mesafe, OSRM rota, Overpass (şarj / otel), Nominatim (adres arama) */
window.ZR = window.ZR || {};
(function (ZR) {
  const R_MI = 3958.8;
  const rad = d => d * Math.PI / 180;

  ZR.hav = function (a, b) {
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R_MI * Math.asin(Math.sqrt(s));
  };

  ZR.fmtMi = m => m >= 100 ? Math.round(m) + ' mil' : (Math.round(m * 10) / 10) + ' mil';
  ZR.fmtDur = sec => {
    const m = Math.round(sec / 60), h = Math.floor(m / 60);
    return h ? h + ' sa ' + String(m % 60).padStart(2, '0') + ' dk' : m + ' dk';
  };

  /* ---------- küçük kalıcı önbellek ---------- */
  const mem = {};
  ZR.cacheGet = function (k, maxAgeMs) {
    try {
      if (mem[k]) return mem[k];
      const raw = localStorage.getItem('zrc:' + k);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (maxAgeMs && Date.now() - o.t > maxAgeMs) return null;
      mem[k] = o.v; return o.v;
    } catch (e) { return null; }
  };
  ZR.cacheSet = function (k, v) {
    mem[k] = v;
    try { localStorage.setItem('zrc:' + k, JSON.stringify({ t: Date.now(), v })); } catch (e) { /* kota dolu olabilir */ }
  };
  const hashStr = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  ZR.hashStr = hashStr;

  async function fetchJson(url, opts, timeoutMs) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), timeoutMs || 25000);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl.signal }, opts || {}));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(to); }
  }

  /* ---------- OSRM ---------- */
  const OSRM = ['https://router.project-osrm.org', 'https://routing.openstreetmap.de/routed-car'];
  const coordStr = pts => pts.map(p => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';');

  ZR.osrmTable = async function (pts) {
    if (pts.length < 2) return null;
    for (const base of OSRM) {
      try {
        const j = await fetchJson(base + '/table/v1/driving/' + coordStr(pts) + '?annotations=duration,distance', null, 15000);
        if (j.code === 'Ok') return { dur: j.durations, dist: j.distances.map(r => r.map(x => x / 1609.344)) };
      } catch (e) { /* sıradaki sunucu */ }
    }
    return null;
  };

  /* geometri: [[lat,lng],...]; legs: [{mi,sec}] */
  ZR.osrmRoute = async function (pts) {
    if (pts.length < 2) return null;
    const key = 'r:' + hashStr(coordStr(pts));
    const hit = ZR.cacheGet(key, 14 * 864e5);
    if (hit) return hit;
    for (const base of OSRM) {
      try {
        const j = await fetchJson(base + '/route/v1/driving/' + coordStr(pts) + '?overview=full&geometries=geojson&steps=false', null, 30000);
        if (j.code !== 'Ok' || !j.routes[0]) continue;
        const rt = j.routes[0];
        let g = rt.geometry.coordinates.map(c => [c[1], c[0]]);
        if (g.length > 2500) { const k = Math.ceil(g.length / 2500); g = g.filter((_, i) => i % k === 0 || i === g.length - 1); }
        const out = { geom: g, mi: rt.distance / 1609.344, sec: rt.duration, legs: rt.legs.map(l => ({ mi: l.distance / 1609.344, sec: l.duration })) };
        ZR.cacheSet(key, out);
        return out;
      } catch (e) { /* sıradaki sunucu */ }
    }
    return null;
  };

  /* Çevrimdışı / hata durumunda kaba rota: kuş uçuşu × 1.25, ortalama 55 mph */
  ZR.fallbackRoute = function (pts) {
    const geom = pts.map(p => [p.lat, p.lng]);
    const legs = [];
    for (let i = 1; i < pts.length; i++) { const mi = ZR.hav(pts[i - 1], pts[i]) * 1.25; legs.push({ mi, sec: mi / 55 * 3600 }); }
    return { geom, mi: legs.reduce((a, l) => a + l.mi, 0), sec: legs.reduce((a, l) => a + l.sec, 0), legs, approx: true };
  };

  /* ---------- polyline yardımcıları ---------- */
  ZR.cumulative = function (geom) {
    const cum = [0];
    for (let i = 1; i < geom.length; i++) cum.push(cum[i - 1] + ZR.hav({ lat: geom[i - 1][0], lng: geom[i - 1][1] }, { lat: geom[i][0], lng: geom[i][1] }));
    return cum;
  };
  /* geometriyi gerçek OSRM mesafesine ölçekle */
  ZR.scaleCum = function (cum, totalMi) { const f = cum[cum.length - 1] ? totalMi / cum[cum.length - 1] : 1; return cum.map(x => x * f); };

  /* nokta → polyline üzerinde en yakın vertex: {idx, off(mil)} */
  ZR.project = function (p, geom, from, to) {
    let best = Infinity, bi = -1;
    for (let i = from || 0; i <= (to == null ? geom.length - 1 : to); i++) {
      const dy = (geom[i][0] - p.lat) * 69, dx = (geom[i][1] - p.lng) * 69 * Math.cos(rad(p.lat));
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = i; }
    }
    return { idx: bi, off: Math.sqrt(best) };
  };

  ZR.simplify = function (geom, i0, i1, stepMi, cum) {
    const out = [geom[i0]]; let last = cum[i0];
    for (let i = i0 + 1; i < i1; i++) if (cum[i] - last >= stepMi) { out.push(geom[i]); last = cum[i]; }
    out.push(geom[i1]); return out;
  };

  /* ---------- Overpass ---------- */
  const OVP = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'];
  ZR.overpass = async function (ql) {
    const key = 'o:' + hashStr(ql);
    const hit = ZR.cacheGet(key, 7 * 864e5);
    if (hit) return hit;
    let lastErr;
    for (const base of OVP) {
      try {
        const j = await fetchJson(base, { method: 'POST', body: 'data=' + encodeURIComponent(ql), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 14000);
        if (j && j.elements) { ZR.cacheSet(key, j.elements); return j.elements; }
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Overpass erişilemedi');
  };

  /* ---------- Nominatim ---------- */
  ZR.geocode = async function (q) {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&countrycodes=us&q=' + encodeURIComponent(q);
    const j = await fetchJson(url, { headers: { 'Accept-Language': 'en' } }, 15000);
    return j.map(x => ({ lat: +x.lat, lng: +x.lon, label: x.display_name, type: x.type, city: (x.address && (x.address.city || x.address.town || x.address.village || x.address.hamlet || x.address.county)) || '', st: x.address && x.address.state_code ? x.address.state_code : '', house: !!(x.address && x.address.house_number) }));
  };

  /* ---------- Google Maps bağlantıları (telefonda uygulamayı + CarPlay / Android Auto'yu açar) ---------- */
  const enc = encodeURIComponent;
  ZR.gmPlace = function (o) { return o.approx || !o.address ? o.lat.toFixed(5) + ',' + o.lng.toFixed(5) : o.address; };
  ZR.gmDir = function (origin, dest, waypoints) {
    let u = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + enc(dest);
    if (origin) u += '&origin=' + enc(origin);
    if (waypoints && waypoints.length) u += '&waypoints=' + waypoints.map(enc).join('%7C');
    return u;
  };
  ZR.gmSearch = q => 'https://www.google.com/maps/search/?api=1&query=' + enc(q);
})(window.ZR);
