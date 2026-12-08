// Jugador: soldado en tercera persona (hombro), movimiento con colisiones, salto, disparo.
import * as THREE from 'three';
import { Soldado } from './soldado.js';
import { Arma } from './arma.js';

const VEL = 4.6, VEL_CORRER = 7.2, GRAV = 22, SALTO = 7.2;
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3(), _cam = new THREE.Vector3();

export async function crearJugador(G, { skin = 'oliva_h' } = {}) {
  const s = await Soldado.crear(G, { equipo: 'aliados', skin, nombre: 'VOS', esJugador: true });
  G.scene.add(s.objeto); G.registrarActor(s);
  s.arma = new Arma(G);
  const cam = { yaw: Math.PI / 2, pitch: -0.08, dist: 3.4, hombro: 0.62, distActual: 3.4 };
  s.camara = cam;
  /** Gemini: si el jugador maneja, poné s.enVehiculo = vehiculo y este controlador se apaga (cámara incluida
   *  si el vehículo define vehiculo.actualizarCamara(dt, camera, input)). */

  function actualizar(dt) {
    const I = G.input;
    // Mirar
    const sens = I.sensibilidad;
    cam.yaw -= I.mirar.dx * sens; cam.pitch = THREE.MathUtils.clamp(cam.pitch - I.mirar.dy * sens, -1.1, 0.9);
    if (s.enVehiculo) {
      s.enVehiculo.actualizarCamara?.(dt, G.camera, I, cam);
      return;
    }
    s.arma.actualizar(dt);
    if (s.vivo) {
      // Moverse relativo a la cámara
      const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
      let mx = I.mover.x, my = I.mover.y; const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
      const vmax = I.correr && my > 0.3 && !I.disparar ? VEL_CORRER : VEL;
      const wx = fx * my - fz * mx, wz = fz * my + fx * mx; // derecha = (-fz, fx)
      const acel = s.enSuelo ? 14 : 4;
      s.velocidad.x += (wx * vmax - s.velocidad.x) * Math.min(1, acel * dt);
      s.velocidad.z += (wz * vmax - s.velocidad.z) * Math.min(1, acel * dt);
      if (I.pulso('saltar') && s.enSuelo) { s.velocidad.y = SALTO; s.enSuelo = false; }
      if (I.pulso('recargar')) s.arma.recargar();
      // El cuerpo mira hacia donde apunta la cámara.
      s.yaw = cam.yaw; s.pitch = cam.pitch;
      if (I.disparar && s.arma.lista) {
        G.camera.getWorldDirection(_d);
        const hit = s.arma.disparar(s, G.camera.position, _d, Math.hypot(s.velocidad.x, s.velocidad.z) > 5 ? 0.02 : 0);
        cam.pitch = Math.min(0.9, cam.pitch + 0.006); // retroceso
        if (hit?.actor && hit.actor.equipo !== s.equipo) G.emit('jugador:acierto', { zona: hit.zona, actor: hit.actor });
      }
    } else { s.velocidad.x *= 0.9; s.velocidad.z *= 0.9; }
    // Física
    s.velocidad.y -= GRAV * dt;
    s.posicion.addScaledVector(s.velocidad, dt);
    G.colisiones.resolverCilindro(s.posicion, s.radio, s.altura);
    const suelo = G.colisiones.sueloEn(s.posicion.x, s.posicion.z, s.posicion.y, 0.55, 0.2);
    if (s.posicion.y <= suelo) { s.posicion.y = s.enSuelo && suelo - s.posicion.y < 0.6 ? THREE.MathUtils.lerp(s.posicion.y, suelo, Math.min(1, dt * 18)) : suelo; s.velocidad.y = Math.max(0, s.velocidad.y); s.enSuelo = true; if (s.posicion.y < suelo) s.posicion.y = suelo; }
    else if (s.posicion.y - suelo > 0.05) s.enSuelo = false;
    s.animar(dt, Math.hypot(s.velocidad.x, s.velocidad.z));
    actualizarCamara(dt);
  }

  function actualizarCamara(dt) {
    // Cámara sobre el hombro derecho; se acerca si hay pared detrás.
    const cy = Math.cos(cam.pitch);
    _d.set(-Math.sin(cam.yaw) * cy, -Math.sin(cam.pitch), -Math.cos(cam.yaw) * cy); // hacia atrás
    const der = _t.set(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
    _o.copy(s.posicion); _o.y += 1.62; _o.addScaledVector(der, cam.hombro);
    if (!s.vivo) _o.y += 1.2;
    const lejos = cam.dist + (s.vivo ? 0 : 3);
    const hit = G.rayo(_o, _d, { max: lejos, soloMapa: true });
    const objetivo = hit ? Math.max(0.6, hit.dist - 0.25) : lejos;
    cam.distActual = objetivo < cam.distActual ? objetivo : THREE.MathUtils.lerp(cam.distActual, objetivo, Math.min(1, dt * 6));
    _cam.copy(_o).addScaledVector(_d, cam.distActual);
    G.camera.position.copy(_cam);
    G.camera.lookAt(_t.copy(_o).addScaledVector(_d, -10));
    G.ambiente?.seguir(s.posicion);
  }
  s.actualizarCamara = actualizarCamara;
  s.desatascar = () => G.colisiones.resolverCilindro(s.posicion, s.radio, s.altura);
  G.alActualizar(actualizar);
  G.jugador = s;
  return s;
}
