"""One-off maintenance helper used for phase 5 (removal of bundled sample data).

Removes every <tr>, <article>, <li> or <div> element whose own opening tag names a bundled sample permit (PTW-1000 to PTW-1200).
Usage: python tools/strip-html-samples.py <html file> [<tag>...]   (default tags: tr article li)
Prints what is left that still mentions a sample id so it can be handled by hand.
"""
import re
import sys

SAMPLE = re.compile(r'PTW-1(?:[01]\d\d|200)')
OPEN = re.compile(r'<(tr|article|li|div|section)\b([^>]*)>', re.S)


def element_end(s, start, tag):
    depth = 0
    for m in re.finditer(r'<(/?)%s\b[^>]*>' % tag, s[start:]):
        depth += -1 if m.group(1) else 1
        if depth == 0:
            return start + m.end()
    raise SystemExit('unbalanced <%s> at %d' % (tag, start))


def strip(path, tags):
    raw = open(path, encoding='utf8', newline='').read()
    crlf = '\r\n' in raw
    s = raw.replace('\r\n', '\n')
    removed = 0
    pos = 0
    while True:
        found = None
        for m in OPEN.finditer(s, pos):
            if m.group(1) in tags and SAMPLE.search(m.group(2)):
                found = m
                break
        if not found:
            break
        end = element_end(s, found.start(), found.group(1))
        # swallow the line break after the element
        while end < len(s) and s[end] in ' \t':
            end += 1
        if end < len(s) and s[end] == '\n':
            end += 1
        s = s[:found.start()] + s[end:]
        pos = found.start()
        removed += 1
    open(path, 'w', encoding='utf8', newline='').write(s.replace('\n', '\r\n') if crlf else s)
    left = [i + 1 for i, line in enumerate(s.split('\n')) if SAMPLE.search(line)]
    print('%s: removed %d element(s); %d line(s) still mention a sample id %s' % (path, removed, len(left), left[:12]))


if __name__ == '__main__':
    strip(sys.argv[1], set(sys.argv[2:]) or {'tr', 'article', 'li'})
