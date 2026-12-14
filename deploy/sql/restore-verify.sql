-- Retired unsafe entry point. No restore, overwrite or deletion action remains.
-- Use tools/SafePermit.Recovery and docs/deployment/BACKUP-RESTORE.md.
THROW 51000, 'Legacy restore entry point disabled. Review an explicit signed plan before using SafePermit.Recovery.', 1;
