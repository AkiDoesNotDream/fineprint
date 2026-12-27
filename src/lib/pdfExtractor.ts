import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import type { DocumentPage } from '../types/subscription';
import {
  DocumentValidationError,
  MAX_EXTRACTED_CHARS,
  MAX_PDF_BYTES,
  MAX_PDF_PAGES,
  MIN_CHARS_PER_PAGE_SCANNED,
  MIN_TOTAL_READABLE_CHARS,
  validatePastedText,
} from './textValidation';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export {
  DocumentValidationError,
  MAX_EXTRACTED_CHARS,
  MAX_PDF_BYTES,
  MAX_PDF_PAGES,
  MIN_CHARS_PER_PAGE_SCANNED,
  MIN_TOTAL_READABLE_CHARS,
  validatePastedText,
};

export interface PdfExtractionResult {
  pages: DocumentPage[];
  pageCount: number;
  characterCount: number;
  warnings: string[];
}

function hasPdfMagicBytes(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024));
  const signature = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
  for (let i = 0; i <= bytes.length - signature.length; i += 1) {
    let matched = true;
    for (let j = 0; j < signature.length; j += 1) {
      if (bytes[i + j] !== signature[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

interface PdfTextItemLike {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

function reconstructPageText(items: unknown[]): string {
  const parts: string[] = [];
  let prevY: number | null = null;

  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as PdfTextItemLike;
    if (typeof item.str !== 'string') continue;

    const currentY =
      Array.isArray(item.transform) && typeof item.transform[5] === 'number'
        ? item.transform[5]
        : null;

    if (prevY !== null && currentY !== null && Math.abs(currentY - prevY) > 4) {
      parts.push('\n');
    }

    parts.push(item.str);
    if (item.hasEOL) {
      parts.push('\n');
    } else if (item.str.length > 0 && !item.str.endsWith(' ')) {
      parts.push(' ');
    }

    if (currentY !== null) {
      prevY = currentY;
    }
  }

  return parts
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Extracts text page-by-page from a text-based PDF in the browser using PDF.js.
 * Does NOT run OCR on scanned PDFs and does NOT store documents permanently.
 */
export async function extractTextFromPdfFile(file: File): Promise<PdfExtractionResult> {
  if (!file) {
    throw new DocumentValidationError('EMPTY_FILE', 'No file was provided.');
  }

  const lowerName = file.name.toLowerCase();
  const isPdfExtension = lowerName.endsWith('.pdf');
  const isPdfMime = file.type === 'application/pdf' || file.type === '';

  if (!isPdfExtension || !isPdfMime) {
    throw new DocumentValidationError(
      'INVALID_TYPE',
      'Only text-based PDF files (.pdf) are supported. Please upload a valid PDF or paste your terms directly.'
    );
  }

  if (file.size === 0) {
    throw new DocumentValidationError(
      'EMPTY_FILE',
      'The selected PDF file is empty (0 bytes).'
    );
  }

  if (file.size > MAX_PDF_BYTES) {
    throw new DocumentValidationError(
      'FILE_TOO_LARGE',
      `PDF exceeds the maximum allowed size of ${Math.round(MAX_PDF_BYTES / (1024 * 1024))} MB.`
    );
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new DocumentValidationError(
      'CORRUPTED_PDF',
      'Could not read the selected file. Please try again or paste the terms manually.'
    );
  }

  if (!hasPdfMagicBytes(buffer)) {
    throw new DocumentValidationError(
      'INVALID_TYPE',
      'This file does not appear to be a valid PDF document. Please upload a real text-based PDF or paste the text.'
    );
  }

  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
    });
    pdfDoc = await loadingTask.promise;

    const numPages = pdfDoc.numPages;
    if (numPages === 0) {
      throw new DocumentValidationError(
        'EMPTY_FILE',
        'This PDF contains no pages.'
      );
    }

    if (numPages > MAX_PDF_PAGES) {
      throw new DocumentValidationError(
        'TOO_MANY_PAGES',
        `This PDF has ${numPages} pages, which exceeds the ${MAX_PDF_PAGES}-page limit. Please extract the pricing/terms pages or paste the relevant sections.`
      );
    }

    const pages: DocumentPage[] = [];
    const warnings: string[] = [];
    let totalChars = 0;
    let totalNonWsChars = 0;
    let emptyPageCount = 0;

    for (let pageNum = 1; pageNum <= numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const pageText = reconstructPageText(textContent.items);
        const nonWs = pageText.replace(/\s+/g, '').length;
        if (nonWs === 0) {
          emptyPageCount += 1;
        }
        totalChars += pageText.length;
        totalNonWsChars += nonWs;

        if (totalChars > MAX_EXTRACTED_CHARS) {
          throw new DocumentValidationError(
            'TEXT_TOO_LARGE',
            `Extracted text exceeds the ${MAX_EXTRACTED_CHARS.toLocaleString()}-character limit. Please upload only the subscription terms pages or paste the relevant sections.`
          );
        }

        pages.push({
          pageNumber: pageNum,
          text: pageText,
        });
      } finally {
        page.cleanup();
      }
    }

    const avgCharsPerPage = numPages > 0 ? totalNonWsChars / numPages : 0;
    if (
      totalNonWsChars < MIN_TOTAL_READABLE_CHARS ||
      (numPages >= 2 && avgCharsPerPage < MIN_CHARS_PER_PAGE_SCANNED)
    ) {
      throw new DocumentValidationError(
        'SCANNED_PDF',
        'This PDF appears to be scanned or image-based and contains no usable extractable text. FinePrint v1 does not run OCR on scanned PDFs — please upload a text-based PDF or paste the subscription terms directly.'
      );
    }

    if (emptyPageCount > 0) {
      warnings.push(
        `${emptyPageCount} of ${numPages} page${numPages > 1 ? 's' : ''} contained no extractable text (possibly images, blank pages, or scanned inserts). Review the extracted text carefully before analysing.`
      );
    }

    return {
      pages,
      pageCount: numPages,
      characterCount: totalChars,
      warnings,
    };
  } catch (error) {
    if (error instanceof DocumentValidationError) {
      throw error;
    }
    const name =
      error && typeof error === 'object' && 'name' in error
        ? String((error as { name?: unknown }).name)
        : '';
    if (name === 'PasswordException') {
      throw new DocumentValidationError(
        'ENCRYPTED_PDF',
        'This PDF is password-protected or encrypted. Please unlock it or paste the subscription terms directly.'
      );
    }
    throw new DocumentValidationError(
      'CORRUPTED_PDF',
      'FinePrint could not read this PDF file. It may be corrupted or use an unsupported format. Please try a text-based PDF or paste the text directly.'
    );
  } finally {
    if (pdfDoc) {
      try {
        await pdfDoc.destroy();
      } catch {
        // Ignore cleanup errors.
      }
    }
  }
}
