-- Preview only. A legacy role represents a custom permission set even if its
-- display name happens to be "Admin". Never infer a built-in role by name.
ALTER TABLE "TeamAssignment" ADD COLUMN "fixedRole" TEXT;
ALTER TABLE "TeamInvitation" ADD COLUMN "issuedByAdminId" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN "lastActiveAt" DATETIME;
ALTER TABLE "AuthSession" ADD COLUMN "activeShopId" TEXT;
ALTER TABLE "TeamRole" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
DROP INDEX "TeamRole_workspaceId_name_key";
CREATE UNIQUE INDEX "TeamRole_workspaceId_shopRecordId_name_key"
  ON "TeamRole" ("workspaceId", "shopRecordId", "name");

-- Use transaction-local work tables. Retain malformed, expired, foreign and
-- historical invitations verbatim. Only an entire usable array is eligible.
CREATE TEMP TABLE "_pending_role_rows" AS
WITH candidates AS (
  SELECT i.id, i.workspaceId,
    CASE WHEN json_valid(i.scope) THEN i.scope ELSE '[]' END AS body
  FROM TeamInvitation AS i
  WHERE i.status = 'pending'
    AND CASE WHEN typeof(i.expiresAt) IN ('integer','real') THEN i.expiresAt > unixepoch() * 1000
             ELSE julianday(i.expiresAt) > julianday('now') END
), scopeRows AS (
  SELECT c.id AS invitationId, c.workspaceId, j.key AS position,
    CASE WHEN j.type = 'object' THEN j.value ELSE '{}' END AS entry
  FROM candidates AS c JOIN json_each(c.body) AS j
  WHERE json_type(c.body) = 'array' AND json_array_length(c.body) BETWEEN 1 AND 500
)
SELECT a.*, json_extract(a.entry, '$.shopRecordId') AS shopRecordId,
       json_extract(a.entry, '$.roleId') AS roleId
FROM scopeRows AS a;

-- Skip the whole invitation when a row cannot be safely attributed. Keep the
-- existing roleVersion even on stale invitations so they still fail validation.
CREATE TEMP TABLE "_valid_role_scopes" AS
SELECT p.invitationId
FROM _pending_role_rows AS p
LEFT JOIN AuthWorkspaceShop AS s
  ON s.workspaceId = p.workspaceId AND s.id = p.shopRecordId AND s.archivedAt IS NULL
LEFT JOIN TeamRole AS r ON r.id = p.roleId AND r.workspaceId = p.workspaceId
GROUP BY p.invitationId
HAVING count(*) = count(DISTINCT p.shopRecordId)
   AND min(CASE WHEN s.id IS NOT NULL
        AND json_type(p.entry, '$.shopRecordId') = 'text'
        AND length(p.shopRecordId) BETWEEN 1 AND 160
        AND (json_type(p.entry, '$.roleId') = 'null' OR
             (json_type(p.entry, '$.roleId') = 'text' AND r.id IS NOT NULL AND length(r.id) BETWEEN 1 AND 160))
        AND json_type(p.entry, '$.overrides') = 'object'
        AND json_type(p.entry, '$.fixedRole') IS NULL
        AND json_type(p.entry, '$.roleVersion') IN ('null','text')
        AND (json_type(p.entry, '$.expiresAt') = 'null' OR julianday(json_extract(p.entry, '$.expiresAt')) > julianday('now'))
        THEN 1 ELSE 0 END) = 1;

-- The alphabetically first shop retains the original ID. Generate bounded,
-- reproducible identifiers for copies, independent of insertion order.
CREATE TEMP TABLE "_role_shops" AS
WITH uses AS (
  SELECT a.workspaceId, a.roleId, a.shopRecordId
  FROM TeamAssignment AS a
  JOIN TeamRole AS r ON r.workspaceId = a.workspaceId AND r.id = a.roleId
  JOIN AuthWorkspaceShop AS s ON s.workspaceId = a.workspaceId AND s.id = a.shopRecordId
  WHERE length(a.shopRecordId) > 0
  UNION
  SELECT p.workspaceId, p.roleId, p.shopRecordId
  FROM _pending_role_rows AS p JOIN _valid_role_scopes USING (invitationId)
  WHERE p.roleId IS NOT NULL
)
SELECT workspaceId, roleId, shopRecordId,
  CASE WHEN shopRecordId = min(shopRecordId) OVER (PARTITION BY workspaceId, roleId)
       THEN roleId
       ELSE 'split:' || substr(hex(roleId),1,64) || ':' ||
            row_number() OVER (ORDER BY workspaceId, roleId, shopRecordId)
  END AS newId
FROM uses;
CREATE UNIQUE INDEX "_role_shops_match" ON "_role_shops"(workspaceId, roleId, shopRecordId);

-- Keep unattributed roles quarantined under the empty scope. Copy the raw
-- timestamp and permissions without invoking application update hooks.
UPDATE TeamRole AS r SET shopRecordId = m.shopRecordId
FROM _role_shops AS m
WHERE r.id = m.roleId AND r.workspaceId = m.workspaceId AND m.newId = m.roleId;

INSERT INTO TeamRole (id, workspaceId, shopRecordId, name, permissions, updatedAt)
SELECT m.newId, r.workspaceId, m.shopRecordId, r.name, r.permissions, r.updatedAt
FROM _role_shops AS m JOIN TeamRole AS r ON r.id = m.roleId AND r.workspaceId = m.workspaceId
WHERE m.newId <> m.roleId;

UPDATE TeamAssignment AS a SET roleId = m.newId
FROM _role_shops AS m
WHERE a.workspaceId = m.workspaceId AND a.shopRecordId = m.shopRecordId
  AND a.roleId = m.roleId AND m.roleId <> m.newId;

-- Rebuild only the arrays that need a new reference. Preserve row order,
-- explicit false overrides, missing-role nulls, expiry and roleVersion.
UPDATE TeamInvitation AS i
SET scope = (
  SELECT json_group_array(json(patched)) FROM (
    SELECT CASE WHEN m.newId IS NOT NULL AND m.newId <> p.roleId THEN json_set(p.entry, '$.roleId', m.newId)
                ELSE p.entry END AS patched
    FROM _pending_role_rows AS p
    LEFT JOIN _role_shops AS m ON m.workspaceId = p.workspaceId AND m.roleId = p.roleId
        AND m.shopRecordId = p.shopRecordId
    WHERE p.invitationId = i.id
    ORDER BY p.position
  )
)
WHERE i.id IN (
  SELECT p.invitationId FROM _pending_role_rows AS p
  JOIN _valid_role_scopes USING (invitationId)
  JOIN _role_shops AS m ON m.workspaceId = p.workspaceId AND m.roleId = p.roleId
    AND m.shopRecordId = p.shopRecordId
  WHERE m.newId <> p.roleId
);

DROP TABLE "_role_shops";
DROP TABLE "_valid_role_scopes";
DROP TABLE "_pending_role_rows";
