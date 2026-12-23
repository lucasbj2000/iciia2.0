// IMPAR: experiencia visual — hojas de papel, urgencia, pilas, Ctrl+K, barra inferior, gestos, foco, Inicio y sala día/noche.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const leer = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const exp = leer('public/js/experiencia.js'), neg = leer('public/js/negociaciones.js'), app = leer('public/js/app.js'), ficha = leer('public/js/ficha.js'), css = leer('public/experiencia.css');
assert.ok(neg.includes('card hoja-papel') && neg.includes('urgencia(n)') && neg.includes('class="col-pila"'), 'Hojas, urgencia y pilas');
assert.ok(neg.includes('gestosTarjeta(el, id)') && neg.includes("if (destino === 'ganado') sellar("), 'Gestos y sello de venta');
assert.ok(exp.includes("e.key.toLowerCase() === 'k'") && exp.includes("id = 'barra-movil'") && exp.includes('export async function siguienteEnEspera'), 'Ctrl+K, barra inferior y siguiente cliente');
assert.ok(!exp.includes('import(' + "'./app" + '.js'), 'No crea una segunda copia de la app');
assert.ok(!/onclick="/.test(exp), 'Sin código en línea (lo bloquea la política de seguridad)');
assert.ok(app.includes("S.vista = 'inicio'") && app.includes("new Event('impar:cliente-nuevo')") && app.includes("new Event('impar:vista')"), 'Inicio al entrar y eventos');
assert.ok(ficha.includes('id="f-foco"') && ficha.includes('class="ficha-hoja"') && ficha.includes("chipsTeclado('msg')"), 'Modo foco, hoja del cliente y fichas sobre el teclado');
assert.ok(leer('public/js/sala-control.js').includes('raiz.dataset.momento'), 'Sala con la hora del día');
assert.ok(css.includes('prefers-reduced-motion') && css.includes('body.modal-open #barra-movil') && leer('public/index.html').includes('/experiencia.css?v='), 'Estilos cargados y movimiento reducido respetado');
assert.ok(ficha.includes('hojaAccionesHTML(n)') && ficha.includes('cuerpo.departamento = JSON.parse') && leer('src/routes/negociaciones.mjs').includes('departamento?.sucursal'), 'Transferir a persona o departamento y cerrar desde la hoja');
console.log('✔ IMPAR: experiencia visual (papel, urgencia, Ctrl+K, móvil de pulgar, foco, Inicio y sala día/noche).');

// El inicio cuenta como «esperando respuesta» a los nuevos contactos sin responder,
// igual que el tablero (caso: cliente nuevo 3 h sin respuesta y el inicio decía «Nadie esperando»).
{
  const { readFileSync: leer } = await import('node:fs');
  const exp = leer(new URL('../public/js/experiencia.js', import.meta.url), 'utf8');
  const { default: assertNI } = await import('node:assert/strict');
  assertNI.match(exp, /export const esperaRespuesta = n => n\.etapa === 'nuevo' \|\| n\.etapa === 'espera';/);
  assertNI.match(exp, /const espera = base\.filter\(esperaRespuesta\)/);
  const tarjeta = leer(new URL('../public/js/tarjeta-impar.js', import.meta.url), 'utf8');
  assertNI.match(tarjeta, /if \(n\.etapa !== 'nuevo' && n\.etapa !== 'espera'\) return null;/, 'el tablero usa el mismo criterio');
  console.log('✔ IMPAR: el inicio cuenta los nuevos contactos sin responder como clientes esperando.');
}
