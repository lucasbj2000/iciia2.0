/**
 * Canal WhatsApp por QR (Baileys · WhatsApp Web multi-dispositivo).
 * Una sesión por canal, credenciales en disco, reconexión automática.
 */
import QRCode from 'qrcode';
import { contactosDeBaileys, textoContactos } from '../contactos-compartidos-impar.mjs';
import { contenidoBaileys } from '../contenido-whatsapp-impar.mjs';
import { hkdfSync, createDecipheriv } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, readFileSync, renameSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { q } from '../db.mjs';
import { emitir } from '../realtime.mjs';
import { notificar } from '../core.mjs';
import { guardarBuffer, MEDIA_DIR } from '../archivos.mjs';
import { guardarOriginal, recuperarOriginal } from '../wa-reintentos.mjs';
import { crearCacheContadorReintentos } from '../wa-cache-reintentos.mjs';
import { registrarActualizacionImpar } from '../wa-entregas-impar.mjs';
import { confirmarAvisosEstado } from '../wa-estado-ack.mjs';
import { registrarParejaWA, parejaDesdeEventoWA, validarParejaWA, rutaParaEnvioWA, resolverRemitenteWA,
  modoDesdeEventoWA, registrarModoEntranteWA, registrarReintentoWA, telefonoAStringJid } from '../wa-identidades-impar.mjs';
import { usuarioSignal, sesionesDeUsuarios, registrarFalla } from '../wa-cifrado-impar.mjs';
import { vigilarBuffer } from '../wa-vigilancia-buffer.mjs';

const AUTH_DIR = process.env.WA_AUTH_DIR || './auth';
if (!existsSync(AUTH_DIR)) mkdirSync(AUTH_DIR, { recursive: true });

const sesiones = new Map();
let B = null, cargaFallida = false;

async function cargarBaileys() {
  if (B) return B;
  if (cargaFallida) return null;
  try {
    const mod = await import('@whiskeysockets/baileys');
    B = mod;
    return B;
  } catch (e) {
    cargaFallida = true;
    console.warn('⚠ Baileys no disponible: el canal WhatsApp QR queda deshabilitado.', e.message);
    return null;
  }
}
const crearSocket = (mod, opts) => (typeof mod.default === 'function' ? mod.default : mod.makeWASocket)(opts);

export function estadoSesion(canalId) {
  const s = sesiones.get(canalId);
  return s ? { estado: s.estado, qr: s.qr, numero: s.numero, error: s.error || null,
                 entradaUltima: s.entradaUltima || null,
                 recepcionEnBuffer: Boolean(s.sock?.ev?.isBuffering?.()),
                 pendientesIniciales: s.pendientesIniciales !== false,
                 totalEntradas: s.totalEntradas||0,
                 eventosWA: s.eventosWA || 0,
                 mensajesWA: s.mensajesWA || 0,
                 sinContenidoWA: s.sinContenidoWA || 0,
                 tipoNoAdmitidoWA: s.tipoNoAdmitidoWA || 0,
                 erroresRecepcionWA: s.erroresRecepcionWA || 0,
                 recuperadosWA: s.recuperadosWA || 0,
                 noDescifradosWA: s.noDescifradosWA || 0,
                 tardiosWA: s.tardiosWA || 0,
                 recuperacionesBuffer: s.recuperacionesBuffer||0 }
           : { estado: 'desconectado', qr: null, numero: '', error: null };
}

export async function iniciar(canal) {
  const mod = await cargarBaileys();
  if (!mod) throw new Error('Baileys no está instalado en el servidor (npm i @whiskeysockets/baileys)');

  const id = canal.id;
  let S = sesiones.get(id);
  // Un arranque trabado (más de 90 s sin QR ni conexión) no debe bloquear para siempre el botón Conectar.
  const trabado = S && (S.arrancando || S.estado === 'conectando') && Date.now() - (S.iniciadoEn || 0) >= 90000;
  if (trabado) { console.warn(`[wa:${canal.nombre}] arranque anterior sin respuesta; se reintenta`); S.arrancando = false; if (S.reintentoTimer) { clearTimeout(S.reintentoTimer); S.reintentoTimer = null; } }
  // Un QR vencido (WhatsApp lo renueva cada ~20 s mientras el socket vive) tampoco bloquea.
  const qrVencido = S?.estado === 'pendiente' && Date.now() - (S.qrEn || 0) > 75000;
  if (S && !trabado && !qrVencido && (S.arrancando || S.estado === 'conectado' || S.estado === 'pendiente' ||
    (S.estado === 'conectando' && Date.now() - (S.iniciadoEn || 0) < 90000))) return estadoSesion(id);
  // No lanzar un segundo socket mientras ya se espera una reconexión programada.
  if (S?.reintentoTimer) return estadoSesion(id);
  if (!S) { S = { sock: null, estado: 'desconectado', qr: null, numero: '', intentos: 0, retryCache:new Map() }; sesiones.set(id, S); }
  if (!S.retryCache) S.retryCache=new Map();
  S.arrancando = true; S.error = null;
  S.estado = 'conectando'; S.iniciadoEn = Date.now();
  // Retirar un socket antiguo sin cerrar sesión de WhatsApp ni borrar credenciales.
  if (S.sock) {
    const anterior = S.sock;
    S.sock = null;
    try { anterior.end?.(new Error('Sustituido por nueva conexión IMPAR')); } catch {}
  }

  try {
    const carpeta = join(AUTH_DIR, String(id));
    const { state, saveCreds } = await mod.useMultiFileAuthState(carpeta);
    // Versión de WhatsApp Web: WhatsApp rechaza con 405 las versiones viejas, y el archivo de
    // versión de Baileys puede quedar atrasado. Orden: WA_WEB_VERSION (manual) → la que publica
    // web.whatsapp.com → la de Baileys → la incluida. Cada consulta con tiempo límite.
    const conLimite = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('tiempo agotado')), ms))]);
    let version, origenVersion = 'incluida';
    const manual = String(process.env.WA_WEB_VERSION || '').match(/^(\d+)\.(\d+)\.(\d+)$/);
    if (manual) { version = manual.slice(1).map(Number); origenVersion = 'manual'; }
    if (!version && mod.fetchLatestWaWebVersion) {
      try { const r = await conLimite(mod.fetchLatestWaWebVersion({ timeout: 8000 }), 9000); if (r?.isLatest) { version = r.version; origenVersion = 'web.whatsapp.com'; } } catch {}
    }
    if (!version) {
      try { const r = await conLimite(mod.fetchLatestBaileysVersion({ timeout: 8000 }), 9000); if (r?.isLatest) { version = r.version; origenVersion = 'Baileys'; } } catch {}
    }
    // Plataforma: WhatsApp rechaza (405) los vínculos nuevos que se presentan como «Web»;
    // se presentan como escritorio de Mac (WA_PLATAFORMA=web vuelve al comportamiento anterior).
    const comoWeb = String(process.env.WA_PLATAFORMA || '').toLowerCase() === 'web';
    const plataformas = mod.proto?.ClientPayload?.UserAgent?.Platform;
    if (plataformas && !comoWeb && plataformas.MACOS != null) plataformas.WEB = plataformas.MACOS;
    console.log(`[wa:${canal.nombre}] iniciando conexión · versión ${version ? version.join('.') : 'incluida'} (${origenVersion}) · ${comoWeb ? 'web' : 'escritorio Mac'}`);

    const sock = crearSocket(mod, {
      ...(version ? { version } : {}),
      auth: state,
      printQRInTerminal: false,
      browser: String(process.env.WA_PLATAFORMA || '').toLowerCase() === 'web' ? ['iciia2.0', 'Chrome', '1.0.0'] : (mod.Browsers?.macOS?.('Desktop') || ['Mac OS', 'Desktop', '14.4.1']),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      // Baileys recomienda contar reintentos para evitar reenvíos de cifrado
      // ilimitados. No se almacenan contenidos ni credenciales en esta caché.
      msgRetryCounterCache: S.contadorReintentos ||= crearCacheContadorReintentos(),
      // WhatsApp solicita el mensaje ORIGINAL al fallar su descifrado:
      // recuperarlo de memoria o PostgreSQL después de una reconexión.
      // Nunca generar un mensaje vacío ni reenviar por cuenta propia.
      getMessage: key => recuperarOriginal({
        q,proto:mod.proto,canalId:id,key,cache:S.retryCache
      })
    });
    S.sock = sock;
    S.pendientesIniciales=true;
    // Observar antes del descifrado y de messages.upsert, sin registrar
    // identificadores, contenido, teléfonos ni material Signal.
    const transporte = { nodos:0, cifrados:0, noDisponibles:0, msmsg:0, erroresCola:0, estados:0, estadosFallidos:0 };
    sock.ws?.on('CB:message', node => {
      if(S.sock!==sock)return;
      transporte.nodos++;
      for(const hijo of Array.isArray(node?.content)?node.content:[]){
        if(hijo?.tag==='enc'){
          transporte.cifrados++;
          if(hijo.attrs?.type==='msmsg')transporte.msmsg++;
        }
        if(hijo?.tag==='unavailable')transporte.noDisponibles++;
      }
    });
    sock.ev.on('impar.recepcion.error',()=>{if(S.sock===sock)transporte.erroresCola++;});
    // WhatsApp retiene la entrega detrás de cada aviso <status> sin confirmar
    // (corte cada ~50 min y sesión «sorda» tras reconectar). Confirmarlo como Baileys 7.
    const dejarDeConfirmar=confirmarAvisosEstado(sock,{
      vigente:()=>S.sock===sock,
      alConfirmar:()=>{transporte.estados++;},
      alFallar:e=>{transporte.estadosFallidos++;console.warn('[wa:estado] No se pudo confirmar un aviso de estado:',e?.message||e);}
    });
    // Recibo «retry»: el teléfono del cliente no pudo descifrar un mensaje nuestro
    // («Esperando mensaje»). Baileys ya lo reintenta; acá se anota para que los
    // próximos envíos usen la otra ruta verificada (número ↔ LID). Sin datos personales en logs.
    sock.ws?.on('CB:receipt', node => {
      if(S.sock!==sock || node?.attrs?.type!=='retry')return;
      const de=String(node.attrs.from||'');
      if(!de.endsWith('@s.whatsapp.net') && !de.endsWith('@lid'))return;
      registrarReintentoWA(canal,node.attrs).then(async r=>{
        if(!r)return;
        S.reintentosCifrado=(S.reintentosCifrado||0)+1;
        fallaCifrado(canal,de,'mensaje_no_leido_por_cliente');
        console.warn(`[wa:ruta] Aviso de mensaje no descifrado por el cliente (ruta=${r.tipo}). Próximos envíos usan la ruta alternativa si está verificada.`);
        if(r.outboxId){
          const {rows}=await q('SELECT negociacion_id FROM outbox WHERE id=$1 AND empresa_id=$2',[r.outboxId,canal.empresa_id]);
          if(rows[0]?.negociacion_id)emitir(canal.empresa_id,'neg:patch',{id:rows[0].negociacion_id});
        }
      }).catch(e=>console.warn('[wa:ruta] Aviso de reintento no registrado:',e.name));
    });
    const detenerVigilancia = vigilarBuffer({
      sock, vigente: () => S.sock === sock, conectado: () => S.estado === 'conectado',
      alLiberar: () => {
        S.recuperacionesBuffer=(S.recuperacionesBuffer||0)+1;
        console.warn('[wa:recepcion] Buffer prolongado liberado sin cerrar sesión.');
      }
    });
    // Resumen por canal sin números, IDs ni contenido. Sirve para distinguir
    // ausencia de eventos de descartes y fallos de escritura.
    const estadoRecepcion = setInterval(() => {
      if (S.sock !== sock) { clearInterval(estadoRecepcion); return; }
      if (S.estado !== 'conectado') return;
      console.log(`[wa:recepcion] estado=${S.estado} buffer=${Boolean(sock.ev?.isBuffering?.())} eventos=${S.eventosWA||0} mensajes=${S.mensajesWA||0} guardados=${S.totalEntradas||0} sin_contenido=${S.sinContenidoWA||0} no_admitidos=${S.tipoNoAdmitidoWA||0} errores=${S.erroresRecepcionWA||0} recuperados=${S.recuperadosWA||0} avisos_no_leidos=${S.noDescifradosWA||0} tardios=${S.tardiosWA||0} ediciones=${S.edicionesWA||0} esperando_descifrado=${S.noDescifrados?.size||0} pedidos_al_telefono=${S.pedidosTelefonoWA||0}`);
      const mapa=m=>m?.size?[...m].map(([t,n])=>t+':'+n).join(','):'-';
      if (S.edicionesPorUpdate || S.protocolosVistos?.size || S.edicionesIgnoradas?.size)
        console.log(`[wa:ediciones] por_update=${S.edicionesPorUpdate||0} protocolos=${mapa(S.protocolosVistos)} ignoradas=${mapa(S.edicionesIgnoradas)}`);
      if (S.tiposNoAdmitidos?.size) console.log(`[wa:no_admitidos] ${[...S.tiposNoAdmitidos].map(([t,n])=>t+':'+n).join(' ')}`);
      console.log(`[wa:transporte] nodos=${transporte.nodos} cifrados=${transporte.cifrados} no_disponibles=${transporte.noDisponibles} msmsg=${transporte.msmsg} errores_cola=${transporte.erroresCola} no_descifrados_por_cliente=${S.reintentosCifrado||0} estados_confirmados=${transporte.estados} estados_fallidos=${transporte.estadosFallidos}`);
    },60000);
    estadoRecepcion.unref?.();
    // Si el servidor de WhatsApp no termina el lote offline, Baileys 6.7.24
    // puede quedar conectado pero sin emitir messages.upsert (#2810).
    let timerBuffer=null;
    const cancelarVigilancia=()=>{if(timerBuffer){clearTimeout(timerBuffer);timerBuffer=null;}};
    sock.ev.on('connection.update',u=>{
      if(S.sock!==sock)return;
      if(u.receivedPendingNotifications===true){
        S.pendientesIniciales=false;
        cancelarVigilancia();
      }
      if(u.connection==='close'){cancelarVigilancia();detenerVigilancia();dejarDeConfirmar();clearInterval(estadoRecepcion);}
      if(u.connection!=='open')return;
      cancelarVigilancia();
      timerBuffer=setTimeout(()=>{
        timerBuffer=null;
        if(S.sock!==sock || S.estado!=='conectado' || !S.pendientesIniciales)return;
        if(sock.ev?.isBuffering?.() && typeof sock.ev.flush==='function'){
          S.recuperacionesBuffer=(S.recuperacionesBuffer||0)+1;
          console.warn('[wa:recepcion] Buffer inicial bloqueado tras conexión; liberando eventos sin cerrar sesión.');
          sock.ev.flush();
        }
      },18000);
    });
    // Serializar escrituras de credenciales para evitar sobrescrituras
    // concurrentes del estado de la sesión Signal.
    let colaCredenciales=Promise.resolve();
    sock.ev.on('creds.update', () => {
      if (S.sock !== sock) return;
      colaCredenciales=colaCredenciales.catch(()=>{}).then(async()=>{
        if(S.sock!==sock)return;
        await saveCreds();
      });
      colaCredenciales.catch(e=>console.warn('[wa] Guardar sesión:',e.message));
    });

    sock.ev.on('connection.update', async u => {
      if (S.sock !== sock) return; // evento tardío de un socket reemplazado
      const { connection, lastDisconnect, qr } = u;
      try {
        if (qr) {
          const qrImagen = await QRCode.toDataURL(qr, { margin: 1, width: 460, errorCorrectionLevel: 'M' });
          if (S.sock !== sock || ['conectado','reconectando','desconectado'].includes(S.estado)) return;
          if (S.estado !== 'pendiente') console.log(`[wa:${canal.nombre}] QR listo para escanear`);
          S.qr = qrImagen; S.qrEn = Date.now();
          S.estado = 'pendiente';
          await actualizar(id, 'pendiente', '');
          emitir(canal.empresa_id, 'canal:qr', { canalId: id, qr: S.qr });
        }
        if (connection === 'open') {
          const cambioReal = S.estado !== 'conectado';
          if (S.reintentoTimer) { clearTimeout(S.reintentoTimer); S.reintentoTimer = null; }
          S.estado = 'conectado'; S.arrancando = false;
          S.qr = null; S.intentos = 0;
          S.numero = (sock.user?.id || '').split(':')[0];
          S.lid = String(sock.user?.lid || '').split('@')[0].split(':')[0];
          await actualizar(id, 'conectado', S.numero, true);
          if (cambioReal) emitir(canal.empresa_id, 'canal:estado', { canalId: id, estado: 'conectado', numero: S.numero });
          // Conexión transitoria recuperada: no generar notificaciones invasivas.

          console.log(`[wa:${canal.nombre}] conectado como ${S.numero}`);
        }
        if (connection === 'close') {
          const code = lastDisconnect?.error?.output?.statusCode;
          const sesionCaducada = code === mod.DisconnectReason?.loggedOut;
          if (sesionCaducada && S.estado === 'desconectado') return;
          if (!sesionCaducada && S.estado === 'reconectando' && S.reintentoTimer) return;
          S.estado = sesionCaducada ? 'desconectado' : 'reconectando';
          S.arrancando = false; S.qr = null;
          // Terminar los guardados Signal iniciados antes de sustituir el socket.
          await colaCredenciales.catch(()=>{});
          if(S.sock!==sock)return;
          await actualizar(id, S.estado, S.numero);
          emitir(canal.empresa_id,'canal:estado',{ canalId:id,estado:S.estado });
          if (S.reintentoTimer) { clearTimeout(S.reintentoTimer); S.reintentoTimer = null; }
          if (!sesionCaducada) {
            S.intentos = Math.min(S.intentos + 1, 6);
            const espera = Math.min(3000 * 2 ** (S.intentos - 1), 60000);
            console.log(`[wa:${canal.nombre}] conexión interrumpida (${code || 'sin código'}) · reintento en ${espera / 1000}s`);
            S.reintentoTimer = setTimeout(() => {
              S.reintentoTimer = null;
              if (sesiones.get(id) !== S || S.sock !== sock) return;
              iniciar(canal).catch(e => console.error(`[wa:${canal.nombre}] reintento:`,e.message));
            },espera);
          } else {
            // 401 implica que WhatsApp invalidó el enlace. Con esas credenciales el
            // socket nunca vuelve a mostrar un QR, así que se apartan (renombradas, no
            // borradas: quedan como respaldo) y el próximo «Conectar» genera un QR nuevo.
            let apartada = '';
            try {
              const carpetaAuth = join(AUTH_DIR, String(id));
              if (existsSync(carpetaAuth)) { apartada = `${carpetaAuth}.invalidada-${Date.now()}`; renameSync(carpetaAuth, apartada); }
            } catch (e) { apartada = ''; console.warn('[wa] No se pudo apartar la sesión invalidada:', e.message); }
            sesiones.delete(id);
            console.error(`[wa] WhatsApp invalidó el dispositivo vinculado; ${apartada ? 'sesión apartada como respaldo, el próximo Conectar genera un QR nuevo' : 'credenciales conservadas'}.`);
            await avisar(canal,'desvinculada');
          }
        }
      } catch (e) { console.error(`[wa:${canal.nombre}] update:`, e.message); }
    });

    sock.ev.on('call', llamadas => {
      if (S.sock !== sock) return;
      for (const l of llamadas || []) recibirLlamada(canal, id, l).catch(e =>
        console.warn('[wa:llamadas] Llamada no registrada:', e.name));
    });
    sock.ev.on('messages.update', cambios => {
      if (S.sock !== sock) return;
      for (const cambio of cambios || []) {
        if (cambio?.update?.message?.editedMessage) {
          S.edicionesPorUpdate=(S.edicionesPorUpdate||0)+1;
          recibirEdicion(mod,cambio,canal,id).catch(e =>
            console.warn('[wa:ediciones] Edición no registrada:',e.name));
          continue;
        }
        registrarActualizacionImpar(canal,cambio).catch(e =>
          console.warn('[wa:entregas] Estado no registrado:',e.message));
      }
    });
    // «Escribiendo…» / «grabando audio»: solo para contactos con una conversación abierta
    // en el CRM (suscripción temporal). No se guarda nada; se avisa por tiempo real.
    sock.ev.on('presence.update', ({ id: jidPres, presences }) => {
      if (S.sock !== sock || !S.presencias?.size) return;
      const clave = String(jidPres || '').replace(/:[0-9]+@/, '@');
      const info = S.presencias.get(clave);
      if (!info || info.hasta < Date.now()) return;
      const estados = Object.values(presences || {}).map(p => p?.lastKnownPresence);
      const escribiendo = estados.includes('composing'), grabando = estados.includes('recording');
      emitir(canal.empresa_id, 'escribiendo', { id: info.negociacionId, escribiendo: escribiendo || grabando, grabando });
    });
    sock.ev.on('chats.phoneNumberShare', par => {
      if(S.sock!==sock)return;
      const pareja=validarParejaWA(par?.jid,par?.lid);
      if(pareja)registrarParejaWA(canal,pareja,'telefono_compartido')
        .catch(e=>console.warn('[wa:ruta] No se guardó equivalencia:',e.message));
    });
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (S.sock !== sock || !['notify','append'].includes(type)) return;
      S.eventosWA=(S.eventosWA||0)+1;
      S.mensajesWA=(S.mensajesWA||0)+(messages||[]).length;
      for (const m of messages || []) {
        // No descartar 'append' por fecha: WhatsApp puede reenviar mensajes
        // retenidos durante una desconexión con hora ausente o atrasada.
        // La deduplicación durable depende del ID real de WhatsApp en inbox,
        // no de una ventana arbitraria de 72 horas.
        try { await recibir(mod, m, canal, id); }
        catch (e) { S.erroresRecepcionWA=(S.erroresRecepcionWA||0)+1; console.error(`[wa:${canal.nombre}] recibir:`, e.message); }
      }
    });
  } catch (e) {
    S.arrancando = false; S.estado = 'error'; S.error = e.message;
    await q('UPDATE canales SET estado=$2, ultimo_error=$3 WHERE id=$1', [id, 'error', e.message]);
    throw e;
  }
  S.arrancando = false;
  return estadoSesion(id);
}

// Máximo 3 descargas en paralelo: el adjunto lento no bloquea los textos.
const colaMultimedia=[];
let descargasActivas=0;
function agendarMultimedia(trabajo){
  colaMultimedia.push(trabajo);
  const impulsar=()=>{
    while(descargasActivas<3 && colaMultimedia.length){
      const siguiente=colaMultimedia.shift();
      descargasActivas++;
      Promise.resolve().then(siguiente).catch(e=>
        console.warn('[wa:multimedia] Captura secundaria:',e.name)).finally(()=>{
        descargasActivas--;impulsar();
      });
    }
  };
  impulsar();
}

// WhatsApp entrega a veces un mensaje que no se puede descifrar (Bad MAC /
// No session). Baileys pide al teléfono del cliente que lo reenvíe; si no
// llega a tiempo, se registra un aviso visible en la conversación para que
// el agente pida el reenvío. Si el original llega después, reemplaza el aviso.
const ESPERA_DESCIFRADO_MS=Number(process.env.WA_ESPERA_DESCIFRADO_MS||60000);
const MAX_ESPERANDO_DESCIFRADO=2000;
const AVISO_NO_DESCIFRADO='[El cliente envió un mensaje que WhatsApp no permitió leer en el CRM. Pedile que lo reenvíe.]';

function remitenteDe(m){
  const jid=String(m.key?.remoteJid||'');
  const pareja=parejaDesdeEventoWA(m.key);
  const remitente=pareja?.pn?.split('@')[0] ||
    (jid.endsWith('@s.whatsapp.net')?jid.split('@')[0]:jid);
  return {pareja,remitente};
}
function fechaDe(m){
  const timestamp=Number(m.messageTimestamp);
  return Number.isFinite(timestamp)&&timestamp>0?timestamp*1000:Date.now();
}
const despertarWorker=()=>import('../worker.mjs').then(({drenarInbox})=>drenarInbox())
  .catch(e=>console.warn('[wa:recepcion] Worker inmediato:',e.name));

// Cuando el CRM no puede leer un mensaje (lo más común: una foto que el teléfono
// del cliente cifró solo para el celular de la línea), el celular de la línea sí
// lo tiene y puede reenviárselo al CRM. Baileys se lo pide una sola vez; si el
// celular estaba dormido o sin internet, ese pedido se pierde. Por eso se insiste
// con esperas crecientes hasta 30 minutos; si llega, reemplaza el aviso.
const REINTENTOS_TELEFONO_MS=[25000,90000,240000,600000,1800000];
const MAX_PEDIDOS_TELEFONO=500;
function pedirAlTelefono(S,key,paso=0){
  S.pedidosTelefono ||= new Map();
  const clave=String(key.id);
  if(paso>=REINTENTOS_TELEFONO_MS.length){S.pedidosTelefono.delete(clave);return;}
  if(paso===0){
    if(S.pedidosTelefono.has(clave))return;
    if(S.pedidosTelefono.size>=MAX_PEDIDOS_TELEFONO){
      const [antigua,t]=S.pedidosTelefono.entries().next().value;
      clearTimeout(t);S.pedidosTelefono.delete(antigua);
    }
  }
  const timer=setTimeout(()=>{
    if(!S.pedidosTelefono?.has(clave))return;
    const sock=S.sock;
    if(sock && typeof sock.requestPlaceholderResend==='function'){
      S.pedidosTelefonoWA=(S.pedidosTelefonoWA||0)+1;
      Promise.resolve().then(()=>sock.requestPlaceholderResend({...key}))
        .catch(e=>console.warn('[wa:descifrado] Pedido al teléfono:',e.name));
    }
    pedirAlTelefono(S,key,paso+1);
  },REINTENTOS_TELEFONO_MS[paso]);
  timer?.unref?.();
  S.pedidosTelefono.set(clave,timer);
}

function esperarDescifrado(m,canal,id){
  const S=sesiones.get(id);
  if(!S)return;
  pedirAlTelefono(S,{...m.key});
  S.noDescifrados ||= new Map();
  const clave=String(m.key.id);
  if(S.noDescifrados.has(clave))return;
  if(S.noDescifrados.size>=MAX_ESPERANDO_DESCIFRADO){
    // Tope de memoria: el más antiguo pasa directamente a aviso.
    const [antigua,dato]=S.noDescifrados.entries().next().value;
    clearTimeout(dato.timer);S.noDescifrados.delete(antigua);
    registrarNoDescifrado(dato.m,canal,id).catch(e=>console.warn('[wa:descifrado] Aviso no registrado:',e.name));
  }
  const copia={key:{...m.key},pushName:m.pushName,messageTimestamp:m.messageTimestamp};
  const dato={m:copia,timer:null};
  dato.timer=setTimeout(()=>{
    if(S.noDescifrados?.get(clave)!==dato)return;
    S.noDescifrados.delete(clave);
    registrarNoDescifrado(copia,canal,id).catch(e=>console.warn('[wa:descifrado] Aviso no registrado:',e.name));
  },ESPERA_DESCIFRADO_MS);
  dato.timer?.unref?.();
  S.noDescifrados.set(clave,dato);
}

async function registrarNoDescifrado(m,canal,id){
  const {remitente}=remitenteDe(m);
  const {rows}=await q(
    'INSERT INTO inbox (empresa_id,canal_id,tipo,ext_id,remitente,nombre,txt,'+
    "ubicacion,payload,estado) VALUES($1,$2,'whatsapp_qr',$3,$4,$5,$6,$7,$8,$9) "+
    'ON CONFLICT(canal_id,ext_id) DO NOTHING RETURNING id',
    [canal.empresa_id,id,String(m.key.id),remitente,m.pushName||'',AVISO_NO_DESCIFRADO,
     null,JSON.stringify({ts:fechaDe(m),archivoId:null,noDescifrado:true}),'pendiente']);
  if(!rows[0]?.id)return false;
  const S=sesiones.get(id);
  if(S)S.noDescifradosWA=(S.noDescifradosWA||0)+1;
  // Fuera de esta función (al final del archivo): dos fallas del mismo cliente reparan su cifrado.
  if(typeof fallaCifrado==='function')fallaCifrado(canal,m.key?.remoteJid,'mensaje_del_cliente_ilegible');
  despertarWorker();
  return true;
}


/** El original llegó después del aviso: reemplazar texto y adjunto, sin duplicar. */
async function reemplazarNoDescifrado(mod,m,contenido,canal,id,{etiqueta,ubicacion,hayMedia}){
  const ext=String(m.key.id);
  const {rows}=await q(
    "UPDATE inbox SET txt=$3,ubicacion=$4,payload=COALESCE(payload,'{}'::jsonb)||"+
    "jsonb_build_object('noDescifrado',false,'recuperadoTarde',true) "+
    "WHERE canal_id=$1 AND ext_id=$2 AND payload->>'noDescifrado'='true' RETURNING id",
    [id,ext,etiqueta,ubicacion?JSON.stringify(ubicacion):null]);
  if(!rows[0]?.id)return false;
  const S=sesiones.get(id);
  if(S)S.tardiosWA=(S.tardiosWA||0)+1;
  let media=null;
  if(hayMedia){
    try{
      media=await Promise.race([
        bajarMedia(mod,{...m,message:contenido},canal),
        new Promise(resolve=>setTimeout(()=>resolve(null),8000))
      ]);
    }catch(e){console.warn('[wa:multimedia] Descarga tardía:',e.name);}
    if(media)await q('UPDATE inbox SET media_url=$2,media_tipo=$3,media_nombre=$4,'+
      "payload=jsonb_set(COALESCE(payload,'{}'::jsonb),'{archivoId}',$5::jsonb) WHERE id=$1",
      [rows[0].id,media.url,media.tipo,media.nombre,JSON.stringify(media.id||null)]);
  }
  // Si el aviso ya está en la conversación, corregir ese mismo mensaje.
  // Se repite a los 5 s por si el worker lo estaba ingresando en paralelo.
  const corregir=async()=>{
    const {rows:ms}=await q(
      'UPDATE mensajes SET txt=$3,ubicacion=COALESCE($4,ubicacion),media_url=COALESCE($5,media_url),'+
      'media_tipo=COALESCE($6,media_tipo),media_nombre=COALESCE($7,media_nombre),archivo_id=COALESCE($8,archivo_id) '+
      "WHERE empresa_id=$1 AND msg_id=$2 AND dir='in' AND txt=$9 RETURNING negociacion_id",
      [canal.empresa_id,ext,etiqueta,ubicacion?JSON.stringify(ubicacion):null,
       media?.url||null,media?.tipo||null,media?.nombre||null,media?.id||null,AVISO_NO_DESCIFRADO]);
    for(const x of ms)emitir(canal.empresa_id,'neg:patch',{id:x.negociacion_id});
  };
  await corregir();
  const repetir=setTimeout(()=>corregir().catch(e=>console.warn('[wa:descifrado] Corrección diferida:',e.name)),5000);
  repetir?.unref?.();
  despertarWorker();
  return true;
}

/** El cliente editó un mensaje: actualizar el texto y conservar el original. */
// Ediciones cifradas (secretEncryptedMessage): WhatsApp cifra la edición con la
// clave propia del mensaje original (messageContextInfo.messageSecret). Se guarda
// solo en memoria, 30 min (WhatsApp permite editar durante 15), nunca en disco ni logs.
// Algoritmo de referencia: whatsmeow msgsecret.go (HKDF-SHA256 + AES-256-GCM, "Message Edit").
const secretosMensajes=new Map();
const VIDA_SECRETO_MS=30*60*1000, MAX_SECRETOS=5000;
const jidBase=j=>{const t=String(j||'');const at=t.indexOf('@');
  return at<1?'':t.slice(0,at).split(':')[0]+'@'+t.slice(at+1);};
const jidsDe=k=>[...new Set([k?.remoteJid,k?.senderPn,k?.senderLid,k?.remoteJidAlt,
  k?.participant,k?.participantPn,k?.participantAlt].map(jidBase)
  .filter(j=>j && !j.endsWith('@g.us') && !j.endsWith('@broadcast')))];

function guardarSecretoMensaje(m,id){
  const secreto=m.message?.messageContextInfo?.messageSecret;
  if(!secreto || !m.key?.id)return;
  const bytes=Buffer.from(secreto);
  if(bytes.length!==32)return;
  const ahora=Date.now();
  for(const [k,v] of secretosMensajes){
    if(v.vence<ahora || secretosMensajes.size>=MAX_SECRETOS)secretosMensajes.delete(k); else break;
  }
  secretosMensajes.set(id+':'+m.key.id,{secreto:bytes,jids:jidsDe(m.key),vence:ahora+VIDA_SECRETO_MS});
}

function descifrarEdicionSecreta(mod,m,cifrado,id){
  const original=String(cifrado.targetMessageKey?.id||'');
  const reg=secretosMensajes.get(id+':'+original);
  if(!reg || reg.vence<Date.now())return {motivo:'secreta_sin_clave'};
  const iv=Buffer.from(cifrado.encIv||[]), datos=Buffer.from(cifrado.encPayload||[]);
  if(iv.length!==12 || datos.length<17)return {motivo:'secreta_formato'};
  const candidatos=[...new Set([...reg.jids,...jidsDe(m.key)])];
  for(const autor of candidatos)for(const editor of candidatos){
    try{
      const clave=Buffer.from(hkdfSync('sha256',reg.secreto,Buffer.alloc(0),
        Buffer.from(original+autor+editor+'Message Edit'),32));
      const d=createDecipheriv('aes-256-gcm',clave,iv);
      d.setAuthTag(datos.subarray(datos.length-16));
      const plano=Buffer.concat([d.update(datos.subarray(0,datos.length-16)),d.final()]);
      const msg=mod.proto.Message.decode(plano);
      return {mensaje:msg.protocolMessage?.editedMessage || msg};
    }catch{}
  }
  return {motivo:'secreta_no_descifrada'};
}

function ignorarEdicion(id,motivo){
  const S=sesiones.get(id);
  if(S){S.edicionesIgnoradas ||= new Map();S.edicionesIgnoradas.set(motivo,(S.edicionesIgnoradas.get(motivo)||0)+1);}
  return false;
}
async function recibirEdicion(mod,cambio,canal,id){
  const key=cambio?.key;
  if(!key?.id)return ignorarEdicion(id,'sin_id');
  if(key.fromMe)return ignorarEdicion(id,'propia');
  const jid=String(key.remoteJid||'');
  if(!jid || jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter'))return ignorarEdicion(id,'chat_excluido');
  const bruto=cambio.update?.message?.editedMessage?.message;
  const c=mod.normalizeMessageContent?.(bruto) || bruto;
  const texto=String(c?.conversation || c?.extendedTextMessage?.text || c?.imageMessage?.caption ||
    c?.videoMessage?.caption || c?.documentMessage?.caption || '').trim();
  if(!texto)return ignorarEdicion(id,'sin_texto:'+Object.keys(c||{}).sort().join('+').slice(0,60));
  const ts=fechaDe({messageTimestamp:cambio.update?.messageTimestamp});
  const ext=String(key.id);
  const S=sesiones.get(id);
  // Solo cuenta ediciones aplicadas: la misma edición puede llegar por dos eventos.
  const aplicada=()=>{if(S)S.edicionesWA=(S.edicionesWA||0)+1;return true;};
  // 1) Ya está en la conversación. Una edición más antigua nunca pisa a una más nueva.
  const {rows}=await q(
    "UPDATE mensajes SET editado=jsonb_build_object('original',COALESCE(editado->>'original',txt),"+
    "'veces',COALESCE((editado->>'veces')::int,0)+1,'ts',$4::bigint),txt=$3 "+
    "WHERE empresa_id=$1 AND msg_id=$2 AND dir='in' AND COALESCE((editado->>'ts')::bigint,0)<$4::bigint "+
    'RETURNING negociacion_id',[canal.empresa_id,ext,texto,ts]);
  if(rows.length){for(const x of rows)emitir(canal.empresa_id,'neg:patch',{id:x.negociacion_id});return aplicada();}
  // 2) Todavía en cola: corregir antes de que llegue a la conversación.
  const {rows:enCola}=await q(
    "UPDATE inbox SET payload=COALESCE(payload,'{}'::jsonb)||jsonb_build_object('editado',jsonb_build_object("+
    "'original',COALESCE(payload->'editado'->>'original',txt),'veces',COALESCE((payload->'editado'->>'veces')::int,0)+1,'ts',$4::bigint)),txt=$3 "+
    "WHERE canal_id=$1 AND ext_id=$2 AND estado IN ('pendiente','capturando','cuarentena') "+
    "AND COALESCE((payload->'editado'->>'ts')::bigint,0)<$4::bigint RETURNING id",[id,ext,texto,ts]);
  if(enCola.length){despertarWorker();return aplicada();}
  // 3) El original nunca llegó (por ejemplo, no se pudo descifrar): registrar la versión editada.
  const {remitente}=remitenteDe({key});
  // Nunca duplicar: solo si el mensaje no está ya en alguna conversación.
  const {rows:nuevo}=await q(
    'INSERT INTO inbox (empresa_id,canal_id,tipo,ext_id,remitente,nombre,txt,'+
    "ubicacion,payload,estado) SELECT $1::uuid,$2::uuid,'whatsapp_qr',$3::text,$4::text,$5::text,$6::text,$7::jsonb,$8::jsonb,$9::text "+
    'WHERE NOT EXISTS(SELECT 1 FROM mensajes WHERE empresa_id=$1::uuid AND msg_id=$3::text) '+
    'ON CONFLICT(canal_id,ext_id) DO NOTHING RETURNING id',
    [canal.empresa_id,id,ext,remitente,'',texto,null,
     JSON.stringify({ts,archivoId:null,editado:{original:null,veces:1,ts}}),'pendiente']);
  if(nuevo[0]?.id){despertarWorker();return aplicada();}
  return ignorarEdicion(id,'sin_cambio');
}

/** Respuesta citada: ID WhatsApp del mensaje citado y vista previa corta. */
function extraerCita(contenido,propios=[]){
  let ctx=null;
  for(const v of Object.values(contenido||{})){
    if(v && typeof v==='object' && v.contextInfo?.stanzaId){ctx=v.contextInfo;break;}
  }
  if(!ctx)return null;
  const qm=ctx.quotedMessage||{};
  const txt=qm.conversation || qm.extendedTextMessage?.text || qm.imageMessage?.caption ||
    qm.videoMessage?.caption || qm.documentMessage?.caption ||
    (qm.imageMessage?'📷 Imagen':qm.videoMessage?'🎥 Video':qm.audioMessage?'🎤 Audio':
     qm.documentMessage?'📄 '+(qm.documentMessage.fileName||'Documento'):
     qm.stickerMessage?'Sticker':qm.locationMessage?'📍 Ubicación':
     (qm.contactMessage||qm.contactsArrayMessage)?textoContactos(contactosDeBaileys(qm)):'');
  const autor=String(ctx.participant||'').split('@')[0].split(':')[0];
  return {ext:String(ctx.stanzaId).slice(0,180),txt:String(txt).slice(0,300),
    dir:autor && propios.includes(autor)?'out':'in'};
}

async function recibir(mod,m,canal,id){
  if(!m?.key?.id || m.key.fromMe)return;
  const jid=String(m.key.remoteJid||'');
  if(!jid || jid.endsWith('@g.us') || jid==='status@broadcast' ||
     jid.endsWith('@newsletter') || jid.endsWith('@broadcast'))return;
  // Persistir ANTES de mapas, multimedia o actualizaciones de canal.
  const contenido=mod.normalizeMessageContent?.(m.message) ||
    m.message?.ephemeralMessage?.message ||
    m.message?.viewOnceMessageV2?.message || m.message;
  if(!contenido){
    const s=sesiones.get(id);if(s)s.sinContenidoWA=(s.sinContenidoWA||0)+1;
    const CIPHERTEXT=mod.proto?.WebMessageInfo?.StubType?.CIPHERTEXT ?? 2;
    if(m.messageStubType===CIPHERTEXT)esperarDescifrado(m,canal,id);
    return;
  }
  const S0=sesiones.get(id);
  const pedido=S0?.pedidosTelefono?.get(String(m.key.id));
  if(pedido!==undefined){clearTimeout(pedido);S0.pedidosTelefono.delete(String(m.key.id));}
  const espera=S0?.noDescifrados?.get(String(m.key.id));
  if(espera){
    clearTimeout(espera.timer);S0.noDescifrados.delete(String(m.key.id));
    S0.recuperadosWA=(S0.recuperadosWA||0)+1;
  }
  // Formato actual de WhatsApp: edición cifrada con la clave del mensaje original.
  const secreta=contenido.secretEncryptedMessage;
  const EDICION_SECRETA=mod.proto?.Message?.SecretEncryptedMessage?.SecretEncType?.MESSAGE_EDIT ?? 2;
  if(secreta && Number(secreta.secretEncType)===EDICION_SECRETA && secreta.targetMessageKey?.id){
    const S3=sesiones.get(id);
    if(S3){S3.protocolosVistos ||= new Map();S3.protocolosVistos.set('secreta',(S3.protocolosVistos.get('secreta')||0)+1);}
    const r=descifrarEdicionSecreta(mod,m,secreta,id);
    if(!r.mensaje){ignorarEdicion(id,r.motivo);return;}
    await recibirEdicion(mod,{key:{...m.key,id:String(secreta.targetMessageKey.id)},
      update:{message:{editedMessage:{message:r.mensaje}},messageTimestamp:m.messageTimestamp}},canal,id);
    return;
  }
  guardarSecretoMensaje(m,id);
  // La edición también llega como protocolMessage por messages.upsert. Procesarla
  // aquí cubre el caso en que Baileys no emite messages.update; el control por
  // hora de edición evita aplicarla dos veces.
  const EDICION=mod.proto?.Message?.ProtocolMessage?.Type?.MESSAGE_EDIT ?? 14;
  const protocolo=contenido.protocolMessage;
  if(protocolo){
    const S2=sesiones.get(id);
    if(S2){const t=String(protocolo.type??'?');S2.protocolosVistos ||= new Map();
      S2.protocolosVistos.set(t,(S2.protocolosVistos.get(t)||0)+1);}
    if(Number(protocolo.type)===EDICION && protocolo.key?.id && protocolo.editedMessage){
      const ms=Number(protocolo.timestampMs?.toNumber?.() ?? protocolo.timestampMs);
      await recibirEdicion(mod,{key:{...m.key,id:String(protocolo.key.id)},
        update:{message:{editedMessage:{message:protocolo.editedMessage}},
          messageTimestamp:Number.isFinite(ms)&&ms>0?Math.floor(ms/1000):m.messageTimestamp}},canal,id);
      return;
    }
    // El cliente eliminó un mensaje: se marca como eliminado sin borrar lo que había escrito.
    const REVOCAR=mod.proto?.Message?.ProtocolMessage?.Type?.REVOKE ?? 0;
    if(Number(protocolo.type)===REVOCAR && protocolo.key?.id){
      await marcarEliminado(canal,String(protocolo.key.id),fechaDe(m));
      return;
    }
  }
  const especialWA=contenidoBaileys(contenido);
  if(especialWA?.omitir)return;
  const texto=contenido.conversation ||
    contenido.extendedTextMessage?.text ||
    contenido.imageMessage?.caption ||
    contenido.videoMessage?.caption ||
    contenido.documentMessage?.caption ||
    contenido.buttonsResponseMessage?.selectedDisplayText ||
    contenido.listResponseMessage?.title ||
    contenido.templateButtonReplyMessage?.selectedDisplayText ||
    contenido.interactiveResponseMessage?.body?.text || '';
  const loc=contenido.locationMessage||contenido.liveLocationMessage;
  const ubicacion=loc?{lat:loc.degreesLatitude,lon:loc.degreesLongitude,
    nombre:loc.name||'',direccion:loc.address||''}:null;
  const hayMedia=['imageMessage','videoMessage','audioMessage','documentMessage','stickerMessage']
    .some(tipo=>Boolean(contenido[tipo]));
  const etiqueta=texto || especialWA?.texto || (ubicacion?'[ubicación compartida]':especial({...m,message:contenido}));
  if(!etiqueta && !hayMedia && !ubicacion){
    const s=sesiones.get(id);
    if(s){
      s.tipoNoAdmitidoWA=(s.tipoNoAdmitidoWA||0)+1;
      // Diagnóstico sin contenido: solo nombres de campos del mensaje y tipo de protocolo.
      const tipo=Object.keys(contenido).filter(k=>k!=='messageContextInfo').sort().join('+').slice(0,80)+
        (contenido.protocolMessage?'/'+String(contenido.protocolMessage.type??'?'):'');
      s.tiposNoAdmitidos ||= new Map();
      if(s.tiposNoAdmitidos.has(tipo)||s.tiposNoAdmitidos.size<20)
        s.tiposNoAdmitidos.set(tipo,(s.tiposNoAdmitidos.get(tipo)||0)+1);
    }
    return;
  }
  const {pareja,remitente}=remitenteDe(m);
  const fecha=fechaDe(m);
  const S1=sesiones.get(id);
  // Una reacción cita el mensaje al que reacciona.
  const cita=especialWA?.citaExt ? {ext:String(especialWA.citaExt).slice(0,180),txt:'',dir:'in'}
    : extraerCita(contenido,[S1?.numero,S1?.lid].filter(Boolean));
  const {rows}=await q(
    'INSERT INTO inbox (empresa_id,canal_id,tipo,ext_id,remitente,nombre,txt,'+
    "ubicacion,payload,estado) VALUES($1,$2,'whatsapp_qr',$3,$4,$5,$6,$7,$8,$9) "+
    'ON CONFLICT(canal_id,ext_id) DO NOTHING RETURNING id',
    [canal.empresa_id,id,String(m.key.id),remitente,m.pushName||'',etiqueta,
     ubicacion?JSON.stringify(ubicacion):null,
     JSON.stringify({ts:fecha,archivoId:null,...(cita?{cita}:{}),...(especialWA?.especial?{especial:especialWA.especial}:{})}),hayMedia?'capturando':'pendiente']);
  const entrada=rows[0]?.id;
  if(!entrada){
    await reemplazarNoDescifrado(mod,m,contenido,canal,id,{etiqueta,ubicacion,hayMedia});
    return;
  }
  const S=sesiones.get(id);
  if(S){S.totalEntradas=(S.totalEntradas||0)+1;S.entradaUltima=Date.now();}
  // Se recuerda por qué identidad (número o LID) escribe el cliente: la respuesta
  // automática sale por la misma vía que su teléfono sabe descifrar.
  const modo=modoDesdeEventoWA(m.key);
  (pareja?registrarParejaWA(canal,pareja,'mensaje_entrante',modo):registrarModoEntranteWA(canal,m.key)).catch(e=>
    console.warn('[wa:identidades] Guardado diferido:',e.name));
  q('UPDATE canales SET ultimo_mensaje=now() WHERE id=$1',[id]).catch(e=>
    console.warn('[wa:recepcion] Marca de actividad:',e.name));
  const despertar=despertarWorker;
  if(!hayMedia){despertar();return;}
  agendarMultimedia(async()=>{
    let media=null;
    try{
      media=await Promise.race([
        bajarMedia(mod,{...m,message:contenido},canal),
        new Promise(resolve=>setTimeout(()=>resolve(null),8000))
      ]);
    }catch(e){console.warn('[wa:multimedia] Descarga:',e.name);}
    try{
      // Nunca reabrir un mensaje ya procesado por el rescatador.
      await q(
        'UPDATE inbox SET media_url=$2,media_tipo=$3,media_nombre=$4,'+
        "payload=jsonb_set(COALESCE(payload,'{}'::jsonb),'{archivoId}',$5::jsonb),"+
        "estado='pendiente' WHERE id=$1 AND estado='capturando'",
        [entrada,media?.url||null,media?.tipo||null,media?.nombre||null,
         JSON.stringify(media?.id||null)]);
      despertar();
    }catch(e){console.error('[wa:multimedia] Finalización:',e.name);}
  });
}

/** Mensaje eliminado por el cliente: queda visible para el agente con la marca «eliminado». */
async function marcarEliminado(canal,ext,ts){
  const {rows}=await q(
    "UPDATE mensajes SET editado=COALESCE(editado,'{}'::jsonb)||jsonb_build_object('eliminado',true,'eliminado_ts',$3::bigint) "+
    "WHERE empresa_id=$1 AND msg_id=$2 AND dir='in' RETURNING negociacion_id",[canal.empresa_id,ext,ts]);
  for(const x of rows)emitir(canal.empresa_id,'neg:patch',{id:x.negociacion_id});
}

/** Llamada de WhatsApp al número normal: el CRM no atiende llamadas, así que se avisa en la conversación. */
async function recibirLlamada(canal,id,llamada){
  if(!llamada?.id || llamada.status!=='offer' || llamada.isGroup)return;
  const jid=String(llamada.chatId||llamada.from||'');
  if(!jid || jid.endsWith('@g.us'))return;
  const {remitente}=remitenteDe({key:{remoteJid:jid}});
  const ts=llamada.date instanceof Date?llamada.date.getTime():Date.now();
  const txt=`📞 Llamada de ${llamada.isVideo?'video':'voz'} de WhatsApp sin atender. Respondele por este chat.`;
  const {rows}=await q(
    'INSERT INTO inbox (empresa_id,canal_id,tipo,ext_id,remitente,nombre,txt,ubicacion,payload,estado) '+
    "VALUES($1,$2,'whatsapp_qr',$3,$4,'',$5,NULL,$6,'pendiente') ON CONFLICT(canal_id,ext_id) DO NOTHING RETURNING id",
    [canal.empresa_id,id,'llamada:'+String(llamada.id),remitente,txt,JSON.stringify({ts,archivoId:null,especial:'llamada'})]);
  if(rows[0])despertarWorker();
}

function especial(m) {
  if (m.message?.imageMessage) return '[imagen recibida · adjunto no disponible]';
  if (m.message?.videoMessage) return '[video recibido · adjunto no disponible]';
  if (m.message?.audioMessage) return '[audio recibido · adjunto no disponible]';
  if (m.message?.documentMessage) return '[documento recibido · adjunto no disponible]';
  if (m.message?.stickerMessage) return '[sticker recibido]';
  const contactos = contactosDeBaileys(m.message);
  if (contactos) return textoContactos(contactos);
  if (m.message?.pollCreationMessage) return '[encuesta recibida]';
  return '';
}

async function bajarMedia(mod, m, canal) {
  const tipos = [['imageMessage', 'imagen', 'image'], ['videoMessage', 'video', 'video'],
    ['audioMessage', 'audio', 'audio'], ['documentMessage', 'documento', 'document'],
    ['stickerMessage', 'imagen', 'sticker']];
  const par = tipos.find(([k]) => m.message?.[k]);
  if (!par) return null;
  const [clave, tipo, kind] = par;
  const nodo = m.message[clave];
  if (!mod.downloadContentFromMessage) return null;

  const stream = await mod.downloadContentFromMessage(nodo, kind);
  const partes = [];
  for await (const t of stream) partes.push(t);
  const buffer = Buffer.concat(partes);
  if (!buffer.length) return null;

  const mime = (nodo.mimetype || 'application/octet-stream').split(';')[0];
  const nombre = nodo.fileName || `${tipo}-${Date.now()}`;
  const a = await guardarBuffer({
    empresaId: canal.empresa_id, buffer, mime, nombre, origen: 'cliente',
    dims: { ancho: nodo.width || null, alto: nodo.height || null }
  });
  return { id: a.id, url: a.url, tipo: a.tipo, nombre: a.nombre };
}

export async function enviar(canal, destino, texto, adjunto, opciones = {}) {
  const S = sesiones.get(canal.id);
  const sock=S?.sock;
  if (!sock || !S || S.estado !== 'conectado') throw new Error('sesión de WhatsApp no conectada');
  const prefijo = canal.config?.prefijoPais || process.env.PREFIJO_PAIS || '595';
  const bruto = String(destino || '').trim();
  let jid;
  if (bruto.includes('@')) {
    // Un @lid válido debe conservarse tal cual; no convertirlo a un teléfono falso.
    jid = bruto;
  } else {
    let num = bruto.replace(/\D/g, '');
    if (num.length <= 10 && !num.startsWith(prefijo)) num = prefijo + num.replace(/^0/, '');
    if (!num) throw new Error('destinatario de WhatsApp vacío');
    jid = `${num}@s.whatsapp.net`;
  }

  // Default PN. Ruta LID sólo con equivalencia real confirmada y opt-in admin.
  // No se modifica la ficha del contacto ni la cola de salida.
  try { jid=(await rutaParaEnvioWA(canal,jid)).destino; }
  catch(e){ console.warn('[wa:ruta] Se conserva ruta por defecto:',e.message); }

  // Cada salida se registra en el almacén de recuperación por su propio
  // identificador original (no se duplican envíos para intentar repararla).
  // Respuesta citada: WhatsApp solo necesita el ID original y una vista previa.
  const cita=opciones?.cita;
  let quoted=cita?.ext ? { key:{ remoteJid:jid, id:String(cita.ext), fromMe:cita.dir==='out' },
    message:{ conversation:String(cita.txt||'…') } } : null;
  const transmitir=async contenido=>{
    if(S.sock!==sock || S.estado!=='conectado')
      throw new Error('Sesión WhatsApp cambió durante el envío. Reintentá cuando figure conectada.');
    const enviado=await sock.sendMessage(jid,contenido,quoted?{quoted}:undefined);
    quoted=null; // solo el primer envío (texto o adjunto) lleva la cita
    await guardarOriginal({q,proto:(await cargarBaileys())?.proto,
      canalId:canal.id,empresaId:canal.empresa_id,enviado,cache:S.retryCache});
    return enviado;
  };
  if (adjunto) {
    const bin = readFileSync(join(MEDIA_DIR, String(canal.empresa_id), adjunto.archivo));
    const pie = texto || undefined;
    const contenido =
      adjunto.tipo === 'imagen' ? { image: bin, caption: pie }
      : adjunto.tipo === 'video' ? { video: bin, caption: pie }
      : adjunto.tipo === 'audio' ? { audio: bin, mimetype: adjunto.mime }
      : { document: bin, mimetype: adjunto.mime, fileName: adjunto.nombre, caption: pie };
    const enviado=await transmitir(contenido);
    if (adjunto.tipo === 'audio' && texto) await transmitir({ text: texto });
    return enviado;
  }
  return transmitir({ text: texto });
}

/** Suscripción temporal (10 min) a la presencia de un contacto con la conversación abierta. */
export async function desvincular(canal) {
  const S = sesiones.get(canal.id);
  if (S?.reintentoTimer) { clearTimeout(S.reintentoTimer); S.reintentoTimer = null; }
  const sock = S?.sock;
  if (S) S.sock = null; // el evento close tardío no debe relanzar la sesión
  try { await sock?.logout(); } catch (e) {}
  try { sock?.end?.(); } catch (e) {}
  rmSync(join(AUTH_DIR, String(canal.id)), { recursive: true, force: true });
  sesiones.delete(canal.id);
  await actualizar(canal.id, 'desconectado', '');
}

const actualizar = (id, estado, numero, marcar) =>
  q(`UPDATE canales SET estado=$2, numero=COALESCE(NULLIF($3,''),numero)
      ${marcar ? ', ultima_conexion=now(), ultimo_error=NULL' : ''} WHERE id=$1`,
    [id, estado, numero || '']);

async function avisar(canal, estado) {
  const { rows } = await q('SELECT * FROM empresas WHERE id=$1', [canal.empresa_id]);
  if (rows[0]) await notificar(rows[0], 'canal', { canal: canal.nombre, estado }, []);
}

/** Pre-levanta las sesiones ya vinculadas y las vigila. */
export async function suscribirPresencia(canal, destino, negociacionId) {
  const S = sesiones.get(canal.id);
  if (!S?.sock || S.estado !== 'conectado') return false;
  const pn = String(destino || '').includes('@') ? String(destino) : `${String(destino || '').replace(/\D/g, '')}@s.whatsapp.net`;
  const jids = new Set([pn]);
  try { const r = await rutaParaEnvioWA(canal, pn); if (r?.destino) jids.add(r.destino); } catch {}
  S.presencias ||= new Map();
  const hasta = Date.now() + 10 * 60000;
  for (const [k, v] of S.presencias) if (v.hasta < Date.now()) S.presencias.delete(k);
  for (const jid of jids) {
    if (!/@(s\.whatsapp\.net|lid)$/.test(jid)) continue;
    S.presencias.set(jid, { negociacionId, hasta });
    try { await S.sock.presenceSubscribe(jid); } catch (e) { console.warn('[wa:presencia] Suscripción no disponible:', e.name); }
  }
  return true;
}

export async function prelevantar() {
  const mod = await cargarBaileys();
  if (!mod) return;
  const { rows } = await q("SELECT * FROM canales WHERE tipo='whatsapp_qr' AND activo");
  for (const c of rows) {
    if (!existsSync(join(AUTH_DIR, String(c.id)))) continue;
    console.log('› pre-levantando WhatsApp:', c.nombre);
    iniciar(c).catch(e => console.error(e.message));
  }
  setInterval(async () => {
    try {
      const { rows: cs } = await q("SELECT * FROM canales WHERE tipo='whatsapp_qr' AND activo");
      for (const c of cs) {
        const S = sesiones.get(c.id);
        const esperando = S && (S.arrancando || S.reintentoTimer ||
          ['conectado','pendiente'].includes(S.estado) ||
          (S.estado === 'conectando' && Date.now() - (S.iniciadoEn || 0) < 90000));
        if (existsSync(join(AUTH_DIR, String(c.id))) && !esperando) {
          iniciar(c).catch(e => console.warn('[wa] Verificación de sesión:',e.message));
        }
      }
    } catch (e) {}
  }, 60000);
}

export const disponible = async () => !!(await cargarBaileys());

/* ---------- Reparación del cifrado con un cliente ---------- */
async function usuariosDelCliente(canal,jid){
  const u=usuarioSignal(jid);
  const usuarios=new Set(u?[u]:[]);
  if(!u)return usuarios;
  const {rows}=await q('SELECT pn_jid,lid_jid FROM wa_identidades_impar WHERE canal_id=$1 AND (split_part(pn_jid,\'@\',1)=$2 OR split_part(lid_jid,\'@\',1)=$2) LIMIT 3',
    [canal.id,u]).catch(()=>({rows:[]}));
  for(const r of rows){usuarios.add(usuarioSignal(r.pn_jid));usuarios.add(usuarioSignal(r.lid_jid));}
  usuarios.delete('');
  return usuarios;
}
/** Borra solo la sesión de cifrado de ese cliente (número y LID, todos los dispositivos). */
async function borrarSesionesCliente(canal,jid){
  const S=sesiones.get(canal.id);
  if(!S?.sock?.authState?.keys)throw Object.assign(new Error('La línea de WhatsApp no está conectada.'),{status:409});
  const usuarios=await usuariosDelCliente(canal,jid);
  if(!usuarios.size)throw Object.assign(new Error('No se reconoce el número del cliente.'),{status:422});
  const archivos=await readdir(join(AUTH_DIR,String(canal.id))).catch(()=>[]);
  const ids=sesionesDeUsuarios(archivos,usuarios);
  if(ids.length)await S.sock.authState.keys.set({session:Object.fromEntries(ids.map(i=>[i,null]))});
  S.cifradoReparado=(S.cifradoReparado||0)+1;
  return ids.length;
}
function fallaCifrado(canal,jid,motivo){
  const S=sesiones.get(canal?.id); if(!S)return;
  S.cifrado ||= {};
  if(!registrarFalla(S.cifrado,usuarioSignal(jid)))return;
  borrarSesionesCliente(canal,jid)
    .then(n=>console.warn(`[wa:cifrado] Sesión de cifrado de un cliente reiniciada automáticamente (motivo=${motivo}, sesiones=${n}).`))
    .catch(e=>console.warn('[wa:cifrado] Reparación automática no aplicada:',e.name));
}
/** Reparación manual desde la ficha. */
export async function repararCifradoWA(canal,numero){
  const jid=telefonoAStringJid(numero);
  if(!jid)throw Object.assign(new Error('El número del cliente no es válido.'),{status:422});
  const n=await borrarSesionesCliente(canal,jid);
  console.warn(`[wa:cifrado] Sesión de cifrado de un cliente reiniciada desde la ficha (sesiones=${n}).`);
  return {sesiones:n};
}
