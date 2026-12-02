/* IMPAR · Navidad paraguaya.
   - Ingreso: patio de noche con estrella de papel, chipa, sopa paraguaya, mantel de ñandutí,
     árbol y pesebre. La estrella se mece y brilla, las luces titilan, el farol y el pesebre
     parpadean y vuelan luciérnagas. El logo recibe su gorro y aparece la ramita de acebo.
   - Dentro del CRM, un único cambio: el logo del menú se pone el gorro al entrar
     (una vez por sesión) y después queda así, con un par de destellos.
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
/** Gorro navideño sobre la «R» del logo (coordenadas de la imagen del logo, 678 × 302). */
const GORRO = `<g class="nv-gorro-pos" transform="translate(606 10) rotate(11)"><g class="nv-gorro">
  <path class="nv-gorro-tela" d="M-62 0C-58-46-28-80 8-84c30-3 58 16 72 52 8 22 10 46 4 70-10-20-22-34-36-40-8 14-16 18-22 18Z"/>
  <path class="nv-gorro-sombra" d="M26 0c6 0 14-4 22-18 14 6 26 20 36 40 2-10 2-22-1-34-10-16-24-26-40-28 0 14-6 28-17 40Z"/>
  <path class="nv-gorro-luz" d="M-40-18C-34-50-12-70 12-74"/>
  <rect class="nv-gorro-piel" x="-70" y="-10" width="140" height="30" rx="15"/>
  <path class="nv-gorro-pelusa" d="M-56 2h6M-36 8h6M-14 0h6M8 8h6M30 2h6M50 8h6"/>
  <g class="nv-pompon-pos" transform="translate(88 46)"><g class="nv-pompon"><circle r="21"/><path d="M-6-8l3 3M5-9l-2 4M8 2l-4 0M-9 3l4-1M0 9l0-4"/></g></g>
</g></g>`;

function logoConGorro() {
  return `<svg class="nv-logo" viewBox="0 0 678 302" aria-hidden="true" focusable="false">${GORRO}
    <g class="nv-destellos">${[[470, -16, 0], [24, 14, 1], [660, 150, 2]].map(([x, y, i]) =>
      `<g transform="translate(${x} ${y})"><path class="nv-destello" style="--i:${i}" d="M0-14L3.5-3.5 14 0 3.5 3.5 0 14-3.5 3.5-14 0-3.5-3.5Z"/></g>`).join('')}</g></svg>`;
}

/** Ramita de acebo entre dos líneas, debajo del logo del ingreso. */
const DIVISOR = `<div class="nv-divisor" aria-hidden="true"><i></i><svg viewBox="-34 -22 68 40" focusable="false">
  <path class="nv-acebo-hoja" d="M-2 2c-8-10-20-14-30-8 6 2 6 6 2 10 8 0 10 4 8 9 10 2 18-3 20-11Z"/>
  <path class="nv-acebo-hoja" d="M2 2c8-10 20-14 30-8-6 2-6 6-2 10-8 0-10 4-8 9-10 2-18-3-20-11Z"/>
  <circle class="nv-baya" cx="-5" cy="-2" r="5"/><circle class="nv-baya" cx="5" cy="-3" r="5"/><circle class="nv-baya" cx="0" cy="5" r="5"/></svg><i></i></div>`;

/* Puntos de la foto (en % de la imagen 1824 × 862) que se animan. */
const LUCES = [
  [1.2, 21], [4.6, 29], [2.3, 38], [6.4, 47], [1.6, 56], [5.2, 64], [8.8, 34], [3.9, 72],
  [83.2, 30], [86.5, 42], [90.1, 24], [93.6, 36], [97.4, 46], [88.4, 55], [95.2, 58], [84.9, 66], [91.7, 70], [98.3, 76], [87.3, 80], [94.6, 85],
  [79.8, 72], [82.1, 84], [99.1, 18], [92.4, 9]
];
function escena() {
  const luces = LUCES.map(([x, y], i) => `<i class="nv-luz" style="--x:${x}%;--y:${y}%;--i:${i};--d:${azar(1.4, 2.8).toFixed(2)}s"></i>`).join('');
  const bichos = Array.from({ length: 16 }, () => `<i class="nv-luciernaga" style="--x:${azar(18, 76).toFixed(1)}%;--y:${azar(46, 86).toFixed(1)}%;--dx:${Math.round(azar(-60, 60))}px;--dy:${Math.round(azar(-50, 20))}px;--d:${azar(5, 10).toFixed(1)}s;--r:${(-azar(0, 10)).toFixed(1)}s"></i>`).join('');
  return `<div class="nv-escena" aria-hidden="true"><div class="nv-escena-lienzo">
    <div class="nv-foto"></div>
    <i class="nv-brillo-estrella"></i><i class="nv-rayos-estrella"></i>
    <i class="nv-farol" style="--x:77.2%;--y:43.9%"></i><i class="nv-farol" style="--x:68%;--y:45.8%;--i:1"></i>
    <i class="nv-farol nv-pesebre" style="--x:90.6%;--y:68%"></i>
    ${luces}${bichos}</div><div class="nv-velo"></div></div>`;
}

/* ---------- aplicar ---------- */
function adornarLogin() {
  const login = $('#login');
  if (!login || login.querySelector('.nv-escena')) return;
  login.insertAdjacentHTML('afterbegin', escena());
  const logo = $('#login .lc-logo .logo-impar');
  if (logo && !logo.querySelector('.nv-logo')) { logo.insertAdjacentHTML('beforeend', logoConGorro()); logo.classList.add('nv-logo-caja', 'nv-logo-anima'); setTimeout(() => logo.classList.replace('nv-logo-anima', 'nv-logo-listo'), 2600); }
  $('#login .lc-logo')?.insertAdjacentHTML('afterend', DIVISOR);
}

/** Logo del menú: se pone el gorro una vez por sesión y después queda así. */
function adornarLogo() {
  const logo = $('#app > aside .brand .logo-impar');
  if (!logo || logo.querySelector('.nv-logo')) return;
  let visto = false;
  try { visto = sessionStorage.getItem(VISTO) === '1'; sessionStorage.setItem(VISTO, '1'); } catch { /* sin almacenamiento */ }
  logo.insertAdjacentHTML('beforeend', logoConGorro());
  logo.classList.add('nv-logo-caja');
  if (visto) { logo.classList.add('nv-logo-listo'); return; }
  // Espera a que el CRM termine de aparecer, para que la animación se vea entera.
  const t0 = Date.now();
  const visible = () => {
    const app = $('#app'), r = logo.getBoundingClientRect();
    return app && !app.classList.contains('hidden') && r.width > 0 && Number(getComputedStyle(app).opacity) > .98;
  };
  const empezar = () => {
    if (!visible() && Date.now() - t0 < 6000) return setTimeout(empezar, 120);
    setTimeout(() => {
      logo.classList.add('nv-logo-anima');
      setTimeout(() => logo.classList.replace('nv-logo-anima', 'nv-logo-listo'), 2600);
    }, 300);
  };
  empezar();
}

export function aplicarNavidad() {
  const on = activa();
  if (S.empresa) { try { localStorage.setItem(CLAVE, S.empresa.flags?.navidad === false ? '0' : '1'); } catch { /* sin almacenamiento */ } }
  document.documentElement.classList.toggle('nv-navidad', on);
  if (!on) {
    $$('.nv-escena,.nv-divisor,.nv-logo').forEach(e => e.remove());
    $$('.nv-logo-caja').forEach(e => e.classList.remove('nv-logo-caja', 'nv-logo-anima', 'nv-logo-listo'));
    return;
  }
  adornarLogin();
  if (S.usuario) adornarLogo();
}
