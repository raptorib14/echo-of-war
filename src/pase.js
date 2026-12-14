// ======================================================================
//  pase.js — [Host] PASE DE BATALLA GRATIS · Temporada 1 «SIROCO» (50 tiers) + NIVELES DE CUENTA (1–100).
//  Diseño y datos de viernes (assets/pase/*.json, FICHA en /workspace/echoofwar/pase_batalla/).
//  · XP = RP 1:1 (enganche en investigacion.js › ganar, sin los motivos 'pase', 'código' y 'regalo') + XP de desafíos.
//    Sandbox no da XP (ganar ya no da RP en Sandbox).
//  · Guardado en localStorage 'eow_pase'. Reclamo manual (RECLAMAR / RECLAMAR TODO). Nada vence.
//  · Recompensas: rp → investigacion.ganar(n,'pase') · vehiculo → investigacion.desbloquear([id]) · el resto
//    (camo, uniforme, emblema, banner, título, trazadora) se guarda en 'desbloqueados' y se equipa.
//  · Camo: material Lambert con proyección cúbica en el espacio del modelo (no en mundo: el soldado se mueve y el
//    patrón "nadaría"), sombreado = camo · clamp(luma(color de vértice)/0,64; 0,62; 1,28). Soldado: solo las partes de
//    uniforme (atributo 'camo' que marca core.js al fusionar). Carabina: luma ≥ umbral. En baja y celular, sin shader:
//    se tiñen los colores de vértice con los tonos del camo (respaldo de la ficha).
//  API (G.pase): listo (Promise), sumarXP(n, motivo), tier, nivel, xpPase, xpCuenta, reclamarTier(k), reclamarNivel(n),
//    reclamarTodo(), pendientes(), equipar(tipo, id), desbloqueado(id), desafios(), abrir(), cerrar().
//  Eventos: 'pase:tier', 'pase:nivel', 'pase:reclamado'.
// ======================================================================
import * as THREE from 'three';

const BASE = 'assets/pase/', CLAVE = 'eow_pase';
export const MOTIVOS_SIN_XP = ['pase', 'código', 'regalo'];
const TIPOS_EQUIPO = ['camo', 'uniforme', 'emblema', 'banner', 'titulo', 'trazadora'];
const NOMBRE_TIPO = { camo: 'CAMO', uniforme: 'UNIFORME', emblema: 'EMBLEMA', banner: 'BANNER', titulo: 'TÍTULO', trazadora: 'TRAZADORA' };
const MODOS_4 = ['tdm', 'convoy', 'zombies', '25v25'], MODOS_5 = [...MODOS_4, 'sandbox'];
const PARTES_CAMO = /_(camisa|pantalon|casco|chaleco|mochila)(_|$)/;
export const esParteCamo = (nombreMaterial) => PARTES_CAMO.test(String(nombreMaterial ?? ''));

const vacio = () => ({ v: 1, temporada: 'temporada_1', xpPase: 0, tiersReclamados: [], xpCuenta: 0, nivelesReclamados: [], prestigio: 0,
  equipo: { camo: null, uniforme: null, emblema: null, banner: null, titulo: null, trazadora: null }, desbloqueados: [],
  desafios: { diarios: { fecha: '', ids: [], prog: {}, hechos: [] }, semanales: { semana: '', ids: [], prog: {}, hechos: [], modos: [] }, temporada: { prog: {}, hechos: [] } },
  rachaVictorias: 0, modosJugados: [], sobrante: 0 });
function sano(g) { // guardado corrupto o viejo → se completa con lo vacío, sin romper el menú
  const b = vacio(); if (!g || typeof g !== 'object') return b;
  const num = (x) => (Number.isFinite(+x) && +x >= 0 ? +x : 0), arr = (x, f = (y) => y) => (Array.isArray(x) ? x.map(f) : []);
  b.xpPase = num(g.xpPase); b.xpCuenta = num(g.xpCuenta); b.prestigio = num(g.prestigio); b.rachaVictorias = num(g.rachaVictorias); b.sobrante = num(g.sobrante);
  b.tiersReclamados = arr(g.tiersReclamados, Number); b.nivelesReclamados = arr(g.nivelesReclamados, Number);
  b.desbloqueados = arr(g.desbloqueados).filter((x) => typeof x === 'string'); b.modosJugados = arr(g.modosJugados).filter((x) => typeof x === 'string');
  for (const t of TIPOS_EQUIPO) b.equipo[t] = typeof g.equipo?.[t] === 'string' ? g.equipo[t] : null;
  const d = g.desafios ?? {};
  if (d.diarios) b.desafios.diarios = { fecha: String(d.diarios.fecha ?? ''), ids: arr(d.diarios.ids), prog: { ...(d.diarios.prog ?? {}) }, hechos: arr(d.diarios.hechos) };
  if (d.semanales) b.desafios.semanales = { semana: String(d.semanales.semana ?? ''), ids: arr(d.semanales.ids), prog: { ...(d.semanales.prog ?? {}) }, hechos: arr(d.semanales.hechos), modos: arr(d.semanales.modos) };
  if (d.temporada) b.desafios.temporada = { prog: { ...(d.temporada.prog ?? {}) }, hechos: arr(d.temporada.hechos) };
  return b;
}
// ---------- fechas y sorteo con semilla ----------
const dos = (n) => String(n).padStart(2, '0');
export const fechaLocal = (d = new Date()) => d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
export function semanaISO(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), dia = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dia);
  const a = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return t.getUTCFullYear() + '-W' + dos(Math.ceil(((t - a) / 864e5 + 1) / 7));
}
function azar(semilla) { let h = 2166136261; for (const c of semilla) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function mezclar(lista, semilla) { const r = azar(semilla), a = [...lista]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function sorteoDiario(pool, fecha, evitar = []) {
  const orden = mezclar(pool, 'd' + fecha), sin = orden.filter((d) => !evitar.includes(d.id)), base = sin.length >= 3 ? sin : orden;
  const elegidos = [base.find((d) => !d.modo || d.modo === 'cualquiera') ?? base[0]];
  for (const d of base) { if (elegidos.length >= 3) break; if (!elegidos.includes(d)) elegidos.push(d); }
  return elegidos.map((d) => d.id);
}
// ---------- camo ----------
const texCamo = new Map();
function texturaCamo(G, id, ruta) {
  if (!texCamo.has(id)) {
    const t = new THREE.TextureLoader().load(ruta); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.name = 'camo_' + id; texCamo.set(id, t);
  }
  return texCamo.get(id);
}
/** Lambert de color por vértice (como materialVertice de core.js) + camo por proyección cúbica en espacio del modelo. */
export function materialCamo(tex, { metrosPorTile = 1, modo = 'atributo', umbral = 0.11, mezcla = 0.92 } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.name = 'camo_' + modo;
  const U = { uCamo: { value: tex }, uEsc: { value: 1 / metrosPorTile }, uMezcla: { value: mezcla }, uUmbral: { value: umbral } };
  m.userData.uniforms = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    const atr = modo === 'atributo';
    sh.vertexShader = (atr ? 'attribute float camo;\nvarying float vCamo;\n' : '') + 'varying vec3 vCP;\nvarying vec3 vCN;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCP = position; vCN = normal;' + (atr ? ' vCamo = camo;' : ''));
    sh.fragmentShader = 'uniform sampler2D uCamo;\nuniform float uEsc;\nuniform float uMezcla;\nuniform float uUmbral;\nvarying vec3 vCP;\nvarying vec3 vCN;\n' + (atr ? 'varying float vCamo;\n' : '') +
      sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' +
      '  { vec3 cs = pow(max(vColor.rgb, vec3(0.0)), vec3(1.0 / 2.2)); float l = dot(cs, vec3(0.299, 0.587, 0.114));\n' +
      '    float mk = ' + (atr ? 'step(0.5, vCamo)' : 'step(uUmbral, l)') + ';\n' +
      '    vec3 n = abs(vCN); vec2 uv = (n.x > n.y && n.x > n.z) ? vCP.zy : ((n.y > n.z) ? vCP.xz : vCP.xy);\n' +
      '    vec3 c = texture2D(uCamo, uv * uEsc).rgb * clamp(l / 0.64, 0.62, 1.28);\n' +
      '    diffuseColor.rgb = mix(diffuseColor.rgb, c, mk * uMezcla); }');
  };
  m.customProgramCacheKey = () => 'eow_camo_' + modo;
  return m;
}
/** Respaldo sin shader (baja / celular): tiñe una copia de la geometría con tonos[0] (claro) y tonos[1] (medio). */
function teñirGeometria(geo, tonos, { modo = 'atributo', umbral = 0.11, mezcla = 0.92 } = {}) {
  const g = geo.clone(), col = g.attributes.color, mk = g.attributes.camo, c0 = new THREE.Color(tonos[0]), c1 = new THREE.Color(tonos[1]), c = new THREE.Color(), s = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i)); s.copy(c).convertLinearToSRGB(); const l = 0.299 * s.r + 0.587 * s.g + 0.114 * s.b;
    const ok = modo === 'atributo' ? (mk ? mk.getX(i) > 0.5 : false) : l >= umbral;
    if (!ok) continue;
    const f = Math.min(1.28, Math.max(0.62, l / 0.64)), t = (l > 0.5 ? c0 : c1);
    col.setXYZ(i, c.r + (t.r * f - c.r) * mezcla, c.g + (t.g * f - c.g) * mezcla, c.b + (t.b * f - c.b) * mezcla);
  }
  col.needsUpdate = true; return g;
}

export function crearPase(G) {
  const $ = (id) => document.getElementById(id);
  const I = () => G.investigacion;
  const chico = !!G.tactil; // en celular: íconos y emblemas de 128 px
  let datos = vacio();
  try { datos = sano(JSON.parse(localStorage.getItem(CLAVE) ?? 'null')); } catch { datos = vacio(); }
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* sin almacenamiento */ } };
  let T = null, N = null, C = null; // temporada, niveles, catálogo
  let xpPartida = 0, tierInicio = 0, nivelInicio = 1;

  const ruta = (r, carpeta = 'iconos') => { if (!r) return ''; const n = r.split('/').pop().replace(/\.png$/, '.webp'); return BASE + (chico && (carpeta === 'iconos' || carpeta === 'emblemas') ? carpeta + '128' : carpeta) + '/' + n; };
  const icono = (rec) => ruta(rec.icono, 'iconos');
  const cat = (id) => C?.recompensas?.[id] ?? null;
  const def = (rec) => ({ ...rec, ...(cat(rec.id) ?? {}) });
  const tierDe = (xp) => { if (!T) return 0; let k = 0; for (const t of T.tiers) if (xp >= t.xpAcumulado) k = t.tier; return k; };
  const nivelDe = (xp) => { if (!N) return 1; let n = 1; for (const x of N.niveles) if (xp >= x.xpAcumulado) n = x.nivel; return n; };
  const xpTier50 = () => T?.tiers[T.tiers.length - 1].xpAcumulado ?? 25700;

  // ---------- desafíos ----------
  function refrescarDesafios() {
    if (!T) return;
    const hoy = fechaLocal(), d = datos.desafios.diarios;
    if (d.fecha !== hoy) { const ayer = fechaLocal(new Date(Date.now() - 864e5)); datos.desafios.diarios = { fecha: hoy, ids: sorteoDiario(T.desafios.diarios.pool, hoy, sorteoDiario(T.desafios.diarios.pool, ayer)), prog: {}, hechos: [] }; guardar(); }
    const sem = semanaISO(), s = datos.desafios.semanales;
    if (s.semana !== sem) { datos.desafios.semanales = { semana: sem, ids: mezclar(T.desafios.semanales.pool, 's' + sem).slice(0, 3).map((x) => x.id), prog: {}, hechos: [], modos: [] }; guardar(); }
  }
  function activos() { // [{ d, grupo, estado }]
    if (!T) return [];
    refrescarDesafios();
    const D = datos.desafios, por = (pool, ids) => ids.map((id) => pool.find((x) => x.id === id)).filter(Boolean);
    return [...por(T.desafios.diarios.pool, D.diarios.ids).map((d) => ({ d, g: D.diarios, grupo: 'diarios' })),
      ...por(T.desafios.semanales.pool, D.semanales.ids).map((d) => ({ d, g: D.semanales, grupo: 'semanales' })),
      ...T.desafios.temporada.lista.map((d) => ({ d, g: D.temporada, grupo: 'temporada' }))];
  }
  const modoOk = (d, modo) => !d.modo || d.modo === 'cualquiera' || d.modo.split('/').includes(modo);
  /** evento: nombre de la ficha · cant: cuánto suma · max: el progreso es el máximo (oleada_max, racha, modos) */
  function avanzar(evento, cant = 1, { max = false, conSandbox = false } = {}) {
    const modo = G.modo;
    if (modo === 'sandbox' && !conSandbox) return;
    let cambio = false;
    for (const { d, g } of activos()) {
      if (d.evento !== evento || g.hechos.includes(d.id) || !modoOk(d, modo)) continue;
      const antes = g.prog[d.id] ?? 0, ahora = Math.min(d.meta, max ? Math.max(antes, cant) : antes + cant);
      if (ahora === antes) continue;
      g.prog[d.id] = ahora; cambio = true;
      if (ahora >= d.meta) { g.hechos.push(d.id); xpDirecto(d.xp, 'desafío'); if (G.estado === 'jugando') G.hud?.mensaje('DESAFÍO COMPLETADO · ' + d.nombre + ' · +' + d.xp + ' XP', 2.6); G.emit('pase:desafio', { id: d.id, xp: d.xp }); }
    }
    if (cambio) { guardar(); pintarMenu(); }
  }
  const EV_MOTIVO = { bajas: () => (G.modo === 'zombies' ? 'baja_zombi' : 'baja'), cabezas: () => 'cabeza', asistencias: () => 'asistencia', 'vehículos': () => 'vehiculo', terminales: () => 'terminal', oleadas: () => 'oleada' };

  // ---------- XP ----------
  function xpDirecto(n, motivo) {
    const t0 = tierDe(datos.xpPase), n0 = nivelDe(datos.xpCuenta);
    datos.xpPase += n; datos.xpCuenta += n; xpPartida += n; guardar();
    const t1 = tierDe(datos.xpPase), n1 = nivelDe(datos.xpCuenta);
    if (t1 > t0) { G.emit('pase:tier', { tier: t1, antes: t0 }); if (G.estado === 'jugando') G.hud?.mensaje('¡TIER ' + t1 + '!', 2.2); }
    if (n1 > n0) { G.emit('pase:nivel', { nivel: n1, antes: n0 }); if (G.estado === 'jugando' && t1 === t0) G.hud?.mensaje('¡NIVEL ' + n1 + '!', 2.2); }
    pintarMenu();
  }
  /** Enganche desde investigacion.ganar(n, motivo): 1 XP por RP, salvo pase / código / regalo. */
  function sumarXP(n, motivo = '') {
    if (!(n > 0) || MOTIVOS_SIN_XP.includes(motivo)) return;
    if (G.modo === 'sandbox' || G.partida?.modo === 'sandbox') return;
    xpDirecto(n, motivo);
    const ev = EV_MOTIVO[motivo]?.(); if (ev) avanzar(ev, 1);
    if (motivo === 'victoria') { avanzar('victoria', 1); if (G.modo === 'convoy') avanzar('victoria_convoy', 1); }
    if (motivo === 'participación') { avanzar('partida', 1); if (G.modo === '25v25') avanzar('partida_25v25', 1); }
  }

  // ---------- eventos del juego que no pasan por RP ----------
  G.on('zombi:oleada', ({ oleada }) => { if (G.modo === 'zombies') avanzar('oleada_max', oleada, { max: true }); });
  G.on('muerte', ({ objetivo, atacante }) => { // baja desde un vehículo (dato nuevo: el jugador iba arriba de uno)
    const yo = G.jugador; if (!yo || atacante !== yo || objetivo === yo || objetivo?.esVehiculo || !yo.enVehiculo || G.estado !== 'jugando') return;
    if (objetivo.esZombi || (objetivo.equipo && objetivo.equipo !== yo.equipo)) avanzar('baja_en_vehiculo', 1);
  });
  G.on('partida:fin', ({ ganador }) => { // racha de victorias (dato nuevo, guardado)
    const modo = G.modo; if (modo === 'sandbox' || modo === 'zombies' || ganador === 'zombies') return;
    datos.rachaVictorias = ganador === 'aliados' ? datos.rachaVictorias + 1 : 0; guardar();
    if (datos.rachaVictorias > 0) avanzar('victorias_seguidas', datos.rachaVictorias, { max: true });
  });
  /** Lo llama main.js al arrancar una partida: modos jugados, XP de la partida y camo puesto. */
  function alIniciar(modo) {
    xpPartida = 0; tierInicio = tierDe(datos.xpPase); nivelInicio = nivelDe(datos.xpCuenta);
    if (MODOS_5.includes(modo) && !datos.modosJugados.includes(modo)) datos.modosJugados.push(modo);
    refrescarDesafios(); const s = datos.desafios.semanales;
    if (MODOS_4.includes(modo) && !s.modos.includes(modo)) s.modos.push(modo);
    guardar();
    avanzar('modos_distintos', s.modos.length, { max: true });
    avanzar('modos_distintos_5', datos.modosJugados.length, { max: true, conSandbox: true });
    aplicarCamos();
  }
  function lineaFin() {
    const t = tierDe(datos.xpPase), n = nivelDe(datos.xpCuenta);
    return '+' + xpPartida + ' XP DE PASE · TIER ' + tierInicio + (t > tierInicio ? ' ▸ ' + t : '') + ' · NIVEL ' + nivelInicio + (n > nivelInicio ? ' ▸ ' + n : '') + (pendientes() ? ' · ' + pendientes() + ' PARA RECLAMAR' : '');
  }

  // ---------- recompensas ----------
  function otorgar(rec) {
    const r = def(rec);
    if (r.tipo === 'rp') I().ganar(r.cantidad, 'pase');
    else if (r.tipo === 'vehiculo') I().desbloquear([r.vehiculoId ?? r.id.replace(/^vehiculo_/, '')]);
    else if (!datos.desbloqueados.includes(r.id)) datos.desbloqueados.push(r.id);
  }
  const sobranteDisp = () => { if (!T) return 0; const s = T.sobrante; return Math.max(0, Math.min(s.maxVeces, Math.floor(Math.max(0, datos.xpPase - xpTier50()) / s.cadaXp)) - datos.sobrante); };
  function reclamarTier(k, mostrar = false) {
    if (!T || k < 1 || k > tierDe(datos.xpPase) || datos.tiersReclamados.includes(k)) return false;
    const t = T.tiers[k - 1]; datos.tiersReclamados.push(k); for (const r of t.recompensas) otorgar(r); guardar();
    if (mostrar) ventana('TIER ' + k, t.recompensas);
    G.emit('pase:reclamado', { tipo: 'tier', n: k, recompensas: t.recompensas.map((r) => r.id) }); pintarMenu(); return true;
  }
  function reclamarNivel(n, mostrar = false) {
    if (!N || n < 1 || n > nivelDe(datos.xpCuenta) || datos.nivelesReclamados.includes(n)) return false;
    const x = N.niveles[n - 1]; datos.nivelesReclamados.push(n); for (const r of x.recompensas) otorgar(r); guardar();
    if (mostrar) ventana('NIVEL DE CUENTA ' + n, x.recompensas);
    G.emit('pase:reclamado', { tipo: 'nivel', n, recompensas: x.recompensas.map((r) => r.id) }); pintarMenu(); return true;
  }
  function reclamarSobrante(mostrar = false) { const k = sobranteDisp(); if (!k) return 0; datos.sobrante += k; I().ganar(T.sobrante.recompensa.cantidad * k, 'pase'); guardar(); if (mostrar) ventana('BONUS PASADO EL TIER 50', [{ ...T.sobrante.recompensa, cantidad: T.sobrante.recompensa.cantidad * k }]); return k; }
  function pendientes() {
    if (!T || !N) return 0; let p = 0;
    for (let k = 1; k <= tierDe(datos.xpPase); k++) if (!datos.tiersReclamados.includes(k)) p++;
    for (let n = 1; n <= nivelDe(datos.xpCuenta); n++) if (!datos.nivelesReclamados.includes(n)) p++;
    return p + sobranteDisp();
  }
  function reclamarTodo(mostrar = false) {
    let c = 0; const recibidas = [];
    for (let k = 1; k <= tierDe(datos.xpPase); k++) if (!datos.tiersReclamados.includes(k) && reclamarTier(k)) { c++; recibidas.push(...T.tiers[k - 1].recompensas); }
    for (let n = 1; n <= nivelDe(datos.xpCuenta); n++) if (!datos.nivelesReclamados.includes(n) && reclamarNivel(n)) { c++; recibidas.push(...N.niveles[n - 1].recompensas); }
    const sob = sobranteDisp(); if (sob) { reclamarSobrante(); c += sob; for (let i = 0; i < sob; i++) recibidas.push(T.sobrante.recompensa); }
    pintarMenu(); if (mostrar && recibidas.length) ventana('RECLAMAR TODO', recibidas); return c;
  }
  /** [Host] ventana ¡RECIBISTE! con estas recompensas del pase. Los RP se juntan en una sola tarjeta con la suma. */
  function ventana(origen, recs) {
    const items = []; let rp = 0, rpIcono = null;
    for (const rec of recs) {
      const r = def(rec);
      if (r.tipo === 'rp') { rp += +r.cantidad || 0; rpIcono ??= icono(r); continue; }
      const it = { id: r.id, icono: icono(r), nombre: r.nombre, tipo: r.tipo, cantidad: r.cantidad };
      if (TIPOS_EQUIPO.includes(r.tipo)) it.equipar = { tipo: r.tipo, id: r.id };
      items.push(it);
    }
    if (rp > 0) items.push({ id: 'rp', icono: rpIcono, nombre: rp + ' RP', tipo: 'rp', cantidad: rp });
    G.recompensa?.mostrar({ origen, items });
  }


  // ---------- equipar ----------
  function equipar(tipo, id) {
    if (!TIPOS_EQUIPO.includes(tipo)) return false;
    if (id !== null && (!datos.desbloqueados.includes(id) || def({ id }).tipo !== tipo)) return false;
    datos.equipo[tipo] = id; guardar();
    if (tipo === 'trazadora') aplicarTrazadora();
    if (tipo === 'camo' || tipo === 'uniforme') aplicarCamos();
    pintarMenu(); return true;
  }
  function aplicarTrazadora() { const id = datos.equipo.trazadora; G.efectos?.colorPropio?.(id ? def({ id }).color ?? null : null); }
  const sinShader = () => G.calidad === 'baja';
  function ponerCamo(malla, camo, opts) {
    if (!malla) return;
    malla.userData.orig ??= { geometry: malla.geometry, material: malla.material };
    const o = malla.userData.orig;
    if (malla.userData.camoGeo) { malla.userData.camoGeo.dispose(); malla.userData.camoGeo = null; }
    if (malla.material !== o.material) { malla.material.dispose(); }
    malla.geometry = o.geometry; malla.material = o.material;
    if (!camo) { malla.userData.camo = null; return; }
    if (sinShader()) { const g = teñirGeometria(o.geometry, camo.tonos, opts); malla.geometry = g; malla.userData.camoGeo = g; }
    else malla.material = materialCamo(texturaCamo(G, camo.id, ruta(camo.textura, 'camos')), opts);
    malla.userData.camo = camo.id;
  }
  function aplicarCamos() {
    const j = G.jugador; if (!j?.modelo || !C) return;
    const camo = datos.equipo.camo ? def({ id: datos.equipo.camo }) : null, uni = datos.equipo.uniforme ? def({ id: datos.equipo.uniforme }) : null;
    const delSoldado = uni ?? camo, esc = (c, k) => c?.escalaMetros?.[k] ?? T?.camoReglas?.escalaMetrosPorTile?.[k] ?? 1;
    ponerCamo(j.modelo.getObjectByName('cuerpo_fusionado'), delSoldado, { metrosPorTile: esc(delSoldado, 'soldado'), modo: 'atributo', mezcla: delSoldado?.mezcla ?? 0.92 });
    ponerCamo(j.modelo.getObjectByName('rifle'), camo, { metrosPorTile: esc(camo, 'carabina'), modo: 'luma', umbral: 0.11, mezcla: camo?.mezcla ?? 0.92 });
  }

  // ---------- menú: perfil (emblema, banner, título) y botón ----------
  function pintarMenu() {
    const b = $('btn-pase'); if (!b) return;
    const p = pendientes(); b.classList.toggle('aviso', p > 0); b.querySelector('[data-pend]') && (b.querySelector('[data-pend]').textContent = p ? String(p) : '');
    const tier = $('pase-menu-tier'); if (tier) tier.textContent = 'TIER ' + tierDe(datos.xpPase);
    const perfil = $('perfil-menu'); if (!perfil || !C) return;
    const e = datos.equipo, em = e.emblema ? def({ id: e.emblema }) : null, ba = e.banner ? def({ id: e.banner }) : null, ti = e.titulo ? def({ id: e.titulo }) : null;
    perfil.style.backgroundImage = ba ? 'url(' + ruta(ba.arte, 'banners') + ')' : '';
    perfil.classList.toggle('con-banner', !!ba);
    perfil.querySelector('.p-emb').innerHTML = em ? '<img src="' + ruta(em.arte, 'emblemas') + '" alt="">' : '<span class="sin">★</span>';
    perfil.querySelector('.p-tit').textContent = ti ? ti.texto : 'SIN TÍTULO';
    perfil.querySelector('.p-niv').textContent = 'NIVEL ' + nivelDe(datos.xpCuenta);
  }

  // ---------- pantalla ----------
  let pestana = 'pase';
  const RZ = (r) => T?.rarezas?.[r] ?? { nombre: '', color: '#ABA77E', pips: 1 };
  const pips = (r) => '♦'.repeat(RZ(r).pips);
  function tarjetaTier(t) {
    const tierAct = tierDe(datos.xpPase), rec = datos.tiersReclamados.includes(t.tier), ok = t.tier <= tierAct;
    const estado = rec ? 'reclamado' : ok ? 'reclamar' : t.tier === tierAct + 1 ? 'curso' : 'bloqueado';
    const txt = { reclamado: 'RECLAMADO', reclamar: '¡RECLAMAR!', curso: 'EN CURSO', bloqueado: 'BLOQUEADO' }[estado];
    const r0 = t.recompensas[0];
    return '<div class="ptier ' + estado + (t.hito ? ' hito' : '') + '" data-tier="' + t.tier + '" style="--rz:' + RZ(t.rareza).color + '">' +
      '<div class="pt-cab">TIER ' + t.tier + (t.hito ? ' <b>★ HITO</b>' : '') + '</div>' +
      '<div class="pt-iconos">' + t.recompensas.slice(0, t.hito ? 2 : 1).map((r) => '<img src="' + icono(r) + '" alt="" loading="lazy" draggable="false">').join('') + (t.recompensas.length > (t.hito ? 2 : 1) ? '<i>+' + (t.recompensas.length - (t.hito ? 2 : 1)) + '</i>' : '') + '</div>' +
      '<div class="pt-nom">' + r0.nombre + '</div><div class="pt-rz">' + RZ(t.rareza).nombre + ' ' + pips(t.rareza) + '</div>' +
      '<button class="pt-est" ' + (estado === 'reclamar' ? '' : 'disabled') + '>' + txt + '</button></div>';
  }
  function vistaPase() {
    const xp = datos.xpPase, k = tierDe(xp), sig = T.tiers[k] ?? null, base = k ? T.tiers[k - 1].xpAcumulado : 0;
    const prox = T.tiers.find((t) => t.hito && t.tier > k) ?? T.tiers[T.tiers.length - 1];
    const hito = '<div class="p-hito" style="--rz:' + RZ(prox.rareza).color + '"><small>PRÓXIMO HITO · TIER ' + prox.tier + '</small><div class="ph-iconos">' + prox.recompensas.map((r) => '<img src="' + icono(r) + '" alt="" draggable="false" title="' + r.nombre + '">').join('') + '</div><b>' + prox.recompensas[0].nombre + '</b><span>' + RZ(prox.rareza).nombre + ' ' + pips(prox.rareza) + (prox.tier > k ? ' · FALTAN ' + (prox.xpAcumulado - xp) + ' XP' : '') + '</span></div>';
    const sob = k >= 50 ? '<div class="ptier ' + (sobranteDisp() ? 'reclamar' : 'curso') + '" data-sobrante="1"><div class="pt-cab">+50</div><div class="pt-iconos"><img src="' + icono(T.sobrante.recompensa) + '" alt=""></div><div class="pt-nom">' + T.sobrante.recompensa.nombre + ' C/1000 XP</div><div class="pt-rz">' + datos.sobrante + '/' + T.sobrante.maxVeces + '</div><button class="pt-est" ' + (sobranteDisp() ? '' : 'disabled') + '>' + (sobranteDisp() ? '¡RECLAMAR! (' + sobranteDisp() + ')' : 'EN CURSO') + '</button></div>' : '';
    return hito + '<div class="p-riel" id="pase-riel">' + T.tiers.map(tarjetaTier).join('') + sob + '</div>';
  }
  function vistaNiveles() {
    const n = nivelDe(datos.xpCuenta);
    return '<div class="p-niveles">' + N.niveles.map((x) => {
      const r = x.recompensas.find((y) => y.tipo !== 'rp') ?? x.recompensas[0], rec = datos.nivelesReclamados.includes(x.nivel), ok = x.nivel <= n;
      return '<button class="pnivel ' + (rec ? 'reclamado' : ok ? 'reclamar' : 'bloqueado') + (r.tipo !== 'rp' ? ' grande' : '') + '" data-nivel="' + x.nivel + '" style="--rz:' + RZ(x.rareza).color + '" title="NIVEL ' + x.nivel + ' · ' + x.recompensas.map((y) => y.nombre).join(' + ') + '"' + (ok && !rec ? '' : ' disabled') + '><img src="' + icono(r) + '" alt="" loading="lazy" draggable="false"><b>' + x.nivel + '</b></button>';
    }).join('') + '</div>';
  }
  function vistaDesafios() {
    const grupos = { diarios: 'DIARIOS · SE RENUEVAN A LAS 00:00', semanales: 'SEMANALES · SE RENUEVAN EL LUNES', temporada: 'DE TEMPORADA' };
    const A = activos();
    return '<div class="p-desafios">' + Object.entries(grupos).map(([g, tit]) => '<div class="pd-col"><h3>' + tit + '</h3>' + A.filter((a) => a.grupo === g).map(({ d, g: gg }) => {
      const p = gg.prog[d.id] ?? 0, h = gg.hechos.includes(d.id);
      return '<div class="pdes' + (h ? ' hecho' : '') + '" data-desafio="' + d.id + '"><div><b>' + d.nombre + '</b><span>' + d.texto + '</span><i><u style="width:' + Math.round(100 * Math.min(1, p / d.meta)) + '%"></u></i></div><em>' + (h ? '✔' : p + '/' + d.meta) + '<small>+' + d.xp + ' XP</small></em></div>';
    }).join('') + '</div>').join('') + '</div>';
  }
  function vistaEquipo() {
    return '<div class="p-equipo">' + TIPOS_EQUIPO.map((tipo) => {
      const mios = datos.desbloqueados.map((id) => def({ id })).filter((r) => r.tipo === tipo);
      return '<div class="pe-fila"><h3>' + NOMBRE_TIPO[tipo] + '</h3><div class="pe-items"><button class="pe-item' + (!datos.equipo[tipo] ? ' puesto' : '') + '" data-equipar="' + tipo + '" data-id="">NINGUNO</button>' +
        (mios.length ? mios.map((r) => '<button class="pe-item' + (datos.equipo[tipo] === r.id ? ' puesto' : '') + '" data-equipar="' + tipo + '" data-id="' + r.id + '" title="' + r.nombre + '" style="--rz:' + RZ(r.rareza).color + '"><img src="' + icono(r) + '" alt="" loading="lazy" draggable="false"></button>').join('') : '<span class="pe-vacio">TODAVÍA NO GANASTE NINGUNO</span>') + '</div></div>';
    }).join('') + '</div>';
  }
  function pintar() {
    if (!T || !N) return;
    const xp = datos.xpPase, k = tierDe(xp), base = k ? T.tiers[k - 1].xpAcumulado : 0, sig = T.tiers[k];
    const nec = sig ? sig.xpParaEsteTier : 0, act = sig ? xp - base : 0;
    $('pase-tier').textContent = k; $('pase-xp').textContent = sig ? act + ' / ' + nec + ' XP' : 'TIER MÁXIMO · ' + (xp - xpTier50()) + ' XP EXTRA';
    $('pase-barra').style.width = (sig ? Math.round(100 * act / nec) : 100) + '%';
    $('pase-total').textContent = k + ' DE 50 TIERS · XP TOTAL ' + xp.toLocaleString('es-AR') + ' DE ' + xpTier50().toLocaleString('es-AR');
    const nv = nivelDe(datos.xpCuenta), sn = N.niveles[nv];
    $('pase-nivel').textContent = 'NIVEL ' + nv + (sn ? ' · ' + (datos.xpCuenta - N.niveles[nv - 1].xpAcumulado) + '/' + sn.xpParaEsteNivel + ' XP' : ' · MÁXIMO');
    for (const b of document.querySelectorAll('#pase-tabs button')) b.classList.toggle('activa', b.dataset.tab === pestana);
    const cuerpo = $('pase-cuerpo');
    cuerpo.innerHTML = pestana === 'pase' ? vistaPase() : pestana === 'niveles' ? vistaNiveles() : pestana === 'desafios' ? vistaDesafios() : vistaEquipo();
    cuerpo.dataset.tab = pestana;
    const p = pendientes(); const bt = $('pase-reclamar-todo'); bt.textContent = 'RECLAMAR TODO (' + p + ')'; bt.disabled = !p;
    if (pestana === 'pase') { const riel = $('pase-riel'), obj = riel.querySelector('.ptier.reclamar') ?? riel.querySelector('.ptier.curso'); if (obj) riel.scrollLeft = Math.max(0, obj.offsetLeft - riel.clientWidth * 0.25); }
  }
  const el = $('pase');
  el?.addEventListener('click', (ev) => {
    const t = ev.target.closest('button'); if (!t || t.disabled) return;
    if (t.dataset.tab) { pestana = t.dataset.tab; pintar(); return; }
    const card = t.closest('.ptier');
    if (card?.dataset.tier) { reclamarTier(+card.dataset.tier, true); pintar(); return; }
    if (card?.dataset.sobrante) { reclamarSobrante(true); pintar(); return; }
    if (t.dataset.nivel) { reclamarNivel(+t.dataset.nivel, true); pintar(); return; }
    if (t.dataset.equipar) { equipar(t.dataset.equipar, t.dataset.id || null); pintar(); return; }
  });
  function abrir() { $('menu').classList.remove('visible'); el.classList.add('visible'); pintar(); }
  function cerrar() { el.classList.remove('visible'); $('menu').classList.add('visible'); pintarMenu(); }
  $('btn-pase')?.addEventListener('click', abrir);
  $('pase-volver')?.addEventListener('click', cerrar);
  $('pase-reclamar-todo')?.addEventListener('click', () => { reclamarTodo(true); pintar(); });
  $('perfil-menu')?.addEventListener('click', () => { pestana = 'equipo'; abrir(); });

  // ---------- carga de datos ----------
  const listo = Promise.all(['pase_temporada1.json', 'niveles_cuenta.json', 'catalogo_recompensas.json'].map((f) => fetch(BASE + f).then((r) => r.json())))
    .then(([t, n, c]) => { T = t; N = n; C = c; refrescarDesafios(); aplicarTrazadora(); pintarMenu(); return true; })
    .catch((e) => { console.warn('pase: no se pudieron cargar los datos', e); return false; });

  const api = {
    listo, sumarXP, alIniciar, lineaFin, reclamarTier, reclamarNivel, reclamarTodo, pendientes, equipar, abrir, cerrar, aplicarCamos,
    get tier() { return tierDe(datos.xpPase); }, get nivel() { return nivelDe(datos.xpCuenta); },
    get xpPase() { return datos.xpPase; }, get xpCuenta() { return datos.xpCuenta; }, get equipo() { return { ...datos.equipo }; },
    desbloqueado: (id) => datos.desbloqueados.includes(id), desafios: () => activos().map(({ d, g, grupo }) => ({ id: d.id, grupo, evento: d.evento, meta: d.meta, xp: d.xp, prog: g.prog[d.id] ?? 0, hecho: g.hechos.includes(d.id) })),
    get datos() { return structuredClone(datos); }, get temporada() { return T?.temporada ?? null; },
  };
  G.pase = api;
  return api;
}
