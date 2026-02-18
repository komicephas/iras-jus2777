const CFG = window.PRESENTATION_CONFIG;
const STORAGE_KEY = 'ira_presentation_settings_v1';
const STORAGE_INDEX_KEY = 'ira_presentation_last_index_v1';

const slides = Array.from(document.querySelectorAll('.slide'));
const dotsWrap = document.getElementById('dots');
const title = document.getElementById('slideTitle');
const counter = document.getElementById('counter');
const progressFill = document.getElementById('progressFill');
const interpage = document.getElementById('interpage');
const downloadBtn = document.getElementById('downloadBtn');
const pngBtn = document.getElementById('pngBtn');
const helpBtn = document.getElementById('helpBtn');
const helpOverlay = document.getElementById('helpOverlay');
const closeHelpBtn = document.getElementById('closeHelpBtn');
const srAnnounce = document.getElementById('srAnnounce');
const resumeToast = document.getElementById('resumeToast');
const resumeYesBtn = document.getElementById('resumeYesBtn');
const resumeNoBtn = document.getElementById('resumeNoBtn');

let index = 0;
let wheelLocked = false;
let touchStartX = 0;
let transitioning = false;
let queuedIndex = null;

const state = {
  ...CFG.defaults,
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches
};

const I18N = {
  fr: { prev: 'Precedent', next: 'Suivant', pdf: 'PDF', png: 'PNG', help: 'Aide', fs: 'Plein ecran', resume: 'Reprendre la presentation la ou vous etiez ?', yes: 'Reprendre', no: 'Recommencer', keys: 'Raccourcis clavier' },
  en: { prev: 'Previous', next: 'Next', pdf: 'PDF', png: 'PNG', help: 'Help', fs: 'Fullscreen', resume: 'Resume your presentation from where you left?', yes: 'Resume', no: 'Restart', keys: 'Keyboard shortcuts' }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function saveSettings() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function loadSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    Object.assign(state, CFG.defaults, parsed, { reducedMotion: state.reducedMotion });
  } catch (_) {}
}

function applyVisualState() {
  document.body.classList.toggle('theme-corporate', state.theme === 'corporate');
  document.body.classList.toggle('mode-readable', state.readable);
  document.body.classList.toggle('mode-fast', state.fast);
  document.body.classList.toggle('mode-low-memory', state.lowMemory);
  document.body.classList.toggle('text-large', state.textSize === 'large');

  const t = I18N[state.lang] || I18N.fr;
  document.getElementById('prevBtn').textContent = t.prev;
  document.getElementById('nextBtn').textContent = t.next;
  document.getElementById('downloadBtn').textContent = t.pdf;
  document.getElementById('pngBtn').textContent = t.png;
  document.getElementById('helpBtn').textContent = t.help;
  document.getElementById('fullscreenBtn').textContent = t.fs;
  document.querySelector('#resumeToast p').textContent = t.resume;
  resumeYesBtn.textContent = t.yes;
  resumeNoBtn.textContent = t.no;
  document.querySelector('.help-card h3').textContent = t.keys;
}

function buildDots() {
  dotsWrap.innerHTML = '';
  slides.forEach((_, i) => {
    const dot = document.createElement('button');
    dot.className = 'dot';
    dot.type = 'button';
    dot.setAttribute('aria-label', `Aller a la slide ${i + 1}`);
    dot.addEventListener('click', () => transitionTo(i));
    dotsWrap.appendChild(dot);
  });
}

function isHelpOpen() { return !helpOverlay.hasAttribute('hidden'); }
function toggleHelp(show) {
  const shouldShow = typeof show === 'boolean' ? show : !isHelpOpen();
  helpOverlay.hidden = !shouldShow;
  helpOverlay.style.display = shouldShow ? 'grid' : 'none';
}

function announceSlide() {
  const total = slides.length;
  srAnnounce.textContent = `${slides[index].dataset.title || 'Slide'} ${index + 1} sur ${total}`;
}

function refresh() {
  slides.forEach((slide, i) => {
    slide.classList.toggle('active', i === index);
    if (i === index) {
      slide.querySelectorAll('.build').forEach((el) => {
        el.style.animation = 'none';
        el.offsetHeight;
        el.style.animation = '';
      });
    }
  });

  Array.from(document.querySelectorAll('.dot')).forEach((d, i) => d.classList.toggle('active', i === index));

  const total = slides.length;
  title.textContent = slides[index].dataset.title || `Slide ${index + 1}`;
  counter.textContent = `${index + 1} / ${total}`;
  progressFill.style.width = `${((index + 1) / total) * 100}%`;
  localStorage.setItem(STORAGE_INDEX_KEY, String(index));
  announceSlide();
}

function transitionDurationForSlide(next) {
  const content = slides[next]?.innerText || '';
  const len = Math.min(content.length, 900);
  const kind = slides[next]?.dataset.kind || 'section';
  let base = CFG.timings.baseTransitionMs + Math.floor(len * 0.18);
  if (kind === 'proof') base += 70;
  if (kind === 'closing') base += 110;
  if (kind === 'quote') base -= 40;
  if (state.fast) base = Math.floor(base * CFG.timings.fastMultiplier);
  if (state.reducedMotion || state.lowMemory) base = 280;
  return Math.max(CFG.timings.minTransitionMs, Math.min(base, CFG.timings.maxTransitionMs));
}

function playWhoosh(durationMs, direction) {
  if (state.mute || state.reducedMotion || state.lowMemory) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const env = Math.exp(-6 * t);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const biquad = ctx.createBiquadFilter();
    biquad.type = 'bandpass';
    biquad.frequency.value = direction >= 0 ? 1200 : 900;
    biquad.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + Math.min(0.32, durationMs / 1000));
    source.connect(biquad).connect(gain).connect(ctx.destination);
    source.start();
    source.stop(ctx.currentTime + 0.34);
  } catch (_) {}
}

async function playTransition(direction, next) {
  if (!interpage) return;
  const durationMs = transitionDurationForSlide(next);
  interpage.style.setProperty('--transition-ms', `${durationMs}ms`);
  interpage.classList.remove('dir-forward', 'dir-back', 'kind-hero', 'kind-proof', 'kind-closing');
  interpage.classList.add(direction >= 0 ? 'dir-forward' : 'dir-back');
  const kind = slides[next]?.dataset.kind;
  if (kind === 'hero') interpage.classList.add('kind-hero');
  if (kind === 'proof') interpage.classList.add('kind-proof');
  if (kind === 'closing') interpage.classList.add('kind-closing');
  interpage.classList.add('play');
  playWhoosh(durationMs, direction);
  await sleep(durationMs);
  interpage.classList.remove('play', 'dir-forward', 'dir-back', 'kind-hero', 'kind-proof', 'kind-closing');
}

async function transitionTo(next) {
  if (next < 0 || next >= slides.length || next === index) return;
  if (transitioning) { queuedIndex = next; return; }

  transitioning = true;
  queuedIndex = null;
  const dir = next > index ? 1 : -1;
  const durationMs = transitionDurationForSlide(next);
  const transitionPromise = playTransition(dir, next);
  await sleep(Math.min(300, Math.floor(durationMs * 0.35)));
  index = next;
  refresh();
  await transitionPromise;

  transitioning = false;
  if (queuedIndex !== null && queuedIndex !== index) {
    const target = queuedIndex;
    queuedIndex = null;
    transitionTo(target);
  }
}

function next() { if (index < slides.length - 1) transitionTo(index + 1); }
function prev() { if (index > 0) transitionTo(index - 1); }

async function waitAllImagesReady() {
  const imgTags = Array.from(document.querySelectorAll('img'));
  const waits = imgTags.map((img) => {
    if (img.complete && img.naturalWidth > 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => resolve();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      setTimeout(done, 2500);
    });
  });
  await Promise.all(waits);
  if (document.fonts?.ready) await document.fonts.ready;
}

function withExportMode(on) { document.body.classList.toggle('exporting-pdf', on); }

async function captureSlide(slideEl, scale) {
  slideEl.classList.add('capture-mode');
  await sleep(60);

  const attempts = [
    { scale, useCORS: true, allowTaint: true, foreignObjectRendering: false },
    { scale: Math.max(1, scale * 0.85), useCORS: true, allowTaint: true, foreignObjectRendering: true },
    { scale: 1, useCORS: true, allowTaint: true, foreignObjectRendering: false }
  ];

  let lastError = null;
  for (const opt of attempts) {
    try {
      const canvas = await window.html2canvas(slideEl, {
        scale: opt.scale,
        useCORS: opt.useCORS,
        allowTaint: opt.allowTaint,
        foreignObjectRendering: opt.foreignObjectRendering,
        backgroundColor: '#FFFFFF',
        logging: false
      });
      slideEl.classList.remove('capture-mode');
      return canvas;
    } catch (err) {
      lastError = err;
      await sleep(40);
    }
  }

  slideEl.classList.remove('capture-mode');
  throw lastError || new Error('Capture impossible');
}

async function exportSlidesToPdf() {
  if (!window.html2canvas || !window.jspdf?.jsPDF) {
    alert('Module PDF indisponible. Recharge la page puis reessaie.');
    return;
  }
  if (transitioning) return;

  const jsPDF = window.jspdf.jsPDF;
  const prevIndex = index;
  const prevLabel = downloadBtn.textContent;
  const scale = CFG.export.pdfQualityScale[state.pdfQuality] || 1.2;
  downloadBtn.disabled = true;
  downloadBtn.textContent = state.lang === 'en' ? 'Building PDF...' : 'Generation PDF...';

  try {
    await waitAllImagesReady();
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4', compress: true });
    withExportMode(true);

        const failedSlides = [];

    for (let i = 0; i < slides.length; i += 1) {
      index = i;
      refresh();
      await sleep(240);

      try {
        const canvas = await captureSlide(slides[i], scale);
        const imageData = canvas.toDataURL('image/jpeg', 0.95);
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const ratio = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
        const drawWidth = canvas.width * ratio;
        const drawHeight = canvas.height * ratio;
        const offsetX = (pageWidth - drawWidth) / 2;
        const offsetY = (pageHeight - drawHeight) / 2;

        if (i > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(imageData, 'JPEG', offsetX, offsetY, drawWidth, drawHeight, undefined, 'FAST');
      } catch (slideErr) {
        console.error('PDF_SLIDE_CAPTURE_ERROR', i + 1, slideErr);
        failedSlides.push(i + 1);
        if (i > 0) pdf.addPage('a4', 'landscape');
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        pdf.setFillColor(255, 255, 255);
        pdf.rect(0, 0, pageWidth, pageHeight, 'F');
        pdf.setTextColor(31, 32, 32);
        pdf.setFontSize(16);
        pdf.text(`Slide ${i + 1} non capturee`, 40, 60);
      }
    }

    if (failedSlides.length > 0) {
      console.warn('Slides non capturees:', failedSlides.join(', '));
    }

    pdf.save(`Presentation_JUS_IRA_${new Date().toISOString().slice(0, 10)}.pdf`);
  } catch (error) {
    console.error('PDF_EXPORT_ERROR', error);
    alert(`Erreur lors de la generation du PDF.\nDetail: ${error?.message || error}`);
  } finally {
    withExportMode(false);
    index = prevIndex;
    refresh();
    downloadBtn.disabled = false;
    downloadBtn.textContent = I18N[state.lang].pdf;
  }
}

async function exportCurrentSlidePng() {
  if (!window.html2canvas) return;
  withExportMode(true);
  try {
    const canvas = await captureSlide(slides[index], 2);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `slide_${index + 1}.png`;
    link.click();
  } finally {
    withExportMode(false);
  }
}

function setupResumePrompt() {
  const stored = Number(localStorage.getItem(STORAGE_INDEX_KEY) || '0');
  if (stored > 0 && stored < slides.length) {
    resumeToast.removeAttribute('hidden');
    resumeYesBtn.onclick = () => { index = stored; refresh(); resumeToast.setAttribute('hidden', ''); };
    resumeNoBtn.onclick = () => { index = 0; refresh(); resumeToast.setAttribute('hidden', ''); localStorage.removeItem(STORAGE_INDEX_KEY); };
  }
}

function registerServiceWorker() {
  if (location.protocol === 'file:') return;
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker.getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .then(() => navigator.serviceWorker.register('sw.js'))
    .catch((e) => console.warn('SW register failed', e));
}

window.addEventListener('error', (e) => {
  try {
    const logs = JSON.parse(localStorage.getItem('ira_client_errors') || '[]');
    logs.push({ msg: e.message, at: new Date().toISOString() });
    localStorage.setItem('ira_client_errors', JSON.stringify(logs.slice(-20)));
  } catch (_) {}
});

// Controls

document.getElementById('nextBtn').addEventListener('click', next);
document.getElementById('prevBtn').addEventListener('click', prev);
downloadBtn.addEventListener('click', exportSlidesToPdf);
pngBtn.addEventListener('click', exportCurrentSlidePng);
helpBtn?.addEventListener('click', () => toggleHelp(true));
closeHelpBtn?.addEventListener('click', () => toggleHelp(false));
helpOverlay?.addEventListener('click', (e) => { if (e.target === helpOverlay) toggleHelp(false); });

document.getElementById('fullscreenBtn').addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch (_) {}
});

window.addEventListener('keydown', (e) => {
  if (isHelpOpen()) {
    if (e.key === 'Escape' || e.key === CFG.shortcuts.help) {
      e.preventDefault();
      toggleHelp(false);
    }
    return;
  }
  if (CFG.shortcuts.next.includes(e.key)) { e.preventDefault(); next(); }
  if (CFG.shortcuts.prev.includes(e.key)) { e.preventDefault(); prev(); }
  if (e.key === CFG.shortcuts.home) { e.preventDefault(); transitionTo(0); }
  if (e.key === CFG.shortcuts.end) { e.preventDefault(); transitionTo(slides.length - 1); }
  if (e.key.toLowerCase() === CFG.shortcuts.fullscreen) document.getElementById('fullscreenBtn').click();
  if (e.key === CFG.shortcuts.help) toggleHelp();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); exportSlidesToPdf(); }
});

window.addEventListener('wheel', (e) => {
  if (wheelLocked || transitioning) return;
  if (Math.abs(e.deltaY) < 20) return;
  wheelLocked = true;
  if (e.deltaY > 0) next(); else prev();
  setTimeout(() => { wheelLocked = false; }, 400);
}, { passive: true });

window.addEventListener('touchstart', (e) => { touchStartX = e.changedTouches[0].clientX; }, { passive: true });
window.addEventListener('touchend', (e) => {
  if (transitioning) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  if (Math.abs(dx) < 40) return;
  if (dx < 0) next(); else prev();
}, { passive: true });

loadSettings();
applyVisualState();
saveSettings();
buildDots();
refresh();
setupResumePrompt();
registerServiceWorker();



