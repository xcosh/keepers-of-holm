// Репетиция под занавесом. Когда браузер впервые рисует что-то нового вида (откат умения, полоску врага, число урона),
// он собирает для этого программу, и посреди боя это рывок на 30–50 мс. Поэтому один раз показываем всё заранее.
import { icon } from './icons.js';
import { el } from './dom.js';
import { RUS } from '../lang.js';

const W = RUS ? 'Проба' : 'Sample', w = W.toLowerCase();
const tick = () => new Promise(r => { let on = true; const f = () => { if (on) { on = false; r(); } }; requestAnimationFrame(f); setTimeout(f, 70); }); // в скрытой вкладке кадров нет

export const Rehearsal = {
  async rehearse() {
    if (this.rehearsed) return; this.rehearsed = true; const D = this.d, C = D.cover, box = el('reh'), show = (e, cls = 'v') => { const q = e.cloneNode(true); q.className += ' ' + cls; box.append(q); return q; }, put = (cls, html, css = '') => { const e = el(cls, html); e.style.cssText = css; box.append(e); return e; };
    C.style.opacity = '.996'; // чуть прозрачный занавес: под глухим браузер ничего не рисует
    const t = show(D.tgt), b = show(D.boss), n = show(D.ban), c = show(D.count); for (const e of [t, b]) { e.firstElementChild.textContent = W; for (const q of e.querySelectorAll('i,s')) q.style.transform = 'scaleX(.6)'; } t.lastElementChild.textContent = w; n.style.cssText = '--d:9s;--w:-2s'; n.firstElementChild.textContent = W; n.lastElementChild.textContent = w; c.firstElementChild.textContent = '30';
    show(D.tut).innerHTML = `${W} <kbd>I</kbd>`; const N = show(D.notes, ''); N.innerHTML = ['', 'good', 'bad'].map(k => `<div class="nt tx ${k}"><b>${W}</b>${w}</div>`).join(''); show(D.got, '').innerHTML = [0, 1, 2, 3, 4].map(g => `<div class="g${g}">${W}</div>`).join('');
    [0, 1, 2, 3, 4].forEach(g => put('lab', `${W}<i>${RUS ? 'с 9-го ур.' : 'from lv. 9'}</i>`, `transform:translate(${20 + g * 140}px,60vh);color:var(--g${g})`)); put('prm', `<b>${W}</b><small>${w}</small><div class="h"><kbd>E</kbd> ${W}</div>`, 'display:block;transform:translate(30vw,40vh)'); put('bub', W, 'transform:translate(50vw,40vh)');
    [[1, '#fff', 1.1], [1.5, '#ffd36a', 1.6], [1, '#ff8a7a', 1.2]].forEach(([s, col, f], i) => put('fl', '128', `display:block;color:${col};font-size:${f}rem;opacity:.9;transform:translate(${40 + i * 6}vw,50vh) scale(${s})`));
    const bar = put('bot', '', ''), mid = el('mid'), A = D.acts.cloneNode(true); bar.append(mid); mid.append(el('buffs', ['', ' deb', ' end'].map(k => `<div class="buff on${k}"><div class="cd" style="--k:.4"></div>${icon('cry', 'cry')}<em>7</em></div>`).join('')), A); const S = [...A.children], look = ['wait', 'wait poor', 'act', 'lack', 'flash', 'wait act', 'poor']; S.forEach((e, i) => { e.classList.add(...look[i % look.length].split(' ')); e.querySelector('.cd')?.style.setProperty('--k', .4); const q = e.querySelector('.n'); if (q) q.textContent = 7; });
    const L = el('tl'); L.append(D.tide.cloneNode(true), D.crys.cloneNode(true)); L.firstElementChild.classList.add('hot'); [...L.lastElementChild.children].forEach((e, i) => { e.className = ['f', 'c', ''][i % 3]; }); box.append(L);
    const o = el('orb', '<canvas></canvas><span>120</span>'); mid.before(o); D.hud.parentElement.insertBefore(box, C);
    for (let i = 0; i < 5; i++) { this.orb(o.firstElementChild, .4 + i * .1, ['#ff8a6a', '#d3231c', '#4e0710'], i % 2 ? .3 : 0, i > 2 ? 1 : 0); c.classList.toggle('hot', i > 2); await tick(); }
    S.forEach((e, i) => { e.classList.remove('wait', 'poor', 'act', 'lack', 'flash'); void e.offsetWidth; e.classList.add(...look[(i + 3) % look.length].split(' ')); }); for (let i = 0; i < 4; i++) await tick();
    box.remove(); C.style.opacity = '';
  },
};
