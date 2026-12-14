-- TEMPLATE: a least-privilege SQL Server login for the SafePermit service. Run as a sysadmin on the TARGET server, once.
-- Replace the placeholders; keep the password out of source control (use your secret store).
-- The service needs to read and write data. Schema changes (migrations) are run by a separate, temporary, more privileged login.

USE [master];
CREATE LOGIN [safepermit_app] WITH PASSWORD = N'<generate a long random password>', CHECK_POLICY = ON, DEFAULT_DATABASE = [SafePermit];

USE [SafePermit];
CREATE USER [safepermit_app] FOR LOGIN [safepermit_app];
ALTER ROLE db_datareader ADD MEMBER [safepermit_app];
ALTER ROLE db_datawriter ADD MEMBER [safepermit_app];
-- No db_owner, no db_ddladmin, no sysadmin. The app never creates or alters tables.

-- Migration login (use only while applying a migration, then disable it):
-- CREATE LOGIN [safepermit_migrator] WITH PASSWORD = N'<another random password>', CHECK_POLICY = ON;
-- USE [SafePermit]; CREATE USER [safepermit_migrator] FOR LOGIN [safepermit_migrator]; ALTER ROLE db_owner ADD MEMBER [safepermit_migrator];
