"use client";

import { useEffect, useState } from "react";
import { api, extractError } from "@/lib/api";
import type { LatLng, RouteMode, RouteSnap } from "@/types/domain";

const SNAP_AFTER_MS = 400;

/**
 * A geofence along a road: the tapped points become a road line (the same service as the usual
 * routes) and the server turns that line into the area within `widthM` of it. `polygon` is what
 * to save; it is empty while anything is still being worked out, so an old area is never saved
 * for new points.
 */
export function useRoadCorridor(active: boolean, taps: LatLng[], mode: RouteMode, widthM: number) {
  const [road, setRoad] = useState<RouteSnap | null>(null);
  const [polygon, setPolygon] = useState<LatLng[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRoad(null);
    setError(null);
    if (!active || taps.length < 2) {
      setBusy(false);
      return;
    }
    let stale = false;
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const r = await api.post<RouteSnap>("/geofences/routes/snap", { points: taps, mode });
        if (!stale) setRoad(r.data);
      } catch (err) {
        if (stale) return;
        setError(extractError(err).message);
        setBusy(false);
      }
    }, SNAP_AFTER_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [active, taps, mode]);

  useEffect(() => {
    setPolygon([]);
    if (!road) return;
    let stale = false;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        const r = await api.post<{ polygon: LatLng[] }>("/geofences/routes/corridor", { path: road.path, widthM });
        if (!stale) setPolygon(r.data.polygon);
      } catch (err) {
        if (!stale) setError(extractError(err).message);
      } finally {
        if (!stale) setBusy(false);
      }
    })();
    return () => {
      stale = true;
    };
  }, [road, widthM]);

  return { road, polygon, busy, error };
}
