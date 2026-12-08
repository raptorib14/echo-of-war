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
import { geometriaFusionada, materialVertice, PALETA } from './core.js';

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
    torretaVel: 1.6, elevMin: -0.12, elevMax: 0.32,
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
    torretaVel: 3.4, elevMin: -0.18, elevMax: 0.5, explosion: 4.2,
    arma: 'AUTOCAÑÓN', desc: 'Ruedas, blindaje medio y autocañón doble de tiro rápido.',
  },
  tanque_pesado: {
    url: BASE + 'tanque_pesado.glb', nombre: 'TANQUE PESADO', tipo: 'orugas',
    vida: 1300, blindaje: 0.06,
    velMax: 5.2, velAtras: 2.8, acel: 3, freno: 9, roce: 4, giroTanque: 0.72,
    hx: 2.1, hz: 3.55, alto: 2.9, paso: 0.6, trepa: 1.55, tramos: 3,
    camDist: 12, camAlto: 3.9, torreta: true,
    canon: { recarga: 4.5, directo: 430, area: 150, radio: 6.5, alcance: 280 },
    torretaVel: 1.0, elevMin: -0.1, elevMax: 0.28, explosion: 6,
    arma: 'CAÑÓN PESADO', desc: 'Lentísimo y casi indestructible. Cañón enorme de recarga lenta.',
  },
};
// `trepa` = alto máximo de utilería baja que el vehículo pasa por encima (ver BAJOS en mapa.js). Por encima de eso es sólido.
//   TODOTERRENO 1,0 m · CAMIÓN 1,15 m · TANQUE 1,3 m · TANQUE PESADO 1,55 m. Las cercas de madera las tumban los cuatro.
const REAPARICION = 15, ABANDONO = 60, TILT_MAX = 0.5;
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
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
  if (plantillas.has(def.url)) return plantillas.get(def.url);
  const pr = (async () => {
    const { escena } = await G.cargarGLB(def.url);
    escena.updateMatrixWorld(true);
    const raiz = escena.children.length === 1 && !escena.children[0].isMesh ? escena.children[0] : escena;
    const P = { def };
    P.cuerpo = fusionarSin(raiz, [def.ruedas && 'ruedas', def.torreta && 'torreta'].filter(Boolean));
    if (def.ruedas) {
      const grupo = raiz.getObjectByName('ruedas');
      P.ruedas = grupo.children.map((r) => {
        const g = geometriaFusionada(r); g.computeBoundingBox();
        const { p } = relativo(raiz, r);
        return { nombre: r.name, g, p, radio: (g.boundingBox.max.y - g.boundingBox.min.y) / 2, delantera: p.z > 0 };
      });
    }
    if (def.torreta) {
      const tor = raiz.getObjectByName('torreta'), can = tor.getObjectByName('canon');
      P.torreta = { g: fusionarSin(tor, ['canon']), ...relativo(raiz, tor) };
      const gc = geometriaFusionada(can); gc.computeBoundingBox();
      P.canon = { g: gc, p: can.position.clone(), q: can.quaternion.clone(), boca: new THREE.Vector3(0, (gc.boundingBox.min.y + gc.boundingBox.max.y) / 2, gc.boundingBox.max.z) };
    }
    return P;
  })();
  plantillas.set(def.url, pr);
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
    this.muestras = this.ruedas ? this.ruedas.map((r) => ({ lx: r.lx, lz: r.lz, h: 0 }))
      : [-1, 1].flatMap((lado) => [-0.85, -0.425, 0, 0.425, 0.85].map((k) => ({ lx: lado * def.hx * 0.78, lz: k * def.hz, h: 0 })));
    if (P.torreta) {
      this.torreta = new THREE.Group(); this.torreta.name = 'torreta'; this.torreta.position.copy(P.torreta.p); this.torreta.quaternion.copy(P.torreta.q);
      this.torreta.add(malla(P.torreta.g, 'torreta_malla'));
      this.canon = new THREE.Group(); this.canon.name = 'canon'; this.canon.position.copy(P.canon.p); this.canon.quaternion.copy(P.canon.q);
      this.canonBase = P.canon.p.clone();
      this.canon.add(malla(P.canon.g, 'canon_malla'));
      this.boca = new THREE.Object3D(); this.boca.name = 'boca'; this.boca.position.copy(P.canon.boca); this.canon.add(this.boca);
      this.torreta.add(this.canon); this.chasis.add(this.torreta);
      this.yawTorreta = 0; this.elev = 0; this.balas = def.canon.cargador ?? 1;
    }
    if (G.Q.sombraEstatica) this.objeto.add(manchaVehiculo(def.hx, def.hz));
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
    const pesado = info.arma === 'CAÑÓN' || info.arma === 'EXPLOSIÓN' || info.arma === 'ATROPELLO';
    const real = pesado ? cantidad : cantidad * (info.arma === 'AUTOCAÑÓN' ? Math.min(1, this.def.blindaje * 3) : this.def.blindaje); // las balas casi no le hacen al blindado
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
    G.emit('vehiculo:destruido', { vehiculo: this, atacante: a });
  }
  reaparecer() {
    this.vida = this.vidaMax; this.vivo = true; this.objeto.visible = true; this.equipo = null; this.abandono = 0;
    if (this.torreta) { this.yawTorreta = 0; this.elev = 0; this.balas = this.def.canon.cargador ?? 1; this.torreta.rotation.y = 0; this.canon.rotation.x = 0; }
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
  /** Baja al conductor al costado libre más cercano. */
  bajar(forzado = false) {
    const G = this.G, j = this.conductor; if (!j) return;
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
      if (this.propio) return; // [Host] el vehículo propio no vuelve en esta partida
      this.reaparecerEn -= dt;
      if (this.reaparecerEn <= 0) { if (this.casaLibre()) this.reaparecer(); else this.reaparecerEn = 2; }
      return;
    }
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
      const hit = G.rayo(G.camera.position, _a, { max: d.canon.alcance, ignorar: this });
      const T = hit ? hit.punto : _b.copy(_a).multiplyScalar(d.canon.alcance).add(G.camera.position);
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
  }
  disparar() {
    const G = this.G, k = this.def.canon, c = this.conductor;
    if (k.tipo === 'auto') return this.dispararAuto();
    this.recarga = k.recarga; this.retroceso = 1; if (c === G.jugador) this.sacudida = 0.45;
    this.objeto.updateMatrixWorld(true);
    const boca = this.boca.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(this.canon.getWorldQuaternion(_q)).normalize();
    const hit = G.rayo(boca, dir, { max: k.alcance, ignorar: this });
    const fin = hit ? hit.punto.clone() : dir.clone().multiplyScalar(k.alcance).add(boca);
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
    const q = this.canon.getWorldQuaternion(_q);
    boca.add(_a.set(this._cano ? 0.1 : -0.1, 0, 0).applyQuaternion(q));
    const dir = new THREE.Vector3((Math.random() - 0.5) * 2 * k.disp, (Math.random() - 0.5) * 2 * k.disp, 1).applyQuaternion(q).normalize();
    const hit = G.rayo(boca, dir, { max: k.alcance, ignorar: this });
    const fin = hit ? hit.punto.clone() : dir.clone().multiplyScalar(k.alcance).add(boca);
    G.efectos?.fogonazo(boca); G.efectos?.trazadora(boca, fin);
    G.emit('disparo', { tirador: c, origen: boca.clone(), destino: fin.clone(), arma: 'AUTOCAÑÓN', vehiculo: this });
    if (!hit) return null;
    const info = { atacante: c, arma: 'AUTOCAÑÓN', punto: fin.clone(), zona: hit.zona ?? 'cuerpo' };
    let golpeado = null;
    if (hit.actor && hit.actor !== this) {
      golpeado = hit.actor;
      G.danio(golpeado, golpeado.esVehiculo ? k.directoVeh : k.directo, info);
      if (c === G.jugador && golpeado.equipo && golpeado.equipo !== c.equipo) G.emit('jugador:acierto', { zona: info.zona, actor: golpeado });
    }
    G.efectos?.impacto(fin, hit.caja?.material ?? 'roca', 3);
    danioArea(G, fin.clone().addScaledVector(dir, -0.3), k.radio, k.area, info, this, golpeado);
    return hit;
  }

  // ---- cámara de persecución (la usa jugador.js vía actualizarCamara y el bucle propio) ----
  actualizarCamara(_dt, _camera, _input, _cam) { this._camara(0); }
  _camara(dt) {
    const G = this.G, d = this.def, j = G.jugador, cam = j.camara, I = G.input;
    cam.pitch = THREE.MathUtils.clamp(cam.pitch, -0.55, 0.42);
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
  let ultimo = '';
  return {
    actualizar(cerca, maneja) {
      const txt = maneja ? '' : (cerca ? `${tecla} · SUBIR AL ${cerca.nombre}` : '');
      if (txt !== ultimo) { aviso.textContent = txt; aviso.style.display = txt ? 'block' : 'none'; ultimo = txt; }
      panel.style.display = maneja ? 'flex' : 'none';
      if (maneja) {
        nombre.textContent = `${maneja.nombre} · ${tecla} BAJAR`;
        const f = Math.max(0, maneja.vida / maneja.vidaMax);
        relleno.style.transform = `scaleX(${f})`; relleno.style.background = f < 0.35 ? 'var(--oxido,#C06143)' : 'var(--oliva-claro,#C0B792)';
        const k = maneja.def.canon, an = maneja.def.arma ?? 'CAÑÓN';
        arma.textContent = !maneja.torreta ? `${Math.round(Math.abs(maneja.vel) * 3.6)} KM/H`
          : k.tipo === 'auto' ? (maneja.recarga > k.recarga + 0.05 ? `${an} · RECARGANDO…` : `${an} · ${maneja.balas}/${k.cargador}`)
          : (maneja.recarga > 0 ? `${an} · CARGANDO…` : `${an} LISTO`);
      }
    },
    quitar() { cont.remove(); },
  };
}

// ---------- Módulo ----------
export async function iniciar(G, opciones = {}) {
  const vehiculos = [];
  const bajas = [];
  const explosiones = crearExplosiones(G);
  const api = { vehiculos, lista: vehiculos, detener };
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
    explosiones.actualizar(dt);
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
    explosiones.quitar(); ui.quitar();
    if (G.vehiculos === api) G.vehiculos = null;
  }
  api.permitido = permitido;
  /** [Host · Sandbox] Genera un vehículo nuevo en `pos` (reaparece ahí si lo destruyen). */
  api.generar = async (tipo, pos, yaw = 0) => {
    const def = TIPOS[tipo]; if (!def) return null;
    const Pl = await plantilla(G, def); if (G.vehiculos !== api) return null;
    const v = new Vehiculo(G, Pl, { equipo: null, pos: pos.clone(), rot: THREE.MathUtils.radToDeg(yaw) }, explosiones);
    v.tipoId = tipo; G.scene.add(v.objeto); vehiculos.push(v); return v;
  };
  api.trisPorVehiculo = () => vehiculos.map((v) => ({ id: v.id, nombre: v.nombre, tris: contarTris(v.objeto) }));
  return api;
}
