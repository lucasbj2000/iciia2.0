// IMPAR: seguridad de acceso — bloqueo por intentos, sesiones revocables, cabeceras y archivos aislados.
// Por decisión de administración no hay verificación en dos pasos ni cambio obligatorio de contraseña.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
process.env.JWT_SECRET ||= 'solo-para-pruebas-solo-para-pruebas';
const { problemaClave, claveAlAzar, conexion, celdaSegura, soloServidorWeb } = await import('../src/seguridad-impar.mjs');
const { firmarMedia, quitarFirma, firmaMediaValida, firmarRespuestas } = await import('../src/media-firma-impar.mjs');
const leer = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/* Contraseñas nuevas: 10 caracteres. Las anteriores siguen entrando, solo con una sugerencia. */
assert.ok(problemaClave('1234') && problemaClave('123456789') && problemaClave('1111111111'));
assert.equal(problemaClave('papel azul 7'), null);
for (let i = 0; i < 50; i++) { const c = claveAlAzar(); assert.ok(c.length === 14 && !problemaClave(c)); }
assert.ok(!leer('src/routes/admin.mjs').includes("|| '1234'") && !leer('public/js/admin.js').includes('value="1234"'), 'Sin contraseña por defecto');

/* Conexiones y puerto interno */
assert.equal(conexion('::ffff:10.0.0.7'), '10.0.0.7');
assert.equal(conexion('2803:2a00:1:2:aaaa::1'), conexion('2803:2a00:1:2:bbbb:1:2:3'), 'IPv6: cuenta la red');
assert.notEqual(conexion('2803:2a00:1:2::1'), conexion('2803:2a00:1:3::1'));
const pedir = ip => { let st = 0, pasa = false; soloServidorWeb({ socket: { remoteAddress: ip } }, { status(c) { st = c; return this; }, type() { return this; }, send() {} }, () => { pasa = true; }); return pasa || st; };
assert.equal(pedir('127.0.0.1'), true); assert.equal(pedir('::ffff:127.0.0.1'), true); assert.equal(pedir('::1'), true);
assert.equal(pedir('203.0.113.9'), 403, 'El puerto interno no atiende desde afuera'); assert.equal(pedir(undefined), 403);

/* Planillas: nada que escriba un cliente se ejecuta como fórmula */
const { celdaCSV } = await import('data:text/javascript,' + encodeURIComponent(leer('public/js/core.js').match(/export const celdaCSV = .*/)[0]));
for (const f of [celdaSegura, celdaCSV]) {
  assert.equal(f('=HYPERLINK("x")'), '\'=HYPERLINK("x")'); assert.equal(f('@SUM(1)'), "'@SUM(1)");
  assert.equal(f('+595 981 123-456'), '+595 981 123-456'); assert.equal(f(-5), '-5'); assert.equal(f(null), '');
}

/* Adjuntos firmados */
const ruta = '/media/75bc9019-125f-43c7-b9de-bd79d5558782/3101cc5f-6bb0-465c-b69a-adc8b208f653.jpg';
const url = new URL('https://x' + firmarMedia(ruta)), v = url.searchParams.get('v'), f = url.searchParams.get('f');
assert.ok(firmaMediaValida(ruta, v, f) && !firmaMediaValida(ruta, v, f, Date.now() + 2 * 86400000), 'Vence');
assert.ok(firmaMediaValida(ruta, v, f, Date.now() + 23 * 3600000), 'Dura al menos un día');
assert.ok(!firmaMediaValida(ruta.replace('3101', '3102'), v, f) && !firmaMediaValida(ruta, String(+v + 86400), f) && !firmaMediaValida(ruta));
assert.equal(quitarFirma(firmarMedia(ruta)), ruta); assert.equal(firmarMedia('/media/../.env'), '/media/../.env');
let salida; const res = { get: () => 'application/json; charset=utf-8', send(x) { salida = x; } };
firmarRespuestas({}, res, () => {}); res.send(JSON.stringify({ a: [{ media_url: ruta }], t: 'mirá ' + ruta }));
const json = JSON.parse(salida); assert.equal(json.a[0].media_url, firmarMedia(ruta)); assert.equal(json.t, 'mirá ' + ruta);

const auth = leer('src/auth.mjs'), server = leer('src/server.mjs');
assert.ok(auth.includes("bcrypt.compare(clave, user?.pass_hash || SENUELO)"), 'Misma demora exista o no la cuenta');
assert.ok(auth.includes('await minutosBloqueo(q, us, ip)') && auth.includes('registrarIntento(q, us, ip, false)'), 'Bloqueo por cuenta tras intentos fallidos');
assert.ok(auth.includes("(p.ver || 0) !== (user.sesion_version || 0)"), 'Sesiones revocables');
assert.ok(auth.includes("algorithms: ['HS256']") && auth.includes("startsWith('/api/stream') ? String(req.query.token"), 'Firma fija y token por dirección solo en el canal en vivo');
assert.ok(!auth.includes('debe_cambiar_clave') && !auth.includes('totp'), 'Sin cambio obligatorio ni dos pasos');
assert.ok(!server.includes('/api/login/2fa') && !leer('src/routes/varios.mjs').includes('/perfil/2fa'), 'Sin rutas de dos pasos');
const m40 = leer('src/migrations/040_seguridad_sin_cambio_obligatorio_impar.sql');
assert.ok(m40.includes('DROP TRIGGER IF EXISTS usuarios_alta_clave_impar') && m40.includes('SET debe_cambiar_clave=FALSE') && !m40.includes('debe_cambiar_clave := TRUE'));

assert.ok(server.includes("process.env.CORS_ORIGIN.split(',')") && server.includes(': false, credentials: true'), 'La API no acepta llamadas desde otros sitios');
assert.ok(server.includes("skipSuccessfulRequests: true") && server.includes("app.use('/api', rateLimit("), 'Frenos de solicitudes');
assert.ok(server.includes("sandbox\");") && server.includes("!/\\.pdf$/i.test(ruta)") && server.includes('Permissions-Policy'), 'Archivos subidos aislados');
assert.ok(server.includes("app.post('/api/sesion/cerrar-todas'") && leer('public/js/seguridad.js').includes('/sesion/cerrar-todas'));
assert.ok(!leer('public/js/app.js').includes('pedirCodigoLogin') && !leer('public/js/app.js').includes('forzarCambioClave'));
assert.ok(auth.includes("typeof usuario !== 'string'") && auth.includes("p.uso === 'canal' && "), 'Datos validados y pase exclusivo del canal en vivo');
assert.ok(server.includes('app.use(soloServidorWeb)') && server.includes("app.use('/media', exigirFirmaMedia, express.static(") && server.includes('app.use(firmarRespuestas)') && server.includes("process.on('unhandledRejection'"));
assert.ok(!leer('public/js/app.js').includes('stream?token=${encodeURIComponent(S.token)}'), 'La sesión no viaja en la dirección');

/* Permisos comprobados en el servidor */
const contactos = leer('src/routes/contactos.mjs');
assert.ok(contactos.includes('s.para_id !== req.user.id') && contactos.includes("s.estado !== 'pendiente'") && contactos.includes('VISIBLES_AJENOS'));
assert.equal((leer('src/routes/varios.mjs').match(/await grupoDe\(req, id\)/g) || []).length, 2, 'Grupos internos: solo sus miembros');
assert.ok(leer('src/routes/canales.mjs').includes('req.esAdmin ? e.qr : null') && !/canal:qr'[^)]*qr:/.test(leer('src/channels/baileys.mjs')), 'QR solo para administración');
assert.ok(leer('src/core.mjs').includes('usuario_login,usuario_id') && leer('src/migrations/050_auditoria_usuario_impar.sql').includes('usuario_login'));
assert.ok(!/SIP_(SERVIDOR|USUARIO)=\S/.test(leer('pasarela-telefono/pasarela.env.ejemplo')), 'Sin datos reales de la central');
console.log('✔ IMPAR: bloqueo por intentos, sesiones revocables, permisos, adjuntos firmados y archivos aislados (sin dos pasos ni cambio obligatorio).');
