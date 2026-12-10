// ======================================================================
//  selector.js — pantallas de INVESTIGACIÓN (árbol de vehículos), SELECTOR de vehículo al entrar
//  a un modo y la ficha del vehículo propio en el HUD. Usa G.investigacion (src/investigacion.js)
//  y TIPOS de src/vehiculos.js.
//  Reglas: el vehículo elegido aparece junto al jugador, se usa UNA vez (se pierde al destruirse o al
//  morir el jugador) y solo se pueden elegir los investigados.
//  Flujo: tarjeta del modo → ELEGÍ EL MAPA (#mapas) → ELEGÍ TU VEHÍCULO (#selector) → COMENZAR.
// ======================================================================
import { TIPOS } from './vehiculos.js';
import { NODOS, RECOMPENSAS } from './investigacion.js';
import { RAMAS } from './vehiculos-phanox.js';
import { MAPAS } from './mapa.js';

const $ = (id) => document.getElementById(id);
const IMG_ = { todoterreno: 'assets/img/veh-todoterreno.webp', tanque: 'assets/img/veh-tanque.webp', camion_artillado: 'assets/img/veh-camion-artillado.webp', tanque_pesado: 'assets/img/veh-tanque-pesado.webp', tanque_ligero: 'assets/img/veh-tanque-ligero.webp', blindado: 'assets/img/veh-blindado.webp', antiaereo: 'assets/img/veh-antiaereo.webp', helicoptero: 'assets/img/veh-helicoptero.webp', avion: 'assets/img/veh-avion.webp', pie: 'assets/img/veh-pie.webp' };
const CLAVE_ELECCION = 'eow_vehiculo', CLAVE_MAPA = 'eow_mapa';
/** Último mapa elegido (localStorage), o el que pide ?mapa= en la URL. */
export function mapaGuardado() {
  const q = new URLSearchParams(location.search).get('mapa'); if (MAPAS[q]) return q;
  try { const m = localStorage.getItem(CLAVE_MAPA); return MAPAS[m] ? m : 'pueblo'; } catch { return 'pueblo'; }
}
// [Host] Con todo el paquete PHANOX hay ~58 vehículos: ícono veh-<id>.webp para los nuevos y categorías (chips) que llevan a cada rama.
const IMG = new Proxy(IMG_, { get: (o, id) => o[id] ?? (TIPOS[id] ? `assets/img/veh-${String(id).replace(/_/g, '-')}.webp` : undefined) });
const ordenados = () => { const ns = NODOS.filter((n) => !n.futuro), base = ns.filter((n) => n.base), resto = ns.filter((n) => !n.base); return [...base, ...RAMAS.flatMap((r) => resto.filter((n) => n.rama === r)), ...resto.filter((n) => !RAMAS.includes(n.rama))]; };
/** Barra de categorías encima de un contenedor con scroll: tocar una rama lleva a su primer elemento. */
function chips(cont, id, primero) {
  let bar = document.getElementById(id);
  if (!bar) { bar = document.createElement('div'); bar.id = id; bar.className = 'cats'; cont.parentNode.insertBefore(bar, cont); }
  const ramas = RAMAS.filter((r) => NODOS.some((n) => n.rama === r && !n.base && !n.futuro));
  bar.innerHTML = ramas.map((r) => `<button class="cat" data-rama="${r}">${r} <small>${NODOS.filter((n) => n.rama === r && !n.base).length}</small></button>`).join('');
  for (const b of bar.querySelectorAll('.cat')) b.addEventListener('click', () => { const e = primero(b.dataset.rama); if (!e) return; e.scrollIntoView({ block: 'nearest', inline: 'start' }); for (const x of bar.querySelectorAll('.cat')) x.classList.toggle('activa', x === b); });
}
const NOMBRES_MODO = { tdm: 'TEAM DEATHMATCH', convoy: 'CONVOY HACK', zombies: 'ZOMBIES', '25v25': '25 VS 25', sandbox: 'SANDBOX · TODO DESBLOQUEADO (SOLO EN ESTE MODO)' };

function ficha(id) {
  if (id === 'pie') return { nombre: 'A PIE', detalle: 'Sin vehículo. Carabina y piernas.', vel: 0.28, res: 0.14, fuego: 'CARABINA', kmh: 22 };
  const d = TIPOS[id]; if (!d) return null;
  // BLINDAJE = vida efectiva contra balas (vida / fracción que entra), en raíz para que se note la diferencia entre los cuatro.
  return { nombre: d.nombre, detalle: d.desc, vel: Math.min(1, d.velMax / 17), res: Math.min(1, Math.max(0.08, Math.sqrt(d.vida / d.blindaje / 21700))), fuego: d.arma ?? 'SIN ARMA', kmh: Math.round(d.velMax * 3.6) };
}
const barra = (etq, v, txt) => `<div class="stat"><span>${etq}</span><i><b style="width:${Math.round(v * 100)}%"></b></i><em>${txt}</em></div>`;

export function crearSelector(G, { alComenzar, alElegirMapa }) {
  const I = G.investigacion;
  let modo = 'tdm', eleccion = 'pie', mapa = mapaGuardado(), desdeMapas = false;
  const el = { sel: $('selector'), cartas: $('sel-cartas'), ayuda: $('sel-ayuda'), inv: $('investigacion'), arbol: $('inv-arbol') };

  // ---------- RP visible ----------
  function pintarRP() { for (const e of document.querySelectorAll('[data-rp]')) e.textContent = I.rp; }
  G.on('investigacion:rp', pintarRP); pintarRP();

  // ---------- Mapa ----------
  const elM = { pan: $('mapas'), cartas: $('mapa-cartas'), seguir: $('mapa-seguir') };
  function pintarMapas() {
    elM.cartas.innerHTML = Object.values(MAPAS).map((m) => `<button class="mcarta ${m.id === mapa ? 'elegida' : ''}" data-mapa="${m.id}" aria-pressed="${m.id === mapa}">
      <div class="mimg"><img src="assets/img/${m.img}.webp" alt="${m.nombre}" draggable="false"></div>
      <h3>${m.nombre}</h3><p class="vdet">${m.desc}</p><span class="vsello">${m.id === mapa ? 'ELEGIDO' : 'ELEGIR'}</span></button>`).join('');
    for (const b of elM.cartas.querySelectorAll('.mcarta')) b.addEventListener('click', () => { mapa = b.dataset.mapa; pintarMapas(); });
  }
  function abrirMapas(m) {
    modo = m; mapa = mapaGuardado();
    $('mapa-modo').textContent = NOMBRES_MODO[m] ?? '';
    $('menu').classList.remove('visible'); el.sel.classList.remove('visible'); elM.pan.classList.add('visible'); pintarMapas();
  }
  elM.seguir.addEventListener('click', async () => {
    if (elM.seguir.disabled) return;
    try { localStorage.setItem(CLAVE_MAPA, mapa); } catch { /* ok */ }
    elM.seguir.disabled = true; const txt = elM.seguir.textContent; elM.seguir.textContent = 'CARGANDO MAPA…';
    try { await alElegirMapa?.(mapa); } catch (e) { console.error(e); }
    elM.seguir.disabled = false; elM.seguir.textContent = txt;
    elM.pan.classList.remove('visible'); desdeMapas = true; abrirSelector(modo);
  });
  $('mapa-volver').addEventListener('click', () => { elM.pan.classList.remove('visible'); $('menu').classList.add('visible'); });

  // ---------- Selector ----------
  function guardada() { try { return localStorage.getItem(CLAVE_ELECCION) ?? 'pie'; } catch { return 'pie'; } }
  function pintarSelector() {
    const ids = ['pie', ...ordenados().map((n) => n.id)];
    chips(el.cartas, 'sel-cats', (r) => el.cartas.querySelector(`.vcarta[data-rama="${r}"]`));
    el.cartas.innerHTML = ids.map((id) => {
      const f = ficha(id), nodo = NODOS.find((n) => n.id === id), bloq = id !== 'pie' && !I.puedeUsar(id, modo);
      return `<button class="vcarta ${bloq ? 'bloqueada' : ''} ${id === eleccion ? 'elegida' : ''}" data-id="${id}" data-rama="${nodo?.base ? 'BASE' : nodo?.rama ?? 'BASE'}" ${bloq ? 'aria-disabled="true"' : ''}>
        <div class="vimg"><img src="${IMG[id]}" alt="${f.nombre}" draggable="false">${bloq ? '<span class="candado" aria-hidden="true"></span>' : ''}</div>
        <h3>${f.nombre}</h3>
        ${barra('VELOCIDAD', f.vel, `${f.kmh} km/h`)}${barra('BLINDAJE', f.res, id === 'pie' ? '—' : `${TIPOS[id].vida} PV`)}
        <p class="vdet">${f.detalle}</p>
        <span class="vsello ${bloq ? 'costo' : ''}">${bloq ? `BLOQUEADO · ${nodo.costo} RP` : (id === eleccion ? 'ELEGIDO' : 'ELEGIR')}</span>
      </button>`;
    }).join('');
    for (const b of el.cartas.querySelectorAll('.vcarta')) b.addEventListener('click', () => {
      const id = b.dataset.id;
      if (id !== 'pie' && !I.puedeUsar(id, modo)) { el.ayuda.textContent = `Todavía no lo investigaste: costo ${NODOS.find((n) => n.id === id).costo} RP (tenés ${I.rp}). Se desbloquea en INVESTIGACIÓN.`; el.ayuda.classList.add('aviso'); return; }
      eleccion = id; el.ayuda.classList.remove('aviso'); textoAyuda(); pintarSelector();
    });
  }
  function textoAyuda() { el.ayuda.textContent = eleccion === 'pie' ? 'Vas a pie. Podés usar los vehículos del mapa que hayas investigado.' : `Tu ${ficha(eleccion).nombre} aparece a tu lado. Lo usás UNA vez: si lo destruyen o morís, no vuelve en esta partida.`; }
  function abrirSelector(m) {
    modo = m; const g = guardada(); eleccion = g === 'pie' || I.puedeUsar(g, m) ? g : 'pie';
    $('sel-modo').textContent = `${NOMBRES_MODO[m] ?? ''} · MAPA ${MAPAS[mapa]?.nombre ?? ''}`;
    $('menu').classList.remove('visible'); el.sel.classList.add('visible'); el.ayuda.classList.remove('aviso'); textoAyuda(); pintarSelector(); pintarRP();
  }
  $('sel-comenzar').addEventListener('click', () => {
    try { localStorage.setItem(CLAVE_ELECCION, eleccion); } catch { /* ok */ }
    el.sel.classList.remove('visible'); alComenzar(modo, { vehiculo: eleccion === 'pie' ? null : eleccion, mapa });
  });
  $('sel-volver').addEventListener('click', () => { el.sel.classList.remove('visible'); if (desdeMapas) abrirMapas(modo); else $('menu').classList.add('visible'); });
  $('sel-investigar').addEventListener('click', () => { el.sel.classList.remove('visible'); abrirInvestigacion('selector'); });

  // ---------- Investigación ----------
  let desde = 'menu';
  function nodoHTML(n) {
    const est = I.estado(n.id), listo = I.puedeInvestigar(n.id), pct = n.costo ? Math.min(1, I.rp / n.costo) : 1;
    let pie = '';
    if (est === 'investigado') pie = '<span class="nsello ok">INVESTIGADO</span>';
    else if (est === 'futuro') pie = '<span class="nsello">PRÓXIMAMENTE</span>';
    else if (est === 'bloqueado') pie = `<span class="nsello bloq">BLOQUEADO · ${n.costo} RP</span>`;
    else pie = listo ? `<span class="nsello listo">INVESTIGAR · ${n.costo} RP</span>` : `<span class="nsello costo">${I.rp} / ${n.costo} RP</span>`;
    const req = n.req ? NODOS.find((x) => x.id === n.req) : null;
    return `<button class="nodo ${est} ${listo ? 'listo' : ''}" data-id="${n.id}" ${est === 'investigado' || est === 'futuro' ? 'aria-disabled="true"' : ''} title="${req && est === 'bloqueado' ? 'Requiere ' + req.nombre : ''}">
      <div class="nimg">${IMG[n.id] ? `<img src="${IMG[n.id]}" alt="" draggable="false">` : '<span class="interrogante">?</span>'}${est === 'bloqueado' || est === 'futuro' ? '<span class="candado" aria-hidden="true"></span>' : ''}</div>
      <h3>${n.nombre}</h3>${n.base ? '<small>BASE</small>' : `<small>REQUIERE ${req.nombre}</small>`}${TIPOS[n.id] ? `<small class="nstats">${Math.round(TIPOS[n.id].velMax * 3.6)} km/h · ${TIPOS[n.id].vida} PV · ${TIPOS[n.id].arma ?? 'SIN ARMA'}</small>` : ''}
      ${est === 'disponible' ? `<i class="prog"><b style="width:${Math.round(pct * 100)}%"></b></i>` : ''}${pie}</button>`;
  }
  function pintarArbol() {
    const ramas = [...new Set(NODOS.filter((n) => !n.base).map((n) => n.rama))];
    const base = NODOS.find((n) => n.base);
    ramas.sort((a, b) => RAMAS.indexOf(a) - RAMAS.indexOf(b));
    chips(el.arbol, 'inv-cats', (r) => el.arbol.querySelector(`.rama[data-rama="${r}"]`));
    el.arbol.innerHTML = `<div class="raiz">${nodoHTML(base)}</div><div class="ramas">${ramas.map((r) => `<div class="rama" data-rama="${r}"><span class="rama-nombre">${r}</span>${NODOS.filter((n) => n.rama === r && !n.base).map((n) => `<span class="flecha" aria-hidden="true"></span>${nodoHTML(n)}`).join('')}</div>`).join('')}</div>`;
    for (const b of el.arbol.querySelectorAll('.nodo')) b.addEventListener('click', () => {
      const id = b.dataset.id, n = NODOS.find((x) => x.id === id), est = I.estado(id);
      const msg = $('inv-msg');
      if (est === 'investigado') msg.textContent = `${n.nombre} ya está investigado.`;
      else if (est === 'futuro') msg.textContent = `${n.nombre}: todavía no está en el juego.`;
      else if (est === 'bloqueado') msg.textContent = `Primero investigá ${NODOS.find((x) => x.id === n.req).nombre}.`;
      else if (!I.puedeInvestigar(id)) msg.textContent = `Te faltan ${n.costo - I.rp} RP para ${n.nombre}. Jugá partidas para ganarlos.`;
      else { I.investigar(id); msg.textContent = `¡${n.nombre} investigado!`; }
      pintarArbol(); pintarRP();
    });
  }
  function abrirInvestigacion(origen = 'menu') {
    desde = origen;
    $('inv-msg').textContent = `Ganás RP jugando: baja +${RECOMPENSAS.baja}, asistencia +${RECOMPENSAS.asistencia}, vehículo enemigo +${RECOMPENSAS.vehiculo}, victoria +${RECOMPENSAS.victoria}, oleada de Zombies +${RECOMPENSAS.oleada}.`;
    $('menu').classList.remove('visible'); el.inv.classList.add('visible'); pintarArbol(); pintarRP();
  }
  function cerrarInvestigacion() { el.inv.classList.remove('visible'); if (desde === 'selector') abrirSelector(modo); else $('menu').classList.add('visible'); }
  $('btn-invest').addEventListener('click', () => abrirInvestigacion('menu'));
  $('inv-volver').addEventListener('click', cerrarInvestigacion);
  // El reinicio del progreso está en el menú del modo SANDBOX (y ?invreset=1 para pruebas).

  // ---------- Ficha del vehículo propio en el HUD ----------
  const chip = $('veh-propio'); let ultimo = '';
  G.alActualizar(() => {
    const v = G.vehiculos?.propio;
    let txt = '', cls = '';
    if (v && G.estado !== 'menu') {
      if (v.usado) { txt = `${v.nombre} · USADO`; cls = 'usado'; }
      else if (v.conductor) { txt = `${v.nombre} · EN USO`; cls = 'uso'; }
      else { txt = `${v.nombre} · LISTO (UNA SOLA VIDA)`; cls = 'listo'; }
    }
    const clave = txt + cls; if (clave === ultimo) return; ultimo = clave;
    chip.textContent = txt; chip.className = cls; chip.hidden = !txt;
  }, { siempre: true });
  G.on('vehiculo:destruido', ({ vehiculo }) => { if (vehiculo.propio) G.hud?.mensaje('TU VEHÍCULO FUE DESTRUIDO · NO VUELVE EN ESTA PARTIDA', 2.8); });

  return { abrirSelector, abrirInvestigacion, abrirMapas, get mapa() { return mapa; } };
}
