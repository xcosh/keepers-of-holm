// Запуск: строим город под экраном загрузки и открываем титул.
import { Game } from './game/game.js';
import { UI } from './ui/ui.js';
import { _t } from './lang.js';

const canvas = document.getElementById('c');
async function boot() {
  // на телефоне нет ни мыши, ни клавиатуры: предупреждаем сразу
  if (matchMedia('(hover: none) and (pointer: coarse)').matches) await new Promise(go => { const q = document.getElementById('boot'), b = document.createElement('button'); q.textContent = _t('Для игры нужны мышь и клавиатура. Откройте её на компьютере.'); b.textContent = _t('Всё равно открыть'); b.style.cssText = 'padding:.6rem 1.4rem;font:inherit;font-size:1.15rem;color:inherit;background:#1a1430;border:1px solid #d9b26a;border-radius:.4rem'; b.onclick = () => { q.textContent = ''; go(); }; q.style.alignContent = 'center'; q.style.gap = '1.2rem'; q.append(b); });
  let G; try { G = new Game(canvas); } catch (e) { document.getElementById('boot').textContent = _t('Не получилось включить графику. Нужен браузер с поддержкой WebGL 2, например свежий Chrome или Firefox.'); console.error(e); return; }
  const ui = new UI(G); G.ui = ui;
  // Видеокарта может отключиться, например пока ноутбук спит. Узоры, туман и частицы рисуются в ней один раз, поэтому игра замирает и записывается, а когда картинка возвращается, страница открывается заново и герой снова в Хольме.
  canvas.addEventListener('webglcontextlost', () => { if (G.playing) G.saveNow(); ui.cover(_t('Картинка пропала'), _t('Сейчас вернётся. Если нет, обновите страницу: всё сохранено')); G.blind = true; });
  canvas.addEventListener('webglcontextrestored', () => { let t = 0; try { const s = sessionStorage; t = +s.getItem('triablo.gl'); s.setItem('triablo.gl', Date.now()); if (G.playing && !G.parted) s.setItem('triablo.go', G.hero.d.id); } catch { /* хранилище закрыто */ } if (Date.now() - t > 6e4) location.reload(); }); // не чаще раза в минуту, чтобы не ходить по кругу
  await ui.cover(document.title, _t('Разжигаем костёр')); document.getElementById('boot')?.remove(); await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
  const S = G.townSteps(), nap = () => new Promise(r => setTimeout(r)); for (const [i, s] of S.entries()) { ui.progress(i / S.length); await nap(); s(); } G.activate(G.town); G.mode = 'title'; ui.progress(1); for (let i = 0; i < 3; i++) { G.warmFrame(); await nap(); } G.start(); ui.title(); if (location.hash === '#dev') window.G = G;
  let id = null; try { id = sessionStorage.getItem('triablo.go'); sessionStorage.removeItem('triablo.go'); } catch { /* хранилище закрыто */ } const d = id && G.db.heroes.find(h => h.id === +id); if (d) await ui.begin(d, false); else await ui.uncover(); // после смены языка в настройках герой сразу возвращается в Хольм
}
boot().catch(e => { console.error(e); const q = document.getElementById('boot') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'boot' })); q.style.cssText = 'z-index:99;background:#05040a'; q.textContent = _t('Игра не запустилась. Обновите страницу или откройте её в другом браузере.'); });
