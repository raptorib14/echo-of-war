// Luz de desierto: sol cálido bajo, cielo degradé, bruma de polvo ámbar y sombras suaves.
import * as THREE from 'three';

export function crearAmbiente(G) {
  const { scene } = G;
  const horizonte = new THREE.Color('#E3C9A6'); // [Host · viernes] ámbar claro: niebla, horizonte y cielo de lejos combinan (antes #e3b48f, que con la niebla larga se veía salmón/rosa)
  scene.fog = new THREE.Fog(horizonte, G.Q.nieblaCerca ?? 40, G.Q.niebla);
  scene.background = horizonte.clone();

  // Cielo: esfera con degradé (no afectada por la niebla).
  const cielo = new THREE.Mesh(new THREE.SphereGeometry((G.Q.lejos ?? 600) * 0.8, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { arriba: { value: new THREE.Color('#E8D4B0') }, medio: { value: new THREE.Color('#E9D0AA') }, abajo: { value: horizonte } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 arriba; uniform vec3 medio; uniform vec3 abajo; varying vec3 vp;
      void main(){ float h = vp.y; vec3 c = h > 0.12 ? mix(medio, arriba, smoothstep(0.12, 0.7, h)) : mix(abajo, medio, smoothstep(-0.02, 0.12, h));
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  // Se dibuja al final (solo donde no hay nada delante): ahorra mucho relleno en celulares.
  cielo.name = 'cielo'; cielo.renderOrder = 999; cielo.frustumCulled = false; scene.add(cielo);

  const hemi = new THREE.HemisphereLight('#f6e6c8', '#a27c58', 1.35); scene.add(hemi);
  const sol = new THREE.DirectionalLight('#ffe2c0', 2.5);
  const dirSol = new THREE.Vector3(-0.62, 0.52, 0.42).normalize(); // sol bajo (~31°), sombras largas
  sol.castShadow = true;
  sol.shadow.mapSize.set(G.Q.sombra, G.Q.sombra);
  const estatica = !!G.Q.sombraEstatica;
  const r = estatica ? 64 : 34; Object.assign(sol.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 160 });
  sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.04; sol.shadow.radius = 3;
  scene.add(sol, sol.target);

  const foco = new THREE.Vector3(), cenEst = new THREE.Vector3(); let distEst = 90, farEst = 200;
  const texel = (2 * r) / sol.shadow.mapSize.x;
  /** Centra la caja de sombras en `p` (alineada a texeles para que no tiemble). */
  function seguir(p) {
    cielo.position.copy(G.camera.position);
    if (estatica) { if (!sol.userData.fija) { sol.userData.fija = true; foco.copy(cenEst); sol.target.position.copy(foco); sol.position.copy(foco).addScaledVector(dirSol, distEst); sol.shadow.camera.far = farEst; sol.shadow.camera.updateProjectionMatrix(); G.renderer.shadowMap.needsUpdate = true; } return; }
    foco.set(Math.round(p.x / texel) * texel, 0, Math.round(p.z / texel) * texel);
    sol.target.position.copy(foco); sol.position.copy(foco).addScaledVector(dirSol, 80);
  }
  G.renderer.shadowMap.autoUpdate = !estatica;
  if (estatica) G.on('listo', () => { G.renderer.shadowMap.needsUpdate = true; });
  seguir(new THREE.Vector3());
  // [Sandbox] Hora del día: cambia sol, cielo, bruma y luz ambiente. 'tarde' es la de siempre.
  const HORAS = {
    tarde: { sol: '#ffe2c0', iSol: 2.5, dir: [-0.62, 0.52, 0.42], hemiA: '#f6e6c8', hemiB: '#a27c58', iHemi: 1.35, arriba: '#E8D4B0', medio: '#E9D0AA', horiz: '#E3C9A6' },
    mediodia: { sol: '#fff4e0', iSol: 3.0, dir: [-0.25, 0.92, 0.3], hemiA: '#fbf1dc', hemiB: '#b8926a', iHemi: 1.5, arriba: '#bcd3dc', medio: '#e6dcc6', horiz: '#e8cfa8' },
    amanecer: { sol: '#ffb98a', iSol: 2.1, dir: [0.7, 0.28, -0.4], hemiA: '#f2cfb4', hemiB: '#8a6450', iHemi: 1.1, arriba: '#d9b7a6', medio: '#efc4a0', horiz: '#e0a07e' },
    noche: { sol: '#9fb4d8', iSol: 0.7, dir: [-0.3, 0.8, 0.35], hemiA: '#6f7fa0', hemiB: '#3a3230', iHemi: 0.75, arriba: '#1d2436', medio: '#3a3f55', horiz: '#4b4a5a' },
  };
  let horaActual = 'tarde';
  function hora(nombre) {
    const h = HORAS[nombre]; if (!h) return horaActual; horaActual = nombre;
    sol.color.set(h.sol); sol.intensity = h.iSol; dirSol.set(...h.dir).normalize();
    hemi.color.set(h.hemiA); hemi.groundColor.set(h.hemiB); hemi.intensity = h.iHemi;
    const u = cielo.material.uniforms; u.arriba.value.set(h.arriba); u.medio.value.set(h.medio); u.abajo.value.set(h.horiz);
    scene.fog.color.set(h.horiz); scene.background.set(h.horiz);
    if (estatica) { sol.userData.fija = false; G.renderer.shadowMap.needsUpdate = true; }
    seguir(G.jugador?.posicion ?? new THREE.Vector3()); G.emit('ambiente:hora', { hora: nombre });
    return nombre;
  }
  /** Al cambiar de mapa: rehace la sombra estática (calidad baja) sobre la geometría nueva. */
  function refrescarSombra() { if (estatica) {
    // [Host · 5x] la sombra fija cubre el mapa entero: r = medio lado mayor + 8 (mapas chicos: 64 como antes; 5x: 128 → 0,125 m por texel)
    const L = G.mapa?.limites; if (L) {
      const rr = Math.max(64, Math.max(L.max.x - L.min.x, L.max.z - L.min.z) / 2 + 8);
      Object.assign(sol.shadow.camera, { left: -rr, right: rr, top: rr, bottom: -rr }); cenEst.set((L.min.x + L.max.x) / 2, 0, (L.min.z + L.max.z) / 2);
      distEst = rr <= 64 ? 90 : rr * 1.4; farEst = rr <= 64 ? 200 : distEst + rr * 1.3; sol.shadow.camera.updateProjectionMatrix();
    } sol.userData.fija = false; G.renderer.shadowMap.needsUpdate = true; seguir(new THREE.Vector3()); } }
  G.ambiente = { sol, hemi, cielo, dirSol, seguir, hora, HORAS, refrescarSombra, get horaActual() { return horaActual; } };
  return G.ambiente;
}
