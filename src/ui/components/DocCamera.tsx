import { CameraView } from "expo-camera";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { StyleSheet } from "react-native";

export interface DocCameraHandle {
  /** Takes a photo and returns its file URI, or null if the camera is not ready. */
  capture: () => Promise<string | null>;
}

// expo-camera works in Expo Go on both platforms, so Scan needs no new native module.
export const DocCamera = forwardRef<DocCameraHandle, { active: boolean }>(function DocCamera({ active }, ref) {
  const cam = useRef<CameraView>(null);
  useImperativeHandle(ref, () => ({
    capture: async () => {
      const photo = await cam.current?.takePictureAsync({ quality: 0.9, exif: false, shutterSound: false });
      return photo?.uri ?? null;
    },
  }));
  return <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" active={active} />;
});
