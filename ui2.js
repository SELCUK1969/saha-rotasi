/* Harita, Firmalar, Ayarlar ekranları ve alt sayfalar (sheet) */
window.ZR = window.ZR || {};
(function (ZR) {
  const esc = ZR.esc, I = ZR.icons;

  /* ====================== HARİTA ====================== */
  let map = null, layer = null, allTrip = false;
  const divIcon = (cls, html) => L.divIcon({ className: '', html: `<div class="mk ${cls}">${html}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });

  ZR.viewMap = function () {
    const idx = ZR.curIdx();
    return ZR.dayChips(idx) + `<div class="maptools"><label class="sw"><input type="checkbox" id="alltrip" ${allTrip ? 'checked' : ''}><span></span>Tüm seyahat</label>
      <span class="legend"><i class="lg s"></i>Ziyaret <i class="lg e"></i>Şarj <i class="lg h"></i>Otel</span></div><div id="map"></div>
      <p class="hint pad">Harita çizimi bilgi içindir; navigasyon Google Maps ile yapılır ve arabaya (CarPlay / Android Auto) yansır.</p>`;
  };

  ZR.mountMap = function () {
    const el = document.getElementById('map'); if (!el) return;
    if (map) { map.remove(); map = null; }
    map = L.map(el, { zoomControl: false, attributionControl: true }).setView([29.5, -88], 5);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom: 18, subdomains: 'abcd', attribution: '© OpenStreetMap · © CARTO' }).addTo(map);
    layer = L.layerGroup().addTo(map);
    ZR.drawMap();
    const cb = document.getElementById('alltrip'); if (cb) cb.onchange = () => { allTrip = cb.checked; ZR.drawMap(); };
  };

  ZR.drawMap = function () {
    if (!map) return;
    layer.clearLayers(); const S = ZR.S; let bounds = [];
    const idxs = allTrip ? S.days.map((_, i) => i) : [ZR.curIdx()];
    idxs.forEach(i => {
      const plan = ZR.planFresh(i); if (!plan) { ZR.ensurePlan(i); return; }
      if (plan.route && !plan.empty) { L.polyline(plan.route.geom, { color: '#04252b', weight: 9, opacity: .9 }).addTo(layer); L.polyline(plan.route.geom, { color: i === ZR.curIdx() || !allTrip ? '#ffe14d' : '#8b7aa8', weight: 4.5, opacity: .95 }).addTo(layer); plan.route.geom.forEach(p => bounds.push(p)); }
      let n = 0;
      plan.events.forEach(e => {
        let m;
        if (e.type === 'stop') { n++; const s = S.stops[e.pt.id]; m = L.marker([e.pt.lat, e.pt.lng], { icon: divIcon('s ' + s.status, s.status === 'done' ? '✓' : n) }); m.bindPopup(`<b>${esc(s.name)}</b><br>${esc(s.address)}<br><a href="${ZR.gmDir(null, ZR.stopLoc(s))}" target="_blank" rel="noopener">Google Maps ile git</a>`); }
        else if (e.type === 'charge') { m = L.marker([e.st.lat, e.st.lng], { icon: divIcon('e', '⚡') }); m.bindPopup(`<b>${esc(e.st.name)}</b><br>${esc(e.st.net)}${e.st.stalls ? ' · ' + e.st.stalls + ' stall' : ''}<br>%${e.st.arrSoc} → %${e.st.toSoc} · ~${e.st.chargeMin} dk<br><a href="${ZR.gmDir(null, e.st.lat.toFixed(5) + ',' + e.st.lng.toFixed(5))}" target="_blank" rel="noopener">Google Maps ile git</a>`); }
        else if (e.type === 'end') m = L.marker([e.pt.lat, e.pt.lng], { icon: divIcon(e.pt.hotel ? 'h' : 'p', e.pt.hotel ? '⌂' : '■') }).bindPopup('<b>' + esc(e.pt.label) + '</b>');
        else if (e.type === 'start' && i === idxs[0]) m = L.marker([e.pt.lat, e.pt.lng], { icon: divIcon('p', '●') }).bindPopup('Çıkış: ' + esc(e.pt.label));
        if (m) { m.addTo(layer); bounds.push([e.pt ? e.pt.lat : e.st.lat, e.pt ? e.pt.lng : e.st.lng]); }
      });
    });
    if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });
  };

  /* ====================== FİRMALAR ====================== */
  let q = '';
  ZR.viewFirms = function () {
    const S = ZR.S; const m = s => !q || (s.name + ' ' + s.city + ' ' + s.address + ' ' + s.focus).toLowerCase().includes(q.toLowerCase());
    let h = `<div class="sec first"><div class="titlerow"><h2 class="pg">Firmalar</h2><button class="btn primary sm" data-act="newStop">${I.plus}Yeni firma</button></div>
      <input id="q" class="inp" type="search" placeholder="Firma, şehir veya parça ara…" value="${esc(q)}"></div>`;
    S.days.forEach(d => {
      const st = d.stops.map(id => S.stops[id]).filter(m); if (!st.length) return;
      const dp = ZR.dateParts(d.date);
      h += `<div class="sec"><h4>${dp.d} ${dp.m} · ${esc(d.title)}</h4>${st.map(s => ZR.firmRow(s)).join('')}</div>`;
    });
    const pool = ZR.poolStops().filter(m);
    h += `<div class="sec"><h4>Aday havuzu <em>(programda değil)</em></h4>${pool.length ? pool.map(s => ZR.firmRow(s, true)).join('') : '<p class="hint">Havuz boş. Rotadan çıkarılan firmalar burada bekler, istediğiniz zaman tekrar eklenir.</p>'}</div>`;
    return h;
  };
  ZR.firmRow = function (s, pool) {
    return `<div class="firm ${s.status}"><div class="fi" data-act="stopSheet" data-id="${s.id}"><b>${esc(s.name)}</b><small>${esc(s.city)}, ${s.st} · ${esc(s.pri)}${s.optional ? ' · opsiyonel' : ''}${s.status === 'done' ? ' · ziyaret edildi' : s.status === 'skipped' ? ' · atlandı' : ''}</small></div>
      ${pool ? `<button class="btn sm" data-act="addPool" data-id="${s.id}">${I.plus}Rotaya ekle</button>` : ''}</div>`;
  };

  /* ====================== AYARLAR ====================== */
  ZR.viewSettings = function () {
    const st = ZR.S.settings;
    const f = (k, label, unit, step, hint) => `<label class="fld"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><div class="num"><input type="number" inputmode="decimal" data-set="${k}" value="${st[k]}" step="${step || 1}"><em>${unit || ''}</em></div></label>`;
    const eff = Math.round(st.epa * st.winter * (st.startSoc - st.minSoc) / 100), eff2 = Math.round(st.epa * st.winter * (st.chargeTo - st.minSoc) / 100);
    return `<div class="sec first"><h2 class="pg">Ayarlar</h2></div>
    <div class="sec"><h4>Mercedes EQS 580 · şarj planı</h4>
      ${f('epa', 'EPA menzili', 'mil', 5, 'Sedan ≈ 340, SUV ≈ 305')}
      ${f('winter', 'Ocak / otoyol faktörü', '×', 0.01, 'Soğuk hava + 70-75 mph')}
      ${f('startSoc', 'Gün başı şarj', '%', 1)}${f('minSoc', 'İstasyona varış asgari', '%', 1)}${f('chargeTo', 'Supercharger hedefi', '%', 1)}
      ${f('avgKw', 'Ortalama şarj gücü', 'kW', 5, '10→80 % için')}
      <label class="fld"><span>Ağ<small>Aday şarj istasyonları</small></span><select data-set="network" class="inp"><option value="tesla" ${st.network === 'tesla' ? 'selected' : ''}>Yalnızca Tesla Supercharger</option><option value="tesla+ea" ${st.network === 'tesla+ea' ? 'selected' : ''}>Tesla + Electrify America</option></select></label>
      <p class="hint">Bu ayarlarla bir şarj arası ≈ <b>${eff2} mil</b> (gün ilk etabı ≈ ${eff} mil). Tesla Supercharger erişimi için Mercedes-Benz'in NACS adaptörü ve Tesla uygulamasında araç eşleştirmesi gerekir; istasyon verisi OpenStreetMap'ten gelir, güncel doluluk için Google Maps / Tesla uygulamasını kontrol edin.</p></div>
    <div class="sec"><h4>Gün akışı</h4>
      <label class="fld"><span>Gün başlangıç saati</span><div class="num"><input type="time" data-set="startTime" value="${st.startTime}"></div></label>
      ${f('visitMin', 'Ziyaret süresi', 'dk', 5, 'Her durak için varsayılan')}</div>
    <div class="sec"><h4>Yedek</h4><div class="btnrow wrap"><button class="btn" data-act="exportData">Yedeği göster / kopyala</button><button class="btn" data-act="importData">Yedekten yükle</button><button class="btn ghost danger" data-act="resetData">Başlangıç verisine dön</button></div></div>
    <div class="sec"><h4>Hesap</h4><p class="hint">Sorumlu e-posta: <b>sam@seltrontech.us</b></p><a class="btn" href="${ZR.reportMailto()}">Ziyaret raporunu e-posta taslağı olarak aç</a><p class="hint">Taslak e-posta uygulamanızda açılır; göndermeden önce siz kontrol edersiniz.</p></div>
    <div class="sec"><h4>Telefona kurulum</h4><p class="hint"><b>iPhone:</b> Safari'de açın → Paylaş → <i>Ana Ekrana Ekle</i>.<br><b>Android:</b> Chrome'da açın → ⋮ → <i>Uygulamayı yükle</i>.<br>Araba bağlantısı: navigasyon Google Maps'te açıldığı için CarPlay / Android Auto rotayı otomatik gösterir.</p></div>`;
  };

  ZR.reportMailto = function () {
    const S = ZR.S, L = ['Florida/Teksas ziyaret raporu', ''];
    S.days.forEach(d => d.stops.forEach(id => { const s = S.stops[id]; if (s.status !== 'pending') L.push((s.status === 'done' ? '[Ziyaret edildi] ' : '[Atlandı] ') + s.name + ' — ' + s.city + ', ' + s.st + (s.visitNote ? '\n   Not: ' + s.visitNote : '')); }));
    return 'mailto:sam@seltrontech.us?subject=' + encodeURIComponent('Ziyaret raporu — Florida/Teksas') + '&body=' + encodeURIComponent(L.join('\n'));
  };

  /* ====================== SHEET ====================== */
  ZR.sheet = function (html, cls) {
    const el = ZR.$('#sheet'); el.className = 'on ' + (cls || ''); el.innerHTML = `<div class="scrim" data-act="closeSheet"></div><div class="panel"><div class="grab"></div><button class="xbtn" data-act="closeSheet" aria-label="Kapat">${I.x}</button>${html}</div>`;
    el.querySelector('.panel').scrollTop = 0;
  };
  ZR.closeSheet = function () { const el = ZR.$('#sheet'); el.className = ''; el.innerHTML = ''; };

  ZR.stopSheet = function (id) {
    const s = ZR.S.stops[id]; if (!s) return;
    const di = ZR.S.days.findIndex(d => d.stops.includes(id));
    const l = (ic, label, v, href) => v ? `<div class="kv">${ic}<div><small>${label}</small>${href ? `<a href="${href}" target="_blank" rel="noopener">${esc(v)}</a>` : `<b>${esc(v)}</b>`}</div></div>` : '';
    ZR.sheet(`<h3>${esc(s.name)}</h3><p class="addr">${esc(s.address)}</p>
      <span class="tag pri-${s.pri === 'Yüksek' ? 'h' : s.pri === 'Orta' ? 'm' : 'r'}">${esc(s.pri)}</span>${s.optional ? '<span class="tag opt">Opsiyonel</span>' : ''}${s.approx ? '<span class="tag opt">Konum yaklaşık</span>' : ''}
      ${s.focus ? `<p class="focus">${esc(s.focus)}</p>` : ''}${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
      ${l(I.phone, 'Telefon', s.phone, s.phone ? 'tel:' + s.phone.replace(/[^+\d]/g, '') : '')}${l('', 'E-posta', s.email, s.email && s.email.includes('@') ? 'mailto:' + s.email : '')}${l('', 'Web', s.web && s.web.replace(/^https?:\/\//, ''), s.web)}
      <label class="fld col"><span>Görüşme notu <small>stok, fiyat, kişi, teslim süresi</small></span><textarea id="vnote" class="inp" rows="3" placeholder="Not ekleyin…">${esc(s.visitNote || '')}</textarea></label>
      <a class="btn primary big" href="${ZR.gmDir(null, ZR.stopLoc(s))}" target="_blank" rel="noopener">${I.nav}Google Maps ile git</a>
      <div class="btnrow wrap">
        ${s.status === 'pending' && di >= 0 ? `<button class="btn ok" data-act="confirmNow" data-id="${id}">${I.check}Ziyareti onayla</button><button class="btn" data-act="skipStop" data-id="${id}">${I.skip}Atla</button>` : ''}
        ${s.status !== 'pending' ? `<button class="btn" data-act="undoStop" data-id="${id}">${I.undo}Geri al</button>` : ''}
        <button class="btn" data-act="saveNote" data-id="${id}">Notu kaydet</button>
        ${di >= 0 ? `<button class="btn ghost danger" data-act="removeStop" data-id="${id}">${I.x}Rotadan çıkar</button>` : `<button class="btn" data-act="addPool" data-id="${id}">${I.plus}Rotaya ekle</button>${s.custom ? `<button class="btn ghost danger" data-act="delStop" data-id="${id}">Sil</button>` : ''}`}
      </div>${s.doneAt ? `<p class="hint">Onay: ${new Date(s.doneAt).toLocaleString('tr-TR')}</p>` : ''}`);
  };

  ZR.confirmSheet = function (id) {
    const s = ZR.S.stops[id];
    ZR.sheet(`<h3>Ziyareti onayla</h3><p class="addr">${esc(s.name)}</p>
      <label class="fld col"><span>Görüşme notu <small>isteğe bağlı</small></span><textarea id="vnote" class="inp" rows="4" placeholder="Stok durumu, fiyat, görüşülen kişi, teslim süresi…">${esc(s.visitNote || '')}</textarea></label>
      <button class="btn ok big" data-act="confirmNow" data-id="${id}">${I.check}Onayla ve sıradakine geç</button>`);
  };

  ZR.chargerSheet = function (dayId, cum) {
    const idx = ZR.dayIdx(dayId), plan = ZR.planFresh(idx); if (!plan) return;
    const e = plan.events.find(x => x.type === 'charge' && Math.abs(x.cum - cum) < 0.01); if (!e) return;
    const c = e.st, ll = x => x.lat.toFixed(5) + ',' + x.lng.toFixed(5);
    ZR.sheet(`<h3>${I.bolt} ${esc(c.name)}</h3><p class="addr">${esc(c.net)}${c.street ? ' · ' + esc(c.street) : ''}${c.city ? ', ' + esc(c.city) : ''}</p>
      <div class="stats sm"><div><b>%${c.arrSoc}</b><span>varışta</span></div><div><b>%${c.toSoc}</b><span>hedef</span></div><div><b>~${c.chargeMin}</b><span>dakika</span></div><div><b>${c.stalls || '?'}</b><span>stall</span></div></div>
      <p class="hint">Rota üzerinde ${Math.round(c.pos)}. mil · rotadan ${c.off.toFixed(1)} mil sapma${c.kw ? ' · ' + c.kw + ' kW' : ''}. Güncel doluluk için Tesla uygulaması / Google Maps'e bakın.</p>
      ${c.virtual ? `<a class="btn" href="${ZR.gmSearch('Tesla Supercharger near ' + ll(c))}" target="_blank" rel="noopener">Google Maps'te Supercharger ara</a>` : `<a class="btn primary big" href="${ZR.gmDir(null, ll(c))}" target="_blank" rel="noopener">${I.nav}Google Maps ile git</a>`}
      ${c.alts && c.alts.length ? '<h4>Yakın alternatifler</h4>' + c.alts.map(a => `<a class="alt" href="${ZR.gmDir(null, ll(a))}" target="_blank" rel="noopener"><b>${esc(a.name)}</b><small>${Math.round(a.pos)}. mil · ${a.stalls ? a.stalls + ' stall' : 'stall bilgisi yok'}${a.tesla ? '' : ' · ' + esc(a.net)}</small></a>`).join('') : ''}`);
  };

  /* ---------- otel ---------- */
  ZR.hotelSheet = async function (dayId, anchorOverride, mode) {
    const idx = ZR.dayIdx(dayId), S = ZR.S, day = S.days[idx], plan = ZR.planFresh(idx);
    const end = ZR.dayEnd(S, day) || ZR.dayStart(S, idx);
    let anchor = anchorOverride || { lat: end.lat, lng: end.lng, label: end.label };
    const long = plan && plan.totalSec > 9.5 * 3600;
    const head = `<h3>${I.bed} Konaklama önerisi</h3><p class="addr">${esc(anchor.label || '')}</p>
      ${long ? `<button class="btn" data-act="hotelMid" data-day="${dayId}">Ara konaklama öner (uzun gün · ${ZR.fmtDur(plan.totalSec)})</button>` : ''}
      <div class="searchrow"><input id="hq" class="inp" placeholder="Başka şehir / adres ara…"><button class="btn" data-act="hotelSearch" data-day="${dayId}">Ara</button></div>`;
    ZR.sheet(head + '<div id="hlist"><div class="calc"><i class="spin"></i>Oteller aranıyor…</div></div>');
    try {
      const list = await ZR.findHotels(anchor);
      const box = document.getElementById('hlist'); if (!box) return;
      ZR._hotels = list;
      box.innerHTML = list.length ? list.map((h, i) => `<div class="hotel"><div class="ht"><span class="tier ${h.tier}">${h.tier === 'A' ? 'Üst sınıf kahvaltı' : 'Ücretsiz kahvaltı'}</span><h5>${esc(h.name)}</h5>
        <small>${esc(h.note)} · merkeze ${h.mi.toFixed(1)} mil${h.address ? ' · ' + esc(h.address) : ''}</small>
        ${h.charger ? `<small class="evn">${I.bolt}Yakında şarj: ${esc(h.charger.name)} (${Math.round(h.chargerMi * 1609)} m)</small>` : ''}</div>
        <div class="btnrow wrap"><a class="btn sm" href="${ZR.gmSearch(h.name + ' ' + (h.address || '') + ' ' + h.lat.toFixed(4) + ',' + h.lng.toFixed(4))}" target="_blank" rel="noopener">Yorum · fiyat</a><button class="btn sm ok" data-act="pickHotel" data-day="${dayId}" data-i="${i}" data-mid="${mode === 'mid' ? 1 : 0}">${I.check}Seç</button></div></div>`).join('') +
        '<p class="hint">Kahvaltı bilgisi zincir politikasına dayanır (özel indirim/oda tipine göre değişebilir). Temizlik için Google Maps yorumlarında 4,2★ ve üzerini hedefleyin. Şarj istasyonu, otel ~800 m içinde OpenStreetMap\'te kayıtlıysa gösterilir.</p>'
        : '<p class="hint">Bu bölgede kahvaltılı zincir otel bulunamadı. Yukarıdan başka bir şehir arayın.</p>';
    } catch (e) {
      const box = document.getElementById('hlist'); if (box) box.innerHTML = '<div class="warn">Otel verisi alınamadı (internet bağlantısı?). Daha sonra tekrar deneyin veya <a href="' + ZR.gmSearch('hotel with free breakfast near ' + anchor.lat.toFixed(4) + ',' + anchor.lng.toFixed(4)) + '" target="_blank" rel="noopener">Google Maps\'te arayın</a>.</div>';
    }
  };

  /* ---------- firma ekle ---------- */
  ZR.newStopSheet = function (dayId) {
    ZR._draft = { pick: null };
    const days = ZR.S.days.filter(d => d.kind !== 'rest' && d.kind !== 'base');
    ZR.sheet(`<h3>Yeni firma ekle</h3><p class="hint">Yol üzerinde karşınıza çıkan firmayı ekleyin; seçilen günün sırası otomatik yeniden düzenlenir.</p>
      ${ZR.poolStops().length ? '<div class="poolq"><small>Havuzdan hızlı ekle</small>' + ZR.poolStops().map(p => `<button class="btn sm" data-act="addPool" data-id="${p.id}" data-day="${dayId || ''}">${esc(p.name.split(' (')[0])}</button>`).join('') + '</div>' : ''}
      <label class="fld col"><span>Firma adı</span><input id="nf-name" class="inp" placeholder="Örn. Gulf Aero Parts"></label>
      <label class="fld col"><span>Adres veya yer ara</span><div class="searchrow"><input id="nf-addr" class="inp" placeholder="Cadde, şehir (veya enlem,boylam)"><button class="btn" data-act="geoSearch">Ara</button></div></label>
      <button class="btn ghost sm" data-act="useMyLoc">${I.pin}Şu anki konumumu kullan</button>
      <div id="nf-res"></div>
      <label class="fld col"><span>Telefon</span><input id="nf-phone" class="inp" inputmode="tel"></label>
      <label class="fld col"><span>Parça / odak</span><input id="nf-focus" class="inp" placeholder="Parça, model…"></label>
      <label class="fld col"><span>Gün</span><select id="nf-day" class="inp"><option value="">Otomatik (en az ek mesafe)</option>${days.map(d => { const p = ZR.dateParts(d.date); return `<option value="${d.id}" ${d.id === dayId ? 'selected' : ''}>${p.d} ${p.m} · ${esc(d.title)}</option>`; }).join('')}</select></label>
      <button class="btn primary big" data-act="saveNew">${I.plus}Rotaya ekle</button>`);
  };

  ZR.exportSheet = function () {
    ZR.sheet(`<h3>Yedek</h3><p class="hint">Metni kopyalayıp güvenli bir yere kaydedin.</p><textarea id="bk" class="inp mono" rows="10" readonly>${esc(ZR.exportJson())}</textarea><button class="btn primary" data-act="copyBk">Kopyala</button>`);
  };
  ZR.importSheet = function () {
    ZR.sheet(`<h3>Yedekten yükle</h3><p class="hint">Daha önce kopyaladığınız yedek metnini yapıştırın. Mevcut veriler değiştirilir.</p><textarea id="bk" class="inp mono" rows="10"></textarea><button class="btn primary" data-act="doImport">Yükle</button>`);
  };
})(window.ZR);
