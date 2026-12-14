/** IMPAR · WhatsApp normal: confirmación de los avisos de estado (<status>).
 *
 * WhatsApp entrega las actualizaciones de estado de los contactos como una
 * stanza <status> de nivel superior. Mientras no se confirma, el servidor deja
 * de entregar el lote pendiente y todos los mensajes y acuses que vienen detrás:
 * la sesión figura «conectada» pero no recibe nada, y cada ~50 minutos WhatsApp
 * corta el flujo y vuelve a mandar el mismo aviso sin confirmar.
 * Baileys 6.7.24 no la confirma; la versión 7.0.1 agregó ese manejo.
 * Acá solo se confirma la recepción: los estados de los contactos no se usan
 * en el CRM y no se guarda ni se registra su contenido.
 */

/** Stanza <ack> equivalente a la que arma Baileys 7 (buildAckStanza). */
export function ackEstado(node) {
  const a = node?.attrs || {};
  if (node?.tag !== 'status' || !a.id || !a.from) return null;
  const attrs = { id: String(a.id), to: String(a.from), class: 'status' };
  if (a.participant) attrs.participant = String(a.participant);
  if (a.recipient) attrs.recipient = String(a.recipient);
  if (a.type) attrs.type = String(a.type);
  return { tag: 'ack', attrs };
}

/** Escucha los <status> del socket y los confirma. Devuelve una función para dejar de escuchar. */
export function confirmarAvisosEstado(sock, { vigente = () => true, alConfirmar = () => {}, alFallar = () => {} } = {}) {
  const ws = sock?.ws;
  if (!ws?.on || typeof sock?.sendNode !== 'function') return () => {};
  const oyente = node => {
    if (!vigente()) return;
    const ack = ackEstado(node);
    if (!ack) return;
    Promise.resolve().then(() => sock.sendNode(ack)).then(() => alConfirmar(), e => alFallar(e));
  };
  ws.on('CB:status', oyente);
  return () => { try { ws.off?.('CB:status', oyente); } catch { /* socket cerrado */ } };
}
