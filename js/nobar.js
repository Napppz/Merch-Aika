const NOBAR_CACHE_KEY = 'aika_nobar_snapshot_v1';
let nobarConfig = null;
let nobarStats = null;
let nobarUserStats = null;
let selectedTier = 'regular';
let userExplicitlyPickedTier = false;
let nobarDataFreshLoaded = false;
let polaroidQty = 0;
let compressedProofDataUrl = '';
let currentSessionUser = null;
let activeReservation = null;
let nobarCountdownTimerId = null;
let nobarDialogResolver = null;
let nobarDialogOnClose = null;
let activeSmoothScrollRaf = null;

function smoothScrollToSection(targetIdOrEl, ev, durationMs) {
  if (ev && typeof ev.preventDefault === 'function') {
    ev.preventDefault();
  }
  const targetEl = typeof targetIdOrEl === 'string'
    ? document.getElementById(targetIdOrEl)
    : targetIdOrEl;
  if (!targetEl) return false;

  if (activeSmoothScrollRaf) {
    cancelAnimationFrame(activeSmoothScrollRaf);
    activeSmoothScrollRaf = null;
  }

  const isMobile = (window.innerWidth || 1024) < 768;
  const navOffset = isMobile ? 76 : 94;
  const startY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
  const targetRect = targetEl.getBoundingClientRect();
  const docHeight = Math.max(
    document.body.scrollHeight || 0,
    document.documentElement.scrollHeight || 0
  );
  const maxScrollY = Math.max(0, docHeight - window.innerHeight);
  const destY = Math.max(0, Math.min(maxScrollY, startY + targetRect.top - navOffset));
  const distance = destY - startY;

  if (Math.abs(distance) < 4) {
    return false;
  }

  const effectiveDuration = durationMs || Math.min(860, Math.max(540, Math.abs(distance) * (isMobile ? 0.48 : 0.55)));
  // Silky easeOutQuart / easeInOutCubic hybrid without start-stop stutter
  const easeGlide = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  let startTime = null;
  let prevTime = null;

  const cleanupListeners = () => {
    window.removeEventListener('wheel', cancelOnUserInput);
    window.removeEventListener('touchmove', cancelOnUserInput);
  };

  const cancelOnUserInput = () => {
    if (activeSmoothScrollRaf) {
      cancelAnimationFrame(activeSmoothScrollRaf);
      activeSmoothScrollRaf = null;
    }
    cleanupListeners();
  };

  setTimeout(() => {
    if (activeSmoothScrollRaf) {
      window.addEventListener('wheel', cancelOnUserInput, { passive: true });
      window.addEventListener('touchmove', cancelOnUserInput, { passive: true });
    }
  }, 90);

  const step = (timestamp) => {
    if (!startTime) {
      startTime = timestamp;
      prevTime = timestamp;
    }
    // Clamp large initial frame gap on mobile touch tap
    const dt = timestamp - prevTime;
    prevTime = timestamp;
    if (dt > 100) {
      startTime += (dt - 16.67);
    }

    const elapsed = Math.max(0, timestamp - startTime);
    const progress = Math.min(1, elapsed / effectiveDuration);
    const eased = easeGlide(progress);
    const nextY = startY + distance * eased;

    window.scrollTo(0, nextY);

    if (progress < 1) {
      activeSmoothScrollRaf = requestAnimationFrame(step);
    } else {
      activeSmoothScrollRaf = null;
      cleanupListeners();
    }
  };

  activeSmoothScrollRaf = requestAnimationFrame(step);
  return false;
}

function getNobarDialogIconSvg(variant) {
  if (variant === 'vip') {
    return '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>';
  }
  if (variant === 'error') {
    return '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
  }
  if (variant === 'warning') {
    return '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
  }
  return '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
}

function inferNobarDialogMeta(msg) {
  const text = String(msg || '');
  if (/Tiket VIP/i.test(text)) {
    return {
      variant: 'vip',
      tag: 'TIKET VIP EKSKLUSIF',
      title: /dikunci|antrean/i.test(text)
        ? 'Slot Tiket VIP Sedang Dikunci'
        : /habis/i.test(text)
          ? 'Kuota Tiket VIP Habis'
          : 'Informasi Tiket VIP'
    };
  }
  if (/reservasi.*aktif|belum dibayar/i.test(text)) {
    return {
      variant: 'warning',
      tag: 'RESERVASI AKTIF',
      title: 'Kursi Sedang Dikunci Sementara'
    };
  }
  if (/batas waktu pembayaran/i.test(text)) {
    return {
      variant: 'warning',
      tag: 'WAKTU PEMBAYARAN HABIS',
      title: 'Reservasi Kursi Dilepas'
    };
  }
  if (/login/i.test(text)) {
    return {
      variant: 'info',
      tag: 'AKUN PEMBELI',
      title: 'Login Akun Diperlukan'
    };
  }
  if (/Mohon isi|wajib diisi|unggah screenshot/i.test(text)) {
    return {
      variant: 'warning',
      tag: 'LENGKAPI DATA',
      title: 'Data Pesanan Belum Lengkap'
    };
  }
  if (/ditutup|habis/i.test(text)) {
    return {
      variant: 'error',
      tag: 'STATUS KUOTA',
      title: 'Tiket Tidak Tersedia'
    };
  }
  return {
    variant: 'warning',
    tag: 'PEMBERITAHUAN',
    title: 'Informasi Tiket Nobar'
  };
}

function closeNobarDialog(confirmed = false) {
  const overlay = document.getElementById('nobarDialogOverlay');
  if (overlay) overlay.classList.remove('show');
  const resolve = nobarDialogResolver;
  const cb = nobarDialogOnClose;
  nobarDialogResolver = null;
  nobarDialogOnClose = null;
  if (typeof cb === 'function') {
    setTimeout(() => cb(confirmed), 40);
  }
  if (typeof resolve === 'function') {
    resolve(Boolean(confirmed));
  }
}

function showNobarAlert(message, opts = {}) {
  const cleanMsg = String(message || 'Terjadi kendala pada pemesanan tiket.').replace(/^⏱️\s*/, '');
  const inferred = inferNobarDialogMeta(cleanMsg);
  const variant = opts.variant || inferred.variant;
  const tag = opts.tag || inferred.tag;
  const title = opts.title || inferred.title;
  const btnText = opts.buttonText || 'Mengerti';

  const overlay = document.getElementById('nobarDialogOverlay');
  const card = document.getElementById('nobarDialogCard');
  const iconEl = document.getElementById('nobarDialogIcon');
  const tagEl = document.getElementById('nobarDialogTag');
  const titleEl = document.getElementById('nobarDialogTitle');
  const msgEl = document.getElementById('nobarDialogMsg');
  const actionsEl = document.getElementById('nobarDialogActions');

  if (!overlay || !card) return Promise.resolve(true);

  card.className = 'nobar-dialog-card variant-' + variant;
  if (iconEl) iconEl.innerHTML = getNobarDialogIconSvg(variant);
  if (tagEl) tagEl.textContent = tag;
  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = cleanMsg;
  if (actionsEl) {
    actionsEl.innerHTML = `<button type="button" class="nobar-dialog-btn primary" id="nobarDialogConfirmBtn" onclick="closeNobarDialog(true)">${escapeNobarHtml(btnText)}</button>`;
  }

  nobarDialogOnClose = typeof opts.onClose === 'function' ? opts.onClose : null;
  overlay.classList.add('show');
  setTimeout(() => {
    document.getElementById('nobarDialogConfirmBtn')?.focus();
  }, 30);

  return new Promise(resolve => {
    nobarDialogResolver = resolve;
  });
}

function showNobarConfirm(message, opts = {}) {
  const cleanMsg = String(message || '');
  const variant = opts.variant || 'warning';
  const tag = opts.tag || 'KONFIRMASI';
  const title = opts.title || 'Konfirmasi Tindakan';
  const confirmText = opts.confirmText || 'Ya, Lanjutkan';
  const cancelText = opts.cancelText || 'Batal';

  const overlay = document.getElementById('nobarDialogOverlay');
  const card = document.getElementById('nobarDialogCard');
  const iconEl = document.getElementById('nobarDialogIcon');
  const tagEl = document.getElementById('nobarDialogTag');
  const titleEl = document.getElementById('nobarDialogTitle');
  const msgEl = document.getElementById('nobarDialogMsg');
  const actionsEl = document.getElementById('nobarDialogActions');

  if (!overlay || !card) return Promise.resolve(false);

  card.className = 'nobar-dialog-card variant-' + variant;
  if (iconEl) iconEl.innerHTML = getNobarDialogIconSvg(variant);
  if (tagEl) tagEl.textContent = tag;
  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = cleanMsg;
  if (actionsEl) {
    actionsEl.innerHTML = `
      <button type="button" class="nobar-dialog-btn secondary" onclick="closeNobarDialog(false)">${escapeNobarHtml(cancelText)}</button>
      <button type="button" class="nobar-dialog-btn primary" id="nobarDialogConfirmBtn" onclick="closeNobarDialog(true)">${escapeNobarHtml(confirmText)}</button>
    `;
  }

  nobarDialogOnClose = null;
  overlay.classList.add('show');
  setTimeout(() => {
    document.getElementById('nobarDialogConfirmBtn')?.focus();
  }, 30);

  return new Promise(resolve => {
    nobarDialogResolver = resolve;
  });
}

document.addEventListener('keydown', (ev) => {
  const overlay = document.getElementById('nobarDialogOverlay');
  if (overlay && overlay.classList.contains('show') && ev.key === 'Escape') {
    closeNobarDialog(false);
  }
});

function formatIdrLabel(n) {
  return 'IDR ' + (Number(n) || 0).toLocaleString('id-ID');
}

function formatRpLabel(n) {
  return typeof formatPrice === 'function'
    ? formatPrice(n)
    : 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
}

function escapeNobarHtml(str) {
  if (typeof escapeStoreHtml === 'function') return escapeStoreHtml(str);
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLoggedUser() {
  try {
    const raw = localStorage.getItem('aika_session') || sessionStorage.getItem('aika_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.loggedIn || !parsed.email) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

async function compressProofImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung'));
      img.onload = () => {
        const maxDim = 1400;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleNobarProofChange(e) {
  const file = e.target.files && e.target.files[0];
  const previewEl = document.getElementById('nobarProofPreview');
  const btnText = document.getElementById('nobarProofBtnText');
  if (!file) return;

  try {
    btnText.textContent = 'Memproses gambar...';
    compressedProofDataUrl = await compressProofImage(file);
    btnText.textContent = 'Ganti Gambar Bukti Transfer (' + file.name.slice(0, 28) + ')';
    previewEl.innerHTML = `
      <div style="background:rgba(34,197,94,0.1); border:1px solid rgba(34,197,94,0.35); border-radius:10px; padding:0.75rem; text-align:center;">
        <div style="font-size:0.78rem; color:#4ade80; font-weight:700; margin-bottom:0.4rem;">Bukti transfer siap dikirim</div>
        <img src="${compressedProofDataUrl}" alt="Preview Bukti Transfer" style="max-height:200px; max-width:100%; border-radius:6px;" />
      </div>
    `;
  } catch (err) {
    compressedProofDataUrl = '';
    btnText.textContent = 'Pilih Gambar Bukti Transfer (JPG / PNG / WebP)';
    showNobarAlert(err.message || 'Gagal memuat bukti transfer', {
      variant: 'error',
      tag: 'UNGGAH BUKTI',
      title: 'Gagal Memproses Gambar'
    });
  }
}

function renderParticipantInputs() {
  const qtySelect = document.getElementById('nobarQtySelect');
  const qty = Math.max(1, parseInt(qtySelect.value, 10) || 1);
  const container = document.getElementById('participantInputsContainer');

  const existingVals = Array.from(container.querySelectorAll('input.participant-name-input')).map(el => el.value);
  if (existingVals.length === 0 && currentSessionUser && currentSessionUser.username) {
    existingVals[0] = currentSessionUser.username;
  }

  const ordinalWords = ['Pertama', 'Kedua', 'Ketiga', 'Keempat', 'Kelima'];
  let html = '';
  for (let i = 0; i < qty; i++) {
    const val = escapeNobarHtml(existingVals[i] || '');
    const ordLabel = ordinalWords[i] || `#${i + 1}`;
    const label = selectedTier === 'vip'
      ? 'Nama Lengkap Peserta VIP (Kursi di sebelah Kak Aika)'
      : `Nama Lengkap Peserta ${ordLabel}`;
    html += `
      <div>
        <input
          type="text"
          class="participant-name-input figma-input"
          data-idx="${i}"
          value="${val}"
          placeholder="${label} *"
          maxlength="100"
          required
        />
      </div>
    `;
  }
  container.innerHTML = html;
}

function updatePolaroidUi() {
  const sectionEl = document.getElementById('polaroidAddonSection');
  const cardEl = document.getElementById('polaroidAddonCard');
  const priceEl = document.getElementById('polaroidUnitPriceLabel');
  const valEl = document.getElementById('polaroidQtyDisplay');
  const decBtn = document.getElementById('btnPolaroidDec');
  const incBtn = document.getElementById('btnPolaroidInc');
  const hintEl = document.getElementById('polaroidHintText');

  const enabled = !nobarConfig || nobarConfig.polaroidEnabled !== false;
  const unitPolPrice = (nobarConfig && nobarConfig.pricePolaroid) || 60000;
  const maxPol = Math.max(1, (nobarConfig && nobarConfig.maxPolaroidPerOrder) || 10);

  if (!enabled) {
    polaroidQty = 0;
    if (sectionEl) sectionEl.style.display = 'none';
    return;
  }
  if (sectionEl) sectionEl.style.display = 'block';

  polaroidQty = Math.max(0, Math.min(maxPol, parseInt(polaroidQty, 10) || 0));
  if (priceEl) priceEl.textContent = `${formatRpLabel(unitPolPrice)} per foto`;
  if (valEl) valEl.textContent = String(polaroidQty);
  if (decBtn) decBtn.disabled = polaroidQty <= 0;
  if (incBtn) incBtn.disabled = polaroidQty >= maxPol;
  if (cardEl) cardEl.classList.toggle('active', polaroidQty > 0);
  if (hintEl) {
    hintEl.textContent = polaroidQty > 0
      ? `${polaroidQty} foto Polaroid ditambahkan (${formatRpLabel(polaroidQty * unitPolPrice)}). Pilih 0 jika tidak ingin menambahkan foto.`
      : 'Pilih 0 jika tidak ingin menambahkan foto.';
  }
}

function changePolaroidQty(delta) {
  if (!nobarConfig || nobarConfig.polaroidEnabled === false) return;
  if (activeReservation && (activeReservation.orderId || activeReservation.id)) {
    showNobarAlert(
      `Anda memiliki reservasi kursi aktif (#${activeReservation.orderId || activeReservation.id}). Klik "✕ Batalkan Reservasi & Ubah Pilihan" pada panel pembayaran jika ingin mengubah tambahan foto.`,
      {
        variant: 'warning',
        tag: 'RESERVASI AKTIF',
        title: 'Kursi Sedang Dikunci Sementara',
        onClose: () => {
          const payPanel = document.getElementById('nobarPaymentPanel');
          if (payPanel) payPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    );
    return;
  }
  const maxPol = Math.max(1, nobarConfig.maxPolaroidPerOrder || 10);
  polaroidQty = Math.max(0, Math.min(maxPol, polaroidQty + delta));
  hideNobarPaymentStep();
  updatePolaroidUi();
  updateNobarSummary();
}

function getVipUnavailableDialogInfo() {
  if (nobarUserStats && nobarUserStats.hasVipTicket) {
    return {
      message: 'Akun Anda sudah memiliki pesanan Tiket VIP. Pembelian VIP dibatasi maksimal 1 tiket per akun.',
      options: {
        variant: 'vip',
        tag: 'MAKS 1 / AKUN',
        title: 'Batas Pembelian Tiket VIP'
      }
    };
  }
  const vipQuota = (nobarConfig && nobarConfig.vipQuota) || 2;
  const vipVerified = (nobarStats && nobarStats.vipVerified) || 0;
  if (vipVerified >= vipQuota) {
    return {
      message: `Maaf, ${vipQuota} kursi Tiket VIP (Duduk di Samping Kak Aika) sudah habis terverifikasi!`,
      options: {
        variant: 'vip',
        tag: 'TIKET VIP EKSKLUSIF',
        title: 'Kuota Tiket VIP Habis'
      }
    };
  }
  return {
    message: `Maaf, seluruh ${vipQuota} slot Tiket VIP saat ini sedang dikunci/dalam antrean pembayaran pembeli lain.`,
    options: {
      variant: 'vip',
      tag: 'TIKET VIP EKSKLUSIF',
      title: 'Slot Tiket VIP Sedang Dikunci'
    }
  };
}

function updateQtyOptionsForTier() {
  const qtySelect = document.getElementById('nobarQtySelect');
  if (!qtySelect) return;

  if (selectedTier === 'vip') {
    qtySelect.innerHTML = '<option value="1">1 Tiket VIP (Maks 1 / Akun)</option>';
    qtySelect.value = '1';
    qtySelect.disabled = true;
  } else {
    qtySelect.disabled = false;
    const maxAllowed = (nobarConfig && nobarStats)
      ? Math.min(
        nobarConfig.maxRegularPerOrder || 5,
        Math.max(1, nobarStats.regularRemaining || 1)
      )
      : 5;
    const prevVal = parseInt(qtySelect.value, 10) || 1;
    let opts = '';
    for (let i = 1; i <= maxAllowed; i++) {
      opts += `<option value="${i}">${i} Tiket</option>`;
    }
    qtySelect.innerHTML = opts;
    qtySelect.value = String(Math.min(prevVal, maxAllowed));
  }
  renderParticipantInputs();
  updatePolaroidUi();
  updateNobarSummary();
}

function selectNobarTier(tier) {
  if (activeReservation && (activeReservation.orderId || activeReservation.id)) {
    if (tier !== activeReservation.tier) {
      showNobarAlert(
        `Anda memiliki reservasi kursi aktif (#${activeReservation.orderId || activeReservation.id}). Klik "✕ Batalkan Reservasi & Ubah Pilihan" pada panel pembayaran jika ingin mengganti kategori tiket.`,
        {
          variant: 'warning',
          tag: 'RESERVASI AKTIF',
          title: 'Kursi Sedang Dikunci Sementara',
          onClose: () => {
            const payPanel = document.getElementById('nobarPaymentPanel');
            if (payPanel) payPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      );
      return;
    }
    const payPanel = document.getElementById('nobarPaymentPanel');
    if (payPanel) payPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  userExplicitlyPickedTier = true;
  selectedTier = tier;
  ['vip', 'regular', 'regular_merch'].forEach(t => {
    const el = document.getElementById('tierCard-' + t);
    if (el) el.classList.toggle('selected', t === tier);
  });

  hideNobarPaymentStep();
  updateQtyOptionsForTier();

  if (!nobarDataFreshLoaded || !nobarConfig || !nobarStats) {
    return;
  }

  if (!nobarConfig.isOpen) {
    showNobarAlert('Seluruh tiket Nobar Bioskop sudah habis terjual (SOLD OUT).', {
      variant: 'error',
      tag: 'SOLD OUT',
      title: 'Semua Tiket Sudah Habis'
    });
    return;
  }

  if (tier === 'vip') {
    if (nobarStats.isVipSoldOut || (nobarUserStats && nobarUserStats.hasVipTicket)) {
      const info = getVipUnavailableDialogInfo();
      showNobarAlert(info.message, info.options);
      return;
    }
  } else {
    if (nobarStats.isRegularSoldOut) {
      showNobarAlert('Maaf, kuota kursi Tiket Regular / Regular+ sudah habis.', {
        variant: 'error',
        tag: 'SOLD OUT',
        title: 'Kuota Kursi Habis'
      });
      return;
    }
  }
}

function handleNobarQtyChange() {
  if (activeReservation && (activeReservation.orderId || activeReservation.id)) {
    return;
  }
  hideNobarPaymentStep();
  renderParticipantInputs();
  updateNobarSummary();
}

function hideNobarPaymentStep() {
  const payPanel = document.getElementById('nobarPaymentPanel');
  if (payPanel) payPanel.style.display = 'none';
  stopNobarCountdown();
}

function stopNobarCountdown() {
  if (nobarCountdownTimerId) {
    clearInterval(nobarCountdownTimerId);
    nobarCountdownTimerId = null;
  }
}

function startNobarCountdown(expiresAtIso, orderId) {
  stopNobarCountdown();
  const badgeEl = document.getElementById('reservationInvoiceBadge');
  const deadlineEl = document.getElementById('reservationDeadlineText');
  const clockEl = document.getElementById('reservationCountdownClock');
  const boxEl = document.getElementById('nobarPaymentCountdownBox');
  const submitBtn = document.getElementById('btnSubmitNobar');

  if (badgeEl) badgeEl.textContent = '#' + (orderId || '-');
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return;

  if (deadlineEl) {
    deadlineEl.textContent = new Date(expMs).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }) + ' WIB';
  }

  const tick = () => {
    const diffSec = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;

    if (clockEl) {
      clockEl.textContent = hrs > 0
        ? `${String(hrs).padStart(2, '0')}:${String(remMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(remMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      if (diffSec <= 300) {
        clockEl.style.color = '#f87171';
        clockEl.style.borderColor = 'rgba(239,68,68,0.65)';
      } else {
        clockEl.style.color = '#fde047';
        clockEl.style.borderColor = 'rgba(245,158,11,0.6)';
      }
    }

    if (diffSec <= 0) {
      stopNobarCountdown();
      if (boxEl) {
        boxEl.style.borderColor = 'rgba(239,68,68,0.7)';
        boxEl.style.background = 'rgba(239,68,68,0.14)';
      }
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Waktu Pembayaran Habis — Kursi Dilepas';
      }
      activeReservation = null;
      setTimeout(() => {
        hideNobarPaymentStep();
        loadNobarPageData();
        showNobarAlert(
          'Batas waktu pembayaran tiket telah habis. Kursi dikembalikan ke kuota publik. Silakan pesan ulang jika kuota masih tersedia.',
          {
            variant: 'warning',
            tag: 'WAKTU PEMBAYARAN HABIS',
            title: 'Reservasi Kursi Dilepas'
          }
        );
      }, 300);
    }
  };

  tick();
  nobarCountdownTimerId = setInterval(tick, 1000);
}

function openPaymentPanelForReservation(reservation) {
  if (!reservation) return;
  activeReservation = reservation;
  selectedTier = reservation.tier || selectedTier;

  const labelMap = {
    vip: 'Tiket VIP (Kursi di Sebelah Kak Aika)',
    regular: 'Tiket Regular',
    regular_merch: 'Tiket Regular+ (Termasuk Paket Merch)'
  };

  const resvPolQty = Math.max(0, parseInt(reservation.polaroidQty, 10) || 0);
  const resvPolPrice = Number(reservation.polaroidUnitPrice) || (nobarConfig && nobarConfig.pricePolaroid) || 60000;
  const resvPolTotal = Number(reservation.polaroidTotal) || (resvPolQty * resvPolPrice);
  polaroidQty = resvPolQty;
  updatePolaroidUi();

  const partListEl = document.getElementById('summaryParticipantsList');
  if (partListEl) {
    partListEl.textContent = (reservation.participants || []).join(', ');
  }
  document.getElementById('summaryTierLabel').textContent = labelMap[reservation.tier] || reservation.tierLabel || 'Tiket Nobar';
  document.getElementById('summaryUnitPrice').textContent = formatRpLabel(reservation.unitPrice || 0);
  document.getElementById('summaryQty').textContent = `${reservation.qty || 1} Tiket`;
  document.getElementById('summaryTotalAmount').textContent = formatRpLabel(reservation.total || 0);

  const merchRow = document.getElementById('summaryMerchRow');
  if (reservation.includesMerch || reservation.tier === 'vip' || reservation.tier === 'regular_merch') {
    const resvQty = Math.max(1, parseInt(reservation.qty, 10) || 1);
    merchRow.style.display = 'flex';
    document.getElementById('summaryMerchDesc').textContent = resvQty > 1
      ? `${resvQty * 2} Photocard Eksklusif (${resvQty} tiket × 2 — Ambil di Lokasi)`
      : (reservation.merchBundle || (nobarConfig && nobarConfig.merchBundleDesc) || '2 Photocard Eksklusif (Ambil di Lokasi)');
  } else {
    merchRow.style.display = 'none';
  }

  const polRow = document.getElementById('summaryPolaroidRow');
  if (polRow) {
    if (resvPolQty > 0) {
      polRow.style.display = 'flex';
      document.getElementById('summaryPolaroidLabel').textContent = `Tambahan Foto Polaroid (${resvPolQty} × ${formatRpLabel(resvPolPrice)})`;
      document.getElementById('summaryPolaroidAmount').textContent = formatRpLabel(resvPolTotal);
    } else {
      polRow.style.display = 'none';
    }
  }

  const submitBtn = document.getElementById('btnSubmitNobar');
  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.style.opacity = '1';
    submitBtn.style.cursor = 'pointer';
    submitBtn.textContent = 'Kirim Pembelian & Bukti Pembayaran Tiket';
  }

  const payPanel = document.getElementById('nobarPaymentPanel');
  if (payPanel) {
    payPanel.style.display = 'block';
  }

  startNobarCountdown(reservation.paymentExpiresAt, reservation.orderId || reservation.id);
}

async function cancelNobarReservation() {
  if (!activeReservation || !(activeReservation.orderId || activeReservation.id)) {
    hideNobarPaymentStep();
    return;
  }
  const oid = activeReservation.orderId || activeReservation.id;
  const confirmed = await showNobarConfirm(
    `Batalkan kunci kursi sementara untuk reservasi #${oid} agar Anda dapat mengubah pilihan tiket?`,
    {
      variant: 'error',
      tag: 'KONFIRMASI PEMBATALAN',
      title: 'Batalkan Reservasi Kursi?',
      confirmText: 'Ya, Batalkan',
      cancelText: 'Kembali'
    }
  );
  if (!confirmed) {
    return;
  }
  const cancelBtn = document.getElementById('btnCancelReservation');
  if (cancelBtn) cancelBtn.disabled = true;
  try {
    const res = await fetch('/api/nobar', {
      method: 'POST',
      headers: getSessionAuthHeaders(),
      body: JSON.stringify({ action: 'cancel_reservation', orderId: oid })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal membatalkan reservasi');

    activeReservation = null;
    compressedProofDataUrl = '';
    const prevEl = document.getElementById('nobarProofPreview');
    if (prevEl) prevEl.innerHTML = '';
    const btnText = document.getElementById('nobarProofBtnText');
    if (btnText) btnText.textContent = 'Pilih Gambar Bukti Transfer (JPG / PNG / WebP)';
    const resumeBanner = document.getElementById('activeReservationResumeBanner');
    if (resumeBanner) resumeBanner.style.display = 'none';

    hideNobarPaymentStep();
    await loadNobarPageData();
    const tierContainer = document.getElementById('tierCardsContainer');
    if (tierContainer) {
      tierContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  } catch (err) {
    showNobarAlert(err.message);
  } finally {
    if (cancelBtn) cancelBtn.disabled = false;
  }
}

async function confirmNobarTicketSelection() {
  currentSessionUser = getLoggedUser();
  if (!currentSessionUser) {
    showNobarAlert('Silakan login ke akun Anda terlebih dahulu untuk membeli Tiket Nobar Bioskop.', {
      variant: 'info',
      tag: 'AKUN PEMBELI',
      title: 'Login Akun Diperlukan',
      buttonText: 'Masuk ke Akun →',
      onClose: () => {
        window.location.href = 'login.html?redirect=nobar.html';
      }
    });
    return;
  }

  if (!nobarDataFreshLoaded || !nobarConfig || !nobarStats) {
    await loadNobarPageData();
  }

  if (!nobarConfig || !nobarConfig.isOpen) {
    showNobarAlert('Penjualan tiket saat ini sedang ditutup.', {
      variant: 'error',
      tag: 'STATUS EVENT',
      title: 'Penjualan Tiket Ditutup'
    });
    return;
  }

  if (activeReservation && (activeReservation.orderId || activeReservation.id)) {
    openPaymentPanelForReservation(activeReservation);
    const payPanel = document.getElementById('nobarPaymentPanel');
    if (payPanel) payPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  if (selectedTier === 'vip' && nobarUserStats && nobarUserStats.hasVipTicket) {
    const info = getVipUnavailableDialogInfo();
    showNobarAlert(info.message, info.options);
    return;
  }

  const participantInputs = Array.from(document.querySelectorAll('input.participant-name-input'));
  const participants = [];
  for (let i = 0; i < participantInputs.length; i++) {
    const val = participantInputs[i].value.trim();
    if (!val) {
      showNobarAlert(`Mohon isi Nama Lengkap Peserta #${i + 1} terlebih dahulu sebelum lanjut ke pembayaran QRIS.`, {
        variant: 'warning',
        tag: 'STEP 02 / 02',
        title: 'Data Peserta Belum Lengkap',
        onClose: () => participantInputs[i].focus()
      });
      return;
    }
    participants.push(val);
  }

  const phone = document.getElementById('nobarPhone').value.trim();
  if (!phone || phone.replace(/\D/g, '').length < 8) {
    showNobarAlert('Mohon isi Nomor WhatsApp aktif terlebih dahulu sebelum lanjut ke pembayaran QRIS.', {
      variant: 'warning',
      tag: 'STEP 02 / 02',
      title: 'Nomor WhatsApp Wajib Diisi',
      onClose: () => document.getElementById('nobarPhone').focus()
    });
    return;
  }

  const qty = Math.max(1, parseInt(document.getElementById('nobarQtySelect').value, 10) || 1);
  const selectedPolaroidQty = nobarConfig.polaroidEnabled === false ? 0 : Math.max(0, parseInt(polaroidQty, 10) || 0);
  const notes = '';

  const confirmBtn = document.getElementById('btnConfirmTicketStep');
  const origHtml = confirmBtn ? confirmBtn.innerHTML : '';
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Mengunci Kursi Sementara...';
  }

  try {
    const res = await fetch('/api/nobar', {
      method: 'POST',
      headers: getSessionAuthHeaders(),
      body: JSON.stringify({
        action: 'reserve',
        tier: selectedTier,
        qty,
        polaroidQty: selectedPolaroidQty,
        participants,
        phone,
        notes
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mengunci kursi tiket');
    }

    const unitPrice = selectedTier === 'vip'
      ? nobarConfig.priceVip
      : selectedTier === 'regular_merch'
        ? nobarConfig.priceRegularMerch
        : nobarConfig.priceRegular;
    const polPrice = nobarConfig.pricePolaroid || 60000;
    const polTotal = selectedPolaroidQty * polPrice;

    const reservationObj = {
      orderId: data.id,
      id: data.id,
      tier: selectedTier,
      qty,
      unitPrice,
      ticketSubtotal: unitPrice * qty,
      polaroidQty: selectedPolaroidQty,
      polaroidUnitPrice: polPrice,
      polaroidTotal: polTotal,
      total: Number(data.total) || ((unitPrice * qty) + polTotal),
      participants,
      phone,
      notes,
      includesMerch: selectedTier === 'vip' || selectedTier === 'regular_merch',
      merchBundle: nobarConfig.merchBundleDesc || '',
      paymentExpiresAt: data.paymentExpiresAt,
      paymentTimeoutMinutes: data.paymentTimeoutMinutes || nobarConfig.paymentTimeoutMinutes || 45
    };

    await loadNobarPageData();
    openPaymentPanelForReservation(reservationObj);
    const payPanel = document.getElementById('nobarPaymentPanel');
    if (payPanel) {
      setTimeout(() => {
        payPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  } catch (err) {
    showNobarAlert(err.message);
    loadNobarPageData();
  } finally {
    if (confirmBtn) {
      confirmBtn.disabled = false;
      if (origHtml) confirmBtn.innerHTML = origHtml;
    }
  }
}

function updateNobarSummary() {
  const labelMap = {
    vip: 'Tiket VIP',
    regular: 'Tiket Regular',
    regular_merch: 'Tiket Regular+'
  };
  const confirmBtn = document.getElementById('btnConfirmTicketStep');
  if (confirmBtn && !activeReservation && (!nobarConfig || nobarConfig.isOpen)) {
    const btnTierName = labelMap[selectedTier] || 'Tiket Regular';
    confirmBtn.innerHTML = `<span>Lanjut ke pembayaran (${btnTierName})</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`;
  }

  if (!nobarConfig) return;
  const qty = Math.max(1, parseInt(document.getElementById('nobarQtySelect').value, 10) || 1);
  const unitPrice = selectedTier === 'vip'
    ? nobarConfig.priceVip
    : selectedTier === 'regular_merch'
      ? nobarConfig.priceRegularMerch
      : nobarConfig.priceRegular;
  const ticketSubtotal = unitPrice * qty;
  const polCount = nobarConfig.polaroidEnabled === false ? 0 : Math.max(0, parseInt(polaroidQty, 10) || 0);
  const polUnitPrice = nobarConfig.pricePolaroid || 60000;
  const polSubtotal = polCount * polUnitPrice;
  const total = ticketSubtotal + polSubtotal;

  const shortNameMap = {
    vip: 'VIP',
    regular: 'Regular',
    regular_merch: 'Regular+'
  };

  const step1TicketLabelEl = document.getElementById('step1TicketLineLabel');
  const step1TicketAmountEl = document.getElementById('step1TicketLineAmount');
  const step1PolRowEl = document.getElementById('step1PolaroidRow');
  const step1PolLabelEl = document.getElementById('step1PolaroidLineLabel');
  const step1PolAmountEl = document.getElementById('step1PolaroidLineAmount');
  const step1TotalEl = document.getElementById('step1PreviewTotal');

  if (step1TicketLabelEl) {
    step1TicketLabelEl.textContent = `${qty} tiket ${shortNameMap[selectedTier] || 'Regular'} × ${formatRpLabel(unitPrice)}`;
  }
  if (step1TicketAmountEl) {
    step1TicketAmountEl.textContent = formatRpLabel(ticketSubtotal);
  }
  if (step1PolRowEl) {
    step1PolRowEl.style.display = polCount > 0 ? 'flex' : 'none';
  }
  if (step1PolLabelEl) {
    step1PolLabelEl.textContent = `${polCount} foto Polaroid × ${formatRpLabel(polUnitPrice)}`;
  }
  if (step1PolAmountEl) {
    step1PolAmountEl.textContent = formatRpLabel(polSubtotal);
  }
  if (step1TotalEl) {
    step1TotalEl.textContent = formatRpLabel(total);
  }

  document.getElementById('summaryTierLabel').textContent = labelMap[selectedTier] || 'Tiket Nobar';
  document.getElementById('summaryUnitPrice').textContent = formatRpLabel(unitPrice);
  document.getElementById('summaryQty').textContent = `${qty} Tiket`;
  document.getElementById('summaryTotalAmount').textContent = formatRpLabel(total);

  const merchRow = document.getElementById('summaryMerchRow');
  if (selectedTier === 'regular_merch' || selectedTier === 'vip') {
    merchRow.style.display = 'flex';
    document.getElementById('summaryMerchDesc').textContent = qty > 1
      ? `${qty * 2} Photocard Eksklusif (${qty} tiket × 2 — Ambil di Lokasi)`
      : (nobarConfig.merchBundleDesc || '2 Photocard Eksklusif (Ambil di Lokasi)');
  } else {
    merchRow.style.display = 'none';
  }

  const polSummaryRow = document.getElementById('summaryPolaroidRow');
  if (polSummaryRow) {
    if (polCount > 0) {
      polSummaryRow.style.display = 'flex';
      document.getElementById('summaryPolaroidLabel').textContent = `Tambahan Foto Polaroid (${polCount} × ${formatRpLabel(polUnitPrice)})`;
      document.getElementById('summaryPolaroidAmount').textContent = formatRpLabel(polSubtotal);
    } else {
      polSummaryRow.style.display = 'none';
    }
  }
}

function getRemainingLevelClass(remain, kind = 'regular') {
  const cleanRemain = Math.max(0, parseInt(remain, 10) || 0);
  if (cleanRemain <= 0) return 'full';
  if (kind === 'vip') {
    if (cleanRemain === 1) return 'urgent';
    return 'ok';
  }
  if (cleanRemain <= 30) return 'urgent';
  return 'ok';
}

function setAvailabilitySlot(leftId, totalId, remain, quota, kind = 'regular') {
  const leftEl = document.getElementById(leftId);
  const totalEl = document.getElementById(totalId);
  const cleanRemain = Math.max(0, parseInt(remain, 10) || 0);
  const level = getRemainingLevelClass(cleanRemain, kind);
  const displayCap = Math.max(0, parseInt(nobarConfig && nobarConfig.publicMaxDisplayRemain, 10) || 0);
  if (leftEl) {
    if (level === 'full') {
      leftEl.textContent = 'SOLD OUT';
    } else if (level === 'urgent' || level === 'warn') {
      const displayRemain = (kind === 'regular' && displayCap > 0)
        ? Math.min(displayCap, cleanRemain)
        : cleanRemain;
      leftEl.textContent = `Tersisa ${displayRemain} Slot!`;
    } else {
      leftEl.textContent = 'Tersedia';
    }
    leftEl.className = 'remain ' + level;
  }
  if (totalEl) {
    totalEl.textContent = '';
  }
}

function syncDynamicNobarPerks(cfg) {
  if (!cfg) return;
  const slots = {
    collabFreebie: cfg.collabFreebieLabel !== undefined ? String(cfg.collabFreebieLabel).trim() : '',
    collabPoster: cfg.collabPosterLabel !== undefined ? String(cfg.collabPosterLabel).trim() : '',
    sponsorVoucher: cfg.sponsorVoucherLabel !== undefined ? String(cfg.sponsorVoucherLabel).trim() : ''
  };
  Object.entries(slots).forEach(([slotName, text]) => {
    document.querySelectorAll(`[data-perk-row="${slotName}"]`).forEach(row => {
      row.style.display = text ? '' : 'none';
      const span = row.querySelector(`[data-perk-text="${slotName}"]`);
      if (span && text) span.textContent = text;
    });
  });
  const footerEl = document.getElementById('nobarFooterCredit');
  if (footerEl) {
    footerEl.textContent = String(cfg.footerCredit || '').trim() || '© 2026 Aika Sesilia Official Store';
  }
}

function applyNobarData(data, { fromCache = false } = {}) {
  if (!data || !data.config || !data.stats) return;
  nobarConfig = data.config;
  nobarStats = data.stats;
  nobarUserStats = data.userStats || {};
  if (!fromCache) {
    nobarDataFreshLoaded = true;
  }

  const errBox = document.getElementById('nobarLoadErrorAlert');
  if (errBox && !fromCache) errBox.style.display = 'none';

  const timeoutHintEl = document.getElementById('step1TimeoutHint');
  if (timeoutHintEl) {
    const mins = nobarConfig.paymentTimeoutMinutes || 45;
    timeoutHintEl.textContent = `⏱️ Batas bayar ${mins} menit`;
  }

  if (!fromCache) {
    const resumeBanner = document.getElementById('activeReservationResumeBanner');
    if (nobarUserStats.activePendingReservation) {
      const resv = nobarUserStats.activePendingReservation;
      activeReservation = resv;
      selectedTier = resv.tier || selectedTier;
      polaroidQty = Math.max(0, parseInt(resv.polaroidQty, 10) || 0);
      if (resumeBanner) {
        const polResumeText = polaroidQty > 0 ? ` + ${polaroidQty}x Foto Polaroid` : '';
        resumeBanner.style.display = 'block';
        resumeBanner.innerHTML = `
          ⏱️ Anda memiliki reservasi tiket yang sedang dikunci sementara (<strong>#${escapeNobarHtml(resv.orderId)}</strong> — ${escapeNobarHtml(resv.tierLabel)} &times;${resv.qty}${polResumeText}).
          Silakan selesaikan pembayaran QRIS &amp; upload bukti sebelum batas waktu habis, atau klik <strong>Batalkan Reservasi</strong> di bawah untuk memesan ulang.
        `;
      }
      openPaymentPanelForReservation(resv);
    } else {
      activeReservation = null;
      if (resumeBanner) resumeBanner.style.display = 'none';
    }
  }

  // Hero & Info Card
  if (nobarConfig.eventTitle) {
    document.title = `${nobarConfig.eventTitle} — Aika Sesilia`;
  }
  syncDynamicNobarPerks(nobarConfig);
  setNobarHeroTitleTarget(nobarConfig.eventTitle, nobarConfig.movieTitle);
  const heroSubEl = document.getElementById('nobarHeroSubtitle');
  if (heroSubEl) {
    heroSubEl.textContent = `${nobarConfig.eventDate}, ${nobarConfig.eventTime} · ${nobarConfig.cinemaLocation}`;
  }
  document.getElementById('nobarMovieTitle').textContent = nobarConfig.movieTitle;
  document.getElementById('nobarDateTime').textContent = `${nobarConfig.eventDate} • ${nobarConfig.eventTime}`;
  document.getElementById('nobarCinemaLocation').textContent = nobarConfig.cinemaLocation;
  document.getElementById('nobarEventNotes').textContent = nobarConfig.eventNotes || '';

  const mapsLinkEl = document.getElementById('nobarMapsLink');
  if (mapsLinkEl) {
    const rawMapsUrl = String(nobarConfig.cinemaMapsUrl || '').trim();
    mapsLinkEl.href = /^https?:\/\//i.test(rawMapsUrl)
      ? rawMapsUrl
      : 'https://maps.app.goo.gl/7yF59NSdjGyyNP6X9';
  }

  syncNobarWhatsappLinks(nobarConfig.whatsappNumber);

  const bannerEl = document.getElementById('nobarBannerImg');
  if (bannerEl) {
    const nextSrc = (typeof sanitizeStoreImageUrl === 'function' ? sanitizeStoreImageUrl(nobarConfig.bannerImage) : nobarConfig.bannerImage) || '/images/Profil/charlotta-seo.jpg';
    if (bannerEl.getAttribute('src') !== nextSrc) {
      bannerEl.setAttribute('src', nextSrc);
    }
  }

  const pill = document.getElementById('nobarStatusPill');
  const pillText = document.getElementById('nobarStatusText');
  const closedAlert = document.getElementById('nobarClosedAlert');
  const submitBtn = document.getElementById('btnSubmitNobar');
  const confirmBtn = document.getElementById('btnConfirmTicketStep');

  const isHiddenFromStorefront = nobarConfig.showInStorefront === false;
  const endedPanel = document.getElementById('nobarEventEndedPanel');
  const detailSec = document.getElementById('detailEventSection');
  const compareSec = document.getElementById('compareTiersSection');
  const buySec = document.getElementById('beliTiketSection');
  const scrollDownBtn = document.getElementById('heroScrollDownBtn');

  if (endedPanel) endedPanel.style.display = isHiddenFromStorefront ? 'block' : 'none';
  if (detailSec) detailSec.style.display = isHiddenFromStorefront ? 'none' : '';
  if (compareSec) compareSec.style.display = isHiddenFromStorefront ? 'none' : '';
  if (buySec) buySec.style.display = isHiddenFromStorefront ? 'none' : '';
  if (scrollDownBtn) scrollDownBtn.style.display = isHiddenFromStorefront ? 'none' : '';

  pill.style.opacity = '1';
  if (isHiddenFromStorefront) {
    pill.className = 'nobar-status-pill closed';
    pillText.textContent = 'BELUM ADA EVENT NOBAR AKTIF';
    if (heroSubEl) {
      heroSubEl.textContent = 'Nantikan pengumuman jadwal Nonton Bareng selanjutnya bersama Aika Sesilia!';
    }
    return;
  }

  const isSalesClosed = !nobarConfig.isOpen;
  const effectiveRegularSoldOut = isSalesClosed || Boolean(nobarStats.isRegularSoldOut);
  const effectiveVipSoldOut = isSalesClosed || Boolean(nobarStats.isVipSoldOut);
  const isAllSoldOut = effectiveVipSoldOut && effectiveRegularSoldOut;
  const waRegBtn = document.getElementById('btnNobarRegisterWa');
  if (waRegBtn) waRegBtn.style.display = isAllSoldOut ? 'none' : '';
  const guestCopyEl = document.querySelector('#guestLoginNotice .nobar-guest-banner-copy');
  if (guestCopyEl) {
    guestCopyEl.innerHTML = isAllSoldOut
      ? '<strong>Sudah membeli tiket?</strong> Masuk ke akun untuk melihat status verifikasi dan E-Tiket QR Anda di menu Profil.'
      : '<strong>Anda belum login.</strong> Masuk ke akun agar E-Tiket QR dan bukti pembelian otomatis tersimpan di Profil Anda, atau daftar cepat <strong>tanpa akun</strong> melalui WhatsApp Admin.';
  }

  if (isSalesClosed || (isAllSoldOut && !activeReservation)) {
    pill.className = 'nobar-status-pill closed';
    pillText.textContent = 'TIKET HABIS TERJUAL (SOLD OUT)';
    closedAlert.style.display = 'block';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Tiket Sudah Habis Terjual (SOLD OUT)';
    if (confirmBtn && !activeReservation) {
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<span>Tiket Sudah Habis Terjual (SOLD OUT)</span>';
    }
  } else {
    pill.className = 'nobar-status-pill open';
    pillText.textContent = 'PENJUALAN TIKET DIBUKA';
    closedAlert.style.display = 'none';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Kirim Pembelian & Bukti Pembayaran Tiket';
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = activeReservation
        ? '<span>Lanjutkan ke pembayaran QRIS</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>'
        : '<span>Lanjut ke pembayaran</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
    }
  }

  // Realtime Availability Counters
  setAvailabilitySlot('availRegLeft', 'availRegTotal', effectiveRegularSoldOut ? 0 : nobarStats.regularRemaining, nobarConfig.regularQuota, 'regular');
  setAvailabilitySlot('availVipLeft', 'availVipTotal', effectiveVipSoldOut ? 0 : nobarStats.vipRemaining, nobarConfig.vipQuota, 'vip');

  const availNoteEl = document.getElementById('availRealtimeNote');
  if (availNoteEl) {
    availNoteEl.innerHTML =
      `<span class="figma-avail-note-line">*Ketersediaan slot diupdate secara realtime</span>`;
  }

  // Comparison Cards + Step 01 Prices
  document.getElementById('cmpPrice-regular').textContent = formatIdrLabel(nobarConfig.priceRegular);
  document.getElementById('cmpPrice-regular_merch').textContent = formatIdrLabel(nobarConfig.priceRegularMerch);
  document.getElementById('cmpPrice-vip').textContent = formatIdrLabel(nobarConfig.priceVip);
  document.getElementById('tierPrice-regular').textContent = formatIdrLabel(nobarConfig.priceRegular);
  document.getElementById('tierPrice-regular_merch').textContent = formatIdrLabel(nobarConfig.priceRegularMerch);
  document.getElementById('tierPrice-vip').textContent = formatIdrLabel(nobarConfig.priceVip);

  // Showcase Cards Dynamic SOLD OUT Stamp
  const cmpReg = document.getElementById('cmpCard-regular');
  const cmpPlus = document.getElementById('cmpCard-regular_merch');
  const cmpVip = document.getElementById('cmpCard-vip');
  if (cmpReg) cmpReg.classList.toggle('is-soldout', effectiveRegularSoldOut);
  if (cmpPlus) cmpPlus.classList.toggle('is-soldout', effectiveRegularSoldOut);
  if (cmpVip) cmpVip.classList.toggle('is-soldout', effectiveVipSoldOut);

  // Step 01 Availability Badges
  const vipCard = document.getElementById('tierCard-vip');
  const vipBadge = document.getElementById('tierBadge-vip');
  if (effectiveVipSoldOut) {
    vipCard.classList.add('disabled');
    vipBadge.className = 'tier-badge soldout';
    vipBadge.textContent = 'SOLD OUT';
  } else if (nobarUserStats.hasVipTicket) {
    vipCard.classList.add('disabled');
    vipBadge.className = 'tier-badge soldout';
    vipBadge.textContent = 'Sudah Dibeli Akun Ini';
  } else {
    vipCard.classList.remove('disabled');
    vipBadge.className = 'tier-badge vip ok';
    vipBadge.textContent = 'Tersedia';
  }

  ['regular', 'regular_merch'].forEach(t => {
    const card = document.getElementById('tierCard-' + t);
    const badge = document.getElementById('tierBadge-' + t);
    if (effectiveRegularSoldOut) {
      card.classList.add('disabled');
      badge.className = 'tier-badge soldout';
      badge.textContent = 'SOLD OUT';
    } else {
      card.classList.remove('disabled');
      badge.className = 'tier-badge merch ok';
      badge.textContent = 'Tersedia';
    }
  });

  // Only auto-switch initial tier if the user has NOT explicitly chosen a tier
  if (!userExplicitlyPickedTier && !activeReservation) {
    if ((selectedTier === 'regular' || selectedTier === 'regular_merch') && effectiveRegularSoldOut && !effectiveVipSoldOut && !nobarUserStats.hasVipTicket) {
      selectedTier = 'vip';
    }
  }

  ['vip', 'regular', 'regular_merch'].forEach(t => {
    const el = document.getElementById('tierCard-' + t);
    if (el) el.classList.toggle('selected', !isAllSoldOut && t === selectedTier);
  });

  updateQtyOptionsForTier();
}

function normalizeNobarWaNumber(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '6285777149410';
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

function formatDisplayWaPhone(wa62) {
  const clean = normalizeNobarWaNumber(wa62);
  const local = clean.startsWith('62') ? '0' + clean.slice(2) : clean;
  if (local.length >= 11 && local.length <= 13) {
    return local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3');
  }
  return local;
}

function syncNobarWhatsappLinks(rawWa) {
  const wa62 = normalizeNobarWaNumber(rawWa);
  const displayPhone = formatDisplayWaPhone(wa62);
  const bugLink = document.getElementById('nobarBugWaLink');
  const askLink = document.getElementById('nobarAskWaLink');
  if (bugLink) {
    bugLink.href = `https://wa.me/${wa62}?text=${encodeURIComponent('Halo Admin, saya menemukan kendala/bug pada formulir pembelian tiket Nobar.')}`;
    bugLink.textContent = `WhatsApp (${displayPhone})`;
  }
  if (askLink) {
    askLink.href = `https://wa.me/${wa62}?text=${encodeURIComponent('Halo Admin, saya ingin bertanya seputar tiket Nobar Bioskop Aika Sesilia.')}`;
    askLink.textContent = `WhatsApp (${displayPhone})`;
  }
}

function openNobarWhatsappRegistration() {
  const wa62 = normalizeNobarWaNumber(nobarConfig && nobarConfig.whatsappNumber);
  const eventTitle = (nobarConfig && nobarConfig.eventTitle) || 'Nobar Bioskop Aika Sesilia';
  const tierNames = {
    regular: 'Tiket Regular',
    regular_merch: 'Tiket Regular+ (2 Photocard Eksklusif)',
    vip: 'Tiket VIP'
  };
  let chosenTier = selectedTier || 'regular';
  if (chosenTier === 'vip' && nobarStats && nobarStats.isVipSoldOut) {
    chosenTier = 'regular';
  }
  const tierText = tierNames[chosenTier] || 'Tiket Regular';
  const polNote = (nobarConfig && nobarConfig.polaroidEnabled === false)
    ? ''
    : '\n• Tambahan Foto Polaroid: 0';
  const message =
    `Halo Admin, saya ingin daftar Tiket Nobar secara manual via WhatsApp (tanpa login).\n\n` +
    `• Event: ${eventTitle}\n` +
    `• Jenis Tiket: ${tierText}\n` +
    `• Jumlah Tiket: 1\n` +
    `• Nama Peserta: ${polNote}\n\n` +
    `Mohon info QRIS pembayarannya ya, terima kasih!`;
  window.open(`https://wa.me/${wa62}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
}

function hydrateNobarFromCache() {
  try {
    const raw = localStorage.getItem(NOBAR_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.config && parsed.stats) {
      applyNobarData({ config: parsed.config, stats: parsed.stats, userStats: {} }, { fromCache: true });
    }
  } catch (_) { }
}

async function loadNobarPageData() {
  currentSessionUser = getLoggedUser();
  const guestNotice = document.getElementById('guestLoginNotice');
  if (guestNotice) {
    guestNotice.style.display = currentSessionUser ? 'none' : 'flex';
  }

  if (currentSessionUser) {
    fetch('/api/user-profile?email=' + encodeURIComponent(currentSessionUser.email), {
      headers: getSessionAuthHeaders()
    })
      .then(r => r.ok ? r.json() : null)
      .then(prof => {
        const phoneEl = document.getElementById('nobarPhone');
        if (prof && prof.phone && phoneEl && !phoneEl.value) {
          phoneEl.value = prof.phone;
        }
      })
      .catch(() => { });
  }

  try {
    const res = await fetch('/api/nobar?t=' + Date.now(), {
      headers: getSessionAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal memuat info event nobar');

    applyNobarData(data, { fromCache: false });
    try {
      localStorage.setItem(NOBAR_CACHE_KEY, JSON.stringify({
        config: data.config,
        stats: data.stats,
        cachedAt: Date.now()
      }));
    } catch (_) { }
  } catch (err) {
    console.error('Error loading nobar data:', err);
    const errBox = document.getElementById('nobarLoadErrorAlert');
    const errMsg = document.getElementById('nobarLoadErrorMsg');
    if (errBox && !nobarConfig) {
      if (errMsg) errMsg.textContent = 'Gagal memuat info event nobar: ' + (err.message || 'Koneksi terputus');
      errBox.style.display = 'block';
    }
  }
}

async function submitNobarBooking() {
  currentSessionUser = getLoggedUser();
  if (!currentSessionUser) {
    showNobarAlert('Silakan login ke akun Anda terlebih dahulu untuk membeli Tiket Nobar Bioskop.', {
      variant: 'info',
      tag: 'AKUN PEMBELI',
      title: 'Login Akun Diperlukan',
      buttonText: 'Masuk ke Akun →',
      onClose: () => {
        window.location.href = 'login.html?redirect=nobar.html';
      }
    });
    return;
  }

  if (!nobarConfig || !nobarConfig.isOpen) {
    showNobarAlert('Penjualan tiket saat ini sedang ditutup.', {
      variant: 'error',
      tag: 'STATUS EVENT',
      title: 'Penjualan Tiket Ditutup'
    });
    return;
  }

  const qty = Math.max(1, parseInt(document.getElementById('nobarQtySelect').value, 10) || 1);
  const selectedPolaroidQty = nobarConfig.polaroidEnabled === false ? 0 : Math.max(0, parseInt(polaroidQty, 10) || 0);
  const phone = document.getElementById('nobarPhone').value.trim();
  const notes = '';

  const participantInputs = Array.from(document.querySelectorAll('input.participant-name-input'));
  const participants = [];
  for (let i = 0; i < participantInputs.length; i++) {
    const val = participantInputs[i].value.trim();
    if (!val) {
      showNobarAlert(`Mohon isi Nama Lengkap Peserta #${i + 1} terlebih dahulu.`, {
        variant: 'warning',
        tag: 'STEP 02 / 02',
        title: 'Data Peserta Belum Lengkap',
        onClose: () => participantInputs[i].focus()
      });
      return;
    }
    participants.push(val);
  }

  if (!phone || phone.replace(/\D/g, '').length < 8) {
    showNobarAlert('Mohon isi Nomor WhatsApp aktif terlebih dahulu.', {
      variant: 'warning',
      tag: 'STEP 02 / 02',
      title: 'Nomor WhatsApp Wajib Diisi',
      onClose: () => document.getElementById('nobarPhone').focus()
    });
    return;
  }

  if (!compressedProofDataUrl) {
    showNobarAlert('Pembelian tiket nobar harus langsung dibayar. Mohon unggah screenshot bukti transfer QRIS Anda terlebih dahulu.', {
      variant: 'warning',
      tag: 'BUKTI PEMBAYARAN QRIS',
      title: 'Unggah Bukti Transfer',
      buttonText: 'Pilih Gambar Bukti',
      onClose: () => document.getElementById('nobarProofInput').click()
    });
    return;
  }

  const btn = document.getElementById('btnSubmitNobar');
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Memproses Tiket & Mengunggah Bukti Bayar...';

  try {
    let savedOrder = null;

    if (activeReservation && (activeReservation.orderId || activeReservation.id)) {
      const oid = activeReservation.orderId || activeReservation.id;
      const res = await fetch('/api/payment-proof', {
        method: 'POST',
        headers: getSessionAuthHeaders(),
        body: JSON.stringify({
          orderId: oid,
          base64Image: compressedProofDataUrl,
          email: currentSessionUser.email,
          customerName: participants[0] || currentSessionUser.username || currentSessionUser.email,
          proofType: 'initial'
        })
      });
      const proofData = await res.json();
      if (!res.ok) {
        throw new Error(proofData.error || 'Gagal mengunggah bukti pembayaran tiket');
      }
      savedOrder = proofData.order || { id: oid };
    } else {
      const res = await fetch('/api/nobar', {
        method: 'POST',
        headers: getSessionAuthHeaders(),
        body: JSON.stringify({
          tier: selectedTier,
          qty,
          polaroidQty: selectedPolaroidQty,
          participants,
          phone,
          notes,
          paymentProof: compressedProofDataUrl
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memproses pembelian tiket nobar');
      }
      savedOrder = data;
    }

    stopNobarCountdown();
    activeReservation = null;

    const orderForStorage = { ...savedOrder };
    delete orderForStorage.payment_proof;
    try {
      sessionStorage.setItem('last_order', JSON.stringify(orderForStorage));
      localStorage.setItem('last_order', JSON.stringify(orderForStorage));
      sessionStorage.setItem('last_order_id', orderForStorage.id);
    } catch (_) { }

    window.location.href = 'order-success.html?id=' + encodeURIComponent(orderForStorage.id || '');
  } catch (err) {
    showNobarAlert(err.message);
    btn.disabled = false;
    btn.textContent = originalText;
    loadNobarPageData();
  }
}

// ── TYPEWRITER HERO TITLE ENGINE (PORTFOLIO STYLE) ──
let nobarTwPhrases = [
  { prefix: 'Nobar', highlight: 'Kimi no Nawa' },
  { prefix: 'Nonton Bareng', highlight: 'Aika Sesilia' }
];
let nobarTwPhraseIdx = 0;
let nobarTwCharIdx = 0;
let nobarTwDeleting = false;
let nobarTwTimerId = null;
let nobarTwLastCustomTitle = '';

function splitTitleForTypewriter(rawTitle) {
  const clean = String(rawTitle || '').trim() || 'Nonton Bareng Aika Sesilia';
  const words = clean.split(/\s+/);
  if (words.length <= 1) {
    return { prefix: '', highlight: clean };
  }
  if (/^nonton\s+bareng\b/i.test(clean) && words.length > 2) {
    return { prefix: words.slice(0, 2).join(' '), highlight: words.slice(2).join(' ') };
  }
  return { prefix: words[0], highlight: words.slice(1).join(' ') };
}

function setNobarHeroTitleTarget(eventTitle, movieTitle) {
  const cleanTitle = String(eventTitle || '').trim() || 'Nonton Bareng Aika Sesilia';
  const titleEl = document.getElementById('nobarEventTitle');
  if (titleEl) titleEl.setAttribute('aria-label', cleanTitle);

  const primary = splitTitleForTypewriter(cleanTitle);
  const cleanMovie = String(movieTitle || '').trim();
  const secondary = (!/aika\s+sesilia/i.test(cleanTitle))
    ? { prefix: 'Nonton Bareng', highlight: 'Aika Sesilia' }
    : (cleanMovie && !/segera\s+diumumkan/i.test(cleanMovie))
      ? { prefix: 'Nobar Spesial', highlight: cleanMovie }
      : { prefix: 'Nobar Bioskop', highlight: 'Aika Sesilia' };

  const key = primary.prefix + '|' + primary.highlight + '||' + secondary.prefix + '|' + secondary.highlight;
  if (key !== nobarTwLastCustomTitle) {
    nobarTwLastCustomTitle = key;
    nobarTwPhrases = [primary, secondary];
    nobarTwPhraseIdx = 0;
    nobarTwCharIdx = 0;
    nobarTwDeleting = false;
  }
}

function tickNobarTypewriter() {
  const prefixEl = document.getElementById('nobarTwPrefix');
  const highlightEl = document.getElementById('nobarTwHighlight');
  if (!prefixEl || !highlightEl) return;

  const current = nobarTwPhrases[nobarTwPhraseIdx % nobarTwPhrases.length] || { prefix: 'Nobar', highlight: 'Kimi no Nawa' };
  const fullText = current.prefix ? (current.prefix + ' ' + current.highlight) : current.highlight;
  const prefixLen = current.prefix ? current.prefix.length : 0;

  if (nobarTwCharIdx <= prefixLen) {
    prefixEl.textContent = fullText.slice(0, nobarTwCharIdx);
    highlightEl.textContent = '';
  } else {
    prefixEl.textContent = current.prefix;
    highlightEl.textContent = fullText.slice(prefixLen + (current.prefix ? 1 : 0), nobarTwCharIdx);
  }

  let nextDelay = 85;
  if (nobarTwDeleting) {
    if (nobarTwCharIdx > 0) {
      nobarTwCharIdx -= 1;
      nextDelay = 35;
    } else {
      nobarTwDeleting = false;
      nobarTwPhraseIdx = (nobarTwPhraseIdx + 1) % nobarTwPhrases.length;
      nextDelay = 350;
    }
  } else {
    if (nobarTwCharIdx < fullText.length) {
      nobarTwCharIdx += 1;
      nextDelay = 85;
    } else {
      nobarTwDeleting = true;
      nextDelay = 2800;
    }
  }

  nobarTwTimerId = setTimeout(tickNobarTypewriter, nextDelay);
}

// ── CANVAS FALLING METEOR SHOWER & TWINKLING STARS (KIMI NO NA WA COMET TIAMAT PALETTE + MOBILE OPTIMIZED) ──
function initNobarMeteorCanvas() {
  const canvas = document.getElementById('nobarMeteorCanvas');
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  let stars = [];
  let meteors = [];
  let w = window.innerWidth || 1440;
  let h = window.innerHeight || 800;
  let lastInitW = 0;
  let lastInitH = 0;
  let rafId = null;
  let resizeTimer = null;
  const baseAngle = (138 * Math.PI) / 180;

  // 3 authentic Kimi no Na wa (Comet Tiamat) color palettes
  const TIAMAT_PALETTES = [
    // 1. Main Comet Tiamat: White -> Ice Cyan -> Sky Cobalt -> Indigo-Violet fade
    {
      core: '255, 255, 255',
      headMid: '125, 211, 252',
      headOuter: '56, 189, 248',
      tailNear: '125, 211, 252',
      tailMid: '56, 189, 248',
      tailFar: '129, 140, 248'
    },
    // 2. Splitting Fragment (Kataware-doki / Kumihimo): Rose-White -> Pink-Magenta -> Orchid Violet
    {
      core: '255, 241, 242',
      headMid: '244, 114, 182',
      headOuter: '192, 132, 252',
      tailNear: '249, 168, 212',
      tailMid: '232, 121, 249',
      tailFar: '147, 51, 234'
    },
    // 3. Tiamat Prismatic Nucleus: Warm Starlight Gold-White -> Ice Cyan -> Magenta-Violet tail
    {
      core: '254, 249, 195',
      headMid: '125, 211, 252',
      headOuter: '232, 121, 249',
      tailNear: '186, 230, 253',
      tailMid: '56, 189, 248',
      tailFar: '217, 70, 239'
    }
  ];

  const STAR_COLORS = [
    '195, 245, 255',
    '255, 255, 255',
    '233, 213, 255',
    '254, 240, 138'
  ];

  function pickTiamatPalette(tier) {
    if (tier === 2) {
      return Math.random() < 0.5 ? TIAMAT_PALETTES[2] : TIAMAT_PALETTES[0];
    }
    const p = Math.random();
    if (p < 0.52) return TIAMAT_PALETTES[0];
    if (p < 0.84) return TIAMAT_PALETTES[1];
    return TIAMAT_PALETTES[2];
  }

  function createMeteor(initialSpread = false) {
    let speed, length, width, alpha, tier;
    const isMobile = w < 768;
    const lenScale = isMobile ? 0.78 : 1;
    const r = Math.random();
    if (r < 0.38) {
      tier = 0;
      speed = 1.8 * Math.random() + 2.1;
      length = (65 * Math.random() + 75) * lenScale;
      width = 0.45 * Math.random() + 0.85;
      alpha = 0.28 * Math.random() + 0.35;
    } else if (r < 0.82) {
      tier = 1;
      speed = 2.4 * Math.random() + 3.2;
      length = (95 * Math.random() + 125) * lenScale;
      width = 0.6 * Math.random() + 1.25;
      alpha = 0.35 * Math.random() + 0.55;
    } else {
      tier = 2;
      speed = 3.0 * Math.random() + 4.4;
      length = (140 * Math.random() + 190) * lenScale;
      width = 1.0 * Math.random() + 1.85;
      alpha = 0.55 * Math.random() + 0.42;
    }
    const angle = baseAngle + (0.07 * Math.random() - 0.035);
    let x, y;
    if (initialSpread) {
      x = Math.random() * (w + 320) - 80;
      y = Math.random() * (h + 180) - 80;
    } else if (Math.random() < 0.65) {
      x = Math.random() * (w + 420) - 80;
      y = -(110 * Math.random()) - 35;
    } else {
      x = w + 150 * Math.random() + 25;
      y = 0.8 * h * Math.random();
    }
    return {
      x,
      y,
      length,
      speed,
      angle,
      alpha,
      width,
      tier,
      palette: pickTiamatPalette(tier),
      headGlowSize: 4.0 * width
    };
  }

  function setupScene(forceRebuild = false) {
    const nextW = window.innerWidth || 1440;
    const nextH = window.innerHeight || 800;
    const isMobile = nextW < 768;

    // Ignore small vertical-only resize events on mobile Android caused by URL address bar hiding/showing
    if (!forceRebuild && isMobile && nextW === lastInitW && Math.abs(nextH - lastInitH) < 150) {
      return;
    }

    w = nextW;
    h = nextH;
    lastInitW = w;
    lastInitH = h;

    const isLowPower = isMobile || ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4));
    const maxDpr = isLowPower ? 1.25 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (typeof ctx.resetTransform === 'function') ctx.resetTransform();
    ctx.scale(dpr, dpr);

    stars = [];
    const starCount = isMobile
      ? Math.min(Math.floor(w / 8), 48)
      : Math.min(Math.floor(w / 12), 110);
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: Math.random() * w,
        y: Math.random() * h,
        size: 1.45 * Math.random() + 0.45,
        baseAlpha: 0.5 * Math.random() + 0.16,
        twinkleSpeed: 0.022 * Math.random() + 0.007,
        twinkleOffset: Math.random() * Math.PI * 2,
        rgb: STAR_COLORS[i % STAR_COLORS.length]
      });
    }

    meteors = [];
    const meteorCount = isMobile
      ? Math.max(7, Math.min(Math.floor(w / 42), 10))
      : Math.max(14, Math.min(Math.floor(w / 58), 22));
    for (let i = 0; i < meteorCount; i++) {
      meteors.push(createMeteor(true));
    }
  }

  let frame = 0;
  function renderFrame() {
    if (typeof document !== 'undefined' && document.hidden) {
      rafId = null;
      return;
    }
    if (activeSmoothScrollRaf) {
      rafId = requestAnimationFrame(renderFrame);
      return;
    }
    frame++;
    ctx.clearRect(0, 0, w, h);

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const a = Math.max(0.08, Math.min(0.92, s.baseAlpha + 0.3 * Math.sin(frame * s.twinkleSpeed + s.twinkleOffset)));
      ctx.fillStyle = `rgba(${s.rgb}, ${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      const pal = m.palette;
      const cos = Math.cos(m.angle);
      const sin = Math.sin(m.angle);
      m.x += cos * m.speed;
      m.y += sin * m.speed;
      const tailX = m.x - cos * m.length;
      const tailY = m.y - sin * m.length;

      const grad = ctx.createLinearGradient(tailX, tailY, m.x, m.y);
      grad.addColorStop(0, `rgba(${pal.tailFar}, 0)`);
      grad.addColorStop(0.38, `rgba(${pal.tailFar}, ${0.26 * m.alpha})`);
      grad.addColorStop(0.7, `rgba(${pal.tailMid}, ${0.65 * m.alpha})`);
      grad.addColorStop(0.9, `rgba(${pal.tailNear}, ${0.88 * m.alpha})`);
      grad.addColorStop(1, `rgba(${pal.core}, ${0.98 * m.alpha})`);

      ctx.save();
      if (m.tier >= 1 && w >= 768) {
        ctx.strokeStyle = grad;
        ctx.lineWidth = m.width * 3.0;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.2;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = grad;
      ctx.lineWidth = m.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();

      const headGrad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.headGlowSize);
      headGrad.addColorStop(0, `rgba(${pal.core}, ${m.alpha})`);
      headGrad.addColorStop(0.36, `rgba(${pal.headMid}, ${0.8 * m.alpha})`);
      headGrad.addColorStop(0.72, `rgba(${pal.headOuter}, ${0.34 * m.alpha})`);
      headGrad.addColorStop(1, `rgba(${pal.headOuter}, 0)`);

      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.headGlowSize, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(${pal.core}, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, Math.max(0.85, 0.85 * m.width), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (tailX < -180 || tailY > h + 180) {
        meteors[i] = createMeteor(false);
      }
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  window.addEventListener('resize', () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => setupScene(false), 150);
  });

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !rafId) {
        rafId = requestAnimationFrame(renderFrame);
      }
    });
  }

  setupScene(true);
  rafId = requestAnimationFrame(renderFrame);
}

initNobarMeteorCanvas();
tickNobarTypewriter();
hydrateNobarFromCache();
document.addEventListener('DOMContentLoaded', loadNobarPageData);
