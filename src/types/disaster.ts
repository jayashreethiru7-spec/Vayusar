export type HazardType = 'Flood' | 'Earthquake' | 'Cyclone' | 'Landslide';

export type DamageSeverity =
  | 'Intact'
  | 'Minor'
  | 'Major'
  | 'Destroyed'
  | 'Submerged'
  | 'Blocked';

export type ObjectClass =
  | 'Building'
  | 'Road'
  | 'Bridge'
  | 'Vehicle'
  | 'Person'
  | 'Utility'
  | 'Affected Area';

export interface CameraIntrinsics {
  focalLengthMm: number;
  sensorWidthMm: number;
  sensorHeightMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
}

export interface UavPose {
  lat: number;
  lng: number;
  altitudeM: number;
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
  gnssAccuracyM: number;
  timestamp: string;
  sourcePlatform: string;
}

export interface DetectedObject {
  id: string;
  objectClass: ObjectClass;
  label: string;
  severity: DamageSeverity;
  confidence: number;
  /** Normalized [ymin, xmin, ymax, xmax] on 0-1000 scale */
  bbox: [number, number, number, number];
  lat: number;
  lng: number;
  altitudeM: number;
  groundTruthLat?: number;
  groundTruthLng?: number;
  positionalErrorM?: number;
  timestamp: string;
  notes?: string;
}

export interface FrequencySample {
  timeLabel: string;
  seismicHz: number;
  acousticIndex: number;
  pressureHpa: number;
  waterLevelM: number;
  riskScore: number;
}

export interface PrecursorTelemetry {
  seismicFreqHz: number;
  peakGroundAccelG: number;
  sarDeformationMmDay: number;
  barometricHpa: number;
  pressureDropHpaHr: number;
  windSpeedKt: number;
  rainfallMmHr: number;
  soilSaturationPct: number;
  riverGaugeM: number;
  crestThresholdM: number;
  hydroAcousticHz: number;
  history: FrequencySample[];
}

export interface PrecursorForecast {
  predictedHazard: string;
  alertLevel: 'Watch' | 'Advisory' | 'Warning' | 'Critical';
  probabilityPct: number;
  estimatedLeadTimeHours: number;
  confidencePct: number;
  precursorSignals: Array<{
    sensor: string;
    reading: string;
    threshold: string;
    status: 'Nominal' | 'Elevated' | 'Critical';
  }>;
  vulnerableAssets: string[];
  preEmptiveActions: string[];
  summary: string;
}

export interface FacilityNode {
  id: string;
  name: string;
  type: 'Hospital' | 'Shelter' | 'Depot' | 'Substation' | 'Bridge';
  x: number; // 0-100 SVG map space
  y: number; // 0-100 SVG map space
  lat: number;
  lng: number;
  status: 'Operational' | 'At Risk' | 'Compromised' | 'Offline';
  capacityInfo: string;
}

export interface RoadSegment {
  id: string;
  name: string;
  from: [number, number];
  to: [number, number];
  status: 'Accessible' | 'Restricted' | 'Blocked';
  lengthKm: number;
}

export interface AgentFinding {
  agentId: 'precursor' | 'vision' | 'georef' | 'spatial' | 'planner';
  agentName: string;
  role: string;
  status: 'Completed' | 'Running' | 'Queued';
  headline: string;
  rationale: string;
  keyMetrics: string[];
}

export interface ResponseRecommendation {
  priority: number;
  sectorName: string;
  urgency: 'Immediate' | 'High' | 'Moderate';
  accessibility: 'Clear Road' | 'Detour Route' | 'Boat / Helipad Only';
  assignedResources: string[];
  recommendedRoute: string;
  etaMinutes: number;
  explainableReason: string;
}

export interface PointedTarget {
  xPct: number; // 0-100
  yPct: number; // 0-100
  lat: number;
  lng: number;
  altitudeM: number;
  nearestDetectionId?: string;
}

export interface VisualModificationOverlay {
  id: string;
  xPct: number;
  yPct: number;
  instruction: string;
  effectType: 'remediation' | 'damage_highlight' | 'flood_simulation' | 'structural_repair';
  headline: string;
  engineeringNote: string;
  colorHex: string;
  radiusPct: number;
  createdAt: string;
}

export interface DisasterScenario {
  id: string;
  name: string;
  region: string;
  hazardType: HazardType;
  captureDate: string;
  uavImageUrl: string;
  baselineSatelliteUrl: string;
  sarImageUrl: string;
  pose: UavPose;
  intrinsics: CameraIntrinsics;
  telemetry: PrecursorTelemetry;
  defaultForecast: PrecursorForecast;
  detections: DetectedObject[];
  facilities: FacilityNode[];
  roads: RoadSegment[];
  affectedPolygon: Array<[number, number]>;
  defaultAgents: AgentFinding[];
  defaultRecommendations: ResponseRecommendation[];
}
