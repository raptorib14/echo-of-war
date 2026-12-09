// Sonido 100 % procedural con WebAudio: sin archivos externos.
// Las "recetas" son funciones puras (ctx, destino, t, opciones) para poder probarlas con OfflineAudioContext.
import * as THREE from 'three';

const _ruido = new WeakMap();
export function bufferRuido(ctx) {
  if (!_ruido.has(ctx)) {
    const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let s = 12345; for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 2147483648) - 1; }
    _ruido.set(ctx, b);
  }
  return _ruido.get(ctx);
}
const ruido = (ctx, t, dur, off = 0) => { const s = ctx.createBufferSource(); s.buffer = bufferRuido(ctx); s.loop = true; s.start(t, off % 1.5); s.stop(t + dur); return s; };
const filtro = (ctx, tipo, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = tipo; x.frequency.value = f; x.Q.value = q; return x; };
function env(ctx, t, { a = 0.002, pico = 1, d = 0.1 }) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(pico, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); return g;
}
const osc = (ctx, tipo, f, t, dur) => { const o = ctx.createOscillator(); o.type = tipo; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur); return o; };
/** Ráfaga de ruido filtrado: la base de casi todos los efectos. */
function rafaga(ctx, dest, t, { tipo = 'lowpass', f = 1000, f2 = null, q = 0.7, a = 0.002, pico = 1, d = 0.1, off = 0 }) {
  const n = ruido(ctx, t, a + d + 0.05, off), fl = filtro(ctx, tipo, f, q);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  n.connect(fl).connect(env(ctx, t, { a, pico, d })).connect(dest);
}
function golpeGrave(ctx, dest, t, { f = 160, f2 = 45, pico = 0.8, d = 0.12 }) {
  const o = osc(ctx, 'sine', f, t, d + 0.05); o.frequency.exponentialRampToValueAtTime(f2, t + d);
  o.connect(env(ctx, t, { a: 0.002, pico, d })).connect(dest);
}
const tono = (ctx, dest, t, tipo, f, { a = 0.003, pico = 0.3, d = 0.1, f2 = null }) => {
  const o = osc(ctx, tipo, f, t, a + d + 0.05); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  o.connect(env(ctx, t, { a, pico, d })).connect(dest);
};

export const RECETAS = {
  disparo(ctx, dest, t, { tono: k = 1 } = {}) {
    rafaga(ctx, dest, t, { tipo: 'lowpass', f: 6500 * k, f2: 700, a: 0.001, pico: 0.9, d: 0.16, q: 0.5 });
    rafaga(ctx, dest, t, { tipo: 'bandpass', f: 2600 * k, q: 0.9, a: 0.001, pico: 0.55, d: 0.03, off: 0.3 });
    golpeGrave(ctx, dest, t, { f: 190 * k, f2: 48, pico: 0.9, d: 0.1 });
    rafaga(ctx, dest, t + 0.04, { tipo: 'lowpass', f: 900, f2: 300, a: 0.03, pico: 0.14, d: 0.55, off: 0.8 }); // eco en el cañón
  },
  impacto(ctx, dest, t, { material = 'adobe' } = {}) {
    const m = { adobe: { f: 700, q: 0.8, d: 0.12, p: 0.5 }, madera: { f: 1300, q: 2, d: 0.09, p: 0.55 }, roca: { f: 2200, q: 1.2, d: 0.08, p: 0.5 },
      arena: { f: 450, q: 0.5, d: 0.16, p: 0.35 }, metal: { f: 3200, q: 4, d: 0.12, p: 0.45 }, soldado: { f: 330, q: 0.7, d: 0.1, p: 0.6 } }[material] ?? { f: 700, q: 0.8, d: 0.12, p: 0.5 };
    rafaga(ctx, dest, t, { tipo: 'bandpass', f: m.f, q: m.q, a: 0.001, pico: m.p, d: m.d, off: Math.random() });
    if (material === 'metal') { tono(ctx, dest, t, 'triangle', 1850, { pico: 0.18, d: 0.22 }); tono(ctx, dest, t, 'triangle', 2790, { pico: 0.1, d: 0.15 }); }
    if (material === 'soldado') golpeGrave(ctx, dest, t, { f: 110, f2: 55, pico: 0.5, d: 0.09 });
    if (material === 'madera') tono(ctx, dest, t, 'square', 210, { pico: 0.08, d: 0.05, f2: 120 });
  },
  recarga(ctx, dest, t) {
    const clic = (x, f = 3500, p = 0.5) => rafaga(ctx, dest, t + x, { tipo: 'bandpass', f, q: 3, a: 0.001, pico: p, d: 0.025, off: x * 3 });
    clic(0.05, 2800, 0.45); golpeGrave(ctx, dest, t + 0.28, { f: 260, f2: 120, pico: 0.35, d: 0.07 }); clic(0.28, 1800, 0.5); // saca el cargador
    clic(0.95, 3200, 0.45); golpeGrave(ctx, dest, t + 1.0, { f: 300, f2: 140, pico: 0.45, d: 0.08 }); clic(1.0, 2200, 0.6);  // lo mete
    clic(1.45, 4200, 0.5); clic(1.52, 2400, 0.7); golpeGrave(ctx, dest, t + 1.52, { f: 200, f2: 90, pico: 0.35, d: 0.06 });   // corredera
  },
  paso(ctx, dest, t, { superficie = 'arena', k = 1 } = {}) {
    if (superficie === 'piedra') { rafaga(ctx, dest, t, { tipo: 'bandpass', f: 1100 * k, q: 1.2, a: 0.002, pico: 0.3, d: 0.06, off: Math.random() * 1.5 }); golpeGrave(ctx, dest, t, { f: 120, f2: 70, pico: 0.22, d: 0.05 }); }
    else { rafaga(ctx, dest, t, { tipo: 'lowpass', f: 700 * k, f2: 250, q: 0.5, a: 0.006, pico: 0.28, d: 0.1, off: Math.random() * 1.5 }); }
  },
  marca(ctx, dest, t, { cabeza = false } = {}) {
    if (cabeza) { tono(ctx, dest, t, 'sine', 2300, { pico: 0.22, d: 0.07 }); tono(ctx, dest, t + 0.045, 'sine', 3100, { pico: 0.22, d: 0.09 }); }
    else tono(ctx, dest, t, 'sine', 1700, { pico: 0.2, d: 0.05, f2: 1400 });
  },
  dolor(ctx, dest, t) {
    golpeGrave(ctx, dest, t, { f: 110, f2: 50, pico: 0.9, d: 0.16 });
    rafaga(ctx, dest, t, { tipo: 'lowpass', f: 900, f2: 200, a: 0.002, pico: 0.5, d: 0.14 });
  },
  gruñido(ctx, dest, t, { k = 1, dur = 0.7 } = {}) {
    const o = osc(ctx, 'sawtooth', 95 * k, t, dur + 0.1); o.frequency.exponentialRampToValueAtTime(62 * k, t + dur);
    const vib = osc(ctx, 'sine', 7 + Math.random() * 3, t, dur + 0.1), vg = ctx.createGain(); vg.gain.value = 9 * k; vib.connect(vg).connect(o.frequency);
    const f1 = filtro(ctx, 'bandpass', 520, 3); f1.frequency.exponentialRampToValueAtTime(260, t + dur);
    const g = env(ctx, t, { a: 0.08, pico: 0.55, d: dur });
    o.connect(f1).connect(g).connect(dest);
    rafaga(ctx, dest, t, { tipo: 'bandpass', f: 700, q: 1.5, a: 0.1, pico: 0.12, d: dur * 0.8, off: Math.random() * 1.5 }); // aliento
  },
  zombiMuere(ctx, dest, t, { k = 1 } = {}) {
    RECETAS.gruñido(ctx, dest, t, { k: k * 1.15, dur: 1.0 }); golpeGrave(ctx, dest, t + 0.5, { f: 90, f2: 40, pico: 0.5, d: 0.2 });
  },
  golpeZombi(ctx, dest, t) {
    rafaga(ctx, dest, t, { tipo: 'bandpass', f: 500, f2: 1400, q: 1, a: 0.06, pico: 0.3, d: 0.12 });
    golpeGrave(ctx, dest, t + 0.1, { f: 100, f2: 45, pico: 0.7, d: 0.14 });
  },
  oleada(ctx, dest, t) { // cuerno grave + tambor
    for (const [f, det] of [[110, 0], [110, 5], [165, 2]]) {
      const o = osc(ctx, 'sawtooth', f, t, 2.2); o.detune.value = det * 3; const lp = filtro(ctx, 'lowpass', 400, 0.7);
      lp.frequency.setValueAtTime(220, t); lp.frequency.linearRampToValueAtTime(900, t + 0.9); lp.frequency.linearRampToValueAtTime(260, t + 2);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.5); g.gain.linearRampToValueAtTime(0.0001, t + 2.1);
      o.connect(lp).connect(g).connect(dest);
    }
    golpeGrave(ctx, dest, t, { f: 90, f2: 38, pico: 0.9, d: 0.35 }); golpeGrave(ctx, dest, t + 0.45, { f: 80, f2: 36, pico: 0.8, d: 0.35 });
  },
  clic(ctx, dest, t) { tono(ctx, dest, t, 'square', 900, { pico: 0.05, d: 0.03 }); },
};

// ---------- Música de menú: bucle de 4 compases a 84 bpm (~11,4 s), modo frigio dominante ----------
const BPM = 84, LATIDO = 60 / BPM, BUCLE = 16 * LATIDO;
export const DURACION_BUCLE = BUCLE;
const NOTAS = { D2: 73.42, A2: 110, D3: 146.83, Eb3: 155.56, Fs3: 185, G3: 196, A3: 220, Bb3: 233.08, C4: 261.63, D4: 293.66, Eb4: 311.13, Fs4: 369.99 };
const MELODIA = [[0, 'A3', 1.5], [1.5, 'Bb3', 0.5], [2, 'A3', 1], [3, 'Fs3', 1], [4, 'G3', 1.5], [5.5, 'Fs3', 0.5], [6, 'Eb3', 1], [7, 'D3', 1],
  [8, 'D4', 1.5], [9.5, 'C4', 0.5], [10, 'Bb3', 1], [11, 'A3', 1], [12, 'Bb3', 1.5], [13.5, 'A3', 0.5], [14, 'Fs3', 1], [15, 'Eb3', 1]];
const TAMBOR = [0, 1.5, 2, 3.5, 4, 5.5, 6, 7, 8, 9.5, 10, 11.5, 12, 13.5, 14, 15];
export function bucleMusica(ctx, dest, t0) {
  const pulso = (x) => t0 + x * LATIDO;
  // bordón
  for (const [f, vol] of [[NOTAS.D2, 0.22], [NOTAS.A2, 0.1]]) {
    const o = osc(ctx, 'sawtooth', f, t0, BUCLE + 0.4), lp = filtro(ctx, 'lowpass', 260, 0.8), g = ctx.createGain();
    lp.frequency.setValueAtTime(200, t0); lp.frequency.linearRampToValueAtTime(420, t0 + BUCLE / 2); lp.frequency.linearRampToValueAtTime(200, t0 + BUCLE);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.4); g.gain.setValueAtTime(vol, t0 + BUCLE - 0.2); g.gain.linearRampToValueAtTime(vol * 0.9, t0 + BUCLE + 0.3);
    o.connect(lp).connect(g).connect(dest);
  }
  // melodía pulsada
  for (const [b, n, dur] of MELODIA) {
    const t = pulso(b), f = NOTAS[n];
    const o = osc(ctx, 'triangle', f, t, dur * LATIDO + 0.6), o2 = osc(ctx, 'sine', f * 2, t, dur * LATIDO + 0.6);
    const lp = filtro(ctx, 'lowpass', 2400, 0.5); lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.9);
    const g = env(ctx, t, { a: 0.01, pico: 0.2, d: Math.max(0.6, dur * LATIDO * 1.4) }), g2 = env(ctx, t, { a: 0.01, pico: 0.05, d: 0.5 });
    o.connect(lp).connect(g).connect(dest); o2.connect(g2).connect(dest);
  }
  // tambor de marco + cascabeles
  for (const b of TAMBOR) {
    const t = pulso(b), fuerte = b % 4 === 0;
    golpeGrave(ctx, dest, t, { f: fuerte ? 130 : 170, f2: fuerte ? 62 : 90, pico: fuerte ? 0.55 : 0.3, d: 0.16 });
    rafaga(ctx, dest, t, { tipo: 'bandpass', f: 1500, q: 1, pico: fuerte ? 0.12 : 0.07, d: 0.05, off: b });
  }
  for (let b = 0.5; b < 16; b += 1) rafaga(ctx, dest, pulso(b), { tipo: 'highpass', f: 6500, q: 0.7, a: 0.003, pico: 0.05, d: 0.06, off: b * 2 });
}

// ---------- Gestor ----------
export function crearAudio(G) {
  const A = { ctx: null, listo: false, vol: 0.8, mute: false, stats: {}, modo: null };
  try { const v = localStorage.getItem('eow_vol'); if (v !== null) A.vol = Math.min(1, Math.max(0, +v)); A.mute = localStorage.getItem('eow_mute') === '1'; } catch { /* sin localStorage */ }
  let master, comp, busSfx, busMusica, busViento, vientoGain, timerMusica = null, proxBucle = 0, musicaOn = false;
  const ultimo = {}; const v3 = new THREE.Vector3();

  function aplicarVolumen() {
    if (!A.ctx) return;
    master.gain.setTargetAtTime(A.mute ? 0 : A.vol * A.vol, A.ctx.currentTime, 0.03); // curva cuadrática: el slider se siente lineal
    document.querySelectorAll('[data-sonido-estado]').forEach((e) => { e.textContent = A.mute || A.vol === 0 ? 'SONIDO: NO' : 'SONIDO: SÍ'; });
    const sl = document.getElementById('vol'); if (sl) sl.value = Math.round(A.vol * 100);
  }
  A.setVolumen = (v) => { A.vol = Math.min(1, Math.max(0, v)); if (A.vol > 0) A.mute = false; guardar(); aplicarVolumen(); };
  A.setMute = (m) => { A.mute = !!m; guardar(); aplicarVolumen(); };
  A.alternarMute = () => A.setMute(!A.mute);
  const guardar = () => { try { localStorage.setItem('eow_vol', String(A.vol)); localStorage.setItem('eow_mute', A.mute ? '1' : '0'); } catch { /* nada */ } };

  function crearContexto() {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    const ctx = A.ctx = new C({ latencyHint: 'interactive' });
    master = ctx.createGain(); comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(comp).connect(ctx.destination);
    busSfx = ctx.createGain(); busSfx.gain.value = 0.9; busSfx.connect(master);
    busMusica = ctx.createGain(); busMusica.gain.value = 0; // eco para la música
    const dl = ctx.createDelay(1); dl.delayTime.value = LATIDO * 0.75; const fb = ctx.createGain(); fb.gain.value = 0.32; const lpd = filtro(ctx, 'lowpass', 1800);
    busMusica.connect(master); busMusica.connect(dl); dl.connect(lpd).connect(fb).connect(dl); lpd.connect(master);
    // viento del desierto: dos capas de ruido con filtros que se mueven lento
    busViento = ctx.createGain(); busViento.gain.value = 0; busViento.connect(master);
    vientoGain = busViento;
    const capa = (f, q, lfoF, lfoProf, vol, lfoG) => {
      const s = ctx.createBufferSource(); s.buffer = bufferRuido(ctx); s.loop = true; s.start(0, Math.random());
      const bp = filtro(ctx, 'bandpass', f, q), g = ctx.createGain(); g.gain.value = vol;
      const l1 = ctx.createOscillator(); l1.frequency.value = lfoF; const l1g = ctx.createGain(); l1g.gain.value = lfoProf; l1.connect(l1g).connect(bp.frequency); l1.start();
      const l2 = ctx.createOscillator(); l2.frequency.value = lfoG; const l2g = ctx.createGain(); l2g.gain.value = vol * 0.6; l2.connect(l2g).connect(g.gain); l2.start();
      s.connect(bp).connect(g).connect(busViento);
    };
    capa(420, 0.5, 0.06, 220, 0.5, 0.11); capa(1100, 0.8, 0.09, 500, 0.12, 0.17); capa(140, 0.6, 0.04, 40, 0.6, 0.07);
    aplicarVolumen();
    return true;
  }

  /** Hay que llamarlo desde un gesto del usuario (click / toque / tecla): los celulares lo exigen. */
  A.desbloquear = () => {
    if (!A.ctx && !crearContexto()) return;
    if (A.ctx.state !== 'running') A.ctx.resume().then(() => { A.listo = true; actualizarModo(true); }).catch(() => {});
    else { A.listo = true; actualizarModo(true); }
  };
  for (const ev of ['pointerdown', 'touchend', 'mousedown', 'keydown', 'click']) addEventListener(ev, () => A.desbloquear(), { capture: true, passive: true });

  // ----- reproducir -----
  function ubicar(pos, gainBase = 1) {
    const ctx = A.ctx; if (!pos) { const g = ctx.createGain(); g.gain.value = gainBase; g.connect(busSfx); return g; }
    const cam = G.camera; const d = cam.position.distanceTo(pos); if (d > 150) return null;
    const g = ctx.createGain(); g.gain.value = gainBase / (1 + d / 9);
    const lp = filtro(ctx, 'lowpass', Math.max(1200, 16000 / (1 + d / 25)), 0.5); g.connect(lp);
    let salida = lp;
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); v3.copy(pos).applyMatrix4(cam.matrixWorldInverse); pn.pan.value = Math.max(-0.9, Math.min(0.9, v3.x / Math.max(d, 1) * 1.6)); lp.connect(pn); salida = pn; }
    salida.connect(busSfx); return g;
  }
  /** Dispara una receta. opts: { pos, ganancia, minIntervalo, clave, ...opcionesDeLaReceta } */
  A.tocar = (nombre, o = {}) => {
    if (!A.ctx || !A.listo || A.ctx.state !== 'running' || (A.mute && !o.fuerza)) return false;
    const ahora = performance.now(), clave = o.clave ?? nombre;
    if (o.minIntervalo && ahora - (ultimo[clave] ?? -1e9) < o.minIntervalo) return false;
    ultimo[clave] = ahora;
    const dest = ubicar(o.pos, o.ganancia ?? 1); if (!dest) return false;
    try { RECETAS[nombre](A.ctx, dest, A.ctx.currentTime + 0.005, o); } catch (e) { console.error('[audio]', nombre, e); return false; }
    A.stats[nombre] = (A.stats[nombre] ?? 0) + 1; return true;
  };

  // ----- música / viento según el estado del juego -----
  function arrancarMusica() {
    if (musicaOn || !A.ctx) return; musicaOn = true; const ctx = A.ctx;
    busMusica.gain.cancelScheduledValues(ctx.currentTime); busMusica.gain.setTargetAtTime(0.7, ctx.currentTime, 0.4);
    proxBucle = ctx.currentTime + 0.1;
    const pasar = () => { while (proxBucle < ctx.currentTime + 1.2) { bucleMusica(ctx, busMusica, proxBucle); proxBucle += BUCLE; } };
    pasar(); timerMusica = setInterval(pasar, 400);
  }
  function pararMusica() {
    if (!musicaOn) return; musicaOn = false; clearInterval(timerMusica); busMusica.gain.setTargetAtTime(0, A.ctx.currentTime, 0.25);
  }
  function actualizarModo(forzar = false) {
    if (!A.ctx || !A.listo) return;
    const menu = G.estado === 'menu' || G.estado === 'cargando';
    const modo = menu ? 'menu' : (G.estado === 'fin' ? 'fin' : 'juego');
    if (modo === A.modo && !forzar) return; A.modo = modo; const t = A.ctx.currentTime;
    if (modo === 'menu') { arrancarMusica(); vientoGain.gain.setTargetAtTime(0.0, t, 0.5); }
    else { pararMusica(); vientoGain.gain.setTargetAtTime(modo === 'fin' ? 0.25 : (G.estado === 'pausa' ? 0.3 : 0.55), t, 0.5); }
  }
  let ultEstado = null;

  // ----- eventos del juego -----
  const esJ = (x) => x && x === G.jugador;
  G.on('disparo', ({ tirador, origen, arma }) => { const mg = arma === 'AMETRALLADORA'; // [Host] la coaxial suena más seca y aguda
    if (esJ(tirador)) A.tocar('disparo', mg ? { ganancia: 0.55, tono: 1.6 } : { ganancia: 0.9 });
    else A.tocar('disparo', { pos: origen, minIntervalo: mg ? 45 : 60, clave: `d${tirador?.id}`, tono: (mg ? 1.6 : 0.85) + Math.random() * 0.25 });
  });
  G.on('arma:recarga', ({ arma }) => { if (arma === G.jugador?.arma) A.tocar('recarga', { ganancia: 0.8 }); });
  G.on('jugador:acierto', ({ zona }) => A.tocar('marca', { cabeza: zona === 'cabeza', ganancia: 0.8, minIntervalo: 40 }));
  G.on('danio', ({ objetivo }) => { if (esJ(objetivo)) A.tocar('dolor', { minIntervalo: 120, ganancia: 0.9 }); });
  G.on('muerte', ({ objetivo }) => { if (objetivo?.esZombi) A.tocar('zombiMuere', { pos: objetivo.posicion.clone().setY(1.2), k: objetivo.tamano ? 0.8 : 1 + Math.random() * 0.2 }); });
  G.on('zombi:ataque', ({ zombi }) => A.tocar('golpeZombi', { pos: zombi.posicion.clone().setY(1.2), minIntervalo: 80 }));
  G.on('zombi:gruñido', ({ zombi }) => A.tocar('gruñido', { pos: zombi.posicion.clone().setY(1.6), k: zombi.tamano ? 0.75 : 0.9 + Math.random() * 0.3, dur: 0.5 + Math.random() * 0.5, minIntervalo: 250 }));
  G.on('zombi:oleada', () => A.tocar('oleada', { ganancia: 0.8 }));
  document.addEventListener('click', (e) => { if (e.target.closest?.('.boton, .tarjeta, #btn-sonido, #btn-mute')) A.tocar('clic', { ganancia: 1 }); });

  // pasos del jugador
  let recorrido = 0, pie = 0;
  G.alActualizar((dt) => {
    if (G.estado !== ultEstado) { ultEstado = G.estado; actualizarModo(); }
    const j = G.jugador; if (!j || !j.vivo || G.estado !== 'jugando' || j.enVehiculo || !j.enSuelo) return;
    const v = Math.hypot(j.velocidad.x, j.velocidad.z);
    if (v < 1) { recorrido = 0; return; }
    recorrido += v * dt;
    const zancada = v > 6 ? 2.7 : 2.0;
    if (recorrido >= zancada) {
      recorrido = 0; pie ^= 1; const p = j.posicion;
      const piedra = Math.abs(p.z) < 5 || (Math.abs(p.x) < 5 && Math.abs(p.z) < 33);
      A.tocar('paso', { superficie: piedra ? 'piedra' : 'arena', k: pie ? 1 : 0.88, ganancia: v > 6 ? 0.9 : 0.6 });
    }
  }, { siempre: true });

  /** Renderiza una receta offline (para pruebas). Devuelve { pico, rms, nan, muestras }. */
  A.renderizar = async (nombre, dur = 2) => {
    const sr = 22050, off = new OfflineAudioContext(1, Math.ceil(sr * dur), sr);
    const dest = off.createGain(); dest.connect(off.destination);
    if (nombre === 'musica') bucleMusica(off, dest, 0); else RECETAS[nombre](off, dest, 0, {});
    const buf = await off.startRendering(), d = buf.getChannelData(0);
    let pico = 0, s2 = 0, nan = false; for (let i = 0; i < d.length; i++) { const x = d[i]; if (x !== x) nan = true; pico = Math.max(pico, Math.abs(x)); s2 += x * x; }
    return { pico: +pico.toFixed(3), rms: +Math.sqrt(s2 / d.length).toFixed(4), nan };
  };
  G.audio = A;
  return A;
}
