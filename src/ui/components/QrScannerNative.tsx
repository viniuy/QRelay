import { useCallback, useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import { Camera } from "react-native-vision-camera";
import {
  type Barcode,
  type TargetBarcodeFormat,
  useBarcodeScannerOutput,
} from "react-native-vision-camera-barcode-scanner";

import type { QrScannerProps } from "./QrScanner";

// Kept at module level: the scanner output is rebuilt whenever this array changes identity.
const QR_ONLY: TargetBarcodeFormat[] = ["qr-code"];

export function QrScannerNative({ active, onRead, onError }: QrScannerProps) {
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  }, [onRead]);

  const onScan = useCallback((barcodes: Barcode[]) => {
    for (const b of barcodes) {
      const text = b.rawValue ?? b.displayValue;
      if (text) read.current(text);
    }
  }, []);

  const onCameraError = useCallback((error: Error) => onError(error.message), [onError]);

  const scanner = useBarcodeScannerOutput({
    barcodeFormats: QR_ONLY,
    onBarcodeScanned: onScan,
    onError: onCameraError,
  });

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device="back"
      isActive={active}
      outputs={[scanner]}
      onError={onCameraError}
    />
  );
}
