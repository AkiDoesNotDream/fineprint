import { useMemo, useState } from 'react';
import {
  buildCancellationPresets,
  simulateCancellation,
} from '@/lib/cancellationSimulator';
import { formatMinorCurrency } from '@/lib/formatters';
import type { SubscriptionAnalysis } from '@/types/subscription';

interface CancellationSimulatorProps {
  analysis: SubscriptionAnalysis;
}

export function CancellationSimulator({ analysis }: CancellationSimulatorProps) {
  const presets = useMemo(() => buildCancellationPresets(analysis), [analysis]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    presets[0]?.id ?? 'custom'
  );
  const [cancelDay, setCancelDay] = useState<number>(presets[0]?.cancelDay ?? 5);
  const [hoursBefore, setHoursBefore] = useState<number | null>(
    presets[0]?.hoursBeforeNextBill ?? null
  );

  const result = useMemo(
    () =>
      simulateCancellation(analysis, {
        cancelDay,
        hoursBeforeNextBill: hoursBefore,
      }),
    [analysis, cancelDay, hoursBefore]
  );

  const selectPreset = (presetId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setCancelDay(preset.cancelDay);
    setHoursBefore(preset.hoursBeforeNextBill);
  };

  const handleDayChange = (raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      setSelectedPresetId('custom');
      setCancelDay(Math.min(365, parsed));
      setHoursBefore(null);
    }
  };

  const fmt = (amountMinor: number | null) =>
    amountMinor !== null && result.currency
      ? formatMinorCurrency(amountMinor, result.currency, { trimZeroFraction: true })
      : 'Not specified';

  return (
    <div className="fps-sim" aria-label="Cancellation scenario simulator">
      <div className="fps-sim-head">
        <h3>Cancellation scenario simulator</h3>
        <span className="fps-sim-basis">
          {result.basis === 'calculated' ? 'Calculated from terms' : 'Uncertain / missing terms'}
        </span>
      </div>
      <p className="fp-muted">
        Explore what happens if you cancel on a specific day from activation (Day 1 = signup).
      </p>

      <div className="fps-sim-presets" role="group" aria-label="Quick cancellation scenarios">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={selectedPresetId === preset.id ? 'is-active' : ''}
            onClick={() => selectPreset(preset.id)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="fps-sim-controls">
        <label htmlFor="fps-sim-day">
          <span>Cancel on day from activation</span>
          <strong>Day {cancelDay}</strong>
        </label>
        <div className="fps-sim-input-row">
          <input
            id="fps-sim-day"
            type="range"
            min={1}
            max={180}
            value={Math.min(180, cancelDay)}
            onChange={(e) => handleDayChange(e.target.value)}
          />
          <input
            type="number"
            min={1}
            max={365}
            aria-label="Cancellation day number"
            value={cancelDay}
            onChange={(e) => handleDayChange(e.target.value)}
          />
        </div>
      </div>

      <div className={`fps-sim-result fps-sim-${result.verdict}`} role="status">
        <strong>{result.verdictTitle}</strong>
        <p>{result.explanation}</p>
        <dl className="fp-facts">
          <div>
            <dt>Paid through Day {cancelDay}</dt>
            <dd>{fmt(result.paidAlreadyMinor)}</dd>
          </div>
          <div>
            <dt>Next scheduled charge</dt>
            <dd>
              {result.nextBillingDay !== null
                ? `${fmt(result.nextChargeMinor)} (Day ${result.nextBillingDay})`
                : 'Not specified'}
            </dd>
          </div>
          <div>
            <dt>Avoidable future charges (12-period)</dt>
            <dd>
              {result.avoidableFutureMinor !== null
                ? fmt(result.avoidableFutureMinor)
                : result.earlyExitFeeMinor !== null
                  ? 'Early-exit fee applies'
                  : 'Cannot calculate'}
            </dd>
          </div>
          <div>
            <dt>Notice requirement</dt>
            <dd>{result.noticeSummary}</dd>
          </div>
          <div>
            <dt>Access after cancellation</dt>
            <dd>{result.accessContinuesSummary}</dd>
          </div>
          <div>
            <dt>Refund outcome</dt>
            <dd>{result.refundSummary}</dd>
          </div>
        </dl>

        {result.uncertainties.length > 0 && (
          <div className="fps-sim-uncertainties">
            <strong>Uncertainties</strong>
            <ul className="fp-list">
              {result.uncertainties.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
