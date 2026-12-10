// ======================================================================
//  sandbox.js — menú del modo SANDBOX: generar bots, vehículos y zombis, munición infinita,
//  hora del día y reinicio del progreso de investigación. Se abre con B (PC) o con el botón ☰.
// ======================================================================
import * as THREE from 'three';
import { TIPOS } from './vehiculos.js';
import { NODOS } from './investigacion.js';
import { RAMAS } from './vehiculos-phanox.js';

const ACCIONES = [
  ['bot-enemigo', '+ BOT ENEMIGO'], ['bot-aliado', '+ BOT ALIADO'], ['zombi', '+ ZOMBI'],
  ['todoterreno', '+ TODOTERRENO'], ['tanque', '+ TANQUE'], ['bruto', '+ ZOMBI BRUTO'],
  ['camion_artillado', '+ CAMIÓN ARTILLADO'], ['tanque_pesado', '+ TANQUE PESADO'], ['tanque_ligero', '+ TANQUE LIGERO'],
  ['blindado', '+ BLINDADO (APC)'], ['antiaereo', '+ ANTIAÉREO'], ['helicoptero', '+ HELICÓPTERO'], ['avion', '+ AVIÓN (EN EL AIRE)'],
  ['municion', 'MUNICIÓN INFINITA: NO'], ['hora', 'HORA: TARDE'], ['reset-inv', 'REINICIAR INVESTIGACIÓN'],
];
const HORAS = ['tarde', 'mediodia', 'amanecer', 'noche'];
const NOMBRE_HORA = { tarde: 'TARDE', mediodia: 'MEDIODÍA', amanecer: 'AMANECER', noche: 'NOCHE' };
const MAX = { bots: 24, vehiculos: 8, zombis: 20 };

export function crearPanelSandbox(G, { Zombies, lugar }) {
  // capa propia por encima de los controles táctiles (#tactil, z 6) y por debajo de pausa/fin (.capa, z 10)
  const capa = document.createElement('div'); capa.id = 'sandbox-capa'; document.body.append(capa);
  const boton = document.createElement('button'); boton.id = 'btn-sandbox'; boton.className = 'boton chico'; boton.textContent = G.tactil ? '☰' : '☰ SANDBOX (B)';
  const panel = document.createElement('div'); panel.id = 'sandbox-panel'; panel.hidden = true;
  // [Host] 58 vehículos: acciones generales arriba y los vehículos por categoría (chips que llevan a cada rama, lista con scroll)
  const esVeh = (id) => !!TIPOS[id], generales = ACCIONES.filter(([id]) => !esVeh(id));
  const ramaDe = (id) => { const n = NODOS.find((x) => x.id === id); return !n || n.base ? 'RUEDAS' : n.rama; };
  const cats = RAMAS.filter((r) => Object.keys(TIPOS).some((id) => ramaDe(id) === r));
  const vehHTML = cats.map((r) => `<div class="sb-cat" data-cat="${r}"><span class="sb-cat-nombre">${r}</span><div class="sb-grilla sb-veh">${Object.keys(TIPOS).filter((id) => ramaDe(id) === r).map((id) => `<button class="boton chico" data-sb="${id}">+ ${TIPOS[id].nombre}${TIPOS[id].tipo === 'avion' ? ' (EN EL AIRE)' : ''}</button>`).join('')}</div></div>`).join('');
  panel.innerHTML = `<h3>SANDBOX</h3><div class="sb-grilla">${generales.map(([id, t]) => `<button class="boton chico" data-sb="${id}">${t}</button>`).join('')}</div><div class="cats sb-chips">${cats.map((r) => `<button class="cat" data-sbcat="${r}">${r}</button>`).join('')}</div><div class="sb-vehs">${vehHTML}</div><p class="sb-msg" id="sb-msg">Todo está desbloqueado en este modo. No se gana ni se pierde investigación.</p><button class="boton" data-sb="cerrar">CERRAR</button>`;
  capa.append(boton, panel);
  const verCapa = G.alActualizar(() => { capa.style.display = G.estado === 'jugando' ? '' : 'none'; }, { siempre: true });
  const msg = (t) => { panel.querySelector('#sb-msg').textContent = t; };
  let zombies = null, generados = 0, confirmar = 0;
  const j = () => G.jugador;
  const delante = (dist) => { const J = j(), yaw = J.camara?.yaw ?? J.yaw; const p = J.posicion.clone().add(new THREE.Vector3(Math.sin(yaw) * dist, 0, Math.cos(yaw) * dist)); return p; };
  function libre(p) { const L = G.mapa.limites; p.x = THREE.MathUtils.clamp(p.x, L.min.x + 1.5, L.max.x - 1.5); p.z = THREE.MathUtils.clamp(p.z, L.min.z + 1.5, L.max.z - 1.5); G.colisiones.resolverCilindro(p, 0.4, 1.8); p.y = G.colisiones.sueloEn(p.x, p.z, 2); return p; }

  const acciones = {
    async 'bot-enemigo'() { return bot('enemigos'); },
    async 'bot-aliado'() { return bot('aliados'); },
    async zombi() { return zombi('normal'); },
    async bruto() { return zombi('bruto'); },
    async todoterreno() { return vehiculo('todoterreno'); },
    async tanque() { return vehiculo('tanque'); },
    async camion_artillado() { return vehiculo('camion_artillado'); },
    async tanque_pesado() { return vehiculo('tanque_pesado'); },
    async tanque_ligero() { return vehiculo('tanque_ligero'); },
    async blindado() { return vehiculo('blindado'); },
    async antiaereo() { return vehiculo('antiaereo'); },
    async helicoptero() { return vehiculo('helicoptero'); },
    async avion() { return vehiculo('avion'); }, // aparece volando en el borde con vos adentro (ver vehiculos.js generar)
    municion() { const P = G.partida; P.municionInfinita = !P.municionInfinita; etiqueta('municion', `MUNICIÓN INFINITA: ${P.municionInfinita ? 'SÍ' : 'NO'}`); msg(P.municionInfinita ? 'Munición infinita activada.' : 'Munición normal.'); },
    hora() { const i = (HORAS.indexOf(G.ambiente.horaActual) + 1) % HORAS.length; G.ambiente.hora(HORAS[i]); etiqueta('hora', `HORA: ${NOMBRE_HORA[HORAS[i]]}`); msg(`Hora del día: ${NOMBRE_HORA[HORAS[i]]}.`); },
    'reset-inv'() {
      if (!confirmar) { confirmar = 1; etiqueta('reset-inv', 'TOCÁ DE NUEVO PARA CONFIRMAR'); setTimeout(() => { confirmar = 0; etiqueta('reset-inv', 'REINICIAR INVESTIGACIÓN'); }, 3500); return; }
      confirmar = 0; G.investigacion.reiniciar(); try { localStorage.removeItem('eow_vehiculo'); } catch { /* ok */ }
      etiqueta('reset-inv', 'REINICIAR INVESTIGACIÓN'); msg('Investigación reiniciada: 0 RP y solo el TODOTERRENO.');
    },
    cerrar() { abrir(false); },
  };
  for (const id of Object.keys(TIPOS)) acciones[id] ??= () => vehiculo(id); // [Host] todos los vehículos
  async function bot(eq) {
    if ((G.bots?.bots.length ?? 0) >= MAX.bots) return msg(`Máximo ${MAX.bots} bots.`);
    const b = await G.bots.agregar(eq); if (!b) return;
    b.colocar(libre(delante(eq === 'enemigos' ? 16 : 5)), (j().camara?.yaw ?? 0) + (eq === 'enemigos' ? Math.PI : 0));
    msg(`${b.nombre} en el mapa.`);
  }
  async function zombi(tipo) {
    if (!zombies) zombies = await Zombies.iniciar(G, { sandbox: true });
    if (zombies.zombis.length >= MAX.zombis) return msg(`Máximo ${MAX.zombis} zombis.`);
    await zombies.generar(tipo); msg(tipo === 'bruto' ? 'Apareció un zombi BRUTO.' : 'Apareció un zombi.');
  }
  async function vehiculo(tipo) {
    if (generados >= MAX.vehiculos) return msg(`Máximo ${MAX.vehiculos} vehículos generados.`);
    const l = lugar(j(), tipo); const v = await G.vehiculos.generar(tipo, l.pos, l.yaw); if (v) { generados++; msg(v.def.tipo === 'avion' ? `${v.nombre} volando: ya estás adentro.` : `${v.nombre} generado al lado tuyo.`); if (v.def.tipo === 'avion') abrir(false); }
  }
  function etiqueta(id, t) { const b = panel.querySelector(`[data-sb="${id}"]`); if (b) b.textContent = t; }

  function abrir(si = panel.hidden) {
    panel.hidden = !si; G.panelAbierto = si;
    if (si) { G.input.disparar = false; G.input.soltarBloqueo(); etiqueta('hora', `HORA: ${NOMBRE_HORA[G.ambiente.horaActual]}`); }
    else if (!G.tactil && G.estado === 'jugando') G.input.pedirBloqueo();
  }
  panel.addEventListener('click', (e) => { const c = e.target.closest('[data-sbcat]'); if (c) { e.stopPropagation(); panel.querySelector(`.sb-cat[data-cat="${c.dataset.sbcat}"]`)?.scrollIntoView({ block: 'start' }); for (const x of panel.querySelectorAll('[data-sbcat]')) x.classList.toggle('activa', x === c); return; } });
  panel.addEventListener('click', (e) => { const b = e.target.closest('[data-sb]'); if (!b) return; e.stopPropagation(); Promise.resolve(acciones[b.dataset.sb]?.()).catch((err) => console.error(err)); });
  for (const ev of ['touchstart', 'pointerdown', 'mousedown']) panel.addEventListener(ev, (e) => e.stopPropagation()); // que no dispare ni mueva la cámara
  boton.addEventListener('click', (e) => { e.stopPropagation(); abrir(); });
  for (const ev of ['touchstart', 'pointerdown', 'mousedown']) boton.addEventListener(ev, (e) => e.stopPropagation());
  const tecla = (e) => { if (e.code === 'KeyB' && G.estado === 'jugando') abrir(); };
  addEventListener('keydown', tecla);
  const api = { abrir, acciones, get zombies() { return zombies; }, detener() { removeEventListener('keydown', tecla); zombies?.detener(); verCapa?.(); capa.remove(); G.panelAbierto = false; } };
  G.sandbox = api;
  return api;
}
