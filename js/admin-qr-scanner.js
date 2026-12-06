// ── CLOSE MODAL ON OVERLAY CLICK ──
document.getElementById('productModal').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal(); });
document.getElementById('orderModal').addEventListener('click', e => { if (e.target === e.currentTarget) closeOrderModal(); });
document.getElementById('nobarQrScannerModal')?.addEventListener('click', e => { if (e.target === e.currentTarget) closeNobarQrScanner(); });

// ── NOBAR QR SCANNER & MERCH HANDOVER ──
let qrVideoStream = null;
let qrScanTimerId = null;
let qrScanLoopActive = false;
let qrFacingMode = 'environment';
let lastQrScannedCode = '';
let lastQrScannedAt = 0;
let qrScanBusy = false;
let qrScanPaused = false;
let qrTorchEnabled = false;
let qrNativeDetector = null;
let qrNativeDetectorChecked = false;
let qrFallbackTickCounter = 0;
let qrAudioCtx = null;
const QR_SAME_CODE_COOLDOWN_MS = 10000;
const QR_SCAN_TIMEOUT_MS = 12000;

function playCheckinBeep(kind = 'success') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!qrAudioCtx || qrAudioCtx.state === 'closed') {
      qrAudioCtx = new AudioCtx();
    }
    if (qrAudioCtx.state === 'suspended') {
      qrAudioCtx.resume().catch(() => { });
    }
    const ctx = qrAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === 'success') {
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (kind === 'warn') {
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else {
      osc.frequency.setValueAtTime(240, ctx.currentTime);
      gain.gain.setValueAtTime(0.16, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch (_) { }
}

function onToggleQrAutoCheckIn() {
  const autoOn = Boolean(document.getElementById('qrAutoCheckInToggle')?.checked);
  const wrap = document.getElementById('qrAutoMarkMerchWrap');
  if (wrap) wrap.style.display = autoOn ? 'inline-flex' : 'none';
  if (autoOn && qrScanPaused) {
    resumeNobarQrScanning(false);
  }
}

function updateQrCameraUiState(stateText, mode = 'active') {
  const statusMsg = document.getElementById('qrCameraStatusMsg');
  const vf = document.getElementById('qrViewfinderBox');
  const box = document.getElementById('qrCameraBox');
  if (statusMsg && stateText) {
    statusMsg.textContent = stateText;
    statusMsg.style.color = mode === 'paused' ? '#fde047' : mode === 'busy' ? '#7dd3fc' : 'var(--aqua)';
  }
  if (vf) {
    vf.style.borderColor = mode === 'paused'
      ? 'rgba(250,204,21,0.75)'
      : mode === 'busy'
        ? 'rgba(74,222,128,0.9)'
        : 'rgba(41,182,246,0.85)';
  }
  if (box) {
    box.style.cursor = mode === 'paused' ? 'pointer' : 'default';
  }
}

function applyLocalNobarTicketUpdate(orderSummary) {
  if (!orderSummary || !orderSummary.id || !adminNobarData || !Array.isArray(adminNobarData.attendees)) return;
  const targetId = String(orderSummary.id).toUpperCase();
  const idx = adminNobarData.attendees.findIndex(a => String(a.orderId || '').toUpperCase() === targetId);
  if (idx === -1) return;
  const prev = adminNobarData.attendees[idx];
  const wasCheckedIn = Boolean(prev.checkedIn || String(prev.status || '').toLowerCase() === 'completed');
  const nowCheckedIn = Boolean(orderSummary.checkedIn || String(orderSummary.status || '').toLowerCase() === 'completed');
  adminNobarData.attendees[idx] = {
    ...prev,
    status: orderSummary.status || prev.status,
    checkedIn: nowCheckedIn,
    checkedInAt: orderSummary.checkedInAt || prev.checkedInAt,
    checkedInBy: orderSummary.checkedInBy || prev.checkedInBy,
    merchClaimed: orderSummary.merchClaimed !== undefined ? Boolean(orderSummary.merchClaimed) : prev.merchClaimed,
    merchClaimedAt: orderSummary.merchClaimedAt !== undefined ? orderSummary.merchClaimedAt : prev.merchClaimedAt
  };
  if (!wasCheckedIn && nowCheckedIn && adminNobarData.stats) {
    const seatQty = Math.max(1, parseInt(orderSummary.qty || prev.qty, 10) || 1);
    adminNobarData.stats.checkedInOrders = (Number(adminNobarData.stats.checkedInOrders) || 0) + 1;
    adminNobarData.stats.checkedInSeats = (Number(adminNobarData.stats.checkedInSeats) || 0) + seatQty;
  }
  renderAdminNobarTable();
}

function refreshAdminNobarBackground() {
  loadAdminNobar().catch(() => { });
}

async function ensureNativeQrDetector() {
  if (qrNativeDetectorChecked) return qrNativeDetector;
  qrNativeDetectorChecked = true;
  try {
    if ('BarcodeDetector' in window && typeof window.BarcodeDetector === 'function') {
      const formats = typeof window.BarcodeDetector.getSupportedFormats === 'function'
        ? await window.BarcodeDetector.getSupportedFormats()
        : ['qr_code'];
      if (Array.isArray(formats) && formats.includes('qr_code')) {
        qrNativeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
      }
    }
  } catch (_) {
    qrNativeDetector = null;
  }
  return qrNativeDetector;
}

async function toggleNobarMerchClaimed(orderId, nextClaimed) {
  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      timeoutMs: QR_SCAN_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_merch_claimed', orderId, claimed: nextClaimed })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal memperbarui status merch');
    showToast('🎁 ' + data.message);
    if (data.order) {
      applyLocalNobarTicketUpdate(data.order);
    }
    refreshAdminNobarBackground();
    if (document.getElementById('orderModal')?.classList.contains('show')) {
      viewOrder(orderId);
    }
    if (data.order && document.getElementById('qrScanResultCard')?.style.display !== 'none') {
      renderQrScanResult({
        valid: true,
        checkInStatus: data.order.checkedIn ? 'already_checked_in' : 'ready',
        canCheckIn: !data.order.checkedIn && data.order.status === 'paid',
        message: data.order.merchClaimed ? 'Merch ditandai sudah diserahkan ke peserta!' : 'Status merch direset.',
        order: data.order
      }, orderId);
    }
  } catch (err) {
    showToast('❌ ' + err.message);
  }
}

function resumeNobarQrScanning(clearResultCard = true) {
  qrScanBusy = false;
  qrScanPaused = false;
  lastQrScannedCode = '';
  lastQrScannedAt = 0;
  if (clearResultCard) {
    lastQrScannedOrder = null;
    lastQrScannedRawCode = '';
    const card = document.getElementById('qrScanResultCard');
    if (card) card.style.display = 'none';
    const inp = document.getElementById('qrManualCodeInput');
    if (inp) inp.value = '';
  }
  const hasLiveTrack = Boolean(qrVideoStream && qrVideoStream.getVideoTracks().some(t => t.readyState === 'live'));
  if (!hasLiveTrack) {
    startNobarCamera();
    return;
  }
  const engineLabel = qrNativeDetector ? 'Kamera aktif (cepat) — arahkan ke QR' : 'Kamera aktif — arahkan QR ke kotak tengah';
  updateQrCameraUiState(engineLabel, 'active');
  if (!qrScanLoopActive) {
    qrScanLoopActive = true;
    scheduleNextQrScanTick(40);
  }
}

async function openNobarQrScanner() {
  const modal = document.getElementById('nobarQrScannerModal');
  if (!modal) return;
  modal.classList.add('show');
  qrScanBusy = false;
  qrScanPaused = false;
  lastQrScannedCode = '';
  lastQrScannedAt = 0;
  lastQrScannedOrder = null;
  lastQrScannedRawCode = '';
  onToggleQrAutoCheckIn();
  const resultEl = document.getElementById('qrScanResultCard');
  if (resultEl) {
    resultEl.style.display = 'none';
    resultEl.innerHTML = '';
  }
  await startNobarCamera();
}

function stopNobarCamera() {
  qrScanLoopActive = false;
  if (qrScanTimerId) {
    clearTimeout(qrScanTimerId);
    qrScanTimerId = null;
  }
  qrTorchEnabled = false;
  const torchBtn = document.getElementById('qrTorchToggleBtn');
  if (torchBtn) {
    torchBtn.style.display = 'none';
    torchBtn.textContent = '🔦 Flash';
  }
  if (qrVideoStream) {
    qrVideoStream.getTracks().forEach(t => {
      try { t.onended = null; t.stop(); } catch (_) { }
    });
    qrVideoStream = null;
  }
  const video = document.getElementById('qrScannerVideo');
  if (video) video.srcObject = null;
}

function closeNobarQrScanner() {
  qrScanBusy = false;
  qrScanPaused = false;
  stopNobarCamera();
  const modal = document.getElementById('nobarQrScannerModal');
  if (modal) modal.classList.remove('show');
}

async function switchNobarScannerCamera() {
  qrFacingMode = qrFacingMode === 'environment' ? 'user' : 'environment';
  qrScanPaused = false;
  await startNobarCamera();
}

async function toggleNobarScannerTorch() {
  if (!qrVideoStream) return;
  const track = qrVideoStream.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return;
  const nextTorch = !qrTorchEnabled;
  try {
    await track.applyConstraints({ advanced: [{ torch: nextTorch }] });
    qrTorchEnabled = nextTorch;
    const torchBtn = document.getElementById('qrTorchToggleBtn');
    if (torchBtn) {
      torchBtn.textContent = qrTorchEnabled ? '🔦 Flash ON' : '🔦 Flash';
      torchBtn.style.background = qrTorchEnabled ? 'rgba(250,204,21,0.22)' : '';
    }
  } catch (_) {
    showToast('Flash/Senter tidak didukung pada kamera ini');
  }
}

async function startNobarCamera() {
  stopNobarCamera();
  const video = document.getElementById('qrScannerVideo');
  if (!video) return;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    updateQrCameraUiState('Kamera tidak didukung di browser ini — gunakan Foto QR / Input Manual.', 'paused');
    return;
  }

  try {
    updateQrCameraUiState('Mengaktifkan kamera...', 'busy');
    await ensureNativeQrDetector();
    qrVideoStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: qrFacingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    const track = qrVideoStream.getVideoTracks()[0];
    if (track) {
      track.onended = () => {
        const modal = document.getElementById('nobarQrScannerModal');
        if (modal && modal.classList.contains('show')) {
          qrScanPaused = true;
          updateQrCameraUiState('Kamera terhenti — tap area kamera untuk aktifkan ulang', 'paused');
        }
      };
      try {
        const caps = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
        }
        const torchBtn = document.getElementById('qrTorchToggleBtn');
        if (torchBtn && caps.torch) {
          torchBtn.style.display = 'inline-flex';
          torchBtn.textContent = '🔦 Flash';
          torchBtn.style.background = '';
        }
      } catch (_) { }
    }
    video.srcObject = qrVideoStream;
    await video.play();
    const engineLabel = qrNativeDetector ? 'Kamera aktif (cepat) — arahkan ke QR' : 'Kamera aktif — arahkan QR ke kotak tengah';
    updateQrCameraUiState(engineLabel, 'active');
    qrFallbackTickCounter = 0;
    qrScanLoopActive = true;
    scheduleNextQrScanTick(60);
  } catch (err) {
    updateQrCameraUiState('Kamera tidak dapat diakses (' + (err.name || 'izin ditolak') + '). Gunakan Foto QR / Input Manual.', 'paused');
  }
}

function scheduleNextQrScanTick(delayMs = 90) {
  if (!qrScanLoopActive) return;
  if (qrScanTimerId) clearTimeout(qrScanTimerId);
  qrScanTimerId = setTimeout(tickNobarQrScan, delayMs);
}

function decodeFrameWithJsQr(video, canvas) {
  if (typeof window.jsQR !== 'function') return null;
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;
  if (vw <= 0 || vh <= 0) return null;

  qrFallbackTickCounter = (qrFallbackTickCounter + 1) % 4;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // 3 dari 4 tick: crop kotak tengah 72% ke 480x480 (4x lebih cepat & fokus ke viewfinder)
  // 1 dari 4 tick: seluruh frame diperkecil ke lebar 480px (jaga-jaga QR agak di pinggir)
  let sx = 0, sy = 0, sw = vw, sh = vh, dw = 480, dh = 480;
  if (qrFallbackTickCounter !== 0) {
    const side = Math.round(Math.min(vw, vh) * 0.72);
    sx = Math.max(0, Math.round((vw - side) / 2));
    sy = Math.max(0, Math.round((vh - side) / 2));
    sw = Math.max(1, side);
    sh = Math.max(1, side);
    dw = Math.min(480, sw);
    dh = dw;
  } else {
    const scale = Math.min(1, 480 / Math.max(vw, vh));
    dw = Math.max(1, Math.round(vw * scale));
    dh = Math.max(1, Math.round(vh * scale));
  }

  if (canvas.width !== dw || canvas.height !== dh) {
    canvas.width = dw;
    canvas.height = dh;
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
  const imageData = ctx.getImageData(0, 0, dw, dh);
  const code = window.jsQR(imageData.data, dw, dh, { inversionAttempts: 'attemptBoth' });
  return code && code.data ? code.data : null;
}

async function tickNobarQrScan() {
  qrScanTimerId = null;
  const modal = document.getElementById('nobarQrScannerModal');
  if (!qrScanLoopActive || !modal || !modal.classList.contains('show')) {
    qrScanLoopActive = false;
    return;
  }

  let nextDelay = qrNativeDetector ? 75 : 100;
  try {
    if (!qrScanBusy && !qrScanPaused && !document.hidden) {
      const video = document.getElementById('qrScannerVideo');
      const canvas = document.getElementById('qrScannerCanvas');
      if (video && video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        let detectedData = null;
        if (qrNativeDetector) {
          try {
            const barcodes = await qrNativeDetector.detect(video);
            if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0].rawValue) {
              detectedData = barcodes[0].rawValue;
            }
          } catch (_) {
            qrNativeDetector = null;
          }
        }
        if (!detectedData && !qrNativeDetector && canvas) {
          detectedData = decodeFrameWithJsQr(video, canvas);
        }

        if (detectedData) {
          const now = Date.now();
          const isSameCodeInCooldown = detectedData === lastQrScannedCode && (now - lastQrScannedAt < QR_SAME_CODE_COOLDOWN_MS);
          if (!qrScanBusy && !isSameCodeInCooldown) {
            lastQrScannedCode = detectedData;
            lastQrScannedAt = now;
            handleScannedQrPayload(detectedData);
          }
        }
      }
    } else {
      nextDelay = 160;
    }
  } catch (_) {
    nextDelay = 180;
  } finally {
    if (qrScanLoopActive && modal.classList.contains('show')) {
      scheduleNextQrScanTick(nextDelay);
    }
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const modal = document.getElementById('nobarQrScannerModal');
  if (!modal || !modal.classList.contains('show')) return;
  const hasLiveTrack = Boolean(qrVideoStream && qrVideoStream.getVideoTracks().some(t => t.readyState === 'live'));
  if (!hasLiveTrack) {
    startNobarCamera();
  } else if (!qrScanLoopActive) {
    qrScanLoopActive = true;
    scheduleNextQrScanTick(80);
  }
});

function scanQrFromUploadedImage(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (typeof window.jsQR !== 'function') {
    showToast('❌ Library pembaca QR belum siap, coba beberapa detik lagi.');
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.getElementById('qrScannerCanvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      function tryDecode(sx, sy, sw, sh, dw, dh) {
        canvas.width = dw;
        canvas.height = dh;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dw, dh);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
        const imageData = ctx.getImageData(0, 0, dw, dh);
        return window.jsQR(imageData.data, dw, dh, { inversionAttempts: 'attemptBoth' });
      }

      // Pass 1: original full image (capped at 1400px for speed/accuracy)
      const maxDim = Math.max(img.width, img.height);
      const scale1 = maxDim > 1400 ? 1400 / maxDim : 1;
      let code = tryDecode(0, 0, img.width, img.height, Math.round(img.width * scale1), Math.round(img.height * scale1));

      // Pass 2: downscaled pass (helps jsQR on large screenshots / E-Ticket cards)
      if (!code && maxDim > 720) {
        const scale2 = 720 / maxDim;
        code = tryDecode(0, 0, img.width, img.height, Math.round(img.width * scale2), Math.round(img.height * scale2));
      }

      // Pass 3: upper-center crop (targets the QR area inside full E-Ticket PNG cards)
      if (!code) {
        const cw = Math.round(img.width * 0.72);
        const ch = Math.round(img.height * 0.55);
        const cx = Math.round((img.width - cw) / 2);
        const cy = Math.round(img.height * 0.12);
        code = tryDecode(cx, cy, cw, ch, Math.min(cw, 700), Math.min(ch, 700));
      }

      if (code && code.data) {
        qrScanBusy = false;
        handleScannedQrPayload(code.data);
      } else {
        playCheckinBeep('error');
        renderQrScanResult({
          valid: false,
          checkInStatus: 'not_found',
          message: 'QR Code tidak terdeteksi di dalam gambar yang dipilih. Pastikan gambar QR terlihat jelas.'
        });
      }
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function verifyManualNobarQr() {
  const inp = document.getElementById('qrManualCodeInput');
  const val = inp ? inp.value.trim() : '';
  if (!val) {
    showToast('Masukkan nomor Invoice (INV-...) atau kode QR terlebih dahulu');
    return;
  }
  qrScanBusy = false;
  qrScanPaused = false;
  handleScannedQrPayload(val);
}

async function handleScannedQrPayload(rawCode) {
  if (qrScanBusy) return;
  qrScanBusy = true;
  const autoMode = Boolean(document.getElementById('qrAutoCheckInToggle')?.checked);
  const autoMarkMerch = Boolean(document.getElementById('qrAutoMarkMerchToggle')?.checked);
  updateQrCameraUiState(autoMode ? '⚡ Memproses Auto Check-in...' : '⏳ Memeriksa tiket...', 'busy');
  const resultEl = document.getElementById('qrScanResultCard');
  if (resultEl) {
    resultEl.style.display = 'block';
    resultEl.style.background = 'rgba(3,9,31,0.85)';
    resultEl.style.border = '1px solid var(--aqua)';
    resultEl.innerHTML = `<div style="text-align:center; padding:0.75rem; color:var(--aqua); font-weight:700;">${autoMode ? '⚡ Memverifikasi & Auto Check-in...' : '⏳ Memeriksa keaslian tiket...'}</div>`;
  }

  try {
    // Mode Auto Check-in: cukup 1x request langsung (oneShot) tanpa double round-trip!
    const payload = autoMode
      ? { action: 'checkin', oneShot: true, qrData: rawCode, markMerchClaimed: autoMarkMerch }
      : { action: 'verify_qr', qrData: rawCode };

    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      timeoutMs: QR_SCAN_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal memeriksa QR');

    if (data.checkInStatus === 'checked_in' || data.checkInStatus === 'ready') {
      playCheckinBeep('success');
    } else if (data.checkInStatus === 'already_checked_in' || data.checkInStatus === 'unverified_payment') {
      playCheckinBeep('warn');
    } else {
      playCheckinBeep('error');
    }

    renderQrScanResult(data, rawCode);

    if (data.checkInStatus === 'checked_in' && data.order) {
      applyLocalNobarTicketUpdate(data.order);
      refreshAdminNobarBackground();
    }

    // Mode manual preview tiket valid: jeda kamera sementara agar tidak ter-timpa saat panitia baca nama & klik Konfirmasi.
    // Mode Auto Check-in / sudah selesai check-in: kamera tetap siap langsung scan QR peserta berikutnya!
    if (!autoMode && data.canCheckIn) {
      qrScanPaused = true;
      updateQrCameraUiState('⏸ Konfirmasi check-in di bawah (atau tap kamera untuk scan lain)', 'paused');
    } else {
      qrScanPaused = false;
      const engineLabel = qrNativeDetector ? '✓ Siap scan QR berikutnya (mode cepat)' : '✓ Siap scan QR berikutnya';
      updateQrCameraUiState(engineLabel, 'active');
    }
  } catch (err) {
    playCheckinBeep('error');
    renderQrScanResult({ valid: false, checkInStatus: 'error', message: err.message }, rawCode);
    qrScanPaused = false;
    lastQrScannedCode = '';
    updateQrCameraUiState('Gagal cek — arahkan ulang QR atau coba lagi', 'paused');
  } finally {
    qrScanBusy = false;
  }
}

async function confirmQrCheckIn(rawCodeOrId, markMerch = false) {
  if (qrScanBusy) return;
  qrScanBusy = true;
  updateQrCameraUiState('⏳ Menyimpan check-in...', 'busy');
  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      timeoutMs: QR_SCAN_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'checkin', oneShot: true, qrData: rawCodeOrId, markMerchClaimed: markMerch })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal melakukan check-in');

    if (data.alreadyCheckedIn || data.checkInStatus === 'already_checked_in') {
      playCheckinBeep('warn');
    } else if (data.checkInStatus === 'checked_in') {
      playCheckinBeep('success');
    } else {
      playCheckinBeep('error');
    }

    renderQrScanResult(data, rawCodeOrId);
    lastQrScannedCode = rawCodeOrId;
    lastQrScannedAt = Date.now();
    qrScanPaused = false;
    updateQrCameraUiState('✓ Selesai — langsung arahkan ke QR peserta berikutnya', 'active');

    if (data.order) {
      applyLocalNobarTicketUpdate(data.order);
    }
    refreshAdminNobarBackground();
  } catch (err) {
    playCheckinBeep('error');
    showToast('❌ ' + err.message);
    updateQrCameraUiState('Gagal simpan — silakan klik Konfirmasi lagi', 'paused');
  } finally {
    qrScanBusy = false;
  }
}

let lastQrScannedOrder = null;
let lastQrScannedRawCode = '';
let otsPolaroidState = {
  orderId: '',
  oldQty: 0,
  unitPrice: 60000,
  baseTotal: 0,
  paymentMethod: 'qris',
  maxQty: 50
};

async function openNobarPolaroidModal(orderId) {
  const cleanOid = String(orderId || '').trim().toUpperCase();
  if (!cleanOid) return;

  let target = (adminNobarData.attendees || []).find(a => String(a.orderId || '').toUpperCase() === cleanOid);
  if (!target && lastQrScannedOrder && String(lastQrScannedOrder.id || '').toUpperCase() === cleanOid) {
    target = {
      orderId: lastQrScannedOrder.id,
      customerName: lastQrScannedOrder.customerName,
      tierLabel: lastQrScannedOrder.tierLabel,
      participants: lastQrScannedOrder.participants,
      qty: lastQrScannedOrder.qty,
      total: lastQrScannedOrder.total,
      status: lastQrScannedOrder.status,
      polaroidQty: lastQrScannedOrder.polaroidQty,
      polaroidUnitPrice: lastQrScannedOrder.polaroidUnitPrice,
      polaroidTotal: lastQrScannedOrder.polaroidTotal,
      polaroidOtsLogs: lastQrScannedOrder.polaroidOtsLogs || []
    };
  }

  if (!target) {
    try {
      const res = await adminFetch('/api/orders?id=' + encodeURIComponent(cleanOid));
      const ord = await res.json();
      if (res.ok && ord) {
        let shipObj = {};
        try { shipObj = typeof ord.shipping === 'string' ? JSON.parse(ord.shipping) : (ord.shipping || {}); } catch (_) { }
        const nb = shipObj.nobarTicket || {};
        target = {
          orderId: ord.id,
          customerName: ord.customerName,
          tierLabel: nb.tierLabel || nb.tier || 'Tiket Nobar',
          participants: Array.isArray(nb.participants) ? nb.participants : [ord.customerName],
          qty: parseInt(nb.qty, 10) || 1,
          total: Number(ord.total) || 0,
          status: ord.status,
          polaroidQty: Math.max(0, parseInt(nb.polaroidQty, 10) || 0),
          polaroidUnitPrice: Number(nb.polaroidUnitPrice) || 0,
          polaroidTotal: Number(nb.polaroidTotal) || 0,
          polaroidOtsLogs: Array.isArray(nb.polaroidOtsLogs) ? nb.polaroidOtsLogs : []
        };
      }
    } catch (_) { }
  }

  if (!target) {
    showToast('❌ Data pesanan tiket tidak ditemukan');
    return;
  }
  if (String(target.status || '').toLowerCase() === 'cancelled') {
    showToast('❌ Pesanan yang sudah dibatalkan tidak bisa ditambah Polaroid');
    return;
  }

  const cfg = adminNobarData.viewedConfig || adminNobarData.config || {};
  const oldQty = Math.max(0, parseInt(target.polaroidQty, 10) || 0);
  const fallbackPrice = Math.max(1000, parseInt(cfg.pricePolaroid, 10) || 60000);
  const unitPrice = oldQty > 0 && Number(target.polaroidUnitPrice) > 0
    ? Number(target.polaroidUnitPrice)
    : fallbackPrice;
  const oldPolTotal = oldQty > 0
    ? (Number(target.polaroidTotal) > 0 ? Number(target.polaroidTotal) : oldQty * unitPrice)
    : 0;
  const baseTotal = Math.max(0, (Number(target.total) || 0) - oldPolTotal);
  const maxQty = Math.max(50, parseInt(cfg.maxPolaroidPerOrder, 10) || 30);

  otsPolaroidState = {
    orderId: target.orderId,
    oldQty,
    unitPrice,
    baseTotal,
    paymentMethod: 'qris',
    maxQty
  };

  const participantsText = Array.isArray(target.participants) && target.participants.length
    ? target.participants.join(', ')
    : (target.customerName || '-');

  const metaEl = document.getElementById('otsPolaroidOrderMeta');
  if (metaEl) {
    metaEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">
        <strong style="font-family:monospace;color:var(--aqua);font-size:0.86rem;">#${escapeHtml(target.orderId)}</strong>
        <span style="background:rgba(41,182,246,0.18);color:#7dd3fc;padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:800;">${escapeHtml(target.tierLabel || 'Tiket Nobar')} • ${parseInt(target.qty, 10) || 1} Kursi</span>
      </div>
      <div><strong style="color:var(--white);">${escapeHtml(target.customerName || '-')}</strong>${participantsText !== target.customerName ? ` <span style="color:var(--text-muted);">(${escapeHtml(participantsText)})</span>` : ''}</div>
      <div style="margin-top:0.25rem;font-size:0.77rem;color:#94a3b8;">
        Saat ini: <strong style="color:#7dd3fc;">${oldQty} Foto Polaroid</strong> • Harga satuan: <strong style="color:var(--white);">${formatPrice(unitPrice)}</strong> / foto
      </div>
    `;
  }

  const qtyInput = document.getElementById('otsPolaroidQtyInput');
  if (qtyInput) {
    qtyInput.max = String(maxQty);
    qtyInput.value = String(oldQty);
  }

  const histWrap = document.getElementById('otsPolaroidHistoryWrap');
  const histList = document.getElementById('otsPolaroidHistoryList');
  const logs = Array.isArray(target.polaroidOtsLogs) ? target.polaroidOtsLogs : [];
  if (histWrap && histList) {
    if (logs.length > 0) {
      histWrap.style.display = 'block';
      histList.innerHTML = logs.slice().reverse().map(log => {
        const dQty = Number(log.deltaQty) || 0;
        const dAmt = Number(log.deltaAmount) || 0;
        const sign = dQty > 0 ? `+${dQty}` : `${dQty}`;
        const amtText = dAmt >= 0 ? `+${formatPrice(dAmt)}` : `-${formatPrice(Math.abs(dAmt))}`;
        const badgeColor = dQty > 0 ? '#4ade80' : '#fbbf24';
        const timeStr = log.at
          ? new Date(log.at).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' WIB'
          : '-';
        return `
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;padding:0.35rem 0.5rem;background:rgba(15,23,42,0.55);border-radius:7px;">
            <div>
              <strong style="color:${badgeColor};">${sign} Foto</strong> (${log.fromQty} → ${log.toQty})
              • <span style="color:#7dd3fc;font-weight:700;">${escapeHtml(formatPolaroidOtsMethodLabel(log.paymentMethod))}</span>
              ${log.note ? `<div style="color:#94a3b8;font-size:0.72rem;margin-top:2px;">"${escapeHtml(log.note)}"</div>` : ''}
              <div style="color:#64748b;font-size:0.7rem;margin-top:2px;">${timeStr}${log.by ? ` • oleh ${escapeHtml(log.by)}` : ''}</div>
            </div>
            <strong style="color:${badgeColor};white-space:nowrap;">${amtText}</strong>
          </div>
        `;
      }).join('');
    } else {
      histWrap.style.display = 'none';
      histList.innerHTML = '';
    }
  }

  selectOtsPolaroidPayMethod('qris');
  updateOtsPolaroidPreview();
  document.getElementById('nobarPolaroidModal')?.classList.add('show');
}

function closeNobarPolaroidModal() {
  document.getElementById('nobarPolaroidModal')?.classList.remove('show');
}

function selectOtsPolaroidPayMethod(method) {
  otsPolaroidState.paymentMethod = method === 'cash' ? 'cash' : 'qris';
  document.getElementById('otsPayBtnQris')?.classList.toggle('active', otsPolaroidState.paymentMethod === 'qris');
  document.getElementById('otsPayBtnCash')?.classList.toggle('active', otsPolaroidState.paymentMethod === 'cash');
  updateOtsPolaroidPreview();
}

function adjustOtsPolaroidQty(delta) {
  const input = document.getElementById('otsPolaroidQtyInput');
  if (!input) return;
  const cur = Math.max(0, parseInt(input.value, 10) || 0);
  const next = Math.max(0, Math.min(otsPolaroidState.maxQty, cur + delta));
  input.value = String(next);
  updateOtsPolaroidPreview();
}

function setOtsPolaroidQtyDirect(val) {
  const input = document.getElementById('otsPolaroidQtyInput');
  if (!input) return;
  const next = Math.max(0, Math.min(otsPolaroidState.maxQty, parseInt(val, 10) || 0));
  input.value = String(next);
  updateOtsPolaroidPreview();
}

function updateOtsPolaroidPreview() {
  const input = document.getElementById('otsPolaroidQtyInput');
  const nextQty = Math.max(0, Math.min(otsPolaroidState.maxQty, parseInt(input?.value, 10) || 0));
  const { oldQty, unitPrice, baseTotal, maxQty } = otsPolaroidState;
  const deltaQty = nextQty - oldQty;
  const deltaAmount = deltaQty * unitPrice;
  const newTotal = baseTotal + (nextQty * unitPrice);

  const minusBtn = document.getElementById('btnOtsPolaroidMinus');
  const plusBtn = document.getElementById('btnOtsPolaroidPlus');
  if (minusBtn) minusBtn.disabled = nextQty <= 0;
  if (plusBtn) plusBtn.disabled = nextQty >= maxQty;

  const payGroup = document.getElementById('otsPolaroidPayMethodGroup');
  const qrisBox = document.getElementById('otsPolaroidQrisBox');
  const qrisAmtLbl = document.getElementById('otsPolaroidQrisAmountLabel');
  const corrNotice = document.getElementById('otsPolaroidCorrectionNotice');
  const showQris = deltaQty >= 0 && otsPolaroidState.paymentMethod === 'qris';
  if (payGroup) payGroup.style.display = deltaQty < 0 ? 'none' : 'block';
  if (qrisBox) qrisBox.style.display = showQris ? 'block' : 'none';
  if (corrNotice) corrNotice.style.display = deltaQty < 0 ? 'block' : 'none';
  if (qrisAmtLbl) {
    if (deltaQty > 0) {
      qrisAmtLbl.innerHTML = `Total bayar QRIS: <strong style="color:#4ade80;">${formatPrice(deltaAmount)}</strong> (${deltaQty} × ${formatPrice(unitPrice)})`;
    } else {
      qrisAmtLbl.textContent = 'Pilih jumlah tambahan foto di atas untuk melihat nominal bayar';
    }
  }

  const deltaLbl = document.getElementById('otsPolaroidDeltaLabel');
  const transEl = document.getElementById('otsPolaroidTransitionText');
  const newTotEl = document.getElementById('otsPolaroidNewTotalText');
  const amtEl = document.getElementById('otsPolaroidDeltaAmount');
  const submitBtn = document.getElementById('btnSubmitOtsPolaroid');

  if (transEl) transEl.textContent = `${oldQty} foto → ${nextQty} foto`;
  if (newTotEl) newTotEl.textContent = `Total pesanan baru: ${formatPrice(newTotal)}`;

  if (deltaQty > 0) {
    if (deltaLbl) deltaLbl.textContent = `Tagihan Tambahan OTS (+${deltaQty} foto)`;
    if (amtEl) {
      amtEl.textContent = `+${formatPrice(deltaAmount)}`;
      amtEl.style.color = '#4ade80';
    }
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = `✅ Simpan +${deltaQty} Polaroid OTS`;
      submitBtn.style.background = 'linear-gradient(135deg,#16a34a,#22c55e)';
    }
  } else if (deltaQty < 0) {
    if (deltaLbl) deltaLbl.textContent = `Koreksi Pengurangan (${deltaQty} foto)`;
    if (amtEl) {
      amtEl.textContent = `-${formatPrice(Math.abs(deltaAmount))}`;
      amtEl.style.color = '#fbbf24';
    }
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = `✏️ Simpan Koreksi (${nextQty} Foto)`;
      submitBtn.style.background = 'linear-gradient(135deg,#d97706,#f59e0b)';
    }
  } else {
    if (deltaLbl) deltaLbl.textContent = 'Belum ada perubahan jumlah';
    if (amtEl) {
      amtEl.textContent = 'Rp 0';
      amtEl.style.color = 'var(--text-muted)';
    }
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '✅ Simpan Polaroid';
      submitBtn.style.background = 'linear-gradient(135deg,#0284c7,#2563eb)';
    }
  }
}

async function submitNobarPolaroidForm(event) {
  event.preventDefault();
  const input = document.getElementById('otsPolaroidQtyInput');
  const nextQty = Math.max(0, Math.min(otsPolaroidState.maxQty, parseInt(input?.value, 10) || 0));
  const deltaQty = nextQty - otsPolaroidState.oldQty;
  if (deltaQty === 0) {
    showToast('Jumlah Foto Polaroid belum berubah');
    return;
  }

  const paymentMethod = deltaQty < 0 ? 'adjustment' : otsPolaroidState.paymentMethod;
  const btn = document.getElementById('btnSubmitOtsPolaroid');
  const prevBtnText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
  }

  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_update_polaroid',
        orderId: otsPolaroidState.orderId,
        polaroidQty: nextQty,
        paymentMethod
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal memperbarui Foto Polaroid');

    closeNobarPolaroidModal();
    showToast('📸 ' + (data.message || 'Foto Polaroid diperbarui!'));

    await loadAdminNobar();
    if (!isNobarAdmin && typeof loadOrders === 'function') {
      loadOrders().catch(() => {});
    }
    if (document.getElementById('orderModal')?.classList.contains('show')) {
      viewOrder(otsPolaroidState.orderId);
    }
    if (data.order && document.getElementById('qrScanResultCard')?.style.display !== 'none'
        && lastQrScannedOrder && String(lastQrScannedOrder.id || '').toUpperCase() === String(otsPolaroidState.orderId).toUpperCase()) {
      renderQrScanResult({
        valid: true,
        checkInStatus: data.order.checkedIn ? 'already_checked_in' : 'ready',
        canCheckIn: !data.order.checkedIn && data.order.status === 'paid',
        message: data.message || 'Foto Polaroid OTS berhasil diperbarui!',
        order: data.order
      }, lastQrScannedRawCode || data.order.id);
    }
  } catch (err) {
    showToast('❌ ' + err.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = prevBtnText;
    }
  }
}

function renderQrScanResult(data, rawCode) {
  const card = document.getElementById('qrScanResultCard');
  if (!card) return;
  const o = data.order || null;
  lastQrScannedOrder = o;
  lastQrScannedRawCode = rawCode || (o ? o.id : '');
  const st = data.checkInStatus || '';

  let bg = 'rgba(239,68,68,0.12)';
  let border = '#ef4444';
  let titleColor = '#fca5a5';
  let icon = '🚫';

  if (st === 'checked_in' || st === 'ready') {
    bg = 'rgba(34,197,94,0.12)';
    border = '#22c55e';
    titleColor = '#4ade80';
    icon = st === 'checked_in' ? '🎉' : '🎟️';
  } else if (st === 'already_checked_in' || st === 'unverified_payment') {
    bg = 'rgba(245,158,11,0.14)';
    border = '#f59e0b';
    titleColor = '#fde047';
    icon = '⚠️';
  }

  card.style.display = 'block';
  card.style.background = bg;
  card.style.border = `2px solid ${border}`;

  const participantsList = o && Array.isArray(o.participants)
    ? `<ol style="margin:0.25rem 0 0.5rem 1.2rem; padding:0; color:var(--white); font-weight:700;">${o.participants.map(p => `<li>${escapeHtml(p)}</li>`).join('')}</ol>`
    : '';

  const encodedRaw = escapeHtml(rawCode || (o ? o.id : ''));
  const encodedOid = o ? escapeHtml(o.id) : '';

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.55rem;">
      <div style="font-size:1rem; font-weight:800; color:${titleColor};">
        ${icon} ${escapeHtml(data.message || 'Hasil Scan')}
      </div>
      ${o ? `<span style="font-family:monospace; background:rgba(3,9,31,0.7); color:var(--aqua); padding:3px 9px; border-radius:6px; font-size:0.78rem;">#${encodedOid}</span>` : ''}
    </div>
    ${o ? `
      <div style="font-size:0.84rem; color:var(--text-main); line-height:1.55; background:rgba(3,9,31,0.55); border-radius:10px; padding:0.8rem 0.95rem; margin-bottom:0.8rem;">
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.35rem;">
          <span>Kategori: <strong style="color:${o.tier === 'vip' ? '#fde047' : 'var(--aqua)'};">${escapeHtml(o.shortLabel || o.tierLabel)}</strong></span>
          <span>Jumlah: <strong>${parseInt(o.qty, 10) || 1} Kursi</strong></span>
        </div>
        <div><strong>Daftar Nama Peserta:</strong></div>
        ${participantsList}
        <div style="font-size:0.78rem; color:var(--text-muted);">Pemesan: ${escapeHtml(o.customerName)} (${escapeHtml(o.phone || o.email)})</div>
        ${(parseInt(o.polaroidQty, 10) || 0) > 0 ? `
          <div style="margin-top:0.45rem; color:#7dd3fc; font-weight:800;">
            📸 Tambahan Foto Polaroid: ${parseInt(o.polaroidQty, 10)} Foto
          </div>
        ` : ''}
        ${o.includesMerch ? `
          <div style="margin-top:0.5rem; padding-top:0.45rem; border-top:1px dashed rgba(255,255,255,0.15); color:${o.merchClaimed ? '#4ade80' : '#fde047'}; font-weight:700;">
            🎁 Paket Merch (${(() => { const q = Math.max(1, parseInt(o.qty, 10) || 1); return q > 1 ? `${q * 2} Photocard Eksklusif — ${q} tiket × 2` : '2 Photocard Eksklusif'; })()}): ${o.merchClaimed ? 'SUDAH DIAMBIL ✓' : 'BELUM DIAMBIL — Serahkan sekarang!'}
          </div>
        ` : ''}
        ${o.checkedInAt ? `
          <div style="margin-top:0.45rem; font-size:0.78rem; color:#4ade80;">
            ✓ Waktu Check-in: ${new Date(o.checkedInAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })} WIB ${o.checkedInBy ? `(oleh ${escapeHtml(o.checkedInBy)})` : ''}
          </div>
        ` : ''}
      </div>
      <div style="display:flex; gap:0.6rem; flex-wrap:wrap;">
        ${data.canCheckIn ? `
          <button type="button" class="btn-primary" data-code="${encodedRaw}" onclick="confirmQrCheckIn(this.dataset.code, false)" style="flex:1.4; min-width:170px; background:#22c55e; border-color:#22c55e; padding:0.75rem; font-weight:800;">
            ✅ KONFIRMASI CHECK-IN MASUK
          </button>
          ${o.includesMerch && !o.merchClaimed ? `
            <button type="button" class="btn-primary" data-code="${encodedRaw}" onclick="confirmQrCheckIn(this.dataset.code, true)" style="flex:1.4; min-width:185px; background:linear-gradient(135deg,#f59e0b,#16a34a); border:none; padding:0.75rem; font-weight:800;">
              🎟️🎁 Check-in + Serahkan Merch
            </button>
          ` : ''}
        ` : ''}
        ${o.includesMerch && !data.canCheckIn && (o.status === 'paid' || o.status === 'completed') ? `
          <button type="button" class="btn-secondary" data-oid="${encodedOid}" data-next="${!o.merchClaimed}" onclick="toggleNobarMerchClaimed(this.dataset.oid, this.dataset.next === 'true')" style="flex:1; min-width:160px; border-color:rgba(234,179,8,0.55); color:#fde047; padding:0.65rem;">
            ${o.merchClaimed ? 'Reset Status Merch' : '🎁 Tandai Merch Diambil'}
          </button>
        ` : ''}
        ${String(o.status || '').toLowerCase() !== 'cancelled' ? `
          <button type="button" class="btn-secondary" data-oid="${encodedOid}" onclick="openNobarPolaroidModal(this.dataset.oid)" style="flex:1; min-width:155px; border-color:rgba(56,189,248,0.55); color:#7dd3fc; padding:0.65rem; font-weight:700;">
            📸 ${(parseInt(o.polaroidQty, 10) || 0) > 0 ? `Polaroid (${parseInt(o.polaroidQty, 10)}) • Edit/Tambah` : '+ Tambah Polaroid OTS'}
          </button>
        ` : ''}
        ${st === 'unverified_payment' ? `
          <button type="button" class="btn-primary" data-oid="${encodedOid}" onclick="closeNobarQrScanner(); viewOrder(this.dataset.oid);" style="flex:1; padding:0.65rem;">
            👁 Buka Detail &amp; Verifikasi Bayar
          </button>
        ` : ''}
        <button type="button" class="btn-ghost" onclick="resumeNobarQrScanning(true)" style="padding:0.65rem 1rem;">
          🔄 Scan Berikutnya
        </button>
      </div>
    ` : ''}
  `;
}

// ── ADMIN SCANNER PWA INSTALL HANDLER ──
let deferredAdminPwaPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredAdminPwaPrompt = e;
  const btn = document.getElementById('btnInstallAdminPwa');
  if (btn) btn.style.display = 'inline-flex';
});

window.addEventListener('appinstalled', () => {
  deferredAdminPwaPrompt = null;
  const btn = document.getElementById('btnInstallAdminPwa');
  if (btn) btn.style.display = 'none';
  if (typeof showToast === 'function') showToast('Aplikasi Nobar Scanner berhasil dipasang di HP!');
});

async function installAdminPwaApp() {
  if (!deferredAdminPwaPrompt) {
    if (typeof showToast === 'function') showToast('Buka menu browser lalu pilih "Tambahkan ke layar utama".');
    return;
  }
  deferredAdminPwaPrompt.prompt();
  try {
    await deferredAdminPwaPrompt.userChoice;
  } catch (_) { }
  deferredAdminPwaPrompt = null;
  const btn = document.getElementById('btnInstallAdminPwa');
  if (btn) btn.style.display = 'none';
}

if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).catch(() => { });
  });
}

// ── INIT ──
['nobarParticipantSearch', 'adminProductSearch', 'adminUserSearch'].forEach((id) => {
  const el = document.getElementById(id);
  if (el && document.activeElement !== el) el.value = '';
});
(function syncAdminBrandIdentity() {
  try {
    const u = JSON.parse(localStorage.getItem('aika_admin_user') || 'null');
    const uname = u && u.username ? String(u.username).trim() : '';
    if (!uname) return;
    const displayBrand = (!isNobarAdmin && uname.toLowerCase() === 'aika')
      ? 'Aika Admin'
      : uname;
    const sidebarLogo = document.getElementById('sidebarBrandLogo');
    if (sidebarLogo) {
      sidebarLogo.textContent = '✦ ' + displayBrand;
      sidebarLogo.title = displayBrand;
    }
    const mobileLogo = document.getElementById('mobileBrandLogo');
    if (mobileLogo) {
      mobileLogo.innerHTML = `<span style="color:var(--aqua)">✦</span> ${escapeHtml(displayBrand)}`;
      mobileLogo.title = displayBrand;
    }
  } catch (e) { }
})();
if (isNobarAdmin) {
  document.documentElement.classList.add('is-nobar-admin');
  const brandP = document.querySelector('.sidebar-brand p');
  if (brandP) brandP.textContent = 'Admin Nobar Bioskop';
  showTab('nobar');
} else {
  document.getElementById('productCategory').addEventListener('change', toggleProductSizesField);
  toggleProductSizesField();
  initProductImageUpload();
  renderDashboard();
  loadSettings();
}

if (new URLSearchParams(window.location.search).get('scan') === '1') {
  showTab('nobar');
  setTimeout(() => openNobarQrScanner(), 350);
}
