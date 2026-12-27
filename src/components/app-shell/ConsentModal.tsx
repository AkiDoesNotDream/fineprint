import { useEffect, useState } from 'react';
import { FileText, ShieldCheck, X, AlertTriangle } from 'lucide-react';
import type { PendingDocumentReview } from '../../types/subscription';

interface ConsentModalProps {
  review: PendingDocumentReview;
  aiConfigured: boolean;
  healthChecked: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onLoadDemo: () => void;
}

export function ConsentModal({
  review,
  aiConfigured,
  healthChecked,
  onConfirm,
  onCancel,
  onLoadDemo,
}: ConsentModalProps) {
  const [consented, setConsented] = useState(false);

  useEffect(() => {
    setConsented(false);
  }, [review]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fps-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fp-consent-title"
    >
      <div className="fps-card">
        <div className="fps-header">
          <div>
            <div className="fps-eyebrow">Review &amp; AI Consent</div>
            <h2 id="fp-consent-title" className="fps-title">
              Review extracted text before sending to AI
            </h2>
          </div>
          <button
            type="button"
            className="fps-icon-btn"
            onClick={onCancel}
            aria-label="Close consent dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="fps-meta-strip">
          <span>
            <FileText size={14} aria-hidden="true" />{' '}
            {review.fileName ? review.fileName : 'Pasted subscription terms'}
          </span>
          {review.pageCount !== null && (
            <span>
              {review.pageCount} page{review.pageCount === 1 ? '' : 's'}
            </span>
          )}
          <span>{review.characterCount.toLocaleString()} characters</span>
        </div>

        {review.warnings.length > 0 && (
          <div className="fps-callout fps-callout-strong" role="note">
            <AlertTriangle size={16} aria-hidden="true" />
            <div>
              {review.warnings.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
            </div>
          </div>
        )}

        {healthChecked && !aiConfigured && (
          <div className="fps-callout" role="note">
            <AlertTriangle size={16} aria-hidden="true" />
            <div>
              <strong>Live AI is not configured on this server yet.</strong>{' '}
              Submitting will return a configuration notice. Set{' '}
              <code>GEMINI_API_KEY</code> and <code>GEMINI_MODEL</code> on the
              server for live analysis, or preview the complete engine in{' '}
              <button
                type="button"
                className="fps-inline-link"
                onClick={onLoadDemo}
              >
                Sample Demo Mode
              </button>
              .
            </div>
          </div>
        )}

        <div className="fps-review-box" aria-label="Extracted document preview">
          {review.pages.map((page, index) => (
            <div key={index} className="fps-review-page">
              {page.pageNumber !== null && (
                <div className="fps-review-page-label">
                  Page {page.pageNumber}
                </div>
              )}
              <pre className="fps-review-pre">
                {page.text || '(No extractable text on this page)'}
              </pre>
            </div>
          ))}
        </div>

        <div className="fps-privacy-note">
          <ShieldCheck size={16} aria-hidden="true" />
          <p>
            When you consent, this extracted text is transmitted over the server
            to the <strong>Google Gemini API</strong> to extract structured
            terms. FinePrint does <strong>not</strong> permanently store your
            document, does not log its contents, and verifies every returned
            quotation locally against this text. Cost projections are calculated
            deterministically—never by AI.
          </p>
        </div>

        <label className="fps-consent-check">
          <input
            type="checkbox"
            checked={consented}
            onChange={(e) => setConsented(e.target.checked)}
          />
          <span>
            I have reviewed the text above and consent to sending it to the
            configured AI provider for one-time analysis.
          </span>
        </label>

        <div className="fps-actions">
          <button
            type="button"
            className="fps-btn fps-btn-secondary"
            onClick={onCancel}
          >
            Cancel (Send Nothing)
          </button>
          <button
            type="button"
            className="fps-btn fps-btn-primary"
            disabled={!consented}
            onClick={onConfirm}
          >
            Consent &amp; Analyse Terms
          </button>
        </div>
      </div>
    </div>
  );
}
