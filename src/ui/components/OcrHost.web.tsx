// On the web and desktop the text reader's worker runs in the page itself
// (features/ocr/ocr.web.ts), so there is nothing to host.
export function OcrHost() {
  return null;
}
