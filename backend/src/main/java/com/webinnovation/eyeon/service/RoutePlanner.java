package com.webinnovation.eyeon.service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Splits a day's positions into the pieces the map draws (pure, unit-tested):
 * <ul>
 *   <li>{@code TRACK} - consecutive GPS fixes at most {@link #MAX_TRACK_GAP} apart: drawn solid,
 *       and snapped to the road when the person was moving;</li>
 *   <li>{@code ESTIMATE} - a step to or from a Wi-Fi estimate, or across a silence longer than
 *       {@link #MAX_TRACK_GAP}: drawn dashed, because nobody knows the exact path there.</li>
 * </ul>
 * Points within {@link #MIN_STEP_M} of the previous one are dropped (indoor jitter), and a
 * TRACK piece longer than {@link #CHUNK} points is cut so each piece fits one map-matching call.
 *
 * <p>A single position that leaves a spot and is back within {@link #SPIKE_RETURN_M} of it by the
 * next position, at most {@link #SPIKE_MAX} later, is dropped as well (2026-12-25). A watch lying on a
 * table reports a weak indoor GPS fix (4-5 satellites, 30-116 m off) or a coarse Wi-Fi answer
 * between two good Wi-Fi positions; each one drew a line out and back, and after a few hours the
 * map showed a star of dashed lines around someone who had not moved. Steps between GPS fixes of
 * one track are never dropped. Someone located by Wi-Fi who really goes out and comes back the
 * same way within four minutes loses the far end of that line (one or two reports); the stored
 * positions are untouched.
 */
public final class RoutePlanner {

    public static final double MIN_STEP_M = 15;
    public static final Duration MAX_TRACK_GAP = Duration.ofSeconds(120);
    public static final int CHUNK = 80;
    /** An estimate with a larger error than this is coarse, see {@link #coarseAround}. */
    public static final int COARSE_M = 50;
    /** A position is a spike when its neighbours lie within this of each other... */
    public static final double SPIKE_RETURN_M = 30;
    /** ...and the one after it follows within this (the one before may have lain there for hours). */
    public static final Duration SPIKE_MAX = Duration.ofMinutes(4);

    private RoutePlanner() {}

    /** @param gps true for a satellite fix, false for a Wi-Fi / cell estimate */
    public record Pt(Instant ts, double lat, double lng, int speedKmh, boolean gps) {}

    public enum Kind { TRACK, ESTIMATE }

    public record Piece(Kind kind, List<Pt> points) {
        public Instant from() { return points.get(0).ts(); }
        public Instant to() { return points.get(points.size() - 1).ts(); }

        /** Median reported speed, which decides whether and how the piece is snapped. */
        public int medianSpeedKmh() {
            int[] s = points.stream().mapToInt(Pt::speedKmh).sorted().toArray();
            return s.length == 0 ? 0 : s[s.length / 2];
        }
    }

    public static List<Piece> plan(List<Pt> raw) {
        List<Pt> pts = spaced(raw);
        // Dropping a spike can leave two more points that are one spot, or uncover the next spike.
        for (int pass = 0; pass < 8; pass++) {
            List<Pt> kept = withoutSpikes(pts);
            if (kept.size() == pts.size()) break;
            pts = spaced(kept);
        }
        List<Piece> out = new ArrayList<>();
        if (pts.size() < 2) return out;
        Kind kind = null;
        List<Pt> cur = new ArrayList<>();
        for (int i = 1; i < pts.size(); i++) {
            Pt a = pts.get(i - 1), b = pts.get(i);
            Kind k = tracked(a, b) ? Kind.TRACK : Kind.ESTIMATE;
            if (k != kind || (k == Kind.TRACK && cur.size() >= CHUNK)) {
                if (kind != null) out.add(new Piece(kind, cur));
                cur = new ArrayList<>();
                cur.add(a);
                kind = k;
            }
            cur.add(b);
        }
        out.add(new Piece(kind, cur));
        return out;
    }

    /** The points at least {@link #MIN_STEP_M} from the one kept before them. */
    private static List<Pt> spaced(List<Pt> raw) {
        List<Pt> pts = new ArrayList<>();
        for (Pt p : raw) {
            Pt prev = pts.isEmpty() ? null : pts.get(pts.size() - 1);
            if (prev == null || meters(prev, p) >= MIN_STEP_M) pts.add(p);
        }
        return pts;
    }

    /** Without the points whose neighbours are one spot: there and back within one report. */
    private static List<Pt> withoutSpikes(List<Pt> pts) {
        if (pts.size() < 3) return pts;
        List<Pt> out = new ArrayList<>();
        out.add(pts.get(0));
        for (int i = 1; i < pts.size() - 1; i++) {
            Pt a = out.get(out.size() - 1), b = pts.get(i + 1);
            Pt p = pts.get(i);
            // Never inside a GPS track (a tracked step on both sides): there every fix is a measurement
            // of the way taken, and a road walked out and back would be eaten from its far end inwards.
            // The last fix of a track is not protected: two weak indoor fixes 100 s apart are a
            // "track" too, and the second one, back at the spot by the next Wi-Fi position, is a spike.
            boolean spike = !(tracked(a, p) && tracked(p, b)) && meters(a, b) <= SPIKE_RETURN_M
                    && Duration.between(p.ts(), b.ts()).compareTo(SPIKE_MAX) <= 0;
            if (!spike) out.add(pts.get(i));
        }
        out.add(pts.get(pts.size() - 1));
        return out;
    }

    /**
     * True for a Wi-Fi / cell estimate coarser than {@link #COARSE_M} whose accuracy circle contains
     * the last point drawn: it does not say the person left that point, so it is not drawn. The
     * geolocation service answers some scans of an unmoved watch with one fixed point 91 m away and
     * "accuracy 195 m", for up to four minutes at a time (2026-12-25).
     */
    public static boolean coarseAround(Pt last, double lat, double lng, Integer accuracyM) {
        return last != null && accuracyM != null && accuracyM > COARSE_M
                && StayDetector.meters(last.lat(), last.lng(), lat, lng) <= accuracyM;
    }

    /** Two GPS fixes close enough in time that the line between them is the way taken. */
    private static boolean tracked(Pt a, Pt b) {
        return a.gps() && b.gps() && Duration.between(a.ts(), b.ts()).compareTo(MAX_TRACK_GAP) <= 0;
    }

    private static double meters(Pt a, Pt b) {
        return StayDetector.meters(a.lat(), a.lng(), b.lat(), b.lng());
    }
}
