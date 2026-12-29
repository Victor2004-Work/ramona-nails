// Offline: risponde subito dalla copia salvata e intanto la aggiorna per l'apertura successiva.
const PREFISSO = 'raccolta-';
const CACHE = `${PREFISSO}v1`;
const FILE = [
  './', 'stile.css', 'app.js', 'logica.js', 'calendar.json', 'manifest.webmanifest',
  'font/archivo.woff2', 'icone/icona-180.png', 'icone/icona-192.png', 'icone/icona-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Il dominio è condiviso con altri siti: tocca solo le proprie copie.
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith(PREFISSO) && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const chiave = request.mode === 'navigate' ? self.registration.scope : request.url;
  const rete = caches.open(CACHE).then(async c => {
    const risposta = await fetch(chiave, { cache: 'no-cache' });
    if (risposta.ok) await c.put(chiave, risposta.clone());
    return risposta;
  });
  e.waitUntil(rete.catch(() => {}));
  e.respondWith(caches.open(CACHE).then(c => c.match(chiave)).then(copia => copia ?? rete));
});
