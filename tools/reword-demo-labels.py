"""One-off maintenance helper used for phase 5: rewrites the page labels that still described the browser demo ("frontend demo", "stored locally",
"Prototype") so they describe the real product, in the pages, the page scripts and both locale files."""
import json
import re

W = 'src/SafePermit.Web/wwwroot/'


def edit(path, pairs):
    raw = open(W + path, encoding='utf8', newline='').read()
    crlf = '\r\n' in raw
    s = raw.replace('\r\n', '\n')
    for old, new in pairs:
        assert old in s, (path, old[:70])
        s = s.replace(old, new)
    open(W + path, 'w', encoding='utf8', newline='').write(s.replace('\n', '\r\n') if crlf else s)


# locale keys whose English and Arabic text change
STRINGS = {
    'safety.notifications.safety_officer_notifications_frontend_demo': ('Safety Officer notifications', 'إشعارات مسؤول السلامة'),
    'supervisor.notifications.supervisor_notifications_frontend_demo': ('Supervisor notifications', 'إشعارات المشرف'),
    'worker.notifications.frontend_demo_notifications': ('Your notifications', 'إشعاراتك'),
    'worker.create_permit.basic_info.work_saved_as_draft_during_frontend_demo': ('Your work is saved as a draft in this browser until you submit it.', 'يُحفظ عملك كمسودة في هذا المتصفح إلى أن ترسله.'),
    'admin.settings.changes_stored_locally_frontend_demo': ('Changes are saved on the server.', 'تُحفظ التغييرات على الخادم.'),
}
for lang, index in (('en', 0), ('ar', 1)):
    path = W + 'shared/locales/%s.json' % lang
    raw = open(path, encoding='utf8', newline='').read()
    data = json.loads(raw)
    for key, values in STRINGS.items():
        data['strings'][key] = values[index]
    out = json.dumps(data, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else '')
    open(path, 'w', encoding='utf8', newline='').write(out.replace('\n', '\r\n') if '\r\n' in raw else out)

edit('safety/notifications/index.html', [('Safety Officer notifications · frontend demo', 'Safety Officer notifications')])
edit('supervisor/notifications/index.html', [('Supervisor notifications · frontend demo', 'Supervisor notifications')])
edit('worker/notifications/index.html', [('Frontend demo notifications', 'Your notifications')])
edit('worker/create-permit/basic-info/index.html', [('Your work is saved as a draft during the frontend demo.', 'Your work is saved as a draft in this browser until you submit it.')])
edit('admin/settings/index.html', [('Changes are stored locally in this frontend demo.', 'Changes are saved on the server.')])
edit('auth/reset-password/index.html', [('Set your SafePermit password (frontend demonstration)', 'Set your SafePermit password')])
edit('worker/permits/index.html', [('<span data-i18n-text="worker.permits.frontend_demo_data">Frontend demo data</span>\n', '')])
edit('safety/controlled-resume/index.html', [(' Demo only.</p>', '</p>'), ('placeholder="Describe verified corrective measures (demo only)"', 'placeholder="Describe verified corrective measures"')])
edit('worker/create-permit/risk-assessment/index.html', [('This prototype requires the after-control score', 'SafePermit requires the after-control score')])
edit('resources/risk-assessment/index.html', [('current prototype scale', 'current scale'), ('In this prototype, approval requires', 'In SafePermit, approval requires')])
print('ok')
