/* IMPAR · Adjuntos con enlace firmado que vence.
   Las direcciones se guardan sin firma; se firman al responder (y al enviarlas a Meta) y se comprueban al abrirlas.
   Un enlace reenviado o filtrado deja de servir entre 1 y 2 días después. */
import crypto from 'node:crypto';

const DIA = 86400000;
const RUTA = /^\/media\/([0-9a-f-]{36})\/([\w.-]{1,160})$/i;
const clave = () => crypto.createHash('sha256').update('adjuntos:' + String(process.env.JWT_SECRET || '')).digest();
const firma = (ruta, vence) => crypto.createHmac('sha256', clave()).update(`${ruta}|${vence}`).digest('base64url').slice(0, 32);

/** El enlace cambia una vez por día: el navegador puede reutilizar lo que ya descargó. */
export function firmarMedia(ruta, ahora = Date.now()) {
  const limpia = quitarFirma(ruta);
  if (!RUTA.test(limpia)) return ruta;
  const vence = (Math.floor(ahora / DIA) + 2) * DIA / 1000;
  return `${limpia}?v=${vence}&f=${firma(limpia, vence)}`;
}
export const quitarFirma = ruta => typeof ruta === 'string' && ruta.startsWith('/media/') ? ruta.split('?')[0] : ruta;
export function firmaMediaValida(ruta, vence, f, ahora = Date.now()) {
  if (!RUTA.test(ruta) || !/^\d{10}$/.test(String(vence || '')) || typeof f !== 'string' || Number(vence) * 1000 < ahora) return false;
  const a = Buffer.from(f), b = Buffer.from(firma(ruta, vence));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/** Firma las direcciones de adjuntos de todas las respuestas JSON del CRM. */
export function firmarRespuestas(_req, res, next) {
  const enviar = res.send;
  res.send = function (cuerpo) {
    if (typeof cuerpo === 'string' && cuerpo.includes('"/media/') && /json/.test(String(res.get('Content-Type') || '')))
      cuerpo = cuerpo.replace(/"(\/media\/[0-9a-f-]{36}\/[\w.-]{1,160})"/gi, (_t, ruta) => `"${firmarMedia(ruta)}"`);
    return enviar.call(this, cuerpo);
  };
  next();
}
/** Antes de entregar un archivo: enlace firmado y vigente. */
export function exigirFirmaMedia(req, res, next) {
  let ruta = '';
  try { ruta = decodeURIComponent(req.baseUrl + req.path); } catch { /* dirección mal formada */ }
  if (firmaMediaValida(ruta, req.query.v, req.query.f)) return next();
  res.set('Cache-Control', 'no-store').status(403).type('txt')
    .send('Este enlace venció o no es válido. Abrí el archivo desde la conversación en el CRM.');
}
