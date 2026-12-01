import "@/features/runtime";

import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useSettings } from "@/state/settings";
import { OcrHost } from "@/ui/components/OcrHost";
import { ToastHost } from "@/ui/components/Toast";
import { applyMotionMode, setHapticsEnabled } from "@/ui/motion";
import { usePalette } from "@/ui/theme";
import { fontAssets } from "@/ui/type";

// Show the error on screen instead of a blank page if any route throws.
export { ErrorBoundary } from "expo-router";

SplashScreen.preventAutoHideAsync();

// Desktop: keep the phone layout in a centred column when the window is wide.
const WEB_COLUMN = { width: "100%", maxWidth: 440, alignSelf: "center" } as const;

export default function RootLayout() {
  const c = usePalette();
  const [loaded, error] = useFonts(fontAssets);
  const motion = useSettings((s) => s.motion);
  const haptics = useSettings((s) => s.haptics);

  // Web: the page behind the centred column follows the theme too.
  useEffect(() => {
    if (Platform.OS === "web") document.body.style.backgroundColor = c.paper;
  }, [c.paper]);

  useEffect(() => {
    applyMotionMode(motion);
  }, [motion]);

  useEffect(() => {
    setHapticsEnabled(haptics);
  }, [haptics]);

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error)
    return <View style={{ flex: 1, backgroundColor: c.paper }} />;

  return (
    <GestureHandlerRootView style={[{ flex: 1, backgroundColor: c.paper }, Platform.OS === 'web' && WEB_COLUMN]}>
      <SafeAreaProvider>
        <StatusBar style={c.isDark ? "light" : "dark"} />
        <Stack
          screenOptions={{
            headerShown: false,
            animation:
              Platform.OS === "ios" ? "ios_from_right" : "slide_from_right",
            animationDuration: 320,
            contentStyle: { backgroundColor: c.paper },
            gestureEnabled: true,
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="send/index" />
          <Stack.Screen name="send/edit" />
          <Stack.Screen name="send/check" />
          <Stack.Screen name="send/key" />
          <Stack.Screen
            name="send/stream"
            options={{
              contentStyle: { backgroundColor: "#000" },
              gestureEnabled: false,
            }}
          />
          {/* The desktop app has no camera features: it sends and edits. */}
          <Stack.Protected guard={Platform.OS !== "web"}>
            <Stack.Screen name="receive/index" />
            <Stack.Screen
              name="receive/camera"
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen
              name="receive/done"
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen name="scan" options={{ gestureEnabled: false }} />
          </Stack.Protected>
        </Stack>
        <OcrHost />
        <ToastHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
