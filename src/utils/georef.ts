import { CameraIntrinsics, DetectedObject, UavPose } from '../types/disaster';

const EARTH_RADIUS_M = 6378137;

/**
 * Projects normalized image coordinates (xPct, yPct in 0..100) onto ground coordinates
 * using UAV GNSS pose, camera orientation (pitch, yaw, roll), and camera intrinsic parameters.
 */
export function georeferencePixel(
  xPct: number,
  yPct: number,
  pose: UavPose,
  intrinsics: CameraIntrinsics
): { lat: number; lng: number; altitudeM: number; slantRangeM: number } {
  const u = (xPct / 100 - 0.5) * intrinsics.sensorWidthMm;
  const v = (0.5 - yPct / 100) * intrinsics.sensorHeightMm;
  const f = intrinsics.focalLengthMm;

  // Camera ray in sensor frame (forward = +z, right = +x, up = +y)
  const rayCam = { x: u, y: v, z: f };

  // Apply pitch (tilt below horizon; -90 is nadir, -35 is oblique forward)
  const pitchRad = (pose.pitchDeg * Math.PI) / 180;
  const yawRad = (pose.yawDeg * Math.PI) / 180;
  const rollRad = (pose.rollDeg * Math.PI) / 180;

  // Roll around Z
  const xr = rayCam.x * Math.cos(rollRad) - rayCam.y * Math.sin(rollRad);
  const yr = rayCam.x * Math.sin(rollRad) + rayCam.y * Math.cos(rollRad);
  const zr = rayCam.z;

  // Pitch: rotate camera forward (+Z) toward ground (-Down)
  // At pitch = -90 deg, camera +Z points straight down.
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  // Convert into ENU-aligned forward/down components before yaw
  const forwardHoriz = zr * cosP - yr * sinP;
  const downComp = -(zr * sinP + yr * cosP);
  const rightHoriz = xr;

  const safeDown = Math.max(downComp, 0.15);
  const scale = pose.altitudeM / safeDown;

  const localForward = forwardHoriz * scale;
  const localRight = rightHoriz * scale;

  // Rotate by yaw (clockwise from North)
  const dNorthM = localForward * Math.cos(yawRad) - localRight * Math.sin(yawRad);
  const dEastM = localForward * Math.sin(yawRad) + localRight * Math.cos(yawRad);

  const dLatDeg = (dNorthM / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLngDeg =
    (dEastM / (EARTH_RADIUS_M * Math.cos((pose.lat * Math.PI) / 180))) *
    (180 / Math.PI);

  const slantRangeM = Math.sqrt(
    dNorthM * dNorthM + dEastM * dEastM + pose.altitudeM * pose.altitudeM
  );

  return {
    lat: Number((pose.lat + dLatDeg).toFixed(6)),
    lng: Number((pose.lng + dLngDeg).toFixed(6)),
    altitudeM: 4.2,
    slantRangeM: Number(slantRangeM.toFixed(1)),
  };
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function computeAccuracyMetrics(detections: DetectedObject[]): {
  evaluatedCount: number;
  meanPositionalErrorM: number;
  rmseM: number;
  maxErrorM: number;
  meetsTarget10m: boolean;
} {
  const withErrors = detections
    .map((d) => {
      if (typeof d.positionalErrorM === 'number') return d.positionalErrorM;
      if (
        typeof d.groundTruthLat === 'number' &&
        typeof d.groundTruthLng === 'number'
      ) {
        return haversineDistanceMeters(
          d.lat,
          d.lng,
          d.groundTruthLat,
          d.groundTruthLng
        );
      }
      return null;
    })
    .filter((v): v is number => v !== null);

  if (withErrors.length === 0) {
    return {
      evaluatedCount: 0,
      meanPositionalErrorM: 0,
      rmseM: 0,
      maxErrorM: 0,
      meetsTarget10m: true,
    };
  }

  const sum = withErrors.reduce((acc, val) => acc + val, 0);
  const mean = sum / withErrors.length;
  const sqSum = withErrors.reduce((acc, val) => acc + val * val, 0);
  const rmse = Math.sqrt(sqSum / withErrors.length);
  const maxErr = Math.max(...withErrors);

  return {
    evaluatedCount: withErrors.length,
    meanPositionalErrorM: Number(mean.toFixed(2)),
    rmseM: Number(rmse.toFixed(2)),
    maxErrorM: Number(maxErr.toFixed(2)),
    meetsTarget10m: mean <= 10.0,
  };
}

export function buildGeoJsonFeatureCollection(
  detections: DetectedObject[],
  scenarioName: string
): string {
  const featureCollection = {
    type: 'FeatureCollection',
    name: scenarioName,
    crs: {
      type: 'name',
      properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' },
    },
    features: detections.map((d) => ({
      type: 'Feature',
      id: d.id,
      geometry: {
        type: 'Point',
        coordinates: [d.lng, d.lat, d.altitudeM],
      },
      properties: {
        objectClass: d.objectClass,
        label: d.label,
        damageSeverity: d.severity,
        confidence: d.confidence,
        boundingBoxNormalized: d.bbox,
        positionalErrorMeters: d.positionalErrorM ?? null,
        timestamp: d.timestamp,
        notes: d.notes ?? '',
      },
    })),
  };

  return JSON.stringify(featureCollection, null, 2);
}

export function buildCsvReport(detections: DetectedObject[]): string {
  const headers = [
    'id',
    'object_class',
    'label',
    'severity',
    'confidence',
    'ymin',
    'xmin',
    'ymax',
    'xmax',
    'latitude',
    'longitude',
    'altitude_m',
    'positional_error_m',
    'timestamp',
    'notes',
  ];

  const escapeCsv = (val: string | number | undefined) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = detections.map((d) =>
    [
      d.id,
      d.objectClass,
      d.label,
      d.severity,
      d.confidence.toFixed(2),
      d.bbox[0],
      d.bbox[1],
      d.bbox[2],
      d.bbox[3],
      d.lat.toFixed(6),
      d.lng.toFixed(6),
      d.altitudeM.toFixed(1),
      d.positionalErrorM?.toFixed(2) ?? '',
      d.timestamp,
      d.notes ?? '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
