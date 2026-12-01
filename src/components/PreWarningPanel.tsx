import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CloudRain,
  Gauge,
  RefreshCw,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import {
  DisasterScenario,
  PrecursorForecast,
  PrecursorTelemetry,
} from '../types/disaster';

interface PreWarningPanelProps {
  scenario: DisasterScenario;
  telemetry: PrecursorTelemetry;
  forecast: PrecursorForecast;
  onUpdateTelemetry: (next: PrecursorTelemetry) => void;
  onRunPrecursorAnalysis: () => Promise<void>;
  isAnalyzing: boolean;
  errorMsg: string | null;
}

export const PreWarningPanel: React.FC<PreWarningPanelProps> = ({
  scenario,
  telemetry,
  forecast,
  onUpdateTelemetry,
  onRunPrecursorAnalysis,
  isAnalyzing,
  errorMsg,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const history = telemetry.history;
  const chartW = 720;
  const chartH = 220;
  const padL = 44;
  const padR = 44;
  const padT = 20;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxFreq = Math.max(25, ...history.map((h) => h.seismicHz * 1.15));
  const pointsFreq = history
    .map((h, i) => {
      const x = padL + (i / Math.max(1, history.length - 1)) * plotW;
      const y = padT + plotH - (h.seismicHz / maxFreq) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  const pointsRisk = history
    .map((h, i) => {
      const x = padL + (i / Math.max(1, history.length - 1)) * plotW;
      const y = padT + plotH - (h.riskScore / 100) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  const alertTone =
    forecast.alertLevel === 'Critical'
      ? 'text-rose-400'
      : forecast.alertLevel === 'Warning'
      ? 'text-amber-400'
      : 'text-cyan-400';

  const handleSlider = (key: keyof PrecursorTelemetry, val: number) => {
    const nextHistory = telemetry.history.map((item, idx) => {
      if (idx !== telemetry.history.length - 1) return item;
      const updatedSeismic = key === 'seismicFreqHz' ? val : telemetry.seismicFreqHz;
      const updatedWater = key === 'riverGaugeM' ? val : telemetry.riverGaugeM;
      const updatedPressure = key === 'barometricHpa' ? val : telemetry.barometricHpa;
      const computedRisk = Math.min(
        99,
        Math.round(
          (key === 'soilSaturationPct' ? val : telemetry.soilSaturationPct) * 0.35 +
            Math.min(40, updatedSeismic * 1.8) +
            Math.max(0, 1013 - updatedPressure) * 0.55
        )
      );
      return {
        ...item,
        seismicHz: updatedSeismic,
        waterLevelM: updatedWater,
        pressureHpa: updatedPressure,
        riskScore: computedRisk,
      };
    });

    onUpdateTelemetry({
      ...telemetry,
      [key]: val,
      history: nextHistory,
    });
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#1E2738] bg-[#111622] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#1E2738]">
        <div className="p-4">
          <div className="text-xs text-slate-400">Predicted Pre-Impact Hazard</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-100 leading-snug">
            {forecast.predictedHazard}
          </div>
          <div className={`mt-2 text-xs font-mono ${alertTone}`}>
            {forecast.alertLevel === 'Critical' ? '✖ Critical Precursor' : forecast.alertLevel === 'Warning' ? '▲ Elevated Warning' : '● Active Watch'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Pre-Occurrence Probability</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold text-slate-100 tabular-nums">
              {forecast.probabilityPct}
            </span>
            <span className="text-xs font-mono text-slate-400 ml-1.5">%</span>
          </div>
          <div className="mt-2 text-xs text-slate-400 font-mono">
            Model Confidence · {forecast.confidencePct}%
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Estimated Lead Time</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold text-amber-400 tabular-nums">
              T-{forecast.estimatedLeadTimeHours.toFixed(1)}
            </span>
            <span className="text-xs font-mono text-slate-400 ml-1.5">HRS</span>
          </div>
          <div className="mt-2 text-xs text-slate-400 font-mono">
            SAR Drift · {telemetry.sarDeformationMmDay.toFixed(1)} mm/day
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Primary Frequency & Barometric</div>
          <div className="mt-1.5 flex items-baseline gap-3">
            <span className="text-2xl font-mono font-semibold text-cyan-400 tabular-nums">
              {telemetry.seismicFreqHz.toFixed(1)}
              <span className="text-xs text-slate-400 ml-1">Hz</span>
            </span>
            <span className="text-sm font-mono text-slate-300 tabular-nums">
              {telemetry.barometricHpa.toFixed(1)} hPa
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400 font-mono">
            Tendency · {telemetry.pressureDropHpaHr.toFixed(1)} hPa/hr
          </div>
        </div>
      </div>

      {/* Main Split: Left Parameter Simulator / Right Frequency Forecast Chart & AI Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Control Column */}
        <div className="lg:col-span-4 border border-[#1E2738] bg-[#111622] rounded-lg p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[#1E2738] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Pre-Disaster Telemetry Inputs
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {scenario.region}
              </p>
            </div>
            <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Waves className="w-3.5 h-3.5 text-cyan-400" />
                  Seismic / Bedload Frequency
                </span>
                <span className="font-mono text-cyan-400 tabular-nums">
                  {telemetry.seismicFreqHz.toFixed(1)} Hz
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={25}
                step={0.1}
                value={telemetry.seismicFreqHz}
                onChange={(e) => handleSlider('seismicFreqHz', parseFloat(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-amber-400" />
                  Barometric Pressure
                </span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {telemetry.barometricHpa.toFixed(1)} hPa
                </span>
              </div>
              <input
                type="range"
                min={920}
                max={1025}
                step={0.5}
                value={telemetry.barometricHpa}
                onChange={(e) => handleSlider('barometricHpa', parseFloat(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <CloudRain className="w-3.5 h-3.5 text-cyan-400" />
                  Rainfall Intensity
                </span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {telemetry.rainfallMmHr.toFixed(0)} mm/hr
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={2}
                value={telemetry.rainfallMmHr}
                onChange={(e) => handleSlider('rainfallMmHr', parseFloat(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">Soil Moisture Saturation</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {telemetry.soilSaturationPct.toFixed(0)} %
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                value={telemetry.soilSaturationPct}
                onChange={(e) => handleSlider('soilSaturationPct', parseFloat(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">
                  River / Surge Gauge (Crest {telemetry.crestThresholdM} m)
                </span>
                <span className="font-mono text-amber-400 tabular-nums">
                  {telemetry.riverGaugeM.toFixed(2)} m
                </span>
              </div>
              <input
                type="range"
                min={1.0}
                max={12.0}
                step={0.1}
                value={telemetry.riverGaugeM}
                onChange={(e) => handleSlider('riverGaugeM', parseFloat(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">SAR Ground Deformation Rate</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {telemetry.sarDeformationMmDay.toFixed(1)} mm/day
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={30}
                step={0.5}
                value={telemetry.sarDeformationMmDay}
                onChange={(e) => handleSlider('sarDeformationMmDay', parseFloat(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>
          </div>

          <button
            onClick={onRunPrecursorAnalysis}
            disabled={isAnalyzing}
            className="w-full py-2.5 px-4 rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
            {isAnalyzing ? 'Evaluating Precursors...' : 'Predict Pre-Disaster Risk'}
          </button>

          {errorMsg && (
            <div className="p-3 rounded border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Right Forecast Chart & Signal Matrix */}
        <div className="lg:col-span-8 space-y-6">
          <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Pre-Impact Frequency & Risk Progression Curve
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Acoustic/seismic frequency resonance (Hz) vs. composite pre-disaster risk (%)
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono">
                <span className="flex items-center gap-1.5 text-cyan-400">
                  <span className="w-3 h-0.5 bg-cyan-400 inline-block" /> Frequency (Hz)
                </span>
                <span className="flex items-center gap-1.5 text-amber-400">
                  <span className="w-3 h-0.5 bg-amber-400 inline-block border-t border-dashed border-amber-400" /> Risk (%)
                </span>
              </div>
            </div>

            <div className="relative w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-56 select-none"
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Horizontal gridlines */}
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = padT + plotH - (pct / 100) * plotH;
                  return (
                    <g key={pct}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={chartW - padR}
                        y2={y}
                        stroke="#1E2738"
                        strokeWidth={1}
                      />
                      <text
                        x={chartW - padR + 6}
                        y={y + 4}
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}

                {/* Area under Frequency Curve */}
                <polygon
                  points={`${padL},${padT + plotH} ${pointsFreq} ${padL + plotW},${padT + plotH}`}
                  fill="rgba(6, 182, 212, 0.12)"
                />

                {/* Frequency Line */}
                <polyline
                  fill="none"
                  stroke="#06B6D4"
                  strokeWidth={2}
                  points={pointsFreq}
                />

                {/* Risk Line (Dashed) */}
                <polyline
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  points={pointsRisk}
                />

                {/* Data Points & Crosshair Targets */}
                {history.map((h, i) => {
                  const x = padL + (i / Math.max(1, history.length - 1)) * plotW;
                  const yFreq = padT + plotH - (h.seismicHz / maxFreq) * plotH;
                  const yRisk = padT + plotH - (h.riskScore / 100) * plotH;
                  const isHovered = hoveredIdx === i;

                  return (
                    <g key={h.timeLabel}>
                      {isHovered && (
                        <line
                          x1={x}
                          y1={padT}
                          x2={x}
                          y2={padT + plotH}
                          stroke="#475569"
                          strokeWidth={1}
                        />
                      )}
                      <circle
                        cx={x}
                        cy={yFreq}
                        r={isHovered ? 5 : 3.5}
                        fill="#06B6D4"
                      />
                      <circle
                        cx={x}
                        cy={yRisk}
                        r={isHovered ? 5 : 3.5}
                        fill="#F59E0B"
                      />
                      <text
                        x={x}
                        y={chartH - 10}
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {h.timeLabel}
                      </text>
                      <rect
                        x={x - plotW / (history.length * 2)}
                        y={padT}
                        width={plotW / history.length}
                        height={plotH}
                        fill="transparent"
                        className="cursor-crosshair"
                        onMouseEnter={() => setHoveredIdx(i)}
                      />
                    </g>
                  );
                })}
              </svg>

              {hoveredIdx !== null && history[hoveredIdx] && (
                <div className="mt-2 flex flex-wrap items-center gap-4 px-3 py-2 bg-[#0B0E14] border border-[#1E2738] rounded text-xs font-mono text-slate-300">
                  <span className="text-slate-400">Window: {history[hoveredIdx].timeLabel}</span>
                  <span className="text-cyan-400">Freq: {history[hoveredIdx].seismicHz.toFixed(1)} Hz</span>
                  <span className="text-amber-400">Risk: {history[hoveredIdx].riskScore}%</span>
                  <span>Pressure: {history[hoveredIdx].pressureHpa} hPa</span>
                  <span>Gauge: {history[hoveredIdx].waterLevelM.toFixed(1)} m</span>
                </div>
              )}
            </div>
          </div>

          {/* Precursor Threshold Matrix & Recommended Pre-Emptive Actions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-100 mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Sensor Precursor Thresholds
              </h3>
              <div className="divide-y divide-[#1E2738]">
                {forecast.precursorSignals.map((sig, idx) => (
                  <div
                    key={idx}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="text-slate-200 font-medium">{sig.sensor}</div>
                      <div className="text-slate-500 font-mono">
                        Threshold: {sig.threshold}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-slate-100 font-semibold tabular-nums">
                        {sig.reading}
                      </div>
                      <div
                        className={
                          sig.status === 'Critical'
                            ? 'text-rose-400'
                            : sig.status === 'Elevated'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }
                      >
                        {sig.status === 'Critical'
                          ? '✖ Critical'
                          : sig.status === 'Elevated'
                          ? '▲ Elevated'
                          : '● Nominal'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-cyan-400" />
                Pre-Impact Forecast & Actions
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {forecast.summary}
              </p>
              <div className="border-t border-[#1E2738] pt-3">
                <div className="text-xs font-medium text-slate-400 mb-2">
                  Exposed Infrastructure Before Impact
                </div>
                <ul className="space-y-1 text-xs text-slate-200">
                  {forecast.vulnerableAssets.map((asset, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-amber-400 font-mono">{i + 1}.</span>
                      <span>{asset}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="border-t border-[#1E2738] pt-3">
                <div className="text-xs font-medium text-slate-400 mb-2">
                  Pre-Emptive Mitigation Sequence
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  {forecast.preEmptiveActions.map((act, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-cyan-400 font-mono">→</span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
