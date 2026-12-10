// Cloud API: los adjuntos se suben a Meta y se envían por id (evita 131053 cuando Meta
// no puede descargar la URL pública). Si la subida falla, se mantiene el envío por enlace.
import assert from 'node:assert/strict';
process.env.DATABASE_URL ||= 'postgres://nadie:nada@127.0.0.1:1/ninguna';
const { subirMediaCloud, mimeParaCloud } = await import('../src/channels/meta.mjs');

const cfg = { token: 'T', phone_number_id: '123' };
const adj = { archivo: 'a.jpg', mime: 'image/jpeg', nombre: 'foto.jpg', url: '/media/emp/a.jpg' };
const llamadas = [];
const fetchOk = async (url, op) => { llamadas.push([url, op]); return { ok: true, json: async () => ({ id: 'MID-1' }) }; };
const leer = async ruta => { assert.match(ruta, /emp[\\/]a\.jpg$/); return Buffer.from('jpg'); };

assert.equal(await subirMediaCloud(cfg, adj, 'image', { leer, fetchFn: fetchOk }), 'MID-1');
assert.match(llamadas[0][0], /\/123\/media$/);
assert.equal(llamadas[0][1].headers.Authorization, 'Bearer T');
assert.equal(llamadas[0][1].body.get('type'), 'image/jpeg');
// Segunda vez: reutiliza el id, sin volver a subir.
assert.equal(await subirMediaCloud(cfg, adj, 'image', { leer, fetchFn: fetchOk }), 'MID-1');
assert.equal(llamadas.length, 1);

// Rechazo de Meta o archivo inexistente → null (se envía por enlace como antes).
const fetchMal = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'x' } }) });
assert.equal(await subirMediaCloud(cfg, { ...adj, archivo: 'b.jpg', url: '/media/emp/b.jpg' }, 'image', { leer: async () => Buffer.from('x'), fetchFn: fetchMal }), null);
assert.equal(await subirMediaCloud(cfg, { ...adj, archivo: 'c.jpg', url: '/media/emp/c.jpg' }, 'image', { leer: async () => { throw new Error('ENOENT'); }, fetchFn: fetchOk }), null);

// Formatos: jpg/pjpeg se normalizan; webp no es imagen válida para WhatsApp.
assert.equal(mimeParaCloud('image/jpg', 'image'), 'image/jpeg');
assert.equal(mimeParaCloud('image/png', 'image'), 'image/png');
assert.equal(mimeParaCloud('image/webp', 'image'), null);
assert.equal(mimeParaCloud('application/pdf', 'document'), 'application/pdf');

console.log('✔ IMPAR · Cloud API: adjuntos subidos a Meta y enviados por id, con respaldo por enlace');
process.exit(0);
