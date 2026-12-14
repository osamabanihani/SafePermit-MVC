-- Retired unsafe entry point. No backup action or variable substitution remains.
-- Use tools/SafePermit.Recovery and docs/deployment/BACKUP-RESTORE.md.
THROW 51000, 'Legacy backup entry point disabled. Review an explicit signed plan before using SafePermit.Recovery.', 1;
