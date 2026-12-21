/* Başlangıç iskeleti (firma verisi yedek dosyasından yüklenir) */
window.ZR = window.ZR || {};

ZR.SEED_VERSION = 1;

ZR.BASE = { label: 'Boca Raton, FL', lat: 26.35869, lng: -80.0831 };

/* approx:true  → koordinat şehir/yaklaşık; navigasyon adres metniyle yapılır */
ZR.SEED_STOPS = [];

/* kind: visit | base | rest | transit.   end: {label,lat,lng} sabit konaklama / varış; yoksa son durağın yeri */
ZR.SEED_DAYS = [
  { id: 'd0', date: '2027-01-18', title: 'Boca Raton\'a varış', region: 'Boca Raton', kind: 'base', stops: [], end: { label: 'Boca Raton, FL', lat: 26.35869, lng: -80.0831 }, note: 'Araç teslimi ve randevu hazırlığı.' },
  { id: 'd1', date: '2027-01-19', title: 'Güney Florida', region: 'Boynton · Pompano · Fort Lauderdale · Miami', kind: 'visit', stops: [], end: { label: 'Boca Raton, FL', lat: 26.35869, lng: -80.0831 }, note: 'Miami\'den Boca Raton\'a dönüş.' },
  { id: 'd2', date: '2027-01-20', title: 'Orlando → St. Augustine', region: 'Orta / Kuzeydoğu Florida', kind: 'visit', stops: [], note: '' },
  { id: 'd3', date: '2027-01-21', title: 'Pensacola', region: 'Kuzeybatı Florida', kind: 'visit', stops: [], note: 'St. Augustine → Pensacola uzun sürüş; ziyaret sonrası orada konaklama.' },
  { id: 'd4', date: '2027-01-22', title: 'Florida → Teksas', region: 'Pensacola → Fort Worth', kind: 'transit', stops: [], end: { label: 'Fort Worth, TX', lat: 32.75318, lng: -97.33275 }, note: '~775 mil. Uzun gün: ara konaklama önerisi için "Otel öner" kullanın.' },
  { id: 'd5', date: '2027-01-23', title: 'Hafta sonu · Dinlenme', region: 'Dallas–Fort Worth (23–24 Ocak)', kind: 'rest', stops: [], end: { label: 'Fort Worth, TX', lat: 32.75318, lng: -97.33275 }, note: 'Dinlenme ve randevu hazırlığı.' },
  { id: 'd6', date: '2027-01-25', title: 'Dallas–Fort Worth', region: 'Mineral Wells · Fort Worth · Denton', kind: 'visit', stops: [], note: '' },
  { id: 'd7', date: '2027-01-26', title: 'San Antonio bölgesi', region: 'San Marcos · San Antonio · Jourdanton', kind: 'visit', stops: [], end: { label: 'San Antonio, TX', lat: 29.4241, lng: -98.4936 }, note: 'Teklif kapanışı bu gün tamamlanır.' },
  { id: 'd8', date: '2027-01-27', title: 'Dönüş 1 · Houston → Baton Rouge', region: 'Teksas → Louisiana', kind: 'visit', stops: [], end: { label: 'Baton Rouge, LA', lat: 30.4515, lng: -91.1871 }, note: 'Dönüş 3 güne bölündü; konaklamalar önerilir.' },
  { id: 'd9', date: '2027-01-28', title: 'Dönüş 2 · Tallahassee', region: 'Louisiana → Kuzey Florida', kind: 'transit', stops: [], end: { label: 'Tallahassee, FL', lat: 30.4383, lng: -84.2807 }, note: '' },
  { id: 'd10', date: '2027-01-29', title: 'Dönüş 3 · Boca Raton', region: 'Kuzey Florida → Boca Raton', kind: 'transit', stops: [], end: { label: 'Boca Raton, FL', lat: 26.35869, lng: -80.0831 }, note: 'Varış hedefi.' }
];

ZR.DEFAULT_SETTINGS = {
  epa: 330,          // EPA menzili (mil) — EQS 580
  winter: 0.78,      // Ocak / otoyol hızı faktörü
  startSoc: 90,      // gün başı doluluk %
  minSoc: 10,        // şarj istasyonuna varışta asgari %
  chargeTo: 80,      // Supercharger hedef %
  battKwh: 107.8,    // EQS 580 brüt kapasite
  avgKw: 140,        // 10→80% ortalama şarj gücü
  startTime: '08:30',
  visitMin: 45,
  network: 'tesla'
};
