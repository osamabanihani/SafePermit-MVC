"""One-off maintenance helper used for phase 5 (removal of bundled sample data).

In the published HTML pages: deletes <option> lines that offer a sample site or person, turns the sample names and places that were static
placeholders (sidebar identity, permit detail headers, profile fields) into an em dash that the page script fills with the real value,
and neutralises the translator keys, alt texts and example placeholders that carried them.
"""
import glob
import re
import sys

W = 'src/SafePermit.Web/wwwroot/'
PEOPLE = r'Omar Worker|Layla Hassan|Yazan Saleh|Nour Ali|Sarah Nasser|Rami Nasser|Ahmad Khalil|Sami Odeh|Rana Haddad|Mahmoud Zaid|Omar Khalid|Maya Saleh|Lina Odeh|Yazan Ali'
PLACES = r'Factory [AB]|Plant [AB]|Warehouse [12]|Tank Farm|Utility Area|Roof Access|Loading Bay|Electrical Room|Pump Area|Production Floor|Maintenance Room|Compressor Area|Welding Bay|Roof Zone|Tank 04'
TOKEN = re.compile(r'\b(?:%s|%s)\b' % (PEOPLE, PLACES))
OPTION_LINE = re.compile(r'^\s*<option\b[^>]*>[^<]*</option>\s*$')
PLACEHOLDER = {
    'placeholder="e.g. Factory A"': 'placeholder="e.g. Main plant"',
    'placeholder="e.g. Ahmad Khalil"': 'placeholder="e.g. Full name"',
}


def clean_line(line):
    if not TOKEN.search(line):
        return line
    if OPTION_LINE.match(line):
        return None
    for old, new in PLACEHOLDER.items():
        line = line.replace(old, new)
    # a translator key that would put the sample text back
    line = re.sub(r'\sdata-i18n-(?:text|alt|placeholder)="[^"]*"(?=[^>]*>[^<]*%s)' % TOKEN.pattern, ' data-i18n-ignore=""', line)
    line = re.sub(r'\salt="[^"]*(?:%s)[^"]*"' % TOKEN.pattern, ' alt="Profile picture"', line)
    line = re.sub(r'\sdata-i18n-alt="[^"]*"(?=[^>]*alt="Profile picture")', '', line)
    line = re.sub(r'\svalue="(?:%s)"' % TOKEN.pattern, ' value=""', line)
    line = TOKEN.sub('—', line)
    return line


def main():
    for path in glob.glob(W + '**/*.html', recursive=True):
        if '/archive/' in path.replace(chr(92), '/'):
            continue
        raw = open(path, encoding='utf8', newline='').read()
        crlf = '\r\n' in raw
        lines = raw.replace('\r\n', '\n').split('\n')
        out = []
        for line in lines:
            cleaned = clean_line(line)
            if cleaned is not None:
                out.append(cleaned)
        text = '\n'.join(out)
        if text != raw.replace('\r\n', '\n'):
            open(path, 'w', encoding='utf8', newline='').write(text.replace('\n', '\r\n') if crlf else text)
            print('cleaned', path.replace(W, ''))


if __name__ == '__main__':
    main()
