-- Narrow phone-based parent login lookup for the least-privilege auth role.
-- The function returns only active parent accounts matched by an exact phone candidate,
-- along with the guardian's student summaries required by the Parent Portal.
CREATE OR REPLACE FUNCTION auth_find_parent_users_by_phones(p_phones text[])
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
        'guardian',
          CASE
            WHEN g.id IS NULL THEN NULL
            ELSE jsonb_build_object(
              'id', g.id,
              'students', COALESCE((
                SELECT jsonb_agg(
                  jsonb_build_object(
                    'id', s.id,
                    'name', s.name,
                    'schoolId', s."schoolId"
                  )
                  ORDER BY s.id
                )
                FROM students s
                WHERE s."guardianId" = g.id
              ), '[]'::jsonb)
            )
          END,
        'alumni', NULL,
        'permissionGroup', NULL
      )
      ORDER BY u.id
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM users u
  LEFT JOIN guardians g ON g."userId" = u.id
  WHERE u.role = 'PARENT'
    AND u."isActive" = true
    AND u."deletedAt" IS NULL
    AND (
      u.phone = ANY(COALESCE(p_phones, ARRAY[]::text[]))
      OR g."primaryPhone" = ANY(COALESCE(p_phones, ARRAY[]::text[]))
    );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION auth_find_parent_users_by_phones(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_find_parent_users_by_phones(text[]) TO ssvm_auth_group;
