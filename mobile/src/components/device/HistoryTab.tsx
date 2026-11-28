import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { alarmsForDevice, deviceActivity, locationHistory } from "@/api/endpoints";
import { extractError } from "@/api/client";
import WebMap, { MapPoint } from "@/components/WebMap";
import DateRangePicker from "@/components/device/DateRangePicker";
import { EmptyState, Loading } from "@/ui";
import { fmtDistance, fmtDuration, fmtTime } from "@/format";
import { presetRange, type DateRange } from "@/dateRange";
import { useI18n, type StringKey } from "@/i18n";
import { colors, radius, space } from "@/theme";
import type { ActivitySummary, AlarmView, LocationView } from "@/types";

const SPEEDS = [1, 2, 4, 8] as const;
/** The events that tell the story of a day. */
const TIMELINE_TYPES = new Set(["PLACE_ARRIVED", "PLACE_LEFT", "GEOFENCE_EXIT", "GEOFENCE_ENTER", "SOS"]);

/**
 * "Where were they all day": the whole range as one route with playback, and under it a
 * plain-language timeline (arrived at School, left School ...). EyeOn has no trips.
 */
/** Points this close to the previous kept one are standing-still jitter, not travel (same rule as the web map). */
const MIN_STEP_M = 15;

function metersBetween(a: LocationView, b: LocationView): number {
  const toR = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * toR;
  const dLng = (b.longitude - a.longitude) * toR;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * toR) * Math.cos(b.latitude * toR) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

/** Without this a tracker lying still drew a scribble of 10-40 m spikes on the playback. */
function dropJitter(points: LocationView[]): LocationView[] {
  const out: LocationView[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && metersBetween(last, p) < MIN_STEP_M) continue;
    out.push(p);
  }
  return out;
}

export default function HistoryTab({ imei }: { imei: string }) {
  const { t, locale } = useI18n();
  const [range, setRange] = useState<DateRange>(() => presetRange("today"));
  const [pickerOpen, setPickerOpen] = useState(false);

  const [points, setPoints] = useState<LocationView[]>([]);
  const [events, setEvents] = useState<AlarmView[]>([]);
  const [activity, setActivity] = useState<ActivitySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    setSelectedId(null);
    setPlaying(false);
    glide.current = null;
    setIdx(0);
    (async () => {
      try {
        const [pts, alarms, act] = await Promise.all([
          locationHistory(imei, range.fromIso, range.toIso),
          alarmsForDevice(imei, range.fromIso, range.toIso),
          deviceActivity(imei, range.fromIso, range.toIso),
        ]);
        if (!mounted) return;
        setPoints(dropJitter(pts.filter((p) => p.valid).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))));
        setEvents(alarms.filter((a) => TIMELINE_TYPES.has(a.type)).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts)));
        setActivity(act);
      } catch (e) {
        if (!mounted) return;
        setError(extractError(e).message);
        setPoints([]);
        setEvents([]);
        setActivity(null);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [imei, range]);

  /** Metres travelled up to each point. */
  const cum = useMemo(() => {
    const out = [0];
    for (let i = 1; i < points.length; i++) out.push(out[i - 1] + metersBetween(points[i - 1], points[i]));
    return out;
  }, [points]);

  // One step of the player covers the same distance each time (the whole route in about 150
  // steps), not the same number of points: points lie 15 m apart on foot and hundreds of metres
  // apart in a vehicle, so stepping by points made the arrow crawl and then leap. The map moves
  // the arrow along the line for the length of a step, so steps need not be short to look
  // smooth: faster speeds cover more ground per step at the same pace of 300 ms instead of ever
  // shorter ticks (8x was a re-render and a message to the map every 75 ms, and still a jump
  // each time).
  const tickMs = speed === 1 ? 600 : 300;
  const stepM = Math.max(15, (cum[cum.length - 1] ?? 0) / 150) * (speed <= 2 ? 1 : speed / 2);
  /** Set by a step of the player: where the arrow glides from, and for how long. */
  const glide = useRef<{ from: number; ms: number } | null>(null);
  /** Any other change of position (seek, jump, start) is a jump, not a glide. */
  const jump = (i: number) => {
    glide.current = null;
    setIdx(i);
  };

  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (timer.current) clearInterval(timer.current);
    if (!playing || points.length === 0) return;
    timer.current = setInterval(() => {
      setIdx((prev) => {
        const last = points.length - 1;
        let next = Math.min(prev + 1, last);
        while (next < last && cum[next] - cum[prev] < stepM) next++;
        glide.current = { from: prev, ms: tickMs };
        if (next >= points.length - 1) setPlaying(false);
        return next;
      });
    }, tickMs);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [playing, tickMs, stepM, cum, points.length]);

  const route = useMemo<[number, number][]>(() => points.map((p) => [p.longitude, p.latitude]), [points]);
  const cur = points[idx];
  // While playing, keep the marker in view (pan only, the user's zoom is kept).
  const follow = useMemo(
    () => (playing && cur ? { lat: cur.latitude, lng: cur.longitude } : null),
    [playing, cur],
  );
  const [barW, setBarW] = useState(1);
  const seek = (e: GestureResponderEvent) => {
    if (points.length < 2) return;
    const f = Math.min(1, Math.max(0, e.nativeEvent.locationX / barW));
    jump(Math.round(f * (points.length - 1)));
  };

  const moving = useMemo<MapPoint | null>(() => {
    const p = points[idx];
    if (!p) return null;
    const at: MapPoint = { lat: p.latitude, lng: p.longitude, course: p.course };
    const g = glide.current;
    if (!g || g.from >= idx) return at;
    return { ...at, ms: g.ms, path: points.slice(g.from + 1, idx + 1).map((q) => [q.latitude, q.longitude]) };
  }, [points, idx]);

  /** Move the playback marker to the point closest in time to a timeline event. */
  function jumpTo(ev: AlarmView) {
    setSelectedId(ev.id);
    setPlaying(false);
    if (points.length === 0) return;
    const target = Date.parse(ev.ts);
    let best = 0;
    let bestGap = Infinity;
    points.forEach((p, i) => {
      const gap = Math.abs(Date.parse(p.ts) - target);
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    });
    jump(best);
  }

  return (
    <>
    <FlatList
      style={styles.screen}
      data={events}
      keyExtractor={(e) => e.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.header}>
          <Pressable style={styles.rangeBtn} onPress={() => setPickerOpen(true)}>
            <Text style={styles.rangeBtnText}>📅  {range.label}</Text>
            <Text style={styles.rangeBtnHint}>{t("hist.change")} ▾</Text>
          </Pressable>
          <View style={styles.mapBox}>
            <WebMap route={route} moving={moving} fitRoute follow={follow} />
          </View>
          {points.length > 0 ? (
            <View style={styles.player}>
              <View style={styles.playerTop}>
                <Text style={styles.playTime}>{fmtTime(cur?.ts, locale === "bn")}</Text>
                <Text style={styles.playSpeed}>{cur ? `${cur.speed} ${t("veh.kmh")}` : ""}</Text>
              </View>
              <View
                style={styles.seekHit}
                onLayout={(e) => setBarW(Math.max(1, e.nativeEvent.layout.width))}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(e) => {
                  setPlaying(false);
                  seek(e);
                }}
                onResponderMove={seek}
                onResponderTerminationRequest={() => false}
                accessibilityRole="adjustable"
                accessibilityLabel={t("play.title")}
              >
                <View style={styles.seekTrack}>
                  <View style={[styles.seekFill, { width: `${points.length > 1 ? (idx / (points.length - 1)) * 100 : 0}%` }]} />
                </View>
                <View
                  style={[styles.seekKnob, { left: `${points.length > 1 ? (idx / (points.length - 1)) * 100 : 0}%` }]}
                  pointerEvents="none"
                />
              </View>
              <View style={styles.playerTop}>
                <Text style={styles.edgeTime}>{fmtTime(points[0]?.ts, locale === "bn")}</Text>
                <Text style={styles.edgeTime}>{fmtTime(points[points.length - 1]?.ts, locale === "bn")}</Text>
              </View>
              <View style={styles.playbar}>
                <CtlBtn icon="play-skip-back" label="Start" onPress={() => { setPlaying(false); jump(0); }} />
                <CtlBtn
                  icon={playing ? "pause" : "play"}
                  label={playing ? "Pause" : "Play"}
                  onPress={() => {
                    if (!playing && idx >= points.length - 1) jump(0);
                    setPlaying((p) => !p);
                  }}
                  big
                />
                <Pressable
                  onPress={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
                  style={({ pressed }) => [styles.speedBtn, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${speed}x`}
                >
                  <Text style={styles.speedBtnText}>{speed}×</Text>
                </Pressable>
              </View>
            </View>
          ) : !loading ? (
            <Text style={styles.hint}>{t("play.empty")}</Text>
          ) : null}

          {activity ? (
            <View style={styles.summary}>
              <View style={styles.summaryRow}>
                <Stat label={t("hist.distance")} value={fmtDistance(activity.distanceM)} />
                <Stat label={t("home.moveDuration")} value={fmtDuration(activity.movingS)} />
                <Stat label={t("home.stopDuration")} value={fmtDuration(activity.stillS)} />
              </View>
            </View>
          ) : null}
          <Text style={styles.sectionTitle}>{t("hist.timeline")} · {range.label}</Text>
        </View>
      }
      ListEmptyComponent={
        loading ? (
          <Loading label={t("common.loading")} />
        ) : error ? (
          <EmptyState text={error} />
        ) : (
          <EmptyState text={points.length === 0 ? t("hist.noData") : t("hist.noEvents")} />
        )
      }
      renderItem={({ item }) => {
        const place = typeof item.metadata?.geofenceName === "string" ? item.metadata.geofenceName : null;
        const urgent = item.type === "SOS" || item.type === "GEOFENCE_EXIT";
        return (
          <Pressable
            onPress={() => jumpTo(item)}
            style={[styles.tripRow, selectedId === item.id && styles.tripRowActive]}
            accessibilityRole="button"
          >
            <Text style={styles.eventTime}>{fmtTime(item.ts, locale === "bn")}</Text>
            <View style={[styles.eventDot, { backgroundColor: urgent ? colors.danger : colors.brand }]} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.tripTime, urgent && { color: colors.danger }]}>
                {t(`hist.event.${item.type}` as StringKey)}
              </Text>
              {place ? <Text style={styles.tripSub}>{place}</Text> : null}
            </View>
          </Pressable>
        );
      }}
    />
    <DateRangePicker
      visible={pickerOpen}
      onApply={(r) => {
        setRange(r);
        setPickerOpen(false);
      }}
      onClose={() => setPickerOpen(false)}
    />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function CtlBtn({
  icon,
  label,
  onPress,
  big,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  big?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.ctl, big && styles.ctlBig, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={big ? 28 : 22} color={big ? colors.onBrand : colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingBottom: space.xl },
  header: { gap: space.md },
  rangeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: space.md,
    marginTop: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  rangeBtnText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  rangeBtnHint: { color: colors.brand, fontSize: 13, fontWeight: "600" },
  mapBox: { height: 340, backgroundColor: colors.bg },
  player: {
    marginHorizontal: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.xs,
  },
  playerTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  playTime: { color: colors.text, fontSize: 20, fontWeight: "800" },
  playSpeed: { color: colors.textDim, fontSize: 15, fontWeight: "700" },
  edgeTime: { color: colors.textFaint, fontSize: 12 },
  seekHit: { height: 32, justifyContent: "center" },
  seekTrack: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  seekFill: { height: 6, backgroundColor: colors.brand },
  seekKnob: {
    position: "absolute",
    width: 20,
    height: 20,
    marginLeft: -10,
    borderRadius: 10,
    backgroundColor: colors.brand,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  speedBtn: { minWidth: 48, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, borderWidth: 1, borderColor: colors.border },
  speedBtnText: { color: colors.text, fontSize: 16, fontWeight: "800" },
  hud: { position: "absolute", left: 0, right: 0, bottom: 0, padding: space.md, gap: space.sm, alignItems: "center" },
  kmphBox: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  kmph: { color: colors.text, fontSize: 20, fontWeight: "800" },
  kmphUnit: { color: colors.textFaint, fontSize: 13 },
  playbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xl,
    paddingTop: space.xs,
  },
  ctl: { minWidth: 48, minHeight: 44, alignItems: "center", justifyContent: "center" },
  ctlBig: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  ctlText: { color: colors.text, fontSize: 16, fontWeight: "700" },
  hint: { color: colors.textFaint, fontSize: 14, paddingHorizontal: space.md },
  summary: { marginHorizontal: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.md },
  summaryRow: { flexDirection: "row", justifyContent: "space-between" },
  stat: { alignItems: "center", flex: 1 },
  statValue: { color: colors.text, fontSize: 16, fontWeight: "700" },
  statLabel: { color: colors.textFaint, fontSize: 12, marginTop: 2 },
  timeline: { gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm },
  tlLine: { color: colors.textDim, fontSize: 13 },
  tlDot: { color: colors.brand },
  loadingPts: { color: colors.textFaint, fontSize: 13 },
  sectionTitle: { color: colors.textDim, fontSize: 14, fontWeight: "700", paddingHorizontal: space.md },
  tripRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: space.md,
    marginTop: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
  },
  tripRowActive: { borderColor: colors.brand },
  eventTime: { color: colors.text, fontSize: 15, fontWeight: "700", width: 74 },
  eventDot: { width: 10, height: 10, borderRadius: 5 },
  tripTime: { color: colors.text, fontSize: 15, fontWeight: "600" },
  tripSub: { color: colors.textFaint, fontSize: 13, marginTop: 2 },
  tripStatus: { color: colors.textFaint, fontSize: 16 },
});
