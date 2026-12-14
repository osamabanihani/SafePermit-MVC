"""Build the offline Arabic project handbook and source indexes; no SQL/network/application startup.

Python standard library only. Run from any directory. --check compares generated artifacts without writing.
The source indexes describe declarations, not an OpenAPI contract or a live database inspection.
"""
from pathlib import Path
import argparse
import html
import json
import re

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "handbook"
CHAPTERS = [
    "README.ar.md", "01-architecture.ar.md", "02-roles.ar.md", "03-workflows.ar.md",
    "04-safety.ar.md", "05-commercial-integrations.ar.md", "06-data.ar.md",
    "07-operations.ar.md", "08-testing-release.ar.md", "09-development.ar.md",
    "10-api-index.ar.md", "11-data-dictionary.ar.md", "12-page-index.ar.md",
]


def read(path):
    return path.read_text(encoding="utf-8-sig")


def rel(path):
    return path.relative_to(ROOT).as_posix()


def source(path, line=None):
    return "../../" + rel(path) + (f"#L{line}" if line else "")


def cell(value):
    return str(value).replace("|", "&#124;").replace("\n", " ")


def collect():
    endpoints = []
    web = ROOT / "src" / "SafePermit.Web"
    for path in sorted(web.rglob("*.cs")):
        if any(p in ("bin", "obj") for p in path.parts):
            continue
        text = read(path)
        classes = list(re.finditer(r"public\s+(?:sealed\s+|partial\s+|abstract\s+)*class\s+(\w+)", text))
        for index, cls in enumerate(classes):
            # Attribute arguments may contain route braces; never split on a closing brace.
            header = re.search(r'((?:\[[^\r\n]*\]\s*)+)$', text[:cls.start()])
            attrs = header[1] if header else ""
            prefix = re.findall(r'\bRoute\("([^"]*)"\)', attrs)
            policy = re.findall(r'\bAuthorize\(Policy\s*=\s*([^\)]+)\)', attrs)
            end = classes[index + 1].start() if index + 1 < len(classes) else len(text)
            body = text[cls.end():end]
            for method in re.finditer(r'\bHttp(Get|Post|Put|Patch|Delete|Head|Options)(?:\("([^"]*)"\))?(?=\s*[,\]])', body):
                template = method[2] or ""
                if template.startswith(("/", "~/")):
                    route = "/" + template.lstrip("~/")
                elif template.startswith("api/"):
                    route = "/" + template if not prefix else "/" + prefix[-1].strip("/") + "/" + template
                else:
                    route = "/" + "/".join(s.strip("/") for s in [(prefix[-1] if prefix else ""), template] if s)
                route = route.replace("[controller]", cls[1].removesuffix("Controller"))
                following = body[method.end():]
                signature = re.search(r'public\s+(?:async\s+)?[^\n{;=]*?\b(\w+)\s*\(', following)
                signature_start = signature.start() if signature else 300
                prior = re.search(r'((?:\[[^\r\n]*\]\s*)*)\[[^\[\]\r\n]*$', body[:method.start()])
                decorations = (prior[0] if prior else "") + following[:signature_start]
                method_policy = re.findall(r'\bAuthorize\(Policy\s*=\s*([^\)]+)\)', decorations)
                anonymous = bool(re.search(r'\bAllowAnonymous\b', decorations + attrs))
                endpoint_policy = "AllowAnonymous" if anonymous else (method_policy[-1] if method_policy else (policy[-1] if policy else "راجع الحارس داخل الإجراء"))
                position = cls.end() + method.start()
                endpoints.append(dict(method=method[1].upper(), route=route.rstrip("/") or "/", controller=cls[1], action=signature[1] if signature else "—", policy=endpoint_policy, file=rel(path), line=text[:position].count("\n") + 1))
    context = read(ROOT / "src/SafePermit.Data/SafePermitDbContext.cs")
    sets = dict(re.findall(r'public DbSet<(\w+)>\s+(\w+)\s*=>', context))
    mappings = {}
    for path in sorted((ROOT / "src/SafePermit.Data/Configurations").glob("*.cs")):
        text = read(path)
        blocks = list(re.finditer(r'\bEntity<(\w+)>\s*\(', text))
        for i, block in enumerate(blocks):
            body = text[block.end():blocks[i + 1].start() if i + 1 < len(blocks) else len(text)]
            table = re.search(r'\.ToTable\("([^"]+)"', body)
            if table:
                mappings[block[1]] = dict(table=table[1], file=rel(path), line=text[:block.start()].count("\n") + 1,
                    constraints=re.findall(r'HasCheckConstraint\("([^"]+)"', body),
                    indexes=re.findall(r'HasDatabaseName\("([^"]+)"', body))
    entities = []
    for path in sorted((ROOT / "src/SafePermit.Data/Entities").glob("*.cs")):
        text = read(path)
        declarations = list(re.finditer(r'public\s+(?:sealed\s+|partial\s+)*class\s+(\w+)', text))
        for i, name in enumerate(declarations):
            body = text[name.end():declarations[i + 1].start() if i + 1 < len(declarations) else len(text)]
            props = []
            for prop in re.finditer(r'public\s+([\w<>?,\[\] ]+?)\s+(\w+)\s*\{\s*get;\s*set;\s*\}', body):
                typ = prop[1].strip()
                scalar = typ.rstrip("?") in {"string", "int", "long", "short", "byte", "bool", "decimal", "double", "float", "DateTime", "DateTimeOffset", "DateOnly", "TimeOnly", "Guid", "byte[]"}
                props.append(dict(name=prop[2], type=typ, scalar=scalar, line=text[:name.end() + prop.start()].count("\n") + 1))
            entities.append(dict(name=name[1], dbset=sets.get(name[1]), file=rel(path), mapping=mappings.get(name[1]), properties=props))
    entities.sort(key=lambda e: e["name"])
    pages = []
    for path in sorted((web / "wwwroot").rglob("index.html")):
        if any(p in ("archive", "docs") for p in path.relative_to(web / "wwwroot").parts):
            continue
        route = "/" + path.parent.relative_to(web / "wwwroot").as_posix().strip(".")
        if not route.endswith("/"):
            route += "/"
        pages.append(dict(route=route, file=rel(path)))
    migrations = [p.stem for p in sorted((ROOT / "src/SafePermit.Data/Migrations").glob("*.cs")) if not p.name.endswith(".Designer.cs") and "Snapshot" not in p.name]
    return dict(endpoints=endpoints, entities=entities, pages=pages, migrations=migrations)


def generated_markdown(data):
    api = ["# فهرس واجهات API", "", "فهرس مستخرج من سمات HTTP في ملفات C# بتاريخ توثيق 2026-12-07. يعرض المسار والسياسة المعلنة وموقع المصدر. ليس OpenAPI مولّدًا من التطبيق؛ القيود داخل الإجراءات وصلاحيات الموقع وFeature flags والشكل الكامل للطلب تبقى في المصدر والعقود المرتبطة. وجود المسار لا يثبت إتاحته في بيئة حالية.", "", f"عدد تعريفات HTTP المفهرسة: **{len(data['endpoints'])}**. حدّا `/healthz` و`/healthz/db` المعرّفان في Program مذكوران في فصل التشغيل خارج هذا العد.", "", "| الطريقة | المسار | السياسة المعلنة | الإجراء والمصدر |", "| --- | --- | --- | --- |"]
    for e in sorted(data["endpoints"], key=lambda x: (x["route"], x["method"])):
        api.append(f"| `{e['method']}` | `{cell(e['route'])}` | `{cell(e['policy'])}` | [{e['controller']}.{e['action']}]({source(ROOT / e['file'], e['line'])}) |")
    api += ["", "## قراءة العقود", "", "للمصادقة وCSRF: [AUTH-API](../AUTH-API.md). للمهام والتصاريح والسلامة: [SERVER-DATA-API](../SERVER-DATA-API.md). للتجارة والدفع: [COMMERCIAL-SERVER-API](../COMMERCIAL-SERVER-API.md). الحقول المذكورة في ملفات `*.proposed.json` تاريخية/مقترحة وليست دليل التنفيذ الحالي. مراجعة [فصل التطوير](09-development.ar.md) تشرح أخطاء HTTP وإعادة المحاولة.", ""]
    db = ["# قاموس نموذج البيانات", "", "مستخرج من Entity classes وDbSets وإعدادات EF في المصدر. هذا وصف للكود، وليس فحصًا لـSQL Server أو قاعدة المالك. الحقول الملاحية ليست أعمدة مستقلة، و`?` يعني nullable في C#؛ تعريف العمود والـconstraints الفعلي في configuration/migration. الحقول الموروثة من IdentityUser وIdentityRole لا تتكرر هنا؛ راجع أنواع ASP.NET Core Identity الأساسية وإعداد EF لها. لا يُحذف جدول لأن اسمه لا يظهر في رحلة مستخدم.", "", f"كيانات مفهرسة: **{len(data['entities'])}**؛ تعريفات DbSet في السياق: **{sum(e['dbset'] is not None for e in data['entities'])}**؛ migrations بالمصدر: **{len(data['migrations'])}**.", "", "| الكيان | DbSet | الجدول المعرّف | المصدر |", "| --- | --- | --- | --- |"]
    for e in data["entities"]:
        db.append(f"| `{e['name']}` | `{e['dbset'] or '—'}` | `{e['mapping']['table'] if e['mapping'] else 'راجع إعداد EF'}` | [تعريف الكيان]({source(ROOT / e['file'])}) |")
    db += ["", "## الحقول حسب الكيان", ""]
    for e in data["entities"]:
        db += [f"### {e['name']}", "", f"[المصدر]({source(ROOT / e['file'])})", "", "| الحقل | نوع C# | التصنيف |", "| --- | --- | --- |"]
        db += [f"| `{p['name']}` | `{cell(p['type'])}` | {'قيمة' if p['scalar'] else 'علاقة ملاحية أو نوع يحتاج مراجعة'} |" for p in e["properties"]]
        if e["mapping"]:
            m = e["mapping"]
            db += ["", f"[إعداد الجدول والقيود]({source(ROOT / m['file'], m['line'])})؛ CHECK: " + (", ".join(f"`{x}`" for x in m["constraints"]) or "لا CHECK التقطه الفهرس") + "."]
        db.append("")
    pages = ["# فهرس صفحات الموقع", "", "مسارات مجلدات `index.html` الحالية تحت wwwroot، عدا archive والوثائق. وجود ملف لا يعني أن كل دور يستطيع فتحه؛ الحارس الخادمي وواجهات API يتحققان من الجلسة والدور. الملفات العامة الأخرى مثل صفحات redirect أو landing لا تختزل في هذا العد.", "", f"عدد الصفحات المفهرسة: **{len(data['pages'])}**.", "", "| المسار | ملف الصفحة |", "| --- | --- |"]
    pages += [f"| `{p['route']}` | [index.html]({source(ROOT / p['file'])}) |" for p in data["pages"]]
    return {"10-api-index.ar.md": "\n".join(api), "11-data-dictionary.ar.md": "\n".join(db), "12-page-index.ar.md": "\n".join(pages) + "\n"}


def inline(text, all_chapters):
    tokens = []
    def keep(mark):
        tokens.append(mark)
        return f"\x01{len(tokens)-1}\x02"
    text = re.sub(r'`([^`]+)`', lambda m: keep('<code dir="ltr">' + html.escape(m[1]) + '</code>'), text)
    def link(m):
        label, url = m[1], m[2]
        if url.split("#")[0] in all_chapters:
            url = "#chapter-" + str(all_chapters.index(url.split("#")[0]))
        return keep(f'<a href="{html.escape(url, quote=True)}">{html.escape(label)}</a>')
    text = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', link, text)
    # Keep date/range order legible inside Arabic paragraphs and table cells.
    text = re.sub(r'\b(?:\d{4}-\d{2}-\d{2}|\d+[–-]\d+)\b',
                  lambda m: keep('<bdi dir="ltr">' + m[0] + '</bdi>'), text)
    text = html.escape(text)
    text = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', text)
    for i, token in enumerate(tokens):
        text = text.replace(f"\x01{i}\x02", token)
    return text


def render_markdown(md):
    lines = md.splitlines(); output = []; i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1; continue
        if line.startswith("```"):
            lang = line[3:].strip(); block = []; i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                block.append(lines[i]); i += 1
            output.append('<pre dir="ltr"><code>' + html.escape("\n".join(block)) + '</code></pre>'); i += 1; continue
        heading = re.match(r'^(#{1,6})\s+(.+)', line)
        if heading:
            level = min(6, len(heading[1]) + 1)
            output.append(f'<h{level}>{inline(heading[2], CHAPTERS)}</h{level}>'); i += 1; continue
        if line.startswith("| "):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                row = lines[i].strip().strip("|").split("|")
                if not all(re.fullmatch(r'[\s:-]+', c) for c in row):
                    rows.append([c.strip() for c in row])
                i += 1
            output.append('<div class="table-wrap"><table>')
            for j, row in enumerate(rows):
                tag = 'th' if j == 0 else 'td'
                output.append('<tr>' + ''.join(f'<{tag}>' + inline(c, CHAPTERS) + f'</{tag}>' for c in row) + '</tr>')
            output.append('</table></div>'); continue
        if re.match(r'^[-*]\s|^\d+\.\s', line):
            ordered = bool(re.match(r'^\d+\.', line)); tag = 'ol' if ordered else 'ul'; output.append(f'<{tag}>')
            while i < len(lines) and re.match(r'^[-*]\s|^\d+\.\s', lines[i]):
                value = re.sub(r'^(?:[-*]|\d+\.)\s+', '', lines[i]); output.append('<li>' + inline(value, CHAPTERS) + '</li>'); i += 1
            output.append(f'</{tag}>'); continue
        if line.startswith("> "):
            output.append('<blockquote>' + inline(line[2:], CHAPTERS) + '</blockquote>'); i += 1; continue
        paragraph = [line]; i += 1
        while i < len(lines) and lines[i].strip() and not re.match(r'^(#|\||```|[-*]\s|\d+\.\s|> )', lines[i]):
            paragraph.append(lines[i]); i += 1
        output.append('<p>' + inline(" ".join(paragraph), CHAPTERS) + '</p>')
    return "\n".join(output)


def make_html(contents):
    nav = []; chapters = []
    for index, name in enumerate(CHAPTERS):
        title = contents[name].splitlines()[0].lstrip("# ")
        nav.append(f'<a href="#chapter-{index}">{html.escape(title)}</a>')
        chapters.append(f'<section id="chapter-{index}" class="chapter">{render_markdown(contents[name])}</section>')
    css = """*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#f5f6f4;color:#172b35;font:17px/1.9 Tahoma,Arial,sans-serif}a{color:#205d79;overflow-wrap:anywhere}header{background:#13252e;color:#edf2f4;padding:30px max(24px,5vw)}header p{margin:4px 0;color:#c5d1d5}h1{margin:0;font-size:30px}h2{font-size:26px;line-height:1.5;margin:0 0 24px}h3{font-size:22px;margin-top:36px}h4{font-size:19px;margin-top:28px}.layout{max-width:1500px;margin:auto;display:grid;grid-template-columns:270px minmax(0,1fr);gap:32px;padding:28px}nav{position:sticky;top:20px;max-height:92vh;overflow:auto;align-self:start}nav a{display:block;padding:8px 12px;text-decoration:none;border-bottom:1px solid #d5dfe1}main{min-width:0}.chapter{background:white;border:1px solid #d5dfe1;padding:30px;margin-bottom:24px;scroll-margin-top:20px;overflow-wrap:anywhere}code{font:14px/1.7 Consolas,monospace;background:#edf1f2;padding:2px 4px;unicode-bidi:isolate;word-break:break-word}pre{overflow:auto;white-space:pre;padding:18px;background:#172b35;color:#f1f4f4;max-width:100%}pre code{background:none;padding:0;color:inherit;white-space:pre;word-break:normal}.table-wrap{overflow-x:auto}table{border-collapse:collapse;min-width:100%;font-size:14px;line-height:1.8}td,th{border:1px solid #d5dfe1;padding:9px 12px;text-align:right;vertical-align:top}th{background:#e7edef}blockquote{margin:18px 0;padding:12px 18px;background:#fff3df;border:1px solid #d4b77c}li{margin-bottom:8px}a:focus-visible,button:focus-visible{outline:3px solid #dd791f;outline-offset:3px}button{font:inherit;padding:5px 14px;border:1px solid #b9c7ca;background:white;color:#172b35;cursor:pointer}footer{padding:24px;text-align:center}body.dark{background:#0e1d25;color:#e0e8ea}body.dark .chapter{background:#172b35;border-color:#41555f}body.dark a{color:#a4d7ef}body.dark td,body.dark th,body.dark nav a{border-color:#41555f}body.dark th,body.dark code{background:#223b47}body.dark blockquote{background:#302d22;border-color:#9e814d}@media(max-width:850px){.layout{display:block;padding:14px}nav{position:static;max-height:none;margin-bottom:22px}.chapter{padding:20px 16px}h1{font-size:25px}h2{font-size:23px}nav a{padding:5px 10px}}@media print{body{background:white!important;color:black!important;font-size:11pt}header{background:white;color:black;padding:0}header p{color:black}nav,button{display:none}.layout{display:block;padding:0}.chapter{border:0;padding:0;break-before:page}.chapter:first-child{break-before:auto}pre{white-space:pre-wrap;background:#eee;color:black}a{color:black}td,th{font-size:9pt}.table-wrap{overflow:visible}thead{display:table-header-group}h2,h3,h4{break-after:avoid}tr{break-inside:avoid}}"""
    css += """html{scroll-behavior:auto}@media print{body.dark .chapter,body.dark th,body.dark blockquote,body.dark pre{background:white!important;color:black!important}body.dark code{background:#eee!important;color:black!important}body.dark a{color:black!important}}"""
    return '<!doctype html>\n<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SafePermit توثيق المشروع الشامل</title><style>' + css + '</style></head><body><header><h1>SafePermit توثيق المشروع الشامل</h1><p>مرجع المنتج والتشغيل والتطوير · <bdi dir="ltr">2026-12-07</bdi> · نسخة أكاديمية غير تشغيلية</p><button type="button" id="theme">تبديل المظهر</button></header><div class="layout"><nav aria-label="فصول التوثيق">' + ''.join(nav) + '</nav><main>' + ''.join(chapters) + '</main></div><footer>المصدر القابل للتحرير هو ملفات Markdown المجاورة. لا اتصال بخادم أو قاعدة بيانات من هذه الصفحة.</footer><script>document.getElementById("theme").addEventListener("click",function(){document.body.classList.toggle("dark")});</script></body></html>\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = collect()
    products = generated_markdown(data)
    contents = {name: products.get(name, read(OUT / name) if (OUT / name).exists() else "") for name in CHAPTERS}
    missing = [n for n, text in contents.items() if not text]
    if missing:
        raise SystemExit("Missing authored chapters: " + ", ".join(missing))
    products["source-inventory.json"] = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    products["index.html"] = make_html(contents)
    drift = []
    for name, content in products.items():
        target = OUT / name
        if args.check:
            if not target.exists() or read(target) != content:
                drift.append(name)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8", newline="\n")
    print(json.dumps({"mode": "check" if args.check else "build", "endpoints": len(data["endpoints"]), "entities": len(data["entities"]), "pages": len(data["pages"]), "migrations": len(data["migrations"]), "generatedFiles": len(products), "drift": drift}, ensure_ascii=False))
    if drift:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
