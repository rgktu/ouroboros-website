DELETE FROM "RolePermission"
WHERE "rankId" IN (8, 9) AND "permissionName" = 'memberInfo.manage';

DELETE FROM "UserPermission" up
USING "User" u
WHERE up."userId" = u."id"
  AND u."rankId" < 10
  AND up."permissionName" = 'memberInfo.manage';