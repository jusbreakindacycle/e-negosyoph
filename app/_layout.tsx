import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider } from "@/features/auth/AuthProvider";
import { BusinessProvider } from "@/features/businesses/BusinessProvider";
import { COLORS } from "@/ui/theme";

/**
 * Root layout. Providers are ordered by dependency: BusinessProvider reads
 * the session, so AuthProvider must be outside it.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <BusinessProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: COLORS.surface },
              headerTintColor: COLORS.text,
              headerTitleStyle: { fontWeight: "700" },
              contentStyle: { backgroundColor: COLORS.bg },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            <Stack.Screen name="home" options={{ title: "e-NegosyoPH", headerBackVisible: false }} />
            <Stack.Screen name="business/new" options={{ title: "New business" }} />
            <Stack.Screen name="business/profile" options={{ title: "Business profile" }} />
            <Stack.Screen name="business/requirements" options={{ title: "Registration Roadmap" }} />
            <Stack.Screen name="business/bmbe" options={{ title: "BMBE Screening" }} />
            <Stack.Screen name="business/stock" options={{ title: "Stock" }} />
            <Stack.Screen name="onboarding/activity" options={{ title: "What you do" }} />
            <Stack.Screen name="onboarding/category" options={{ title: "Your category" }} />
            <Stack.Screen name="onboarding/location" options={{ title: "Your location" }} />
            <Stack.Screen name="onboarding/state" options={{ title: "Where you are now" }} />
          </Stack>
        </BusinessProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
