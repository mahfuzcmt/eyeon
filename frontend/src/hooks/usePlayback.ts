"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { paceOf, positionAt, type Track, type TrackPosition } from "@/lib/playback";

/** The clock and the slider need no more than this; the marker itself moves every frame. */
const UI_EVERY_MS = 120;
/** After a pause of the page (hidden tab, slow frame) carry on from where it was, do not leap. */
const MAX_FRAME_MS = 100;

/**
 * Plays a track. `onFrame` is called for every animation frame (and after a seek) and must move
 * the marker directly: sending each frame through React state would make the movement uneven.
 */
export function usePlayback(
  track: Track,
  speed: number,
  onFrame: (pos: TrackPosition | null, playing: boolean) => void,
) {
  const [distance, setDistance] = useState(0);
  const [playing, setPlaying] = useState(false);
  const at = useRef(0);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;

  // A new route starts at its beginning.
  useEffect(() => {
    at.current = 0;
    setDistance(0);
    setPlaying(false);
    frameRef.current(positionAt(track, 0), false);
  }, [track]);

  useEffect(() => {
    if (!playing || track.total === 0) return;
    let last = performance.now();
    let lastUi = last;
    let id = requestAnimationFrame(function step(now: number) {
      const dt = Math.min(MAX_FRAME_MS, Math.max(0, now - last));
      last = now;
      at.current = Math.min(track.total, at.current + (paceOf(track, speedRef.current) * dt) / 1000);
      frameRef.current(positionAt(track, at.current), true);
      const done = at.current >= track.total;
      if (done || now - lastUi >= UI_EVERY_MS) {
        lastUi = now;
        setDistance(at.current);
      }
      if (done) setPlaying(false);
      else id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, track]);

  /** Jump to a distance; playback stops there. */
  const seek = useCallback(
    (d: number) => {
      at.current = Math.min(track.total, Math.max(0, d));
      setPlaying(false);
      setDistance(at.current);
      frameRef.current(positionAt(track, at.current), false);
    },
    [track],
  );

  /** Play / pause; at the end it starts over. */
  const toggle = useCallback(() => {
    if (track.total === 0) return;
    if (!playing && at.current >= track.total) {
      at.current = 0;
      setDistance(0);
    } else {
      setDistance(at.current);
    }
    setPlaying(!playing);
  }, [playing, track]);

  return { distance, playing, seek, toggle };
}
