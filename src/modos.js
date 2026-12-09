// ======================================================================
//  modos.js — reglas de CONVOY HACK, 25 VS 25 y SANDBOX.
//  Cada crearX(G, opc) arma G.partida (sobre crearPartida, que ya maneja bajas y reapariciones)
//  y devuelve { partida, meta(bot), punto(equipo), inicio: { pos, yaw }, bots: {enemigos, aliados}, detener }.
//  main.js crea bots y vehículos con meta/punto para que los bots vayan al objetivo del modo.
// ======================================================================
import * as THREE from 'three';
import { crearPartida } from './partida.js';
import { geometriaFusionada, materialVertice } from './core.js';
import { RECOMPENSAS } from './investigacion.js';

const v3 = (x, z) => new THREE.Vector3(x, 0, z);
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Termina la partida de un modo con textos propios para la pantalla de fin. */
function finalizar(G, P, datos) {
  if (P.terminada) return;
  P.terminada = true; P.ganador = datos.ganador;
  G.estado = 'fin'; G.input?.soltarBloqueo();
  G.emit('partida:fin', { puntos: { ...P.puntos }, ...datos });
}
/** Punto libre cerca de p (dentro de los límites, fuera de paredes). */
function libreCerca(G, p, radio = 0.4) {
  const q = p.clone(); const L = G.mapa.limites;
  q.x = THREE.MathUtils.clamp(q.x, L.min.x + 1.5, L.max.x - 1.5); q.z = THREE.MathUtils.clamp(q.z, L.min.z + 1.5, L.max.z - 1.5);
  G.colisiones.resolverCilindro(q, radio, 1.8); q.y = G.colisiones.sueloEn(q.x, q.z, 2); return q;
}

// ============================ CONVOY HACK ============================
// La ruta y las terminales vienen del mapa (G.mapa.convoy): cada mapa la traza sin atravesar utilería.
const DURACION_CONVOY = 360, VEL_CONVOY = 2.4, R_ESCOLTA = 10, R_HACK = 3.6, T_HACK = 7;

/** Arma la ruta del mapa actual: { RUTA, LARGO, puntoRuta(s) → { p, dir } }. */
export function rutaConvoy(G) {
  const RUTA = G.mapa.convoy.ruta.map(([x, z]) => v3(x, z));
  const LARGO = RUTA.slice(1).reduce((t, p, i) => t + p.distanceTo(RUTA[i]), 0);
  function puntoRuta(s, out = new THREE.Vector3()) {
    let resto = Math.max(0, s);
    for (let i = 0; i < RUTA.length - 1; i++) {
      const a = RUTA[i], b = RUTA[i + 1], l = a.distanceTo(b);
      if (resto <= l) return { p: out.copy(a).lerp(b, resto / l), dir: b.clone().sub(a).normalize() };
      resto -= l;
    }
    const n = RUTA.length; return { p: out.copy(RUTA[n - 1]), dir: RUTA[n - 1].clone().sub(RUTA[n - 2]).normalize() };
  }
  return { RUTA, LARGO, puntoRuta };
}
const lateral = (dir, lado, d) => new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(lado * d);

function mallaTerminal() {
  const g = new THREE.Group(); g.name = 'terminal';
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.25, 0.55), new THREE.MeshLambertMaterial({ color: '#3A2A1E' })); base.position.y = 0.62; base.castShadow = true;
  const pantalla = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.42), new THREE.MeshBasicMaterial({ color: '#C06143' })); pantalla.position.set(0, 0.95, 0.28);
  const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9), new THREE.MeshLambertMaterial({ color: '#626450' })); antena.position.set(0.32, 1.65, 0);
  const haz = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 14, 10, 1, true), new THREE.MeshBasicMaterial({ color: '#C06143', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  haz.position.y = 7; haz.renderOrder = 5;
  g.add(base, pantalla, antena, haz); g.userData = { pantalla, haz };
  return g;
}

export async function crearConvoy(G) {
  const P = crearPartida(G, { modo: 'convoy', limite: Infinity, duracion: Infinity, reaparicion: 5, punto: (eq) => punto(eq) });
  P.reloj = DURACION_CONVOY; P.s = 0; P.k = 0; P.hack = 0; P.estadoConvoy = 'avanza'; P.terminalesHackeadas = 0;
  const raiz = new THREE.Group(); raiz.name = 'convoy'; G.scene.add(raiz);
  // Camión del convoy: el jeep a escala 1,25 con una carga encima (placeholder hasta tener un camión).
  const { escena } = await G.cargarGLB('assets/modelos/vehiculos/jeep.glb');
  const camion = new THREE.Group(); camion.name = 'camion_convoy';
  const cuerpo = new THREE.Mesh(geometriaFusionada(escena), materialVertice()); cuerpo.castShadow = true; cuerpo.receiveShadow = true;
  const carga = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.6), new THREE.MeshLambertMaterial({ color: '#626450' })); carga.position.set(0, 1.35, -0.9); carga.castShadow = true;
  const baliza = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.18, 0.25), new THREE.MeshBasicMaterial({ color: '#C06143' })); baliza.position.set(0, 1.9, -0.9);
  camion.add(cuerpo, carga, baliza); camion.scale.setScalar(1.25); raiz.add(camion);
  const caja = G.colisiones.agregar(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1)), { bloqueaBalas: true, bloqueaPaso: true, material: 'metal' });
  const C = G.mapa.convoy, { LARGO: LARGO_RUTA, puntoRuta } = rutaConvoy(G);
  const TERMINALES = C.terminales.map((t) => { const { p, dir } = puntoRuta(t.s); return { s: t.s, pos: p.clone().add(lateral(dir, t.lado, C.dist ?? 4.5)) }; });
  const terminales = TERMINALES.map((t, i) => {
    const m = mallaTerminal(); m.position.copy(t.pos); m.position.y = G.colisiones.sueloEn(t.pos.x, t.pos.z, 0.3); raiz.add(m);
    const c = G.colisiones.agregar(new THREE.Box3().setFromCenterAndSize(t.pos.clone().setY(0.62), new THREE.Vector3(0.9, 1.25, 0.6)), { bloqueaBalas: true, material: 'metal' });
    return { ...t, i, malla: m, caja: c, hackeada: false };
  });
  const tmp = new THREE.Vector3();
  function colocarCamion() {
    const { p, dir } = puntoRuta(P.s, tmp); camion.position.set(p.x, G.colisiones.sueloEn(p.x, p.z, 0.3), p.z) /* 0,3: que no se suba a su propia caja (titilaba entre 0 y 2,2 m) */; camion.rotation.y = Math.atan2(dir.x, dir.z);
    const ancho = Math.abs(dir.x) > 0.5 ? [5.4, 2.6] : [2.6, 5.4];
    caja.box.min.set(p.x - ancho[0] / 2, camion.position.y, p.z - ancho[1] / 2); caja.box.max.set(p.x + ancho[0] / 2, camion.position.y + 2.2, p.z + ancho[1] / 2);
  }
  colocarCamion();
  const cerca = (pos, eq, r) => G.actores.some((a) => a.vivo && a.equipo === eq && !a.esZombi && a.posicion.distanceTo(pos) < r);
  const siguiente = () => terminales[P.k] ?? null;

  function punto(eq) {
    const lado = Math.random() < 0.5 ? -1 : 1;
    if (eq === 'aliados') { const { p, dir } = puntoRuta(P.s - 10); return libreCerca(G, p.clone().add(lateral(dir, lado, 3 + Math.random() * 3))); }
    const t = siguiente();
    if (!t) { const [x, z] = C.defensaFinal[(Math.random() * C.defensaFinal.length) | 0]; return libreCerca(G, v3(x + (Math.random() - 0.5) * 4, z + (Math.random() - 0.5) * 4)); } // tramo final: lejos de la meta, sin acampar encima
    const { p, dir } = puntoRuta(Math.min(LARGO_RUTA, t.s + (C.retaguardia ?? 14) + Math.random() * 6));
    return libreCerca(G, p.clone().add(lateral(dir, lado, 5 + Math.random() * 4)));
  }
  function meta(b) {
    const t = siguiente();
    if (b.equipo === 'aliados') return t && P.s >= t.s - 0.5 && !t.hackeada ? t.pos : camion.position;
    if (!t) return camion.position;
    // Defensores: esperan C.reten m después de la terminal y recién cuando el convoy se acerca van a la terminal.
    const reten = C.reten ?? 0;
    if (!reten || P.s >= t.s - 12) return t.pos;
    const { p, dir } = puntoRuta(Math.min(LARGO_RUTA, t.s + reten)); return p.clone().add(lateral(dir, (b.id?.length ?? 0) % 2 ? 1 : -1, 4));
  }

  const baja = G.alActualizar((dt) => {
    if (P.terminada) return;
    P.reloj -= dt;
    const t = siguiente();
    const escolta = cerca(camion.position, 'aliados', R_ESCOLTA), bloqueo = cerca(camion.position, 'enemigos', R_ESCOLTA);
    const parada = t ? t.s : LARGO_RUTA;
    if (t && P.s >= t.s - 0.01) { // esperando la terminal
      const hackers = cerca(t.pos, 'aliados', R_HACK), defensa = cerca(t.pos, 'enemigos', R_HACK);
      if (hackers && !defensa) P.hack = Math.min(1, P.hack + dt / T_HACK);
      P.estadoConvoy = hackers && defensa ? 'disputa' : (hackers ? 'hackeando' : 'terminal');
      t.malla.userData.pantalla.material.color.set(P.estadoConvoy === 'hackeando' ? '#C0B792' : '#C06143');
      if (P.hack >= 1) {
        t.hackeada = true; P.k++; P.hack = 0; P.terminalesHackeadas++;
        t.malla.userData.haz.visible = false; t.malla.userData.pantalla.material.color.set('#ABA77E');
        G.hud.mensaje(`TERMINAL ${t.i + 1} HACKEADA · EL CONVOY AVANZA`, 2.6); G.emit('convoy:terminal', { terminal: t.i, hackeadas: P.terminalesHackeadas });
        if (G.jugador?.vivo) G.investigacion?.ganar(RECOMPENSAS.terminal, 'terminales');
      }
    } else if (escolta && !bloqueo) { P.s = Math.min(parada, P.s + (C.vel ?? VEL_CONVOY) * dt); P.estadoConvoy = 'avanza'; }
    else P.estadoConvoy = bloqueo ? 'bloqueado' : 'sin escolta';
    for (const x of terminales) if (!x.hackeada) x.malla.userData.haz.visible = x === t;
    colocarCamion();
    baliza.material.color.set(P.estadoConvoy === 'avanza' ? '#C0B792' : '#C06143');
    if (P.s >= LARGO_RUTA - 0.05) finalizar(G, P, { ganador: 'aliados', titulo: 'CONVOY ENTREGADO', linea: `TERMINALES ${P.terminalesHackeadas}/3 · ${mmss(DURACION_CONVOY - P.reloj)}`, stats: statsJugador(G, P) });
    else if (P.reloj <= 0) finalizar(G, P, { ganador: 'enemigos', titulo: 'CONVOY DETENIDO', linea: `RECORRIDO ${Math.round((P.s / LARGO_RUTA) * 100)}% · TERMINALES ${P.terminalesHackeadas}/3`, stats: statsJugador(G, P) });
  });
  const TXT = { avanza: 'EL CONVOY AVANZA', 'sin escolta': 'ACERCATE AL CONVOY PARA QUE AVANCE', bloqueado: 'ENEMIGOS BLOQUEAN EL CONVOY', terminal: 'HACKEÁ LA TERMINAL (QUEDATE CERCA)', hackeando: 'HACKEANDO', disputa: 'TERMINAL EN DISPUTA' };
  P.hud = () => ({ nomA: 'RUTA', pa: `${Math.round((P.s / LARGO_RUTA) * 100)}%`, nomE: 'TERMINALES', pe: `${P.terminalesHackeadas}/3`, reloj: mmss(P.reloj),
    limite: (P.estadoConvoy === 'hackeando' || P.estadoConvoy === 'disputa' || P.estadoConvoy === 'terminal') ? `${TXT[P.estadoConvoy]} ${Math.round(P.hack * 100)}%` : TXT[P.estadoConvoy] });
  const P0 = P.detener;
  P.detener = () => { P0(); baja(); G.colisiones.quitar(caja); for (const t of terminales) G.colisiones.quitar(t.caja); G.scene.remove(raiz); };
  P.convoy = { camion, terminales, largo: LARGO_RUTA, puntoRuta };
  const ini = puntoRuta(4);
  return { partida: P, meta, punto, inicio: { pos: libreCerca(G, ini.p.clone().add(lateral(ini.dir, C.inicioLado ?? 1, 4))), yaw: Math.atan2(ini.dir.x, ini.dir.z) }, bots: { enemigos: 6, aliados: 5 } };
}

function statsJugador(G, P) { const yo = P.bajas.get(G.jugador.id); return `Tus bajas: ${yo?.bajas ?? 0} · Muertes: ${yo?.muertes ?? 0}`; }

// ============================ 25 VS 25 ============================
/** Soldados en campo por lado según la calidad (SwiftShader no aguanta 50: ver CONTRATO §8e). */
export function porLado25(G) {
  const q = new URLSearchParams(location.search).get('por_lado');
  if (q && +q > 0) return Math.min(25, +q | 0);
  return G.calidad === 'baja' ? 9 : (G.calidad === 'media' ? 14 : 25);
}
export function crear25(G) {
  const lado = porLado25(G), tickets = 50 + lado * 2;
  const P = crearPartida(G, { modo: '25v25', limite: Infinity, duracion: Infinity, reaparicion: 3 });
  P.reloj = 600; P.tickets = { aliados: tickets, enemigos: tickets }; P.ticketsIniciales = tickets; P.porLado = lado;
  const off = G.on('muerte', ({ objetivo }) => {
    if (P.terminada || !P.tickets[objetivo.equipo]) return;
    P.tickets[objetivo.equipo] = Math.max(0, P.tickets[objetivo.equipo] - 1);
    if (P.tickets[objetivo.equipo] <= 0) cerrar(objetivo.equipo === 'aliados' ? 'enemigos' : 'aliados');
  });
  function cerrar(ganador) {
    const T = P.tickets;
    finalizar(G, P, { ganador, titulo: ganador === 'aliados' ? 'VICTORIA' : ganador === 'enemigos' ? 'DERROTA' : 'EMPATE', linea: `TICKETS ALIADOS ${T.aliados} — ${T.enemigos} ENEMIGOS`, stats: `${statsJugador(G, P)} · En campo: ${lado} vs ${lado}` });
  }
  const baja = G.alActualizar((dt) => {
    if (P.terminada) return; P.reloj -= dt;
    if (P.reloj <= 0) { const T = P.tickets; cerrar(T.aliados === T.enemigos ? 'empate' : (T.aliados > T.enemigos ? 'aliados' : 'enemigos')); }
  });
  P.hud = () => ({ nomA: 'ALIADOS', pa: P.tickets.aliados, nomE: 'ENEMIGOS', pe: P.tickets.enemigos, reloj: mmss(P.reloj), limite: lado < 25 ? `TICKETS · ${lado} VS ${lado} EN CAMPO` : 'TICKETS · 25 VS 25' });
  const P0 = P.detener; P.detener = () => { P0(); off(); baja(); };
  const ZONAS = G.mapa.zonas; const meta = (b) => ZONAS[(parseInt(String(b.id).replace(/\D/g, ''), 10) || 0) % ZONAS.length];
  return { partida: P, meta, punto: null, inicio: null, bots: { enemigos: lado, aliados: lado - 1 } };
}

// ============================ SANDBOX ============================
export function crearSandbox(G) {
  const P = crearPartida(G, { modo: 'sandbox', limite: Infinity, duracion: Infinity, reaparicion: 2 });
  P.municionInfinita = false;
  const baja = G.alActualizar(() => {
    const j = G.jugador; if (!P.municionInfinita || !j?.arma) return;
    j.arma.balas = j.arma.def.cargador; j.arma.reserva = 999;
  });
  P.hud = () => ({ nomA: 'BOTS', pa: G.bots?.bots.filter((b) => b.vivo).length ?? 0, nomE: 'ZOMBIS', pe: G.zombies?.zombis.length ?? 0, reloj: 'LIBRE', limite: G.tactil ? 'TOCÁ ☰ PARA EL MENÚ SANDBOX' : 'B · MENÚ SANDBOX' });
  const P0 = P.detener; P.detener = () => { P0(); baja(); };
  return { partida: P, meta: null, punto: null, inicio: null, bots: { enemigos: 2, aliados: 0, dificultad: 'facil' } };
}
