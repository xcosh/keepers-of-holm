#!/usr/bin/env python3
"""Скачивает зависимости сборки из реестра npm (без npm и node).

Кладёт в vendor/ только нужные файлы. Версии и контрольные суммы sha512 записаны здесь:
если в реестре вдруг окажется другой архив, скрипт остановится и ничего не распакует.
"""
import base64, hashlib, io, os, sys, tarfile, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VENDOR = os.path.join(ROOT, 'vendor')

PACKAGES = [
    # имя, версия, sha512 архива, {файл в архиве: куда положить}
    ('three', '0.170.0',
     'FQK+LEpYc0fBD+J8g6oSEyyNzjp+Q7Ks1C568WWaoMRLW+TkNNWmenWeGgJjV105Gd+p/2ql1ZcjYvNiPZBhuQ==', {
        'package/build/three.module.js': 'three/three.module.js',
        'package/LICENSE': 'three/LICENSE',
    }),
    ('@esbuild/linux-x64', '0.28.2',
     '4xTZr1FUmSoQW4XIWmit3tzQrUTZM+N3P0XV8xROKYF50XfI7xeO90+1bZvNwxIufQ9hDQVRJH5YhgPVF8A/HQ==', {
        'package/bin/esbuild': 'bin/esbuild',
    }),
    ('@fontsource/ruslan-display', '5.3.1',
     'Akfzqy5aHF4L5HXi6O9m5adjODAz9Kvx7W0Pae+XapEmp907j5ku2JwmcSecWoFQ9FK8TLLvJFPsYPKnsRINBQ==', {
        'package/LICENSE': 'fonts/LICENSE-ruslan-display',
    }),
    ('@fontsource/alegreya-sc', '5.3.1',
     'DVpJayIgxIrQc5CeZZjB3FbjzOl7TNovQK8fBacDZskgJBYVyrSr5+uGyF0nKl6FbDpJ+hopbo+iWuPHlB2e8Q==', {
        'package/files/alegreya-sc-cyrillic-700-normal.woff2': 'fonts/alegreya-sc-cyr-700.woff2',
        'package/files/alegreya-sc-latin-700-normal.woff2': 'fonts/alegreya-sc-lat-700.woff2',
        'package/LICENSE': 'fonts/LICENSE-alegreya-sc',
    }),
    ('@fontsource/alegreya', '5.3.1',
     'KT3tcvvMKftMdxqDAwjb8j6Xy/ww/yvmbcfxKMIDeGzbG0vF4Ago7vzpIj6b8IgVWU9emOHlIowC23ZEgYRHdA==', {
        'package/files/alegreya-cyrillic-500-normal.woff2': 'fonts/alegreya-cyr-500.woff2',
        'package/files/alegreya-latin-500-normal.woff2': 'fonts/alegreya-lat-500.woff2',
        'package/files/alegreya-cyrillic-500-italic.woff2': 'fonts/alegreya-cyr-500i.woff2',
        'package/files/alegreya-latin-500-italic.woff2': 'fonts/alegreya-lat-500i.woff2',
        'package/files/alegreya-cyrillic-800-normal.woff2': 'fonts/alegreya-cyr-800.woff2',
        'package/files/alegreya-latin-800-normal.woff2': 'fonts/alegreya-lat-800.woff2',
        'package/LICENSE': 'fonts/LICENSE-alegreya',
    }),
]


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def main():
    for name, ver, want, files in PACKAGES:
        blob = fetch(f"https://registry.npmjs.org/{name}/-/{name.split('/')[-1]}-{ver}.tgz")
        if base64.b64encode(hashlib.sha512(blob).digest()).decode() != want:
            sys.exit(f'{name}@{ver}: контрольная сумма не совпала, останавливаюсь')
        tar = tarfile.open(fileobj=io.BytesIO(blob), mode='r:gz')
        for src, dst in files.items():
            out = os.path.join(VENDOR, dst)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, 'wb') as f:
                f.write(tar.extractfile(src).read())
            if dst.startswith('bin/'):
                os.chmod(out, 0o755)
        print(f'{name}@{ver}: ок')


if __name__ == '__main__':
    main()
