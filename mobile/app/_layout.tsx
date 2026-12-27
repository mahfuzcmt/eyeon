import "react-native-gesture-handler";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/auth/AuthContext";
import { LocaleProvider } from "@/i18n";
import { colors } from "@/theme";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LocaleProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            // iOS labels the back button with the previous route's name, which for the
            // tab group is the folder name "(tabs)". Show the chevron alone.
            headerBackButtonDisplayMode: "minimal",
          }}
        >
          <Stack.Screen
            name="device/[imei]"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="places"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="place-new"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="geofences"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="sos-numbers"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="watch-sos"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="watch-time"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="tracker-settings"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="support"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="stays"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="place-route"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="place-times"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="geofence-new"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="alarm-rules"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          <Stack.Screen
            name="alarm-rule-edit"
            options={{
              headerShown: true,
              headerTitle: "",
              headerStyle: { backgroundColor: colors.header },
              headerTintColor: colors.onHeader,
            }}
          />
          {["admin", "audit-log", "reports"].map((name) => (
            <Stack.Screen
              key={name}
              name={name}
              options={{
                headerShown: true,
                headerTitle: "",
                headerStyle: { backgroundColor: colors.header },
                headerTintColor: colors.onHeader,
              }}
            />
          ))}
        </Stack>
      </AuthProvider>
      </LocaleProvider>
    </SafeAreaProvider>
  );
}
