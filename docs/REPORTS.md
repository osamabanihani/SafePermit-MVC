# Reports and CSV export (phase 12)

## Where
- Company Admin: **Admin → Operational reports** (`/admin/reports/`, sidebar item next to "Reports & audit"). API `GET /api/admin/reports`, `GET /api/admin/reports/{id}`, `GET /api/admin/reports/{id}/export`.
- Platform owner: **Reports** in the owner sidebar (`/platform-owner/reports/`). API `GET /api/owner/reports`, `…/{id}`, `…/{id}/export`.
- Filters (query string, all optional): `status`, `siteId`, `from`, `to` (inclusive UTC days), `userId`, `action`, `page`, `pageSize` (25/50/100 in the page, at most 200 in the API). The page keeps them in its address, so a view can be bookmarked or reloaded.

## Catalogue
| Audience | Report id | What it shows | Filters |
|---|---|---|---|
| Admin | `permits` | permit status and lifecycle (type, site, area, requester, supervisor, key times, review cycle) | status, site, dates, person |
| Admin | `approvals` | approval / return / rejection counts per month and review step | site, dates |
| Admin | `tasks` | tasks with permit counts and state Completed / Open / Overdue | status (open, completed, overdue), site, dates, supervisor |
| Admin | `incidents` | incidents with count of corrective actions and open ones | status, site, dates |
| Admin | `corrective-actions` | actions with due date, owner and overdue flag | status, site, dates, person |
| Admin | `risks` | hazards of permits, initial and residual score and level, controls | risk level, site, dates |
| Admin | `stop-work` | stop-work cases and how they were closed | status, site, dates |
| Admin | `sites` | per-site counts: permits (all / active / awaiting review / stopped / closed), tasks, overdue tasks, incidents, open corrective actions | site |
| Admin | `audit` | audit trail: time, action, person, record type and id (**no stored values, no IP address, no user agent, no request id**) | action, person, dates |
| Owner | `agreements` | customer agreements with period, sites, users, value | status, dates |
| Owner | `invoices` | invoice **records** with status, due date, days overdue (not tax invoices) | status, dates |
| Owner | `payments` | payments recorded or confirmed online | dates |
| Owner | `outstanding` | issued, unpaid invoices and how late they are | — |
| Owner | `activity` | the commercial audit trail | dates |

## Authorization matrix (enforced on the server; the pages only follow it)
| Caller | `/api/admin/reports*` | `/api/owner/reports*` |
|---|---|---|
| Not signed in | 401 | 401 |
| Worker, supervisor, safety officer | 403 | 403 |
| Admin limited to one site (not a company-wide Admin) | 403 | 403 |
| Company-wide Admin (ORG_ADMIN / installer Admin) | 200 | 403 |
| Platform owner | 403 | 200 |

Why Admin only for company reports: the installation is one company, and the company-wide Admin policy is the one the rest of administration uses; roles limited to a site never get company-wide aggregates. A made-up `siteId` is `404 SITE_NOT_FOUND`; the owner reports read only the commercial tables, the company reports never read them. The report pages themselves are guarded by the workspace page guard.
Tests: `ReportsTests` (matrix, filters, isolation), `CommercialTests.Reports`, `tests/server/reports.test.cjs`.

## CSV export
- Same query as the page, without paging, as `text/csv; charset=utf-8` attachment with a UTF-8 byte-order mark (Arabic opens correctly in Excel), CRLF line ends, `Cache-Control: no-store`.
- **Formula injection:** a text cell that starts with `=`, `+`, `-`, `@`, tab or carriage return (also after spaces) gets a leading apostrophe; separators, quotes and line breaks are escaped. Numbers and dates are typed values and are written as such. The older "Export Audit CSV" button of the Reports & audit page got the same rule (`tests/admin-audit-csv.test.cjs`).
- **Limits:** a page is at most 200 rows. An export larger than `Reports:MaxExportRows` (default 20,000, minimum 100) is refused with `413 EXPORT_TOO_LARGE` and the page asks the user to narrow the filters; it is never silently cut.
- **Audit:** every export writes `REPORT_EXPORTED` (company: `audit_logs`, entity = report id, who, rows, filters; owner: `commercial_audit_events`). Viewing a report is not logged (it would flood the trail); exports are.
- **What never appears:** passwords, hashes, security stamps, tokens, email addresses, phone numbers, IP addresses, user agents, stored old/new values of audit rows.

## Design (so PDF can be added without copying logic)
`ReportService` builds one typed, ordered query per report and `ReportShaper` turns it into a `ReportResult` (id, title, columns with types, rows, total, page). JSON, CSV (`CsvWriter`) and a future PDF renderer all consume that same object; a new format is one new renderer class, no query is touched. A new report is one row record plus one query method and one catalogue entry. Row records list their columns in display order; text over 400 characters is cut for readability.

## Performance
Every report is one `COUNT` plus one page query (joins and correlated counts in SQL, no per-row queries); `ReportsTests.Every_report_is_answered_with_a_fixed_small_number_of_database_commands…` counts the commands (≤ 2 per report) with an interceptor. No index was added: the filters use columns that are already indexed or the data sets are small enough for the installation (one company); revisit with real volumes (candidate: `audit_logs(created_at)` if the audit report becomes slow, measure first).

## Not included
PDF output; scheduled or emailed reports; per-site reports for site-limited roles (they get none); charts.
