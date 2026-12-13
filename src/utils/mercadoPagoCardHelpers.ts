export interface DetectedCardBrand {
  id: 'master' | 'visa' | 'amex' | 'elo' | 'hipercard';
  label: string;
}

const ELO_PREFIXES = [
  '401178',
  '401179',
  '431274',
  '438935',
  '451416',
  '457393',
  '457631',
  '457632',
  '504175',
  '627780',
  '636297',
  '636368',
  '650031',
  '650032',
  '650033',
  '650405',
  '650485',
  '650541',
  '650700',
  '650901',
  '651652',
  '655000',
  '655021',
];

export function stripDigits(value: string): string {
  return String(value || '').replace(/\D/g, '');
}

export function formatCardNumberDisplay(raw: string): string {
  const digits = stripDigits(raw).slice(0, 16);
  const parts: string[] = [];
  for (let i = 0; i < digits.length; i += 4) {
    parts.push(digits.slice(i, i + 4));
  }
  return parts.join(' ');
}

export function formatExpiryDisplay(raw: string): string {
  const digits = stripDigits(raw).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function formatCpfDisplay(raw: string): string {
  const d = stripDigits(raw).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function detectCardBrandFromBin(rawCardNumber: string): DetectedCardBrand | null {
  const digits = stripDigits(rawCardNumber);
  if (digits.length < 4) return null;

  if (ELO_PREFIXES.some((prefix) => digits.startsWith(prefix)) || digits.startsWith('5067') || digits.startsWith('509')) {
    return { id: 'elo', label: 'Elo' };
  }
  if (digits.startsWith('606282') || digits.startsWith('3841')) {
    return { id: 'hipercard', label: 'Hipercard' };
  }
  if (digits.startsWith('34') || digits.startsWith('37')) {
    return { id: 'amex', label: 'American Express' };
  }
  if (digits.startsWith('4')) {
    return { id: 'visa', label: 'Visa' };
  }
  const firstTwo = Number(digits.slice(0, 2));
  const firstFour = Number(digits.slice(0, 4));
  if ((firstTwo >= 51 && firstTwo <= 55) || (digits.length >= 4 && firstFour >= 2221 && firstFour <= 2720)) {
    return { id: 'master', label: 'Mastercard' };
  }
  return null;
}

export function passesLuhnCheck(rawCardNumber: string): boolean {
  const digits = stripDigits(rawCardNumber);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function parseExpiryMonthYear(
  expiryRaw: string,
  referenceDate: Date = new Date(),
): { valid: boolean; month: string; year: string } {
  const digits = stripDigits(expiryRaw);
  if (digits.length !== 4 && digits.length !== 6) {
    return { valid: false, month: '', year: '' };
  }
  const monthStr = digits.slice(0, 2);
  const yearPart = digits.slice(2);
  const monthNum = Number(monthStr);
  if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) {
    return { valid: false, month: '', year: '' };
  }
  const fullYearNum = yearPart.length === 2 ? 2000 + Number(yearPart) : Number(yearPart);
  if (!Number.isInteger(fullYearNum) || fullYearNum < 2000 || fullYearNum > 2099) {
    return { valid: false, month: '', year: '' };
  }

  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;
  if (fullYearNum < currentYear || (fullYearNum === currentYear && monthNum < currentMonth)) {
    return { valid: false, month: monthStr, year: String(fullYearNum) };
  }

  return {
    valid: true,
    month: monthStr,
    year: String(fullYearNum),
  };
}

export interface CardFormInput {
  cardNumber: string;
  cardholderName: string;
  expiry: string;
  securityCode: string;
  payerCpf: string;
}

export interface CardFormValidationResult {
  valid: boolean;
  error: string | null;
  cleanCardNumber: string;
  cleanCardholderName: string;
  expirationMonth: string;
  expirationYear: string;
  cleanSecurityCode: string;
  cleanCpf: string;
}

export function validateCardFormInputs(
  input: CardFormInput,
  referenceDate: Date = new Date(),
): CardFormValidationResult {
  const cleanCardNumber = stripDigits(input.cardNumber);
  const cleanCardholderName = String(input.cardholderName || '').trim();
  const parsedExpiry = parseExpiryMonthYear(input.expiry, referenceDate);
  const cleanSecurityCode = stripDigits(input.securityCode);
  const cleanCpf = stripDigits(input.payerCpf);

  let error: string | null = null;
  if (!passesLuhnCheck(cleanCardNumber)) {
    error = 'Número do cartão inválido. Confira os dígitos informados.';
  } else if (cleanCardholderName.length < 2) {
    error = 'Informe o nome do titular exatamente como impresso no cartão.';
  } else if (!parsedExpiry.valid) {
    error = 'Validade do cartão inválida ou vencida (use o formato MM/AA).';
  } else if (cleanSecurityCode.length < 3 || cleanSecurityCode.length > 4) {
    error = 'Informe o código de segurança (CVV) de 3 ou 4 dígitos.';
  } else if (cleanCpf.length !== 11) {
    error = 'Informe os 11 dígitos do CPF do titular do cartão.';
  }

  return {
    valid: error === null,
    error,
    cleanCardNumber,
    cleanCardholderName,
    expirationMonth: parsedExpiry.month,
    expirationYear: parsedExpiry.year,
    cleanSecurityCode,
    cleanCpf,
  };
}

export function formatPhoneBrDisplay(raw: string): string {
  const digits = stripDigits(raw).slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function parsePhoneBr(raw: string): {
  valid: boolean;
  areaCode: string;
  number: string;
} {
  let digits = stripDigits(raw);
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }
  if (digits.length !== 10 && digits.length !== 11) {
    return { valid: false, areaCode: '', number: '' };
  }
  const areaCode = digits.slice(0, 2);
  const number = digits.slice(2);
  if (/^0/.test(areaCode)) {
    return { valid: false, areaCode, number };
  }
  return { valid: true, areaCode, number };
}

export function isValidCpfDigits(rawCpf: string): boolean {
  const digits = stripDigits(rawCpf);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum1 = 0;
  for (let i = 0; i < 9; i += 1) {
    sum1 += Number(digits[i]) * (10 - i);
  }
  const rem1 = (sum1 * 10) % 11;
  const check1 = rem1 === 10 ? 0 : rem1;
  if (check1 !== Number(digits[9])) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i += 1) {
    sum2 += Number(digits[i]) * (11 - i);
  }
  const rem2 = (sum2 * 10) % 11;
  const check2 = rem2 === 10 ? 0 : rem2;
  return check2 === Number(digits[10]);
}

export function splitDisplayNameToBuyerParts(displayName: string): {
  firstName: string;
  lastName: string;
} {
  const parts = String(displayName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0].slice(0, 60), lastName: '' };
  return {
    firstName: parts[0].slice(0, 60),
    lastName: parts.slice(1).join(' ').slice(0, 60),
  };
}

export interface CheckoutPayerFormInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  cpf: string;
}

export interface CheckoutPayerValidationResult {
  valid: boolean;
  error: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phoneAreaCode: string;
  phoneNumber: string;
  cleanCpf: string;
}

export function validateCheckoutPayerInputs(
  input: CheckoutPayerFormInput,
): CheckoutPayerValidationResult {
  const firstName = String(input.firstName || '').trim().slice(0, 60);
  const lastName = String(input.lastName || '').trim().slice(0, 60);
  const email = String(input.email || '').trim().toLowerCase();
  const parsedPhone = parsePhoneBr(input.phone);
  const cleanCpf = stripDigits(input.cpf);

  let error: string | null = null;
  if (firstName.length < 2) {
    error = 'Informe seu nome para continuar com o pagamento.';
  } else if (lastName.length < 2) {
    error = 'Informe seu sobrenome para continuar com o pagamento.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    error = 'Informe um e-mail válido para receber o comprovante do pagamento.';
  } else if (!parsedPhone.valid) {
    error = 'Informe um telefone válido com DDD (ex.: (11) 99999-9999).';
  } else if (!isValidCpfDigits(cleanCpf)) {
    error = 'Informe um CPF válido (11 dígitos) do pagador.';
  }

  return {
    valid: error === null,
    error,
    firstName,
    lastName,
    email,
    phoneAreaCode: parsedPhone.areaCode,
    phoneNumber: parsedPhone.number,
    cleanCpf,
  };
}
