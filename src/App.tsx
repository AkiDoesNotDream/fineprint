import { useState } from 'react';
import { ConsentModal } from './components/app-shell/ConsentModal';
import { ExportModal } from './components/app-shell/ExportModal';
import './components/app-shell/shell-modals.css';
import FinePrintUI from './components/fineprint-ui/FinePrintUI';
import ModuleSwitcher, {
  type ModuleId,
} from './components/fineprint-ui/ModuleSwitcher';
import { EmploymentView } from './components/modules/EmploymentView';
import { RentalView } from './components/modules/RentalView';
import { CrossQuestionChat } from './components/modules/CrossQuestionChat';
import './components/modules/modules.css';
import { useSubscriptionAnalyzer } from './hooks/useSubscriptionAnalyzer';

export function App() {
  const [active, setActive] = useState<ModuleId>('subscription');
  const subscriptionAnalyzer = useSubscriptionAnalyzer();

  return (
    <ModuleSwitcher active={active} onChange={setActive}>
      {active === 'subscription' && (
        <>
          <FinePrintUI
            stage={subscriptionAnalyzer.stage}
            analysis={subscriptionAnalyzer.analysis}
            error={subscriptionAnalyzer.error}
            onAnalyzeText={subscriptionAnalyzer.onAnalyzeText}
            onAnalyzeFile={subscriptionAnalyzer.onAnalyzeFile}
            onLoadDemo={subscriptionAnalyzer.onLoadDemo}
            onReset={subscriptionAnalyzer.onReset}
            onExport={subscriptionAnalyzer.onExport}
          />

          {subscriptionAnalyzer.pendingReview && (
            <ConsentModal
              review={subscriptionAnalyzer.pendingReview}
              aiConfigured={
                subscriptionAnalyzer.healthStatus.aiConfigured &&
                subscriptionAnalyzer.healthStatus.modelConfigured
              }
              healthChecked={subscriptionAnalyzer.healthStatus.checked}
              onConfirm={() => {
                void subscriptionAnalyzer.confirmAndAnalyze();
              }}
              onCancel={subscriptionAnalyzer.cancelPendingReview}
              onLoadDemo={() => {
                subscriptionAnalyzer.cancelPendingReview();
                subscriptionAnalyzer.onLoadDemo();
              }}
            />
          )}

          {subscriptionAnalyzer.isExportOpen && subscriptionAnalyzer.analysis && (
            <ExportModal
              analysis={subscriptionAnalyzer.analysis}
              onClose={subscriptionAnalyzer.closeExport}
            />
          )}

          <CrossQuestionChat
            documentType="subscription"
            sourceType={subscriptionAnalyzer.activeSourceType}
            pages={subscriptionAnalyzer.activePages}
            analysisSummary={
              subscriptionAnalyzer.analysis
                ? [
                    subscriptionAnalyzer.analysis.providerName,
                    subscriptionAnalyzer.analysis.planName,
                    subscriptionAnalyzer.analysis.firstChargeSummary,
                    subscriptionAnalyzer.analysis.cancellationSummary,
                    subscriptionAnalyzer.analysis.refundSummary,
                  ]
                    .filter(Boolean)
                    .join(' | ')
                : undefined
            }
          />
        </>
      )}

      {active === 'employment' && <EmploymentView />}
      {active === 'rental' && <RentalView />}
    </ModuleSwitcher>
  );
}

export default App;
