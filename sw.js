// ECHO OF WAR · service worker simple: guarda todo para jugar sin internet.
// Rutas relativas al scope (GitHub Pages sirve bajo /echo-of-war/).
const VERSION = 'eow-7ea23a9b52';
const ARCHIVOS = [
 "./",
 "assets/img/icono-25-vs-25.png",
 "assets/img/icono-convoy-hack.png",
 "assets/img/icono-sandbox.png",
 "assets/img/icono-team-deathmatch.png",
 "assets/img/icono-zombies.png",
 "assets/img/logo.png",
 "assets/img/logo_claro.png",
 "assets/img/mapa-canon-5x.webp",
 "assets/img/mapa-canon.webp",
 "assets/img/mapa-pueblo-5x.webp",
 "assets/img/mapa-pueblo.webp",
 "assets/img/pwa-192.png",
 "assets/img/pwa-512.png",
 "assets/img/tarjeta-25-vs-25.webp",
 "assets/img/tarjeta-convoy-hack.webp",
 "assets/img/tarjeta-sandbox.webp",
 "assets/img/tarjeta-team-deathmatch.webp",
 "assets/img/tarjeta-zombies.webp",
 "assets/img/veh-antiaereo.webp",
 "assets/img/veh-avion.webp",
 "assets/img/veh-blindado.webp",
 "assets/img/veh-camion-artillado.webp",
 "assets/img/veh-helicoptero.webp",
 "assets/img/veh-pie.webp",
 "assets/img/veh-tanque-ligero.webp",
 "assets/img/veh-tanque-pesado.webp",
 "assets/img/veh-tanque.webp",
 "assets/img/veh-todoterreno.webp",
 "assets/mapas/canon_5x.json",
 "assets/mapas/pueblo_5x.json",
 "assets/modelos/canon_kit.glb",
 "assets/modelos/pueblo_kit.glb",
 "assets/modelos/rifle.glb",
 "assets/modelos/soldado_arena_h.glb",
 "assets/modelos/soldado_arena_m.glb",
 "assets/modelos/soldado_negro_h.glb",
 "assets/modelos/soldado_negro_m.glb",
 "assets/modelos/soldado_oliva_h.glb",
 "assets/modelos/soldado_oliva_m.glb",
 "assets/modelos/vehiculos/camion_artillado.glb",
 "assets/modelos/vehiculos/donnerkeil_30.glb",
 "assets/modelos/vehiculos/duenenwolf_21.glb",
 "assets/modelos/vehiculos/himmelsfeger_35.glb",
 "assets/modelos/vehiculos/jeep.glb",
 "assets/modelos/vehiculos/sandlaeufer_12.glb",
 "assets/modelos/vehiculos/sandviper_50.glb",
 "assets/modelos/vehiculos/tiger.glb",
 "assets/modelos/vehiculos/wustenmaus_128.glb",
 "css/estilo.css",
 "fonts/Anton-Regular.ttf",
 "index.html",
 "manifest.webmanifest",
 "src/ambiente.js",
 "src/arma.js",
 "src/audio.js",
 "src/bots.js",
 "src/core.js",
 "src/efectos.js",
 "src/hud.js",
 "src/input.js",
 "src/investigacion.js",
 "src/jugador.js",
 "src/main.js",
 "src/mapa.js",
 "src/modos.js",
 "src/partida.js",
 "src/sandbox.js",
 "src/selector.js",
 "src/soldado.js",
 "src/vehiculos.js",
 "src/zombies.js",
 "vendor/three/addons/loaders/GLTFLoader.js",
 "vendor/three/addons/utils/BufferGeometryUtils.js",
 "vendor/three/addons/utils/SkeletonUtils.js",
 "vendor/three/three.core.js",
 "vendor/three/three.module.js"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('eow-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Cache primero (el juego pesa y no cambia); si falta, red y se guarda.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copia = res.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); }
    return res;
  })));
});
