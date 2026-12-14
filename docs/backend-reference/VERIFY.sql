-- READ ONLY. Select the NEW local sandbox, never an unrelated existing database.
USE [SafePermitMvc_Sandbox_20261101];
SELECT @@SERVERNAME AS ServerName, DB_NAME() AS DatabaseName;
SELECT COUNT(*) AS ModelTables FROM sys.tables WHERE is_ms_shipped=0 AND name<>'__EFMigrationsHistory';
SELECT COUNT(*) AS ForeignKeys FROM sys.foreign_keys;
SELECT COUNT(*) AS InvalidForeignKeys FROM sys.foreign_keys WHERE is_disabled=1 OR is_not_trusted=1;
SELECT COUNT(*) AS Roles FROM dbo.roles;
SELECT COUNT(*) AS Permissions FROM dbo.permissions;
SELECT COUNT(*) AS Users FROM dbo.users;
SELECT * FROM dbo.__EFMigrationsHistory;
SELECT fk.name AS ForeignKeyName, OBJECT_NAME(fk.parent_object_id) AS ChildTable,
       OBJECT_NAME(fk.referenced_object_id) AS ParentTable, fk.delete_referential_action_desc
FROM sys.foreign_keys fk ORDER BY ChildTable, ForeignKeyName;
