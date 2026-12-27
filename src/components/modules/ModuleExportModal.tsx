import { useEffect } from 'react';
import { Download, FileCode2, FileText, Printer, X } from 'lucide-react';
import {
  downloadEmploymentHtml,
  downloadEmploymentJson,
  downloadEmploymentMarkdown,
  downloadRentalHtml,
  downloadRentalJson,
  downloadRentalMarkdown,
} from '@/lib/multiReportExporter';
import type { EmploymentAnalysis } from '@/types/employment';
import type { RentalAnalysis } from '@/types/rental';

interface ModuleExportModalProps {
  analysis: EmploymentAnalysis | RentalAnalysis;
  onClose: () => void;
}

export function ModuleExportModal({ analysis, onClose }: ModuleExportModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const title =
    analysis.documentType === 'employment'
      ? [analysis.companyName, analysis.roleTitle].filter(Boolean).join(' — ') ||
        'Employment Offer Analysis'
      : analysis.propertyLabel || 'Rental Agreement Analysis';

  const handlePrint = () => {
    onClose();
    setTimeout(() => window.print(), 100);
  };

  return (
    <div
      className="fps-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fpm-export-title"
    >
      <div className="fps-card fps-card-compact">
        <div className="fps-header">
          <div>
            <div className="fps-eyebrow">
              {analysis.documentType === 'employment'
                ? 'Employment Offer Report'
                : 'Rental Agreement Report'}
            </div>
            <h2 id="fpm-export-title" className="fps-title">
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
          Export <strong>{title}</strong>.{' '}
          {analysis.analysisSource === 'demo' &&
            'All exports clearly label this report as Sample Analysis (Demo Mode).'}
        </p>

        <div className="fps-export-list">
          <button type="button" className="fps-export-option" onClick={handlePrint}>
            <Printer size={18} aria-hidden="true" />
            <div>
              <strong>Print / Save as PDF</strong>
              <span>Opens your browser print dialog with clean print formatting.</span>
            </div>
          </button>

          <button
            type="button"
            className="fps-export-option"
            onClick={() => {
              if (analysis.documentType === 'employment') {
                downloadEmploymentHtml(analysis);
              } else {
                downloadRentalHtml(analysis);
              }
              onClose();
            }}
          >
            <Download size={18} aria-hidden="true" />
            <div>
              <strong>Download Printable HTML Report</strong>
              <span>Self-contained formatted brief with clauses, evidence &amp; Qs.</span>
            </div>
          </button>

          <button
            type="button"
            className="fps-export-option"
            onClick={() => {
              if (analysis.documentType === 'employment') {
                downloadEmploymentMarkdown(analysis);
              } else {
                downloadRentalMarkdown(analysis);
              }
              onClose();
            }}
          >
            <FileText size={18} aria-hidden="true" />
            <div>
              <strong>Download Markdown Summary (.md)</strong>
              <span>Portable notes with key financial terms and questions.</span>
            </div>
          </button>

          <button
            type="button"
            className="fps-export-option"
            onClick={() => {
              if (analysis.documentType === 'employment') {
                downloadEmploymentJson(analysis);
              } else {
                downloadRentalJson(analysis);
              }
              onClose();
            }}
          >
            <FileCode2 size={18} aria-hidden="true" />
            <div>
              <strong>Download Structured JSON (.json)</strong>
              <span>Complete verified findings and minor-unit calculations.</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
