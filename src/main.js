// ECHO OF WAR · arranque, menú, bucle y flujo de partida.
import * as THREE from 'three';
import { crearG } from './core.js';
import { crearAmbiente } from './ambiente.js';
import { crearMapa, distRuta } from './mapa.js';
import { crearInput } from './input.js';
import { crearEfectos } from './efectos.js';
import { crearHUD } from './hud.js';
import { crearRadar } from './radar.js';
import { crearJugador } from './jugador.js';
import { precargarSoldados } from './soldado.js';
import { crearPartida } from './partida.js';
import * as Bots from './bots.js';
import * as Vehiculos from './vehiculos.js';
import * as Zombies from './zombies.js';
import * as Modos from './modos.js';
import { crearPanelSandbox } from './sandbox.js';
import { crearInvestigacion } from './investigacion.js';
import { crearSelector, mapaGuardado } from './selector.js';
import { crearAudio } from './audio.js';
import { crearCodigos } from './codigos.js';
import { crearPase } from './pase.js';
import { crearRecompensa } from './recompensa.js';

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const canvas = $('lienzo');
const G = crearG({ canvas, calidad: params.get('calidad') });
document.body.classList.toggle('es-tactil', G.tactil);

const MODOS = [
  { id: 'tdm', nombre: 'TEAM DEATHMATCH', img: 'tarjeta-team-deathmatch', jugable: true, desc: 'Equipos contra equipos. Primero a 25 bajas.' },
  { id: 'convoy', nombre: 'CONVOY HACK', img: 'tarjeta-convoy-hack', jugable: true, desc: 'Escoltá el convoy y hackeá las terminales antes de que se acabe el tiempo.' },
  { id: 'zombies', nombre: 'ZOMBIES', img: 'tarjeta-zombies', jugable: true, desc: 'Oleadas de zombis cada vez más grandes.' },
  { id: '25v25', nombre: '25 VS 25', img: 'tarjeta-25-vs-25', jugable: true, desc: 'Batalla grande por tickets.' },
  { id: 'sandbox', nombre: 'SANDBOX', img: 'tarjeta-sandbox', jugable: true, desc: 'Sin reglas: generá bots, vehículos y zombis.' },
];

// ---------- Carga ----------
THREE.DefaultLoadingManager.onProgress = (_u, cargados, total) => { $('carga-barra').style.transform = `scaleX(${cargados / total})`; };
// [Host · 5x] En calidad baja, los mapas grandes usan niebla y far más cortos (?niebla5x=NN para probar otro valor).
// [Host · viernes] Alta/media en mapas 5x: la niebla empieza más lejos que la diagonal del mapa (240×180 → 300 m) y llena el plano de arena (1400 m) antes del borde.
// far grande a propósito: el cielo (esfera a 0,97·far) tiene que quedar más lejos que niebla/cos(ángulo de la esquina de pantalla) ≈ niebla ÷ 0,5; si no, el corte esfera/piso dibuja un arco visible en los costados.
const GRANDE = { alta: { cerca: 300, niebla: 450, lejos: 900 }, media: { cerca: 300, niebla: 430, lejos: 860 } };
// Baja: 56 m en celular y en PC (como antes). Medido en PC baja: 64 m → +12 % de triángulos y 25v25 pueblo 34,7 → 24,7 fps; 72/90/120 peor. Con 56 el borde del plano ni se ve. (?niebla5x=NN para probar otro)
const NIEBLA_5X_BAJA = +(params.get('niebla5x') ?? 56);
const cortoBaja = () => !!(G.mapa?.grande && G.calidad === 'baja');
function nieblaActual() {
  if (cortoBaja()) return { cerca: Math.round(NIEBLA_5X_BAJA * 0.27), niebla: NIEBLA_5X_BAJA, lejos: NIEBLA_5X_BAJA + 6, cieloK: 0.8 };
  const g = G.mapa?.grande && GRANDE[G.calidad];
  if (g) return { ...g, cieloK: 0.97 }; // el cielo queda justo adentro del far, pasada la niebla total (si no, tapa el piso con un corte)
  return { cerca: G.Q.nieblaCerca ?? 40, niebla: G.Q.niebla, lejos: G.Q.lejos ?? 600, cieloK: 0.8 };
}
function lejosActual() { return nieblaActual().lejos; }
function aplicarNiebla() {
  const f = G.scene.fog; if (!f) return;
  const n = nieblaActual(); f.near = n.cerca; f.far = n.niebla;
  G.camera.far = n.lejos; G.camera.updateProjectionMatrix();
  const cielo = G.ambiente?.cielo; if (cielo) cielo.scale.setScalar((n.lejos * n.cieloK) / ((G.Q.lejos ?? 600) * 0.8)); // la esfera del cielo queda adentro del far
}
// [Host · mira en celu] El tamaño del renderer, el aspect de la cámara y la mira (#mira, en #hud) salen de LA MISMA caja: la del canvas
// (position: fixed; inset: 0, igual que #hud). Antes el canvas medía 100vw×100vh y el renderer innerWidth×innerHeight: en un celu 100vh es el
// viewport GRANDE (barra de direcciones oculta) y innerHeight el visible, así que la imagen se estiraba y su centro (donde cae el disparo)
// quedaba (100vh − innerHeight)/2 px más abajo que la mira. Se vuelve a medir al rotar, al redimensionar y cuando cambia la caja (barras).
let _cajaW = 0, _cajaH = 0, _pr = 0;
function redimensionar() {
  const c = G.renderer.domElement, w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight;
  const pr = G.renderer.getPixelRatio();
  if (w === _cajaW && h === _cajaH && pr === _pr) return;
  _cajaW = w; _cajaH = h; _pr = pr;
  G.renderer.setSize(w, h, false); G.camera.aspect = w / h;
  G.camera.fov = w / h < 1 ? 78 : 68; G.camera.far = lejosActual(); G.camera.updateProjectionMatrix();
}
addEventListener('resize', redimensionar); addEventListener('orientationchange', () => { redimensionar(); setTimeout(redimensionar, 250); });
window.visualViewport?.addEventListener('resize', redimensionar);
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(redimensionar).observe(G.renderer.domElement);
redimensionar();

crearAmbiente(G);
G.on('mapa:listo', aplicarNiebla);
crearEfectos(G);
crearInput(G, canvas);
crearHUD(G);
crearRadar(G); // [Host] radar + fijado de blanco
crearAudio(G);
crearInvestigacion(G);
crearCodigos(G); // [Host] canje de códigos desde el menú
crearPase(G); // [Host] pase de batalla gratis T1 SIROCO + niveles de cuenta
crearRecompensa(G); // [Host] ventana ¡RECIBISTE! al reclamar o canjear
let selector = null;

let sesion = null; // { bots, vehiculos }
let modoActual = 'tdm';
/** Lugar libre junto al jugador para el vehículo elegido. Prueba varios lados, distancias y dos orientaciones, y mide
 *  cuánto empujaría el mapa al CASCO entero (3 círculos a lo largo del eje, igual que vehiculos.js): con vehículos largos
 *  (camión, tanque pesado) un solo círculo en el centro dejaba elegir lugares donde después el mapa lo corría 10 m. */
function lugarVehiculo(j, tipo) {
  const d = Vehiculos.TIPOS[tipo], base = j.camara?.yaw ?? Math.PI / 2, off = Math.max(0, d.hz - d.hx);
  const q = new THREE.Vector3(), c = new THREE.Vector3(); const ruta = G.mapa.convoy?.ruta;
  let mejor = null, mejorYaw = base, mejorD = Infinity;
  for (const dist of [d.hx + 2.4, d.hz + 2.8, d.hz + 5.5]) for (let k = 0; k < 8; k++) for (const giro of [0, Math.PI / 2]) {
    const a = base - Math.PI / 2 + (k * Math.PI) / 4, yaw = base + giro; // k=0 → a la derecha, como antes
    const p = j.posicion.clone().add(new THREE.Vector3(Math.sin(a) * dist, 0, Math.cos(a) * dist)); p.y = G.colisiones.sueloEn(p.x, p.z, j.posicion.y + 0.5);
    const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    // el jugador no puede quedar adentro del casco
    const dx = j.posicion.x - p.x, dz = j.posicion.z - p.z, lx = dx * Math.cos(yaw) - dz * Math.sin(yaw), lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    if (Math.hypot(Math.max(0, Math.abs(lx) - d.hx), Math.max(0, Math.abs(lz) - d.hz)) < 1.0) continue;
    let empuje = G.mapa.limites.containsPoint(p) ? 0 : 99;
    const L = G.mapa.limites;
    for (const z of [off, 0, -off]) {
      c.copy(p).addScaledVector(f, z); q.copy(c); G.colisiones.resolverCilindro(q, d.hx, d.alto, d.paso); empuje += q.distanceTo(c);
      if (c.x < L.min.x + d.hx || c.x > L.max.x - d.hx || c.z < L.min.z + d.hx || c.z > L.max.z - d.hx) empuje += 5;
      if (ruta) empuje += Math.max(0, d.hx + 2.5 - distRuta(c.x, c.z, ruta)); // no estacionar sobre el camino del convoy
      for (const pv of G.mapa.puntosVehiculo ?? []) empuje += Math.max(0, d.hx + 5 - Math.hypot(c.x - pv.pos.x, c.z - pv.pos.z)); // ni encima de los vehículos del mapa (todavía no tienen cajas)
    }
    const puntaje = empuje + dist * 0.15 + k * 0.001 + (giro ? 0.05 : 0);
    if (puntaje < mejorD) { mejorD = puntaje; mejor = p; mejorYaw = yaw; }
    if (empuje < 0.02 && mejor === p) break;
  }
  return { pos: mejor, yaw: mejorYaw };
}
/** Carga el mapa pedido (destruye el anterior: nunca hay dos en memoria) y precompila sus shaders. */
let cargaMapa = Promise.resolve();
function cambiarMapa(id) {
  cargaMapa = cargaMapa.catch(() => {}).then(async () => { if (G.mapa?.id === id) return; await crearMapa(G, id); G.renderer.compile(G.scene, G.camera); });
  return cargaMapa;
}
async function iniciarPartida(modo = modoActual, { vehiculo = null, mapa = null } = {}) {
  modoActual = modo; G.investigacion.nuevaPartida();
  mapa = mapa ?? selector?.mapa ?? mapaGuardado();
  if (vehiculo && !G.investigacion.puedeUsar(vehiculo, modo)) vehiculo = null; // solo lo investigado (en Sandbox, todo)
  $('menu').classList.remove('visible'); $('fin').classList.remove('visible');
  $('cargando-partida').classList.add('visible');
  if (sesion) await terminarSesion();
  if (G.mapa?.id !== mapa) await cambiarMapa(mapa);
  const j = G.jugador ?? await crearJugador(G, { skin: 'oliva_h' });
  for (const a of G.actores) if (a !== j) G.quitarActor(a);
  G.modo = modo; G.pase?.alIniciar(modo);
  G.estado = 'jugando'; // crearPartida y los módulos esperan estado de juego
  const p = G.puntoReaparicion('aliados');
  j.revivir(p, Math.PI / 2); j.camara.yaw = Math.PI / 2; j.camara.pitch = -0.08; j.arma.reiniciar();
  if (modo === 'zombies') {
    j.revivir((G.mapa.zombies?.inicio ?? new THREE.Vector3()).clone(), Math.PI / 2); j.arma.reiniciar();
    const propio = vehiculo ? { tipo: vehiculo, ...lugarVehiculo(j, vehiculo) } : null;
    const [zombies, vehiculos] = await Promise.all([Zombies.iniciar(G, {}), propio ? Vehiculos.iniciar(G, { cantidad: 0, propio, permitido: G.investigacion.puedeUsar }) : null]);
    sesion = { zombies, vehiculos };
  } else {
    const M = modo === 'convoy' ? await Modos.crearConvoy(G) : modo === '25v25' ? Modos.crear25(G) : modo === 'sandbox' ? Modos.crearSandbox(G) : null;
    if (!M) crearPartida(G, { limite: 25, duracion: 300 });
    if (M?.inicio) { j.revivir(M.inicio.pos, M.inicio.yaw); j.camara.yaw = M.inicio.yaw; }
    const permitido = (id) => G.investigacion.puedeUsar(id, modo);
    const nb0 = M?.bots ?? { enemigos: 5, aliados: 4 };
    // [Host · 5x] mapas grandes: más bots en TDM y Convoy en media (+3) y alta (+5); en baja se queda igual (tope de fps). 25 vs 25 ya tiene su tope 9/14/25.
    const extra = G.mapa.grande && (modo === 'tdm' || modo === 'convoy') ? ({ media: 3, alta: 5 }[G.calidad] ?? 0) : 0;
    const nb = { ...nb0, enemigos: nb0.enemigos + extra, aliados: nb0.aliados + extra };
    const [bots, vehiculos] = await Promise.all([Bots.iniciar(G, { ...nb, meta: M?.meta, punto: M?.punto }), Vehiculos.iniciar(G, { permitido, propio: vehiculo ? { tipo: vehiculo, ...lugarVehiculo(j, vehiculo) } : null })]);
    sesion = { bots, vehiculos, modo: M };
    if (modo === 'sandbox') sesion.panel = crearPanelSandbox(G, { Zombies, lugar: lugarVehiculo });
  }
  $('cargando-partida').classList.remove('visible');
  G.hud.mostrar(true); $('tactil').classList.toggle('visible', G.tactil);
  const titulos = { tdm: 'TEAM DEATHMATCH', convoy: 'CONVOY HACK · ESCOLTÁ EL CONVOY', '25v25': '25 VS 25', sandbox: 'SANDBOX' };
  if (titulos[modo]) G.hud.mensaje(titulos[modo], 2.4);
  if (!G.tactil) G.input.pedirBloqueo();
}
async function terminarSesion() {
  sesion?.panel?.detener(); sesion?.bots?.detener(); sesion?.vehiculos?.detener(); sesion?.zombies?.detener(); if (G.ambiente.horaActual !== 'tarde') G.ambiente.hora('tarde'); G.partida?.detener?.(); sesion = null; G.partida = null;
}
function irAlMenu() {
  terminarSesion(); G.estado = 'menu'; G.hud.mostrar(false);
  $('tactil').classList.remove('visible'); $('pausa').classList.remove('visible'); $('fin').classList.remove('visible');
  if (G.jugador) G.jugador.objeto.visible = false;
  $('menu').classList.add('visible'); G.input.soltarBloqueo();
}
let tSoltado = -1e9; // el pointerlockchange de una pausa deliberada puede llegar tarde: no debe volver a pausar
function pausar() { if (G.estado !== 'jugando') return; tSoltado = performance.now(); G.estado = 'pausa'; G.input.disparar = false; G.input.soltarBloqueo(); $('pausa').classList.add('visible'); }
function continuar() { if (G.estado !== 'pausa') return; $('pausa').classList.remove('visible'); G.estado = 'jugando'; G.input.pedirBloqueo(); }

G.on('input:bloqueo', ({ bloqueado }) => { if (!bloqueado && G.estado === 'jugando' && !G.tactil && !G.panelAbierto && performance.now() - tSoltado > 600) pausar(); });
G.on('partida:fin', ({ ganador, puntos, oleadas, oleadaActual, bajas, cabezas, record, titulo, linea, stats }) => {
  G.hud.mostrar(false); $('tactil').classList.remove('visible');
  const yo = G.partida?.bajas.get(G.jugador.id);
  if (titulo) { $('fin-titulo').textContent = titulo; $('fin-puntos').textContent = linea ?? ''; $('fin-stats').textContent = stats ?? ''; }
  else if (ganador === 'zombies') {
    $('fin-titulo').textContent = 'TE ALCANZARON';
    $('fin-puntos').textContent = `SOBREVIVISTE ${oleadas} ${oleadas === 1 ? 'OLEADA' : 'OLEADAS'}`;
    $('fin-stats').textContent = `Caíste en la oleada ${oleadaActual} · Zombis eliminados: ${bajas} · Tiros a la cabeza: ${cabezas} · Récord: ${record}`;
  } else {
    $('fin-titulo').textContent = ganador === 'aliados' ? 'VICTORIA' : ganador === 'enemigos' ? 'DERROTA' : 'EMPATE';
    $('fin-puntos').textContent = `ALIADOS ${puntos.aliados} — ${puntos.enemigos} ENEMIGOS`;
    $('fin-stats').textContent = `Tus bajas: ${yo?.bajas ?? 0} · Muertes: ${yo?.muertes ?? 0}`;
  }
  const rp = G.investigacion.resumenPartida();
  $('fin-rp').textContent = `+${rp.rp} RP DE INVESTIGACIÓN · TENÉS ${G.investigacion.rp}${Object.keys(rp.detalle).length ? ' (' + Object.entries(rp.detalle).map(([k, v]) => `${k} ${v}`).join(' · ') + ')' : ''}`;
  $('fin-xp').textContent = G.pase?.lineaFin() ?? '';
  $('fin').classList.add('visible');
});

// ---------- Menú ----------
function armarMenu() {
  selector = crearSelector(G, { alComenzar: (modo, opc) => iniciarPartida(modo, opc), alElegirMapa: (id) => cambiarMapa(id) });
  const cont = $('tarjetas');
  for (const m of MODOS) {
    const b = document.createElement('button');
    b.className = `tarjeta ${m.jugable ? 'jugable' : 'bloqueada'}`; b.dataset.modo = m.id;
    b.innerHTML = `<img src="assets/img/${m.img}.webp" alt="${m.nombre}" draggable="false">${m.jugable ? '<span class="sello jugar">JUGAR</span>' : '<span class="sello">PRÓXIMAMENTE</span>'}`;
    b.setAttribute('aria-label', m.jugable ? `Jugar ${m.nombre}` : `${m.nombre}: próximamente`);
    b.addEventListener('click', () => {
      if (m.jugable) selector.abrirMapas(m.id);
      else { b.classList.remove('sacudir'); void b.offsetWidth; b.classList.add('sacudir'); }
    });
    cont.append(b);
  }
  $('btn-continuar').addEventListener('click', continuar);
  $('btn-salir').addEventListener('click', irAlMenu);
  $('btn-revancha').addEventListener('click', () => { $('fin').classList.remove('visible'); selector.abrirSelector(modoActual); });
  $('btn-menu').addEventListener('click', irAlMenu);
  $('btn-pausa-tactil').addEventListener('click', pausar);
  document.querySelectorAll('[data-sonido-alternar]').forEach((b) => b.addEventListener('click', () => { G.audio.desbloquear(); G.audio.alternarMute(); }));
  $('vol').addEventListener('input', (e) => { G.audio.desbloquear(); G.audio.setVolumen(+e.target.value / 100); });
  $('vol').addEventListener('keydown', (e) => e.stopPropagation()); // que las flechas no muevan al jugador
  addEventListener('keydown', (e) => { if (e.code === 'KeyP' || (e.code === 'Escape' && G.tactil)) { if (G.estado === 'jugando') pausar(); else if (G.estado === 'pausa') continuar(); } });
}

// ---------- Bucle ----------
const reloj = new THREE.Clock();
let lento = 0, rapido = 0;
const prBase = G.renderer.getPixelRatio();
let prActual = prBase;
function frame() {
  const dt = Math.min(reloj.getDelta(), 0.05);
  if (G.estado === 'jugando') G.tiempo += dt;
  G._actualizar(dt);
  if (G.estado === 'menu' || G.estado === 'cargando') {
    const t = performance.now() / 1000 * 0.05;
    const cm = G.mapa?.camaraMenu ?? { rx: 46, rz: 34, y: 19 };
    G.camera.position.set(Math.cos(t) * cm.rx, cm.y, Math.sin(t) * cm.rz);
    G.camera.lookAt(0, 2, 0); G.ambiente.seguir(new THREE.Vector3(Math.cos(t) * 20, 0, Math.sin(t) * 15));
  }
  G.renderer.render(G.scene, G.camera);
  G.input.finFrame();
  // Resolución dinámica: si cae de ~30 fps, bajamos el pixel ratio; si sobra, lo subimos.
  if (G.fps && G.resolucionDinamica !== false) {
    if (G.fps < 32) lento += dt; else lento = 0;
    if (G.fps > 55) rapido += dt; else rapido = 0;
    if (lento > 1.5 && prActual > 0.5) { prActual = Math.max(0.5, prActual - 0.1); G.renderer.setPixelRatio(prActual); redimensionar(); lento = 0; }
    if (rapido > 4 && prActual < prBase) { prActual = Math.min(prBase, prActual + 0.1); G.renderer.setPixelRatio(prActual); redimensionar(); rapido = 0; }
  }
}

async function arrancar() {
  armarMenu();
  G.renderer.setAnimationLoop(frame);
  try {
    await Promise.all([cambiarMapa(mapaGuardado()), precargarSoldados(G)]);
  } catch (e) {
    console.error(e); $('carga-texto').textContent = 'No se pudo cargar el juego. Recargá la página.'; return;
  }
  // (cambiarMapa ya compiló los shaders del mapa: evita tirones al empezar)
  G.renderer.compile(G.scene, G.camera);
  $('carga').classList.remove('visible');
  G.estado = 'menu'; $('menu').classList.add('visible');
  G.emit('listo', {});
  if (params.get('auto')) iniciarPartida(MODOS.some((m) => m.id === params.get('auto') && m.jugable) ? params.get('auto') : 'tdm', { vehiculo: params.get('vehiculo'), mapa: mapaGuardado() });
}
arrancar();
