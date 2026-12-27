import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import type { ChatResponsePayload } from '@/lib/chatSchemas';
import type { DocumentCategory } from '@/types/documents';
import type { DocumentPage } from '@/types/subscription';
import './chat.css';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: ChatResponsePayload['citations'];
  notSpecified?: boolean;
  mode?: 'live' | 'demo';
  followUps?: string[];
}

const SUGGESTIONS: Record<DocumentCategory, string[]> = {
  subscription: [
    'Can I get a refund if I forget to cancel?',
    'When is the first charge?',
    'How much notice do I need to cancel?',
  ],
  employment: [
    'What is my guaranteed pay vs CTC?',
    'What happens if I resign during probation?',
    'Do I have to repay the joining bonus?',
  ],
  rental: [
    'When must the deposit be refunded?',
    'What if I leave during the lock-in period?',
    'Who pays for minor repairs and utilities?',
  ],
};

function answerLocallyForDemo(
  docType: DocumentCategory,
  question: string,
  pages: DocumentPage[]
): ChatResponsePayload {
  const q = question.toLowerCase();
  const findLine = (keywords: string[]) => {
    for (const p of pages) {
      const lines = p.text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const hit = lines.find((line) =>
        keywords.some((kw) => line.toLowerCase().includes(kw))
      );
      if (hit) return { quote: hit, pageNumber: p.pageNumber ?? undefined, verified: true };
    }
    return null;
  };

  if (docType === 'subscription') {
    if (q.includes('refund')) {
      const c = findLine(['refund', 'non-refundable']);
      return {
        answer: 'No general refund is stated for unused days remaining in a paid period after cancellation, except where required by applicable law.',
        citations: c ? [c] : [],
        confidence: 'high',
        notSpecified: false,
        followUpSuggestions: ['How much notice do I need to cancel?', 'When is the first charge?'],
        mode: 'demo',
      };
    }
    if (q.includes('cancel') || q.includes('notice')) {
      const c = findLine(['cancel', '24 hours']);
      return {
        answer: 'Cancel in Account Settings > Subscription > Cancel Plan at least 24 hours before the next billing event. There is no separate cancellation fee, and access continues until period end.',
        citations: c ? [c] : [],
        confidence: 'high',
        notSpecified: false,
        followUpSuggestions: ['Can I get a refund if I forget to cancel?'],
        mode: 'demo',
      };
    }
    const c = findLine(['day 8', 'introductory', '₹199', '₹999']);
    return {
      answer: 'You get a 7-day free trial (Days 1–7). The first payment is ₹199 on Day 8 for 30 days, then ₹999 every 30 days starting Day 38 (taxes included).',
      citations: c ? [c] : [],
      confidence: 'high',
      notSpecified: false,
      followUpSuggestions: ['Can I get a refund if I forget to cancel?', 'How much notice do I need to cancel?'],
      mode: 'demo',
    };
  }

  if (docType === 'employment') {
    if (q.includes('bonus') || q.includes('repay') || q.includes('clawback')) {
      const c = findLine(['repaid', 'joining bonus', '365']);
      return {
        answer: 'If you resign or are terminated for cause within 365 days (1 year) of joining, the full ₹50,000 joining bonus must be repaid within 30 days of your last working day.',
        citations: c ? [c] : [],
        confidence: 'high',
        notSpecified: false,
        followUpSuggestions: ['What happens if I resign during probation?'],
        mode: 'demo',
      };
    }
    if (q.includes('probation') || q.includes('notice')) {
      const c = findLine(['probation', '60 days', 'notice']);
      return {
        answer: 'Probation is 90 days from joining. Either party must give 60 days written notice (salary in lieu of notice is solely at the company’s discretion).',
        citations: c ? [c] : [],
        confidence: 'high',
        notSpecified: false,
        followUpSuggestions: ['Do I have to repay the joining bonus?'],
        mode: 'demo',
      };
    }
    const c = findLine(['6,00,000', 'fixed', 'ctc']);
    return {
      answer: 'Headline CTC is ₹8,00,000/year, but guaranteed fixed cash pay is ₹6,00,000/year (₹50,000 gross/month). The rest is variable pay (₹1L), joining bonus (₹50k), and benefits/contributions (₹50k).',
      citations: c ? [c] : [],
      confidence: 'high',
      notSpecified: false,
      followUpSuggestions: ['Do I have to repay the joining bonus?', 'What happens if I resign during probation?'],
      mode: 'demo',
    };
  }

  // rental
  if (q.includes('deposit') || q.includes('refund')) {
    const c = findLine(['refund', '30 days', '45,000']);
    return {
      answer: 'The ₹45,000 security deposit must be refunded within 30 days of vacant handover and joint inspection. Only unpaid rent, pending utilities, and documented damage beyond normal wear and tear may be deducted.',
      citations: c ? [c] : [],
      confidence: 'high',
      notSpecified: false,
      followUpSuggestions: ['What if I leave during the lock-in period?'],
      mode: 'demo',
    };
  }
  if (q.includes('lock-in') || q.includes('leave') || q.includes('notice')) {
    const c = findLine(['lock-in', '2 months']);
    return {
      answer: 'There is a mandatory 6-month lock-in period. After that, either party must give 2 months prior written notice to end the agreement.',
      citations: c ? [c] : [],
      confidence: 'high',
      notSpecified: false,
      followUpSuggestions: ['When must the deposit be refunded?'],
      mode: 'demo',
    };
  }
  const c = findLine(['minor repairs', 'utilities', 'electricity']);
  return {
    answer: 'Electricity, water, gas, and broadband are paid by the tenant. Routine upkeep and minor repairs up to ₹1,000 per incident are tenant-paid; major structural, roofing, plumbing, and wiring repairs are landlord-paid.',
    citations: c ? [c] : [],
    confidence: 'high',
    notSpecified: false,
    followUpSuggestions: ['When must the deposit be refunded?', 'What if I leave during the lock-in period?'],
    mode: 'demo',
  };
}

interface CrossQuestionChatProps {
  documentType: DocumentCategory;
  sourceType: 'text' | 'pdf' | 'demo';
  pages: DocumentPage[];
  analysisSummary?: string;
}

export function CrossQuestionChat({
  documentType,
  sourceType,
  pages,
  analysisSummary,
}: CrossQuestionChatProps) {
  const hasDocument = pages.length > 0;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, loading, open]);

  // Reset conversation when switching document types
  useEffect(() => {
    setTurns([]);
  }, [documentType, sourceType]);

  const ask = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;
    setInput('');

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
    };
    const history = turns.slice(-8).map((t) => ({ role: t.role, content: t.content }));
    setTurns((prev) => [...prev, userTurn]);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType,
          sourceType,
          pages,
          question,
          history,
          analysisSummary,
          consentConfirmed: true,
        }),
      });

      if (!res.ok) {
        // Offline / missing key fallback for Demo Mode
        if (sourceType === 'demo') {
          const demoReply = answerLocallyForDemo(documentType, question, pages);
          setTurns((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              content: demoReply.answer,
              citations: demoReply.citations,
              notSpecified: demoReply.notSpecified,
              mode: 'demo',
              followUps: demoReply.followUpSuggestions,
            },
          ]);
          return;
        }
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        setTurns((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: errBody?.error || 'Could not answer right now. Please try again.',
            notSpecified: true,
          },
        ]);
        return;
      }

      const data = (await res.json()) as ChatResponsePayload;
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.answer,
          citations: data.citations,
          notSpecified: data.notSpecified,
          mode: data.mode,
          followUps: data.followUpSuggestions,
        },
      ]);
    } catch {
      if (sourceType === 'demo') {
        const demoReply = answerLocallyForDemo(documentType, question, pages);
        setTurns((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: demoReply.answer,
            citations: demoReply.citations,
            mode: 'demo',
            followUps: demoReply.followUpSuggestions,
          },
        ]);
      } else {
        setTurns((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: 'Could not reach the FinePrint server. Please check your connection.',
            notSpecified: true,
          },
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  const label =
    documentType === 'subscription'
      ? 'Subscription'
      : documentType === 'employment'
        ? 'Employment Offer'
        : 'Rental Agreement';

  return (
    <>
      {open && (
        <section
          className="fpc-panel"
          role="dialog"
          aria-label={`Ask questions about this ${label}`}
        >
          <div className="fpc-head">
            <div>
              <strong>Ask FinePrint</strong>
              <span>Cross-question this {label}</span>
            </div>
            <button
              type="button"
              className="fpc-close"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div ref={scrollRef} className="fpc-body">
            {!hasDocument && (
              <div className="fpc-empty">
                <strong>No document loaded yet.</strong>
                <p style={{ margin: '0.45rem 0 0' }}>
                  Upload a PDF, paste your {label.toLowerCase()} terms, or click{' '}
                  <strong>Try a sample</strong> — then ask me follow-up questions
                  grounded in its exact clauses.
                </p>
              </div>
            )}

            {hasDocument && turns.length === 0 && (
              <div className="fpc-empty">
                Ask any follow-up question. Answers are grounded strictly in the document clauses and show verbatim quotes.
                <div className="fpc-chips">
                  {SUGGESTIONS[documentType].map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="fpc-chip"
                      onClick={() => void ask(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`fpc-msg ${turn.role === 'user' ? 'fpc-msg-user' : 'fpc-msg-assistant'}`}
              >
                {turn.role === 'assistant' && turn.mode === 'demo' && (
                  <span className="fpc-msg-badge">Sample Q&amp;A</span>
                )}
                {turn.role === 'assistant' && turn.notSpecified && (
                  <span className="fpc-msg-badge fpc-msg-badge-warn">Not specified</span>
                )}
                <div>{turn.content}</div>
                {turn.citations?.map((c, idx) => (
                  <blockquote key={idx} className="fpc-quote">
                    “{c.quote}”
                    <cite>
                      {c.pageNumber ? `PDF page ${c.pageNumber}` : 'Source text'}
                      {c.section ? ` · ${c.section}` : ''}
                    </cite>
                  </blockquote>
                ))}
                {turn.followUps && turn.followUps.length > 0 && (
                  <div className="fpc-chips">
                    {turn.followUps.map((f) => (
                      <button
                        key={f}
                        type="button"
                        className="fpc-chip"
                        onClick={() => void ask(f)}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="fpc-msg fpc-msg-assistant">
                Checking the clauses…
              </div>
            )}
          </div>

          <form
            className="fpc-foot"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
          >
            <input
              type="text"
              className="fpc-input"
              placeholder={
                hasDocument
                  ? 'Ask a follow-up question…'
                  : 'Analyse a document first…'
              }
              value={input}
              disabled={!hasDocument}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Cross-question input"
            />
            <button
              type="submit"
              className="fpc-send"
              disabled={!hasDocument || !input.trim() || loading}
              aria-label="Send question"
            >
              <Send size={16} />
            </button>
          </form>
          <div className="fpc-note">
            Document stays in browser memory · Not legal or tax advice
          </div>
        </section>
      )}

      <button
        type="button"
        className="fpc-fab"
        aria-expanded={open}
        aria-label={open ? 'Close cross-question chat' : 'Open cross-question chat'}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={18} /> : <MessageSquare size={18} />}
        <span>{open ? 'Close' : 'Ask FinePrint'}</span>
      </button>
    </>
  );
}
