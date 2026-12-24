-- Narrow employee-ID staff login lookup for the least-privilege ssvm_auth role.
-- Excludes SUPER_ADMIN, PARENT, STUDENT, ALUMNI and soft-deleted accounts.
CREATE OR REPLACE FUNCTION auth_find_staff_users_by_employee_id(p_employee_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'employeeId', u."employeeId",
        'passwordHash', u."passwordHash",
        'name', u.name,
        'role', u.role::text,
        'phone', u.phone,
        'avatar', u.avatar,
        'schoolId', u."schoolId",
        'branchId', u."branchId",
        'isActive', u."isActive",
        'mustChangePassword', u."mustChangePassword",
        'twoFactorEnabled', u."twoFactorEnabled",
        'twoFactorSecret', u."twoFactorSecret",
        'twoFactorBackupCodes', u."twoFactorBackupCodes",
        'lastLogin', u."lastLogin",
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
      ORDER BY u.id
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM users u
  LEFT JOIN permission_groups pg ON pg.id = u."permissionGroupId"
  WHERE u."employeeId" = p_employee_id
    AND u."deletedAt" IS NULL
    AND u.role::text NOT IN ('SUPER_ADMIN', 'PARENT', 'STUDENT', 'ALUMNI');

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION auth_find_staff_users_by_employee_id(text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ssvm_auth') THEN
    GRANT EXECUTE ON FUNCTION auth_find_staff_users_by_employee_id(text) TO ssvm_auth;
  END IF;
END $$;
