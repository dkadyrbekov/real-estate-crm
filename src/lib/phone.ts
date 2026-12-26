/** «8 700 123 45 67», «+7 (700) 123-45-67», «700 123 45 67» → «+77001234567». Не похоже на номер: null. */
export function parsePhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  const national = digits.length === 11 && /^[78]/.test(digits) ? digits.slice(1) : digits;
  return /^7\d{9}$/.test(national) ? `+7${national}` : null;
}

export function formatPhone(phone: string): string {
  return phone.replace(/^\+7(\d{3})(\d{3})(\d{2})(\d{2})$/, "+7 $1 $2 $3 $4");
}

/** Supabase входит по почте, а у нас логин это телефон: адрес служебный, писем на него нет. */
export const authEmail = (phone: string) => `${phone.slice(1)}@staff.kvartal.internal`;
