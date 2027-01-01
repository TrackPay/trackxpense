import Lenis from 'lenis';
import type { HeroScene } from './hero-scene';

const root = document.documentElement;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = reducedQuery.matches;
const $ = <T extends Element>(s: string, el: ParentNode = document) => el.querySelector<T>(s);
const $$ = <T extends Element>(s: string, el: ParentNode = document) => [...el.querySelectorAll<T>(s)];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Smooth wheel scrolling for mouse users. Touch keeps the phone's own scrolling.
const lenis = !reduced && matchMedia('(pointer: fine)').matches ? new Lenis({ lerp: 0.11, anchors: true, stopInertiaOnNavigate: true }) : null;

/* ---------- hero story ---------- */
const story = $<HTMLElement>('.story')!;
const canvas = $<HTMLCanvasElement>('.story canvas')!;
const captions = $$<HTMLElement>('[data-in]', story).map((el) => ({ el, at: el.dataset.in!.split(',').map(Number), shown: -1 }));
let scene: HeroScene | null = null;
let p = 0, storyVisible = true;

function pose() {
  for (const c of captions) {
    const [a, b, out, gone] = c.at;
    const on = smooth(p, a, b) * (1 - smooth(p, out, gone));
    if (Math.abs(on - c.shown) < 0.002) continue;
    c.shown = on;
    c.el.style.opacity = on.toFixed(3);
    c.el.style.transform = reduced ? '' : `translate3d(0, ${((p < b ? 1 - on : on - 1) * 28).toFixed(1)}px, 0)`;
    c.el.style.visibility = on < 0.01 ? 'hidden' : 'visible';
  }
  root.style.setProperty('--frame', smooth(p, 0.88, 1).toFixed(4));
}

function storyProgress(dt: number) {
  const box = story.getBoundingClientRect();
  storyVisible = box.bottom > 0 && box.top < innerHeight;
  if (!storyVisible) return;
  const target = clamp(-box.top / Math.max(1, box.height - innerHeight));
  p = reduced || Math.abs(target - p) < 0.0002 ? target : p + (target - p) * (1 - Math.exp(-dt * 9));
  pose();
}

async function start3d() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 8) <= 1) return;
  try {
    const { createHeroScene } = await import('./hero-scene');
    scene = await createHeroScene(canvas, { reduced, onLost: () => { scene = null; root.classList.remove('is-3d'); } });
    scene.frame(0, p);
    root.classList.add('is-3d');
    new ResizeObserver(() => { scene?.resize(); scene?.frame(0, p); }).observe(canvas);
  } catch (error) { console.info('3D hero is off:', error instanceof Error ? error.message : error); }
}

/* ---------- Goa pool: the bar drains as the section scrolls past ---------- */
const pool = $<HTMLElement>('.pool');
const poolLeft = $<HTMLElement>('[data-pool-left]');
const poolRows = $$<HTMLElement>('.pool [data-amount]');
const rupees = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
let poolShown = -1;
function poolProgress() {
  if (!pool || !poolLeft) return;
  const box = pool.getBoundingClientRect();
  if (box.bottom < 0 || box.top > innerHeight) return;
  const t = reduced ? 1 : clamp((innerHeight * 0.72 - box.top) / (innerHeight * 0.72));
  if (Math.abs(t - poolShown) < 0.001) return;
  poolShown = t;
  let left = 50000;
  poolRows.forEach((row, i) => {
    const part = smooth(t, i * 0.23, i * 0.23 + 0.25);
    left -= Number(row.dataset.amount) * part;
    row.style.setProperty('--on', part.toFixed(3));
  });
  poolLeft.textContent = rupees(left);
}

/* ---------- one loop for everything ---------- */
let last = performance.now();
function tick(now: number) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  lenis?.raf(now);
  storyProgress(dt);
  if (scene && storyVisible && !document.hidden) scene.frame(dt, p);
  poolProgress();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
// The words are on screen first; the 3D loads after the page has settled.
const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
if (document.readyState === 'complete') idle(start3d); else addEventListener('load', () => idle(start3d), { once: true });

/* ---------- insights: the phone shows the screen for the question being read ---------- */
const shots = $$<HTMLElement>('.insights-phone [data-shot]');
const steps = $$<HTMLElement>('.insight');
if (shots.length) {
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) {
      const i = steps.indexOf(e.target as HTMLElement);
      steps.forEach((s, n) => s.classList.toggle('is-on', n === i));
      shots.forEach((s, n) => { s.classList.toggle('is-on', n === i); s.classList.toggle('is-past', n < i); });
    }
  }, { rootMargin: '-48% 0px -48% 0px' });
  steps.forEach((s) => seen.observe(s));
}

/* ---------- split an order, item by item ---------- */
const bill = $<HTMLElement>('.bill');
if (bill) {
  const money = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const out = Object.fromEntries($$<HTMLElement>('[data-total]', bill).map((el) => [el.dataset.total!, el]));
  const update = () => {
    let total = 0, kabir = 0, neel = 0;
    for (const item of $$<HTMLElement>('[data-price]', bill)) {
      const price = Number(item.dataset.price);
      const on = $$<HTMLButtonElement>('button[aria-pressed="true"]', item).map((b) => b.dataset.who);
      total += price;
      if (on.includes('kabir')) kabir += price / on.length;
      if (on.includes('neel')) neel += price / on.length;
    }
    kabir = Math.floor(kabir + 1e-6); neel = Math.floor(neel + 1e-6);      // the payer takes the odd paisa, as in the app
    out.you.textContent = money(total - kabir - neel);
    out.kabir.textContent = money(kabir);
    out.neel.textContent = money(neel);
    out.others.textContent = money(kabir + neel);
  };
  bill.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-who]');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') === 'true';
    if (on && b.parentElement!.querySelectorAll('[aria-pressed="true"]').length === 1) return;  // someone had it
    b.setAttribute('aria-pressed', String(!on));
    update();
  });
}

/* ---------- Artha: three sample questions ---------- */
const chips = $$<HTMLButtonElement>('.artha [role="tab"]');
chips.forEach((chip, i) => {
  const pick = () => chips.forEach((c, n) => {
    const on = n === i;
    c.setAttribute('aria-selected', String(on)); c.tabIndex = on ? 0 : -1;
    document.getElementById(c.getAttribute('aria-controls')!)!.hidden = !on;
  });
  chip.addEventListener('click', pick);
  chip.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = chips[(i + step + chips.length) % chips.length]; next.click(); next.focus();
  });
});

/* ---------- pick your colour, put your name on it ---------- */
const yours = $<HTMLElement>('.yours');
if (yours) {
  yours.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name === 'colour') for (const k of ['a', 'b', 'c'] as const) yours.style.setProperty(`--${k}`, input.dataset[k]!);
  });
  const field = $<HTMLInputElement>('#card-name')!, shown = $<HTMLElement>('[data-card-name]')!;
  field.addEventListener('input', () => { shown.textContent = field.value.trim() || 'Your name'; });
  const card = $<HTMLElement>('.card', yours)!;
  if (!reduced) yours.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const b = card.getBoundingClientRect();
    card.style.setProperty('--rx', `${clamp(0.5 + (b.top + b.height / 2 - e.clientY) / 900) * 16 - 8}deg`);
    card.style.setProperty('--ry', `${clamp(0.5 + (e.clientX - b.left - b.width / 2) / 1200) * 24 - 12}deg`);
  });
}
