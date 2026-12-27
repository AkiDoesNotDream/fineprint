import { useEffect } from 'react';
import { Download, FileCode2, FileText, Printer, X } from 'lucide-react';
import {
  downloadHtmlReport,
  downloadJsonReport,
  downloadMarkdownReport,
} from '../../lib/reportExporter';
import type { SubscriptionAnalysis } from '../../types/subscription';

interface ExportModalProps {
  analysis: SubscriptionAnalysis;
  onClose: () => void;
}

export function ExportModal({ analysis, onClose }: ExportModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handlePrint = () => {
    onClose();
    setTimeout(() => {
      window.print();
    }, 100);
  };

  return (
    <div
      className="fps-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fp-export-title"
    >
      <div className="fps-card fps-card-compact">
        <div className="fps-header">
          <div>
            <div className="fps-eyebrow">Export Report</div>
            <h2 id="fp-export-title" className="fps-title">
              Save or print your FinePrint brief
            </h2>
          </div>
          <button
            type="button"
            className="fps-icon-btn"
            onClick={onClose}
            aria-label="Close export dialog"
          >
            <X size={18} />
          </button>
        </div>

        <p className="fps-desc">
          Choose a format for{' '}
          <strong>
            {[analysis.providerName, analysis.planName]
              .filter(Boolean)
              .join(' — ') || 'this subscription analysis'}
          </strong>
          .{' '}
          {analysis.analysisSource === 'demo' &&
            'All exports clearly label this report as Sample Analysis (Demo Mode).'}
        </p>

        <div className="fps-export-list">
          <button
            type="button"
            className="fps-export-option"
            onClick={handlePrint}
          >
            <Printer size={18} aria-hidden="true" />
            <div>
              <strong>Print / Save as PDF</strong>
              <span>Opens your browser print dialog with clean print rules.</span>
            </div>
          </button>

          <button
            type="button"
            className="fps-export-option"
            onClick={() => {
              downloadHtmlReport(analysis);
              onClose();
            }}
          >
            <Download size={18} aria-hidden="true" />
            <div>
              <strong>Download Printable HTML Report</strong>
              <span>Self-contained formatted brief in FinePrint’s palette.</span>
            </div>
          </button>

          <button
            type="button"
            className="fps-export-option"
            onClick={() => {
              downloadMarkdownReport(analysis);
              onClose();
            }}
          >
            <FileText size={18} aria-hidden="true" />
            <div>
              <strong>Download Markdown Summary (.md)</strong>
              <span>Portable notes including your cancellation checklist.</span>
            </div>
          </button>

          <button
            type="button"
            className="fps-export-option"
            onClick={() => {
              downloadJsonReport(analysis);
              onClose();
            }}
          >
            <FileCode2 size={18} aria-hidden="true" />
            <div>
              <strong>Download Structured JSON (.json)</strong>
              <span>Complete verified findings and minor-unit projections.</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
