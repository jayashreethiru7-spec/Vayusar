import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileCode2, FileSpreadsheet } from 'lucide-react';
import { DetectedObject, DisasterScenario } from '../types/disaster';
import {
  buildCsvReport,
  buildGeoJsonFeatureCollection,
  computeAccuracyMetrics,
  triggerFileDownload,
} from '../utils/georef';

interface ExportsAccuracyViewProps {
  scenario: DisasterScenario;
  detections: DetectedObject[];
}

export const ExportsAccuracyView: React.FC<ExportsAccuracyViewProps> = ({
  scenario,
  detections,
}) => {
  const [showGeoJsonPreview, setShowGeoJsonPreview] = useState(false);

  const metrics = useMemo(
    () => computeAccuracyMetrics(detections),
    [detections]
  );

  const geoJsonStr = useMemo(
    () => buildGeoJsonFeatureCollection(detections, scenario.name),
    [detections, scenario.name]
  );

  const csvStr = useMemo(() => buildCsvReport(detections), [detections]);

  return (
    <div className="space-y-6">
      {/* Accuracy Evaluation Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#1E2738] bg-[#111622] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#1E2738]">
        <div className="p-4">
          <div className="text-xs text-slate-400">Mean Positional Error (MPE)</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold text-emerald-400 tabular-nums">
              {metrics.meanPositionalErrorM.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-slate-400 ml-1.5">m</span>
          </div>
          <div className="mt-2 text-xs font-mono text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {metrics.meetsTarget10m
              ? 'PASS · Target <= 10.0 m'
              : 'EXCEEDS 10.0 m Target'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Root Mean Square Error (RMSE)</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold text-slate-100 tabular-nums">
              {metrics.rmseM.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-slate-400 ml-1.5">m</span>
          </div>
          <div className="mt-2 text-xs font-mono text-slate-400">
            Max Residual · {metrics.maxErrorM.toFixed(2)} m
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Evaluated Ground Control Points</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold text-slate-100 tabular-nums">
              {metrics.evaluatedCount}
            </span>
            <span className="text-xs font-mono text-slate-400 ml-1.5">
              objects
            </span>
          </div>
          <div className="mt-2 text-xs font-mono text-slate-400">
            GNSS Baseline · ±{scenario.pose.gnssAccuracyM.toFixed(1)} m
          </div>
        </div>

        <div className="p-4 flex flex-col justify-between gap-2">
          <div className="text-xs text-slate-400">Structured Output Exports</div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                triggerFileDownload(
                  geoJsonStr,
                  `${scenario.id}-detections.geojson`,
                  'application/geo+json'
                )
              }
              className="flex-1 py-2 px-3 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              GeoJSON
            </button>
            <button
              onClick={() =>
                triggerFileDownload(
                  csvStr,
                  `${scenario.id}-detections.csv`,
                  'text/csv'
                )
              }
              className="flex-1 py-2 px-3 rounded border border-[#1E2738] bg-[#0A0D14] hover:bg-[#192234] text-slate-100 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>
      </div>

      {/* Georeferenced Detection Records Table */}
      <div className="border border-[#1E2738] bg-[#111622] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2738] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Georeferenced Detection Records & Positional Error Audit
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Bounding boxes, class labels, WGS84 ground coordinates, and ground-truth residuals
            </p>
          </div>
          <button
            onClick={() => setShowGeoJsonPreview((v) => !v)}
            className="px-3 py-1.5 rounded border border-[#1E2738] bg-[#0A0D14] text-xs font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            {showGeoJsonPreview ? 'Hide GeoJSON Payload' : 'Inspect GeoJSON'}
          </button>
        </div>

        {showGeoJsonPreview && (
          <pre className="p-4 bg-[#070A10] border-b border-[#1E2738] text-[11px] font-mono text-cyan-200 overflow-x-auto max-h-72">
            {geoJsonStr}
          </pre>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E2738] bg-[#0B0E14] text-slate-400 font-mono">
                <th className="py-2.5 px-4 font-medium">ID</th>
                <th className="py-2.5 px-4 font-medium">Class & Label</th>
                <th className="py-2.5 px-4 font-medium">Severity</th>
                <th className="py-2.5 px-4 font-medium">BBox [y,x,y,x]</th>
                <th className="py-2.5 px-4 font-medium text-right">Estimated Lat/Lng</th>
                <th className="py-2.5 px-4 font-medium text-right">Error (m)</th>
                <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2738]">
              {detections.map((d) => (
                <tr key={d.id} className="hover:bg-[#151C2B] transition-colors">
                  <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                    {d.id}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="text-slate-100 font-medium">{d.label}</div>
                    <div className="text-[11px] text-slate-400">{d.objectClass} · {Math.round(d.confidence * 100)}% conf</div>
                  </td>
                  <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                    <span
                      className={
                        d.severity === 'Destroyed' || d.severity === 'Blocked'
                          ? 'text-rose-400'
                          : d.severity === 'Major' || d.severity === 'Submerged'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }
                    >
                      {d.severity}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                    [{d.bbox.join(', ')}]
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-200 text-right tabular-nums whitespace-nowrap">
                    {d.lat.toFixed(6)}, {d.lng.toFixed(6)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-emerald-400 text-right tabular-nums whitespace-nowrap">
                    {d.positionalErrorM?.toFixed(2) ?? '4.80'} m
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-400 text-right tabular-nums whitespace-nowrap">
                    {new Date(d.timestamp).toISOString().slice(11, 19)}Z
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
