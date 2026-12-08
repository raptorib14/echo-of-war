// Soldado: modelo GLB de viernes + pose + animación procedural (caminar, apuntar, morir).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { geometriaFusionada, materialVertice } from './core.js';

export const SKINS = {
  oliva_h: 'assets/modelos/soldado_oliva_h.glb', oliva_m: 'assets/modelos/soldado_oliva_m.glb',
  arena_h: 'assets/modelos/soldado_arena_h.glb', arena_m: 'assets/modelos/soldado_arena_m.glb',
  negro_h: 'assets/modelos/soldado_negro_h.glb', negro_m: 'assets/modelos/soldado_negro_m.glb',
};
const RIFLE = 'assets/modelos/rifle.glb';
// El modelo mira hacia +Z (convención glTF). yaw = 0 => mira a +Z.
const plantillas = new Map();

async function plantilla(G, skin) {
  if (plantillas.has(skin)) return plantillas.get(skin);
  const p = (async () => {
    const [{ escena, animaciones }, rifle] = await Promise.all([G.cargarGLB(SKINS[skin]), G.cargarGLB(RIFLE)]);
    const raiz = SkeletonUtils.clone(escena);
    G._fusionarPersonaje(raiz);
    // Pose base del artista (pose_heroe: parado con el arma lista).
    const clip = animaciones.find((a) => a.name === 'pose_heroe') ?? animaciones[0];
    if (clip) { const mixer = new THREE.AnimationMixer(raiz); mixer.clipAction(clip).play(); mixer.update(0); }
    raiz.updateMatrixWorld(true);
    const hueso = (n) => raiz.getObjectByName(n);
    // Rifle: lo enganchamos al pecho, entre las dos manos, apuntando al frente.
    const manoR = hueso('hand_R'), manoL = hueso('hand_L'), pecho = hueso('chest');
    const pR = manoR.getWorldPosition(new THREE.Vector3()), pL = manoL.getWorldPosition(new THREE.Vector3());
    const rGeo = geometriaFusionada(rifle.escena);
    const rMesh = new THREE.Mesh(rGeo, materialVertice()); rMesh.name = 'rifle';
    // Empuñadura (origen del rifle) en la mano de atrás; el cañón hacia +Z.
    const atras = pR.z < pL.z ? pR : pL;
    const mundo = new THREE.Matrix4().compose(new THREE.Vector3(atras.x * 0.5 + (pR.x + pL.x) * 0.25, atras.y - 0.12, atras.z - 0.02), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    const local = new THREE.Matrix4().copy(pecho.matrixWorld).invert().multiply(mundo);
    local.decompose(rMesh.position, rMesh.quaternion, rMesh.scale);
    pecho.add(rMesh);
    const boca = new THREE.Object3D(); boca.name = 'boca'; boca.position.set(0, 0.32, 0.46); rMesh.add(boca);
    raiz.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    return raiz;
  })();
  plantillas.set(skin, p);
  return p;
}

export async function precargarSoldados(G, skins = Object.keys(SKINS)) {
  await Promise.all(skins.map((s) => plantilla(G, s)));
}

let texMancha = null;
function manchaSombra() {
  if (!texMancha) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(60,40,25,0.55)'); g.addColorStop(1, 'rgba(60,40,25,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); texMancha = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: texMancha, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.name = 'mancha'; return m;
}

let contador = 0;
export class Soldado {
  /** Usá `await Soldado.crear(G, {equipo, skin, nombre, esJugador})`. */
  static async crear(G, opts) { const s = new Soldado(G, opts); await s._cargar(); return s; }
  constructor(G, { equipo = 'aliados', skin = 'oliva_h', nombre, esJugador = false } = {}) {
    this.G = G; this.id = `s${++contador}`; this.esSoldado = true; this.tipo = 'soldado';
    this.equipo = equipo; this.skin = skin; this.nombre = nombre ?? this.id; this.esJugador = esJugador;
    this.vidaMax = 100; this.vida = 100; this.vivo = true; this.radio = 0.38; this.altura = 1.8;
    this.objeto = new THREE.Group(); this.objeto.name = `soldado_${this.nombre}`;
    this.posicion = this.objeto.position; // pies
    this.velocidad = new THREE.Vector3(); this.enSuelo = true;
    this.yaw = 0; this.pitch = 0; this.enVehiculo = null; this.oculto = false;
    this._fase = 0; this._caida = 0; this._retroceso = 0;
  }
  async _cargar() {
    const p = await plantilla(this.G, this.skin);
    this.modelo = SkeletonUtils.clone(p);
    this.objeto.add(this.modelo);
    if (this.G.Q.sombraEstatica) { // sombras estáticas: el soldado no proyecta, usamos una mancha barata
      this.modelo.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      this.objeto.add(manchaSombra());
    }
    const h = (n) => this.modelo.getObjectByName(n);
    this.huesos = { hips: h('hips'), spine: h('spine'), chest: h('chest'), thighL: h('thigh_L'), thighR: h('thigh_R'), shinL: h('shin_L'), shinR: h('shin_R'), upperL: h('upperarm_L'), upperR: h('upperarm_R') };
    this.base = {}; for (const [k, b] of Object.entries(this.huesos)) this.base[k] = b.quaternion.clone();
    this.baseHipsY = this.huesos.hips.position.y;
    this.boca = this.modelo.getObjectByName('boca');
  }
  get adelante() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  /** Posición de la boca del rifle en mundo. */
  posBoca(out = new THREE.Vector3()) { this.objeto.updateMatrixWorld(true); return this.boca.getWorldPosition(out); }
  /** Punto de los ojos (para rayos de visión). */
  ojos(out = new THREE.Vector3()) { return out.copy(this.posicion).setY(this.posicion.y + 1.6); }

  colocar(p, yaw = 0) { this.posicion.copy(p); this.yaw = yaw; this.velocidad.set(0, 0, 0); this.objeto.rotation.set(0, yaw, 0); }
  revivir(p, yaw = 0) {
    this.vida = this.vidaMax; this.vivo = true; this._caida = 0; this.modelo.rotation.set(0, 0, 0); this.modelo.position.set(0, 0, 0);
    this.objeto.visible = true; this.colocar(p, yaw); this.G.emit('reaparicion', { actor: this });
  }
  disparoRetroceso() { this._retroceso = 1; }
  morir() { this._caida = 0.0001; }

  /** Anima cuerpo. mov = velocidad horizontal (m/s). */
  animar(dt, mov = 0) {
    this.objeto.rotation.y = this.yaw;
    const b = this.base, h = this.huesos, q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
    if (!this.vivo) {
      if (this._caida > 0 && this._caida < 1) {
        this._caida = Math.min(1, this._caida + dt * 2.2);
        const e = 1 - (1 - this._caida) ** 3;
        this.modelo.rotation.x = -e * Math.PI / 2; this.modelo.position.y = e * 0.15;
      }
      return;
    }
    const correr = Math.min(mov / 4.5, 1.6);
    this._fase += dt * (3 + mov * 1.9);
    const s = Math.sin(this._fase) * 0.55 * Math.min(correr, 1.2);
    const rod = (v) => Math.max(0, v);
    h.thighL.quaternion.copy(b.thighL).multiply(q.setFromAxisAngle(X, s));
    h.thighR.quaternion.copy(b.thighR).multiply(q.setFromAxisAngle(X, -s));
    h.shinL.quaternion.copy(b.shinL).multiply(q.setFromAxisAngle(X, -rod(-s) * 1.3 - 0.05 * correr));
    h.shinR.quaternion.copy(b.shinR).multiply(q.setFromAxisAngle(X, -rod(s) * 1.3 - 0.05 * correr));
    h.hips.position.y = this.baseHipsY + Math.abs(Math.cos(this._fase)) * 0.04 * Math.min(correr, 1);
    // Apuntar arriba/abajo inclinando columna y pecho (el rifle cuelga del pecho).
    this._retroceso = Math.max(0, this._retroceso - dt * 12);
    const p = -this.pitch * 0.5 - this._retroceso * 0.04;
    h.spine.quaternion.copy(b.spine).multiply(q.setFromAxisAngle(X, p));
    h.chest.quaternion.copy(b.chest).multiply(q.setFromAxisAngle(X, p));
  }
}
