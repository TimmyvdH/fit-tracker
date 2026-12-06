import { icon } from './icons.js';
// Camera in de app (foto's komen dus niet in je fotobibliotheek), met spookbeeld
// van je vorige foto en een zelfontspanner.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function processImage(source, w, h, mirror = false) {
  const make = (maxSide, q) => {
    const s = Math.min(1, maxSide / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s);
    c.height = Math.round(h * s);
    const g = c.getContext('2d');
    if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(source, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', q));
  };
  return { full: await make(1600, 0.86), thumb: await make(360, 0.72) };
}

export async function fromFile(file) {
  const bmp = await createImageBitmap(file);
  const out = await processImage(bmp, bmp.width, bmp.height);
  bmp.close?.();
  return out;
}

// Opent een schermvullende camera. Geeft {full, thumb} terug, of null bij annuleren.
export function openCamera({ title, ghostUrl }) {
  return new Promise(async (resolve) => {
    let facing = localStorage.getItem('cam-facing') || 'user';
    let stream = null;
    let timer = +(localStorage.getItem('cam-timer') || 0);
    let ghost = ghostUrl ? +(localStorage.getItem('cam-ghost') || 35) : 0;

    const el = document.createElement('div');
    el.className = 'cam';
    el.innerHTML = `
      <div class="cam-view">
        <video playsinline muted autoplay></video>
        ${ghostUrl ? `<img class="cam-ghost" src="${esc(ghostUrl)}" alt="">` : ''}
        <div class="cam-count" hidden></div>
      </div>
      <div class="cam-top">
        <button class="cam-btn" data-c="close" aria-label="Sluiten">${icon('x')}</button>
        <span class="cam-title">${esc(title)}</span>
        <button class="cam-btn" data-c="flip" aria-label="Wissel camera">${icon('refresh-cw')}</button>
      </div>
      <div class="cam-bottom">
        ${ghostUrl ? `<label class="cam-slider">Spookbeeld <input type="range" min="0" max="70" value="${ghost}" data-c="ghost"></label>` : ''}
        <div class="cam-row">
          <button class="cam-btn wide" data-c="timer">Timer ${timer ? timer + ' s' : 'uit'}</button>
          <button class="cam-shutter" data-c="shoot" aria-label="Foto maken"></button>
          <span class="cam-btn wide" style="visibility:hidden"></span>
        </div>
      </div>`;
    document.body.appendChild(el);
    const video = el.querySelector('video');
    const gimg = el.querySelector('.cam-ghost');
    const count = el.querySelector('.cam-count');
    const setGhost = () => { if (gimg) gimg.style.opacity = ghost / 100; };
    setGhost();

    const start = async () => {
      stream?.getTracks().forEach((t) => t.stop());
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } },
          audio: false,
        });
      } catch (e) {
        alert('Camera niet beschikbaar: ' + e.message + '\nJe kunt ook een foto uit je bibliotheek kiezen.');
        finish(null);
        return;
      }
      video.srcObject = stream;
      video.classList.toggle('mirror', facing === 'user');
      if (gimg) gimg.classList.toggle('mirror', false);
      await video.play().catch(() => {});
    };

    const finish = (val) => {
      stream?.getTracks().forEach((t) => t.stop());
      el.remove();
      resolve(val);
    };

    let busy = false;
    const shoot = async () => {
      if (busy) return;
      busy = true;
      for (let i = timer; i > 0; i--) {
        count.hidden = false;
        count.textContent = i;
        await new Promise((r) => setTimeout(r, 1000));
      }
      count.hidden = true;
      el.classList.add('flash');
      const w = video.videoWidth, h = video.videoHeight;
      const out = await processImage(video, w, h, facing === 'user');
      finish(out);
    };

    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-c]');
      if (!b) return;
      const c = b.dataset.c;
      if (c === 'close') finish(null);
      if (c === 'flip') { facing = facing === 'user' ? 'environment' : 'user'; localStorage.setItem('cam-facing', facing); start(); }
      if (c === 'timer') { timer = timer === 0 ? 3 : timer === 3 ? 10 : 0; localStorage.setItem('cam-timer', timer); b.textContent = 'Timer ' + (timer ? timer + ' s' : 'uit'); }
      if (c === 'shoot') shoot();
    });
    el.addEventListener('input', (ev) => {
      if (ev.target.dataset.c === 'ghost') { ghost = +ev.target.value; localStorage.setItem('cam-ghost', ghost); setGhost(); }
    });
    start();
  });
}
