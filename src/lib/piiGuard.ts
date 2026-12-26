/**
 * Lightweight client-side detector for accidental personal data (PII)
 * in free-text order labels, seamstress notes, and admin notes.
 */
export function detectPossiblePii(text: string | null | undefined): string[] {
  const value = (text || '').trim();
  if (!value) return [];

  const found: string[] = [];

  // Email address pattern
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(value)) {
    found.push('adres e-mail');
  }

  // Polish PESEL (11 standalone digits)
  if (/\b\d{11}\b/.test(value)) {
    found.push('ciąg 11 cyfr (np. PESEL)');
  }

  // Phone number (Polish 9-digit with optional +48 and spaces/dashes, or international 9-13 digits)
  // Avoid matching plain 6-digit order numbers or dimension strings like "200x250".
  const phoneRegex =
    /(?:\+?48[\s-]?)?(?<!\d)(?:\d{3}[\s-]\d{3}[\s-]\d{3}|\d{3}[\s-]\d{2}[\s-]\d{2}[\s-]\d{2}|\d{2}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2}|\d{9})(?!\d)/;
  if (phoneRegex.test(value)) {
    found.push('numer telefonu');
  }

  return found;
}

export function formatPiiWarning(matches: string[]): string | null {
  if (matches.length === 0) return null;
  return `Uwaga: wpisany tekst może zawierać dane osobowe (${matches.join(', ')}). Nie zapisuj wrażliwych danych klientów.`;
}
