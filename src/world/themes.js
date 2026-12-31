// Облик катакомб. При каждом спуске тема выбирается заново, а внутри неё случайны
// кладка, цвет камня, износ, свет, туман, влажность и утварь.
import { lin, lerp } from '../core/util.js';
import { LOOK } from './look.js';
import { _t } from '../lang.js';

export const LAYER = { floor: 0, floor2: 1, wall: 2, trim: 3, over: 4, wood: 5, metal: 6, bone: 7, cloth: 8, snow: 9, fancy: 10, dirt: 11, moss: 12, roof: 13, plaster: 14, bark: 15 };

// Палитры: камень спокойный, тени холодные, огонь рыжий, а зелень, вода и обитатели сочные.
// У каждой темы два цвета (amb/ambB, fog/fog2, hueA/hueB, accent/accent2): зоны плавно перетекают
// друг в друга. tone — окраска обитателей, moss и flora — растительность, pond — вода.
const G = (...a) => a.map(p => p.map(lin)), FL = (...a) => a.map(([p, c]) => [lin(p), c.map(v => v * 1.5)]);
export const THEMES = {
  flooded: {
    name: _t('Затопленная крипта'), stone: [0x87907a, 0xb9ab7e, 0x2f4240], wallC: [0x6d8580, 0xa49c78, 0x26383a],
    over: { k: 3, c: [0x6a5f42, 0x968a62, 0x2c3226], s: 6, str: .42, sharp: .3, p0: [14, .4, 0, 0] }, wet: [.55, .8], accent: [.14, .95, .82], accent2: [.42, .55, 1], torch: [1, .54, .18],
    amb: [.036, .100, .112], ambB: [.054, .070, .135], ambG: [.018, .034, .036], fog: [.006, .032, .036], fog2: [.012, .017, .040], dens: [.035, .06], gain: [1.0, 1.01, 1.0], lift: [0, .0016, .0026], sh: [.88, 1.02, 1.14], hi: [1.07, 1.0, .90],
    hueA: [.92, 1.04, 1.04], hueB: [1.10, 1.0, .86], rim: [.62, .84, 1.0], dim: 0.9, props: { urn: 1, puddle: 1, root: .8, mush: .4, coffin: 1, bones: .5, candle: .6, rubble: 1 }, motes: 'drip', hero: [1, .91, .74],
    moss: { c: [0x3a7a2c, 0x98bc40, 0x1a3c1c], k: 1.0 }, pond: { p: 1, c: [.05, .50, .44], d: [.006, .085, .115], glow: 1, style: 'bank', edge: { c: [.16, .42, .07], kind: 0, k: 1.0 } }, seep: .85, soil: [.95, .92, .80],
    flora: { grass: 1, fern: 1, broad: .8, flower: .5, ivy: 1, reed: 1, lily: 1, c: { green: G([0x1c5a22, 0x9ed03e], [0x1b5c3a, 0x6fc45a], [0x3a6a1e, 0xbcd456], [0x125048, 0x54b88c]), flower: FL([0xf08ac0, [1, .72, .2]], [0xf4f0e0, [1, .8, .25]], [0x9a8cf0, [1, .85, .4]]) } },
    tone: { bone: 0xd6cdaa, bone2: 0x5d7a62, eye: [.25, 1.6, 1.35], cloth: 0x1f6a64, cloth2: 0x2c3a52, skin: 0x9fb290, skin2: 0x3a5f66, flesh: 0x4e7062, flesh2: 0x2a3e48 },
  },
  ossuary: {
    name: _t('Костница'), stone: [0xb08a62, 0xdabd88, 0x4c3634], wallC: [0x9a7862, 0xcaa676, 0x3c2b30],
    over: { k: 3, c: [0x8a6a48, 0xb8966a, 0x46301f], s: 6, str: .40, sharp: .3, p0: [16, .35, 0, 0] }, wet: [0, .2], accent: [1, .70, .26], accent2: [.22, .72, .92], torch: [1, .58, .20],
    amb: [.066, .062, .086], ambB: [.046, .062, .120], ambG: [.034, .024, .024], fog: [.024, .018, .018], fog2: [.012, .018, .036], dens: [.025, .045], gain: [1.02, 1.0, .98], lift: [.0014, .0008, .0022], sh: [.94, .94, 1.16], hi: [1.08, 1.0, .88],
    hueA: [1.05, 1.0, .90], hueB: [.96, .97, 1.08], rim: [.50, .68, 1.1], dim: 0.82, props: { urn: 1, bones: 2.4, skullwall: 1, coffin: 1.2, candle: 1.8, rubble: .6 }, motes: 'dust', hero: [1, .89, .68],
    moss: { c: [0x5f8a2a, 0xbcc24a, 0x2c3a18], k: .62 }, pond: { p: .45, c: [.14, .42, .30], d: [.018, .075, .070], glow: .7, style: 'bank', edge: { c: [.30, .38, .10], kind: 0, k: .85 } }, seep: .3, soil: [1.15, .95, .72],
    flora: { grass: 1, fern: .5, broad: .4, flower: .6, ivy: .6, reed: .8, lily: .7, c: { green: G([0x3f601e, 0xa8c04c], [0x35601e, 0x98c050], [0x5a5c26, 0xc4b45c]), flower: FL([0xf0c040, [1, .5, .15]], [0xe05a5a, [1, .8, .3]], [0xf6efdc, [1, .75, .2]]) } },
    tone: { bone: 0xe6dcc2, bone2: 0x86604a, eye: [1.8, .85, .15], cloth: 0x8e2c26, cloth2: 0x4a2018, skin: 0xc0a284, skin2: 0x6a4640, flesh: 0x86503c, flesh2: 0x4a2c2c },
  },
  defiled: {
    name: _t('Осквернённый склеп'), stone: [0x7c6270, 0xae8674, 0x2c1a26], wallC: [0x6c5468, 0x9a7270, 0x281722],
    over: { k: 14, c: [0x6a1828, 0xb23a30, 0xe07038], s: 8, str: .55, sharp: .2 }, wet: [.2, .45], accent: [1, .26, .10], accent2: [.70, .26, 1], torch: [1, .46, .14],
    amb: [.076, .044, .068], ambB: [.044, .046, .120], ambG: [.036, .016, .022], fog: [.030, .011, .014], fog2: [.014, .010, .038], dens: [.035, .06], gain: [1.02, .99, 1.0], lift: [.0022, .0004, .0020], sh: [.96, .90, 1.16], hi: [1.08, .98, .88],
    hueA: [1.08, .96, .94], hueB: [.94, .94, 1.14], rim: [.52, .66, 1.05], dim: 1, props: { urn: .8, bones: 1.2, root: 1.6, coffin: 1, candle: 1, rubble: 1, chain: 1 }, motes: 'ember', hero: [1, .87, .70],
    moss: { c: [0x7a2440, 0xd0664a, 0x2c0c1e], k: .70 }, pond: { p: .6, c: [.62, .07, .09], d: [.10, .008, .024], glow: 1, style: 'bank', edge: { c: [.34, .07, .08], kind: 2, k: .80 } }, seep: .45, soil: [1, .92, .95], dirt: [0x5a3c44, 0x8a5c58, 0x28141c],
    flora: { grass: .8, fern: .7, broad: .7, flower: .5, ivy: .9, reed: .3, lily: .35, glow: .10, c: { green: G([0x4a1030, 0xe0565a], [0x1c3a48, 0x4fb0a0], [0x3c1450, 0xc060c0]), flower: FL([0xffb040, [1, .35, .1]], [0xe860d0, [1, .6, .3]]) } },
    tone: { bone: 0xdcc4a8, bone2: 0x74343a, eye: [1.9, .30, .08], cloth: 0x8a1c2a, cloth2: 0x2e1230, skin: 0xc4988a, skin2: 0x63303f, flesh: 0x84383a, flesh2: 0x421c30 },
  },
  frozen: {
    name: _t('Ледяная усыпальница'), stone: [0x8698b4, 0xbcbdd2, 0x34425e], wallC: [0x7488a8, 0xa8accc, 0x2c3852],
    over: { k: 6, c: [0x7ec4e4, 0xd8e4fa, 0xf4fbff], s: 5, str: .74, sharp: .3, p0: [4, 0, 0, 0] }, wet: [.1, .3], accent: [.22, .74, 1], accent2: [.74, .52, 1], torch: [1, .56, .22],
    amb: [.050, .090, .150], ambB: [.078, .070, .150], ambG: [.024, .034, .052], fog: [.010, .027, .048], fog2: [.022, .017, .046], dens: [.035, .06], gain: [1.0, 1.0, 1.02], lift: [.0006, .0014, .0036], sh: [.90, .97, 1.16], hi: [1.07, 1.0, .94],
    hueA: [.94, 1.01, 1.08], hueB: [1.06, .97, 1.05], rim: [1.1, .80, .52], dim: 0.72, props: { urn: 1, ice: 2, coffin: 1.3, bones: .6, candle: 1, rubble: .8 }, motes: 'frost', hero: [1, .90, .72],
    moss: { c: [0x4f9484, 0xd4efe2, 0x2a5562], k: .58 }, pond: { p: .75, c: [.12, .60, .74], d: [.010, .13, .28], glow: 1, style: 'bank', edge: { c: [.46, .70, .92], kind: 1, k: 1.0 } }, seep: .4, soil: [1, 1, 1], dirt: [0x75879f, 0xb2c0d4, 0x3e4c66],
    flora: { grass: .9, fern: .7, broad: .3, flower: .7, ivy: .6, reed: .5, lily: .25, glow: .06, c: { green: G([0x1f5a5e, 0xc2f0e4], [0x2c4a7a, 0xb4d4f8], [0x3a6a5a, 0xe4f8e0]), flower: FL([0xbfe8ff, [.6, .9, 1]], [0xd0b0ff, [1, .8, 1]]) } },
    tone: { bone: 0xe8e0cc, bone2: 0x6a7894, eye: [.35, 1.1, 1.9], cloth: 0x35588e, cloth2: 0x3a2c50, skin: 0xb4bcb8, skin2: 0x54607c, flesh: 0x7c7064, flesh2: 0x443c4c },
  },
  fungal: {
    name: _t('Грибные катакомбы'), stone: [0x7c7c5c, 0xa08e78, 0x2c3024], wallC: [0x66724e, 0x8e7c74, 0x242a20],
    over: { k: 3, c: [0x54492e, 0x807048, 0x20241a], s: 6, str: .55, sharp: .3, p0: [12, .35, 0, 0] }, wet: [.3, .55], accent: [.22, 1, .62], accent2: [.92, .34, 1], torch: [1, .58, .20],
    amb: [.040, .084, .088], ambB: [.072, .054, .132], ambG: [.020, .032, .022], fog: [.008, .030, .018], fog2: [.022, .012, .040], dens: [.035, .06], gain: [1.0, 1.01, .99], lift: [.0006, .0016, .0014], sh: [.92, 1.02, 1.12], hi: [1.06, 1.02, .88],
    hueA: [.95, 1.06, .92], hueB: [1.06, .95, 1.08], rim: [.80, .62, 1.1], dim: 1, props: { urn: .7, mush: 3, root: 1.4, coffin: .7, bones: .8, rubble: 1 }, motes: 'spore', hero: [1, .91, .72],
    moss: { c: [0x2c6e30, 0x8cc040, 0x123420], k: 1.0 }, pond: { p: .85, c: [.10, .56, .30], d: [.008, .10, .085], glow: 1, style: 'bank', edge: { c: [.22, .50, .12], kind: 0, k: 1.05 } }, seep: .6, soil: [1, 1, .9], dirt: [0x5c5038, 0x8c7c54, 0x2c2818],
    flora: { grass: 1.1, fern: 1.3, broad: 1, flower: .7, ivy: 1, reed: .7, lily: 1, glow: .05, c: { green: G([0x145a24, 0x9ade3c], [0x0f5240, 0x4fd08c], [0x356018, 0xbcd850], [0x4a2468, 0xc070e0]), flower: FL([0xc070ff, [.9, .5, 1]], [0x60f0d0, [.6, 1, .8]], [0xff8ad0, [1, .8, .4]]) } },
    tone: { bone: 0xe0d6a8, bone2: 0x66784a, eye: [.5, 1.8, .35], cloth: 0x567a34, cloth2: 0x4a2848, skin: 0xb2c07c, skin2: 0x66584e, flesh: 0x6c7442, flesh2: 0x46303e },
  },
  royal: {
    name: _t('Королевская усыпальница'), stone: [0x7884a8, 0xb09cb4, 0x2c2c4a], wallC: [0x68769e, 0x9a88aa, 0x26264a],
    over: { k: 3, c: [0x6a5a60, 0x9a8468, 0x34283a], s: 6, str: .26, sharp: .3, p0: [14, .3, 0, 0] }, wet: [.10, .35], accent: [.32, .54, 1.12], accent2: [1, .66, .26], torch: [1, .62, .24],
    amb: [.050, .066, .142], ambB: [.092, .062, .110], ambG: [.028, .024, .036], fog: [.011, .017, .044], fog2: [.026, .013, .028], dens: [.025, .045], gain: [1.0, .995, 1.01], lift: [.0010, .0008, .0028], sh: [.92, .93, 1.18], hi: [1.09, 1.0, .87],
    hueA: [.95, .98, 1.08], hueB: [1.08, .97, .96], rim: [1.1, .84, .54], dim: 0.92, props: { urn: 1.4, statue: 1.8, banner: 2, coffin: 1.4, candle: 1.4, bones: .3, rubble: .3 }, motes: 'dust', hero: [1, .89, .70], fancy: true,
    moss: { c: [0x457f38, 0xacc456, 0x1c3420], k: .52 }, pond: { p: .7, c: [.03, .24, .50], d: [.008, .05, .19], glow: .8, style: 'basin', edge: { c: [.86, .52, .62], kind: 0, k: .42 } }, seep: .3, soil: [.9, .85, .9],
    flora: { grass: .7, fern: .6, broad: .6, flower: 1, ivy: 1, reed: 0, lily: 1.2, c: { green: G([0x1f5a30, 0x92c850], [0x2a5c50, 0x7cc890], [0x3c6a24, 0xb2cc60]), flower: FL([0xf4ecff, [1, .8, .3]], [0xf0b840, [1, .6, .2]], [0xe88ac8, [1, .85, .4]]) } },
    tone: { bone: 0xeadfc4, bone2: 0x6e6280, eye: [.45, .76, 1.9], cloth: 0x343a94, cloth2: 0x8a6a2e, skin: 0xbcacb4, skin2: 0x56506e, flesh: 0x665c84, flesh2: 0x3e2c48 },
  },
};

const jit = (rng, hex, h = .06, l = .16) => { const c = lin(hex), k = 1 + rng.range(-l, l); return c.map((v, i) => Math.max(0, v * k * (1 + rng.range(-h, h) * (i - 1)))); };

/** Собрать конкретный облик: числа узоров, цвета, свет. */
export function rollTheme(rng, key) {
  key = key || rng.pick(Object.keys(THEMES)); const T = THEMES[key], hue = rng.range(-.09, .09);
  const cs = a => { const k = 1 + rng.range(-.14, .14); return a.map((h, i) => jit(rng, h, .05, i === 2 ? .1 : .04).map((v, q) => v * k * (1 + hue * (q - 1)))); };
  const sd = () => rng.range(0, 90), fl = () => rng.weighted([
    [4, { k: 0, p0: [rng.int(3, 6), rng.int(2, 3), rng.int(4, 5), rng.range(.012, .035)], p1: [rng.range(.001, .004), rng.range(.007, .016), rng.range(.15, .5), rng.range(.6, 1.35)], s: rng.range(6, 9) }],
    [1.6, { k: 1, p0: [rng.int(8, 12), rng.range(.03, .07), 0, 0], s: rng.range(8, 11) }],
    [1.4, { k: 0, p0: [4, 4, 4, .008], p1: [.002, .008, rng.range(.1, .4), rng.range(.5, 1)], s: 6 }],
  ]);
  const wall = rng.weighted([
    [3, { k: 0, p0: [rng.int(6, 8), rng.int(3, 4), rng.int(4, 6), rng.range(.012, .03)], p1: [rng.range(.0015, .004), rng.range(.007, .015), rng.range(.1, .35), rng.range(.7, 1.5)], s: rng.range(6, 9) }],
    [1.5, { k: 0, p0: [rng.int(4, 5), 2, rng.int(3, 4), rng.range(.01, .02)], p1: [rng.range(.0015, .004), rng.range(.009, .018), rng.range(.2, .5), rng.range(.8, 1.3)], s: rng.range(6, 9) }],
    [1.2, { k: 0, p0: [rng.int(5, 6), 2, rng.int(5, 6), rng.range(.03, .045)], p1: [rng.range(.0015, .003), rng.range(.010, .016), rng.range(.1, .3), rng.range(1, 1.6)], s: rng.range(6, 8) }],
  ]);
  const O = T.over, light = rng.weighted([[3, 'even'], [2, 'dim'], [1.4, 'bright'], [1.2, 'accent']]);
  const t = {
    key, name: T.name, T, light, gloom: [.34 * T.dim, .40 * T.dim, .62, .50, .55], // пол, стены, утварь, зелень, туман
    layers: {
      [LAYER.floor]: { ...fl(), c: cs(T.stone), seed: sd() }, [LAYER.floor2]: { ...fl(), c: cs(T.stone).map(c => c.map(v => v * .85)), seed: sd() }, [LAYER.wall]: { ...wall, dir: [-.35, .94], c: cs(T.wallC), seed: sd() },
      [LAYER.trim]: { k: 2, p0: [rng.int(3, 9), rng.range(0, .05), 0, 0], c: cs(T.stone).map(c => c.map(v => v * 1.1)), s: 5, seed: sd() },
      [LAYER.over]: { k: O.k, p0: O.p0 || [0, 0, 0, 0], c: O.c.map(h => jit(rng, h)), s: O.s, seed: sd() },
      [LAYER.wood]: { k: 7, p0: [6, 2, 0, 0], c: cs([0x7a5230, 0xa87846, 0x3a2414]), s: 7, seed: sd() }, [LAYER.metal]: { k: 8, p0: [rng.range(.25, .6), 1, 0, 0], c: cs([0x55555c, 0x848088, 0x7a4424]), s: 5, seed: sd() },
      [LAYER.bone]: { k: 2, p0: [2, 0, 0, 0], c: cs([0xcdbb92, 0xf0e2ba, 0x86704e]), s: 5, seed: sd() }, [LAYER.cloth]: { k: 13, p0: [48, 4, 1, 0], c: key === 'royal' ? [lin(0x3a3a9a), lin(0xe0b04a), lin(0x1a1640)] : [lin(0x9a2424), lin(0xe0a83c), lin(0x3a1010)], s: 4, seed: sd() },
      [LAYER.fancy]: { k: 15, p0: [4, rng.range(.008, .02), rng.range(.5, 1), 0], c: T.fancy ? [lin(0x565a86), lin(0x9a8ca4), lin(0xd8ac54)] : cs([T.stone[0], T.stone[1], T.stone[2]]), s: 5, seed: sd() }, [LAYER.dirt]: { k: 3, p0: [12, .5, 0, 0], c: cs(T.dirt || [0x6a5a42, 0x988464, 0x34291e]), s: 9, seed: sd() },
      [LAYER.moss]: { k: 4, c: T.moss.c.map(h => jit(rng, h, .06, .08)), s: 5, seed: sd() },
      [LAYER.snow]: { k: 11, c: [lin(0xc8d8ea), lin(0xf2f8ff), lin(0x93a9c6)], s: 4, seed: sd() },
    },
    wet: rng.range(...T.wet), over: [LAYER.over, rng.range(.7, 1.2), O.str * rng.range(.6, 1.25), O.sharp], overTint: [1, 1, 1],
    torch: T.torch.map((v, i) => v * (1 + rng.range(-.08, .08) * i)), accent: T.accent, accent2: T.accent2, hero: T.hero, hueA: T.hueA, hueB: T.hueB, sh: T.sh, hi: T.hi, rim: T.rim, zone: [rng.range(.095, .15), rng.range(.075, .12), rng.range(0, 6.28), rng.range(0, 6.28)], ambB: T.ambB.map(v => v * rng.range(.9, 1.2) * (light === 'dim' ? .8 : light === 'bright' ? 1.2 : 1)), amb: T.amb.map(v => v * rng.range(.85, 1.2) * (light === 'dim' ? .75 : light === 'bright' ? 1.25 : 1)), ambG: T.ambG,
    fog: { amb2: T.fog2, dens: rng.range(...T.dens), height: rng.range(.7, 1.25), amb: T.fog, noise: rng.range(.16, .30), drift: rng.range(.08, .2), light: rng.range(.8, 1.15), depthC: T.accent.map(v => v * (light === 'accent' ? .09 : .045)) },
    gain: T.gain, lift: T.lift, torchStep: light === 'dim' ? 13 : light === 'bright' ? 7.5 : 10, torchI: light === 'dim' ? 1.5 : light === 'bright' ? 2.1 : 1.8, flick: rng.range(.10, .34), accentP: light === 'accent' ? .34 : .07,
    moss: LOOK.flora ? T.moss.k * rng.range(.8, 1.2) : 0, flora: LOOK.flora ? T.flora : null, pond: { ...T.pond, p: LOOK.ponds ? T.pond.p : 0 }, seep: LOOK.seep ? T.seep : 0, soil: T.soil,
    wallH: rng.range(2.6, 3.1), arch: rng.pick(['round', 'round', 'beam', 'pointed']), column: rng.pick(['round', 'oct', 'square', 'twist']), pilaster: rng.range(4.5, 6.5), motes: T.motes, props: T.props, uvF: rng.range(.24, .30), uvW: rng.range(.30, .36),
  };
  t.fog.dens = lerp(t.fog.dens, t.fog.dens * 1.3, light === 'dim' ? 1 : 0); return t;
}
/** Город: снежная ночь, тёплые окна, зелень только у горячего источника. */
export function townTheme() {
  const c = (...a) => a.map(lin), f = THEMES.flooded; return {
    key: 'town', town: true, gloom: [.82, .82, .92, .85, .9], name: _t('Хольм'), T: { tone: THEMES.frozen.tone }, light: 'even', layers: {
      [LAYER.floor]: { k: 1, p0: [9, .05, 0, 0], c: c(0x7d7f92, 0xa89c98, 0x2e3044), s: 9, seed: 11 }, [LAYER.floor2]: { k: 0, p0: [4, 3, 4, .02], p1: [.002, .010, .3, .9], c: c(0x868aa0, 0xaea4a4, 0x30344a), s: 7, seed: 5 },
      [LAYER.wall]: { k: 0, p0: [5, 3, 4, .03], p1: [.002, .014, .5, 1.3], dir: [-.35, .94], c: c(0x787c92, 0xa89c98, 0x2a2c40), s: 8, seed: 21 }, [LAYER.trim]: { k: 2, p0: [6, .02, 0, 0], c: c(0x8a90a6, 0xb4acb0, 0x4a4e64), s: 5, seed: 3 },
      [LAYER.over]: { k: 7, p0: [9, 1, 0, 0], c: c(0x5c3f2a, 0x8a6240, 0x2a1a10), s: 7, seed: 31 }, [LAYER.wood]: { k: 7, p0: [6, 2, 0, 0], c: c(0x7a4e2c, 0xb07c48, 0x382012), s: 7, seed: 8 }, [LAYER.metal]: { k: 8, p0: [.35, 1, 0, 0], c: c(0x565a64, 0x868690, 0x7a4424), s: 5, seed: 4 },
      [LAYER.bone]: { k: 2, p0: [2, 0, 0, 0], c: c(0xcdbb92, 0xf0e2ba, 0x86704e), s: 5, seed: 2 }, [LAYER.cloth]: { k: 13, p0: [48, 4, 1, 0], c: c(0x9a2430, 0xe8b04a, 0x3a1016), s: 4, seed: 9 }, [LAYER.snow]: { k: 11, c: c(0xc6d6ee, 0xf4f8ff, 0x94a8cc), s: 4, seed: 12 },
      [LAYER.fancy]: { k: 15, p0: [4, .012, .8, 0], c: c(0x5a6c92, 0x9a94b4, 0xd8ac54), s: 5, seed: 6 }, [LAYER.dirt]: { k: 3, p0: [12, .5, 0, 0], c: c(0x5c4c3c, 0x86725a, 0x2c241e), s: 9, seed: 7 }, [LAYER.moss]: { k: 4, c: c(0x3f8432, 0xa4c64c, 0x1c4222), s: 5, seed: 13 },
      [LAYER.roof]: { k: 9, p0: [7, 7, 0, 0], c: c(0x8a4a3a, 0xb8705a, 0x3c1c1c), s: 7, seed: 14 }, [LAYER.plaster]: { k: 10, p0: [4, .4, 0, 0], c: c(0xcab290, 0xe8d4ae, 0x8a7256), s: 5, seed: 15 }, [LAYER.bark]: { k: 12, p0: [5, 0, 0, 0], c: c(0x5a4434, 0x8a6c50, 0x281c16), s: 8, seed: 16 },
    },
    wet: .12, over: [LAYER.over, 1, 0, .3], overTint: [1, 1, 1], torch: [1, .56, .20], accent: [.24, .74, 1], accent2: [.72, .44, 1], hero: [1, .86, .62], hueA: [1, 1, 1.02], hueB: [1.03, .98, 1.02], sh: [.88, .95, 1.22], hi: [1.10, 1.0, .88], rim: [.52, .62, 1.0], zone: [.085, .075, 1.2, .4],
    amb: [.070, .120, .255], ambB: [.140, .088, .250], ambG: [.040, .048, .085], fog: { amb: [.020, .040, .085], amb2: [.042, .026, .080], dens: .030, height: 1.5, noise: .20, drift: .22, light: .85, depthC: [.02, .03, .06] }, gain: [1, 1, 1.02], lift: [.0008, .0014, .0042],
    moss: .95, flora: { ...f.T, ...f.flora, grass: 1.3, fern: 1.2, flower: 1.1, ivy: 0, reed: 1, lily: 1.1 }, pond: { p: 1, c: [.06, .50, .46], d: [.008, .12, .17], glow: 1, style: 'bank', edge: { c: [.18, .44, .10], kind: 0, k: .8 } }, seep: 0, soil: [.95, .9, .82], wallH: 3, motes: 'snow', uvF: .25, uvW: .34, torchI: 1.8, flick: .22,
  };
}
/** Перенести облик в шейдеры: зоны цвета, туман, оттенки теней и светов. */
export function applyTheme(gfx, U, th) {
  const g = th.gloom || [1, 1, 1, 1, 1], q = g[4]; U.uGloom.value.set(g[0], g[1], g[2], g[3]);
  U.uAmbS.value.setRGB(...th.amb); U.uAmbB.value.setRGB(...th.ambB); U.uAmbG.value.setRGB(...th.ambG); U.uHueA.value.setRGB(...th.hueA); U.uHueB.value.setRGB(...th.hueB); U.uZone.value.set(...th.zone); U.uRim.value.setRGB(...th.rim); const F = gfx.fog, f = th.fog, P = gfx.post;
  Object.assign(F, { dens: f.dens, height: f.height, noise: f.noise, drift: f.drift, light: f.light }); F.amb.setRGB(...f.amb.map(v => v * q)); F.amb2.setRGB(...f.amb2.map(v => v * q)); F.depthC.setRGB(...f.depthC.map(v => v * q)); P.gain.setRGB(...th.gain); P.lift.setRGB(...th.lift); P.sh.setRGB(...th.sh); P.hi.setRGB(...th.hi); gfx.lf.hero.color = th.hero; const w = th.pond; { const k = th.town ? .9 : .58; U.uWatC.value.setRGB(...w.c.map(v => v * k)); U.uWatD.value.setRGB(...w.d.map(v => v * (k + .15))); } /* вода не ярче обитателей */ gfx.void.setRGB(...f.amb.map((v, i) => (v + f.amb2[i]) * .22 * q)); Object.assign(P, th.town ? { expo: 1.12, vig: .55, con: 1.04 } : { expo: 1.10, vig: .72, con: 1.12 });
}
/** Окраска обитателей на один поход: берём палитру темы и слегка сдвигаем. */
export function rollTone(rng, theme) {
  const T = theme.T.tone, o = {}; for (const k in T) { if (k === 'eye') { o.eye = T.eye.map(v => v * rng.range(.9, 1.1)); continue; } const h = T[k], j = rng.range(-.10, .10); let r = 0; [16, 8, 0].forEach((s, i) => { r |= Math.max(0, Math.min(255, Math.round(((h >> s) & 255) * (1 + j * (i - 1) + rng.range(-.05, .05))))) << s; }); o[k] = r; } return o;
}
export function forgeTheme(forge, theme) { for (const k in theme.layers) forge.make(+k, theme.layers[k]); forge.finish(); }

export const MOTES = {
  dust: { n: 260, color: [1, .92, .78], size: .014, vel: [.05, .02, .03], sway: .35, tile: 9, alpha: .55 }, drip: { n: 220, color: [.7, 1, .95], size: .013, vel: [0, .05, 0], sway: .3, tile: 9, alpha: .45 },
  ember: { n: 200, color: [2.6, .8, .2], size: .015, vel: [.06, .32, .04], sway: .45, tile: 0, alpha: .9, lit: false, add: 1 }, frost: { n: 420, color: [.85, .95, 1.1], size: .018, vel: [.10, -.16, .05], sway: .4, tile: 9, alpha: .7 },
  spore: { n: 260, color: [.5, 1.9, .7], size: .017, vel: [.03, .07, .03], sway: .7, tile: 0, alpha: .7, lit: false, add: 1 }, snow: { n: 1500, color: [1, 1.05, 1.2], size: .024, vel: [.35, -.85, .2], sway: .3, tile: 9, alpha: .85, h: 8, box: 15 },
};
