// Материалы: «мир» (стены, полы, дома, утварь) и «существа» (герой, монстры, оружие).
// За основу взят физический материал three.js, свет добавляется из светового поля.
import * as THREE from 'three';
import { U, FAR_A, GLSL_LF, GLSL_NOISE, GLSL_WATER, GLSL_WAVE, GLSL_VEIL } from './shared.js';

const LF_APPLY = (off, ao, env = 0, extra = '', zone = 'zoneK(vWP.xz)', nw = 'inverseTransformDirection(geometryNormal, viewMatrix)') => /* glsl */`
#include <lights_fragment_begin>
{
  vec3 nW = ${nw};
  vec3 lc, ld; float lf;
  lfSample(vWP, ${off}, lc, ld, lf);
  IncidentLight il; il.visible = true; il.color = lc * 3.14159 * lf;
  il.direction = normalize((viewMatrix * vec4(ld, 0.)).xyz);
  RE_Direct(il, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  irradiance += lc * 3.14159 * (.16 + .62 * (1. - lf)) * (.72 + .28 * nW.y);
  vec3 aS = mix(uAmbS, uAmbB, ${zone}); irradiance += 3.14159 * mix(uAmbG, aS, nW.y * .5 + .5) * ${ao};
  ${env ? `vec3 rw = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  float bandE = smoothstep(-.25, .75, rw.y), spotE = pow(max(dot(rw, ld), 0.), mix(12., 2., material.roughness));
  radiance += (mix(uAmbG * 2., aS * 5.5, bandE) + lc * (.16 + .30 * bandE + 1.1 * spotE)) * ${env};` : ''}
  ${extra}
}`;

/** Окно в домах и деревьях: всё, что стоит между камерой и героем, растворяется точками. */
const SEE = /* glsl */`
uniform vec4 uHero;
void seeThru(float kind, vec3 p) { if (kind < 1.5 || kind > 2.5 || uHero.w < .5) return; vec3 h = vec3(uHero.x, 1., uHero.z) - cameraPosition, f = p - cameraPosition; float t = dot(f, h) / dot(h, h); if (t > .985) return;
  float d = length(f - h * t) / max(t, .1), k = smoothstep(2.7, 1.4, d) * smoothstep(.985, .92, t); if (k < .02) return; ivec2 q = ivec2(gl_FragCoord.xy) & 3; int m = q.x ^ q.y; float b = (float((m & 1) << 3 | (q.y & 1) << 2 | (m & 2) | (q.y & 2) >> 1) + .5) / 16.; if (b < k * .95) discard; }`;

const common = m => {
  const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = max(outgoingLight, vec3(0.));\n#include <opaque_fragment>' + (m.transparent ? '' : `\ngl_FragColor.a = ${FAR_A};`)); }; // отрицательный свет дал бы чёрные точки; в четвёртый канал — даль для тумана
  m.customProgramCacheKey = () => m.userData.key;
  return m;
};

// снег ложится одинаково у воды и вдали от неё: цвет с волнами наста, пологие волны, искры
const SNOWY = /* glsl */`if (gSnow > .01) { vec4 sa = texture(uTexA, vec3(vWP.xz * .22, 9.)); sa.rgb *= sa.rgb; float dr = texture2D(uDetail, vWP.xz * .037 + 3.).a * .6 + texture2D(uDetail, vWP.xz * .13).a * .4; gDrift = dr; sa.rgb *= mix(vec3(.46, .56, .80), vec3(.88, .85, .84), smoothstep(.34, .66, dr)) * mix(vec3(.66, .78, 1.), vec3(1.), smoothstep(.35, 1., gSnow)); ta.rgb = mix(ta.rgb * mix(1., .74, smoothstep(0., .35, gSnow)), sa.rgb, smoothstep(.12, .62, gSnow)); gTN = mix(gTN, texture(uTexN, vec3(vWP.xz * .22, 9.)), gSnow); gWet *= 1. - gSnow; }`;
const DUNES = /* glsl */`vec2 dw = (texture2D(uDetail, vWP.xz * .052).rg - .5) * .85 + (texture2D(uDetail, vWP.xz * .19 + .4).rg - .5) * .55;`;
const SPARKLE = /* glsl */`if (gSnow > .5) { vec2 g = floor(vWP.xz * 26.); float sp = step(.9955, h21(g)) * pow(max(0., sin(uTime * 1.3 + h21(g + 7.) * 90. + dot(vViewPosition, vec3(3.1, 2.3, 1.7)))), 12.); totalEmissiveRadiance += sp * reflectedLight.directDiffuse * 3.5; }`;
/** Сухой снег: всё, что дальше трёх метров от озера. Мха, берега, струек и бликов там не бывает, поэтому вместо длинной программы короткая: картинка та же, а видеокарте вдвое легче.
    flat — ровный двор: он не растворяется перед героем, и наклон зёрен считается прямо от осей мира. */
const dryMap = flat => /* glsl */`
        ${flat ? '' : 'seeThru(vL.z, vWP);'}
        vec3 gN = inverseTransformDirection(normalize(vNormal), viewMatrix);
        vec4 ta = texture(uTexA, vec3(vT, vL.x)); ta.rgb *= ta.rgb;
        gTN = texture(uTexN, vec3(vT, vL.x));
        vec2 mq = ${flat ? 'vWP.xz' : 'gN.y > .5 ? vWP.xz : vec2(vWP.x + vWP.z, vWP.y * 1.3)'};
        float n1 = texture2D(uDetail, mq * .045).a, n2 = texture2D(uDetail, mq * .017 + .37).a;
        vec4 lvl = texture2D(uLvl, (vWP.xz + gN.xz * .3 - uLvlRect.xy) * uLvlRect.zw);
        float up = smoothstep(.3, .8, gN.y); gZone = zoneK(vWP.xz);
        { float zk = clamp(gZone + (n2 - .5) * .9 + (n1 - .5) * .35, 0., 1.); ta.rgb *= (.78 + .44 * n2 + .16 * (n1 - .5)) * mix(uHueA, uHueB, mix(zk, 1. - zk, (1. - up) * smoothstep(.2, 2.7, vWP.y) * .55)); }
        gWet = up * smoothstep(.52, .60, uWet * (.55 + .45 * min(1., lvl.b * 1.34)) + (n1 - .5) * .9 + (n2 - .5) * .7 - ta.a * .35 + .17);
        ta.rgb *= 1. - .36 * clamp(gWet + uWet * .4, 0., 1.);
        gSnow = uSnow * smoothstep(.40, .60, vL.y * gN.y + (.5 - ta.a) * .34 + (n1 - .5) * .62 + (n2 - .5) * .34);
        ${SNOWY}
        { float pr = step(4.5, vL.x) * step(vL.x, 8.5); diffuseColor.rgb *= ta.rgb * mix(mix(uGloom.y, uGloom.x, up), uGloom.z, pr); }`;
const FLAT_NORMAL = /* glsl */`{
        vec2 nn = (gTN.rg * 2. - 1.) * (1. - .93 * smoothstep(0., .5, gWet));
        if (gWet > .1) nn += (texture2D(uDetail, vWP.xz * .35 + uTime * .012).rg - texture2D(uDetail, vWP.xz * .31 - uTime * .010 + .5).rg) * .10;
        gNw = normalize(gN + ((vec3(1., 0., 0.) - gN * gN.x) * nn.x + (vec3(0., 0., 1.) - gN * gN.z) * nn.y) * inversesqrt(max(1. - gN.x * gN.x, 1. - gN.z * gN.z)));
        if (gSnow > .02) { ${DUNES} gNw = normalize(gNw + vec3(dw.x, 0., dw.y) * gSnow * .75); }
        normal = (viewMatrix * vec4(gNw, 0.)).xyz; vec3 dn = dFdx(gNw), dm = dFdy(gNw); roughnessFactor = sqrt(clamp(roughnessFactor*roughnessFactor + min(.32, .9*(dot(dn,dn)+dot(dm,dm))), 0., 1.));
      }`;

/** Материал неподвижной геометрии: слой из массива текстур, накладка (мох/снег), лужи. dry — снег вдали от воды: 1 — вещи и склоны, 2 — ровная земля. veil — для стен: низкие рисуются до среза. */
export function worldMaterial({ snow = false, veil = false, dry = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.userData.key = 'world' + (snow ? 'S' : '') + (veil ? 'V' : '') + (dry || '');
  m.onBeforeCompile = s => {
    for (const k of ['uTime', 'uLF0', 'uLF1', 'uLFRect', 'uLvl', 'uLvlRect', 'uHero', 'uVeil', 'uWallCut', 'uAmbS', 'uAmbG', 'uAmbB', 'uZone', 'uHueA', 'uHueB', 'uTexA', 'uTexN', 'uDetail', 'uOver', 'uOverTint', 'uWet', 'uSnow', 'uWater', 'uWatC', 'uMoss', 'uSeep', 'uSoil', 'uGloom']) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
        attribute vec4 aL; varying vec4 vL; varying vec3 vWP; varying vec2 vT;`)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 wpC = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wpC = instanceMatrix * wpC;
        #endif
        wpC = modelMatrix * wpC; vL = aL; vT = uv; vWP = wpC.xyz;
        vec4 mvPosition = viewMatrix * wpC; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpC;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        precision highp sampler2DArray;
        varying vec4 vL; varying vec3 vWP; varying vec2 vT;
        uniform sampler2DArray uTexA; uniform sampler2DArray uTexN; uniform sampler2D uLvl; uniform sampler2D uDetail;
        uniform vec4 uLvlRect, uOver; uniform vec3 uOverTint, uAmbS, uAmbG, uHueA, uHueB; uniform float uWet, uSnow, uTime;
        uniform vec4 uWater, uMoss, uSoil, uGloom; uniform vec3 uWatC; uniform float uSeep;
        ${GLSL_LF} ${GLSL_NOISE} ${GLSL_WATER} ${snow ? SEE : ''} ${veil ? GLSL_VEIL : ''}
        vec4 gTN; float gDrift = .5, gWet, gSnow, gCau, gRing, gTop, gZone; vec3 gFilm, gLc, gNw; vec3 ma0(float l, vec2 u){ vec3 c = texture(uTexA, vec3(u, l)).rgb; return c * c; }
        // сырость на стене: тёмные потёки с рваными краями, по ним изредка скользит тонкая капля. Возвращает сырость, 0, блеск
        vec3 seepF(vec2 p, float t){
          float a = texture2D(uDetail, vec2(p.x*.62, p.y*.035)).a, b = texture2D(uDetail, vec2(p.x*1.9 + .31, p.y*.06 + .2)).a, e = texture2D(uDetail, p*vec2(1.1, .8)).a, r = 0.;
          float w = smoothstep(.50, .72, a*.62 + b*.42 + (e - .5)*.22 + .06*smoothstep(1.2, 3., p.y));
          for (int i=0;i<2;i++) { float sc = 3.1 + float(i)*2.3, x = p.x*sc + float(i)*4.7, id = floor(x), h = h11(id*1.93 + float(i)*17.3 + 3.), k = h11(id*4.1 + 9.); if (h < .52) continue;
            float f = (fract(x) - .5 - (k - .5)*.5 - sin(p.y*2.3 + h*30.)*.05)/sc, q = fract(p.y*.34 + t*(.16 + .22*k) + h*7.); r = max(r, smoothstep(.0085, .002, abs(f))*smoothstep(0., .012, q)*exp(-q*26.)); }
          return vec3(w, 0., r); }`)
      .replace('#include <map_fragment>', dry ? dryMap(dry > 1) : /* glsl */`
        ${snow ? 'seeThru(vL.z, vWP);' : ''}${veil ? 'veil(vL.z, vWP);' : ''}
        vec3 gN = inverseTransformDirection(normalize(vNormal), viewMatrix);
        vec4 ta = texture(uTexA, vec3(vT, vL.x)); ta.rgb *= ta.rgb;
        gTN = texture(uTexN, vec3(vT, vL.x));
        vec2 mq = gN.y > .5 ? vWP.xz : vec2(vWP.x + vWP.z, vWP.y * 1.3);
        float n1 = texture2D(uDetail, mq * .045).a, n2 = texture2D(uDetail, mq * .017 + .37).a;
        vec4 lvl = texture2D(uLvl, (vWP.xz + gN.xz * .3 - uLvlRect.xy) * uLvlRect.zw);
        float up = smoothstep(.3, .8, gN.y);
        // накладка: мох, грязь, кости, лёд… гуще по углам и у подножия стен
        float mk = max(vL.y, 0.) * uOver.z * (mix(smoothstep(1.7, 0., vWP.y) * .8, lvl.g * .8 + (1. - lvl.r) * .55, up) + (n1 - .5) * 1.7 + (n2 - .5) * 1.3);
        if (mk > .02) {
          vec2 ou = vT * uOver.y;
          vec4 oa = texture(uTexA, vec3(ou, uOver.x)); oa.rgb *= oa.rgb;
          float t = smoothstep(0., uOver.w, mk - ta.a * .55 + oa.a * .35 - .08);
          ta.rgb = mix(ta.rgb, oa.rgb * uOverTint, t); ta.a = mix(ta.a, oa.a, t);
          gTN = mix(gTN, texture(uTexN, vec3(ou, uOver.x)), t);
        }
        ta.rgb *= .78 + .44 * n2 + .16 * (n1 - .5);
        float zk = clamp(zoneK(vWP.xz) + (n2 - .5) * .9 + (n1 - .5) * .35, 0., 1.);
        { float zw = mix(zk, 1. - zk, (1. - up) * smoothstep(.2, 2.7, vWP.y) * .55); ta.rgb *= mix(uHueA, uHueB, zw); } // цвет камня перетекает по полу и вверх по стенам
        float shr = shoreS(lvl.a), near = uWater.w * smoothstep(-1.5, .05, shr), wd = uWater.w * (uWater.x - vWP.y + (near > .01 ? waveH(vWP.xz, uTime) : 0.));
        float drip = uSeep * smoothstep(.78, .95, lvl.b) * (1. - up * step(.6, vWP.y)), seepM = drip * (1. - up); gFilm = vec3(0.); gCau = 0.; gLc = vec3(0.); gRing = drip * up;
        float alongW = abs(gN.x) > .5 ? vWP.z : vWP.x; if (seepM > .01) gFilm = seepF(vec2(alongW, vWP.y), uTime) * seepM;
        // у воды плитка осыпается в грунт, поэтому берег начинается без ровной границы
        if (uSoil.w > .5 && shr > -1.3 && up > .5 && vWP.y > -.004) { float so = smoothstep(-.85, -.30, shr + (n1 - .5) * 1.2 + (n2 - .5) * .7 - (ta.a - .4) * .4); if (so > .01) { vec4 sa = texture(uTexA, vec3(vT, 11.)); sa.rgb *= sa.rgb * uSoil.rgb; ta = mix(ta, sa, so); gTN = mix(gTN, texture(uTexN, vec3(vT, 11.)), so); } }
        // мох: сначала в швах, потом подушками; гуще у воды, в углах и под струйками
        if (uMoss.z > 0.) {
          float gm = uMoss.z * abs(vL.y) * (mix(smoothstep(1.35, 0., vWP.y) * .46 + seepM * .8, (1. - lvl.r) * .40 + lvl.g * .16 + drip * .35, up) + .66 * near * smoothstep(1.5, .1, vWP.y) + (n1 - .5) * 1.5 + (n2 - .5) * 1.3 - .16) * smoothstep(.6, .05, wd)${snow ? ' * smoothstep(-2.7, -1.1, shr)' : ''}; gm = min(gm, mix(.60, .82, up));
          if (gm > .03) { vec2 mu = vT * uMoss.y; vec4 ma = texture(uTexA, vec3(mu, uMoss.x)); ma.rgb *= ma.rgb; float t = smoothstep(0., uMoss.w, gm - ta.a * .5 + (ma.a - .5) * .2);
            ta.rgb = mix(ta.rgb, ma.rgb * mix(vec3(.72, .90, .86), vec3(1.10, .98, .66), clamp(zk * .7 + (ma.a - .5) + (n1 - .5), 0., 1.)) * (.75 + .5 * t) * mix(1., .42 + .58 * smoothstep(-.02, .55 + (n1 - .5) * .9, -wd), near * (1. - up)), t); ta.a = mix(ta.a, ma.a, t); gTN = mix(gTN, texture(uTexN, vec3(mu, uMoss.x)), t); }
        }
        float tide = 0.;
        if (near > .01 && up < .5 && vWP.y < 1.1) {
          float hw = -wd, e1 = texture2D(uDetail, vec2(alongW * .19, .31)).a - .5, e2 = texture2D(uDetail, vec2(alongW * .83, vWP.y * .55)).a - .5, e3 = texture2D(uDetail, vec2(alongW * 1.9 + uTime * .013, .7 - uTime * .021)).a - .5;
          float top = .20 + e1 * .62 + e2 * .30, st = near * smoothstep(top + .16, top - .16, hw), alg = near * smoothstep(top * .55 + .06, top * .55 - .14, hw - e2 * .22);
          vec3 gr = mix(ma0(uMoss.x, vec2(alongW, vWP.y) * .9), uWatC * .55, .30);
          ta.rgb = mix(ta.rgb, ta.rgb * vec3(.50, .54, .56), st); ta.rgb = mix(ta.rgb, gr * (.30 + .45 * ta.a), alg * .72); // камень темнеет от сырости, ниже — водоросли
          float lap = near * smoothstep(.055 + e3 * .10, -.015, hw); ta.rgb *= 1. - .30 * lap; tide = max(st * .55, lap);
        }
        gWet = up * smoothstep(.52, .60, uWet * (.55 + .45 * min(1., lvl.b * 1.34)) + drip * .42 + (n1 - .5) * .9 + (n2 - .5) * .7 - ta.a * .35 + .17) * step(wd, .02);
        gWet = max(max(gWet, gFilm.x * .42), tide * .42);
        gTop = ${veil ? 'step(.5, vL.z) * step(.8, gN.y)' : '0.'}; gWet *= 1. - gTop; // наверху стен луж нет
        float damp_ = clamp(gWet + uWet * .4 + seepM * .30 + gFilm.x * 1.05 + near * smoothstep(-.20, -.02, wd) * step(wd, .02) * .8, 0., 1.);
        ta.rgb *= 1. - .36 * damp_ - .16 * min(1., gFilm.x);
        if (near > .01) { // дно пруда и отсветы воды на стенах
          if (wd > 0.) { ta.rgb *= exp(-wd * 2.1 * (1.05 - uWatC / max(max(uWatC.r, uWatC.g), max(uWatC.b, .001)))); gCau = uWater.z * caust(up < .5 ? vec2(alongW, vWP.y * 1.2) : vWP.xz, uTime) * smoothstep(.02, .30, wd) * exp(-wd * .7); }
          else if (up < .5) { float hw = smoothstep(-.4, .5, shr) * smoothstep(1.9, .1, -wd); hw *= smoothstep(-.02, .30, -wd); if (hw > .01) gCau = uWater.z * hw * (.12 + .70 * caust(vec2(alongW, vWP.y * .8 + uTime * .05), uTime)); }
        }
        ${snow ? /* glsl */`
        gSnow = uSnow * smoothstep(.40, .60, vL.y * gN.y - uWater.w * smoothstep(-2.9, -1.3, shr) * 1.3 + (.5 - ta.a) * .34 + (n1 - .5) * .62 + (n2 - .5) * .34);
        ${SNOWY}` : 'gSnow = 0.;'}
        { float pr = step(4.5, vL.x) * step(vL.x, 8.5); diffuseColor.rgb *= ta.rgb * mix(mix(uGloom.y, uGloom.x, up), uGloom.z, pr); }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(gTN.b, .07, smoothstep(.30, 1., gWet)); roughnessFactor = mix(roughnessFactor, roughnessFactor*.72, uWet*(1.-gSnow)); ${dry ? '' : 'roughnessFactor = mix(roughnessFactor, .24, gFilm.x * .75);'}`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vL.w * (1. - gSnow);')
      .replace('#include <normal_fragment_maps>', dry > 1 ? FLAT_NORMAL : /* glsl */`{
        vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vT), s1 = dFdy(vT);
        vec3 a = cross(q1, normal), b = cross(normal, q0);
        vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T,T), dot(B,B)), k = d == 0. ? 0. : inversesqrt(d);
        vec2 nn = (gTN.rg * 2. - 1.) * (1. - .93 * smoothstep(0., .5, gWet));
        if (gWet > .1) { nn += (texture2D(uDetail, vWP.xz * .35 + uTime * .012).rg - texture2D(uDetail, vWP.xz * .31 - uTime * .010 + .5).rg) * .10;${dry ? '' : ' if (gRing > .05) nn += dripRings(vWP.xz, uTime) * gRing * .45;'} }
        normal = normalize(T * k * nn.x + B * k * nn.y + normal);
        ${snow ? /* glsl */`if (gSnow > .02) { ${DUNES} normal = normalize(normal + (viewMatrix * vec4(dw.x, 0., dw.y, 0.)).xyz * gSnow * .75); }` : ''}
                // мелкий рельеф вдали не должен рябить бликами: переводим его в шероховатость
        vec3 dn = dFdx(normal), dm = dFdy(normal); roughnessFactor = sqrt(clamp(roughnessFactor*roughnessFactor + min(.32, .9*(dot(dn,dn)+dot(dm,dm))), 0., 1.));
      }`)
      .replace('#include <lights_fragment_begin>', dry ? LF_APPLY('gN.xz * .42', '(.35 + .65 * lvl.r) * gTN.a', '(.25 + .75 * gWet) * gTN.a', '', 'gZone', dry > 1 ? 'gNw' : undefined) : LF_APPLY('gN.xz * .42', '(.35 + .65 * lvl.r) * gTN.a', '(.25 + .75 * gWet) * gTN.a', 'gLc = lc + aS * 1.4; irradiance += gCau * 3.14159 * (gLc * 1.6 + uWatC * .55);'))
      .replace('#include <aomap_fragment>', /* glsl */`
        { float ao = gTN.a * mix(1., .45 + .55 * lvl.r, up * .9); reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(1., gTN.a, .6); { float wm = gWet * up; reflectedLight.directSpecular *= gTN.a * (1. - clamp(wm * 6., 0., 1.) * clamp((1. - wm) * 30., 0., 1.)); } /* край лужи не блестит: полумокрый камень ловил бы свет ярче и воды, и сухого, и узкие лужицы шли бы белой крошкой */${dry ? '' : ' if (gTop > .5) { float q = clamp(vColor.g * 2.6, 0., 1.); reflectedLight.directSpecular *= q; reflectedLight.indirectSpecular *= q; }'} }
        ${dry ? '' : 'if (gFilm.z > .01) totalEmissiveRadiance += gLc * gFilm.z * .34 * vec3(.85, 1., 1.05); // капля поймала свет'}
        ${snow ? SPARKLE : ''}`);
  };
  return common(m);
}

/** Зелень: колышется, расступается под ногами, просвечивает; на низких стенах видна лишь нижняя часть. */
export function foliageMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.userData.key = 'leaf';
  m.onBeforeCompile = s => {
    for (const k of ['uTime', 'uLF0', 'uLF1', 'uLFRect', 'uVeil', 'uWallCut', 'uAmbS', 'uAmbG', 'uAmbB', 'uZone', 'uPush', 'uGloom']) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
        attribute vec4 aF; // податливость, фаза, свечение, растёт на стене
        varying vec3 vWP; varying float vGl, vCode; uniform vec4 uPush[6]; uniform float uTime; ${GLSL_WAVE}`)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 wpC = modelMatrix * vec4(transformed, 1.); vec4 wpS = wpC; float ph = aF.y * 6.283 + wpC.x * .5 + wpC.z * .38;
        vec2 sw = vec2(sin(uTime * 1.25 + ph) + .45 * sin(uTime * 2.7 + ph * 1.7), cos(uTime * 1.05 + ph * 1.2) + .4 * sin(uTime * 3.1 + ph)) * .042 * aF.x;
        wpC.xz += sw;
        if (aF.w < -.5) wpC.y += waveH(wpC.xz, uTime);
        if (aF.w < .5) { for (int i = 0; i < 6; i++) { vec2 d = wpC.xz - uPush[i].xy; float l = length(d), k = uPush[i].w * aF.x * smoothstep(uPush[i].z, .05, l); wpC.xz += d / max(l, .05) * k * .36; wpC.y -= k * .20; } }
        vWP = wpC.xyz; vGl = aF.z; vCode = aF.w;
        vec4 mvPosition = viewMatrix * wpC; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpS;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vWP; varying float vGl, vCode; uniform vec3 uAmbS, uAmbG; uniform vec4 uGloom; uniform float uTime; ${GLSL_LF} ${GLSL_VEIL}`).replace('#include <map_fragment>', 'if (vCode > .5) veil(vCode, vWP); diffuseColor.rgb *= uGloom.w;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_begin>', LF_APPLY('vec2(0.)', '1.15', 0, 'irradiance += lc * 3.14159 * .26;'))
      .replace('#include <opaque_fragment>', 'outgoingLight += vColor * vGl * (.85 + .25 * sin(uTime * 1.6 + vWP.x * 2. + vWP.z));\n#include <opaque_fragment>');
  };
  return common(m);
}

/** Праздничная ель: aK = вид (0 хвоя, 1 стеклянный шар, 3 огонёк, 4 позолота), собственный свет, доля света от звезды, затенение; aG = отсвет огоньков. uStar — как ярко горит звезда. */
export function firMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }); m.userData.key = 'fir'; m.userData.uStar = { value: 0 };
  m.onBeforeCompile = s => { s.uniforms.uStar = m.userData.uStar;
    for (const k of ['uTime', 'uLF0', 'uLF1', 'uLFRect', 'uHero', 'uAmbS', 'uAmbG', 'uAmbB', 'uZone']) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK; attribute vec3 aG; varying vec4 vK; varying vec3 vWP, vG; uniform float uTime;')
      .replace('#include <project_vertex>', /* glsl */`
        vec4 wpC = modelMatrix * vec4(transformed, 1.); { float r = length(transformed.xz), ph = transformed.x * 1.3 + transformed.z * 1.1 + transformed.y * .8; wpC.xyz += vec3(cos(uTime * .83 + ph) * .006, sin(uTime * 1.07 + ph) * .011, sin(uTime * .71 + ph * 1.2) * .006) * r; } // ветки чуть дышат
        vK = aK; vG = aG; vWP = wpC.xyz; vec4 mvPosition = viewMatrix * wpC; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpC;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
        varying vec4 vK; varying vec3 vWP, vG; uniform float uStar; uniform vec3 uAmbS, uAmbG; ${GLSL_LF} ${SEE}`)
      .replace('#include <map_fragment>', /* glsl */`seeThru(2., vWP); bool leaf = vK.x < .5, orb = vK.x > .5 && vK.x < 1.5, bulb = vK.x > 2.5 && vK.x < 3.5, gilt = vK.x > 3.5;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = leaf ? .72 : orb ? .14 : gilt ? .30 : .92;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gilt ? .85 : 0.;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_begin>', LF_APPLY('vec2(0.)', 'vK.w', '(leaf ? .10 : orb ? 1. : gilt ? .8 : .15)', 'irradiance += lc * 3.14159 * (leaf ? .10 : .16) * vK.w;'))
      .replace('#include <aomap_fragment>', /* glsl */`reflectedLight.indirectDiffuse *= vK.w; reflectedLight.directDiffuse *= .35 + .65 * vK.w; reflectedLight.directSpecular *= leaf ? .35 * vK.w : 1.; totalEmissiveRadiance += vG + vec3(.95, .74, .40) * (vColor + .01) * vK.z * uStar;
        vec3 nWf = inverseTransformDirection(normal, viewMatrix), vWf = normalize(cameraPosition - vWP);
        if (orb || gilt) { float nv = max(dot(nWf, vWf), 0.), h1 = max(dot(nWf, normalize(vWf + normalize(vec3(-.55, .95, .15)))), 0.), h2 = max(dot(nWf, normalize(vWf + normalize(vec3(.75, .10, .55)))), 0.);
          totalEmissiveRadiance += vColor * vK.y * (.35 + .65 * nv) + (vec3(1., .97, .92) * (pow(h1, 260.) * 2.4 + pow(h1, 26.) * .16) + vec3(1., .62, .26) * pow(h2, 90.) * .55) * (gilt ? .5 : 1.) + (vColor * .8 + vec3(.10, .16, .26)) * pow(1. - nv, 3.) * .55; } // блик от неба, отсвет костра и светлый край стекла`)
      .replace('#include <opaque_fragment>', 'if (bulb) outgoingLight = vColor;\n#include <opaque_fragment>');
  };
  return common(m);
}

/** Светящиеся детали (стёкла, угли, руны): цвет вершины больше единицы даёт сияние. */
export function glowMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.userData.key = 'glow';
  m.onBeforeCompile = s => {
    for (const k of ['uTime', 'uHero', 'uVeil', 'uWallCut']) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aL; uniform float uTime; varying float vF; varying vec3 vWP; varying float vKd;`)
      .replace('#include <project_vertex>', /* glsl */`vec4 wpC = modelMatrix * vec4(transformed,1.); vKd = aL.z;
        vWP = wpC.xyz; vF = 1. + aL.w * (.5*sin(uTime*2.1 + wpC.x*1.7 + wpC.z) + .3*sin(uTime*5.3 + wpC.x*3.1));
        vec4 mvPosition = viewMatrix * wpC; gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vF; varying vec3 vWP; varying float vKd;' + SEE + GLSL_VEIL).replace('#include <map_fragment>', 'seeThru(vKd, vWP); veil(vKd, vWP);')
      .replace('#include <opaque_fragment>', 'outgoingLight *= vF;\n#include <opaque_fragment>');
  };
  return common(m);
}

/** Гирлянды: те же светящиеся детали, но появляются они вслед за волной света, а дальше неё их нет. uWave: x, z ели и как далеко от неё уже светло. */
export function bulbMaterial() {
  const m = glowMaterial(), f = m.onBeforeCompile, u = m.userData.uWave = { value: new THREE.Vector3() }; m.userData.key = 'bulb';
  m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.uniforms.uWave = u; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uWave;').replace('outgoingLight *= vF;', 'float wv = uWave.z - distance(vWP.xz, uWave.xy); if (wv < 0.) discard; outgoingLight *= mix(.045, vF, smoothstep(0., 1.2, wv));'); };
  return m;
}

/** Материал существ и их оружия. На каждое существо — своя копия с общими шейдерами. */
export function charMaterial({ ghost = false, share = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, transparent: ghost, side: ghost ? THREE.FrontSide : THREE.FrontSide });
  m.userData.key = 'char' + (ghost ? 'G' : '');
  m.userData.u = share || {
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },   // вспышка удара
    uDis: { value: 0 },                                  // растворение 0…1
    uDisC: { value: new THREE.Color(2.2, .8, .2) },
    uTint: { value: new THREE.Vector4(1, 1, 1, 0) },     // окраска состояния (лёд, яд)
    uGlow: { value: new THREE.Vector3(1, 1, 1) },        // множитель свечения глаз и рун
    uRimK: { value: new THREE.Vector4(1, 1, 1, .5) },    // цвет и сила контура
    uFade: { value: 1 },
  };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, m.userData.u);
    for (const k of ['uTime', 'uLF0', 'uLF1', 'uLFRect', 'uAmbS', 'uAmbG', 'uAmbB', 'uZone', 'uDetail', 'uRim']) s.uniforms[k] = U[k];
    // centroid: на краю треугольника цвет, металл и свечение берутся внутри него, иначе при сглаживании выходят чёрные и цветные точки
    const inside = q => q.replace(/#include <color_pars_(vertex|fragment)>/, 'centroid varying vec3 vColor;').replace(/#include <normal_pars_(vertex|fragment)>/, 'centroid varying vec3 vNormal;'); s.vertexShader = inside(s.vertexShader); s.fragmentShader = inside(s.fragmentShader);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aS; centroid varying vec4 vS; varying vec3 vWP; varying vec3 vBP; varying vec3 vBN; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvS = aS; vBP = position; vBN = normal;`)
      .replace('#include <project_vertex>', /* glsl */`
        ${ghost ? 'transformed += objectNormal * sin(uTime * 3. + position.y * 7. + position.x * 5.) * .012;' : ''}
        #include <project_vertex>
        vec4 wpC = modelMatrix * vec4(transformed, 1.); vWP = wpC.xyz;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpC;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        centroid varying vec4 vS; varying vec3 vWP; varying vec3 vBP; varying vec3 vBN;
        uniform vec4 uFlash, uTint, uRimK; uniform vec3 uGlow, uDisC, uAmbS, uAmbG, uRim; uniform float uDis, uFade, uTime; uniform sampler2D uDetail;
        ${GLSL_LF}
        vec4 gD;`)
      .replace('#include <map_fragment>', /* glsl */`
        { vec3 w = vBN * vBN; w *= w; w /= (w.x + w.y + w.z + 1e-4); float k = 1.35;
          gD = texture2D(uDetail, vBP.zy * k) * w.x + texture2D(uDetail, vBP.xz * k) * w.y + texture2D(uDetail, vBP.xy * k) * w.z; }
        if (uDis > 0.) { float q = gD.a * .8 + gD.b * .2 + (gD.r - .5) * .5; if (q < uDis * 1.1 - .02) discard; }
        diffuseColor.rgb *= mix(1., .55 + .9 * gD.a, vS.w);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint.rgb * (.25 + .75 * dot(diffuseColor.rgb, vec3(.35,.5,.15)) * 2.2), uTint.w);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vS.x + (gD.a - .5) * .20 * vS.w - gD.b * .10 * vS.y, .08, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vS.y;')
      .replace('#include <normal_fragment_maps>', /* glsl */`{ vec2 q = (gD.rg - .5) * mix(.55, .22, vS.y) * vS.w; vec3 t = normalize(cross(normal, vec3(.31, .9, .3))); normal = normalize(normal + t * q.x + cross(normal, t) * q.y); }`)
      .replace('#include <lights_fragment_begin>', LF_APPLY('nW.xz * .22', '1.', '1.', 'irradiance += vec3(.105, .112, .128) * 3.14159 * (.62 + .38 * nW.y);'))
      .replace('#include <opaque_fragment>', /* glsl */`
        { float nv = dot(geometryNormal, geometryViewDir), fr = pow(1. - saturate(abs(nv)), 3.6);
          #ifdef DOUBLE_SIDED
            fr *= smoothstep(-.12, .10, nv); // складка ткани, отвёрнутая от зрителя: контурный свет рисовал на ней светлую щель
          #else
            fr *= smoothstep(-.35, -.05, nv); // тонкие полы и лямки: у отвёрнутых граней не бывает светлой кромки
          #endif
          vec3 nw = inverseTransformDirection(geometryNormal, viewMatrix); vec2 luv = (vWP.xz - uLFRect.xy) * uLFRect.z;
          float amb = dot(texture2D(uLF0, luv).rgb, vec3(.33)) * .5 + .35;
          outgoingLight += uRim * uRimK.rgb * fr * uRimK.w * (nw.y * .5 + .6) * amb * (.35 + .65 * smoothstep(-.6, .5, nw.y));
          outgoingLight += vColor * vS.z * uGlow * (.85 + .15 * sin(uTime * 4. + vBP.y * 6.));
          ${ghost ? /* glsl */`float gf = .46 + .80 * sqrt(fr); outgoingLight = outgoingLight * .5 + vColor * uGlow * (.30 + gf * 1.15); diffuseColor.a = min(1., clamp(gf + vS.z, 0., 1.) * uFade) * smoothstep(-.05, .60, vBP.y);` : 'diffuseColor.a = 1.;'}
          if (uDis > 0.) { float q = gD.a * .8 + gD.b * .2 + (gD.r - .5) * .5; outgoingLight += uDisC * smoothstep(.09, 0., q - uDis * 1.1) * step(.02, uDis); }
          outgoingLight = mix(outgoingLight, uFlash.rgb, uFlash.w); }
        #include <opaque_fragment>`);
  };
  return common(m);
}
/** Быстрая копия материала существа со своими параметрами. */
export function cloneChar(ghost = false) { return charMaterial({ ghost }); }
