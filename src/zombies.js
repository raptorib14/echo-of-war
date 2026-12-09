// ======================================================================
//  zombies.js — modo ZOMBIES (oleadas). Independiente de bots.js y vehiculos.js.
//  Exporta iniciar(G, opciones) → { detener() }, igual que los otros módulos.
//  Zombis = los soldados GLB de viernes (skin arena) teñidos de bruma, sin rifle, con andar propio.
// ======================================================================
import * as THREE from 'three';
import { Soldado } from './soldado.js';

const _q = new THREE.Quaternion(), _X = new THREE.Vector3(1, 0, 0), _Z = new THREE.Vector3(0, 0, 1);
const matZombi = new Map();
function materialZombi(color) {
  if (!matZombi.has(color)) matZombi.set(color, new THREE.MeshLambertMaterial({ vertexColors: true, color, emissive: '#2a1612', emissiveIntensity: 0.35 }));
  return matZombi.get(color);
}

export const TIPOS = {
  normal: { nombre: 'ZOMBI', color: '#93a09c', skins: ['arena_h', 'arena_m', 'oliva_h', 'oliva_m'], vida: 1, vel: 1, dano: 10, escala: 1, alcance: 1.15, tamano: 0 },
  corredor: { nombre: 'CORREDOR', color: '#c2b49a', skins: ['arena_m', 'arena_h'], vida: 0.55, vel: 2.3, dano: 7, escala: 0.95, alcance: 1.1, tamano: 0 },
  bruto: { nombre: 'BRUTO', color: '#8d8498', skins: ['negro_h', 'oliva_h'], vida: 3.2, vel: 0.75, dano: 24, escala: 1.28, alcance: 1.45, tamano: 1 },
};

// ---------- Campo de flujo: distancia (en pasos) hasta el jugador, rodeando muros ----------
class Campo {
  constructor(G, celda = 0.5) {
    this.G = G; this.c = celda; const L = G.mapa.limites;
    this.x0 = L.min.x - 2; this.z0 = L.min.z - 2; this.w = Math.ceil((L.max.x - L.min.x + 4) / celda); this.h = Math.ceil((L.max.z - L.min.z + 4) / celda);
    this.bloq = new Uint8Array(this.w * this.h); this.dist = new Uint16Array(this.w * this.h); this.cola = new Int32Array(this.w * this.h);
    this.ultimo = -1; this.inflar = 0.28;
    // [Host · 5x] en grillas grandes el campo llega hasta 240 pasos (≈120 m de camino): más lejos el zombi va derecho hacia el jugador
    this.maxD = this.w * this.h > 60000 ? 240 : 65534;
    for (const c of G.colisiones.cajas) {
      if (!c.bloqueaPaso) continue; const b = c.box; if (b.max.y <= 0.55 || b.min.y >= 1.6) continue;
      const i0 = this.ix(b.min.x - this.inflar), i1 = this.ix(b.max.x + this.inflar), j0 = this.iz(b.min.z - this.inflar), j1 = this.iz(b.max.z + this.inflar);
      for (let j = Math.max(0, j0); j <= Math.min(this.h - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.w - 1, i1); i++) this.bloq[j * this.w + i] = 1;
    }
  }
  ix(x) { return Math.floor((x - this.x0) / this.c); } iz(z) { return Math.floor((z - this.z0) / this.c); }
  cx(i) { return this.x0 + (i + 0.5) * this.c; } cz(j) { return this.z0 + (j + 0.5) * this.c; }
  libreCerca(i, j) { // celda libre más cercana a (i,j)
    i = Math.min(this.w - 1, Math.max(0, i)); j = Math.min(this.h - 1, Math.max(0, j));
    if (!this.bloq[j * this.w + i]) return j * this.w + i;
    for (let r = 1; r < 10; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const ii = i + di, jj = j + dj;
      if (ii >= 0 && jj >= 0 && ii < this.w && jj < this.h && !this.bloq[jj * this.w + ii]) return jj * this.w + ii;
    }
    return -1;
  }
  /** Recalcula si el objetivo cambió de celda. */
  actualizar(x, z) {
    const k = this.libreCerca(this.ix(x), this.iz(z)); if (k < 0 || k === this.ultimo) return false; this.ultimo = k;
    const { dist, cola, bloq, w, h } = this; dist.fill(65535); dist[k] = 0; let ini = 0, fin = 0; cola[fin++] = k;
    while (ini < fin) {
      const cur = cola[ini++], i = cur % w, j = (cur / w) | 0, d = dist[cur] + 1; if (d > this.maxD) break;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
        const n = jj * w + ii; if (bloq[n] || dist[n] <= d) continue;
        if (di && dj && (bloq[j * w + ii] || bloq[jj * w + i])) continue; // sin cortar esquinas
        dist[n] = d; cola[fin++] = n;
      }
    }
    return true;
  }
  /** Dirección (xz unitaria) hacia el mejor vecino desde (x,z). Devuelve false si no hay camino. */
  direccion(x, z, out) {
    const { dist, bloq, w, h } = this; const i = this.ix(x), j = this.iz(z); if (i < 0 || j < 0 || i >= w || j >= h) return false;
    let mejor = dist[j * w + i], bi = -1, bj = -1;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
      const n = jj * w + ii; if (bloq[n] || dist[n] >= mejor) continue;
      if (di && dj && (bloq[j * w + ii] || bloq[jj * w + i])) continue;
      mejor = dist[n]; bi = ii; bj = jj;
    }
    if (bi < 0) return false;
    out.set(this.cx(bi) - x, 0, this.cz(bj) - z).normalize(); return true;
  }
  alcanzable(x, z) { const i = this.ix(x), j = this.iz(z); return i >= 0 && j >= 0 && i < this.w && j < this.h && this.dist[j * this.w + i] < 65535; }
}

// ---------- Poses de brazos: se resuelven apuntando los huesos (el rig de viernes no tiene ejes alineados) ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Quaternion(), _p = new THREE.Quaternion();
function apuntar(hueso, base, hijo, destino, dir) { // gira `hueso` para que (hijo - hueso) mire a `dir` (mundo)
  hueso.quaternion.copy(base); hueso.updateMatrixWorld(true);
  hueso.getWorldPosition(_a); hijo.getWorldPosition(_b); _c.subVectors(_b, _a).normalize();
  _d.setFromUnitVectors(_c, dir); hueso.parent.getWorldQuaternion(_p);
  destino.copy(_p).invert().multiply(_d).multiply(_p).multiply(base); hueso.quaternion.copy(destino); hueso.updateMatrixWorld(true);
}
function calcularPosesBrazos(z) {
  const m = z.modelo, P = {};
  const dirs = { A: [0.1, 0.05, 1], B: [0.06, 0.75, 1], C: [0.1, -0.25, 1], S: [0.1, 0.3, 1] };
  z.objeto.updateMatrixWorld(true);
  for (const lado of ['L', 'R']) {
    const up = m.getObjectByName(`upperarm_${lado}`), fo = m.getObjectByName(`forearm_${lado}`), ha = m.getObjectByName(`hand_${lado}`);
    const bu = up.quaternion.clone(), bf = fo.quaternion.clone(); const sg = lado === 'L' ? 1 : -1;
    for (const [k, v] of Object.entries(dirs)) {
      const dir = new THREE.Vector3(v[0] * sg, v[1], v[2]).normalize();
      const qu = new THREE.Quaternion(), qf = new THREE.Quaternion();
      up.quaternion.copy(bu); fo.quaternion.copy(bf);
      apuntar(up, bu, fo, qu, dir); apuntar(fo, bf, ha, qf, dir);
      P[`${k}${lado}`] = [qu, qf];
    }
    up.quaternion.copy(bu); fo.quaternion.copy(bf);
  }
  return P;
}

// ---------- Andar zombi (procedural, sobre los huesos del soldado) ----------
function animarZombi(z, dt, mov) {
  z.objeto.rotation.y = z.yaw;
  if (!z.vivo) { Soldado.prototype.animar.call(z, dt, 0); return; }
  const h = z.huesos, b = z.base, e = z.extra, q = _q, X = _X;
  const ritmo = z.tipoZ === 'corredor' ? 1.5 : (z.tipoZ === 'bruto' ? 0.7 : 1);
  z._fase += dt * (1.6 + mov * 1.5) * ritmo;
  const f = z._fase, s = Math.sin(f);
  const amp = Math.min(0.55, 0.12 + mov * 0.13);
  // piernas: arrastra la izquierda
  h.thighL.quaternion.copy(b.thighL).multiply(q.setFromAxisAngle(X, s * amp * 0.6));
  h.thighR.quaternion.copy(b.thighR).multiply(q.setFromAxisAngle(X, -s * amp * 1.05));
  h.shinL.quaternion.copy(b.shinL).multiply(q.setFromAxisAngle(X, -Math.max(0, -s) * amp * 0.9));
  h.shinR.quaternion.copy(b.shinR).multiply(q.setFromAxisAngle(X, -Math.max(0, s) * amp * 1.5));
  h.hips.position.y = z.baseHipsY - 0.03 + Math.abs(Math.cos(f)) * 0.03;
  // torso encorvado + balanceo
  const lean = (z.tipoZ === 'corredor' ? 0.55 : 0.32) + Math.sin(f * 0.5) * 0.05;
  h.spine.quaternion.copy(b.spine).multiply(q.setFromAxisAngle(X, lean * 0.6));
  h.chest.quaternion.copy(b.chest).multiply(q.setFromAxisAngle(X, lean * 0.5)).multiply(_q2.setFromAxisAngle(_Z, Math.sin(f) * 0.07));
  if (e.head) e.head.quaternion.copy(e.baseHead).multiply(q.setFromAxisAngle(_Z, 0.28 + Math.sin(f * 0.7) * 0.12)).multiply(_q2.setFromAxisAngle(X, 0.15));
  // brazos estirados al frente, balanceándose; al atacar, zarpazo hacia arriba y abajo
  const P = z.poses, u = z.ataque > 0 ? Math.sin((1 - z.ataque / 0.45) * Math.PI) : 0, bal = 0.5 + 0.5 * Math.sin(f * 1.1);
  for (const lado of ['L', 'R']) {
    const fase = lado === 'L' ? bal : 1 - bal, [uA, fA] = P[`A${lado}`], [uC, fC] = P[`C${lado}`], [uB, fB] = P[`B${lado}`];
    const hu = h[`upper${lado}`], hf = e[`fore${lado}`];
    hu.quaternion.copy(uA).slerp(uC, fase * 0.55).slerp(uB, u);
    hf.quaternion.copy(fA).slerp(fC, fase * 0.55).slerp(fB, u);
  }
}
const _q2 = new THREE.Quaternion();

export async function iniciar(G, opciones = {}) {
  const J = G.jugador;
  const MAX_VIVOS = opciones.maxVivos ?? (G.calidad === 'baja' ? 9 : (G.calidad === 'media' ? 14 : 20));
  const P = {
    modo: 'zombies', oleada: 0, restantes: 0, bajasTotal: 0, cabezas: 0, enDescanso: true, terminada: false,
    bajas: new Map([[J.id, { bajas: 0, muertes: 0, nombre: J.nombre, equipo: 'aliados' }]]), puntos: { aliados: 0, enemigos: 0 },
    superadas: 0, record: 0, reaparecerEn: () => 0,
  };
  try { P.record = +localStorage.getItem('eow_zombies_mejor') || 0; } catch { /* nada */ }
  const SB = !!opciones.sandbox; // [Sandbox] sin oleadas ni fin: solo zombis a pedido (api.generar)
  if (!SB) G.partida = P;
  const campo = new Campo(G); campo.actualizar(J.posicion.x, J.posicion.z);
  const zombis = [], libres = []; const bajas = [];
  let pendientes = 0, aSpawnear = [], timerSpawn = 0, descanso = 2.5, tFin = 0, tCampo = 0, tGrunido = 2;
  const v = new THREE.Vector3(), d = new THREE.Vector3(), w = new THREE.Vector3();

  // Puntos de aparición: bordes y calles; se filtran por distancia y por alcanzabilidad.
  const candidatos = [...G.mapa.spawns.aliados, ...G.mapa.spawns.enemigos, ...(G.mapa.zombies?.puntos ?? [])]; // cada mapa trae sus puntos (bordes, calles, pasos)

  async function crearZombi(tipo) {
    const t = TIPOS[tipo]; let z = libres.find((q) => q.tipoZ === tipo);
    if (z) { libres.splice(libres.indexOf(z), 1); return z; }
    const skin = t.skins[(Math.random() * t.skins.length) | 0];
    z = await Soldado.crear(G, { equipo: 'zombies', skin, nombre: 'ZOMBI' });
    z.esZombi = true; z.tipo = 'zombi'; z.tipoZ = tipo; z.tamano = t.tamano; z.radio = 0.33 * t.escala; z.altura = 1.75 * t.escala;
    z.modelo.traverse((o) => { if (o.isMesh) { o.frustumCulled = true; if (o.name === 'rifle') o.visible = false; if (o.isSkinnedMesh) o.material = materialZombi(t.color); } });
    z.modelo.getObjectByName('rifle') && (z.modelo.getObjectByName('rifle').visible = false);
    const h = (n) => z.modelo.getObjectByName(n);
    z.extra = { head: h('head'), foreL: h('forearm_L'), foreR: h('forearm_R') };
    z.poses = calcularPosesBrazos(z);
    z.extra.baseHead = z.extra.head.quaternion.clone(); z.extra.baseForeL = z.extra.foreL.quaternion.clone(); z.extra.baseForeR = z.extra.foreR.quaternion.clone();
    z.objeto.scale.setScalar(t.escala);
    z.animar = (dt, mov) => animarZombi(z, dt, mov);
    z.recibirDanio = () => { z.aturdido = 0.18; };
    z.ia = { dirx: 0, dirz: 0, atasco: 0, ult: new THREE.Vector3(), tAtasco: 0, rodeo: 0, rodeoDir: 1 };
    G.scene.add(z.objeto); return z;
  }

  function puntoLejano() {
    const lejos = candidatos.filter((p) => p.distanceTo(J.posicion) > 24 && campo.alcanzable(p.x, p.z));
    const lista = lejos.length ? lejos : candidatos;
    return lista[(Math.random() * lista.length) | 0].clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3));
  }

  async function aparecer(tipo) {
    const t = TIPOS[tipo], n = P.oleada;
    const z = await crearZombi(tipo);
    if (P.terminada || (!SB && G.partida !== P)) return;
    z.vidaMax = Math.round((46 + 7 * n) * t.vida); z.vel = Math.min(4.3, (1.35 + 0.075 * n) * t.vel * (0.9 + Math.random() * 0.25));
    z.danio = t.dano; z.alcance = t.alcance; z.ataque = 0; z.espera = 0; z.aturdido = 0; z.retiro = 0; z.sinReaparicion = true; z.nombre = t.nombre;
    G.registrarActor(z); z.revivir(puntoLejano(), 0); z.vida = z.vidaMax; z.modelo.visible = true; z.objeto.visible = true;
    z._fase = Math.random() * 6; z.ia.ult.copy(z.posicion); z.ia.atasco = 0;
    zombis.push(z);
  }

  function iniciarOleada() {
    P.oleada++; P.enDescanso = false; const n = P.oleada;
    const total = Math.round(5 + 3.2 * n + 0.25 * n * n);
    const pCorr = n >= 3 ? Math.min(0.4, 0.08 * (n - 2)) : 0, pBruto = n >= 5 ? Math.min(0.22, 0.05 * (n - 4)) : 0;
    aSpawnear = Array.from({ length: total }, () => { const r = Math.random(); return r < pBruto ? 'bruto' : (r < pBruto + pCorr ? 'corredor' : 'normal'); });
    if (n % 5 === 0) aSpawnear.push('bruto', 'bruto');
    pendientes = aSpawnear.length; P.restantes = pendientes;
    J.vida = Math.min(J.vidaMax, J.vida + 25); J.arma.reserva = Math.max(J.arma.reserva, 150); J.arma.balas = J.arma.def.cargador;
    G.hud.mensaje(`OLEADA ${n}`, 2.6); G.emit('zombi:oleada', { oleada: n, total });
  }

  bajas.push(G.on('muerte', ({ objetivo, atacante, zona }) => {
    if (objetivo === J) { tFin = 2.4; P.bajas.get(J.id).muertes++; return; }
    if (!objetivo.esZombi) return;
    P.restantes = Math.max(0, P.restantes - 1); P.bajasTotal++; P.puntos.aliados++;
    if (atacante === J) { P.bajas.get(J.id).bajas++; if (zona === 'cabeza') P.cabezas++; }
    objetivo.tMuerto = 3.2; G.quitarActor(objetivo); // ya no recibe disparos; se hunde y se recicla
    const i = zombis.indexOf(objetivo); if (i >= 0) zombis.splice(i, 1); caidos.push(objetivo);
  }));
  const caidos = [];

  function terminar() {
    if (P.terminada) return; P.terminada = true; P.superadas = Math.max(0, P.oleada - 1);
    if (P.superadas > P.record) { P.record = P.superadas; try { localStorage.setItem('eow_zombies_mejor', String(P.record)); } catch { /* nada */ } }
    G.estado = 'fin'; G.input?.soltarBloqueo();
    G.emit('partida:fin', { ganador: 'zombies', puntos: { ...P.puntos }, oleadas: P.superadas, oleadaActual: P.oleada, bajas: P.bajasTotal, cabezas: P.cabezas, record: P.record });
  }
  P.terminar = terminar;

  function pasoZombi(z, dt) {
    const ia = z.ia; z.aturdido -= dt; z.espera -= dt;
    d.subVectors(J.posicion, z.posicion); d.y = 0; const V = J.enVehiculo?.vivo ? J.enVehiculo : null; // [Host] si maneja, los zombis atacan al vehículo
    const enAlto = V?.def?.aereo && V.posicion.y - z.posicion.y > 2.5; // [Host] a un aéreo en vuelo no lo alcanzan: lo siguen por abajo
    const dist = V ? V.distanciaA(z.posicion) + 0.3 + (enAlto ? 50 : 0) : d.length();
    // objetivo de movimiento
    let mx = 0, mz = 0, mover = false;
    if (J.vivo) {
      if (dist > z.alcance * 0.85) {
        if (dist < 3 || !campo.direccion(z.posicion.x, z.posicion.z, w)) w.copy(d).normalize();
        mx = w.x; mz = w.z; mover = true;
        if (ia.rodeo > 0) { ia.rodeo -= dt; mx = -w.z * ia.rodeoDir; mz = w.x * ia.rodeoDir; }
      }
      // mirar al jugador (suave)
      let dy = Math.atan2(d.x, d.z) - z.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); z.yaw += dy * Math.min(1, dt * 6);
    }
    const vel = z.vel * (z.aturdido > 0 ? 0.35 : 1) * (z.ataque > 0 ? 0.2 : 1);
    z.velocidad.x += (mx * vel - z.velocidad.x) * Math.min(1, dt * 7); z.velocidad.z += (mz * vel - z.velocidad.z) * Math.min(1, dt * 7);
    z.posicion.x += z.velocidad.x * dt; z.posicion.z += z.velocidad.z * dt;
    // separación entre zombis
    for (const o of zombis) {
      if (o === z || !o.vivo) continue; const dx = z.posicion.x - o.posicion.x, dz = z.posicion.z - o.posicion.z, r = z.radio + o.radio, d2 = dx * dx + dz * dz;
      if (d2 < r * r && d2 > 1e-6) { const k = (r - Math.sqrt(d2)) * 0.5 / Math.sqrt(d2); z.posicion.x += dx * k; z.posicion.z += dz * k; }
    }
    G.colisiones.resolverCilindro(z.posicion, z.radio, z.altura);
    z.posicion.y = G.colisiones.sueloEn(z.posicion.x, z.posicion.z, z.posicion.y);
    // atasco: si quiere moverse y no avanza, rodea un rato
    ia.tAtasco += dt;
    if (ia.tAtasco > 0.6) { if (mover && ia.ult.distanceTo(z.posicion) < 0.12) { ia.rodeo = 0.8; ia.rodeoDir = Math.random() < 0.5 ? -1 : 1; } ia.ult.copy(z.posicion); ia.tAtasco = 0; }
    // ataque cuerpo a cuerpo (zarpazo con anticipación)
    if (z.ataque > 0) {
      z.ataque -= dt;
      if (z.ataque <= 0 && J.vivo && (!J.oculto || V)) {
        d.subVectors(J.posicion, z.posicion); d.y = 0;
        if (V) { if (!enAlto && V.distanciaA(z.posicion) < z.alcance + 0.35) { G.emit('zombi:ataque', { zombi: z }); G.danio(V, z.danio, { atacante: z, arma: 'garras', punto: V.posicion, zona: 'cuerpo' }); } }
        else if (d.length() < z.alcance + 0.35 && Math.abs(J.posicion.y - z.posicion.y) < 1.7) { G.emit('zombi:ataque', { zombi: z }); G.danio(J, z.danio, { atacante: z, arma: 'garras', punto: J.posicion, zona: 'cuerpo' }); }
      }
    } else if (J.vivo && (!J.oculto || V) && dist < z.alcance && z.espera <= 0 && (V || Math.abs(J.posicion.y - z.posicion.y) < 1.7)) { z.ataque = 0.45; z.espera = 1.0 + Math.random() * 0.3; }
    z.animar(dt, Math.hypot(z.velocidad.x, z.velocidad.z));
    return dist;
  }

  const baja = G.alActualizar((dt) => {
    if (P.terminada) return;
    // jugador muerto → fin tras un instante
    if (!J.vivo && !SB) { tFin -= dt; if (tFin <= 0) terminar(); }
    // campo de flujo hacia el jugador (máx. 3 veces por segundo)
    tCampo -= dt; if (tCampo <= 0 && J.vivo) { tCampo = 0.33; campo.actualizar(J.posicion.x, J.posicion.z); }
    // oleadas
    if (SB) { /* sin oleadas */ } else if (P.enDescanso) {
      descanso -= dt;
      if (descanso > 0) { if (Math.ceil(descanso) !== P._cd) { P._cd = Math.ceil(descanso); if (P.oleada > 0) G.hud.mensaje(`OLEADA ${P.oleada + 1} EN ${P._cd}`, 1.1); } }
      else iniciarOleada();
    } else {
      timerSpawn -= dt;
      if (aSpawnear.length && timerSpawn <= 0 && zombis.length < MAX_VIVOS) { timerSpawn = Math.max(0.35, 1.3 - P.oleada * 0.08); aparecer(aSpawnear.pop()); }
      if (!aSpawnear.length && P.restantes <= 0 && zombis.length === 0) { P.enDescanso = true; descanso = 6; P._cd = 0; P.superadas = P.oleada; G.hud.mensaje(`OLEADA ${P.oleada} SUPERADA`, 2.6); }
    }
    // zombis vivos
    let masCerca = Infinity;
    for (const z of zombis) { if (z.vivo) masCerca = Math.min(masCerca, pasoZombi(z, dt)); }
    tGrunido -= dt;
    if (tGrunido <= 0 && zombis.length) { tGrunido = 0.9 + Math.random() * 1.6; const z = zombis[(Math.random() * zombis.length) | 0]; if (z.vivo) G.emit('zombi:gruñido', { zombi: z }); }
    // cuerpos: caen, se hunden y se reciclan
    for (let i = caidos.length - 1; i >= 0; i--) {
      const z = caidos[i]; z.animar(dt, 0); z.tMuerto -= dt;
      if (z.tMuerto < 1) z.modelo.position.y = -(1 - z.tMuerto) * 0.9;
      if (z.tMuerto <= 0) { caidos.splice(i, 1); z.objeto.visible = false; libres.push(z); }
    }
    // el jugador muerto sigue animándose en jugador.js
  });

  const api = {
    zombis, campo, partida: P,
    generar: (tipo = 'normal') => aparecer(TIPOS[tipo] ? tipo : 'normal'),
    detener() {
      baja(); bajas.forEach((f) => f());
      for (const z of [...zombis, ...caidos, ...libres]) { G.scene.remove(z.objeto); G.quitarActor(z); }
      zombis.length = caidos.length = libres.length = 0; if (G.zombies === api) G.zombies = null;
    },
  };
  G.zombies = api;
  return api;
}
