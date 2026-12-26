import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { getPaymentInfo } from "@/api/endpoints";
import { CONTACT, whatsappLink } from "@/contact";
import { useI18n } from "@/i18n";
import { colors, radius, space } from "@/theme";
import type { PaymentInfo, SubscriptionView } from "@/types";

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
 * How to pay the subscription bill (same as the web's Subscription tab): send the user's monthly
 * charge (set by a super admin, V41) to the bKash / Nagad number before the expiry date, then tell
 * EyeOn on WhatsApp. There is no payment gateway, so a person confirms the payment.
 */
export function PaymentMethods({ subscriptions }: { subscriptions: SubscriptionView[] }) {
  const { t, locale } = useI18n();
  const [info, setInfo] = useState<PaymentInfo | null>(null);
  useEffect(() => {
    let alive = true;
    getPaymentInfo()
      .then((i) => {
        if (alive) setInfo(i);
      })
      .catch(() => {
        /* the buttons below still work without the instruction */
      });
    return () => {
      alive = false;
    };
  }, []);

  const due = subscriptions.filter((s) => s.isExpired || s.isExpiringSoon || s.effectiveStatus !== "ACTIVE");
  const listed = (due.length > 0 ? due : subscriptions).slice(0, MAX_LISTED).map((s) => s.deviceImei);

  const tag = locale === "bn" ? "bn-BD" : "en-GB";
  const num = (n: number) => n.toLocaleString(tag);
  const billed = subscriptions.filter((s) => s.effectiveStatus !== "CANCELLED");
  // ISO dates sort as text; the earliest one is the date to pay before.
  const first = billed.map((s) => s.nextDueAt).sort()[0];
  const ended = billed.some((s) => s.nextDueAt === first && s.isExpired);
  const firstText = first ? new Date(first).toLocaleDateString(tag, { day: "numeric", month: "short", year: "numeric" }) : null;
  const total = info ? info.monthlyChargeBdt * billed.length : 0;

  function pay(method: string) {
    const message =
      t("pay.message").replace("{method}", method) +
      (info && billed.length > 0 ? `\n৳${total}` : "") +
      (listed.length > 0 ? `\nIMEI: ${listed.join(", ")}` : "") +
      "\nTrxID: ";
    Linking.openURL(whatsappLink(message)).catch(() => Alert.alert(t("support.title"), CONTACT.phoneDisplay));
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t("pay.title")}</Text>
      {info ? (
        <View style={styles.box}>
          <Text style={styles.text}>{t("pay.instruction").replace("{amount}", num(info.monthlyChargeBdt))}</Text>
          <Text style={styles.numberLabel}>{t("pay.numberLabel")}</Text>
          {/* Long-press to copy: the app has no clipboard module. */}
          <Text style={styles.number} selectable>{info.payNumber}</Text>
          {billed.length > 1 ? (
            <Text style={styles.strong}>
              {t("pay.total").replace("{n}", num(billed.length)).replace("{total}", num(total))}
            </Text>
          ) : null}
          {firstText ? (
            <Text style={[styles.strong, { color: ended ? colors.danger : colors.warn }]}>
              {t(ended ? "pay.ended" : "pay.before").replace("{date}", firstText)}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Text style={styles.note}>{t("pay.after")}</Text>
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
  box: { gap: 4, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  text: { color: colors.text, fontSize: 15, lineHeight: 21 },
  numberLabel: { color: colors.textDim, fontSize: 13, marginTop: 4 },
  number: { color: colors.text, fontSize: 24, fontWeight: "800", letterSpacing: 1 },
  strong: { color: colors.text, fontSize: 15, fontWeight: "700", lineHeight: 21 },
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
