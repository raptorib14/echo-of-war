// Entrada unificada: teclado + mouse (pointer lock) en PC; joystick + botones en táctil.
// Todo lo que lean jugador.js y vehiculos.js sale de G.input (ver CONTRATO.md).
export function crearInput(G, canvas) {
  const teclas = new Set();
  const I = {
    mover: { x: 0, y: 0 },   // -1..1 (x: derecha, y: adelante)
    mirar: { dx: 0, dy: 0 }, // píxeles acumulados este frame (los consume quien mira)
    disparar: false, correr: false, saltarSostenido: false,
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
  };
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
  addEventListener('blur', () => { teclas.clear(); I.disparar = false; mapear(); });

  // Mouse
  document.addEventListener('pointerlockchange', () => {
    I.bloqueado = document.pointerLockElement === canvas;
    if (!I.bloqueado) I.disparar = false;
    G.emit('input:bloqueo', { bloqueado: I.bloqueado });
  });
  canvas.addEventListener('mousedown', (e) => {
    if (G.tactil) return;
    if (!I.bloqueado) { if (G.estado === 'jugando') I.pedirBloqueo(); return; }
    if (e.button === 0) I.disparar = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) I.disparar = false; });
  addEventListener('mousemove', (e) => { if (I.bloqueado) { I.mirar.dx += e.movementX; I.mirar.dy += e.movementY; } });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Táctil
  const joy = { activo: false, id: null, cx: 0, cy: 0 };
  const mira = { id: null, x: 0, y: 0 };
  const capa = document.getElementById('tactil');
  const base = document.getElementById('joy-base'), palo = document.getElementById('joy-palo');
  const R = 56;
  function joyMover(t) {
    let dx = t.clientX - joy.cx, dy = t.clientY - joy.cy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    palo.style.transform = `translate(${dx}px, ${dy}px)`;
    I.mover.x = dx / R; I.mover.y = -dy / R; I.correr = d > R * 0.95;
  }
  if (capa) {
    capa.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        const boton = t.target.closest?.('[data-accion]');
        if (boton) {
          const a = boton.dataset.accion; boton.classList.add('activo');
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
        if (t.identifier === joy.id) joyMover(t);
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
        if (boton) { boton.classList.remove('activo'); if (boton.dataset.accion === 'disparar') I.disparar = false; }
        if (t.identifier === joy.id) { joy.activo = false; joy.id = null; I.mover.x = I.mover.y = 0; I.correr = false; palo.style.transform = ''; base.classList.remove('visible'); base.style.left = base.style.top = ''; }
        if (t.identifier === mira.id) mira.id = null;
      }
    };
    capa.addEventListener('touchend', fin); capa.addEventListener('touchcancel', fin);
  }
  G.input = I;
  return I;
}
