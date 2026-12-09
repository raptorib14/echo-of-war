// Entrada unificada: teclado + mouse (pointer lock) en PC; joystick + botones en táctil.
// Todo lo que lean jugador.js y vehiculos.js sale de G.input (ver CONTRATO.md).
export function crearInput(G, canvas) {
  const teclas = new Set();
  const I = {
    mover: { x: 0, y: 0 },   // -1..1 (x: derecha, y: adelante)
    mirar: { dx: 0, dy: 0 }, // píxeles acumulados este frame (los consume quien mira)
    disparar: false, correr: false, saltarSostenido: false,
    // [Host] aéreos: gatillo 2 (cohetes/bombas), subir/bajar (-1..1) y palanca táctil (altura del heli / gas del avión, 0..1)
    disparar2: false, vertical: 0, palanca: { valor: 0.5, activa: false },
    _pulsos: new Set(),       // eventos de un frame: 'saltar' | 'recargar' | 'usar' | 'pausa'
    /** true una sola vez cuando se apretó la acción (saltar, recargar, usar). */
    pulso(n) { if (I._pulsos.has(n)) { I._pulsos.delete(n); return true; } return false; },
    teclas, bloqueado: false, sensibilidad: 0.0022, sensTactil: 0.0055,
    tactil: G.tactil,
    finFrame() { I.mirar.dx = 0; I.mirar.dy = 0; I._pulsos.clear(); },
    pedirBloqueo() { if (!G.tactil && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {}); },
    soltarBloqueo() { if (document.pointerLockElement) document.exitPointerLock(); },
  };
  const mapear = () => {
    if (G.tactil && joy.activo) return;
    const k = (c) => teclas.has(c);
    I.mover.x = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    I.mover.y = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    I.correr = k('ShiftLeft') || k('ShiftRight'); I.saltarSostenido = k('Space');
    I.vertical = (k('Space') ? 1 : 0) - (k('ShiftLeft') || k('ShiftRight') || k('KeyC') ? 1 : 0);
    if (!G.tactil) I.disparar2 = k('KeyQ') || botonDer;
  };
  let botonDer = false;
  addEventListener('keydown', (e) => {
    if (e.repeat) return; teclas.add(e.code);
    if (e.code === 'Space') I._pulsos.add('saltar');
    if (e.code === 'KeyR') I._pulsos.add('recargar');
    if (e.code === 'KeyE' || e.code === 'KeyF') I._pulsos.add('usar');
    if (e.code === 'KeyP') I._pulsos.add('pausa');
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && G.estado === 'jugando') e.preventDefault();
    mapear();
  });
  addEventListener('keyup', (e) => { teclas.delete(e.code); mapear(); });
  addEventListener('blur', () => { teclas.clear(); I.disparar = false; botonDer = false; mapear(); });

  // Mouse
  document.addEventListener('pointerlockchange', () => {
    I.bloqueado = document.pointerLockElement === canvas;
    if (!I.bloqueado) { I.disparar = false; botonDer = false; I.disparar2 = false; }
    G.emit('input:bloqueo', { bloqueado: I.bloqueado });
  });
  canvas.addEventListener('mousedown', (e) => {
    if (G.tactil) return;
    if (!I.bloqueado) { if (G.estado === 'jugando') I.pedirBloqueo(); return; }
    if (e.button === 0) I.disparar = true;
    if (e.button === 2) { botonDer = true; mapear(); }
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) I.disparar = false; if (e.button === 2) { botonDer = false; mapear(); } });
  addEventListener('mousemove', (e) => { if (I.bloqueado) { I.mirar.dx += e.movementX; I.mirar.dy += e.movementY; } });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Táctil
  const joy = { activo: false, id: null, cx: 0, cy: 0 };
  const mira = { id: null, x: 0, y: 0 };
  const capa = document.getElementById('tactil');
  const base = document.getElementById('joy-base'), palo = document.getElementById('joy-palo');
  const R = 56;
  // [Host] Palanca vertical (borde izquierdo, sólo en aéreos): queda donde la soltás. Se activa al tocarla.
  const palanca = document.getElementById('palanca'), mango = document.getElementById('palanca-mango');
  const pal = { id: null };
  const pintarPalanca = () => { if (mango) mango.style.bottom = `calc(${(I.palanca.valor * 100).toFixed(1)}% - 14px)`; };
  function palMover(t) {
    const r = palanca.getBoundingClientRect();
    I.palanca.valor = Math.min(1, Math.max(0, 1 - (t.clientY - r.top) / r.height)); I.palanca.activa = true; pintarPalanca();
  }
  /** Lo llama vehiculos.js al subir/bajar de un aéreo: la palanca arranca en el gas actual (avión) o la altura actual (heli). */
  I.alVolar = (v) => {
    I.palanca.activa = false;
    if (v?.def?.tipo === 'avion') I.palanca.valor = v.acelerador ?? 0.7;
    else if (v?.def?.aereo) I.palanca.valor = Math.min(1, Math.max(0, (v.altSuelo?.() ?? 0) / v.def.altMax));
    const b2 = document.querySelector('.tbtn.disparar2'); if (b2 && v?.def?.armas) b2.textContent = v.def.armas[1].nombre;
    const et = document.getElementById('palanca-txt'); if (et) et.textContent = v?.def?.tipo === 'avion' ? 'GAS' : 'ALT';
    pintarPalanca();
  };
  function joyMover(t) {
    let dx = t.clientX - joy.cx, dy = t.clientY - joy.cy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    palo.style.transform = `translate(${dx}px, ${dy}px)`;
    I.mover.x = dx / R; I.mover.y = -dy / R; I.correr = d > R * 0.95;
  }
  if (capa) {
    capa.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (palanca && pal.id === null && t.target.closest?.('#palanca')) { pal.id = t.identifier; palMover(t); continue; }
        const boton = t.target.closest?.('[data-accion]');
        if (boton) {
          const a = boton.dataset.accion; boton.classList.add('activo');
          if (a === 'disparar2') { I.disparar2 = true; continue; }
          if (a === 'disparar') { I.disparar = true; if (mira.id === null) { mira.id = t.identifier; mira.x = t.clientX; mira.y = t.clientY; } } else I._pulsos.add(a);
          continue;
        }
        if (t.clientX < innerWidth * 0.42 && !joy.activo) {
          joy.activo = true; joy.id = t.identifier; joy.cx = t.clientX; joy.cy = t.clientY;
          base.style.left = `${t.clientX}px`; base.style.top = `${t.clientY}px`; base.classList.add('visible'); joyMover(t);
        } else if (mira.id === null) { mira.id = t.identifier; mira.x = t.clientX; mira.y = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    capa.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === pal.id) palMover(t);
        else if (t.identifier === joy.id) joyMover(t);
        else if (t.identifier === mira.id) {
          I.mirar.dx += (t.clientX - mira.x) * (I.sensTactil / I.sensibilidad); I.mirar.dy += (t.clientY - mira.y) * (I.sensTactil / I.sensibilidad);
          mira.x = t.clientX; mira.y = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const fin = (e) => {
      for (const t of e.changedTouches) {
        const boton = t.target.closest?.('[data-accion]');
        if (boton) { boton.classList.remove('activo'); if (boton.dataset.accion === 'disparar') I.disparar = false; if (boton.dataset.accion === 'disparar2') I.disparar2 = false; }
        if (t.identifier === pal.id) pal.id = null;
        if (t.identifier === joy.id) { joy.activo = false; joy.id = null; I.mover.x = I.mover.y = 0; I.correr = false; palo.style.transform = ''; base.classList.remove('visible'); base.style.left = base.style.top = ''; }
        if (t.identifier === mira.id) mira.id = null;
      }
    };
    capa.addEventListener('touchend', fin); capa.addEventListener('touchcancel', fin);
  }
  G.input = I;
  return I;
}
