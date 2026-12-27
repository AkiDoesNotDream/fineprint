import type { DocumentPage } from '../types/subscription';

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_PAGES = 50;
export const MAX_EXTRACTED_CHARS = 150_000;
export const MIN_TOTAL_READABLE_CHARS = 40;
export const MIN_CHARS_PER_PAGE_SCANNED = 20;

export class DocumentValidationError extends Error {
  readonly code:
    | 'INVALID_TYPE'
    | 'FILE_TOO_LARGE'
    | 'EMPTY_FILE'
    | 'CORRUPTED_PDF'
    | 'ENCRYPTED_PDF'
    | 'TOO_MANY_PAGES'
    | 'SCANNED_PDF'
    | 'EMPTY_TEXT'
    | 'TEXT_TOO_LARGE';

  constructor(code: DocumentValidationError['code'], message: string) {
    super(message);
    this.name = 'DocumentValidationError';
    this.code = code;
  }
}

export function validatePastedText(rawText: string): {
  pages: DocumentPage[];
  characterCount: number;
  warnings: string[];
} {
  const trimmed = rawText.trim();
  const nonWs = trimmed.replace(/\s+/g, '');

  if (nonWs.length < 20) {
    throw new DocumentValidationError(
      'EMPTY_TEXT',
      'Please paste readable subscription terms (at least 20 non-whitespace characters) before running analysis.'
    );
  }

  if (trimmed.length > MAX_EXTRACTED_CHARS) {
    throw new DocumentValidationError(
      'TEXT_TOO_LARGE',
      `The pasted document is too long (${trimmed.length.toLocaleString()} characters). Please keep it under ${MAX_EXTRACTED_CHARS.toLocaleString()} characters.`
    );
  }

  return {
    pages: [{ pageNumber: null, text: trimmed }],
    characterCount: trimmed.length,
    warnings: [],
  };
}
