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

  const lib = await loadLib();
  container.innerHTML = '<div id="scan-lib"></div>';
  const F = lib.Html5QrcodeSupportedFormats;
  const scanner = new lib.Html5Qrcode('scan-lib', {
    formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E],
    verbose: false,
  });
  active = { stop: async () => { try { await scanner.stop(); } catch {} try { scanner.clear(); } catch {} } };
  await scanner.start(
    { facingMode: 'environment' },
    { fps: 12, qrbox: (w, h) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(h, w) * 0.45) }) },
    (text) => hit(text),
    () => {}
  );
}

export async function stopScanner() {
  const a = active;
  active = null;
  if (a) await a.stop();
}
