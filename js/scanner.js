// Barcodescanner. Gebruikt de ingebouwde BarcodeDetector (Android/Chrome) en anders
// de lokaal meegeleverde html5-qrcode-bibliotheek (nodig op iPhone/Safari).

const FORMATS_NATIVE = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
let active = null;

function loadLib() {
  if (window.__Html5QrcodeLibrary__) return Promise.resolve(window.__Html5QrcodeLibrary__);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/html5-qrcode.min.js';
    s.onload = () => resolve(window.__Html5QrcodeLibrary__);
    s.onerror = () => reject(new Error('Scanner kon niet laden.'));
    document.head.appendChild(s);
  });
}

async function nativeSupported() {
  if (!('BarcodeDetector' in window)) return false;
  try {
    const f = await window.BarcodeDetector.getSupportedFormats();
    return FORMATS_NATIVE.some((x) => f.includes(x));
  } catch {
    return false;
  }
}

// container: leeg element. onCode(code) wordt één keer aangeroepen.
export async function startScanner(container, onCode) {
  await stopScanner();
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera niet beschikbaar in deze browser.');
  let done = false;
  const hit = (code) => {
    if (done || !/^\d{8,14}$/.test(code)) return;
    done = true;
    navigator.vibrate?.(60);
    stopScanner().then(() => onCode(code));
  };

  if (await nativeSupported()) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.muted = true;
    video.srcObject = stream;
    video.className = 'scan-video';
    container.innerHTML = '';
    container.appendChild(video);
    await video.play();
    const det = new window.BarcodeDetector({ formats: FORMATS_NATIVE });
    const me = { timer: 0, stopped: false };
    me.stop = async () => { me.stopped = true; clearTimeout(me.timer); stream.getTracks().forEach((t) => t.stop()); };
    const tick = async () => {
      if (me.stopped || done) return;
      try {
        const codes = await det.detect(video);
        if (codes[0]) hit(codes[0].rawValue);
      } catch {}
      if (!me.stopped) me.timer = setTimeout(tick, 180);
    };
    active = me;
    tick();
    return;
  }

  // iPhone/Safari: bibliotheek met een hoge resolutie (streepjescodes hebben scherpte nodig)
  // en een breed, laag scanvak. Lukt het niet, dan valt de app terug op een foto (scanImage).
  const lib = await loadLib();
  container.innerHTML = '<div id="scan-lib"></div>';
  const scanner = makeLibScanner(lib, 'scan-lib');
  active = { stop: async () => { try { await scanner.stop(); } catch {} try { scanner.clear(); } catch {} } };
  const cfg = {
    fps: 15,
    disableFlip: true,
    qrbox: (w, h) => ({ width: Math.max(200, Math.floor(w * 0.9)), height: Math.max(80, Math.floor(Math.min(h, w) * 0.4)) }),
    videoConstraints: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] },
  };
  try {
    await scanner.start({ facingMode: 'environment' }, cfg, (text) => hit(text), () => {});
  } catch (e) {
    // Sommige toestellen weigeren de hoge resolutie: probeer het eenvoudig opnieuw.
    delete cfg.videoConstraints;
    await scanner.start({ facingMode: 'environment' }, cfg, (text) => hit(text), () => {});
  }
}

function makeLibScanner(lib, id) {
  const F = lib.Html5QrcodeSupportedFormats;
  return new lib.Html5Qrcode(id, {
    formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E],
    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    verbose: false,
  });
}

// Barcode uit een foto lezen (betrouwbaar op iPhone: de foto is scherp en goed belicht).
export async function scanImage(file) {
  await stopScanner();
  if (!('BarcodeDetector' in window) || !(await nativeSupported())) {
    const lib = await loadLib();
    let el = document.getElementById('scan-file');
    if (!el) { el = document.createElement('div'); el.id = 'scan-file'; el.hidden = true; document.body.appendChild(el); }
    const sc = makeLibScanner(lib, 'scan-file');
    try {
      const text = await sc.scanFile(file, false);
      return /^\d{8,14}$/.test(text) ? text : null;
    } catch { return null; } finally { try { sc.clear(); } catch {} }
  }
  const bmp = await createImageBitmap(file);
  const codes = await new window.BarcodeDetector({ formats: FORMATS_NATIVE }).detect(bmp);
  return codes[0]?.rawValue || null;
}

export async function stopScanner() {
  const a = active;
  active = null;
  if (a) await a.stop();
}
