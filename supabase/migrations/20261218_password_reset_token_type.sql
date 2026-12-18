-- =============================================================================
-- MIGRAÇÃO: Suporte a token_type = 'password_reset' e verificação atômica de
-- subject_hash/token_type em rpc_verify_sensitive_token (uso único seguro).
-- =============================================================================

ALTER TABLE public.sensitive_validation_tokens
  DROP CONSTRAINT IF EXISTS sensitive_validation_tokens_token_type_check;

ALTER TABLE public.sensitive_validation_tokens
  ADD CONSTRAINT sensitive_validation_tokens_token_type_check
  CHECK (
    token_type = ANY (
      ARRAY[
        'invite'::text,
        'otp'::text,
        'mfa_challenge'::text,
        'custom_identifier'::text,
        'password_reset'::text
      ]
    )
  );

DROP FUNCTION IF EXISTS public.rpc_verify_sensitive_token(uuid, text);
DROP FUNCTION IF EXISTS public.rpc_verify_sensitive_token(uuid, text, text, text);

CREATE FUNCTION public.rpc_verify_sensitive_token(
  p_token_id UUID,
  p_raw_secret TEXT,
  p_expected_token_type TEXT DEFAULT NULL,
  p_expected_subject_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_row public.sensitive_validation_tokens%ROWTYPE;
  v_now timestamptz := now();
  v_secret_input text;
BEGIN
  SELECT *
  INTO v_row
  FROM public.sensitive_validation_tokens
  WHERE id = p_token_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'NOT_FOUND');
  END IF;

  IF v_row.consumed_at IS NOT NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'ALREADY_CONSUMED');
  END IF;

  IF v_row.expires_at <= v_now THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'EXPIRED');
  END IF;

  IF v_row.attempts >= v_row.max_attempts THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'MAX_ATTEMPTS_EXCEEDED');
  END IF;

  IF (p_expected_token_type IS NOT NULL AND v_row.token_type <> p_expected_token_type)
     OR (p_expected_subject_hash IS NOT NULL AND v_row.subject_hash <> p_expected_subject_hash) THEN
    UPDATE public.sensitive_validation_tokens
    SET attempts = v_row.attempts + 1
    WHERE id = p_token_id;

    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'SUBJECT_MISMATCH',
      'attempts_remaining', GREATEST(0, v_row.max_attempts - (v_row.attempts + 1))
    );
  END IF;

  v_secret_input := COALESCE(p_raw_secret, '');
  IF octet_length(v_secret_input) > 72 THEN
    v_secret_input := encode(extensions.digest(convert_to(v_secret_input, 'UTF8'), 'sha256'), 'hex');
  END IF;

  IF extensions.crypt(v_secret_input, v_row.secret_hash) = v_row.secret_hash THEN
    UPDATE public.sensitive_validation_tokens
    SET consumed_at = v_now,
        attempts = v_row.attempts + 1
    WHERE id = p_token_id;

    RETURN jsonb_build_object(
      'valid', true,
      'reason', 'VERIFIED',
      'token_type', v_row.token_type,
      'subject_hash', v_row.subject_hash
    );
  END IF;

  UPDATE public.sensitive_validation_tokens
  SET attempts = v_row.attempts + 1
  WHERE id = p_token_id;

  RETURN jsonb_build_object(
    'valid', false,
    'reason', 'INVALID_SECRET',
    'attempts_remaining', GREATEST(0, v_row.max_attempts - (v_row.attempts + 1))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_verify_sensitive_token(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_verify_sensitive_token(uuid, text, text, text) TO service_role;
