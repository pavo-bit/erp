-- Return assigned staff-role metadata through the isolated authentication database role.
-- The function intentionally exposes only the role assignment fields required for login
-- and per-request authorization; ssvm_auth is not granted direct table SELECT privileges.
CREATE OR REPLACE FUNCTION auth_find_user_permission_group(p_user_id text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'permissionGroupId', u."permissionGroupId",
    'permissionGroup',
      CASE
        WHEN pg.id IS NULL THEN NULL
        ELSE jsonb_build_object(
          'id', pg.id,
          'name', pg.name,
          'roleKey', pg."roleKey",
          'permissions', pg.permissions,
          'isSystemRole', pg."isSystemRole",
          'isActive', pg."isActive",
          'schoolId', pg."schoolId"
        )
      END
  )
  FROM users u
  LEFT JOIN permission_groups pg
    ON pg.id = u."permissionGroupId"
   AND pg."schoolId" = u."schoolId"
  WHERE u.id = p_user_id;
$$;

REVOKE ALL ON FUNCTION auth_find_user_permission_group(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_find_user_permission_group(text) TO ssvm_auth_group;
