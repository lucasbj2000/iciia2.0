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
  logo.insertAdjacentHTML('afterbegin', logoAtras());
  logo.insertAdjacentHTML('beforeend', logoNavidad());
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
    $$('.nv-login,.nv-logo,.nv-torbellino').forEach(e => e.remove());
    $$('.nv-logo-caja').forEach(e => e.classList.remove('nv-logo-caja', 'nv-logo-anima', 'nv-logo-listo'));
    return;
  }
  adornarLogin();
  if (S.usuario) adornarLogo();
}
