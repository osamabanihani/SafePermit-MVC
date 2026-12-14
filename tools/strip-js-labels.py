"""One-off maintenance helper used for phase 5 (removal of bundled sample data).

Removes the sample site and supervisor label lines ("factory-a": "Factory A", "sup-001": "...") from the page scripts, empties the inline
site label maps and replaces the fabricated reviewer names that were used when no account was signed in with an empty name.
"""
import glob
import re

W = 'src/SafePermit.Web/wwwroot/'
files = [f for f in glob.glob(W + '**/*.js', recursive=True) if '/archive/' not in f.replace(chr(92), '/')]
dict_line = re.compile(r'^[ \t]*"(?:factory-a|plant-b|warehouse-1|warehouse-2|tank-farm|sup-00\d)": "[^"\n]*",?[ \t]*\n', re.M)
inline = re.compile(r'\{ "factory-a":"Factory A", "plant-b":"Plant B", "warehouse-1":"Warehouse 1", "warehouse-2":"Warehouse 2", "tank-farm":"Tank Farm" \}')
fallback = re.compile(r'(actor \? actor\.name : )"(?:Rana Haddad|Sarah Nasser|Ahmad Khalil)"')
for p in files:
    raw = open(p, encoding='utf8', newline='').read()
    crlf = '\r\n' in raw
    s = raw.replace('\r\n', '\n')
    s, c = dict_line.subn('', s)
    s, c2 = inline.subn('{}', s)
    s, c3 = fallback.subn(r'\1""', s)
    if c or c2 or c3:
        open(p, 'w', encoding='utf8', newline='').write(s.replace('\n', '\r\n') if crlf else s)
        print(p.replace(W, ''), 'label lines', c, 'inline', c2, 'fallback names', c3)
