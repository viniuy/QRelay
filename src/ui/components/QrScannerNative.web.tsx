import type { QrScannerProps } from "./QrScanner";

// The desktop app only sends, and its receive routes are guarded in
// app/_layout.tsx. This stub keeps a camera library out of the web bundle.
export function QrScannerNative(_props: QrScannerProps) {
  return null;
}
