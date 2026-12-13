// [Host] Explosiones con flipbooks de viernes (vfx_explosiones/FICHA.md): misil, bomba y bala pesada.
// Sprite "boom" + sprite "humo" con crossfade de 90 ms, manchas en el piso con tope y fade, una sola PointLight compartida
// (solo PC, no en baja), sacudida de cámara global por distancia. Todo en pools fijos: no se crean objetos por explosión.
import * as THREE from 'three';

const BASE = 'assets/fx/expl/';
export const TIPOS = {
  misil: { boom: [8, 4, 40], humo: [4, 4, 8], lado: 13, ladoAire: 16, ref: 4.5,
    luz: [0xffb45a, 60, 14, 0.02, 0.16], sac: [0.30, 0.26, 40], mancha: [5.5, 0.04, 0.3, 12, 8], part: 9 },
  bomba: { boom: [8, 4, 40], humo: [8, 4, 10], lado: 30, ref: 8,
    luz: [0xffc46b, 240, 40, 0.03, 0.45], sac: [0.45, 0.65, 90], mancha: [16, 0.06, 0.4, 25, 15], part: 14, anillo: [13, 0.5] },
  bala: { boom: [4, 4, 40], humo: [4, 4, 16], lado: 9, ref: 1.5,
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
    await Promise.all(tareas); listo = true;
  })();

  const _v = new THREE.Vector3();
  const frame = (tex, [cols, filas, fps], t) => {
    const n = cols * filas, i = Math.min(n - 1, Math.max(0, Math.floor(t * fps)));
    tex.offset.set((i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / filas);
  };
  const dur = (k, fase) => (k[fase][0] * k[fase][1]) / k[fase][2];
  const activas = [];
  function apagar(e) { e.vivo = false; e.boom.visible = e.humo.visible = false; if (e.anillo) e.anillo.visible = false; const i = activas.indexOf(e); if (i >= 0) activas.splice(i, 1); }

  const api = {
    suelo, chica, get listo() { return listo; }, listoP, pools, manchas, luz, sac, activas, topeManchas,
    /** p: punto; r: radio "viejo" (visual = 0.75·radio de daño); o: { tipo:'misil'|'bomba'|'bala', radio, aire, luz } */
    lanzar(p, r = 3, o = {}) {
      const radio = o.radio ?? r / 0.75;
      let tipo = o.tipo ?? (radio >= 3 ? 'misil' : 'bala');
      const piso = G.colisiones?.sueloEn ? G.colisiones.sueloEn(p.x, p.z, p.y + 0.5) : 0;
      const enAire = o.aire ?? (p.y - piso > 3);
      if (enAire) tipo = 'misil'; // la hoja de aire es la del misil, escalada por radio/4.5
      const k = TIPOS[tipo], pool = pools[tipo];
      G.efectos?.impacto(_v.set(p.x, enAire ? p.y : piso + 0.1, p.z), suelo === 'roca' ? 'roca' : 'adobe', Math.round(k.part * (alta ? 1 : baja ? 0.35 : 0.5)));
      if (!listo) return null;
      if (activas.length >= maxSim) apagar(activas[0]);
      const e = pool.find((x) => !x.vivo) ?? pool.reduce((a, b) => (b.t > a.t ? b : a));
      if (e.vivo) apagar(e);
      const v = enAire ? 'aire' : suelo, tx = e.tex[v]; if (!tx?.boom || !tx?.humo) return null;
      e.vivo = true; e.t = 0; e.aire = enAire; e.esc = THREE.MathUtils.clamp(radio / k.ref, 0.35, 2.5);
      const lado = (enAire ? k.ladoAire : k.lado) * e.esc;
      for (const f of ['boom', 'humo']) {
        const s = e[f]; if (s.material.map !== tx[f]) { s.material.map = tx[f]; s.material.needsUpdate = true; }
        s.center.set(0.5, enAire ? 0.5 : 0.14); s.scale.set(lado, lado, 1); s.position.set(p.x, enAire ? p.y : piso, p.z);
        s.material.opacity = 0; s.visible = f === 'boom'; frame(tx[f], k[f], 0);
      }
      e.boom.material.opacity = 1;
      if (e.anillo && !enAire) { e.anillo.position.set(p.x, piso + 0.06, p.z); e.anillo.scale.setScalar(0.01); e.anillo.visible = !!texAnillo.t; }
      activas.push(e);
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
