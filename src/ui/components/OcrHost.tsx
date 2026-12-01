import { type ComponentType, type Ref, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import type { WebView, WebViewMessageEvent, WebViewProps } from "react-native-webview";

import type { WorkerReply } from "@/features/ocr/client";
import { OCR_HOST_HTML } from "@/features/ocr/hostHtml";
import {
  attachOcrHost,
  deliverOcrReply,
  detachOcrHost,
  markOcrUnavailable,
  ocrHostLost,
  useOcrWanted,
} from "@/features/ocr/ocr";

// Loaded lazily: react-native-webview throws at import on an app binary built
// without it, and this component sits in the root layout. A JS update must
// never take the whole app down, so a missing module only turns the reader off.
// (The cast: its class typings resolve to `never` props under React 19.3's types.)
type WebComponent = ComponentType<WebViewProps & { ref?: Ref<WebView> }>;
let Web: WebComponent | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Web = (require("react-native-webview") as { WebView: unknown }).WebView as WebComponent;
} catch {
  markOcrUnavailable("Reading text needs the latest version of the app. Install the new build to use it.");
}

/**
 * The text reader's engine, in a WebView nobody sees. Renders nothing until
 * Scan or Edit first asks for it.
 */
export function OcrHost() {
  const wanted = useOcrWanted();
  const ref = useRef<WebView>(null);
  useEffect(() => () => detachOcrHost(), []);
  if (!wanted || !Web) return null;
  return (
    <View style={styles.hidden} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Web
        ref={ref}
        source={{ html: OCR_HOST_HTML, baseUrl: "https://qrelay.local/" }}
        originWhitelist={["*"]}
        javaScriptEnabled
        onMessage={(e: WebViewMessageEvent) => {
          let msg: { type: string };
          try {
            msg = JSON.parse(e.nativeEvent.data);
          } catch {
            return;
          }
          if (msg.type === "host") {
            attachOcrHost({ post: (json) => ref.current?.postMessage(json) });
          } else {
            deliverOcrReply(msg as WorkerReply);
          }
        }}
        onRenderProcessGone={() => ocrHostLost()}
        onContentProcessDidTerminate={() => {
          ocrHostLost();
          ref.current?.reload();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // A real (if tiny) size: some Android versions pause scripts in a 0×0 WebView.
  hidden: { position: "absolute", left: 0, top: 0, width: 2, height: 2, opacity: 0 },
});
