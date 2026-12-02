/* IMPAR · Temporada navideña.
   Navidad paraguaya.
   - Ingreso: rosetas de ñandutí que caen, encajes en las esquinas y el árbol de papel plegado.
   - Dentro del CRM, un único cambio: al entrar, el logo del menú se vuelve navideño
     (cinta tricolor con escarapela, flores, estrella, acebo con bolas y línea dorada).
     La animación se ve una vez por sesión; después el logo queda decorado.
   Activa del 1 de diciembre al 6 de enero. Se apaga en Administración → Funciones ON/OFF
   («Decoración navideña»). Sin movimiento si «Efectos visuales» está apagado o el equipo pide menos movimiento. */
import { $, $$, S } from './core.js';

const CLAVE = 'impar-navidad';
const VISTO = 'impar-logo-navidad-visto';

function hoyAsuncion(fecha = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(fecha);
  const v = t => Number(p.find(x => x.type === t).value);
  return { m: v('month'), d: v('day') };
}
export function enTemporada(fecha = new Date()) {
  const { m, d } = hoyAsuncion(fecha);
  return m === 12 || (m === 1 && d <= 6);
}

const activa = () => {
  if (!enTemporada()) return false;
  if (S.empresa) return S.empresa.flags?.navidad !== false;
  try { return localStorage.getItem(CLAVE) !== '0'; } catch { return true; }
};
const azar = (a, b) => a + Math.random() * (b - a);

/* ---------- piezas ---------- */
const BRAZO = 'M0 0V-42M0-17L-11-28M0-17L11-28M0-30L-7-38M0-30L7-38';
const copo = () => `<svg class="nv-copo-svg" viewBox="-50 -50 100 100" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">${
  [0, 60, 120, 180, 240, 300].map(r => `<path transform="rotate(${r})" d="${BRAZO}"/>`).join('')}</g><circle r="7" fill="currentColor"/></svg>`;

/** Copos que caen sobre el ingreso. Con menos movimiento quedan quietos y repartidos. */
function nieve(cantidad) {
  let h = '';
  for (let i = 0; i < cantidad; i++) {
    const d = azar(11, 22);
    h += `<span class="nv-copo" style="--x:${azar(0, 100).toFixed(1)}%;--y:${azar(0, 100).toFixed(1)}%;--t:${Math.round(azar(12, 30))}px;--d:${d.toFixed(1)}s;--r:${(-d * Math.random()).toFixed(1)}s;--o:${azar(.35, .8).toFixed(2)};--g:${Math.round(azar(0, 360))}deg;--a:${Math.round(azar(14, 40))}px">${i % 3 ? nanduti() : copo()}</span>`;
  }
  return `<div class="nv-nieve" aria-hidden="true">${h}</div>`;
}

/** Árbol de papel plegado: cuatro pisos que se despliegan y una estrella con marca de registro. */
function arbol() {
  const pisos = [[30, 90, 40], [62, 136, 58], [104, 186, 76], [150, 234, 94]];
  const bolas = [[84, 80, 'r'], [116, 122, 'o'], [72, 166, 'o'], [128, 172, 'r'], [100, 150, 'b'], [60, 222, 'r'], [140, 216, 'b'], [100, 204, 'o']];
  return `<svg class="nv-arbol" viewBox="0 0 200 262" aria-hidden="true" focusable="false">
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

/* ---------- Navidad paraguaya ---------- */
/** Roseta de ñandutí: rayos, anillos y borde festoneado. */
export function nanduti(cls = '') {
  const rayos = Array.from({ length: 24 }, (_, i) => `<path transform="rotate(${i * 15})" d="M0-8V-46"/>`).join('');
  const petalos = Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30})" d="M0-14C6-20 6-28 0-34C-6-28-6-20 0-14Z"/>`).join('');
  const festón = Array.from({ length: 24 }, (_, i) => `<path transform="rotate(${i * 15})" d="M-6-44Q0-52 6-44"/>`).join('');
  return `<svg class="nv-nanduti ${cls}" viewBox="-54 -54 108 108" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-linecap="round">
    <g stroke-width="1.2">${rayos}</g><g stroke-width="1.6">${petalos}</g><circle r="8" stroke-width="2"/><circle r="38" stroke-width="1.3" stroke-dasharray="2 3"/>
    <circle r="44" stroke-width="1.4"/><g stroke-width="1.6">${festón}</g><circle r="3" fill="currentColor"/></g></svg>`;
}

/* Coordenadas sobre la imagen del logo (678 × 302): letras entre y 5 y 165, pieza gris en x 10–125, y 185–240. */
const CINTA = 'M-16 54C26 30 78 4 132-2C262-16 420-24 560-16C622-12 662 10 694 58';
const flor = (x, y, s, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${
  [0, 72, 144, 216, 288].map(a => `<ellipse class="nv-petalo" rx="7" ry="13" transform="rotate(${a}) translate(0 -11)"/>`).join('')}<circle class="nv-flor-centro" r="5"/></g>`;
const hoja = (x, y, r, s = 1) => `<path class="nv-hoja" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0C10-12 30-14 44-6C30 2 12 6 0 0Z"/><path class="nv-nervio" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M2 0Q22-5 42-6"/>`;

/** Capa de atrás: la cinta tricolor pasa por detrás de las letras. */
function logoAtras() {
  return `<svg class="nv-logo nv-logo-atras" viewBox="0 0 678 302" aria-hidden="true" focusable="false"><g class="nv-cinta">
    <path class="nv-cinta-cola" d="M-16 54l-14 34 16-6 8 14 8-38Z"/><path class="nv-cinta-cola" d="M694 58l12 36-15-7-9 13-4-38Z"/>
    <path class="nv-cinta-oro" d="${CINTA}" transform="translate(0 -6)"/><path class="nv-cinta-r" d="${CINTA}"/>
    <path class="nv-cinta-b" d="${CINTA}" transform="translate(0 8)"/><path class="nv-cinta-a" d="${CINTA}" transform="translate(0 16)"/>
    <path class="nv-cinta-oro" d="${CINTA}" transform="translate(0 22)"/></g></svg>`;
}

/** Capa de adelante: escarapela, flores, estrella, acebo con bolas y línea dorada. */
function logoNavidad() {
  return `<svg class="nv-logo" viewBox="0 0 678 302" aria-hidden="true" focusable="false">
    <path class="nv-trazo-oro" d="M214 322C318 312 446 310 604 300"/>
    <g class="nv-ramo nv-ramo-izq">${hoja(300, -12, 200, 1.05)}${hoja(296, -6, 160, .9)}${hoja(262, -24, 230, .8)}${flor(282, -20, .95, 10)}${flor(250, -4, .7, -20)}</g>
    <g class="nv-ramo nv-ramo-der">${hoja(366, -12, -20, 1.05)}${hoja(370, -6, 20, .9)}${hoja(404, -24, -50, .8)}${flor(384, -20, .95, -10)}${flor(416, -4, .7, 20)}</g>
    <g transform="translate(333 -14)"><g class="nv-escarapela">
      <circle class="nv-esc-rojo" r="31"/><circle class="nv-esc-plisado" r="25"/><circle class="nv-esc-blanco" r="18"/><circle class="nv-esc-azul" r="8"/></g></g>
    <g transform="translate(560 -26)"><g class="nv-estrella-py">
      <path class="nv-rayo" d="M0-46L5-5 46 0 5 5 0 46-5 5-46 0-5-5Z"/><path class="nv-rayo nv-rayo-2" d="M0-26L3-3 26 0 3 3 0 26-3 3-26 0-3-3Z" transform="rotate(45)"/>
      <circle class="nv-destello-centro" r="6"/></g></g>
    <g transform="translate(120 226)">
      <g class="nv-bola-colgante" style="--i:0"><line x1="-6" y1="0" x2="-40" y2="34"/><circle class="nv-bola-roja" cx="-44" cy="54" r="21"/>${nanduti('nv-nanduti-bola').replace('<svg ', '<svg x="-60" y="38" width="32" height="32" ')}</g>
      <g class="nv-bola-colgante" style="--i:1"><line x1="2" y1="0" x2="-8" y2="26"/><circle class="nv-bola-oro" cx="-8" cy="42" r="15"/></g>
      <g class="nv-acebo-py">${hoja(-2, -2, 200, .8)}${hoja(4, -2, -20, .8)}${hoja(0, -4, -95, .7)}
        <circle class="nv-baya" cx="-6" cy="-8" r="6"/><circle class="nv-baya" cx="6" cy="-10" r="6"/><circle class="nv-baya" cx="0" cy="0" r="6"/></g>
    </g>
  </svg>`;
}

/* ---------- Diseño «guirnalda»: pino, piñas, acebo, moño dorado y estrella ---------- */
export const DISENO = 'guirnalda'; // 'guirnalda' | 'paraguaya'

/** Rama de pino: tallo curvo con agujas a ambos lados. */
function rama(x0, y0, x1, y1, curva = 0, largo = 17) {
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 + curva;
  const pt = t => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t * t * y1];
  let oscuro = '', claro = '';
  const pasos = Math.max(8, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3.4));
  for (let i = 1; i <= pasos; i++) {
    const t = i / pasos, [x, y] = pt(t), [xa, ya] = pt(Math.max(0, t - .02));
    const ang = Math.atan2(y - ya, x - xa), l = largo * (1 - t * .45);
    for (const lado of [-1, 1]) {
      const a = ang + lado * 0.95;
      const seg = `M${x.toFixed(1)} ${y.toFixed(1)}L${(x + Math.cos(a) * l).toFixed(1)} ${(y + Math.sin(a) * l).toFixed(1)}`;
      if ((i + (lado > 0 ? 1 : 0)) % 3) oscuro += seg; else claro += seg;
    }
  }
  return `<path class="nv-tallo" d="M${x0} ${y0}Q${mx} ${my} ${x1} ${y1}"/><path class="nv-aguja" d="${oscuro}"/><path class="nv-aguja-luz" d="${claro}"/>`;
}
const pina = (x, y, r = 0, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><ellipse class="nv-pina" rx="11" ry="15"/>${
  [[-5, -8], [3, -9], [-7, -1], [1, -2], [7, -3], [-4, 6], [4, 5], [0, 12]].map(([a, b]) => `<path class="nv-escama" d="M${a - 4} ${b}q4 4 8 0"/>`).join('')}</g>`;
const acebo = (x, y, r, s = 1) => `<path class="nv-acebo-hoja" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0l6-5 3 3 6-5 3 4 7-4 1 6 6 1-6 5 4 4-7 2 1 6-7-3-3 5-4-5-5 3-1-6-6-1 4-4Z"/>`;
const bayas = (x, y, s = 1) => `<g class="nv-bayas" transform="translate(${x} ${y}) scale(${s})"><circle class="nv-baya" cx="-6" cy="2" r="6.5"/><circle class="nv-baya" cx="6" cy="0" r="6.5"/><circle class="nv-baya" cx="0" cy="-8" r="6.5"/>
  <circle class="nv-baya-brillo" cx="-8" cy="0" r="1.8"/><circle class="nv-baya-brillo" cx="4" cy="-2" r="1.8"/><circle class="nv-baya-brillo" cx="-2" cy="-10" r="1.8"/></g>`;
const ramitaOro = (x, y, dir) => `<g transform="translate(${x} ${y}) scale(${dir} 1)"><path class="nv-ramita-oro" d="M0 0q14-4 30-14M12-4l4-10M20-8l8-6M24-10l2-10"/>${
  [[16, -15], [29, -15], [26, -21], [31, -14], [6, -3]].map(([a, b]) => `<circle class="nv-baya-oro" cx="${a}" cy="${b}" r="3.2"/>`).join('')}</g>`;
const LUCES = [[110, -14], [150, -26], [190, -12], [224, -36], [258, 0], [300, -40], [388, -40], [424, 2], [462, -36], [500, -12], [540, -28], [580, -14]];

function logoGuirnalda() {
  return `<svg class="nv-logo nv-logo-g" viewBox="0 0 678 302" aria-hidden="true" focusable="false">
    <defs><radialGradient id="nv-g-roja" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#ff7466"/><stop offset=".45" stop-color="#c8241c"/><stop offset="1" stop-color="#7d0f0b"/></radialGradient>
      <radialGradient id="nv-g-crema" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#fffaf0"/><stop offset=".55" stop-color="#efe1bd"/><stop offset="1" stop-color="#c9ad6f"/></radialGradient>
      <linearGradient id="nv-g-oro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a3"/><stop offset=".5" stop-color="#e2ad38"/><stop offset="1" stop-color="#a8761a"/></linearGradient></defs>
    <path class="nv-trazo-oro" d="M214 322C318 312 446 310 604 300"/>
    <g class="nv-guirnalda-izq">${rama(342, -10, 92, -2, -28)}${rama(330, -22, 140, -44, -12, 15)}${rama(318, 0, 150, 16, 8, 14)}${rama(290, -30, 196, -50, -6, 12)}${rama(270, 6, 200, 18, 4, 11)}
      ${ramitaOro(108, -14, -1)}${pina(236, -16, -18)}${acebo(262, -44, -30, 1.1)}${acebo(250, -30, 200, .9)}${bayas(270, -14)}</g>
    <g class="nv-guirnalda-der">${rama(342, -10, 592, -2, -28)}${rama(354, -22, 544, -44, -12, 15)}${rama(366, 0, 534, 16, 8, 14)}${rama(394, -30, 488, -50, -6, 12)}${rama(414, 6, 484, 18, 4, 11)}
      ${ramitaOro(576, -14, 1)}${pina(446, -22, 16)}${acebo(392, -50, 30, 1.1)}${acebo(424, -30, -20, .9)}${bayas(410, -16)}</g>
    <g class="nv-luces">${LUCES.map(([x, y], i) => `<circle class="nv-luz" style="--i:${i}" cx="${x}" cy="${y}" r="4.6"/>`).join('')}</g>
    <g transform="translate(342 -16) scale(1.12)"><g class="nv-mono">
      <path class="nv-mono-cola" d="M-4 4l-18 44 12-6 8 12 8-48Z"/><path class="nv-mono-cola" d="M4 4l18 44-12-6-8 12-8-48Z"/>
      <path class="nv-mono-lazo" d="M-2 0C-18-26-58-26-52 0c4 18 34 14 50 0Z"/><path class="nv-mono-lazo" d="M2 0C18-26 58-26 52 0c-4 18-34 14-50 0Z"/>
      <path class="nv-mono-pliegue" d="M-10-4C-24-14-38-14-44-4M10-4C24-14 38-14 44-4"/><rect class="nv-mono-nudo" x="-9" y="-10" width="18" height="20" rx="5"/></g></g>
    <g transform="translate(342 -48) scale(1.1)"><g class="nv-estrella-g">
      <circle class="nv-halo" r="22"/><path class="nv-rayo" d="M0-36L5-5 36 0 5 5 0 36-5 5-36 0-5-5Z"/>
      <path class="nv-rayo nv-rayo-2" d="M0-22L3-3 22 0 3 3 0 22-3 3-22 0-3-3Z" transform="rotate(45)"/><circle class="nv-destello-centro" r="5"/></g></g>
    <g transform="translate(118 226)">
      <g class="nv-ramo-bajo">${rama(4, -2, -46, 30, 8, 10)}${rama(6, -2, 52, -18, 6, 9)}${acebo(-8, -16, -120, .9)}${acebo(8, -16, -40, .9)}${bayas(0, -8, .9)}</g>
      <g class="nv-bola-colgante" style="--i:0"><line x1="-8" y1="0" x2="-40" y2="34"/><rect class="nv-tapa" x="-46" y="30" width="12" height="7" rx="2"/>
        <circle cx="-40" cy="56" r="21" fill="url(#nv-g-roja)"/><g class="nv-copo-oro" transform="translate(-40 56) scale(.3)">${[0, 60, 120].map(r => `<path transform="rotate(${r})" d="M0-40V40M-12-28L0-40 12-28M-12 28L0 40 12 28"/>`).join('')}</g></g>
      <g class="nv-bola-colgante" style="--i:1"><line x1="0" y1="0" x2="-6" y2="24"/><rect class="nv-tapa" x="-11" y="21" width="10" height="6" rx="2"/>
        <circle cx="-6" cy="41" r="15" fill="url(#nv-g-crema)"/><path class="nv-voluta" d="M-14 38c4-6 10-6 12 0s8 6 12 0M-12 46c4 4 8 4 12 0"/></g>
    </g>
  </svg>`;
}

/* ---------- aplicar ---------- */
function adornarLogin() {
  const login = $('#login');
  if (login && !login.querySelector('.nv-login')) login.insertAdjacentHTML('afterbegin', `<div class="nv-login" aria-hidden="true">${nanduti('nv-encaje nv-encaje-1')}${nanduti('nv-encaje nv-encaje-2')}${nieve(34)}${arbol()}</div>`);
}

/** Logo del menú: se transforma una vez por sesión y después queda navideño. */
function adornarLogo() {
  const logo = $('#app > aside .brand .logo-impar');
  if (!logo || logo.querySelector('.nv-logo')) return;
  let visto = false;
  try { visto = sessionStorage.getItem(VISTO) === '1'; sessionStorage.setItem(VISTO, '1'); } catch { /* sin almacenamiento */ }
  if (DISENO === 'paraguaya') logo.insertAdjacentHTML('afterbegin', logoAtras());
  logo.insertAdjacentHTML('beforeend', DISENO === 'paraguaya' ? logoNavidad() : logoGuirnalda());
  if (DISENO === 'guirnalda') logo.insertAdjacentHTML('beforeend', '<span class="nv-brillo-letras" aria-hidden="true"></span>');
  logo.classList.add('nv-logo-caja');
  if (visto) { logo.classList.add('nv-logo-listo'); return; }
  // Torbellino de copos alrededor mientras se arma.
  logo.insertAdjacentHTML('beforeend', `<span class="nv-torbellino" aria-hidden="true">${Array.from({ length: 9 }, (_, i) =>
    `<i style="--i:${i};--x:${Math.round(azar(-10, 110))}%;--t:${Math.round(azar(9, 15))}px">${nanduti()}</i>`).join('')}</span>`);
  // Espera a que el CRM termine de aparecer, para que la transformación se vea entera.
  const t0 = Date.now();
  const visible = () => {
    const app = $('#app'), r = logo.getBoundingClientRect();
    return app && !app.classList.contains('hidden') && r.width > 0 && Number(getComputedStyle(app).opacity) > .98;
  };
  const empezar = () => {
    if (!visible() && Date.now() - t0 < 6000) return setTimeout(empezar, 120);
    setTimeout(() => {
      logo.classList.add('nv-logo-anima');
      setTimeout(() => { logo.querySelector('.nv-torbellino')?.remove(); logo.classList.replace('nv-logo-anima', 'nv-logo-listo'); }, 4200);
    }, 350);
  };
  empezar();
}

export function aplicarNavidad() {
  const on = activa();
  if (S.empresa) { try { localStorage.setItem(CLAVE, S.empresa.flags?.navidad === false ? '0' : '1'); } catch { /* sin almacenamiento */ } }
  document.documentElement.classList.toggle('nv-navidad', on);
  if (!on) {
    $$('.nv-login,.nv-logo,.nv-torbellino,.nv-brillo-letras').forEach(e => e.remove());
    $$('.nv-logo-caja').forEach(e => e.classList.remove('nv-logo-caja', 'nv-logo-anima', 'nv-logo-listo'));
    return;
  }
  adornarLogin();
  if (S.usuario) adornarLogo();
}
