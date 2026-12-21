/* Arayüz çekirdeği + "Bugün" ve "Takvim" ekranları */
window.ZR = window.ZR || {};
(function (ZR) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  ZR.esc = esc;
  ZR.$ = (s, r) => (r || document).querySelector(s);
  const I = ZR.icons = {
    bolt: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>',
    bed: '<svg viewBox="0 0 24 24"><path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/></svg>',
    nav: '<svg viewBox="0 0 24 24"><path d="M12 2 4.5 21l7.5-4 7.5 4z"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m4 12.5 5 5L20 6.5"/></svg>',
    skip: '<svg viewBox="0 0 24 24"><path d="M5 5l9 7-9 7zM18 5v14"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="m6 14 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="m6 10 6 6 6-6"/></svg>',
    route: '<svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8.4 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.6"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.4"/></svg>',
    undo: '<svg viewBox="0 0 24 24"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12"/></svg>'
  };

  const DAYN = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  const MON = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  ZR.dateParts = iso => { const d = new Date(iso + 'T12:00:00'); return { d: d.getDate(), m: MON[d.getMonth()], w: DAYN[d.getDay()] }; };
  ZR.fmtTime = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

  ZR.toast = function (msg, ms) {
    const t = ZR.$('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(ZR._tt); ZR._tt = setTimeout(() => t.classList.remove('on'), ms || 3200);
  };

  /* ---------- Google Maps bağlantı kurucuları ---------- */
  ZR.stopLoc = s => ZR.gmPlace(s);
  ZR.evLoc = e => e.type === 'stop' ? ZR.gmPlace(ZR.S.stops[e.pt.id]) : (e.type === 'charge' ? e.st.lat.toFixed(5) + ',' + e.st.lng.toFixed(5) : ((e.pt.hotel && e.pt.address && /\d/.test(e.pt.address)) ? e.pt.address : e.pt.lat.toFixed(5) + ',' + e.pt.lng.toFixed(5)));

  /* sıradaki durağa: şarj noktaları ara nokta olarak eklenir */
  ZR.legTo = function (plan, stopId) {
    const ev = plan.events, ei = ev.findIndex(e => e.type === 'stop' && e.pt.id === stopId);
    if (ei < 0) return null;
    let from = 0;
    for (let i = 0; i < ei; i++) if (ev[i].type === 'start' || (ev[i].type === 'stop' && ZR.S.stops[ev[i].pt.id].status === 'done')) from = i;
    const ch = ev.slice(from + 1, ei).filter(e => e.type === 'charge');
    const mi = ev[ei].cum - ev[from].cum;
    return { from, ei, ch, mi, sec: plan.route ? mi * plan.route.sec / plan.route.mi : 0 };
  };

  /* günün tamamı: Google Maps ≤ 9 ara nokta → parçalara böl */
  ZR.dayLinks = function (plan) {
    const items = plan.events.filter(e => e.type !== 'start' && !(e.type === 'stop' && ZR.S.stops[e.pt.id].status !== 'pending'));
    if (!items.length) return [];
    const out = []; let origin = null, i = 0;
    while (i < items.length) {
      const chunk = items.slice(i, i + 9); i += 9;
      const dest = chunk[chunk.length - 1], wps = chunk.slice(0, -1).map(ZR.evLoc);
      out.push({ url: ZR.gmDir(origin, ZR.evLoc(dest), wps), n: chunk.length });
      origin = ZR.evLoc(dest);
    }
    return out;
  };

  /* ---------- gün çipleri ---------- */
  ZR.dayChips = function (idx) {
    return '<div class="chips" id="daychips">' + ZR.S.days.map((d, i) => {
      const p = ZR.dateParts(d.date), pr = ZR.dayProgress(d);
      const state = d.kind === 'rest' ? 'rest' : pr.total && pr.done === pr.total ? 'done' : pr.done ? 'part' : '';
      return `<button class="chip ${i === idx ? 'on' : ''} ${state}" data-act="pickDay" data-id="${d.id}"><b>${p.d}</b><span>${p.m} · ${p.w}</span><i></i></button>`;
    }).join('') + '</div>';
  };

  ZR.dayStats = function (day, plan) {
    const pr = ZR.dayProgress(day);
    if (!plan || plan.empty) return `<div class="stats"><div><b>${pr.done}/${pr.total}</b><span>ziyaret</span></div></div>`;
    return `<div class="stats">
      <div><b>${pr.done}/${pr.total}</b><span>ziyaret</span></div>
      <div><b>${Math.round(plan.mi)}</b><span>mil</span></div>
      <div><b>${ZR.fmtDur(plan.totalSec || plan.sec).replace(' dk', '').replace(' sa ', ':')}</b><span>toplam süre</span></div>
      <div class="ev"><b>${plan.charges.length}</b><span>şarj molası</span></div>
    </div>`;
  };

  /* ====================== BUGÜN ====================== */
  ZR.viewToday = function () {
    const S = ZR.S, idx = ZR.curIdx(), day = S.days[idx], plan = ZR.planFresh(idx);
    if (!plan) ZR.ensurePlan(idx);
    const dp = ZR.dateParts(day.date), nxt = ZR.nextStop(day);
    let h = ZR.dayChips(idx);
    h += `<section class="dayhead"><div class="dd"><b>${dp.d}</b><span>${dp.m}<br>${dp.w}</span></div><div><h2>${esc(day.title)}</h2><p>${esc(day.region)}</p></div></section>`;
    h += ZR.dayStats(day, plan);
    if (!plan) h += '<div class="calc"><i class="spin"></i>Rota, şarj ve süreler hesaplanıyor…</div>';
    else (plan.warnings || []).forEach(w => { h += `<div class="warn">${esc(w)}</div>`; });

    /* sıradaki adım */
    if (day.kind === 'rest' && !nxt) {
      h += `<div class="hero calm"><small>Serbest gün</small><h3>${esc(day.note || 'Dinlenme günü')}</h3><div class="btnrow"><button class="btn" data-act="nextDay">Sonraki güne geç</button><button class="btn ghost" data-act="addToDay" data-id="${day.id}">${I.plus}Firma ekle</button></div></div>`;
    } else if (nxt) {
      const leg = plan && !plan.empty ? ZR.legTo(plan, nxt.id) : null;
      const pr = ZR.dayProgress(day);
      h += `<div class="hero"><small>Sıradaki durak · ${pr.done + 1}/${pr.total}</small>
        <h3>${esc(nxt.name)}</h3>
        <p class="addr">${esc(nxt.address)}</p>
        ${nxt.optional ? '<span class="tag opt">Opsiyonel</span>' : ''}<span class="tag pri-${nxt.pri === 'Yüksek' ? 'h' : nxt.pri === 'Orta' ? 'm' : 'r'}">${esc(nxt.pri)}</span>
        ${nxt.focus ? `<p class="focus">${esc(nxt.focus)}</p>` : ''}
        ${leg ? `<div class="legline"><b>${ZR.fmtMi(leg.mi)}</b> · ${ZR.fmtDur(leg.sec)} sürüş${leg.ch.length ? ` · <em>${leg.ch.length} şarj molası</em>` : ''}</div>` : ''}`;
      if (leg && leg.ch.length) {
        leg.ch.forEach(c => { h += `<button class="mini ev" data-act="chargerSheet" data-day="${day.id}" data-cum="${c.cum}">${I.bolt}<span><b>${esc(c.st.name)}</b><small>${Math.round(c.cum - plan.events[leg.from].cum)} mil sonra · %${c.st.arrSoc} → %${c.st.toSoc} · ~${c.st.chargeMin} dk${c.st.stalls ? ' · ' + c.st.stalls + ' stall' : ''}</small></span></button>`; });
      }
      const link = leg ? ZR.gmDir(null, ZR.stopLoc(nxt), leg.ch.map(c => c.st.lat.toFixed(5) + ',' + c.st.lng.toFixed(5))) : ZR.gmDir(null, ZR.stopLoc(nxt));
      h += `<a class="btn primary big" href="${link}" target="_blank" rel="noopener">${I.nav}Google Maps ile git</a>
        <div class="btnrow"><a class="btn" href="tel:${esc(nxt.phone.replace(/[^+\d]/g, ''))}">${I.phone}Ara</a><button class="btn ok" data-act="confirmSheet" data-id="${nxt.id}">${I.check}Ziyareti onayla</button><button class="btn ghost" data-act="skipStop" data-id="${nxt.id}">${I.skip}Atla</button></div>
        <button class="linkbtn" data-act="stopSheet" data-id="${nxt.id}">Firma detayı ve notlar</button></div>`;
    } else {
      /* gün bitti → konaklama */
      const end = plan && plan.events.length ? plan.events[plan.events.length - 1] : null;
      const hotel = day.hotel;
      h += `<div class="hero calm"><small>${ZR.dayProgress(day).total ? 'Tüm ziyaretler tamam' : 'Sürüş günü'}</small>
        <h3>${hotel ? esc(hotel.name) : 'Konaklama'}</h3>
        <p class="addr">${hotel ? esc(hotel.address || 'Seçilen otel') : 'Bu gün için otel seçilmedi. Temiz, ücretsiz kahvaltılı ve yakınında şarj olan oteller önerilir.'}</p>`;
      if (end && end.type !== 'start' && !(plan && plan.empty)) h += `<a class="btn primary big" href="${ZR.gmDir(null, ZR.evLoc(end))}" target="_blank" rel="noopener">${I.nav}${hotel ? 'Otele git' : 'Gün sonu noktasına git'}</a>`;
      h += `<div class="btnrow"><button class="btn" data-act="hotelSheet" data-day="${day.id}">${I.bed}Otel öner</button><button class="btn ghost" data-act="nextDay">Sonraki gün</button></div></div>`;
    }

    h += ZR.chargeSection(day, plan);
    h += ZR.timeline(day, plan);
    if (plan && !plan.empty) {
      const links = ZR.dayLinks(plan);
      if (links.length) h += '<div class="sec"><h4>Tüm günü Google Maps\'te aç</h4><div class="btnrow wrap">' + links.map((l, i) => `<a class="btn" href="${l.url}" target="_blank" rel="noopener">${I.route}${links.length > 1 ? 'Bölüm ' + (i + 1) + ' (' + l.n + ' durak)' : 'Rotayı aç (' + l.n + ' durak)'}</a>`).join('') + '</div><p class="hint">Google Maps açıldığında araba bağlantısı (CarPlay / Android Auto) rotayı otomatik gösterir.</p></div>';
    }
    h += '<div class="sec"><div class="btnrow wrap"><button class="btn ghost" data-act="addToDay" data-id="' + day.id + '">' + I.plus + 'Bu güne firma ekle</button><button class="btn ghost" data-act="optimize" data-id="' + day.id + '">' + I.route + 'Sırayı yeniden optimize et</button><button class="btn ghost" data-act="hotelSheet" data-day="' + day.id + '">' + I.bed + 'Otel öner</button></div></div>';
    return h;
  };

  /* Rota boyunca Tesla Supercharger listesi + tek tuşla Google Maps'e ekle */
  ZR.chargeSection = function (day, plan) {
    const near = `<a class="btn evb big" href="${ZR.gmSearch('Tesla Supercharger')}" target="_blank" rel="noopener">${I.bolt}Yakındaki Tesla Supercharger'ları Google Maps'te bul</a>`;
    if (!plan || plan.empty) return '<div class="sec chg-sec"><h4>Tesla Supercharger</h4>' + near + '</div>';
    if (!plan.charges.length) return '<div class="sec chg-sec"><h4>Tesla Supercharger</h4><p class="hint">Bu gün zorunlu şarj molası yok (varışta tahmini %' + Math.max(0, plan.endSoc) + '). Rota üzerindeki istasyonlar:</p>' + near + (plan.nearby || []).map(c => `<a class="alt" href="${ZR.gmDir(null, c.lat.toFixed(5) + ',' + c.lng.toFixed(5))}" target="_blank" rel="noopener"><b>${esc(c.name)}</b><small>${Math.round(c.pos)}. mil${c.stalls ? ' · ' + c.stalls + ' stall' : ''}${c.street ? ' · ' + esc(c.street) : ''}</small></a>`).join('') + '</div>';
    const ll = c => c.lat.toFixed(5) + ',' + c.lng.toFixed(5);
    const rest = plan.events.filter(e => e.type === 'charge');
    const last = plan.events.filter(e => e.type !== 'start' && !(e.type === 'stop' && ZR.S.stops[e.pt.id].status !== 'pending')).pop();
    const wps = plan.events.filter(e => e.type !== 'start' && e !== last && !(e.type === 'stop' && ZR.S.stops[e.pt.id].status !== 'pending')).slice(0, 9).map(ZR.evLoc);
    const all = last ? ZR.gmDir(null, ZR.evLoc(last), wps) : '#';
    let h = '<div class="sec chg-sec"><h4>Tesla Supercharger · rota boyunca</h4>';
    h += `<a class="btn evb big" href="${all}" target="_blank" rel="noopener">${I.bolt}Şarj istasyonlarını Google Maps rotasına ekle</a>`;
    rest.forEach((e, i) => { const c = e.st; h += `<a class="alt" href="${ZR.gmDir(null, ll(c))}" target="_blank" rel="noopener"><b>${I.bolt.replace('<svg','<svg width="16" height="16"')}${i + 1}. ${esc(c.name)}</b><small>${Math.round(e.cum)}. mil · ${ZR.fmtTime(e.eta)} · %${c.arrSoc} → %${c.toSoc} · ~${c.chargeMin} dk${c.stalls ? ' · ' + c.stalls + ' stall' : ''}${c.street ? ' · ' + esc(c.street) : ''}</small></a>`; });
    h += near;
    return h + '<p class="hint">Duraklar ve şarj noktaları tek rotada gelir; Google Maps açılınca araba ekranına (CarPlay / Android Auto) yansır.</p></div>';
  };

  ZR.timeline = function (day, plan) {
    const S = ZR.S; let h = '<div class="sec"><h4>Günün akışı</h4><ol class="tl">';
    const start = ZR.dayStart(S, ZR.dayIdx(day.id));
    if (!plan || plan.empty || !plan.events.length) {
      h += `<li class="row start"><i></i><div><b>Çıkış</b><small>${esc(start.label)}</small></div></li>`;
      day.stops.forEach((id, n) => { const s = S.stops[id]; h += ZR.stopRow(s, n + 1, ''); });
      return h + '</ol></div>';
    }
    let n = 0, prev = null;
    plan.events.forEach(e => {
      const leg = prev != null ? e.cum - prev : 0; prev = e.cum;
      if (e.type === 'start') h += `<li class="row start"><i></i><div><b>Çıkış · ${ZR.fmtTime(e.eta)}</b><small>${esc(e.pt.label)}</small></div></li>`;
      else if (e.type === 'stop') { const s = S.stops[e.pt.id]; n++; h += ZR.stopRow(s, n, ZR.fmtTime(e.eta), leg); }
      else if (e.type === 'charge') h += `<li class="row chg" data-act="chargerSheet" data-day="${day.id}" data-cum="${e.cum}"><i>${I.bolt}</i><div><b>${esc(e.st.name)}</b><small>${ZR.fmtTime(e.eta)} · ${Math.round(leg)} mil sonra · %${e.st.arrSoc} → %${e.st.toSoc} · ~${e.st.chargeMin} dk${e.st.stalls ? ' · ' + e.st.stalls + ' stall' : ''}${e.st.virtual ? ' · aday yok' : ''}</small></div></li>`;
      else if (e.type === 'end') h += `<li class="row end"><i>${e.pt.hotel ? I.bed : I.pin}</i><div><b>${e.pt.hotel ? esc(e.pt.label) : 'Gün sonu'} · ${ZR.fmtTime(e.eta)}</b><small>${esc(e.pt.hotel ? 'Konaklama' : e.pt.label)} · ${Math.round(leg)} mil</small></div></li>`;
      if (e.pt && e.pt.alsoEnd) h += `<li class="row end"><i>${e.pt.hotel ? I.bed : I.pin}</i><div><b>${esc(e.pt.endLabel || 'Gün sonu')}</b><small>Konaklama / varış</small></div></li>`;
    });
    if (plan.endSoc != null && plan.mi > 0) h += `<li class="row note"><i></i><div><small>Tahmini varış doluluğu ≈ %${Math.max(0, plan.endSoc)}${plan.endSoc < 35 ? ' · otelde gece şarjı önerilir (otel listesinde şarjlı olanlar öne çıkar)' : ''}</small></div></li>`;
    return h + '</ol></div>';
  };

  ZR.stopRow = function (s, n, eta, leg) {
    const st = s.status;
    return `<li class="row stop ${st}" data-act="stopSheet" data-id="${s.id}"><i>${st === 'done' ? I.check : st === 'skipped' ? I.skip : n}</i><div><b>${esc(s.name)}</b><small>${eta ? eta + ' · ' : ''}${esc(s.city)}, ${s.st}${leg ? ' · ' + Math.round(leg) + ' mil' : ''}${s.optional ? ' · opsiyonel' : ''}${st === 'done' && s.visitNote ? ' · not var' : ''}</small></div></li>`;
  };

  /* ====================== TAKVİM ====================== */
  ZR.viewCalendar = function () {
    const S = ZR.S; let h = '<div class="sec first"><h2 class="pg">Seyahat takvimi</h2><p class="hint">Firma çıkarıldığında veya eklendiğinde ilgili günün sırası gerçek sürüş sürelerine göre otomatik yeniden düzenlenir.</p></div>';
    S.days.forEach((d, i) => {
      const dp = ZR.dateParts(d.date), plan = ZR.planFresh(i), pr = ZR.dayProgress(d);
      const end = ZR.dayEnd(S, d);
      h += `<article class="daycard ${d.kind}"><header data-act="pickDayGo" data-id="${d.id}"><div class="dd"><b>${dp.d}</b><span>${dp.m}<br>${dp.w}</span></div><div class="gr"><h3>${esc(d.title)}</h3><p>${esc(d.region)}</p></div>
        <div class="sm">${plan && !plan.empty ? `<b>${Math.round(plan.mi)} mil</b><span>${ZR.fmtDur(plan.totalSec)}${plan.charges.length ? ' · ⚡' + plan.charges.length : ''}</span>` : (pr.total ? `<b>${pr.done}/${pr.total}</b>` : '')}</div></header>`;
      if (d.stops.length) {
        h += '<ul class="cl">' + d.stops.map((id, k) => {
          const s = S.stops[id];
          return `<li class="${s.status}"><span class="n">${s.status === 'done' ? I.check : s.status === 'skipped' ? I.skip : k + 1}</span><div data-act="stopSheet" data-id="${id}"><b>${esc(s.name)}</b><small>${esc(s.city)}, ${s.st}${s.optional ? ' · opsiyonel' : ''}</small></div>
          <div class="ctl"><button data-act="mv" data-day="${d.id}" data-id="${id}" data-dir="-1" aria-label="Yukarı">${I.up}</button><button data-act="mv" data-day="${d.id}" data-id="${id}" data-dir="1" aria-label="Aşağı">${I.down}</button><button class="del" data-act="removeStop" data-id="${id}" aria-label="Rotadan çıkar">${I.x}</button></div></li>`;
        }).join('') + '</ul>';
      }
      h += `<footer><span class="lodge">${d.hotel ? I.bed + esc(d.hotel.name) : (end && !end.auto ? I.pin + esc(end.label) : (end ? I.pin + esc(end.label) : ''))}</span>
        <span class="acts">${d.kind !== 'rest' && d.kind !== 'base' ? `<button data-act="addToDay" data-id="${d.id}">${I.plus}Firma</button>` : ''}${d.stops.length > 1 ? `<button data-act="optimize" data-id="${d.id}">${I.route}Optimize</button>` : ''}<button data-act="hotelSheet" data-day="${d.id}">${I.bed}Otel</button></span></footer></article>`;
    });
    return h;
  };
})(window.ZR);
