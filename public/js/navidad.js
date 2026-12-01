/* IMPAR · Temporada navideña.
   - Ingreso: copos de nieve de papel y el árbol de papel plegado.
   - Dentro del CRM, un único cambio: al entrar, el logo del menú se vuelve navideño
     (nieve que se acumula sobre las letras, gorro sobre la «I» y ramita de acebo).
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
    h += `<span class="nv-copo" style="--x:${azar(0, 100).toFixed(1)}%;--y:${azar(0, 100).toFixed(1)}%;--t:${Math.round(azar(9, 24))}px;--d:${d.toFixed(1)}s;--r:${(-d * Math.random()).toFixed(1)}s;--o:${azar(.35, .85).toFixed(2)};--g:${Math.round(azar(0, 360))}deg;--a:${Math.round(azar(14, 40))}px">${copo()}</span>`;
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

/* Nieve sobre cada letra del logo (coordenadas de la imagen, 678 × 302). */
const NIEVE_LETRAS = [
  'M6 22C6 4 18 0 34 0s30 4 30 20c0 9-5 9-7 4-2-5-5 9-10 4-3-4-8-1-12-2-6 0-6 10-12 5-4-3-7 4-10-1-3-3-7 0-7-8Z',
  'M80 20C80 4 92 0 106 0h30c10 0 16 4 21 12 5-8 11-12 21-12h36c14 0 30 4 30 20 0 8-5 9-8 4-3-5-6 10-12 4-4-4-9 0-14-2-7-2-9 12-16 4-5-6-11 1-16-2-8-5-12 9-19 3-5-4-9 2-14-1-8-5-10 10-18 2-4-4-9 3-13-1-5-4-8 3-8-9Z',
  'M266 20c0-14 10-20 26-20h52c32 0 50 8 54 22 1 7-5 8-8 4-4-5-8 8-15 3-5-4-10 1-16-1-8-3-10 11-18 3-5-5-10 2-15-1-7-4-11 9-18 2-4-4-9 2-13-1-6-5-8 4-11-1-3-4-6 0-8-3Z',
  'M440 22c6-14 16-22 34-22h6c18 0 28 8 34 22 2 6-4 8-7 4-4-5-7 7-13 3-5-4-9 2-14 0-7-2-10 9-17 2-4-4-9 1-13-1-6-3-9 4-10-8Z',
  'M556 20c0-14 10-20 26-20h40c28 0 46 8 50 20 2 7-4 8-7 4-4-5-8 8-14 3-5-4-10 1-15-1-8-3-10 10-18 2-5-5-10 2-15-1-7-4-11 8-17 1-4-4-8 1-11-2-4-4-8 1-11-6Z'
];

function logoNavidad() {
  return `<svg class="nv-logo" viewBox="0 0 678 302" aria-hidden="true" focusable="false">
    <g class="nv-logo-nieve">${NIEVE_LETRAS.map((d, i) => `<path class="nv-gorrito" style="--i:${i}" d="${d}"/>`).join('')}</g>
    <g transform="translate(118 196)"><g class="nv-logo-acebo">
      <path class="nv-hoja-acebo" d="M0 0c10-14 26-20 42-16-6 4-4 10 2 12-8 4-8 10-2 14-16 4-34-2-42-10Z"/>
      <path class="nv-hoja-acebo" transform="scale(-1 1) rotate(28)" d="M0 0c10-14 26-20 42-16-6 4-4 10 2 12-8 4-8 10-2 14-16 4-34-2-42-10Z"/>
      <circle class="nv-baya" cx="-2" cy="-8" r="8"/><circle class="nv-baya" cx="10" cy="-14" r="7"/><circle class="nv-baya" cx="4" cy="4" r="7"/>
    </g></g>
    <g transform="translate(-8 -80) scale(1.28) rotate(-12 50 60)"><g class="nv-logo-gorro">
      <path class="nv-gorro-rojo" d="M10 74C18 30 44 6 82 4c22 0 38 12 46 30-14-8-26-6-34 4-10 12-12 26-10 38Z"/>
      <path class="nv-gorro-sombra" d="M84 76c-2-12 0-26 10-38 8-10 20-12 34-4 4 10 2 18-6 22-14-4-26 4-30 20Z"/>
      <rect class="nv-gorro-piel" x="0" y="66" width="104" height="26" rx="13"/>
      <circle class="nv-gorro-pompon" cx="128" cy="40" r="15"/>
    </g></g>
    <g class="nv-logo-brillos">${[[300, -14, 0], [520, -10, 1], [650, 60, 2], [40, 190, 3]].map(([x, y, i]) =>
      `<g transform="translate(${x} ${y})"><path class="nv-brillo" style="--i:${i}" d="M0-12L3-3 12 0 3 3 0 12-3 3-12 0-3-3Z"/></g>`).join('')}</g>
  </svg>`;
}

/* ---------- aplicar ---------- */
function adornarLogin() {
  const login = $('#login');
  if (login && !login.querySelector('.nv-login')) login.insertAdjacentHTML('afterbegin', `<div class="nv-login" aria-hidden="true">${nieve(38)}${arbol()}</div>`);
}

/** Logo del menú: se transforma una vez por sesión y después queda navideño. */
function adornarLogo() {
  const logo = $('#app > aside .brand .logo-impar');
  if (!logo || logo.querySelector('.nv-logo')) return;
  let visto = false;
  try { visto = sessionStorage.getItem(VISTO) === '1'; sessionStorage.setItem(VISTO, '1'); } catch { /* sin almacenamiento */ }
  logo.insertAdjacentHTML('beforeend', logoNavidad());
  logo.classList.add('nv-logo-caja');
  if (visto) { logo.classList.add('nv-logo-listo'); return; }
  // Torbellino de copos alrededor mientras se arma.
  logo.insertAdjacentHTML('beforeend', `<span class="nv-torbellino" aria-hidden="true">${Array.from({ length: 9 }, (_, i) =>
    `<i style="--i:${i};--x:${Math.round(azar(-10, 110))}%;--t:${Math.round(azar(7, 13))}px">${copo()}</i>`).join('')}</span>`);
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
