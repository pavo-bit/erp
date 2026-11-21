-- ════════════════════════════════════════════════════════════════════════════════
-- Security Definer Functions for Privileged Token and OTP Cleanup
-- Least-Privilege Architecture: Grants execute only to ssvm_trusted / ssvm_trusted_group
-- ════════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION cleanup_expired_refresh_tokens()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM "refresh_tokens"
  WHERE "expiresAt" < NOW()
     OR ("revokedAt" IS NOT NULL AND "createdAt" < NOW() - INTERVAL '24 hours');
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION cleanup_expired_refresh_tokens() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ssvm_trusted') THEN
    GRANT EXECUTE ON FUNCTION cleanup_expired_refresh_tokens() TO ssvm_trusted;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ssvm_trusted_group') THEN
    GRANT EXECUTE ON FUNCTION cleanup_expired_refresh_tokens() TO ssvm_trusted_group;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION cleanup_expired_otps()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM "otps"
  WHERE ("expiresAt" < NOW() AND "createdAt" < NOW() - INTERVAL '1 hour')
     OR ("verified" = true AND "createdAt" < NOW() - INTERVAL '1 hour');
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION cleanup_expired_otps() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ssvm_trusted') THEN
    GRANT EXECUTE ON FUNCTION cleanup_expired_otps() TO ssvm_trusted;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ssvm_trusted_group') THEN
    GRANT EXECUTE ON FUNCTION cleanup_expired_otps() TO ssvm_trusted_group;
  END IF;
END $$;
