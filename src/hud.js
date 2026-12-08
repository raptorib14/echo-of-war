// HUD en DOM (tipografía Anton, paleta de viernes).
import { EQUIPOS } from './core.js';

export function crearHUD(G) {
  const $ = (id) => document.getElementById(id);
  const el = {
    hud: $('hud'), vida: $('vida-barra'), vidaTxt: $('vida-num'), balas: $('balas'), reserva: $('reserva'), arma: $('arma-nombre'),
    pa: $('pts-aliados'), pe: $('pts-enemigos'), reloj: $('reloj'), limite: $('limite'), feed: $('feed'), centro: $('centro'),
    nomA: $('nom-a'), nomE: $('nom-e'), marca: $('hitmarker'), vineta: $('vineta'), recarga: $('recarga'), fps: $('fps'),
  };
  let tMarca = 0, tVineta = 0, tCentro = 0;
  const H = {
    mensaje(texto, seg = 2) { el.centro.textContent = texto; el.centro.classList.add('visible'); tCentro = seg; },
    feed(texto, clase = '') {
      const d = document.createElement('div'); d.className = `feed-item ${clase}`; d.textContent = texto; el.feed.prepend(d);
      while (el.feed.children.length > 5) el.feed.lastChild.remove();
      setTimeout(() => d.classList.add('fuera'), 4200); setTimeout(() => d.remove(), 4800);
    },
    mostrar(v) { el.hud.classList.toggle('visible', v); },
  };
  G.on('jugador:acierto', ({ zona }) => { el.marca.classList.add('visible'); el.marca.classList.toggle('cabeza', zona === 'cabeza'); tMarca = 0.12; });
  G.on('danio', ({ objetivo }) => { if (objetivo === G.jugador) { tVineta = 0.35; } });
  G.on('muerte', ({ objetivo, atacante, zona }) => {
    if (!atacante) return;
    if (objetivo.esZombi) { if (zona === 'cabeza' && atacante === G.jugador) H.mensaje('TIRO A LA CABEZA', 0.8); return; } // sin feed por cada zombi
    const mio = atacante === G.jugador, yo = objetivo === G.jugador;
    H.feed(`${atacante.nombre}  ▸  ${objetivo.nombre}${zona === 'cabeza' ? '  ✦' : ''}`, mio ? 'mio' : (yo ? 'yo' : ''));
    if (mio) H.mensaje(zona === 'cabeza' ? 'BAJA · TIRO A LA CABEZA' : 'BAJA', 1.2);
    if (yo) H.mensaje(`TE ELIMINÓ ${atacante.nombre}`, 3);
  });
  G.on('arma:recarga', ({ arma }) => { if (arma === G.jugador?.arma) el.recarga.classList.add('visible'); });
  G.on('arma:lista', ({ arma }) => { if (arma === G.jugador?.arma) el.recarga.classList.remove('visible'); });

  let acum = 0, frames = 0;
  G.alActualizar((dt) => {
    const j = G.jugador, P = G.partida; if (!j) return;
    el.vida.style.transform = `scaleX(${Math.max(0, j.vida / j.vidaMax)})`;
    el.vida.classList.toggle('baja', j.vida < 35);
    el.vidaTxt.textContent = Math.ceil(j.vida);
    const municion = document.getElementById('municion'); if (municion) municion.style.display = j.enVehiculo ? 'none' : ''; // al manejar se oculta la munición de la carabina
    if (j.arma) { el.balas.textContent = j.arma.balas; el.reserva.textContent = j.arma.reserva; el.balas.classList.toggle('vacio', j.arma.balas <= 5); el.arma.textContent = j.arma.def.nombre; }
    if (P && P.modo === 'zombies') {
      el.nomA.textContent = 'OLEADA'; el.nomE.textContent = 'BAJAS'; el.pa.textContent = P.oleada; el.pe.textContent = P.bajasTotal;
      el.reloj.textContent = P.restantes; el.limite.textContent = P.enDescanso ? 'DESCANSO' : 'ZOMBIS RESTANTES';
    } else if (P && P.hud) { // [modos] Convoy, 25 vs 25 y Sandbox describen su propio marcador
      const h = P.hud();
      el.nomA.textContent = h.nomA; el.nomE.textContent = h.nomE; el.pa.textContent = h.pa; el.pe.textContent = h.pe; el.reloj.textContent = h.reloj; el.limite.textContent = h.limite;
      if (!j.vivo && P.reaparecerEn) { const t = P.reaparecerEn(j); if (t > 0) { el.centro.textContent = `REAPARECÉS EN ${Math.ceil(t)}`; el.centro.classList.add('visible'); tCentro = 0.2; } }
    } else if (P) {
      el.nomA.textContent = 'ALIADOS'; el.nomE.textContent = 'ENEMIGOS';
      el.pa.textContent = P.puntos.aliados; el.pe.textContent = P.puntos.enemigos; el.limite.textContent = `PRIMERO A ${P.limite}`;
      const s = Math.ceil(P.tiempoRestante); el.reloj.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (!j.vivo) { const t = P.reaparecerEn(j); if (t > 0) { el.centro.textContent = `REAPARECÉS EN ${Math.ceil(t)}`; el.centro.classList.add('visible'); tCentro = 0.2; } }
    }
    if ((tMarca -= dt) <= 0) el.marca.classList.remove('visible');
    tVineta = Math.max(0, tVineta - dt); el.vineta.style.opacity = Math.max(tVineta * 2, j.vida < 35 && j.vivo ? 0.35 : 0);
    if ((tCentro -= dt) <= 0) el.centro.classList.remove('visible');
    acum += dt; frames++; if (acum >= 0.5) { G.fps = frames / acum; el.fps.textContent = `${Math.round(G.fps)} FPS`; acum = 0; frames = 0; }
  }, { siempre: true });
  document.documentElement.style.setProperty('--c-aliados', EQUIPOS.aliados.color);
  el.fps.hidden = !new URLSearchParams(location.search).has('fps');
  G.hud = H;
  return H;
}
