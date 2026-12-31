#!/usr/bin/env python3
"""Собирает игру в один файл index.html: код, стили и шрифты внутри, из сети ничего не нужно.

    python3 tools/build.py          обычная сборка
    python3 tools/build.py --dev    без сжатия, удобнее искать ошибки (кладёт в build/dev.html)
"""
import base64, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = [('Alegreya', 'alegreya', 500, 'normal', '500'), ('Alegreya', 'alegreya', 500, 'italic', '500i'), ('Alegreya', 'alegreya', 800, 'normal', '800'), ('Alegreya SC', 'alegreya-sc', 700, 'normal', '700')]
SITE = 'https://xcosh.github.io/keepers-of-holm/'  # где лежит игра: адрес нужен карточке ссылки
RANGE = {'cyr': 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116', 'lat': 'U+0000-00FF,U+2000-206F,U+2190-2199,U+2212,U+25A0-25FF,U+20BD'}


def fonts():
    out = []
    for name, file, weight, style, tail in FONTS:
        for part, rng in RANGE.items():
            data = base64.b64encode((ROOT / 'vendor/fonts' / f"{file}-{part}{'-' + tail if tail else ''}.woff2").read_bytes()).decode()
            out.append(f"@font-face{{font-family:'{name}';font-weight:{weight};font-style:{style};font-display:block;unicode-range:{rng};src:url(data:font/woff2;base64,{data}) format('woff2')}}")
    # имя Ruslan Display авторы оставили за собой, урезанную копию так называть нельзя, поэтому этот шрифт целиком
    data = base64.b64encode((ROOT / 'src/fonts/ruslan-full.woff2').read_bytes()).decode()
    out.append(f"@font-face{{font-family:'Ruslan Display';font-weight:400;font-style:normal;font-display:block;src:url(data:font/woff2;base64,{data}) format('woff2')}}")
    return '\n'.join(out)


def licenses():
    """Тексты лицензий: они обязаны ехать вместе с чужим кодом и шрифтами, а игра — это один файл."""
    read = lambda f: (ROOT / 'vendor' / f).read_text('utf8').strip()
    ale, rus = read('fonts/LICENSE-alegreya'), read('fonts/LICENSE-ruslan-display')
    ofl = ale.split('\n', 1)[1].strip()
    for other in (rus, read('fonts/LICENSE-alegreya-sc')):
        if other.split('\n', 1)[1].strip() != ofl: sys.exit('Тексты лицензий шрифтов разошлись, проверьте vendor/fonts')
    owner = lambda t: t.split('\n', 1)[0].split(') ')[0].rstrip(')') + (')' if '(' in t.split('\n', 1)[0] else '')
    three = read('three/LICENSE'); mit = three[three.index('Permission is hereby granted'):]
    ours = ('Hash without Sine, https://www.shadertoy.com/view/4djSRW\nCopyright (c) 2014 David Hoskins\n\n'
            'Smooth minimum, distance functions, distance to Voronoi borders, https://iquilezles.org/articles/\nCopyright (c) Inigo Quilez\n\n'
            'Catmull-Rom texture filtering, https://gist.github.com/TheRealMJP/c83b8c0f46b63f3a88a5986f4fa982b1\nCopyright (c) 2019 MJP')
    ruslan = (ROOT / 'src/fonts/OFL-ruslan-display.txt').read_text('utf8').split('\n', 1)[0].strip()
    sounds = ('Recordings mixed into the sounds that open an onslaught and the voices of the dead in it, all dedicated to the public domain (CC0 1.0):\n'
              '"scratch_short_dry" by perspektywa_tn, https://freesound.org/people/perspektywa_tn/sounds/844109/\n'
              '"Marching in #2", "Zombie #6", "Grunts" by Joseph SARDIN, https://bigsoundbank.com')
    text = f"Third-party notices. Each license below applies only to the part named above it.\n\n{sounds}\n\n\nthree.js\n\n{three}\n\n\n{ours}\n\nThe MIT License\n\n{mit}\n\n\nAlegreya, Alegreya SC\n{owner(ale)}\n\nRuslan Display\n{ruslan}\n\n{ofl}\n"
    if '-->' in text or '<!--' in text: sys.exit('Лицензию нельзя положить в комментарий HTML')
    return text


def bundle(dev):
    cmd = [str(ROOT / 'vendor/bin/esbuild'), 'main.js', '--bundle', '--format=iife', '--target=es2021', '--charset=utf8', '--loader:.css=text', '--alias:three=../vendor/three/three.module.js', '--legal-comments=none', '--log-level=warning']
    if not dev: cmd.append('--minify')
    r = subprocess.run(cmd, cwd=ROOT / 'src', capture_output=True)
    if r.stderr: print(r.stderr.decode('utf8', 'replace'), file=sys.stderr)  # esbuild может разрезать русскую букву пополам
    if r.returncode: sys.exit('Сборка не удалась')
    return r.stdout.decode('utf8')


def main():
    dev = '--dev' in sys.argv
    if not (ROOT / 'vendor/bin/esbuild').exists(): sys.exit('Сначала скачайте зависимости: python3 tools/setup.py')
    js = re.sub(r'</(script)', r'<\\/\1', bundle(dev), flags=re.I)
    html = (ROOT / 'src/index.src.html').read_text('utf8').replace('/*FONTS*/', fonts()).replace('/*BUNDLE*/', js).replace('%SITE%', SITE)
    note = '<!-- Внутри: three.js и несколько известных формул (MIT), шрифты Alegreya, Alegreya SC и Ruslan Display (SIL OFL 1.1). Тексты лицензий в конце файла. -->\n'
    html = html.replace('<head>\n', '<head>\n' + note, 1)
    law = licenses()
    html = html.rstrip() + f'\n<!--\n{law}-->\n'
    for bad in ('/home/', '/Users/', '/tmp/'):
        if bad in html: sys.exit(f'В сборку попал путь с этого компьютера: {bad}')
    out = ROOT / ('build/dev.html' if dev else 'index.html')
    out.parent.mkdir(exist_ok=True)
    out.write_text(html, 'utf8')
    if not dev: (ROOT / 'THIRD-PARTY-LICENSES.txt').write_text(law, 'utf8')
    print(f'{out.relative_to(ROOT)}: {len(html.encode()) / 1e6:.2f} МБ')


if __name__ == '__main__':
    main()
