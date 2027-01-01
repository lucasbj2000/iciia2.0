import { Router } from 'express';
import { q, tx, crearEmpresa, FLAGS_DEF, NOTI_DEF, REGLAS_DEF, flagsDefault } from '../db.mjs';
import { requiere, hash, alcanceSQL } from '../auth.mjs';
import { auditar } from '../core.mjs';
import { iniciarAusencia, terminarAusencia } from '../ausencias-impar.mjs';
import { problemaClave, claveAlAzar } from '../seguridad-impar.mjs';
import { listarCambios } from '../colaboracion.mjs';
import { emitir } from '../realtime.mjs';
import { reprocesarCuarentena } from '../worker.mjs';
import { obtener as obtenerArchivo } from '../archivos.mjs';
import { listarPersonales, agregarPersonal, editarPersonal, borrarPersonal, elementoRapida, MAX_PERSONALES } from '../rapidas-personales-impar.mjs';

const r = Router();

/* ================= EMPRESAS ================= */
r.get('/empresas', requiere('admin'), (req, res) => res.json([req.empresa]));
r.post('/empresas', requiere('admin'), (_req, res) => res.status(403).json({ error: 'Este CRM es exclusivo de IMPAR.' }));
r.patch('/empresas/:id/activa', requiere('admin'), (_req, res) => res.status(403).json({ error: 'IMPAR es la única empresa del sistema.' }));
r.patch('/empresa', requiere('admin'), async (req, res) => {
  const b = req.body || {};
  await q(`UPDATE empresas SET ciudad=COALESCE($2,ciudad),modulos=COALESCE($3,modulos),lineas=COALESCE($4,lineas) WHERE id=$1`,
    [req.empresaId, b.ciudad, b.modulos ? JSON.stringify(b.modulos) : null, b.lineas ? JSON.stringify(b.lineas) : null]);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true });
});

/* ================= CONFIGURACIÓN ================= */
r.get('/definiciones', requiere('admin'), (req, res) => res.json({ flags: FLAGS_DEF, notis: NOTI_DEF }));

r.patch('/flags', requiere('admin'), async (req, res) => {
  const flags = { ...flagsDefault(), ...(req.empresa.flags || {}), ...(req.body?.flags || {}) };
  await q('UPDATE empresas SET flags=$2 WHERE id=$1', [req.empresaId, JSON.stringify(flags)]);
  await auditar(req.empresaId, req.user.nombre, 'Flags', Object.keys(req.body?.flags || {}).join(','), req.ip);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true, flags });
});

r.patch('/notis', requiere('admin'), async (req, res) => {
  await q('UPDATE empresas SET notis=$2 WHERE id=$1', [req.empresaId, JSON.stringify(req.body?.notis || NOTI_DEF)]);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true });
});

r.patch('/reglas', requiere('admin'), async (req, res) => {
  const reglas = { ...REGLAS_DEF, ...(req.empresa.reglas || {}), ...(req.body?.reglas || {}) };
  await q('UPDATE empresas SET reglas=$2 WHERE id=$1', [req.empresaId, JSON.stringify(reglas)]);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true, reglas });
});

/* ---------- BOTONES PERSONALIZADOS ---------- */
r.put('/botones', requiere('admin'), async (req, res) => {
  const botones = Array.isArray(req.body?.botones) ? req.body.botones.slice(0, 12) : [];
  for (const b of botones) {
    if (!b.texto) return res.status(422).json({ error: 'Cada botón necesita un texto.' });
    if (b.accion === 'mensaje' && !b.valor) return res.status(422).json({ error: `El botón «${b.texto}» necesita un mensaje.` });
  }
  const reglas = { ...(req.empresa.reglas || {}), botones };
  await q('UPDATE empresas SET reglas=$2 WHERE id=$1', [req.empresaId, JSON.stringify(reglas)]);
  await auditar(req.empresaId, req.user.nombre, 'Botones', `${botones.length} configurados`, req.ip);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true, botones });
});

r.patch('/etapas', requiere('admin'), async (req, res) => {
  const terminales = new Set(['ganado', 'cerrado']);
  const etapas = (Array.isArray(req.body?.etapas) ? req.body.etapas : []).map(e =>
    terminales.has(e.id)
      ? { ...e, sistema: true, activa: false }
      : e
  );
  await q('UPDATE empresas SET etapas=$2 WHERE id=$1', [req.empresaId, JSON.stringify(etapas)]);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true, etapas });
});

r.patch('/motivos', requiere('admin'), async (req, res) => {
  await q('UPDATE empresas SET motivos=$2 WHERE id=$1', [req.empresaId, JSON.stringify(req.body?.motivos || [])]);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true });
});

// El estado global se cambia solo aquí para evitar reactivaciones accidentales.
r.patch('/bot/pausa', requiere('admin'), async (req, res, next) => {
  try {
    if (typeof req.body?.pausado !== 'boolean') return res.status(422).json({error:'Indicá si la automatización estará pausada.'});
    const pausado=req.body.pausado;
    const resultado=await tx(async db=>{
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['impar-automatizacion:'+req.empresaId]);
      const {rows}=await db.query("SELECT id,flags,bot FROM empresas WHERE id=$1 AND codigo='impar' FOR UPDATE",[req.empresaId]);
      if(!rows.length)throw new Error('El control solo está disponible en IMPAR.');
      const empresa=rows[0];
      const flags={...empresa.flags,bot:!pausado};
      const bot={...empresa.bot,activo:!pausado};
      await db.query('UPDATE empresas SET flags=$2,bot=$3 WHERE id=$1',[req.empresaId,JSON.stringify(flags),JSON.stringify(bot)]);
      let cancelados=0,conversacionesSilenciadas=0;
      if(pausado){
        const q1=await db.query('UPDATE negociaciones SET bot_activo=FALSE WHERE empresa_id=$1 AND bot_activo=TRUE',[req.empresaId]);
        conversacionesSilenciadas=q1.rowCount;
        const q2=await db.query("UPDATE outbox SET estado='cancelado',error='Mensajes automáticos pausados por IMPAR' WHERE empresa_id=$1 AND automatico=TRUE AND estado IN ('pendiente','error')",[req.empresaId]);
        cancelados=q2.rowCount;
        await db.query("UPDATE mensajes SET estado='cancelado' WHERE empresa_id=$1 AND bot=TRUE AND dir='out' AND estado IN ('pendiente','error')",[req.empresaId]);
      }
      return {flags,bot,cancelados,conversacionesSilenciadas};
    });
    auditar(req.empresaId,req.user.nombre,'Automatización IMPAR',pausado?'Respuestas automáticas pausadas':'Bot activado para contactos nuevos',req.ip).catch(()=>{});
    emitir(req.empresaId,'config',{});
    res.json({ok:true,pausado,...resultado});
  } catch(e){next(e);}
});
r.patch('/bot', requiere('admin'), async (req, res) => {
  const bot = { ...(req.empresa.bot || {}), ...(req.body?.bot || {}) };
  // Guardar instrucciones nunca reactiva el bot. Usar /bot/pausa expresamente.
  bot.activo = req.empresa.bot?.activo === true;
  await q('UPDATE empresas SET bot=$2 WHERE id=$1', [req.empresaId, JSON.stringify(bot)]);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true, bot });
});

r.post('/bot/reactivar', requiere('admin'), async (req, res) => {
  if (!req.empresa.flags?.bot || !req.empresa.bot?.activo)
    return res.status(409).json({error:'La automatización está pausada para IMPAR. Reactivala primero desde Administración → Bot.'});
  const activas = (req.empresa.etapas || []).filter(e => e.activa).map(e => e.id);
  const { rowCount } = await q(
    `UPDATE negociaciones n SET bot_activo=TRUE WHERE empresa_id=$1 AND etapa = ANY($2) AND bot_activo=FALSE
      AND bot_recepcion->>'elegible'='true' AND bot_recepcion->>'version'='2'
      AND COALESCE(bot_recepcion->>'fase','')<>'finalizado' AND agente_id IS NULL
      AND EXISTS(SELECT 1 FROM contactos c WHERE c.id=n.contacto_id AND c.empresa_id=n.empresa_id AND c.responsable_id IS NULL)
      AND NOT EXISTS(SELECT 1 FROM mensajes m WHERE m.negociacion_id=n.id AND m.empresa_id=n.empresa_id AND m.dir='out' AND m.bot=FALSE)`,
    [req.empresaId, activas]);
  emitir(req.empresaId, 'neg:recargar', {});
  res.json({ ok: true, reactivadas: rowCount });
});

r.patch('/stock', requiere('admin'), async (req, res) => {
  await q('UPDATE empresas SET stock=$2 WHERE id=$1', [req.empresaId, JSON.stringify(req.body?.stock || {})]);
  emitir(req.empresaId, 'config', {});
  res.json({ ok: true });
});

/* ================= SUCURSALES ================= */
r.get('/sucursales', requiere(), async (req, res) => {
  const { rows } = await q(
    `SELECT s.*, u.nombre AS responsable,
       (SELECT COUNT(*) FROM usuarios x WHERE x.empresa_id=s.empresa_id AND x.sucursal=s.nombre) AS personal,
       (SELECT COUNT(*) FROM canales c WHERE c.sucursal_id=s.id AND c.activo) AS canales,
       (SELECT COUNT(*) FROM canales c WHERE c.sucursal_id=s.id AND c.estado='conectado') AS canales_ok
       FROM sucursales s LEFT JOIN usuarios u ON u.id=s.responsable_id
      WHERE s.empresa_id=$1 ORDER BY s.nombre`, [req.empresaId]);
  res.json(rows);
});

r.post('/sucursales', requiere('admin'), async (req, res) => {
  const b = req.body || {};
  if (!b.nombre || !b.ciudad) return res.status(422).json({ error: 'Nombre y ciudad son obligatorios.' });
  try {
    const { rows } = await q(
      `INSERT INTO sucursales (empresa_id,nombre,ciudad,direccion,lat,lon,tel,email,horario,responsable_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [req.empresaId, b.nombre, b.ciudad, b.direccion || '', b.lat ?? null, b.lon ?? null,
       b.tel || '', b.email || '', b.horario || '08:00 a 17:00', b.responsableId || null]);
    await auditar(req.empresaId, req.user.nombre, 'Sucursal', `Alta ${b.nombre}`, req.ip);
    res.json({ ok: true, sucursal: rows[0] });
  } catch (e) { res.status(409).json({ error: 'Ya existe una sucursal con ese nombre.' }); }
});

r.patch('/sucursales/:id', requiere('admin'), async (req, res) => {
  const b = req.body || {};
  const { rows: prev } = await q('SELECT nombre FROM sucursales WHERE id=$1 AND empresa_id=$2', [req.params.id, req.empresaId]);
  if (!prev[0]) return res.status(404).json({ error: 'no encontrada' });
  await q(
    `UPDATE sucursales SET nombre=COALESCE($3,nombre), ciudad=COALESCE($4,ciudad), direccion=COALESCE($5,direccion),
       lat=$6, lon=$7, tel=COALESCE($8,tel), email=COALESCE($9,email), horario=COALESCE($10,horario),
       responsable_id=$11, activa=COALESCE($12,activa) WHERE id=$1 AND empresa_id=$2`,
    [req.params.id, req.empresaId, b.nombre, b.ciudad, b.direccion, b.lat ?? null, b.lon ?? null,
     b.tel, b.email, b.horario, b.responsableId || null, typeof b.activa === 'boolean' ? b.activa : null]);
  if (b.nombre && b.nombre !== prev[0].nombre) {
    const ant = prev[0].nombre;
    for (const t of ['usuarios', 'contactos', 'negociaciones']) {
      await q(`UPDATE ${t} SET sucursal=$3 WHERE empresa_id=$1 AND sucursal=$2`, [req.empresaId, ant, b.nombre]);
    }
    await q('UPDATE rapidas SET sucursal=$3 WHERE empresa_id=$1 AND sucursal=$2', [req.empresaId, ant, b.nombre]);
  }
  res.json({ ok: true });
});

r.get('/geocodificar', requiere('admin'), async (req, res) => {
  try {
    const rr = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(req.query.ciudad || '')}&count=1&language=es`);
    const j = await rr.json();
    const g = j.results?.[0];
    res.json(g ? { ok: true, lat: g.latitude, lon: g.longitude, nombre: g.name } : { ok: false });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

/* ================= USUARIOS ================= */
r.get('/usuarios', requiere(), async (req, res) => {
  const { rows } = await q(
    `SELECT id,nombre,usuario,rol,sucursal,linea,equipo,email,tel,foto,nacimiento,disponibilidad,activo,ultimo_login,rapidas,
            CASE WHEN ausencia IS NULL THEN NULL ELSE jsonb_build_object(
              'reemplazo_id', ausencia->>'reemplazo_id', 'regreso_aprox', ausencia->>'regreso_aprox', 'desde', ausencia->>'desde',
              'reemplazo', (SELECT r.nombre FROM usuarios r WHERE r.id::text = ausencia->>'reemplazo_id')) END AS ausencia
       FROM usuarios WHERE empresa_id=$1 AND NOT oculto ORDER BY nombre`, [req.empresaId]);
  res.json(rows);
});

r.post('/usuarios', requiere('admin'), async (req, res) => {
  const b = req.body || {};
  if (!b.nombre || !b.usuario) return res.status(422).json({ error: 'Nombre y usuario son obligatorios.' });
  const motivo = b.password ? problemaClave(b.password) : null;
  if (motivo) return res.status(422).json({ error: motivo });
  const { rows } = await q('SELECT 1 FROM usuarios WHERE empresa_id=$1 AND lower(usuario)=lower($2)', [req.empresaId, b.usuario]);
  if (rows.length) return res.status(409).json({ error: 'Ese usuario ya existe en la empresa.' });
  // Sin contraseña escrita se genera una al azar y se muestra una sola vez (antes quedaba una fija).
  const claveInicial = b.password ? null : claveAlAzar();
  const { rows: ns } = await q(
    `INSERT INTO usuarios (empresa_id,nombre,usuario,pass_hash,rol,sucursal,linea,equipo,email,nacimiento,disponibilidad)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'fuera') RETURNING id`,
    [req.empresaId, b.nombre, b.usuario.toLowerCase(), await hash(claveInicial || b.password), b.rol || 'agente',
     b.sucursal || '', b.linea || '', b.equipo || null, b.email || '', b.nacimiento || null]);
  await auditar(req.empresaId, req.user.nombre, 'Usuario', `Alta ${b.nombre}`, req.ip);
  res.set('Cache-Control', 'no-store').json({ ok: true, id: ns[0].id, claveInicial });
});

r.patch('/usuarios/:id', requiere('admin'), async (req, res) => {
  const b = req.body || {};
  await q(
    `UPDATE usuarios SET rol=COALESCE($3,rol), sucursal=COALESCE($4,sucursal), linea=COALESCE($5,linea),
       equipo=COALESCE($6,equipo), activo=COALESCE($7,activo), nacimiento=COALESCE($8,nacimiento)
     WHERE id=$1 AND empresa_id=$2`,
    [req.params.id, req.empresaId, b.rol, b.sucursal, b.linea, b.equipo,
     typeof b.activo === 'boolean' ? b.activo : null, b.nacimiento || null]);
  res.json({ ok: true });
});

/* Ausencias (vacaciones/licencias): sus clientes los atiende un reemplazo hasta que vuelva. */
r.post('/usuarios/:id/ausencia', requiere('admin'), async (req, res) => {
  try {
    const b = req.body || {};
    res.json(await iniciarAusencia(req.empresaId, req.params.id, String(b.reemplazoId || ''), b.regresoAprox, req.user.nombre));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    console.error('[ausencias] inicio:', e.message);
    res.status(500).json({ error: 'No se pudo registrar la ausencia; no se aplicaron cambios.' });
  }
});
r.delete('/usuarios/:id/ausencia', requiere('admin'), async (req, res) => {
  try {
    const r2 = await terminarAusencia(req.empresaId, req.params.id, req.user.nombre, 'terminada por administración');
    if (!r2) return res.status(404).json({ error: 'Ese empleado no tiene una ausencia activa.' });
    res.json(r2);
  } catch (e) {
    console.error('[ausencias] fin:', e.message);
    res.status(500).json({ error: 'No se pudo terminar la ausencia; no se aplicaron cambios.' });
  }
});

r.post('/usuarios/:id/password', requiere('admin'), async (req, res) => {
  const p = String(req.body?.password || '');
  const { rows: [obj] } = await q('SELECT usuario,nombre FROM usuarios WHERE id=$1 AND empresa_id=$2', [req.params.id, req.empresaId]);
  if (!obj) return res.status(404).json({ error: 'Usuario no encontrado.' });
  const motivo = problemaClave(p);
  if (motivo) return res.status(422).json({ error: motivo });
  // Cierra sus sesiones abiertas y le quita una pausa por intentos fallidos.
  await q('UPDATE usuarios SET pass_hash=$3 WHERE id=$1 AND empresa_id=$2', [req.params.id, req.empresaId, await hash(p)]);
  await q('DELETE FROM login_intentos WHERE usuario=lower($1) AND NOT ok', [obj.usuario]);
  await auditar(req.empresaId, req.user.nombre, 'Seguridad', 'Reset de contraseña', req.ip);
  res.json({ ok: true });
});

/* ================= RESPUESTAS RÁPIDAS ================= */
// Sector (grupo) y nombre corto del botón (titulo): texto libre, vacío = sin valor.
const limpio = v => { const t = String(v ?? '').trim().slice(0, 60); return t || null; };
r.get('/rapidas', requiere(), async (req, res) => {
  const { rows } = await q(
    `SELECT r.*, u.nombre AS autor, a.tipo AS archivo_tipo, a.nombre AS archivo_nombre, a.bytes AS archivo_bytes,
            CASE WHEN a.id IS NOT NULL THEN '/media/' || a.empresa_id || '/' || a.archivo ELSE r.media_url END AS media_url
       FROM rapidas r LEFT JOIN usuarios u ON u.id=r.autor_id LEFT JOIN archivos a ON a.id=r.archivo_id
      WHERE r.empresa_id=$1 ORDER BY r.creado`, [req.empresaId]);
  res.json({ equipo: rows, personales: await listarPersonales(req.user.id) });
});

r.post('/rapidas', requiere('admin', 'gerente', 'jefe'), async (req, res) => {
  const { txt, ambito, sucursal, archivoId } = req.body || {};
  const grupo = limpio(req.body?.grupo), titulo = limpio(req.body?.titulo);
  if (!txt && !archivoId) return res.status(422).json({ error: 'Escribí un texto o adjuntá una imagen.' });
  const a = archivoId ? await obtenerArchivo(archivoId, req.empresaId) : null;
  if (archivoId && !a) return res.status(404).json({ error: 'El archivo no existe.' });
  const { rows } = await q(
    `INSERT INTO rapidas (empresa_id,txt,ambito,sucursal,autor_id,archivo_id,media_url,media_tipo,media_nombre,grupo,titulo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [req.empresaId, txt || '', ambito || 'empresa', ambito === 'sucursal' ? sucursal : null, req.user.id,
     a?.id || null, a?.url || null, a?.tipo || null, a?.nombre || null, grupo, titulo]);
  res.json({ ok: true, rapida: rows[0] });
});

r.patch('/rapidas/:id', requiere('admin', 'gerente', 'jefe'), async (req, res) => {
  const { txt, ambito, sucursal, archivoId, quitarArchivo } = req.body || {};
  const a = archivoId ? await obtenerArchivo(archivoId, req.empresaId) : null;
  await q(
    `UPDATE rapidas SET txt=COALESCE($3,txt), ambito=COALESCE($4,ambito),
       sucursal=CASE WHEN $4::text IS NULL THEN sucursal ELSE $5 END,
       archivo_id  = CASE WHEN $7 THEN NULL WHEN $6::uuid IS NOT NULL THEN $6::uuid ELSE archivo_id END,
       media_url   = CASE WHEN $7 THEN NULL WHEN $6::uuid IS NOT NULL THEN $8 ELSE media_url END,
       media_tipo  = CASE WHEN $7 THEN NULL WHEN $6::uuid IS NOT NULL THEN $9 ELSE media_tipo END,
       media_nombre= CASE WHEN $7 THEN NULL WHEN $6::uuid IS NOT NULL THEN $10 ELSE media_nombre END,
       grupo  = CASE WHEN $11 THEN $12 ELSE grupo END,
       titulo = CASE WHEN $13 THEN $14 ELSE titulo END
     WHERE id=$1 AND empresa_id=$2`,
    [req.params.id, req.empresaId, txt, ambito, ambito === 'sucursal' ? sucursal : null,
     a?.id || null, !!quitarArchivo, a?.url || null, a?.tipo || null, a?.nombre || null,
     'grupo' in (req.body || {}), limpio(req.body?.grupo), 'titulo' in (req.body || {}), limpio(req.body?.titulo)]);
  res.json({ ok: true });
});

r.delete('/rapidas/:id', requiere('admin', 'gerente', 'jefe'), async (req, res) => {
  await q('DELETE FROM rapidas WHERE id=$1 AND empresa_id=$2', [req.params.id, req.empresaId]);
  res.json({ ok: true });
});

/* Personales: una operación por elemento (nunca se reemplaza la lista completa). */
const archivoDe = async (req, id) => {
  if (!id) return null;
  const a = await obtenerArchivo(id, req.empresaId);
  if (!a) { const e = new Error('El archivo adjunto no existe.'); e.status = 404; throw e; }
  return a;
};
const responder = (res, fn) => fn().catch(e => res.status(e.status || 500).json({ error: e.status ? e.message : 'No se pudo guardar la respuesta rápida.' }));
r.post('/rapidas-personales', requiere(), (req, res) => responder(res, async () => {
  const el = elementoRapida(req.body?.txt, await archivoDe(req, req.body?.archivoId));
  if (!el) return res.status(422).json({ error: 'Escribí un texto o adjuntá una imagen.' });
  const r2 = await agregarPersonal(req.user.id, el);
  if (!r2) return res.status(409).json({ error: `Llegaste al máximo de ${MAX_PERSONALES} respuestas rápidas personales.` });
  res.json({ ok: true, rapida: r2.elemento, personales: r2.lista });
}));
r.patch('/rapidas-personales/:id', requiere(), (req, res) => responder(res, async () => {
  const archivo = await archivoDe(req, req.body?.archivoId);
  const lista = await editarPersonal(req.user.id, req.params.id,
    { txt: req.body?.txt, archivo, quitarArchivo: !!req.body?.quitarArchivo });
  if (!lista) return res.status(404).json({ error: 'La respuesta rápida ya no existe. Actualizá la lista.' });
  res.json({ ok: true, personales: lista });
}));
r.delete('/rapidas-personales/:id', requiere(), (req, res) => responder(res, async () => {
  const lista = await borrarPersonal(req.user.id, req.params.id);
  res.json({ ok: true, personales: lista || [] });
}));
/* El reemplazo completo de la lista causaba pérdidas con dos equipos abiertos: ya no se acepta.
   Una pestaña con la versión anterior recibe este aviso y no puede pisar la lista guardada. */
r.put('/rapidas-personales', requiere(), (req, res) =>
  res.status(409).json({ error: 'El CRM se actualizó. Recargá la página para guardar tus respuestas rápidas.' }));

/* ================= SALUD / AUDITORÍA ================= */
r.get('/auditoria', requiere('admin'), async (req, res) => {
  const { rows } = await q('SELECT * FROM auditoria WHERE empresa_id=$1 ORDER BY ts DESC LIMIT 200', [req.empresaId]);
  res.json(rows);
});

r.get('/cambios', requiere('admin'), async (req,res) => {
  try { res.json(await listarCambios(req,req.query)); }
  catch(e){res.status(e.status||500).json({error:e.status?e.message:'No se pudo consultar el historial.'});}
});

r.get('/cuarentena', requiere('admin'), async (req, res) => {
  const { rows } = await q(
    `SELECT i.*, c.nombre AS canal FROM inbox i LEFT JOIN canales c ON c.id=i.canal_id
      WHERE i.empresa_id=$1 AND i.estado='cuarentena' ORDER BY i.ts DESC LIMIT 100`, [req.empresaId]);
  const { rows: st } = await q(
    `SELECT
       (SELECT COUNT(*) FROM inbox WHERE empresa_id=$1 AND estado='pendiente')  AS pendientes,
       (SELECT COUNT(*) FROM inbox WHERE empresa_id=$1 AND estado='procesado')  AS procesados,
       (SELECT COUNT(*) FROM inbox WHERE empresa_id=$1 AND estado='cuarentena') AS cuarentena,
       (SELECT COUNT(*) FROM inbox WHERE empresa_id=$1 AND estado='pendiente' AND intentos>0) AS reintentando,
       (SELECT COUNT(*) FROM outbox WHERE empresa_id=$1 AND estado='pendiente') AS cola_salida,
       (SELECT COUNT(*) FROM outbox WHERE empresa_id=$1 AND estado='error')     AS envios_fallidos`, [req.empresaId]);
  res.json({ mensajes: rows, stats: st[0] });
});

r.post('/cuarentena/reprocesar', requiere('admin'), async (req, res) =>
  res.json({ ok: true, reprocesados: await reprocesarCuarentena(req.empresaId) }));

r.post('/outbox/reintentar', requiere('admin'), async (req, res) => {
  const { rowCount } = await q(
    `UPDATE outbox SET estado='pendiente', intentos=0, error=NULL WHERE empresa_id=$1 AND estado='error'`, [req.empresaId]);
  res.json({ ok: true, reencolados: rowCount });
});

/* ================= UBICACIONES ================= */
r.get('/ubicaciones', requiere(), async (req, res) => {
  // Cada rol ve las ubicaciones de las negociaciones a su alcance.
  const { where, params } = await alcanceSQL(req.user, req.empresaId, 'n', 2);
  const { rows } = await q(
    `SELECT u.*, c.nombre AS cliente, c.tel FROM ubicaciones u JOIN contactos c ON c.id=u.contacto_id
       LEFT JOIN negociaciones n ON n.id=u.negociacion_id
      WHERE u.empresa_id=$1 ${where} ORDER BY u.ts DESC LIMIT 200`, [req.empresaId, ...params]);
  res.json(rows);
});

export default r;
