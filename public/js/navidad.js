/* IMPAR · Temporada navideña: «imprenta navideña».
   Árbol de papel plegado que se arma solo, confeti de perforadora, banderines de papel,
   tira de impresora con el saludo, esquineros de corte en rojo y verde y lluvia de confeti al ganar.
   Activa del 1 de diciembre al 6 de enero. Se apaga en Administración → Funciones ON/OFF
   («Decoración navideña»). Sin movimiento si «Efectos visuales» está apagado o el equipo pide menos movimiento. */
import { $, $$, S } from './core.js';

const CLAVE = 'impar-navidad';
const COLORES = ['#73BC45', '#D9413A', '#F2C14E', '#FFFFFF', '#3D7A1F'];

function hoyAsuncion(fecha = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(fecha);
  const v = t => Number(p.find(x => x.type === t).value);
  return { y: v('year'), m: v('month'), d: v('day') };
}
export function enTemporada(fecha = new Date()) {
  const { m, d } = hoyAsuncion(fecha);
  return m === 12 || (m === 1 && d <= 6);
}
export function cuentaRegresiva(fecha = new Date()) {
  const { y, m, d } = hoyAsuncion(fecha);
  const hoy = Date.UTC(y, m - 1, d);
  const dias = (mm, dd, yy = y) => Math.round((Date.UTC(yy, mm - 1, dd) - hoy) / 86400000);
  if (m === 12 && d < 24) return `Faltan ${dias(12, 25)} días para Navidad`;
  if (m === 12 && d === 24) return 'Mañana es Navidad';
  if (m === 12 && d === 25) return '¡Feliz Navidad!';
  if (m === 12 && d === 31) return 'Mañana empieza el año nuevo';
  if (m === 12) return `Faltan ${dias(1, 1, y + 1)} días para el año nuevo`;
  if (m === 1 && d === 1) return '¡Feliz año nuevo!';
  return `¡Feliz ${y}!`;
}

const activa = () => {
  if (new URLSearchParams(location.search).has('navidad')) return true; // vista previa
  if (!enTemporada()) return false;
  if (S.empresa) return S.empresa.flags?.navidad !== false;
  try { return localStorage.getItem(CLAVE) !== '0'; } catch { return true; }
};
const quieto = () => document.body.classList.contains('fx-off') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const azar = (a, b) => a + Math.random() * (b - a);

/* ---------- piezas ---------- */
/** Árbol de papel plegado: cuatro pisos que se despliegan de abajo hacia arriba y una estrella con marca de registro. */
export function arbol(cls = '') {
  const pisos = [[30, 90, 40], [62, 136, 58], [104, 186, 76], [150, 234, 94]];
  const bolas = [[84, 80, 'r'], [116, 122, 'o'], [72, 166, 'o'], [128, 172, 'r'], [100, 150, 'b'], [60, 222, 'r'], [140, 216, 'b'], [100, 204, 'o']];
  return `<svg class="nv-arbol ${cls}" viewBox="0 0 200 262" aria-hidden="true" focusable="false">
    <rect class="nv-tronco" x="88" y="230" width="24" height="28" rx="3"/>
    ${pisos.reverse().map(([a, b, w], i) => `<g class="nv-piso" style="--i:${i}">
      <path class="nv-hoja-luz" d="M100 ${a}L${100 - w} ${b}H100Z"/><path class="nv-hoja-sombra" d="M100 ${a}L${100 + w} ${b}H100Z"/>
      <path class="nv-pliegue" d="M100 ${a}L${100 - w / 2} ${b}M100 ${a}L${100 + w / 2} ${b}"/></g>`).join('')}
    <path class="nv-guirnalda-arbol" d="M70 112Q100 128 128 106M58 160Q100 182 142 152M48 208Q100 232 152 200"/>
    ${bolas.map(([x, y, c], i) => `<circle class="nv-bolita nv-${c}" cx="${x}" cy="${y}" r="5.5" style="--i:${i}"/>`).join('')}
    <g class="nv-estrella"><circle class="nv-registro" cx="100" cy="22" r="17"/><path class="nv-registro" d="M100 0V44M78 22H122"/>
      <path class="nv-punta" d="M100 7l4.4 9 9.9 1.4-7.2 7 1.7 9.8-8.8-4.6-8.8 4.6 1.7-9.8-7.2-7 9.9-1.4Z"/></g>
  </svg>`;
}

function banderines() {
  const xs = [10, 38, 66, 94, 122, 150, 178, 206];
  const col = ['v', 'r', 'b', 'o'];
  const y = x => { const t = x / 220; return 4 + 30 * t * (1 - t); };
  return `<svg class="nv-banderines" viewBox="0 0 220 44" aria-hidden="true" focusable="false">
    <path class="nv-cordel" d="M0 4Q110 34 220 4"/>
    ${xs.map((x, i) => `<path class="nv-bandera nv-${col[i % 4]}" style="--i:${i}" d="M${x - 10} ${y(x - 10)}L${x + 10} ${y(x + 10)}L${x} ${y(x) + 22}Z"/>`).join('')}
  </svg>`;
}

function adornosColgantes() {
  return `<div class="nv-colgantes" aria-hidden="true">${[['18%', 120, 'r'], ['46%', 190, 'v'], ['74%', 90, 'o']].map(([x, largo, c], i) =>
    `<span class="nv-colgante nv-${c}" style="--x:${x};--l:${largo}px;--i:${i}"><i></i></span>`).join('')}</div>`;
}

/** Confeti de perforadora que cae. Con menos movimiento queda quieto y repartido. */
function confeti(cantidad, { min = 5, max = 10 } = {}) {
  let h = '';
  for (let i = 0; i < cantidad; i++) {
    const c = COLORES[i % COLORES.length], t = Math.round(azar(min, max)), d = azar(9, 18);
    h += `<span class="nv-punto" style="--x:${azar(0, 100).toFixed(1)}%;--y:${azar(0, 100).toFixed(1)}%;--t:${t}px;--c:${c};--d:${d.toFixed(1)}s;--r:${(-d * Math.random()).toFixed(1)}s;--s:${azar(2.4, 4.2).toFixed(1)}s;--a:${Math.round(azar(10, 34))}px"><i></i></span>`;
  }
  return `<div class="nv-confeti" aria-hidden="true">${h}</div>`;
}

const tira = txt => `<div class="nv-tira" aria-hidden="true"><div class="nv-tira-mov">${`<span>${txt}</span>`.repeat(4)}</div></div>`;

/** Ráfaga de confeti de papel desde un punto (ventas ganadas y botones principales). */
export function rafaga(x, y, { piezas = 38, fuerza = 1 } = {}) {
  if (!activa() || quieto()) return;
  const capa = document.createElement('div'); capa.className = 'nv-rafaga'; capa.setAttribute('aria-hidden', 'true');
  document.body.append(capa);
  let vivos = piezas;
  for (let i = 0; i < piezas; i++) {
    const p = document.createElement('i');
    const ancho = azar(5, 10) * (fuerza < 1 ? .7 : 1);
    p.style.cssText = `left:${x}px;top:${y}px;width:${ancho}px;height:${Math.random() < .5 ? ancho : ancho * .45}px;background:${COLORES[i % COLORES.length]};border-radius:${Math.random() < .45 ? '50%' : '1px'}`;
    capa.append(p);
    const ang = azar(-Math.PI, 0) + azar(-.35, .35), v = azar(90, 230) * fuerza;
    const dx = Math.cos(ang) * v, dy = Math.sin(ang) * v, giro = azar(-540, 540);
    p.animate([
      { transform: 'translate(-50%,-50%) rotate(0)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * .7}px), calc(-50% + ${dy * .7}px)) rotate(${giro * .5}deg)`, opacity: 1, offset: .45 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 160 * fuerza}px)) rotate(${giro}deg)`, opacity: 0 }
    ], { duration: azar(900, 1500), easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => { p.remove(); if (--vivos === 0) capa.remove(); };
  }
}

/* ---------- aplicar ---------- */
function adornarLogin() {
  const login = $('#login');
  if (login && !login.querySelector('.nv-login')) {
    login.insertAdjacentHTML('afterbegin', `<div class="nv-login" aria-hidden="true">${confeti(34)}${adornosColgantes()}${arbol('nv-arbol-login')}</div>`);
  }
  const tarjeta = $('#login .lc-tarjeta');
  if (tarjeta && !tarjeta.querySelector('.nv-tira')) {
    tarjeta.insertAdjacentHTML('afterbegin', tira('¡Felices fiestas! ✦ IMPAR, expertos en papel ✦ Gracias por acompañarnos este año ✦'));
  }
}

function adornarMenu() {
  const brand = $('#app > aside .brand');
  if (brand && !$('#app > aside .nv-banderines-caja')) brand.insertAdjacentHTML('afterend', `<div class="nv-banderines-caja" aria-hidden="true">${banderines()}</div>`);
}

/** Inicio: tira que sale de la impresora con el saludo y la cuenta regresiva, y confeti de fondo. */
export function adornarInicio(raiz = document) {
  if (!activa()) return;
  const sec = raiz.querySelector('.section.inicio');
  const cab = sec?.querySelector('.inicio-cab');
  if (!cab || sec.querySelector('.nv-impresora')) return;
  cab.insertAdjacentHTML('afterend', `<div class="nv-impresora" aria-hidden="true"><span class="nv-ranura"></span>
    <div class="nv-hoja-impresa"><span class="nv-arrastre"></span>${arbol('nv-arbol-mini')}
      <p><b>Felices fiestas te desea IMPAR</b><span>${cuentaRegresiva()}</span></p><span class="nv-arrastre"></span></div></div>`);
  sec.insertAdjacentHTML('afterbegin', `<div class="nv-fondo-inicio" aria-hidden="true">${confeti(16, { min: 4, max: 8 })}</div>`);
}

let escuchando = false;
function escuchar() {
  if (escuchando) return; escuchando = true;
  // Venta ganada: lluvia de confeti desde la tarjeta.
  window.addEventListener('impar:ganado', e => {
    const r = e.detail?.el?.getBoundingClientRect?.();
    if (r) { rafaga(r.left + r.width / 2, r.top + 24, { piezas: 60, fuerza: 1.25 }); setTimeout(() => rafaga(r.left + r.width / 2, r.top + 24, { piezas: 30 }), 260); }
  });
  // Botones principales: un pequeño estallido de papel al tocarlos.
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('.btn:not(.ghost):not(.sm):not([disabled])');
    if (b && document.documentElement.classList.contains('nv-navidad')) rafaga(e.clientX, e.clientY, { piezas: 10, fuerza: .45 });
  }, { passive: true });
}

export function aplicarNavidad() {
  const on = activa();
  if (S.empresa) { try { localStorage.setItem(CLAVE, S.empresa.flags?.navidad === false ? '0' : '1'); } catch { /* sin almacenamiento */ } }
  document.documentElement.classList.toggle('nv-navidad', on);
  if (!on) { $$('.nv-login,.nv-tira,.nv-banderines-caja,.nv-impresora,.nv-fondo-inicio').forEach(e => e.remove()); return; }
  adornarLogin();
  adornarMenu();
  adornarInicio();
  escuchar();
}
