-- =============================================================================
-- MIGRAÇÃO INCREMENTAL: REGRAS FINANCEIRAS DE SAQUE PIX DOS PARCEIROS + RPCs ATÔMICAS
-- =============================================================================

ALTER TABLE public.partner_withdrawal_requests
  ADD COLUMN IF NOT EXISTS confirmed_by_partner BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS confirmed_at BIGINT NULL,
  ADD COLUMN IF NOT EXISTS quota_released_at BIGINT NULL,
  ADD COLUMN IF NOT EXISTS quota_released_reason TEXT NULL;

DROP INDEX IF EXISTS idx_partner_withdrawals_one_per_day;
CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_one_per_day
  ON public.partner_withdrawal_requests (partner_user_id, request_day_brt)
  WHERE status <> 'rejected';

CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_partner_idempotency
  ON public.partner_withdrawal_requests (partner_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.rpc_partner_request_withdrawal(
  p_withdrawal_id TEXT,
  p_ledger_id TEXT,
  p_partner_user_id TEXT,
  p_amount_cents BIGINT,
  p_request_day_brt TEXT,
  p_idempotency_key TEXT,
  p_confirmed BOOLEAN,
  p_masked_pix_key TEXT,
  p_now_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_partner public.partners%ROWTYPE;
  v_wallet public.partner_wallets%ROWTYPE;
  v_existing public.partner_withdrawal_requests%ROWTYPE;
  v_ledger public.partner_wallet_ledger%ROWTYPE;
  v_next_available BIGINT;
  v_next_reserved BIGINT;
  v_amount_brl TEXT;
BEGIN
  IF p_confirmed IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'confirmation_required', 'http_status', 400,
      'message', 'Confirmação explícita obrigatória antes de solicitar o saque PIX.');
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents < 100 THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'below_minimum', 'http_status', 400,
      'message', 'O valor mínimo para saque via PIX é de R$ 1,00.');
  END IF;

  SELECT * INTO v_partner
  FROM public.partners
  WHERE user_id = p_partner_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_partner.status <> 'active' THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'partner_inactive', 'http_status', 403,
      'message', 'Somente parceiros ativos podem solicitar saque PIX.');
  END IF;

  IF v_partner.default_pix_key_type IS NULL
     OR v_partner.default_pix_key IS NULL
     OR length(trim(v_partner.default_pix_key)) < 4
     OR v_partner.default_pix_holder_name IS NULL
     OR length(trim(v_partner.default_pix_holder_name)) < 2 THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'pix_key_required', 'http_status', 400,
      'message', 'Cadastre uma chave PIX válida e os dados do titular antes de solicitar um saque.');
  END IF;

  SELECT * INTO v_wallet
  FROM public.partner_wallets
  WHERE partner_user_id = p_partner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'wallet_not_found', 'http_status', 404,
      'message', 'Carteira financeira do parceiro não encontrada.');
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing
    FROM public.partner_withdrawal_requests
    WHERE partner_user_id = p_partner_user_id
      AND idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF FOUND THEN
      IF v_existing.amount_cents <> p_amount_cents THEN
        RETURN jsonb_build_object('status', 'error', 'code', 'idempotency_mismatch', 'http_status', 409,
          'message', 'Chave de idempotência já utilizada para outro valor de saque.');
      END IF;
      RETURN jsonb_build_object(
        'status', 'idempotent_replay',
        'withdrawal', to_jsonb(v_existing),
        'wallet', to_jsonb(v_wallet)
      );
    END IF;
  END IF;

  SELECT * INTO v_existing
  FROM public.partner_withdrawal_requests
  WHERE partner_user_id = p_partner_user_id
    AND request_day_brt = p_request_day_brt
    AND status <> 'rejected'
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'daily_quota_reached', 'http_status', 409,
      'message', 'É permitido apenas 1 saque por dia (horário oficial de Brasília). Tente novamente amanhã.');
  END IF;

  IF v_wallet.available_cents <= 0 OR p_amount_cents > v_wallet.available_cents THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'insufficient_available_balance', 'http_status', 400,
      'message', 'Saldo disponível insuficiente para este valor de saque (saldo pendente não pode ser sacado).');
  END IF;

  v_next_available := v_wallet.available_cents - p_amount_cents;
  v_next_reserved := v_wallet.reserved_cents + p_amount_cents;
  v_amount_brl := 'R$ ' || replace(to_char((p_amount_cents::numeric / 100.0), 'FM999999990D00'), '.', ',');

  INSERT INTO public.partner_withdrawal_requests (
    id, partner_user_id, amount_cents, pix_key_type, pix_key,
    holder_name, holder_document, request_day_brt, status,
    idempotency_key, confirmed_by_partner, confirmed_at, created_at
  ) VALUES (
    p_withdrawal_id, p_partner_user_id, p_amount_cents, v_partner.default_pix_key_type, v_partner.default_pix_key,
    v_partner.default_pix_holder_name, v_partner.default_pix_holder_document, p_request_day_brt, 'pending',
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), true, p_now_ms, p_now_ms
  ) RETURNING * INTO v_existing;

  INSERT INTO public.partner_wallet_ledger (
    id, partner_user_id, entry_type,
    delta_cents, pending_delta_cents,
    balance_before_cents, balance_after_cents,
    pending_before_cents, pending_after_cents,
    reference_type, reference_id, idempotency_key, description, created_at
  ) VALUES (
    p_ledger_id, p_partner_user_id, 'withdrawal_reserved',
    -p_amount_cents, 0,
    v_wallet.available_cents, v_next_available,
    v_wallet.pending_cents, v_wallet.pending_cents,
    'withdrawal', p_withdrawal_id, 'withdrawal_reserved:' || p_withdrawal_id,
    format('Reserva para saque PIX %s na chave %s.', v_amount_brl, p_masked_pix_key),
    p_now_ms
  ) RETURNING * INTO v_ledger;

  PERFORM set_config('app.partner_ledger_tx', '1', true);

  UPDATE public.partner_wallets
  SET available_cents = v_next_available,
      reserved_cents = v_next_reserved,
      version = COALESCE(version, 1) + 1,
      updated_at = p_now_ms
  WHERE partner_user_id = p_partner_user_id
  RETURNING * INTO v_wallet;

  RETURN jsonb_build_object(
    'status', 'created',
    'withdrawal', to_jsonb(v_existing),
    'wallet', to_jsonb(v_wallet),
    'ledger', to_jsonb(v_ledger)
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'daily_quota_or_idempotency_conflict', 'http_status', 409,
      'message', 'É permitido apenas 1 saque por dia (horário oficial de Brasília) ou solicitação duplicada em andamento.');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_partner_settle_withdrawal(
  p_withdrawal_id TEXT,
  p_ledger_id TEXT,
  p_target_status TEXT,
  p_payout_id TEXT,
  p_transaction_id TEXT,
  p_mp_environment TEXT,
  p_mp_status TEXT,
  p_mp_status_detail TEXT,
  p_error_reason TEXT,
  p_admin_id TEXT,
  p_now_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_w public.partner_withdrawal_requests%ROWTYPE;
  v_wallet public.partner_wallets%ROWTYPE;
  v_next_available BIGINT;
  v_next_reserved BIGINT;
  v_next_withdrawn BIGINT;
  v_amount_brl TEXT;
BEGIN
  SELECT * INTO v_w
  FROM public.partner_withdrawal_requests
  WHERE id = p_withdrawal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'not_found', 'http_status', 404,
      'message', 'Solicitação de saque não encontrada.');
  END IF;

  SELECT * INTO v_wallet
  FROM public.partner_wallets
  WHERE partner_user_id = v_w.partner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'wallet_not_found', 'http_status', 404,
      'message', 'Carteira do parceiro não encontrada.');
  END IF;

  IF v_w.status IN ('paid', 'rejected') THEN
    UPDATE public.partner_withdrawal_requests
    SET last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;
    RETURN jsonb_build_object('status', 'already_settled', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  v_amount_brl := 'R$ ' || replace(to_char((v_w.amount_cents::numeric / 100.0), 'FM999999990D00'), '.', ',');

  IF p_target_status = 'processing' THEN
    UPDATE public.partner_withdrawal_requests
    SET status = 'processing',
        payout_id = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_id),
        payout_transaction_id = COALESCE(NULLIF(trim(COALESCE(p_transaction_id, '')), ''), payout_transaction_id),
        payout_reference = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_reference),
        mp_environment = COALESCE(NULLIF(trim(COALESCE(p_mp_environment, '')), ''), mp_environment),
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payout_error = NULL,
        processed_by_admin_id = COALESCE(NULLIF(trim(COALESCE(p_admin_id, '')), ''), processed_by_admin_id),
        last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;
    RETURN jsonb_build_object('status', 'processing', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  IF p_target_status = 'paid' THEN
    v_next_reserved := GREATEST(0, v_wallet.reserved_cents - v_w.amount_cents);
    v_next_withdrawn := v_wallet.total_withdrawn_cents + v_w.amount_cents;

    INSERT INTO public.partner_wallet_ledger (
      id, partner_user_id, entry_type,
      delta_cents, pending_delta_cents,
      balance_before_cents, balance_after_cents,
      pending_before_cents, pending_after_cents,
      reference_type, reference_id, idempotency_key, description, created_at
    ) VALUES (
      p_ledger_id, v_w.partner_user_id, 'withdrawal_paid',
      0, 0,
      v_wallet.available_cents, v_wallet.available_cents,
      v_wallet.pending_cents, v_wallet.pending_cents,
      'withdrawal', p_withdrawal_id, 'withdrawal_paid:' || p_withdrawal_id,
      format('Saque PIX %s confirmado pelo Mercado Pago (%s).', v_amount_brl, COALESCE(NULLIF(p_payout_id, ''), p_withdrawal_id)),
      p_now_ms
    ) ON CONFLICT (idempotency_key) DO NOTHING;

    PERFORM set_config('app.partner_ledger_tx', '1', true);

    UPDATE public.partner_wallets
    SET reserved_cents = v_next_reserved,
        total_withdrawn_cents = v_next_withdrawn,
        version = COALESCE(version, 1) + 1,
        updated_at = p_now_ms
    WHERE partner_user_id = v_w.partner_user_id
    RETURNING * INTO v_wallet;

    UPDATE public.partner_withdrawal_requests
    SET status = 'paid',
        payout_id = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_id),
        payout_transaction_id = COALESCE(NULLIF(trim(COALESCE(p_transaction_id, '')), ''), payout_transaction_id),
        payout_reference = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_reference),
        mp_environment = COALESCE(NULLIF(trim(COALESCE(p_mp_environment, '')), ''), mp_environment),
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payout_error = NULL,
        processed_at = p_now_ms,
        last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;

    RETURN jsonb_build_object('status', 'paid', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  IF p_target_status = 'rejected' THEN
    v_next_reserved := GREATEST(0, v_wallet.reserved_cents - v_w.amount_cents);
    v_next_available := v_wallet.available_cents + v_w.amount_cents;

    INSERT INTO public.partner_wallet_ledger (
      id, partner_user_id, entry_type,
      delta_cents, pending_delta_cents,
      balance_before_cents, balance_after_cents,
      pending_before_cents, pending_after_cents,
      reference_type, reference_id, idempotency_key, description, created_at
    ) VALUES (
      p_ledger_id, v_w.partner_user_id, 'withdrawal_refunded',
      v_w.amount_cents, 0,
      v_wallet.available_cents, v_next_available,
      v_wallet.pending_cents, v_wallet.pending_cents,
      'withdrawal', p_withdrawal_id, 'withdrawal_refunded:' || p_withdrawal_id,
      format('Estorno de saque PIX %s recusado (%s) · cota diária liberada.', v_amount_brl, COALESCE(NULLIF(p_error_reason, ''), COALESCE(p_mp_status, 'recusado'))),
      p_now_ms
    ) ON CONFLICT (idempotency_key) DO NOTHING;

    PERFORM set_config('app.partner_ledger_tx', '1', true);

    UPDATE public.partner_wallets
    SET available_cents = v_next_available,
        reserved_cents = v_next_reserved,
        version = COALESCE(version, 1) + 1,
        updated_at = p_now_ms
    WHERE partner_user_id = v_w.partner_user_id
    RETURNING * INTO v_wallet;

    UPDATE public.partner_withdrawal_requests
    SET status = 'rejected',
        payout_id = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_id),
        payout_transaction_id = COALESCE(NULLIF(trim(COALESCE(p_transaction_id, '')), ''), payout_transaction_id),
        mp_environment = COALESCE(NULLIF(trim(COALESCE(p_mp_environment, '')), ''), mp_environment),
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payout_error = COALESCE(NULLIF(trim(COALESCE(p_error_reason, '')), ''), 'Transferência recusada'),
        quota_released_at = p_now_ms,
        quota_released_reason = COALESCE(NULLIF(trim(COALESCE(p_error_reason, '')), ''), 'Transferência recusada definitivamente'),
        processed_by_admin_id = COALESCE(NULLIF(trim(COALESCE(p_admin_id, '')), ''), processed_by_admin_id),
        processed_at = p_now_ms,
        last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;

    RETURN jsonb_build_object('status', 'rejected', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  RETURN jsonb_build_object('status', 'error', 'code', 'unsupported_target', 'http_status', 400,
    'message', 'Status de liquidação inválido.');
END;
$$;
