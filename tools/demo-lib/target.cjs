/* Release A demo setup (A4): the only place that decides which SQL Server and which database the demo tools may touch.
   Pure functions, no I/O, no database access: they can be tested without any database and are used before anything is created. */
'use strict';

/** The six LEGACY migrations Release A uses. S4/S5 (AddInertPtwPolicies, AddPtwReadinessFoundation) the durable SIMOPS advisory tables (AddSimopsAdvisoryNotices) and the structured isolation plan tables with their retention guard (AddIsolationPlanRevisions, AddIsolationPlanRetentionGuard) are deliberately absent. */
const MIGRATION_TARGET = 'AddEmailOutbox';
const RELEASE_A_MIGRATIONS = Object.freeze([
  '20261106094614_InitialCreate',
  '20261106105531_AddPermitTypeControlLevel',
  '20261106143134_AddCompletionReportNotes',
  '20261106165149_AddOnlinePayments',
  '20261106185442_AddTaskMeetings',
  '20261106203634_AddEmailOutbox',
]);
const EXCLUDED_MIGRATIONS = Object.freeze(['AddInertPtwPolicies', 'AddPtwReadinessFoundation', 'AddSimopsAdvisoryNotices', 'AddIsolationPlanRevisions', 'AddIsolationPlanRetentionGuard', 'AddSessionLastActivity']);

const DATABASE_PREFIX = 'SafePermit_Demo_';
const DATABASE_PATTERN = /^SafePermit_Demo_[A-Za-z0-9]{1,24}$/;
// Local forms only. A port, a comma, a protocol prefix, a host name or an address other than loopback never matches.
const SERVER_PATTERN = /^(?:(localhost|\.|\(local\)|127\.0\.0\.1)(?:\\([A-Za-z0-9_$#-]{1,64}))?|\(localdb\)\\([A-Za-z0-9_$#-]{1,64}))$/i;

const refuse = (code, message) => ({ ok: false, code, message });

function validateServer(server) {
  if (typeof server !== 'string' || !server.trim()) return refuse('SERVER_REQUIRED', 'Name the local SQL Server instance explicitly (for example --server localhost). There is no default.');
  if (server !== server.trim() || /[\s;,='"{}\[\]]/.test(server)) return refuse('SERVER_AMBIGUOUS', 'The server name contains spaces or connection-string characters. Give only the instance name.');
  if (!SERVER_PATTERN.test(server)) return refuse('SERVER_NOT_LOCAL', `"${server}" is not an accepted local instance. Accepted: localhost, ., (local), 127.0.0.1, each optionally followed by \\INSTANCE, or (localdb)\\INSTANCE. Remote servers, ports and protocol prefixes are refused.`);
  return { ok: true, server };
}

function validateDatabase(database) {
  if (typeof database !== 'string' || !database.trim()) return refuse('DATABASE_REQUIRED', 'Name the new demo database explicitly (for example --database SafePermit_Demo_ReleaseA). There is no default.');
  if (/^safepermit_dev$/i.test(database.trim())) return refuse('DATABASE_IS_DEV', 'SafePermit_Dev is never a valid target for any demo tool.');
  if (!DATABASE_PATTERN.test(database)) return refuse('DATABASE_NAME_INVALID', `"${database}" is not an accepted demo database name. It must be ${DATABASE_PREFIX} followed by 1 to 24 letters or digits, and nothing else.`);
  return { ok: true, database };
}

/** Both parts must be valid. Returns the connection string only for an accepted target; it contains no secret (Windows authentication). */
function validateTarget({ server, database } = {}) {
  const s = validateServer(server);
  if (!s.ok) return s;
  const d = validateDatabase(database);
  if (!d.ok) return d;
  return { ok: true, server, database, migrationTarget: MIGRATION_TARGET, connection: `Server=${server};Database=${database};Integrated Security=True;TrustServerCertificate=True` };
}

/** True when a migration history is exactly the six Release A migrations, in order. */
function isReleaseAHistory(history) {
  return Array.isArray(history) && history.length === RELEASE_A_MIGRATIONS.length && history.every((id, i) => id === RELEASE_A_MIGRATIONS[i]);
}

module.exports = { MIGRATION_TARGET, RELEASE_A_MIGRATIONS, EXCLUDED_MIGRATIONS, DATABASE_PREFIX, validateServer, validateDatabase, validateTarget, isReleaseAHistory };
