import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { CONTACT, whatsappLink } from "@/contact";
import { useI18n } from "@/i18n";
import { colors, radius, space } from "@/theme";
import type { SubscriptionView } from "@/types";

/**
 * Plain badges in the brands' colours, not the official logos: put the logo files from bKash and
 * Nagad here once the owner has a merchant account with them.
 */
const METHODS = [
  { id: "bKash", mark: "bKash", color: "#E2136E" },
  { id: "Nagad", mark: "নগদ", color: "#D7191F" },
] as const;
const MAX_LISTED = 5;

/**
 * "Pay with bKash / Nagad" (same as the web's Subscription tab). There is no payment gateway yet,
 * so a button opens WhatsApp to EyeOn with the trackers to renew, and a person confirms the
 * payment. When the gateway exists, only what the button opens changes.
 */
export function PaymentMethods({ subscriptions }: { subscriptions: SubscriptionView[] }) {
  const { t } = useI18n();
  const due = subscriptions.filter((s) => s.isExpired || s.isExpiringSoon || s.effectiveStatus !== "ACTIVE");
  const listed = (due.length > 0 ? due : subscriptions).slice(0, MAX_LISTED).map((s) => s.deviceImei);

  function pay(method: string) {
    const message = t("pay.message").replace("{method}", method) + (listed.length > 0 ? `\nIMEI: ${listed.join(", ")}` : "");
    Linking.openURL(whatsappLink(message)).catch(() => Alert.alert(t("support.title"), CONTACT.phoneDisplay));
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t("pay.title")}</Text>
      <View style={styles.row}>
        {METHODS.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => pay(m.id)}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.75 }]}
            accessibilityRole="button"
            accessibilityLabel={t("pay.with").replace("{method}", m.id)}
          >
            <View style={[styles.mark, { backgroundColor: m.color }]}>
              <Text style={styles.markText}>{m.mark}</Text>
            </View>
            <Text style={styles.label}>{t("pay.with").replace("{method}", m.id)}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.note}>{t("pay.note")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  row: { flexDirection: "row", gap: space.sm },
  button: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: space.xs,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  mark: { alignSelf: "stretch", minHeight: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  markText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  label: { color: colors.text, fontSize: 13, fontWeight: "700", textAlign: "center" },
  note: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
});
