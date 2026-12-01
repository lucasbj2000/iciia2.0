/** IMPAR · si WhatsApp invalida la vinculación (401), el próximo «Conectar» debe mostrar un QR nuevo. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ba = readFileSync(new URL('../src/channels/baileys.mjs', import.meta.url), 'utf8');
const bloque = ba.slice(ba.indexOf('// 401 implica que WhatsApp invalidó el enlace.'), ba.indexOf("await avisar(canal,'desvinculada');"));
assert.ok(bloque.length > 0, 'existe el manejo de sesión invalidada');
assert.match(bloque, /renameSync\(carpetaAuth, apartada\)/, 'aparta la carpeta de credenciales inválidas');
assert.match(bloque, /\.invalidada-\$\{Date\.now\(\)\}/, 'la conserva como respaldo con fecha');
assert.doesNotMatch(bloque, /rmSync\(/, 'nunca la borra');
assert.match(bloque, /sesiones\.delete\(id\)/, 'el próximo inicio arranca limpio y genera QR');
console.log('✓ Sesión invalidada: se aparta como respaldo y el próximo Conectar genera un QR nuevo');
