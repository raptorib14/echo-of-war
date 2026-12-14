// ======================================================================
//  codigos.js — [Host] CANJEAR CÓDIGO desde el menú principal.
//  · Los códigos no están en texto plano: se guarda el SHA-256 del código normalizado
//    (mayúsculas, sin espacios ni guiones). crypto.subtle solo existe en contexto seguro (https/localhost);
//    si no está, se usa un SHA-256 propio en JS con el mismo resultado.
//  · Canjeados en localStorage (clave eow_codigos). Cada código se canjea una sola vez; el de todos los
//    vehículos se puede volver a aplicar (vuelve a desbloquear, sin error).
//  · Recompensas solo con lo que ya existe: desbloqueos del árbol de investigación y RP (eow_invest).
// ======================================================================
import { NODOS } from './investigacion.js';

const CLAVE = 'eow_codigos';
const existentes = () => NODOS.filter((n) => !n.futuro);

/** Códigos: hash → recompensa. */
export const CODIGOS = [
  { hash: '6a1dabff2af050b21a758881a05381bdaa621b9f352dbd8ae3b6fe6be5202a6f', tipo: 'todos', repetible: true, texto: 'TODOS LOS VEHÍCULOS DESBLOQUEADOS' },
  { hash: '831f2e894a33312e6370c5f4dd49f4e6c36f3fe1407bcbd68064934f18bf52f4', tipo: 'rp', rp: 500, texto: '+500 RP' },
  { hash: '2bf280bd0dd0127a53df70c67a3c928bf8c16987362c7ea1d5896810cdbb91f6', tipo: 'rp', rp: 1500, texto: '+1500 RP' },
  { hash: '8f6ea9f1ee8f156c94c31d08b8865255cd355a7f2c772f9ddb2459b1eaa567d3', tipo: 'rama', rama: 'LIGEROS', texto: 'VEHÍCULOS LIGEROS DESBLOQUEADOS' },
  { hash: '00a2510006a2085f6de61cb99b904b5e6d3530a09060a5cc2968da126f4f41a8', tipo: 'rama', rama: 'BLINDADOS', texto: 'BLINDADOS DESBLOQUEADOS' },
  { hash: 'da945a3dee7d70622655f52c5c55fe6d824f8510deaa17f1c5dfdb75683aadf4', tipo: 'rama', rama: 'HELICÓPTEROS', texto: 'HELICÓPTEROS DESBLOQUEADOS' },
];

export const normalizar = (s) => String(s ?? '').toUpperCase().replace(/[\s\-–—_]/g, '');

// ---------- SHA-256 propio (respaldo sin crypto.subtle) ----------
function sha256js(txt) {
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const b = [...new TextEncoder().encode(txt)], l = b.length; b.push(0x80); while (b.length % 64 !== 56) b.push(0);
  const bits = l * 8; for (let i = 7; i >= 0; i--) b.push(Math.floor(bits / 2 ** (8 * i)) & 255);
  const rr = (x, n) => (x >>> n) | (x << (32 - n)), W = new Array(64);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = (b[o + 4 * i] << 24) | (b[o + 4 * i + 1] << 16) | (b[o + 4 * i + 2] << 8) | b[o + 4 * i + 3];
    for (let i = 16; i < 64; i++) { const s0 = rr(W[i - 15], 7) ^ rr(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = rr(W[i - 2], 17) ^ rr(W[i - 2], 19) ^ (W[i - 2] >>> 10); W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0; }
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + W[i]) | 0;
      const S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22), mj = (a & bb) ^ (a & c) ^ (bb & c), t2 = (S0 + mj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    [a, bb, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
export async function hashCodigo(s) {
  const n = normalizar(s);
  if (globalThis.crypto?.subtle) { try { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(n)); return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join(''); } catch { /* respaldo */ } }
  return sha256js(n);
}

export function crearCodigos(G) {
  const $ = (id) => document.getElementById(id);
  let usados = [];
  try { const g = JSON.parse(localStorage.getItem(CLAVE) ?? '[]'); if (Array.isArray(g)) usados = g.filter((x) => typeof x === 'string'); } catch { /* nada */ }
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(usados)); } catch { /* sin almacenamiento */ } };
  const I = () => G.investigacion;

  const chico = !!G.tactil;
  const iconoVeh = (id) => 'assets/img/veh-' + String(id).replace(/_/g, '-') + '.webp';
  function aplicar(c) {
    if (c.tipo === 'rp') { I().ganar(c.rp, 'código'); return { texto: c.texto, items: [{ id: 'rp', icono: 'assets/pase/iconos' + (chico ? '128' : '') + '/rp_' + (c.rp >= 1500 ? 1000 : 500) + '.webp', nombre: c.rp + ' RP', tipo: 'rp', cantidad: c.rp }] }; }
    const nodos = c.tipo === 'todos' ? existentes() : existentes().filter((n) => n.rama === c.rama);
    const nuevos = nodos.filter((n) => I().estado(n.id) !== 'investigado');
    I().desbloquear(nodos.map((n) => n.id));
    return { texto: c.texto + (nuevos.length ? ' (' + nuevos.length + ')' : ''), items: nuevos.map((n) => ({ id: n.id, icono: iconoVeh(n.id), nombre: n.nombre, tipo: 'vehiculo' })) };
  }

  /** Canjea un texto. Devuelve { estado: 'valido'|'invalido'|'usado'|'vacio', mensaje }. */
  async function canjear(texto) {
    if (!normalizar(texto)) return { estado: 'vacio', mensaje: 'ESCRIBÍ UN CÓDIGO' };
    const h = await hashCodigo(texto);
    const c = CODIGOS.find((x) => x.hash === h);
    if (!c) return { estado: 'invalido', mensaje: 'CÓDIGO INVÁLIDO' };
    const ya = usados.includes(h);
    if (ya && !c.repetible) return { estado: 'usado', mensaje: 'ESTE CÓDIGO YA FUE USADO' };
    const { texto: t, items } = aplicar(c);
    if (!ya) { usados.push(h); guardar(); }
    return { estado: 'valido', mensaje: (ya ? 'YA CANJEADO · ' : '¡CÓDIGO CANJEADO! ') + t, repetido: ya, items };
  }

  // ---------- Pantalla ----------
  const el = { pan: $('codigos'), inp: $('cod-input'), msg: $('cod-msg') };
  function mostrar(r) { el.msg.textContent = r.mensaje; el.msg.className = 'sub ' + r.estado; }
  async function intentar() {
    const r = await canjear(el.inp.value); mostrar(r);
    if (r.estado === 'valido') { el.inp.value = ''; if (r.items?.length) { if (G.tactil) el.inp.blur(); G.recompensa?.mostrar({ origen: 'CÓDIGO DE CANJE', items: r.items }); } } // [Host] ventana ¡RECIBISTE!
    if (r.estado !== 'valido') { el.inp.classList.remove('sacudir'); void el.inp.offsetWidth; el.inp.classList.add('sacudir'); }
    return r;
  }
  function abrir() { $('menu').classList.remove('visible'); el.pan.classList.add('visible'); el.msg.textContent = ''; el.msg.className = 'sub'; el.inp.value = ''; setTimeout(() => el.inp.focus(), 50); }
  function cerrar() { el.pan.classList.remove('visible'); $('menu').classList.add('visible'); el.inp.blur(); }
  $('btn-codigos')?.addEventListener('click', abrir);
  $('cod-volver').addEventListener('click', cerrar);
  $('cod-canjear').addEventListener('click', intentar);
  el.inp.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); intentar(); } if (e.code === 'Escape') cerrar(); });

  const api = { canjear, hashCodigo, get usados() { return usados.length; }, abrir, cerrar };
  G.codigos = api;
  return api;
}
