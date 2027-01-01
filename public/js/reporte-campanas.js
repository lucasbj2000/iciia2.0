/* IMPAR · Reporte de campañas: quiénes entraron con el mensaje automático de una campaña
   (por ejemplo «Mas info de GREEN FRIDAY») o desde un anuncio de Meta. */
import { $, $$, esc, S, get, gs, fd, fdate, etapa, bajar, celdaCSV, vacio, toast } from './core.js';
import { fichaNeg } from './ficha.js';
import { ic } from './iconos.js';

let TEXTO = '';
const montoDe = n => n.etapa === 'ganado' ? Number(n.monto_cierre || n.valor || 0) : 0;
const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;

export function seccionCampanas() {
  return `<section class="card-box rep-card" id="rep-campanas"><h3>Campañas</h3>
    <p class="rep-nota">Escribí el mensaje automático con el que entran los clientes de la campaña (el texto del botón del anuncio). Se cuentan todos los que lo enviaron en el período elegido arriba.</p>
    <form class="rep-filtros rc-form" id="rc-form">
      <input id="rc-texto" type="search" placeholder="Ej.: Mas info de GREEN FRIDAY" value="${esc(TEXTO)}" aria-label="Mensaje de la campaña" maxlength="120">
      <button class="btn sm" type="submit">Ver campaña</button>
    </form>
    <div id="rc-res"></div></section>`;
}

export function montarCampanas({ desde, hasta }) {
  const form = $('#rc-form'); if (!form) return;
  const res = $('#rc-res');
  const cargar = async () => {
    TEXTO = $('#rc-texto').value.trim();
    res.innerHTML = '<p class="rep-nota">Buscando…</p>';
    let d;
    try { d = await get(`/reportes/campanas?desde=${desde}&hasta=${hasta}&texto=${encodeURIComponent(TEXTO)}`); }
    catch (e) { res.innerHTML = ''; toast(e.message, 'bad', 'Campañas'); return; }
    res.innerHTML = TEXTO ? resultado(d) : sugerencias(d);
    $$('[data-rc-sug]', res).forEach(b => b.onclick = () => { $('#rc-texto').value = b.dataset.rcSug; cargar(); });
    $$('[data-neg]', res).forEach(el => {
      el.onclick = () => fichaNeg(el.dataset.neg);
      el.onkeydown = e => { if (e.key === 'Enter') fichaNeg(el.dataset.neg); };
    });
    const ex = $('#rc-export', res);
    if (ex) ex.onclick = () => exportar(d);
  };
  form.onsubmit = e => { e.preventDefault(); cargar(); };
  cargar();
}

function sugerencias(d) {
  const s = d.sugerencias || [];
  if (!s.length) return `<p class="rep-nota">No hay mensajes repetidos en el período. Escribí el texto de la campaña para buscarlo.</p>`;
  return `<p class="rep-nota">Mensajes con los que más clientes empezaron a escribir en el período. Tocá uno para ver su campaña:</p>
    <div class="rc-sugs">${s.map(x => `<button type="button" class="rc-sug" data-rc-sug="${esc(x.ejemplo)}">${esc(x.ejemplo)} <b>${x.veces}</b></button>`).join('')}</div>`;
}

function resultado(d) {
  const ns = d.negociaciones || [];
  if (!ns.length) return vacio('⌕', 'Nadie entró con ese mensaje en el período', 'Revisá el texto o elegí un período más largo arriba.');
  const gan = ns.filter(n => n.etapa === 'ganado'), monto = gan.reduce((s, n) => s + montoDe(n), 0);
  const cer = ns.filter(n => n.etapa === 'cerrado').length, abiertas = ns.length - gan.length - cer;
  const nuevos = ns.filter(n => n.nueva).length;
  const porSuc = Object.entries(ns.reduce((m, n) => { const k = n.sucursal || 'Sin sucursal'; (m[k] ||= { t: 0, g: 0, $: 0 }); m[k].t++; if (n.etapa === 'ganado') { m[k].g++; m[k].$ += montoDe(n); } return m; }, {}))
    .sort((a, b) => b[1].t - a[1].t);
  return `<div class="rep-cifras rc-cifras">
      <div class="rep-cifra"><span class="rep-et">Ingresaron</span><b>${ns.length}</b><span class="rep-delta">${nuevos} negociaciones nuevas</span></div>
      <div class="rep-cifra"><span class="rep-et">Ganadas</span><b>${gan.length}</b><span class="rep-delta">${pct(gan.length, ns.length)}% de conversión</span></div>
      <div class="rep-cifra"><span class="rep-et">Monto cerrado</span><b>${gs(monto)}</b></div>
      <div class="rep-cifra"><span class="rep-et">Abiertas · sin venta</span><b>${abiertas} · ${cer}</b></div>
    </div>
    <div class="rep-tabla-scroll medio"><table class="rep-tabla"><thead><tr><th>Sucursal</th><th class="num">Ingresaron</th><th class="num">Ganadas</th><th class="num">Monto</th></tr></thead>
      <tbody>${porSuc.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.t}</td><td class="num">${v.g}</td><td class="num">${gs(v.$)}</td></tr>`).join('')}</tbody></table></div>
    <div class="rc-barra"><p class="rep-nota">${ns.length} ${ns.length === 1 ? 'cliente' : 'clientes'} con «${esc(d.texto)}» del ${esc(d.desde)} al ${esc(d.hasta)}</p>
      <button class="btn ghost sm" id="rc-export">⭳ Exportar CSV</button></div>
    <div class="rep-tabla-scroll alto"><table class="rep-tabla"><thead><tr><th>Ingresó</th><th>Cliente</th><th class="hide-m">Teléfono</th><th>Etapa</th>
      <th class="hide-m">Sucursal</th><th class="hide-m">Responsable</th><th class="num">Monto</th></tr></thead>
      <tbody>${ns.slice(0, 300).map(n => `<tr class="rep-click" data-neg="${n.id}" tabindex="0"><td>${fd(n.ingreso)}</td><td><b>${esc(n.cliente)}</b></td>
        <td class="hide-m">${esc(n.tel || '—')}</td>
        <td><span class="rep-etapa"><i class="rep-sw" style="background:${esc(etapa(n.etapa).color)}"></i>${esc(etapa(n.etapa).nombre)}</span></td>
        <td class="hide-m">${esc(n.sucursal || '—')}</td><td class="hide-m">${esc(n.agente_nombre || '—')}</td>
        <td class="num">${n.etapa === 'ganado' ? `<b>${gs(montoDe(n))}</b>` : '—'}</td></tr>`).join('')}</tbody></table></div>
    ${ns.length > 300 ? '<p class="rep-nota">Se muestran los 300 más recientes; exportá para ver todos.</p>' : ''}`;
}

function exportar(d) {
  const head = ['ingreso', 'cliente', 'telefono', 'etapa', 'sucursal', 'responsable', 'linea', 'monto_cierre', 'motivo', 'via'];
  const filas = (d.negociaciones || []).map(n => [fdate(n.ingreso), n.cliente, n.tel, etapa(n.etapa).nombre, n.sucursal, n.agente_nombre || '',
    n.linea, montoDe(n), n.motivo || '', n.via === 'anuncio' ? 'Anuncio de Meta' : 'Mensaje automático']
    .map(v => celdaCSV(v).replace(/;/g, ',')).join(';'));
  const nombre = String(d.texto).normalize('NFD').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  bajar(`campana_${nombre}_${d.desde}_a_${d.hasta}.csv`, [head.join(';'), ...filas].join('\n'));
  toast('Campaña exportada', 'ok');
}
