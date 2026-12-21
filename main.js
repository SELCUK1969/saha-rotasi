/* Başlatma, sekmeler ve eylemler */
(function (ZR) {
  const $ = ZR.$, esc = ZR.esc;
  const TABS = { today: 'viewToday', cal: 'viewCalendar', map: 'viewMap', firms: 'viewFirms', set: 'viewSettings' };

  function render(keep) {
    const S = ZR.S, v = $('#view');
    const y = keep ? window.scrollY : 0;
    v.innerHTML = ZR[TABS[S.tab]]();
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
    document.body.dataset.tab = S.tab;
    if (S.tab === 'map') ZR.mountMap();
    const on = $('#daychips .chip.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
    if (keep) window.scrollTo(0, y);
  }
  ZR.render = render;
  let rt = null;
  const soon = () => { clearTimeout(rt); rt = setTimeout(() => { if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && $('#view').contains(document.activeElement)) return; if (ZR.S.tab === 'map') { ZR.drawMap(); return; } render(true); }, 80); };
  ZR.onChange = () => { if (ZR.S.tab === 'map') { ZR.drawMap(); } else render(true); };
  ZR.onPlan = () => { if (ZR.S.tab === 'map') ZR.drawMap(); else soon(); };

  function setTab(t) { ZR.S.tab = t; ZR.save(); render(); window.scrollTo(0, 0); }
  function go(idx) { ZR.S.dayId = ZR.S.days[idx].id; ZR.save(); }

  const A = {
    tab: el => setTab(el.dataset.tab),
    pickDay: el => { ZR.S.dayId = el.dataset.id; ZR.save(); render(); ZR.ensurePlan(ZR.curIdx()); },
    pickDayGo: el => { ZR.S.dayId = el.dataset.id; setTab('today'); ZR.ensurePlan(ZR.curIdx()); },
    nextDay: () => { const i = ZR.curIdx(); if (i < ZR.S.days.length - 1) { go(i + 1); render(); window.scrollTo(0, 0); } },
    closeSheet: () => ZR.closeSheet(),
    stopSheet: el => ZR.stopSheet(el.dataset.id),
    confirmSheet: el => ZR.confirmSheet(el.dataset.id),
    chargerSheet: el => ZR.chargerSheet(el.dataset.day, parseFloat(el.dataset.cum)),
    confirmNow: el => {
      const id = el.dataset.id, t = $('#vnote'); ZR.confirmStop(id, t ? t.value.trim() : null); ZR.closeSheet();
      const n = ZR.nextStop(ZR.S.days[ZR.curIdx()]); ZR.toast(n ? 'Onaylandı ✓  Sıradaki: ' + n.name : 'Onaylandı ✓  Günün ziyaretleri tamam');
    },
    saveNote: el => { const t = $('#vnote'); ZR.S.stops[el.dataset.id].visitNote = t ? t.value.trim() : ''; ZR.save(); ZR.closeSheet(); ZR.toast('Not kaydedildi'); render(true); },
    skipStop: el => { ZR.skipStop(el.dataset.id); ZR.closeSheet(); ZR.toast('Atlandı. Rota güncellendi'); },
    undoStop: el => { ZR.undoStop(el.dataset.id); ZR.closeSheet(); ZR.toast('Geri alındı'); },
    removeStop: el => { const s = ZR.S.stops[el.dataset.id]; ZR.removeFromRoute(el.dataset.id); ZR.closeSheet(); ZR.toast(s.name + ' rotadan çıkarıldı · gün yeniden düzenleniyor'); },
    delStop: el => { ZR.deleteStop(el.dataset.id); ZR.closeSheet(); ZR.toast('Silindi'); },
    addPool: el => { const r = ZR.addToRoute(el.dataset.id, el.dataset.day || null); ZR.closeSheet(); const d = ZR.S.days[r.idx], p = ZR.dateParts(d.date); ZR.toast(p.d + ' ' + p.m + ' gününe eklendi' + (r.add != null ? ' (+' + ZR.fmtMi(r.add) + ')' : '') + ' · sıra yenilendi', 4200); },
    mv: el => ZR.moveStop(el.dataset.day, el.dataset.id, +el.dataset.dir),
    optimize: async el => { ZR.toast('Sürüş süreleri ile optimize ediliyor…'); const ch = await ZR.optimizeNow(ZR.dayIdx(el.dataset.id)); ZR.toast(ch ? 'Sıra yeniden düzenlendi' : 'Mevcut sıra zaten en uygun'); },
    newStop: () => ZR.newStopSheet(null),
    addToDay: el => ZR.newStopSheet(el.dataset.id),
    hotelSheet: el => ZR.hotelSheet(el.dataset.day),
    hotelMid: el => { const idx = ZR.dayIdx(el.dataset.day), p = ZR.planFresh(idx), m = ZR.midpoint(p, 8); if (!m) return; ZR.hotelSheet(el.dataset.day, { lat: m.lat, lng: m.lng, label: 'Rota üzerinde ≈ ' + Math.round(m.mi) + '. mil (≈ 8 saatlik sürüş)' }, 'mid'); },
    hotelSearch: async el => {
      const q = $('#hq').value.trim(); if (!q) return;
      try { const r = await ZR.geocode(q); if (!r.length) return ZR.toast('Yer bulunamadı'); ZR.hotelSheet(el.dataset.day, { lat: r[0].lat, lng: r[0].lng, label: r[0].label.split(',').slice(0, 3).join(',') }); }
      catch (e) { ZR.toast('Arama başarısız (internet?)'); }
    },
    pickHotel: el => {
      const h = ZR._hotels[+el.dataset.i], idx = ZR.dayIdx(el.dataset.day);
      const o = { name: h.name, lat: h.lat, lng: h.lng, address: h.address || '', brand: h.brand };
      ZR.closeSheet();
      if (el.dataset.mid === '1') { ZR.splitDay(idx, o); ZR.toast('Gün ikiye bölündü: ' + h.name + ' ara konaklama'); }
      else { ZR.setHotel(idx, o); ZR.toast(h.name + ' seçildi · sonraki günün çıkış noktası oldu'); }
    },
    geoSearch: async () => {
      const q = $('#nf-addr').value.trim(); if (!q) return; const box = $('#nf-res');
      const m = q.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);
      if (m) { ZR._draft.pick = { lat: +m[1], lng: +m[2], label: q, city: '', st: '' }; box.innerHTML = '<div class="pickd">Koordinat seçildi ✓</div>'; return; }
      box.innerHTML = '<div class="calc"><i class="spin"></i>Aranıyor…</div>';
      try {
        const r = await ZR.geocode(q); ZR._draft.list = r;
        box.innerHTML = r.length ? r.map((x, i) => `<button class="res" data-act="pickGeo" data-i="${i}">${esc(x.label)}</button>`).join('') : '<div class="warn">Sonuç yok. Daha ayrıntılı yazın (cadde + şehir + eyalet).</div>';
      } catch (e) { box.innerHTML = '<div class="warn">Arama başarısız (internet bağlantısı?).</div>'; }
    },
    pickGeo: el => {
      const x = ZR._draft.list[+el.dataset.i]; ZR._draft.pick = x;
      $('#nf-res').innerHTML = `<div class="pickd">✓ ${esc(x.label)}</div>`; $('#nf-addr').value = x.label.split(',').slice(0, 4).join(',');
    },
    useMyLoc: () => {
      if (!navigator.geolocation) return ZR.toast('Konum desteklenmiyor');
      navigator.geolocation.getCurrentPosition(async p => {
        const pick = { lat: p.coords.latitude, lng: p.coords.longitude, label: 'Konumum', city: '', st: '' };
        try { const j = await (await fetch('https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=' + pick.lat + '&lon=' + pick.lng)).json(); pick.label = j.display_name; pick.city = (j.address.city || j.address.town || j.address.village || ''); pick.st = (j.address['ISO3166-2-lvl4'] || '').replace('US-', ''); } catch (e) { /* adres yoksa koordinat */ }
        ZR._draft.pick = pick; $('#nf-addr').value = pick.label.split(',').slice(0, 4).join(','); $('#nf-res').innerHTML = `<div class="pickd">✓ ${esc(pick.label)}</div>`;
      }, () => ZR.toast('Konum izni verilmedi'), { enableHighAccuracy: true, timeout: 12000 });
    },
    saveNew: () => {
      const name = $('#nf-name').value.trim(), pk = ZR._draft.pick;
      if (!name) return ZR.toast('Firma adı gerekli');
      if (!pk) return ZR.toast('Adresi arayıp bir sonuç seçin');
      const parts = pk.label.split(',').map(x => x.trim());
      const id = ZR.createStop({ name, address: parts.slice(0, 4).join(', '), lat: pk.lat, lng: pk.lng, city: pk.city || parts[1] || '', st: pk.st || '', phone: $('#nf-phone').value.trim(), focus: $('#nf-focus').value.trim() });
      const r = ZR.addToRoute(id, $('#nf-day').value || null); ZR.closeSheet();
      const d = ZR.S.days[r.idx], p = ZR.dateParts(d.date); ZR.toast(name + ' · ' + p.d + ' ' + p.m + ' gününe eklendi' + (r.add != null ? ' (+' + ZR.fmtMi(r.add) + ')' : ''), 4500);
    },
    exportData: () => ZR.exportSheet(),
    importData: () => ZR.importSheet(),
    copyBk: async () => { const t = $('#bk'); t.select(); try { await navigator.clipboard.writeText(t.value); ZR.toast('Kopyalandı'); } catch (e) { document.execCommand('copy'); ZR.toast('Kopyalandı'); } },
    doImport: () => { try { ZR.importJson($('#bk').value); ZR.closeSheet(); render(); ZR.computeAll(); ZR.toast('Yedek yüklendi'); } catch (e) { ZR.toast('Geçersiz yedek: ' + e.message); } },
    resetData: () => { if (confirm('Tüm değişiklikler ve ziyaret onayları silinip başlangıç verisine dönülecek. Emin misiniz?')) { ZR.reset(); render(); ZR.computeAll(); ZR.toast('Başlangıç verisi yüklendi'); } }
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    if (el.tagName === 'A' && el.getAttribute('href')) return;
    if (e.target.closest('a[href]') && el.tagName !== 'A') return;
    const f = A[el.dataset.act]; if (f) { e.preventDefault(); f(el); }
  });
  document.addEventListener('change', e => {
    const k = e.target.dataset && e.target.dataset.set; if (!k) return;
    const t = e.target; ZR.S.settings[k] = t.type === 'number' ? (parseFloat(t.value) || 0) : t.value;
    ZR.save(); ZR.plans = {}; ZR.toast('Ayar kaydedildi · plan yeniden hesaplanıyor'); render(true); ZR.computeAll();
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'q') { const pos = e.target.selectionStart; render(true); const i = $('#q'); i.focus(); i.setSelectionRange(pos, pos); }
  });
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => A.tab(b)));

  ZR.load(); ZR.curIdx();
  window.addEventListener('DOMContentLoaded', () => {
    render(); ZR.computeAll();
    if ('serviceWorker' in navigator && /^https:|localhost|127\.0\.0\.1/.test(location.protocol + location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => { });
  });
})(window.ZR);
