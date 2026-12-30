/** IMPAR: baja con transferencia, sin borrar la autoría histórica. */
import { q, tx } from './db.mjs';

export function validarSeleccion(origen,destino,administradorId){
  if(!origen || origen.rol==='admin' || origen.id===administradorId || origen.oculto)
    throw Object.assign(new Error('No se puede eliminar esta cuenta (administrador, inactiva o archivada).'),{status:409});
  if(!destino || !destino.activo || destino.oculto || origen.id===destino.id)
    throw Object.assign(new Error('Seleccioná un empleado activo diferente para recibir los datos.'),{status:409});
  return true;
}

export async function vistaPreviaTransferencia(empresaId,origenId,administradorId){
  const {rows:empleados}=await q(
    'SELECT id,nombre,usuario,rol,sucursal,activo,oculto FROM usuarios WHERE empresa_id=$1 AND NOT oculto ORDER BY nombre',
    [empresaId]);
  const origen=empleados.find(u=>u.id===origenId);
  if(!origen || origen.rol==='admin' || origen.id===administradorId)
    throw Object.assign(new Error('No se puede eliminar ese usuario.'),{status:403});
  const candidatos=empleados.filter(u=>u.activo&&u.id!==origenId);
  const {rows:[resumen]}=await q(
    'SELECT '+
    '(SELECT count(*)::int FROM contactos WHERE empresa_id=$1 AND responsable_id=$2) AS clientes, '+
    "(SELECT count(*)::int FROM negociaciones WHERE empresa_id=$1 AND agente_id=$2 AND etapa NOT IN ('ganado','cerrado')) AS negociaciones, "+
    "(SELECT count(*)::int FROM negociaciones WHERE empresa_id=$1 AND agente_id=$2 AND etapa IN ('ganado','cerrado')) AS cerradas, "+
    '(SELECT count(*)::int FROM usuarios WHERE empresa_id=$1 AND superior_id=$2 AND activo) AS subordinados, '+
    '(SELECT count(*)::int FROM proyecto_pasos WHERE empresa_id=$1 AND responsable_id=$2) AS tareas, '+
    '(SELECT count(*)::int FROM sucursales WHERE empresa_id=$1 AND responsable_id=$2) AS sucursales, '+
    "(SELECT count(*)::int FROM solicitudes WHERE empresa_id=$1 AND para_id=$2 AND estado='pendiente') AS solicitudes",
    [empresaId,origenId]);
  return {origen:{id:origen.id,nombre:origen.nombre,usuario:origen.usuario},
    candidatos:candidatos.map(u=>({id:u.id,nombre:u.nombre,usuario:u.usuario,rol:u.rol,sucursal:u.sucursal})),
    resumen};
}

/** Mueve propiedad operativa; conserva la autoría de mensajes y archivos históricos. */
export async function eliminarConTransferencia(empresaId,origenId,destinoId,adminId){
  return tx(async db=>{
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[empresaId]);
    const {rows:empleados}=await db.query(
      'SELECT id,nombre,usuario,rol,superior_id,equipo,activo,oculto FROM usuarios WHERE empresa_id=$1 FOR UPDATE',
      [empresaId]);
    const origen=empleados.find(u=>u.id===origenId);
    const destino=empleados.find(u=>u.id===destinoId);
    validarSeleccion(origen,destino,adminId);
    let superior=destino, destinoDependiente=false;
    const vistos=new Set();
    while(superior?.superior_id){
      if(vistos.has(superior.id))
        throw Object.assign(new Error('Organigrama con dependencias circulares. Corregí la estructura antes de transferir.'),{status:409});
      vistos.add(superior.id);
      if(superior.superior_id===origenId){destinoDependiente=true;break;}
      superior=empleados.find(u=>u.id===superior.superior_id);
    }
    if(destinoDependiente){
      // Ascender automáticamente al destinatario para no hacerlo su propio superior.
      const jefeNuevo=empleados.find(u=>u.id===origen.superior_id);
      await db.query('UPDATE usuarios SET superior_id=$3,equipo=$4 WHERE empresa_id=$1 AND id=$2',
        [empresaId,destinoId,origen.superior_id||null,jefeNuevo?.rol==='jefe'?jefeNuevo.usuario:null]);
    }

    const cambiar=async(sql,params=[empresaId,origenId,destinoId])=>
      (await db.query(sql,params)).rowCount;
    const movidos={};
    movidos.clientes=await cambiar('UPDATE contactos SET responsable_id=$3 WHERE empresa_id=$1 AND responsable_id=$2');
    // Solo las abiertas: las ventas cerradas quedan a su nombre para no alterar el historial ni los reportes.
    movidos.negociaciones=await cambiar(
      "UPDATE negociaciones SET agente_id=$3, ausencia_titular_id=NULL WHERE empresa_id=$1 AND agente_id=$2 AND etapa NOT IN ('ganado','cerrado')");
    movidos.sucursales=await cambiar('UPDATE sucursales SET responsable_id=$3 WHERE empresa_id=$1 AND responsable_id=$2');
    movidos.tareas=await cambiar('UPDATE proyecto_pasos SET responsable_id=$3 WHERE empresa_id=$1 AND responsable_id=$2');
    movidos.solicitudes=await cambiar(
      "UPDATE solicitudes SET para_id=$3 WHERE empresa_id=$1 AND para_id=$2 AND estado='pendiente'");
    movidos.subordinados=await cambiar(
      'UPDATE usuarios SET superior_id=$3,equipo=CASE WHEN lower(equipo)=lower($4) THEN $5 ELSE equipo END '+
      'WHERE empresa_id=$1 AND superior_id=$2 AND id<>$3',
      [empresaId,origenId,destinoId,origen.usuario,destino.usuario]);
    movidos.equipos=await cambiar(
      'UPDATE usuarios SET equipo=$3 WHERE empresa_id=$1 AND lower(equipo)=lower($2) AND id<>$4',
      [empresaId,origen.usuario,destino.usuario,origenId]);

    movidos.grupos=await cambiar(
      'UPDATE grupos g SET miembros=( '+
      "SELECT COALESCE(jsonb_agg(to_jsonb(ids.id)),'[]'::jsonb) "+
      'FROM (SELECT DISTINCT CASE WHEN x.val=$2::text THEN $3::text ELSE x.val END AS id '+
      'FROM jsonb_array_elements_text(g.miembros) AS x(val)) AS ids) '+
      'WHERE g.empresa_id=$1 AND g.miembros @> to_jsonb($2::text)');
    movidos.avisos=await cambiar(
      'UPDATE notificaciones SET usuario_id=$3 WHERE empresa_id=$1 AND usuario_id=$2 AND NOT leida');
    movidos.menciones=await cambiar(
      'UPDATE notas_internas n SET menciones=ARRAY( '+
      'SELECT DISTINCT CASE WHEN x.id=$2::uuid THEN $3::uuid ELSE x.id END '+
      'FROM unnest(n.menciones) AS x(id)) WHERE n.empresa_id=$1 AND $2::uuid=ANY(n.menciones)');

    // Ausencias: si cubría a alguien, lo pasa a cubrir el destinatario; lo que se le guardaba ya no vuelve.
    movidos.ausencias=await cambiar(
      "UPDATE usuarios SET ausencia=jsonb_set(ausencia,'{reemplazo_id}',to_jsonb($3::text)) "+
      "WHERE empresa_id=$1 AND ausencia->>'reemplazo_id'=$2::text AND id<>$3");
    await cambiar('UPDATE negociaciones SET ausencia_titular_id=NULL WHERE empresa_id=$1 AND ausencia_titular_id=$2',
      [empresaId,origenId]);

    // Su perfil permanece como referencia histórica, pero deja de poder iniciar sesión.
    const archivados=await cambiar(
      "UPDATE usuarios SET activo=FALSE,oculto=TRUE,fecha_baja=COALESCE(fecha_baja,now()),disponibilidad='fuera',ausencia=NULL "+
      'WHERE empresa_id=$1 AND id=$2 AND NOT oculto',[empresaId,origenId]);
    if(archivados!==1)throw new Error('No se pudo archivar la cuenta antigua; se revirtió la transferencia.');
    await db.query(
      "INSERT INTO auditoria(empresa_id,usuario,accion,detalle) VALUES($1,'Sistema','Baja con transferencia',$2)",
      [empresaId,origen.usuario+' -> '+destino.usuario+
        '; clientes='+movidos.clientes+'; negociaciones='+movidos.negociaciones+'; tareas='+movidos.tareas]);
    return {origen:{nombre:origen.nombre,usuario:origen.usuario},
      destino:{nombre:destino.nombre,usuario:destino.usuario},movidos};
  });
}
