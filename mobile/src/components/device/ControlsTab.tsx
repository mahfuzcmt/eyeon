import { useCallback, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useDeviceLive } from "@/hooks/useDeviceLive";
import { useFocusEffect, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { deleteDevicePhoto, findTracker, followLive, locateNow, queryAddress, rebootDevice, uploadDevicePhoto } from "@/api/endpoints";
import { extractError } from "@/api/client";
import { Loading, Metric, Section } from "@/ui";
import { fmtAgo, fmtVoltage, motionColor, motionOf, subscriptionDaysLeft, subscriptionExpired } from "@/format";
import { useI18n, type StringKey } from "@/i18n";
import { colors, radius, space } from "@/theme";

export default function ControlsTab({ imei, orgId }: { imei: string; orgId: string | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const { device, loc, loading, reloadDevice } = useDeviceLive(imei, orgId);
  // Coming back from "Edit details" should show the new name, class and type.
  useFocusEffect(
    useCallback(() => {
      void reloadDevice();
    }, [reloadDevice]),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [lastReply, setLastReply] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    setRefreshing(true);
    await reloadDevice();
    setRefreshing(false);
  }

  // No engine cut/restore: EyeOn trackers are worn by people, not wired into a vehicle.
  async function runCommand(kind: "locate" | "live" | "find" | "query" | "reboot") {
    setBusy(kind);
    setLastReply(null);
    try {
      let res;
      switch (kind) {
        case "locate":
          res = await locateNow(imei);
          break;
        case "live":
          res = await followLive(imei, 300);
          break;
        case "find":
          res = await findTracker(imei, 20);
          break;
        case "query":
          res = await queryAddress(imei);
          break;
        case "reboot":
          res = await rebootDevice(imei);
          break;
      }
      if (res.ok) {
        const done =
          kind === "locate" ? t("cmd.locateStarted")
          : kind === "live" ? t("cmd.liveStarted")
          : kind === "find" ? t("cmd.findStarted")
          : res.reply ?? t("ctrl.cmdSent");
        setLastReply(done);
        await reloadDevice();
      } else {
        Alert.alert(t("ctrl.cmdFailed"), res.error?.trim() || t("common.requestFailed"));
      }
    } catch (e) {
      Alert.alert(t("ctrl.cmdFailed"), extractError(e).message);
    } finally {
      setBusy(null);
    }
  }

  // The person's photo replaces the drawn portrait on the map and in lists. The server crops it
  // square and strips the metadata (a phone photo carries the place it was taken).
  async function changePhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (picked.canceled || !picked.assets[0]) return;
    setBusy("photo");
    try {
      const blob = await (await fetch(picked.assets[0].uri)).blob();
      await uploadDevicePhoto(imei, blob);
      await reloadDevice();
      setLastReply(t("photo.saved"));
    } catch (e) {
      Alert.alert(t("common.error"), extractError(e).message);
    } finally {
      setBusy(null);
    }
  }

  function removePhoto() {
    Alert.alert(t("photo.remove"), "", [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            setBusy("photo");
            try {
              await deleteDevicePhoto(imei);
              await reloadDevice();
            } catch (e) {
              Alert.alert(t("common.error"), extractError(e).message);
            } finally {
              setBusy(null);
            }
          })();
        },
      },
    ]);
  }

  // The buzzer is loud and the tracker may be on a child in a classroom: ask first.
  function confirmFind() {
    Alert.alert(t("cmd.find"), t("cmd.confirmFind"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("cmd.find"), onPress: () => runCommand("find") },
    ]);
  }

  function confirmReboot() {
    Alert.alert(t("ctrl.confirmRebootTitle"), t("ctrl.confirmRebootMsg"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("ctrl.reboot"), style: "destructive", onPress: () => runCommand("reboot") },
    ]);
  }

  if (loading && !device) return <Loading label={t("ctrl.loadingDevice")} />;

  const motion = device ? motionOf(device, loc) : "OFFLINE";
  const mColor = motionColor(motion);
  const expired = device ? subscriptionExpired(device) : false;
  const daysLeft = device ? subscriptionDaysLeft(device) : null;
  // A smart watch speaks another protocol: Locate / Follow live / Ring, the tracker settings and
  // Query / Reboot are commands only the tracker model understands and always failed for a watch.
  // A watch reports by itself; its own screen is "Watch time & language".
  const isWatch = device?.protocol === "WATCH";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.brand} />}
    >
      {/* Connection Status */}
      <Section title={t("ctrl.connectionStatus")}>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: mColor }]} />
          <Text style={[styles.statusText, { color: mColor }]}>
            {device?.status === "ONLINE" ? t("ctrl.connected") : device?.status === "NEVER_CONNECTED" ? t("ctrl.neverConnected") : t("ctrl.disconnected")}
          </Text>
        </View>
        <Metric label={t("veh.lastSeen")} value={fmtAgo(device?.lastSeenAt)} width="50%" />
        <Metric label={t("ctrl.motion")} value={t(`state.${motion.toLowerCase() as Lowercase<typeof motion>}`)} width="50%" />
      </Section>

      {/* Device Info */}
      <Section title={t("ctrl.deviceInfo")}>
        <Metric label="IMEI" value={device?.imei ?? "—"} width="100%" />
        <Metric label={t("ctrl.sim")} value={device?.simMsisdn ?? "—"} width="50%" />
        <Metric label={t("ctrl.plate")} value={device?.vehiclePlate ?? "—"} width="50%" />
        <Metric
          label={t("ctrl.type")}
          value={t(`ptype.${["BOY", "GIRL", "OLD_MAN"].includes(device?.vehicleType ?? "") ? device?.vehicleType : "PERSON"}` as StringKey)}
          width="50%"
        />
        <Metric label={t("track.voltage")} value={fmtVoltage(loc?.voltageMv ?? device?.lastVoltageMv)} width="50%" />
      </Section>

      {/* Device Commands */}
      <Section title={t("ctrl.commands")}>
        <View style={styles.cmdGrid}>
          {!isWatch ? (
            <>
              <CommandBtn label={t("cmd.locate")} tone="primary" icon="📍" disabled={busy !== null} loading={busy === "locate"} onPress={() => runCommand("locate")} fullWidth />
              <CommandBtn label={t("cmd.live")} tone="neutral" icon="▶" disabled={busy !== null} loading={busy === "live"} onPress={() => runCommand("live")} fullWidth />
              <CommandBtn label={t("cmd.find")} tone="neutral" icon="🔔" disabled={busy !== null} loading={busy === "find"} onPress={confirmFind} fullWidth />
              <CommandBtn
                label={t("ws.title")}
                tone="neutral"
                icon="🆘"
                disabled={busy !== null}
                onPress={() => router.push({ pathname: "/tracker-settings", params: { imei, name: device?.name ?? "" } })}
                fullWidth
              />
              <CommandBtn
                label={t("act.settings")}
                tone="neutral"
                icon="⚙️"
                disabled={busy !== null}
                onPress={() => router.push({ pathname: "/tracker-settings", params: { imei, name: device?.name ?? "" } })}
                fullWidth
              />
            </>
          ) : null}
          {isWatch ? (
            <CommandBtn
              label={t("wt.title")}
              tone="neutral"
              icon="🕒"
              disabled={busy !== null}
              onPress={() => router.push({ pathname: "/watch-time", params: { imei, name: device?.name ?? "" } })}
              fullWidth
            />
          ) : null}
          {isWatch ? (
            <CommandBtn
              label={t("ws.title")}
              tone="neutral"
              icon="🆘"
              disabled={busy !== null}
              onPress={() => router.push({ pathname: "/watch-sos", params: { imei, name: device?.name ?? "" } })}
              fullWidth
            />
          ) : null}
          <CommandBtn
            label={t("pe.editButton")}
            tone="neutral"
            icon="✏️"
            disabled={busy !== null}
            onPress={() => router.push({ pathname: "/person-edit", params: { imei } })}
            fullWidth
          />
          <CommandBtn label={t("photo.change")} tone="neutral" icon="🖼" disabled={busy !== null} loading={busy === "photo"} onPress={() => void changePhoto()} fullWidth />
          {device?.photoUpdatedAt ? (
            <CommandBtn label={t("photo.remove")} tone="warn" icon="✕" disabled={busy !== null} onPress={removePhoto} fullWidth />
          ) : null}
          {!isWatch ? (
            <>
              <CommandBtn
                label={t("ctrl.queryLocation")}
                tone="neutral"
                icon="📍"
                disabled={busy !== null}
                loading={busy === "query"}
                onPress={() => runCommand("query")}
                fullWidth
              />
              <CommandBtn
                label={t("ctrl.rebootDevice")}
                tone="warn"
                icon="🔄"
                disabled={busy !== null}
                loading={busy === "reboot"}
                onPress={confirmReboot}
                fullWidth
              />
            </>
          ) : null}
        </View>
      </Section>

      {/* Command Response */}
      {lastReply && (
        <View style={styles.replyBox}>
          <Text style={styles.replyTitle}>{t("ctrl.deviceReply")}</Text>
          <Text style={styles.replyText}>{lastReply}</Text>
        </View>
      )}

      {/* Subscription Status */}
      <Section title={t("sub.title")}>
        <View style={styles.subRow}>
          <View style={[styles.subBadge, { borderColor: expired ? colors.danger : daysLeft != null && daysLeft <= 7 ? colors.warn : colors.ok }]}>
            <Text style={[styles.subStatus, { color: expired ? colors.danger : daysLeft != null && daysLeft <= 7 ? colors.warn : colors.ok }]}>
              {device?.subscriptionStatus ?? "—"}
            </Text>
          </View>
          {device?.subscriptionExpiresAt && (
            <Text style={styles.subExpiry}>
              {t("sub.expiresOn")}: {device.subscriptionExpiresAt}
              {daysLeft != null ? ` (${daysLeft}d)` : ""}
            </Text>
          )}
        </View>
        {expired && <Text style={styles.expiredNote}>{t("sub.renewNote")}</Text>}
      </Section>

      {/* Technical Info */}
      <Section title={t("ctrl.telemetry")}>
        <Metric label={t("track.gpsSats")} value={loc?.satellites != null ? String(loc.satellites) : "—"} width="33%" />
        <Metric label="GSM" value={device?.lastGsmSignal != null ? String(device.lastGsmSignal) : "—"} width="33%" />
        <Metric label={t("track.fix")} value={loc ? (loc.valid ? t("track.fixValid") : t("track.fixInvalid")) : "—"} width="33%" />
        <Metric label={t("track.ignition")} value={loc?.accOn == null ? "—" : loc.accOn ? t("common.on") : t("common.off")} width="33%" />
        <Metric label={t("track.course")} value={loc ? `${loc.course}°` : "—"} width="33%" />
        <Metric label={t("stats.odometer")} value={loc?.mileageMeters != null ? `${Math.round(loc.mileageMeters / 1000)} km` : "—"} width="33%" />
      </Section>

      <Text style={styles.disclaimer}>{t("ctrl.disclaimer")}</Text>
    </ScrollView>
  );
}

function CommandBtn({
  label,
  tone,
  icon,
  disabled,
  loading,
  onPress,
  fullWidth,
}: {
  label: string;
  tone: "danger" | "ok" | "warn" | "neutral" | "primary";
  icon: string;
  disabled?: boolean;
  loading?: boolean;
  onPress: () => void;
  fullWidth?: boolean;
}) {
  const toneColors = {
    danger: colors.danger,
    ok: colors.ok,
    warn: colors.warn,
    neutral: colors.textDim,
    primary: colors.brand,
  };
  const color = toneColors[tone];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.cmdBtn,
        fullWidth && styles.cmdBtnFull,
        { borderColor: color },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.7 },
      ]}
    >
      {loading ? (
        <Text style={[styles.cmdIcon, { color }]}>⏳</Text>
      ) : (
        <Text style={styles.cmdIcon}>{icon}</Text>
      )}
      <Text style={[styles.cmdText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },

  statusRow: { flexDirection: "row", alignItems: "center", gap: space.sm, width: "100%", paddingVertical: space.sm },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  statusText: { color: colors.text, fontSize: 16, fontWeight: "600" },

  lockRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", paddingVertical: space.sm },
  lockLabel: { color: colors.textDim, fontSize: 14 },
  lockBadge: { paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  lockValue: { fontSize: 15, fontWeight: "700" },

  actions: { flexDirection: "row", gap: space.md, paddingTop: space.sm, width: "100%" },
  cmdBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingVertical: 14,
    backgroundColor: colors.surface,
  },
  cmdBtnFull: { flex: 0, width: "100%", marginTop: space.sm },
  cmdIcon: { fontSize: 16 },
  cmdText: { fontWeight: "700", fontSize: 15 },
  cmdGrid: { width: "100%" },

  note: { color: colors.textFaint, fontSize: 12, marginTop: space.sm, width: "100%" },

  replyBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.brand,
  },
  replyTitle: { color: colors.textDim, fontSize: 13, fontWeight: "600", marginBottom: space.xs },
  replyText: { color: colors.text, fontSize: 14, fontFamily: "monospace" },

  subRow: { flexDirection: "row", alignItems: "center", gap: space.md, width: "100%", paddingVertical: space.sm },
  subBadge: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xs },
  subStatus: { fontSize: 13, fontWeight: "700" },
  subExpiry: { color: colors.textDim, fontSize: 13 },
  expiredNote: { color: colors.danger, fontSize: 13, marginTop: space.xs, width: "100%" },

  disclaimer: { color: colors.textFaint, fontSize: 12, textAlign: "center", marginTop: space.md },
});
