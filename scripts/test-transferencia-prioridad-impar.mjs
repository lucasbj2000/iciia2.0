/** IMPAR · transferencia: vuelve a «Nuevo contacto» y muestra quién transfirió a quién hasta el cierre. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const leer = r => readFileSync(new URL('../' + r, import.meta.url), 'utf8');
const rutas = leer('src/routes/negociaciones.mjs');
const ruta = rutas.slice(rutas.indexOf("r.post('/:id/transferir'"), rutas.indexOf("r.patch('/:id/bot'"));
assert.match(ruta, /const aNuevo = !esEtapaTerminal\(n\.etapa\)/, 'solo las abiertas vuelven a Nuevo contacto');
assert.match(ruta, /etapa=CASE WHEN \$7 THEN 'nuevo' ELSE etapa END/);
assert.match(ruta, /entrada_etapa=CASE WHEN \$7 THEN now\(\)/, 'el plazo de respuesta arranca de nuevo para quien la recibe');
assert.match(ruta, /dest\.id === n\.agente_id\) return res\.status\(409\)/, 'no transferir a quien ya la tiene');
assert.match(rutas, /CASE WHEN n\.etapa NOT IN \('ganado','cerrado'\) THEN \(\s*SELECT json_build_object\('de', t\.de_nombre, 'a', t\.a_nombre/, 'el tablero trae la transferencia vigente solo si está abierta');
const tablero = leer('public/js/negociaciones.js');
assert.match(tablero, /const trVigente = n\.transferencia && !\['ganado', 'cerrado'\]\.includes\(n\.etapa\)/);
assert.match(tablero, /if \(trVigente\) chips\.unshift\(/, 'la transferencia va primera en la tarjeta');
const ficha = leer('public/js/ficha.js');
assert.match(ficha, /trf && !cerrada \? `<span class="meta-item meta-trf"/, 'la ficha la muestra arriba mientras esté abierta');
console.log('✓ Transferencia: vuelve a Nuevo contacto y muestra de quién a quién hasta el cierre');
