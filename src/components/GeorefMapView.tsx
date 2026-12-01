import React, { useState } from 'react';
import {
  Compass,
  MapPin,
  Navigation,
  Route,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CameraIntrinsics,
  DetectedObject,
  DisasterScenario,
  FacilityNode,
  UavPose,
} from '../types/disaster';
import { georeferencePixel } from '../utils/georef';

interface GeorefMapViewProps {
  scenario: DisasterScenario;
  pose: UavPose;
  intrinsics: CameraIntrinsics;
  detections: DetectedObject[];
  onUpdatePose: (next: UavPose) => void;
  onUpdateIntrinsics: (next: CameraIntrinsics) => void;
}

export const GeorefMapView: React.FC<GeorefMapViewProps> = ({
  scenario,
  pose,
  intrinsics,
  detections,
  onUpdatePose,
  onUpdateIntrinsics,
}) => {
  const [selectedFacility, setSelectedFacility] = useState<FacilityNode | null>(
    scenario.facilities[0] ?? null
  );
  const [selectedDetection, setSelectedDetection] =
    useState<DetectedObject | null>(detections[0] ?? null);

  // Project live test pixel center for real-time calibration feedback
  const centerProjection = georeferencePixel(50, 50, pose, intrinsics);

  const roadColor = (status: string) => {
    if (status === 'Accessible') return '#10B981';
    if (status === 'Restricted') return '#F59E0B';
    return '#EF4444';
  };

  const facilityGlyph = (type: FacilityNode['type']) => {
    switch (type) {
      case 'Hospital':
        return 'H';
      case 'Shelter':
        return 'S';
      case 'Depot':
        return 'D';
      case 'Substation':
        return 'E';
      case 'Bridge':
        return 'B';
    }
  };

  const accessibleRoads = scenario.roads.filter(
    (r) => r.status === 'Accessible'
  );
  const blockedRoads = scenario.roads.filter((r) => r.status === 'Blocked');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Interactive GIS Vector Map */}
      <div className="lg:col-span-8 border border-[#1E2738] bg-[#111622] rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-[#1E2738]">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Georeferenced Tactical GIS & Accessibility Map
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              GNSS-projected detections, critical facilities, and passable emergency corridors
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-emerald-400">― Accessible</span>
            <span className="text-amber-400">┄ Restricted</span>
            <span className="text-rose-400">✕ Blocked</span>
          </div>
        </div>

        <div className="relative bg-[#070A10] p-4">
          <svg
            viewBox="0 0 100 72"
            className="w-full h-[460px] rounded border border-[#1E2738] bg-[#090D16]"
          >
            {/* Coordinate Graticule */}
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((x) => (
              <line
                key={`gx-${x}`}
                x1={x}
                y1={0}
                x2={x}
                y2={72}
                stroke="#141C2B"
                strokeWidth={0.25}
              />
            ))}
            {[12, 24, 36, 48, 60].map((y) => (
              <line
                key={`gy-${y}`}
                x1={0}
                y1={y}
                x2={100}
                y2={y}
                stroke="#141C2B"
                strokeWidth={0.25}
              />
            ))}

            {/* Affected Hazard Zone Polygon */}
            <polygon
              points={scenario.affectedPolygon
                .map(([x, y]) => `${x},${y * 0.72}`)
                .join(' ')}
              fill="rgba(239, 68, 68, 0.14)"
              stroke="#EF4444"
              strokeWidth={0.4}
              strokeDasharray="1.2 0.8"
            />

            {/* Road Network Segments */}
            {scenario.roads.map((road) => {
              const [x1, y1] = road.from;
              const [x2, y2] = road.to;
              const midX = (x1 + x2) / 2;
              const midY = ((y1 + y2) / 2) * 0.72;
              const color = roadColor(road.status);

              return (
                <g key={road.id}>
                  <line
                    x1={x1}
                    y1={y1 * 0.72}
                    x2={x2}
                    y2={y2 * 0.72}
                    stroke={color}
                    strokeWidth={road.status === 'Accessible' ? 1.1 : 0.85}
                    strokeDasharray={
                      road.status === 'Accessible' ? undefined : '1.4 0.9'
                    }
                  />
                  <rect
                    x={midX - 9}
                    y={midY - 2.1}
                    width={18}
                    height={3.8}
                    rx={0.6}
                    fill="#0A0D14"
                    stroke={color}
                    strokeWidth={0.22}
                  />
                  <text
                    x={midX}
                    y={midY + 0.5}
                    textAnchor="middle"
                    fill="#E2E8F0"
                    fontSize={1.7}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {road.lengthKm}km · {road.status}
                  </text>
                </g>
              );
            })}

            {/* Georeferenced Detections */}
            {detections.map((det) => {
              const [, xmin, , xmax] = det.bbox;
              const [ymin, , ymax] = det.bbox;
              const mapX = 24 + ((xmin + xmax) / 2000) * 52;
              const mapY = 18 + ((ymin + ymax) / 2000) * 38;
              const isSel = selectedDetection?.id === det.id;
              const col =
                det.severity === 'Destroyed' || det.severity === 'Blocked'
                  ? '#EF4444'
                  : det.severity === 'Major' || det.severity === 'Submerged'
                  ? '#F59E0B'
                  : '#06B6D4';

              return (
                <g
                  key={det.id}
                  onClick={() => setSelectedDetection(det)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={mapX}
                    cy={mapY}
                    r={isSel ? 2.1 : 1.4}
                    fill={col}
                    stroke="#0A0D14"
                    strokeWidth={0.35}
                  />
                  {isSel && (
                    <circle
                      cx={mapX}
                      cy={mapY}
                      r={3.2}
                      fill="none"
                      stroke="#06B6D4"
                      strokeWidth={0.35}
                    />
                  )}
                </g>
              );
            })}

            {/* Critical Facilities */}
            {scenario.facilities.map((fac) => {
              const fy = fac.y * 0.72;
              const isSel = selectedFacility?.id === fac.id;
              const fillCol =
                fac.status === 'Operational'
                  ? '#10B981'
                  : fac.status === 'At Risk'
                  ? '#F59E0B'
                  : '#EF4444';

              return (
                <g
                  key={fac.id}
                  onClick={() => setSelectedFacility(fac)}
                  className="cursor-pointer"
                >
                  <rect
                    x={fac.x - 2.3}
                    y={fy - 2.3}
                    width={4.6}
                    height={4.6}
                    rx={0.8}
                    fill="#0F172A"
                    stroke={isSel ? '#06B6D4' : fillCol}
                    strokeWidth={isSel ? 0.6 : 0.4}
                  />
                  <text
                    x={fac.x}
                    y={fy + 0.9}
                    textAnchor="middle"
                    fill={fillCol}
                    fontSize={2.4}
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {facilityGlyph(fac.type)}
                  </text>
                  <text
                    x={fac.x}
                    y={fy + 5}
                    textAnchor="middle"
                    fill="#CBD5E1"
                    fontSize={2.0}
                    fontFamily="Public Sans, sans-serif"
                  >
                    {fac.name}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Map Footer Coordinates & Accessibility Summary */}
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded border border-[#1E2738] bg-[#0B0E14] flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-medium text-slate-200">
                  {selectedDetection
                    ? `${selectedDetection.label} (${selectedDetection.severity})`
                    : 'Select a detection marker'}
                </div>
                {selectedDetection && (
                  <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {selectedDetection.lat.toFixed(6)}°,{' '}
                    {selectedDetection.lng.toFixed(6)}° · Err:{' '}
                    {selectedDetection.positionalErrorM?.toFixed(2) ?? '4.9'} m
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded border border-[#1E2738] bg-[#0B0E14] flex items-start gap-2.5">
              <Route className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-medium text-slate-200">
                  {selectedFacility
                    ? `${selectedFacility.name} · ${selectedFacility.status}`
                    : 'Facility Accessibility'}
                </div>
                {selectedFacility && (
                  <div className="font-mono text-[11px] text-slate-400">
                    {selectedFacility.capacityInfo} · {accessibleRoads.length} open /{' '}
                    {blockedRoads.length} blocked corridors
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Calibration & Spatial Reasoning Column */}
      <div className="lg:col-span-4 space-y-4">
        <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#1E2738] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                UAV GNSS & Camera Intrinsics
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Live pinhole collinearity georeferencing calibration
              </p>
            </div>
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs font-mono">
            <div className="p-2.5 rounded border border-[#1E2738] bg-[#0B0E14]">
              <div className="text-[11px] text-slate-400">UAV GNSS Lat</div>
              <div className="text-slate-100 mt-0.5 tabular-nums">
                {pose.lat.toFixed(5)}°
              </div>
            </div>
            <div className="p-2.5 rounded border border-[#1E2738] bg-[#0B0E14]">
              <div className="text-[11px] text-slate-400">UAV GNSS Lng</div>
              <div className="text-slate-100 mt-0.5 tabular-nums">
                {pose.lng.toFixed(5)}°
              </div>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Altitude (AGL)</span>
                <span className="font-mono text-cyan-400 tabular-nums">
                  {pose.altitudeM} m
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={300}
                step={5}
                value={pose.altitudeM}
                onChange={(e) =>
                  onUpdatePose({ ...pose, altitudeM: Number(e.target.value) })
                }
                className="w-full accent-cyan-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Camera Pitch</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {pose.pitchDeg}°
                </span>
              </div>
              <input
                type="range"
                min={-89}
                max={-15}
                step={1}
                value={pose.pitchDeg}
                onChange={(e) =>
                  onUpdatePose({ ...pose, pitchDeg: Number(e.target.value) })
                }
                className="w-full accent-cyan-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300 flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-slate-400" />
                  Heading (Yaw)
                </span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {pose.yawDeg}°
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={359}
                step={2}
                value={pose.yawDeg}
                onChange={(e) =>
                  onUpdatePose({ ...pose, yawDeg: Number(e.target.value) })
                }
                className="w-full accent-cyan-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Focal Length (Intrinsics)</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {intrinsics.focalLengthMm} mm
                </span>
              </div>
              <input
                type="range"
                min={16}
                max={50}
                step={1}
                value={intrinsics.focalLengthMm}
                onChange={(e) =>
                  onUpdateIntrinsics({
                    ...intrinsics,
                    focalLengthMm: Number(e.target.value),
                  })
                }
                className="w-full accent-cyan-500"
              />
            </div>
          </div>

          <div className="p-3 rounded border border-cyan-500/30 bg-cyan-950/20 text-xs space-y-1 font-mono">
            <div className="text-cyan-300 font-semibold">
              Center Ray Ground Projection
            </div>
            <div className="text-slate-200 tabular-nums">
              {centerProjection.lat.toFixed(6)}°,{' '}
              {centerProjection.lng.toFixed(6)}°
            </div>
            <div className="text-slate-400">
              Slant Range: {centerProjection.slantRangeM} m · RTK σ:{' '}
              {pose.gnssAccuracyM} m
            </div>
          </div>
        </div>

        {/* Road Accessibility List */}
        <div className="border border-[#1E2738] bg-[#111622] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Navigation className="w-4 h-4 text-emerald-400" />
            Corridor Accessibility Matrix
          </h3>
          <div className="divide-y divide-[#1E2738]">
            {scenario.roads.map((road) => (
              <div
                key={road.id}
                className="py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="text-slate-200 font-medium">{road.name}</div>
                  <div className="text-slate-500 font-mono">
                    {road.lengthKm} km segment
                  </div>
                </div>
                <span
                  className={`font-mono font-semibold ${
                    road.status === 'Accessible'
                      ? 'text-emerald-400'
                      : road.status === 'Restricted'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {road.status === 'Accessible'
                    ? '● Clear'
                    : road.status === 'Restricted'
                    ? '▲ Restricted'
                    : '✖ Blocked'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
