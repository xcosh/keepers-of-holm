// Общие uniform-переменные и куски GLSL, которыми пользуются все материалы.
import * as THREE from 'three';

export const U = {
  uTime: { value: 0 },
  uLF0: { value: null },                          // световое поле: цвет + вес
  uLF1: { value: null },                          // световое поле: направление на свет
  uLFRect: { value: new THREE.Vector4(0, 0, 1 / 40, 1) }, // угол области, 1/размер
  uLvl: { value: null },                          // карта уровня: AO у стен, грязь, влага, вид пола
  uLvlRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  uHero: { value: new THREE.Vector4(0, 0, 0, 1) },
  uCamG: { value: new THREE.Vector2(0.7071, 0.7071) }, // направление на камеру по земле
  uWallCut: { value: new THREE.Vector4(1, 0.78, 0, 0) }, // есть ли низкие стены, их высота (CUT в world/veil.js)
  uVeil: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, // какие клетки стен стоят низкими
  uAmbS: { value: new THREE.Color(0.05, 0.06, 0.09) }, // рассеянный свет сверху
  uAmbG: { value: new THREE.Color(0.02, 0.02, 0.02) }, // и снизу
  uAmbB: { value: new THREE.Color(0.05, 0.06, 0.09) }, // второй цвет рассеянного света: зоны плавно перетекают
  uHueA: { value: new THREE.Color(1, 1, 1) }, uHueB: { value: new THREE.Color(1, 1, 1) }, // оттенки камня в этих зонах
  uZone: { value: new THREE.Vector4(.11, .083, 0, 0) },
  uRim: { value: new THREE.Color(0.25, 0.3, 0.45) },
  uGloom: { value: new THREE.Vector4(1, 1, 1, 1) }, // насколько темны пол, стены, утварь, зелень; существ не касается, поэтому они выделяются
  uTexA: { value: null },
  uTexN: { value: null },
  uDetail: { value: null },
  uOver: { value: new THREE.Vector4(4, 0.25, 0.5, 0.5) }, // слой-накладка: номер, масштаб, сила, резкость
  uOverTint: { value: new THREE.Color(1, 1, 1) },
  uWet: { value: 0.3 },
  uSnow: { value: 0 },
  uWind: { value: new THREE.Vector4(1, 0.3, 0.5, 0) },
  // вода: x — высота поверхности, y — глубина, z — сила бликов на дне и стенах, w — есть ли пруды на уровне
  uWater: { value: new THREE.Vector4(-.24, 1.1, 0, 0) },
  uWatC: { value: new THREE.Color(.05, .35, .32) }, uWatD: { value: new THREE.Color(.01, .07, .10) }, // цвет мелкой и глубокой воды
  uWatE: { value: new THREE.Vector4(.2, .4, .1, 0) }, uWatK: { value: 0 }, // что собирается у стен: цвет и род (0 ряска, 1 лёд, 2 пена), густота
  uMoss: { value: new THREE.Vector4(12, 1.6, 0, .3) }, // мох: слой, масштаб, сила, резкость края
  uSoil: { value: new THREE.Vector4(1, 1, 1, 0) },      // оттенок грунта у воды, w — осыпается ли плитка
  uSeep: { value: 0 },                                  // сила струек на стенах
  uPush: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0)) }, // кто раздвигает траву: x, z, радиус, сила
  uRip: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 9, 0)) }, // круги на воде: x, z, возраст, сила
};

// Всё непрозрачное пишет в четвёртый канал картинки расстояние до себя: туман берёт его оттуда. Отдельная текстура глубины при сглаживании стоила бы четверть кадра.
export const FAR_A = '(.01 / gl_FragCoord.w)';

// h11, h21, h22, h32 — «Hash without Sine», David Hoskins, лицензия MIT: https://www.shadertoy.com/view/4djSRW
export const GLSL_NOISE = /* glsl */`
float h11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 h22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
vec3 h32(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3,p3.yxz+33.33); return fract((p3.xxy+p3.yzz)*p3.zyx); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,r=0.; for(int i=0;i<4;i++){ r+=a*vn(p); p=p*2.03+17.1; a*=.5; } return r/.9375; }
`;

export const GLSL_LF = /* glsl */`
uniform sampler2D uLF0; uniform sampler2D uLF1; uniform vec4 uLFRect; uniform vec4 uZone; uniform vec3 uAmbB;
float zoneK(vec2 p){ float a = sin(p.x*uZone.x + uZone.z + 1.4*sin(p.y*uZone.y*.7 + uZone.w)) * .5 + cos(p.y*uZone.y*1.25 - uZone.z + .9*sin(p.x*uZone.x*.6)) * .5; return smoothstep(-.55, .55, a); }
vec3 lfSoft(vec3 c){ float m = max(c.r, max(c.g, c.b)), e = max(0., m - .50); return c * ((min(m, .50) + e / (1. + e * .95)) / max(m, 1e-4)); } // много огней рядом не выжигают цвет
void lfSample(vec3 wp, vec2 off, out vec3 col, out vec3 dir, out float focus){
  vec2 uv = (wp.xz + off - uLFRect.xy) * uLFRect.z;
  vec4 a = texture2D(uLF0, uv), b = texture2D(uLF1, uv);
  col = lfSoft(a.rgb * exp2(-max(0., wp.y - 2.2) * .8));
  vec3 L = b.xyz / max(a.a, 1e-3);
  focus = clamp(length(L), 0., 1.);
  dir = L / max(focus, 1e-3);
}
`;

export const GLSL_WAVE = /* glsl */`float waveH(vec2 p, float t){ return .0110*sin(p.x*1.15 + p.y*.55 + t*.95) + .0090*sin(p.y*1.45 - p.x*.35 - t*1.12 + 1.7) + .0055*sin((p.x - p.y)*2.4 + t*1.75 + .6); } // вода слегка покачивается`;
// Вода: s — расстояние до берега (внутри пруда больше нуля) из четвёртого канала карты уровня
export const GLSL_WATER = /* glsl */`
float shoreS(float a){ return (a - .5) * 6.; }
${GLSL_WAVE}
float caust(vec2 p, float t){ // живая сетка бликов
  float a = texture2D(uDetail, p*.105 + vec2(t*.011, t*.007)).a, b = texture2D(uDetail, p*.125 - vec2(t*.009, -t*.010) + .43).a;
  float w = 1. - min(1., abs(a - b) * 7.5); return w*w*w; }
vec2 dripRings(vec2 p, float t){ // круги от капель в лужах
  vec2 n = vec2(0.); for (int i=0;i<2;i++){ vec2 q = p*(1.25 + float(i)*.55) + float(i)*7.3, c = floor(q), f = fract(q) - .5; float r = h21(c + float(i)*3.), k = t*(.42+.2*r) + r*9., a = fract(k); vec2 d = f - (h22(c + floor(k)*1.7) - .5)*.5; float l = length(d) + 1e-4, w = l - a*.46; n += d/l * sin(clamp(w*70., -4.7, 4.7)) * exp(-w*w*900.) * (1.-a)*(1.-a); } return n; }
`;

/** Та же зона на стороне программы: по ней свет и утварь выбирают цвет. */
export function zoneAt(x, z) { const u = U.uZone.value, a = Math.sin(x * u.x + u.z + 1.4 * Math.sin(z * u.y * .7 + u.w)) * .5 + Math.cos(z * u.y * 1.25 - u.z + .9 * Math.sin(x * u.x * .6)) * .5, t = Math.min(1, Math.max(0, (a + .55) / 1.1)); return t * t * (3 - 2 * t); }

/** Полноэкранный треугольник: одна общая геометрия на все проходы. */
const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {
  constructor(frag, uniforms = {}, opt = {}) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`,
      fragmentShader: `precision highp float; precision highp int; precision highp sampler2DArray; in vec2 vUv;\n#define texture2D texture\n${frag}`,
      uniforms, depthTest: false, depthWrite: false, ...opt,
    });
    this.mesh = new THREE.Mesh(fsGeo, this.mat);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    this.scene.matrixWorldAutoUpdate = false;
    this.u = this.mat.uniforms;
  }
  render(renderer, target, layer = 0) {
    renderer.setRenderTarget(target, layer);
    renderer.render(this.scene, fsCam);
  }
}

/** Высокие и низкие стены: у низких не рисуется всё, что выше среза. Метки — в world/veil.js. */
export const GLSL_VEIL = /* glsl */`
uniform sampler2D uVeil; uniform vec4 uWallCut;
float veilAt(vec2 p) { ivec2 s = textureSize(uVeil, 0), c = ivec2(floor(p)); return c.x < 0 || c.y < 0 || c.x >= s.x || c.y >= s.y - 1 ? 0. : texelFetch(uVeil, c, 0).r * uWallCut.x; }
vec2 vDir(float k) { return k < -.5 ? vec2(0.) : k < .5 ? vec2(1., 0.) : k < 1.5 ? vec2(-1., 0.) : k < 2.5 ? vec2(0., 1.) : vec2(0., -1.); }
void veil(float c, vec3 p) {
  if (c < .5 || (c > 1.5 && c < 2.5)) return; float a;
  if (c > 99.) { bool lo = c > 199.; if (!lo && p.y < uWallCut.y) return; a = texelFetch(uVeil, ivec2(int(c + .5) - (lo ? 200 : 100), textureSize(uVeil, 0).y - 1), 0).r * uWallCut.x; if (!lo) a = 1. - a; } else
  if (c < 8.) { if (p.y < uWallCut.y) return; a = 1. - veilAt(p.xz + vDir(c < 2. ? -1. : c - 4.) * .4); }
  else if (c < 14.) a = veilAt(p.xz + vDir(c - 10.) * .4);
  else { vec2 d = vDir(c - 16.) * .3; a = veilAt(p.xz + d) * (1. - veilAt(p.xz - d)); }
  if (a > .996) return; ivec2 q = ivec2(gl_FragCoord.xy) & 3; int m = q.x ^ q.y; if ((float((m & 1) << 3 | (q.y & 1) << 2 | (m & 2) | (q.y & 2) >> 1) + .5) / 16. >= a) discard; }`;
