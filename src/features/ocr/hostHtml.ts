import { OCR_WORKER_SOURCE } from './workerSource';

// The page inside the hidden WebView. It only relays: base64 from React Native
// becomes ArrayBuffers for the worker, and the worker's replies go back as JSON.
// Large assets arrive one message each, then 'init' refers to them by key.
export const OCR_HOST_HTML = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(function () {
  var RN = window.ReactNativeWebView;
  var send = function (m) { RN.postMessage(JSON.stringify(m)); };
  var worker;
  try {
    worker = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(OCR_WORKER_SOURCE).replace(/</g, '\u003c')}], { type: 'text/javascript' })));
  } catch (e) {
    send({ type: 'error', message: 'The text reader could not start here: ' + (e && e.message) });
    return;
  }
  worker.onmessage = function (e) { send(e.data); };
  worker.onerror = function (e) { send({ type: 'error', message: (e && e.message) || 'The text reader stopped.' }); };
  var stash = {};
  var buf = function (b) {
    if (typeof b === 'string' && stash[b]) { var s = stash[b]; delete stash[b]; return s; }
    if (b && typeof b.b64 === 'string') {
      var bin = atob(b.b64), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return u.buffer;
    }
    return b;
  };
  var onMsg = function (e) {
    var m;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    if (m.type === 'asset') { stash[m.key] = buf(m.data); return; }
    if (m.type === 'init') {
      var wasm = buf(m.wasm);
      var langs = m.langs.map(function (l) { return { name: l.name, data: buf(l.data) }; });
      worker.postMessage({ type: 'init', core: m.core, wasm: wasm, langs: langs, dpi: m.dpi }, [wasm].concat(langs.map(function (l) { return l.data; })));
    } else if (m.type === 'recognize') {
      var image = buf(m.image);
      worker.postMessage({ type: 'recognize', id: m.id, image: image }, [image]);
    }
  };
  window.addEventListener('message', onMsg);
  document.addEventListener('message', onMsg);
  send({ type: 'host' });
})();
</script></body></html>`;
