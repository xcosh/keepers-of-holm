#!/usr/bin/env python3
"""Сверка перевода. Русская строка в коде служит ключом: _t('…'), _t`… ${x}` или _k('…'), английская лежит в src/en.js.
Печатает строки без перевода, лишние строки словаря, расхождения подстановок и меток, русские строки мимо _t.
Запуск: python3 tools/perevod.py"""
import pathlib
import re
import sys

SRC = pathlib.Path(__file__).resolve().parent.parent / 'src'
CYR = re.compile('[А-Яа-яЁё]')
WORD = re.compile(r'[A-Za-z_$А-Яа-яЁё#][\w$]*')
NUM = re.compile(r'0[xX][\da-fA-F]+|\d*\.?\d+(?:[eE][+-]?\d+)?|\d+\.?')
KEYWORDS = {'return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'instanceof', 'yield', 'await'}
BEFORE_RE = set('(,=:[!&|?{};+-*%<>~^') | {'=>', 'kw'}  # после этого косая черта начинает регулярное выражение


def literals(s):
    """Строки и шаблоны исходника: (вид, начало, конец, куски шаблона)."""
    out, i, n, prev, stack, opened = [], 0, len(s), None, [], []

    def piece(i):  # кусок шаблона до ` или ${
        while s[i] != '`' and s[i:i + 2] != '${':
            i += 2 if s[i] == '\\' else 1
        return i, s[i] == '`'

    while i < n:
        c = s[i]
        if c.isspace():
            i += 1
        elif s.startswith('//', i):
            i = s.find('\n', i) if s.find('\n', i) >= 0 else n
        elif s.startswith('/*', i):
            i = s.index('*/', i) + 2
        elif c in '"\'':
            j = i + 1
            while s[j] != c:
                j += 2 if s[j] == '\\' else 1
            out.append(('str', i, j + 1, None)); prev, i = 'lit', j + 1
        elif c == '`' or c == '}' and stack and stack[-1] == '${':
            if c == '`':
                opened.append([i, []])
            else:
                stack.pop()
            e, end = piece(i + 1); opened[-1][1].append((i + 1, e))
            if end:
                a, parts = opened.pop(); out.append(('tpl', a, e + 1, parts)); prev, i = 'lit', e + 1
            else:
                stack.append('${'); prev, i = '(', e + 2
        elif c == '/' and (prev is None or prev in BEFORE_RE):
            j, box = i + 1, False
            while s[j] != '/' or box:
                box = s[j] == '[' or box and s[j] != ']'
                j += 2 if s[j] == '\\' else 1
            i, prev = j + 1, 'lit'
            while i < n and s[i].isalpha():
                i += 1
        elif m := WORD.match(s, i):
            prev, i = 'kw' if m.group(0) in KEYWORDS else 'id', m.end()
        elif m := NUM.match(s, i):
            prev, i = 'lit', m.end()
        elif s.startswith('=>', i):
            prev, i = '=>', i + 2
        elif s[i:i + 2] in ('++', '--'):
            prev, i = ('lit' if prev in ('id', 'lit', ')', ']') else '('), i + 2
        else:
            if c in '([{':
                stack.append(c)
            elif c in ')]}':
                stack.pop()
            prev, i = c, i + 1
    return sorted(out, key=lambda q: q[1])


def plain(t):
    """Строка, какой её увидит программа."""
    return re.sub(r'\\(u[\da-fA-F]{4}|.)', lambda m: chr(int(m[1][1:], 16)) if len(m[1]) == 5 else {'n': '\n', 't': '\t'}.get(m[1], m[1]), t, flags=re.S)


def dictionary(path):
    s = path.read_text(); L = [q for q in literals(s) if q[0] == 'str']
    return {plain(s[a[1] + 1:a[2] - 1]): plain(s[b[1] + 1:b[2] - 1]) for a, b in zip(L[::2], L[1::2])}


def main():
    en, used, raw = dictionary(SRC / 'en.js'), {}, []
    for f in sorted(SRC.rglob('*.js')):
        if f.name in ('en.js', 'lang.js', 'rehearse.js', 'horde.js'):
            continue
        s = f.read_text(); name = str(f.relative_to(SRC)); keys = []
        for kind, a, b, parts in literals(s):
            head = s[max(0, a - 5):a]
            if kind == 'str' and re.search(r'(?<![\w$])_[tk]\($', head):
                k = plain(s[a + 1:b - 1])
            elif kind == 'tpl' and re.search(r'(?<![\w$])_t\(?$', head):
                k = ''.join(plain(s[x:y]) + ('{%d}' % i if i < len(parts) - 1 else '') for i, (x, y) in enumerate(parts))
            else:
                text = s[a:b] if kind == 'str' else ''.join(s[x:y] for x, y in parts)
                if CYR.search(text):
                    raw.append((name, s.count('\n', 0, a) + 1, text[:80]))
                continue
            used.setdefault(k, name)
    bad = 0

    def say(title, rows):
        nonlocal bad
        if rows:
            bad += len(rows); print(f'{title}: {len(rows)}')
            for r in rows:
                print('  ', r)
    holes = lambda t: set(re.findall(r'\{(\d+)[|}]', t)); tags = lambda t: sorted(re.findall(r'<[^>]+>', t))
    say('Без английского перевода', [f'{f}: {k!r}' for k, f in used.items() if k not in en])
    say('Лишние строки словаря', [repr(k) for k in en if k not in used])
    say('Лишняя подстановка в переводе', [f'{k!r} → {en[k]!r}' for k in used if k in en and holes(en[k]) - holes(k)])
    say('Слово по числу есть, а самого числа нет', [f'{k!r} → {en[k]!r}' for k in used if k in en and {m for m in re.findall(r'\{(\d+)\|', en[k])} - set(re.findall(r'\{(\d+)\}', en[k]))])
    say('Метки не совпадают', [f'{k!r} → {en[k]!r}' for k in used if k in en and tags(k) != tags(en[k])])
    say('Русские буквы в переводе', [f'{k!r} → {v!r}' for k, v in en.items() if CYR.search(v)])
    if '--raw' in sys.argv:
        for r in raw:
            print('мимо _t:', *r)
    print(f'строк {len(used)}, замечаний {bad}, русских строк мимо _t {len(raw)} (показать: --raw)')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
