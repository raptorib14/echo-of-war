// ======================================================================
//  vehiculos.js — vehículos manejables de ECHO OF WAR (Gemini).
//  Contrato: CONTRATO.md §1, §3, §4, §6. Exporta iniciar(G, opciones) → { detener() }.
//
//  · TODOTERRENO (jeep.glb de viernes, 1 620 tris): rápido, ruedas que giran y doblan, sin arma.
//  · TANQUE (sandlaeufer_12.glb, 3 096 tris): lento, gira sobre su eje, torreta + cañón que
//    siguen a la mira, disparo con daño directo y de área (G.danio).
//  Física arcade sobre G.colisiones.sueloEn, colisión con el mapa por círculos a lo largo del
//  casco (resolverCilindro ignorando al propio vehículo), cajas AABB por tramos que se recalculan
//  cada frame, atropello, destrucción y reaparición en G.mapa.puntosVehiculo.
//
//  Los vehículos NO se registran en G.actores (la prueba del núcleo cuenta 6 actores y busca
//  soldados por equipo). Reciben balas igual: core.rayo convierte el impacto en una caja cuyo
//  `duenio` tiene recibirDanio() en ese dueño. Para que los bots los vean, se publica
//  G.vehiculos = { lista, ... } (shim; ver NOTAS-GEMINI.md).
// ======================================================================
import * as THREE from 'three';
import { centroDe } from './radar.js';
import { geometriaFusionada, materialVertice, PALETA } from './core.js';
import { TIPOS_PHANOX } from './vehiculos-phanox.js'; // [Host] todos los vehículos del paquete PHANOX

const BASE = 'assets/modelos/vehiculos/';
export const TIPOS = {
  todoterreno: {
    url: BASE + 'jeep.glb', nombre: 'TODOTERRENO', tipo: 'ruedas',
    vida: 260, blindaje: 0.75, // fracción del daño de bala que entra
    velMax: 17, velAtras: 6, acel: 9, freno: 24, roce: 2.2, giroMax: 0.55, batalla: 2.6,
    hx: 1.08, hz: 2.2, alto: 1.5, paso: 0.6, trepa: 1.0, tramos: 2,
    camDist: 7.2, camAlto: 2.1, ruedas: true,
    arma: null, desc: 'Rápido y liviano. Sin arma.',
  },
  tanque: {
    url: BASE + 'sandlaeufer_12.glb', nombre: 'TANQUE', tipo: 'orugas',
    vida: 700, blindaje: 0.12,
    velMax: 7.5, velAtras: 4, acel: 4.5, freno: 12, roce: 3.5, giroTanque: 1.05,
    hx: 1.74, hz: 2.95, alto: 2.6, paso: 0.6, trepa: 1.3, tramos: 3,
    camDist: 10.5, camAlto: 3.4, torreta: true,
    canon: { recarga: 2.6, directo: 260, area: 115, radio: 5.5, alcance: 260 },
    torretaVel: 1.6, elevMin: -0.22, elevMax: 0.32,
    ametr: { boca: [0.42, 0.12, 1.25], recarga: 0.1, cargador: 120, recargaCargador: 3.5, directo: 14, directoVeh: 10, alcance: 180, disp: 0.014, armaDanio: 'AMETRALLADORA' }, // [Host] coaxial
    arma: 'CAÑÓN', desc: 'Torreta y cañón de área. Lento y muy blindado.',
  },
  // [Host] Generados con tools/gen-vehiculos2.mjs a partir del kit (jeep + sandlaeufer_12).
  camion_artillado: {
    url: BASE + 'camion_artillado.glb', nombre: 'CAMIÓN ARTILLADO', tipo: 'ruedas',
    vida: 480, blindaje: 0.4,
    velMax: 13.5, velAtras: 5, acel: 6.5, freno: 18, roce: 2.6, giroMax: 0.5, batalla: 3.6,
    hx: 1.2, hz: 3.25, alto: 2.3, paso: 0.6, trepa: 1.15, tramos: 3,
    camDist: 9.5, camAlto: 3.0, ruedas: true, torreta: true,
    // Autocañón doble: ráfaga rápida, cargador de 40, poco daño de área. Contra blindados pega ×(3·blindaje).
    canon: { tipo: 'auto', recarga: 0.16, cargador: 40, recargaCargador: 3.5, directo: 30, directoVeh: 45, area: 14, radio: 1.8, alcance: 200, disp: 0.012 },
    torretaVel: 3.4, elevMin: -0.25, elevMax: 0.5, explosion: 4.2,
    arma: 'AUTOCAÑÓN', desc: 'Ruedas, blindaje medio y autocañón doble de tiro rápido.',
  },
  // [Host] Modelo del paquete de arte PHANOX (Wüstenmaus 128) ×1.15.
  tanque_pesado: {
    url: BASE + 'wustenmaus_128.glb', escala: 1.15, nombre: 'TANQUE PESADO', tipo: 'orugas',
    vida: 1300, blindaje: 0.06,
    velMax: 5.2, velAtras: 2.8, acel: 3, freno: 9, roce: 4, giroTanque: 0.72,
    hx: 1.98, hz: 3.8, alto: 2.8, paso: 0.6, trepa: 1.55, tramos: 3,
    camDist: 12, camAlto: 3.9, torreta: true,
    canon: { recarga: 4.5, directo: 430, area: 150, radio: 6.5, alcance: 280 },
    torretaVel: 1.0, elevMin: -0.2, elevMax: 0.28, explosion: 6,
    ametr: { boca: [0.5, 0.15, 1.45], recarga: 0.09, cargador: 150, recargaCargador: 4, directo: 15, directoVeh: 10, alcance: 190, disp: 0.012, armaDanio: 'AMETRALLADORA' }, // [Host] coaxial
    arma: 'CAÑÓN PESADO', desc: 'Lentísimo y casi indestructible. Cañón enorme de recarga lenta.',
  },
  // ---- [Host] Vehículos 3 — modelos del paquete de arte PHANOX (alemanes) ----
  tanque_ligero: { // Dünenwolf 21
    url: BASE + 'duenenwolf_21.glb', nombre: 'TANQUE LIGERO', tipo: 'orugas',
    vida: 430, blindaje: 0.22,
    velMax: 11.5, velAtras: 5, acel: 7, freno: 16, roce: 3, giroTanque: 1.5,
    hx: 1.6, hz: 2.9, alto: 2.3, paso: 0.6, trepa: 1.2, tramos: 3,
    camDist: 9.5, camAlto: 3.1, torreta: true,
    canon: { recarga: 1.15, directo: 130, area: 55, radio: 3.5, alcance: 220 },
    torretaVel: 2.4, elevMin: -0.22, elevMax: 0.35, explosion: 4.2,
    ametr: { boca: [0.38, 0.1, 1.1], recarga: 0.085, cargador: 100, recargaCargador: 3, directo: 12, directoVeh: 9, alcance: 160, disp: 0.016, armaDanio: 'AMETRALLADORA' }, // [Host] coaxial
    arma: 'CAÑÓN LIGERO', desc: 'Rápido y ágil. Cañón chico de recarga rápida; blindaje liviano.',
  },
  blindado: { // Sandviper 50 — APC de ruedas
    url: BASE + 'sandviper_50.glb', nombre: 'BLINDADO DE TRANSPORTE', tipo: 'ruedas',
    vida: 560, blindaje: 0.3,
    velMax: 15, velAtras: 5.5, acel: 7.5, freno: 20, roce: 2.4, giroMax: 0.5, batalla: 3.4,
    hx: 1.25, hz: 2.9, alto: 2.6, paso: 0.6, trepa: 1.1, tramos: 3,
    camDist: 9, camAlto: 3.2, ruedas: true, torreta: true, nodoCanon: 'ametralladora', reaparicion: true,
    canon: { tipo: 'auto', recarga: 0.11, cargador: 80, recargaCargador: 3, directo: 22, directoVeh: 14, area: 0, radio: 0, alcance: 170, disp: 0.016, armaDanio: 'AMETRALLADORA' },
    torretaVel: 3.6, elevMin: -0.25, elevMax: 0.6, explosion: 4,
    arma: 'AMETRALLADORA', desc: 'Ruedas y blindaje medio. Ametralladora; tu equipo puede reaparecer a su lado.',
  },
  antiaereo: { // Himmelsfeger 35 — autocañones dobles antiaéreos
    url: BASE + 'himmelsfeger_35.glb', nombre: 'ANTIAÉREO', tipo: 'orugas',
    vida: 480, blindaje: 0.25,
    velMax: 9.5, velAtras: 4.5, acel: 6, freno: 14, roce: 3.2, giroTanque: 1.3,
    hx: 1.75, hz: 2.9, alto: 2.4, paso: 0.6, trepa: 1.25, tramos: 3,
    camDist: 10, camAlto: 3.3, torreta: true, canones: ['canon_L', 'canon_R'],
    // Contra aviones y helicópteros: directoAereo y espoleta de proximidad. Contra blindados pega ×(2·blindaje).
    canon: { tipo: 'auto', recarga: 0.085, cargador: 60, recargaCargador: 3.2, directo: 26, directoVeh: 30, directoAereo: 75, area: 8, radio: 1.5, alcance: 280, disp: 0.01, proximidad: 3.5, armaDanio: 'ANTIAÉREO' },
    torretaVel: 3.2, elevMin: -0.18, elevMax: 1.35, explosion: 4.2,
    arma: 'AUTOCAÑONES AA', desc: 'Destroza helicópteros y aviones. Débil contra tanques.',
  },
  helicoptero: { // Tiger
    url: BASE + 'tiger.glb', escala: 0.55, nombre: 'HELICÓPTERO DE ATAQUE', tipo: 'helicoptero', aereo: true,
    vida: 520, blindaje: 0.45,
    velMax: 20, velLat: 10, velVert: 8, altMax: 40,
    hx: 1.1, hz: 4.4, alto: 2.6, paso: 0.3, trepa: 0, tramos: 3, radioChoque: 1.6,
    camDist: 13, camAlto: 3.4, partes: ['rotor_main', 'rotor_tail'],
    bocas: [[0, 0.95, 4.2]], pods: [[-1.05, 0.85, 0.9], [1.05, 0.85, 0.9]],
    armas: [
      { nombre: 'CAÑÓN 30MM', tipo: 'auto', recarga: 0.1, cargador: 120, recargaCargador: 4, directo: 24, directoVeh: 28, area: 6, radio: 1.2, alcance: 220, disp: 0.012, armaDanio: 'AUTOCAÑÓN', cono: 1.2 },
      { nombre: 'COHETES', tipo: 'cohete', recarga: 0.32, cargador: 14, recargaCargador: 8, directo: 180, area: 110, radio: 4.5, vel: 75, grav: 0.12, armaDanio: 'COHETE', cono: 0.9 },
    ],
    explosion: 5, arma: 'CAÑÓN 30MM + COHETES', desc: 'Vuela quieto, sube, baja y se desliza. Cañón y cohetes.',
  },
  avion: { // Donnerkeil 30
    url: BASE + 'donnerkeil_30.glb', escala: 0.55, nombre: 'AVIÓN DE ATAQUE', tipo: 'avion', aereo: true,
    vida: 600, blindaje: 0.5,
    velMax: 34, vMin: 20, vStall: 15, giro: 1.35, altMax: 60, // mapas chicos (108 × 80 m): lento para un avión, si no cruza el mapa en 3 s
    hx: 2.4, hz: 4.4, alto: 2.4, paso: 0.3, trepa: 0, tramos: 3, radioChoque: 1.5,
    camDist: 15, camAlto: 4, tren: ['gear_main_L', 'gear_main_R', 'gear_nose'],
    bocas: [[0.35, 1.0, 4.4]], pods: [[-1.65, 0.6, 0.4], [1.65, 0.6, 0.4]],
    armas: [
      { nombre: 'CAÑÓN ROTATIVO', tipo: 'auto', recarga: 0.06, cargador: 200, recargaCargador: 5, directo: 20, directoVeh: 24, area: 5, radio: 1, alcance: 260, disp: 0.014, armaDanio: 'AUTOCAÑÓN', cono: 0.35 },
      { nombre: 'BOMBAS', tipo: 'bomba', recarga: 0.7, cargador: 4, recargaCargador: 12, directo: 320, area: 170, radio: 8, vel: 0, grav: 1, armaDanio: 'BOMBA' },
    ],
    explosion: 6, arma: 'CAÑÓN + BOMBAS', desc: 'Vuelo arcade: aparece en el aire. Cañón rotativo y bombas.',
  },
};
Object.assign(TIPOS, TIPOS_PHANOX);
for (const id of ['katyusha', 'sandhammer_155', 'karl_geraet', 'sturmtiger']) if (TIPOS[id]) TIPOS[id].artilleria = true; // [Host] artillería: fijado + parábola al blanco // [Host] vehículos de todo el paquete (datos en vehiculos-phanox.js)
// `trepa` = alto máximo de utilería baja que el vehículo pasa por encima (ver BAJOS en mapa.js). Por encima de eso es sólido.
//   TODOTERRENO 1,0 · BLINDADO 1,1 · CAMIÓN 1,15 · TANQUE LIGERO 1,2 · ANTIAÉREO 1,25 · TANQUE 1,3 · TANQUE PESADO 1,55 m.
//   Las cercas de madera las tumban todos. Los aéreos no trepan: vuelan (y chocan).
const REAPARICION = 15, ABANDONO = 60, TILT_MAX = 0.5, MARGEN_AIRE = 30; // el avión puede salir 30 m del área de juego (y vuelve solo)
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _g = new THREE.Vector3(), _h = new THREE.Vector3(), _i = new THREE.Vector3();
// [Host] Puntería: si el caño apunta a menos de esto del punto de la mira, el tiro sale de la boca HACIA ese punto.
const TOL_MIRA = 0.03;
const angulo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const contarTris = (obj) => { let t = 0; obj.traverse((o) => { if (o.isMesh && o.visible) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return t; };

// ---------- Plantillas (geometría fusionada por parte animable, compartida entre instancias) ----------
const plantillas = new Map();
function fusionarSin(nodo, excluir = []) {
  const c = nodo.clone(true);
  for (const n of excluir) { const x = c.getObjectByName(n); x?.parent?.remove(x); }
  return geometriaFusionada(c);
}
function relativo(raiz, nodo) { // transform de nodo en el espacio de raiz
  raiz.updateMatrixWorld(true);
  const m = new THREE.Matrix4().copy(raiz.matrixWorld).invert().multiply(nodo.matrixWorld);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s);
  return { p, q };
}
async function plantilla(G, def) {
  const clave = def.url + '|' + (def.escala ?? 1);
  if (plantillas.has(clave)) return plantillas.get(clave);
  const pr = (async () => {
    const { escena } = await G.cargarGLB(def.url);
    escena.updateMatrixWorld(true);
    const raiz = escena.children.length === 1 && !escena.children[0].isMesh ? escena.children[0] : escena;
    const P = { def }, nCanon = def.nodoCanon ?? 'canon';
    const sueltas = [...(def.partes ?? []), ...(def.tren ?? [])]; // partes que se animan o se esconden (rotores, tren de aterrizaje)
    P.cuerpo = fusionarSin(raiz, [def.ruedas && 'ruedas', def.torreta && 'torreta', ...sueltas].filter(Boolean));
    if (def.ruedas) {
      const grupo = raiz.getObjectByName('ruedas');
      P.ruedas = grupo.children.map((r) => {
        const g = geometriaFusionada(r); g.computeBoundingBox();
        const { p } = relativo(raiz, r);
        return { nombre: r.name, g, p, radio: (g.boundingBox.max.y - g.boundingBox.min.y) / 2, delantera: p.z > 0 };
      });
    }
    if (def.torreta) {
      const tor = raiz.getObjectByName('torreta');
      let can = tor.getObjectByName(nCanon);
      if (def.canones) { // [Host] varios caños (antiaéreo): un solo pivote de elevación en el medio
        const cs = def.canones.map((n) => tor.getObjectByName(n));
        const medio = cs.reduce((m, c) => m.add(c.position), new THREE.Vector3()).divideScalar(cs.length);
        can = new THREE.Group(); can.position.copy(medio);
        for (const c of cs) { const k = c.clone(true); k.position.sub(medio); can.add(k); }
      }
      P.torreta = { g: fusionarSin(tor, def.canones ?? [nCanon]), ...relativo(raiz, tor) };
      const gc = geometriaFusionada(can); gc.computeBoundingBox();
      P.canon = { g: gc, p: can.position.clone(), q: can.quaternion.clone(), boca: new THREE.Vector3(0, (gc.boundingBox.min.y + gc.boundingBox.max.y) / 2, gc.boundingBox.max.z) };
    }
    const suelta = (n) => { const o = raiz.getObjectByName(n); if (!o) return null; const g = geometriaFusionada(o); return { nombre: n, g, ...relativo(raiz, o) }; };
    if (def.partes) P.partes = def.partes.map(suelta).filter(Boolean);
    if (def.tren) P.tren = def.tren.map(suelta).filter(Boolean);
    // [Host] escala del modelo (aéreos del paquete PHANOX, tanque pesado): se hornea en geometrías y posiciones
    const e = def.escala ?? 1;
    if (e !== 1) {
      P.cuerpo.scale(e, e, e);
      for (const r of P.ruedas ?? []) { r.g.scale(e, e, e); r.p.multiplyScalar(e); r.radio *= e; }
      if (P.torreta) { P.torreta.g.scale(e, e, e); P.torreta.p.multiplyScalar(e); P.canon.g.scale(e, e, e); P.canon.p.multiplyScalar(e); P.canon.boca.multiplyScalar(e); }
      for (const x of [...(P.partes ?? []), ...(P.tren ?? [])]) { x.g.scale(e, e, e); x.p.multiplyScalar(e); }
    }
    return P;
  })();
  plantillas.set(clave, pr);
  return pr;
}

let texMancha = null;
function manchaVehiculo(hx, hz) {
  if (!texMancha) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 6, 32, 32, 32); g.addColorStop(0, 'rgba(60,40,25,0.5)'); g.addColorStop(1, 'rgba(60,40,25,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); texMancha = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2.6, hz * 2.4), new THREE.MeshBasicMaterial({ map: texMancha, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.04; m.name = 'mancha'; return m;
}

// ---------- Explosiones (pool barato, colores de la paleta) ----------
function crearExplosiones(G) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pool = Array.from({ length: 6 }, (_, i) => {
    const fuego = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: PALETA.adobe, transparent: true, depthWrite: false }));
    const humo = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: PALETA.sombra, transparent: true, depthWrite: false }));
    fuego.visible = humo.visible = false; fuego.name = `explosion_${i}`; humo.name = `humo_${i}`;
    G.scene.add(fuego, humo); return { fuego, humo, t: 1, r: 1 };
  });
  let k = 0;
  return {
    lanzar(p, r = 3) {
      const e = pool[k++ % pool.length]; e.t = 0; e.r = r;
      e.fuego.position.copy(p); e.humo.position.copy(p); e.fuego.visible = e.humo.visible = true;
      G.efectos?.impacto(p, 'roca', 10); G.efectos?.fogonazo(p);
    },
    actualizar(dt) {
      for (const e of pool) {
        if (e.t >= 1) continue; e.t = Math.min(1, e.t + dt / 0.9);
        const f = Math.min(1, e.t * 3.2), s = e.t;
        e.fuego.scale.setScalar(e.r * (0.35 + 0.65 * f)); e.fuego.material.opacity = Math.max(0, 0.95 - f * 0.95);
        e.humo.scale.setScalar(e.r * (0.3 + 0.9 * s)); e.humo.position.y += dt * 1.2; e.humo.material.opacity = 0.55 * (1 - s);
        if (e.t >= 1) e.fuego.visible = e.humo.visible = false;
      }
    },
    quitar() { for (const e of pool) { G.scene.remove(e.fuego, e.humo); e.fuego.material.dispose(); e.humo.material.dispose(); } geo.dispose(); },
  };
}

// ---------- Vehículo ----------
let contador = 0;
class Vehiculo {
  constructor(G, P, punto, explosiones) {
    const def = P.def; this.G = G; this.def = def; this.P = P; this.ex = explosiones;
    this.id = `v${++contador}`; this.nombre = def.nombre; this.tipo = 'vehiculo'; this.esVehiculo = true;
    this.equipo = null; this.equipoBase = punto.equipo; this.vivo = true; this.vidaMax = def.vida; this.vida = def.vida;
    this.radio = Math.max(def.hx, def.hz); this.altura = def.alto; this.oculto = false; this.sinReaparicion = true;
    this.conductor = null; this.vel = 0; this.vy = 0; this.yaw = 0; this.giroVis = 0; this.inclinacion = { x: 0, z: 0 };
    this.casa = { pos: punto.pos.clone(), yaw: THREE.MathUtils.degToRad(punto.rot ?? 0) };
    this.reaparecerEn = 0; this.abandono = 0; this.recarga = 0; this.retroceso = 0; this.sacudida = 0; this._tMirar = 0; this._camDist = def.camDist;
    this._atropello = new Map();
    // Escena
    const sombras = !G.Q.sombraEstatica;
    const malla = (g, nombre) => { const m = new THREE.Mesh(g, materialVertice()); m.name = nombre; m.castShadow = sombras; m.receiveShadow = true; return m; };
    this.objeto = new THREE.Group(); this.objeto.name = `vehiculo_${def.nombre}_${this.id}`;
    this.posicion = this.objeto.position;
    this.chasis = new THREE.Group(); this.chasis.name = 'chasis'; this.objeto.add(this.chasis);
    this.chasis.add(malla(P.cuerpo, 'cuerpo'));
    if (P.ruedas) {
      this.ruedas = P.ruedas.map((r) => {
        const piv = new THREE.Group(); piv.position.copy(r.p); piv.name = r.nombre;
        const m = malla(r.g, `${r.nombre}_malla`); piv.add(m); this.chasis.add(piv);
        return { piv, m, radio: r.radio, delantera: r.delantera, base: r.p.y, lx: r.p.x, lz: r.p.z, susp: 0, h: 0 };
      });
    }
    // Puntos de apoyo para la altura del piso: cada rueda, o 2 orugas × 5 estaciones. Con ellos se ajusta el plano del casco.
    this.muestras = def.aereo ? [{ lx: 0, lz: 0, h: 0 }] : this.ruedas ? this.ruedas.map((r) => ({ lx: r.lx, lz: r.lz, h: 0 }))
      : [-1, 1].flatMap((lado) => [-0.85, -0.425, 0, 0.425, 0.85].map((k) => ({ lx: lado * def.hx * 0.78, lz: k * def.hz, h: 0 })));
    if (P.torreta) {
      this.torreta = new THREE.Group(); this.torreta.name = 'torreta'; this.torreta.position.copy(P.torreta.p); this.torreta.quaternion.copy(P.torreta.q);
      this.torreta.add(malla(P.torreta.g, 'torreta_malla'));
      this.canon = new THREE.Group(); this.canon.name = 'canon'; this.canon.position.copy(P.canon.p); this.canon.quaternion.copy(P.canon.q);
      this.canonBase = P.canon.p.clone();
      this.canon.add(malla(P.canon.g, 'canon_malla'));
      this.boca = new THREE.Object3D(); this.boca.name = 'boca'; this.boca.position.copy(P.canon.boca); this.canon.add(this.boca);
      if (def.ametr) { // [Host] ametralladora coaxial: sale de la torreta, al lado del cañón, y apunta igual que él
        this.bocaAmetr = new THREE.Object3D(); this.bocaAmetr.name = 'boca_ametralladora'; this.bocaAmetr.position.set(...def.ametr.boca); this.canon.add(this.bocaAmetr);
        const largo = 0.55 * (def.escala ?? 1), geoM = new THREE.CylinderGeometry(0.035, 0.045, largo, 6).rotateX(Math.PI / 2); // cañito visible
        const canito = new THREE.Mesh(geoM, new THREE.MeshStandardMaterial({ color: 0x2b2a26, roughness: 0.6, metalness: 0.5 })); canito.name = 'ametralladora_coaxial';
        canito.position.copy(this.bocaAmetr.position); canito.position.z -= largo / 2; canito.castShadow = false; this.canon.add(canito);
        this.bocaAmetr.userData.largo = largo;
        this.municionAmetr = def.ametr.cargador; this.recargaAmetr = 0;
      }
      this.torreta.add(this.canon); this.chasis.add(this.torreta);
      this.yawTorreta = 0; this.elev = 0; this.balas = def.canon.cargador ?? 1;
    }
    // [Host] Aéreos: rotores (se animan), tren de aterrizaje (se esconde en vuelo) y estado de vuelo
    const suelta = (x, padre) => { const piv = new THREE.Group(); piv.name = x.nombre; piv.position.copy(x.p); piv.quaternion.copy(x.q); piv.add(malla(x.g, `${x.nombre}_malla`)); padre.add(piv); return piv; };
    if (P.partes) this.partes = Object.fromEntries(P.partes.map((x) => [x.nombre, suelta(x, this.chasis)]));
    if (P.tren) { this.tren = new THREE.Group(); this.tren.name = 'tren'; this.chasis.add(this.tren); for (const x of P.tren) suelta(x, this.tren); }
    if (def.aereo) {
      this.v3 = new THREE.Vector3(); this.rotor = 0; this.cab = 0; this.alab = 0; this.acelerador = 0.6; this.enAire = false; this.perdida = false; this.fueraArea = false;
      this.municion = def.armas.map((a) => a.cargador); this.recargaA = def.armas.map(() => 0); this._pod = 0;
    }
    if (G.Q.sombraEstatica && !def.aereo) this.objeto.add(manchaVehiculo(def.hx, def.hz));
    this.tris = contarTris(this.objeto);
    // Colisión: cajas AABB por tramos a lo largo del casco (aproximan la caja girada).
    this.cajas = [];
    this.registrarCajas();
    this.colocar(this.casa.pos, this.casa.yaw);
    this.asentar();
  }
  get adelante() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  /** Punto para apuntarle (bots). */
  centro(out = new THREE.Vector3()) { return out.copy(this.posicion).setY(this.posicion.y + this.def.alto * 0.55); }
  /** Coordenadas locales (x: lado, z: frente) de un punto del mundo. */
  local(p) { const dx = p.x - this.posicion.x, dz = p.z - this.posicion.z, s = Math.sin(this.yaw), c = Math.cos(this.yaw); return { x: dx * c - dz * s, z: dx * s + dz * c }; }
  /** Distancia horizontal de p al rectángulo del casco (0 = adentro). */
  distanciaA(p) { const l = this.local(p); const ex = Math.max(0, Math.abs(l.x) - this.def.hx), ez = Math.max(0, Math.abs(l.z) - this.def.hz); return Math.hypot(ex, ez); }
  colocar(p, yaw) {
    this.posicion.copy(p); this.posicion.y = this.G.colisiones.sueloEn(p.x, p.z, p.y + 0.3, this.def.paso, 0.5);
    this.yaw = yaw; this.vel = 0; this.vy = 0; this.objeto.rotation.set(0, yaw, 0);
    this.ajustarAltura(0, true); this.actualizarCajas();
  }
  /** Altura del piso bajo un punto local del casco: escalones del mapa (sueloEn) y utilería baja que se trepa (bajoEn). */
  alturaEn(lx, lz) {
    const d = this.def, s = Math.sin(this.yaw), c = Math.cos(this.yaw), wx = this.posicion.x + lx * c + lz * s, wz = this.posicion.z - lx * s + lz * c, C = this.G.colisiones;
    return Math.max(C.sueloEn(wx, wz, this.posicion.y, d.paso, 0.3, d.trepa), C.bajoEn(wx, wz, d.trepa));
  }
  /** Apoya el casco: altura de cada rueda/oruga → plano de mínimos cuadrados (cabeceo + alabeo) apoyado en el punto más alto;
   *  altura y ángulos se mezclan con el tiempo (sin saltos) y cada rueda tiene su amortiguador. `snap` = sin transición. */
  ajustarAltura(dt, snap = false) {
    const M = this.muestras, n = M.length, d = this.def; let mx = 0, mz = 0, mh = 0;
    for (const m of M) { m.h = this.alturaEn(m.lx, m.lz); mx += m.lx; mz += m.lz; mh += m.h; } mx /= n; mz /= n; mh /= n;
    let sxz = 0, sxx = 0, szz = 0, sxh = 0, szh = 0;
    for (const m of M) { const x = m.lx - mx, z = m.lz - mz; sxx += x * x; szz += z * z; sxh += x * (m.h - mh); szh += z * (m.h - mh); }
    const lim = Math.tan(TILT_MAX), a = THREE.MathUtils.clamp(szz > 1e-6 ? szh / szz : 0, -lim, lim), b = THREE.MathUtils.clamp(sxx > 1e-6 ? sxh / sxx : 0, -lim, lim); // a = dh/dz (pendiente adelante), b = dh/dx
    let yObj = -Infinity; for (const m of M) yObj = Math.max(yObj, m.h - a * m.lz - b * m.lx);
    const objX = -Math.atan(a), objZ = Math.atan(b), y = this.posicion.y, k = snap ? 1 : Math.min(1, dt * 8);
    if (!Number.isFinite(yObj)) yObj = y;
    if (snap || yObj >= y) { // sube como mucho a 7 m/s: sin sacudón
      this.posicion.y = snap ? yObj : y + Math.min(THREE.MathUtils.lerp(y, yObj, Math.min(1, dt * 20)) - y, 7 * dt); this.vy = 0; }
    else { this.vy -= 22 * dt; this.posicion.y = Math.max(yObj, y + this.vy * dt); if (this.posicion.y === yObj) this.vy = 0; }
    this.inclinacion.x += (objX - this.inclinacion.x) * k; this.inclinacion.z += (objZ - this.inclinacion.z) * k;
    if (this.ruedas) { // amortiguador: la rueda sigue el piso aunque el casco vaya más arriba o más abajo
      const ta = -Math.tan(this.inclinacion.x), tb = Math.tan(this.inclinacion.z);
      this.ruedas.forEach((r, i) => { const dy = THREE.MathUtils.clamp(M[i].h - (this.posicion.y + ta * r.lz + tb * r.lx), -0.28, 0.2); r.susp = snap ? dy : r.susp + (dy - r.susp) * Math.min(1, dt * 12); r.piv.position.y = r.base + r.susp; });
    }
  }
  /** Cercas de madera: las tumba el casco al pasar. */
  aplastar() {
    const A = this.G.mapa?.aplastables; if (!A?.length || Math.abs(this.vel) < 0.8) return;
    for (const a of A) {
      if (a.estado) continue;
      const bx = a.box, cx = (bx.min.x + bx.max.x) / 2, cz = (bx.min.z + bx.max.z) / 2, lx = (bx.max.x - bx.min.x) / 2, lz = (bx.max.z - bx.min.z) / 2, along = lx > lz;
      if (Math.hypot(cx - this.posicion.x, cz - this.posicion.z) > this.def.hz + 1.6) continue;
      for (const t of [-0.8, 0, 0.8]) if (this.distanciaA(_a.set(cx + (along ? t : 0), 0, cz + (along ? 0 : t))) < 0.35) { this.G.mapa.aplastar(a); break; }
    }
  }
  /** Una caja por tramo. OJO: una Box3 vacía NO sirve para "apagarla": rayoCaja (core) da distancia 0
   *  contra min=+∞/max=−∞ y taparía todos los rayos. Por eso al destruirse se quitan y al volver se agregan. */
  registrarCajas() {
    if (this.cajas.length) return;
    const caja = () => new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
    for (let i = 0; i < this.def.tramos; i++) this.cajas.push(this.G.colisiones.agregar(caja(), { duenio: this, material: 'metal', bloqueaBalas: true, bloqueaPaso: true }));
  }
  quitarCajas() { for (const e of this.cajas) this.G.colisiones.quitar(e); this.cajas.length = 0; }
  actualizarCajas() {
    const d = this.def, s = Math.sin(this.yaw), c = Math.cos(this.yaw), n = this.cajas.length;
    for (let i = 0; i < n; i++) {
      const box = this.cajas[i].box;
      const z0 = -d.hz + (2 * d.hz * i) / n, z1 = -d.hz + (2 * d.hz * (i + 1)) / n;
      box.makeEmpty();
      for (const lx of [-d.hx, d.hx]) for (const lz of [z0, z1]) {
        _a.set(this.posicion.x + lx * c + lz * s, this.posicion.y, this.posicion.z - lx * s + lz * c); box.expandByPoint(_a);
      }
      box.min.y = this.posicion.y; box.max.y = this.posicion.y + d.alto;
    }
  }
  /** Saca al vehículo de cualquier caja del mapa (al aparecer). */
  asentar() { for (let i = 0; i < 4; i++) this.resolverMapa(); this.actualizarCajas(); }
  /** Empuja el casco fuera de las cajas con 3 círculos a lo largo del eje. Devuelve el empuje total. */
  resolverMapa() {
    const d = this.def, f = this.adelante, r = d.hx, off = Math.max(0, d.hz - d.hx), empuje = _c.set(0, 0, 0);
    for (const z of [off, 0, -off]) {
      _a.copy(this.posicion).addScaledVector(f, z); _b.copy(_a);
      this.G.colisiones.resolverCilindro(_b, r, d.alto, d.paso, this, d.trepa);
      _b.sub(_a); _b.y = 0;
      if (_b.lengthSq() > 1e-8) { this.posicion.add(_b); empuje.add(_b); }
    }
    const L = this.G.mapa.limites, m = r + 0.2;
    this.posicion.x = THREE.MathUtils.clamp(this.posicion.x, L.min.x + m, L.max.x - m);
    this.posicion.z = THREE.MathUtils.clamp(this.posicion.z, L.min.z + m, L.max.z - m);
    return empuje;
  }

  // ---- daño ----
  /** Lo llama G.danio DESPUÉS de restar `cantidad`. Ajusta por blindaje y maneja la destrucción acá
   *  (sin emitir 'muerte': una baja es de un soldado, no de un vehículo vacío). */
  recibirDanio(cantidad, info = {}) {
    const ar = info.arma, d = this.def;
    const pesado = ar === 'CAÑÓN' || ar === 'EXPLOSIÓN' || ar === 'ATROPELLO' || ar === 'COHETE' || ar === 'BOMBA' || ar === 'CHOQUE';
    // las balas casi no le hacen al blindado; el antiaéreo destroza aéreos y apenas raspa blindados
    const real = pesado ? cantidad : ar === 'AUTOCAÑÓN' ? cantidad * Math.min(1, d.blindaje * 3)
      : ar === 'ANTIAÉREO' ? cantidad * (d.aereo ? 1 : Math.min(1, d.blindaje * 2)) : cantidad * d.blindaje;
    this.vida = Math.min(this.vidaMax, this.vida + cantidad - real);
    if (this.vida <= 0) { this.vida = 1e-3; this.destruir(info); }
  }
  destruir(info = {}) {
    if (!this.vivo) return;
    // Ojo: NO poner vida = 0 acá. Si destruir() viene de recibirDanio(), G.danio mira la vida al volver
    // y con 0 emitiría 'muerte' del vehículo (feed duplicado y un punto regalado).
    const G = this.G; this.vivo = false; this.vida = Math.max(this.vida, 1e-3);
    const p = this.centro(new THREE.Vector3());
    this.ex.lanzar(p, this.def.explosion ?? (this.def.torreta ? 5 : 3.6));
    const c = this.conductor;
    if (c) {
      this.bajar(true);
      G.danio(c, 150, { atacante: info.atacante, arma: 'EXPLOSIÓN', punto: p.clone(), zona: 'cuerpo' });
    }
    danioArea(G, p, 4.5, 70, { atacante: info.atacante, arma: 'EXPLOSIÓN' }, this);
    this.objeto.visible = false; this.quitarCajas();
    this.reaparecerEn = REAPARICION;
    const a = info.atacante;
    if (a?.nombre) G.hud?.feed(`${a.nombre}  ▸  ${this.nombre}`, a === G.jugador ? 'mio' : '');
    G.emit('vehiculo:destruido', { vehiculo: this, atacante: a, arma: info.arma });
  }
  reaparecer() {
    this.vida = this.vidaMax; this.vivo = true; this.objeto.visible = true; this.equipo = null; this.abandono = 0;
    if (this.torreta) { this.yawTorreta = 0; this.elev = 0; this.balas = this.def.canon.cargador ?? 1; this.torreta.rotation.y = 0; this.canon.rotation.x = 0; }
    if (this.def.aereo) { this.v3.set(0, 0, 0); this.vel = 0; this.rotor = 0; this.cab = 0; this.alab = 0; this.enAire = false; this.perdida = false; this.municion = this.def.armas.map((x) => x.cargador); this.recargaA.fill(0); }
    this.registrarCajas(); this.colocar(this.casa.pos, this.casa.yaw); this.asentar();
    this.G.emit('vehiculo:reaparicion', { vehiculo: this });
  }
  casaLibre() {
    for (const a of this.G.actores) if (a.vivo && a.posicion.distanceTo(this.casa.pos) < this.def.hz + 1.5) return false;
    for (const v of this.G.vehiculos?.lista ?? []) if (v !== this && v.vivo && v.posicion.distanceTo(this.casa.pos) < 7) return false;
    return true;
  }

  // ---- subir / bajar ----
  subir(j) {
    const G = this.G; this.conductor = j; this.equipo = j.equipo; this.abandono = 0;
    j.enVehiculo = this; j.oculto = true; j.objeto.visible = false; j.velocidad.set(0, 0, 0);
    if (j.camara) { j.camara.yaw = this.yaw; j.camara.pitch = -0.12; }
    this.recarga = Math.max(this.recarga, 0.4); this._camDist = this.def.camDist;
    G.emit('vehiculo:subir', { vehiculo: this, actor: j });
  }
  /** [Host] Lugar libre al costado (reaparición en el APC). null si no hay. */
  lugarAlLado() {
    const G = this.G, d = this.def, der = _b.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), f = this.adelante;
    for (const [dir, dist] of [[der, d.hx + 1.2], [der.clone().negate(), d.hx + 1.2], [f.clone().negate(), d.hz + 1.2]]) {
      const p = this.posicion.clone().addScaledVector(dir, dist); p.y = G.colisiones.sueloEn(p.x, p.z, this.posicion.y + 0.5);
      const prueba = p.clone(); G.colisiones.resolverCilindro(prueba, 0.4, 1.8);
      if (prueba.distanceTo(p) < 0.05 && G.mapa.limites.containsPoint(p)) return p;
    }
    return null;
  }
  /** Baja al conductor al costado libre más cercano. */
  bajar(forzado = false) {
    const G = this.G, j = this.conductor; if (!j) return;
    if (this.def.aereo) return this.bajarAereo(j, forzado);
    const d = this.def, f = this.adelante, der = _b.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); // +X local
    const lados = [[der, d.hx + 0.9], [der.clone().negate(), d.hx + 0.9], [f.clone().negate(), d.hz + 0.9], [f, d.hz + 0.9]];
    let elegido = null;
    for (const [dir, dist] of lados) {
      const p = this.posicion.clone().addScaledVector(dir, dist); p.y = G.colisiones.sueloEn(p.x, p.z, this.posicion.y + 0.5);
      const prueba = p.clone(); G.colisiones.resolverCilindro(prueba, j.radio ?? 0.38, j.altura ?? 1.8);
      if (prueba.distanceTo(p) < 0.05 && G.mapa.limites.containsPoint(p)) { elegido = p; break; }
      elegido ??= prueba;
    }
    this.conductor = null; this.equipo = null;
    j.enVehiculo = null; j.oculto = false; j.objeto.visible = true; j.velocidad.set(0, 0, 0);
    j.posicion.copy(elegido); j.yaw = j.camara?.yaw ?? this.yaw; j.objeto.rotation.set(0, j.yaw, 0);
    j.desatascar?.();
    G.emit('vehiculo:bajar', { vehiculo: this, actor: j, forzado });
  }

  // ---- bucle ----
  actualizar(dt) {
    const G = this.G, d = this.def;
    if (!this.vivo) {
      if (this.propio || this.def.tipo === 'avion') return; // [Host] el vehículo propio no vuelve en esta partida (y un avión no reaparece en tierra)
      this.reaparecerEn -= dt;
      if (this.reaparecerEn <= 0) { if (this.casaLibre()) this.reaparecer(); else this.reaparecerEn = 2; }
      return;
    }
    if (d.aereo) return this.actualizarAereo(dt);
    const I = G.input, maneja = !!this.conductor && this.conductor.vivo;
    const acel = maneja && this.conductor === G.jugador ? THREE.MathUtils.clamp(I.mover.y, -1, 1) : 0;
    const giro = maneja && this.conductor === G.jugador ? THREE.MathUtils.clamp(I.mover.x, -1, 1) : 0;
    // Motor
    if (acel > 0.05) {
      if (this.vel < -0.2) this.vel = Math.min(0, this.vel + d.freno * dt);
      else this.vel = Math.min(d.velMax * acel, this.vel + d.acel * acel * dt * (1 - 0.35 * Math.max(0, this.vel / d.velMax)));
    } else if (acel < -0.05) {
      if (this.vel > 0.2) this.vel = Math.max(0, this.vel - d.freno * dt);
      else this.vel = Math.max(-d.velAtras * -acel, this.vel - d.acel * 0.7 * -acel * dt);
    }
    if (Math.abs(acel) <= 0.05 || Math.abs(this.vel) > d.velMax * Math.max(Math.abs(acel), 0.05) + 0.5) {
      const r = (d.roce + 0.02 * this.vel * this.vel) * dt; this.vel = Math.abs(this.vel) <= r ? 0 : this.vel - Math.sign(this.vel) * r;
    }
    // Dirección
    if (d.tipo === 'ruedas') {
      const max = d.giroMax * (1 - 0.45 * Math.min(1, Math.abs(this.vel) / d.velMax));
      this.giroVis += (-giro * max - this.giroVis) * Math.min(1, dt * 8);
      this.yaw += (this.vel / d.batalla) * Math.tan(this.giroVis) * dt;
    } else {
      const sentido = this.vel < -0.5 ? -1 : 1;
      this.yaw -= giro * d.giroTanque * sentido * dt;
    }
    this.yaw = angulo(this.yaw);
    // Mover + colisión con el mapa
    const f = this.adelante;
    this.posicion.addScaledVector(f, this.vel * dt);
    const empuje = this.resolverMapa();
    if (empuje.lengthSq() > 1e-6) {
      const frontal = -empuje.clone().normalize().dot(f) * Math.sign(this.vel || 1);
      if (frontal > 0.5) { this.vel *= -0.15; if (this.conductor === G.jugador) this.sacudida = Math.min(0.35, this.sacudida + 0.12); } else this.vel *= Math.max(0, 1 - dt * 3);
    }
    // Suelo, utilería baja e inclinación (altura por rueda/oruga, ver ajustarAltura)
    this.ajustarAltura(dt);
    this.retroceso = Math.max(0, this.retroceso - dt * 3);
    this.chasis.rotation.set(this.inclinacion.x - this.retroceso * 0.05, 0, this.inclinacion.z);
    this.objeto.rotation.set(0, this.yaw, 0);
    // Ruedas
    if (this.ruedas) for (const r of this.ruedas) { r.m.rotation.x += (this.vel * dt) / r.radio; if (r.delantera) r.piv.rotation.y = this.giroVis; }
    this.actualizarCajas();
    this.aplastar();
    this.atropellar(dt);
    // Torreta y cañón
    if (this.torreta) this.apuntar(dt, maneja && this.conductor === G.jugador);
    // Abandono: vuelve a su lugar si quedó tirado lejos y nadie lo usa.
    if (!this.conductor && !this.sinCasa) {
      if (this.posicion.distanceTo(this.casa.pos) > 8) {
        this.abandono += dt;
        if (this.abandono > ABANDONO && !G.actores.some((a) => a.vivo && a.posicion.distanceTo(this.posicion) < 15) && this.casaLibre()) this.reaparecer();
      } else this.abandono = 0;
    }
    if (this.conductor === G.jugador) this._camara(dt);
  }
  atropellar(dt) {
    const G = this.G, d = this.def, rap = Math.abs(this.vel);
    for (const [a, t] of this._atropello) { if (t - dt <= 0) this._atropello.delete(a); else this._atropello.set(a, t - dt); }
    for (const a of G.actores) {
      if (!a.vivo || a.oculto || a === this.conductor || a.enVehiculo) continue;
      if (Math.abs(a.posicion.y - this.posicion.y) > d.alto) continue;
      const l = this.local(a.posicion), r = a.radio ?? 0.4;
      const px = d.hx + r - Math.abs(l.x), pz = d.hz + r - Math.abs(l.z);
      if (px <= 0 || pz <= 0) continue;
      if (rap > 3.5 && this.conductor && !this._atropello.has(a)) {
        this._atropello.set(a, 0.6);
        G.danio(a, rap * 9, { atacante: this.conductor, arma: 'ATROPELLO', punto: a.posicion.clone(), zona: 'cuerpo' });
      }
      // empujar al soldado afuera por el lado más corto
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      if (px < pz) { const k = Math.sign(l.x || 1) * px; a.posicion.x += c * k; a.posicion.z += -s * k; }
      else { const k = Math.sign(l.z || 1) * pz; a.posicion.x += s * k; a.posicion.z += c * k; }
    }
  }
  apuntar(dt, controla) {
    const G = this.G, d = this.def;
    let yawObj = 0, elevObj = 0;
    if (controla) {
      // Punto que marca la mira (centro de pantalla) → la torreta apunta ahí.
      G.camera.getWorldDirection(_a);
      const o = this.origenMira(_g), hit = G.rayo(o, _a, { max: d.canon.alcance, ignorar: this });
      const T = hit ? hit.punto : _b.copy(_a).multiplyScalar(d.canon.alcance).add(o);
      (this.miraT ??= new THREE.Vector3()).copy(T);
      this.torreta.getWorldPosition(_c);
      yawObj = angulo(Math.atan2(T.x - _c.x, T.z - _c.z) - this.yaw);
      this.canon.getWorldPosition(_c);
      // elevación pedida en mundo, compensada por el cabeceo del casco (inclinacion.x < 0 = trompa arriba)
      elevObj = Math.atan2(T.y - _c.y, Math.hypot(T.x - _c.x, T.z - _c.z)) + this.inclinacion.x * Math.cos(this.yawTorreta);
    }
    const dy = angulo(yawObj - this.yawTorreta), paso = d.torretaVel * dt;
    this.yawTorreta = angulo(this.yawTorreta + THREE.MathUtils.clamp(dy, -paso, paso));
    this.elev += THREE.MathUtils.clamp(THREE.MathUtils.clamp(elevObj, d.elevMin, d.elevMax) - this.elev, -paso * 0.6, paso * 0.6);
    this.torreta.rotation.y = this.yawTorreta;
    this.canon.rotation.x = -this.elev;
    this.canon.position.copy(this.canonBase); this.canon.position.z -= this.retroceso * 0.35;
    this.recarga = Math.max(0, this.recarga - dt);
    if (controla && G.input.disparar && this.recarga <= 0) this.disparar();
    if (d.ametr) this.actualizarAmetr(dt, controla);
  }
  /** [Host] Puntería del jugador (Nico: "que dispare en el medio de la mira"): la bala SIEMPRE pega en el centro de la mira,
   *  aunque el caño no llegue (límite de elevación, torreta girando) o algo tape la línea del caño.
   *  Devuelve { origen, dir }: origen = la boca, si la línea boca→punto de la mira está libre (y el punto está delante);
   *  si no, un punto sobre el rayo de la cámara justo delante del vehículo (pasando su casco). dir apunta al punto de la mira.
   *  Los bots siguen tirando por el caño. El fogonazo y la trazadora siguen saliendo del caño (visual). */
  tiroHaciaMira(boca, dirCanon, out, alcance = 400) {
    const G = this.G, o = (out.origen ??= new THREE.Vector3()), d = (out.dir ??= new THREE.Vector3()), P = (out.P ??= new THREE.Vector3());
    if (this.conductor !== G.jugador) { o.copy(boca); return Object.assign(out, { dir: d.copy(dirCanon), P: null }); }
    this.puntoMira(P);
    const hacia = _h.subVectors(P, boca), L = hacia.length();
    let libre = L > 0.3 && hacia.dot(dirCanon) > 0; // el punto tiene que estar delante de la boca
    if (libre) {
      hacia.divideScalar(L);
      const h = G.rayo(boca, hacia, { max: L, ignorar: this });
      if (h && h.dist < L - 0.5) libre = false; // algo tapa la línea boca→mira que la cámara no ve
    }
    if (libre) { o.copy(boca); d.subVectors(P, boca).normalize(); return out; }
    G.camera.getWorldDirection(_e);
    const cam = G.camera.position, tP = _f.subVectors(P, cam).dot(_e);
    const tV = _f.subVectors(this.posicion, cam).dot(_e) + Math.hypot(this.def.hx ?? 2, this.def.hz ?? 3) + 1.0;
    const t = Math.max(0, Math.min(tV, tP - 0.3));
    o.copy(cam).addScaledVector(_e, t); d.copy(_e);
    return out;
  }
  /** [Host] Ametralladora coaxial de los tanques: clic derecho / Q (celular: botón AMETR.). Cinta con recarga al vaciarse. */
  actualizarAmetr(dt, controla) {
    const G = this.G, k = this.def.ametr;
    if (this.recargaAmetr > 0) { this.recargaAmetr -= dt; if (this.recargaAmetr <= 0) { this.recargaAmetr = 0; if (this.municionAmetr <= 0) this.municionAmetr = k.cargador; } }
    if (!controla || !G.input.disparar2 || this.recargaAmetr > 0 || this.municionAmetr <= 0) return;
    this.municionAmetr--;
    this.recargaAmetr = this.municionAmetr > 0 ? k.recarga : k.recargaCargador;
    this.objeto.updateMatrixWorld(true);
    const boca = this.bocaAmetr.getWorldPosition(new THREE.Vector3());
    const q = this.canon.getWorldQuaternion(_q), dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    // [Host] jugador: siempre al punto de la mira (desde la boca, o desde el rayo de la cámara si está tapada)
    let origen = boca;
    if (this.conductor === G.jugador) { const t = this.tiroHaciaMira(boca, dir, {}); origen = t.origen; dir.copy(t.dir); }
    else { const h = G.rayo(this.boca.getWorldPosition(_d), dir, { max: k.alcance, ignorar: this }); if (h) dir.subVectors(h.punto, boca).normalize(); }
    dir.x += (Math.random() - 0.5) * 2 * k.disp; dir.y += (Math.random() - 0.5) * 2 * k.disp; dir.z += (Math.random() - 0.5) * 2 * k.disp; dir.normalize();
    this.tiroRapido(origen, dir, k, boca);
  }
  disparar() {
    const G = this.G, k = this.def.canon, c = this.conductor;
    if (k.tipo === 'auto') return this.dispararAuto();
    this.recarga = k.recarga; this.retroceso = 1; if (c === G.jugador) this.sacudida = 0.45;
    this.objeto.updateMatrixWorld(true);
    const boca = this.boca.getWorldPosition(new THREE.Vector3());
    if (this.tiroArtilleria(boca, k, 'CAÑÓN')) return null; // [Host] artillería con blanco fijado: obús en parábola
    const t = this.tiroHaciaMira(boca, new THREE.Vector3(0, 0, 1).applyQuaternion(this.canon.getWorldQuaternion(_q)).normalize(), {});
    const origen = t.origen, dir = t.dir;
    let hit = G.rayo(origen, dir, { max: k.alcance, ignorar: this });
    if (!hit && dir.y < -1e-3 && origen.y > 0 && origen.y / -dir.y < k.alcance) hit = { punto: dir.clone().multiplyScalar(origen.y / -dir.y).add(origen), actor: null }; // [Host] el obús pega en el piso (no pasa por abajo del mapa)
    const fin = hit ? hit.punto.clone() : dir.clone().multiplyScalar(k.alcance).add(origen);
    G.efectos?.fogonazo(boca); G.efectos?.trazadora(boca, fin);
    G.emit('disparo', { tirador: c, origen: boca.clone(), destino: fin.clone(), arma: 'CAÑÓN', vehiculo: this });
    if (!hit) return null;
    const info = { atacante: c, arma: 'CAÑÓN', punto: fin.clone(), zona: 'cuerpo' };
    let golpeado = null;
    if (hit.actor && hit.actor !== this) {
      golpeado = hit.actor;
      G.danio(golpeado, golpeado.esVehiculo ? k.directo : 200, info);
      if (c === G.jugador && golpeado.equipo && golpeado.equipo !== c.equipo) G.emit('jugador:acierto', { zona: 'cuerpo', actor: golpeado });
    }
    const centro = fin.clone().addScaledVector(dir, -0.4);
    this.ex.lanzar(centro, 3.2);
    danioArea(G, centro, k.radio, k.area, info, this, golpeado);
    return hit;
  }
  /** [Host] Artillería del jugador con blanco fijado (G.fijado): calcula la parábola para caer sobre el blanco, con predicción de
   *  su movimiento (velocidad estimada × tiempo de vuelo, iterado). Sin fijado devuelve false y el tiro va a la mira como siempre. */
  tiroArtilleria(boca, k, armaDanio, disp = 0) {
    const G = this.G, F = G.fijado;
    if (!this.def.artilleria || this.conductor !== G.jugador || !F?.listo || F.tipo !== 'artilleria' || !F.blanco?.vivo) return false;
    const pool = G.vehiculos?.proyectiles; if (!pool) return false;
    const c0 = centroDe(F.blanco, new THREE.Vector3()), P = c0.clone(), g = 9.8;
    if (Math.hypot(c0.x - boca.x, c0.z - boca.z) < 35) return false; // alcance mínimo de la parábola: más cerca, tiro directo a la mira
    let t = 1;
    for (let i = 0; i < 3; i++) { const dh = Math.hypot(P.x - boca.x, P.z - boca.z); t = THREE.MathUtils.clamp(2 * Math.sqrt(2 * Math.max(5, dh * 0.12) / g), 1.2, 5); /* arco alto: cima ≈ 12 % de la distancia, ≥ 5 m */ P.copy(c0).addScaledVector(F.vel, t); P.y = c0.y + F.vel.y * t; }
    if (disp) { P.x += (Math.random() - 0.5) * 2 * disp; P.z += (Math.random() - 0.5) * 2 * disp; }
    const vel = new THREE.Vector3((P.x - boca.x) / t, (P.y - boca.y + 0.5 * g * t * t) / t, (P.z - boca.z) / t);
    this.elevArt = Math.atan2(vel.y, Math.hypot(vel.x, vel.z)); // (informativo para el HUD/pruebas)
    pool.lanzar(this, boca, vel, { tipo: armaDanio === 'COHETE' ? 'cohete' : 'bomba', grav: 1, directo: k.directo, area: k.area, radio: k.radio, armaDanio, artilleria: true });
    if (this.conductor === G.jugador) this.sacudida = Math.min(0.45, this.sacudida + 0.1);
    return true;
  }
  /** [Host] Autocañón (CAMIÓN ARTILLADO): tiro rápido alternando caños, cargador y recarga larga. */
  dispararAuto() {
    const G = this.G, k = this.def.canon, c = this.conductor;
    this.balas = (this.balas ?? k.cargador) - 1;
    this.recarga = this.balas > 0 ? k.recarga : k.recargaCargador;
    if (this.balas <= 0) this.balas = k.cargador; // el cargador se completa al terminar la recarga larga
    this.retroceso = 0.35; if (c === G.jugador) this.sacudida = Math.min(0.2, this.sacudida + 0.06);
    this.objeto.updateMatrixWorld(true);
    this._cano = (this._cano ?? 0) ^ 1;
    const boca = this.boca.getWorldPosition(new THREE.Vector3());
    const q = this.canon.getWorldQuaternion(_q), sep = this.def.bocaSep ?? (this.def.canones ? 1.44 : 0.1);
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    boca.add(_a.set(this._cano ? sep : -sep, 0, 0).applyQuaternion(q));
    if (this.def.artilleria && this.tiroArtilleria(boca, k, 'COHETE', 1.2)) return null; // [Host] Katyusha fijada: cohetes en parábola al blanco
    let origen = boca;
    if (c === G.jugador) { // [Host] jugador: siempre al punto de la mira
      const t = this.tiroHaciaMira(boca, dir, {}); origen = t.origen; dir.copy(t.dir);
    } else if (sep > 0.3) { // bots, caños separados (antiaéreo): los dos convergen en el punto al que apunta el centro
      const h = G.rayo(boca, dir, { max: k.alcance, ignorar: this }), meta = boca.clone().addScaledVector(dir, h ? h.dist : 80);
      dir.subVectors(meta, boca).normalize();
    } else { // bots: dispersión en ejes del caño
      dir.set((Math.random() - 0.5) * 2 * k.disp, (Math.random() - 0.5) * 2 * k.disp, 1).applyQuaternion(q).normalize();
    }
    if (c === G.jugador) { dir.x += (Math.random() - 0.5) * 2 * k.disp; dir.y += (Math.random() - 0.5) * 2 * k.disp; dir.z += (Math.random() - 0.5) * 2 * k.disp; dir.normalize(); }
    return this.tiroRapido(origen, dir, k, boca);
  }
  /** [Host] Un tiro de arma rápida (autocañón, ametralladora, antiaéreo, cañón de los aéreos): rayo + daño directo/área.
   *  k.armaDanio decide cómo lo toma el blindaje; k.directoAereo / k.proximidad: antiaéreo contra helicópteros y aviones. */
  tiroRapido(boca, dir, k, visual = boca) { // [Host] 'boca' = origen del rayo de daño; 'visual' = caño (fogonazo y trazadora)
    const G = this.G, c = this.conductor, arma = k.armaDanio ?? 'AUTOCAÑÓN';
    let hit = G.rayo(boca, dir, { max: k.alcance, ignorar: this });
    if (!hit && dir.y < -1e-3 && boca.y > 0 && boca.y / -dir.y < k.alcance) hit = { punto: dir.clone().multiplyScalar(boca.y / -dir.y).add(boca), actor: null, caja: { material: 'roca' } }; // [Host] tiros hacia abajo (aéreos): pegan en el piso
    const fin = hit ? hit.punto.clone() : dir.clone().multiplyScalar(k.alcance).add(boca);
    G.efectos?.fogonazo(visual); G.efectos?.trazadora(visual, fin);
    G.emit('disparo', { tirador: c, origen: boca.clone(), destino: fin.clone(), arma, vehiculo: this });
    const info = { atacante: c, arma, punto: fin.clone(), zona: hit?.zona ?? 'cuerpo' };
    let golpeado = null;
    if (hit?.actor && hit.actor !== this) {
      golpeado = hit.actor;
      G.danio(golpeado, golpeado.esVehiculo ? (golpeado.def?.aereo && k.directoAereo ? k.directoAereo : k.directoVeh) : k.directo, info);
      if (c === G.jugador && golpeado.equipo && golpeado.equipo !== c.equipo) G.emit('jugador:acierto', { zona: info.zona, actor: golpeado });
    }
    if (k.proximidad) { // espoleta de proximidad: revienta cerca de un aéreo aunque no le pegue de lleno
      const largo = boca.distanceTo(fin);
      for (const v of G.vehiculos?.lista ?? []) {
        if (v === this || v === golpeado || !v.vivo || !v.def.aereo) continue;
        v.centro(_a); const t = THREE.MathUtils.clamp(_b.subVectors(_a, boca).dot(dir), 0, largo);
        const cerca = _c.copy(boca).addScaledVector(dir, t);
        if (cerca.distanceTo(_a) < k.proximidad) { G.danio(v, k.directoAereo * 0.6, { ...info, punto: cerca.clone() }); this.ex.lanzar(cerca, 1.6); }
      }
    }
    if (!hit) return null;
    G.efectos?.impacto(fin, hit.caja?.material ?? 'roca', 3);
    if (k.area > 0) danioArea(G, fin.clone().addScaledVector(dir, -0.3), k.radio, k.area, info, this, golpeado);
    return hit;
  }

  // =====================================================================
  //  [Host] AÉREOS — helicóptero y avión. Física arcade, sin sustentación real:
  //  · HELICÓPTERO: el rotor tarda en arrancar; W/S adelante-atrás, A/D de costado, el morro sigue a la cámara,
  //    ESPACIO sube y SHIFT/C baja (en celular la palanca marca la altura deseada). Aterriza suave; choca fuerte = muere.
  //  · AVIÓN: aparece volando. Sigue a la mira (la cámara), W/S acelerador (celular: palanca), velocidad mínima y
  //    pérdida (stall) si va muy lento. Aterriza si toca el piso nivelado y despacio; si no, se estrella.
  //  Ambos: techo de altura, bordes del mapa (el avión tiene un margen y vuelve solo) y choque contra edificios.
  // =====================================================================
  /** Empuja `pos` fuera de las cajas del mapa (como resolverCilindro) sin contar el límite invisible ni sus propias cajas. */
  empujeAereo(pos) {
    const d = this.def, r = d.radioChoque, alto = d.alto * 0.8; let choco = false;
    const lista = []; this.G.colisiones.cerca(pos.x - r - 0.1, pos.z - r - 0.1, pos.x + r + 0.1, pos.z + r + 0.1, (c) => lista.push(c));
    for (const c of lista) {
      if (!c.bloqueaPaso || c.limite || c.duenio === this) continue; const b = c.box;
      if (b.max.y <= pos.y + 0.25 || b.min.y >= pos.y + alto) continue;
      const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x)), cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
      const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz; if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const k = (r - Math.sqrt(d2)) / Math.sqrt(d2); pos.x += dx * k; pos.z += dz * k; } else pos.y = b.max.y; // adentro: arriba
      choco = true;
    }
    return choco;
  }
  altSuelo() { return this.posicion.y - this.G.colisiones.sueloEn(this.posicion.x, this.posicion.z, this.posicion.y + 0.1, 0.3, 0.6); }
  bajarAereo(j, forzado) {
    const G = this.G, d = this.def, alt = this.altSuelo();
    if (!forzado && d.tipo === 'helicoptero' && alt > 2.5) { if (j === G.jugador) G.hud?.mensaje('ATERRIZÁ PARA BAJAR', 1.5); return; }
    const paracaidas = alt > 2.5, L = G.mapa.limites, der = _b.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const p = this.posicion.clone().addScaledVector(der, d.hx + 1.2);
    p.x = THREE.MathUtils.clamp(p.x, L.min.x + 1.5, L.max.x - 1.5); p.z = THREE.MathUtils.clamp(p.z, L.min.z + 1.5, L.max.z - 1.5);
    p.y = G.colisiones.sueloEn(p.x, p.z, paracaidas ? 400 : this.posicion.y + 0.5);
    G.colisiones.resolverCilindro(p, j.radio ?? 0.38, j.altura ?? 1.8);
    this.conductor = null; this.equipo = null;
    j.enVehiculo = null; j.oculto = false; j.objeto.visible = true; j.velocidad.set(0, 0, 0);
    j.posicion.copy(p); j.yaw = j.camara?.yaw ?? this.yaw; j.objeto.rotation.set(0, j.yaw, 0);
    j.desatascar?.();
    if (paracaidas && !forzado && j === G.jugador) G.hud?.mensaje('SALTASTE EN PARACAÍDAS', 2);
    G.emit('vehiculo:bajar', { vehiculo: this, actor: j, forzado, paracaidas });
  }
  /** Pone el aéreo volando en `pos` con rumbo `yaw` (el avión arranca a velocidad de crucero). */
  ponerEnAire(pos, yaw) {
    this.posicion.copy(pos); this.yaw = yaw; this.cab = 0; this.alab = 0; this.enAire = true; this.perdida = false;
    this.vel = this.def.tipo === 'avion' ? (this.def.vMin + this.def.velMax) / 2 : 0; this.rotor = 1; this.acelerador = 0.6;
    this.v3.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(this.vel);
    this.objeto.rotation.set(0, yaw, 0); this.actualizarCajas();
  }
  actualizarAereo(dt) {
    const G = this.G, d = this.def, I = G.input, piloto = !!this.conductor && this.conductor.vivo, yo = piloto && this.conductor === G.jugador;
    const suelo = G.colisiones.sueloEn(this.posicion.x, this.posicion.z, this.posicion.y + 0.1, 0.3, 0.6);
    const vyAntes = this.v3.y, rapAntes = Math.hypot(this.v3.x, this.v3.z);
    if (d.tipo === 'helicoptero') this.volarHeli(dt, piloto, yo, suelo); else this.volarAvion(dt, piloto, yo, suelo);
    if (!this.vivo) return;
    this.posicion.addScaledVector(this.v3, dt);
    // techo y bordes
    const L = G.mapa.limites, m = d.tipo === 'avion' ? -MARGEN_AIRE : d.hx + 0.5;
    const cx = THREE.MathUtils.clamp(this.posicion.x, L.min.x + m, L.max.x - m), cz = THREE.MathUtils.clamp(this.posicion.z, L.min.z + m, L.max.z - m);
    if (cx !== this.posicion.x) { this.posicion.x = cx; this.v3.x = 0; }
    if (cz !== this.posicion.z) { this.posicion.z = cz; this.v3.z = 0; }
    if (this.posicion.y > d.altMax) { this.posicion.y = d.altMax; this.v3.y = Math.min(0, this.v3.y); }
    // edificios / paredes / cañón: empuje del mapa a la altura actual
    _a.copy(this.posicion); _b.copy(_a);
    if (this.empujeAereo(_b)) {
      const emp = _b.distanceTo(_a);
      if (d.tipo === 'avion' ? (this.enAire && emp > 0.02) : rapAntes > 7) return this.destruir({ arma: 'CHOQUE' });
      this.posicion.x = _b.x; this.posicion.z = _b.z; this.v3.x *= 0.3; this.v3.z *= 0.3;
    }
    // piso
    const piso = G.colisiones.sueloEn(this.posicion.x, this.posicion.z, this.posicion.y + 0.3, 0.6, 0.6);
    if (this.posicion.y <= piso) {
      if (this.enAire) {
        const fuerte = d.tipo === 'helicoptero' ? vyAntes < -7.5 || rapAntes > 14
          : vyAntes < -6 || this.vel > d.vStall * 1.7 || Math.abs(this.alab) > 0.45 || this.cab < -0.3;
        if (fuerte) { this.posicion.y = piso; return this.destruir({ arma: 'CHOQUE' }); }
      }
      this.posicion.y = piso; this.v3.y = Math.max(0, this.v3.y); this.enAire = false;
    } else if (this.posicion.y > piso + 0.4) this.enAire = true;
    // pose visual
    this.objeto.rotation.set(0, this.yaw, 0);
    this.chasis.rotation.set(-this.cab, 0, this.alab);
    if (this.tren) this.tren.visible = !this.enAire || this.posicion.y - piso < 4;
    if (this.partes) {
      const r = this.rotor * dt * 28;
      if (this.partes.rotor_main) this.partes.rotor_main.rotation.y += r;
      if (this.partes.rotor_tail) this.partes.rotor_tail.rotation.x += r * 1.6;
    }
    this.actualizarCajas();
    this.armasAereo(dt, yo);
    if (!this.conductor && !this.sinCasa && !this.enAire && this.posicion.distanceTo(this.casa.pos) > 8) {
      this.abandono += dt;
      if (this.abandono > ABANDONO && !G.actores.some((a) => a.vivo && a.posicion.distanceTo(this.posicion) < 15) && this.casaLibre()) this.reaparecer();
    } else this.abandono = 0;
    if (this.conductor === G.jugador) this._camara(dt);
  }
  volarHeli(dt, piloto, yo, suelo) {
    const d = this.def, I = this.G.input, cam = this.G.jugador?.camara;
    this.rotor = THREE.MathUtils.clamp(this.rotor + (piloto ? dt / 1.5 : -dt / 3), 0, 1);
    const sube = this.rotor > 0.7;
    let fwd = 0, lat = 0, vert = 0;
    if (yo) {
      fwd = THREE.MathUtils.clamp(I.mover.y, -1, 1); lat = THREE.MathUtils.clamp(I.mover.x, -1, 1);
      if (I.palanca?.activa) vert = THREE.MathUtils.clamp((I.palanca.valor * d.altMax - (this.posicion.y - suelo)) / 3, -1, 1);
      else vert = THREE.MathUtils.clamp(I.vertical ?? 0, -1, 1);
      // el morro sigue a la cámara (así la mira apunta adonde vas)
      if (cam) this.yaw = angulo(this.yaw + THREE.MathUtils.clamp(angulo(cam.yaw - this.yaw) * 2.5, -1.7, 1.7) * dt);
    }
    if (!this.enAire && vert <= 0) { fwd = 0; lat = 0; } // en el piso no se arrastra
    const f = _c.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), der = _d.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); // der = derecha de pantalla (igual que el soldado)
    const deseoX = f.x * fwd * d.velMax + der.x * lat * d.velLat, deseoZ = f.z * fwd * d.velMax + der.z * lat * d.velLat;
    const k = Math.min(1, dt * (sube ? 1.3 : 0.4));
    this.v3.x += (deseoX * (sube ? 1 : 0) - this.v3.x) * k; this.v3.z += (deseoZ * (sube ? 1 : 0) - this.v3.z) * k;
    // bajando cerca del piso frena solo (aterrizaje suave); para estrellarlo hay que caer sin rotor o chocar de costado
    const alt = this.posicion.y - suelo, metaVy = vert < 0 ? vert * d.velVert * THREE.MathUtils.clamp((alt - 0.3) / 7, 0.3, 1) : vert * d.velVert;
    if (sube) this.v3.y += (metaVy - this.v3.y) * Math.min(1, dt * 2.2);
    else this.v3.y = Math.max(-25, this.v3.y - 9.8 * dt); // sin piloto o con el rotor parado, cae
    // inclinación visual según la aceleración (morro abajo para avanzar)
    const lf = this.v3.x * f.x + this.v3.z * f.z, ll = this.v3.x * der.x + this.v3.z * der.z;
    this.cab += (-lf / d.velMax * 0.28 - this.cab) * Math.min(1, dt * 4);
    this.alab += (ll / d.velLat * 0.25 - this.alab) * Math.min(1, dt * 4);
    this.vel = lf;
  }
  volarAvion(dt, piloto, yo, suelo) {
    const d = this.def, I = this.G.input, G = this.G, cam = G.jugador?.camara, L = G.mapa.limites;
    let objYaw = this.yaw, objCab = this.cab;
    if (yo && cam) {
      if (I.palanca?.activa) this.acelerador = I.palanca.valor;
      else if (!G.tactil) this.acelerador = THREE.MathUtils.clamp(this.acelerador + (I.mover.y ?? 0) * dt * 0.6, 0, 1);
      if (G.tactil) { cam.yaw -= (I.mover.x ?? 0) * 1.4 * dt; cam.pitch = THREE.MathUtils.clamp(cam.pitch + (I.mover.y ?? 0) * 1.0 * dt, -1.0, 0.9); } // joystick = mira
      else cam.yaw -= (I.mover.x ?? 0) * 0.9 * dt; // A/D: empujar el rumbo
      objYaw = cam.yaw; objCab = THREE.MathUtils.clamp(cam.pitch + 0.12, -0.75, 0.7);
    } else if (!piloto) { this.acelerador = Math.max(0, this.acelerador - dt * 0.05); objCab = Math.min(this.cab, -0.12); } // sin piloto: planea y cae
    // fuera del área de juego: vuelve solo hacia el centro
    const fuera = this.posicion.x < L.min.x || this.posicion.x > L.max.x || this.posicion.z < L.min.z || this.posicion.z > L.max.z;
    this.fueraArea = fuera;
    if (fuera) objYaw = Math.atan2((L.min.x + L.max.x) / 2 - this.posicion.x, (L.min.z + L.max.z) / 2 - this.posicion.z);
    if (this.posicion.y > d.altMax - 4) objCab = Math.min(objCab, -0.15);
    // velocidad: acelerador entre vMin y velMax; subir frena, bajar acelera
    const meta = d.vMin + this.acelerador * (d.velMax - d.vMin);
    if (this.enAire || this.acelerador > 0.05) this.vel += ((meta - this.vel) * 0.35 - 9.8 * Math.sin(this.cab) * 0.75) * dt;
    if (!this.enAire && this.acelerador <= 0.05) this.vel = Math.max(0, this.vel - 8 * dt); // en el piso sin gas: frena
    this.vel = THREE.MathUtils.clamp(this.vel, 0, d.velMax * 1.3);
    this.perdida = this.enAire && this.vel < d.vStall;
    const control = this.perdida ? 0.25 : Math.min(1, this.vel / d.vMin);
    const giro = THREE.MathUtils.clamp(angulo(objYaw - this.yaw) * 2, -d.giro, d.giro) * control;
    this.yaw = angulo(this.yaw + giro * dt);
    if (this.perdida) objCab = -0.6; // pérdida: el morro cae
    if (!this.enAire) objCab = this.vel > d.vStall ? Math.max(0, objCab) : 0; // carrera de despegue
    this.cab += THREE.MathUtils.clamp((objCab - this.cab) * 2, -0.9, 0.9) * dt * Math.max(control, this.perdida ? 1 : 0);
    this.alab += (-giro * 0.55 - this.alab) * Math.min(1, dt * 3);
    const cp = Math.cos(this.cab);
    this.v3.set(Math.sin(this.yaw) * cp, Math.sin(this.cab), Math.cos(this.yaw) * cp).multiplyScalar(this.vel);
    this._caida = this.perdida ? Math.max(-18, (this._caida ?? 0) - 9.8 * dt) : (this._caida ?? 0) * Math.max(0, 1 - dt * 2);
    this.v3.y += this._caida;
  }
  /** Armas de los aéreos: [0] cañón (gatillo), [1] cohetes/bombas (gatillo 2). Apuntan a la mira dentro de un cono. */
  armasAereo(dt, yo) {
    const G = this.G, d = this.def, I = G.input;
    for (let i = 0; i < d.armas.length; i++) {
      this.recargaA[i] = Math.max(0, this.recargaA[i] - dt);
      if (this.municion[i] <= 0 && this.recargaA[i] <= 0) this.municion[i] = d.armas[i].cargador;
    }
    if (!yo) return;
    const quiere = [I.disparar, I.disparar2];
    for (let i = 0; i < d.armas.length; i++) if (quiere[i] && this.recargaA[i] <= 0 && this.municion[i] > 0) this.dispararAereo(i);
  }
  /** [Host] Origen del rayo de la mira: sobre la línea de la cámara, a la altura del vehículo. Lo que está entre la cámara y
   *  el vehículo (un zombi o un soldado pegado atrás) queda detrás del caño: no puede tapar la mira ni torcer la torreta. */
  origenMira(out) {
    const cam = this.G.camera.position; this.G.camera.getWorldDirection(_e);
    const t = Math.max(0, _f.copy(this.posicion).sub(cam).dot(_e));
    return out.copy(cam).addScaledVector(_e, t);
  }
  /** Punto que marca la mira (centro de pantalla). */
  puntoMira(out) {
    const G = this.G; G.camera.getWorldDirection(_a);
    const o = this.origenMira(_g), hit = G.rayo(o, _a, { max: 400, ignorar: this });
    if (hit) return out.copy(hit.punto);
    if (_a.y < -1e-3 && o.y > 0) return out.copy(_a).multiplyScalar(o.y / -_a.y).add(o); // el piso (y = 0) no es una caja
    return out.copy(_a).multiplyScalar(400).add(o);
  }
  dispararAereo(i) {
    const G = this.G, d = this.def, k = d.armas[i];
    this.municion[i]--; this.recargaA[i] = this.municion[i] > 0 ? k.recarga : k.recargaCargador;
    this.objeto.updateMatrixWorld(true);
    const lugares = i === 0 ? d.bocas : d.pods; this._pod = (this._pod + 1) % lugares.length;
    const boca = new THREE.Vector3(...lugares[i === 0 ? 0 : this._pod]); this.chasis.localToWorld(boca);
    const nariz = new THREE.Vector3(0, 0, 1).applyQuaternion(this.chasis.getWorldQuaternion(_q)).normalize();
    if (this.conductor === G.jugador && (k.tipo === 'bomba' || k.tipo === 'cohete')) {
      // [Host] proyectiles del jugador: al punto de la mira. Cohete recto (sin caída ni velocidad heredada); la bomba mantiene la caída
      // y se le calcula la velocidad para que caiga en ese punto.
      const t = this.tiroHaciaMira(boca, nariz, {}), P = t.P, o = t.origen;
      if (k.tipo === 'cohete') {
        this.sacudida = Math.min(0.25, this.sacudida + 0.08);
        const F = G.fijado, b = F?.listo && F.tipo === 'misil' ? F.blanco : null; // [Host] con blanco fijado el misil lo sigue (giro limitado)
        const meta = b ? centroDe(b, new THREE.Vector3()) : P;
        const x = G.vehiculos?.proyectiles?.lanzar(this, o, meta.clone().sub(o).normalize().multiplyScalar(k.vel), { ...k, grav: 0 }, boca);
        if (x && b) { x.blanco = b; x.giro = k.giro ?? 2.4; }
        return x;
      }
      const v = this.velBomba(o, P, k);
      return G.vehiculos?.proyectiles?.lanzar(this, o, v, k, boca);
    }
    if (k.tipo === 'bomba') return G.vehiculos?.proyectiles?.lanzar(this, boca, this.v3.clone().multiplyScalar(0.9), k);
    let origen = boca;
    const dir = this.puntoMira(new THREE.Vector3()).sub(boca).normalize();
    if (this.conductor === G.jugador) { const t = this.tiroHaciaMira(boca, nariz, {}); origen = t.origen; dir.copy(t.dir); } // sin cono
    else if (dir.angleTo(nariz) > (k.cono ?? 0.5)) dir.copy(nariz);
    if (this.conductor === G.jugador) this.sacudida = Math.min(0.15, this.sacudida + 0.03);
    dir.x += (Math.random() - 0.5) * 2 * k.disp; dir.y += (Math.random() - 0.5) * 2 * k.disp; dir.normalize();
    return this.tiroRapido(origen, dir, k, boca);
  }
  /** [Host] Velocidad inicial de una bomba para que, cayendo con gravedad g = 9.8·grav y con la rapidez horizontal del avión,
   *  pase por el punto P. Si no hay solución (P detrás o muy lejos), sale como antes. */
  velBomba(o, P, k) {
    const g = 9.8 * (k.grav ?? 1);
    const dx = P.x - o.x, dz = P.z - o.z, dh = Math.hypot(dx, dz), L = Math.hypot(dh, P.y - o.y);
    if (L < 1) return this.v3.clone().multiplyScalar(0.9);
    // [Host] caída tensa (≈ 90 m/s): la parábola se aparta poco de la línea boca→mira, que es la que se verificó libre
    // (con la rapidez del avión las bombas lejanas hacían un arco alto y pegaban en techos/paredes antes del punto)
    const t = Math.min(Math.max(L / 90, 0.1), 5), vy = (P.y - o.y + 0.5 * g * t * t) / t;
    return new THREE.Vector3(dx / t, vy, dz / t);
  }

  // ---- cámara de persecución (la usa jugador.js vía actualizarCamara y el bucle propio) ----
  actualizarCamara(_dt, _camera, _input, _cam) { this._camara(0); }
  _camara(dt) {
    const G = this.G, d = this.def, j = G.jugador, cam = j.camara, I = G.input;
    cam.pitch = d.aereo ? THREE.MathUtils.clamp(cam.pitch, -1.0, 0.9) : THREE.MathUtils.clamp(cam.pitch, -0.55, 0.42);
    if (dt > 0) {
      if (I.mirar.dx || I.mirar.dy) this._tMirar = 0; else this._tMirar += dt;
      if (d.tipo === 'ruedas' && !d.torreta && this._tMirar > 1.2 && Math.abs(this.vel) > 2) {
        cam.yaw += angulo(this.yaw - cam.yaw) * Math.min(1, dt * 2.2); // la cámara vuelve atrás del vehículo
        cam.pitch += (-0.16 - cam.pitch) * Math.min(1, dt * 1.5);
      }
      this.sacudida = Math.max(0, this.sacudida - dt * 1.6);
    }
    const cp = Math.cos(cam.pitch);
    const ver = _a.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
    const piv = _b.copy(this.posicion); piv.y += d.camAlto;
    const atras = _c.copy(ver).negate();
    const hit = G.rayo(piv, atras, { max: d.camDist, soloMapa: true, ignorar: this });
    const meta = hit ? Math.max(1.2, hit.dist - 0.3) : d.camDist;
    this._camDist = meta < this._camDist || dt === 0 ? Math.min(meta, this._camDist) : THREE.MathUtils.lerp(this._camDist, meta, Math.min(1, dt * 4));
    const pos = G.camera.position.copy(piv).addScaledVector(atras, this._camDist);
    const suelo = G.colisiones.sueloEn(pos.x, pos.z, pos.y) + 0.4; if (pos.y < suelo) pos.y = suelo;
    if (this.sacudida > 0) pos.add(_c.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(this.sacudida * 0.35));
    G.camera.lookAt(piv.addScaledVector(ver, 25));
    G.ambiente?.seguir(this.posicion);
  }
  quitar() {
    if (this.conductor) this.bajar(true);
    this.quitarCajas();
    this.G.scene.remove(this.objeto);
  }
}

/** Daño de área con caída lineal y línea de visión (sin atravesar paredes). */
function danioArea(G, p, radio, maximo, info, origenVehiculo = null, excluir = null) {
  for (const a of G.actores) {
    if (!a.vivo || a.oculto || a === excluir) continue;
    _a.copy(a.posicion); _a.y += 0.9; const dist = _a.distanceTo(p);
    if (dist >= radio) continue;
    if (!G.hayVision(p, _a)) continue;
    G.danio(a, maximo * (1 - dist / radio), { ...info, punto: _a.clone() });
  }
  for (const v of G.vehiculos?.lista ?? []) {
    if (!v.vivo || v === origenVehiculo || v === excluir) continue;
    const dist = v.distanciaA(p); const r = radio * 0.8;
    if (dist >= r) continue;
    G.danio(v, maximo * 0.8 * (1 - dist / r), { ...info, arma: 'EXPLOSIÓN' });
  }
}

// ---------- HUD propio (dentro de #hud, sin tocar hud.js) ----------
function crearUI(G) {
  const hud = document.getElementById('hud') ?? document.body;
  const cont = document.createElement('div'); cont.id = 'gemini-vehiculo';
  cont.style.cssText = 'position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;color:#fff6e6;text-shadow:0 2px 0 rgba(58,42,30,.6);letter-spacing:.1em;';
  const aviso = document.createElement('div');
  aviso.style.cssText = 'background:rgba(58,42,30,.78);color:var(--arena,#DBCBA7);padding:5px 14px;font-size:16px;display:none;white-space:nowrap;';
  const panel = document.createElement('div');
  panel.style.cssText = 'display:none;flex-direction:column;align-items:center;gap:3px;min-width:200px;';
  const nombre = document.createElement('span'); nombre.style.cssText = 'font-size:14px;';
  const barra = document.createElement('div'); barra.style.cssText = 'width:200px;height:9px;background:rgba(58,42,30,.6);';
  const relleno = document.createElement('div'); relleno.style.cssText = 'height:100%;background:var(--oliva-claro,#C0B792);transform-origin:left;transition:transform .15s;';
  barra.append(relleno);
  const arma = document.createElement('span'); arma.style.cssText = 'font-size:13px;color:var(--arena,#DBCBA7);';
  panel.append(nombre, barra, arma); cont.append(aviso, panel); hud.append(cont);
  const tecla = G.tactil ? 'USAR' : 'E';
  let ultimo = '', modoTactil = '';
  return {
    actualizar(cerca, maneja) {
      const modo = maneja?.def.aereo ? maneja.def.tipo : ''; // [Host] controles táctiles de vuelo
      if (modo !== modoTactil) { modoTactil = modo; const t = document.getElementById('tactil'); t?.classList.toggle('aereo', !!modo); t?.classList.toggle('heli', modo === 'helicoptero'); t?.classList.toggle('avion', modo === 'avion'); G.input.alVolar?.(maneja); }
      const tact = document.getElementById('tactil'), co = !!maneja?.def.ametr; // [Host] botón AMETR. sólo piloteando un tanque con coaxial
      if (tact && tact.classList.contains('coaxial') !== co) { tact.classList.toggle('coaxial', co); const b2 = tact.querySelector('.tbtn.disparar2'); if (b2 && co) b2.textContent = 'AMETR.'; }
      const txt = maneja ? '' : (cerca ? `${tecla} · SUBIR AL ${cerca.nombre}` : '');
      if (txt !== ultimo) { aviso.textContent = txt; aviso.style.display = txt ? 'block' : 'none'; ultimo = txt; }
      panel.style.display = maneja ? 'flex' : 'none';
      if (maneja) {
        nombre.textContent = `${maneja.nombre} · ${tecla} BAJAR`;
        const f = Math.max(0, maneja.vida / maneja.vidaMax);
        relleno.style.transform = `scaleX(${f})`; relleno.style.background = f < 0.35 ? 'var(--oxido,#C06143)' : 'var(--oliva-claro,#C0B792)';
        const k = maneja.def.canon, an = maneja.def.arma ?? 'CAÑÓN';
        if (maneja.def.aereo) { // [Host] aéreos: las dos armas con munición, altura sobre el piso y velocidad
          const d = maneja.def, m = (i) => maneja.municion[i] <= 0 || maneja.recargaA[i] > d.armas[i].recarga + 0.05 ? `${d.armas[i].nombre} RECARGANDO` : `${d.armas[i].nombre} ${maneja.municion[i]}/${d.armas[i].cargador}`;
          const alt = Math.max(0, Math.round(maneja.altSuelo()));
          const extra = maneja.perdida ? ' · ¡PÉRDIDA!' : maneja.fueraArea ? ' · VOLVÉ AL ÁREA' : alt >= d.altMax - 3 ? ' · TECHO' : '';
          arma.textContent = `${m(0)} · ${m(1)} · ALT ${alt} M · ${Math.round(Math.abs(maneja.def.tipo === 'avion' ? maneja.vel : Math.hypot(maneja.v3.x, maneja.v3.z)) * 3.6)} KM/H${d.tipo === 'avion' ? ` · GAS ${Math.round(maneja.acelerador * 100)}%` : ''}${extra}`;
        } else arma.textContent = !maneja.torreta ? `${Math.round(Math.abs(maneja.vel) * 3.6)} KM/H`
          : k.tipo === 'auto' ? (maneja.recarga > k.recarga + 0.05 ? `${an} · RECARGANDO…` : `${an} · ${maneja.balas}/${k.cargador}`)
          : (maneja.recarga > 0 ? `${an} · CARGANDO…` : `${an} LISTO`);
        if (maneja.def.ametr) { const ka = maneja.def.ametr; arma.textContent += maneja.municionAmetr <= 0 ? ' · AMETR. RECARGANDO…' : ` · AMETR. ${maneja.municionAmetr}/${ka.cargador}`; }
      }

    },
    quitar() { cont.remove(); },
  };
}

/** [Host] Pone un avión volando en el borde del área más cercano a `cerca`, a 32 m, apuntando al centro. */
function despegarEnBorde(G, v, cerca) {
  const L = G.mapa.limites, cx = (L.min.x + L.max.x) / 2, cz = (L.min.z + L.max.z) / 2;
  const bordes = [[L.min.x + 6, THREE.MathUtils.clamp(cerca.z, L.min.z + 6, L.max.z - 6)], [L.max.x - 6, THREE.MathUtils.clamp(cerca.z, L.min.z + 6, L.max.z - 6)],
    [THREE.MathUtils.clamp(cerca.x, L.min.x + 6, L.max.x - 6), L.min.z + 6], [THREE.MathUtils.clamp(cerca.x, L.min.x + 6, L.max.x - 6), L.max.z - 6]];
  bordes.sort((a, b) => Math.hypot(a[0] - cerca.x, a[1] - cerca.z) - Math.hypot(b[0] - cerca.x, b[1] - cerca.z));
  // [Host] Aire libre: antes aparecía a 26 m sobre el piso del punto y a veces se comía un edificio o un vehículo de la base.
  // Ahora mira el pasillo de vuelo (de 10 m atrás a 90 m adelante, 7 m de ancho) y sale 18 m por encima de lo más alto que haya;
  // entre los 4 bordes prefiere el más cercano, salvo que su pasillo esté mucho más alto que otro.
  const techo = (x, z, yaw) => { let h = 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let s = -10; s <= 90; s += 3) { const px = x + fx * s, pz = z + fz * s; G.colisiones.cerca(px - 3.5, pz - 3.5, px + 3.5, pz + 3.5, (c) => { if (!c.bloqueaPaso || c.limite || c.duenio === v) return; const b = c.box; if (px + 3.5 < b.min.x || px - 3.5 > b.max.x || pz + 3.5 < b.min.z || pz - 3.5 > b.max.z) return; if (b.max.y > h) h = b.max.y; }); }
    return h; };
  let mejor = null;
  for (const [x, z] of bordes) { const yaw = Math.atan2(cx - x, cz - z), h = techo(x, z, yaw), y = Math.max(26, h + 18), pts = Math.hypot(x - cerca.x, z - cerca.z) + (y > v.def.altMax - 6 ? 1000 : 0) + y * 0.5; if (!mejor || pts < mejor.pts) mejor = { x, z, yaw, y, pts }; }
  v.ponerEnAire(new THREE.Vector3(mejor.x, Math.min(v.def.altMax - 6, mejor.y), mejor.z), mejor.yaw);
}

// ---------- [Host] Cohetes y bombas de los aéreos (pool fijo, rayo por paso, sin físicas) ----------
function crearProyectiles(G, explosiones) {
  const geo = new THREE.CylinderGeometry(0.12, 0.12, 1.1, 6).rotateX(Math.PI / 2);
  const geoB = new THREE.CapsuleGeometry(0.28, 0.9, 2, 6).rotateX(Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: PALETA.sombra });
  const pool = Array.from({ length: 20 }, (_, i) => {
    const m = new THREE.Mesh(geo, mat); m.visible = false; m.name = `proyectil_${i}`; G.scene.add(m);
    return { m, vivo: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, k: null, de: null, tirador: null };
  });
  let n = 0;
  const _dir = new THREE.Vector3(), _q2 = new THREE.Vector3();
  function explotar(x, punto, actor) {
    const k = x.k, info = { atacante: x.tirador, arma: k.armaDanio, punto: punto.clone(), zona: 'cuerpo' };
    x.vivo = false; x.m.visible = false;
    if (actor && actor !== x.de) G.danio(actor, k.directo, info);
    // el centro de la explosión, un poco antes de la superficie: si no, la línea de visión arranca adentro de la caja
    const c = punto.clone().addScaledVector(_dir.copy(x.v).normalize(), -0.4); c.y += 0.2;
    explosiones.lanzar(c, k.radio * 0.75);
    danioArea(G, c, k.radio, k.area, info, x.de, actor);
    G.emit('explosion', { punto: punto.clone(), radio: k.radio, atacante: x.tirador });
  }
  return {
    lanzar(de, boca, vel, k, visual = boca) {
      const x = pool[n++ % pool.length];
      Object.assign(x, { vivo: true, t: 0, k, de, tirador: de.conductor, blanco: null, giro: 0 });
      x.p.copy(boca); x.v.copy(vel); x.m.geometry = k.tipo === 'bomba' ? geoB : geo; x.m.visible = true; x.m.position.copy(boca);
      G.efectos?.fogonazo(visual);
      G.emit('disparo', { tirador: de.conductor, origen: boca.clone(), destino: boca.clone().addScaledVector(vel, 1), arma: k.armaDanio, vehiculo: de });
      return x;
    },
    actualizar(dt) {
      for (const x of pool) {
        if (!x.vivo) continue;
        // [Host] integración exacta con gravedad constante (velocidad media del paso): sin el error de Euler que a pocos fps
        // (dt 0,1 s) corría la caída varios metros
        if (x.blanco) { // [Host] misil guiado: gira hacia el blanco con giro limitado (si el blanco es rápido, se puede esquivar)
          if (!x.blanco.vivo || x.blanco.oculto) x.blanco = null;
          else { const vel = x.v.length(), q = centroDe(x.blanco, _q2).sub(x.p).normalize(), d0 = _dir.copy(x.v).normalize(), ang = d0.angleTo(q), max = x.giro * dt;
            if (ang > 1e-4) { d0.lerp(q, Math.min(1, max / ang)).normalize(); x.v.copy(d0).multiplyScalar(vel); } }
        }
        const vy0 = x.v.y; x.t += dt; x.v.y -= 9.8 * x.k.grav * dt; const vyM = (vy0 + x.v.y) / 2;
        _dir.set(x.v.x, vyM, x.v.z); const paso = _dir.length() * dt; _dir.normalize();
        const hit = G.rayo(x.p, _dir, { max: paso + 0.2, ignorar: x.de });
        if (hit) { explotar(x, hit.punto, hit.actor); continue; }
        const y0 = x.p.y; x.p.x += x.v.x * dt; x.p.y += vyM * dt; x.p.z += x.v.z * dt;
        const suelo = G.colisiones.sueloEn(x.p.x, x.p.z, x.p.y + 0.2, 0.3, 0.3);
        if (x.k.artilleria && x.v.y > 0 && x.t < 0.6) { x.m.position.copy(x.p); x.m.lookAt(_dir.add(x.p)); continue; } // [Host] obús/cohete de artillería subiendo: no explota contra el techo del propio lanzador
        if (x.p.y <= suelo && y0 > suelo) { const f = -dt * (suelo - x.p.y) / (y0 - x.p.y); x.p.x += x.v.x * f; x.p.y += vyM * f; x.p.z += x.v.z * f; } // [Host] explota donde cruza el piso, no un paso más allá
        if (x.p.y <= suelo || x.t > 7) { x.p.y = Math.max(x.p.y, suelo); explotar(x, x.p, null); continue; }
        x.m.position.copy(x.p); x.m.lookAt(_dir.add(x.p));
      }
    },
    quitar() { for (const x of pool) G.scene.remove(x.m); geo.dispose(); geoB.dispose(); mat.dispose(); },
  };
}

// ---------- Módulo ----------
export async function iniciar(G, opciones = {}) {
  const vehiculos = [];
  const bajas = [];
  const explosiones = crearExplosiones(G), proyectiles = crearProyectiles(G, explosiones);
  const api = { vehiculos, lista: vehiculos, detener, proyectiles };
  G.vehiculos = api; // shim para bots.js y pruebas (ver NOTAS-GEMINI.md)
  G.mapa?.reiniciarProps?.(); // cercas tumbadas de la partida anterior vuelven a estar paradas
  const desactivado = params.get('vehiculos') === '0' || opciones.cantidad === 0;
  if (!desactivado) {
    const puntos = (G.mapa?.puntosVehiculo ?? []).filter((p) => !p.fueraDeLimite);
    const porEquipo = {};
    const tipos = opciones.tipos ?? ['todoterreno', 'tanque'];
    const elegidos = puntos.map((p) => { const i = (porEquipo[p.equipo] = (porEquipo[p.equipo] ?? -1) + 1); return [p, TIPOS[tipos[i % tipos.length]]]; });
    const P = await Promise.all(elegidos.map(([, def]) => plantilla(G, def)));
    if (G.vehiculos !== api) return { vehiculos, detener() {} }; // se detuvo mientras cargaba
    elegidos.forEach(([p], i) => { const v = new Vehiculo(G, P[i], p, explosiones); G.scene.add(v.objeto); vehiculos.push(v); });
  }
  // [Host] Vehículo propio de la partida (selector): una sola vida. opciones.propio = { tipo, pos: Vector3, yaw }.
  // Aparece al lado del jugador, no reaparece y no vuelve a su "casa". Se marca `usado` al destruirse o al morir el jugador a pie.
  api.propio = null;
  if (opciones.propio && TIPOS[opciones.propio.tipo]) {
    const { tipo, pos, yaw = 0 } = opciones.propio;
    const def = TIPOS[tipo], Pl = await plantilla(G, def);
    if (G.vehiculos !== api) return { vehiculos, detener() {} };
    const v = new Vehiculo(G, Pl, { equipo: 'aliados', pos: pos.clone(), rot: THREE.MathUtils.radToDeg(yaw) }, explosiones);
    v.propio = true; v.tipoId = tipo; v.usado = false; v.sinCasa = true;
    G.scene.add(v.objeto); vehiculos.push(v); api.propio = v;
    if (def.tipo === 'avion') { despegarEnBorde(G, v, pos); if (G.jugador?.vivo) v.subir(G.jugador); } // el avión aparece volando en el borde, con el jugador adentro
  }
  // [Host] El blindado de transporte (APC) propio es punto de reaparición móvil del equipo mientras siga vivo.
  // Envuelve G.puntoReaparicion para los aliados (cada 2 pedidos uno sale al lado del APC). Los modos con punto propio (convoy) no pasan por acá.
  const puntoOriginal = G.puntoReaparicion;
  if (api.propio?.def.reaparicion && puntoOriginal) {
    let turno = 0;
    G.puntoReaparicion = (equipo, ...resto) => {
      const v = api.propio;
      if (equipo === 'aliados' && v.vivo && !v.usado && (turno++ % 2 === 0)) {
        const lugar = v.lugarAlLado(); if (lugar) return lugar;
      }
      return puntoOriginal(equipo, ...resto);
    };
  }
  /** ¿Puede el jugador manejar este vehículo? (investigación; opciones.permitido(tipoId)) */
  const idDe = (v) => v.tipoId ?? Object.keys(TIPOS).find((k) => TIPOS[k] === v.def);
  const permitido = (v) => v.propio || !opciones.permitido || opciones.permitido(idDe(v));
  const ui = crearUI(G);

  function masCercano(j) {
    let mejor = null, dm = 3;
    for (const v of vehiculos) {
      if (!v.vivo || v.conductor) continue;
      if (!permitido(v)) continue;
      if (Math.abs(j.posicion.y - v.posicion.y) > 2.5) continue;
      const d = v.distanciaA(j.posicion); if (d <= dm) { dm = d; mejor = v; }
    }
    return mejor;
  }
  bajas.push(G.alActualizar((dt) => {
    const j = G.jugador;
    let cerca = null;
    if (j?.vivo) {
      if (j.enVehiculo && vehiculos.includes(j.enVehiculo)) { if (G.input.pulso('usar')) j.enVehiculo.bajar(); }
      else if (!j.enVehiculo) { cerca = masCercano(j); if (cerca && G.input.pulso('usar')) { cerca.subir(j); cerca = null; } }
    }
    for (const v of vehiculos) v.actualizar(dt);
    explosiones.actualizar(dt); proyectiles.actualizar(dt);
    G.mapa?.actualizarProps?.(dt);
    const mio = j?.enVehiculo && vehiculos.includes(j.enVehiculo) ? j.enVehiculo : null;
    if (mio) j.posicion.copy(mio.posicion); // el soldado viaja con el vehículo (spawns, distancias)
    ui.actualizar(cerca, mio);
  }));
  // Si el conductor muere por otra vía (daño directo), se baja.
  bajas.push(G.on('muerte', ({ objetivo }) => {
    for (const v of vehiculos) if (v.conductor === objetivo) v.bajar(true);
    const mio = api.propio; // [Host] si el jugador muere (a pie o manejando) se pierde el vehículo propio: reaparece sin vehículo
    if (mio && objetivo === G.jugador && !mio.usado) { mio.usado = true; if (mio.vivo) { mio.vivo = false; mio.objeto.visible = false; mio.quitarCajas(); } }
  }));
  bajas.push(G.on('vehiculo:destruido', ({ vehiculo }) => { if (vehiculo.propio) vehiculo.usado = true; }));
  bajas.push(G.on('partida:fin', () => ui.actualizar(null, null)));

  function detener() {
    bajas.forEach((f) => f()); bajas.length = 0;
    for (const v of vehiculos) v.quitar();
    vehiculos.length = 0;
    explosiones.quitar(); proyectiles.quitar(); ui.quitar();
    if (puntoOriginal && G.puntoReaparicion !== puntoOriginal) G.puntoReaparicion = puntoOriginal;
    document.getElementById('tactil')?.classList.remove('aereo', 'heli', 'avion');
    if (G.vehiculos === api) G.vehiculos = null;
  }
  api.permitido = permitido;
  /** [Host · Sandbox] Genera un vehículo nuevo en `pos` (reaparece ahí si lo destruyen). */
  api.generar = async (tipo, pos, yaw = 0) => {
    const def = TIPOS[tipo]; if (!def) return null;
    const Pl = await plantilla(G, def); if (G.vehiculos !== api) return null;
    const v = new Vehiculo(G, Pl, { equipo: null, pos: pos.clone(), rot: THREE.MathUtils.radToDeg(yaw) }, explosiones);
    v.tipoId = tipo; G.scene.add(v.objeto); vehiculos.push(v);
    if (def.tipo === 'avion') { v.sinCasa = true; despegarEnBorde(G, v, pos); if (G.jugador?.vivo && !G.jugador.enVehiculo) v.subir(G.jugador); }
    return v;
  };
  api.trisPorVehiculo = () => vehiculos.map((v) => ({ id: v.id, nombre: v.nombre, tris: contarTris(v.objeto) }));
  return api;
}
