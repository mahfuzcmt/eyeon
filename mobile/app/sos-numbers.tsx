import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useRouter, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useDevices } from "@/hooks/useDevices";
import { EmptyState, Loading } from "@/ui";
import { useI18n } from "@/i18n";
import { colors, radius, space, touch } from "@/theme";
import type { DeviceView } from "@/types";

/** A watch keeps its SOS numbers on a screen of its own; a tracker at the top of its settings. */
function numbersScreen(d: DeviceView): Href {
  return {
    pathname: d.protocol === "WATCH" ? "/watch-sos" : "/tracker-settings",
    params: { imei: d.imei, name: d.name ?? "" },
  };
}

/**
 * "SOS numbers" from Home and More: whose numbers? They were only reachable through a person's
 * Controls tab, where parents did not find them. With one person it goes straight to theirs.
 */
export default function SosNumbersScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { devices, loading, error } = useDevices();
  const only = !loading && devices.length === 1 ? devices[0] : null;
  const onlyImei = only?.imei;

  useEffect(() => {
    if (only) router.replace(numbersScreen(only));
    // The list is refreshed every 10 s: leave once, not on every refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlyImei]);

  const header = <Stack.Screen options={{ headerTitle: t("ws.title") }} />;
  if (loading || only) return <>{header}<Loading label={t("common.loading")} /></>;
  if (devices.length === 0) return <>{header}<EmptyState text={error ?? t("veh.noneInAccount")} /></>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {header}
      <Text style={styles.hint}>{t("sos.choose")}</Text>
      {devices.map((d) => (
        <Pressable
          key={d.imei}
          onPress={() => router.push(numbersScreen(d))}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}
          accessibilityRole="button"
        >
          <View style={styles.icon}>
            <Ionicons name="call" size={20} color={colors.onBrand} />
          </View>
          <Text style={styles.name} numberOfLines={1}>{d.name ?? d.vehiclePlate ?? d.imei}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.sm },
  hint: { color: colors.textDim, fontSize: 15, lineHeight: 21, marginBottom: space.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: touch.min,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
  },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger },
  name: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "700" },
});
