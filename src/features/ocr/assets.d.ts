// Metro turns these into asset module ids (see metro.config.js and scripts/ocr-assets.mjs).
declare module '*.ocrjs' {
  const asset: number;
  export default asset;
}
declare module '*.wasm' {
  const asset: number;
  export default asset;
}
declare module '*.gz' {
  const asset: number;
  export default asset;
}
