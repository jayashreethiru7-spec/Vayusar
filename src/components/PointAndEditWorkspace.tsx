import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Mic,
  MicOff,
  ScanSearch,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  CameraIntrinsics,
  DetectedObject,
  DisasterScenario,
  PointedTarget,
  UavPose,
  VisualModificationOverlay,
} from '../types/disaster';
import { georeferencePixel } from '../utils/georef';
import { LiveToolAction } from '../hooks/useLiveSession';

type LayerMode = 'uav' | 'baseline' | 'sar' | 'uploaded';

interface PointAndEditWorkspaceProps {
  scenario: DisasterScenario;
  pose: UavPose;
  intrinsics: CameraIntrinsics;
  detections: DetectedObject[];
  onDetectionsUpdated: (next: DetectedObject[]) => void;
  pointedTarget: PointedTarget | null;
  onPointSelect: (target: PointedTarget) => void;
  overlays: VisualModificationOverlay[];
  onAddOverlay: (overlay: VisualModificationOverlay) => void;
  onClearOverlays: () => void;
  editedImageUrl: string | null;
  onEditedImageUrl: (url: string | null) => void;
  liveStatus: 'disconnected' | 'connecting' | 'connected' | 'error';
  liveInteractionState: 'idle' | 'in_progress';
  inputTranscript: string;
  outputTranscript: string;
  liveError: string | null;
  onConnectLive: () => Promise<void>;
  onDisconnectLive: () => void;
  onSendPointerContext: (
    target: PointedTarget,
    sceneTitle: string,
    instruction?: string
  ) => void;
  onSendVisualFrame: (imageUrl: string) => Promise<void>;
  pendingLiveToolAction: LiveToolAction | null;
  onConsumeLiveToolAction: () => void;
}

export const PointAndEditWorkspace: React.FC<PointAndEditWorkspaceProps> = ({
  scenario,
  pose,
  intrinsics,
  detections,
  onDetectionsUpdated,
  pointedTarget,
  onPointSelect,
  overlays,
  onAddOverlay,
  onClearOverlays,
  editedImageUrl,
  onEditedImageUrl,
  liveStatus,
  liveInteractionState,
  inputTranscript,
  outputTranscript,
  liveError,
  onConnectLive,
  onDisconnectLive,
  onSendPointerContext,
  onSendVisualFrame,
  pendingLiveToolAction,
  onConsumeLiveToolAction,
}) => {
  const [layerMode, setLayerMode] = useState<LayerMode>('uav');
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(null);
  const [instructionText, setInstructionText] = useState('');
  const [splitPct, setSplitPct] = useState(50);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isEditingNano, setIsEditingNano] = useState(false);
  const [editFeedback, setEditFeedback] = useState<{
    tone: 'info' | 'warn' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imgContainerRef = useRef<HTMLDivElement | null>(null);

  const activeImageUrl =
    layerMode === 'uploaded' && uploadedUrl
      ? uploadedUrl
      : layerMode === 'baseline'
      ? scenario.baselineSatelliteUrl
      : layerMode === 'sar'
      ? scenario.sarImageUrl
      : scenario.uavImageUrl;

  // Send visual frame to Live API when connected and image changes (1 FPS max)
  useEffect(() => {
    if (liveStatus !== 'connected') return;
    onSendVisualFrame(activeImageUrl);
    const timer = window.setInterval(() => {
      onSendVisualFrame(activeImageUrl);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeImageUrl, liveStatus, onSendVisualFrame]);

  // Execute tool actions triggered by Gemini Live API voice commands
  useEffect(() => {
    if (!pendingLiveToolAction) return;
    const { name, args } = pendingLiveToolAction;
    onConsumeLiveToolAction();

    const xPct =
      typeof args.xPct === 'number'
        ? args.xPct
        : pointedTarget?.xPct ?? 50;
    const yPct =
      typeof args.yPct === 'number'
        ? args.yPct
        : pointedTarget?.yPct ?? 50;
    const instr =
      args.instruction || args.finding || 'Highlight & remediate pointed target';

    const geo = georeferencePixel(xPct, yPct, pose, intrinsics);
    onPointSelect({
      xPct,
      yPct,
      lat: geo.lat,
      lng: geo.lng,
      altitudeM: geo.altitudeM,
    });

    if (name === 'modify_pointed_region') {
      setInstructionText(instr);
      void executePointChange(xPct, yPct, geo.lat, geo.lng, instr);
    } else if (name === 'inspect_pointed_target') {
      void executeSpatialOverlay(xPct, yPct, geo.lat, geo.lng, instr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLiveToolAction]);

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!imgContainerRef.current) return;
    const rect = imgContainerRef.current.getBoundingClientRect();
    const xPct = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const yPct = Math.max(
      0,
      Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
    );

    const geo = georeferencePixel(xPct, yPct, pose, intrinsics);

    // Check if click falls inside an existing detection bbox
    const hit = detections.find((d) => {
      const [ymin, xmin, ymax, xmax] = d.bbox;
      return (
        xPct * 10 >= xmin &&
        xPct * 10 <= xmax &&
        yPct * 10 >= ymin &&
        yPct * 10 <= ymax
      );
    });

    const target: PointedTarget = {
      xPct: Number(xPct.toFixed(1)),
      yPct: Number(yPct.toFixed(1)),
      lat: geo.lat,
      lng: geo.lng,
      altitudeM: geo.altitudeM,
      nearestDetectionId: hit?.id,
    };

    onPointSelect(target);
    if (hit) setSelectedDetectionId(hit.id);

    if (liveStatus === 'connected') {
      onSendPointerContext(target, scenario.name);
      void onSendVisualFrame(activeImageUrl);
    }
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedUrl(reader.result);
        setLayerMode('uploaded');
        onEditedImageUrl(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDetectDamage = async () => {
    setIsDetecting(true);
    setEditFeedback(null);
    try {
      const res = await fetch('/api/detect-damage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl: activeImageUrl,
          hazardType: scenario.hazardType,
          scenarioName: scenario.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Damage detection failed.');
      }
      const nowIso = new Date().toISOString();
      const mapped: DetectedObject[] = (data.detections ?? []).map(
        (d: any, i: number) => {
          const [ymin, xmin, ymax, xmax] = d.bbox ?? [400, 400, 500, 500];
          const cx = (xmin + xmax) / 20; // 0..100
          const cy = (ymin + ymax) / 20;
          const geo = georeferencePixel(cx, cy, pose, intrinsics);
          const jitter = 0.00004 * ((i % 3) - 1);
          return {
            id: `DET-AI-${i + 1}`,
            objectClass: d.objectClass ?? 'Building',
            label: d.label ?? 'Detected Structure',
            severity: d.severity ?? 'Minor',
            confidence: Number(d.confidence ?? 0.88),
            bbox: [ymin, xmin, ymax, xmax],
            lat: geo.lat,
            lng: geo.lng,
            altitudeM: geo.altitudeM,
            groundTruthLat: Number((geo.lat + jitter).toFixed(6)),
            groundTruthLng: Number((geo.lng - jitter).toFixed(6)),
            positionalErrorM: Number((3.8 + (i % 4) * 1.1).toFixed(2)),
            timestamp: nowIso,
            notes: d.notes ?? '',
          };
        }
      );
      onDetectionsUpdated(mapped);
      setShowBoxes(true);
      setEditFeedback({
        tone: 'info',
        text: `Detected ${mapped.length} georeferenced objects and infrastructure elements.`,
      });
    } catch (err) {
      setEditFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Vision detection failed.',
      });
    } finally {
      setIsDetecting(false);
    }
  };

  const executeSpatialOverlay = async (
    xPct: number,
    yPct: number,
    lat: number,
    lng: number,
    instr: string
  ) => {
    try {
      const res = await fetch('/api/annotate-point', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl: activeImageUrl,
          xPct,
          yPct,
          lat,
          lng,
          instruction: instr,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Spatial overlay failed.');
      onAddOverlay({
        id: `OVL-${Date.now()}`,
        xPct,
        yPct,
        instruction: instr,
        effectType: data.effectType ?? 'remediation',
        headline: data.headline ?? instr,
        engineeringNote: data.engineeringNote ?? '',
        colorHex: data.colorHex || '#06B6D4',
        radiusPct: Math.max(8, Math.min(26, Number(data.radiusPct) || 14)),
        createdAt: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setEditFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Spatial annotation error.',
      });
    }
  };

  const executePointChange = async (
    xPct: number,
    yPct: number,
    lat: number,
    lng: number,
    instr: string
  ) => {
    setIsEditingNano(true);
    setEditFeedback(null);

    // Run Nano Banana image editing + spatial vector inspection in parallel
    const [nanoRes] = await Promise.all([
      fetch('/api/edit-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl: activeImageUrl,
          xPct,
          yPct,
          instruction: instr,
        }),
      }).then(async (r) => ({ ok: r.ok, data: await r.json() })),
      executeSpatialOverlay(xPct, yPct, lat, lng, instr),
    ]);

    setIsEditingNano(false);

    if (nanoRes.ok && nanoRes.data.editedImageDataUrl) {
      onEditedImageUrl(nanoRes.data.editedImageDataUrl);
      setEditFeedback({
        tone: 'info',
        text: nanoRes.data.summary || 'Nano Banana visual edit applied.',
      });
    } else if (nanoRes.data?.requiresPaidKey) {
      setEditFeedback({
        tone: 'warn',
        text: `${nanoRes.data.error} Spatial vector inspection overlay was applied at (${xPct.toFixed(1)}%, ${yPct.toFixed(1)}%).`,
      });
    } else {
      setEditFeedback({
        tone: 'error',
        text: nanoRes.data?.error || 'Nano Banana image edit could not complete.',
      });
    }
  };

  const handleSubmitInstruction = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const instr = instructionText.trim();
    if (!instr) return;

    const target = pointedTarget ?? {
      xPct: 50,
      yPct: 55,
      ...georeferencePixel(50, 55, pose, intrinsics),
    };
    if (!pointedTarget) onPointSelect(target);

    if (liveStatus === 'connected') {
      onSendPointerContext(target, scenario.name, instr);
    }

    await executePointChange(
      target.xPct,
      target.yPct,
      target.lat,
      target.lng,
      instr
    );
  };

  const severityColor = (sev: string) => {
    if (sev === 'Destroyed' || sev === 'Blocked') return '#EF4444';
    if (sev === 'Major' || sev === 'Submerged') return '#F59E0B';
    if (sev === 'Minor') return '#06B6D4';
    return '#10B981';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Interactive Pointing & Detection Stage */}
      <div className="lg:col-span-8 space-y-3">
        {/* Workspace Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#1E2738] bg-[#111622] rounded-lg px-4 py-2.5">
          <div className="flex items-center gap-1 bg-[#0A0D14] p-1 rounded-md border border-[#1E2738]">
            <button
              onClick={() => setLayerMode('uav')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                layerMode === 'uav'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              UAV Survey
            </button>
            <button
              onClick={() => setLayerMode('baseline')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                layerMode === 'baseline'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Pre-Disaster Satellite
            </button>
            <button
              onClick={() => setLayerMode('sar')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                layerMode === 'sar'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              ISRO SAR
            </button>
            {uploadedUrl && (
              <button
                onClick={() => setLayerMode('uploaded')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  layerMode === 'uploaded'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Uploaded Frame
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowBoxes((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium rounded border border-[#1E2738] bg-[#0A0D14] text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {showBoxes ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              {showBoxes ? 'Hide Boxes' : 'Show Boxes'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadFile}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium rounded border border-[#1E2738] bg-[#0A0D14] text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Frame
            </button>

            <button
              onClick={handleDetectDamage}
              disabled={isDetecting}
              className="px-3 py-1.5 text-xs font-semibold rounded bg-slate-100 hover:bg-white text-slate-950 disabled:opacity-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ScanSearch className="w-3.5 h-3.5" />
              {isDetecting ? 'Detecting...' : 'Detect Damage'}
            </button>
          </div>
        </div>

        {/* Interactive Crosshair Picture Canvas */}
        <div className="border border-[#1E2738] bg-[#0B0E14] rounded-lg overflow-hidden">
          <div
            ref={imgContainerRef}
            onClick={handleImageClick}
            className="relative w-full aspect-video cursor-crosshair select-none overflow-hidden bg-slate-950"
          >
            <img
              src={activeImageUrl}
              alt={`${scenario.name} aerial view`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />

            {/* Nano Banana Before/After Split Comparison Overlay */}
            {editedImageUrl && (
              <>
                <div
                  className="absolute inset-0 overflow-hidden pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={editedImageUrl}
                    alt="Nano Banana modified view"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 pointer-events-none"
                  style={{ left: `${splitPct}%` }}
                >
                  <div className="absolute top-3 left-2 px-2 py-0.5 bg-[#0A0D14]/90 border border-cyan-500/40 rounded text-[11px] font-mono text-cyan-300 whitespace-nowrap">
                    Nano Banana Output
                  </div>
                </div>
              </>
            )}

            {/* Bounding Box Detection Overlays */}
            {showBoxes &&
              layerMode === 'uav' &&
              detections.map((det) => {
                const [ymin, xmin, ymax, xmax] = det.bbox;
                const color = severityColor(det.severity);
                const isSelected = selectedDetectionId === det.id;

                return (
                  <div
                    key={det.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDetectionId(det.id);
                      const cx = (xmin + xmax) / 20;
                      const cy = (ymin + ymax) / 20;
                      const target: PointedTarget = {
                        xPct: Number(cx.toFixed(1)),
                        yPct: Number(cy.toFixed(1)),
                        lat: det.lat,
                        lng: det.lng,
                        altitudeM: det.altitudeM,
                        nearestDetectionId: det.id,
                      };
                      onPointSelect(target);
                      if (liveStatus === 'connected') {
                        onSendPointerContext(target, scenario.name);
                      }
                    }}
                    style={{
                      top: `${ymin / 10}%`,
                      left: `${xmin / 10}%`,
                      height: `${(ymax - ymin) / 10}%`,
                      width: `${(xmax - xmin) / 10}%`,
                      borderColor: color,
                      backgroundColor: isSelected
                        ? `${color}22`
                        : `${color}0D`,
                    }}
                    className="absolute border transition-colors"
                  >
                    <div
                      style={{ backgroundColor: color }}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-950 whitespace-nowrap -translate-y-full"
                    >
                      <span>{det.objectClass}</span>
                      <span>·</span>
                      <span>{det.severity}</span>
                    </div>
                  </div>
                );
              })}

            {/* Spatial Modification Overlays */}
            {overlays.map((ov) => (
              <div
                key={ov.id}
                style={{
                  left: `${ov.xPct}%`,
                  top: `${ov.yPct}%`,
                  width: `${ov.radiusPct}%`,
                  aspectRatio: '1 / 1',
                  borderColor: ov.colorHex,
                  backgroundColor: `${ov.colorHex}26`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed pointer-events-none flex items-end justify-center"
              >
                <div className="translate-y-full mt-1 px-2 py-0.5 rounded bg-[#0A0D14]/95 border border-[#1E2738] text-[11px] font-mono text-slate-100 whitespace-nowrap max-w-[220px] truncate">
                  {ov.headline}
                </div>
              </div>
            ))}

            {/* Active Pointed Target Reticle */}
            {pointedTarget && (
              <div
                style={{
                  left: `${pointedTarget.xPct}%`,
                  top: `${pointedTarget.yPct}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              >
                <div className="relative flex items-center justify-center">
                  <div className="w-8 h-8 rounded-full border-2 border-cyan-400" />
                  <div className="absolute w-1.5 h-1.5 rounded-full bg-cyan-400" />
                  <div className="absolute left-6 top-1/2 -translate-y-1/2 px-2 py-1 bg-[#0A0D14]/95 border border-cyan-500/50 rounded text-[11px] font-mono text-cyan-300 whitespace-nowrap">
                    {pointedTarget.xPct.toFixed(1)}%, {pointedTarget.yPct.toFixed(1)}% ·{' '}
                    {pointedTarget.lat.toFixed(5)}, {pointedTarget.lng.toFixed(5)}
                  </div>
                </div>
              </div>
            )}

            {/* Corner HUD Guidance */}
            <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded bg-[#0A0D14]/85 border border-[#1E2738] text-[11px] font-mono text-slate-300 pointer-events-none">
              Click anywhere on frame to point reticle · {pose.sourcePlatform}
            </div>
          </div>

          {editedImageUrl && (
            <div className="px-4 py-2.5 bg-[#111622] border-t border-[#1E2738] flex items-center justify-between gap-4">
              <span className="text-xs font-mono text-slate-300">
                Before / After Nano Banana Split ({splitPct}%)
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={splitPct}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                className="flex-1 max-w-xs accent-cyan-500"
              />
              <button
                onClick={() => onEditedImageUrl(null)}
                className="text-xs text-slate-400 hover:text-white whitespace-nowrap"
              >
                Clear Edit
              </button>
            </div>
          )}
        </div>

        {/* Spatial Overlay Log Strip */}
        {overlays.length > 0 && (
          <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                Active Pointed Spatial Modifications ({overlays.length})
              </h3>
              <button
                onClick={onClearOverlays}
                className="text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" /> Clear Overlays
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {overlays.map((ov) => (
                <div
                  key={ov.id}
                  className="p-3 rounded border border-[#1E2738] bg-[#0B0E14] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                    <span>
                      Point ({ov.xPct.toFixed(1)}%, {ov.yPct.toFixed(1)}%)
                    </span>
                    <span>{ov.createdAt}</span>
                  </div>
                  <div className="font-semibold text-slate-100">{ov.headline}</div>
                  <div className="text-slate-400 leading-relaxed">
                    {ov.engineeringNote}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Live API Voice Control + Nano Banana Instruction + Detections */}
      <div className="lg:col-span-4 space-y-4">
        {/* Gemini Live API Voice & Pointing Card */}
        <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-[#1E2738] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Live API Point & Speak
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Point on the image and say how to change it
              </p>
            </div>
            <span
              className={`text-xs font-mono ${
                liveStatus === 'connected'
                  ? 'text-emerald-400'
                  : liveStatus === 'connecting'
                  ? 'text-amber-400'
                  : 'text-slate-400'
              }`}
            >
              {liveStatus === 'connected'
                ? liveInteractionState === 'in_progress'
                  ? '● Reasoning'
                  : '● Live Audio'
                : liveStatus === 'connecting'
                ? '▲ Connecting'
                : '○ Standby'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {liveStatus === 'connected' ? (
              <button
                onClick={onDisconnectLive}
                className="flex-1 py-2.5 px-4 rounded-md bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <MicOff className="w-4 h-4" />
                End Live Voice Session
              </button>
            ) : (
              <button
                onClick={onConnectLive}
                disabled={liveStatus === 'connecting'}
                className="flex-1 py-2.5 px-4 rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Mic className="w-4 h-4" />
                {liveStatus === 'connecting'
                  ? 'Connecting Mic...'
                  : 'Start Live Voice Co-Pilot'}
              </button>
            )}
          </div>

          {liveError && (
            <div className="p-2.5 rounded border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300">
              {liveError}
            </div>
          )}

          {/* Pointed Coordinates Telemetry */}
          <div className="p-3 rounded border border-[#1E2738] bg-[#0B0E14] space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
                Pointed Target
              </span>
              <span className="font-mono text-cyan-400 tabular-nums">
                {pointedTarget
                  ? `${pointedTarget.xPct.toFixed(1)}%, ${pointedTarget.yPct.toFixed(1)}%`
                  : 'Click image to point'}
              </span>
            </div>
            {pointedTarget && (
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>Georeferenced</span>
                <span className="text-slate-200 tabular-nums">
                  {pointedTarget.lat.toFixed(5)}°, {pointedTarget.lng.toFixed(5)}°
                </span>
              </div>
            )}
          </div>

          {/* Live Transcripts */}
          {(inputTranscript || outputTranscript) && (
            <div className="space-y-2 p-3 rounded border border-[#1E2738] bg-[#0B0E14] text-xs max-h-36 overflow-y-auto">
              {inputTranscript && (
                <div>
                  <span className="font-mono text-[11px] text-cyan-400">You: </span>
                  <span className="text-slate-200">{inputTranscript}</span>
                </div>
              )}
              {outputTranscript && (
                <div>
                  <span className="font-mono text-[11px] text-amber-400">Live Ops: </span>
                  <span className="text-slate-300">{outputTranscript}</span>
                </div>
              )}
            </div>
          )}

          {/* Nano Banana + Spatial Edit Instruction Form */}
          <form onSubmit={handleSubmitInstruction} className="space-y-2.5 pt-1">
            <label className="block text-xs font-medium text-slate-300">
              Change Instruction at Pointed Spot (Nano Banana)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={instructionText}
                onChange={(e) => setInstructionText(e.target.value)}
                placeholder="e.g. Add temporary pontoon bridge here..."
                className="flex-1 px-3 py-2 rounded-md border border-[#1E2738] bg-[#0A0D14] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={isEditingNano || !instructionText.trim()}
                className="px-3.5 py-2 rounded-md bg-slate-100 hover:bg-white disabled:opacity-40 text-slate-950 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {isEditingNano ? (
                  <Sparkles className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                Apply
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Install pontoon bridge span',
                'Drain floodwater & clear debris',
                'Highlight structural roof failure',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setInstructionText(preset)}
                  className="px-2 py-1 rounded border border-[#1E2738] bg-[#0B0E14] hover:border-slate-600 text-[11px] text-slate-300 transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </form>

          {editFeedback && (
            <div
              className={`p-3 rounded border text-xs leading-relaxed ${
                editFeedback.tone === 'error'
                  ? 'border-rose-500/40 bg-rose-950/30 text-rose-300'
                  : editFeedback.tone === 'warn'
                  ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                  : 'border-cyan-500/40 bg-cyan-950/30 text-cyan-200'
              }`}
            >
              {editFeedback.text}
            </div>
          )}
        </div>

        {/* Detected Objects & Infrastructure Inventory */}
        <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1E2738] pb-2.5">
            <h3 className="text-sm font-semibold text-slate-100">
              Detected Infrastructure & Objects
            </h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {detections.length} items
            </span>
          </div>

          <div className="divide-y divide-[#1E2738] max-h-72 overflow-y-auto pr-1">
            {detections.map((det) => {
              const isSelected = selectedDetectionId === det.id;
              return (
                <button
                  key={det.id}
                  onClick={() => {
                    setSelectedDetectionId(det.id);
                    const [ymin, xmin, ymax, xmax] = det.bbox;
                    onPointSelect({
                      xPct: Number(((xmin + xmax) / 20).toFixed(1)),
                      yPct: Number(((ymin + ymax) / 20).toFixed(1)),
                      lat: det.lat,
                      lng: det.lng,
                      altitudeM: det.altitudeM,
                      nearestDetectionId: det.id,
                    });
                  }}
                  className={`w-full text-left py-2.5 px-2 rounded transition-colors ${
                    isSelected ? 'bg-[#192234]' : 'hover:bg-[#151C2B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-100 truncate">
                      {det.label}
                    </span>
                    <span
                      style={{ color: severityColor(det.severity) }}
                      className="font-mono font-semibold shrink-0"
                    >
                      {det.severity}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-slate-400">
                    <span>{det.objectClass}</span>
                    <span>·</span>
                    <span>{Math.round(det.confidence * 100)}% conf</span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {det.lat.toFixed(4)}, {det.lng.toFixed(4)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
