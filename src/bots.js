// ======================================================================
//  bots.js — bots de Team Deathmatch de ECHO OF WAR (Gemini).
//  Contrato: CONTRATO.md §1, §4, §5, §7. Exporta iniciar(G, opciones) → { detener() }.
//
//  · Dos equipos: aliados (oliva_h / oliva_m) y enemigos (negro_h/m y arena_h/m), Soldado.crear + Arma.
//  · Navegación: grilla de 0,5 m construida con las cajas del mapa + A* + recorte de camino
//    (string pulling). Los vehículos estacionados se marcan como obstáculos dinámicos.
//  · Percepción: línea de visión con G.rayo (ignorando la caja del vehículo objetivo), cono de
//    visión, oído (evento 'disparo') y reacción al daño (evento 'danio').
//  · Combate: tiempo de reacción, ráfagas, puntería con error que mejora mientras ve al objetivo,
//    desplazamiento lateral, retirada a cobertura con poca vida o recargando.
//  · Vehículos: les disparan si los maneja el otro equipo, esquivan los que vienen hacia ellos y
//    no los usan (ver NOTAS-GEMINI.md).
//  · El puntaje y el fin de partida los lleva partida.js con los eventos 'muerte' que emite G.danio.
// ======================================================================
import * as THREE from 'three';
import { Soldado } from './soldado.js';
import { Arma, CARABINA } from './arma.js';

export const DIFICULTAD = {
  facil: { reaccion: [0.75, 1.15], error: 0.085, mejora: 0.35, danio: 7, vista: 55, cono: 0.5 },
  normal: { reaccion: [0.42, 0.75], error: 0.058, mejora: 0.55, danio: 9, vista: 70, cono: 0.62 },
  dificil: { reaccion: [0.25, 0.45], error: 0.04, mejora: 0.8, danio: 11, vista: 80, cono: 0.75 },
};
const VEL_PATRULLA = 4.2, VEL_COMBATE = 3.2, VEL_CORRER = 5.6;
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const num = (k) => (params.has(k) && Number.isFinite(+params.get(k)) ? Math.max(0, Math.min(12, +params.get(k) | 0)) : undefined);

const _o = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();
const angulo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const azar = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- Navegación
export class Nav {
  constructor(G, celda = 0.5, inflado = 0.3) {
    const L = G.mapa.limites; this.G = G; this.c = celda; this.x0 = L.min.x; this.z0 = L.min.z;
    this.nx = Math.ceil((L.max.x - L.min.x) / celda); this.nz = Math.ceil((L.max.z - L.min.z) / celda);
    const N = this.nx * this.nz; this.fijo = new Uint8Array(N); this.dyn = new Uint8Array(N);
    for (const caja of G.colisiones.cajas) {
      if (!caja.bloqueaPaso || caja.duenio?.esVehiculo) continue;
      const b = caja.box; if (b.isEmpty() || b.max.y <= 0.6 || b.min.y >= 1.7) continue; // escalón o techo: no tapa
      this.marcar(this.fijo, b.min.x - inflado, b.min.z - inflado, b.max.x + inflado, b.max.z + inflado);
    }
    for (let i = 0; i < this.nx; i++) { this.fijo[i] = this.fijo[i + (this.nz - 1) * this.nx] = 1; }
    for (let k = 0; k < this.nz; k++) { this.fijo[k * this.nx] = this.fijo[k * this.nx + this.nx - 1] = 1; }
    this.g = new Float32Array(N); this.padre = new Int32Array(N); this.visita = new Uint32Array(N); this.cerrado = new Uint32Array(N); this.gen = 0;
    this.heap = new Int32Array(N); this.f = new Float32Array(N);
    this.libres = []; for (let i = 0; i < N; i++) if (!this.fijo[i]) this.libres.push(i);
    // [Host · 5x] Regiones conexas de la grilla fija (inundación 4-vecinos, una vez): si el destino cae en un bolsillo
    // (adentro de una casa con la puerta tapada por el inflado, arriba de algo), se busca la celda más cercana de la región del bot
    // en vez de recorrer toda la grilla para nada.
    this.region = new Int32Array(N).fill(-1); { const cola = new Int32Array(N); let r = 0;
      for (let s0 = 0; s0 < N; s0++) { if (this.fijo[s0] || this.region[s0] >= 0) continue; let a = 0, z = 0; cola[z++] = s0; this.region[s0] = r;
        while (a < z) { const c = cola[a++], i = c % this.nx, k = (c / this.nx) | 0;
          if (i > 0 && !this.fijo[c - 1] && this.region[c - 1] < 0) { this.region[c - 1] = r; cola[z++] = c - 1; }
          if (i < this.nx - 1 && !this.fijo[c + 1] && this.region[c + 1] < 0) { this.region[c + 1] = r; cola[z++] = c + 1; }
          if (k > 0 && !this.fijo[c - this.nx] && this.region[c - this.nx] < 0) { this.region[c - this.nx] = r; cola[z++] = c - this.nx; }
          if (k < this.nz - 1 && !this.fijo[c + this.nx] && this.region[c + this.nx] < 0) { this.region[c + this.nx] = r; cola[z++] = c + this.nx; } }
        r++; } }
    // [Host · 5x] tope de A* proporcional a la grilla (antes 9000 fijo con 34.560 celdas; pueblo 5x: 172.800 → 43.200)
    this.maxExp = Math.max(9000, N); this.fallos = 0; this.caminos = 0;
    // heurística algo inflada en grillas grandes (A* ponderado): expande mucho menos en caminos de 300 m; el recorte posterior endereza el camino
    this.pesoH = N > 50000 ? 1.5 : 1;
  }
  marcar(arr, x0, z0, x1, z1, v = 1) {
    const c = this.c;
    const i0 = Math.max(0, Math.ceil((x0 - this.x0) / c - 0.5)), i1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / c - 0.5));
    const k0 = Math.max(0, Math.ceil((z0 - this.z0) / c - 0.5)), k1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / c - 0.5));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) arr[k * this.nx + i] = v;
  }
  /** Vehículos quietos = obstáculos (se recalcula cada ~1 s). */
  actualizarDinamicos(vehiculos) {
    this.dyn.fill(0);
    for (const v of vehiculos ?? []) {
      if (!v.vivo || v.enAire) continue; // [Host] un aéreo en vuelo no tapa el camino
      for (const e of v.cajas ?? []) { const b = e.box; if (!b.isEmpty()) this.marcar(this.dyn, b.min.x - 0.3, b.min.z - 0.3, b.max.x + 0.3, b.max.z + 0.3); }
    }
  }
  celda(x, z) { const i = Math.floor((x - this.x0) / this.c), k = Math.floor((z - this.z0) / this.c); if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) return -1; return k * this.nx + i; }
  centro(id, out = new THREE.Vector3()) { return out.set(this.x0 + ((id % this.nx) + 0.5) * this.c, 0, this.z0 + (Math.floor(id / this.nx) + 0.5) * this.c); }
  bloqueada(id) { return id < 0 || this.fijo[id] === 1 || this.dyn[id] === 1; }
  libre(x, z) { return !this.bloqueada(this.celda(x, z)); }
  /** Celda libre más cercana (búsqueda en anillos). */
  libreCerca(x, z, radio = 10, reg = -1) {
    const id = this.celda(THREE.MathUtils.clamp(x, this.x0 + 0.3, this.x0 + this.nx * this.c - 0.3), THREE.MathUtils.clamp(z, this.z0 + 0.3, this.z0 + this.nz * this.c - 0.3));
    if (id >= 0 && !this.bloqueada(id) && (reg < 0 || this.region[id] === reg)) return id;
    if (id < 0) return -1;
    const ci = id % this.nx, ck = Math.floor(id / this.nx);
    for (let r = 1; r <= radio / this.c; r++) {
      let mejor = -1, md = Infinity;
      for (let dk = -r; dk <= r; dk++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dk)) !== r) continue;
        const i = ci + di, k = ck + dk; if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) continue;
        const n = k * this.nx + i; if (this.bloqueada(n) || (reg >= 0 && this.region[n] !== reg)) continue;
        const d = di * di + dk * dk; if (d < md) { md = d; mejor = n; }
      }
      if (mejor >= 0) return mejor;
    }
    return -1;
  }
  /** ¿Segmento a→b caminable? (muestreo cada 1/3 de celda) */
  linea(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / (this.c / 3)));
    for (let s = 0; s <= n; s++) { const t = s / n; if (!this.libre(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
    return true;
  }
  /** A* 8-vecinos sin cortar esquinas. Devuelve Vector3[] ya recortado, o null. */
  camino(desde, hasta, maxExp = this.maxExp) {
    const a = this.libreCerca(desde.x, desde.z, 3); if (a < 0) return null;
    let b = this.libreCerca(hasta.x, hasta.z, 8);
    if (b >= 0 && this.region[b] !== this.region[a]) b = this.libreCerca(hasta.x, hasta.z, 12, this.region[a]); // destino en otra región: lo más cerca posible
    if (b < 0) return null;
    if (a === b) return [this.centro(b)];
    const gen = ++this.gen, nx = this.nx, bi = b % nx, bk = Math.floor(b / nx), pesoH = this.pesoH ?? 1;
    const h = (id) => { const dx = Math.abs((id % nx) - bi), dz = Math.abs(Math.floor(id / nx) - bk); return ((dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz)) * pesoH; };
    const heap = this.heap, f = this.f, g = this.g; let n = 0;
    const push = (id) => { let i = n++; heap[i] = id; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[id]) break; heap[i] = heap[p]; i = p; } heap[i] = id; };
    const pop = () => { const top = heap[0], last = heap[--n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && f[heap[c + 1]] < f[heap[c]]) c++; if (f[heap[c]] >= f[last]) break; heap[i] = heap[c]; i = c; } heap[i] = last; return top; };
    g[a] = 0; f[a] = h(a); this.visita[a] = gen; this.padre[a] = -1; push(a);
    let exp = 0, encontrado = false;
    while (n > 0 && exp++ < maxExp) {
      const cur = pop(); if (this.cerrado[cur] === gen) continue; this.cerrado[cur] = gen;
      if (cur === b) { encontrado = true; break; }
      const ci = cur % nx, ck = Math.floor(cur / nx);
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
        if (!di && !dk) continue; const i = ci + di, k = ck + dk;
        if (i < 0 || k < 0 || i >= nx || k >= this.nz) continue;
        const nb = k * nx + i; if (this.bloqueada(nb) || this.cerrado[nb] === gen) continue;
        if (di && dk && (this.bloqueada(ck * nx + i) || this.bloqueada(k * nx + ci))) continue;
        const ng = g[cur] + (di && dk ? Math.SQRT2 : 1);
        if (this.visita[nb] !== gen || ng < g[nb]) { this.visita[nb] = gen; g[nb] = ng; f[nb] = ng + h(nb); this.padre[nb] = cur; push(nb); }
      }
    }
    this.caminos++; this.ultExp = exp; if (!encontrado) { this.fallos++; return null; }
    const ids = []; for (let c = b; c !== -1; c = this.padre[c]) ids.push(c); ids.reverse();
    // Recorte: desde cada ancla, saltar al punto más lejano en línea recta caminable.
    const pts = ids.map((id) => this.centro(id)); const out = [];
    let ancla = new THREE.Vector3(desde.x, 0, desde.z), i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1; while (j > i + 1 && !this.linea(ancla.x, ancla.z, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]); ancla = pts[j]; i = j;
    }
    if (!out.length) out.push(pts[pts.length - 1]);
    return out;
  }
  /** Celda libre al azar dentro de una franja x/z. */
  alAzar(xmin, xmax, zmin, zmax) {
    // [Host · 5x] por defecto: el centro del mapa (chico: ±40 × ±34 como antes; 5x: hasta ±70 en x, 75 % en z)
    if (xmin === undefined) { const L = this.G.mapa.limites, hx = Math.min(70, Math.max(40, (L.max.x - L.min.x) * 0.37)), hz = Math.max(34, (L.max.z - L.min.z) * 0.375); xmin = -hx; xmax = hx; zmin = -hz; zmax = hz; }
    for (let t = 0; t < 40; t++) {
      const id = this.libres[(Math.random() * this.libres.length) | 0]; const p = this.centro(id);
      if (p.x >= xmin && p.x <= xmax && p.z >= zmin && p.z <= zmax && !this.dyn[id]) return p;
    }
    return this.centro(this.libres[(Math.random() * this.libres.length) | 0]);
  }
}

// ---------------------------------------------------------------- Módulo
export async function iniciar(G, opciones = {}) {
  const enemigos = num('enemigos') ?? opciones.enemigos ?? 5;
  const aliados = num('aliados') ?? opciones.aliados ?? 0;
  const dif = DIFICULTAD[params.get('dificultad') ?? opciones.dificultad] ?? DIFICULTAD.normal;
  const bots = [], bajas = [];
  const nav = new Nav(G);
  let activo = true;
  const api = { bots, nav, dificultad: dif, detener };
  G.bots = api; // shim para pruebas y depuración (ver NOTAS-GEMINI.md)

  const SKINS = { aliados: ['oliva_h', 'oliva_m'], enemigos: ['negro_h', 'arena_m', 'arena_h', 'negro_m'] };
  const crear = async (equipo, i) => {
    const lista = SKINS[equipo]; const skin = lista[i % lista.length];
    const b = await Soldado.crear(G, { equipo, skin, nombre: `${equipo === 'enemigos' ? 'HOSTIL' : 'ALIADO'}-${i + 1}` });
    b.arma = new Arma(G, { ...CARABINA, danio: dif.danio, cadencia: 0.16, reserva: Infinity });
    b.ia = nuevaIA();
    b.esBot = true;
    if (!activo) return;
    G.scene.add(b.objeto); G.registrarActor(b);
    const p = opciones.punto?.(equipo, b) ?? G.puntoReaparicion(equipo); // [Host] los modos eligen dónde aparecer
    b.colocar(p, equipo === 'enemigos' ? -Math.PI / 2 : Math.PI / 2);
    bots.push(b);
    return b;
  };
  /** [Host] Para Sandbox: suma un bot en caliente. */
  api.agregar = async (equipo) => { const i = bots.filter((x) => x.equipo === equipo).length; return crear(equipo, i); };
  // Secuencial: puntoReaparicion reparte mejor si los anteriores ya están registrados.
  for (let i = 0; i < enemigos; i++) await crear('enemigos', i);
  for (let i = 0; i < aliados; i++) await crear('aliados', i);

  function nuevaIA() {
    return {
      pensar: Math.random() * 0.3, estado: 'patrulla', objetivo: null, vista: false, reaccion: 0, punteria: 0,
      ultimaVista: null, tUltimaVista: -99, alerta: null, tAlerta: -99,
      camino: null, iCamino: 0, destino: null, tCamino: 0, rodeo: 0, rodeoDir: 1,
      ultimaPos: new THREE.Vector3(), atasco: 0, quiereMover: false,
      lado: Math.random() < 0.5 ? -1 : 1, tLado: 0, rafaga: 0, pausaRafaga: 0, cobertura: null, tCobertura: 0,
    };
  }

  // ---------- percepción ----------
  const vehiculosDe = () => G.vehiculos?.lista ?? [];
  function puntoObjetivo(o, out) { return o.esVehiculo ? o.centro(out) : out.copy(o.posicion).setY(o.posicion.y + 1.3); }
  function veA(b, o) {
    b.ojos(_o); puntoObjetivo(o, _t);
    _d.subVectors(_t, _o); const dist = _d.length(); if (dist < 1e-3) return true; _d.divideScalar(dist);
    return !G.rayo(_o, _d.clone(), { max: dist - (o.esVehiculo ? 0 : 0.3), soloMapa: true, ignorar: o.esVehiculo ? o : null });
  }
  function candidatos(b) {
    const out = [];
    for (const a of G.actores) if (a.vivo && !a.oculto && a.equipo && a.equipo !== b.equipo) out.push(a);
    for (const v of vehiculosDe()) if (v.vivo && v.conductor && v.equipo && v.equipo !== b.equipo) out.push(v);
    return out;
  }
  function percibir(b) {
    const ia = b.ia; const fwd = b.adelante; const lista = [];
    for (const o of candidatos(b)) {
      const d = o.posicion.distanceTo(b.posicion); if (d > dif.vista) continue;
      _d.subVectors(o.posicion, b.posicion).setY(0).normalize();
      const enCono = _d.dot(fwd) > Math.cos(Math.PI * dif.cono) || d < 10 || (G.tiempo - ia.tAlerta < 3);
      if (enCono) lista.push([d * (o.esVehiculo ? 1.3 : 1) * (o === ia.objetivo ? 0.7 : 1), o]);
    }
    lista.sort((x, y) => x[0] - y[0]);
    let visto = null;
    for (let k = 0; k < Math.min(3, lista.length); k++) if (veA(b, lista[k][1])) { visto = lista[k][1]; break; }
    const antes = ia.vista;
    if (visto && visto !== ia.objetivo) { ia.punteria = 0; ia.reaccion = azar(...dif.reaccion); }
    else if (visto && !antes) ia.reaccion = Math.max(ia.reaccion, azar(...dif.reaccion) * 0.6);
    ia.objetivo = visto ?? (ia.objetivo?.vivo && G.tiempo - ia.tUltimaVista < 6 ? ia.objetivo : null);
    ia.vista = !!visto;
    if (visto) { ia.ultimaVista = (ia.ultimaVista ?? new THREE.Vector3()).copy(visto.posicion); ia.tUltimaVista = G.tiempo; }
  }

  // ---------- caminos ----------
  let presupuesto = 0; // A* por frame
  function irA(b, destino, forzar = false) {
    const ia = b.ia;
    if (!forzar && ia.destino && ia.destino.distanceTo(destino) < 1.5 && ia.camino && G.tiempo - ia.tCamino < 4) return true;
    if (presupuesto <= 0) return false;
    presupuesto--;
    const c = nav.camino(b.posicion, destino);
    ia.camino = c; ia.iCamino = 0; ia.destino = destino.clone(); ia.tCamino = G.tiempo;
    return !!c;
  }
  function seguirCamino(b, out) {
    const ia = b.ia; if (!ia.camino) return false;
    while (ia.iCamino < ia.camino.length) {
      const w = ia.camino[ia.iCamino];
      const dx = w.x - b.posicion.x, dz = w.z - b.posicion.z, d = Math.hypot(dx, dz);
      if (d < (ia.iCamino === ia.camino.length - 1 ? 0.8 : 0.55)) { ia.iCamino++; continue; }
      out.set(dx / d, 0, dz / d); return true;
    }
    ia.camino = null; return false;
  }
  function buscarCobertura(b, amenaza) {
    const ia = b.ia; let mejor = null, md = Infinity;
    const ojos = puntoObjetivo(amenaza, new THREE.Vector3());
    const candid = [];
    for (let r = 3; r <= 13; r += 2.5) for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + r; const x = b.posicion.x + Math.cos(a) * r, z = b.posicion.z + Math.sin(a) * r;
      if (!nav.libre(x, z)) continue;
      const dAm = Math.hypot(x - amenaza.posicion.x, z - amenaza.posicion.z); if (dAm < 8) continue;
      candid.push([r + (dAm < b.posicion.distanceTo(amenaza.posicion) ? 4 : 0), x, z]);
    }
    candid.sort((p, q) => p[0] - q[0]);
    for (const [s, x, z] of candid.slice(0, 18)) {
      _v.set(x, b.posicion.y + 1.2, z);
      if (!G.hayVision(ojos, _v)) { if (s < md) { md = s; mejor = new THREE.Vector3(x, 0, z); } break; }
    }
    ia.cobertura = mejor; ia.tCobertura = G.tiempo;
    return mejor;
  }
  function esquivarVehiculos(b, mov) {
    for (const v of vehiculosDe()) {
      if (!v.vivo || v.enAire || Math.abs(v.vel) < 2.5) continue;
      const l = v.local(b.posicion); const haciaMi = Math.sign(v.vel) * l.z;
      if (haciaMi > 0 && haciaMi < 14 && Math.abs(l.x) < v.def.hx + 1.6) {
        const lado = l.x >= 0 ? 1 : -1; const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
        mov.x += c * lado * 2.2; mov.z += -s * lado * 2.2; return true;
      }
    }
    return false;
  }

  // ---------- eventos ----------
  bajas.push(G.on('disparo', ({ tirador, origen }) => {
    if (!tirador?.equipo || !origen) return;
    for (const b of bots) {
      if (!b.vivo || b.equipo === tirador.equipo || b.ia.vista) continue;
      if (b.posicion.distanceTo(origen) < 45) { b.ia.alerta = origen.clone(); b.ia.tAlerta = G.tiempo; }
    }
  }));
  bajas.push(G.on('danio', ({ objetivo, atacante }) => {
    if (!objetivo?.ia || !bots.includes(objetivo) || !atacante?.posicion || atacante.equipo === objetivo.equipo) return;
    const ia = objetivo.ia; ia.alerta = atacante.posicion.clone(); ia.tAlerta = G.tiempo; if (ia.pensar < 30) ia.pensar = Math.min(ia.pensar, 0.05);
  }));
  bajas.push(G.on('reaparicion', ({ actor }) => {
    if (!bots.includes(actor)) return;
    const pensar = actor.ia.pensar; actor.ia = nuevaIA(); if (pensar > 30) actor.ia.pensar = pensar;
    actor.arma.reiniciar();
  }));

  // ---------- bucle ----------
  let tDyn = 0, turno = 0;
  bajas.push(G.alActualizar((dt) => {
    presupuesto = 2;
    if ((tDyn -= dt) <= 0) { tDyn = 1; nav.actualizarDinamicos(vehiculosDe()); }
    const n = bots.length; if (!n) return;
    turno = (turno + 1) % n;
    for (let idx = 0; idx < n; idx++) {
      const b = bots[(idx + turno) % n];
      actualizarBot(b, dt);
    }
  }));

  const mov = new THREE.Vector3(), dir = new THREE.Vector3();
  function actualizarBot(b, dt) {
    b.arma.actualizar(dt);
    const ia = b.ia;
    if (!b.vivo) { b.animar(dt, 0); return; }
    ia.pensar -= dt;
    if (ia.pensar > 30) { b.velocidad.set(0, 0, 0); b.animar(dt, 0); return; } // congelado (pruebas)
    if (ia.pensar <= 0) {
      ia.pensar = azar(0.22, 0.36);
      percibir(b);
      // Atasco: si casi no se movió queriendo moverse, rodear un rato y recalcular el camino.
      if (ia.quiereMover && ia.ultimaPos.distanceTo(b.posicion) < 0.18) {
        ia.atasco++;
        if (ia.atasco >= 2) { ia.rodeo = azar(0.6, 1.2); ia.rodeoDir = Math.random() < 0.5 ? -1 : 1; ia.camino = null; ia.atasco = 0; }
      } else ia.atasco = 0;
      ia.ultimaPos.copy(b.posicion);
      decidir(b);
    }
    // ---- movimiento ----
    mov.set(0, 0, 0); ia.quiereMover = false; let vel = VEL_PATRULLA;
    const obj = ia.objetivo;
    const enCombate = ia.estado === 'combate' && obj && ia.vista;
    if (ia.rodeo > 0) {
      ia.rodeo -= dt;
      dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      mov.set(-dir.z * ia.rodeoDir, 0, dir.x * ia.rodeoDir).addScaledVector(dir, -0.3); ia.quiereMover = true;
    } else if (enCombate) {
      vel = VEL_COMBATE;
      _d.subVectors(obj.posicion, b.posicion).setY(0); const dist = _d.length(); _d.normalize();
      if ((ia.tLado -= dt) <= 0) { ia.tLado = azar(1.1, 2.6); if (Math.random() < 0.6) ia.lado *= -1; }
      mov.set(-_d.z * ia.lado, 0, _d.x * ia.lado).multiplyScalar(0.8);
      if (dist > 24) mov.addScaledVector(_d, 0.9); else if (dist < 9) mov.addScaledVector(_d, -0.7);
      if (!nav.libre(b.posicion.x + mov.x * 1.2, b.posicion.z + mov.z * 1.2)) { ia.lado *= -1; mov.set(-_d.z * ia.lado, 0, _d.x * ia.lado).multiplyScalar(0.8); }
      if (!nav.libre(b.posicion.x + mov.x * 1.2, b.posicion.z + mov.z * 1.2)) mov.set(0, 0, 0);
      ia.quiereMover = mov.lengthSq() > 0.01;
    } else if (seguirCamino(b, dir)) {
      mov.copy(dir); ia.quiereMover = true;
      if (ia.estado === 'cobertura') vel = VEL_CORRER;
    }
    if (esquivarVehiculos(b, mov)) { vel = VEL_CORRER; ia.quiereMover = true; }
    const m = mov.length(); if (m > 1) mov.divideScalar(m);
    b.velocidad.x += (mov.x * vel - b.velocidad.x) * Math.min(1, dt * 8);
    b.velocidad.z += (mov.z * vel - b.velocidad.z) * Math.min(1, dt * 8);
    b.posicion.x += b.velocidad.x * dt; b.posicion.z += b.velocidad.z * dt;
    G.colisiones.resolverCilindro(b.posicion, b.radio, b.altura);
    b.posicion.y = G.colisiones.sueloEn(b.posicion.x, b.posicion.z, b.posicion.y);
    const rap = Math.hypot(b.velocidad.x, b.velocidad.z);
    // ---- mirar y disparar ----
    let yawObj = b.yaw;
    if (obj && (ia.vista || G.tiempo - ia.tUltimaVista < 1.5)) {
      puntoObjetivo(obj, _t); b.ojos(_o);
      yawObj = Math.atan2(_t.x - _o.x, _t.z - _o.z);
      b.pitch = Math.atan2(_t.y - _o.y, Math.hypot(_t.x - _o.x, _t.z - _o.z));
    } else {
      if (ia.alerta && G.tiempo - ia.tAlerta < 2.5) yawObj = Math.atan2(ia.alerta.x - b.posicion.x, ia.alerta.z - b.posicion.z);
      else if (rap > 0.6) yawObj = Math.atan2(b.velocidad.x, b.velocidad.z);
      b.pitch *= 0.9;
    }
    const dy = angulo(yawObj - b.yaw);
    b.yaw = angulo(b.yaw + THREE.MathUtils.clamp(dy, -6.5 * dt, 6.5 * dt));
    if (obj && ia.vista) {
      ia.reaccion -= dt; ia.punteria = Math.min(1, ia.punteria + dif.mejora * dt);
      if (ia.reaccion <= 0 && Math.abs(angulo(yawObj - b.yaw)) < 0.2) disparar(b, obj, dt, rap);
    }
    b.animar(dt, rap);
  }

  function disparar(b, obj, dt, rap) {
    const ia = b.ia;
    if (ia.rafaga <= 0) {
      if ((ia.pausaRafaga -= dt) > 0) return;
      ia.rafaga = 3 + ((Math.random() * 4) | 0); ia.pausaRafaga = azar(0.25, 0.6);
    }
    if (!b.arma.lista) return;
    b.ojos(_o); puntoObjetivo(obj, _t);
    if (!obj.esVehiculo) _t.y += azar(-0.25, 0.35);
    const dist = _o.distanceTo(_t);
    const velObj = obj.velocidad ? Math.hypot(obj.velocidad.x, obj.velocidad.z) : Math.abs(obj.vel ?? 0);
    const err = dif.error * (1 - 0.6 * ia.punteria) + rap * 0.006 + velObj * 0.004;
    // Error angular → desvío en metros en el plano del objetivo.
    _v.set(azar(-1, 1), azar(-0.6, 0.6), azar(-1, 1)).multiplyScalar(err * dist);
    const d = _t.add(_v).sub(_o).normalize();
    b.arma.disparar(b, _o, d, 0);
    ia.rafaga--;
  }

  function decidir(b) {
    const ia = b.ia, obj = ia.objetivo;
    const recargando = b.arma.recargando > 0;
    // 1) Poca vida o recargando con el enemigo cerca → cobertura.
    if (obj && ia.vista && (b.vida < 35 || recargando || (obj.esVehiculo && obj.def?.blindaje < 0.3 && obj.posicion.distanceTo(b.posicion) < 30))) {
      if (ia.estado !== 'cobertura' || !ia.cobertura || G.tiempo - ia.tCobertura > 4) {
        const c = buscarCobertura(b, obj);
        if (c && irA(b, c, true)) { ia.estado = 'cobertura'; return; }
      } else if (ia.estado === 'cobertura') { irA(b, ia.cobertura); return; }
    }
    if (ia.estado === 'cobertura' && ia.cobertura) {
      const llego = b.posicion.distanceTo(ia.cobertura) < 1.2;
      if (!llego || G.tiempo - ia.tCobertura < 2.5 || recargando) { if (!llego) irA(b, ia.cobertura); return; }
      ia.cobertura = null;
    }
    if (b.arma.balas < 8 && !ia.vista) b.arma.recargar();
    // 2) Ve al objetivo → combate (si está lejos, acercarse por el camino).
    if (obj && ia.vista) {
      ia.estado = 'combate';
      if (obj.posicion.distanceTo(b.posicion) > 30) { ia.estado = 'acercarse'; irA(b, obj.posicion); }
      return;
    }
    // 3) Lo vio hace poco o escuchó algo → ir a ver.
    const pista = ia.ultimaVista && G.tiempo - ia.tUltimaVista < 8 ? ia.ultimaVista : (ia.alerta && G.tiempo - ia.tAlerta < 8 ? ia.alerta : null);
    if (pista) {
      ia.estado = 'buscar';
      if (b.posicion.distanceTo(pista) < 2) { ia.ultimaVista = null; ia.alerta = null; } else irA(b, pista);
      return;
    }
    // 4) Patrulla: ir hacia la zona de algún enemigo (con ruido) o a un punto del pueblo.
    ia.estado = 'patrulla';
    if (!ia.camino || !ia.destino || b.posicion.distanceTo(ia.destino) < 2) {
      let meta;
      const rivales = candidatos(b);
      const delModo = opciones.meta?.(b); // [Host] objetivo del modo (convoy, terminal…)
      if (delModo && Math.random() < 0.8) meta = delModo.clone().add(_v.set(azar(-4, 4), 0, azar(-4, 4)));
      else if (rivales.length && Math.random() < 0.55) {
        const r = rivales[(Math.random() * rivales.length) | 0];
        meta = r.posicion.clone().add(_v.set(azar(-9, 9), 0, azar(-9, 9)));
      } else meta = nav.alAzar();
      meta.x = THREE.MathUtils.clamp(meta.x, -52, 52); meta.z = THREE.MathUtils.clamp(meta.z, -38, 38);
      irA(b, meta, true);
    }
  }

  function detener() {
    activo = false;
    bajas.forEach((f) => f()); bajas.length = 0;
    for (const b of bots) { G.scene.remove(b.objeto); G.quitarActor(b); }
    bots.length = 0;
    if (G.bots === api) G.bots = null;
  }
  return api;
}
