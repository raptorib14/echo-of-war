// Carabina (hitscan). La usan el jugador y los bots.
import * as THREE from 'three';

export const CARABINA = { nombre: 'CARABINA', cargador: 30, reserva: 150, cadencia: 0.1, danio: 22, multCabeza: 2, alcance: 160, dispersion: 0.012, recarga: 1.8 };
const _d = new THREE.Vector3(), _b = new THREE.Vector3();

export class Arma {
  constructor(G, def = CARABINA) {
    this.G = G; this.def = def; this.balas = def.cargador; this.reserva = def.reserva;
    this.espera = 0; this.recargando = 0;
  }
  get lista() { return this.espera <= 0 && this.recargando <= 0 && this.balas > 0; }
  recargar() {
    if (this.recargando > 0 || this.balas === this.def.cargador || this.reserva <= 0) return false;
    this.recargando = this.def.recarga; this.G.emit('arma:recarga', { arma: this }); return true;
  }
  reiniciar() { this.balas = this.def.cargador; this.reserva = this.def.reserva; this.recargando = 0; this.espera = 0; }
  actualizar(dt) {
    this.espera -= dt;
    if (this.recargando > 0) {
      this.recargando -= dt;
      if (this.recargando <= 0) { const n = Math.min(this.def.cargador - this.balas, this.reserva); this.balas += n; this.reserva -= n; this.recargando = 0; this.G.emit('arma:lista', { arma: this }); }
    }
  }
  /**
   * Dispara. `origen`/`dir`: rayo de puntería (cámara para el jugador, ojos para bots).
   * `extra`: dispersión adicional. Devuelve el impacto (o null).
   */
  disparar(tirador, origen, dir, extra = 0) {
    if (!this.lista) { if (this.balas <= 0 && this.recargando <= 0) this.recargar(); return null; }
    const G = this.G; this.balas--; this.espera = this.def.cadencia;
    const s = this.def.dispersion + extra;
    _d.copy(dir).add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s)).normalize();
    const hit = G.rayo(origen, _d, { max: this.def.alcance, ignorar: tirador });
    const boca = tirador.posBoca ? tirador.posBoca(_b) : _b.copy(origen);
    const fin = hit ? hit.punto : _d.clone().multiplyScalar(this.def.alcance).add(origen);
    G.efectos?.fogonazo(boca); G.efectos?.trazadora(boca, fin, tirador === G.jugador);
    tirador.disparoRetroceso?.();
    G.emit('disparo', { tirador, origen: boca.clone(), destino: fin.clone(), arma: this });
    if (hit) {
      if (hit.actor) {
        const dmg = this.def.danio * (hit.zona === 'cabeza' ? this.def.multCabeza : 1);
        G.efectos?.impacto(hit.punto, hit.actor.esSoldado ? 'soldado' : 'metal', 2);
        G.danio(hit.actor, dmg, { atacante: tirador, arma: this.def.nombre, punto: hit.punto, zona: hit.zona });
      } else G.efectos?.impacto(hit.punto, hit.caja?.material, 3);
    }
    if (this.balas <= 0) this.recargar();
    return hit;
  }
}
