/* IMPAR · Temporada navideña.
   - Ingreso: el fondo de siempre con copitos de nieve que caen y el logo con gorro.
   - Dentro del CRM, un único cambio: el logo del menú se pone el gorro al entrar
     (una vez por sesión) y después queda así.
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

const BRAZO = 'M0 0V-42M0-17L-11-28M0-17L11-28M0-30L-7-38M0-30L7-38';
const copo = () => `<svg viewBox="-50 -50 100 100" focusable="false"><g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">${
  [0, 60, 120, 180, 240, 300].map(r => `<path transform="rotate(${r})" d="${BRAZO}"/>`).join('')}</g><circle r="7" fill="currentColor"/></svg>`;

/** Copitos de nieve que caen. Con menos movimiento quedan quietos y repartidos. */
function nieve(cantidad = 30) {
  let h = '';
  for (let i = 0; i < cantidad; i++) {
    const d = azar(12, 24);
    h += `<span class="nv-copo" style="--x:${azar(0, 100).toFixed(1)}%;--y:${azar(0, 100).toFixed(1)}%;--t:${Math.round(azar(10, 24))}px;--d:${d.toFixed(1)}s;--r:${(-d * Math.random()).toFixed(1)}s;--o:${azar(.5, .9).toFixed(2)};--a:${Math.round(azar(12, 36))}px">${copo()}</span>`;
  }
  return `<div class="nv-nieve" aria-hidden="true">${h}</div>`;
}

/* ---------- aplicar ---------- */
function adornarLogin() {
  const login = $('#login');
  if (!login || login.querySelector('.nv-nieve')) return;
  login.insertAdjacentHTML('afterbegin', nieve());
  const logo = $('#login .lc-logo .logo-impar');
  if (logo && !logo.querySelector('.nv-logo')) { logo.insertAdjacentHTML('beforeend', logoConGorro()); logo.classList.add('nv-logo-caja', 'nv-logo-anima'); setTimeout(() => logo.classList.replace('nv-logo-anima', 'nv-logo-listo'), 2600); }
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
    $$('.nv-nieve,.nv-logo').forEach(e => e.remove());
    $$('.nv-logo-caja').forEach(e => e.classList.remove('nv-logo-caja', 'nv-logo-anima', 'nv-logo-listo'));
    return;
  }
  adornarLogin();
  if (S.usuario) adornarLogo();
}
