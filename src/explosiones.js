// [Host] Explosiones con flipbooks de viernes (vfx_explosiones/FICHA.md): misil, bomba y bala pesada.
// Sprite "boom" + sprite "humo" con crossfade de 90 ms, manchas en el piso con tope y fade, una sola PointLight compartida
// (solo PC, no en baja), sacudida de cámara global por distancia. Todo en pools fijos: no se crean objetos por explosión.
import * as THREE from 'three';

const BASE = 'assets/fx/expl/';
export const TIPOS = {
  misil: { boom: [8, 4, 40], humo: [4, 4, 8], lado: 13, ladoAire: 16, ref: 4.5, dest: [5.5, 0.10, 2.0], chis: [12, 6], terr: [9, 4], polvo: [0, 0], esc: 6, vel: [8, 16], tT: [0.6, 1.0],
    luz: [0xffb45a, 60, 14, 0.02, 0.16], sac: [0.30, 0.26, 40], mancha: [5.5, 0.04, 0.3, 12, 8], part: 9 },
  bomba: { boom: [8, 4, 40], humo: [8, 4, 10], lado: 30, ref: 8, dest: [9.6, 0.14, 3.5], chis: [18, 8], terr: [14, 6], polvo: [0, 0], esc: 8, vel: [10, 20], tT: [0.8, 1.4],
    luz: [0xffc46b, 240, 40, 0.03, 0.45], sac: [0.45, 0.65, 90], mancha: [16, 0.06, 0.4, 25, 15], part: 14, anillo: [13, 0.5] },
  // [Host · v2] bala: la bola de fuego no pasa de 1,5 m (la hoja ocupa ~0,39 del quad → quad de 3,5 m y nunca más grande (la bola mide 0,40 del quad en el pico = 1,4 m)), boom a 46 fps
  // (el fuego se apaga a los ~0,15 s). Se lee por la tierra y las chispas en abanico (partículas del atlas), no por el fuego.
  bala: { boom: [4, 4, 46], humo: [4, 4, 16], lado: 3.5, ref: 1.5, escMin: 0.6, escMax: 1, dest: [1.5, 0.065, 0.45], chis: [10, 5], terr: [9, 4], polvo: [7, 4], esc: 6, vel: [5, 10], tT: [0.4, 0.7],
    luz: [0xffc46b, 15, 6, 0.012, 0.07], sac: [0.10, 0.12, 15], mancha: [1.8, 0.02, 0.15, 6, 4], part: 4 },
};
const CRUCE = 0.09, HUMO_OP = 0.7, HUMO_CERCA = 0.6, M_SAC = 0.35;

export function crearExplosionesFx(G) {
  const movil = !!G.tactil, baja = G.calidad === 'baja', alta = G.calidad === 'alta' && !movil;
  const chica = movil || baja; // hojas de 128 px
  const suelo = String(G.mapa?.id ?? '').startsWith('canon') ? 'roca' : 'arena';
  const tam = baja ? { bomba: 1, misil: 1, bala: 2 } : alta ? { bomba: 3, misil: 6, bala: 12 } : { bomba: 2, misil: 4, bala: 8 };
  const maxSim = baja ? 2 : Infinity, topeManchas = movil ? 10 : 24;
  const loader = new THREE.TextureLoader();
  const base = {}; // nombre -> Texture original (una por hoja)
  const propias = []; // clones y materiales para dispose
  const hoja = (tipo, variante, fase) => {
    const [c, f] = TIPOS[tipo][fase]; return BASE + (chica ? 'movil/' : '') + tipo + '_' + variante + '_' + fase + '_' + c + 'x' + f + (chica ? '_128' : '') + '.png';
  };
  const cargar = (url) => base[url] ??= new Promise((ok) => loader.load(url, (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; ok(t);
  }, undefined, () => ok(null)));

  // ---- [v2] destello en estrella (sprite aparte), atlas de partículas, mallas opcionales (solo PC alta) ----
  const texDest = { t: null }, celdas = [], geos = {}, fxGeo = {};
  const hayPart = !baja, hayMallas = alta;
  const dummy = new THREE.Object3D();
  const destellos = []; // un sprite por entrada de pool
  const nuevoDestello = (nombre) => { const m = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, opacity: 0 }); const sp = new THREE.Sprite(m); sp.visible = false; sp.renderOrder = 13; sp.name = nombre; sp.frustumCulled = false; G.scene.add(sp); propias.push(m); return sp; };
  // pool de partículas sueltas (cada una con su SpriteMaterial: rotación y opacidad propias; las 16 celdas son clones de una sola imagen)
  const NP = !hayPart ? 0 : alta ? 150 : 56;
  const parts = Array.from({ length: NP }, (_, i) => {
    const m = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, opacity: 0 });
    const sp = new THREE.Sprite(m); sp.visible = false; sp.renderOrder = 11; sp.name = 'expl_part_' + i; sp.frustumCulled = false; G.scene.add(sp); propias.push(m);
    return { sp, vivo: false, t: 0, vida: 1, v: new THREE.Vector3(), tipo: '', s0: 1, s1: 1, g: 9.8, piso: 0, spin: 0, drag: 0 };
  });
  let nPart = 0;
  // escombros GLB (solo PC alta): un InstancedMesh por pieza
  const NOMBRES_ESC = { arena: ['terron_a', 'terron_b', 'adobe_a', 'adobe_b', 'metal_a'], roca: ['roca_a', 'roca_b', 'roca_c', 'terron_a', 'metal_b'] };
  const imeshes = []; const debris = Array.from({ length: hayMallas ? 96 : 0 }, () => ({ vivo: false, k: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), t: 0, vida: 1, esc: 1, piso: 0 }));
  let nDeb = 0;

  // ---- pools de sprites ----
  const nuevoSprite = (fog, orden, nombre) => {
    const m = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog, opacity: 0 });
    const s = new THREE.Sprite(m); s.visible = false; s.renderOrder = orden; s.name = nombre; s.center.set(0.5, 0.14);
    s.frustumCulled = false; G.scene.add(s); propias.push(m); return s;
  };
  const pools = {};
  for (const tipo of Object.keys(TIPOS)) {
    pools[tipo] = Array.from({ length: tam[tipo] }, (_, i) => {
      const e = { tipo, vivo: false, t: 0, esc: 1, aire: false, tex: {}, d: 0, inicio: 0,
        boom: nuevoSprite(false, 11, 'expl_' + tipo + '_boom_' + i), humo: nuevoSprite(true, 10, 'expl_' + tipo + '_humo_' + i) };
      e.dest = nuevoDestello('expl_destello_' + tipo + '_' + i); destellos.push(e.dest); e.dt = 99;
      if (TIPOS[tipo].anillo && !baja) {
        const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        e.anillo = new THREE.Mesh(geoPlano, m); e.anillo.rotation.x = -Math.PI / 2; e.anillo.visible = false; e.anillo.renderOrder = 9; e.anillo.name = 'expl_anillo_' + i;
        G.scene.add(e.anillo); propias.push(m);
      }
      return e;
    });
  }
  // ---- manchas ----
  const manchas = Array.from({ length: topeManchas }, (_, i) => {
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const me = new THREE.Mesh(geoPlano, m); me.rotation.x = -Math.PI / 2; me.visible = false; me.renderOrder = 1; me.name = 'expl_mancha_' + i;
    G.scene.add(me); propias.push(m); return { me, t: 0, vivo: false, k: null, nace: 0 };
  });
  let nMancha = 0;
  const texMancha = {}, texAnillo = { t: null };
  // ---- luz compartida (solo PC y no baja) ----
  let luz = null; const luzE = { t: 9, k: null };
  if (!movil && !baja) { luz = new THREE.PointLight(0xffb45a, 0, 14, 2); luz.name = 'expl_luz'; G.scene.add(luz); }
  // ---- sacudida global ----
  const sacs = []; const sac = { amp: 0, off: new THREE.Vector3() };
  const prevAntes = G.scene.onBeforeRender, prevDespues = G.scene.onAfterRender;
  G.scene.onBeforeRender = function (r, s, cam, ...x) {
    prevAntes?.call(this, r, s, cam, ...x);
    if (sac.amp > 1e-4 && cam === G.camera) {
      const a = sac.amp * M_SAC; sac.off.set((Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * a);
      cam.position.add(sac.off); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    } else sac.off.set(0, 0, 0);
  };
  G.scene.onAfterRender = function (r, s, cam, ...x) {
    if (sac.off.lengthSq() > 0 && cam === G.camera) { cam.position.sub(sac.off); cam.updateMatrixWorld(); sac.off.set(0, 0, 0); }
    prevDespues?.call(this, r, s, cam, ...x);
  };

  // ---- carga: solo la variante del mapa + aire (misil) ----
  let listo = false;
  const ponerTex = (sp, t, cols, filas) => { const c = t.clone(); c.repeat.set(1 / cols, 1 / filas); c.needsUpdate = true; propias.push(c); return c; };
  const listoP = (async () => {
    const tareas = [];
    for (const tipo of Object.keys(TIPOS)) for (const v of tipo === 'misil' ? [suelo, 'aire'] : [suelo]) for (const fase of ['boom', 'humo']) {
      tareas.push(cargar(hoja(tipo, v, fase)).then((t) => {
        if (!t) return; const [c, f] = TIPOS[tipo][fase];
        for (const e of pools[tipo]) (e.tex[v] ??= {})[fase] = ponerTex(e[fase], t, c, f);
      }));
    }
    for (const tipo of Object.keys(TIPOS)) tareas.push(cargar(BASE + 'decales/mancha_' + tipo + '_' + suelo + '.png').then((t) => { texMancha[tipo] = t; }));
    tareas.push(cargar(BASE + 'decales/onda_anillo.png').then((t) => {
      texAnillo.t = t; if (t) for (const e of pools.bomba) if (e.anillo) { e.anillo.material.map = t; e.anillo.material.needsUpdate = true; }
    }));
    // [v2] destello + atlas de partículas del suelo del mapa (+ mallas en alta)
    tareas.push(cargar(BASE + 'decales/destello_estrella.png').then((t) => { texDest.t = t; if (t) for (const d of destellos) d.material.map = t; }));
    if (hayPart) tareas.push(cargar(BASE + 'particulas/particulas_' + suelo + '_4x4_128.png').then((t) => {
      if (!t) return;
      for (let i = 0; i < 16; i++) { const c = t.clone(); c.repeat.set(0.25, 0.25); c.offset.set((i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 4); c.needsUpdate = true; celdas.push(c); propias.push(c); }
    }));
    if (hayMallas) {
      tareas.push(G.cargarGLB(BASE + 'mallas/escombros.glb').then(({ escena }) => { escena.traverse((o) => { if (o.isMesh) geos[o.name] = o.geometry; }); }).catch(() => {}));
      tareas.push(G.cargarGLB(BASE + 'mallas/fx_mallas.glb').then(({ escena }) => { escena.traverse((o) => { if (o.isMesh) fxGeo[o.name] = o.geometry; }); }).catch(() => {}));
    }
    await Promise.all(tareas);
    if (hayMallas) {
      for (const nombre of NOMBRES_ESC[suelo]) if (geos[nombre]) {
        const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); propias.push(m);
        const im = new THREE.InstancedMesh(geos[nombre], m, debris.length); im.count = 0; im.visible = false; im.frustumCulled = false; im.name = 'expl_escombro_' + nombre; imeshes.push(im); G.scene.add(im);
      }
      for (const tipo of ['misil', 'bomba']) for (const e of pools[tipo]) {
        const mk = (g, nombre) => { if (!g) return null; const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, fog: false, opacity: 0 }); propias.push(m);
          const me = new THREE.Mesh(g, m); me.visible = false; me.renderOrder = 10; me.frustumCulled = false; me.name = nombre; G.scene.add(me); return me; };
        if (tipo === 'misil') { e.ico = mk(fxGeo.fx_icoesfera, 'expl_ico'); e.chorro = mk(fxGeo.fx_cono_chorro, 'expl_chorro'); } else e.domo = mk(fxGeo.fx_domo, 'expl_domo');
      }
    }
    listo = true;
  })();

  const _v = new THREE.Vector3();
  const frame = (tex, [cols, filas, fps], t) => {
    const n = cols * filas, i = Math.min(n - 1, Math.max(0, Math.floor(t * fps)));
    tex.offset.set((i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / filas);
  };
  const dur = (k, fase) => (k[fase][0] * k[fase][1]) / k[fase][2];
  const activas = [];
  function apagar(e) { e.vivo = false; e.boom.visible = e.humo.visible = false; e.dest.visible = false; if (e.anillo) e.anillo.visible = false; if (e.ico) e.ico.visible = false; if (e.chorro) e.chorro.visible = false; if (e.domo) e.domo.visible = false; const i = activas.indexOf(e); if (i >= 0) activas.splice(i, 1); }


  // ---------- [v2] destello, partículas sueltas, escombros y mallas ----------
  const _r = new THREE.Vector3(), _u = new THREE.Vector3();
  const rnd = (a, b) => a + Math.random() * (b - a);
  function particula(tipo, cell, p, dir, vel, vida, s0, s1, extra = {}) {
    if (!parts.length || !celdas[cell]) return null;
    const q = parts[nPart++ % parts.length]; q.vivo = true; q.t = 0; q.vida = vida; q.tipo = tipo; q.s0 = s0; q.s1 = s1; q.g = extra.g ?? 0; q.piso = extra.piso ?? -1e9; q.spin = extra.spin ?? 0; q.drag = extra.drag ?? 0; q.a0 = extra.a0 ?? 1;
    q.sp.position.copy(p); q.v.copy(dir).multiplyScalar(vel); const m = q.sp.material; m.map = celdas[cell]; m.rotation = extra.rot ?? 0; m.opacity = q.a0; q.sp.scale.set(s0, s0, 1); q.sp.center.set(0.5, 0.5); q.sp.visible = true; return q;
  }
  const abanico = (maxGrados, minGrados = 0) => { const th = Math.random() * Math.PI * 2, ph = THREE.MathUtils.degToRad(rnd(minGrados, maxGrados)); return _u.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)); };
  function efectosExtra(e, k, p, piso, enAire) {
    const esc = e.esc;
    // destello en estrella aparte (todas las calidades; en baja es lo único extra)
    if (texDest.t) {
      const [lado, , alto] = k.dest; e.dt = 0; e.dest.material.map = texDest.t; e.dest.material.rotation = Math.random() * 0.6 - 0.3;
      e.dest.position.set(p.x, (enAire ? p.y : piso + alto * esc), p.z); e.dest.scale.setScalar(lado * (k === TIPOS.bala ? 1 : esc) * 0.6); e.dest.material.opacity = 1; e.dest.visible = true; e.destLado = lado * (k === TIPOS.bala ? 1 : esc);
    }
    if (hayPart && celdas.length) {
      const f = cfgPart(), o = enAire ? p : _v.set(p.x, piso + 0.15, p.z), org = o.clone();
      const nC = Math.round(k.chis[f]), nT = enAire ? 0 : Math.round(k.terr[f]), nP = enAire ? 0 : Math.round(k.polvo[f]), s = Math.sqrt(esc);
      for (let i = 0; i < nC; i++) { const d = enAire ? _u.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize() : abanico(62); const q = particula('chispa', [0, 1, 2][i % 3], org, d, rnd(k.vel[0], k.vel[1]) * s, rnd(0.22, 0.4), rnd(1.0, 1.5) * s, rnd(1.0, 1.5) * s, { g: 9.8 }); if (q) q.s1 = q.s0; }
      for (let i = 0; i < nT; i++) particula('terron', 4 + (i % 4), org, abanico(42), rnd(k.vel[0] * 0.6, k.vel[1] * 0.8) * s, rnd(0.9, 1.5), rnd(k.tT[0], k.tT[1]) * s, 0, { g: 9.8, piso, spin: rnd(-9, 9), rot: Math.random() * 6 });
      for (let i = 0; i < nP; i++) { const rasante = i >= nP - 2; particula('polvo', 8 + (i % 3), org, abanico(rasante ? 90 : 80, rasante ? 86 : 58), rnd(1.6, 3.4) * s, rnd(0.5, 0.85), rnd(0.5, 0.8) * s, rnd(1.5, 2.3) * s, { drag: 2.2, spin: rnd(-1, 1), rot: Math.random() * 6, a0: 0.85 }); }
    }
    // escombros GLB (solo PC alta)
    if (hayMallas && imeshes.length && !enAire) {
      const n = k.esc, kk = imeshes.length, vs = k.vel;
      for (let i = 0; i < n; i++) {
        const d = debris[nDeb++ % debris.length], dir = abanico(48);
        d.vivo = true; d.k = Math.floor(Math.random() * kk); d.p.set(p.x, piso + 0.3, p.z); d.v.copy(dir).multiplyScalar(rnd(vs[0] * 0.5, vs[1] * 0.75)); d.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        d.w.set(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)); d.t = 0; d.vida = rnd(1.2, 1.9); d.esc = (k === TIPOS.bala ? 1.2 : k === TIPOS.misil ? 1.8 : 2.6) * rnd(0.8, 1.2); d.piso = piso;
      }
    }
    // mallas fx (solo PC alta)
    if (e.ico) { e.ico.visible = true; e.ico.position.set(p.x, enAire ? p.y : piso + 1.8 * esc, p.z); e.ico.scale.setScalar(0.01); e.ico.material.opacity = 0.55; }
    if (e.chorro && !enAire) { e.chorro.visible = true; e.chorro.position.set(p.x, piso, p.z); e.chorro.scale.set(0.01, 0.01, 0.01); e.chorro.material.opacity = 0.6; }
    if (e.domo && !enAire) { e.domo.visible = true; e.domo.position.set(p.x, piso, p.z); e.domo.scale.setScalar(0.01); e.domo.material.opacity = 0.5; }
  }
  const cfgPart = () => (movil || G.calidad === 'media' ? 1 : 0);
  function actualizarExtra(dt) {
    // destellos y mallas por explosión activa
    for (const e of activas) {
      const k = TIPOS[e.tipo], esc = e.esc;
      e.dt += dt; if (e.dest.visible) { const u = e.dt / k.dest[1]; if (u >= 1) e.dest.visible = false; else { e.dest.material.opacity = 1 - u * u; e.dest.scale.setScalar(e.destLado * (0.6 + 0.6 * Math.sqrt(u))); } }
      if (e.ico?.visible) { const u = e.t / 0.2, q = Math.min(1, e.t / 0.12); if (u >= 1) e.ico.visible = false; else { e.ico.scale.setScalar(Math.max(0.01, 2.8 * esc * (1 - (1 - q) * (1 - q)))); e.ico.material.opacity = 0.55 * (1 - u); } }
      if (e.chorro?.visible) { const u = e.t / 0.3, q = Math.min(1, e.t / 0.18); if (u >= 1) e.chorro.visible = false; else { const h = 2.1 * esc * (1 - (1 - q) * (1 - q)); e.chorro.scale.set(Math.max(0.01, 0.9 * esc), Math.max(0.01, h), Math.max(0.01, 0.9 * esc)); e.chorro.material.opacity = 0.6 * (1 - u * u); } }
      if (e.domo?.visible) { const u = e.t / 0.32, q = Math.min(1, e.t / 0.2); if (u >= 1) e.domo.visible = false; else { e.domo.scale.setScalar(Math.max(0.01, 6.5 * esc * (1 - (1 - q) * (1 - q)))); e.domo.material.opacity = 0.5 * (1 - u); } }
    }
    // partículas
    if (parts.length) {
      const cam = G.camera; cam?.updateMatrixWorld?.(); const me = cam?.matrixWorld.elements;
      for (const q of parts) {
        if (!q.vivo) continue; q.t += dt; if (q.t >= q.vida) { q.vivo = false; q.sp.visible = false; continue; }
        const u = q.t / q.vida, sp = q.sp, m = sp.material;
        if (q.drag) q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt));
        q.v.y -= q.g * dt; sp.position.addScaledVector(q.v, dt);
        if (q.tipo === 'terron') { if (sp.position.y <= q.piso) { sp.position.y = q.piso; q.v.set(0, 0, 0); q.g = 0; q.spin = 0; } m.rotation += q.spin * dt; const fin = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1; sp.scale.setScalar(Math.max(0.001, q.s0 * fin)); m.opacity = 1; }
        else if (q.tipo === 'chispa') {
          if (me) { _r.set(me[0], me[1], me[2]); _u.set(me[4], me[5], me[6]); m.rotation = Math.atan2(q.v.dot(_u), q.v.dot(_r)); } // las chispas apuntan a +X: se orientan con la velocidad (sin estirarlas)
          m.opacity = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
        } else { const w = q.s0 + (q.s1 - q.s0) * (1 - (1 - u) * (1 - u)); sp.scale.setScalar(w); m.rotation += q.spin * dt; m.opacity = q.a0 * (1 - u) * Math.min(1, u * 12); }
      }
    }
    // escombros instanciados
    if (imeshes.length) {
      const cuenta = new Array(imeshes.length).fill(0);
      for (const d of debris) {
        if (!d.vivo) continue; d.t += dt; if (d.t >= d.vida) { d.vivo = false; continue; }
        if (d.p.y > d.piso) { d.v.y -= 9.8 * dt; d.p.addScaledVector(d.v, dt); d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt; if (d.p.y <= d.piso) { d.p.y = d.piso + 0.04; d.v.set(0, 0, 0); d.w.set(0, 0, 0); } }
        const u = d.t / d.vida, esc = d.esc * (u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1);
        dummy.position.copy(d.p); dummy.rotation.copy(d.r); dummy.scale.setScalar(Math.max(0.001, esc)); dummy.updateMatrix();
        imeshes[d.k].setMatrixAt(cuenta[d.k]++, dummy.matrix);
      }
      for (let i = 0; i < imeshes.length; i++) { const im = imeshes[i]; im.count = cuenta[i]; im.visible = cuenta[i] > 0; if (cuenta[i]) im.instanceMatrix.needsUpdate = true; }
    }
  }

  const api = {
    suelo, chica, parts, debris, imeshes, destellos, get celdas() { return celdas.length; }, get listo() { return listo; }, listoP, pools, manchas, luz, sac, activas, topeManchas,
    /** p: punto; r: radio "viejo" (visual = 0.75·radio de daño); o: { tipo:'misil'|'bomba'|'bala', radio, aire, luz } */
    lanzar(p, r = 3, o = {}) {
      const radio = o.radio ?? r / 0.75;
      let tipo = o.tipo ?? (radio >= 3 ? 'misil' : 'bala');
      const piso = G.colisiones?.sueloEn ? G.colisiones.sueloEn(p.x, p.z, p.y + 0.5) : 0;
      const enAire = o.aire ?? (p.y - piso > 3);
      if (enAire) tipo = 'misil'; // la hoja de aire es la del misil, escalada por radio/4.5
      const k = TIPOS[tipo], pool = pools[tipo];
      const nPolvoViejo = tipo === 'bala' && !baja && celdas.length ? 0 : Math.round(k.part * (alta ? 1 : baja ? 0.35 : 0.5)); // [v2] la bala ya no usa el polvo redondo y borroso (sigue el sonido)
      G.efectos?.impacto(_v.set(p.x, enAire ? p.y : piso + 0.1, p.z), suelo === 'roca' ? 'roca' : 'adobe', nPolvoViejo);
      if (!listo) return null;
      if (activas.length >= maxSim) apagar(activas[0]);
      const e = pool.find((x) => !x.vivo) ?? pool.reduce((a, b) => (b.t > a.t ? b : a));
      if (e.vivo) apagar(e);
      const v = enAire ? 'aire' : suelo, tx = e.tex[v]; if (!tx?.boom || !tx?.humo) return null;
      e.vivo = true; e.t = 0; e.aire = enAire; e.esc = THREE.MathUtils.clamp(radio / k.ref, k.escMin ?? 0.35, k.escMax ?? 2.5);
      const lado = (enAire ? k.ladoAire : k.lado) * e.esc;
      for (const f of ['boom', 'humo']) {
        const s = e[f]; if (s.material.map !== tx[f]) { s.material.map = tx[f]; s.material.needsUpdate = true; }
        s.center.set(0.5, enAire ? 0.5 : 0.14); s.scale.set(lado, lado, 1); s.position.set(p.x, enAire ? p.y : piso, p.z);
        s.material.opacity = 0; s.visible = f === 'boom'; frame(tx[f], k[f], 0);
      }
      e.boom.material.opacity = 1;
      if (e.anillo && !enAire) { e.anillo.position.set(p.x, piso + 0.06, p.z); e.anillo.scale.setScalar(0.01); e.anillo.visible = !!texAnillo.t; }
      activas.push(e);
      efectosExtra(e, k, p, piso, enAire);
      // luz
      if (luz && o.luz !== false) { luzE.t = 0; luzE.k = k; luz.color.setHex(k.luz[0]); luz.distance = k.luz[2] * Math.max(1, e.esc); luz.position.set(p.x, (enAire ? p.y : piso) + 1.5 * e.esc, p.z); }
      // sacudida (distancia a la cámara al momento de explotar)
      const d = G.camera ? G.camera.position.distanceTo(p) : 999;
      const [amp, dS, alc] = k.sac, alcance = alc * Math.max(1, e.esc * 0.8);
      if (d < alcance) { sacs.push({ amp: amp * (movil ? 0.6 : 1) * (1 - d / alcance) ** 2, dur: dS, t: 0 }); if (sacs.length > 8) sacs.shift(); }
      // mancha: solo sobre piso (tapas de cajas o terreno) y si la explosión fue cerca del suelo
      if (!enAire && p.y - piso < 1.5 && texMancha[tipo]) {
        const m = manchas[nMancha++ % manchas.length]; m.vivo = true; m.t = 0; m.k = k; m.nace = k.mancha[1];
        if (m.me.material.map !== texMancha[tipo]) { m.me.material.map = texMancha[tipo]; m.me.material.needsUpdate = true; }
        m.me.position.set(p.x, piso + 0.03, p.z); m.me.rotation.z = Math.random() * Math.PI * 2; m.me.scale.setScalar(k.mancha[0] * Math.min(1.6, e.esc));
        m.me.material.opacity = 0; m.me.visible = false;
      }
      return e;
    },
    pausa: false, // [Host] solo para capturas
    actualizar(dt) {
      if (api.pausa) return;
      const cam = G.camera;
      for (let i = activas.length - 1; i >= 0; i--) {
        const e = activas[i], k = TIPOS[e.tipo], tx = e.tex[e.aire ? 'aire' : suelo];
        e.t += dt; const db = dur(k, 'boom'), dh = dur(k, 'humo'), t0h = db - CRUCE;
        if (e.t >= t0h + dh) { apagar(e); continue; }
        // boom
        if (e.t < db) { frame(tx.boom, k.boom, e.t); e.boom.material.opacity = e.t > t0h ? Math.max(0, (db - e.t) / CRUCE) : 1; e.boom.visible = true; } else e.boom.visible = false;
        // humo (crossfade de 90 ms; más transparente si la cámara está encima)
        if (e.t >= t0h) {
          const th = e.t - t0h; frame(tx.humo, k.humo, th);
          const tope = cam && cam.position.distanceTo(e.humo.position) < 12 ? HUMO_CERCA : HUMO_OP;
          const entrar = Math.min(1, th / CRUCE), salir = Math.min(1, (dh - th) / (dh * 0.25));
          e.humo.material.opacity = tope * entrar * salir; e.humo.visible = true;
        }
        if (e.anillo?.visible) {
          const [rad, ta] = k.anillo, u = e.t / ta;
          if (u >= 1) e.anillo.visible = false; else { e.anillo.scale.setScalar(Math.max(0.01, rad * 2 * e.esc * u)); e.anillo.material.opacity = 0.5 * (1 - u); }
        }
      }
      actualizarExtra(dt);
      // luz
      if (luz && luzE.k) {
        luzE.t += dt; const [, I, , pico, d] = luzE.k.luz;
        luz.intensity = luzE.t < pico ? I * (luzE.t / pico) : luzE.t < d ? I * (1 - (luzE.t - pico) / (d - pico)) : 0;
        if (luzE.t >= d) { luzE.k = null; luz.intensity = 0; }
      }
      // manchas
      for (const m of manchas) {
        if (!m.vivo) continue; m.t += dt; const [, ap, fin, hold, fade] = m.k.mancha;
        const u = m.t - ap; if (u < 0) continue; m.me.visible = true;
        m.me.material.opacity = u < fin ? u / fin : u < fin + hold ? 1 : Math.max(0, 1 - (u - fin - hold) / fade);
        if (u >= fin + hold + fade) { m.vivo = false; m.me.visible = false; }
      }
      // sacudida
      let a = 0;
      for (let i = sacs.length - 1; i >= 0; i--) { const s = sacs[i]; s.t += dt; if (s.t >= s.dur) { sacs.splice(i, 1); continue; } a += s.amp * (1 - s.t / s.dur) ** 2; }
      sac.amp = Math.min(0.6, a);
    },
    quitar() {
      for (const tipo in pools) for (const e of pools[tipo]) { G.scene.remove(e.boom, e.humo); if (e.anillo) G.scene.remove(e.anillo); }
      for (const m of manchas) G.scene.remove(m.me);
      for (const tipo in pools) for (const e of pools[tipo]) { G.scene.remove(e.dest); if (e.ico) G.scene.remove(e.ico); if (e.chorro) G.scene.remove(e.chorro); if (e.domo) G.scene.remove(e.domo); }
      for (const q of parts) G.scene.remove(q.sp);
      for (const im of imeshes) { G.scene.remove(im); im.dispose(); }
      if (luz) { G.scene.remove(luz); luz.dispose?.(); }
      for (const x of propias) x.dispose();
      Promise.all(Object.values(base)).then((ts) => { for (const t of ts) t?.dispose(); });
      G.scene.onBeforeRender = prevAntes ?? function () {}; G.scene.onAfterRender = prevDespues ?? function () {};
      activas.length = 0; sacs.length = 0; sac.amp = 0;
    },
  };
  G.explosionesFx = api;
  return api;
}
const geoPlano = new THREE.PlaneGeometry(1, 1);
