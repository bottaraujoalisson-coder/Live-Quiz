-- =============================================================================
-- MIGRAÇÃO SEGURA: COMISSÕES AUTOMÁTICAS + LIVRO-RAZÃO TRANSACIONAL DE PARCEIROS
-- Idempotente (IF NOT EXISTS / OR REPLACE). Preserva 100% dos dados existentes.
-- =============================================================================

-- 1. CONFIGURAÇÃO GLOBAL DO PROGRAMA DE PARCEIROS (PERCENTUAL INICIAL 10% = 1000 bps)
CREATE TABLE IF NOT EXISTS public.partner_program_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  default_commission_rate_bps INTEGER NOT NULL DEFAULT 1000 CHECK (default_commission_rate_bps BETWEEN 100 AND 5000),
  updated_by_admin_id TEXT NULL,
  updated_by_admin_email TEXT NULL,
  updated_at BIGINT NOT NULL CHECK (updated_at > 0)
);

INSERT INTO public.partner_program_settings (id, default_commission_rate_bps, updated_at)
VALUES ('default', 1000, (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.partner_program_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_program_settings" ON public.partner_program_settings;
CREATE POLICY "Service role only partner_program_settings"
  ON public.partner_program_settings FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. EVOLUÇÃO DA CARTEIRA: SALDO PENDENTE + VERSIONAMENTO OTIMISTA + AJUSTES NEGATIVOS (ESTORNOS PÓS-SAQUE)
ALTER TABLE public.partner_wallets
  ADD COLUMN IF NOT EXISTS pending_cents BIGINT NOT NULL DEFAULT 0 CHECK (pending_cents >= 0),
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1);

-- Permite saldo disponível negativo apenas via ajuste financeiro (ex.: estorno após saque já realizado)
ALTER TABLE public.partner_wallets
  DROP CONSTRAINT IF EXISTS partner_wallets_available_cents_check;

-- 3. EVOLUÇÃO DAS COMISSÕES INDIVIDUAIS: STATUS COMPLETO + RASTREIO DE CRÉDITO/ESTORNO
ALTER TABLE public.partner_commissions
  ADD COLUMN IF NOT EXISTS credited_at BIGINT NULL,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT NULL CHECK (reversal_reason IS NULL OR reversal_reason IN ('cancelled', 'refunded')),
  ADD COLUMN IF NOT EXISTS updated_at BIGINT NOT NULL DEFAULT 0;

ALTER TABLE public.partner_commissions
  DROP CONSTRAINT IF EXISTS partner_commissions_status_check;

ALTER TABLE public.partner_commissions
  ADD CONSTRAINT partner_commissions_status_check
  CHECK (status IN ('pending', 'credited', 'reversed', 'cancelled', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_partner_commissions_status
  ON public.partner_commissions (partner_user_id, status, created_at DESC);

-- 4. EVOLUÇÃO DO LIVRO-RAZÃO IMUTÁVEL (LEDGER): DELTAS DE SALDO DISPONÍVEL E PENDENTE
ALTER TABLE public.partner_wallet_ledger
  ADD COLUMN IF NOT EXISTS pending_delta_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pending_before_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pending_after_cents BIGINT NOT NULL DEFAULT 0;

ALTER TABLE public.partner_wallet_ledger
  DROP CONSTRAINT IF EXISTS partner_wallet_ledger_entry_type_check;

ALTER TABLE public.partner_wallet_ledger
  ADD CONSTRAINT partner_wallet_ledger_entry_type_check
  CHECK (
    entry_type IN (
      'wallet_created',
      'commission_pending',
      'commission_earned',
      'commission_pending_released',
      'commission_reversal',
      'withdrawal_reserved',
      'withdrawal_paid',
      'withdrawal_refunded'
    )
  );

-- 5. EVOLUÇÃO DA AUDITORIA ADMINISTRATIVA: REGISTRO DE ALTERAÇÃO DE PERCENTUAL
ALTER TABLE public.partner_admin_audit_logs
  DROP CONSTRAINT IF EXISTS partner_admin_audit_logs_action_check;

ALTER TABLE public.partner_admin_audit_logs
  ADD CONSTRAINT partner_admin_audit_logs_action_check
  CHECK (
    action IN (
      'partner_activated',
      'partner_reactivated',
      'partner_deactivated',
      'wallet_created',
      'referral_code_updated',
      'commission_rate_updated',
      'global_commission_rate_updated',
      'withdrawal_approved',
      'withdrawal_paid',
      'withdrawal_rejected'
    )
  );

-- 6. PROTEÇÃO EM NÍVEL DE BANCO: LIVRO-RAZÃO ESTRITAMENTE APPEND-ONLY
CREATE OR REPLACE FUNCTION public.prevent_partner_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'O livro-razão financeiro (partner_wallet_ledger) é imutável; alterações ou exclusões são proibidas.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_partner_ledger_mutation ON public.partner_wallet_ledger;
CREATE TRIGGER trg_prevent_partner_ledger_mutation
  BEFORE UPDATE OR DELETE ON public.partner_wallet_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_partner_ledger_mutation();

-- 7. PROTEÇÃO EM NÍVEL DE BANCO: PROÍBE ALTERAÇÃO DIRETA DO SALDO SEM MOVIMENTAÇÃO NO LEDGER
CREATE OR REPLACE FUNCTION public.enforce_partner_wallet_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (
    NEW.available_cents IS DISTINCT FROM OLD.available_cents OR
    NEW.pending_cents IS DISTINCT FROM OLD.pending_cents OR
    NEW.reserved_cents IS DISTINCT FROM OLD.reserved_cents OR
    NEW.total_earned_cents IS DISTINCT FROM OLD.total_earned_cents OR
    NEW.total_withdrawn_cents IS DISTINCT FROM OLD.total_withdrawn_cents
  ) THEN
    IF current_setting('app.partner_ledger_tx', true) IS DISTINCT FROM '1' THEN
      RAISE EXCEPTION 'Alteração direta do saldo da carteira é proibida. Toda mudança deve ocorrer com lançamento correspondente no livro-razão.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_partner_wallet_ledger_mutation ON public.partner_wallets;
CREATE TRIGGER trg_enforce_partner_wallet_ledger_mutation
  BEFORE UPDATE ON public.partner_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_partner_wallet_ledger_mutation();

-- 8. TRANSAÇÃO ATÔMICA DE COMISSÃO COM BLOQUEIO CONTRA CONCORRÊNCIA (SELECT ... FOR UPDATE)
CREATE OR REPLACE FUNCTION public.rpc_partner_process_payment_commission(
  p_commission_id TEXT,
  p_ledger_id TEXT,
  p_partner_user_id TEXT,
  p_referred_user_id TEXT,
  p_order_id TEXT,
  p_mp_payment_id TEXT,
  p_package_id TEXT,
  p_package_name TEXT,
  p_order_amount_cents BIGINT,
  p_commission_rate_bps INTEGER,
  p_commission_amount_cents BIGINT,
  p_payment_status TEXT,
  p_now_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.partner_wallets%ROWTYPE;
  v_comm public.partner_commissions%ROWTYPE;
  v_comm_found BOOLEAN := false;
  v_dup_mp public.partner_commissions%ROWTYPE;
  v_delta_cents BIGINT := 0;
  v_pending_delta_cents BIGINT := 0;
  v_earned_delta_cents BIGINT := 0;
  v_entry_type TEXT := NULL;
  v_idempotency_key TEXT := NULL;
  v_description TEXT := NULL;
  v_next_available BIGINT;
  v_next_pending BIGINT;
  v_next_total_earned BIGINT;
  v_action TEXT := 'ignored';
  v_rate_label TEXT;
BEGIN
  IF p_order_amount_cents <= 0 OR p_commission_amount_cents < 0 THEN
    RETURN jsonb_build_object('action', 'ignored', 'reason', 'invalid_amount');
  END IF;

  -- Trava a carteira do parceiro contra concorrência (row-level lock até o fim da transação)
  SELECT * INTO v_wallet
  FROM public.partner_wallets
  WHERE partner_user_id = p_partner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('action', 'not_eligible', 'reason', 'wallet_not_found');
  END IF;

  -- Verifica se já existe comissão registrada para este pedido (lock da linha)
  SELECT * INTO v_comm
  FROM public.partner_commissions
  WHERE order_id = p_order_id
  FOR UPDATE;
  v_comm_found := FOUND;

  -- Proteção adicional contra duplicidade por mp_payment_id vinculado a outro order_id
  IF NOT v_comm_found AND p_mp_payment_id IS NOT NULL AND length(trim(p_mp_payment_id)) > 0 THEN
    SELECT * INTO v_dup_mp
    FROM public.partner_commissions
    WHERE mp_payment_id = trim(p_mp_payment_id)
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'action', 'already_processed',
        'reason', 'duplicate_mp_payment_id',
        'commission', to_jsonb(v_dup_mp),
        'wallet', to_jsonb(v_wallet)
      );
    END IF;
  END IF;

  v_rate_label := replace(trim(to_char((p_commission_rate_bps::numeric / 100.0), 'FM990.##')), '.', ',') || '%';

  -- CASO 1: COMPRA PENDENTE -> registra saldo pendente (NÃO disponibiliza saldo)
  IF p_payment_status = 'pending' THEN
    IF v_comm_found THEN
      RETURN jsonb_build_object(
        'action', 'already_processed',
        'commission', to_jsonb(v_comm),
        'wallet', to_jsonb(v_wallet)
      );
    END IF;

    v_entry_type := 'commission_pending';
    v_idempotency_key := 'commission_pending:' || p_order_id;
    v_delta_cents := 0;
    v_pending_delta_cents := p_commission_amount_cents;
    v_earned_delta_cents := 0;
    v_description := format('Comissão pendente (%s) do pedido %s (%s) aguardando confirmação de pagamento.', v_rate_label, p_order_id, p_package_name);
    v_action := 'pending_recorded';

    INSERT INTO public.partner_commissions (
      id, partner_user_id, referred_user_id, order_id, mp_payment_id,
      package_id, package_name, order_amount_cents, commission_rate_bps,
      commission_amount_cents, status, created_at, credited_at, reversed_at, reversal_reason, updated_at
    ) VALUES (
      p_commission_id, p_partner_user_id, p_referred_user_id, p_order_id, NULLIF(trim(COALESCE(p_mp_payment_id, '')), ''),
      p_package_id, p_package_name, p_order_amount_cents, p_commission_rate_bps,
      p_commission_amount_cents, 'pending', p_now_ms, NULL, NULL, NULL, p_now_ms
    ) RETURNING * INTO v_comm;

  -- CASO 2: COMPRA APROVADA -> credita saldo disponível (idempotente)
  ELSIF p_payment_status = 'approved' THEN
    IF v_comm_found THEN
      IF v_comm.status IN ('credited', 'reversed') THEN
        RETURN jsonb_build_object(
          'action', 'already_processed',
          'commission', to_jsonb(v_comm),
          'wallet', to_jsonb(v_wallet)
        );
      END IF;

      -- Transição de pendente -> creditada (usa taxa e valor travados na criação da comissão pendente)
      v_entry_type := 'commission_earned';
      v_idempotency_key := 'commission_earned:' || p_order_id;
      v_delta_cents := v_comm.commission_amount_cents;
      v_pending_delta_cents := CASE WHEN v_comm.status = 'pending' THEN -v_comm.commission_amount_cents ELSE 0 END;
      v_earned_delta_cents := v_comm.commission_amount_cents;
      v_rate_label := replace(trim(to_char((v_comm.commission_rate_bps::numeric / 100.0), 'FM990.##')), '.', ',') || '%';
      v_description := format('Comissão confirmada (%s) do pedido %s (%s).', v_rate_label, p_order_id, v_comm.package_name);
      v_action := 'credited';

      UPDATE public.partner_commissions
      SET status = 'credited',
          mp_payment_id = COALESCE(NULLIF(trim(COALESCE(p_mp_payment_id, '')), ''), mp_payment_id),
          credited_at = p_now_ms,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;
    ELSE
      v_entry_type := 'commission_earned';
      v_idempotency_key := 'commission_earned:' || p_order_id;
      v_delta_cents := p_commission_amount_cents;
      v_pending_delta_cents := 0;
      v_earned_delta_cents := p_commission_amount_cents;
      v_description := format('Comissão confirmada (%s) do pedido %s (%s).', v_rate_label, p_order_id, p_package_name);
      v_action := 'credited';

      INSERT INTO public.partner_commissions (
        id, partner_user_id, referred_user_id, order_id, mp_payment_id,
        package_id, package_name, order_amount_cents, commission_rate_bps,
        commission_amount_cents, status, created_at, credited_at, reversed_at, reversal_reason, updated_at
      ) VALUES (
        p_commission_id, p_partner_user_id, p_referred_user_id, p_order_id, NULLIF(trim(COALESCE(p_mp_payment_id, '')), ''),
        p_package_id, p_package_name, p_order_amount_cents, p_commission_rate_bps,
        p_commission_amount_cents, 'credited', p_now_ms, p_now_ms, NULL, NULL, p_now_ms
      ) RETURNING * INTO v_comm;
    END IF;

  -- CASO 3: CANCELAMENTO OU REEMBOLSO -> estorna se creditada ou libera pendente
  ELSIF p_payment_status IN ('cancelled', 'refunded') THEN
    IF NOT v_comm_found THEN
      RETURN jsonb_build_object('action', 'ignored', 'reason', 'no_commission_for_order', 'wallet', to_jsonb(v_wallet));
    END IF;

    IF v_comm.status = 'credited' THEN
      v_entry_type := 'commission_reversal';
      v_idempotency_key := 'commission_reversal:' || p_order_id;
      v_delta_cents := -v_comm.commission_amount_cents;
      v_pending_delta_cents := 0;
      v_earned_delta_cents := -v_comm.commission_amount_cents;
      v_description := format(
        'Ajuste financeiro de estorno (%s) referente ao pedido %s (%s).',
        CASE WHEN p_payment_status = 'refunded' THEN 'reembolso' ELSE 'cancelamento' END,
        p_order_id,
        v_comm.package_name
      );
      v_action := 'reversed';

      UPDATE public.partner_commissions
      SET status = 'reversed',
          reversed_at = p_now_ms,
          reversal_reason = p_payment_status,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;

    ELSIF v_comm.status = 'pending' THEN
      v_entry_type := 'commission_pending_released';
      v_idempotency_key := 'commission_pending_released:' || p_order_id;
      v_delta_cents := 0;
      v_pending_delta_cents := -v_comm.commission_amount_cents;
      v_earned_delta_cents := 0;
      v_description := format(
        'Comissão pendente removida por %s do pedido %s (%s).',
        CASE WHEN p_payment_status = 'refunded' THEN 'reembolso' ELSE 'cancelamento' END,
        p_order_id,
        v_comm.package_name
      );
      v_action := 'pending_released';

      UPDATE public.partner_commissions
      SET status = 'cancelled',
          reversed_at = p_now_ms,
          reversal_reason = p_payment_status,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;
    ELSE
      RETURN jsonb_build_object(
        'action', 'already_processed',
        'commission', to_jsonb(v_comm),
        'wallet', to_jsonb(v_wallet)
      );
    END IF;

  -- CASO 4: RECUSADA / EXPIRADA -> nunca credita; libera pendente se existia
  ELSIF p_payment_status IN ('rejected', 'expired') THEN
    IF NOT v_comm_found THEN
      RETURN jsonb_build_object('action', 'ignored', 'reason', 'rejected_order_no_commission', 'wallet', to_jsonb(v_wallet));
    END IF;

    IF v_comm.status = 'pending' THEN
      v_entry_type := 'commission_pending_released';
      v_idempotency_key := 'commission_pending_released:' || p_order_id;
      v_delta_cents := 0;
      v_pending_delta_cents := -v_comm.commission_amount_cents;
      v_earned_delta_cents := 0;
      v_description := format(
        'Comissão pendente encerrada por pagamento %s no pedido %s (%s).',
        CASE WHEN p_payment_status = 'expired' THEN 'expirado' ELSE 'recusado' END,
        p_order_id,
        v_comm.package_name
      );
      v_action := 'pending_released';

      UPDATE public.partner_commissions
      SET status = CASE WHEN p_payment_status = 'rejected' THEN 'rejected' ELSE 'cancelled' END,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;
    ELSE
      RETURN jsonb_build_object(
        'action', 'already_processed',
        'commission', to_jsonb(v_comm),
        'wallet', to_jsonb(v_wallet)
      );
    END IF;
  ELSE
    RETURN jsonb_build_object('action', 'ignored', 'reason', 'unsupported_status', 'wallet', to_jsonb(v_wallet));
  END IF;

  -- Aplica atomicamente o lançamento no livro-razão + atualização da carteira na mesma transação
  v_next_available := v_wallet.available_cents + v_delta_cents;
  v_next_pending := GREATEST(0, v_wallet.pending_cents + v_pending_delta_cents);
  v_next_total_earned := GREATEST(0, v_wallet.total_earned_cents + v_earned_delta_cents);

  INSERT INTO public.partner_wallet_ledger (
    id, partner_user_id, entry_type,
    delta_cents, pending_delta_cents,
    balance_before_cents, balance_after_cents,
    pending_before_cents, pending_after_cents,
    reference_type, reference_id, idempotency_key, description, created_at
  ) VALUES (
    p_ledger_id, p_partner_user_id, v_entry_type,
    v_delta_cents, v_pending_delta_cents,
    v_wallet.available_cents, v_next_available,
    v_wallet.pending_cents, v_next_pending,
    'order', p_order_id, v_idempotency_key, v_description, p_now_ms
  );

  PERFORM set_config('app.partner_ledger_tx', '1', true);

  UPDATE public.partner_wallets
  SET available_cents = v_next_available,
      pending_cents = v_next_pending,
      total_earned_cents = v_next_total_earned,
      version = COALESCE(version, 1) + 1,
      updated_at = p_now_ms
  WHERE partner_user_id = p_partner_user_id
  RETURNING * INTO v_wallet;

  RETURN jsonb_build_object(
    'action', v_action,
    'commission', to_jsonb(v_comm),
    'wallet', to_jsonb(v_wallet),
    'ledgerEntry', jsonb_build_object(
      'id', p_ledger_id,
      'partner_user_id', p_partner_user_id,
      'entry_type', v_entry_type,
      'delta_cents', v_delta_cents,
      'pending_delta_cents', v_pending_delta_cents,
      'balance_before_cents', v_next_available - v_delta_cents,
      'balance_after_cents', v_next_available,
      'pending_before_cents', v_wallet.pending_cents - v_pending_delta_cents,
      'pending_after_cents', v_next_pending,
      'reference_type', 'order',
      'reference_id', p_order_id,
      'idempotency_key', v_idempotency_key,
      'description', v_description,
      'created_at', p_now_ms
    )
  );
END;
$$;
