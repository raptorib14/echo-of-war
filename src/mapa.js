// Mapas: "Pueblo" (pueblo_kit.glb) y "Cañón" (canon_kit.glb + utilería del pueblo), piezas de viernes.
// Grilla 2 m (pueblo) / 8 m (cañón), pivote en la base, 1 u = 1 m. Todo lo estático se fusiona por zonas.
// Solo hay UN mapa en memoria: crearMapa(G, id) destruye el anterior (geometría, colisiones y kit sin uso).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { geometriaFusionada, materialVertice, PALETA } from './core.js';

const KITS = { pueblo: 'assets/modelos/pueblo_kit.glb', canon: 'assets/modelos/canon_kit.glb' };
// [Host · mapas 5x] PUEBLO y CAÑÓN son los mapas 5x de viernes (assets/mapas/*_5x.json, 5 veces la superficie).
// Los chicos de antes quedan como "PUEBLO CHICO" y "CAÑÓN CHICO" para celulares débiles.
export const MAPAS = {
  pueblo: { id: 'pueblo', nombre: 'PUEBLO', desc: 'Pueblo grande: avenidas, plaza del mercado, barrios y bases amuralladas. 240 × 180 m.', img: 'mapa-pueblo-5x', kits: ['pueblo'], base: 'pueblo', json: 'assets/mapas/pueblo_5x.json', zonaM: 12, zombiesInicio: [-54, -8] }, // zombis: lote abierto al oeste (9,7 m libres), no la plaza llena de puestos
  canon: { id: 'canon', nombre: 'CAÑÓN', desc: 'Garganta de roca roja con cuatro espolones y un paso entre lomas. 240 × 126 m.', img: 'mapa-canon-5x', kits: ['canon', 'pueblo'], base: 'canon', json: 'assets/mapas/canon_5x.json', zonaM: 24 },
  pueblo_chico: { id: 'pueblo_chico', nombre: 'PUEBLO CHICO', desc: 'El pueblo de antes, más liviano para celulares. Combate cercano.', img: 'mapa-pueblo', kits: ['pueblo'], base: 'pueblo', zonaM: 12 },
  canon_chico: { id: 'canon_chico', nombre: 'CAÑÓN CHICO', desc: 'El cañón de antes, más liviano para celulares.', img: 'mapa-canon', kits: ['canon', 'pueblo'], base: 'canon', zonaM: 24 },
};
const LIMITES_PUEBLO = new THREE.Box3(new THREE.Vector3(-54, -5, -40), new THREE.Vector3(54, 30, 40));
const LIMITES_CANON = new THREE.Box3(new THREE.Vector3(-54, -5, -28), new THREE.Vector3(54, 30, 28));
export const LIMITES = LIMITES_PUEBLO; // compatibilidad: usá G.mapa.limites

// Colisionadores locales especiales (en el espacio de la pieza). null = sin colisión.
const CAJA = (x0, y0, z0, x1, y1, z1) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
const COLISION = {
  rampa: 'rampa', // escalones invisibles (ver rampaEscalones)
  pared_puerta: [CAJA(-1.02, 0, -0.26, -0.56, 3.2, 0.26), CAJA(0.56, 0, -0.26, 1.02, 3.2, 0.26), CAJA(-0.56, 2.3, -0.26, 0.56, 3.2, 0.26)],
  arco: [CAJA(-2.04, 0, -0.34, -1.35, 3.7, 0.34), CAJA(1.35, 0, -0.34, 2.04, 3.7, 0.34), CAJA(-1.35, 3.0, -0.34, 1.35, 3.7, 0.34)],
  palmera: [CAJA(-0.22, 0, -0.22, 0.22, 4, 0.22)],
  puesto_mercado: [CAJA(-0.95, 0, -0.6, 0.95, 0.95, 0.6)],
  toldo: null, arbusto_seco: null, piso_calle: null, piso_arena: null, techo_plano: null, techo_madera: null,
  escalera_madera: null, vasija: null, piso: null, roca_chica: null, arbusto: null, ruta_recta: null, ruta_curva: null, ruta_cruce: null, ruta_rampa: null, senal: null, guardarrail: null,
};
// [Host] Utilería baja que los vehículos terrestres pasan por encima (cada vehículo con su `trepa`, ver vehiculos.js).
//  'caja'  = prisma con falda suave; 'domo' = roca redondeada; 'aplastable' = se rompe al pasarle (cerca de madera).
//  Todo lo demás (edificios, paredes, palmeras, agujas, mesetas, acantilados, roca_grande de 2,1 m) sigue siendo sólido.
//  La infantería NO se entera: sus cajas (colisiones.cajas) y su sueloEn son las de siempre. roca_chica no tiene colisión a pie.
const BAJOS = { caja: 'caja', cajas_pila: 'caja', barril: 'caja', barriles: 'caja', sacos_arena: 'caja', rampa_cobertura: 'caja', vasija: 'domo', roca_chica: 'domo', roca_mediana: 'domo', roca_grande: 'domo', cerca_madera: 'aplastable' };
const DOBLE_CARA = new Set(['palmera', 'arbusto_seco', 'toldo', 'puesto_mercado', 'cerca_madera', 'escalera_madera', 'senal', 'guardarrail']);
const MATERIAL_IMPACTO = { caja: 'madera', cajas_pila: 'madera', barril: 'madera', barriles: 'madera', cerca_madera: 'madera', sacos_arena: 'arena', palmera: 'madera' };

function texturaArena(baseHex, variacion = 10, n = 256, puntos = 2600) {
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d');
  x.fillStyle = baseHex; x.fillRect(0, 0, n, n);
  const base = new THREE.Color(baseHex);
  for (let i = 0; i < puntos; i++) {
    const k = (Math.random() - 0.5) * variacion / 100; const col = base.clone().offsetHSL(0, 0, k);
    x.fillStyle = `#${col.getHexString()}`; const r = Math.random() * 2.2 + 0.6;
    x.beginPath(); x.ellipse(Math.random() * n, Math.random() * n, r * 2.4, r, 0, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; return t;
}
/** Quita los triángulos que miran hacia abajo (normal.y < -0.5) y, si se pide, también los laterales. */
function sinFondo(g, tambienLados = false) {
  const nor = g.attributes.normal, idx = g.index; const n = (idx ? idx.count : nor.count) / 3, keep = [];
  const i = (k) => (idx ? idx.getX(k) : k);
  for (let t = 0; t < n; t++) { const ny = (nor.getY(i(t * 3)) + nor.getY(i(t * 3 + 1)) + nor.getY(i(t * 3 + 2))) / 3; if (tambienLados ? ny > 0.5 : ny >= -0.5) keep.push(i(t * 3), i(t * 3 + 1), i(t * 3 + 2)); }
  g.setIndex(keep); return g; // mismo índice en todas las piezas: mergeGeometries exige que todas lo tengan
}

/** Distancia en el plano de (x,z) a una polilínea [[x,z],…]. */
export function distRuta(x, z, ruta) {
  let d = Infinity;
  for (let i = 0; i < ruta.length - 1; i++) {
    const [ax, az] = ruta[i], [bx, bz] = ruta[i + 1], vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)); d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return d;
}

/** Libera el mapa actual: saca la malla de la escena, libera GPU y quita sus colisiones. */
export function destruirMapa(G) {
  const M = G.mapa; if (!M) return;
  G.scene.remove(M.raiz);
  M.raiz.traverse((o) => { if (o.isMesh) { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m?.map?.dispose(); m?.dispose(); }); } });
  for (const p of Object.values(M.piezas)) p.g.dispose();
  for (const c of M.colisionadores) G.colisiones.quitar(c);
  G.colisiones.limpiarBajos();
  for (const o of M.extras ?? []) if (o.userData.colision) G.colisiones.quitar(o.userData.colision);
  G.mapa = null;
}

export async function crearMapa(G, id = 'pueblo') {
  if (!MAPAS[id]) id = 'pueblo';
  if (G.mapa?.id === id) return G.mapa;
  const def = MAPAS[id];
  const kits = {};
  for (const k of def.kits) kits[k] = (await G.cargarGLB(KITS[k])).escena;
  const D = def.json ? await (await fetch(def.json)).json() : null;
  if (D && def.zombiesInicio) D.zombies.inicio = def.zombiesInicio;
  if (G.mapa?.id === id) return G.mapa; // otra llamada lo armó mientras cargaba
  destruirMapa(G);
  for (const k of Object.keys(KITS)) if (!def.kits.includes(k)) G.olvidarGLB?.(KITS[k]); // un kit que el mapa nuevo no usa no queda en memoria
  // Plantillas: geometría fusionada por pieza, en su espacio local (pivote en la base).
  const piezas = {};
  for (const [kit, escena] of Object.entries(kits)) {
    for (const nodo of escena.children) {
      let g = geometriaFusionada(nodo);
      if (nodo.name.startsWith('piso_')) g = sinFondo(g, !!G.Q.sombraEstatica); // en calidad baja los ladrillos quedan planos (26 tris en vez de 156) — las baldosas se apoyan en el suelo: la cara de abajo nunca se ve
      g.computeBoundingBox();
      piezas[`${kit}:${nodo.name}`] = { g, nombre: nodo.name, kit };
    }
  }
  const raiz = new THREE.Group(); raiz.name = `mapa_${id}`;
  const zonas = new Map(); // clave -> [geometrías]
  const colisionadores = [];
  const conteo = {};
  const bajosMapa = [], aplastables = [];
  const ocupado = []; // [{ nombre, box }] huella de cada pieza con volumen (para validar la ruta del convoy)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  const kitBase = def.base, ZM = def.zonaM ?? 12;
  // LOD de viernes: lod 1 se saltea en calidad baja; lod 2 en baja y media (solo la malla: la colisión queda igual).
  const lodMax = G.calidad === 'baja' ? 0 : (G.calidad === 'media' ? 1 : 9);

  /** Coloca una pieza. x,z en mundo; rot en grados; opts: { y, escala:[sx,sy,sz], kit, sinColision, zona, sombra } */
  function pieza(nombre, x, z, rot = 0, opts = {}) {
    const kit = opts.kit ?? kitBase; const p = piezas[`${kit}:${nombre}`];
    if (!p) { console.warn('pieza inexistente', kit, nombre); return; }
    q.setFromAxisAngle(Y, THREE.MathUtils.degToRad(rot));
    const s = opts.escala ?? [1, 1, 1];
    m4.compose(new THREE.Vector3(x, opts.y ?? 0, z), q, new THREE.Vector3(...s));
    conteo[nombre] = (conteo[nombre] ?? 0) + 1;
    const baja = BAJOS[nombre];
    const wBaja = baja ? p.g.boundingBox.clone().applyMatrix4(m4) : null;
    if (baja && baja !== 'aplastable') bajosMapa.push(G.colisiones.agregarBajo(wBaja, baja));
    if (opts.sinMalla && (opts.sinColision || !(nombre in COLISION ? COLISION[nombre] : true)) && baja !== 'aplastable') return; // LOD: nada que dibujar ni que chocar
    if (baja === 'aplastable' && !opts.sinColision) { // malla propia (no se funde en la zona) para poder tumbarla
      const mesh = new THREE.Mesh(p.g, materialVertice({ dobleCara: true })); mesh.name = `${nombre}_aplastable`;
      mesh.position.set(x, opts.y ?? 0, z); mesh.quaternion.copy(q); mesh.scale.set(...s); mesh.castShadow = mesh.receiveShadow = true; raiz.add(mesh);
      const col = G.colisiones.agregarFijo(wBaja, { material: MATERIAL_IMPACTO[nombre] ?? 'madera' }); col.pasable = 0; colisionadores.push(col);
      if (w0(wBaja)) ocupado.push({ nombre, box: wBaja });
      aplastables.push({ mesh, col, altoOrig: wBaja.max.y, estado: 0, t: 0, box: wBaja });
      return;
    }
    if (!opts.sinMalla) {
    const g = p.g.clone().applyMatrix4(m4);
    // Zonas chicas para que la cámara y la sombra descarten lo que no ven.
    const clave = opts.zona ?? (kit === 'canon' ? `canon${Math.floor(x / 24)}_${Math.floor(z / 24)}` : `p${Math.floor(x / ZM)}_${Math.floor(z / ZM)}`);
    const claveZ = DOBLE_CARA.has(nombre) ? `${clave}_ds` : clave;
    if (!zonas.has(claveZ)) zonas.set(claveZ, []); zonas.get(claveZ).push(g);
    }
    const locales = nombre in COLISION ? COLISION[nombre] : [p.g.boundingBox];
    const huella = Array.isArray(locales) ? locales : [p.g.boundingBox];
    if (!nombre.startsWith('piso') && !nombre.startsWith('ruta_') && nombre !== 'techo_plano' && nombre !== 'techo_madera') for (const b of huella) { const w = b.clone().applyMatrix4(m4); if (w.max.y > 0.2) ocupado.push({ nombre, box: w }); }
    if (opts.sinColision || !locales) return;
    if (locales === 'rampa') { rampaEscalones(m4); return; }
    for (const b of locales) {
      const w = b.clone().applyMatrix4(m4);
      const col = G.colisiones.agregarFijo(w, { material: MATERIAL_IMPACTO[nombre] ?? (kit === 'canon' ? 'roca' : 'adobe') });
      if (baja && baja !== 'aplastable') col.pasable = w.max.y; // los vehículos que trepen hasta ese alto la pasan por encima
      colisionadores.push(col);
    }
  }
  const w0 = (b) => b.max.y > 0.2;
  /** La rampa del cañón (8×8, 4 m arriba en z local −4) como escalones de 0,4 m: se sube caminando (sueloEn). */
  function rampaEscalones(mat) {
    const n = 10;
    for (let k = 0; k < n; k++) {
      const z1 = 4 - k * 0.8, z0 = z1 - 0.8, h = (k + 1) * 0.4;
      const b = CAJA(-4, 0, z0, 4, h, z1).applyMatrix4(mat);
      colisionadores.push(G.colisiones.agregarFijo(b, { material: 'roca' }));
    }
  }
  const rotar = (lx, lz, rot) => { const r = THREE.MathUtils.degToRad(rot), c = Math.cos(r), s = Math.sin(r); return [lx * c + lz * s, -lx * s + lz * c]; };

  /** Edificio de adobe. Frente en +Z local. ancho 6 (con pared central) o 4. */
  function edificio(cx, cz, rot, { pisos = 1, frente = 'pared_puerta', fondo = 'pared_ventana', ancho = 6, techo = 'techo_plano', kit = 'pueblo', zona, sinColision = false, sinMalla = false } = {}) {
    const a = ancho / 2;
    const P = (n, lx, lz, lr, y) => { const [wx, wz] = rotar(lx, lz, rot); pieza(n, cx + wx, cz + wz, rot + lr, { y, kit, zona, sinColision, sinMalla }); };
    for (let k = 0; k < pisos; k++) {
      const y = k * 3;
      P('pared_esquina', -a, 2, 0, y); P('pared_esquina', -a, -2, 270, y);
      P('pared_esquina', a, -2, 180, y); P('pared_esquina', a, 2, 90, y);
      if (ancho === 6) {
        P(k === 0 ? frente : 'pared_ventana', 0, 2, 0, y);
        P(k === 0 ? fondo : 'pared_recta', 0, -2, 180, y);
      }
    }
    const [wx, wz] = rotar(0, -0.25, rot);
    if (techo === 'techo_plano') pieza('techo_plano', cx + wx, cz + wz, rot, { y: pisos * 3 - 0.05, escala: [(ancho + 0.5) / 4.4, 1, 4.5 / 4.95], sinColision: true, kit, zona, sinMalla });
    else if (techo) pieza('techo_madera', cx, cz, rot + 90, { y: pisos * 3 - 0.1, escala: [4.6 / 4.3, 1, (ancho + 0.4) / 4.9], sinColision: true, kit, zona, sinMalla });
    if (sinColision) return;
    // Tapa invisible del techo (para que las balas no atraviesen desde arriba).
    const [ex, ez] = rotar(a, 2, rot), [fx, fz] = rotar(-a, -2, rot);
    colisionadores.push(G.colisiones.agregarFijo(new THREE.Box3(new THREE.Vector3(Math.min(ex, fx), pisos * 3 - 0.1, Math.min(ez, fz)), new THREE.Vector3(Math.max(ex, fx), pisos * 3 + 0.6, Math.max(ez, fz))), { bloqueaPaso: false }));
  }

  const B = { G, pieza, edificio, rotar, colisionadores, lodMax };
  const datos = D ? armarDesdeJSON(B, D) : (def.base === 'canon' ? armarCanon(B) : armarPueblo(B));

  // ---------------- Fusión por zonas ----------------
  for (const [clave, lista] of zonas) {
    const g = mergeGeometries(lista, false); lista.forEach((x) => x.dispose());
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, materialVertice({ dobleCara: clave.endsWith('_ds') })); m.name = `zona_${clave}`;
    const lejana = clave.startsWith('borde') || clave.startsWith('fondo');
    m.castShadow = !lejana || !!G.Q.sombraSuave; m.receiveShadow = true; // el borde lejano proyecta sombra solo en calidad alta/media
    raiz.add(m);
  }

  // Suelo de arena (base de la paleta, con grano suave).
  // [Host · viernes] El plano es más grande que lo que la niebla deja ver (si no, el borde curvo se asoma en la vista aérea). Mismo grano: 6 m por tile y
  // repeticiones PARES (el centro cae en un borde de tile, como antes: el nivel calle no cambia).
  const tamBase = Math.max(datos.suelo?.tam ?? 420, datos.suelo ? 2000 : 640), repSuelo = 2 * Math.ceil(tamBase / 12), tamSuelo = repSuelo * 6;
  const arenaTex = texturaArena(datos.colorSuelo, 7); arenaTex.repeat.set(repSuelo, repSuelo);
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(tamSuelo, tamSuelo), new THREE.MeshLambertMaterial({ map: arenaTex }));
  suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; suelo.name = 'suelo'; raiz.add(suelo);

  // Límite invisible del área de juego.
  const L = datos.limites;
  for (const b of [CAJA(L.min.x - 2, -5, L.min.z - 2, L.min.x, 30, L.max.z + 2), CAJA(L.max.x, -5, L.min.z - 2, L.max.x + 2, 30, L.max.z + 2),
    CAJA(L.min.x, -5, L.min.z - 2, L.max.x, 30, L.min.z), CAJA(L.min.x, -5, L.max.z, L.max.x, 30, L.max.z + 2)])
    colisionadores.push(G.colisiones.agregarFijo(b, { bloqueaBalas: false, limite: true })); // [Host] `limite`: los aéreos no chocan con esto (tienen su propio borde)

  G.scene.add(raiz);
  const extras = [];
  G.mapa = {
    id, nombre: def.nombre, raiz, limites: L, colisionadores, piezas, conteo, ocupado, extras,
    /** Coloca una pieza extra del kit en tiempo de ejecución (sin fusionar). Devuelve el Mesh. */
    agregarPieza(nombre, x, z, rot = 0, { kit = kitBase, y = 0, colision = true } = {}) {
      const p = piezas[`${kit}:${nombre}`]; if (!p) return null;
      const m = new THREE.Mesh(p.g, materialVertice({ dobleCara: DOBLE_CARA.has(nombre) })); m.position.set(x, y, z); m.rotation.y = THREE.MathUtils.degToRad(rot);
      m.castShadow = m.receiveShadow = true; raiz.add(m); m.updateMatrixWorld(true); extras.push(m);
      if (colision) { const b = p.g.boundingBox.clone().applyMatrix4(m.matrixWorld); m.userData.colision = G.colisiones.agregarFijo(b); }
      return m;
    },
    grande: !!D, // mapa 5x
    spawns: datos.spawns,
    spawnsBase: datos.spawnsBase ?? null, // 5x: spawns en las bases (25 vs 25); spawns = frente adelantado (TDM)
    // Lugares abiertos para estacionar vehículos (Gemini): posición + rotación (grados, frente en +Z local).
    puntosVehiculo: datos.puntosVehiculo,
    // Convoy: ruta [[x,z]…], terminales { s (metros), lado (±1), dist }, puntos de defensa del tramo final.
    convoy: datos.convoy,
    zonas: datos.zonas, // objetivos de los bots en 25 vs 25
    zombies: datos.zombies, // { inicio, puntos }
    camaraMenu: datos.camaraMenu,
    alturaSuelo: (x, z, y = 0) => G.colisiones.sueloEn(x, z, y),
    bajos: bajosMapa, aplastables,
    /** [Host] Un vehículo pasó por encima de una pieza aplastable: se tumba (queda a 15 cm) y deja de frenar balas altas y pasos. */
    aplastar(a) {
      if (a.estado) return; a.estado = 1; a.t = 0; a.col.box.max.y = 0.15; a.col.bloqueaBalas = false;
      G.efectos?.impacto(new THREE.Vector3((a.box.min.x + a.box.max.x) / 2, 0.5, (a.box.min.z + a.box.max.z) / 2), 'madera', 14);
    },
    /** Anima la caída y devuelve cuántas piezas siguen animándose. */
    actualizarProps(dt) {
      for (const a of aplastables) if (a.estado === 1) { a.t = Math.min(1, a.t + dt / 0.28); const k = a.t * a.t; a.mesh.scale.y = 1 - 0.86 * k; a.mesh.rotation.z = 0; if (a.t >= 1) a.estado = 2; }
    },
    /** Vuelve a poner las piezas aplastadas (nueva partida en el mismo mapa). */
    reiniciarProps() {
      for (const a of aplastables) if (a.estado) { a.estado = 0; a.t = 0; a.mesh.scale.y = 1; a.col.box.max.y = a.altoOrig; a.col.bloqueaBalas = true; }
    },
  };
  if (D) await depurarPuntos(G);
  G.ambiente?.refrescarSombra?.();
  G.emit('mapa:listo', { id });
  return G.mapa;
}

const v = (x, z) => new THREE.Vector3(x, 0, z);

/** [Host · 5x] Saca los puntos (spawns, zonas, zombis) que la grilla de los bots deja aislados (bolsillos entre rocas):
 *  si no, un bot que aparece ahí no tiene camino. Inunda la grilla de Nav desde el primer spawn de base aliado. */
async function depurarPuntos(G) {
  const { Nav } = await import('./bots.js'); const nav = new Nav(G), M = G.mapa, N = nav.nx * nav.nz;
  const ok = new Uint8Array(N), cola = new Int32Array(N); let a = 0, z = 0;
  const ini = nav.libreCerca(M.spawnsBase.aliados[0].x, M.spawnsBase.aliados[0].z, 3); if (ini < 0) return;
  ok[ini] = 1; cola[z++] = ini;
  while (a < z) { const c = cola[a++], i = c % nav.nx, k = (c / nav.nx) | 0;
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, kk = k + dk; if (ii < 0 || kk < 0 || ii >= nav.nx || kk >= nav.nz) continue; const n = kk * nav.nx + ii; if (ok[n] || nav.fijo[n]) continue; ok[n] = 1; cola[z++] = n; } }
  const llega = (p) => { const c = nav.libreCerca(p.x, p.z, 1.5); return c >= 0 && ok[c] === 1; };
  const quitados = [];
  const filtrar = (lista, nombre) => lista.filter((p) => { const b = llega(p.pos ?? p); if (!b) quitados.push(nombre); return b; });
  for (const eq of ['aliados', 'enemigos']) { M.spawns[eq] = filtrar(M.spawns[eq], 'spawn'); M.spawnsBase[eq] = filtrar(M.spawnsBase[eq], 'base'); }
  M.zonas = filtrar(M.zonas, 'zona'); M.zombies.puntos = filtrar(M.zombies.puntos, 'zombi'); M.puntosVehiculo = filtrar(M.puntosVehiculo, 'vehiculo');
  M.puntosAislados = quitados;
}

// =============================== MAPAS 5x (JSON de viernes) ===============================
// Mismo pieza()/edificio() que los mapas chicos: todo se fusiona por zonas de ZM m (un draw call por zona y material).
function armarDesdeJSON({ G, pieza, edificio, colisionadores, lodMax }, D) {
  const lodEd = new Map();
  for (const p of D.placements) if (p.edificio !== undefined && p.lod) lodEd.set(p.edificio, Math.max(lodEd.get(p.edificio) ?? 0, p.lod));
  for (const e of D.edificios)
    edificio(e.x, e.z, e.rotY, { pisos: e.pisos, frente: e.frente, fondo: e.fondo, ancho: e.ancho, techo: e.techo ?? null, sinColision: !!e.sinColision, zona: e.zona, sinMalla: (lodEd.get(e.id) ?? 0) > lodMax });
  for (const p of D.placements) {
    if (p.edificio !== undefined) continue; // ya salió con edificio()
    pieza(p.pieza, p.x, p.z, p.rotY, { y: p.y, kit: p.kit, zona: p.zona, escala: Array.isArray(p.escala) ? p.escala : undefined,
      sinColision: ['borde', 'fondo', 'calle'].includes(p.grupo), sinMalla: (p.lod ?? 0) > lodMax });
  }
  for (const [x0, z0, x1, z1] of D.cajas_limite ?? []) colisionadores.push(G.colisiones.agregarFijo(new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 14, z1)), { material: 'roca' }));
  const V = ([x, z]) => v(x, z);
  const C = D.convoy, T = D.spawns_tdm ?? D.spawns;
  return {
    limites: new THREE.Box3(new THREE.Vector3(...D.limites.min), new THREE.Vector3(...D.limites.max)), colorSuelo: D.suelo.color, suelo: D.suelo,
    spawns: { aliados: T.aliados.map(V), enemigos: T.enemigos.map(V) },
    spawnsBase: { aliados: D.spawns.aliados.map(V), enemigos: D.spawns.enemigos.map(V) },
    puntosVehiculo: D.puntosVehiculo.map((o) => ({ pos: v(o.x, o.z), rot: o.rot, equipo: o.equipo })),
    convoy: { ruta: C.ruta, terminales: C.terminales, dist: C.dist, defensaFinal: C.defensaFinal, inicioLado: C.inicioLado, reten: C.reten, retaguardia: C.retaguardia, vel: 3.2 },
    zonas: D.zonas.map(V), zombies: { inicio: V(D.zombies.inicio), puntos: D.zombies.puntos.map(V) }, camaraMenu: D.camaraMenu,
  };
}

// =============================== PUEBLO ===============================
function armarPueblo({ pieza, edificio }) {
  const RUTA = [[-50, -36], [-20, -36], [20, -36], [52, -36], [52, -18], [52, 0]];
  const lejosRuta = (x, z, d = 4.5) => distRuta(x, z, RUTA) > d;
  // Calle principal (eje X, z∈[-5,5]) y calle cruzada (eje Z, x∈[-5,5]); plaza en el centro.
  // Manzanas (P3 de viernes, como escena_pueblo.png): casas pegadas que comparten medianera. Paso 6,4 m entre
  // casas de 6 m (paredes de 0,4 m: se tocan sin pisarse, sin z-fighting). Callejones de servicio entre filas.
  const fila = (x0, z, rot, casas) => { let x = x0; for (const o of casas) { const a = o.ancho ?? 6; x += a / 2; edificio(x, z, rot, o); x += a / 2 + 0.4; } };
  // Mismas 24 casas que antes (mismo costo de dibujo), ahora agrupadas en manzanas.
  // fila norte 1 (z=-8, frente al sur): manzana oeste y manzana este, a ambos lados de la plaza
  fila(-34.6, -8, 0, [{ pisos: 2 }, { frente: 'pared_ventana' }, { pisos: 2, frente: 'pared_puerta' }]);
  fila(14.8, -8, 0, [{ frente: 'pared_puerta', techo: 'techo_madera' }, { pisos: 2 }, { frente: 'pared_rota' }]);
  // fila norte 2 (z=-19)
  fila(-36.2, -19, 0, [{ frente: 'pared_ventana', pisos: 2 }, {}, { ancho: 4, pisos: 2 }]);
  fila(13.8, -19, 0, [{ ancho: 4 }, { pisos: 2, frente: 'pared_ventana' }, { techo: 'techo_madera' }]);
  // fila sur 1 (z=8, frente al norte)
  fila(-34.6, 8, 180, [{ frente: 'pared_rota' }, { pisos: 2 }, { techo: 'techo_madera' }]);
  fila(14.8, 8, 180, [{ pisos: 2 }, { frente: 'pared_ventana' }, { pisos: 2, frente: 'pared_puerta' }]);
  // fila sur 2 (z=19)
  fila(-33.2, 19, 180, [{ ancho: 4, pisos: 2 }, { frente: 'pared_ventana' }, {}]);
  fila(13.2, 19, 180, [{ pisos: 2, techo: 'techo_plano' }, { ancho: 4 }, { frente: 'pared_rota', pisos: 2 }]);

  // Muros bajos y portales sobre la calle cruzada.
  for (const zz of [-31, 31]) {
    pieza('arco', 0, zz, 0);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) pieza('pared_baja', s * (3.06 + i * 2.04), zz, 0);
  }
  // Calles con las baldosas reales del kit (grilla 2 m, y = 0): calle principal (z ∈ [-5,5]) y calle cruzada (x ∈ [-5,5]), plaza más ancha al centro.
  const losas = new Set(), losa = (x, z) => { const k = `${x},${z}`; if (!losas.has(k)) { losas.add(k); pieza('piso_calle', x, z, 0); } };
  for (let x = -52; x <= 52; x += 2) for (let z = -4; z <= 4; z += 2) losa(x, z);
  for (let z = -32; z <= 32; z += 2) for (let x = -4; x <= 4; x += 2) losa(x, z);
  for (let x = -8; x <= 8; x += 2) for (const z of [-6, 6]) losa(x, z); // plaza
  for (let x = -8; x <= 8; x += 2) for (const z of [-8, -10, -12, 8, 10, 12]) if (Math.abs(x) > 4) pieza('piso_arena', x, z, 0, { sinColision: true });
  for (let x = -8; x <= 8; x += 2) for (const z of [-8, -10, -12, 8, 10, 12]) if (Math.abs(x) <= 4) pieza('piso_arena', x, z, 0, { sinColision: true, y: 0.01 });
  pieza('puesto_mercado', -4, -3.2, 0); pieza('puesto_mercado', 4, 3.2, 180); pieza('toldo', -4.2, 3.6, 180); pieza('toldo', 4.2, -4.4, 0);
  pieza('palmera', -8.5, -7.5, 20); pieza('palmera', 8.5, 7.5, 200); pieza('palmera', 8.6, -12.5, 75); pieza('palmera', -8.6, 13, 140);
  pieza('vasija', -2.6, -4.4, 0); pieza('vasija', 5.6, 4.3, 30); pieza('barriles', 6.4, -3.5, 15);
  // Cobertura sobre la calle principal.
  const cobertura = [
    ['sacos_arena', -24, 2, 0], ['sacos_arena', -12, -2.5, 180], ['sacos_arena', 12, 2.5, 0], ['sacos_arena', 24, -2, 180],
    ['cajas_pila', -33, -3, 10], ['cajas_pila', 33, 3, 190], ['caja', -31.5, -3.5, 25], ['caja', 31.5, 3.4, 40],
    ['barriles', -20, 3.5, 0], ['barriles', 20, -3.5, 0], ['barril', -45, 4, 0], ['barril', 45, -4, 0],
    ['rampa_cobertura', -14, 0, 90], ['rampa_cobertura', 14, 0, 270],
    ['cerca_madera', -47, -9, 90], ['cerca_madera', 47, 9, 90], ['pared_baja', -6, -17, 90], ['pared_baja', 6, 17, 90],
    ['sacos_arena', -3, -24, 0], ['sacos_arena', 3, 24, 180], ['cajas_pila', -6.5, 26, 90], ['cajas_pila', 6.5, -26, 270],
    ['caja', -17, -14.2, 0], ['caja', 17, 14.2, 0], ['barril', -28, 14, 0], ['barril', 28, -14, 0], ['barriles', -40, -14.5, 0], ['barriles', 40, 14.5, 0],
    ['toldo', -29, -5.2, 0], ['toldo', 29, 5.2, 180], ['toldo', -32, 4.9, 180], ['toldo', 18, -5.3, 0],
    ['palmera', -47, -18, 0], ['palmera', 47, 19, 100], ['palmera', -24, 30, 60], ['palmera', 26, -31, 200], ['palmera', -50, 26, 300], ['palmera', 49, -27, 10],
  ];
  for (const [n, x, z, r] of cobertura) pieza(n, x, z, r);
  // Arbustos sueltos en la arena (lejos de la ruta del convoy).
  let semilla = 7; const rnd = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const x = (rnd() - 0.5) * 140, z = (rnd() - 0.5) * 110, rot = rnd() * 360;
    if (Math.abs(z) < 34 && Math.abs(x) < 50) continue;
    if (!lejosRuta(x, z)) continue;
    pieza(rnd() < 0.8 ? 'arbusto_seco' : 'vasija', x, z, rot, { sinColision: true, zona: 'afuera' });
  }
  for (const [x, z] of [[-30, -31], [22, 33], [-50, 10], [46, -9], [-8, 36], [38, -31]]) if (lejosRuta(x, z)) pieza('arbusto_seco', x, z, x * 7, { sinColision: true });

  // ---------------- Borde: tapia de adobe con huecos, ruinas y palmeras (sin cañón) ----------------
  // La tapia queda afuera del límite (x ±57, z ±43): cierra la vista sin taparla, el horizonte sigue siendo arena.
  let s3 = 23; const r3 = () => ((s3 = (s3 * 48271) % 2147483647) / 2147483647);
  const tramoTapia = (x, z, rot) => { const r = r3(); if (r < 0.1) return; const n = r < 0.55 ? 'pared_baja' : r < 0.88 ? 'pared_recta' : 'pared_rota'; pieza(n, x, z, rot, { sinColision: true, zona: `borde${Math.sign(x)}_${Math.sign(z)}` }); };
  for (let x = -56; x <= 56; x += 2) { tramoTapia(x, -43, 0); tramoTapia(x, 43, 180); }
  for (let z = -41; z <= 41; z += 2) { tramoTapia(-57, z, 90); tramoTapia(57, z, 270); }
  for (const [x, z, r] of [[-66, -20, 90], [66, 22, 270], [-28, -52, 0], [30, 52, 180], [-64, 30, 90], [64, -30, 270]])
    edificio(x, z, r, { frente: 'pared_rota', fondo: 'pared_rota', techo: null, sinColision: true, zona: 'fondo' });
  for (const [x, z, r] of [[-61, -36, 0], [61, 36, 120], [-60, 12, 200], [60, -12, 40], [-12, -48, 80], [14, 48, 300], [42, -48, 160], [-44, 48, 20]])
    pieza('palmera', x, z, r, { sinColision: true, zona: 'fondo' });

  return {
    limites: LIMITES_PUEBLO, colorSuelo: '#DBCBA7',
    spawns: {
      aliados: [v(-49, -3), v(-49, 3), v(-46, -12), v(-46, 13), v(-44, -28), v(-44, 29), v(-36, 0)],
      enemigos: [v(49, 3), v(49, -3), v(46, 12), v(46, -13), v(44, 28), v(44, -29), v(36, 0)],
    },
    puntosVehiculo: [
      { pos: v(-50, -22), rot: 90, equipo: 'aliados' }, { pos: v(-50, 21), rot: 90, equipo: 'aliados' },
      { pos: v(50, 22), rot: 270, equipo: 'enemigos' }, { pos: v(45, -14), rot: 270, equipo: 'enemigos' },
    ],
    convoy: { ruta: RUTA, terminales: [{ s: 30, lado: 1 }, { s: 70, lado: 1 }, { s: 120, lado: 1 }], dist: 4.5, defensaFinal: [[44, 16], [40, 26], [46, 30]], inicioLado: 1 },
    zonas: [v(0, 0), v(-26, -14), v(26, 14), v(-24, 14), v(24, -14), v(0, -26), v(0, 26)],
    zombies: { inicio: v(0, 0), puntos: [[-30, -12], [30, 12], [-20, 33], [20, -33], [0, -34], [0, 34], [-48, 0], [48, 0], [-26, 14], [26, -14]].map(([x, z]) => v(x, z)) },
    camaraMenu: { rx: 46, rz: 34, y: 19 },
  };
}

// =============================== CAÑÓN ===============================
// Garganta de 108 × 56 m cerrada por acantilados (escala 1, grilla 8 m). Bases al oeste (aliados) y al este (enemigos).
// Dos espolones de roca (meseta + meseta baja) parten el campo en S; una loma de dos rampas en el centro da altura;
// agujas y rocas grandes son la cobertura. La ruta del convoy (camino de tierra) va en Z y no toca nada.
function armarCanon({ G, pieza, colisionadores }) {
  const RUTA = [[-50, 16], [-10, 16], [-10, -16], [50, -16]];
  const lejosRuta = (x, z, d = 5) => distRuta(x, z, RUTA) > d;
  const RX = 57, RZ = 31;
  let s2 = 11; const r2 = () => ((s2 = (s2 * 48271) % 2147483647) / 2147483647);
  const elegir = (previo) => {
    const t = [['acantilado_recto_a', 0.44], ['acantilado_recto_b', 0.44], ['acantilado_curva', 0.12]]; // cerco macizo: sin huecos hacia afuera
    for (let k = 0; k < 6; k++) { let r = r2(), n = t[0][0]; for (const [nn, w] of t) { if (r < w) { n = nn; break; } r -= w; n = nn; } if (n !== previo) return n; }
    return 'acantilado_recto_a';
  };
  const borde = (x, z) => ({ sinColision: true, zona: `borde${Math.sign(Math.round(x / 30))}_${Math.sign(Math.round(z / 20))}` });
  let prev = null;
  const tramo = (x, z, rot) => { const n = elegir(prev); prev = n; pieza(n, x, z, rot, borde(x, z)); if (n === 'acantilado_curva') pieza('acantilado_recto_b', x, z, rot + 180, { ...borde(x, z), escala: [1, 0.8, 0.55] }); }; // la curva deja un hueco: un tramo bajo de respaldo lo tapa
  // Cerco de acantilados (afuera del límite: las balas las frena una caja de roca por lado).
  for (let x = -49; x <= 49; x += 8) { tramo(x, -RZ, 0); tramo(x, RZ, 180); }
  for (let z = -23; z <= 23; z += 8) { tramo(-RX, z, 90); tramo(RX, z, 270); }
  for (const [x, z, r] of [[-RX, -RZ, 0], [RX, -RZ, 270], [RX, RZ, 180], [-RX, RZ, 90]]) pieza('acantilado_esquina', x, z, r, borde(x, z));
  for (let n = 0; n < 14; n++) { // segunda fila: mesetas y agujas detrás del cerco
    const lado = n % 4, t = (r2() * 2 - 1) * 0.95;
    const x = lado < 2 ? t * RX : (lado === 2 ? -1 : 1) * (RX + 9 + r2() * 5), z = lado < 2 ? (lado === 0 ? -1 : 1) * (RZ + 8 + r2() * 5) : t * RZ;
    pieza(['meseta', 'meseta_baja', 'aguja', 'meseta'][(r2() * 4) | 0], x, z, r2() * 360, { sinColision: true, zona: 'fondo' });
  }
  const CAJA_ROCA = (x0, z0, x1, z1) => colisionadores.push(G.colisiones.agregarFijo(new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 14, z1)), { material: 'roca' }));
  CAJA_ROCA(-62, -36, 62, -29.5); CAJA_ROCA(-62, 29.5, 62, 36); CAJA_ROCA(-62, -36, -55.5, 36); CAJA_ROCA(55.5, -36, 62, 36);

  // Espolones: norte en x=-30 (desde el cerco hasta z≈-10) y sur en x=+30 (desde el cerco hasta z≈10).
  pieza('meseta', -30, -24, 0); pieza('meseta_baja', -30, -15, 90);
  pieza('meseta', 30, 24, 180); pieza('meseta_baja', 30, 15, 270);
  // Loma central (dos rampas espalda con espalda, cresta a 4 m en z=0): se sube caminando, los bots la rodean.
  pieza('rampa', 6, 4, 0); pieza('rampa', 6, -4, 180);
  // Agujas y rocas (cobertura).
  for (const [x, z, r] of [[-20, -4, 30], [22, -2, 200], [-2, 23, 110], [2, -23, 300], [-42, -20, 60], [42, 20, 240]]) pieza('aguja', x, z, r);
  for (const [x, z, r] of [[-40, 6, 10], [-24, 6, 80], [-36, -8, 140], [-17, -14, 200], [14, -6, 30], [18, 7, 250], [37, -6, 300], [40, 5, 120], [-3, 10, 60], [-2, -9, 170], [12, -27, 20], [-12, 26, 220]])
    pieza('roca_grande', x, z, r);
  for (const [x, z, r] of [[-45, -7, 0], [45, -1, 90], [-27, 10, 45], [27, -10, 200], [-14, 6, 300], [10, 12, 15], [-6, -24, 80], [6, 24, 250]]) pieza('roca_mediana', x, z, r);
  // Utilería del pueblo en las bases (sacos, cajas, barriles).
  const kitP = { kit: 'pueblo' };
  for (const [n, x, z, r] of [['sacos_arena', -42, -2, 90], ['sacos_arena', -42, 2.2, 90], ['cajas_pila', -44, 11, 0], ['barriles', -46, -22, 0], ['caja', -38, -14, 20],
    ['sacos_arena', 42, 2, 270], ['sacos_arena', 42, -2.2, 270], ['cajas_pila', 44, -11, 180], ['barriles', 46, 22, 0], ['caja', 38, 14, 200],
    ['sacos_arena', -16, 2, 0], ['sacos_arena', 18, -10.5, 180], ['barril', -24, -10, 0], ['barril', 26, 12, 0]]) pieza(n, x, z, r, kitP);
  // Camino de tierra del convoy (tramos de 8 m) y señales.
  const tierra = { y: 0.02, sinColision: true, zona: 'ruta' };
  for (let x = -50; x < -10; x += 8) pieza('ruta_recta', x, 16, 90, tierra);
  pieza('ruta_cruce', -10, 16, 0, tierra);
  for (let z = 8; z > -16; z -= 8) pieza('ruta_recta', -10, z, 0, tierra);
  pieza('ruta_cruce', -10, -16, 0, tierra);
  for (let x = -2; x <= 50; x += 8) pieza('ruta_recta', x, -16, 90, tierra);
  pieza('senal', -46, 20.5, 90, { sinColision: true }); pieza('senal', 46, -20.5, 270, { sinColision: true });
  // Arbustos y piedritas sueltas (sin colisión, fuera del camino).
  let s4 = 5; const r4 = () => ((s4 = (s4 * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 60; i++) {
    const x = (r4() - 0.5) * 104, z = (r4() - 0.5) * 52;
    if (!lejosRuta(x, z, 4.6)) continue;
    pieza(r4() < 0.6 ? 'arbusto_seco' : 'roca_chica', x, z, r4() * 360, { sinColision: true, zona: 'suelto' });
  }
  return {
    limites: LIMITES_CANON, colorSuelo: '#D8B48E',
    spawns: {
      aliados: [v(-50, -20), v(-50, -10), v(-50, 0), v(-50, 8), v(-46, 24), v(-44, -25), v(-40, -2)],
      enemigos: [v(50, 20), v(50, 10), v(50, 0), v(50, -7), v(46, -25), v(44, 24), v(40, 2)],
    },
    puntosVehiculo: [
      { pos: v(-47, -14), rot: 90, equipo: 'aliados' }, { pos: v(-47, 5), rot: 90, equipo: 'aliados' },
      { pos: v(47, 14), rot: 270, equipo: 'enemigos' }, { pos: v(47, -5), rot: 270, equipo: 'enemigos' },
    ],
    convoy: { ruta: RUTA, terminales: [{ s: 30, lado: -1 }, { s: 56, lado: 1 }, { s: 100, lado: -1 }], dist: 4.5, reten: 14, retaguardia: 28, /* el cañón es abierto: los defensores arrancan lejos de la escolta */ defensaFinal: [[44, 0], [40, -2], [48, 6]], inicioLado: -1 },
    zonas: [v(-20, 4), v(20, -4), v(-4, 18), v(4, -18), v(-34, 0), v(34, 0), v(-10, 0)],
    zombies: { inicio: v(-12, 2), puntos: [[-50, -20], [50, 20], [-46, 24], [46, -25], [-4, 18], [4, -18], [-30, 4], [30, -4], [-22, 22], [22, -22], [0, 0], [16, 16]].map(([x, z]) => v(x, z)) },
    camaraMenu: { rx: 36, rz: 16, y: 21 },
  };
}
