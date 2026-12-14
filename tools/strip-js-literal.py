"""One-off maintenance helper used for phase 5 (removal of bundled sample data).

Replaces the object or array literal that follows a declaration with an empty one, matching brackets while skipping strings and comments.
Usage: python tools/strip-js-literal.py <file> <regex of the text right before the literal> [--array]
The match must be unique; nothing is written when it is not.
"""
import re
import sys


def literal_end(s, i):
    """i is the index of the opening bracket; returns the index just after its matching closing bracket."""
    pairs = {'{': '}', '[': ']', '(': ')'}
    stack = []
    n = len(s)
    while i < n:
        c = s[i]
        if c in '\'"`':
            q = c
            i += 1
            while i < n and s[i] != q:
                i += 2 if s[i] == '\\' else 1
        elif c == '/' and s[i + 1:i + 2] == '/':
            i = s.index('\n', i)
            continue
        elif c == '/' and s[i + 1:i + 2] == '*':
            i = s.index('*/', i) + 1
        elif c in pairs:
            stack.append(pairs[c])
        elif c in '}])':
            if not stack or stack.pop() != c:
                raise SystemExit('unbalanced brackets near %d' % i)
            if not stack:
                return i + 1
        i += 1
    raise SystemExit('literal does not end')


def strip(path, pattern, empty):
    raw = open(path, encoding='utf8', newline='').read()
    crlf = '\r\n' in raw
    s = raw.replace('\r\n', '\n')
    found = list(re.finditer(pattern, s))
    if len(found) != 1:
        raise SystemExit('%s: pattern matched %d times: %s' % (path, len(found), pattern))
    start = found[0].end()
    while s[start] in ' \n\t':
        start += 1
    if s[start] not in '{[':
        raise SystemExit('%s: no literal after the pattern' % path)
    end = literal_end(s, start)
    s = s[:start] + empty + s[end:]
    open(path, 'w', encoding='utf8', newline='').write(s.replace('\n', '\r\n') if crlf else s)
    print('emptied', path, '(%d chars removed)' % (end - start - len(empty)))


if __name__ == '__main__':
    strip(sys.argv[1], sys.argv[2], '[]' if '--array' in sys.argv else '{}')
