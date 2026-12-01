import React, { Component, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { mono } from "../type";

export interface QrScannerProps {
  active: boolean;
  /** Called with the exact text of each QR code the camera reads. */
  onRead: (text: string) => void;
  onError: (message: string) => void;
}

type ScannerComponent = (props: QrScannerProps) => ReactNode;

// The native camera modules are loaded here, not at the top of the route, so a
// module that fails to load shows its error in the viewfinder instead of
// taking the whole screen down to a blank page.
let Native: ScannerComponent | null = null;
let loadError: string | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Native = (require("./QrScannerNative") as { QrScannerNative: ScannerComponent }).QrScannerNative;
} catch (e) {
  loadError = describe(e);
}

export function QrScanner(props: QrScannerProps) {
  if (!Native) return <ScannerFault message={`Camera module failed to load: ${loadError}`} />;
  return (
    <ScannerBoundary>
      <Native {...props} />
    </ScannerBoundary>
  );
}

class ScannerBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: describe(error) };
  }

  render() {
    if (this.state.error) return <ScannerFault message={`Camera crashed: ${this.state.error}`} />;
    return this.props.children;
  }
}

function ScannerFault({ message }: { message: string }) {
  return (
    <View style={styles.fault}>
      <Text style={mono(12, 400, { color: "#FFFFFF" })} selectable>
        {message}
      </Text>
    </View>
  );
}

function describe(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

const styles = StyleSheet.create({
  fault: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, padding: 16, justifyContent: "center" },
});
