import L from "leaflet";
import type { TrackPosition } from "@/lib/playback";

/** Share of the map, on each side, in which the marker makes the map follow. */
const FOLLOW_MARGIN = 0.2;
const PAN_S = 0.6;

/**
 * The arrow that travels along the route during playback. `place` is called for every frame, so
 * it only touches the marker's position and, on a new stretch, its heading.
 */
export function createPlaybackMarker(map: L.Map) {
  const marker = L.marker([0, 0], {
    interactive: false,
    keyboard: false,
    zIndexOffset: 1000,
    icon: L.divIcon({
      className: "",
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      html:
        '<div data-arrow style="width:32px;height:32px;transition:transform .2s linear">' +
        '<svg width="32" height="32" viewBox="0 0 32 32" style="display:block;filter:drop-shadow(0 1px 3px rgba(11,46,40,.45))">' +
        '<circle cx="16" cy="16" r="14" fill="#0F6B5C" stroke="#fff" stroke-width="2.5"/>' +
        '<path d="M16 7 L22.5 23 L16 19.3 L9.5 23 Z" fill="#FFC857"/></svg></div>',
    }),
  });
  let angle = 0;
  let course: number | null = null;
  let zooming = false;
  let lastPan = 0;
  let at: TrackPosition | null = null;

  const onZoomStart = () => {
    zooming = true;
  };
  const onZoomEnd = () => {
    zooming = false;
    if (at) marker.setLatLng([at.lat, at.lng]);
  };
  map.on("zoomstart", onZoomStart);
  map.on("zoomend", onZoomEnd);

  return {
    place(pos: TrackPosition | null, follow: boolean) {
      at = pos;
      if (!pos) {
        marker.remove();
        return;
      }
      if (!map.hasLayer(marker)) {
        marker.setLatLng([pos.lat, pos.lng]).addTo(map);
        course = null;
      } else if (!zooming) {
        // Leaflet animates markers itself during a zoom; moving one then makes it jump.
        marker.setLatLng([pos.lat, pos.lng]);
      }
      if (pos.course !== course) {
        course = pos.course;
        // The short way round: 350 -> 10 degrees turns by 20, not back by 340.
        angle += ((((course - angle) % 360) + 540) % 360) - 180;
        const el = marker.getElement()?.querySelector<HTMLElement>("[data-arrow]");
        if (el) el.style.transform = `rotate(${angle}deg)`;
      }
      if (zooming) return;
      const size = map.getSize();
      const p = map.latLngToContainerPoint([pos.lat, pos.lng]);
      const outside =
        p.x < size.x * FOLLOW_MARGIN ||
        p.x > size.x * (1 - FOLLOW_MARGIN) ||
        p.y < size.y * FOLLOW_MARGIN ||
        p.y > size.y * (1 - FOLLOW_MARGIN);
      const now = performance.now();
      if (follow && outside && now - lastPan > PAN_S * 1000) {
        lastPan = now;
        map.panTo([pos.lat, pos.lng], { animate: true, duration: PAN_S, easeLinearity: 0.5 });
      }
    },
    remove() {
      map.off("zoomstart", onZoomStart);
      map.off("zoomend", onZoomEnd);
      marker.remove();
    },
  };
}

export type PlaybackMarker = ReturnType<typeof createPlaybackMarker>;
