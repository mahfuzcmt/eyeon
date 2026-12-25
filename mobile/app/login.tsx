import { forwardRef, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { Redirect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/auth/AuthContext";
import { extractError } from "@/api/client";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useI18n } from "@/i18n";
import { colors, radius, space, touch } from "@/theme";

/**
 * Same look as the web login (frontend/src/app/login/page.tsx): deep teal map-grid
 * background, logo top-left, language top-right, title + subtitle in white, a white
 * card with the form, the poster tagline underneath.
 */
// Web login-bg.svg: gradient #083B33 -> #0C5A4D -> #12806F, grid lines every 60 px.
const BG = { dark: "#083B33", mid: "#0C5A4D", light: "#12806F" } as const;
const GRID = 60;
const GRID_LINES = Array.from({ length: 40 }, (_, i) => i * GRID);

/** An email, or a mobile number (10 to 15 digits however it is written): the server accepts either. */
function validId(id: string): boolean {
  const v = id.trim();
  if (v.includes("@")) return v.length >= 3;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 10 && digits <= 15;
}

export default function Login() {
  const { status, signIn } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  if (status === "authed") return <Redirect href="/(tabs)/map" />;

  async function submit() {
    if (busy) return;
    // The button stays tappable: a greyed-out button that does nothing gave no hint what was missing.
    if (!validId(email) || password.length < 8) {
      setError(t("auth.fillBoth"));
      return;
    }
    Keyboard.dismiss();
    setError(null);
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(extractError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const ready = validId(email) && password.length >= 8;

  return (
    <View style={styles.root}>
      <Background />
      {/*
        Around the whole screen, so its frame starts at the top of the window and the padding it adds
        is exactly the keyboard's height. On Android too: since the app draws edge to edge (Expo SDK
        54) the window is no longer resized for the keyboard, which then covered the password field
        and the Sign in button with nothing to scroll. Where a phone does resize the window, the
        keyboard no longer overlaps this view and no padding is added.
      */}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Logo />
          <LanguageToggle />
        </View>
        <View style={styles.flex}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.titleBlock}>
              <Text style={styles.title}>{t("auth.signIn")}</Text>
              <Text style={styles.subtitle}>{t("auth.subtitle")}</Text>
            </View>

            <View style={styles.card}>
              <LabeledInput
                label={t("auth.emailOrPhone")}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="username"
                textContentType="username"
                placeholder={t("auth.emailOrPhoneHint")}
                editable={!busy}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <LabeledInput
                label={t("auth.password")}
                value={password}
                onChangeText={setPassword}
                ref={passwordRef}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                placeholder="••••••••"
                editable={!busy}
                returnKeyType="go"
                onSubmitEditing={submit}
                right={
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={t(showPassword ? "auth.hidePassword" : "auth.showPassword")}
                    hitSlop={8}
                    style={styles.eye}
                  >
                    <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={22} color="#52625F" />
                  </Pressable>
                }
              />
              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}
              <Pressable
                onPress={submit}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.btn,
                  !ready && !busy && { opacity: 0.6 },
                  pressed && { backgroundColor: colors.brandDim },
                ]}
              >
                {busy ? (
                  <View style={styles.btnRow}>
                    <ActivityIndicator color={colors.onBrand} size="small" />
                    <Text style={styles.btnText}>{t("auth.signIn")}</Text>
                  </View>
                ) : (
                  <Text style={styles.btnText}>{t("auth.signIn")}</Text>
                )}
              </Pressable>

              <View style={styles.cardFooter}>
                <Text style={styles.footerText}>
                  <Text style={styles.footerBrand}>EyeOn</Text> Family Safety
                </Text>
              </View>
            </View>

            <Text style={styles.tagline}>{t("auth.tagline")}</Text>
          </ScrollView>
        </View>
      </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const LabeledInput = forwardRef<TextInput, TextInputProps & { label: string; right?: ReactNode }>(
  function LabeledInput(props, ref) {
    const { label, right, ...rest } = props;
    const [focused, setFocused] = useState(false);
    return (
      <View style={styles.fieldWrap}>
        <Text style={styles.label}>{label}</Text>
        <View>
          <TextInput
            ref={ref}
            placeholderTextColor={colors.textFaint}
            style={[styles.input, right ? styles.inputWithRight : null, focused && styles.inputFocused]}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            {...rest}
          />
          {right}
        </View>
      </View>
    );
  },
);

/** Eye-with-pin lockup like the web's EyeOnLogoInline: the pin from the app icon, "Eye" white, "On" yellow. */
function Logo() {
  return (
    <View style={styles.logo} accessibilityRole="image" accessibilityLabel="EyeOn">
      <View style={styles.pinBox}>
        {/* adaptive-icon.png is 1024 px with the pin at x 435-588, y 413-613; crop to it. */}
        <Image source={require("../assets/adaptive-icon.png")} style={styles.pinImg} />
      </View>
      <Text style={styles.wordmark}>
        Eye<Text style={{ color: colors.accent }}>On</Text>
      </Text>
    </View>
  );
}

/** Teal gradient with a map grid, built from plain views (no SVG/gradient native module). */
function Background() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: BG.mid }]} />
      <View style={[styles.glow, styles.glowDark]} />
      <View style={[styles.glow, styles.glowLight]} />
      <View style={[styles.glow, styles.glowSun]} />
      {GRID_LINES.map((x) => (
        <View key={`v${x}`} style={[styles.gridV, { left: x }]} />
      ))}
      {GRID_LINES.map((y) => (
        <View key={`h${y}`} style={[styles.gridH, { top: y }]} />
      ))}
    </View>
  );
}

const PIN_SCALE = 30 / 200;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG.mid },
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.sm,
  },
  scroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: space.lg, paddingVertical: space.xl },

  titleBlock: { alignItems: "center", marginBottom: 28 },
  title: { color: "#FFFFFF", fontSize: 30, fontWeight: "700", letterSpacing: -0.5 },
  subtitle: { color: "rgba(201,232,225,0.85)", fontSize: 15, marginTop: space.sm, textAlign: "center", lineHeight: 22 },

  card: {
    backgroundColor: "rgba(255,255,255,0.97)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.xl,
    gap: 18,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  fieldWrap: { gap: 6 },
  label: { color: "#3E4E4B", fontSize: 14, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    minHeight: touch.min,
    color: "#1C2B28",
    fontSize: 16,
  },
  inputWithRight: { paddingRight: 48 },
  eye: { position: "absolute", right: 0, top: 0, bottom: 0, width: 48, alignItems: "center", justifyContent: "center" },
  inputFocused: { borderColor: colors.brand, borderWidth: 2 },
  errorBox: {
    borderWidth: 1,
    borderColor: "rgba(217,45,32,0.4)",
    backgroundColor: "rgba(217,45,32,0.1)",
    borderRadius: 8,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  errorText: { color: colors.danger, fontSize: 15 },
  btn: {
    backgroundColor: colors.brand,
    borderRadius: radius.sm,
    minHeight: touch.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.lg,
  },
  btnRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  btnText: { color: colors.onBrand, fontWeight: "700", fontSize: 16 },
  cardFooter: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 18, marginTop: 4 },
  footerText: { textAlign: "center", color: "#52625F", fontSize: 14 },
  footerBrand: { color: colors.brand, fontWeight: "700" },

  tagline: { color: "rgba(201,232,225,0.8)", fontSize: 14, textAlign: "center", marginTop: space.xl },

  logo: { flexDirection: "row", alignItems: "center", gap: space.sm },
  pinBox: { width: 153 * PIN_SCALE, height: 200 * PIN_SCALE, overflow: "hidden" },
  pinImg: {
    position: "absolute",
    width: 1024 * PIN_SCALE,
    height: 1024 * PIN_SCALE,
    left: -435 * PIN_SCALE,
    top: -413 * PIN_SCALE,
  },
  wordmark: { color: "#FFFFFF", fontSize: 26, fontWeight: "800", letterSpacing: -0.3 },

  glow: { position: "absolute", borderRadius: 9999 },
  glowDark: { width: 700, height: 700, top: -360, left: -300, backgroundColor: BG.dark, opacity: 0.85 },
  glowLight: { width: 760, height: 760, bottom: -420, right: -360, backgroundColor: BG.light, opacity: 0.7 },
  glowSun: { width: 360, height: 360, bottom: 80, right: -200, backgroundColor: "rgba(255,200,87,0.06)" },
  gridV: { position: "absolute", top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: "rgba(154,211,199,0.14)" },
  gridH: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(154,211,199,0.14)" },
});
