#!/usr/bin/env node
/** IMPAR · Ausencias con reemplazo y baja con transferencia (verificación estática del cableado). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const leer = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const core = leer('src/core.mjs'), aus = leer('src/ausencias-impar.mjs'), varios = leer('src/routes/varios.mjs');
const admin = leer('src/routes/admin.mjs'), negs = leer('src/routes/negociaciones.mjs'), baja = leer('src/eliminar-usuario-impar.mjs');
const gui = leer('public/js/admin.js'), mig = leer('src/migrations/049_ausencias_impar.sql');

assert.match(mig, /ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ausencia JSONB/);
assert.match(mig, /ausencia_titular_id UUID/);
// Reparto: nunca a alguien ausente; su cliente lo atiende el reemplazo y sigue en su cartera.
assert.match(core, /'u\.ausencia IS NULL'/);
assert.match(core, /import \{ reemplazoDe \} from '\.\/ausencias-impar\.mjs'/);
assert.match(core, /const responsableNuevo = titularAusente\?\.id \|\| agente;/);
assert.match(core, /ausencia_titular_id\)\s*\n\s*VALUES/);
assert.match(core, /const cubre = await reemplazoDe\(empresa\.id, abierta\.agente_id\)/);
assert.match(core, /const cubre = await reemplazoDe\(empresa\.id, enlace\.id\)/);
// Transferencias hacia alguien ausente las recibe su reemplazo.
assert.match(negs, /const cubre = await reemplazoDe\(req\.empresaId, dest\.id\)/);
assert.match(negs, /u\.ausencia IS NULL AND lower\(u\.sucursal\)/);
// Regreso automático al marcar Disponible u Ocupado, sea la fecha que sea.
assert.match(aus, /ESTADOS_DE_REGRESO = \['disponible', 'ocupado'\]/);
assert.match(varios, /regresoPorDisponibilidad\(req\.empresaId, req\.user\.id, estado/);
assert.match(aus, /n\.ausencia_titular_id=\$2 AND n\.etapa <> ALL\(\$3\)/);
// Administración: registrar y terminar.
assert.match(admin, /r\.post\('\/usuarios\/:id\/ausencia', requiere\('admin'\)/);
assert.match(admin, /r\.delete\('\/usuarios\/:id\/ausencia', requiere\('admin'\)/);
assert.match(gui, /data-aus="\$\{u\.id\}"/);
assert.match(gui, /data-aus-fin="\$\{u\.id\}"/);
// Baja: solo las negociaciones abiertas cambian de dueño.
assert.match(baja, /AND agente_id=\$2 AND etapa NOT IN \('ganado','cerrado'\)"\);/);
assert.match(baja, /ausencia=NULL/);
console.log('✔ IMPAR: ausencias con reemplazo y baja con transferencia cableadas');
