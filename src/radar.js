// [Host] Radar del HUD + fijado de blanco para misiles/cohetes y artillería (pedido de Nico: "que los misiles y los
// artilleros tengan un radar para disparar a un objetivo y que los rivales y los de tu equipo aparezcan en el radar de rojo y azul").
//  · Radar: canvas 2D chico, centrado en el jugador y girando con la cámara, 10 actualizaciones por segundo.
//    Rojo = rivales y zombis, azul = tu equipo. Soldados = punto, vehículos = cuadrado, aéreos = triángulo.
//  · Fijado: con un arma guiada (2º arma cohete/misil de los aéreos, cañón de artillería) y la mira cerca de un rival en alcance,
//    se fija en 0,8 s (recuadro en pantalla, blanco resaltado en el radar). vehiculos.js lee G.fijado al disparar.
import * as THREE from 'three';

export const ALCANCE_RADAR = 120;
export const T_FIJADO = 0.8;
const AZUL = '#3f8cff', ROJO = '#ff3b2f', CONO = 0.14, CONO_SOSTENER = 0.3;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

/** Centro de un actor o vehículo (el punto al que apuntan misiles y artillería). */
export function centroDe(o, out = new THREE.Vector3()) {
  if (o.esVehiculo) return o.centro(out);
  return out.copy(o.posicion).setY(o.posicion.y + (o.altura ?? 1.8) * 0.5);
}

/** ¿Arma guiada del vehículo del jugador? 'misil' (sigue al blanco) | 'artilleria' (parábola al blanco) | null. */
export function armaGuiada(v) {
  if (!v?.def) return null;
  if (v.def.artilleria) return 'artilleria';
  const k = v.def.armas?.[1];
  if (k && k.tipo === 'cohete' && /COHETE|MISIL/i.test(k.nombre ?? '')) return 'misil';
  return null;
}

export function crearRadar(G) {
  const hud = document.getElementById('hud');
  const cv = document.createElement('canvas'); cv.id = 'radar'; cv.width = cv.height = 160; hud.appendChild(cv);
  const cx = cv.getContext('2d');
  const caja = document.createElement('div'); caja.id = 'fijado'; caja.hidden = true; caja.innerHTML = '<i></i><span></span>'; hud.appendChild(caja);
  const F = (G.fijado = { blanco: null, cand: null, prog: 0, listo: false, tipo: null, vel: new THREE.Vector3(), _prev: new THREE.Vector3(), _pierde: 0 });
  const R = (G.radar = { puntos: [], alcance: ALCANCE_RADAR, yaw: 0, canvas: cv });

  const tactil = () => document.documentElement.classList.contains('es-tactil') || document.body.classList.contains('es-tactil');
  const equipoDe = (o) => o.esZombi ? 'zombi' : o.equipo;
  const rival = (o, eq) => { const e = equipoDe(o); return e === 'zombi' || (e && eq && e !== eq); };
  /** Todo lo que se puede ver/fijar: soldados, bots y zombis vivos y visibles; vehículos con alguien adentro. */
  function cosas(cb) {
    const j = G.jugador, vp = j?.enVehiculo;
    for (const a of G.actores) { if (a === j || !a.vivo || a.oculto || !a.posicion) continue; cb(a, false); }
    for (const v of G.vehiculos?.lista ?? []) { if (!v.vivo || !v.equipo || (v === vp && v.conductor === j)) continue; cb(v, true); }
  }

  // ---------- Fijado (cada cuadro, solo con arma guiada) ----------
  function fijar(dt) {
    const j = G.jugador, v = j?.vivo ? j.enVehiculo : null, tipo = v && v.conductor === j ? armaGuiada(v) : null;
    if (!tipo) { if (F.blanco || F.cand || F.tipo) Object.assign(F, { blanco: null, cand: null, prog: 0, listo: false, tipo: null }); return; }
    F.tipo = tipo;
    const alcance = tipo === 'artilleria' ? (v.def.canon.alcance ?? 300) : (v.def.armas[1].alcance ?? 260);
    const cam = G.camera.position; G.camera.getWorldDirection(_a);
    const ang = (o) => { const c = centroDe(o, _b), d = _c.subVectors(c, cam), L = d.length(); return L < 1 ? 9 : _a.angleTo(d.divideScalar(L)); };
    const visible = (o) => { const c = centroDe(o, new THREE.Vector3()), d = c.clone().sub(cam), L = d.length(); return !G.rayo(cam, d.divideScalar(L), { max: L - 1, soloMapa: true, ignorar: v }); }; // (sin chocar con las cajas del propio vehículo)
    const sigue = (o) => o.vivo && !o.oculto && (o.esVehiculo ? (G.vehiculos?.lista ?? []).includes(o) : G.actores.includes(o));
    const enAlcance = (o) => centroDe(o, _b).distanceTo(v.posicion) <= alcance;
    // sostener el blanco actual en un cono más ancho
    if (F.cand && !sigue(F.cand)) { F.cand = null; F.prog = 0; }
    if (F.blanco && !sigue(F.blanco)) Object.assign(F, { blanco: null, listo: false, prog: 0, cand: null });
    if (F.blanco && !(enAlcance(F.blanco) && ang(F.blanco) < CONO_SOSTENER)) { F._pierde += dt; if (F._pierde > 0.4) Object.assign(F, { blanco: null, listo: false, prog: 0, cand: null }); }
    else F._pierde = 0;
    if (!F.blanco) {
      let mejor = null, ma = CONO * (tactil() ? 1.4 : 1);
      cosas((o) => {
        if (!rival(o, j.equipo) || !enAlcance(o)) return;
        const a = ang(o); if (a >= ma) return;
        if (tipo === 'misil' && !visible(o)) return;
        ma = a; mejor = o;
      });
      if (mejor !== F.cand) { F.cand = mejor; F.prog = 0; }
      if (F.cand) { F.prog += dt / T_FIJADO; if (F.prog >= 1) { F.blanco = F.cand; F.prog = 1; F.listo = true; centroDe(F.blanco, F._prev); F.vel.set(0, 0, 0); G.emit('fijado', { blanco: F.blanco }); } }
    }
    // velocidad estimada del blanco (para la predicción de la artillería)
    if (F.blanco && dt > 0) { centroDe(F.blanco, _b); _c.subVectors(_b, F._prev).divideScalar(dt); if (_c.length() < 120) F.vel.lerp(_c, Math.min(1, dt * 6)); F._prev.copy(_b); }
  }

  // ---------- Recuadro en pantalla ----------
  function recuadro() {
    const o = F.blanco ?? F.cand;
    if (!o || !G.jugador?.enVehiculo) { caja.hidden = true; return; }
    centroDe(o, _b); G.camera.getWorldDirection(_a);
    if (_c.subVectors(_b, G.camera.position).dot(_a) <= 0) { caja.hidden = true; return; } // detrás de la cámara (más allá del 'far' de la niebla sí se marca)
    _b.project(G.camera);
    if (Math.abs(_b.x) > 1.2 || Math.abs(_b.y) > 1.2) { caja.hidden = true; return; }
    const c = G.renderer.domElement.getBoundingClientRect(), x = c.left + (_b.x + 1) / 2 * c.width, y = c.top + (1 - _b.y) / 2 * c.height;
    const lado = F.listo ? 46 : 46 + 50 * (1 - F.prog);
    caja.hidden = false; caja.classList.toggle('listo', F.listo);
    caja.style.transform = 'translate(' + (x - lado / 2).toFixed(1) + 'px,' + (y - lado / 2).toFixed(1) + 'px)';
    caja.style.width = caja.style.height = lado.toFixed(0) + 'px';
    caja.lastChild.textContent = F.listo ? 'FIJADO' : 'FIJANDO ' + Math.round(F.prog * 100) + '%';
    G.fijado.pantalla = { x, y, lado };
  }

  // ---------- Radar (10 Hz) ----------
  let t = 0;
  function dibujar() {
    const j = G.jugador, W = cv.width, M = W / 2, rad = M - 6, k = rad / ALCANCE_RADAR;
    cx.clearRect(0, 0, W, W);
    cx.fillStyle = 'rgba(30,24,18,.55)'; cx.beginPath(); cx.arc(M, M, M - 2, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = 'rgba(219,203,167,.55)'; cx.lineWidth = 2; cx.stroke();
    cx.lineWidth = 1; cx.strokeStyle = 'rgba(219,203,167,.22)'; cx.beginPath(); cx.arc(M, M, rad / 2, 0, Math.PI * 2); cx.moveTo(M, 4); cx.lineTo(M, W - 4); cx.moveTo(4, M); cx.lineTo(W - 4, M); cx.stroke();
    R.puntos = [];
    if (!j) return;
    const yo = j.enVehiculo ?? j;
    G.camera.getWorldDirection(_a); const yaw = Math.atan2(_a.x, _a.z); R.yaw = yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw), px = yo.posicion.x, pz = yo.posicion.z;
    cosas((o, esV) => {
      const dx = o.posicion.x - px, dz = o.posicion.z - pz;
      let sx = (dx * rx + dz * rz) * k, sy = -(dx * fx + dz * fz) * k;
      const d = Math.hypot(sx, sy); let fuera = false;
      if (d > rad) { if (!esV && o !== F.blanco) return; sx *= rad / d; sy *= rad / d; fuera = true; } // soldados lejos: no; vehículos y el blanco: en el borde
      const eq = equipoDe(o), color = eq === 'zombi' || (eq && eq !== j.equipo) ? ROJO : AZUL;
      const forma = esV ? (o.def?.aereo ? 'triangulo' : 'cuadrado') : 'punto';
      const x = M + sx, y = M + sy;
      cx.globalAlpha = fuera ? 0.55 : 1; cx.fillStyle = color; cx.strokeStyle = 'rgba(20,14,10,.9)'; cx.lineWidth = 1.2;
      cx.beginPath();
      if (forma === 'punto') cx.arc(x, y, 3, 0, Math.PI * 2);
      else if (forma === 'cuadrado') cx.rect(x - 4.5, y - 4.5, 9, 9);
      else { const a = (o.yaw ?? 0) - yaw, s = 7; // triángulo apuntando hacia donde va el aéreo
        const ux = -Math.sin(a), uy = -Math.cos(a); cx.moveTo(x + ux * s, y + uy * s); cx.lineTo(x - ux * s * 0.7 - uy * s * 0.7, y - uy * s * 0.7 + ux * s * 0.7); cx.lineTo(x - ux * s * 0.7 + uy * s * 0.7, y - uy * s * 0.7 - ux * s * 0.7); cx.closePath(); }
      cx.fill(); cx.stroke();
      if (o === F.blanco || o === F.cand) { cx.globalAlpha = 1; cx.strokeStyle = '#fff6e6'; cx.lineWidth = 2; cx.strokeRect(x - 8, y - 8, 16, 16); }
      R.puntos.push({ obj: o, x: +x.toFixed(1), y: +y.toFixed(1), color, forma, fuera, blanco: o === F.blanco });
    });
    cx.globalAlpha = 1;
    // el jugador: flecha blanca en el centro, siempre hacia arriba (el radar gira con la cámara)
    cx.fillStyle = '#fff6e6'; cx.beginPath(); cx.moveTo(M, M - 7); cx.lineTo(M - 5, M + 5); cx.lineTo(M + 5, M + 5); cx.closePath(); cx.fill();
  }

  G.alActualizar((dt) => {
    fijar(dt); recuadro();
    if ((t -= dt) <= 0) { t = 0.1; dibujar(); }
  });
  R.dibujar = dibujar;
  return { dibujar, F, R };
}
