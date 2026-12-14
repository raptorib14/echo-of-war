// ======================================================================
//  investigacion.js — árbol de investigación de vehículos (estilo War Thunder).
//  · Solo el TODOTERRENO viene desbloqueado. Lo demás se investiga gastando puntos de
//    investigación (RP) que se ganan jugando: bajas, asistencias, vehículos destruidos,
//    victorias, oleadas de Zombies.
//  · Cada nodo tiene un costo en RP y depende del anterior de su rama.
//  · Se guarda en localStorage (clave eow_invest). Para pruebas: ?desbloquear=todo (solo esa sesión,
//    sin guardar) o G.investigacion.reiniciar() / botón REINICIAR de la pantalla.
//  API (G.investigacion): rp, investigados, estado(id), puedeUsar(id), investigar(id), ganar(n, motivo),
//    resumenPartida(), reiniciar(), vehiculos (lista de nodos), RECOMPENSAS. Eventos: 'investigacion:rp',
//    'investigacion:desbloqueado'.
// ======================================================================
import { NODOS_PHANOX } from './vehiculos-phanox.js'; // [Host] todos los vehículos del paquete PHANOX
const CLAVE = 'eow_invest';

/** Nodos del árbol. `id` coincide con la clave de TIPOS en vehiculos.js. (`futuro: true` = todavía no existe el modelo; hoy no hay ninguno.) */
export const NODOS = [
  { id: 'todoterreno', nombre: 'TODOTERRENO', rama: 'RUEDAS', req: null, costo: 0, base: true },
  { id: 'camion_artillado', nombre: 'CAMIÓN ARTILLADO', rama: 'RUEDAS', req: 'todoterreno', costo: 1400 },
  { id: 'tanque', nombre: 'TANQUE', rama: 'BLINDADOS', req: 'todoterreno', costo: 600 },
  { id: 'tanque_pesado', nombre: 'TANQUE PESADO', rama: 'BLINDADOS', req: 'tanque', costo: 1800 },
  // [Host] Vehículos 3 (modelos del paquete PHANOX). Costos: el ligero es el paso barato después del todoterreno;
  // el APC sigue al camión; el antiaéreo pide el ligero; los aéreos son la rama cara (heli → avión).
  { id: 'blindado', nombre: 'BLINDADO DE TRANSPORTE', rama: 'RUEDAS', req: 'camion_artillado', costo: 1600 },
  { id: 'tanque_ligero', nombre: 'TANQUE LIGERO', rama: 'LIGEROS', req: 'todoterreno', costo: 450 },
  { id: 'antiaereo', nombre: 'ANTIAÉREO', rama: 'LIGEROS', req: 'tanque_ligero', costo: 1300 },
  { id: 'helicoptero', nombre: 'HELICÓPTERO DE ATAQUE', rama: 'AÉREOS', req: 'todoterreno', costo: 2200 },
  { id: 'avion', nombre: 'AVIÓN DE ATAQUE', rama: 'AÉREOS', req: 'helicoptero', costo: 3000 },
];
NODOS.push(...NODOS_PHANOX);

/** Cuánto vale cada cosa. Una partida de TDM normal (≈8 bajas, victoria) ronda 250–300 RP: el segundo vehículo cuesta 2–3 partidas. */
export const RECOMPENSAS = {
  terminal: 25, // Convoy: terminal hackeada por tu equipo
  baja: 10, cabeza: 5, asistencia: 5, vehiculo: 40, victoria: 150, partida: 30,
  zombiBaja: 4, zombiCabeza: 3, oleada: 40,
};

export function crearInvestigacion(G) {
  const params = new URLSearchParams(location.search);
  const todo = params.get('desbloquear') === 'todo';
  let datos = { rp: 0, total: 0, ok: ['todoterreno'] };
  try { const g = JSON.parse(localStorage.getItem(CLAVE) ?? 'null'); if (g && Array.isArray(g.ok)) datos = { rp: +g.rp || 0, total: +g.total || 0, ok: [...new Set(['todoterreno', ...g.ok])] }; } catch { /* datos corruptos: se empieza de cero */ }
  if (params.get('invreset') === '1') { datos = { rp: 0, total: 0, ok: ['todoterreno'] }; }
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* sin almacenamiento */ } };
  if (params.get('invreset') === '1') guardar();
  const nodo = (id) => NODOS.find((n) => n.id === id);
  const partida = { rp: 0, detalle: {} };

  const I = {
    NODOS, vehiculos: NODOS, RECOMPENSAS,
    get rp() { return datos.rp; },
    get total() { return datos.total; },
    get investigados() { return todo ? NODOS.filter((n) => !n.futuro).map((n) => n.id) : [...datos.ok]; },
    /** 'investigado' | 'disponible' (requisito cumplido) | 'bloqueado' | 'futuro' */
    estado(id) {
      const n = nodo(id); if (!n) return 'bloqueado';
      if (n.futuro) return 'futuro';
      if (n.base || todo || datos.ok.includes(id)) return 'investigado';
      return !n.req || I.estado(n.req) === 'investigado' ? 'disponible' : 'bloqueado';
    },
    /** En Sandbox todo lo que existe se puede usar (sin tocar el progreso guardado). */
    puedeUsar(id, modo = G.modo) { if (modo === 'sandbox') { const n = nodo(id); return !!n && !n.futuro; } return I.estado(id) === 'investigado'; },
    puedeInvestigar(id) { const n = nodo(id); return !!n && I.estado(id) === 'disponible' && datos.rp >= n.costo; },
    investigar(id) {
      const n = nodo(id); if (!n || !I.puedeInvestigar(id)) return false;
      datos.rp -= n.costo; datos.ok.push(id); guardar();
      G.emit('investigacion:desbloqueado', { id, nodo: n }); G.emit('investigacion:rp', { rp: datos.rp, delta: -n.costo, motivo: `investigar ${n.nombre}` });
      return true;
    },
    ganar(n, motivo = '') {
      if (!(n > 0)) return;
      if (G.partida?.modo === 'sandbox' && !['regalo', 'pase', 'código'].includes(motivo)) return; // en Sandbox no se gana RP (salvo regalos, canjes y el pase)
      datos.rp += n; datos.total += n; partida.rp += n; partida.detalle[motivo] = (partida.detalle[motivo] ?? 0) + n; guardar();
      G.emit('investigacion:rp', { rp: datos.rp, delta: n, motivo });
      if (!['pase', 'código', 'regalo'].includes(motivo)) G.pase?.sumarXP(n, motivo); // [Host · pase] XP de pase = RP 1:1
    },
    /** RP ganados en la partida actual y su desglose. */
    resumenPartida() { return { rp: partida.rp, detalle: { ...partida.detalle } }; },
    nuevaPartida() { partida.rp = 0; partida.detalle = {}; },
    /** [Host] Códigos de canje: desbloquea estos ids de forma permanente (se guarda). Devuelve cuántos eran nuevos. */
    desbloquear(ids) {
      const nuevos = ids.filter((id) => nodo(id) && !nodo(id).futuro && !datos.ok.includes(id));
      if (!nuevos.length) return 0;
      datos.ok.push(...nuevos); guardar();
      for (const id of nuevos) G.emit('investigacion:desbloqueado', { id, nodo: nodo(id) });
      G.emit('investigacion:rp', { rp: datos.rp, delta: 0, motivo: 'código' });
      return nuevos.length;
    },
    reiniciar() { datos = { rp: 0, total: 0, ok: ['todoterreno'] }; guardar(); G.emit('investigacion:rp', { rp: 0, delta: 0, motivo: 'reinicio' }); },
    /** Solo para pruebas y depuración: regala RP. */
    regalar(n) { I.ganar(n, 'regalo'); },
  };

  // ---------- RP por jugar ----------
  const dano = new Map(); // actor -> { t, hasta } último daño del jugador, para las asistencias
  G.on('danio', ({ objetivo, atacante }) => {
    if (atacante === G.jugador && objetivo !== G.jugador && !objetivo.esVehiculo) dano.set(objetivo, G.reloj ?? performance.now() / 1000);
  });
  G.on('muerte', ({ objetivo, atacante, zona }) => {
    if (G.estado !== 'jugando' || !G.partida) return;
    const yo = G.jugador; if (!yo || objetivo === yo) return;
    const zomb = G.partida.modo === 'zombies';
    if (atacante === yo) {
      if (zomb) { I.ganar(RECOMPENSAS.zombiBaja, 'bajas'); if (zona === 'cabeza') I.ganar(RECOMPENSAS.zombiCabeza, 'cabezas'); }
      else if (objetivo.equipo && objetivo.equipo !== yo.equipo) { I.ganar(RECOMPENSAS.baja, 'bajas'); if (zona === 'cabeza') I.ganar(RECOMPENSAS.cabeza, 'cabezas'); }
    } else if (!zomb && dano.has(objetivo) && objetivo.equipo !== yo.equipo && (performance.now() / 1000 - dano.get(objetivo)) < 8) {
      I.ganar(RECOMPENSAS.asistencia, 'asistencias');
    }
    dano.delete(objetivo);
  });
  G.on('vehiculo:destruido', ({ vehiculo, atacante }) => {
    if (atacante === G.jugador && !vehiculo.propio && G.partida && vehiculo.equipoBase !== G.jugador?.equipo) I.ganar(RECOMPENSAS.vehiculo, 'vehículos');
  });
  G.on('zombi:oleada', ({ oleada }) => { if (G.partida?.modo === 'zombies' && oleada > 1) I.ganar(RECOMPENSAS.oleada, 'oleadas'); });
  G.on('partida:fin', ({ ganador }) => {
    if (G.partida?.modo === 'zombies') { I.ganar(RECOMPENSAS.partida, 'participación'); return; }
    if (G.partida?.modo === 'sandbox') return;
    I.ganar(RECOMPENSAS.partida, 'participación');
    if (ganador === 'aliados') I.ganar(RECOMPENSAS.victoria, 'victoria');
  });
  G.investigacion = I;
  return I;
}
