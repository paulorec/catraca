const MAX_LENGTH = 254;
// Só ASCII visível, como nos campos type="email" dos navegadores.
const EMAIL = /^[\x21-\x3f\x41-\x7e]+@[\x21-\x3f\x41-\x7e]+$/;
const DOMAIN = /@[^.]+(\.[^.]+)+$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return value.length <= MAX_LENGTH && EMAIL.test(value) && DOMAIN.test(value);
}
