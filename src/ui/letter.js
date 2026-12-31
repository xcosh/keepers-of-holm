// Отзыв автору: игрок пишет, что думает, игра добавляет сведения о сборке, скорости и герое. Всё вместе можно вписать в анкету или скопировать. Сама игра ничего никуда не отправляет.
import { SKILLS, DIFF, BOSSES, BUILD, FORM, AUTHOR } from '../game/data.js';
import { tallyOf, tallyKeys, dearest } from '../game/tally.js';
import { load } from '../game/save.js';
import { num, thou, hours } from './itemview.js';
import { esc } from './dom.js';
import { _t, LANG } from '../lang.js';

const BROWSERS = [['YaBrowser', _t('Яндекс Браузер')], ['OPR', 'Opera'], ['Edg', 'Edge'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome'], ['Version', 'Safari']];
const browser = () => { const u = navigator.userAgent, [k, name] = BROWSERS.find(([q]) => u.includes(q + '/')) || ['', _t('Браузер неизвестен')], v = k && new RegExp(k + '/(\\d+)').exec(u)?.[1], os = /Windows|Android|iPhone|iPad|Mac OS|CrOS|Linux/.exec(u)?.[0]; return name + (v ? ' ' + v : '') + (os ? ', ' + os : ''); };
/** В буфер сразу, старым способом: он не ждёт и успевает, пока открывается анкета. */
const put = t => { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0;user-select:text;-webkit-user-select:text'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* не вышло */ } a.remove(); return ok; };
/** В буфер: новым способом, а где он закрыт — старым. */
const copy = async t => { try { await navigator.clipboard.writeText(t); return true; } catch { return put(t); } };
/** Адрес анкеты. Отзыв вписан в неё заранее; слишком длинный адрес она не примет, поэтому берём первый вариант, который влез. Не влез ни один — игрок вставит отзыв сам. Возвращает адрес и номер варианта. */
const form = (...texts) => { const [url, field] = FORM[LANG]; for (const [i, t] of texts.entries()) try { const u = `${url}?usp=pp_url&${field}=${encodeURIComponent(t).replace(/%20/g, '+')}`; if (u.length < 7000) return [u, i]; } catch { /* половинка знака: такой отзыв вставят сами */ } return [url, -1]; };
/** Недописанный отзыв переживает обновление страницы. */
const draft = t => { try { if (t === undefined) return sessionStorage.getItem('triablo.say') || ''; sessionStorage.setItem('triablo.say', t); } catch { /* хранилище закрыто */ } return ''; };
export const Letter = {
  letter(from) {
    this.back2 = from || (this.G.playing ? () => this.pause() : null); const e = this.center(`<div class="letter"><h2>${_t('Отзыв автору')}</h2><div class="rule"></div><textarea class="say" maxlength="3000" spellcheck="false" placeholder="${_t('Что понравилось, что мешало, где было скучно или слишком трудно')}"></textarea><div class="dim">${_t('К вашим словам добавится только это:')}</div><div class="facts">${(this.told = this.facts()).split('\n').map(l => `<div>${esc(l).replace(/^[^:;,]+:/, '<b>$&</b>')}</div>`).join('')}</div><div class="pair"><a class="btn main" data-a="sendsay" target="_blank" rel="noopener noreferrer" draggable="false">${_t('Открыть анкету')}</a><button class="btn" data-a="copysay"></button></div><div class="dim how"></div></div>`), t = e.querySelector('textarea');
    const upd = () => { const [u, i] = form(this.saying(), this.saying(this.core)); e.querySelector('[data-a=sendsay]').href = u; e.querySelector('[data-a=copysay]').textContent = _t('Скопировать'); e.querySelector('.how').innerHTML = `${i === 0 ? _t('Отзыв сам попадёт в анкету, а на всякий случай ещё и скопируется.') : i > 0 ? _t('Отзыв сам попадёт в анкету, но без статистики: она не поместилась. Полный текст скопируется, и его можно будет вставить туда.') : _t('Отзыв слишком длинный и сам в анкету не попадёт: нажмите «Скопировать» и вставьте его туда.')} ${_t('Автор получит его, когда вы нажмёте там «Отправить».')}<br>${_t('Анкета открывается на сайте Google. Сама игра ничего не отправляет.')}`; };
    t.value = this.said ??= draft(); t.oninput = () => { draft(this.said = t.value); upd(); }; upd(); t.focus();
  },
  /** Кто сделал игру и чья ещё работа внутри. Тексты лицензий лежат примечанием в самом конце страницы, оттуда их и берём. */
  about(from) {
    this.back2 = from; const e = this.center(`<div class="letter"><h2>${_t('Об игре')}</h2><div class="rule"></div><div>${document.title}, ${_t`сборка ${BUILD}`}<br>© 2026 ${AUTHOR}. ${_t('Все права защищены.')}</div><div class="dim">${_t('В игре есть и чужие работы, у каждой своя лицензия:')}</div><textarea class="say law" readonly spellcheck="false"></textarea></div>`);
    e.querySelector('textarea').value = [...document.childNodes].reverse().find(n => n.nodeType === 8)?.data.trim() || '';
  },
  /** Что игра расскажет о себе: сборка, браузер, скорость, уровень, навыки, статистика. Ни имени героя, ни адресов. core — то же без счёта по сложностям. */
  facts() {
    const G = this.G, d = G.playing ? G.hero.d : load().heroes.slice().sort((a, b) => (b.at || 0) - (a.at || 0))[0], P = G.pace0 || {}, L = [_t`${document.title}, сборка ${BUILD}`, _t`${browser()}; окно ${innerWidth}×${innerHeight}, масштаб ${num(devicePixelRatio || 1)}; картинка: ${{ auto: _t('авто'), low: _t('легче'), mid: _t('средне'), high: _t('красиво') }[G.set.quality]}`];
    const A = P.holm?.t > 2e4 && P.holm, B0 = P.low?.t > 2e4 && P.low, sum = k => (A?.[k] || 0) + (B0?.[k] || 0), fps = q => Math.round(1e3 * q.n / q.t), sh = q => Math.round(100 * q.d / q.t); /* скорость картинки и насколько игра убавила чёткость, чтобы её держать */
    if (A || B0) L.push(_t('Кадров в секунду: ') + [A && _t`в Хольме ${fps(A)} (чёткость ${sh(A)}%)`, B0 && _t`внизу ${fps(B0)} (чёткость ${sh(B0)}%)`].filter(Boolean).join(', ') + '; ' + _t`заминок ${sum('slow')} за ${Math.max(1, Math.round(sum('t') / 6e4))} мин`); if (!d) return (this.core = L.join('\n'));
    const S = G.playing ? G.hero : d, V = S.vars || {}, K = Object.keys(SKILLS).filter(k => S.stars?.[k]); L.push(_t`Герой: уровень ${S.level}, ${DIFF[d.diff].name}`); if (K.length) L.push(_t('Навыки: ') + K.map(k => `${SKILLS[k].name} ${S.stars[k]}${S.stars[k] >= 3 ? ` (${SKILLS[k].vars[V[k] || 0][0]})` : ''}`).join(', '));
    this.core = L.join('\n'); const now = tallyOf(d), T = d.tally;
    for (const k of tallyKeys(T, now)) { const q = T[k], B = Object.keys(BOSSES).filter(b => q.b[b]).map(b => `${BOSSES[b].name.split(',')[0]} ${q.b[b]}`), top = dearest(q); L.push(`${DIFF[k].name}: ` + [hours(q.t), _t`врагов ${thou(q.kills)}, вожаков ${thou(q.elites)}`, _t`смертей ${q.deaths}`, B.length && _t`хозяева чертога: ${B.join(', ')}`, _t`натисков отбито ${q.won}, проиграно ${q.fell}`, _t`кристаллов собрано ${q.cr}, похищено ${q.lost}`, _t`печатей ${q.seals}`, _t`тайных комнат ${q.sec}`, top && _t`любимый навык ${SKILLS[top].name}`].filter(Boolean).join('; ')); }
    return L.join('\n');
  },
  /** Отзыв целиком: слова игрока и ровно то, что показано под ними. */
  saying(told = this.told) { const said = (this.said || '').trim(); return (said ? said + '\n\n' : '') + told; },
  /** Анкету открывает сама ссылка, а отзыв на всякий случай ещё и копируется. */
  sendSay() { put(this.saying()); },
  async copySay(b) { const ok = await copy(this.saying()); if (!b.isConnected) return; b.textContent = ok ? _t('Скопировано') : _t('Не вышло: выделите текст сами'); },
};
