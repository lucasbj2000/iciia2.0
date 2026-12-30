/** IMPAR · Ausencias con reemplazo (vacaciones, licencias).
 * Mientras un empleado está ausente, todo cliente que lo busca (su cartera, su enlace de WhatsApp
 * o una transferencia hacia él) lo atiende el reemplazo. Sus clientes siguen siendo suyos.
 * Cuando vuelve —al marcar Disponible u Ocupado, o si un administrador termina la ausencia—,
 * las negociaciones abiertas que atendió el reemplazo regresan a él, sea la fecha que sea.
 */
import { q, tx } from './db.mjs';
import { emitir } from './realtime.mjs';

const TERMINALES = ['ganado', 'cerrado'];
export const ESTADOS_DE_REGRESO = ['disponible', 'ocupado'];

const err = (status, message) => Object.assign(new Error(message), { status });
const fechaCorta = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}` : '';
};

async function avisar(db, empresaId, usuarioIds, titulo, msg, ref = null) {
  const ids = [...new Set(usuarioIds.filter(Boolean))];
  if (!ids.length) return;
  await db.query(
    `INSERT INTO notificaciones (empresa_id,usuario_id,tipo,titulo,msg,tono,ref)
     SELECT $1, u, 'ausencia', $2, $3, 'info', $4 FROM unnest($5::uuid[]) AS u`,
    [empresaId, titulo, msg, ref, ids]);
  emitir(empresaId, 'noti', { tipo: 'ausencia', titulo, msg, tono: 'info', ref }, ids);
}

/** Si el usuario está ausente, devuelve quién lo cubre (sigue la cadena si el reemplazo también está ausente). */
export async function reemplazoDe(empresaId, usuarioId, consulta = q) {
  if (!usuarioId) return null;
  const leer = async id => (await consulta(
    'SELECT id,nombre,sucursal,activo,oculto,ausencia FROM usuarios WHERE id=$1 AND empresa_id=$2', [id, empresaId])).rows[0];
  const titular = await leer(usuarioId);
  if (!titular?.ausencia?.reemplazo_id) return null;
  const vistos = new Set([titular.id]);
  let siguiente = titular.ausencia.reemplazo_id;
  for (let i = 0; i < 4; i++) {
    const r = await leer(siguiente);
    if (!r || !r.activo || r.oculto || vistos.has(r.id)) return null;
    if (!r.ausencia?.reemplazo_id)
      return { titular: { id: titular.id, nombre: titular.nombre }, reemplazo: { id: r.id, nombre: r.nombre, sucursal: r.sucursal } };
    vistos.add(r.id); siguiente = r.ausencia.reemplazo_id;
  }
  return null;
}

/** Empieza la ausencia: el titular deja de recibir clientes y sus negociaciones abiertas pasan al reemplazo. */
export async function iniciarAusencia(empresaId, titularId, reemplazoId, regresoAprox, por) {
  const regreso = /^\d{4}-\d{2}-\d{2}$/.test(String(regresoAprox || '')) ? regresoAprox : null;
  return tx(async db => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ausencias:' + empresaId]);
    const { rows } = await db.query(
      'SELECT id,nombre,rol,activo,oculto,ausencia FROM usuarios WHERE empresa_id=$1 AND id = ANY($2::uuid[]) FOR UPDATE',
      [empresaId, [titularId, reemplazoId]]);
    const titular = rows.find(u => u.id === titularId), reemplazo = rows.find(u => u.id === reemplazoId);
    if (!titular || !titular.activo || titular.oculto) throw err(404, 'Empleado no encontrado.');
    if (!reemplazo || !reemplazo.activo || reemplazo.oculto || reemplazo.id === titular.id)
      throw err(409, 'Elegí un empleado activo diferente para cubrir la ausencia.');
    if (titular.ausencia) throw err(409, `${titular.nombre} ya tiene una ausencia registrada.`);
    if (reemplazo.ausencia?.reemplazo_id === titular.id)
      throw err(409, `${reemplazo.nombre} está ausente y lo cubre ${titular.nombre}: elegí a otra persona.`);

    const ausencia = { reemplazo_id: reemplazo.id, desde: new Date().toISOString(), regreso_aprox: regreso, por: por || '' };
    await db.query("UPDATE usuarios SET ausencia=$3, disponibilidad='fuera' WHERE empresa_id=$1 AND id=$2",
      [empresaId, titular.id, JSON.stringify(ausencia)]);
    // Quien ya cubría al titular pasa a estar cubierto por el reemplazo: así nadie queda sin atender.
    await db.query(
      `UPDATE usuarios SET ausencia = jsonb_set(ausencia,'{reemplazo_id}',to_jsonb($3::text))
        WHERE empresa_id=$1 AND ausencia->>'reemplazo_id' = $2::text AND id<>$3`,
      [empresaId, titular.id, reemplazo.id]);
    const { rows: movidas } = await db.query(
      `UPDATE negociaciones SET agente_id=$3, ausencia_titular_id=COALESCE(ausencia_titular_id,$2), actualizado=now()
        WHERE empresa_id=$1 AND agente_id=$2 AND etapa <> ALL($4) RETURNING id`,
      [empresaId, titular.id, reemplazo.id, TERMINALES]);
    const vuelve = regreso ? ` hasta el ${fechaCorta(regreso)} aprox.` : '.';
    for (const n of movidas) await db.query(
      'INSERT INTO historial (empresa_id,negociacion_id,txt,por) VALUES ($1,$2,$3,$4)',
      [empresaId, n.id, `🌴 ${titular.nombre} está ausente: la atiende ${reemplazo.nombre}${vuelve}`, por || 'Sistema']);
    await db.query("INSERT INTO auditoria (empresa_id,usuario,accion,detalle) VALUES ($1,$2,'Ausencia iniciada',$3)",
      [empresaId, por || 'Sistema', `${titular.nombre} → la cubre ${reemplazo.nombre}; regreso aprox. ${regreso || 'sin fecha'}; negociaciones=${movidas.length}`]);
    await avisar(db, empresaId, [reemplazo.id], 'Cubrís una ausencia',
      `Mientras ${titular.nombre} esté ausente${vuelve.replace(/\.$/, '')}, sus clientes te llegan a vos. Recibiste ${movidas.length} negociación(es) abierta(s).`);
    emitir(empresaId, 'usuarios', {});
    for (const n of movidas) emitir(empresaId, 'neg:patch', { id: n.id });
    return { titular: { id: titular.id, nombre: titular.nombre }, reemplazo: { id: reemplazo.id, nombre: reemplazo.nombre },
      negociaciones: movidas.length, regreso_aprox: regreso };
  });
}

/** Termina la ausencia: las negociaciones abiertas que atendía el reemplazo regresan al titular. */
export async function terminarAusencia(empresaId, titularId, por, motivo = 'regreso') {
  return tx(async db => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ausencias:' + empresaId]);
    const { rows: [titular] } = await db.query(
      'SELECT id,nombre,ausencia FROM usuarios WHERE empresa_id=$1 AND id=$2 FOR UPDATE', [empresaId, titularId]);
    if (!titular?.ausencia) return null;
    const { rows: [reemplazo] } = await db.query('SELECT id,nombre FROM usuarios WHERE id=$1',
      [titular.ausencia.reemplazo_id || null]);
    await db.query('UPDATE usuarios SET ausencia=NULL WHERE empresa_id=$1 AND id=$2', [empresaId, titular.id]);
    const { rows: vuelven } = await db.query(
      `UPDATE negociaciones n SET agente_id=$2, ausencia_titular_id=NULL, actualizado=now(),
              sucursal=COALESCE((SELECT NULLIF(sucursal,'') FROM usuarios WHERE id=$2), n.sucursal)
        WHERE n.empresa_id=$1 AND n.ausencia_titular_id=$2 AND n.etapa <> ALL($3) RETURNING n.id, n.agente_id`,
      [empresaId, titular.id, TERMINALES]);
    // Las cerradas durante la ausencia quedan a nombre de quien las cerró.
    await db.query('UPDATE negociaciones SET ausencia_titular_id=NULL WHERE empresa_id=$1 AND ausencia_titular_id=$2',
      [empresaId, titular.id]);
    const quien = reemplazo?.nombre ? ` (la atendía ${reemplazo.nombre})` : '';
    for (const n of vuelven) await db.query(
      'INSERT INTO historial (empresa_id,negociacion_id,txt,por) VALUES ($1,$2,$3,$4)',
      [empresaId, n.id, `↩️ ${titular.nombre} volvió: la negociación regresa a su cartera${quien}`, por || 'Sistema']);
    await db.query("INSERT INTO auditoria (empresa_id,usuario,accion,detalle) VALUES ($1,$2,'Ausencia terminada',$3)",
      [empresaId, por || 'Sistema', `${titular.nombre} (${motivo}); negociaciones devueltas=${vuelven.length}`]);
    await avisar(db, empresaId, [titular.id], '¡Bienvenido/a de vuelta!',
      `Volvieron a tu cartera ${vuelven.length} negociación(es) abierta(s)${quien}.`);
    if (reemplazo) await avisar(db, empresaId, [reemplazo.id], 'Terminó la ausencia',
      `${titular.nombre} volvió: sus ${vuelven.length} negociación(es) abierta(s) regresaron a su cartera.`);
    emitir(empresaId, 'usuarios', {});
    for (const n of vuelven) emitir(empresaId, 'neg:patch', { id: n.id });
    return { titular: { id: titular.id, nombre: titular.nombre }, negociaciones: vuelven.length };
  });
}

/** Al marcar un estado de trabajo, el regreso termina la ausencia automáticamente. */
export async function regresoPorDisponibilidad(empresaId, usuarioId, estado, nombre) {
  if (!ESTADOS_DE_REGRESO.includes(estado)) return null;
  const { rows: [u] } = await q('SELECT ausencia FROM usuarios WHERE id=$1 AND empresa_id=$2', [usuarioId, empresaId]);
  if (!u?.ausencia) return null;
  return terminarAusencia(empresaId, usuarioId, nombre || 'Sistema', 'marcó su regreso');
}
