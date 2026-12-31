// Подстройка внутреннего разрешения под скорость видеокарты. Отдельно от рисования, чтобы её можно было проверить на модели.
import { clamp } from '../core/util.js';

/** Окно в 50 кадров. Пропуск кадра из-за самой программы не считается: от разрешения он не зависит.
 *  Без таймера видеокарты (Firefox, Safari) цену кадра меряем под занавесом (price), а в игре смотрим на опоздавшие кадры; разрешение возвращается пробными шагами, неудачная проба откладывает следующую. */
const CAP = 10.7; // мс видеокарты на кадр, больше которых не берём, даже если кажется, что можно
/** Экран шагает ровно: пять кадров подряд занимают одно и то же время, даже если отметки дрожат. Видеокарта, которая не успевает, так не может. */
const ragged = F => { const S = []; for (let i = 4; i < F.length; i += 5) S.push(F[i] + F[i - 1] + F[i - 2] + F[i - 3] + F[i - 4]); S.sort((a, b) => a - b); return S[0] < S[S.length >> 1] * .97; };
export class Adapt {
  constructor() { this.reset(); }
  reset(d = 1) { this.d = d; this.f = []; this.js = []; this.sum = 0; this.wait = 45; this.rush = 0; this.calm = 0; this.need = 3; this.grew = 0; this.trial = null; this.deaf = 0; this.mute = 40; this.was = 0; this.peak = 0; this.peaks = {}; this.kind = ''; this.per = 17.2; this.cap = CAP; this.top = 1; }
  /** Новое место, пока экран закрыт: чёткость сразу под его бои. Цена кадра в подземелье примерно в 1,6 раза больше городской; потом помним настоящую. */
  enter(kind, gpu, min = .5) {
    if (kind === this.kind) return null; const old = this.kind; if (old) this.peaks[old] = this.peak; this.kind = kind; if (!old || !gpu) { this.peak = this.peaks[kind] || 0; return null; }
    const was = this.peak || gpu / (this.d * this.d); this.peak = this.peaks[kind] || was * (kind === 'town' ? 1 / 1.6 : 1.6); this.grew = 0; this.calm = 0; this.trial = null; return this.set(clamp(Math.sqrt((this.cap + .8) / this.peak), min, 1));
  }
  /** Цена кадра при полной чёткости, мс → чёткость с запасом на бой. Четверть цены от чёткости не зависит. Выше неё в этом месте не поднимаемся. */
  price(ms, min = .5) { this.cost = ms; this.top = clamp(Math.sqrt(Math.max(.05, (CAP - .7) / ms - .25) / .75), min, 1); this.f = []; this.js = []; this.sum = this.rush = this.calm = this.grew = this.was = 0; this.trial = null; this.need = 6; this.wait = 45; return (this.d = this.top); }
  /** ms: шаг кадра; js: работа программы в этом шаге; gpu: время видеокарты или 0; skip: загрузка; min: нижний предел. Возвращает новый множитель или null. */
  push(ms, js, gpu, skip, min = .5) {
    if (skip || ms > 700) { this.f.length = this.js.length = this.sum = this.rush = 0; this.wait = 45; return null; }
    if (this.wait > 0) { this.wait--; this.sum += ms; if (this.sum > 1500) this.wait = 0; if (!this.wait) this.sum = 0; return null; }
    this.f.push(ms); this.js.push(js); this.sum += ms; if (ms > 25 && js < 9) this.rush++; const n = this.f.length, hurry = n >= 14 && this.rush >= 5 && gpu > 8; // бой начался: не ждать полного окна
    if (n < 50 && !hurry && !(n >= 8 && this.sum > 2200)) return null; this.rush = 0;
    const F = this.f, J = this.js, q = F.slice().sort((a, b) => a - b), med = q[n >> 1], jm = J.slice().sort((a, b) => a - b)[n >> 1]; this.f = []; this.js = []; this.sum = 0;
    this.per = clamp(Math.min(this.per * 1.004, med), 6, 17.2); /* шаг экрана: по нему видно и то, что пропускается каждый второй кадр */ let late = 0; for (let i = 0; i < n; i++) if (F[i] > this.per * 1.6 && J[i] < 9) late++; late *= 50 / n;
    const d0 = this.d, many = gpu ? late > 1.9 || late + this.was > 2.9 : (late > 5.9 || (late > 1.9 && this.was > 1.9)) && (late > 12 || d0 > this.top * .8) /* редкие опоздания бывают и не из-за видеокарты: ради них чёткость теряет не больше пятой части */; this.was = late; const slow = gpu ? gpu > 14.2 || (gpu > 7.5 && med > this.per * 1.6 && jm < 9) : (med > 22.5 || (med > 19 && ragged(F))) /* ровные 20 мс — это экран в 50 Гц, а неровные — видеокарта не успевает */ && jm < med * .6; if (gpu > 7.5 && (slow || many)) this.cap = clamp(gpu * .97, 6.4, this.cap); else if (gpu && late < 1) this.cap = Math.min(CAP, this.cap + .025); /* сколько видеокарте на самом деле можно: остальное съедают страница и рабочий стол */ let d = d0; this.med = med; this.late = late; if (gpu) this.peak = Math.max(gpu / (d0 * d0), this.peak * .985); // самый тяжёлый бой за последние минуту-две
    if (this.deaf > 0 && --this.deaf && med > this.deafMs * 1.4) this.deaf = 0; // стало заметно хуже, чем было: слушаем снова
    const T = this.trial; if (T && !T.ok && (slow || many) && d0 <= min + .01 && !gpu && med > T.med * .9 && late >= T.late * .6) { this.trial = null; this.deaf = this.mute; this.mute = Math.min(this.mute * 2, 400); this.deafMs = med; this.calm = 0; return this.set(T.d); } // дошли до предела, легче не стало: дело не в видеокарте, возвращаем чёткость
    if (this.grew > 0 && (slow || late > 2)) { this.need = Math.min(this.need * 2, 48); this.grew = 0; this.calm = 0; return this.set(clamp(this.prev, min, 1)); } // проба не удалась
    if (this.grew > 0) this.grew--;
    if (slow && !this.deaf) d *= clamp(Math.sqrt((gpu ? this.cap : 12.5) / (gpu || med * .8)), .7, .95);
    else if (many && !this.deaf && (!gpu || gpu > 7.5)) d *= gpu ? clamp(Math.sqrt(this.cap * .97 / gpu), .82, .95) : .92;
    if (d < d0) { this.calm = 0; if (!this.trial) this.trial = { d: d0, med, late }; return this.set(clamp(d, min, 1)); }
    if (!slow && late < 2) { this.calm++; if (this.calm > 1 && T) { if (d0 >= T.d - .01) this.trial = null; else T.ok = true; } /* какой чёткость была, помним, пока она не вернулась; ok — убавили, и стало ровно: дело было в видеокарте */ if (d0 < (gpu ? 1 : this.top) - .004 && this.calm >= this.need && (!gpu || Math.max(gpu * 1.12, this.peak * d0 * d0 * 1.12) < this.cap)) { this.calm = 0; this.grew = 2; this.prev = d0; return this.set(Math.min(gpu ? 1 : this.top, d0 * 1.06)); } }
    return null;
  }
  set(d) { if (Math.abs(d - this.d) < .004) return null; this.d = d; this.wait = 6; return d; }
}
