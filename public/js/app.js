/* ============ Arranque, navegación y realtime ============ */
import './tooltips.js';
import { iconoClima, saludoHora } from './clima-animado.js';
import { mostrarEscribiendo, estadoWhatsApp, bienvenida, correr, pasarHoja } from './animaciones.js';
import { recibirPresencia, cargarPresencias } from './presencia-equipo.js';
import { icTono } from './iconos.js';
import {
  $, $$, esc, S, api, get, post, patch, toast, modal, cerrar, ago, iniciales,
  fechaISO, saludo, fx, esAdmin, aplicarTema, aplicarFX, salir, DISPONIBILIDAD,
  vacio, confeti, vibrar, gs, mejorarContrasenas
} from './core.js';
import { vistaNegociaciones, patchTarjeta, quitarTarjetas } from './negociaciones.js';
import { vistaContactos } from './contactos.js?v=impar-busqueda-principal-20261019-3';
import { vistaComunicacion, vistaCalendario, vistaReportes, vistaConfig, refrescarChat } from './modulos.js';
import { fichaNeg, refrescarFicha, confirmarEnvio } from './ficha.js';
import { vistaAdmin, actualizarEstadoCanal } from './admin.js';
import { vistaOrganigrama } from './organigrama.js';
import { vistaProyecto } from './proyecto.js';
import { iniciarAyudas, actualizarAyudas, ayudasCambioDeVista, cerrarAyudas } from './ayudas.js';
import { iniciarViewport } from './viewport.js';
import { iniciarRenovacion } from './sesion.js';
import { iniciarControlTurnos,comprobarSalida,refrescarSalidasHoy } from './horarios.js';

import { iniciarPWA, notificarApp } from './pwa.js';
import { iniciarVersion, verificarVersion } from './version.js';
import { revisarJornada, iniciarJornada } from './jornada.js';
import { iniciarInicioAcceso } from './inicio-acceso.js';
import { cargarNotas, cargarCambiosNeg } from './colaboracion.js';

// Decoración de temporada también en la pantalla de ingreso.
import('./navidad.js').then(m => m.aplicarNavidad()).catch(() => {});

iniciarViewport();
mejorarContrasenas($('#login'));
iniciarInicioAcceso();
iniciarPWA(id=>fichaNeg(id).catch(e=>toast(e.message,'bad')));

const NAV = [
  { id: 'inicio', t: 'Inicio', ic: '⌂', siempre: true, g: 'Trabajo' },
  { id: 'neg', t: 'Negociaciones', ic: '◫', mod: 'negociaciones', g: 'Trabajo' },
  { id: 'con', t: 'Contactos', ic: '◎', mod: 'contactos', g: 'Trabajo' },
  { id: 'com', t: 'Comunicación', ic: '✉', mod: 'comunicacion', flag: 'comunicacion', g: 'Trabajo' },
  { id: 'cal', t: 'Calendario', ic: '▦', mod: 'calendario', flag: 'calendario', g: 'Trabajo' },
  { id: 'camp', t: 'Campañas', ic: '➚', campanas: true, g: 'Trabajo' },
  { id: 'rep', t: 'Reportes', ic: '▤', mod: 'reportes', g: 'Seguimiento' },
  { id: 'sala', t: 'Sala de control', ic: '◉', sala: true, g: 'Seguimiento' },
  { id: 'sop', t: 'Soporte', ic: '⚑', siempre: true, g: 'Seguimiento' },
  { id: 'cfg', t: 'Configuración', ic: '⚙', mod: 'configuracion', g: 'Gestión' },
  { id: 'org', t: 'Organigrama', ic: '▥', mando: true, g: 'Gestión' },
  { id: 'adm', t: 'Administración', ic: '★', admin: true, g: 'Gestión' },
  { id: 'proy', t: 'Avances del CRM', ic: '◷', proyecto: true, g: 'Gestión' }
];
const VISTAS = { inicio: () => import('./experiencia.js').then(m => m.vistaInicio()), neg: vistaNegociaciones, con: vistaContactos, com: vistaComunicacion,
  cal: vistaCalendario, rep: vistaReportes, proy: vistaProyecto,
  sop: () => import('./soporte.js').then(m => m.vistaSoporte()), camp: () => import('./campanas.js').then(m => m.vistaCampanas()), cfg: vistaConfig, org: vistaOrganigrama, adm: vistaAdmin };
const TITULOS = { inicio: 'Inicio', neg: 'Negociaciones', con: 'Contactos', com: 'Comunicación interna',
  cal: 'Calendario', rep: 'Reportes', proy: 'Avances del proyecto CRM', camp: 'Campañas', sop: 'Soporte', cfg: 'Configuración', org: 'Organigrama', adm: 'Administración' };

/* ================= LOGIN ================= */
$('#form-login').onsubmit = async e => {
  e.preventDefault();
  const btn = $('#l-btn'), err = $('#l-err');
  err.textContent = ''; btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span> Ingresando…';
  let accesoAceptado = false;
  try {
    const clave = $('#l-pwd').value;
    const r = await api('/login', { method: 'POST', body: {
      usuario: $('#l-usr').value.trim(), password: clave } });

    if (!r || typeof r.token !== 'string' || !r.token || !r.usuario)
      throw new Error('La respuesta del servidor de IMPAR está incompleta. No se cambió tu sesión.');
    S.token = r.token; localStorage.setItem('iciia_token', r.token);
    accesoAceptado = true;
    S.usuario = r.usuario; S.empresa = r.empresa;
    $('#l-pwd').value = '';
    await arrancar(true,r);
    document.documentElement.classList.remove('sesion-verificando');
    if (r.claveDebil) setTimeout(() => toast('Tu contraseña es corta. Cambiala en Configuración por una de 10 caracteres o más.', 'warn', 'Seguridad'), 2500);
  } catch (ex) {
    if (accesoAceptado) {
      // No pedir de nuevo credenciales que el servidor ya aceptó.
      $('#login').classList.add('hidden');
      $('#app').classList.add('hidden');
      document.documentElement.classList.add('sesion-verificando');
      $('#inicio-mensaje').textContent = 'Tu acceso fue validado, pero no se pudo cargar el CRM: ' + (ex?.message || 'fallo de conexión');
      $('#inicio-reintentar').classList.remove('hidden');
      $('#inicio-salir').classList.remove('hidden');
    } else {
      err.textContent = ex?.message || 'No fue posible iniciar sesión. Comprobá la conexión.';
      const c = $('#form-login'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
      vibrar([30, 60, 30]);
    }
  } finally { btn.disabled = false; btn.textContent = 'Ingresar'; }
};

/* ================= ARRANQUE ================= */
async function arrancar(fresco, respuestaLogin=null) {
  // Para accesos nuevos, /login ya entregó identidad y empresa verificadas.
  // No bloquear la apertura esperando un segundo viaje /contexto.
  const entradaValida=!!(respuestaLogin?.token && respuestaLogin?.usuario && respuestaLogin?.empresa);
  if(entradaValida){
    S.usuario=respuestaLogin.usuario;S.empresa=respuestaLogin.empresa;
    S.sucursales=[];S.empresas=[];
    const tokenInicio=S.token;
    get('/contexto').then(ctx=>{
      if(S.token!==tokenInicio || !S.usuario)return;
      S.sucursales=ctx.sucursales||[];S.empresas=ctx.empresas||[];
    }).catch(e=>console.warn('[impar] Contexto secundario diferido:',e.message));
  }else{
    // Una sesión recuperada sí se valida en backend antes de mostrar información.
    const ctx=await get('/contexto');
    S.usuario=ctx.usuario;S.empresa=ctx.empresa;
    S.sucursales=ctx.sucursales;S.empresas=ctx.empresas||[];
  }
  if (!S.empresa) toast('No hay ninguna empresa activa. Creá la primera desde Administración.', 'warn', 'Sin empresa');

  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  // El usuario ve el CRM apenas se valida contexto, no al terminar módulos secundarios.
  document.documentElement.classList.remove('sesion-verificando');
  // El proyecto privado no puede retrasar el tablero ni el inicio de sesión.
  S.proyectoAcceso={visible:esAdmin(),admin:esAdmin()};
  aplicarTema(); aplicarFX(); aplicarMarca(); pintarNav();
  const tokenProyecto=S.token;
  get('/proyecto/acceso').then(acceso=>{
    if(S.token!==tokenProyecto || !S.usuario)return;
    S.proyectoAcceso=acceso;pintarNav();
  }).catch(()=>{});
  // Campañas: admin siempre; gerentes por defecto; el resto según Administración → Campañas.
  S.campanasAcceso={acceso:esAdmin()};
  get('/campanas/acceso').then(acceso=>{
    if(S.token!==tokenProyecto || !S.usuario)return;
    S.campanasAcceso=acceso;pintarNav();
  }).catch(()=>{});
  
  cargarNotificaciones().catch(() => {});
  try { conectarRealtime(); } catch (e) { console.warn('[impar] SSE no disponible:',e.message); }
  reloj(); setTimeout(()=>{ if(S.usuario) cargarClima(); },1400);

  // Al entrar, cada persona ve su día (Inicio); el tablero queda a un toque.
  S.vista = 'inicio';
  import('./experiencia.js').then(m => m.iniciarExperiencia()).catch(e => console.warn('[impar] Experiencia:', e.message));
  render().catch(e => console.warn('[impar] No se pudo renderizar la vista:',e.message));
  iniciarAyudas().catch(e => console.warn('[impar] Ayudas no disponibles:',e.message));
  try { iniciarVersion(); } catch (e) { console.warn('[impar] Control de versión:', e.message); }
  import('./videoteca.js').then(m => m.iniciarVideoteca()).catch(e => console.warn('[impar] Videos de novedades:', e.message));
  import('./llamadas-wa.js').then(m => m.iniciarLlamadas()).catch(e => console.warn('[impar] Llamadas:', e.message));
  try { iniciarRenovacion(conectarRealtime); } catch (e) { console.warn('[impar] Renovación no disponible:',e.message); }
  try { iniciarControlTurnos(); } catch (e) { console.warn('[impar] Horarios no disponibles:',e.message); }

  get('/canales/estado-whatsapp').then(r => { if (r.estado && r.estado !== 'conectado') estadoWhatsApp(r.estado); }).catch(() => {});
  if (fresco) {
    bienvenida(S.usuario.nombre.split(' ')[0], saludoHora());
    toast(`${saludo()}, ${S.usuario.nombre.split(' ')[0]}. Sesión en ${S.empresa?.nombre || 'iciia2.0'}.`, 'ok', 'Bienvenido');
    setTimeout(async () => {
      // Primero, si quedó abierta la jornada de un día anterior: motivo y volver a iniciar.
      if (S.usuario.rol !== 'admin' && await revisarJornada({ alReiniciar: modalDisponibilidad })) return;
      if (S.usuario.rol !== 'admin' && fx('natalicioObligatorio') && !S.usuario.nacimiento) modalNacimiento();
      else if (S.usuario.rol !== 'admin') modalDisponibilidad();
    }, 800);
  } else revisarJornada({ alReiniciar: modalDisponibilidad });
  try { iniciarJornada({ alReiniciar: modalDisponibilidad }); } catch (e) { console.warn('[impar] Jornada:', e.message); }

}

export function aplicarMarca() {
  const e = S.empresa;
  document.documentElement.style.setProperty('--brand', '#75b936');
  $('#b-name').textContent = e?.nombre || 'iciia2.0';
  $('#b-emp').textContent = S.usuario.sucursal ? `Sucursal ${S.usuario.sucursal}` : 'IMPAR';
  const img = $('#b-logo');
  if (e?.logo) { img.src = e.logo; img.hidden = false; } else img.hidden = true;
  $('#me-name').textContent = S.usuario.nombre;
  $('#me-rol').innerHTML = `<span class="badge-rol">${S.usuario.rol}</span>`;
  $('#me-av').innerHTML = S.usuario.foto ? `<img src="${esc(S.usuario.foto)}" alt="">` : iniciales(S.usuario.nombre);
  pintarDisponibilidad();
}
export function aplicarFXGlobal() { aplicarFX(); }

function pintarDisponibilidad() {
  const d = DISPONIBILIDAD.find(x => x.id === S.usuario.disponibilidad) || DISPONIBILIDAD[0];
  $('#disp-dot').style.background = d.c;
  $('#disp-dot').style.setProperty('--onda', d.c);
  // La onda solo late mientras el agente recibe asignaciones.
  $('#disp-dot').classList.toggle('live', !!d.recibe);
  $('#disp-txt').textContent = d.t;
}

export function pintarNav() {
  const mods = S.empresa?.modulos || [];
  $('#nav').innerHTML = NAV
    .filter(n => n.siempre ? true : n.campanas ? (esAdmin() || !!S.campanasAcceso?.acceso) : n.sala ? ['admin','gerente','jefe'].includes(S.usuario.rol) : n.proyecto ? (esAdmin() || !!S.proyectoAcceso?.visible) : n.mando ? ['admin','gerente'].includes(S.usuario.rol) : n.admin ? esAdmin() : ((esAdmin() || mods.includes(n.mod)) && (!n.flag || fx(n.flag))))
    .map((n, i, l) => `${i === 0 || l[i - 1].g !== n.g ? `<div class="nav-grupo" aria-hidden="true">${n.g}</div>` : ''}<button class="nav-i ${S.vista === n.id ? 'active' : ''}" data-nav="${n.id}">
      <span class="ic">${n.ic}</span>${n.t}${n.id === 'com' ? '<span class="bdg" style="display:none"></span>' : ''}</button>`).join('')
    ;

  $$('[data-nav]').forEach(b => b.onclick = () => b.dataset.nav === 'sala'
    ? import('./sala-control.js').then(m => m.abrirSala()).catch(e => toast(e.message, 'bad'))
    : ir(b.dataset.nav));
  moverMarcaNav();
}

/* Marca del menú: se desliza desde la sección anterior hasta la elegida (solo transform). */
let marcaY = null;
function moverMarcaNav() {
  const nav = $('#nav'), act = $('#nav .nav-i.active');
  if (!nav) return;
  let m = $('#nav-marca');
  if (!m) { m = document.createElement('span'); m.id = 'nav-marca'; m.setAttribute('aria-hidden', 'true'); nav.prepend(m); }
  if (!act) { m.style.opacity = '0'; return; }
  const y = act.offsetTop, quieto = marcaY === null || matchMedia('(prefers-reduced-motion: reduce)').matches;
  m.style.height = act.offsetHeight + 'px'; m.style.opacity = '1';
  m.style.transition = 'none';
  m.style.transform = `translateY(${quieto ? y : marcaY}px)`;
  if (!quieto) { void m.offsetWidth; m.style.transition = ''; m.style.transform = `translateY(${y}px)`; }
  marcaY = y;
}

export async function ir(v) {
  const orden = id => NAV.findIndex(n => n.id === id);
  const sentido = orden(v) < orden(S.vista) ? 'atras' : 'adelante', misma = v === S.vista;
  S.vista = v;
  document.body.classList.remove('nav-open');
  pintarNav();
  // Cambio de sección como una hoja que se pliega y otra que se despliega.
  await (misma ? render() : pasarHoja(render, sentido));
}

async function render() {
  window.dispatchEvent(new Event('impar:vista'));
  ayudasCambioDeVista();
  $('#v-title').textContent = TITULOS[S.vista];
  try { await (VISTAS[S.vista])(); }
  catch (e) {
    $('#view').innerHTML = `<div class="section"><div class="card-box">
      ${vacio('alerta', 'No se pudo cargar la vista', e.message)}</div></div>`;
  }
}

/* ================= REALTIME ================= */
// El navegador reconecta solo tras un corte de red, pero:
//  - si al reconectar recibe un error (por ejemplo, el servidor reiniciando tras una actualización),
//    deja de intentar para siempre;
//  - los cambios ocurridos durante el corte no se reenvían.
// Por eso vigilamos la señal de vida del servidor, reconectamos y resincronizamos el tablero.
const SSE_SILENCIO_MAX = 70000; // el servidor manda una señal cada 25 s
let sseUltimaSenal = 0, sseReintento = null, sseVigia = null, sseYaConectado = false, sseEspera = 3000;
function resincronizarTablero() {
  cargarNotificaciones();
  if (S.vista === 'neg' && !document.querySelector('.volando, .drag')) vistaNegociaciones();
  const abierta = $('.conversation-modal')?.dataset.negociacionId;
  if (abierta) refrescarFicha(abierta).catch(() => {});
}
function reconectarRealtime() {
  clearTimeout(sseReintento);
  sseReintento = setTimeout(() => { if (S.token && S.empresa) conectarRealtime(); }, sseEspera);
  sseEspera = Math.min(sseEspera * 2, 30000);
}
function vigilarRealtime() {
  if (sseVigia) return;
  sseVigia = setInterval(() => {
    if (!S.token || !S.empresa || !window._sse) return;
    if (Date.now() - sseUltimaSenal > SSE_SILENCIO_MAX) conectarRealtime();
  }, 15000);
  document.addEventListener('visibilitychange', () => {
    // Al volver a la pestaña (Chrome congela las de fondo), comprobar que siga viva.
    if (document.visibilityState === 'visible' && S.token && S.empresa && window._sse
        && Date.now() - sseUltimaSenal > 40000) conectarRealtime();
  });
  window.addEventListener('online', () => { if (S.token && S.empresa) conectarRealtime(); });
}
let ssePedido = 0;
async function conectarRealtime() {
  clearTimeout(sseReintento);
  if (window._sse) window._sse.close();
  if (!S.empresa) return;
  // El canal en vivo usa un pase propio: la sesión nunca viaja en la dirección.
  const intento = ++ssePedido;
  let pase;
  try { ({ pase } = await get('/sesion/canal')); }
  catch { if (intento === ssePedido) reconectarRealtime(); return; }
  if (intento !== ssePedido || !S.token || !S.empresa) return;
  const es = new EventSource(`/api/stream?token=${encodeURIComponent(pase)}`);
  window._sse = es;
  sseUltimaSenal = Date.now();
  vigilarRealtime();
  es.addEventListener('ping', () => { sseUltimaSenal = Date.now(); });

  es.addEventListener('neg:patch', e => {
    const datos = JSON.parse(e.data), { id } = datos;
    confirmarEnvio(datos);
    if (S.vista === 'neg') patchTarjeta(id);
    refrescarFicha(id).catch(() => {});
  });
  es.addEventListener('neg:nueva', e => { window.dispatchEvent(new Event('impar:cliente-nuevo')); if (S.vista === 'neg') patchTarjeta(JSON.parse(e.data).id, { nueva: true }); });
  es.addEventListener('neg:borradas', e => { if (S.vista === 'neg') quitarTarjetas(JSON.parse(e.data).ids); });
  es.addEventListener('neg:recargar', () => { if (S.vista === 'neg') vistaNegociaciones(); });
  es.addEventListener('ubicacion', e => { if (S.vista === 'neg') patchTarjeta(JSON.parse(e.data).negociacionId, { destacar: true }); });
  es.addEventListener('notas:actualizadas', e => {
    const { id } = JSON.parse(e.data);
    if ($('.conversation-modal')?.dataset.negociacionId !== id) return;
    if ($('#t-notas') && !$('#t-notas').classList.contains('hidden')) cargarNotas(id).catch(()=>{});
    if ($('#t-his') && !$('#t-his').classList.contains('hidden')) cargarCambiosNeg(id).catch(()=>{});
  });
  es.addEventListener('noti', e => {
    const n = JSON.parse(e.data);
    if (n.tipo !== 'canal') {
      toast(n.msg, n.tono, n.titulo); notificarApp(n);
      const campana = $('#noti-btn');
      if (campana) { campana.classList.remove('sonando'); void campana.offsetWidth; campana.classList.add('sonando'); }
    }
    cargarNotificaciones();
  });
  es.addEventListener('com', e => { if (S.vista === 'com') refrescarChat(JSON.parse(e.data)); else cargarNotificaciones(); });
  es.addEventListener('calendario', () => { if (S.vista === 'cal') vistaCalendario(); });
  es.addEventListener('soporte', () => { if (S.vista === 'sop') import('./soporte.js').then(m => m.refrescarSoporte()).catch(() => {}); });
  es.addEventListener('guias:cambio', () => { actualizarAyudas().catch(() => {}); });
  es.addEventListener('horarios:cambio', () => { comprobarSalida().catch(()=>{}); });
  es.addEventListener('horarios:respuesta', () => {
    if(S.vista==='adm' && $('[data-adm="horarios"].active'))refrescarSalidasHoy().catch(()=>{});
  });
  es.addEventListener('proyecto:permisos', async () => {
    try {
      S.proyectoAcceso = await get('/proyecto/acceso');
      if (S.vista === 'proy' && !S.proyectoAcceso.visible && !esAdmin()) ir('neg');
      else pintarNav();
    } catch { /* El API comprueba permisos de acceso igualmente. */ }
  });
  es.addEventListener('campanas:permisos', async () => {
    try {
      S.campanasAcceso = await get('/campanas/acceso');
      if (S.vista === 'camp' && !S.campanasAcceso.acceso) {
        import('./campanas.js').then(m => m.reiniciarCampanas()).catch(() => {});
        toast('Administración quitó tu acceso a Campañas.', 'warn', 'Campañas');
        ir('neg');
      } else pintarNav();
    } catch { /* El API comprueba el permiso en cada pedido. */ }
  });
  es.addEventListener('proyecto', () => {
    if (S.vista === 'proy' && !$('#view input:focus') && !$('#view textarea:focus') && !$('#modals .mask')) vistaProyecto();
  });
  es.addEventListener('config', async () => {
    const ctx = await get('/contexto');
    S.empresa = ctx.empresa; S.sucursales = ctx.sucursales;
    aplicarMarca(); aplicarFX(); pintarNav();
  });
  es.addEventListener('usuarios', () => { import('./sala-control.js').then(m => m.salaAbierta() && m.cambioEquipo()).catch(() => {}); });
  es.addEventListener('llamada', e => { try { window.dispatchEvent(new CustomEvent('impar:llamada', { detail: JSON.parse(e.data) })); } catch {} });
  es.addEventListener('equipo:viendo', e => { try { recibirPresencia(JSON.parse(e.data)); } catch {} });
  es.addEventListener('sala:pulso', e => {
    try { const d = JSON.parse(e.data); import('./sala-control.js').then(m => m.salaAbierta() && m.pulsoSala(d)).catch(() => {}); } catch {}
  });
  es.addEventListener('open', () => {
    sseUltimaSenal = Date.now(); sseEspera = 3000;
    // Cada reconexión (no la primera) trae lo que cambió mientras estuvo cortado.
    // Tras un reinicio del servidor (actualización), la pestaña carga la versión nueva en un momento seguro.
    if (sseYaConectado) resincronizarTablero();
    if (sseYaConectado) verificarVersion();
    sseYaConectado = true;
    if (S.vista === 'neg') cargarPresencias().catch(() => {});
  });
  es.addEventListener('escribiendo', e => {
    const d = JSON.parse(e.data);
    if ($('.conversation-modal')?.dataset.negociacionId === d.id) mostrarEscribiendo($('#chatbox'), d.escribiendo, d.grabando);
  });
  es.addEventListener('canal:estado', e => {
    try { const d = JSON.parse(e.data); estadoWhatsApp(d.estado); actualizarEstadoCanal(d);
      import('./sala-control.js').then(m => m.salaAbierta() && get('/canales/estado-whatsapp').then(r => m.estadoWASala(r.estado))).catch(() => {}); }
    catch (err) { console.warn('[IMPAR] Evento de canal incorrecto:',err.message); }
  });
  es.onerror = () => {
    // Corte de red: el navegador reintenta solo. Error del servidor: lo cierra y reintentamos nosotros.
    if (es.readyState === EventSource.CLOSED && window._sse === es) reconectarRealtime();
  };
}

/* ================= NOTIFICACIONES ================= */
async function cargarNotificaciones() {
  if (!fx('notificaciones')) return;
  try {
    S.notificaciones = await get('/notificaciones');
    const n = S.notificaciones.filter(x => !x.leida).length;
    $('#noti-n').textContent = n || '';
    $('#noti-btn').style.borderColor = n ? 'var(--brand)' : 'var(--line)';
  } catch (e) {}
}

$('#noti-btn').onclick = e => {
  e.stopPropagation();
  const ex = $('#noti-panel'); if (ex) { ex.remove(); return; }
  const p = document.createElement('div'); p.id = 'noti-panel';
  p.innerHTML = `<div style="padding:13px 14px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px">
     <b style="flex:1;font-size:var(--fs-sm)">Notificaciones</b>
     <button class="btn ghost sm" id="n-todas">Marcar leídas</button></div>
   ${S.notificaciones.slice(0, 40).map(n => `<div class="nitem ${n.leida ? '' : 'unread'}" data-noti="${n.id}"
     data-ref="${n.ref || ''}" data-tipo="${n.tipo}">
     <span class="nitem-ic ${esc(n.tono || '')}">${icTono(n.tono)}</span>
     <div style="flex:1"><b>${esc(n.titulo)}</b><small>${esc(n.msg)}</small>
       <small style="opacity:.7">${ago(n.ts)} atrás</small></div></div>`).join('')
     || `<div style="padding:26px">${vacio('campana', 'Sin notificaciones', '')}</div>`}`;
  document.body.appendChild(p);
  $('#n-todas').onclick = async () => { await post('/notificaciones/leer', {}); p.remove(); cargarNotificaciones(); };
  $$('[data-noti]', p).forEach(el => el.onclick = async () => {
    await post('/notificaciones/leer', { ids: [Number(el.dataset.noti)] });
    p.remove(); cargarNotificaciones();
    const ref = el.dataset.ref, tipo = el.dataset.tipo;
    if (tipo === 'soporte') { if (S.vista !== 'sop') await ir('sop'); if (ref) import('./soporte.js').then(m => m.detalle(ref)); }
    else if (ref) { const { fichaNeg } = await import('./ficha.js'); fichaNeg(ref); }
    else if (tipo === 'mensaje') ir('com');
    else if (tipo === 'cumple' || tipo === 'evento') ir('cal');
  });
  setTimeout(() => document.addEventListener('click', cerrarPanel), 10);
};
function cerrarPanel(e) {
  const p = $('#noti-panel'); if (!p) return;
  if (!p.contains(e.target) && !e.target.closest('#noti-btn')) {
    p.remove(); document.removeEventListener('click', cerrarPanel);
  }
}

/* ================= DISPONIBILIDAD ================= */
export function modalDisponibilidad() {
  modal(`<div class="modal-h"><h3>Marcar disponibilidad</h3><button class="x" data-cerrar>✕</button></div>
  <div class="modal-b"><p class="sub" style="margin-top:0">Tu estado define si recibís asignación automática de nuevos contactos.</p>
   <div class="grid g2 stagger">${DISPONIBILIDAD.map(d => `
     <button class="card-box" style="text-align:left;margin:0;border-color:${S.usuario.disponibilidad === d.id ? 'var(--brand)' : 'var(--line)'}"
       data-disp="${d.id}"><span class="dot" style="background:${d.c}"></span>
       <b style="font-size:var(--fs-sm)"> ${d.t}</b>
       <div style="color:var(--muted);font-size:var(--fs-xs);margin-top:4px">
         ${d.recibe ? 'Recibe asignación automática' : 'No recibe asignación'}</div></button>`).join('')}</div></div>`);
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  $$('[data-disp]').forEach(b => b.onclick = async () => {
    await post('/disponibilidad', { estado: b.dataset.disp });
    S.usuario.disponibilidad = b.dataset.disp;
    pintarDisponibilidad(); cerrar(); vibrar(12);
    if (['fuera', 'salida'].includes(b.dataset.disp)) resumenJornada();
    else toast(`Estado: ${DISPONIBILIDAD.find(d => d.id === b.dataset.disp).t}`, 'ok', 'Disponibilidad');
  });
}

/* Cierre de jornada: lo que el agente hizo hoy, con las cifras que corren. */
async function resumenJornada() {
  let r;
  try { r = await get('/resumen-dia'); } catch { return; }
  const nombre = S.usuario.nombre.split(' ')[0];
  const frase = r.ventas ? '¡Buen cierre!' : r.clientes ? 'Gracias por tu trabajo de hoy.' : 'Hasta mañana.';
  modal(`<div class="modal-h"><h3>${frase}</h3><button class="x" data-cerrar aria-label="Cerrar">✕</button></div>
    <div class="modal-b jornada">
      <p class="sub" style="margin-top:0">${esc(nombre)}, este es tu resumen de hoy.</p>
      <div class="jornada-cifras">
        <div><b data-correr>${r.clientes}</b><span>${r.clientes === 1 ? 'cliente atendido' : 'clientes atendidos'}</span></div>
        <div><b data-correr>${r.mensajes}</b><span>mensajes enviados</span></div>
        <div><b data-correr>${r.ventas}</b><span>${r.ventas === 1 ? 'venta cerrada' : 'ventas cerradas'}</span></div>
      </div>
      ${r.monto ? `<p class="jornada-monto">Vendiste <b data-correr>${gs(r.monto)}</b></p>` : ''}
      <div class="sop-pie"><button class="btn" data-cerrar>Listo</button></div></div>`);
  $('.modal')?.classList.add('modal-jornada');
  $$('[data-cerrar]').forEach(b => b.onclick = cerrar);
  $$('[data-correr]').forEach(correr);
  if (r.ventas) confeti(30);
}

function modalNacimiento() {
  modal(`<div class="modal-h"><h3>Completá tu fecha de nacimiento</h3></div>
  <div class="modal-b"><p class="sub" style="margin-top:0">La usamos para el calendario de cumpleaños del equipo.</p>
   <div class="field"><label>Fecha de nacimiento</label>
     <input id="nac" type="date" max="${fechaISO(new Date())}"></div>
   <div class="err" id="nac-e"></div></div>
  <div class="modal-f"><button class="btn" id="nac-ok">Guardar</button></div>`);
  $('#nac-ok').onclick = async () => {
    const v = $('#nac').value;
    if (!v) return $('#nac-e').textContent = 'Ingresá tu fecha de nacimiento.';
    await patch('/perfil', { nacimiento: v });
    S.usuario.nacimiento = v; cerrar();
    toast('¡Gracias! Ya figurás en el calendario.', 'ok', 'Perfil');
    setTimeout(modalDisponibilidad, 400);
  };
}

/* ================= CLIMA ================= */
const WXTXT = { 0:'Despejado',1:'Mayormente despejado',2:'Parcialmente nublado',3:'Nublado',
  45:'Neblina',48:'Neblina',51:'Llovizna',53:'Llovizna',55:'Llovizna intensa',61:'Lluvia leve',
  63:'Lluvia',65:'Lluvia fuerte',71:'Nieve',73:'Nieve',75:'Nieve fuerte',80:'Chaparrones',
  81:'Chaparrones',82:'Tormenta',95:'Tormenta',96:'Tormenta',99:'Tormenta severa' };

async function cargarClima() {
  const el = $('#wx');
  if (!fx('clima')) { el.hidden = true; return; }
  try {
    let qs = '';
    if (fx('climaAuto') && navigator.geolocation) {
      const pos = await new Promise(r => navigator.geolocation.getCurrentPosition(
        p => r(p), () => r(null), { timeout: 6000, maximumAge: 900000 }));
      if (pos) qs = `?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`;
    }
    const w = await get(`/clima${qs}`);
    if (!w.ok) { el.hidden = true; return; }
    S.clima = w; el.hidden = false;
    pintarClima();
    // El saludo y el día/noche del ícono se actualizan solos cada 10 minutos.
    clearInterval(window._climaHora); window._climaHora = setInterval(pintarClima, 600000);
  } catch (e) { el.hidden = true; }
}
function pintarClima() {
  const el = $('#wx'), w = S.clima;
  if (!el || !w) return;
  const nombre = (S.usuario?.nombre || '').split(' ')[0];
  el.title = `${WXTXT[w.cod] || 'Clima'} en ${w.ciudad}. Humedad ${w.hum}%, viento ${w.viento} km/h`;
  el.setAttribute('aria-label', el.title);
  el.innerHTML = `${iconoClima(w.cod)}
    <span class="wx-txt"><b>${w.temp}° <span class="wx-cond">${esc(WXTXT[w.cod] || '')}</span></b>
    <small>${saludoHora()}${nombre ? ', ' + esc(nombre) : ''}</small></span>`;
}

/* ================= VARIOS ================= */
function reloj() {
  const f = () => { const c = $('#clock');
    if (c) c.textContent = new Date().toLocaleString('es-PY', { weekday: 'short', hour: '2-digit', minute: '2-digit' }); };
  f(); clearInterval(window._reloj); window._reloj = setInterval(f, 30000);
}

if ($('#btn-enlace')) $('#btn-enlace').onclick = () => import('./enlaces-impar.js').then(m => m.abrirMiEnlace());
$('#btn-salir').onclick = () => {
  // Cerrar sesión siempre: un error en la limpieza de otros módulos no puede impedirlo.
  try { document.body.classList.remove('nav-open'); cerrarAyudas(); }
  catch (e) { console.warn('Limpieza al salir:', e); }
  finally { salir(); }
};
$('#btn-burger').onclick = () => {
  document.body.classList.toggle('nav-open');
  vibrar(10);
};
// El backdrop es únicamente visual. En móviles cerramos el drawer detectando
// un toque fuera del menú para que ninguna capa transparente bloquee opciones.
document.addEventListener('pointerdown', e => {
  if (!document.body.classList.contains('nav-open')) return;
  const aside = document.querySelector('#app > aside');
  const burger = $('#btn-burger');
  if (aside?.contains(e.target) || burger?.contains(e.target)) return;
  document.body.classList.remove('nav-open');
}, { passive: true });

$('#disp-pill').onclick = modalDisponibilidad;
$('#btn-tema').onclick = () => {
  S.tema = S.tema === 'oscuro' ? 'claro' : 'oscuro';
  localStorage.setItem('iciia_tema', S.tema); aplicarTema(); vibrar(10);
};
$('#btn-densidad').onclick = () => {
  S.densidad = S.densidad === 'comoda' ? 'compacta' : 'comoda';
  localStorage.setItem('iciia_densidad', S.densidad); aplicarTema();
  toast(`Densidad ${S.densidad}`, 'ok');
};
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.token){cargarNotificaciones();comprobarSalida().catch(()=>{});}
});
window.addEventListener('resize', () => {
  if (!window.matchMedia('(max-width:900px)').matches) document.body.classList.remove('nav-open');
});

/* ================= INICIO ================= */
// Este indicador se activa solo si todos los imports y controles básicos cargaron.
window.__imparAppLista = true;
try { sessionStorage.removeItem('impar_intento_rescate'); } catch (_) {}
aplicarTema();
// Mientras se comprueba una sesión almacenada, nunca mostramos el formulario.
let recuperando=false,reintento=null;
async function recuperarSesion(){
  if(recuperando||!S.token)return;
  recuperando=true;
  const msg=$('#inicio-mensaje'),retry=$('#inicio-reintentar'),switcher=$('#inicio-salir');
  retry.classList.add('hidden');switcher.classList.add('hidden');
  msg.textContent='Restableciendo tu sesión de IMPAR…';
  try{
    await arrancar(false);
    document.documentElement.classList.remove('sesion-verificando');
    clearTimeout(reintento);
  }catch(e){
    if(e.status===401 || e.status===403){
      salir();
      $('#l-usr').focus();
      return;
    }
    // Problema de red o 503: conservamos el token y reintentamos sin salir.
    msg.textContent='No se pudo cargar IMPAR ('+(e?.message || 'conexión temporal')+'). Tu sesión sigue guardada.';
    retry.classList.remove('hidden');switcher.classList.remove('hidden');
    clearTimeout(reintento);
    reintento=setTimeout(recuperarSesion,6000);
  }finally{recuperando=false;}
}
$('#inicio-reintentar').onclick=()=>{clearTimeout(reintento);recuperarSesion();};
$('#inicio-salir').onclick=()=>{clearTimeout(reintento);salir();$('#l-usr').focus();};
if(S.token){
  recuperarSesion();
}else{
  document.documentElement.classList.remove('sesion-verificando');
  $('#l-usr').focus();
}

