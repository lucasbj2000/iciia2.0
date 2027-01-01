/* IMPAR · Seguridad de acceso: contraseñas, bloqueo por intentos fallidos y acceso solo por el servidor web.
   Nada de esto registra contraseñas. */
import { randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';

/* ---------- Contraseñas ---------- */
export const MIN_CLAVE = 10;
/** Devuelve el motivo si la contraseña nueva no sirve, o null si cumple. Las que ya existen siguen entrando. */
export function problemaClave(clave, { min = MIN_CLAVE } = {}) {
  const c = String(clave ?? '');
  if (c.length < min) return `La contraseña necesita al menos ${min} caracteres.`;
  if (c.length > 128) return 'La contraseña es demasiado larga.';
  if (new Set(c).size < 4) return 'La contraseña repite muy pocos caracteres. Elegí una menos predecible.';
  return null;
}
/** Contraseña al azar para entregar una sola vez (sin letras ni números que se confundan). */
export function claveAlAzar(largo = 14) {
  const grupos = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789'];
  const todo = grupos.join('');
  const c = grupos.map(g => g[randomInt(g.length)]);
  while (c.length < largo) c.push(todo[randomInt(todo.length)]);
  for (let i = c.length - 1; i > 0; i--) { const j = randomInt(i + 1); [c[i], c[j]] = [c[j], c[i]]; }
  return c.join('');
}

/* ---------- Bloqueo por intentos fallidos ----------
   5 fallos desde una misma conexión pausan esa conexión para esa cuenta. Si la cuenta suma 10 fallos entre
   todas las conexiones, se pausa para las desconocidas: quien ya entró bien desde la suya en los últimos
   30 días sigue pudiendo, así un extraño no puede dejar a nadie afuera. */
export const BLOQUEO = { intentos: 5, cuenta: 10, minutos: 15, conocidaDias: 30 };
/** Conexión normalizada: en IPv6 cuenta la red (/64), porque un mismo equipo cambia de dirección. */
export function conexion(ip) {
  const s = String(ip || '').toLowerCase().replace(/^::ffff:(?=\d+\.)/, '').split('%')[0].slice(0, 64);
  if (!s.includes(':')) return s;
  const [a, b = ''] = s.split('::');
  const izq = a ? a.split(':') : [], der = b ? b.split(':') : [];
  const partes = s.includes('::') ? [...izq, ...Array(Math.max(0, 8 - izq.length - der.length)).fill('0'), ...der] : izq;
  return partes.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
async function fallos(q, usuario, ip) {
  const { rows } = await q(
    `SELECT count(*) FILTER (WHERE ip=$3 AND ts > COALESCE(
              (SELECT max(ts) FROM login_intentos WHERE usuario=$1 AND ip=$3 AND ok), '-infinity'))::int AS propios,
            max(ts) FILTER (WHERE ip=$3) AS ultimo_propio,
            count(*)::int AS total, max(ts) AS ultimo,
            EXISTS(SELECT 1 FROM login_intentos WHERE usuario=$1 AND ip=$3 AND ok
                     AND ts > now() - make_interval(days => $4)) AS conocida
       FROM login_intentos WHERE usuario=$1 AND NOT ok AND ts > now() - make_interval(mins => $2)`,
    [String(usuario).toLowerCase(), BLOQUEO.minutos, conexion(ip), BLOQUEO.conocidaDias]);
  return rows[0];
}
/** Minutos que faltan para volver a intentar, o 0. Trata igual a las cuentas que no existen. */
export async function minutosBloqueo(q, usuario, ip = '') {
  const f = await fallos(q, usuario, ip);
  const desde = f.propios >= BLOQUEO.intentos ? f.ultimo_propio : f.total >= BLOQUEO.cuenta && !f.conocida ? f.ultimo : null;
  return desde ? Math.max(1, Math.ceil(BLOQUEO.minutos - (Date.now() - new Date(desde).getTime()) / 60000)) : 0;
}
/** Registra el intento; devuelve true si con este fallo se activó una pausa (para avisar una sola vez). */
export async function registrarIntento(q, usuario, ip, ok) {
  const us = String(usuario).toLowerCase().slice(0, 120);
  await q('INSERT INTO login_intentos(usuario,ip,ok) VALUES($1,$2,$3)', [us, conexion(ip), !!ok]);
  if (Math.random() < 0.02) q("DELETE FROM login_intentos WHERE ts < now() - interval '30 days'").catch(() => {});
  if (ok) return false;
  const f = await fallos(q, us, ip);
  return f.propios === BLOQUEO.intentos || f.total === BLOQUEO.cuenta;
}

/* ---------- Solo a través del servidor web ----------
   El puerto interno del CRM atiende únicamente a este mismo servidor (el servidor web con HTTPS).
   Así nadie entra sin cifrado ni puede falsear su dirección, aunque el puerto quede abierto por error. */
let propias = new Set(), propiasHasta = 0;
function esDeEsteServidor(ip) {
  const s = String(ip || '').toLowerCase().replace(/^::ffff:(?=\d+\.)/, '').split('%')[0];
  if (s === '::1' || /^127\./.test(s)) return true;
  if (Date.now() > propiasHasta) {
    propias = new Set(Object.values(networkInterfaces()).flat().map(i => String(i?.address || '').toLowerCase().split('%')[0]));
    propiasHasta = Date.now() + 60000;
  }
  return propias.has(s);
}
export function soloServidorWeb(req, res, next) {
  if (process.env.ACCESO_DIRECTO === 'si' || esDeEsteServidor(req.socket?.remoteAddress)) return next();
  res.status(403).type('txt').send('Ingresá por la dirección segura del CRM.');
}

/* ---------- CSV ---------- */
/** Evita que Excel ejecute como fórmula un dato escrito por un cliente. Teléfonos y números quedan igual. */
export function celdaSegura(v) {
  const s = String(v ?? '');
  return /^\s*[=+\-@\t\r]/.test(s) && !/^\s*[+-]?[\d\s().,-]+$/.test(s) ? "'" + s : s;
}
