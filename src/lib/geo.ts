import type { EvidenceSignalStatus } from "@/types/domain";

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

export interface ProximityAssessment {
  distanceMeters: number | null;
  status: EvidenceSignalStatus;
  explanation: string;
}

/**
 * Heuristic proximity assessment accounting for GPS uncertainty (accuracy radius).
 * - If distance + accuracy <= R: evidence is CONSISTENT with registered proximity.
 * - If distance - accuracy > R: evidence is FLAGGED as outside configured proximity.
 * - Otherwise: UNCERTAIN (device accuracy overlaps the boundary).
 * Note: This is a heuristic assessment, NOT mathematical proof of physical presence.
 */
export function assessGpsProximity(params: {
  outletLat: number | null;
  outletLng: number | null;
  capturedLat: number | null;
  capturedLng: number | null;
  accuracyMeters: number | null;
  radiusMeters: number;
}): ProximityAssessment {
  const { outletLat, outletLng, capturedLat, capturedLng, accuracyMeters, radiusMeters } = params;

  if (outletLat === null || outletLng === null) {
    return {
      distanceMeters: null,
      status: "UNAVAILABLE",
      explanation:
        "Master outlet coordinates are missing. You may propose coordinates for manager approval.",
    };
  }

  if (capturedLat === null || capturedLng === null) {
    return {
      distanceMeters: null,
      status: "FLAGGED",
      explanation: "GPS location was not captured during check-in. Exception review required.",
    };
  }

  const distance = haversineDistanceMeters(outletLat, outletLng, capturedLat, capturedLng);
  const acc = accuracyMeters !== null && accuracyMeters >= 0 ? Math.round(accuracyMeters) : 0;

  if (distance + acc <= radiusMeters) {
    return {
      distanceMeters: distance,
      status: "CONSISTENT",
      explanation: `Within configured ${radiusMeters}m proximity (${distance}m away, ±${acc}m accuracy).`,
    };
  }

  if (distance - acc > radiusMeters) {
    return {
      distanceMeters: distance,
      status: "FLAGGED",
      explanation: `Outside configured ${radiusMeters}m proximity (${distance}m away, ±${acc}m accuracy).`,
    };
  }

  return {
    distanceMeters: distance,
    status: "UNCERTAIN",
    explanation: `GPS uncertainty overlaps the ${radiusMeters}m boundary (${distance}m away, ±${acc}m accuracy).`,
  };
}
