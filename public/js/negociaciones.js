/* ============ Tablero de negociaciones ============ */
import { volar, volarDesde, desplegarDesde } from './animaciones.js';
import { avataresEquipo, cargarPresencias } from './presencia-equipo.js';
import { ic } from './iconos.js';
import {
  $, $$, esc, nombreLegible, S, get, post, patch, gs, fd, ago, toast, modal, cerrar, confirmar,
  fx, esAdmin, etapa, etapaActiva, ORIGENES, vacio, skeleton, vibrar,
  destacar, animarContador, esMovil, etiquetaLinea
} from './core.js';
import { fichaNeg } from './ficha.js';
import { conectarAdjuntos } from './adjuntos.js';
import { gestosTarjeta, sellar, esqueletoTablero } from './experiencia.js';
import { ABIERTAS, plataforma, llegoPor, selloHTML, estamparSello, urgencia, fmtMin, bandejaHTML, conectarBandeja, focoBandeja, restaurarFoco } from './tarjeta-impar.js';

export const F = { q: '', origen: '', agente: '', marcador: '' };
export let SEL = new Set(), MODO_SEL = false;
let usuarios = [], canales = [];
const bloqueadas = new Set();
const limitesEtapa = new Map();
const BLOQUE_TARJETAS = 60;
let ultimaCarga=0;

export async function vistaNegociaciones() {
  const revision=++ultimaCarga;
  $('#view').innerHTML = esqueletoTablero();
  // El tablero es la prioridad: usuarios y canales no deben impedir mostrar tarjetas.
  const resultado=await get('/negociaciones');
  if(revision!==ultimaCarga || S.vista!=='neg')return;
  S.negociaciones=resultado;
  pintarShell();
  cargarPresencias().catch(()=>{});
  Promise.allSettled([get('/admin/usuarios'),get('/canales')]).then(([u,c])=>{
    if(revision!==ultimaCarga || S.vista!=='neg')return;
    if(u.status==='fulfilled'){
      usuarios=u.value;
      const filtro=$('#f-agente');
      if(filtro){
        const elegido=F.agente;
        filtro.replaceChildren();
        const todos=document.createElement('option');
        todos.value='';todos.textContent='Todos los agentes';filtro.append(todos);
        for(const agente of usuarios.filter(x=>x.rol==='agente')){
          const opcion=document.createElement('option');
          opcion.value=agente.id;opcion.textContent=agente.nombre;
          filtro.append(opcion);
        }
        filtro.value=elegido;
      }
    }
    if(c.status==='fulfilled')canales=c.value;
  });
}

export async function ubicarNegociacion(id, etapaId) {
  Object.assign(F, { q: '', origen: '', agente: '', marcador: '' });
  S.etapaMovil = etapaId;
  MODO_SEL = false; SEL.clear();
  const { ir } = await import('./app.js');
  await ir('neg');
  const tarjeta = $(`[data-id="${id}"]`);
  if (tarjeta) { tarjeta.scrollIntoView({ block: 'center', inline: 'center' }); destacar(tarjeta); }
  await fichaNeg(id);
}

function pintarShell() {
  const puedeBorrar = esAdmin() && fx('eliminarNegociaciones');
  const etapas = S.empresa.etapas || [];
  if (!S.etapaMovil || !etapas.some(e => e.id === S.etapaMovil)) S.etapaMovil = etapas[0]?.id;

  $('#view').innerHTML = `
  <div class="tablero-barra">
    <label class="tablero-buscar"><span class="sr">Buscar negociaciones</span>
      <input id="f-q" type="search" placeholder="Buscar cliente, teléfono o título…" value="${esc(F.q)}"></label>
    <div class="filtros-wrap">
      <button type="button" class="btn ghost sm" id="b-filtros" aria-expanded="false" aria-controls="f-panel">${ic('filtro')} Filtros <span class="filtros-n" id="filtros-n" hidden></span></button>
      <div class="filtros-panel" id="f-panel" role="group" aria-label="Filtros del tablero" hidden>
        <div class="field"><label for="f-origen">Origen</label><select id="f-origen">
          <option value="">Todos los orígenes</option>
          ${ORIGENES.map(o => `<option ${F.origen === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
        <div class="field"><label for="f-marcador">Marcador</label><select id="f-marcador">
          <option value="">Todos los marcadores</option>
          ${[['frecuente', 'Frecuente'], ['regestionado', 'Re gestionado'], ['transferido', 'Transferido'], ['manual', 'Carga manual']]
            .map(([k, t]) => `<option value="${k}" ${F.marcador === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        ${S.usuario.rol !== 'agente' ? `<div class="field"><label for="f-agente">Agente</label><select id="f-agente">
          <option value="">Todos los agentes</option>
          ${usuarios.filter(u => u.rol === 'agente').map(u => `<option value="${u.id}" ${F.agente === u.id ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}</select></div>` : ''}
        <button type="button" class="btn ghost sm" id="b-limpiar-filtros">Limpiar filtros</button>
      </div></div>
    <span class="tablero-espacio"></span>
    ${esAdmin() && fx('cargaManual') ? `<button class="btn sm" id="b-manual">${ic('lapiz')} Carga manual</button>` : ''}
    ${puedeBorrar ? `<button class="btn ${MODO_SEL ? 'danger' : 'ghost'} sm" id="b-sel" aria-label="${MODO_SEL ? 'Salir de selección' : 'Seleccionar negociaciones'}">${MODO_SEL ? '✕ Salir de selección' : `${ic('seleccionar')} Seleccionar`}</button>` : ''}
  </div>
  ${MODO_SEL ? `<div style="padding:10px 18px 0"><div class="card-box fx-pop" style="margin:0;border-color:var(--bad);display:flex;gap:10px;align-items:center;flex-wrap:wrap">
     <b style="flex:1;font-size:var(--fs-sm)">Seleccionadas: <span id="sel-n">${SEL.size}</span></b>
     <button class="btn ghost sm" id="b-seltodo">Seleccionar todo lo visible</button>
     <button class="btn ghost sm" id="b-sellimpiar">Limpiar</button>
     <button class="btn danger sm" id="b-selborrar">${ic('papelera')} Eliminar seleccionadas</button>
     <button class="btn danger sm" id="b-masivo">${ic('alerta')} Eliminación masiva</button></div></div>` : ''}
  <div class="etapa-tabs">${etapas.map(e =>
    `<button class="etapa-tab ${S.etapaMovil === e.id ? 'active' : ''}" data-etapa="${e.id}">
      ${esc(e.nombre)} <span style="opacity:.7" data-cnt="${e.id}">0</span></button>`).join('')}</div>
  <div class="kanban" id="kanban"></div>`;

  let tq;
  $('#f-q').oninput = e => { clearTimeout(tq); F.q = e.target.value; tq = setTimeout(pintarColumnas, 200); };
  $('#f-origen').onchange = e => { F.origen = e.target.value; contarFiltros(); pintarColumnas(); };
  $('#f-marcador').onchange = e => { F.marcador = e.target.value; contarFiltros(); pintarColumnas(); };
  if ($('#f-agente')) $('#f-agente').onchange = e => { F.agente = e.target.value; contarFiltros(); pintarColumnas(); };
  conectarFiltros(); contarFiltros();
  if ($('#b-manual')) $('#b-manual').onclick = () => modalCargaManual();
  if ($('#b-sel')) $('#b-sel').onclick = () => { MODO_SEL = !MODO_SEL; SEL.clear(); pintarShell(); };
  if ($('#b-seltodo')) $('#b-seltodo').onclick = () => { filtradas().forEach(n => SEL.add(n.id)); pintarColumnas(); };
  if ($('#b-sellimpiar')) $('#b-sellimpiar').onclick = () => { SEL.clear(); pintarColumnas(); };
  if ($('#b-selborrar')) $('#b-selborrar').onclick = borrarSeleccion;
  if ($('#b-masivo')) $('#b-masivo').onclick = modalMasivo;
  $$('.etapa-tab').forEach(b => b.onclick = () => { S.etapaMovil = b.dataset.etapa; vibrar(10); pintarShell(); });
  pintarColumnas();
}

/* ---------- Filtros en un botón ---------- */
function contarFiltros() {
  const n = [F.origen, F.marcador, F.agente].filter(Boolean).length, b = $('#filtros-n');
  if (!b) return;
  b.hidden = !n; b.textContent = n;
  $('#b-filtros')?.classList.toggle('activo', !!n);
  $('#b-filtros')?.setAttribute('aria-label', n ? `Filtros, ${n} ${n === 1 ? 'activo' : 'activos'}` : 'Filtros');
}
function conectarFiltros() {
  const boton = $('#b-filtros'), panel = $('#f-panel');
  if (!boton || !panel) return;
  const cerrarPanel = (foco = false) => { panel.hidden = true; boton.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', fuera, true); if (foco) boton.focus(); };
  const fuera = e => { if (!panel.contains(e.target) && !boton.contains(e.target)) cerrarPanel(); };
  boton.onclick = () => {
    if (!panel.hidden) return cerrarPanel();
    panel.hidden = false; boton.setAttribute('aria-expanded', 'true');
    panel.querySelector('select')?.focus();
    document.addEventListener('pointerdown', fuera, true);
  };
  panel.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); cerrarPanel(true); } };
  $('#b-limpiar-filtros').onclick = () => {
    Object.assign(F, { origen: '', marcador: '', agente: '' });
    for (const id of ['f-origen', 'f-marcador', 'f-agente']) { const el = $('#' + id); if (el) el.value = ''; }
    contarFiltros(); pintarColumnas();
  };
}

/* ---------- Columnas cerradas plegadas (solo en PC) ---------- */
const TERMINALES = ['ganado', 'cerrado'];
let plegadas;
try { plegadas = new Set(JSON.parse(localStorage.getItem('impar_plegadas') ?? '["ganado","cerrado"]')); } catch { plegadas = new Set(TERMINALES); }
const guardarPlegadas = () => { try { localStorage.setItem('impar_plegadas', JSON.stringify([...plegadas])); } catch {} };

function filtradas() {
  const q = F.q.toLowerCase();
  return S.negociaciones.filter(n => {
    if (F.origen && n.origen !== F.origen) return false;
    if (F.agente && n.agente_id !== F.agente) return false;
    if (F.marcador && !(n.marcadores || []).includes(F.marcador)) return false;
    if (q && !`${n.cliente || ''} ${n.tel || ''} ${n.titulo || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function pintarColumnas() {
  const ns = filtradas(), k = $('#kanban');
  if (!k) return;
  k.innerHTML = (S.empresa.etapas || []).map((e, i) => {
    const lista = ns.filter(n => n.etapa === e.id);
    lista.sort(e.id === 'espera'
      ? (a, b) => new Date(a.entrada_etapa) - new Date(b.entrada_etapa)
      : (a, b) => new Date(b.actualizado) - new Date(a.actualizado));
    const limite=limitesEtapa.get(e.id)||BLOQUE_TARJETAS;
    const visibles=lista.slice(0,limite);
    const restantes=lista.length-visibles.length;
    const plegable = TERMINALES.includes(e.id), plegada = plegable && plegadas.has(e.id);
    return `<div class="col ${S.etapaMovil === e.id ? 'movil-visible' : ''}${plegada ? ' plegada' : ''}" data-col="${e.id}" style="animation-delay:${i * .05}s">
      ${plegable ? `<button type="button" class="col-plegada-btn" data-desplegar="${e.id}" aria-label="Mostrar ${esc(e.nombre)} (${lista.length})" title="Mostrar ${esc(e.nombre)}">
        <span class="dot" style="background:${e.color}"></span><span class="count">${lista.length}</span><span class="col-plegada-nom">${esc(e.nombre)}</span>${ic('expandir')}</button>` : ''}
      <div class="col-h"><span class="dot" style="background:${e.color}"></span><b>${esc(e.nombre)}</b>
        <span class="count">${lista.length}</span>
        <span class="col-pila" aria-hidden="true" title="${lista.length} negociaciones" style="--hojas:${Math.min(12, Math.ceil(lista.length / 4))};--c:${e.color}"></span>
        ${plegable ? `<button type="button" class="col-plegar" data-plegar="${e.id}" aria-label="Plegar ${esc(e.nombre)}" title="Plegar columna">${ic('plegar')}</button>` : ''}</div>
      ${e.id === 'nuevo' && esAdmin() && fx('cargaManual') ? '<div class="col-quick"><button type="button" class="btn ghost sm" id="b-rapida">+ Crear negociación rápida</button></div>' : ''}
      <div class="col-b" data-body="${e.id}">
        ${visibles.map(n => tarjeta(n)).join('') || vacio('mensaje', 'Sin negociaciones',
          e.id === 'nuevo' ? 'Los contactos entrantes caen acá' : '')}
        ${restantes>0 ? `<button class="btn ghost sm" type="button" data-mas-etapa="${e.id}"
          style="width:100%;margin:10px 0">Mostrar ${Math.min(restantes,BLOQUE_TARJETAS)} más · quedan ${restantes}</button>`:''}
      </div></div>`;
  }).join('');
  (S.empresa.etapas || []).forEach(e => {
    const c = $(`[data-cnt="${e.id}"]`);
    if (c) c.textContent = ns.filter(n => n.etapa === e.id).length;
  });
  if ($('#b-rapida')) $('#b-rapida').onclick = modalNegociacionRapida;
  $$('[data-desplegar]').forEach(b => b.onclick = () => { plegadas.delete(b.dataset.desplegar); guardarPlegadas(); pintarColumnas(); $(`[data-plegar="${b.dataset.desplegar}"]`)?.focus(); });
  $$('[data-plegar]').forEach(b => b.onclick = () => { plegadas.add(b.dataset.plegar); guardarPlegadas(); pintarColumnas(); $(`[data-desplegar="${b.dataset.plegar}"]`)?.focus(); });
  $$('[data-mas-etapa]').forEach(b=>b.onclick=()=>{
    const et=b.dataset.masEtapa;
    limitesEtapa.set(et,(limitesEtapa.get(et)||BLOQUE_TARJETAS)+BLOQUE_TARJETAS);
    pintarColumnas();
  });
  conectarDrag();
  const sn = $('#sel-n'); if (sn) sn.textContent = SEL.size;
}

/* ---------- Patch por ítem ---------- */
export function bloquear(id, ms = 4000) {
  bloqueadas.add(id);
  setTimeout(() => bloqueadas.delete(id), ms);
}

export async function patchTarjeta(id, opts = {}) {
  if (bloqueadas.has(id)) return;
  try {
    const n = await get(`/negociaciones/${id}/resumen`);
    const i = S.negociaciones.findIndex(x => x.id === id);
    const previa = i >= 0 ? S.negociaciones[i] : null;
    const cambioCanal = previa && plataforma(previa).k !== plataforma({ ...previa, ...n }).k;
    const selloViejo = cambioCanal ? selloHTML(previa) : null;
    const foco = focoBandeja(id);
    if (i >= 0) S.negociaciones[i] = { ...S.negociaciones[i], ...n };
    else S.negociaciones.push(n);
    if (!$('#kanban')) return;

    const vieja = $(`[data-id="${id}"]`);
    const destino = $(`[data-body="${n.etapa}"]`);
    if (!destino) { if (vieja) vieja.remove(); actualizarContadores(); return; }

    const tmp = document.createElement('div');
    tmp.innerHTML = tarjeta(n);
    const nueva = tmp.firstElementChild;

    if (vieja && vieja.closest('.col-b') === destino) {
      // Si todavía está viajando, la nueva sigue el vuelo desde donde va (sin saltos).
      const enVuelo = vieja.classList.contains('volando') ? vieja.getBoundingClientRect() : null;
      vieja.replaceWith(nueva);
      if (enVuelo) volarDesde(nueva, enVuelo);
    } else {
      // Cambió de etapa (otro agente o el sistema): la tarjeta viaja hasta su nueva columna.
      const desde = vieja ? vieja.getBoundingClientRect() : null;
      if (vieja) vieja.remove();
      const vac = destino.querySelector('.empty'); if (vac) vac.remove();
      if (n.etapa === 'espera') destino.appendChild(nueva); else destino.prepend(nueva);
      if (opts.nueva) { nueva.classList.add('nueva'); vibrar(22); }
      if (desde) volarDesde(nueva, desde);
    }
    conectarTarjeta(nueva);
    restaurarFoco(nueva, foco);
    if (cambioCanal) estamparSello(nueva, selloViejo);
    if (opts.destacar) destacar(nueva);
    actualizarContadores();
  } catch (e) {
    // 404: se borró o dejó de ser visible para este usuario (por ejemplo, se transfirió a otra persona).
    // La tarjeta no puede quedar en pantalla con datos que ya no le corresponden.
    if (e.status === 404 || e.status === 403) quitarTarjetas([id]);
  }
}

export function quitarTarjetas(ids) {
  ids.forEach(id => {
    const el = $(`[data-id="${id}"]`); if (el) el.remove();
    S.negociaciones = S.negociaciones.filter(n => n.id !== id);
  });
  actualizarContadores();
}

function actualizarContadores() {
  (S.empresa.etapas || []).forEach(e => {
    const body = $(`[data-body="${e.id}"]`); if (!body) return;
    // Los contadores representan toda la cartera, no solo las tarjetas del bloque visible.
    const n=filtradas().filter(x=>x.etapa===e.id).length;
    const col = body.closest('.col');
    for (const c of col ? col.querySelectorAll('.count') : []) if (c.textContent !== String(n)) { c.textContent = n; if (c.offsetParent) animarContador(c); }
    const bp = col?.querySelector('[data-desplegar]'); if (bp) bp.setAttribute('aria-label', bp.getAttribute('aria-label').replace(/\(\d+\)$/, `(${n})`));
    const t = $(`[data-cnt="${e.id}"]`); if (t) t.textContent = n;
    if (!n && !body.querySelector('.empty')) body.innerHTML = vacio('mensaje', 'Sin negociaciones', '');
  });
}

/* ---------- Tarjeta ---------- */
const CANAL_IC = { wa: 'mensaje', fb: 'mensaje', ig: 'camara', tel: 'telefono', otro: 'mensaje' };
/** En la tarjeta: con qué línea está hoy la negociación (verificado = Cloud API, normal = QR). */
function insigniaLinea(n) {
  const l = String(n.canal_tipo || '').startsWith('whatsapp') ? etiquetaLinea(n.canal_tipo, n.canal_nombre) : null;
  if (!l) return '';
  const breve = n.canal_tipo === 'whatsapp_api' ? 'Verificado' : 'Normal';
  return `<span class="card-linea ${l.clase}" title="${esc(l.texto)}${n.canal_nombre ? ' · ' + esc(n.canal_nombre) : ''}">${ic(l.icono)}${breve}</span>`;
}
const primerNombre = v => String(v || '').trim().split(/\s+/).slice(0, 2).join(' ');
function tarjeta(n) {
  const marc = n.marcadores || [];
  const abierta = ABIERTAS.includes(n.etapa);
  const chips = [];
  // Cliente frecuente: por sus compras ganadas (sin montos) o por la marca manual.
  const compras = Number(n.compras) || 0;
  if (compras >= 2) chips.push(`<span class="tj-et tj-fre">${ic('estrella')} Cliente frecuente · ${compras} compras</span>`);
  else if (marc.includes('frecuente') && fx('marcadorFrecuente')) chips.push(`<span class="tj-et tj-fre">${ic('estrella')} Cliente frecuente</span>`);
  if (marc.includes('regestionado') && fx('marcadorRegestion')) chips.push(`<span class="tj-et">${ic('regestion')} Re gestionado</span>`);
  const trVigente = n.transferencia && !['ganado', 'cerrado'].includes(n.etapa);
  if (marc.includes('transferido') && fx('marcadorTransferido') && !trVigente) chips.push(`<span class="tj-et">${ic('transferir')} Transferido</span>`);
  if (marc.includes('manual')) chips.push(`<span class="tj-et">${ic('lapiz')} Manual</span>`);
  if (Number(n.n_ubicaciones) > 0) chips.push(`<span class="tj-et">${ic('pin')} Dirección</span>`);
  if (n.bot_activo === false) chips.push(`<span class="tj-et">${ic('bot')} Bot apagado</span>`);
  // Transferencia vigente: quién pasó la negociación a quién, hasta que se cierre.
  const tr = n.transferencia;
  if (trVigente) chips.unshift(`<span class="tj-et tj-tr" title="Transferida por ${esc(tr.por || tr.de || '')}">${ic('transferir')} ${esc(primerNombre(tr.de) || 'Sin asignar')} → ${esc(primerNombre(tr.a))}</span>`);
  const u = abierta ? urgencia(n) : null;
  if (u?.nivel === 0) chips.unshift(`<span class="tj-et tj-luna">${ic('luna')} Fuera de horario · se atiende ${esc(u.abre)}</span>`);
  const visibles = chips.slice(0, 3), ocultos = chips.slice(3);
  const fecha = fd(n.creado);
  const monto = n.etapa === 'ganado' && n.monto_cierre
    ? `<b class="tj-monto">${gs(n.monto_cierre)}</b>` : (n.valor ? gs(n.valor) : '');
  const p = plataforma(n), origen = llegoPor(n);
  const linea = n.canal_nombre ? `${esc(n.canal_nombre)}${p.verificado ? ' (verificado)' : ''}` : esc(p.nombre);
  const ult = n.ultimo_cliente;
  const vistaPrevia = abierta && ult ? `<div class="tj-msg" title="Último mensaje del cliente">${esc(ult.txt || ({ imagen: 'Imagen', video: 'Video', audio: 'Audio', documento: 'Documento' }[ult.tipo] || 'Mensaje'))}</div>` : '';

  // Pie: cuánto espera el cliente, quién le está escribiendo, demora; o seguimiento / fecha.
  let pie = '', barra = '', nivel = '';
  const quien = (S.presencia?.[n.id] || []).find(x => x.id !== S.usuario?.id && x.redactando);
  const escribe = quien ? `<span class="tj-esc"><span class="tj-av">${esc(String(quien.nombre || '?')[0])}</span>${esc(String(quien.nombre || '').split(' ')[0])} está escribiendo<span class="tj-dots"><i></i><i></i><i></i></span></span>` : '';
  if (u) {
    nivel = ` tj-n${u.nivel}`;
    const izq = u.nivel === 0 ? `<span class="tj-esp">${ic('pausa')} Espera en pausa</span>`
      : `<span class="tj-esp"><span class="tj-pulso"></span>${n.etapa === 'nuevo' ? 'Sin respuesta' : 'Espera'} ${fmtMin(u.minutos)}</span>`;
    const der = escribe || (u.nivel === 4 ? '<span class="tj-dem">DEMORADA</span>'
      : `<span class="tj-txt">${u.nivel === 0 ? 'Sucursal cerrada' : u.nivel === 3 ? 'Responder ahora' : n.etapa === 'nuevo' ? 'Nuevo' : 'Cliente espera'}</span>`);
    pie = `<div class="tj-pie">${izq}<span class="tj-der">${der}</span></div>`;
    barra = `<div class="tj-sla"><i style="width:${u.nivel === 0 ? 0 : Math.max(4, u.pct)}%"></i></div>`;
  } else if (n.etapa === 'contactado') {
    const horas = (Date.now() - new Date(n.entrada_etapa)) / 3600000;
    const pct = Math.min(100, horas / (S.empresa.reglas?.slaHoras || 24) * 100);
    nivel = pct >= 90 ? ' tj-n3' : '';
    pie = `<div class="tj-pie"><span class="tj-esp">${ic('reloj')} En seguimiento hace ${ago(n.entrada_etapa)}</span><span class="tj-der">${escribe || ''}</span></div>`;
    barra = `<div class="tj-sla tj-seg"><i style="width:${Math.max(4, pct)}%"></i></div>`;
  } else if (n.etapa === 'ganado') {
    pie = `<div class="tj-pie pie-ganado card-pie"><span class="tj-esp">${monto}</span><span class="sello quieto">GANADO</span></div>`;
  }

  return `<div class="card hoja-papel tj${nivel} ${SEL.has(n.id) ? 'sel' : ''}${n.etapa === 'ganado' ? ' ganada' : ''}" data-id="${n.id}" data-canal="${p.k}"
      style="--acc:${etapa(n.etapa).color}" draggable="${MODO_SEL ? 'false' : 'true'}" data-arrastrable="${MODO_SEL ? 'no' : 'si'}">
    ${MODO_SEL ? `<input type="checkbox" class="chk" ${SEL.has(n.id) ? 'checked' : ''} data-chk="${n.id}">` : ''}
    <span class="tj-lomo"></span>
    <div class="tj-cab"><span class="tj-mi"></span><b>IMPAR</b><span class="tj-linea">· ${linea}</span>${avataresEquipo(n.id)}${fecha ? `<span class="tj-f card-fecha" title="Creada">${ic('calendario')} Creada ${fecha}</span>` : ''}</div>
    <div class="tj-cuerpo"><div class="tj-datos">
      <span class="nom">${esc(nombreLegible(n.cliente) || '—')}</span>
      <div class="linea">${n.agente_nombre ? esc(n.agente_nombre) : '<span style="color:var(--warn)">Sin asignar</span>'}${monto && n.etapa !== 'ganado' ? ' · ' + monto : ''}${origen ? ` · Llegó por ${origen}` : ''}</div>
      ${visibles.length ? `<div class="chips tj-chips">${visibles.join('')}${ocultos.length ? `<span class="mas" data-mas="${n.id}">+${ocultos.length}</span>` : ''}</div>` : ''}
      ${ocultos.length ? `<div class="extra">${ocultos.join('')}</div>` : ''}
      ${vistaPrevia}
    </div><div class="tj-zona">${selloHTML(n)}</div></div>
    ${pie}
    ${n.motivo ? `<div class="linea tj-motivo">Motivo: ${esc(n.motivo)}</div>` : ''}
    ${abierta && !MODO_SEL ? bandejaHTML(n) : ''}
    ${barra}</div>`;
}

/** Actualiza en el lugar el pie, la urgencia y la barra de una tarjeta (sin tocar su bandeja). */
function actualizarPieTarjeta(id) {
  const el = $(`.card[data-id="${id}"]`), n = S.negociaciones.find(x => x.id === id);
  if (!el || !n || !ABIERTAS.includes(n.etapa)) return;
  const tmp = document.createElement('div'); tmp.innerHTML = tarjeta(n);
  const nueva = tmp.firstElementChild;
  for (const sel of ['.tj-pie', '.tj-sla', '.tj-chips']) {
    const a = el.querySelector(sel), b = nueva.querySelector(sel);
    if (a && b) { if (a.innerHTML !== b.innerHTML || a.getAttribute('style') !== b.getAttribute('style')) a.replaceWith(b); }
    else if (b && !a) { const ref = sel === '.tj-chips' ? el.querySelector('.tj-msg') : null; ref ? ref.before(b) : null; }
  }
  const niveles = [...el.classList].filter(c => /^tj-n\d$/.test(c));
  const nuevos = [...nueva.classList].filter(c => /^tj-n\d$/.test(c));
  if (niveles.join() !== nuevos.join()) { el.classList.remove(...niveles); el.classList.add(...nuevos); }
}
// El tiempo de espera avanza solo: cada minuto se recalcula la urgencia de las tarjetas abiertas.
setInterval(() => { if ($('#kanban')) S.negociaciones.forEach(n => { if (n.etapa === 'nuevo' || n.etapa === 'espera') actualizarPieTarjeta(n.id); }); }, 60000);
// Quién está escribiendo se ve en el pie de la tarjeta en tiempo real.
window.addEventListener('impar:presencia', e => actualizarPieTarjeta(e.detail?.id));

function conectarDrag() { $$('.card').forEach(conectarTarjeta); conectarColumnas(); }

function conectarTarjeta(el) {
  const id = el.dataset.id;
  gestosTarjeta(el, id);
  el.ondragstart = e => { el.classList.add('drag'); e.dataTransfer.setData('id', id); e.dataTransfer.effectAllowed = 'move'; };
  el.ondragend = () => el.classList.remove('drag');
  el.onclick = e => {
    if (e.target.closest('[data-bandeja]')) return; // la bandeja de respuesta no abre la ficha
    if (e.target.closest('[data-mas]')) { el.classList.toggle('abierta'); return; }
    if (e.target.closest('[data-chk]')) return;
    if (MODO_SEL) { toggleSel(id); return; }
    // La ficha se despliega desde la tarjeta, como una hoja que se abre.
    const desde = el.getBoundingClientRect();
    fichaNeg(id);
    desplegarDesde(desde);
  };
  const chk = el.querySelector('[data-chk]');
  if (chk) chk.onclick = e => { e.stopPropagation(); toggleSel(id); };
  const n = S.negociaciones.find(x => x.id === id);
  if (n) conectarBandeja(el, n, () => patchTarjeta(id));
}

function conectarColumnas() {
  $$('.col').forEach(col => {
    col.ondragover = e => { e.preventDefault(); col.classList.add('drop'); };
    col.ondragleave = () => col.classList.remove('drop');
    col.ondrop = async e => {
      e.preventDefault(); col.classList.remove('drop');
      const id = e.dataTransfer.getData('id');
      if (id) await mover(id, col.dataset.col);
    };
  });
}

function toggleSel(id) {
  SEL.has(id) ? SEL.delete(id) : SEL.add(id);
  const el = $(`[data-id="${id}"]`);
  if (el) { el.classList.toggle('sel', SEL.has(id)); const c = el.querySelector('[data-chk]'); if (c) c.checked = SEL.has(id); }
  const sn = $('#sel-n'); if (sn) sn.textContent = SEL.size;
  vibrar(8);
}

/* ---------- Mover de etapa ---------- */
export async function mover(id, destino, extra = {}) {
  const n = S.negociaciones.find(x => x.id === id);
  if (!n || n.etapa === destino) return;
  if (destino === 'ganado' && fx('montoObligatorio') && !(extra.monto > 0)) return modalGanado(id);
  if (destino === 'cerrado' && !extra.motivo) return modalMotivo(id);

  const el = $(`[data-id="${id}"]`);
  const body = $(`[data-body="${destino}"]`);
  const etapaPrevia = n.etapa;
  if (el && body) {
    bloquear(id);
    const vac = body.querySelector('.empty'); if (vac) vac.remove();
    volar(el, () => { destino === 'espera' ? body.appendChild(el) : body.prepend(el); });
    el.style.setProperty('--acc', etapa(destino).color);
    actualizarContadores();
  }
  try {
    await patch(`/negociaciones/${id}/etapa`, { etapa: destino, ...extra });
    n.etapa = destino;
    if (extra.monto) n.monto_cierre = extra.monto;
    if (extra.motivo) n.motivo = extra.motivo;
    n.entrada_etapa = new Date().toISOString();
    bloqueadas.delete(id);
    // Al cerrar ganado, la tarjeta recibe el sello de tinta con un golpe seco.
    setTimeout(() => Promise.resolve(patchTarjeta(id)).then(() => { if (destino === 'ganado') sellar($(`[data-id="${id}"]`)); }), 80);
    if (destino === 'ganado') { vibrar([18, 50, 18]); toast(`Cerrado ganado por ${gs(extra.monto)}`, 'ok', '¡Venta cerrada!'); }
    else toast(`Movido a ${etapa(destino).nombre}`, 'ok', 'Negociación');
  } catch (e) {
    bloqueadas.delete(id);
    const vuelta = $(`[data-body="${etapaPrevia}"]`);
    if (el && vuelta) { volar(el, () => vuelta.prepend(el)); el.style.setProperty('--acc', etapa(etapaPrevia).color); actualizarContadores(); }
    if (e.data?.error === 'duplicado') {
      toast(e.data.mensaje || 'Ya existe una negociación abierta', 'warn', 'Duplicado evitado');
      if (e.data.negociacionId) fichaNeg(e.data.negociacionId);
    } else if (e.data?.error === 'monto_requerido') modalGanado(id);
    else if (e.data?.error === 'motivo_requerido') modalMotivo(id);
    else toast(e.message, 'bad');
  }
}

function modalGanado(id) {
  const n = S.negociaciones.find(x => x.id === id) || {};
  modal(`<div class="modal-h"><h3>${ic('dinero')} Cerrar ganado · ${esc(nombreLegible(n.cliente || ''))}</h3><button class="x" data-cerrar>✕</button></div>
   <div class="modal-b"><p class="sub" style="margin-top:0">El monto de cierre es obligatorio para registrar la venta.</p>
   <div class="field"><label for="gm">Monto por el cual se cerró (Gs) *</label>
     <input id="gm" type="number" inputmode="numeric" min="1" value="${n.valor || ''}" placeholder="Ej: 3500000"></div>
   <div style="margin:-4px 0 12px;color:var(--muted);font-size:var(--fs-sm)">Vista previa: <b id="gm-p" style="color:var(--ok)">—</b></div>
   <div class="err" id="gm-err"></div></div>
   <div class="modal-f"><button class="btn ghost" data-cerrar>Cancelar</button>
   <button class="btn ok" id="gm-ok">Confirmar cierre ganado</button></div>`);
  const inp = $('#gm');
  const pre = () => $('#gm-p').textContent = inp.value ? gs(inp.value) : '—';
  inp.oninput = pre; pre();
  inp.onkeydown = e => { if (e.key === 'Enter') $('#gm-ok').click(); };
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  $('#gm-ok').onclick = () => {
    const m = Number(inp.value) || 0;
    if (m <= 0) return $('#gm-err').textContent = 'Ingresá un monto mayor a cero.';
    cerrar(); mover(id, 'ganado', { monto: m });
  };
}

function modalMotivo(id) {
  modal(`<div class="modal-h"><h3>Motivo de cierre</h3><button class="x" data-cerrar>✕</button></div>
   <div class="modal-b"><div class="field"><label for="mot">Motivo</label>
   <select id="mot">${(S.empresa.motivos || []).map(m => `<option>${esc(m)}</option>`).join('')}</select></div>
   <div class="field"><label for="motc">Comentario</label><textarea id="motc" rows="3" placeholder="Detalle opcional"></textarea></div></div>
   <div class="modal-f"><button class="btn ghost" data-cerrar>Cancelar</button>
   <button class="btn" id="mot-ok">Cerrar negociación</button></div>`);
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  $('#mot-ok').onclick = () => {
    const m = $('#mot').value, c = $('#motc').value.trim();
    cerrar(); mover(id, 'cerrado', { motivo: m + (c ? ' — ' + c : '') });
  };
}

/* ---------- Creación rápida en Nuevo contacto ---------- */
function modalNegociacionRapida() {
  modal(`<form id="form-rapida">
    <div class="modal-h"><h3>Crear negociación rápida</h3><button type="button" class="x" data-cerrar aria-label="Cerrar">✕</button></div>
    <div class="modal-b">
      <div class="field"><label for="r-nom">Nombre</label><input id="r-nom" required maxlength="200" autocomplete="name"></div>
      <div class="field"><label for="r-tel">Número de teléfono</label><input id="r-tel" type="tel" required maxlength="30" autocomplete="tel" placeholder="Ej.: +595 976 123456"></div>
      <div id="r-dup"></div>
      <div class="field"><label for="r-msg">Mensaje inicial de la conversación</label><textarea id="r-msg" rows="3" required maxlength="10000" placeholder="Escribí el mensaje inicial del cliente"></textarea></div>
      <p class="sub">Se registra en Nuevo contacto. Este mensaje queda en el historial de la conversación.</p>
      <div class="err" id="r-err" role="alert"></div>
    </div>
    <div class="modal-f"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button type="submit" class="btn" id="r-ok">Crear negociación</button></div>
  </form>`);
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  $('#r-nom').focus();
  let timer, enviando = false;
  $('#r-tel').oninput = e => { clearTimeout(timer); const tel=e.target.value; timer=setTimeout(() => chequearDuplicado(tel, '#r-dup'),350); };
  $('#form-rapida').onsubmit = async e => {
    e.preventDefault();
    if (enviando) return;
    const nombre=$('#r-nom').value.trim(), tel=$('#r-tel').value.trim(), mensaje=$('#r-msg').value.trim();
    if (!nombre || !mensaje || !/^\+?[\d\s().-]+$/.test(tel) || tel.replace(/\D/g,'').length < 8 || tel.replace(/\D/g,'').length > 15)
      return $('#r-err').textContent='Completá el nombre, un teléfono válido (8 a 15 dígitos) y el mensaje inicial.';
    const btn=$('#r-ok'), err=$('#r-err');
    enviando=true; btn.disabled=true; err.textContent=''; btn.textContent='Creando…';
    try {
      await post('/negociaciones/manual', { nombre, tel, mensaje, etapa:'nuevo', origen:'otro',
        motivoCarga:'Creación rápida', sucursal:S.usuario.sucursal || S.sucursales[0]?.nombre || '',
        linea:S.usuario.linea || S.empresa.lineas?.[0] || '' });
      clearTimeout(timer); cerrar();
      S.etapaMovil='nuevo'; F.q=''; F.origen=''; F.agente=''; F.marcador='';
      await vistaNegociaciones(); toast('Negociación creada en Nuevo contacto','ok');
    } catch (ex) {
      if (err.isConnected) { err.textContent=ex.data?.mensaje || ex.message; btn.disabled=false; btn.textContent='Crear negociación'; }
    } finally { enviando=false; }
  };
}

/* ---------- Carga manual ---------- */
export function modalCargaManual(pre = {}) {
  const sucs = S.sucursales.map(s => s.nombre);
  const ahora = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  modal(`<div class="modal-h"><h3>${ic('lapiz')} Cargar negociación que no ingresó</h3><button class="x" data-cerrar>✕</button></div>
  <div class="modal-b">
   <p class="sub" style="margin-top:0">Para conversaciones que no entraron al sistema. Queda con marcador
     <span class="tag t-man">${ic('lapiz')} Manual</span> y auditada.</p>
   <div class="card-box"><h3>Datos del cliente</h3>
    <div class="row"><div class="field"><label>Nombre *</label><input id="m-nom" value="${esc(pre.nombre || '')}"></div>
     <div class="field"><label>Teléfono *</label><input id="m-tel" inputmode="tel" value="${esc(pre.tel || '')}"></div>
     <div class="field"><label>Email</label><input id="m-mail" inputmode="email"></div></div>
    <div id="m-dup"></div>
    <div class="row"><div class="field"><label>Documento</label><input id="m-doc"></div>
     <div class="field"><label>Ciudad</label><input id="m-ciu"></div>
     <div class="field"><label>Sucursal</label><select id="m-suc">${sucs.map(s => `<option>${esc(s)}</option>`).join('')}</select></div>
     <div class="field"><label>Línea</label><select id="m-lin">${(S.empresa.lineas || []).map(s => `<option>${esc(s)}</option>`).join('')}</select></div></div></div>
   <div class="card-box"><h3>Datos de la negociación</h3>
    <div class="row"><div class="field"><label>Origen real</label><select id="m-ori">
      ${ORIGENES.map(o => `<option ${pre.origen === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
     <div class="field"><label>Canal</label><select id="m-canal"><option value="">—</option>
      ${canales.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></div>
     <div class="field"><label>Etapa inicial</label><select id="m-et">
      ${(S.empresa.etapas || []).map(e => `<option value="${e.id}" ${e.id === 'contactado' ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></div>
     <div class="field"><label>Responsable</label><select id="m-ag"><option value="">Asignación equitativa</option>
      ${usuarios.map(u => `<option value="${u.id}">${esc(u.nombre)} (${u.rol})</option>`).join('')}</select></div></div>
    <div class="row"><div class="field"><label>Fecha/hora real del contacto</label>
      <input id="m-fec" type="datetime-local" value="${pre.fecha || ahora}"></div>
     <div class="field"><label>Valor estimado (Gs)</label><input id="m-val" type="number" inputmode="numeric" value="0"></div></div>
    <div class="field"><label>Mensaje del cliente que no ingresó *</label>
     <textarea id="m-msg" rows="3" placeholder="Pegá o transcribí el mensaje original">${esc(pre.mensaje || '')}</textarea></div>
    <div class="field"><label>Adjunto que envió el cliente (opcional)</label>
      <div id="m-adj" hidden></div>
      <div class="row" style="position:relative"><button class="btn ghost sm" id="m-adjbtn" type="button">${ic('clip')} Adjuntar archivo</button></div></div>
    <div class="field"><label>Respuesta del agente (opcional)</label><textarea id="m-res" rows="2"></textarea></div>
    <div class="field"><label>Motivo de la carga manual</label><select id="m-why">
      ${['Falla de conexión de WhatsApp', 'Mensaje perdido por el bot', 'Contacto presencial', 'Contacto por llamada', 'Derivación externa', 'Otro']
        .map(o => `<option ${pre.motivo === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div></div>
   <div class="err" id="m-err"></div></div>
  <div class="modal-f"><button class="btn ghost" data-cerrar>Cancelar</button>
   <button class="btn" id="m-ok">Cargar negociación</button></div>`, true);

  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  const adjM = conectarAdjuntos({ inputSel: '#m-msg', barraSel: '#m-adj', botonSel: '#m-adjbtn' });
  let tmr;
  $('#m-tel').oninput = e => { clearTimeout(tmr); tmr = setTimeout(() => chequearDuplicado(e.target.value, '#m-dup'), 350); };
  if (pre.tel) chequearDuplicado(pre.tel, '#m-dup');

  $('#m-ok').onclick = async () => {
    const b = {
      nombre: $('#m-nom').value.trim(), tel: $('#m-tel').value.trim(), email: $('#m-mail').value.trim(),
      doc: $('#m-doc').value.trim(), ciudad: $('#m-ciu').value.trim(), sucursal: $('#m-suc').value,
      linea: $('#m-lin').value, origen: $('#m-ori').value, canalId: $('#m-canal').value || null,
      etapa: $('#m-et').value, agenteId: $('#m-ag').value || null, fecha: $('#m-fec').value,
      valor: Number($('#m-val').value) || 0, mensaje: $('#m-msg').value.trim(),
      respuesta: $('#m-res').value.trim(), motivoCarga: $('#m-why').value,
      archivoId: adjM.archivo?.id || null
    };
    if (!b.nombre || !b.tel || !b.mensaje) return $('#m-err').textContent = 'Nombre, teléfono y mensaje son obligatorios.';
    const btn = $('#m-ok'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Cargando…';
    try {
      await post('/negociaciones/manual', b);
      cerrar(); toast(`Negociación cargada para ${b.nombre}`, 'ok', 'Carga manual'); vistaNegociaciones();
    } catch (e) {
      $('#m-err').innerHTML = esc(e.data?.mensaje || e.message);
      btn.disabled = false; btn.textContent = 'Cargar negociación';
    }
  };
}

export async function chequearDuplicado(tel, sel) {
  const box = $(sel); if (!box) return;
  if (!tel || tel.length < 6) { box.innerHTML = ''; return; }
  try {
    const d = await get(`/contactos/chequeo?tel=${encodeURIComponent(tel)}`);
    if (!d.duplicado) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card-box fx-pop" style="margin:0 0 10px;border-color:var(--warn);padding:11px">
      <b style="font-size:var(--fs-sm)">${ic('alerta')} Ese número ya tiene una negociación abierta</b>
      <div style="color:var(--muted);font-size:var(--fs-sm);margin-top:5px">
        ${esc(d.nombre)} · ${esc(d.etapaNombre)} · ${esc(d.agente || 'sin asignar')}</div>
      <button class="btn ghost sm" style="margin-top:8px" data-abrir="${d.id}">Abrir la existente</button></div>`;
    box.querySelector('[data-abrir]').onclick = () => { cerrar(); fichaNeg(d.id); };
  } catch (e) { box.innerHTML = ''; }
}

/* ---------- Eliminación ---------- */
async function borrarSeleccion() {
  if (!SEL.size) return toast('No hay negociaciones seleccionadas', 'warn');
  const ids = [...SEL];
  modal(`<div class="modal-h"><h3>${ic('papelera')} Eliminar ${ids.length} negociación(es)</h3><button class="x" data-cerrar>✕</button></div>
   <div class="modal-b"><p class="sub" style="margin-top:0">Esta acción no se puede deshacer. Los contactos y su ficha 360° se conservan.</p>
    <div style="max-height:190px;overflow:auto;margin-bottom:12px">${ids.map(i => {
      const n = S.negociaciones.find(x => x.id === i) || {};
      return `<div style="padding:7px 0;border-bottom:1px solid var(--line);font-size:var(--fs-sm)">
        <b>${esc(n.cliente || '')}</b><span style="color:var(--muted)"> · ${esc(etapa(n.etapa).nombre)} · ${fd(n.creado)}</span></div>`;
    }).join('')}</div>
    <div class="field"><label>Motivo de la eliminación</label><input id="del-m" placeholder="Ej: duplicados, prueba, datos erróneos"></div>
    <div class="field"><label>Escribí <b>ELIMINAR</b> para confirmar</label><input id="del-c" placeholder="ELIMINAR"></div>
    <div class="err" id="del-e"></div></div>
   <div class="modal-f"><button class="btn ghost" data-cerrar>Cancelar</button>
    <button class="btn danger" id="del-ok">Eliminar definitivamente</button></div>`);
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  $('#del-ok').onclick = async () => {
    if ($('#del-c').value.trim().toUpperCase() !== 'ELIMINAR')
      return $('#del-e').textContent = 'Escribí ELIMINAR para confirmar.';
    const r = await post('/negociaciones/eliminar', { ids, motivo: $('#del-m').value.trim() });
    cerrar(); quitarTarjetas(ids); SEL.clear();
    toast(`${r.eliminadas} negociación(es) eliminada(s)`, 'warn', 'Eliminación');
  };
}

function modalMasivo() {
  modal(`<div class="modal-h"><h3>${ic('alerta')} Eliminación masiva por filtro</h3><button class="x" data-cerrar>✕</button></div>
  <div class="modal-b"><p class="sub" style="margin-top:0">Solo afecta a <b>${esc(S.empresa.nombre)}</b>.</p>
   <div class="row"><div class="field"><label>Etapa</label><select id="bm-et"><option value="">Todas</option>
     ${(S.empresa.etapas || []).map(e => `<option value="${e.id}">${esc(e.nombre)}</option>`).join('')}</select></div>
    <div class="field"><label>Origen</label><select id="bm-or"><option value="">Todos</option>
      ${ORIGENES.map(o => `<option>${o}</option>`).join('')}</select></div>
    <div class="field"><label>Agente</label><select id="bm-ag"><option value="">Todos</option>
      ${usuarios.map(u => `<option value="${u.id}">${esc(u.nombre)}</option>`).join('')}</select></div></div>
   <div class="row"><div class="field"><label>Creadas desde</label><input id="bm-d1" type="date"></div>
    <div class="field"><label>Creadas hasta</label><input id="bm-d2" type="date"></div>
    <div class="field"><label>Marcador</label><select id="bm-mk"><option value="">Cualquiera</option>
      <option value="manual">Carga manual</option><option value="transferido">Transferido</option>
      <option value="regestionado">Re gestionado</option><option value="frecuente">Frecuente</option></select></div></div>
   <button class="btn ghost sm" id="bm-prev">Previsualizar coincidencias</button>
   <div id="bm-out" style="margin-top:12px"></div></div>
  <div class="modal-f"><button class="btn ghost" data-cerrar>Cancelar</button>
   <button class="btn danger" id="bm-ok">Eliminar coincidencias</button></div>`);
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  const datos = () => ({
    etapa: $('#bm-et').value || null, origen: $('#bm-or').value || null, agenteId: $('#bm-ag').value || null,
    desde: $('#bm-d1').value || null, hasta: $('#bm-d2').value ? $('#bm-d2').value + 'T23:59:59' : null,
    marcador: $('#bm-mk').value || null
  });
  $('#bm-prev').onclick = async () => {
    const r = await post('/negociaciones/eliminar-masivo', { ...datos(), soloPrevia: true });
    $('#bm-out').innerHTML = `<div class="card-box fx-pop" style="margin:0;border-color:${r.total ? 'var(--bad)' : 'var(--line)'}">
      <b style="font-size:var(--fs-sm)">${r.total} negociación(es) coinciden</b>
      <div style="max-height:170px;overflow:auto;margin-top:8px">${r.muestra.map(x =>
        `<div style="font-size:var(--fs-xs);padding:5px 0;border-bottom:1px solid var(--line)">
          ${esc(x.nombre)} · ${esc(etapa(x.etapa).nombre)} · ${fd(x.creado)}</div>`).join('') || '<div class="empty">Sin coincidencias</div>'}
      </div></div>`;
  };
  $('#bm-ok').onclick = async () => {
    const prev = await post('/negociaciones/eliminar-masivo', { ...datos(), soloPrevia: true });
    if (!prev.total) return toast('No hay coincidencias', 'warn');
    cerrar();
    if (!await confirmar('Eliminación masiva',
      `Se eliminarán <b>${prev.total}</b> negociación(es) de ${esc(S.empresa.nombre)}. Esta acción no se puede deshacer.`,
      'Eliminar todo')) return;
    const r = await post('/negociaciones/eliminar-masivo', datos());
    toast(`${r.eliminadas} negociación(es) eliminada(s)`, 'warn', 'Eliminación masiva');
    vistaNegociaciones();
  };
}
