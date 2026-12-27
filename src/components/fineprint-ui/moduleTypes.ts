import type { AnalyzerStage } from '@/types/subscription';

/* Presentation-only props. Every value arrives already calculated and formatted;
   the UI does no arithmetic and assumes no backend field names. */
export interface Row { label: string; value: string }
export interface Finding { title: string; severity: string; explanation: string; quote?: string; page?: number; confidence?: string }
export interface Comparison { names: [string, string]; rows: { label: string; values: [string, string] }[] }
export interface Field { id: string; label: string; type: 'number' | 'date' | 'select'; value: string; options?: string[] }

export interface ModuleProps {
  stage: AnalyzerStage;
  error: string | null;
  /** Keys are the section ids listed in EmploymentUI / RentalUI. */
  sections: Record<string, Row[]>;
  findings: Record<string, Finding[]>;
  fields: Field[];
  results: Row[];
  comparison: Comparison | null;
  onFieldChange: (id: string, value: string) => void;
  onAnalyzeFile: (file: File) => void;
  onCompareFile: (file: File) => void;
  onPasteRequest?: () => void;
  onLoadDemo?: () => void;
  onReset: () => void;
  onExport: () => void;
}
