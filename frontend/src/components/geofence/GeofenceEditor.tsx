"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { DEFAULT_ZOOM, DHAKA_CENTER, createBaseLayer } from "@/lib/leaflet";
import { SEARCH_DEBOUNCE_MS, SEARCH_MIN_CHARS, searchAddress, type GeocodeResult } from "@/lib/geocode";
import { useLocale, type StringKey } from "@/lib/i18n";
import { extractError } from "@/lib/api";
import { useRoadCorridor } from "@/hooks/useRoadCorridor";
import { formatNumber } from "@/lib/format";
import type {
  GeofenceCreate,
  GeofenceKind,
  GeofenceNotifyOn,
  GeofenceType,
  GeofenceView,
  LatLng,
  PlaceType,
  RouteMode,
} from "@/types/domain";

const PLACE_TYPES: PlaceType[] = ["HOME", "SCHOOL", "COACHING", "MOSQUE", "HOSPITAL", "RELATIVE", "OTHER"];
/** Backend rejects trusted places under this radius: indoor GPS error alone would fire false events. */
const MIN_PLACE_RADIUS_M = 80;
const PLACE_COLOR = "#0F6B5C";
const BOUNDARY_COLOR = "#D97706";
/** Metres either side of a road. GPS is often 10-30 m off, so nothing narrower than 50 m. */
const ROAD_WIDTHS = [50, 100, 150, 200, 300];
/** What the road service takes in one request. */
const MAX_ROAD_POINTS = 25;
/** An area made from a road has hundreds of corners: dots on all of them would hide the map. */
const MAX_VERTEX_DOTS = 40;

interface Props {
  /** Decides the form: a trusted place is always a circle with a type; a boundary can be any shape. */
  kind: GeofenceKind;
  /** Present when editing; the form starts from it and the map frames it. */
  initial?: GeofenceView;
  /** For a new zone: where to put it (e.g. a person's current position) - the map opens there and a circle is centred on it. */
  start?: LatLng;
  onSubmit: (req: GeofenceCreate) => Promise<unknown>;
  onCancel: () => void;
}

export function GeofenceEditor({ kind, initial, start, onSubmit, onCancel }: Props) {
  const { t, locale } = useLocale();
  const isPlace = kind === "TRUSTED_PLACE";
  const minRadius = isPlace ? MIN_PLACE_RADIUS_M : 10;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const polygonRef = useRef<L.Polygon | null>(null);
  const centerMarkerRef = useRef<L.Marker | null>(null);
  const vertexMarkersRef = useRef<L.Marker[]>([]);

  const [placeType, setPlaceType] = useState<PlaceType>(initial?.placeType ?? "HOME");
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<GeofenceType>(isPlace ? "CIRCLE" : initial?.type ?? "CIRCLE");
  const [notifyOn, setNotifyOn] = useState<GeofenceNotifyOn>(initial?.notifyOn ?? "BOTH");
  const [color, setColor] = useState(initial?.color ?? (isPlace ? PLACE_COLOR : BOUNDARY_COLOR));
  const [center, setCenter] = useState<LatLng | null>(initial?.center ?? start ?? null);
  const [radiusM, setRadiusM] = useState<number>(initial?.radiusM ?? (isPlace ? 150 : 200));
  const [polygon, setPolygon] = useState<LatLng[]>(initial?.polygon ?? []);
  // "Along a road": the tapped points are followed by road and saved as the area around that road.
  // It is stored as a polygon, so an existing one opens as a polygon; choosing this shape again
  // draws a new road.
  const [alongRoad, setAlongRoad] = useState(false);
  const [roadTaps, setRoadTaps] = useState<LatLng[]>([]);
  const [roadMode, setRoadMode] = useState<RouteMode>("VEHICLE");
  const [roadWidth, setRoadWidth] = useState(100);
  const corridor = useRoadCorridor(alongRoad, roadTaps, roadMode, roadWidth);
  const shownPolygon = alongRoad ? corridor.polygon : polygon;
  // A new place is named after its type ("Home") until the user types something else.
  const nameTouched = useRef(!!initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Address search: some places are hard to find by panning; a hit moves the map and, for a
  // circle, drops the pin there. The chosen label is saved as the zone's address.
  const [searchQ, setSearchQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodeResult[] | null>(null);
  /** Set when a result was just picked, so the box's new text does not start another search. */
  const searchPicked = useRef(false);
  const [address, setAddress] = useState<string | null>(initial?.address ?? null);
  // With alerts off the zone tells nobody anything (a customer saved a place like that and
  // reported "geofence not working"), so that state must be confirmed before it is saved.
  const alertsOff = notifyOn === "NONE";
  const [silentOk, setSilentOk] = useState(false);
  useEffect(() => {
    if (!alertsOff) setSilentOk(false);
  }, [alertsOff]);

  const canSave = useMemo(() => {
    const hasName = !!name.trim();
    const circleOk = type === "CIRCLE" ? (center !== null && radiusM >= minRadius) : true;
    const polygonOk = type === "POLYGON" ? (shownPolygon.length >= 3) : true;
    return hasName && (type === "CIRCLE" ? circleOk : polygonOk) && (!alertsOff || silentOk);
  }, [name, type, center, radiusM, shownPolygon, minRadius, alertsOff, silentOk]);

  useEffect(() => {
    if (isPlace && !nameTouched.current) setName(t(`place.type.${placeType}` as StringKey));
  }, [isPlace, placeType, t]);

  // Init map
  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;

    const map = L.map(containerRef.current, {
      center: DHAKA_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: true,
    });

    createBaseLayer().then((layer) => {
      if (mapRef.current === map) layer.addTo(map);
    });

    map.zoomControl.setPosition('bottomright');
    mapRef.current = map;
    // Editing: frame the existing zone instead of opening on the city.
    if (initial?.center && initial.radiusM) {
      map.fitBounds(L.latLng(initial.center.lat, initial.center.lng).toBounds(initial.radiusM * 3));
    } else if (start) {
      map.setView([start.lat, start.lng], 17);
    } else if (initial && initial.polygon.length >= 3) {
      map.fitBounds(L.latLngBounds(initial.polygon.map((p) => [p.lat, p.lng] as [number, number])), {
        padding: [40, 40],
      });
    }
    // The editor mounts as an overlay whose panes settle after first paint; without
    // re-measuring, Leaflet lays tiles out for a stale size (torn tiles, wrong centre).
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(containerRef.current);
    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      ro.disconnect();
      centerMarkerRef.current?.remove();
      centerMarkerRef.current = null;
      for (const m of vertexMarkersRef.current) m.remove();
      vertexMarkersRef.current = [];
      circleRef.current?.remove();
      polygonRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
    // Mount-only: `initial` is the snapshot the editor was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Click handler — depends on current type
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onClick = (e: L.LeafletMouseEvent) => {
      const ll = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (type === "CIRCLE") {
        setCenter(ll);
        // The pin was moved by hand: the searched address no longer describes it.
        setAddress(null);
      } else if (alongRoad) {
        setRoadTaps((prev) => (prev.length < MAX_ROAD_POINTS ? [...prev, ll] : prev));
      } else {
        setPolygon((prev) => [...prev, ll]);
      }
    };

    map.on("click", onClick);

    return () => {
      map.off("click", onClick);
    };
  }, [type, alongRoad]);

  // Render circle preview
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Remove old circle
    circleRef.current?.remove();
    centerMarkerRef.current?.remove();

    if (type === "CIRCLE" && center) {
      // Draw circle
      const circle = L.circle([center.lat, center.lng], {
        radius: radiusM,
        color: color,
        fillColor: color,
        fillOpacity: 0.2,
        weight: 2,
      }).addTo(map);
      circleRef.current = circle;

      // Center marker
      const centerIcon = L.divIcon({
        html: `<div style="width:12px;height:12px;border-radius:50%;background:${color};border:2px solid #0A1928;"></div>`,
        className: '',
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      });
      centerMarkerRef.current = L.marker([center.lat, center.lng], { icon: centerIcon }).addTo(map);
    }
  }, [type, center, radiusM, color]);

  // Render polygon preview + vertex markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Remove old polygon and markers
    polygonRef.current?.remove();
    for (const m of vertexMarkersRef.current) m.remove();
    vertexMarkersRef.current = [];

    if (type === "POLYGON" && shownPolygon.length > 0) {
      const coords = shownPolygon.map((p) => [p.lat, p.lng] as [number, number]);

      if (shownPolygon.length >= 3) {
        // Draw polygon
        const poly = L.polygon(coords, {
          color: color,
          fillColor: color,
          fillOpacity: 0.2,
          weight: 2,
        }).addTo(map);
        polygonRef.current = poly;
      } else {
        // Draw polyline for incomplete polygon
        const line = L.polyline(coords, {
          color: color,
          weight: 2,
        }).addTo(map);
        polygonRef.current = line as unknown as L.Polygon;
      }

      // Vertex markers
      (alongRoad || shownPolygon.length > MAX_VERTEX_DOTS ? [] : shownPolygon).forEach((p) => {
        const vertexIcon = L.divIcon({
          html: `<div style="width:8px;height:8px;border-radius:50%;background:${color};border:1.5px solid #0A1928;"></div>`,
          className: '',
          iconSize: [8, 8],
          iconAnchor: [4, 4],
        });
        const m = L.marker([p.lat, p.lng], { icon: vertexIcon }).addTo(map);
        vertexMarkersRef.current.push(m);
      });
    }
  }, [type, shownPolygon, alongRoad, color]);

  // The road itself and the points tapped on it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !alongRoad) return;
    const layer = L.layerGroup().addTo(map);
    const line = corridor.road?.path ?? roadTaps;
    if (line.length >= 2) {
      L.polyline(line.map((p) => [p.lat, p.lng] as [number, number]), {
        color,
        weight: 4,
        dashArray: corridor.road?.roads ? undefined : "8 8",
        interactive: false,
      }).addTo(layer);
    }
    roadTaps.forEach((p, i) => {
      L.marker([p.lat, p.lng], {
        interactive: false,
        icon: L.divIcon({
          className: "",
          iconSize: [24, 24],
          iconAnchor: [12, 12],
          html: `<div style="width:24px;height:24px;border-radius:50%;background:${color};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:600 12px/1 sans-serif">${i + 1}</div>`,
        }),
      }).addTo(layer);
    });
    return () => {
      layer.remove();
    };
  }, [alongRoad, corridor.road, roadTaps, color]);

  // Search as you type, once the typing pauses; an answer to an older query is dropped.
  useEffect(() => {
    if (searchPicked.current) {
      searchPicked.current = false;
      return;
    }
    const q = searchQ.trim();
    if (q.length < SEARCH_MIN_CHARS) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchAddress(q, mapRef.current?.getBounds(), locale, controller.signal);
        if (!controller.signal.aborted) setSearchResults(results);
      } catch {
        if (!controller.signal.aborted) setSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQ, locale]);

  const pickResult = (r: GeocodeResult) => {
    const map = mapRef.current;
    searchPicked.current = true;
    setSearchResults(null);
    setSearchQ(r.label.split(",").slice(0, 2).join(",").trim());
    if (map) map.setView([r.lat, r.lng], Math.max(map.getZoom(), 17), { animate: true });
    if (type === "CIRCLE") {
      setCenter({ lat: r.lat, lng: r.lng });
      setAddress(r.label);
    }
  };

  const handleSubmit = async () => {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      const req: GeofenceCreate = {
        name: name.trim(),
        type,
        notifyOn,
        color,
        kind,
        ...(address ? { address } : {}),
        ...(isPlace ? { placeType } : {}),
        ...(type === "CIRCLE"
          ? { center: center!, radiusM }
          : { polygon: shownPolygon }),
      };
      await onSubmit(req);
    } catch (err) {
      setError(extractError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2400] flex flex-col bg-white md:flex-row">
      <div className="flex max-h-[45vh] w-full shrink-0 flex-col gap-3 overflow-y-auto border-b border-surface-300 p-4 md:max-h-none md:w-80 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between">
          <div className="font-display text-[17px] font-semibold">
            {isPlace ? t(initial ? "place.edit" : "place.add") : t(initial ? "geo.edit" : "geo.new")}
          </div>
          <button type="button" className="btn-icon text-[20px]" aria-label={t("common.cancel")} onClick={onCancel}>
            ×
          </button>
        </div>

        {isPlace && (
          <fieldset>
            <legend className="mb-1.5 block text-[14px] text-ink-500">{t("place.kind")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {PLACE_TYPES.map((pt) => (
                <button
                  key={pt}
                  type="button"
                  aria-pressed={pt === placeType}
                  onClick={() => setPlaceType(pt)}
                  className={`min-h-[40px] rounded-md border px-3 text-left text-[14px] font-semibold transition ${
                    pt === placeType
                      ? "border-sun-400 bg-sun-400 text-ink-900"
                      : "border-surface-300 bg-white text-ink-700 hover:bg-surface-50"
                  }`}
                >
                  {t(`place.type.${pt}` as StringKey)}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <label className="text-[15px]">
          <span className="mb-1 block text-[14px] text-ink-400">{t("geo.name")}</span>
          <input
            type="text"
            className="input"
            value={name}
            onChange={(e) => {
              nameTouched.current = true;
              setName(e.target.value);
            }}
            autoFocus={!isPlace}
          />
        </label>

        {!isPlace && (
        <label className="text-[15px]">
          <span className="mb-1 block text-[14px] text-ink-400">{t("geo.shape")}</span>
          <select
            className="input"
            value={alongRoad ? "ROAD" : type}
            onChange={(e) => {
              const road = e.target.value === "ROAD";
              const next = road ? "POLYGON" : (e.target.value as GeofenceType);
              setAlongRoad(road);
              if (!road) setRoadTaps([]);
              setType(next);
              if (next === "CIRCLE") setPolygon([]);
              else setCenter(null);
            }}
          >
            <option value="CIRCLE">{t("geo.circle")}</option>
            <option value="POLYGON">{t("geo.polygon")}</option>
            <option value="ROAD">{t("geo.road")}</option>
          </select>
        </label>
        )}

        {alongRoad && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {(["VEHICLE", "WALK"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={roadMode === m}
                  onClick={() => setRoadMode(m)}
                  className={`min-h-[40px] rounded-md border px-2 text-[14px] font-semibold transition ${
                    roadMode === m
                      ? "border-sun-400 bg-sun-400 text-ink-900"
                      : "border-surface-300 bg-white text-ink-700 hover:bg-surface-50"
                  }`}
                >
                  {t(m === "WALK" ? "route.walk" : "route.vehicle")}
                </button>
              ))}
            </div>
            <label className="text-[15px]">
              <span className="mb-1 block text-[14px] text-ink-500">{t("geo.roadWidth")}</span>
              <select className="input" value={roadWidth} onChange={(e) => setRoadWidth(Number(e.target.value))}>
                {ROAD_WIDTHS.map((w) => (
                  <option key={w} value={w}>
                    {formatNumber(w, locale)} {t("geo.unitM")}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        {type === "CIRCLE" && (
          <label className="text-[15px]">
            <span className="mb-1 block text-[14px] text-ink-400">{isPlace ? t("place.size") : t("geo.radius")}</span>
            <input
              type="number"
              className="input"
              min={minRadius}
              step={10}
              value={radiusM}
              onChange={(e) => setRadiusM(Math.max(0, Number(e.target.value) || 0))}
              onBlur={() => setRadiusM((r) => Math.max(minRadius, r))}
            />
            {isPlace && <span className="mt-1 block text-[13px] text-ink-500">{t("place.sizeHint")}</span>}
          </label>
        )}

        {isPlace ? (
          <fieldset>
            <legend className="mb-1.5 block text-[14px] text-ink-500">{t("place.tellMe")}</legend>
            <div className="flex gap-4">
              {(["ENTER", "EXIT"] as const).map((side) => {
                const on = notifyOn === "BOTH" || notifyOn === side;
                return (
                  <label key={side} className="flex min-h-[40px] cursor-pointer items-center gap-2 text-[15px] text-ink-800">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-brand-500"
                      checked={on}
                      onChange={() => {
                        const arrive = side === "ENTER" ? !on : notifyOn === "BOTH" || notifyOn === "ENTER";
                        const leave = side === "EXIT" ? !on : notifyOn === "BOTH" || notifyOn === "EXIT";
                        setNotifyOn(arrive && leave ? "BOTH" : arrive ? "ENTER" : leave ? "EXIT" : "NONE");
                      }}
                    />
                    {t(side === "ENTER" ? "place.arrive" : "place.leave")}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <label className="text-[15px]">
            <span className="mb-1 block text-[14px] text-ink-400">{t("geo.notifyOn")}</span>
            <select
              className="input"
              value={notifyOn}
              onChange={(e) => setNotifyOn(e.target.value as GeofenceNotifyOn)}
            >
              <option value="ENTER">{t("geo.notifyEnter")}</option>
              <option value="EXIT">{t("geo.notifyExit")}</option>
              <option value="BOTH">{t("geo.notifyBoth")}</option>
              <option value="NONE">{t("geo.notifyNone")}</option>
            </select>
          </label>
        )}

        {alertsOff && (
          <div className="rounded-lg border border-alarm-amber/60 bg-sun-100 p-3 text-[14px] text-ink-900" role="alert">
            <p className="font-semibold">{t("place.alertsOffWarning")}</p>
            <label className="mt-2 flex min-h-[40px] cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-brand-500"
                checked={silentOk}
                onChange={(e) => setSilentOk(e.target.checked)}
              />
              {t("place.alertsOffConfirm")}
            </label>
          </div>
        )}

        <label className="text-[15px]">
          <span className="mb-1 block text-[14px] text-ink-400">{t("geo.color")}</span>
          <input
            type="color"
            className="h-8 w-full cursor-pointer rounded border border-surface-300/30 bg-surface-100"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>

        <div className="rounded border border-dashed border-surface-300/30 p-2 text-[14px] text-ink-400">
          {alongRoad ? t("geo.roadClick") : isPlace ? t("place.clickMap") : type === "CIRCLE" ? t("geo.clickToSetCenter") : t("geo.clickToAddVertex")}
        </div>

        {alongRoad && roadTaps.length > 0 && (
          <div className="space-y-2 text-[14px] text-ink-700" aria-live="polite">
            <div>
              {corridor.busy
                ? t("route.snapping")
                : corridor.road && !corridor.road.roads
                  ? t("route.straight")
                  : corridor.road
                    ? t("route.length").replace("{km}", formatNumber(corridor.road.lengthM / 1000, locale, { maximumFractionDigits: 1 }))
                    : null}
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost flex-1 text-[14px]" onClick={() => setRoadTaps((prev) => prev.slice(0, -1))}>
                {t("route.undo")}
              </button>
              <button type="button" className="btn-ghost flex-1 text-[14px]" onClick={() => setRoadTaps([])}>
                {t("route.clear")}
              </button>
            </div>
          </div>
        )}
        {alongRoad && corridor.error && <div className="text-[14px] text-alarm-red">{corridor.error}</div>}

        {type === "POLYGON" && !alongRoad && polygon.length > 0 && (
          <button
            type="button"
            className="btn-ghost text-[14px]"
            onClick={() => setPolygon((prev) => prev.slice(0, -1))}
          >
            {t("geo.undoVertex").replace("{n}", formatNumber(polygon.length, locale))}
          </button>
        )}

        {error && <div className="text-[14px] text-alarm-red">{error}</div>}

        {/* Phones: the form scrolls in the top half of the screen, so keep Save in view. */}
        <div className="sticky bottom-0 -mx-4 -mb-4 mt-auto flex gap-2 border-t border-surface-200 bg-white px-4 py-3 md:static md:m-0 md:mt-auto md:border-0 md:p-0">
          <button type="button" className="btn-ghost flex-1" onClick={onCancel}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="btn-primary flex-1"
            disabled={!canSave || busy}
            onClick={handleSubmit}
          >
            {busy ? t("common.loading") : t("common.save")}
          </button>
        </div>
      </div>

      <div className="relative min-h-[240px] flex-1 bg-white md:min-h-[400px]">
        <div ref={containerRef} className="absolute inset-0" style={{ width: "100%", height: "100%" }} />

        <div className="absolute left-3 right-3 top-3 z-[1000] sm:right-auto sm:w-[380px]">
          <div className="flex overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-surface-300">
            <input
              type="search"
              className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[15px] text-ink-900 placeholder:text-ink-400 focus:outline-none"
              placeholder={t("geo.searchAddress")}
              aria-label={t("geo.searchAddress")}
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (searchResults?.length) pickResult(searchResults[0]);
                }
                if (e.key === "Escape") setSearchResults(null);
              }}
            />
            <span className="flex items-center px-3 text-[13px] text-ink-500">{searching ? t("common.loading") : ""}</span>
          </div>
          {searchResults && (
            <ul className="mt-1 max-h-60 overflow-y-auto rounded-xl bg-white py-1 shadow-lg ring-1 ring-surface-300">
              {searchResults.length === 0 && <li className="px-3 py-2 text-[14px] text-ink-500">{t("geo.searchNone")}</li>}
              {searchResults.map((r) => (
                <li key={`${r.lat},${r.lng}`}>
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left text-[14px] text-ink-800 hover:bg-surface-100"
                    onClick={() => pickResult(r)}
                  >
                    {r.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!searchResults && (
            <p className="mt-1 inline-block rounded-md bg-white/90 px-2 py-0.5 text-[13px] text-ink-700 shadow-sm">{t("geo.searchHint")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
