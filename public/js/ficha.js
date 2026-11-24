/* ============ Ficha de negociación · adjuntos · botones · ubicaciones ============ */
import { tildesHTML } from './animaciones.js';
import { seguirConversacion } from './presencia-equipo.js';
import { ic } from './iconos.js';
import {
  $, $$, esc, nombreLegible, S, get, post, patch, put, del, gs, fdate, fd, ago, toast, modal, cerrar,
  confirmar, fx, esAdmin, esMando, etapa, ORIGENES, vacio, vibrar, esMovil, etiquetaLinea, iniciales
} from './core.js';
import { mover, patchTarjeta, quitarTarjetas } from './negociaciones.js';
import { conectarAdjuntos, mediaHTML, activarVisor, subir, elegirArchivo, ICONOS } from './adjuntos.js';
import { conectarEmojis } from './emojis.js';
import { notasHTML,conectarNotas,cargarNotas,cargarCambiosNeg } from './colaboracion.js';
import { actualizarMensajes, mostrarMensajePendiente, confirmarIdPendiente, horaMensaje, cajaQueCrece } from './chat-mensajes.js';
import { combinarHistorial } from './historial-chat.js';
import { enlazarTexto } from './enlaces.js';
import { formularioHistorico,botonAnclarHistorico,activarCargaHistorica } from './carga-historica-impar.js';
import { conectarFicha } from './experiencia.js';
import { bannerRedesHTML, conectarRedesWhatsApp } from './redes-whatsapp.js';
import { plataforma, selloHTML, estamparSello } from './tarjeta-impar.js';

let actual = null, usuarios = [], rapidas = { equipo: [], personales: [] }, adj = null;
let historialVista = null;

export async function fichaNeg(id) {
  modal(`<div class="modal-b" style="text-align:center;padding:48px"><span class="spin lg"></span>
    <div style="color:var(--muted);font-size:var(--fs-sm);margin-top:14px">Cargando conversación…</div></div>`, true);
  try {
    const [n, us, rp] = await Promise.all([
      get(`/negociaciones/${id}`),
      usuarios.length ? Promise.resolve(usuarios) : get('/admin/usuarios'),
      get('/admin/rapidas')
    ]);
    actual = n; usuarios = us; rapidas = rp;
    historialVista = { id:n.id, mensajes:combinarHistorial([],n.mensajes || []),
      cursor:n.mensajesCursorAnterior, hayAnteriores:!!n.mensajesHayAnteriores };
    pintar();
  } catch (e) { cerrar(); toast(e.message, 'bad'); }
}

const misRapidas = () => {
  const suc = S.usuario.sucursal;
  const eq = (rapidas.equipo || []).filter(q => q.ambito === 'empresa' || (q.ambito === 'sucursal' && q.sucursal === suc));
  return [...(rapidas.personales || []).map(q => ({ ...q, ambito: 'personal' })), ...eq];
};

const CANAL_FICHA = new Map();
const TIPOS_CANAL = { whatsapp_qr: 'WhatsApp', whatsapp_api: 'WhatsApp', messenger: 'Messenger', instagram: 'Instagram', telefonia: 'Teléfono' };
/** «principal» → «WhatsApp · principal»; si el nombre ya dice el tipo, se deja como está. */
function etiquetaCanal(n) {
  const tipo = TIPOS_CANAL[n.canal_tipo] || '', nombre = String(n.canal_nombre || '').trim();
  if (!tipo) return nombre;
  if (!nombre || nombre.toLowerCase().includes(tipo.toLowerCase())) return nombre || tipo;
  return `${tipo} · ${nombre}`;
}
/** Línea actual de la negociación: «WhatsApp verificado» (Cloud API) o «WhatsApp normal» (QR). */
function lineaFicha(n) {
  if (!n.canal_nombre && !n.canal_tipo) return '';
  const l = etiquetaLinea(n.canal_tipo, n.canal_nombre);
  if (!l) return `<span class="meta-item" title="Canal por el que escribe el cliente">${ic('canal')}${esc(etiquetaCanal(n))}</span>`;
  return `<span class="meta-item meta-linea ${l.clase}" title="Línea actual: ${esc(n.canal_nombre || l.texto)}. Las respuestas salen por esta línea.">${ic(l.icono)}${esc(l.texto)}${l.corto ? ` · ${esc(l.corto)}` : ''}</span>`;
}
/** Línea por la que entró o salió cada mensaje. */
function lineaMensaje(m) {
  const l = m.linea_tipo ? etiquetaLinea(m.linea_tipo, m.linea_nombre) : null;
  if (!l) return '';
  return `<span class="msg-linea ${l.clase}" title="${m.dir === 'in' ? 'Entró por' : 'Salió por'}: ${esc(m.linea_nombre || l.texto)}">${ic(l.icono)}${esc(l.texto)}${l.corto ? ` · ${esc(l.corto)}` : ''}</span>`;
}
const ultimos8 = v => String(v || '').replace(/\D/g, '').slice(-8);

function pintar() {
  const n = actual;
  const cerrada = ['ganado', 'cerrado'].includes(n.etapa);
  const marc = n.marcadores || [];
  const chips = [];
  if (marc.includes('frecuente') && fx('marcadorFrecuente')) chips.push(`<span class="tag t-frec">${ic('estrella')} Frecuente</span>`);
  if (marc.includes('regestionado') && fx('marcadorRegestion')) chips.push(`<span class="tag t-re">${ic('regestion')} Re gestionado</span>`);
  if (marc.includes('transferido') && fx('marcadorTransferido')) chips.push(`<span class="tag t-tr">${ic('transferir')} Transferido</span>`);
  if (marc.includes('manual')) chips.push(`<span class="tag t-man">${ic('lapiz')} Carga manual</span>`);
  const trf = (n.transferencias || [])[0];
  if (trf && !cerrada) chips.unshift(`<span class="tag t-tr" title="${esc(trf.nota || '')}">${ic('transferir')} Transferida de ${esc(trf.de_nombre || 'sin asignar')} a ${esc(trf.a_nombre)}</span>`);
  const ubis = n.ubicaciones || [];

  const puedeBorrar = esAdmin() && fx('eliminarNegociaciones');
  modal(`<div class="modal-h ficha-h">
   <div class="ficha-titulo"><h3>${esc(nombreLegible(n.cliente))} <span id="f-etapa" class="ficha-etapa" style="--etapa:${etapa(n.etapa).color}">${esc(etapa(n.etapa).nombre)}</span></h3>
    <div class="ficha-meta">
     ${!cerrada ? `<label class="meta-item meta-tel" title="Número del cliente al que responderá esta negociación">${ic('celular')}<span class="sr">Número del cliente al que responderá esta negociación</span>
       <select id="f-telefono-chat" aria-label="Número de destino del chat" disabled><option>Consultando números…</option></select></label>` : ''}
     <span class="tj-zona f-sello">${selloHTML(n)}</span>${lineaFicha(n)}
     ${trf && !cerrada ? `<span class="meta-item meta-trf" title="Transferida por ${esc(trf.por || '')}${trf.nota ? ' · ' + esc(trf.nota) : ''}">${ic('transferir')}${esc(trf.de_nombre || 'Sin asignar')} → ${esc(trf.a_nombre)}</span>` : ''}
     <label class="meta-item meta-bot" title="Respuestas automáticas en esta conversación">${ic('bot')}Bot
       <span class="sw"><input type="checkbox" id="f-bot" ${n.bot_activo !== false ? 'checked' : ''} aria-label="Bot activo en esta conversación"><i></i></span></label>
     ${ubis.length && fx('detectarUbicacion') ? `<button type="button" class="meta-item meta-btn" data-abrir-info>${ic('pin')}${ubis.length} ${ubis.length === 1 ? 'dirección' : 'direcciones'}</button>` : ''}
     ${n.etapa === 'ganado' ? `<span class="meta-item meta-ok">${ic('dinero')}${gs(n.monto_cierre)}</span>` : ''}
     <span class="meta-item meta-suave" title="Última actividad">${ic('actualizado')}hace ${ago(n.actualizado)}</span>
     <small id="f-telefono-chat-error" class="meta-error" role="alert"></small>
    </div></div>
   <div class="ficha-acciones">
    <button type="button" class="btn ghost sm hide-m" id="f-sig" title="Abrir el siguiente cliente que espera respuesta (en modo foco: Alt + ↓)">${ic('siguiente')}<span class="ficha-acc-t">Siguiente</span></button>
    <button type="button" class="btn ghost sm hide-m" id="f-foco" aria-pressed="false" title="Modo foco: solo la conversación">${ic('foco')}<span class="sr">Modo foco</span></button>
    <button type="button" class="btn ghost sm ficha-menu-btn" id="f-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="f-menu-lista" title="Más acciones">${ic('mas')}<span class="sr">Más acciones</span></button>
    <div class="ficha-menu" id="f-menu-lista" role="menu" hidden>
     <button type="button" role="menuitem" data-menu="info">${ic('info')}Datos de la negociación</button>
     ${esAdmin() && !cerrada ? `<button type="button" role="menuitem" data-menu="ruta">${ic('canal')}Ruta de envío de WhatsApp</button>` : ''}
     ${!cerrada && n.canal_tipo === 'whatsapp_qr' ? `<button type="button" role="menuitem" data-menu="reparar-wa">${ic('escudo')}Reparar conexión con el cliente</button>` : ''}
     ${esAdmin() ? `<button type="button" role="menuitem" data-menu="historico">${ic('mas_simple')}Registrar mensaje histórico</button>` : ''}
     <button type="button" role="menuitem" data-menu="360">${ic('usuarios')}Ver ficha 360° del cliente</button>
     ${puedeBorrar ? `<hr><button type="button" role="menuitem" class="peligro" id="f-borrar">${ic('papelera')}Eliminar negociación</button>` : ''}
    </div>
    <button class="x" data-cerrar aria-label="Cerrar conversación">✕</button></div></div>
  <div class="modal-b">
   <div id="f-info" class="ficha-info" hidden>
   <details class="ficha-contexto ficha-acordeon"><summary>${ic('info')} Datos de la negociación <span class="ficha-acordeon-ayuda">Mostrar información</span></summary>
   <div class="row ficha-datos" style="margin-bottom:12px">
     ${fx('fechaCreacion') ? `<span class="pill" style="flex:none">${ic('calendario')} Creada ${fdate(n.creado)}</span>` : ''}
     ${n.agente_nombre ? `<span class="pill" style="flex:none">${ic('usuarios')} ${esc(n.agente_nombre)}</span>` : ''}
     <span style="flex:none">${chips.join('')}</span></div>

   ${ubis.length && fx('detectarUbicacion') ? `<div class="card-box fx-pop" style="border-color:#2b6a7a">
     <h3>${ic('pin')} Direcciones detectadas (${ubis.length})</h3>
     ${ubis.slice(0, 4).map(u => `<div class="msg-ubi" style="display:flex;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line)">
       <span class="ubi-ic">${ic(u.fuente === 'gps' ? 'gps' : u.fuente === 'link' ? 'enlace' : 'lapiz')}</span>
       <div style="flex:1;min-width:0"><b style="font-size:var(--fs-sm);display:block">${esc(u.direccion || u.texto)}</b>
         <small style="color:var(--muted)">${u.fuente} · confianza ${u.confianza} · ${fdate(u.ts)}
           ${u.confirmada ? ' · <span style="color:var(--ok)">confirmada</span>' : ''}</small></div>
       <div style="flex:none;display:flex;gap:6px">
         ${u.lat != null ? `<a class="btn ghost sm" href="https://www.google.com/maps/search/?api=1&query=${u.lat},${u.lon}" target="_blank" rel="noopener">${ic('mapa')} Ver</a>` : ''}
         ${!u.confirmada ? `<button class="btn ghost sm" data-confubi="${u.id}">✓ Confirmar</button>` : ''}</div></div>`).join('')}
     </div>` : ''}

   </details>

   ${(n.transferencias || []).length && fx('marcadorTransferido') ?
     `<details class="ficha-transferencias ficha-acordeon">
       <summary>${ic('transferir')} Historial de transferencias <span class="ficha-transferencias-cantidad">${n.transferencias.length}</span></summary>
       <div class="ficha-transferencias-contenido">
         <ul class="tl">${n.transferencias.map(t => `<li>${esc(t.de_nombre || 'Sin asignar')} → <b>${esc(t.a_nombre)}</b>${t.nota ? ' · ' + esc(t.nota) : ''}
           <small>${fdate(t.ts)} · por ${esc(t.por || '')}</small></li>`).join('')}</ul>
       </div>
     </details>` : ''}
   </div>
   <div class="tabs"><button class="tab active" data-tab="t-chat">Conversación</button>
     <button class="tab" data-tab="t-notas">Notas internas</button>
     <button class="tab" data-tab="t-det">Detalle</button>
     <button class="tab" data-tab="t-his">Historial</button></div>

   <div id="t-chat">
     <div class="historial-barra" aria-label="Historial completo del cliente">
       <button class="btn ghost sm" id="f-mas-mensajes" type="button" ${historialVista?.hayAnteriores?'':'hidden'}>${ic('flecha_arriba')} Cargar mensajes anteriores</button>
     </div>
     ${esAdmin() ? `<div id="f-avanzado" class="ficha-avanzado" hidden>
       ${!cerrada ? '<div id="f-ruta-wa"></div>' : ''}
       ${formularioHistorico()}
     </div>` : ''}
     <div class="chat" id="chatbox"></div>

     ${cerrada ? `<div class="card-box chat-compose" style="margin:12px 0 0;border-color:var(--warn)">
       <b style="font-size:var(--fs-sm)">Negociación ${n.etapa === 'ganado' ? 'cerrada ganada' : 'cerrada'}</b>
       <div style="color:var(--muted);font-size:var(--fs-sm);margin:6px 0 10px">Al enviar un mensaje se genera una
         <b>nueva negociación en Contactado</b> con marcador «Re gestionado».</div>
       ${herramientasHTML('remsg')}
       <div id="adj-re" hidden></div>
       <div class="row chat-input-row" style="align-items:center;position:relative">
         ${fx('adjuntos') ? `<button class="btn-adj" id="f-adj-re" type="button" title="Adjuntar" aria-label="Adjuntar">${ic('clip')}</button>` : ''}
         <textarea id="remsg" rows="1" enterkeyhint="enter" aria-label="Mensaje al cliente" placeholder="Escribir mensaje al cliente…"></textarea>
         <button class="btn" style="flex:none" id="f-rege">Enviar y re gestionar</button></div></div>`
     : `${bannerRedesHTML(n)}<div class="chat-compose">${herramientasHTML('msg')}
        <div id="adj-barra" hidden></div>
        <div id="f-cita" class="cita-barra" hidden></div>
        ${chipsTeclado('msg')}
        <div class="row chat-input-row" style="margin-top:8px;align-items:center;position:relative">
        ${fx('adjuntos') ? `<button class="btn-adj" id="f-adj" type="button" title="Adjuntar archivo (o pegá con Ctrl+V)" aria-label="Adjuntar archivo">${ic('clip')}</button>` : ''}
        <textarea id="msg" rows="1" enterkeyhint="enter" aria-label="Mensaje al cliente" placeholder="Escribir mensaje, pegar o arrastrar un archivo…"></textarea>
        <button class="btn" style="flex:none" id="f-enviar">Enviar</button></div></div>`}
   </div>

   <aside class="ficha-hoja" aria-label="Hoja del cliente">
     <div class="fh-cab"><span class="avatar">${esc(iniciales(nombreLegible(n.cliente) || '?'))}</span>
       <div><b>${esc(nombreLegible(n.cliente) || '—')}</b>${n.frecuente ? `<span class="tag t-frec">${ic('estrella')} Frecuente</span>` : ''}</div></div>
     <dl class="fh-datos">
       <dt>${ic('telefono')} Teléfono</dt><dd>${esc(n.tel || '—')}</dd>
       ${n.cliente_email ? `<dt>${ic('correo')} Correo</dt><dd>${esc(n.cliente_email)}</dd>` : ''}
       ${n.cliente_direccion ? `<dt>${ic('pin')} Dirección</dt><dd>${esc(n.cliente_direccion)}</dd>` : ''}
       <dt>${ic('edificio')} Sucursal</dt><dd>${esc(n.sucursal || '—')}${n.linea ? ' · ' + esc(n.linea) : ''}</dd>
       <dt>${ic('usuario')} Responsable</dt><dd>${esc(n.agente_nombre || 'Sin asignar')}</dd>
       <dt>${ic('dinero')} ${n.etapa === 'ganado' ? 'Cierre' : 'Valor estimado'}</dt><dd>${(n.etapa === 'ganado' ? n.monto_cierre : n.valor) ? gs(n.etapa === 'ganado' ? n.monto_cierre : n.valor) : '—'}</dd>
       <dt>${ic('calendario')} Creada</dt><dd>${fdate(n.creado)}</dd>
       <dt>${ic('actualizado')} Último movimiento</dt><dd>hace ${ago(n.actualizado)}</dd>
       ${n.motivo ? `<dt>${ic('portapapeles')} Motivo</dt><dd>${esc(n.motivo)}</dd>` : ''}
     </dl>
     <button class="btn ghost sm block" type="button" data-hoja-360>${ic('usuarios')} Ficha 360° del cliente</button>
     ${cerrada ? '' : hojaAccionesHTML(n)}
   </aside>

   <div id="t-det" class="hidden">
    <div class="grid g2">
      <div class="card-box"><h3>Cliente</h3>
       <div><b>${esc(nombreLegible(n.cliente))}</b> ${n.frecuente ? `<span class="tag t-frec">${ic('estrella')} Frecuente</span>` : ''}</div>
       <div class="ficha-contacto">${ic('telefono')} ${esc(n.tel || '—')}<br>
         ${ic('correo')} ${esc(n.cliente_email || '—')}<br>
         ${n.cliente_direccion ? `${ic('pin')} ${esc(n.cliente_direccion)}<br>` : ''}
         ${ic('edificio')} ${esc(n.sucursal || '—')} · ${esc(n.linea || '—')}</div>
       <button class="btn ghost sm" style="margin-top:10px" id="f-360">Ver ficha 360°</button></div>
      <div class="card-box"><h3>Negociación</h3>
       <div class="field"><label>Título</label><input id="n-tit" value="${esc(n.titulo || '')}"></div>
       <div class="field"><label>${n.etapa === 'ganado' ? 'Monto de cierre (Gs)' : 'Valor estimado (Gs)'}</label>
         <input id="n-val" type="number" inputmode="numeric" value="${n.etapa === 'ganado' ? (n.monto_cierre || 0) : (n.valor || 0)}"></div>
       <div class="field"><label>Origen</label><select id="n-ori">
         ${ORIGENES.map(o => `<option ${n.origen === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
       <button class="btn sm" id="f-guardar">Guardar</button></div></div>
    <div class="grid g2">
      <div class="card-box"><h3>Responsable</h3>
       <div style="margin-bottom:8px;color:var(--muted);font-size:var(--fs-sm)">Actual:
         <b style="color:var(--txt)">${esc(n.agente_nombre || 'Sin asignar')}</b></div>
       <div class="field"><label>Transferir a</label><select id="n-ag"><option value="">— seleccionar —</option>
         ${usuarios.map(u => `<option value="${u.id}">${esc(u.nombre)} (${u.rol} · ${esc(u.sucursal || '')})</option>`).join('')}</select></div>
       <div class="field"><label>Nota de transferencia</label><input id="n-nota" placeholder="Motivo (opcional)"></div>
       <button class="btn sm" id="f-transferir">${ic('transferir')} Transferir</button></div>
      <div class="card-box"><h3>Mover de etapa</h3>
       <div style="display:flex;flex-wrap:wrap;gap:7px">
        ${(S.empresa.etapas || []).filter(e => e.id !== n.etapa).map(e =>
          `<button class="btn ghost sm" data-mover="${e.id}">${esc(e.nombre)}</button>`).join('')}</div>
       ${n.motivo ? `<div style="margin-top:10px;color:var(--muted);font-size:var(--fs-sm)">Motivo: <b style="color:var(--txt)">${esc(n.motivo)}</b></div>` : ''}</div></div>
   </div>

   <div id="t-notas" class="hidden">${notasHTML()}</div>
   <div id="t-his" class="hidden"><h3>Historial</h3><p class="hv-ayuda">Todo lo que pasó con esta negociación, del más nuevo al más viejo.</p><div id="f-cambios" class="hv"><p class="hv-vacio">Cargando…</p></div></div>
  </div>`, true);

  $('.modal').classList.add('conversation-modal');
  $('.modal').querySelectorAll('details.ficha-contexto, details.ficha-transferencias, details.chat-tools').forEach(panel => { panel.open = false; });
  $('.mask')?.classList.add('conversation-mask');
  $('.modal').dataset.negociacionId = n.id;
  conectarFicha(n.id);
  $('[data-hoja-360]')?.addEventListener('click', () => $('#f-360')?.click());
  conectarHojaAcciones(n);
  // Escuchar si el cliente está escribiendo (WhatsApp); se renueva mientras la conversación siga abierta.
  const suscribir = () => { if ($('.conversation-modal')?.dataset.negociacionId === n.id) post(`/negociaciones/${n.id}/presencia`, {}).catch(() => {}); else clearInterval(window._presenciaTimer); };
  clearInterval(window._presenciaTimer); suscribir(); window._presenciaTimer = setInterval(suscribir, 8 * 60000);
  seguirConversacion(n.id);
  // «Respuestas y acciones» pasa a ser un botón junto al clip; su panel se abre por encima de la caja.
  for (const campo of ['msg', 'remsg']) {
    const t = $('#' + campo); if (!t) continue;
    const zona = t.closest('.chat-compose') || t.closest('.card-box');
    const herramientas = zona?.querySelector(':scope > details.chat-tools');
    if (herramientas) { t.before(herramientas); herramientas.addEventListener('click', e => { if (e.target.closest('[data-rapida],[data-bpers]')) herramientas.open = false; }); }
    cajaQueCrece(t);
  }
  const cb = $('#chatbox'); if (cb) { cb.innerHTML = ''; actualizarMensajes(cb, historialVista?.mensajes || n.mensajes || [], mensajeHTML, true); activarVisor(cb); }
  conectar(n);
  // Si la conversación cambió de plataforma o de línea desde la última vez, se estampa el sello nuevo.
  const k = plataforma(n).k, previa = CANAL_FICHA.get(n.id);
  CANAL_FICHA.set(n.id, { k, html: selloHTML(n) });
  if (previa && previa.k !== k) estamparSello($('.conversation-modal .modal-h') || document, previa.html);
}

const ETIQUETA_MEDIA = { imagen: 'Imagen', video: 'Video', audio: 'Audio', documento: 'Documento' };
const vistaCita = m => (String(m.txt || '').replace(/\s+/g, ' ').trim() || ETIQUETA_MEDIA[m.media_tipo] || 'Mensaje').slice(0, 300);
const quienCita = dir => dir === 'out' ? 'Nosotros' : 'Cliente';
function citaHTML(c) {
  if (!c) return '';
  return `<button type="button" class="msg-cita ${c.dir === 'out' ? 'out' : 'in'}" data-ir-cita="${esc(c.id || '')}"
    title="Ver el mensaje citado"><b>${quienCita(c.dir)}</b><span>${esc(c.txt || 'Mensaje')}</span></button>`;
}

function editadoHTML(e) {
  if (!e) return '';
  const eliminado = e.eliminado ? `<span class="msg-eliminado" title="El cliente borró este mensaje en su WhatsApp; el CRM conserva lo que había escrito">🗑 El cliente eliminó este mensaje</span>` : '';
  if (!e.veces) return eliminado;
  const original = e.original ? `<div class="msg-editado-original"><b>Antes:</b> ${esc(e.original)}</div>` : '';
  return `<details class="msg-editado"><summary title="El cliente editó este mensaje en WhatsApp">✎ Editado${Number(e.veces) > 1 ? ` (${Number(e.veces)} veces)` : ''}</summary>${original}</details>${eliminado}`;
}

function mensajeHTML(m) {
       const media = mediaHTML(m);
       const u = m.ubicacion;
       const mapaUbi = u?.lat != null
         ? `<a class="ubi" href="https://www.google.com/maps/search/?api=1&query=${u.lat},${u.lon}" target="_blank" rel="noopener">
              <span class="pin">${ic('pin')}</span><div style="min-width:0"><b style="font-size:var(--fs-sm);display:block">${esc(u.nombre || 'Ubicación compartida')}</b>
              <small style="color:var(--muted)">${esc(u.direccion || `${u.lat}, ${u.lon}`)}</small></div></a>` : '';
       const estadoWA=m.reemplazado_por
         ? ` · <span class="msg-fallo" title="Meta lo rechazó por la línea verificada y el CRM lo reenvió solo por la línea normal (solo administración ve este intento)">${ic('alerta')} Rechazado por Meta · reenviado por la línea normal</span>`
         : m.wa_estado_meta==='failed'
         ? ` · <span class="msg-fallo" title="${esc(m.wa_motivo ? 'Meta no entregó: ' + m.wa_motivo : 'Meta no entregó el mensaje')}">${ic('alerta')} Meta no entregó${m.wa_motivo ? ': ' + esc(m.wa_motivo) : ''}</span>`
         : m.wa_ack == null ? '' : ' · ' + tildesHTML(m.wa_ack);
       // Si el teléfono del cliente no pudo descifrar un mensaje, el CRM lo reintenta y reenvía solo
       // (src/rescate-no-descifrados-impar.mjs). Al agente no se le muestra ningún aviso.
       const marcaReenvio = m.es_reenvio ? ' · ↻ Reenvío' : '';
       // El inicio de cada conversación se muestra como separador centrado (lo inserta chat-mensajes.js).
       const tramo = m.inicioConversacion
         ? ` data-tramo="${esc((m.anterior ? 'Conversación anterior' : 'Conversación actual') + ' · ' + fd(m.creado_negociacion) + (m.titulo_negociacion ? ' · ' + m.titulo_negociacion : ''))}"${m.anterior ? ' data-tramo-anterior="1"' : ''}` : '';
       // El número solo aparece si el cliente escribió desde uno distinto al principal.
       const otroNumero = m.dir === 'in' && m.remitente_numero && ultimos8(m.remitente_numero) !== ultimos8(actual?.tel);
       const responder = /^\d+$/.test(String(m.id || ''))
         ? `<button type="button" class="msg-responder" data-responder="${m.id}" title="Responder citando este mensaje" aria-label="Responder citando este mensaje">↩</button>` : '';
       // Reacciones y avisos de WhatsApp: burbuja compacta que no se responde.
       if (m.especial === 'reaccion' || m.especial === 'sistema') return `<div class="msg ${m.dir} esp esp-${m.especial}"${tramo} data-linea="${esc(m.linea_id || '')}">
          ${citaHTML(m.cita)}<div class="esp-txt">${esc(m.txt || '')}</div>
          <small>${lineaMensaje(m)}<time datetime="${esc(m.ts || '')}" title="${esc(fdate(m.ts))}">${horaMensaje(m.ts)}</time></small></div>`;
       return `<div class="msg ${m.dir} ${m.especial ? 'esp-' + m.especial : ''} ${media ? 'media' : ''} ${m.estado === 'pendiente' ? 'pendiente' : ''} ${m.estado === 'error' ? 'error' : ''}"${tramo} data-linea="${esc(m.linea_id || '')}">
          ${responder}${m.especial === 'plantilla' ? `<span class="msg-plantilla">${ic('megafono')} Plantilla de WhatsApp · campaña</span>` : ''}${citaHTML(m.cita)}${media}${m.txt ? `<div class="${media ? 'pie' : ''}">${enlazarTexto(m.txt)}</div>` : ''}${editadoHTML(m.editado)}${mapaUbi}
          <small>${lineaMensaje(m)}${m.carga_historica ? `${ic('lapiz')} Carga histórica (admin) · ` : ''}${m.bot ? `${ic('bot')} Bot · ` : ''}<time datetime="${esc(m.ts || '')}" title="${esc(fdate(m.ts))}">${horaMensaje(m.ts)}</time>${otroNumero ? ` · <span class="msg-otro-num" title="Escribió desde otro número">${ic('celular')} ${esc(m.remitente_numero)}</span>` : ''}
          ${m.estado === 'pendiente' ? ' · enviando…' : m.estado === 'error' ? ` · ${ic('alerta')} no enviado` : ''}${estadoWA}${marcaReenvio}${esAdmin()?botonAnclarHistorico(m):''}</small>${m.dir === 'in' && AVISO_ILEGIBLE.test(m.txt || '') ? `<button type="button" class="msg-reparar" data-reparar-wa>${ic('escudo')} Reparar conexión y pedir reenvío</button>` : ''}</div>`;
}

/* Línea WhatsApp normal: el cliente ve «Esperando mensaje» o el CRM no pudo leer lo que mandó.
   Se reinicia solo el cifrado con ese cliente y se reenvían los mensajes que no pudo leer. */
const AVISO_ILEGIBLE = /^\[El cliente envió un mensaje que WhatsApp no permitió leer/;
const PEDIDO_REENVIO = 'Disculpá, tu último mensaje no nos llegó bien. ¿Nos lo podés volver a enviar, por favor?';
let reparando = false;
async function repararWhatsApp() {
  if (!actual?.id || reparando) return;
  reparando = true;
  $$('[data-reparar-wa]').forEach(b => { b.disabled = true; });
  try {
    const r = await post(`/negociaciones/${actual.id}/reparar-whatsapp`, {});
    toast(r.reenviados ? `Conexión reparada. Se reenviaron ${r.reenviados} ${r.reenviados === 1 ? 'mensaje' : 'mensajes'} que el cliente no podía leer.` : 'Conexión reparada. El próximo mensaje ya sale con una conexión nueva.', 'ok');
    const caja = $('#msg');
    if (caja && !caja.value.trim()) { caja.value = PEDIDO_REENVIO; caja.dispatchEvent(new Event('input', { bubbles: true })); caja.focus(); }
  } catch (e) { toast(e.message, 'bad'); }
  finally { reparando = false; $$('[data-reparar-wa]').forEach(b => { b.disabled = false; }); }
}

export async function refrescarFicha(id, seguir = false) {
  const caja = $('#chatbox'), ficha = $('.conversation-modal');
  if (!caja || ficha?.dataset.negociacionId !== id) return;
  const revision = caja._revision = (caja._revision || 0) + 1;
  let n;
  try { n = await get(`/negociaciones/${id}`); }
  catch (e) {
    // Ya no es visible para este usuario (transferida, reasignada o borrada): se cierra la ficha.
    if ((e.status === 404 || e.status === 403) && $('.conversation-modal') === ficha) {
      cerrar(); quitarTarjetas([id]);
      toast('Esta negociación ya no está a tu cargo, por eso se cerró.', 'warn', 'Negociación');
      return;
    }
    throw e;
  }
  if ($('#chatbox') !== caja || $('.conversation-modal') !== ficha || caja._revision !== revision) return;
  actual = n;
  if (!historialVista || historialVista.id!==id) {
    historialVista={ id, mensajes:combinarHistorial([],n.mensajes||[]),
      cursor:n.mensajesCursorAnterior,hayAnteriores:!!n.mensajesHayAnteriores };
  } else {
    historialVista.mensajes=combinarHistorial(historialVista.mensajes,n.mensajes||[]);
  }
  actualizarMensajes(caja, historialVista.mensajes, mensajeHTML, seguir);
  actualizarBotonHistorial();
  activarVisor(caja);
  const titulo = $('#f-etapa');
  if (titulo) { titulo.textContent = etapa(n.etapa).nombre; titulo.style.setProperty('--etapa', etapa(n.etapa).color); }
  if ($('#f-bot')) $('#f-bot').checked = n.bot_activo !== false;
  // El Historial visible se recarga con su línea de tiempo (cambios + actividad).
  if ($('#t-his') && !$('#t-his').classList.contains('hidden')) cargarCambiosNeg(id).catch(() => {});
}

export function confirmarEnvio({ id, clienteId, mensajeId }) {
  if ($('.conversation-modal')?.dataset.negociacionId === id)
    confirmarIdPendiente($('#chatbox'), clienteId, mensajeId);
}

function actualizarBotonHistorial(){
  const boton=$('#f-mas-mensajes');
  if(boton)boton.hidden=!historialVista?.hayAnteriores;
}
async function cargarMensajesAnteriores(id){
  if(!historialVista || historialVista.id!==id || !historialVista.hayAnteriores ||
    !historialVista.cursor) return;
  const boton=$('#f-mas-mensajes'),caja=$('#chatbox');
  if(!boton||!caja||boton.disabled)return;
  boton.disabled=true;boton.textContent='Cargando historial…';
  const cursor=historialVista.cursor;
  const anteriorAlto=caja.scrollHeight,anteriorTop=caja.scrollTop;
  try {
    const pagina=await get(`/negociaciones/${id}/mensajes/anteriores?antes=${encodeURIComponent(cursor)}`);
    if(!historialVista || historialVista.id!==id || $('#chatbox')!==caja)return;
    historialVista.mensajes=combinarHistorial(historialVista.mensajes,pagina.mensajes||[]);
    historialVista.cursor=pagina.mensajesCursorAnterior;
    historialVista.hayAnteriores=!!pagina.mensajesHayAnteriores;
    actualizarMensajes(caja,historialVista.mensajes,mensajeHTML,false);
    activarVisor(caja);
    // Mantener la posición del mensaje que estaba leyendo el agente.
    caja.scrollTop=anteriorTop+(caja.scrollHeight-anteriorAlto);
    actualizarBotonHistorial();
  }catch(e){toast('No se pudieron cargar mensajes anteriores: '+e.message,'bad','Historial');}
  finally{if(boton.isConnected){boton.disabled=false;boton.innerHTML=`${ic('flecha_arriba')} Cargar mensajes anteriores`;}}
}

async function cargarTelefonosChat(id){
  const selector=$('#f-telefono-chat'),error=$('#f-telefono-chat-error');
  if(!selector)return;
  try{
    const r=await get(`/negociaciones/${id}/telefonos`);
    if(!selector.isConnected || actual?.id!==id)return;
    const nums=r.telefonos||[];
    selector.innerHTML=nums.map(t=>`<option value="${esc(t.numero)}">${esc(t.numero)} · ${esc(t.etiqueta)}</option>`).join('');
    if(!nums.length){
      selector.innerHTML=r.usuarioWA?'<option value="">Usuario de WhatsApp · número oculto</option>':'<option value="">Sin teléfonos válidos</option>';
      if(r.usuarioWA)selector.title='El cliente usa nombre de usuario de WhatsApp y ocultó su número. Se le responde igual por la línea verificada.';
      selector.disabled=true;return;
    }
    const actualNorm=String(r.destino||'').replace(/\D/g,'').slice(-8);
    let seleccionado=nums.find(x=>x.tel_norm===actualNorm) || nums[0];
    selector.value=seleccionado.numero;
    selector.disabled=nums.length===1;
    cargarRutaWA(id);
    selector.onchange=async()=>{
      const numero=selector.value;
      selector.disabled=true;
      if(error)error.textContent='';
      try{
        const r=await patch(`/negociaciones/${id}/telefono-destino`,{telefono:numero});
        if(actual?.id===id)actual.telefono_destino=r.destino;
        seleccionado=nums.find(x=>x.numero===numero)||seleccionado;
        toast('El próximo mensaje se enviará al número seleccionado.','ok','WhatsApp');
        cargarRutaWA(id);
      }catch(e){
        if(error)error.textContent=e.message;
        selector.value=seleccionado.numero;
        cargarRutaWA(id);
      }finally{if(selector.isConnected)selector.disabled=nums.length===1;}
    };
  }catch(e){if(error)error.textContent='No se pudieron consultar números: '+e.message;}
}

/** Ruta de envío WhatsApp (solo admin). Automática por defecto: el CRM responde por la
 * misma identidad (número o LID) por la que escribe el cliente, y cambia sola si su
 * teléfono avisa que no pudo descifrar un mensaje. */
const MOTIVO_RUTA={
  manual:'elegida por administración',
  fallo_numero:'su teléfono no pudo descifrar mensajes enviados al número',
  fallo_lid:'su teléfono no pudo descifrar mensajes enviados por LID',
  cliente_escribe_lid:'el cliente escribe por LID',
  cliente_escribe_numero:'el cliente escribe desde su número',
  predeterminada:'sin datos del cliente todavía',
  sin_equivalencia:'WhatsApp aún no informó su LID'
};
async function cargarRutaWA(id){
  const zona=$('#f-ruta-wa');
  if(!zona || !esAdmin() || actual?.id!==id)return;
  zona.textContent='Consultando ruta WhatsApp…';
  try{
    const datos=await get(`/negociaciones/${id}/ruta-whatsapp`);
    if(!zona.isConnected || actual?.id!==id)return;
    if(!datos.disponible){zona.textContent='';return;}
    if(!datos.alternativa){
      zona.innerHTML='<small style="color:var(--muted)">Ruta de envío: número telefónico. WhatsApp aún no informó el LID de este contacto; si lo hace, el CRM elegirá la ruta automáticamente.</small>';
      return;
    }
    const usa=datos.usar==='lid'?'LID verificado':'número telefónico';
    zona.innerHTML='<div class="ruta-wa"><small style="color:var(--muted)">Ruta de envío: <b>'+usa+'</b> · '+
      esc(MOTIVO_RUTA[datos.motivo]||'')+'</small> '+
      '<label class="ruta-wa-sel"><span class="sr">Ruta de envío</span><select id="f-ruta-sel">'+
      [['auto','Automática (recomendada)'],['pn','Siempre por número'],['lid','Siempre por LID']]
        .map(([v,t])=>'<option value="'+v+'"'+(datos.ruta===v?' selected':'')+'>'+t+'</option>').join('')+
      '</select></label></div>';
    const sel=$('#f-ruta-sel');
    sel.onchange=async()=>{
      sel.disabled=true;
      try{
        await patch(`/negociaciones/${id}/ruta-whatsapp`,{ruta:sel.value});
        toast(sel.value==='auto'?'Ruta automática para este contacto.':'Ruta fija guardada para este contacto.','ok','WhatsApp');
      }catch(e){toast(e.message,'bad','WhatsApp');}
      finally{cargarRutaWA(id);}
    };
  }catch(e){
    if(zona.isConnected)zona.textContent='No se pudo consultar la ruta: '+e.message;
  }
}

/* El panel de respuestas se cierra al tocar fuera de él. */
document.addEventListener('pointerdown', e => {
  for (const d of document.querySelectorAll('.conversation-modal details.chat-tools[open]')) if (!d.contains(e.target)) d.open = false;
});
/* Menú «⋯» de la ficha: lo que no se usa en cada mensaje vive acá, no encima del chat. */
function mostrarPanel(id, detalles) {
  const panel = $('#' + id); if (!panel) return;
  const abrir = panel.hidden;
  panel.hidden = !abrir;
  panel.querySelectorAll(detalles || 'details').forEach(d => { d.open = abrir; });
  $('.conversation-modal')?.classList.toggle('modo-historico', id === 'f-avanzado' && abrir && detalles === '#f-historico-manual');
  if (abrir) panel.scrollIntoView({ block: 'nearest' });
}
function conectarMenuFicha() {
  const boton = $('#f-menu'), lista = $('#f-menu-lista');
  if (!boton || !lista) return;
  const items = () => [...lista.querySelectorAll('[role="menuitem"]')];
  const cerrarMenu = (devolverFoco = false) => {
    lista.hidden = true; boton.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', fuera, true);
    if (devolverFoco) boton.focus();
  };
  const fuera = e => { if (!lista.contains(e.target) && e.target !== boton && !boton.contains(e.target)) cerrarMenu(); };
  boton.onclick = () => {
    if (!lista.hidden) return cerrarMenu();
    lista.hidden = false; boton.setAttribute('aria-expanded', 'true');
    items()[0]?.focus();
    document.addEventListener('pointerdown', fuera, true);
  };
  lista.onkeydown = e => {
    const l = items(), i = l.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); l[(i + 1) % l.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); l[(i - 1 + l.length) % l.length].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarMenu(true); }
    else if (e.key === 'Tab') cerrarMenu();
  };
  lista.addEventListener('click', e => {
    const b = e.target.closest('[data-menu]'); if (!b) return;
    cerrarMenu();
    const accion = b.dataset.menu;
    if (accion === 'info') mostrarPanel('f-info', 'details.ficha-contexto, details.ficha-transferencias');
    else if (accion === 'ruta') mostrarPanel('f-avanzado', 'none');
    else if (accion === 'historico') mostrarPanel('f-avanzado', '#f-historico-manual');
    else if (accion === '360') $('#f-360')?.click();
    else if (accion === 'reparar-wa') repararWhatsApp();
  });
  $$('[data-abrir-info]').forEach(b => b.onclick = () => mostrarPanel('f-info', 'details.ficha-contexto'));
}

function herramientasHTML(campo) {
  const html = botonesHTML(campo) + rapidasHTML(campo);
  return html ? `<details class="chat-tools"><summary>${ic('rayo')}<span class="sr">Respuestas y acciones</span></summary><div class="chat-tools-contenido">${html}</div></details>` : '';
}

/* ---------- Botones personalizados ---------- */
function botonesHTML(campo) {
  if (!fx('botonesPersonalizados')) return '';
  const bs = S.empresa.reglas?.botones || [];
  if (!bs.length) return '';
  return `<div class="acciones">${bs.map((b, i) =>
    `<button class="bpers" data-bpers="${i}" data-campo="${campo}" style="--bc:${esc(b.color || 'var(--brand)')}">
      <span class="em">${esc(b.icono || '⚡')}</span><span>${esc(b.texto)}</span></button>`).join('')}
    ${esAdmin() ? `<button class="bpers" data-config-btn style="--bc:var(--muted)"><span class="em">${ic('ajustes')}</span><span>Configurar</span></button>` : ''}</div>`;
}

/* Hoja del cliente: transferir a una persona o a un departamento, y cerrar la negociación. */
function hojaAccionesHTML(n) {
  const activos = usuarios.filter(u => u.activo !== false && u.id !== n.agente_id);
  const deps = [...new Map(usuarios.filter(u => u.activo !== false && u.rol === 'agente' && u.sucursal)
    .flatMap(u => [[u.sucursal, { sucursal: u.sucursal, linea: '' }], ...(u.linea ? [[`${u.sucursal}|${u.linea}`, { sucursal: u.sucursal, linea: u.linea }]] : [])])).values()]
    .sort((a, b) => (a.sucursal + a.linea).localeCompare(b.sucursal + b.linea, 'es'));
  return `<section class="fh-acc" aria-label="Transferir">
      <h4>${ic('transferir')} Transferir</h4>
      <div class="fh-seg" role="tablist"><button type="button" role="tab" aria-selected="true" data-fh-modo="persona">A una persona</button>
        <button type="button" role="tab" aria-selected="false" data-fh-modo="dep">A un departamento</button></div>
      <select id="fh-persona" aria-label="Persona"><option value="">Elegí una persona…</option>
        ${activos.map(u => `<option value="${u.id}">${esc(u.nombre)}${u.sucursal ? ' · ' + esc(u.sucursal) : ''}</option>`).join('')}</select>
      <select id="fh-dep" aria-label="Departamento" hidden><option value="">Elegí sucursal o línea…</option>
        ${deps.map(d => `<option value="${esc(JSON.stringify(d))}">${esc(d.sucursal)}${d.linea ? ' · ' + esc(d.linea) : ' · cualquier línea'}</option>`).join('')}</select>
      <small class="fh-ayuda" id="fh-dep-ayuda" hidden>Se asigna al agente disponible de ese sector con menos negociaciones abiertas.</small>
      <input id="fh-nota" placeholder="Nota para quien la recibe (opcional)" maxlength="300">
      <button type="button" class="btn sm block" id="fh-transferir">Transferir</button>
    </section>
    <section class="fh-acc" aria-label="Cerrar negociación">
      <h4>${ic('portapapeles')} Cerrar negociación</h4>
      <div class="fh-cierre"><button type="button" class="btn sm ok" data-fh-cierre="ganado">${ic('dinero')} Ganada</button>
        <button type="button" class="btn sm ghost" data-fh-cierre="cerrado">Sin venta</button></div>
    </section>`;
}
function conectarHojaAcciones(n) {
  const btn = $('#fh-transferir'); if (!btn) return;
  let modo = 'persona';
  $$('[data-fh-modo]').forEach(b => b.onclick = () => {
    modo = b.dataset.fhModo;
    $$('[data-fh-modo]').forEach(x => x.setAttribute('aria-selected', x === b));
    $('#fh-persona').hidden = modo !== 'persona'; $('#fh-dep').hidden = modo !== 'dep'; $('#fh-dep-ayuda').hidden = modo !== 'dep';
  });
  btn.onclick = async () => {
    const cuerpo = { nota: $('#fh-nota').value.trim() };
    if (modo === 'persona') { if (!$('#fh-persona').value) return toast('Elegí a quién transferir', 'warn'); cuerpo.destinoId = $('#fh-persona').value; }
    else { if (!$('#fh-dep').value) return toast('Elegí el departamento', 'warn'); cuerpo.departamento = JSON.parse($('#fh-dep').value); }
    btn.disabled = true;
    try {
      const r = await post(`/negociaciones/${n.id}/transferir`, cuerpo);
      cerrar(); patchTarjeta(n.id); toast(`Transferida a ${r.destino || 'la persona elegida'}`, 'ok', 'Transferencia');
    } catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
  };
  $$('[data-fh-cierre]').forEach(b => b.onclick = () => { cerrar(); mover(n.id, b.dataset.fhCierre); });
}

/* Celular: las respuestas rápidas de texto quedan como fichas encima del teclado. */
function chipsTeclado(campo) {
  if (!fx('respuestasRapidas')) return '';
  const qs = misRapidas().filter(q => q.txt && !q.media_url && !q.archivo_id).slice(0, 8);
  return qs.length ? `<div class="qr-teclado" aria-label="Respuestas rápidas">${qs.map(q =>
    `<button type="button" class="qchip" data-rapida="${esc(q.txt)}" data-arch="" data-murl="" data-mtipo="" data-mnombre="" data-mbytes="0" data-campo="${campo}" title="${esc(q.txt)}">${esc((q.titulo || q.txt).slice(0, 28))}${(q.titulo || q.txt).length > 28 ? '…' : ''}</button>`).join('')}</div>` : '';
}
function chipRapida(q, campo) {
  const conImg = q.media_url && (q.media_tipo === 'imagen' || q.archivo_tipo === 'imagen');
  const etiqueta = q.titulo || q.txt || q.media_nombre || q.archivo_nombre || 'Archivo';
  return `<button class="qchip ${conImg ? 'con-img' : ''}" data-rapida="${esc(q.txt || '')}"
    data-arch="${esc(q.archivo_id || '')}" data-murl="${esc(q.media_url || '')}"
    data-mtipo="${esc(q.archivo_tipo || q.media_tipo || '')}" data-mnombre="${esc(q.archivo_nombre || q.media_nombre || '')}"
    data-mbytes="${q.archivo_bytes || 0}" data-campo="${campo}" title="${esc(q.txt || etiqueta)}">
    ${conImg ? `<img src="${esc(q.media_url)}" alt="">` : (q.media_url ? (ICONOS[q.archivo_tipo || q.media_tipo] || ic('clip')) + ' ' : '')}
    ${esc(etiqueta.slice(0, 38))}${etiqueta.length > 38 ? '…' : ''}</button>`;
}
/* Las plantillas con «grupo» van en su propio sector (por ejemplo, Ubicación de sucursales). */
function rapidasHTML(campo) {
  if (!fx('respuestasRapidas')) return '';
  const qs = misRapidas();
  const sueltas = qs.filter(q => !q.grupo), grupos = new Map();
  qs.filter(q => q.grupo).forEach(q => { if (!grupos.has(q.grupo)) grupos.set(q.grupo, []); grupos.get(q.grupo).push(q); });
  return `<div style="margin-top:10px"><div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
    <b style="font-size:var(--fs-xs);color:var(--muted)">Respuestas rápidas</b>
    <button class="btn ghost sm" data-gestionar>${ic('ajustes')} Gestionar</button></div>
   <div class="qr-chips">${sueltas.map(q => chipRapida(q, campo)).join('')
     || (grupos.size ? '' : '<span style="color:var(--muted);font-size:var(--fs-xs)">Sin plantillas. Creá la primera desde «Gestionar».</span>')}</div>
   ${[...grupos].map(([g, lista]) => `<div class="qr-grupo">
     <b>${/sucursal|ubicaci/i.test(g) ? '📍 ' : ''}${esc(g)}</b>
     <div class="qr-chips">${lista.map(q => chipRapida(q, campo)).join('')}</div></div>`).join('')}</div>`;
}

function conectar(n) {
  $('#chatbox')?.addEventListener('click', e => { if (e.target.closest('[data-reparar-wa]')) repararWhatsApp(); });
  window.dispatchEvent(new CustomEvent('impar:ficha-lista', { detail: { id: n.id, tel: n.tel, cliente: n.cliente } }));
  conectarRedesWhatsApp(n, id => fichaNeg(id)); // se vuelve a abrir: cabecera, teléfono y línea quedan al día
  if($('#f-telefono-chat'))cargarTelefonosChat(n.id);
  if($('#f-mas-mensajes'))$('#f-mas-mensajes').onclick=()=>cargarMensajesAnteriores(n.id);
  if(esAdmin())activarCargaHistorica(n.id,refrescarFicha);
  conectarNotas(n.id);
  conectarEmojis('#msg');
  conectarEmojis('#remsg');
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  $$('.tab').forEach(t => t.onclick = () => {
    $$('.tab').forEach(x => x.classList.remove('active')); t.classList.add('active');
    ['t-chat', 't-det', 't-his','t-notas'].forEach(x => $('#' + x).classList.add('hidden'));
    const p = $('#' + t.dataset.tab); p.classList.remove('hidden'); p.classList.add('fx-vista');
    if(t.dataset.tab==='t-notas')cargarNotas(n.id).catch(e=>toast(e.message,'bad'));
    if(t.dataset.tab==='t-his')cargarCambiosNeg(n.id).catch(e=>toast(e.message,'bad'));
  });

  /* respuestas rápidas */
  $$('[data-rapida]').forEach(b => b.onclick = () => {
    const el = $('#' + b.dataset.campo); if (!el) return;
    if (b.dataset.rapida) el.value = (el.value ? el.value.trim() + ' ' : '') + b.dataset.rapida;
    if (b.dataset.arch && adj) adj.poner({ id: b.dataset.arch, url: b.dataset.murl, tipo: b.dataset.mtipo,
      nombre: b.dataset.mnombre, bytes: Number(b.dataset.mbytes) || 0 });
    el.focus(); vibrar(10);
  });
  $$('[data-gestionar]').forEach(b => b.onclick = modalRapidas);

  /* botones personalizados */
  $$('[data-bpers]').forEach(b => b.onclick = () => ejecutarBoton(Number(b.dataset.bpers), b.dataset.campo, b, n));
  const cfg = $('[data-config-btn]');
  if (cfg) cfg.onclick = () => import('./admin.js').then(m => { cerrar(); m.irABotones(); });

  $$('[data-mover]').forEach(b => b.onclick = () => { cerrar(); mover(n.id, b.dataset.mover); });
  $$('[data-confubi]').forEach(b => b.onclick = async () => {
    await post(`/negociaciones/${n.id}/ubicaciones/confirmar`, { ubicacionId: Number(b.dataset.confubi) });
    toast('Dirección confirmada en la ficha del cliente', 'ok', 'Ubicación');
    fichaNeg(n.id);
  });

  $('#f-bot').onchange = async e => {
    await patch(`/negociaciones/${n.id}/bot`, { activo: e.target.checked });
    toast(`Bot ${e.target.checked ? 'reactivado' : 'desactivado'} en esta conversación`, e.target.checked ? 'ok' : 'warn', 'Bot');
    patchTarjeta(n.id);
  };
  if ($('#f-borrar')) $('#f-borrar').onclick = async () => {
    if (!await confirmar('Eliminar negociación',
      `Se eliminará la negociación de <b>${esc(n.cliente)}</b>. El contacto y su ficha 360° se conservan.`, 'Eliminar')) return;
    await post('/negociaciones/eliminar', { ids: [n.id], motivo: 'Eliminada desde la ficha' });
    cerrar(); quitarTarjetas([n.id]); toast('Negociación eliminada', 'warn');
  };
  $('#f-360').onclick = async () => {
    const { ficha360 } = await import('./contactos.js');
    cerrar(); ficha360(n.contacto_id);
  };
  conectarMenuFicha();
  $('#f-guardar').onclick = async () => {
    try {
      await patch(`/negociaciones/${n.id}`, { titulo: $('#n-tit').value,
        valor: Number($('#n-val').value) || 0, origen: $('#n-ori').value });
      toast('Negociación actualizada', 'ok'); patchTarjeta(n.id); fichaNeg(n.id);
    } catch (e) { toast(e.message, 'bad'); }
  };
  $('#f-transferir').onclick = async () => {
    const destinoId = $('#n-ag').value;
    if (!destinoId) return toast('Elegí un responsable', 'warn');
    await post(`/negociaciones/${n.id}/transferir`, { destinoId, nota: $('#n-nota').value.trim() });
    const u = usuarios.find(x => x.id === destinoId);
    cerrar(); patchTarjeta(n.id); toast(`Transferida a ${u.nombre}`, 'ok', 'Transferencia');
  };

  /* envío */
  adj = null;
  // Ir al mensaje citado (también en negociaciones cerradas).
  const cajaChat = $('#chatbox');
  cajaChat?.addEventListener('click', async e => {
    const b = e.target.closest('[data-reenviar]');
    if (!b) return;
    b.disabled = true;
    try {
      await post(`/negociaciones/${n.id}/mensajes/${b.dataset.reenviar}/reenviar`, {});
      toast('Mensaje reenviado por la ruta corregida.', 'ok', 'WhatsApp');
      refrescarFicha(n.id, true);
    } catch (err) { toast(err.message, 'warn', 'WhatsApp'); b.disabled = false; }
  });
  cajaChat?.addEventListener('click', e => {
    const ir = e.target.closest('[data-ir-cita]');
    if (!ir) return;
    if (!ir.dataset.irCita) return toast('El mensaje citado no está registrado en el CRM.', 'warn');
    const destino = [...cajaChat.children].find(el => el.dataset.mensajeId === ir.dataset.irCita);
    if (!destino) return toast('El mensaje citado es anterior. Cargá los mensajes anteriores para verlo.', 'warn');
    destino.scrollIntoView({ block: 'center', behavior: 'smooth' });
    destino.classList.add('msg-resaltado');
    setTimeout(() => destino.classList.remove('msg-resaltado'), 1600);
  });
  if ($('#f-enviar')) {
    if (fx('adjuntos')) adj = conectarAdjuntos({ inputSel: '#msg', barraSel: '#adj-barra', botonSel: '#f-adj', zonaSel: '#t-chat' });
    let enviando = false;
    const input = $('#msg'), boton = $('#f-enviar'), adjuntos = adj;
    // Responder citando: el agente elige un mensaje con ↩ y se envía como respuesta de WhatsApp.
    let citando = null;
    const barraCita = $('#f-cita');
    const pintarCita = () => {
      if (!barraCita) return;
      barraCita.hidden = !citando;
      barraCita.innerHTML = citando
        ? `<div class="msg-cita ${citando.dir === 'out' ? 'out' : 'in'}"><b>Respondiendo a ${quienCita(citando.dir).toLowerCase()}</b><span>${esc(citando.txt)}</span></div>
           <button type="button" class="btn ghost sm" data-cancelar-cita aria-label="Cancelar respuesta citada">✕</button>` : '';
    };
    if (cajaChat) cajaChat.dataset.citable = '1';
    cajaChat?.addEventListener('click', e => {
      const r = e.target.closest('[data-responder]');
      if (!r) return;
      const m = (historialVista?.mensajes || n.mensajes || []).find(x => String(x.id) === r.dataset.responder);
      if (!m) return;
      citando = { id: m.id, dir: m.dir, txt: vistaCita(m) };
      pintarCita(); input.focus();
    });
    barraCita?.addEventListener('click', e => {
      if (e.target.closest('[data-cancelar-cita]')) { citando = null; pintarCita(); input.focus(); }
    });
    input.addEventListener('keydown', e => { if (e.key === 'Escape' && citando) { citando = null; pintarCita(); } });
    boton.onpointerdown = e => { if (document.activeElement === input) e.preventDefault(); };
    const enviar = async () => {
      if (enviando) return;
      const borrador = input.value, txt = borrador.trim();
      const archivoId = adjuntos?.archivo?.id || null;
      if (!txt && !archivoId) return;
      enviando = true; input.value = ''; boton.disabled = true;
      const citaEnvio = citando;
      const pendiente = mostrarMensajePendiente($('#chatbox'), {
        dir: 'out', txt, autor_id: S.usuario.id, archivo_id: archivoId, cita: citaEnvio,
        media_url: adjuntos?.archivo?.url || null, media_tipo: adjuntos?.archivo?.tipo || null,
        media_nombre: adjuntos?.archivo?.nombre || null
      }, mensajeHTML);
      try {
        const r = await post(`/negociaciones/${n.id}/mensajes`, { texto: txt, archivoId, clienteId: pendiente.id,
          ...(citaEnvio ? { citaId: citaEnvio.id } : {}) });
        pendiente.confirmar(r.mensaje);
        if (citando === citaEnvio) { citando = null; pintarCita(); }
      } catch (e) {
        if (pendiente.fallar()) {
          input.value = input.value ? borrador + '\n' + input.value : borrador;
          toast(e.message, 'bad'); return;
        }
      } finally { enviando = false; boton.disabled = false; }
      if (adjuntos?.archivo?.id === archivoId) adjuntos?.limpiar();
      vibrar(12); patchTarjeta(n.id);
      try { await refrescarFicha(n.id); }
      catch { toast('Mensaje guardado. La conversación se actualizará al recuperar la conexión.', 'warn'); }
    };
    $('#f-enviar').onclick = enviar;
  }
  if ($('#f-rege')) {
    if (fx('adjuntos')) adj = conectarAdjuntos({ inputSel: '#remsg', barraSel: '#adj-re', botonSel: '#f-adj-re', zonaSel: '#t-chat' });
    $('#f-rege').onclick = async () => {
      const txt = $('#remsg').value.trim();
      const archivoId = adj?.archivo?.id || null;
      if (!txt && !archivoId) return toast('Escribí un mensaje o adjuntá un archivo', 'warn');
      const boton = $('#f-rege'); if (boton.disabled) return; boton.disabled = true;
      try {
        const r = await post(`/negociaciones/${n.id}/regestionar`, { texto: txt, archivoId });
        toast('Nueva negociación en Contactado', 'ok', 'Re gestionado');
        patchTarjeta(r.id, { nueva: true });
        const nueva = await get(`/negociaciones/${r.id}`);
        if ($('.conversation-modal')?.dataset.negociacionId === n.id) { actual = nueva;
          historialVista={id:nueva.id,mensajes:combinarHistorial([],nueva.mensajes||[]),
            cursor:nueva.mensajesCursorAnterior,hayAnteriores:!!nueva.mensajesHayAnteriores}; pintar(); }
      } catch (e) {
        if (e.data?.negociacionId) { toast('Ya existe una negociación abierta', 'warn'); fichaNeg(e.data.negociacionId); }
        else toast(e.message, 'bad');
      } finally { boton.disabled = false; }
    };
  }
}

/* ---------- Acciones de los botones personalizados ---------- */
async function ejecutarBoton(i, campo, btn, n) {
  const b = (S.empresa.reglas?.botones || [])[i];
  if (!b) return;
  const el = $('#' + campo);
  vibrar(14);
  btn.classList.add('cargando');
  try {
    if (b.accion === 'mensaje') {
      if (el) { el.value = (el.value ? el.value.trim() + ' ' : '') + b.valor; el.focus(); }
    } else if (b.accion === 'catalogo') {
      const link = S.empresa.stock?.link;
      if (!link) return toast('El administrador todavía no cargó el link del catálogo.', 'warn', 'Catálogo');
      if (el) { el.value = (el.value ? el.value.trim() + ' ' : '') + `Te paso nuestro catálogo: ${link}`; el.focus(); }
    } else if (b.accion === 'etapa') {
      cerrar(); return mover(n.id, b.valor);
    } else if (b.accion === 'ubicacion') {
      const texto = el?.value?.trim() || (n.mensajes || []).filter(m => m.dir === 'in').slice(-1)[0]?.txt || '';
      if (!texto) return toast('No hay texto para analizar.', 'warn', 'Ubicación');
      const r = await post(`/negociaciones/${n.id}/detectar-ubicacion`, { texto });
      if (!r.encontrada) return toast('No se detectó ninguna dirección en el texto.', 'warn', 'Ubicación');
      toast(`Dirección detectada: ${r.ubicacion.direccion || r.ubicacion.texto}`, 'ok', 'Ubicación');
      return fichaNeg(n.id);
    } else if (b.accion === 'adjunto') {
      const f = await elegirArchivo('todo');
      if (f && adj) await adj.cargar(f);
    }
  } catch (e) { toast(e.message, 'bad'); }
  finally { btn.classList.remove('cargando'); }
}

/* ---------- Respuestas rápidas ---------- */
export async function modalRapidas() {
  rapidas = await get('/admin/rapidas');
  const sucs = S.sucursales.map(s => s.nombre);
  const mini = q => {
    const url = q.media_url, tipo = q.archivo_tipo || q.media_tipo;
    if (!url) return '<div class="sin-img">—</div>';
    return tipo === 'imagen'
      ? `<img class="miniatura" src="${esc(url)}" alt="" data-ver="${esc(url)}" data-nombre="${esc(q.archivo_nombre || q.media_nombre || '')}">`
      : `<div class="sin-img">${ICONOS[tipo] || ic('clip')}</div>`;
  };

  modal(`<div class="modal-h"><h3>${ic('rayo')} Respuestas rápidas</h3><button class="x" data-cerrar>✕</button></div>
  <div class="modal-b">
   <div class="card-box"><h3>Mis plantillas personales (${rapidas.personales.length})</h3>
    <p class="sub" style="margin-top:-6px">Solo vos las ves. Podés incluir una imagen o archivo.</p>
    ${rapidas.personales.map((q, i) => `<div class="rapida-fila">
      ${q.media_url ? (q.media_tipo === 'imagen'
        ? `<img class="miniatura" src="${esc(q.media_url)}" alt="" data-ver="${esc(q.media_url)}" data-nombre="${esc(q.media_nombre || '')}">`
        : `<div class="sin-img">${ICONOS[q.media_tipo] || ic('clip')}</div>`) : '<div class="sin-img">—</div>'}
      <div style="flex:1;min-width:0">
        <input value="${esc(q.txt || '')}" data-mia="${i}" placeholder="Texto (opcional si hay imagen)"
          style="width:100%;background:var(--surface2);border:1px solid var(--line);border-radius:8px;padding:8px">
        ${q.media_nombre ? `<small style="color:var(--muted);font-size:var(--fs-xs)">${esc(q.media_nombre)}</small>` : ''}</div>
      <div style="flex:none;display:flex;gap:5px">
        <button class="btn ghost sm" data-imgmia="${i}" title="Adjuntar" aria-label="Adjuntar">${ic('clip')}</button>
        ${q.media_url ? `<button class="btn ghost sm" data-quitmia="${i}" title="Quitar adjunto" aria-label="Quitar adjunto">${ic('quitar')}</button>` : ''}
        <button class="btn danger sm" data-delmia="${i}">✕</button></div></div>`).join('')
      || '<div class="empty">Sin plantillas propias</div>'}
    <div id="rp-nueva-adj" hidden></div>
    <div class="row" style="margin-top:9px;align-items:center;position:relative">
      <button class="btn-adj" id="qr-adjmia" type="button" title="Adjuntar" aria-label="Adjuntar">${ic('clip')}</button>
      <input id="qr-mia" placeholder="Nueva respuesta rápida personal…">
      <button class="btn sm" style="flex:none" id="qr-addmia">Agregar</button></div></div>

   ${esMando() ? `<div class="card-box"><h3>Plantillas del equipo (${rapidas.equipo.length})</h3>
    <p class="sub" style="margin-top:-6px">Como ${S.usuario.rol} podés publicarlas para toda la empresa o para una sucursal.</p>
    ${rapidas.equipo.map(q => `<div class="rapida-fila">${mini(q)}
      <div style="flex:1;min-width:0">
        <input value="${esc(q.txt || '')}" data-eq="${q.id}" placeholder="Texto (opcional si hay imagen)"
          style="width:100%;background:var(--surface2);border:1px solid var(--line);border-radius:8px;padding:8px">
        <div style="display:flex;gap:6px;margin-top:5px;align-items:center">
          <select data-amb="${q.id}" style="flex:1;background:var(--surface2);border:1px solid var(--line);border-radius:8px;padding:6px;font-size:var(--fs-xs)">
            <option value="empresa" ${q.ambito === 'empresa' ? 'selected' : ''}>Toda la empresa</option>
            ${sucs.map(x => `<option value="suc:${esc(x)}" ${q.ambito === 'sucursal' && q.sucursal === x ? 'selected' : ''}>Sucursal ${esc(x)}</option>`).join('')}</select>
          ${q.archivo_nombre || q.media_nombre ? `<small style="color:var(--muted);font-size:var(--fs-xs)">${esc(q.archivo_nombre || q.media_nombre)}</small>` : ''}</div>
        <div class="qr-sector-campos">
          <input data-grupo="${q.id}" value="${esc(q.grupo || '')}" list="qr-grupos" placeholder="Sector (opcional)" aria-label="Sector">
          <input data-titulo="${q.id}" value="${esc(q.titulo || '')}" placeholder="Nombre del botón (opcional)" aria-label="Nombre del botón"></div></div>
      <div style="flex:none;display:flex;gap:5px">
        <button class="btn ghost sm" data-imgeq="${q.id}" title="Adjuntar" aria-label="Adjuntar">${ic('clip')}</button>
        ${q.media_url ? `<button class="btn ghost sm" data-quiteq="${q.id}" title="Quitar adjunto" aria-label="Quitar adjunto">${ic('quitar')}</button>` : ''}
        <button class="btn danger sm" data-deleq="${q.id}">✕</button></div></div>`).join('')
      || '<div class="empty">Sin plantillas del equipo</div>'}
    <div id="rp-eq-adj" hidden></div>
    <div class="row" style="margin-top:9px;align-items:center;position:relative">
      <button class="btn-adj" id="qr-adjemp" type="button" title="Adjuntar" aria-label="Adjuntar">${ic('clip')}</button>
      <input id="qr-emp" placeholder="Nueva plantilla del equipo…">
      <select id="qr-amb" style="max-width:190px;background:var(--surface2);border:1px solid var(--line);border-radius:9px;padding:10px">
        <option value="empresa">Toda la empresa</option>
        ${sucs.map(x => `<option value="suc:${esc(x)}" ${S.usuario.sucursal === x ? 'selected' : ''}>Sucursal ${esc(x)}</option>`).join('')}</select>
      <button class="btn sm" style="flex:none" id="qr-addemp">Publicar</button></div>
    <div class="qr-sector-campos" style="margin-top:6px">
      <input id="qr-grupo" list="qr-grupos" placeholder="Sector (opcional), por ejemplo: Ubicación de sucursales" aria-label="Sector de la nueva plantilla">
      <input id="qr-titulo" placeholder="Nombre del botón (opcional)" aria-label="Nombre del botón de la nueva plantilla"></div>
    <datalist id="qr-grupos">${[...new Set(rapidas.equipo.map(q => q.grupo).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join('')}</datalist></div>` : ''}
  </div><div class="modal-f"><button class="btn" id="qr-listo">Listo</button></div>`, true);

  activarVisor($('.modal'));
  const volver = () => { cerrar(); if (actual) fichaNeg(actual.id); };
  $$('[data-cerrar]').forEach(b => b.onclick = volver);
  $('#qr-listo').onclick = volver;

  const adjMia = conectarAdjuntos({ inputSel: '#qr-mia', barraSel: '#rp-nueva-adj', botonSel: '#qr-adjmia' });
  const adjEmp = $('#qr-emp') ? conectarAdjuntos({ inputSel: '#qr-emp', barraSel: '#rp-eq-adj', botonSel: '#qr-adjemp' }) : null;
  // Cada cambio afecta solo a esa respuesta (seguro con el CRM abierto en varios equipos).
  const ruta = i => `/admin/rapidas-personales/${encodeURIComponent(rapidas.personales[Number(i)]?.id || '')}`;
  const intentar = async fn => { try { await fn(); return true; } catch (e) { toast(e.message, 'warn'); return false; } };

  $$('[data-mia]').forEach(el => el.onchange = () => intentar(() => patch(ruta(el.dataset.mia), { txt: el.value })));
  $$('[data-delmia]').forEach(b => b.onclick = async () => {
    await intentar(() => del(ruta(b.dataset.delmia))); modalRapidas();
  });
  $$('[data-quitmia]').forEach(b => b.onclick = async () => {
    await intentar(() => patch(ruta(b.dataset.quitmia), { quitarArchivo: true })); modalRapidas();
  });
  $$('[data-imgmia]').forEach(b => b.onclick = () => pedirArchivo(async a => {
    if (await intentar(() => patch(ruta(b.dataset.imgmia), { archivoId: a.id }))) toast('Adjunto agregado a la plantilla', 'ok');
    modalRapidas();
  }));
  $('#qr-addmia').onclick = async () => {
    const t = $('#qr-mia').value.trim(), a = adjMia.archivo;
    if (!t && !a) return toast('Escribí un texto o adjuntá una imagen', 'warn');
    const btn = $('#qr-addmia'); btn.disabled = true;
    if (await intentar(() => post('/admin/rapidas-personales', { txt: t, archivoId: a?.id || null }))) {
      toast('Plantilla personal guardada', 'ok'); modalRapidas();
    } else btn.disabled = false;
  };

  $$('[data-eq]').forEach(el => el.onchange = () => patch(`/admin/rapidas/${el.dataset.eq}`, { txt: el.value }));
  $$('[data-grupo]').forEach(el => el.onchange = () => patch(`/admin/rapidas/${el.dataset.grupo}`, { grupo: el.value }));
  $$('[data-titulo]').forEach(el => el.onchange = () => patch(`/admin/rapidas/${el.dataset.titulo}`, { titulo: el.value }));
  $$('[data-amb]').forEach(el => el.onchange = () => {
    const v = el.value;
    patch(`/admin/rapidas/${el.dataset.amb}`,
      v === 'empresa' ? { ambito: 'empresa' } : { ambito: 'sucursal', sucursal: v.slice(4) });
  });
  $$('[data-deleq]').forEach(b => b.onclick = async () => { await del(`/admin/rapidas/${b.dataset.deleq}`); modalRapidas(); });
  $$('[data-quiteq]').forEach(b => b.onclick = async () => {
    await patch(`/admin/rapidas/${b.dataset.quiteq}`, { quitarArchivo: true });
    toast('Adjunto quitado', 'ok'); modalRapidas();
  });
  $$('[data-imgeq]').forEach(b => b.onclick = () => pedirArchivo(async a => {
    await patch(`/admin/rapidas/${b.dataset.imgeq}`, { archivoId: a.id });
    toast('Adjunto agregado a la plantilla', 'ok'); modalRapidas();
  }));
  if ($('#qr-addemp')) $('#qr-addemp').onclick = async () => {
    const t = $('#qr-emp').value.trim(), a = adjEmp?.archivo;
    if (!t && !a) return toast('Escribí un texto o adjuntá una imagen', 'warn');
    const v = $('#qr-amb').value;
    const base = v === 'empresa' ? { ambito: 'empresa' } : { ambito: 'sucursal', sucursal: v.slice(4) };
    await post('/admin/rapidas', { ...base, txt: t, archivoId: a?.id || null,
      grupo: $('#qr-grupo')?.value || '', titulo: $('#qr-titulo')?.value || '' });
    toast('Plantilla publicada para el equipo', 'ok'); modalRapidas();
  };
}

async function pedirArchivo(cb) {
  const f = await elegirArchivo('todo');
  if (!f) return;
  try { cb(await subir(f)); } catch (e) { toast(e.message, 'bad', 'Adjunto'); }
}
