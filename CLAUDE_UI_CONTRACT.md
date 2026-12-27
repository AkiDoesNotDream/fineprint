# FinePrint — Shared UI Contract for Claude Free

This repository reserves `src/components/fineprint-ui/` exclusively for Claude Free:

- `src/components/fineprint-ui/FinePrintUI.tsx` (named export `FinePrintUI` or default export)
- `src/components/fineprint-ui/fineprint-ui.css`
- Any additional helper components inside `src/components/fineprint-ui/`

No files were created inside `src/components/fineprint-ui/`.

## Auto-Integration

`src/App.tsx` discovers Claude's UI automatically via Vite's `import.meta.glob`:

- If `src/components/fineprint-ui/FinePrintUI.tsx` exists, it is mounted automatically (and `fineprint-ui.css` is imported).
- Until then, `src/components/app-shell/FallbackFinePrintUI.tsx` provides a complete working UI.
- `App.tsx` wraps whichever UI is active with two collision-free modals using the `.fps-*` class prefix (`ConsentModal` and `ExportModal`), ensuring pre-transmission text review/consent and printable/downloadable exports work automatically with Claude's UI.

## Strict Visual Palette

- Warm Cream: `#F4EAD2`
- Espresso Brown: `#3C1B07`
- Opacity variations of these two base colours only.

## Exact TypeScript Contract (`src/types/subscription.ts`)

```ts
export type AnalyzerStage =
  | 'idle'
  | 'extracting'
  | 'analyzing'
  | 'complete'
  | 'error';

export interface FinePrintUIProps {
  stage: AnalyzerStage;
  analysis: SubscriptionAnalysis | null;
  error: string | null;

  onAnalyzeText: (text: string) => void;
  onAnalyzeFile: (file: File) => void;
  onLoadDemo: () => void;
  onReset: () => void;
  onExport: () => void;
}
```

### Optional Enriched Fields on `SubscriptionAnalysis`

Claude's UI can rely solely on the core fields, or optionally render:
- `analysis.analysisSource` (`'live' | 'demo'`) — display a clear "Sample Analysis" label when `'demo'`
- `analysis.meta` (`sourceType`, `fileName`, `pageCount`, `characterCount`, `analyzedAt`, `disclaimer`)
- `analysis.cancellation` (structured method, notice period, deadline, stopsRenewalImmediately, accessContinuesAfterCancellation, currentPeriodRefundable, avoidableNextChargeMinor, interactive `checklist`)
- `analysis.minimumCommitment`, `analysis.priceChanges`, `analysis.ambiguities`, `analysis.questionsToAsk`
- `analysis.unverifiedFindings` (findings excluded from `analysis.findings` because verbatim quotes could not be matched)
- `analysis.verificationSummary` (total/verified/corrected/excluded counts)
- `analysis.projections[i].uncertainties` and `billingEvents`
- `Evidence.verified` and `Evidence.verificationNote`
