// ======================================================================
//  recompensa.js — [Host] ventana de "¡RECIBISTE!" al reclamar en el pase (tier, nivel, sobrante y RECLAMAR TODO)
//  y al canjear un código que da algo. Pedido de Nico: "que cuando reclamas te muestre que resiviste".
//  Cada premio: ícono, nombre, tipo y cantidad ("+200 RP" en RP). Con varias, grilla con scroll y total de RP.
//  Botones: ACEPTAR y, si hay algo equipable (camo, uniforme, emblema, banner, título, trazadora), EQUIPAR.
//  Usa el sonido de UI que ya existe (audio 'clic'). Se cierra con ACEPTAR, EQUIPAR, Escape o tocando afuera.
//  API (G.recompensa): mostrar({ titulo, origen, items }), cerrar(), abierta.
//    item: { icono, nombre, tipo (clave), cantidad?, equipar?: { tipo, id } }
// ======================================================================

export const NOMBRE_TIPO_REC = { rp: 'RP', vehiculo: 'LICENCIA DE VEHÍCULO', camo: 'CAMO', uniforme: 'UNIFORME', emblema: 'EMBLEMA', banner: 'BANNER', titulo: 'TÍTULO', trazadora: 'TRAZADORA', prestigio: 'PRESTIGIO' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function crearRecompensa(G) {
  const $ = (id) => document.getElementById(id);
  const el = $('recompensa'); if (!el) return null;
  let items = [], antes = null;

  function pintar(o) {
    items = o.items ?? [];
    const varios = items.length > 1;
    $('rec-titulo').textContent = o.titulo ?? (varios ? '¡RECIBISTE ' + items.length + ' RECOMPENSAS!' : '¡RECIBISTE!');
    $('rec-origen').textContent = o.origen ?? '';
    $('rec-lista').classList.toggle('una', !varios);
    $('rec-lista').innerHTML = items.map((it, i) => {
      const tipo = NOMBRE_TIPO_REC[it.tipo] ?? String(it.tipo ?? '').toUpperCase();
      const cant = it.tipo === 'rp' && it.cantidad ? '<b class="rec-cant">+' + it.cantidad + ' RP</b>' : (it.cantidad > 1 ? '<b class="rec-cant">×' + it.cantidad + '</b>' : '');
      return '<div class="rec-item" data-i="' + i + '" data-tipo="' + esc(it.tipo) + '"' + (it.id ? ' data-id="' + esc(it.id) + '"' : '') + '>' +
        '<div class="rec-ico">' + (it.icono ? '<img src="' + esc(it.icono) + '" alt="" draggable="false">' : '') + '</div>' +
        '<div class="rec-nom">' + esc(it.nombre) + '</div><div class="rec-tipo">' + esc(tipo) + '</div>' + cant + '</div>';
    }).join('');
    $('rec-lista').scrollTop = 0;
    const rp = items.filter((it) => it.tipo === 'rp').reduce((s, it) => s + (+it.cantidad || 0), 0);
    $('rec-total').textContent = varios && rp > 0 ? 'TOTAL: +' + rp + ' RP' : '';
    $('rec-total').hidden = !(varios && rp > 0);
    $('rec-equipar').hidden = !items.some((it) => it.equipar);
  }
  function mostrar(o) {
    if (!o?.items?.length) return false;
    antes = document.activeElement;
    pintar(o);
    el.hidden = false; el.classList.remove('visible'); void el.offsetWidth; el.classList.add('visible');
    G.audio?.tocar?.('clic', { ganancia: 1 });
    setTimeout(() => { if (!el.hidden) $('rec-aceptar').focus({ preventScroll: true }); }, 30);
    G.emit('recompensa:mostrar', { items: items.length });
    return true;
  }
  function cerrar() {
    if (el.hidden) return;
    el.classList.remove('visible'); el.hidden = true;
    const a = antes; antes = null;
    if (a && a !== document.body && a.isConnected && !el.contains(a) && (a.id !== 'cod-input' || !G.tactil)) a.focus?.({ preventScroll: true }); // en PC el campo de código recupera el foco
    else if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
    G.emit('recompensa:cerrar', {});
  }
  function equipar() {
    for (const it of items) if (it.equipar) G.pase?.equipar?.(it.equipar.tipo, it.equipar.id);
    cerrar();
  }
  $('rec-aceptar').addEventListener('click', cerrar);
  $('rec-equipar').addEventListener('click', equipar);
  el.addEventListener('click', (e) => { if (e.target === el) cerrar(); });
  // teclado: con la ventana abierta, Escape cierra y el resto de teclas no llega al juego ni a la pantalla de abajo
  addEventListener('keydown', (e) => {
    if (el.hidden) return;
    if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); if (e.code === 'Escape') cerrar(); else if (document.activeElement === $('rec-equipar')) equipar(); else cerrar(); }
    e.stopPropagation();
  }, true);

  const api = { mostrar, cerrar, equipar, get abierta() { return !el.hidden; }, get items() { return items.map((x) => ({ ...x })); } };
  G.recompensa = api;
  return api;
}
