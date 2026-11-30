// IMPAR · Reporte de campañas.
// Una campaña se reconoce por el mensaje automático con el que entra el cliente
// (por ejemplo «Mas info de GREEN FRIDAY», el texto que trae el botón del anuncio)
// o por el aviso de anuncio de Meta que queda en el historial de la negociación.
import { q } from './db.mjs';

/** Texto comparable: minúsculas, sin tildes y sin espacios repetidos. */
export const normalizar = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();
const SQL_NORM = col => `regexp_replace(lower(translate(${col},'ÁÉÍÓÚÜáéíóúüÑñ','AEIOUUaeiouuNn')),'\\s+',' ','g')`;

/** Negociaciones que entraron por la campaña en el período (una fila por negociación). */
export async function negociacionesDeCampana({ empresaId, texto, ini, fin, where = '', params = [] }) {
  const patron = normalizar(texto);
  if (patron.length < 3) throw Object.assign(new Error('Escribí al menos 3 letras del mensaje de la campaña.'), { status: 400 });
  const base = [empresaId, ini, fin, `%${patron}%`];
  const extra = params; // los parámetros de alcance van después de los 4 propios
  const { rows } = await q(
    `WITH coinc AS (
       SELECT m.negociacion_id AS id, MIN(m.ts) AS ingreso, 'mensaje' AS via
         FROM mensajes m
        WHERE m.empresa_id=$1 AND m.dir='in' AND m.ts >= $2::timestamptz AND m.ts < $3::timestamptz
          AND ${SQL_NORM('m.txt')} LIKE $4
        GROUP BY m.negociacion_id
       UNION ALL
       SELECT h.negociacion_id, MIN(h.ts), 'anuncio'
         FROM historial h
        WHERE h.empresa_id=$1 AND h.ts >= $2::timestamptz AND h.ts < $3::timestamptz
          AND ${SQL_NORM('h.txt')} LIKE $4
        GROUP BY h.negociacion_id
     ), uno AS (SELECT id, MIN(ingreso) AS ingreso, string_agg(DISTINCT via, ',') AS via FROM coinc GROUP BY id)
     SELECT n.id, n.etapa, n.origen, n.sucursal, n.linea, n.valor, n.monto_cierre, n.motivo, n.creado, n.actualizado,
            uno.ingreso, uno.via, c.nombre AS cliente, c.tel, u.nombre AS agente_nombre,
            (n.creado >= uno.ingreso - interval '2 minutes') AS nueva
       FROM uno JOIN negociaciones n ON n.id=uno.id
       JOIN contactos c ON c.id=n.contacto_id LEFT JOIN usuarios u ON u.id=n.agente_id
      WHERE n.empresa_id=$1 ${where}
      ORDER BY uno.ingreso DESC`, [...base, ...extra]);
  return rows;
}

/** Mensajes con los que más clientes empezaron a escribir en el período: ayudan a encontrar campañas. */
export async function sugerenciasCampanas({ empresaId, ini, fin, minimo = 3, limite = 12 }) {
  const { rows } = await q(
    `SELECT MIN(p.txt) AS ejemplo, COUNT(*)::int AS veces FROM (
       SELECT DISTINCT ON (m.negociacion_id) m.txt FROM mensajes m
        WHERE m.empresa_id=$1 AND m.dir='in' AND m.ts >= $2::timestamptz AND m.ts < $3::timestamptz
          AND length(trim(coalesce(m.txt,''))) BETWEEN 6 AND 120
        ORDER BY m.negociacion_id, m.ts) p
      GROUP BY ${SQL_NORM('p.txt')}
     HAVING COUNT(*) >= $4
      ORDER BY veces DESC LIMIT $5`, [empresaId, ini, fin, minimo, limite]);
  return rows.filter(r => !/^(hola|buen(as|os)|holi|ola)\b[\s!.,¡]*$/i.test(normalizar(r.ejemplo)));
}
