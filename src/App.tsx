import React, { useCallback, useMemo, useState } from 'react';
import { DISASTER_SCENARIOS } from './data/scenarios';
import {
  AgentFinding,
  CameraIntrinsics,
  DetectedObject,
  PrecursorForecast,
  PrecursorTelemetry,
  PointedTarget,
  ResponseRecommendation,
  UavPose,
  VisualModificationOverlay,
} from './types/disaster';
import { computeAccuracyMetrics } from './utils/georef';
import { LiveToolAction, useLiveSession } from './hooks/useLiveSession';
import { PreWarningPanel } from './components/PreWarningPanel';
import { PointAndEditWorkspace } from './components/PointAndEditWorkspace';
import { GeorefMapView } from './components/GeorefMapView';
import { AgenticResponseView } from './components/AgenticResponseView';
import { ExportsAccuracyView } from './components/ExportsAccuracyView';

type TabKey = 'pre-warning' | 'vision-edit' | 'georef-map' | 'agentic-plan' | 'exports';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('vision-edit');
  const [scenarioId, setScenarioId] = useState<string>(DISASTER_SCENARIOS[0].id);

  const baseScenario = useMemo(
    () =>
      DISASTER_SCENARIOS.find((s) => s.id === scenarioId) ??
      DISASTER_SCENARIOS[0],
    [scenarioId]
  );

  // Per-scenario editable state keyed cleanly via reset on scenario switch
  const [telemetry, setTelemetry] = useState<PrecursorTelemetry>(
    baseScenario.telemetry
  );
  const [forecast, setForecast] = useState<PrecursorForecast>(
    baseScenario.defaultForecast
  );
  const [pose, setPose] = useState<UavPose>(baseScenario.pose);
  const [intrinsics, setIntrinsics] = useState<CameraIntrinsics>(
    baseScenario.intrinsics
  );
  const [detections, setDetections] = useState<DetectedObject[]>(
    baseScenario.detections
  );
  const [agents, setAgents] = useState<AgentFinding[]>(
    baseScenario.defaultAgents
  );
  const [recommendations, setRecommendations] = useState<
    ResponseRecommendation[]
  >(baseScenario.defaultRecommendations);

  const [pointedTarget, setPointedTarget] = useState<PointedTarget | null>(null);
  const [overlays, setOverlays] = useState<VisualModificationOverlay[]>([]);
  const [editedImageUrl, setEditedImageUrl] = useState<string | null>(null);

  const [isAnalyzingPrecursor, setIsAnalyzingPrecursor] = useState(false);
  const [precursorError, setPrecursorError] = useState<string | null>(null);
  const [isRunningAgents, setIsRunningAgents] = useState(false);
  const [agentsError, setAgentsError] = useState<string | null>(null);

  const [pendingLiveToolAction, setPendingLiveToolAction] =
    useState<LiveToolAction | null>(null);

  const handleToolAction = useCallback((action: LiveToolAction) => {
    setPendingLiveToolAction(action);
  }, []);

  const liveSession = useLiveSession({ onToolAction: handleToolAction });

  const handleSelectScenario = (nextId: string) => {
    const next =
      DISASTER_SCENARIOS.find((s) => s.id === nextId) ?? DISASTER_SCENARIOS[0];
    setScenarioId(next.id);
    setTelemetry(next.telemetry);
    setForecast(next.defaultForecast);
    setPose(next.pose);
    setIntrinsics(next.intrinsics);
    setDetections(next.detections);
    setAgents(next.defaultAgents);
    setRecommendations(next.defaultRecommendations);
    setPointedTarget(null);
    setOverlays([]);
    setEditedImageUrl(null);
    setPrecursorError(null);
    setAgentsError(null);
  };

  const accuracy = useMemo(
    () => computeAccuracyMetrics(detections),
    [detections]
  );

  const handleRunPrecursorAnalysis = async () => {
    setIsAnalyzingPrecursor(true);
    setPrecursorError(null);
    try {
      const res = await fetch('/api/analyze-precursor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenarioName: baseScenario.name,
          region: baseScenario.region,
          hazardType: baseScenario.hazardType,
          telemetry,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Precursor analysis failed.');
      }
      setForecast(data);
    } catch (err) {
      setPrecursorError(
        err instanceof Error ? err.message : 'Precursor forecast error.'
      );
    } finally {
      setIsAnalyzingPrecursor(false);
    }
  };

  const handleRunAgenticPipeline = async () => {
    setIsRunningAgents(true);
    setAgentsError(null);
    try {
      const res = await fetch('/api/run-agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenarioName: baseScenario.name,
          hazardType: baseScenario.hazardType,
          telemetry,
          detections,
          facilities: baseScenario.facilities,
          roads: baseScenario.roads,
          mpeMeters: accuracy.meanPositionalErrorM,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Agentic coordination failed.');
      }
      if (Array.isArray(data.agents)) setAgents(data.agents);
      if (Array.isArray(data.recommendations)) {
        setRecommendations(data.recommendations);
      }
    } catch (err) {
      setAgentsError(
        err instanceof Error ? err.message : 'Agentic pipeline error.'
      );
    } finally {
      setIsRunningAgents(false);
    }
  };

  const handleGlobalScan = async () => {
    setActiveTab('agentic-plan');
    await Promise.all([
      handleRunPrecursorAnalysis(),
      handleRunAgenticPipeline(),
    ]);
  };

  const navItems: Array<{ id: TabKey; label: string }> = [
    { id: 'pre-warning', label: 'Pre-Warning' },
    { id: 'vision-edit', label: 'Vision & Edit' },
    { id: 'georef-map', label: 'Georef Map' },
    { id: 'agentic-plan', label: 'Agentic Plan' },
    { id: 'exports', label: 'Exports' },
  ];

  return (
    <div className="min-h-screen bg-[#0A0D14] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-[#1E2738] bg-[#0B0E14] px-6 py-3.5 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('vision-edit');
          }}
          className="text-lg font-display font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          VayuSAR
        </a>

        {/* Zone 2: 5 concise single-line navigation links */}
        <nav className="flex items-center gap-6 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  active
                    ? 'text-cyan-400 border-cyan-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className="shrink-0">
          <button
            onClick={handleGlobalScan}
            disabled={isRunningAgents}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {isRunningAgents ? 'Running Scan...' : 'Run Agentic Scan'}
          </button>
        </div>
      </header>

      {/* Workspace Context Toolbar (Scenario Selector + Pre-Disaster Alert Banner) */}
      <div className="border-b border-[#1E2738] bg-[#0E131D] px-6 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#0A0D14] border border-[#1E2738] rounded-md">
              {DISASTER_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  onClick={() => handleSelectScenario(sc.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    sc.id === baseScenario.id
                      ? 'bg-[#1A2333] text-slate-100 border border-[#2A374E]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sc.hazardType}: {sc.name.split(' ')[0]}
                </button>
              ))}
            </div>

            <div className="hidden xl:flex items-center gap-2 text-xs text-slate-400 font-mono">
              <span>{baseScenario.region}</span>
              <span aria-hidden="true">·</span>
              <span>MPE {accuracy.meanPositionalErrorM.toFixed(2)} m</span>
            </div>
          </div>

          {/* Pre-Disaster Early Indicator Summary */}
          <button
            onClick={() => setActiveTab('pre-warning')}
            className="text-left flex flex-wrap items-center gap-3 px-3 py-1.5 rounded border border-[#1E2738] bg-[#0A0D14] hover:border-amber-500/40 transition-colors text-xs font-mono"
          >
            <span
              className={
                forecast.alertLevel === 'Critical'
                  ? 'text-rose-400 font-semibold'
                  : 'text-amber-400 font-semibold'
              }
            >
              {forecast.alertLevel === 'Critical' ? '✖ Pre-Alert:' : '▲ Pre-Alert:'}{' '}
              {forecast.probabilityPct}% {baseScenario.hazardType}
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300 tabular-nums">
              {telemetry.seismicFreqHz.toFixed(1)} Hz
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300 tabular-nums">
              {telemetry.barometricHpa.toFixed(0)} hPa
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-cyan-400">
              Lead T-{forecast.estimatedLeadTimeHours.toFixed(1)}h
            </span>
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <main className="flex-1 px-6 py-6">
        <div className="max-w-[1440px] mx-auto">
          {activeTab === 'pre-warning' && (
            <PreWarningPanel
              scenario={baseScenario}
              telemetry={telemetry}
              forecast={forecast}
              onUpdateTelemetry={setTelemetry}
              onRunPrecursorAnalysis={handleRunPrecursorAnalysis}
              isAnalyzing={isAnalyzingPrecursor}
              errorMsg={precursorError}
            />
          )}

          {activeTab === 'vision-edit' && (
            <PointAndEditWorkspace
              scenario={baseScenario}
              pose={pose}
              intrinsics={intrinsics}
              detections={detections}
              onDetectionsUpdated={setDetections}
              pointedTarget={pointedTarget}
              onPointSelect={setPointedTarget}
              overlays={overlays}
              onAddOverlay={(ov) => setOverlays((prev) => [ov, ...prev])}
              onClearOverlays={() => setOverlays([])}
              editedImageUrl={editedImageUrl}
              onEditedImageUrl={setEditedImageUrl}
              liveStatus={liveSession.status}
              liveInteractionState={liveSession.interactionState}
              inputTranscript={liveSession.inputTranscript}
              outputTranscript={liveSession.outputTranscript}
              liveError={liveSession.errorMessage}
              onConnectLive={liveSession.connect}
              onDisconnectLive={liveSession.disconnect}
              onSendPointerContext={liveSession.sendPointerContext}
              onSendVisualFrame={liveSession.sendVisualFrame}
              pendingLiveToolAction={pendingLiveToolAction}
              onConsumeLiveToolAction={() => setPendingLiveToolAction(null)}
            />
          )}

          {activeTab === 'georef-map' && (
            <GeorefMapView
              scenario={baseScenario}
              pose={pose}
              intrinsics={intrinsics}
              detections={detections}
              onUpdatePose={setPose}
              onUpdateIntrinsics={setIntrinsics}
            />
          )}

          {activeTab === 'agentic-plan' && (
            <AgenticResponseView
              agents={agents}
              recommendations={recommendations}
              onRunAgents={handleRunAgenticPipeline}
              isRunning={isRunningAgents}
              errorMsg={agentsError}
            />
          )}

          {activeTab === 'exports' && (
            <ExportsAccuracyView
              scenario={baseScenario}
              detections={detections}
            />
          )}
        </div>
      </main>
    </div>
  );
}
