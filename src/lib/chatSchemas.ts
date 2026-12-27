import { z } from 'zod';
import { DocumentPageInputSchema } from './schemas.js';

export const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(4000),
});

export const ChatRequestSchema = z.object({
  documentType: z.enum(['subscription', 'employment', 'rental']),
  sourceType: z.enum(['text', 'pdf', 'demo']),
  pages: z.array(DocumentPageInputSchema).min(1).max(50),
  question: z.string().min(2).max(1500),
  history: z.array(ChatMessageSchema).max(12).optional().default([]),
  analysisSummary: z.string().max(4000).optional(),
  consentConfirmed: z.literal(true),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ChatGeminiOutputSchema = z.object({
  answer: z
    .string()
    .describe('Plain-language answer grounded strictly in the provided document. If absent, say "Not specified in the provided terms."'),
  citations: z
    .array(
      z.object({
        quote: z.string().describe('Exact verbatim quote copied character-for-character from the document.'),
        pageNumber: z.number().int().min(1).nullable().describe('Exact [PAGE N] number if present, otherwise null.'),
        section: z.string().nullable().describe('Section heading if present, otherwise null.'),
      })
    )
    .max(5),
  confidence: z.enum(['high', 'medium', 'low']),
  notSpecified: z
    .boolean()
    .describe('True if the document does not clearly answer the user question.'),
  followUpSuggestions: z
    .array(z.string())
    .max(3)
    .describe('Up to 3 short, useful follow-up cross-questions for the user.'),
});

export type ChatGeminiOutput = z.infer<typeof ChatGeminiOutputSchema>;

export interface ChatResponsePayload {
  answer: string;
  citations: Array<{
    quote: string;
    pageNumber?: number;
    section?: string;
    verified?: boolean;
  }>;
  confidence: 'high' | 'medium' | 'low';
  notSpecified: boolean;
  followUpSuggestions: string[];
  mode: 'live' | 'demo';
}
