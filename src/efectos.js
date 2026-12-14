// Efectos baratos con pools: trazadoras, fogonazo, polvo de impacto.
import * as THREE from 'three';

export function crearEfectos(G) {
  const { scene } = G;
  // Trazadoras: un solo LineSegments con N segmentos.
  const N = 48; const pos = new Float32Array(N * 6); const col = new Float32Array(N * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const lineas = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, fog: false, depthWrite: false, toneMapped: false }));
  lineas.frustumCulled = false; scene.add(lineas);
  const traz = Array.from({ length: N }, () => ({ vida: 0, a: new THREE.Vector3(), b: new THREE.Vector3(), propia: false }));
  let it = 0;
  const cTraz = new THREE.Color('#fff1c2');
  let cPropia = null; // [Host · pase] trazadora equipada: solo las balas del jugador

  // Fogonazo: sprite aditivo.
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const x = canvas.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.35, 'rgba(255,196,110,0.9)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const texFlash = new THREE.CanvasTexture(canvas); texFlash.colorSpace = THREE.SRGBColorSpace;
  const flashes = Array.from({ length: 10 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFlash, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
    s.visible = false; s.scale.setScalar(0.5); scene.add(s); return { s, vida: 0 };
  });
  let itF = 0;

  // Polvo: sprites suaves color arena.
  const c2 = document.createElement('canvas'); c2.width = c2.height = 64; const y = c2.getContext('2d');
  const g2 = y.createRadialGradient(32, 32, 0, 32, 32, 32); g2.addColorStop(0, 'rgba(255,255,255,0.9)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
  y.fillStyle = g2; y.fillRect(0, 0, 64, 64);
  const texPolvo = new THREE.CanvasTexture(c2);
  const COLORES = { adobe: '#c9a47a', madera: '#7a5638', roca: '#9a5a42', arena: '#d6c19a', metal: '#d8d2c4', carne: '#8e2f22', soldado: '#7d2a1e' };
  const polvos = Array.from({ length: 40 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texPolvo, transparent: true, depthWrite: false, color: '#fff' }));
    s.visible = false; scene.add(s); return { s, vida: 0, v: new THREE.Vector3(), t: 0 };
  });
  let itP = 0;

  const E = {
    trazadora(a, b, propia = false) { const t = traz[it++ % N]; t.a.copy(a); t.b.copy(b); t.vida = 0.07; t.propia = propia; },
    /** [Host · pase] color de la trazadora del jugador (hex) o null para la de siempre. */
    colorPropio(hex) { cPropia = hex ? new THREE.Color(hex) : null; },
    fogonazo(p) { const f = flashes[itF++ % flashes.length]; f.s.position.copy(p); f.s.visible = true; f.vida = 0.05; f.s.material.rotation = Math.random() * 6; f.s.scale.setScalar(0.45 + Math.random() * 0.25); },
    impacto(p, material = 'adobe', n = 3) {
      G.audio?.tocar('impacto', { pos: p, material, minIntervalo: 35, clave: 'imp' });
      for (let i = 0; i < n; i++) {
        const q = polvos[itP++ % polvos.length]; q.s.position.copy(p); q.s.visible = true; q.vida = q.t = 0.45 + Math.random() * 0.25;
        q.s.material.color.set(COLORES[material] ?? COLORES.adobe); q.v.set((Math.random() - 0.5) * 1.6, Math.random() * 1.4 + 0.3, (Math.random() - 0.5) * 1.6);
      }
    },
  };
  G.alActualizar((dt) => {
    let k = 0;
    for (const t of traz) {
      const a = t.vida > 0 ? Math.max(0, t.vida / 0.07) : 0; t.vida -= dt;
      pos.set([t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z], k * 6);
      const c = (t.propia && cPropia ? cPropia : cTraz).clone().multiplyScalar(a); col.set([c.r * 0.2, c.g * 0.2, c.b * 0.2, c.r, c.g, c.b], k * 6); k++;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    for (const f of flashes) if (f.s.visible && (f.vida -= dt) <= 0) f.s.visible = false;
    for (const q of polvos) {
      if (!q.s.visible) continue; q.vida -= dt; if (q.vida <= 0) { q.s.visible = false; continue; }
      const u = 1 - q.vida / q.t; q.s.position.addScaledVector(q.v, dt); q.v.multiplyScalar(0.92);
      q.s.scale.setScalar(0.18 + u * 0.7); q.s.material.opacity = (1 - u) * 0.8;
    }
  }, { siempre: true });
  G.efectos = E;
  return E;
}
