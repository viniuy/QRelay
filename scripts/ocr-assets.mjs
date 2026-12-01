// Copies the Tesseract engine and language data into assets/ocr so Metro bundles
// them with the app (the text reader never downloads anything at run time).
// Runs on postinstall; the folder is generated, so it is git-ignored.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'ocr');
mkdirSync(out, { recursive: true });

const files = [
  // The glue script gets a made-up extension so Metro treats it as an asset, not code.
  // Basenames must differ: Android names raw resources without their extension.
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.js', 'tesseract-glue.ocrjs'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm', 'tesseract-core.wasm'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
  ['node_modules/@tesseract.js-data/fil/4.0.0_best_int/fil.traineddata.gz', 'fil.traineddata.gz'],
];
for (const [from, to] of files) copyFileSync(join(root, from), join(out, to));
console.log(`ocr-assets: copied ${files.length} files to assets/ocr`);
