// ECHO OF WAR · núcleo compartido (window.G). Ver CONTRATO.md antes de tocar.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PALETA = {
  arena: '#DBCBA7', oliva: '#ABA77E', olivaClaro: '#C0B792', olivaOscuro: '#626450',
  adobe: '#CDA672', adobeOscuro: '#B0875B', sombra: '#6C5D54', texto: '#3A2A1E', bruma: '#D5867E',
};

export const EQUIPOS = {
  aliados: { nombre: 'ALIADOS', color: PALETA.oliva },
  enemigos: { nombre: 'ENEMIGOS', color: PALETA.bruma },
};

// ---------- Bus de eventos ----------
class Eventos {
  constructor() { this.m = new Map(); }
  on(ev, fn) { if (!this.m.has(ev)) this.m.set(ev, new Set()); this.m.get(ev).add(fn); return () => this.off(ev, fn); }
  off(ev, fn) { this.m.get(ev)?.delete(fn); }
  emit(ev, datos) {
    const s = this.m.get(ev); if (!s) return;
    for (const fn of [...s]) { try { fn(datos); } catch (e) { console.error(`[G] error en oyente de "${ev}"`, e); } }
  }
}

// ---------- Materiales: un solo material con color por vértice ----------
// Los GLB de viernes usan muchos materiales de color plano (sin texturas). Los
// horneamos a color por vértice y fusionamos: 1 draw call por modelo en vez de ~70.
const matCache = new Map();
// FrontSide para sólidos (la mitad de trabajo de rasterizado); DoubleSide solo para hojas, telas y cercos.
export function materialVertice({ dobleCara = false } = {}) {
  const k = dobleCara ? 'ds' : 'fs';
  if (!matCache.has(k)) {
    // Lambert: mismo look mate low-poly que el PBR rough 0.85 de los GLB, mucho más barato en celulares.
    matCache.set(k, new THREE.MeshLambertMaterial({ vertexColors: true, side: dobleCara ? THREE.DoubleSide : THREE.FrontSide }));
  }
  return matCache.get(k);
}

function geomConColor(mesh, matriz, marcarCamo = false) {
  let g = mesh.geometry.clone();
  const keep = ['position', 'normal', 'skinIndex', 'skinWeight'];
  for (const n of Object.keys(g.attributes)) if (!keep.includes(n)) g.deleteAttribute(n);
  if (!g.index) {
    const n = g.attributes.position.count; const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (matriz) g.applyMatrix4(matriz);
  const c = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.color ?? new THREE.Color(1, 1, 1);
  const n = g.attributes.position.count; const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (marcarCamo) { // [Host · pase] qué vértices son uniforme (camisa, pantalón, casco, chaleco, mochila): ahí va el camo
    const nom = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? '';
    g.setAttribute('camo', new THREE.BufferAttribute(new Float32Array(n).fill(/_(camisa|pantalon|casco|chaleco|mochila)(_|$)/.test(nom) ? 1 : 0), 1));
  }
  return g;
}

/** Geometría fusionada (posición, normal, color) de todo lo que cuelga de `nodo`, en el espacio local de `nodo`. */
export function geometriaFusionada(nodo) {
  nodo.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(nodo.matrixWorld).invert();
  const partes = [];
  nodo.traverse((o) => {
    if (o.isMesh) partes.push(geomConColor(o, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
  });
  const g = mergeGeometries(partes, false);
  partes.forEach((p) => p.dispose());
  return g;
}

/** Fusiona en el lugar los SkinnedMesh de un personaje (comparten esqueleto) en uno solo. */
function fusionarPersonaje(raiz) {
  const skinned = []; raiz.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  if (skinned.length < 2) { skinned.forEach((s) => { s.geometry = geomConColor(s, undefined, true); s.material = materialVertice(); }); return; }
  const base = skinned[0];
  const g = mergeGeometries(skinned.map((s) => geomConColor(s, undefined, true)), false);
  const nuevo = new THREE.SkinnedMesh(g, materialVertice());
  nuevo.name = 'cuerpo_fusionado';
  nuevo.position.copy(base.position); nuevo.quaternion.copy(base.quaternion); nuevo.scale.copy(base.scale);
  base.parent.add(nuevo);
  nuevo.bind(base.skeleton, base.bindMatrix);
  skinned.forEach((s) => s.parent.remove(s));
}

// ---------- Colisiones (AABB) y rayos ----------
const _v = new THREE.Vector3();
class Colisiones {
  // [Host · mapas 5x] Grilla espacial (celdas de 8 m) para lo FIJO del mapa (~1.550 cajas en el pueblo 5x): cada consulta
  // mira solo las celdas que toca. Lo que se mueve (vehículos, camión del convoy, terminales) va en "dinamicas" y se recorre entero.
  // "cajas" sigue teniendo TODO (lo usan Nav, zombis y las pruebas).
  constructor() { this.cajas = []; this.bajos = []; this.S = 8; this.grid = new Map(); this.gridB = new Map(); this.dinamicas = []; this.q = 0; }
  _k(i, k) { return (i + 4096) * 8192 + (k + 4096); }
  _cel(box, fn) {
    const S = this.S, i0 = Math.floor(box.min.x / S), i1 = Math.floor(box.max.x / S), k0 = Math.floor(box.min.z / S), k1 = Math.floor(box.max.z / S);
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) fn(this._k(i, k));
  }
  /** box: THREE.Box3 en mundo. opts: { duenio, bloqueaBalas=true, bloqueaPaso=true, material:'adobe'|'madera'|'metal'|'roca', estatica } */
  agregar(box, opts = {}) {
    const c = { box, duenio: opts.duenio ?? null, bloqueaBalas: opts.bloqueaBalas ?? true, bloqueaPaso: opts.bloqueaPaso ?? true, material: opts.material ?? 'adobe', limite: !!opts.limite, estatica: !!opts.estatica && !box.isEmpty(), _q: 0 };
    this.cajas.push(c);
    if (c.estatica) this._cel(box, (key) => { let l = this.grid.get(key); if (!l) this.grid.set(key, (l = [])); l.push(c); });
    else this.dinamicas.push(c);
    return c;
  }
  /** Caja fija del mapa (no se mueve en x/z): va a la grilla. */
  agregarFijo(box, opts = {}) { return this.agregar(box, { ...opts, estatica: true }); }
  quitar(c) {
    const i = this.cajas.indexOf(c); if (i >= 0) this.cajas.splice(i, 1);
    if (c.estatica) this._cel(c.box, (key) => { const l = this.grid.get(key); const j = l ? l.indexOf(c) : -1; if (j >= 0) l.splice(j, 1); });
    else { const j = this.dinamicas.indexOf(c); if (j >= 0) this.dinamicas.splice(j, 1); }
  }
  /** Llama fn(c) una vez por cada caja que puede tocar el rectángulo [x0,x1]x[z0,z1] (grilla + dinámicas). */
  cerca(x0, z0, x1, z1, fn) {
    const q = ++this.q, S = this.S, i0 = Math.floor(x0 / S), i1 = Math.floor(x1 / S), k0 = Math.floor(z0 / S), k1 = Math.floor(z1 / S);
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const l = this.grid.get(this._k(i, k)); if (!l) continue;
      for (let n = 0; n < l.length; n++) { const c = l[n]; if (c._q === q) continue; c._q = q; fn(c); }
    }
    const d = this.dinamicas; for (let n = 0; n < d.length; n++) fn(d[n]);
  }
  /** Rayo contra las cajas (DDA por la grilla; corta apenas la celda siguiente empieza más lejos que el mejor impacto). */
  rayo(o, d, max, filtro) {
    const S = this.S, q = ++this.q; let mejor = max, caja = null;
    const prueba = (c) => { if (c._q === q) return; c._q = q; if (filtro && !filtro(c)) return; const t = rayoCaja(o, d, c.box, mejor); if (t < mejor) { mejor = t; caja = c; } };
    let cx = Math.floor(o.x / S), cz = Math.floor(o.z / S);
    const ax = Math.abs(d.x), az = Math.abs(d.z), sx = d.x > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1;
    const tdx = ax > 1e-9 ? S / ax : Infinity, tdz = az > 1e-9 ? S / az : Infinity;
    let tmx = ax > 1e-9 ? (d.x > 0 ? (cx + 1) * S - o.x : o.x - cx * S) / ax : Infinity;
    let tmz = az > 1e-9 ? (d.z > 0 ? (cz + 1) * S - o.z : o.z - cz * S) / az : Infinity;
    for (let it = 0; it < 4000; it++) {
      const l = this.grid.get(this._k(cx, cz)); if (l) for (let n = 0; n < l.length; n++) prueba(l[n]);
      const tn = Math.min(tmx, tmz); if (tn > mejor) break;
      if (tmx < tmz) { cx += sx; tmx += tdx; } else { cz += sz; tmz += tdz; }
    }
    for (const c of this.dinamicas) prueba(c);
    return { t: mejor, caja };
  }
  /** [Host] Utilería baja que los vehículos terrestres pueden pasar por encima (rocas, cajas, sacos…). La infantería
   *  NO la usa: sus cajas siguen siendo las de "cajas". Cada una: { tipo:'caja'|'domo', box (mundo), h (alto), cx, cz, rx, rz, margen }. */
  agregarBajo(box, tipo) {
    const h = box.max.y, rx = (box.max.x - box.min.x) / 2, rz = (box.max.z - box.min.z) / 2;
    const e = { tipo, box, h, cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2, rx, rz, margen: 0.5 + h * 0.9, _q: 0 };
    this.bajos.push(e);
    const m = e.margen, S = this.S;
    for (let i = Math.floor((box.min.x - m) / S); i <= Math.floor((box.max.x + m) / S); i++) for (let k = Math.floor((box.min.z - m) / S); k <= Math.floor((box.max.z + m) / S); k++) {
      const key = this._k(i, k); let l = this.gridB.get(key); if (!l) this.gridB.set(key, (l = [])); l.push(e);
    }
    return e;
  }
  limpiarBajos() { this.bajos.length = 0; this.gridB.clear(); }
  /** Altura (suave) de la utilería baja en (x,z) para un vehículo que trepa hasta `trepa`. Lo más alto no cuenta: es sólido. */
  bajoEn(x, z, trepa) {
    let h = 0;
    const l = this.gridB.get(this._k(Math.floor(x / this.S), Math.floor(z / this.S))); if (!l) return 0;
    for (const e of l) {
      if (e.h > trepa + 0.01) continue;
      let f;
      if (e.tipo === 'domo') {
        const dx = (x - e.cx) / e.rx, dz = (z - e.cz) / e.rz, r = Math.hypot(dx, dz); if (r >= 1) continue;
        f = Math.min(1, (1 - r) / 0.6);
      } else {
        const dx = Math.max(e.box.min.x - x, 0, x - e.box.max.x), dz = Math.max(e.box.min.z - z, 0, z - e.box.max.z), d = Math.hypot(dx, dz); if (d >= e.margen) continue;
        f = 1 - d / e.margen;
      }
      f = f * f * (3 - 2 * f); // smoothstep: sube y baja sin escalón
      if (e.h * f > h) h = e.h * f;
    }
    return h;
  }
  /** Altura del piso bajo (x,z) para algo parado en y: la caja más alta cuyo techo esté a <= `paso` de y.
   *  `trepa` > 0 (vehículos): las cajas marcadas `pasable` con alto <= trepa no cuentan (las cubre bajoEn). */
  sueloEn(x, z, y, paso = 0.55, radio = 0.2, trepa = 0) {
    let h = 0;
    this.cerca(x - radio, z - radio, x + radio, z + radio, (c) => {
      if (!c.bloqueaPaso) return; if (trepa > 0 && c.pasable !== undefined && c.pasable <= trepa + 0.01) return; const b = c.box;
      if (x + radio < b.min.x || x - radio > b.max.x || z + radio < b.min.z || z - radio > b.max.z) return;
      if (b.max.y <= y + paso && b.max.y > h) h = b.max.y;
    });
    return h;
  }
  /** Empuja un cilindro (pos = pies, radio, alto) fuera de las cajas. Modifica pos. Devuelve true si chocó. */
  resolverCilindro(pos, radio, alto, paso = 0.55, ignorar = null, trepa = 0) {
    let choco = false;
    for (let it = 0; it < 3; it++) {
      let algo = false; const lista = []; 
      this.cerca(pos.x - radio - 0.1, pos.z - radio - 0.1, pos.x + radio + 0.1, pos.z + radio + 0.1, (c) => { lista.push(c); });
      for (const c of lista) {
        if (!c.bloqueaPaso || (ignorar && c.duenio === ignorar)) continue; const b = c.box;
        if (trepa > 0 && c.pasable !== undefined && c.pasable <= trepa + 0.01) continue; // utilería baja: el vehículo la pasa por encima
        if (b.max.y <= pos.y + paso || b.min.y >= pos.y + alto) continue;
        const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
        const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
        let dx = pos.x - cx, dz = pos.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= radio * radio) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2); const emp = radio - d; pos.x += (dx / d) * emp; pos.z += (dz / d) * emp;
        } else { // centro adentro de la caja: salir por el lado más cercano
          const opciones = [[b.min.x - radio - pos.x, 0], [b.max.x + radio - pos.x, 0], [0, b.min.z - radio - pos.z], [0, b.max.z + radio - pos.z]];
          opciones.sort((a, q) => Math.abs(a[0] + a[1]) - Math.abs(q[0] + q[1]));
          pos.x += opciones[0][0]; pos.z += opciones[0][1];
        }
        algo = choco = true;
      }
      if (!algo) break;
    }
    return choco;
  }
}

// Rayo contra AABB (método de slabs). Devuelve distancia o Infinity.
function rayoCaja(o, d, b, max) {
  if (b.isEmpty()) return Infinity; // una caja vacía (min=+∞, max=−∞) no debe tapar todos los rayos
  let tmin = 0, tmax = max;
  for (const ax of ['x', 'y', 'z']) {
    if (Math.abs(d[ax]) < 1e-9) { if (o[ax] < b.min[ax] || o[ax] > b.max[ax]) return Infinity; continue; }
    let t1 = (b.min[ax] - o[ax]) / d[ax], t2 = (b.max[ax] - o[ax]) / d[ax];
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}
// Rayo contra cilindro vertical (actor). Devuelve distancia o Infinity.
function rayoCilindro(o, d, base, radio, alto, max) {
  const ox = o.x - base.x, oz = o.z - base.z;
  const a = d.x * d.x + d.z * d.z; let t;
  if (a < 1e-9) return Infinity;
  const bq = 2 * (ox * d.x + oz * d.z), cq = ox * ox + oz * oz - radio * radio;
  const disc = bq * bq - 4 * a * cq; if (disc < 0) return Infinity;
  const s = Math.sqrt(disc); t = (-bq - s) / (2 * a); if (t < 0) t = (-bq + s) / (2 * a);
  if (t < 0 || t > max) return Infinity;
  const y = o.y + d.y * t; if (y < base.y || y > base.y + alto) return Infinity;
  return t;
}

// ---------- G ----------
/** Detecta GPU por software (SwiftShader, llvmpipe): ahí bajamos todo para sostener ~30 fps. */
function gpuPorSoftware() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|basic render/i.test(r);
  } catch { return false; }
}

// Presets: alta (PC con GPU), media (celular/tablet), baja (GPU por software o ?calidad=baja).
export const CALIDADES = {
  alta: { antialias: true, pixelRatio: 1.75, sombra: 2048, niebla: 230, lejos: 260, sombraSuave: true },
  media: { antialias: false, pixelRatio: 1.5, sombra: 1024, niebla: 200, lejos: 230, sombraSuave: true },
  // baja: sombras del mapa calculadas una sola vez (estáticas) + manchas de sombra bajo los soldados.
  baja: { antialias: false, pixelRatio: 0.65, sombra: 2048, sombraEstatica: true, nieblaCerca: 22, niebla: 82, lejos: 88, sombraSuave: false },
};

export function crearG({ canvas, calidad: forzada } = {}) {
  const ev = new Eventos();
  const tactil = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const calidad = CALIDADES[forzada] ? forzada : (gpuPorSoftware() ? 'baja' : (tactil ? 'media' : 'alta'));
  const Q = CALIDADES[calidad];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = Q.sombraSuave ? THREE.PCFShadowMap : THREE.BasicShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
  const loader = new GLTFLoader();
  const cacheGLB = new Map();
  const actualizadores = new Set();
  const colisiones = new Colisiones();

  const G = {
    THREE, version: '0.1.0', PALETA, EQUIPOS, tactil,
    renderer, scene, camera, colisiones,
    estado: 'cargando', // 'cargando' | 'menu' | 'jugando' | 'pausa' | 'fin'
    modo: null,
    tiempo: 0,
    jugador: null,       // Soldado del jugador (ver soldado.js)
    actores: [],         // todo lo que recibe daño: soldados, vehículos, bots
    mapa: null,          // lo llena mapa.js: { raiz, spawns, puntosVehiculo, limites, ... }
    partida: null,       // lo llena partida.js: { puntos:{aliados,enemigos}, limite, tiempoRestante, ... }
    input: null,         // lo llena input.js
    hud: null,           // lo llena hud.js
    calidad, Q,

    on: (e, f) => ev.on(e, f), off: (e, f) => ev.off(e, f), emit: (e, d) => ev.emit(e, d),

    /** Registra fn(dt, t) para cada frame mientras G.estado === 'jugando'. Devuelve función para darse de baja. */
    alActualizar(fn, { siempre = false } = {}) { const e = { fn, siempre }; actualizadores.add(e); return () => actualizadores.delete(e); },
    _actualizar(dt) {
      for (const e of [...actualizadores]) {
        if (!e.siempre && G.estado !== 'jugando') continue;
        try { e.fn(dt, G.tiempo); } catch (err) { console.error('[G] error en alActualizar', err); }
      }
    },

    /** Carga un GLB una vez (cache) y devuelve { escena, animaciones } ORIGINAL. Para instancias usá G.instanciar*. */
    cargarGLB(url) {
      if (!cacheGLB.has(url)) cacheGLB.set(url, loader.loadAsync(url).then((g) => ({ escena: g.scene, animaciones: g.animations })));
      return cacheGLB.get(url);
    },
    /** Suelta un GLB del caché y libera su geometría (p. ej. el kit del mapa que ya no se usa). */
    async olvidarGLB(url) {
      const p = cacheGLB.get(url); if (!p) return; cacheGLB.delete(url);
      try { const { escena } = await p; escena.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); }); } catch { /* nada */ }
    },
    /** Carga un modelo estático (vehículo, prop) y devuelve un Object3D nuevo, con materiales fusionados y sombras. */
    async instanciarModelo(url, { fusionar = true, sombras = true } = {}) {
      const { escena } = await G.cargarGLB(url);
      let obj;
      if (fusionar) {
        // Fusiona por nodo hijo directo, para que las partes (torreta, ruedas) sigan siendo animables por nombre.
        obj = new THREE.Group(); obj.name = escena.name;
        const plantilla = escena.clone(true);
        plantilla.updateMatrixWorld(true);
        const raiz = plantilla.children.length === 1 && !plantilla.children[0].isMesh ? plantilla.children[0] : plantilla;
        for (const hijo of raiz.children) {
          let tieneMalla = false; hijo.traverse((o) => { if (o.isMesh) tieneMalla = true; }); if (!tieneMalla) continue;
          const g = geometriaFusionada(hijo);
          const m = new THREE.Mesh(g, materialVertice()); m.name = hijo.name;
          m.position.copy(hijo.position); m.quaternion.copy(hijo.quaternion); m.scale.copy(hijo.scale);
          obj.add(m);
        }
      } else obj = escena.clone(true);
      obj.traverse((o) => { if (o.isMesh) { o.castShadow = sombras; o.receiveShadow = sombras; } });
      return obj;
    },
    _fusionarPersonaje: fusionarPersonaje,

    /** Rayo contra mapa y actores. opts: { max=200, ignorar: actor|null, soloMapa=false }.
     *  Devuelve { dist, punto:Vector3, actor|null, caja|null, zona:'cabeza'|'cuerpo'|null } o null. */
    rayo(origen, dir, { max = 200, ignorar = null, soloMapa = false } = {}) {
      let mejor = Infinity, caja = null, actor = null;
      { const r = colisiones.rayo(origen, dir, max, (c) => c.bloqueaBalas && !(ignorar && c.duenio === ignorar)); if (r.caja) { mejor = r.t; caja = r.caja; } }
      if (!soloMapa) {
        for (const a of G.actores) {
          if (!a.vivo || a === ignorar || a.oculto) continue;
          const t = a.rayo ? a.rayo(origen, dir, Math.min(max, mejor)) : rayoCilindro(origen, dir, a.posicion, a.radio, a.altura, Math.min(max, mejor));
          if (t < mejor) { mejor = t; actor = a; caja = null; }
        }
      }
      if (mejor === Infinity) return null;
      const punto = new THREE.Vector3().copy(dir).multiplyScalar(mejor).add(origen);
      let zona = null;
      if (actor) zona = actor.esSoldado && punto.y > actor.posicion.y + actor.altura * 0.8 ? 'cabeza' : 'cuerpo';
      if (caja?.duenio && caja.duenio.recibirDanio) actor = caja.duenio; // cajas de vehículos
      return { dist: mejor, punto, actor, caja, zona };
    },
    /** ¿Hay línea de visión libre (solo mapa) entre a y b? */
    hayVision(a, b) {
      _v.subVectors(b, a); const d = _v.length(); if (d < 1e-3) return true; _v.divideScalar(d);
      return !G.rayo(a, _v.clone(), { max: d, soloMapa: true });
    },

    registrarActor(a) { if (!G.actores.includes(a)) G.actores.push(a); return a; },
    quitarActor(a) { const i = G.actores.indexOf(a); if (i >= 0) G.actores.splice(i, 1); },

    /** Aplica daño. info: { atacante, arma, punto, zona }. Emite 'danio' y, si muere, 'muerte'. */
    danio(objetivo, cantidad, info = {}) {
      if (!objetivo || !objetivo.vivo || G.estado !== 'jugando') return;
      if (info.atacante && info.atacante !== objetivo && info.atacante.equipo && info.atacante.equipo === objetivo.equipo) return; // sin fuego amigo
      objetivo.vida = Math.max(0, objetivo.vida - cantidad);
      objetivo.recibirDanio?.(cantidad, info);
      G.emit('danio', { objetivo, cantidad, ...info });
      if (objetivo.vida <= 0) {
        objetivo.vivo = false; objetivo.morir?.(info);
        G.emit('muerte', { objetivo, ...info });
      }
    },

    /** Spawn libre (más lejos de enemigos vivos) para un equipo. */
    puntoReaparicion(equipo) {
      // [Host · 5x] en 25 vs 25 se aparece en las bases; en el resto, en el frente adelantado (mapas 5x) o los de siempre.
      const lista = (G.modo === '25v25' && G.mapa?.spawnsBase?.[equipo]) || G.mapa?.spawns?.[equipo] || [new THREE.Vector3()];
      let mejor = lista[0], mejorD = -1;
      for (const p of lista) {
        let dmin = Infinity;
        for (const a of G.actores) if (a.vivo && a.equipo && a.equipo !== equipo) dmin = Math.min(dmin, a.posicion.distanceTo(p));
        const score = dmin + Math.random() * 6;
        if (score > mejorD) { mejorD = score; mejor = p; }
      }
      return mejor.clone();
    },
  };
  window.G = G;
  return G;
}
