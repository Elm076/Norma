const cacheName = 'forma-v34';
const shell = [
  './index.html', './style.css', './workout.css', './workout.js', './workout-storage.js',
  './workout-insights.js', './workout-media.js', './workout-history.js', './workout-view.js',
  './exercise-detail.css', './exercise-detail.js', './exercise-progress.js',
  './avatar/arms.js', './avatar/body.js', './avatar/core.js', './avatar/equipment.js',
  './avatar/full-body.js', './avatar/geometry.js', './avatar/lower.js', './avatar/movement.js',
  './avatar/package.json', './avatar/player.js', './avatar/render.js', './avatar/rig.js',
  './avatar/scene.js', './avatar/upper.js', './avatar/variants.js', './avatar/worker.js',
  './app.js', './capture.js', './catalog.js', './exercises.js', './photo-crop.js', './custom-exercises.js', './motion.js',
  './picker.js', './search.js', './performance.js', './series.js', './routines.js', './video.js', './replay.js',
  './supabase-config.js', './cloud.js', './profile.js',
  './poses.js', './demo.js', './overlay.js', './app.webmanifest', './assets/ejercicios.png',
  './assets/muscles-x.png', './assets/exercises-x.png', './assets/custom-exercise-default.svg', './assets/icon-192.png', './assets/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('forma-v') && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const local = url.href.startsWith(self.registration.scope);
  const asset = url.href.startsWith('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/') ||
    url.href.startsWith('https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/');
  if (!local && !asset) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const key = request.mode === 'navigate' ? './index.html' : request;
    const cached = await cache.match(key);
    if (cached) return cached;
    const response = await fetch(request);
    if (asset && (response.ok || response.type === 'opaque')) {
      // Un fallo de cuota no debe interrumpir la inferencia.
      try { await cache.put(request, response.clone()); } catch {}
    }
    return response;
  })());
});
