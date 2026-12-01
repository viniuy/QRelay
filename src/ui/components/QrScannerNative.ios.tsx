import { type BarcodeScanningResult, CameraView } from "expo-camera";
import { useCallback } from "react";
import { StyleSheet } from "react-native";

import type { QrScannerProps } from "./QrScanner";

// iOS keeps the expo-camera scanner, which already reads QRelay codes there.
// Android uses VisionCamera (QrScannerNative.tsx).
export function QrScannerNative({ active, onRead, onError }: QrScannerProps) {
  const onScan = useCallback(
    (result: BarcodeScanningResult) => {
      if (result.data) onRead(result.data);
    },
    [onRead],
  );

  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      active={active}
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
      onBarcodeScanned={active ? onScan : undefined}
      onMountError={(e) => onError(e.message)}
    />
  );
}
