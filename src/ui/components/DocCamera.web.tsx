import { forwardRef } from "react";

export interface DocCameraHandle {
  capture: () => Promise<string | null>;
}

// The desktop app has no Scan screen (its route is guarded in app/_layout.tsx).
// This stub keeps expo-camera out of the web bundle.
export const DocCamera = forwardRef<DocCameraHandle, { active: boolean }>(function DocCamera() {
  return null;
});
