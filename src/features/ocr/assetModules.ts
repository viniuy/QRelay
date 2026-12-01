/* eslint-disable @typescript-eslint/no-require-imports */
// Bundled with the app; nothing is downloaded when the text reader starts.
export const OCR_MODULES = {
  core: require('../../../assets/ocr/tesseract-glue.ocrjs') as number,
  wasm: require('../../../assets/ocr/tesseract-core.wasm') as number,
  langs: [
    { name: 'eng', module: require('../../../assets/ocr/eng.traineddata.gz') as number },
    { name: 'fil', module: require('../../../assets/ocr/fil.traineddata.gz') as number },
  ],
};
