/** IMPAR: los avisos <status> de WhatsApp se confirman para que la sesión no quede «sorda». */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { ackEstado, confirmarAvisosEstado } from '../src/wa-estado-ack.mjs';

// La confirmación replica la de Baileys 7 (buildAckStanza) para la clase status.
assert.deepEqual(
  ackEstado({ tag: 'status', attrs: { id: 'ABC', from: 'status@broadcast', participant: '1@lid', type: 'text', t: '1' } }),
  { tag: 'ack', attrs: { id: 'ABC', to: 'status@broadcast', class: 'status', participant: '1@lid', type: 'text' } });
assert.deepEqual(ackEstado({ tag: 'status', attrs: { id: 'X', from: 'status@broadcast' } }).attrs,
  { id: 'X', to: 'status@broadcast', class: 'status' });
assert.equal(ackEstado({ tag: 'message', attrs: { id: 'X', from: 'a' } }), null);
assert.equal(ackEstado({ tag: 'status', attrs: { from: 'a' } }), null);
assert.equal(ackEstado(null), null);

// Con un socket de prueba: cada <status> recibe su ack; uno reemplazado no confirma.
const ws = new EventEmitter();
const enviados = [];
let vigente = true, ok = 0, fallas = 0;
const sock = { ws, sendNode: async n => { if (n.attrs.id === 'FALLA') throw new Error('cerrado'); enviados.push(n); } };
const dejar = confirmarAvisosEstado(sock, { vigente: () => vigente, alConfirmar: () => ok++, alFallar: () => fallas++ });
ws.emit('CB:status', { tag: 'status', attrs: { id: 'S1', from: 'status@broadcast' } });
ws.emit('CB:status', { tag: 'status', attrs: { id: 'FALLA', from: 'status@broadcast' } });
await new Promise(r => setTimeout(r, 10));
assert.deepEqual(enviados.map(n => n.attrs.id), ['S1']);
assert.equal(ok, 1); assert.equal(fallas, 1);
vigente = false;
ws.emit('CB:status', { tag: 'status', attrs: { id: 'S2', from: 'status@broadcast' } });
await new Promise(r => setTimeout(r, 10));
assert.equal(enviados.length, 1, 'un socket reemplazado no confirma');
vigente = true; dejar();
ws.emit('CB:status', { tag: 'status', attrs: { id: 'S3', from: 'status@broadcast' } });
await new Promise(r => setTimeout(r, 10));
assert.equal(enviados.length, 1, 'al cerrar se deja de escuchar');
assert.equal(typeof confirmarAvisosEstado({}), 'function', 'sin socket no falla');

// El canal lo usa en cada conexión y deja de escuchar al cerrar.
const ba = readFileSync(new URL('../src/channels/baileys.mjs', import.meta.url), 'utf8');
assert.match(ba, /import \{ confirmarAvisosEstado \} from '\.\.\/wa-estado-ack\.mjs'/);
assert.match(ba, /const dejarDeConfirmar=confirmarAvisosEstado\(sock,\{\s*vigente:\(\)=>S\.sock===sock/);
assert.match(ba, /connection==='close'\)\{[^}]*dejarDeConfirmar\(\)/);
assert.match(ba, /estados_confirmados=\$\{transporte\.estados\}/);
console.log('✔ IMPAR: avisos de estado de WhatsApp confirmados (la sesión no queda sorda).');
