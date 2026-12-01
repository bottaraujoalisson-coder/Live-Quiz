import type { PartnershipType } from '../types/account.ts';

export const ALLOWED_PARTNERSHIP_TYPES: readonly PartnershipType[] = [
  'Criador parceiro',
  'Streamer fixo',
  'Divulgação da plataforma',
  'Parceria comercial',
  'Outros',
];

export interface PartnershipSubmissionInput {
  fullName: string;
  tiktokUsername: string;
  email: string;
  whatsapp: string;
  followersCount: number | string;
  partnershipType: string;
  proposal: string;
}

export interface ValidatedPartnershipInput {
  fullName: string;
  tiktokUsername: string;
  email: string;
  whatsapp: string;
  followersCount: number;
  partnershipType: PartnershipType;
  proposal: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePartnershipSubmission(
  raw: Partial<PartnershipSubmissionInput> | Record<string, unknown>,
):
  | { ok: true; data: ValidatedPartnershipInput }
  | { ok: false; error: string } {
  const fullName = typeof raw.fullName === 'string' ? raw.fullName.trim().replace(/\s+/g, ' ') : '';
  if (fullName.length < 3 || fullName.length > 100) {
    return { ok: false, error: 'Informe seu nome completo (entre 3 e 100 caracteres).' };
  }

  const rawHandle =
    typeof raw.tiktokUsername === 'string' ? raw.tiktokUsername.trim().replace(/^@+/, '') : '';
  if (!rawHandle || rawHandle.length < 2 || rawHandle.length > 40 || !/^[a-zA-Z0-9._]+$/.test(rawHandle)) {
    return { ok: false, error: 'Informe um usuário do TikTok válido (sem espaços).' };
  }

  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  if (!email || email.length > 120 || !EMAIL_REGEX.test(email)) {
    return { ok: false, error: 'Informe um e-mail válido para contato.' };
  }

  const rawWhatsapp = typeof raw.whatsapp === 'string' ? raw.whatsapp.trim() : '';
  const digits = rawWhatsapp.replace(/\D+/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return { ok: false, error: 'Informe um número de WhatsApp válido com DDD (10 a 15 dígitos).' };
  }

  let parsedFollowers = 0;
  if (typeof raw.followersCount === 'number' && Number.isFinite(raw.followersCount)) {
    parsedFollowers = Math.max(0, Math.floor(raw.followersCount));
  } else if (typeof raw.followersCount === 'string') {
    const cleanDigits = raw.followersCount.replace(/\D+/g, '');
    if (!cleanDigits) {
      return { ok: false, error: 'Informe a quantidade aproximada de seguidores.' };
    }
    parsedFollowers = Math.max(0, Number.parseInt(cleanDigits, 10) || 0);
  } else {
    return { ok: false, error: 'Informe a quantidade aproximada de seguidores.' };
  }

  const partnershipType = raw.partnershipType as PartnershipType;
  if (!ALLOWED_PARTNERSHIP_TYPES.includes(partnershipType)) {
    return { ok: false, error: 'Selecione um tipo de parceria válido.' };
  }

  const proposal = typeof raw.proposal === 'string' ? raw.proposal.trim() : '';
  if (proposal.length < 15 || proposal.length > 2000) {
    return {
      ok: false,
      error: 'Descreva sua apresentação e proposta de parceria (mínimo 15 caracteres).',
    };
  }

  return {
    ok: true,
    data: {
      fullName,
      tiktokUsername: rawHandle,
      email,
      whatsapp: rawWhatsapp.slice(0, 32),
      followersCount: Math.min(parsedFollowers, 500_000_000),
      partnershipType,
      proposal,
    },
  };
}
