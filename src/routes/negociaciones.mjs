import { Router } from 'express';
import { pasarAWhatsApp } from '../redes-a-whatsapp-impar.mjs';
import { q, telNorm } from '../db.mjs';
import { requiere, alcanceSQL } from '../auth.mjs';
import {
  notificar, auditar, historial, etapaActiva, etapasActivas, nombreEtapa, esEtapaTerminal,
  asignarEquitativo, responsableUltimoCierre, negActivaDeContacto, negActivaPorTel, crearContacto, buscarContacto
} from '../core.mjs';
import { emitir } from '../realtime.mjs';
import { obtener as obtenerArchivo } from '../archivos.mjs';
import * as ubi from '../ubicaciones.mjs';
import { obtenerHistorialContacto, NOTA_REENVIO_SQL } from '../historial-contacto-impar.mjs';
// Solo administración ve los reenvíos automáticos de WhatsApp (los agentes se asustaban al ver mensajes dobles).
const esAdmin = req => req.user?.rol === 'admin';
import { telefonosContacto, normalizarNumero } from '../telefonos-impar.mjs';
import { esBSUID } from '../whatsapp-bsuid-impar.mjs';
import { estadoRutaWA, elegirRutaWA } from '../wa-identidades-impar.mjs';
import { citaParaEnvio } from '../citas-impar.mjs';
import { rutaDeEnvio } from '../ventana-24h-impar.mjs';
import { pulsoSala } from '../sala-control-impar.mjs';
import { reemplazoDe } from '../ausencias-impar.mjs';
import { marcarPresencia, presenciasEmpresa } from '../presencia-equipo-impar.mjs';
import { colaboradores } from '../colaboracion.mjs';

const r = Router();

const SELECT_BASE = `
  SELECT n.*, c.nombre AS cliente, c.tel, c.frecuente, c.email AS cliente_email,
         c.direccion AS cliente_direccion, c.lat AS cliente_lat, c.lon AS cliente_lon,
         u.nombre AS agente_nombre, ca.tipo AS canal_tipo, ca.nombre AS canal_nombre,
         (SELECT COUNT(*) FROM transferencias t WHERE t.negociacion_id=n.id) AS n_transferencias,
         (SELECT COUNT(*) FROM ubicaciones ub WHERE ub.negociacion_id=n.id) AS n_ubicaciones
    FROM negociaciones n
    JOIN contactos c ON c.id = n.contacto_id
    LEFT JOIN usuarios u ON u.id = n.agente_id
    LEFT JOIN canales ca ON ca.id = n.canal_id`;

// Proyección ligera del tablero: la ficha completa se obtiene sólo al abrir una tarjeta.
// No transportar bot_recepcion, estructuras extensas ni subconsultas de transferencias
// para cada cliente en cada entrada al CRM.
const SELECT_TABLERO = `
  SELECT n.id,n.empresa_id,n.contacto_id,n.titulo,n.etapa,n.origen,n.canal_id,
         n.agente_id,n.sucursal,n.linea,n.valor,n.monto_cierre,n.motivo,
         n.marcadores,n.bot_activo,n.aviso_sla,n.creado,n.actualizado,
         n.entrada_etapa,n.telefono_destino,
         c.nombre AS cliente,c.tel,c.frecuente,
         u.nombre AS agente_nombre,ca.tipo AS canal_tipo,ca.nombre AS canal_nombre,
         CASE WHEN EXISTS(SELECT 1 FROM ubicaciones ub WHERE ub.negociacion_id=n.id)
           THEN 1 ELSE 0 END AS n_ubicaciones,
         -- Tarjeta: último mensaje del cliente y compras anteriores (solo negociaciones abiertas).
         CASE WHEN n.etapa IN ('nuevo','contactado','espera') THEN (
           SELECT json_build_object('txt', left(COALESCE(m.txt,''), 160), 'tipo', m.media_tipo, 'ts', m.ts)
             FROM mensajes m WHERE m.negociacion_id=n.id AND m.dir='in'
              AND COALESCE(m.especial,'') NOT IN ('reaccion','sistema') AND m.reemplazado_por IS NULL
            ORDER BY m.ts DESC LIMIT 1) END AS ultimo_cliente,
         CASE WHEN n.etapa IN ('nuevo','contactado','espera') THEN (
           SELECT count(*)::int FROM negociaciones g WHERE g.contacto_id=n.contacto_id AND g.etapa='ganado') END AS compras,
         -- Quién transfirió a quién: visible en la tarjeta solo mientras la negociación sigue abierta.
         CASE WHEN n.etapa NOT IN ('ganado','cerrado') THEN (
           SELECT json_build_object('de', t.de_nombre, 'a', t.a_nombre, 'por', t.por, 'ts', t.ts)
             FROM transferencias t WHERE t.negociacion_id=n.id ORDER BY t.ts DESC LIMIT 1) END AS transferencia
    FROM negociaciones n
    JOIN contactos c ON c.id=n.contacto_id
    LEFT JOIN usuarios u ON u.id=n.agente_id
    LEFT JOIN canales ca ON ca.id=n.canal_id`;

async function obtenerNegociacionVisible(req, id) {
  const { where, params } = await alcanceSQL(req.user, req.empresaId, 'n', 3);
  const { rows } = await q(
    `${SELECT_BASE} WHERE n.id=$1 AND n.empresa_id=$2 ${where}`,
    [id, req.empresaId, ...params]);
  return rows[0] || null;
}

/** Quién está mirando cada negociación que el usuario puede ver (para pintar el tablero al entrar). */
r.get('/presencia-equipo', requiere(), async (req, res) => {
  const todas = presenciasEmpresa(req.empresaId), ids = Object.keys(todas).filter(id => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return res.json({});
  const { where, params } = await alcanceSQL(req.user, req.empresaId, 'n', 3);
  const { rows } = await q(`SELECT n.id FROM negociaciones n WHERE n.empresa_id=$1 AND n.id=ANY($2::uuid[])${where}`,
    [req.empresaId, ids, ...params]);
  res.json(Object.fromEntries(rows.map(x => [x.id, todas[x.id]])));
});

r.get('/', requiere(), async (req, res) => {
  const { where, params } = await alcanceSQL(req.user, req.empresaId, 'n', 2);
  const { rows } = await q(`${SELECT_TABLERO} WHERE n.empresa_id = $1 ${where} ORDER BY n.actualizado DESC`,
    [req.empresaId, ...params]);
  res.json(rows);
});

r.get('/util/duplicados', requiere('admin'), async (req, res) => {
  const activas = etapasActivas(req.empresa);
  const { rows } = await q(
    `SELECT n.id, n.etapa, n.creado, c.nombre, u.nombre AS agente
       FROM negociaciones n JOIN contactos c ON c.id=n.contacto_id
       LEFT JOIN usuarios u ON u.id=n.agente_id
      WHERE n.empresa_id=$1 AND n.etapa = ANY($2)
        AND n.id NOT IN (SELECT DISTINCT ON (contacto_id) id FROM negociaciones
                          WHERE empresa_id=$1 AND etapa = ANY($2) ORDER BY contacto_id, creado ASC)
      ORDER BY c.nombre`, [req.empresaId, activas]);
  res.json(rows);
});

/** Patch SSE de tarjeta: jamás descargar 120 mensajes ni historial completo por cada evento. */
r.get('/:id/resumen', requiere(), async(req,res)=>{
  try{
    const {where,params}=await alcanceSQL(req.user,req.empresaId,'n',3);
    const {rows}=await q(
      `${SELECT_TABLERO} WHERE n.id=$1 AND n.empresa_id=$2 ${where} LIMIT 1`,
      [req.params.id,req.empresaId,...params]);
    if(!rows[0])return res.status(404).json({error:'Negociación no encontrada.'});
    res.set('Cache-Control','no-store').json(rows[0]);
  }catch(e){
    console.warn('[impar] Tarjeta ligera:',e.name);
    res.status(503).json({error:'No se pudo actualizar la tarjeta.'});
  }
});

r.get('/:id', requiere(), async (req, res) => {
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const [conversacion, hist, trans, ubis] = await Promise.all([
    obtenerHistorialContacto(q,req.empresaId,n.contacto_id,n.id,null,{verReenvios:esAdmin(req)}),
    q(`SELECT * FROM historial WHERE negociacion_id=$1 AND ($2::boolean OR NOT ${NOTA_REENVIO_SQL}) ORDER BY ts DESC`, [n.id, esAdmin(req)]),
    q('SELECT * FROM transferencias WHERE negociacion_id=$1 ORDER BY ts DESC', [n.id]),
    q('SELECT * FROM ubicaciones WHERE negociacion_id=$1 ORDER BY ts DESC', [n.id])
  ]);
  res.json({ ...n,...conversacion, historial: hist.rows, transferencias: trans.rows, ubicaciones: ubis.rows });
});

/** Carga páginas anteriores del mismo contacto; siempre valida permisos de la negociación visible. */
r.get('/:id/mensajes/anteriores', requiere(), async(req,res)=>{
  const n=await obtenerNegociacionVisible(req,req.params.id);
  if(!n)return res.status(404).json({error:'no encontrada'});
  if(typeof req.query.antes!=='string' || !req.query.antes)
    return res.status(422).json({error:'Falta el cursor de mensajes anteriores.'});
  try{
    res.json(await obtenerHistorialContacto(q,req.empresaId,n.contacto_id,n.id,req.query.antes,{verReenvios:esAdmin(req)}));
  }catch(e){
    res.status(e.status||500).json({error:e.status?e.message:'No se pudo consultar el historial.'});
  }
});

/* ---------- MOVER DE ETAPA ---------- */
r.patch('/:id/etapa', requiere(), async (req, res) => {
  const emp = req.empresa;
  const { etapa, monto, motivo } = req.body || {};
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  if (n.etapa === etapa) return res.json({ ok: true, sinCambios: true });

  if (etapa === 'ganado' && emp.flags?.montoObligatorio && !(Number(monto) > 0))
    return res.status(422).json({ error: 'monto_requerido', mensaje: 'El monto de cierre es obligatorio.' });
  if (etapa === 'cerrado' && !motivo)
    return res.status(422).json({ error: 'motivo_requerido', mensaje: 'Indicá el motivo de cierre.' });
  if (etapaActiva(emp, etapa) && !etapaActiva(emp, n.etapa)) {
    const dup = await negActivaDeContacto(emp, n.contacto_id, n.id);
    if (dup) return res.status(409).json({ error: 'duplicado', negociacionId: dup.id,
      mensaje: `${n.cliente} ya tiene una negociación abierta en ${nombreEtapa(emp, dup.etapa)}.` });
  }

  const marcadores = new Set(n.marcadores || []);
  if (etapaActiva(emp, etapa) && !etapaActiva(emp, n.etapa) && emp.flags?.marcadorFrecuente) {
    marcadores.add('frecuente');
    await q('UPDATE contactos SET frecuente=TRUE WHERE id=$1 AND empresa_id=$2', [n.contacto_id, req.empresaId]);
  }
  let agente = n.agente_id;
  if (etapa !== 'nuevo' && !agente) agente = req.user.rol === 'agente' ? req.user.id : await asignarEquitativo(emp, { sucursal: n.sucursal, linea: n.linea });

  const montoCierre = etapa === 'ganado' ? Number(monto || n.monto_cierre || 0) : 0;
  await q(
    `UPDATE negociaciones SET etapa=$2, agente_id=$3, marcadores=$4, motivo=$5,
       monto_cierre=$6, valor = CASE WHEN $2='ganado' THEN $6 ELSE valor END,
       actualizado=now(), entrada_etapa=now(), aviso_sla=FALSE WHERE id=$1 AND empresa_id=$7`,
    [n.id, etapa, agente, JSON.stringify([...marcadores]), etapa === 'cerrado' ? motivo : null,
     montoCierre, req.empresaId]);

  await historial(req.empresaId, n.id,
    `${nombreEtapa(emp, n.etapa)} → ${nombreEtapa(emp, etapa)}` +
    (etapa === 'ganado' ? ` · Monto Gs ${montoCierre.toLocaleString('es-PY')}` : '') +
    (etapa === 'cerrado' ? ` · ${motivo}` : ''), req.user.nombre);

  if (etapa === 'ganado') pulsoSala(req.empresaId, n.id, 'venta');
  if (etapa === 'ganado') await notificar(emp, 'ganado',
    { agente: req.user.nombre, cliente: n.cliente, monto: `Gs ${montoCierre.toLocaleString('es-PY')}` }, [], n.id);
  await auditar(req.empresaId, req.user.nombre, 'Etapa', `${n.etapa}→${etapa}`, req.ip);
  emitir(req.empresaId, 'neg:patch', { id: n.id });
  res.json({ ok: true });
});

r.patch('/:id', requiere(), async (req, res) => {
  const { titulo, valor, origen } = req.body || {};
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const v = Number(valor || 0);
  if (n.etapa === 'ganado' && req.empresa.flags?.montoObligatorio && v <= 0)
    return res.status(422).json({ error: 'monto_requerido', mensaje: 'El monto de cierre debe ser mayor a cero.' });
  await q(
    `UPDATE negociaciones SET titulo=$2, origen=COALESCE($3,origen), valor=$4,
       monto_cierre = CASE WHEN etapa='ganado' THEN $4 ELSE monto_cierre END,
       actualizado=now() WHERE id=$1 AND empresa_id=$5`, [n.id, titulo ?? n.titulo, origen, v, req.empresaId]);
  await historial(req.empresaId, n.id, 'Datos actualizados', req.user.nombre);
  emitir(req.empresaId, 'neg:patch', { id: n.id });
  res.json({ ok: true });
});

r.post('/:id/transferir', requiere(), async (req, res) => {
  const { destinoId, nota, departamento } = req.body || {};
  const emp = req.empresa;
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  let dest;
  if (destinoId) {
    ({ rows: [dest] } = await q('SELECT * FROM usuarios WHERE id=$1 AND empresa_id=$2 AND activo', [destinoId, req.empresaId]));
  } else if (departamento?.sucursal) {
    // A un departamento: el agente de esa sucursal (y línea, si se eligió) disponible y con menos negociaciones abiertas.
    const params = [req.empresaId, String(departamento.sucursal), etapasActivas(emp), n.agente_id || null];
    let cond = "u.empresa_id=$1 AND u.rol='agente' AND u.activo AND NOT u.oculto AND u.ausencia IS NULL AND lower(u.sucursal)=lower($2) AND u.id IS DISTINCT FROM $4";
    if (departamento.linea) { params.push(String(departamento.linea)); cond += ` AND lower(u.linea)=lower($${params.length})`; }
    ({ rows: [dest] } = await q(
      `SELECT u.*, COUNT(x.id) FILTER (WHERE x.etapa = ANY($3))::int AS carga FROM usuarios u
         LEFT JOIN negociaciones x ON x.empresa_id=u.empresa_id AND x.agente_id=u.id
        WHERE ${cond} GROUP BY u.id
        ORDER BY (u.disponibilidad = 'disponible') DESC, carga ASC, u.nombre LIMIT 1`, params));
    if (!dest) return res.status(404).json({ error: 'No hay otro agente activo en ese departamento.' });
  }
  if (!dest) return res.status(404).json({ error: 'usuario destino inválido' });
  // Transferir a alguien ausente: la recibe su reemplazo y la negociación vuelve al titular cuando regrese.
  let titularAusente = null;
  const cubre = await reemplazoDe(req.empresaId, dest.id);
  if (cubre) {
    titularAusente = cubre.titular;
    ({ rows: [dest] } = await q('SELECT * FROM usuarios WHERE id=$1 AND empresa_id=$2', [cubre.reemplazo.id, req.empresaId]));
  }
  if (dest.id === n.agente_id) return res.status(409).json({ error: `La negociación ya está asignada a ${dest.nombre}.` });

  const { rows: ant } = await q('SELECT nombre FROM usuarios WHERE id=$1', [n.agente_id]);
  const marcadores = new Set(n.marcadores || []);
  if (emp.flags?.marcadorTransferido) marcadores.add('transferido');
  await q(`INSERT INTO transferencias (empresa_id,negociacion_id,de_nombre,a_nombre,por,nota)
           VALUES ($1,$2,$3,$4,$5,$6)`,
    [req.empresaId, n.id, ant[0]?.nombre || null, dest.nombre, req.user.nombre, nota || '']);
  // Una negociación abierta transferida vuelve a «Nuevo contacto» para que quien la recibe la atienda primero.
  const aNuevo = !esEtapaTerminal(n.etapa);
  await q(`UPDATE negociaciones SET agente_id=$3, sucursal=$4, linea=$5, marcadores=$6, actualizado=now(),
            etapa=CASE WHEN $7 THEN 'nuevo' ELSE etapa END,
            entrada_etapa=CASE WHEN $7 THEN now() ELSE entrada_etapa END,
            aviso_sla=CASE WHEN $7 THEN FALSE ELSE aviso_sla END,
            ausencia_titular_id=$8
            WHERE id=$1 AND empresa_id=$2`,
    [n.id, req.empresaId, dest.id, dest.sucursal, dest.linea, JSON.stringify([...marcadores]), aNuevo, titularAusente?.id || null]);
  await q('UPDATE contactos SET responsable_id=$3 WHERE id=$1 AND empresa_id=$2',
    [n.contacto_id, req.empresaId, titularAusente?.id || dest.id]);
  await historial(req.empresaId, n.id,
    `⇄ Transferida de ${ant[0]?.nombre || 'sin asignar'} a ${dest.nombre}${titularAusente ? ` (cubre a ${titularAusente.nombre}, que está ausente)` : ''}${aNuevo && n.etapa !== 'nuevo' ? ' · vuelve a Nuevo contacto' : ''}${nota ? ' · ' + nota : ''}`, req.user.nombre);
  await notificar(emp, 'transfer', { origenUsr: req.user.nombre, cliente: n.cliente }, [dest.id], n.id);
  await auditar(req.empresaId, req.user.nombre, 'Transferencia', `→ ${dest.nombre}`, req.ip);
  emitir(req.empresaId, 'neg:patch', { id: n.id });
  res.json({ ok: true, destino: dest.nombre });
});

r.patch('/:id/bot', requiere(), async (req, res) => {
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const activo = !!req.body?.activo;
  if(activo && (!req.empresa.flags?.bot || !req.empresa.bot?.activo))
    return res.status(409).json({error:'Las respuestas automáticas están pausadas en IMPAR. Solo el administrador puede reactivarlas desde Administración → Bot.'});
  if(activo && req.empresa.codigo==='impar') {
    const {rows}=await q(`SELECT 1 FROM contactos c WHERE c.id=$1 AND c.empresa_id=$2 AND c.responsable_id IS NULL
      AND NOT EXISTS(SELECT 1 FROM mensajes m WHERE m.negociacion_id=$3 AND m.empresa_id=$2 AND m.dir='out' AND m.bot=FALSE AND NOT m.carga_historica)`,
      [n.contacto_id,req.empresaId,n.id]);
    if(!rows.length || n.agente_id || n.bot_recepcion?.elegible!==true || n.bot_recepcion?.version!==2 || n.bot_recepcion?.fase==='finalizado')
      return res.status(409).json({error:'La recepción solo atiende clientes nuevos sin responsable y sin atención manual.'});
  }
  await q('UPDATE negociaciones SET bot_activo=$2 WHERE id=$1 AND empresa_id=$3', [n.id, activo, req.empresaId]);
  await historial(req.empresaId, req.params.id, `Bot ${activo ? 'reactivado' : 'desactivado'} manualmente`, req.user.nombre);
  emitir(req.empresaId, 'neg:patch', { id: req.params.id });
  res.json({ ok: true });
});

/** Ver y elegir el número de WhatsApp para ESTA negociación, sin crear clientes. */
r.get('/:id/telefonos', requiere(), async(req,res)=>{
  try{
    const n=await obtenerNegociacionVisible(req,req.params.id);
    if(!n)return res.status(404).json({error:'Negociación no encontrada.'});
    const telefonos=await telefonosContacto({query:q},req.empresaId,n.contacto_id);
    const {rows:ex}=await q('SELECT externos FROM contactos WHERE id=$1 AND empresa_id=$2',[n.contacto_id,req.empresaId]);
    const usuarioWA=!telefonos.length && [ex[0]?.externos?.whatsapp_bsuid,ex[0]?.externos?.whatsapp].some(esBSUID);
    res.set('Cache-Control','no-store').json({
      telefonos,destino:n.telefono_destino||n.tel||'',usuarioWA
    });
  }catch(e){console.error('[negociaciones] teléfonos:',e.message);
    res.status(500).json({error:'No se pudo consultar los teléfonos del cliente.'});}
});
r.patch('/:id/telefono-destino', requiere(), async(req,res)=>{
  try{
    const n=await obtenerNegociacionVisible(req,req.params.id);
    if(!n)return res.status(404).json({error:'Negociación no encontrada.'});
    if(!etapaActiva(req.empresa,n.etapa))return res.status(409).json({error:'Esta negociación está cerrada.'});
    const {numero,clave}=normalizarNumero(req.body?.telefono);
    const telefonos=await telefonosContacto({query:q},req.empresaId,n.contacto_id);
    if(!telefonos.some(t=>t.tel_norm===clave))
      return res.status(409).json({error:'Ese número no está registrado en la ficha del cliente.'});
    await q('UPDATE negociaciones SET telefono_destino=$3 WHERE id=$1 AND empresa_id=$2',
      [n.id,req.empresaId,numero]);
    await auditar(req.empresaId,req.user.nombre,'Número destino','Cambio de teléfono seleccionado para negociación',req.ip);
    res.json({ok:true,destino:numero});
  }catch(e){if(!e.status)console.error('[negociaciones] cambiar teléfono:',e.message);
    res.status(e.status||500).json({error:e.status?e.message:'No se pudo cambiar el número de destino.'});}
});

/** Sólo administración puede activar el direccionamiento LID para un cliente. */
/** Repara el cifrado con el cliente en la línea WhatsApp normal: «Esperando mensaje» o
 * «WhatsApp no permitió leer». Cualquier persona con acceso a la negociación; una vez cada 5 min. */
const ultimaReparacion = new Map();
r.post('/:id/reparar-whatsapp', requiere(), async (req, res) => {
  try {
    const n = await obtenerNegociacionVisible(req, req.params.id);
    if (!n) return res.status(404).json({ error: 'Negociación no encontrada' });
    const { rows: canales } = await q("SELECT * FROM canales WHERE id=$1 AND empresa_id=$2 AND activo", [n.canal_id, req.empresaId]);
    const canal = canales[0];
    if (canal?.tipo !== 'whatsapp_qr') return res.status(409).json({ error: 'Esta reparación es para la línea de WhatsApp normal (QR).' });
    const antes = ultimaReparacion.get(n.id) || 0;
    if (Date.now() - antes < 5 * 60e3) return res.status(429).json({ error: 'Ya se reparó hace un momento. Esperá unos minutos antes de repetir.' });
    const { repararCifradoWA } = await import('../channels/baileys.mjs');
    const r2 = await repararCifradoWA(canal, n.telefono_destino || n.tel);
    ultimaReparacion.set(n.id, Date.now());
    if (ultimaReparacion.size > 2000) ultimaReparacion.delete(ultimaReparacion.keys().next().value);
    const { reenviarPendientesCliente } = await import('../rescate-no-descifrados-impar.mjs');
    const reenviados = await reenviarPendientesCliente(req.empresaId, canal.id, n.id).catch(() => 0);
    await historial(req.empresaId, n.id, 'Conexión cifrada con el cliente reparada' + (reenviados ? ` · ${reenviados} ${reenviados === 1 ? 'mensaje reenviado' : 'mensajes reenviados'}` : ''), req.user.nombre);
    auditar(req.empresaId, req.user.usuario, 'whatsapp:reparar-cifrado', `Negociación ${n.id}`, req.ip).catch(() => {});
    emitir(req.empresaId, 'neg:patch', { id: n.id });
    res.json({ ok: true, sesiones: r2.sesiones, reenviados });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    console.warn('[wa:cifrado] Reparación manual:', e.name);
    res.status(500).json({ error: 'No se pudo reparar la conexión con el cliente.' });
  }
});
r.get('/:id/ruta-whatsapp', requiere('admin'), async(req,res)=>{
  try{
    const n=await obtenerNegociacionVisible(req,req.params.id);
    if(!n)return res.status(404).json({error:'Negociación no encontrada'});
    const {rows:canales}=await q(
      "SELECT tipo FROM canales WHERE id=$1 AND empresa_id=$2 AND activo",
      [n.canal_id,req.empresaId]);
    if(canales[0]?.tipo!=='whatsapp_qr')
      return res.json({disponible:false,alternativa:false,activa:false});
    res.set('Cache-Control','no-store').json(
      await estadoRutaWA(req.empresaId,n.canal_id,n.telefono_destino||n.tel));
  }catch(e){res.status(500).json({error:'No se pudo consultar la ruta de WhatsApp'});}
});
r.patch('/:id/ruta-whatsapp', requiere('admin'), async(req,res)=>{
  try{
    // ruta: 'auto' (recomendada) | 'pn' | 'lid'. Se acepta también el booleano anterior.
    const ruta=typeof req.body?.ruta==='string'?req.body.ruta
      :typeof req.body?.preferirLid==='boolean'?(req.body.preferirLid?'lid':'auto'):null;
    if(!['auto','pn','lid'].includes(ruta))
      return res.status(422).json({error:'Elegí ruta automática, por número o por LID'});
    const n=await obtenerNegociacionVisible(req,req.params.id);
    if(!n)return res.status(404).json({error:'Negociación no encontrada'});
    const {rows:canales}=await q(
      "SELECT tipo FROM canales WHERE id=$1 AND empresa_id=$2 AND activo",
      [n.canal_id,req.empresaId]);
    if(canales[0]?.tipo!=='whatsapp_qr')
      return res.status(409).json({error:'La negociación no utiliza WhatsApp QR activo'});
    const numero=n.telefono_destino||n.tel;
    const actual=await estadoRutaWA(req.empresaId,n.canal_id,numero);
    if(!actual.alternativa)
      return res.status(409).json({error:'WhatsApp todavía no confirmó una identidad alternativa para este número'});
    const ok=await elegirRutaWA(req.empresaId,n.canal_id,numero,ruta);
    if(!ok)return res.status(409).json({error:'Ruta no disponible'});
    await auditar(req.empresaId,req.user.nombre,'Ruta WhatsApp',
      {auto:'Ruta automática',pn:'Ruta fija por número',lid:'Ruta fija por LID verificado'}[ruta],req.ip);
    res.json(await estadoRutaWA(req.empresaId,n.canal_id,numero));
  }catch(e){console.warn('[wa:ruta] Configuración:',e.message);
    res.status(500).json({error:'No se pudo actualizar el direccionamiento WhatsApp'});}
});

/* ---------- MENSAJES ---------- */
r.post('/:id/mensajes', requiere(), async (req, res) => {
  const emp = req.empresa;
  const texto = String(req.body?.texto || '').trim();
  const archivoId = req.body?.archivoId || null;
  if (!texto && !archivoId) return res.status(422).json({ error: 'Escribí un mensaje o adjuntá un archivo.' });

  let adjunto = null;
  if (archivoId) {
    adjunto = await obtenerArchivo(archivoId, req.empresaId);
    if (!adjunto) return res.status(404).json({ error: 'El archivo adjunto no existe.' });
  }
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  // Validar la cita antes de cualquier cambio de etapa o bot.
  let cita = null;
  try { cita = await citaParaEnvio(q, req.empresaId, n.contacto_id, req.body?.citaId); }
  catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : 'No se pudo preparar la cita.' }); }

  try { await aplicarRutaDeEnvio(req, n); }
  catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  { const d = await destinoSalida(req, n); if (d.canal && !d.destino) return res.status(422).json({ error: SIN_DESTINO }); }
  if (emp.flags?.botAutoOff && n.bot_activo) {
    await q('UPDATE negociaciones SET bot_activo=FALSE WHERE id=$1 AND empresa_id=$2', [n.id, req.empresaId]);
    await historial(req.empresaId, n.id, '🤖 Bot desactivado automáticamente: respondió un agente', 'Sistema');
  }
  if (n.etapa === 'nuevo' || n.etapa === 'espera') {
    await q(`UPDATE negociaciones SET etapa='contactado', entrada_etapa=now(), aviso_sla=FALSE,
               agente_id=COALESCE(agente_id,$2) WHERE id=$1 AND empresa_id=$3`, [n.id, req.user.id, req.empresaId]);
    await historial(req.empresaId, n.id, `${nombreEtapa(emp, n.etapa)} → Contactado (respuesta del agente)`, req.user.nombre);
  }
  const mensaje = await encolarSalida(req, n, texto, adjunto, cita);
  const clienteId = typeof req.body?.clienteId === 'string' && req.body.clienteId.length <= 80
    && /^local-\d+-\d+$/.test(req.body.clienteId) ? req.body.clienteId : null;
  emitir(req.empresaId, 'neg:patch', { id: n.id, mensajeId: mensaje.id, clienteId });
  pulsoSala(req.empresaId, n.id, 'respuesta');
  res.json({ ok: true, mensaje });
});

/** Cliente de Messenger/Instagram que pasó su número: la misma negociación sigue por WhatsApp. */
r.post('/:id/pasar-whatsapp', requiere(), async (req, res) => {
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const mensaje = String(req.body?.mensaje || '').trim().slice(0, 4000);
  let r2;
  try {
    r2 = await pasarAWhatsApp(req.empresa, { negociacionId: n.id, numero: req.body?.numero,
      por: req.user.nombre, sucursal: req.user.sucursal || '' });
  } catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : 'No se pudo pasar la conversación a WhatsApp.' }); }
  let enviado = false, aviso = '';
  if (mensaje) {
    const n2 = await obtenerNegociacionVisible(req, r2.negociacionId);
    if (!n2) aviso = 'Ese número ya tenía una negociación con otro responsable: la conversación quedó unificada allí y no se envió el saludo.';
    else {
      try {
        if (n2.etapa === 'nuevo' || n2.etapa === 'espera') {
          await q(`UPDATE negociaciones SET etapa='contactado', entrada_etapa=now(), aviso_sla=FALSE,
                     agente_id=COALESCE(agente_id,$2) WHERE id=$1 AND empresa_id=$3`, [n2.id, req.user.id, req.empresaId]);
          await historial(req.empresaId, n2.id, `${nombreEtapa(req.empresa, n2.etapa)} → Contactado (primer mensaje por WhatsApp)`, req.user.nombre);
        }
        await encolarSalida(req, n2, mensaje, null);
        enviado = true;
      } catch (e) { aviso = e.status ? e.message : 'La conversación pasó a WhatsApp, pero el saludo no se pudo enviar.'; }
    }
  }
  emitir(req.empresaId, 'neg:patch', { id: r2.negociacionId });
  res.json({ ok: true, ...r2, enviado, aviso });
});

/** Presencia del equipo: «estoy en esta conversación» / «estoy escribiendo». Solo en memoria. */
r.post('/:id/viendo', requiere(), async (req, res) => {
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const destinatarios = (await colaboradores(req, n)).map(u => u.id);
  const quienes = marcarPresencia(req.empresaId, n.id, req.user,
    { redactando: req.body?.redactando === true, salir: req.body?.salir === true }, destinatarios);
  res.json({ quienes });
});

/** Conversación abierta: escuchar si el cliente está escribiendo (WhatsApp QR). Sin datos guardados. */
r.post('/:id/presencia', requiere(), async (req, res) => {
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const { rows } = await q("SELECT * FROM canales WHERE id=$1 AND empresa_id=$2 AND activo AND tipo='whatsapp_qr'", [n.canal_id, req.empresaId]);
  if (!rows[0]) return res.json({ ok: false });
  const destino = n.telefono_destino || n.tel;
  const ok = destino ? await import('../channels/baileys.mjs').then(b => b.suscribirPresencia(rows[0], destino, n.id)).catch(() => false) : false;
  res.json({ ok });
});

/** Reenvía un mensaje que el teléfono del cliente no pudo descifrar («Esperando mensaje»).
 * Solo mensajes salientes con aviso de WhatsApp; usa la ruta actual (ya corregida). */
r.post('/:id/mensajes/:mid/reenviar', requiere(), async (req, res) => {
  if (!/^\d+$/.test(String(req.params.mid))) return res.status(404).json({ error: 'Mensaje no encontrado.' });
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const { rows } = await q(
    `SELECT m.id,m.txt,m.archivo_id,COALESCE(MAX(we.reintentos),0)::int AS reintentos,MAX(we.reenviado_ts) AS reenviado_ts,MAX(ob.id) AS outbox_id
       FROM mensajes m JOIN negociaciones nx ON nx.id=m.negociacion_id AND nx.empresa_id=m.empresa_id
       LEFT JOIN outbox ob ON ob.mensaje_id=m.id AND ob.empresa_id=m.empresa_id
       LEFT JOIN wa_entregas_impar we ON we.outbox_id=ob.id AND we.empresa_id=m.empresa_id
      WHERE m.id=$1 AND m.empresa_id=$2 AND m.dir='out' AND nx.contacto_id=$3
      GROUP BY m.id`, [req.params.mid, req.empresaId, n.contacto_id]);
  const m = rows[0];
  if (!m) return res.status(404).json({ error: 'Mensaje no encontrado.' });
  if (!m.reintentos) return res.status(409).json({ error: 'WhatsApp no informó problemas con este mensaje.' });
  if (m.reenviado_ts) return res.status(409).json({ error: 'Este mensaje ya se reenvió.' });
  // Marcar antes de encolar: dos clics seguidos no generan dos reenvíos.
  const marca = await q(`UPDATE wa_entregas_impar SET reenviado_ts=now(),rescate='reenviado' WHERE outbox_id=$1 AND empresa_id=$2 AND reenviado_ts IS NULL`,
    [m.outbox_id, req.empresaId]);
  if (!marca.rowCount) return res.status(409).json({ error: 'Este mensaje ya se reenvió.' });
  const adjunto = m.archivo_id ? await obtenerArchivo(m.archivo_id, req.empresaId) : null;
  if (!m.txt && !adjunto) return res.status(409).json({ error: 'El mensaje original ya no está disponible para reenviar.' });
  try { await aplicarRutaDeEnvio(req, n); }
  catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  const mensaje = await encolarSalida(req, n, m.txt || '', adjunto, null);
  // Marcar como reenvío: el rescate automático nunca reenvía un reenvío.
  await q('UPDATE outbox SET reenvio_de=$1 WHERE mensaje_id=$2 AND empresa_id=$3', [m.outbox_id, mensaje.id, req.empresaId]);
  await historial(req.empresaId, n.id, 'Mensaje reenviado: el cliente no pudo verlo («Esperando mensaje»)', req.user.nombre);
  emitir(req.empresaId, 'neg:patch', { id: n.id, mensajeId: mensaje.id });
  res.json({ ok: true, mensaje });
});

r.post('/:id/regestionar', requiere(), async (req, res) => {
  const emp = req.empresa;
  const texto = String(req.body?.texto || '').trim();
  const archivoId = req.body?.archivoId || null;
  if (!texto && !archivoId) return res.status(422).json({ error: 'Escribí un mensaje o adjuntá un archivo.' });
  const adjunto = archivoId ? await obtenerArchivo(archivoId, req.empresaId) : null;

  const o = await obtenerNegociacionVisible(req, req.params.id);
  if (!o) return res.status(404).json({ error: 'no encontrada' });
  { // Anti duplicado: siempre activo
    const dup = await negActivaDeContacto(emp, o.contacto_id, o.id);
    if (dup) return res.status(409).json({
      error: 'duplicado',
      negociacionId: dup.id,
      mensaje: 'El cliente ya tiene otra negociación abierta.'
    });
  }
  // La nueva conversación hereda la línea; si es la verificada y pasaron 24 h, arranca por la línea normal.
  let rutaNueva;
  try { rutaNueva = await rutaDeEnvio({ empresaId: req.empresaId, contactoId: o.contacto_id, canalId: o.canal_id }); }
  catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  const marcadores = [];
  if (emp.flags?.marcadorRegestion) marcadores.push('regestionado');
  if (emp.flags?.marcadorFrecuente) marcadores.push('frecuente');

  const { rows: ns } = await q(
    `INSERT INTO negociaciones (empresa_id,contacto_id,titulo,etapa,origen,canal_id,agente_id,sucursal,linea,marcadores,bot_activo)
     VALUES ($1,$2,$3,'contactado',$4,$5,$6,$7,$8,$9,FALSE) RETURNING *`,
    [req.empresaId, o.contacto_id, `Re gestión · ${o.titulo || ''}`, o.origen, rutaNueva.canalId,
     req.user.rol === 'agente'
       ? req.user.id
       : ((await responsableUltimoCierre(emp, o.contacto_id))
          || await asignarEquitativo(emp, { sucursal: o.sucursal, linea: o.linea })),
     o.sucursal, o.linea, JSON.stringify(marcadores)]);
  const n = ns[0];
  await q('UPDATE contactos SET frecuente=TRUE WHERE id=$1 AND empresa_id=$2', [o.contacto_id, req.empresaId]);
  await historial(req.empresaId, n.id, `Nueva negociación por re contacto desde ${nombreEtapa(emp, o.etapa)} · bot desactivado`, req.user.nombre);
  await historial(req.empresaId, o.id, 'Cliente re contactado · se generó nueva negociación', req.user.nombre);
  if (rutaNueva.cambio) await historial(req.empresaId, n.id,
    `Pasaron más de 24 h desde el último mensaje del cliente por «${rutaNueva.cambio.de}»: la conversación sale por «${rutaNueva.cambio.a}»`, 'Sistema');
  await encolarSalida(req, n, texto, adjunto);
  emitir(req.empresaId, 'neg:nueva', { id: n.id });
  res.json({ ok: true, id: n.id });
});

/** Línea verificada fuera de las 24 h: el mensaje pasa a la línea normal principal (Meta lo rechazaría). */
async function aplicarRutaDeEnvio(req, n) {
  const ruta = await rutaDeEnvio({ empresaId: req.empresaId, contactoId: n.contacto_id, canalId: n.canal_id, sucursal: req.user?.sucursal || n.sucursal || '' });
  if (ruta.canalId === n.canal_id) return;
  // La negociación queda con su línea guardada (antes «Alta manual» quedaba sin línea).
  await q('UPDATE negociaciones SET canal_id=$3 WHERE id=$1 AND empresa_id=$2', [n.id, req.empresaId, ruta.canalId]);
  n.canal_id = ruta.canalId;
  if (!ruta.cambio) return;
  await historial(req.empresaId, n.id,
    `Pasaron más de 24 h desde el último mensaje del cliente por «${ruta.cambio.de}»: Meta no permite texto libre por la línea verificada, así que las respuestas salen por «${ruta.cambio.a}»`, 'Sistema');
}

const SIN_DESTINO = 'Este cliente no tiene un número ni un usuario de WhatsApp registrado, así que el mensaje no se puede enviar. Cargá su número en la ficha o esperá a que vuelva a escribir.';
/** Línea y destinatario reales de una respuesta (misma regla que usa el envío). */
async function destinoSalida(req, n) {
  const { rows: cs } = await q('SELECT * FROM contactos WHERE id=$1 AND empresa_id=$2', [n.contacto_id, req.empresaId]);
  const c = cs[0] || {};
  const { rows: canales } = await q(
    `SELECT * FROM canales WHERE empresa_id=$1 AND activo AND ($2::uuid IS NULL OR id=$2)
      ORDER BY (id=$2) DESC, ((config->>'principal_global')='true') DESC, creado ASC LIMIT 1`,
    [req.empresaId, n.canal_id]);
  const canal = canales[0] || null;
  const valido = v => v && v !== 'undefined' ? String(v) : '';
  const destino = canal
    ? (canal.tipo.startsWith('whatsapp') ? (valido(n.telefono_destino) || valido(c.tel) || valido(c.externos?.whatsapp) || valido(c.externos?.whatsapp_bsuid))
      : (c.externos?.[canal.tipo === 'messenger' ? 'messenger' : 'instagram'] || ''))
    : '';
  return { canal, c, destino };
}

async function encolarSalida(req, n, texto, adjunto, cita = null) {
  // Punto único de salida: ningún envío del agente evita la regla de 24 h ni sale sin línea asignada.
  await aplicarRutaDeEnvio(req, n);
  const { canal, destino } = await destinoSalida(req, n);
  // Con línea asignada pero sin a quién enviar: antes quedaba como enviado sin salir nunca.
  if (canal && !destino) throw Object.assign(new Error(SIN_DESTINO), { status: 422 });
  const estado = canal && destino ? 'pendiente' : 'ok';

  const { rows: mensajes } = await q(
    `INSERT INTO mensajes (empresa_id,negociacion_id,dir,txt,autor_id,estado,archivo_id,media_url,media_tipo,media_nombre,media_bytes,cita)
     VALUES ($1,$2,'out',$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [req.empresaId, n.id, texto, req.user.id, estado, adjunto?.id || null, adjunto?.url || null,
     adjunto?.tipo || null, adjunto?.nombre || null, adjunto?.bytes || null, cita ? JSON.stringify(cita) : null]);
  await q('UPDATE negociaciones SET actualizado=now() WHERE id=$1 AND empresa_id=$2', [n.id, req.empresaId]);
  await historial(req.empresaId, n.id, adjunto ? `Adjunto enviado: ${adjunto.nombre}` : 'Mensaje enviado', req.user.nombre);

  if (canal && destino) {
    await q(
      `INSERT INTO outbox (empresa_id,canal_id,negociacion_id,destino,txt,archivo_id,media_url,media_tipo,media_nombre,mensaje_id,cita)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [req.empresaId, canal.id, n.id, destino, texto, adjunto?.id || null,
       adjunto?.url || null, adjunto?.tipo || null, adjunto?.nombre || null, mensajes[0].id,
       cita?.ext ? JSON.stringify(cita) : null]);

    // Intentar el envío inmediatamente. El worker periódico conserva la garantía de reintento.
    import('../worker.mjs')
      .then(({ drenarOutbox }) => drenarOutbox())
      .catch(e => console.error('[outbox inmediato]', e.message));
  }
  return mensajes[0];
}

/* ---------- UBICACIONES ---------- */
r.get('/:id/ubicaciones', requiere(), async (req, res) => {
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const { rows } = await q(
    'SELECT * FROM ubicaciones WHERE negociacion_id=$1 AND empresa_id=$2 ORDER BY ts DESC',
    [n.id, req.empresaId]);
  res.json(rows.map(u => ({ ...u, mapa: ubi.linkMapa(u.lat, u.lon, u.direccion || u.texto) })));
});

r.post('/:id/ubicaciones/confirmar', requiere(), async (req, res) => {
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const { ubicacionId } = req.body || {};
  const { rows } = await q(
    'SELECT * FROM ubicaciones WHERE id=$1 AND empresa_id=$2 AND negociacion_id=$3',
    [ubicacionId, req.empresaId, n.id]);
  const u = rows[0];
  if (!u) return res.status(404).json({ error: 'no encontrada' });
  await q('UPDATE ubicaciones SET confirmada=TRUE WHERE id=$1 AND empresa_id=$2', [u.id, req.empresaId]);
  await q(`UPDATE contactos SET direccion=COALESCE(NULLIF($3,''),direccion), lat=COALESCE($4,lat), lon=COALESCE($5,lon)
            WHERE id=$1 AND empresa_id=$2`,
    [u.contacto_id, req.empresaId, u.direccion || u.texto, u.lat, u.lon]);
  await historial(req.empresaId, req.params.id, `📍 Dirección confirmada: ${u.direccion || u.texto}`, req.user.nombre);
  res.json({ ok: true });
});

/** Analiza un texto a pedido (botón "detectar dirección" del agente). */
r.post('/:id/detectar-ubicacion', requiere(), async (req, res) => {
  const texto = String(req.body?.texto || '');
  const det = ubi.detectar(texto);
  if (!det) return res.json({ encontrada: false });
  const n = await obtenerNegociacionVisible(req, req.params.id);
  if (!n) return res.status(404).json({ error: 'no encontrada' });
  const u = await ubi.registrar(req.empresa, { contactoId: n.contacto_id, negociacionId: n.id, det });
  res.json({ encontrada: true, ubicacion: { ...u, mapa: ubi.linkMapa(u.lat, u.lon, u.direccion || u.texto) } });
});

/* ---------- CARGA MANUAL ---------- */
r.post('/manual', requiere('admin'), async (req, res) => {
  const emp = req.empresa;
  if (!emp.flags?.cargaManual) return res.status(403).json({ error: 'función desactivada' });
  const b = req.body || {};
  if (!b.nombre || !b.tel || !b.mensaje)
    return res.status(422).json({ error: 'Nombre, teléfono y mensaje del cliente son obligatorios.' });
  const etapa = b.etapa || 'contactado';
  if (etapaActiva(emp, etapa)) {
    const dup = await negActivaPorTel(emp, b.tel);
    if (dup) return res.status(409).json({ error: 'duplicado', negociacionId: dup.id,
      mensaje: `Ese cliente ya tiene una negociación abierta en ${nombreEtapa(emp, dup.etapa)}.` });
  }
  let c = await buscarContacto(emp, { tel: b.tel });
  const reingreso = !!c;
  const agente = b.agenteId
    || (c ? await responsableUltimoCierre(emp, c.id) : null)
    || await asignarEquitativo(emp, { sucursal: b.sucursal, linea: b.linea });
  const cuando = b.fecha ? new Date(b.fecha) : new Date();
  if (!c) {
    c = await crearContacto(emp, { nombre: b.nombre, tel: b.tel, email: b.email, doc: b.doc,
      ciudad: b.ciudad, sucursal: b.sucursal, linea: b.linea, responsable_id: agente,
      externos: { whatsapp: String(b.tel).replace(/\D/g, '') } });
  }
  const marcadores = ['manual'];
  if (reingreso && emp.flags?.marcadorFrecuente) {
    marcadores.push('frecuente');
    await q('UPDATE contactos SET frecuente=TRUE WHERE id=$1 AND empresa_id=$2', [c.id, req.empresaId]);
  }
  const { rows } = await q(
    `INSERT INTO negociaciones (empresa_id,contacto_id,titulo,etapa,origen,canal_id,agente_id,sucursal,linea,valor,marcadores,bot_activo,creado,entrada_etapa)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) RETURNING *`,
    [req.empresaId, c.id, `Carga manual · ${b.motivoCarga || 'Otro'}`, etapa, b.origen || 'otro',
     b.canalId || null, agente, b.sucursal || c.sucursal, b.linea || c.linea, Number(b.valor || 0),
     JSON.stringify(marcadores), !b.respuesta, cuando]);
  const n = rows[0];

  const adj = b.archivoId ? await obtenerArchivo(b.archivoId, req.empresaId) : null;
  await q(`INSERT INTO mensajes (empresa_id,negociacion_id,dir,txt,ts,archivo_id,media_url,media_tipo,media_nombre)
           VALUES ($1,$2,'in',$3,$4,$5,$6,$7,$8)`,
    [req.empresaId, n.id, b.mensaje, cuando, adj?.id || null, adj?.url || null, adj?.tipo || null, adj?.nombre || null]);
  if (b.respuesta) {
    await q(`INSERT INTO mensajes (empresa_id,negociacion_id,dir,txt,autor_id,ts) VALUES ($1,$2,'out',$3,$4,$5)`,
      [req.empresaId, n.id, b.respuesta, req.user.id, new Date(cuando.getTime() + 60000)]);
  }
  if (emp.flags?.detectarUbicacion) {
    const det = ubi.detectar(b.mensaje);
    if (det) await ubi.registrar(emp, { contactoId: c.id, negociacionId: n.id, det });
  }
  await historial(req.empresaId, n.id,
    `Cargada manualmente por el administrador · Motivo: ${b.motivoCarga || 'Otro'} · Contacto real: ${cuando.toLocaleString('es-PY')}`,
    req.user.nombre);
  await notificar(emp, 'manual', { cliente: c.nombre }, [agente], n.id);
  await auditar(req.empresaId, req.user.nombre, 'Carga manual', `${b.nombre} · ${b.motivoCarga || ''}`, req.ip);
  emitir(req.empresaId, 'neg:nueva', { id: n.id });
  res.json({ ok: true, id: n.id });
});

/* ---------- ELIMINACIÓN ---------- */
r.post('/eliminar', requiere('admin'), async (req, res) => {
  if (!req.empresa.flags?.eliminarNegociaciones) return res.status(403).json({ error: 'función desactivada' });
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const motivo = req.body?.motivo || 'sin motivo';
  if (!ids.length) return res.status(422).json({ error: 'sin ids' });
  const { rows } = await q(
    `SELECT n.id, c.nombre, n.etapa FROM negociaciones n JOIN contactos c ON c.id=n.contacto_id
      WHERE n.id = ANY($1::uuid[]) AND n.empresa_id=$2`, [ids, req.empresaId]);
  for (const x of rows) {
    await auditar(req.empresaId, req.user.nombre, 'Eliminación de negociación',
      `${x.nombre} · ${nombreEtapa(req.empresa, x.etapa)} · ${motivo}`, req.ip);
  }
  const { rowCount } = await q('DELETE FROM negociaciones WHERE id = ANY($1::uuid[]) AND empresa_id=$2', [ids, req.empresaId]);
  emitir(req.empresaId, 'neg:borradas', { ids });
  res.json({ ok: true, eliminadas: rowCount });
});

r.post('/eliminar-masivo', requiere('admin'), async (req, res) => {
  if (!req.empresa.flags?.eliminarNegociaciones) return res.status(403).json({ error: 'función desactivada' });
  const { etapa, origen, agenteId, desde, hasta, marcador, soloPrevia } = req.body || {};
  const cond = ['n.empresa_id = $1'], params = [req.empresaId];
  const add = (sql, val) => { params.push(val); cond.push(sql.replace('?', `$${params.length}`)); };
  if (etapa) add('n.etapa = ?', etapa);
  if (origen) add('n.origen = ?', origen);
  if (agenteId) add('n.agente_id = ?', agenteId);
  if (desde) add('n.creado >= ?', desde);
  if (hasta) add('n.creado <= ?', hasta);
  if (marcador) add('n.marcadores @> ?', JSON.stringify([marcador]));
  const { rows } = await q(
    `SELECT n.id, c.nombre, n.etapa, n.creado FROM negociaciones n JOIN contactos c ON c.id=n.contacto_id
      WHERE ${cond.join(' AND ')} ORDER BY n.creado DESC`, params);
  if (soloPrevia) return res.json({ total: rows.length, muestra: rows.slice(0, 50) });
  if (!rows.length) return res.json({ ok: true, eliminadas: 0 });
  await auditar(req.empresaId, req.user.nombre, 'Eliminación masiva', `${rows.length} negociaciones por filtro`, req.ip);
  await q('DELETE FROM negociaciones WHERE id = ANY($1::uuid[]) AND empresa_id=$2', [rows.map(x => x.id), req.empresaId]);
  emitir(req.empresaId, 'neg:borradas', { ids: rows.map(x => x.id) });
  res.json({ ok: true, eliminadas: rows.length });
});

export default r;
