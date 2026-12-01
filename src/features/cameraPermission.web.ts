// The desktop app only sends, so it never asks for the camera. This stub keeps
// expo-camera (and the QR decoder it fetches from a CDN) out of the web bundle.
type Permission = { granted: boolean; canAskAgain: boolean };

export function useCameraPermissions(): [Permission | null, () => Promise<Permission>] {
  return [null, async () => ({ granted: false, canAskAgain: false })];
}
