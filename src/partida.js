// Reglas de Team Deathmatch: primer equipo a LIMITE bajas o el que más tenga al terminar el tiempo.
export function crearPartida(G, { limite = 25, duracion = 300, reaparicion = 4, punto = null, modo = 'tdm' } = {}) {
  const P = {
    modo, limite, duracion, tiempoRestante: duracion, puntos: { aliados: 0, enemigos: 0 },
    bajas: new Map(), // actor.id -> {bajas, muertes}
    terminada: false, ganador: null,
  };
  const cola = []; // {actor, t}
  const stats = (a) => { if (!P.bajas.has(a.id)) P.bajas.set(a.id, { bajas: 0, muertes: 0, nombre: a.nombre, equipo: a.equipo }); return P.bajas.get(a.id); };

  const bajas = [];
  bajas.push(G.on('muerte', ({ objetivo, atacante }) => {
    if (P.terminada) return;
    stats(objetivo).muertes++;
    if (atacante && atacante !== objetivo && atacante.equipo && atacante.equipo !== objetivo.equipo) {
      stats(atacante).bajas++; P.puntos[atacante.equipo]++;
      G.emit('puntos', { puntos: { ...P.puntos }, equipo: atacante.equipo });
    }
    if (!objetivo.sinReaparicion && objetivo.revivir) cola.push({ actor: objetivo, t: reaparicion });
    if (P.puntos.aliados >= limite || P.puntos.enemigos >= limite) terminar();
    G.emit('partida:baja', { objetivo, atacante });
  }));

  function terminar() {
    if (P.terminada) return;
    P.terminada = true;
    P.ganador = P.puntos.aliados === P.puntos.enemigos ? 'empate' : (P.puntos.aliados > P.puntos.enemigos ? 'aliados' : 'enemigos');
    G.estado = 'fin'; G.input?.soltarBloqueo();
    G.emit('partida:fin', { ganador: P.ganador, puntos: { ...P.puntos } });
  }
  P.terminar = terminar;
  P.reaparecerEn = (actor) => cola.find((c) => c.actor === actor)?.t ?? 0;

  bajas.push(G.alActualizar((dt) => {
    if (P.terminada) return;
    P.tiempoRestante = Math.max(0, P.tiempoRestante - dt);
    if (P.tiempoRestante <= 0) terminar();
    for (let i = cola.length - 1; i >= 0; i--) {
      const c = cola[i]; c.t -= dt;
      if (c.t <= 0) {
        cola.splice(i, 1);
        const p = (punto?.(c.actor.equipo, c.actor)) ?? G.puntoReaparicion(c.actor.equipo); // [modos] cada modo puede elegir dónde reaparecer
        const yaw = Math.atan2(-p.x, -p.z * 0.3); // mirando hacia el centro del pueblo
        c.actor.revivir(p, yaw);
        if (c.actor === G.jugador) { c.actor.camara.yaw = c.actor.yaw; c.actor.arma?.reiniciar(); }
      }
    }
  }));
  P.detener = () => bajas.forEach((f) => f());
  G.partida = P;
  G.emit('partida:inicio', { modo: P.modo, limite, duracion });
  return P;
}
