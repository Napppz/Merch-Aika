// ── NOBAR BIOSKOP ADMIN MANAGEMENT ──
let adminNobarData = { config: null, viewedConfig: null, stats: null, attendees: [], eventsList: [], viewingEventId: null, isViewingArchive: false };
let selectedAdminNobarEventId = '';
let pendingNobarBannerDataUrl = null;

async function handleAdminNobarBannerChange(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('nobarBannerUploadStatus');
  const previewEl = document.getElementById('nobarBannerPreviewImg');
  try {
    if (statusEl) {
      statusEl.style.color = 'var(--aqua)';
      statusEl.textContent = 'Memproses gambar poster...';
    }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak valid'));
        img.onload = () => {
          const maxDim = 1400;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });

    pendingNobarBannerDataUrl = dataUrl;
    if (previewEl) previewEl.src = dataUrl;
    if (statusEl) {
      statusEl.style.color = '#4ade80';
      statusEl.innerHTML = 'Foto poster siap disimpan (<strong>' + escapeHtml(file.name) + '</strong>). Klik <strong>Simpan Pengaturan Nobar</strong> untuk menerapkan.';
    }
  } catch (err) {
    pendingNobarBannerDataUrl = null;
    showToast('Gagal memuat foto poster: ' + err.message);
  }
}

function resetAdminNobarBanner() {
  pendingNobarBannerDataUrl = null;
  const defaultUrl = '/images/Profil/charlotta-seo.jpg';
  const urlInput = document.getElementById('nobarBannerUrlInput');
  const previewEl = document.getElementById('nobarBannerPreviewImg');
  const fileInput = document.getElementById('nobarBannerFileInput');
  const statusEl = document.getElementById('nobarBannerUploadStatus');
  if (urlInput) urlInput.value = defaultUrl;
  if (previewEl) previewEl.src = defaultUrl;
  if (fileInput) fileInput.value = '';
  if (statusEl) {
    statusEl.style.color = 'var(--text-muted)';
    statusEl.textContent = 'Poster direset ke gambar default. Klik Simpan Pengaturan Nobar untuk menyimpan.';
  }
}

function onAdminNobarEventSelectChange() {
  if (isNobarAdmin) return;
  const sel = document.getElementById('nobarEventSelect');
  selectedAdminNobarEventId = sel ? sel.value : '';
  loadAdminNobar(selectedAdminNobarEventId);
}

function switchBackToActiveNobarEvent() {
  if (isNobarAdmin) return;
  selectedAdminNobarEventId = (adminNobarData && adminNobarData.config && adminNobarData.config.eventId) || '';
  loadAdminNobar(selectedAdminNobarEventId);
}

async function activateArchivedNobarEvent() {
  if (isNobarAdmin) return;
  const targetId = selectedAdminNobarEventId;
  if (!targetId || targetId === 'all') return;
  const viewedTitle = (adminNobarData && adminNobarData.viewedConfig && adminNobarData.viewedConfig.eventTitle) || targetId;
  const activeTitle = (adminNobarData && adminNobarData.config && adminNobarData.config.eventTitle) || 'Event Aktif';
  if (!confirm(`🔄 Aktifkan kembali event "${viewedTitle}"?\n\nEvent yang sedang aktif sekarang ("${activeTitle}") akan otomatis dipindahkan ke Arsip (semua data & tiketnya tetap aman disimpan).`)) {
    return;
  }
  const btn = document.getElementById('btnActivateArchivedNobar');
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Mengaktifkan...'; }
  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'activate_archived_event',
        eventId: targetId,
        isOpen: true,
        showInStorefront: true
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal mengaktifkan event arsip');
    selectedAdminNobarEventId = (data.config && data.config.eventId) || targetId;
    showToast('✅ ' + (data.message || 'Event arsip berhasil diaktifkan kembali!'));
    await loadAdminNobar(selectedAdminNobarEventId);
  } catch (err) {
    showToast('Error: ' + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}

async function deleteArchivedNobarEvent() {
  if (isNobarAdmin) return;
  const targetId = selectedAdminNobarEventId;
  if (!targetId || targetId === 'all') return;
  const viewedTitle = (adminNobarData && adminNobarData.viewedConfig && adminNobarData.viewedConfig.eventTitle) || targetId;
  const count = (adminNobarData && Array.isArray(adminNobarData.attendees)) ? adminNobarData.attendees.length : 0;
  if (!confirm(`🗑 Hapus arsip "${viewedTitle}" dari daftar arsip?${count > 0 ? `\n\nEvent ini memiliki ${count} riwayat pesanan tiket. Pesanan tersebut juga akan ikut dihapus jika Anda lanjut.` : ''}`)) {
    return;
  }
  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_archived_event',
        eventId: targetId,
        deleteOrders: count > 0
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal menghapus arsip event');
    showToast('🗑 ' + (data.message || 'Arsip berhasil dihapus'));
    selectedAdminNobarEventId = (adminNobarData && adminNobarData.config && adminNobarData.config.eventId) || '';
    await loadAdminNobar(selectedAdminNobarEventId);
  } catch (err) {
    showToast('Error: ' + err.message);
  }
}

function openNewNobarEventModal() {
  if (isNobarAdmin) return;
  const cfg = (adminNobarData && adminNobarData.config) || {};
  const modal = document.getElementById('newNobarEventModal');
  if (!modal) return;
  document.getElementById('newNobarEventTitle').value = '';
  document.getElementById('newNobarMovieTitle').value = '';
  document.getElementById('newNobarDate').value = '';
  document.getElementById('newNobarTime').value = '';
  document.getElementById('newNobarLocation').value = cfg.cinemaLocation || '';
  document.getElementById('newNobarVipQuota').value = cfg.vipQuota || 2;
  document.getElementById('newNobarRegQuota').value = cfg.regularQuota || 40;
  document.getElementById('newNobarShowStorefront').checked = true;
  document.getElementById('newNobarIsOpen').checked = true;
  modal.classList.add('show');
  setTimeout(() => document.getElementById('newNobarEventTitle')?.focus(), 50);
}

function closeNewNobarEventModal() {
  const modal = document.getElementById('newNobarEventModal');
  if (modal) modal.classList.remove('show');
}

async function submitCreateNewNobarEvent() {
  if (isNobarAdmin) return;
  const title = (document.getElementById('newNobarEventTitle')?.value || '').trim();
  const movie = (document.getElementById('newNobarMovieTitle')?.value || '').trim();
  if (!title || !movie) {
    showToast('Judul Event Nobar Baru dan Judul Film wajib diisi.');
    return;
  }
  const btn = document.getElementById('submitNewNobarEventBtn');
  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Mengarsipkan & Membuat Event...';
  }
  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_new_event',
        eventTitle: title,
        movieTitle: movie,
        eventDate: (document.getElementById('newNobarDate')?.value || '').trim() || 'Segera Diumumkan',
        eventTime: (document.getElementById('newNobarTime')?.value || '').trim() || 'Segera Diumumkan',
        cinemaLocation: (document.getElementById('newNobarLocation')?.value || '').trim(),
        vipQuota: parseInt(document.getElementById('newNobarVipQuota')?.value, 10) || 2,
        regularQuota: parseInt(document.getElementById('newNobarRegQuota')?.value, 10) || 40,
        showInStorefront: Boolean(document.getElementById('newNobarShowStorefront')?.checked),
        isOpen: Boolean(document.getElementById('newNobarIsOpen')?.checked)
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal membuat event nobar baru');
    closeNewNobarEventModal();
    selectedAdminNobarEventId = (data.config && data.config.eventId) || '';
    showToast(data.message || 'Event Nobar baru berhasil dibuat!');
    await loadAdminNobar(selectedAdminNobarEventId);
  } catch (err) {
    showToast('Error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

let currentNobarSubTab = 'attendees';
let isCurrentNobarArchiveView = false;

function switchNobarSubTab(subTab) {
  if (isCurrentNobarArchiveView && subTab === 'config') {
    subTab = 'attendees';
  }
  currentNobarSubTab = subTab === 'config' ? 'config' : 'attendees';
  const attendeesCard = document.getElementById('nobarAttendeesCard');
  const configCard = document.getElementById('nobarConfigCard');
  const btnAttendees = document.getElementById('nobarSubTabBtn-attendees');
  const btnConfig = document.getElementById('nobarSubTabBtn-config');

  if (attendeesCard) attendeesCard.style.display = currentNobarSubTab === 'attendees' ? 'block' : 'none';
  if (configCard) configCard.style.display = (!isCurrentNobarArchiveView && currentNobarSubTab === 'config') ? 'block' : 'none';

  if (btnAttendees) {
    const isAct = currentNobarSubTab === 'attendees';
    btnAttendees.classList.toggle('active', isAct);
    btnAttendees.setAttribute('aria-selected', String(isAct));
  }
  if (btnConfig) {
    const isAct = currentNobarSubTab === 'config' && !isCurrentNobarArchiveView;
    btnConfig.classList.toggle('active', isAct);
    btnConfig.setAttribute('aria-selected', String(isAct));
    btnConfig.style.display = isCurrentNobarArchiveView ? 'none' : 'inline-flex';
  }
}

let nobarRevenueHidden = true;

function getNobarPrivacyBtnHtml(isHidden) {
  return isHidden
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg><span>Tampilkan</span>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg><span>Buramkan</span>';
}

function toggleNobarRevenuePrivacy() {
  nobarRevenueHidden = !nobarRevenueHidden;
  const banner = document.getElementById('nobarRevenueBanner');
  const btn = document.getElementById('nobarRevenuePrivacyBtn');
  if (banner) banner.classList.toggle('is-revenue-hidden', nobarRevenueHidden);
  if (btn) {
    btn.setAttribute('aria-pressed', String(!nobarRevenueHidden));
    btn.title = nobarRevenueHidden
      ? 'Klik untuk menampilkan nominal pendapatan'
      : 'Klik untuk memburamkan nominal pendapatan';
    btn.innerHTML = getNobarPrivacyBtnHtml(nobarRevenueHidden);
  }
}

async function loadAdminNobar(targetEventId) {
  try {
    const chosenId = isNobarAdmin ? '' : (targetEventId !== undefined ? targetEventId : selectedAdminNobarEventId);
    const qs = new URLSearchParams({ admin: 'true', t: String(Date.now()) });
    if (chosenId) qs.set('eventId', chosenId);
    const res = await adminFetch('/api/nobar?' + qs.toString());
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal memuat data Nobar');

    adminNobarData = data;
    const cfg = data.config || {};
    const viewedCfg = data.viewedConfig || cfg;
    const st = data.stats || {};
    const isArchiveView = Boolean(data.isViewingArchive) || data.viewingEventId === 'all';
    selectedAdminNobarEventId = data.viewingEventId || cfg.eventId || '';

    // Populate Event & Archive Dropdown
    const evSelect = document.getElementById('nobarEventSelect');
    if (evSelect && Array.isArray(data.eventsList)) {
      const opts = data.eventsList.map(ev => {
        const prefix = ev.isActive ? '🟢 [AKTIF] ' : '📦 [ARSIP] ';
        const countTxt = ` (${ev.activeSeats || 0} kursi / ${ev.orderCount || 0} order)`;
        return `<option value="${escapeHtml(ev.eventId)}">${prefix}${escapeHtml(ev.eventTitle || ev.movieTitle || ev.eventId)}${countTxt}</option>`;
      });
      opts.push('<option value="all">📊 Semua Event Nobar (Gabungan)</option>');
      evSelect.innerHTML = opts.join('');
      evSelect.value = selectedAdminNobarEventId;
    }

    const archiveNotice = document.getElementById('nobarArchiveModeNotice');
    const archiveNoticeText = document.getElementById('nobarArchiveModeText');
    const btnActivateArchive = document.getElementById('btnActivateArchivedNobar');
    const btnDeleteArchive = document.getElementById('btnDeleteArchivedNobar');
    isCurrentNobarArchiveView = isArchiveView;
    if (archiveNotice) {
      if (isArchiveView) {
        archiveNotice.style.display = 'flex';
        const isSingleArchive = Boolean(data.isViewingArchive) && data.viewingEventId !== 'all';
        if (btnActivateArchive) btnActivateArchive.style.display = isSingleArchive ? 'inline-flex' : 'none';
        if (btnDeleteArchive) btnDeleteArchive.style.display = isSingleArchive ? 'inline-flex' : 'none';
        if (archiveNoticeText) {
          archiveNoticeText.innerHTML = data.viewingEventId === 'all'
            ? '📊 Sedang melihat <strong>Gabungan Seluruh Event Nobar</strong> (Event Aktif + Semua Arsip). Pengaturan event disembunyikan sementara.'
            : `📦 Sedang melihat <strong>Arsip Event Lama: ${escapeHtml(viewedCfg.eventTitle || viewedCfg.movieTitle)}</strong> (${escapeHtml(viewedCfg.eventDate || '-')}). Anda bisa mengaktifkannya kembali kapan saja (event aktif saat ini akan otomatis diarsipkan).`;
        }
      } else {
        archiveNotice.style.display = 'none';
        if (btnActivateArchive) btnActivateArchive.style.display = 'none';
        if (btnDeleteArchive) btnDeleteArchive.style.display = 'none';
      }
    }
    const btnManualWa = document.getElementById('btnOpenManualWaModal');
    if (btnManualWa) {
      btnManualWa.style.display = isArchiveView ? 'none' : 'inline-flex';
    }
    switchNobarSubTab(isArchiveView ? 'attendees' : currentNobarSubTab);

    const storefrontEl = document.getElementById('nobarShowInStorefront');
    const storefrontLbl = document.getElementById('nobarStorefrontStatusLabel');
    const isShownInStorefront = cfg.showInStorefront !== false;
    if (storefrontEl) {
      storefrontEl.checked = isShownInStorefront;
      storefrontEl.onchange = () => {
        if (storefrontLbl) storefrontLbl.textContent = storefrontEl.checked ? 'Halaman Utama: TAMPIL' : 'Halaman Utama: DISEMBUNYIKAN';
      };
    }
    if (storefrontLbl) storefrontLbl.textContent = isShownInStorefront ? 'Halaman Utama: TAMPIL' : 'Halaman Utama: DISEMBUNYIKAN';

    const isOpenEl = document.getElementById('nobarIsOpen');
    const openLbl = document.getElementById('nobarOpenStatusLabel');
    if (isOpenEl) {
      isOpenEl.checked = Boolean(cfg.isOpen);
      isOpenEl.onchange = () => {
        if (openLbl) openLbl.textContent = isOpenEl.checked ? 'Penjualan Tiket: DIBUKA' : 'Penjualan Tiket: DITUTUP';
      };
    }
    if (openLbl) openLbl.textContent = cfg.isOpen ? 'Penjualan Tiket: DIBUKA' : 'Penjualan Tiket: DITUTUP';

    document.getElementById('nobarEventTitleInput').value = cfg.eventTitle || '';
    document.getElementById('nobarMovieTitleInput').value = cfg.movieTitle || '';
    document.getElementById('nobarDateInput').value = cfg.eventDate || '';
    document.getElementById('nobarTimeInput').value = cfg.eventTime || '';
    document.getElementById('nobarLocationInput').value = cfg.cinemaLocation || '';
    const mapsUrlEl = document.getElementById('nobarMapsUrlInput');
    if (mapsUrlEl) mapsUrlEl.value = cfg.cinemaMapsUrl || 'https://maps.app.goo.gl/7yF59NSdjGyyNP6X9';
    const waInputEl = document.getElementById('nobarWhatsappInput');
    if (waInputEl) waInputEl.value = cfg.whatsappNumber || '6285777149410';
    document.getElementById('nobarPriceVipInput').value = cfg.priceVip || 250000;
    document.getElementById('nobarPriceRegInput').value = cfg.priceRegular || 75000;
    document.getElementById('nobarPriceMerchInput').value = cfg.priceRegularMerch || 135000;
    document.getElementById('nobarVipQuotaInput').value = cfg.vipQuota || 2;
    document.getElementById('nobarRegQuotaInput').value = cfg.regularQuota || 40;
    document.getElementById('nobarMaxRegInput').value = cfg.maxRegularPerOrder || 5;
    const timeoutEl = document.getElementById('nobarPaymentTimeoutInput');
    if (timeoutEl) timeoutEl.value = cfg.paymentTimeoutMinutes || 45;
    const polPriceEl = document.getElementById('nobarPricePolaroidInput');
    if (polPriceEl) polPriceEl.value = cfg.pricePolaroid || 60000;
    const polMaxEl = document.getElementById('nobarMaxPolaroidInput');
    if (polMaxEl) polMaxEl.value = cfg.maxPolaroidPerOrder || 10;
    const polEnabledEl = document.getElementById('nobarPolaroidEnabledInput');
    if (polEnabledEl) polEnabledEl.checked = cfg.polaroidEnabled !== false;
    const pubCapEl = document.getElementById('nobarPublicCapInput');
    if (pubCapEl) pubCapEl.value = Math.max(0, parseInt(cfg.publicMaxDisplayRemain, 10) || 0);
    document.getElementById('nobarMerchDescInput').value = cfg.merchBundleDesc || '';
    document.getElementById('nobarVipPerkInput').value = cfg.vipPerk || '';
    const cfEl = document.getElementById('nobarCollabFreebieInput');
    if (cfEl) cfEl.value = cfg.collabFreebieLabel !== undefined ? cfg.collabFreebieLabel : '';
    const cpEl = document.getElementById('nobarCollabPosterInput');
    if (cpEl) cpEl.value = cfg.collabPosterLabel !== undefined ? cfg.collabPosterLabel : '';
    const svEl = document.getElementById('nobarSponsorVoucherInput');
    if (svEl) svEl.value = cfg.sponsorVoucherLabel !== undefined ? cfg.sponsorVoucherLabel : '';
    const fcEl = document.getElementById('nobarFooterCreditInput');
    if (fcEl) fcEl.value = cfg.footerCredit !== undefined ? cfg.footerCredit : '';
    document.getElementById('nobarNotesInput').value = cfg.eventNotes || '';
    pendingNobarBannerDataUrl = null;
    const bannerUrl = cfg.bannerImage || '/images/Profil/charlotta-seo.jpg';
    const bannerInputEl = document.getElementById('nobarBannerUrlInput');
    const bannerPrevEl = document.getElementById('nobarBannerPreviewImg');
    const bannerStatusEl = document.getElementById('nobarBannerUploadStatus');
    if (bannerInputEl) bannerInputEl.value = bannerUrl.startsWith('data:') ? '' : bannerUrl;
    if (bannerPrevEl) bannerPrevEl.src = sanitizeImageUrl(bannerUrl) || '/images/Profil/charlotta-seo.jpg';
    if (bannerStatusEl) {
      bannerStatusEl.style.color = 'var(--text-muted)';
      bannerStatusEl.innerHTML = 'Pilih foto poster dari komputer/HP Anda lalu klik tombol <strong>Simpan Pengaturan Nobar</strong>.';
    }

    const verifiedAttendees = (data.attendees || [])
      .filter(a => ['paid', 'shipped', 'completed'].includes(String(a.status || '').toLowerCase()));
    const verifiedRevenue = verifiedAttendees
      .reduce((sum, a) => sum + (Number(a.total) || 0), 0);
    const revenueQris = verifiedAttendees
      .filter(a => a.registrationSource !== 'whatsapp_manual')
      .reduce((acc, a) => ({ amount: acc.amount + (Number(a.total) || 0), orders: acc.orders + 1, seats: acc.seats + (parseInt(a.qty, 10) || 1) }), { amount: 0, orders: 0, seats: 0 });
    const revenueWa = verifiedAttendees
      .filter(a => a.registrationSource === 'whatsapp_manual')
      .reduce((acc, a) => ({ amount: acc.amount + (Number(a.total) || 0), orders: acc.orders + 1, seats: acc.seats + (parseInt(a.qty, 10) || 1) }), { amount: 0, orders: 0, seats: 0 });

    const statsEl = document.getElementById('nobarStatsGrid');
    if (statsEl) {
      const isAllMode = data.viewingEventId === 'all';
      const evCountLabel = isAllMode ? ` (${viewedCfg.totalEventsCount || (data.eventsList ? data.eventsList.length : 1)} Event)` : '';
      const displayVipQuota = st.vipQuota || viewedCfg.vipQuota || 2;
      const displayRegQuota = st.regularQuota || viewedCfg.regularQuota || 40;
      const vipVerifiedNum = Number(st.vipVerified) || 0;
      const regTakenNum = Number(st.regularTaken) || 0;
      const checkedInNum = Number(st.checkedInSeats) || 0;
      const verifiedSeatsNum = Number(st.verifiedSeats) || 0;
      const vipPct = Math.min(100, Math.round((vipVerifiedNum / Math.max(1, displayVipQuota)) * 100));
      const regPct = Math.min(100, Math.round((regTakenNum / Math.max(1, displayRegQuota)) * 100));
      const vipRemainingNum = Math.max(0, displayVipQuota - vipVerifiedNum);
      const regRemainingNum = Math.max(0, displayRegQuota - regTakenNum);
      const checkInPct = verifiedSeatsNum > 0 ? Math.min(100, Math.round((checkedInNum / verifiedSeatsNum) * 100)) : 0;
      const qrisPct = verifiedRevenue > 0
        ? (revenueQris.amount === 0 ? 0 : revenueWa.amount === 0 ? 100 : Math.min(99, Math.max(1, Math.round((revenueQris.amount / verifiedRevenue) * 100))))
        : 0;
      const waPct = verifiedRevenue > 0 ? (100 - qrisPct) : 0;
      const qrisSvg = '<svg class="nobar-revenue-icon" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><path d="M14 14h3v3h-3zM20 14v3h-1M14 20h7"></path></svg>';
      const waSvg = '<svg class="nobar-revenue-icon" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>';

      statsEl.innerHTML = `
        <div id="nobarRevenueBanner" class="stat-card nobar-kpi-card nobar-kpi-revenue-banner${nobarRevenueHidden ? ' is-revenue-hidden' : ''}" style="--kpi-accent:#4ade80; border-color:rgba(74,222,128,0.3);">
          <div class="nobar-revenue-hero">
            <div class="nobar-kpi-head">
              <div class="nobar-kpi-label">${isAllMode ? 'Total Omzet Nobar' + evCountLabel : 'Pendapatan Terverifikasi'}</div>
              <button type="button" id="nobarRevenuePrivacyBtn" class="nobar-revenue-privacy-btn" onclick="toggleNobarRevenuePrivacy()" aria-pressed="${String(!nobarRevenueHidden)}" title="${nobarRevenueHidden ? 'Klik untuk menampilkan nominal pendapatan' : 'Klik untuk memburamkan nominal pendapatan'}">${getNobarPrivacyBtnHtml(nobarRevenueHidden)}</button>
            </div>
            <div class="nobar-kpi-metric nobar-revenue-total" style="color:#4ade80;">
              <span class="nobar-revenue-sensitive">${formatPrice(verifiedRevenue)}</span>
            </div>
            <div class="nobar-kpi-meta">
              ${isAllMode
          ? '<span class="nobar-kpi-pill">REKAP GABUNGAN</span>'
          : isArchiveView
            ? '<span class="nobar-kpi-pill">ARSIP / REKAP</span>'
            : `<span class="nobar-kpi-pill ${isShownInStorefront ? 'is-on' : 'is-off'}">Web: ${isShownInStorefront ? 'TAMPIL' : 'SEMBUNYI'}</span><span class="nobar-kpi-pill ${cfg.isOpen ? 'is-on' : 'is-off'}">Tiket: ${cfg.isOpen ? 'DIBUKA' : 'DITUTUP'}</span>`}
              <span class="nobar-kpi-pill">${verifiedAttendees.length} transaksi • ${revenueQris.seats + revenueWa.seats} kursi lunas</span>
            </div>
          </div>
          <div class="nobar-revenue-split">
            <div class="nobar-revenue-channel is-qris">
              <div class="nobar-revenue-ch-top">
                <span class="nobar-revenue-label">${qrisSvg}<span>Via QRIS (Website)</span></span>
                <span class="nobar-revenue-pct">${qrisPct}%</span>
              </div>
              <div class="nobar-revenue-ch-main">
                <span class="nobar-revenue-val nobar-revenue-sensitive" style="color:#7dd3fc;">${formatPrice(revenueQris.amount)}</span>
                <span class="nobar-revenue-sub">${revenueQris.orders} transaksi • ${revenueQris.seats} kursi</span>
              </div>
            </div>
            <div class="nobar-revenue-channel is-wa">
              <div class="nobar-revenue-ch-top">
                <span class="nobar-revenue-label">${waSvg}<span>Via WhatsApp (Manual)</span></span>
                <span class="nobar-revenue-pct">${waPct}%</span>
              </div>
              <div class="nobar-revenue-ch-main">
                <span class="nobar-revenue-val nobar-revenue-sensitive" style="color:#86efac;">${formatPrice(revenueWa.amount)}</span>
                <span class="nobar-revenue-sub">${revenueWa.orders} transaksi • ${revenueWa.seats} kursi</span>
              </div>
            </div>
          </div>
        </div>
        <div class="stat-card nobar-kpi-card" style="--kpi-accent:var(--gold); border-color:rgba(234,179,8,0.35);">
          <div class="nobar-kpi-head">
            <div class="nobar-kpi-label">${isAllMode ? 'Total Tiket VIP' + evCountLabel : 'Tiket VIP'}</div>
          </div>
          <div class="nobar-kpi-metric" style="color:var(--gold);">
            <span>${vipVerifiedNum}</span>
            <span class="nobar-kpi-denom">/ ${displayVipQuota}</span>
          </div>
          <div class="nobar-kpi-foot">
            <div class="nobar-kpi-bar"><div class="nobar-kpi-bar-fill" style="width:${vipPct}%;"></div></div>
            <div class="nobar-kpi-meta">${vipRemainingNum > 0 ? `Terisi ${vipPct}% • Sisa ${vipRemainingNum} kursi` : `Terisi ${vipPct}% • Kuota VIP penuh`}</div>
          </div>
        </div>
        <div class="stat-card nobar-kpi-card" style="--kpi-accent:var(--aqua);">
          <div class="nobar-kpi-head">
            <div class="nobar-kpi-label">${isAllMode ? 'Total Tiket Reguler' + evCountLabel : 'Tiket Reguler'}</div>
          </div>
          <div class="nobar-kpi-metric" style="color:var(--aqua);">
            <span>${regTakenNum}</span>
            <span class="nobar-kpi-denom">/ ${displayRegQuota}</span>
          </div>
          <div class="nobar-kpi-foot">
            <div class="nobar-kpi-bar"><div class="nobar-kpi-bar-fill" style="width:${regPct}%;"></div></div>
            <div class="nobar-kpi-meta">${isAllMode ? `Terverifikasi: ${st.regularVerified || 0} • Sisa ${regRemainingNum} kursi` : `Terverifikasi: ${st.regularVerified || 0} • ${regRemainingNum > 0 ? `Sisa ${regRemainingNum} kursi` : 'Kuota penuh'}`}</div>
          </div>
        </div>
        <div class="stat-card nobar-kpi-card nobar-kpi-wide-phone" style="--kpi-accent:#38bdf8;">
          <div class="nobar-kpi-head">
            <div class="nobar-kpi-label">${isAllMode ? 'Total Kategori Semua Event' : 'Rincian Kategori Aktif'}</div>
          </div>
          <div class="nobar-tier-breakdown" style="margin:0;">
            <div class="nobar-tier-chip">
              <div class="nobar-tier-chip-label" style="color:var(--gold);">VIP</div>
              <div class="nobar-tier-chip-val" style="color:var(--gold);">${st.tierBreakdown?.vip?.total || 0}</div>
            </div>
            <div class="nobar-tier-chip">
              <div class="nobar-tier-chip-label">Reguler</div>
              <div class="nobar-tier-chip-val">${st.tierBreakdown?.regular?.total || 0}</div>
            </div>
            <div class="nobar-tier-chip">
              <div class="nobar-tier-chip-label" style="color:var(--aqua);">Reguler+</div>
              <div class="nobar-tier-chip-val" style="color:var(--aqua);">${st.tierBreakdown?.regular_merch?.total || 0}</div>
            </div>
          </div>
          <div class="nobar-kpi-foot">
            <div class="nobar-kpi-meta"><span style="white-space:nowrap;">Total Kursi: <strong>${(st.vipTaken || 0) + (st.regularTaken || 0)}</strong></span> • <span style="white-space:nowrap;">Photocard: <strong style="color:var(--gold);">${((st.tierBreakdown?.vip?.total || 0) + (st.tierBreakdown?.regular_merch?.total || 0)) * 2} pcs</strong></span> • <span style="white-space:nowrap;">Polaroid: <strong style="color:var(--aqua);">${st.polaroidTotalOrdered || 0} foto</strong></span></div>
          </div>
        </div>
        <div class="stat-card nobar-kpi-card nobar-kpi-wide-phone" style="--kpi-accent:#4ade80;">
          <div class="nobar-kpi-head">
            <div class="nobar-kpi-label">Kehadiran &amp; Check-in QR</div>
          </div>
          <div class="nobar-kpi-metric" style="color:#4ade80;">
            <span>${checkedInNum}</span>
            <span class="nobar-kpi-denom">/ ${verifiedSeatsNum} kursi</span>
          </div>
          <div class="nobar-kpi-foot">
            <div class="nobar-kpi-bar"><div class="nobar-kpi-bar-fill" style="width:${checkInPct}%;"></div></div>
            <div class="nobar-kpi-meta">${st.checkedInOrders || 0} dari ${st.verifiedOrders || 0} transaksi check-in</div>
          </div>
        </div>
      `;
    }

    renderAdminNobarTable();
  } catch (err) {
    showToast('Gagal memuat data Nobar: ' + err.message);
  }
}

async function saveAdminNobarConfig() {
  const btn = document.getElementById('saveNobarConfigBtn');
  const origText = btn ? btn.textContent : 'Simpan Pengaturan Nobar';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
  }

  try {
    const payload = {
      isOpen: document.getElementById('nobarIsOpen').checked,
      showInStorefront: document.getElementById('nobarShowInStorefront')?.checked !== false,
      eventTitle: document.getElementById('nobarEventTitleInput').value.trim(),
      movieTitle: document.getElementById('nobarMovieTitleInput').value.trim(),
      eventDate: document.getElementById('nobarDateInput').value.trim(),
      eventTime: document.getElementById('nobarTimeInput').value.trim(),
      cinemaLocation: document.getElementById('nobarLocationInput').value.trim(),
      cinemaMapsUrl: document.getElementById('nobarMapsUrlInput')?.value.trim() || 'https://maps.app.goo.gl/7yF59NSdjGyyNP6X9',
      whatsappNumber: document.getElementById('nobarWhatsappInput')?.value.trim() || '6285777149410',
      priceVip: parseInt(document.getElementById('nobarPriceVipInput').value, 10) || 250000,
      priceRegular: parseInt(document.getElementById('nobarPriceRegInput').value, 10) || 75000,
      priceRegularMerch: parseInt(document.getElementById('nobarPriceMerchInput').value, 10) || 135000,
      vipQuota: parseInt(document.getElementById('nobarVipQuotaInput').value, 10) || 2,
      regularQuota: parseInt(document.getElementById('nobarRegQuotaInput').value, 10) || 40,
      maxRegularPerOrder: parseInt(document.getElementById('nobarMaxRegInput').value, 10) || 5,
      paymentTimeoutMinutes: parseInt(document.getElementById('nobarPaymentTimeoutInput')?.value, 10) || 45,
      polaroidEnabled: document.getElementById('nobarPolaroidEnabledInput')?.checked !== false,
      pricePolaroid: parseInt(document.getElementById('nobarPricePolaroidInput')?.value, 10) || 60000,
      maxPolaroidPerOrder: parseInt(document.getElementById('nobarMaxPolaroidInput')?.value, 10) || 10,
      publicMaxDisplayRemain: Math.max(0, parseInt(document.getElementById('nobarPublicCapInput')?.value, 10) || 0),
      merchBundleDesc: document.getElementById('nobarMerchDescInput').value.trim(),
      vipPerk: document.getElementById('nobarVipPerkInput').value.trim(),
      collabFreebieLabel: (document.getElementById('nobarCollabFreebieInput')?.value || '').trim(),
      collabPosterLabel: (document.getElementById('nobarCollabPosterInput')?.value || '').trim(),
      sponsorVoucherLabel: (document.getElementById('nobarSponsorVoucherInput')?.value || '').trim(),
      footerCredit: (document.getElementById('nobarFooterCreditInput')?.value || '').trim(),
      eventNotes: document.getElementById('nobarNotesInput').value.trim(),
      bannerImage: pendingNobarBannerDataUrl || document.getElementById('nobarBannerUrlInput').value.trim() || '/images/Profil/charlotta-seo.jpg'
    };

    const res = await adminFetch('/api/nobar', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal menyimpan pengaturan Nobar');

    showToast('Pengaturan Event Nobar Bioskop berhasil disimpan!');
    await loadAdminNobar();
  } catch (err) {
    showToast('Error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

let nobarQuickFilter = 'all';
let nobarSourceFilter = 'all';

function setNobarQuickFilter(nextFilter) {
  nobarQuickFilter = nextFilter || 'all';
  document.querySelectorAll('#nobarFilterBar .nobar-filter-chip').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.qfilter === nobarQuickFilter);
  });
  renderAdminNobarTable();
}

function setNobarSourceFilter(nextSource) {
  nobarSourceFilter = nextSource || 'all';
  document.querySelectorAll('#nobarFilterBar .nobar-source-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.sfilter === nobarSourceFilter);
  });
  renderAdminNobarTable();
}

function resetAdminNobarFilters() {
  nobarQuickFilter = 'all';
  nobarSourceFilter = 'all';
  const tierEl = document.getElementById('nobarTierFilter');
  if (tierEl) tierEl.value = 'all';
  const searchEl = document.getElementById('nobarParticipantSearch');
  if (searchEl) searchEl.value = '';
  document.querySelectorAll('#nobarFilterBar .nobar-filter-chip').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.qfilter === 'all');
  });
  document.querySelectorAll('#nobarFilterBar .nobar-source-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.sfilter === 'all');
  });
  renderAdminNobarTable();
}

function matchesNobarQuickFilter(a, qFilter) {
  const st = String(a.status || '').toLowerCase();
  const isCancelled = st === 'cancelled';
  const isVerified = ['paid', 'shipped', 'completed'].includes(st);
  const isCheckedIn = Boolean(a.checkedIn) || st === 'completed';
  const polCount = Math.max(0, parseInt(a.polaroidQty, 10) || 0);
  const hasOts = Array.isArray(a.polaroidOtsLogs) && a.polaroidOtsLogs.length > 0;
  if (qFilter === 'cheki') return !isCancelled && (polCount > 0 || a.tier === 'vip');
  if (qFilter === 'cheki_ots') return !isCancelled && hasOts;
  if (qFilter === 'checked_in') return !isCancelled && isCheckedIn;
  if (qFilter === 'not_checked_in') return isVerified && !isCheckedIn;
  if (qFilter === 'merch_unclaimed') return isVerified && Boolean(a.includesMerch) && !a.merchClaimed;
  return true;
}

function getFilteredAdminNobarAttendees() {
  const tierFilter = document.getElementById('nobarTierFilter')?.value || 'all';
  const searchInput = document.getElementById('nobarParticipantSearch');
  const searchQuery = (searchInput ? searchInput.value : '').trim().toLowerCase();

  let baseList = [...(adminNobarData.attendees || [])].reverse();
  if (tierFilter !== 'all') {
    baseList = baseList.filter(a => a.tier === tierFilter);
  }
  if (nobarSourceFilter === 'qris') {
    baseList = baseList.filter(a => a.registrationSource !== 'whatsapp_manual');
  } else if (nobarSourceFilter === 'wa') {
    baseList = baseList.filter(a => a.registrationSource === 'whatsapp_manual');
  }
  if (searchQuery) {
    baseList = baseList.filter(a => {
      const matchParticipant = (a.participants || []).some(p => String(p || '').toLowerCase().includes(searchQuery));
      const matchCustomer = String(a.customerName || '').toLowerCase().includes(searchQuery);
      const matchEmail = String(a.email || '').toLowerCase().includes(searchQuery);
      const matchPhone = String(a.phone || '').toLowerCase().includes(searchQuery);
      const matchOrderId = String(a.orderId || '').toLowerCase().includes(searchQuery);
      return matchParticipant || matchCustomer || matchEmail || matchPhone || matchOrderId;
    });
  }

  const counts = {
    all: baseList.length,
    cheki: baseList.filter(a => matchesNobarQuickFilter(a, 'cheki')).length,
    cheki_ots: baseList.filter(a => matchesNobarQuickFilter(a, 'cheki_ots')).length,
    checked_in: baseList.filter(a => matchesNobarQuickFilter(a, 'checked_in')).length,
    not_checked_in: baseList.filter(a => matchesNobarQuickFilter(a, 'not_checked_in')).length,
    merch_unclaimed: baseList.filter(a => matchesNobarQuickFilter(a, 'merch_unclaimed')).length
  };

  const filtered = nobarQuickFilter === 'all'
    ? baseList
    : baseList.filter(a => matchesNobarQuickFilter(a, nobarQuickFilter));

  return {
    list: filtered,
    counts,
    tierFilter,
    searchQuery,
    rawSearch: searchInput ? searchInput.value.trim() : '',
    hasAnyFilter: tierFilter !== 'all' || nobarQuickFilter !== 'all' || nobarSourceFilter !== 'all' || Boolean(searchQuery)
  };
}

function renderAdminNobarTable() {
  const tbody = document.getElementById('nobarAttendeesTableBody');
  if (!tbody) return;
  const { list, counts, searchQuery, rawSearch, hasAnyFilter } = getFilteredAdminNobarAttendees();
  const clearBtn = document.getElementById('clearNobarSearchBtn');
  if (clearBtn) {
    clearBtn.style.display = searchQuery ? 'block' : 'none';
  }

  Object.entries(counts).forEach(([key, val]) => {
    const el = document.getElementById('nbfCount-' + key);
    if (el) el.textContent = String(val);
  });

  const countLbl = document.getElementById('nobarAttendeeCountLabel');
  const activeList = list.filter(a => String(a.status || '').toLowerCase() !== 'cancelled');
  const totalSeats = activeList.reduce((s, a) => s + (parseInt(a.qty, 10) || 1), 0);
  const totalPolaroid = activeList.reduce((s, a) => s + Math.max(0, parseInt(a.polaroidQty, 10) || 0), 0);
  const vipChekiSeats = activeList.filter(a => a.tier === 'vip').reduce((s, a) => s + (parseInt(a.qty, 10) || 1), 0);

  if (countLbl) {
    let summaryText = `${list.length} transaksi tiket (${totalSeats} kursi aktif)`;
    if (nobarQuickFilter === 'cheki') {
      const totalChekiAll = totalPolaroid + vipChekiSeats;
      summaryText = `${list.length} transaksi • Total ${totalChekiAll} Cheki (${totalPolaroid} beli Polaroid + ${vipChekiSeats} VIP)`;
    } else if (nobarQuickFilter === 'cheki_ots') {
      summaryText = `${list.length} transaksi Polaroid OTS • Total ${totalPolaroid} foto`;
    } else if (searchQuery) {
      summaryText = `Hasil "${escapeHtml(rawSearch)}": ${list.length} transaksi (${totalSeats} kursi aktif)`;
    }
    countLbl.innerHTML = hasAnyFilter
      ? `${summaryText}<button type="button" class="nobar-filter-reset-link" onclick="resetAdminNobarFilters()">Reset filter</button>`
      : summaryText;
  }

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:2rem;">${searchQuery ? `Tidak ditemukan peserta atau pesanan tiket dengan kata kunci "<strong>${escapeHtml(rawSearch)}</strong>".` : 'Tidak ada peserta nobar yang cocok dengan filter ini.'}</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(a => {
    const safeOid = escapeHtml(a.orderId);
    const tierBadge = a.tier === 'vip'
      ? '<span style="background:rgba(234,179,8,0.2);color:#fde047;border:1px solid rgba(234,179,8,0.45);padding:3px 9px;border-radius:50px;font-size:0.73rem;font-weight:800;">1. Tiket VIP</span>'
      : a.tier === 'regular_merch'
        ? '<span style="background:rgba(41,182,246,0.2);color:var(--aqua);border:1px solid rgba(41,182,246,0.45);padding:3px 9px;border-radius:50px;font-size:0.73rem;font-weight:800;">3. Tiket Reguler+</span>'
        : '<span style="background:rgba(148,163,184,0.18);color:var(--white);border:1px solid rgba(148,163,184,0.35);padding:3px 9px;border-radius:50px;font-size:0.73rem;font-weight:700;">2. Tiket Reguler</span>';

    const participantsHtml = (a.participants || []).map((p, idx) => {
      const isMatch = searchQuery && String(p || '').toLowerCase().includes(searchQuery);
      return `<div style="white-space:nowrap;">${isMatch ? `<span style="background:rgba(234,179,8,0.22);color:#fde047;padding:1px 6px;border-radius:4px;display:inline-block;"><strong>#${idx + 1}:</strong> ${escapeHtml(p)}</span>` : `<strong>#${idx + 1}:</strong> ${escapeHtml(p)}`}</div>`;
    }).join('');

    const isManualWa = a.registrationSource === 'whatsapp_manual';
    const isVerifiedStatus = ['paid', 'shipped', 'completed'].includes(String(a.status || '').toLowerCase());
    const isCancelledStatus = String(a.status || '').toLowerCase() === 'cancelled';
    const isManualDummyEmail = String(a.email || '').toLowerCase().endsWith('@nobar.manual');
    const polCount = Math.max(0, parseInt(a.polaroidQty, 10) || 0);
    const hasOtsPolLog = Array.isArray(a.polaroidOtsLogs) && a.polaroidOtsLogs.length > 0;
    const seatQty = Math.max(1, parseInt(a.qty, 10) || 1);
    const merchShortText = seatQty > 1 ? `+ ${seatQty * 2} Photocard Eksklusif (${seatQty}×2)` : '+ 2 Photocard Eksklusif';
    const waPhone62 = normalizeAdminWaNumber(a.phone);
    const waHintText = waPhone62 ? buildAdminAttendeeStatusWaInfo(a).hint : '';
    const phoneHtml = waPhone62
      ? `<button type="button" class="nobar-phone-wa-btn" data-oid="${safeOid}" onclick="openAdminAttendeeWhatsapp(this.dataset.oid)" title="Klik untuk chat WhatsApp (${escapeHtml(waHintText)})"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.59 5.96L0 24l6.29-1.65a11.86 11.86 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.18-3.47-8.42ZM12.07 21.8h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.87 9.87 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7.01c0 5.46-4.44 9.87-9.91 9.87Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.06 2.88 1.21 3.08.15.2 2.09 3.2 5.07 4.48.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z"/></svg><span>${escapeHtml(a.phone)}</span></button>`
      : `<div style="color:var(--text-muted);font-size:0.74rem;">-</div>`;

    return `
      <tr>
        <td style="font-family:monospace;color:var(--aqua);font-size:0.8rem;white-space:nowrap;">
          ${safeOid}
          ${isManualWa ? `<div style="font-family:var(--font-body);margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;align-items:center;"><span style="background:rgba(34,197,94,0.18);color:#4ade80;border:1px solid rgba(74,222,128,0.4);padding:2px 7px;border-radius:50px;font-size:0.67rem;font-weight:800;">💬 Via WA</span>${a.hasPaymentProof ? '<span style="background:rgba(41,182,246,0.16);color:#7dd3fc;border:1px solid rgba(56,189,248,0.4);padding:2px 7px;border-radius:50px;font-size:0.66rem;font-weight:700;">📸 Bukti ✓</span>' : ''}</div>` : ''}
          ${adminNobarData.viewingEventId === 'all' && a.eventTitle ? `<div style="font-family:var(--font-body);font-size:0.7rem;color:#c084fc;margin-top:3px;font-weight:700;">🎬 ${escapeHtml(a.eventTitle)}</div>` : ''}
        </td>
        <td style="white-space:nowrap;">
          ${tierBadge}
          ${a.includesMerch ? `<div style="font-size:0.72rem;color:var(--gold);margin-top:4px;white-space:nowrap;">${merchShortText}</div>` : ''}
          ${a.tier === 'vip' ? `<div style="font-size:0.72rem;color:#fde047;margin-top:3px;font-weight:700;white-space:nowrap;">+ 1x Cheki (Termasuk VIP)</div>` : ''}
          ${polCount > 0 ? `<div style="font-size:0.72rem;color:#7dd3fc;margin-top:3px;font-weight:700;white-space:nowrap;">📸 +${polCount} Foto Polaroid${hasOtsPolLog ? ' <span style="color:#4ade80;font-size:0.66rem;">(OTS)</span>' : ''}</div>` : ''}
        </td>
        <td style="font-size:0.82rem;color:var(--white);line-height:1.45;">${participantsHtml}</td>
        <td style="font-weight:800;color:var(--aqua);white-space:nowrap;">${a.qty} Kursi</td>
        <td style="font-size:0.8rem;line-height:1.45;white-space:nowrap;">
          <div style="color:var(--white);font-weight:700;">${escapeHtml(a.customerName)}</div>
          <div style="color:${isManualDummyEmail ? '#86efac' : 'var(--text-muted)'};font-size:0.74rem;">${isManualDummyEmail ? 'Daftar Manual WA (Tanpa Akun)' : escapeHtml(a.email)}</div>
          ${phoneHtml}
        </td>
        <td class="td-price">${formatPrice(a.total)}</td>
        <td>
          ${statusBadge(a.status, true)}
          ${a.status === 'pending' && !a.hasPaymentProof && a.paymentExpiresAt
        ? `<div style="margin-top:4px;font-size:0.7rem;color:#fde047;">⏱️ Batas bayar s/d ${new Date(a.paymentExpiresAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB</div>`
        : ''}
          ${a.checkedIn && a.checkedInAt
        ? `<div style="margin-top:4px;font-size:0.7rem;color:#4ade80;">✓ Check-in ${new Date(a.checkedInAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB</div>`
        : ''}
          ${a.includesMerch && (a.status === 'paid' || a.status === 'completed')
        ? `<div style="margin-top:4px;font-size:0.69rem;white-space:nowrap;color:${a.merchClaimed ? '#4ade80' : '#fbbf24'};">${a.merchClaimed ? 'Merch Diambil ✓' : 'Merch Belum Diambil'}</div>`
        : ''}
        </td>
        <td>
          <div class="action-btns">
            ${isVerifiedStatus
        ? `<button type="button" class="btn-qr" data-oid="${safeOid}" onclick="openAdminNobarQrModal(this.dataset.oid)">🎫 QR E-Tiket</button>`
        : `<span class="btn-qr btn-qr-spacer" aria-hidden="true">🎫 QR E-Tiket</span>`}
            ${!isCancelledStatus
        ? `<button type="button" class="btn-polaroid" data-oid="${safeOid}" onclick="openNobarPolaroidModal(this.dataset.oid)" title="Tambah atau koreksi Foto Polaroid (OTS)">📸 ${polCount > 0 ? `Polaroid (${polCount})` : '+ Polaroid'}</button>`
        : `<span class="btn-polaroid btn-qr-spacer" aria-hidden="true">📸 + Polaroid</span>`}
            <button class="btn-edit" data-oid="${safeOid}" onclick="viewOrder(this.dataset.oid)">Detail &amp; Verifikasi</button>
            <button class="btn-del" data-oid="${safeOid}" onclick="deleteOrder(this.dataset.oid)" title="Hapus pesanan tiket ini">🗑 Hapus</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function formatPolaroidOtsMethodLabel(method) {
  const m = String(method || '').toLowerCase();
  if (m === 'cash') return 'Cash';
  if (m === 'qris') return 'QRIS';
  return 'Koreksi';
}

function exportNobarAttendeesCSV() {
  const { list: filteredList, hasAnyFilter } = getFilteredAdminNobarAttendees();
  const list = filteredList.filter(a => String(a.status || '').toLowerCase() !== 'cancelled');
  if (list.length === 0) {
    showToast('Tidak ada data peserta nobar aktif pada filter saat ini');
    return;
  }

  const headers = [
    'No', 'Event Nobar', 'Order ID', 'Jalur Pendaftaran', 'Kategori Tiket',
    'Nama Peserta', 'Urutan Kursi', 'Termasuk Merch', 'Status Merch',
    'Hak Cheki / Polaroid', 'Tambahan Polaroid (Qty)', 'Riwayat Polaroid OTS',
    'Status Pembayaran', 'Status Check-in', 'Waktu Check-in', 'Panitia Scanner',
    'Email Akun', 'No HP', 'Total Pesanan (Rp)', 'Tanggal Pesan'
  ];
  const rows = [headers.join(',')];
  let counter = 1;

  for (const a of list) {
    const parts = Array.isArray(a.participants) && a.participants.length ? a.participants : [a.customerName];
    const polCount = Math.max(0, parseInt(a.polaroidQty, 10) || 0);
    const isVip = a.tier === 'vip';
    const chekiSummary = isVip && polCount > 0
      ? `1x Cheki VIP + ${polCount} Polaroid`
      : isVip
        ? '1x Cheki VIP'
        : polCount > 0
          ? `${polCount} Foto Polaroid`
          : '-';
    const otsSummary = Array.isArray(a.polaroidOtsLogs) && a.polaroidOtsLogs.length
      ? a.polaroidOtsLogs.map(log => {
          const sign = (Number(log.deltaQty) || 0) > 0 ? `+${log.deltaQty}` : `${log.deltaQty}`;
          return `${sign} ${formatPolaroidOtsMethodLabel(log.paymentMethod)}`;
        }).join('; ')
      : '-';
    const merchCsv = a.includesMerch ? 'Ya (2 Photocard Eksklusif)' : 'Tidak';
    const merchStatusCsv = a.includesMerch ? (a.merchClaimed ? 'Sudah Diambil' : 'Belum Diambil') : '-';
    const isCheckedIn = Boolean(a.checkedIn) || String(a.status || '').toLowerCase() === 'completed';
    const checkInStatusCsv = isCheckedIn ? 'Sudah Check-in' : 'Belum Check-in';
    const checkInAtCsv = a.checkedInAt ? new Date(a.checkedInAt).toLocaleString('id-ID') : '-';
    const checkInByCsv = a.checkedInBy || '-';

    parts.forEach((pName, idx) => {
      const cols = [
        counter++,
        a.eventTitle || (adminNobarData.viewedConfig && adminNobarData.viewedConfig.eventTitle) || 'Event Nobar',
        a.orderId,
        a.registrationSource === 'whatsapp_manual' ? 'Via WA (Manual)' : 'Website (QRIS)',
        a.tierLabel,
        pName,
        `${idx + 1} dari ${a.qty}`,
        merchCsv,
        merchStatusCsv,
        idx === 0 ? chekiSummary : '-',
        idx === 0 ? polCount : 0,
        idx === 0 ? otsSummary : '-',
        a.status,
        checkInStatusCsv,
        checkInAtCsv,
        checkInByCsv,
        String(a.email || '').endsWith('@nobar.manual') ? '-' : a.email,
        a.phone || '-',
        idx === 0 ? a.total : '',
        a.date ? new Date(a.date).toLocaleString('id-ID') : '-'
      ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`);
      rows.push(cols.join(','));
    });
  }

  const evSlug = String((adminNobarData.viewedConfig && adminNobarData.viewedConfig.eventTitle) || 'nobar-aika')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36) || 'nobar-aika';
  const filterSuffix = nobarQuickFilter !== 'all' ? `-${nobarQuickFilter.replace(/_/g, '-')}` : '';
  const sourceSuffix = nobarSourceFilter !== 'all' ? `-${nobarSourceFilter}` : '';
  const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `daftar-peserta-${evSlug}${filterSuffix}${sourceSuffix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast(hasAnyFilter ? `CSV terfilter diunduh (${list.length} transaksi)` : `Daftar peserta Nobar diunduh (${list.length} transaksi)`);
}

// ── MANUAL WHATSAPP REGISTRATION & OFFICIAL E-TICKET QR GENERATOR ──
let currentAdminEticketPayload = null;
let pendingManualWaProofDataUrl = null;

function compressAdminProofImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      reject(new Error('Format file harus JPG, PNG, atau WebP.'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Ukuran file terlalu besar (maksimal 12MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const maxDim = 1400;
        let w = img.width;
        let h = img.height;
        if (Math.max(w, h) > maxDim) {
          const ratio = maxDim / Math.max(w, h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve({ dataUrl, width: w, height: h });
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleManualWaProofChange(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  try {
    const { dataUrl } = await compressAdminProofImageFile(file);
    pendingManualWaProofDataUrl = dataUrl;
    const wrap = document.getElementById('manualWaProofPreviewWrap');
    const img = document.getElementById('manualWaProofPreviewImg');
    const meta = document.getElementById('manualWaProofMeta');
    const clearBtn = document.getElementById('btnClearManualWaProof');
    const pickBtn = document.getElementById('btnPickManualWaProof');
    if (img) img.src = dataUrl;
    if (meta) meta.textContent = `✓ Siap diunggah: ${file.name}`;
    if (wrap) wrap.style.display = 'block';
    if (clearBtn) clearBtn.style.display = 'inline-flex';
    if (pickBtn) pickBtn.textContent = '🔄 Ganti Screenshot Bukti Transfer';
  } catch (err) {
    showToast('❌ ' + err.message);
    event.target.value = '';
  }
}

function clearManualWaProof() {
  pendingManualWaProofDataUrl = null;
  const inp = document.getElementById('manualWaProofInput');
  const wrap = document.getElementById('manualWaProofPreviewWrap');
  const img = document.getElementById('manualWaProofPreviewImg');
  const clearBtn = document.getElementById('btnClearManualWaProof');
  const pickBtn = document.getElementById('btnPickManualWaProof');
  if (inp) inp.value = '';
  if (img) img.src = '';
  if (wrap) wrap.style.display = 'none';
  if (clearBtn) clearBtn.style.display = 'none';
  if (pickBtn) pickBtn.textContent = '📤 Pilih Screenshot Bukti Transfer WA (JPG/PNG/WebP)';
}

async function uploadAdminNobarProofForOrder(orderId, event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file || !orderId) return;
  try {
    showToast('Mengunggah bukti pembayaran...');
    const { dataUrl } = await compressAdminProofImageFile(file);
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_attach_payment_proof',
        orderId,
        paymentProof: dataUrl
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal mengunggah bukti pembayaran');
    showToast('✅ ' + (data.message || 'Bukti pembayaran berhasil disimpan!'));
    await Promise.all([loadAdminNobar(), viewOrder(orderId)]);
  } catch (err) {
    showToast('❌ ' + err.message);
  }
}

function normalizeAdminWaNumber(raw) {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('62628')) digits = digits.slice(2);
  if (digits.startsWith('6208')) digits = '62' + digits.slice(3);
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

function buildAdminAttendeeStatusWaInfo(a) {
  const cfg = (adminNobarData && (adminNobarData.viewedConfig || adminNobarData.config)) || {};
  const eventTitle = a.eventTitle || cfg.eventTitle || 'Nobar Bioskop Aika Sesilia';
  const cinemaLoc = cfg.cinemaLocation || 'lokasi bioskop';
  const buyerName = a.customerName || (Array.isArray(a.participants) && a.participants[0]) || 'Kak';
  const st = String(a.status || '').toLowerCase();
  const isVerified = ['paid', 'shipped', 'completed'].includes(st);
  const isPending = ['pending', 'payment_pending', 'pending_payment'].includes(st);
  const isCheckedIn = Boolean(a.checkedIn) || st === 'completed';
  const isNotCheckedIn = isVerified && !isCheckedIn;
  const seatQty = Math.max(1, parseInt(a.qty, 10) || 1);
  const merchQty = seatQty * 2;
  const isMerchUnclaimed = isVerified && Boolean(a.includesMerch) && !a.merchClaimed;
  const polCount = Math.max(0, parseInt(a.polaroidQty, 10) || 0);
  const isVip = a.tier === 'vip';
  const hasCheki = isVerified && (polCount > 0 || isVip);
  const chekiDesc = isVip && polCount > 0
    ? `1x Cheki VIP + ${polCount}x Foto Polaroid / Cheki`
    : isVip
      ? '1x Cheki VIP'
      : `${polCount}x Foto Polaroid / Cheki`;

  if (isPending) {
    return {
      hint: 'Ingatkan pembayaran',
      message: [
        `Halo Kak ${buyerName}, kami dari panitia ${eventTitle}.`,
        `Pesanan tiket Anda (#${a.orderId} - ${a.tierLabel}, ${seatQty} kursi) saat ini masih menunggu pembayaran / konfirmasi bukti transfer.`,
        `Jika sudah melakukan pembayaran atau butuh bantuan, silakan balas pesan ini ya Kak. Terima kasih!`
      ].join('\n\n')
    };
  }

  if ((nobarQuickFilter === 'cheki' || nobarQuickFilter === 'cheki_ots') && hasCheki) {
    const extraNotes = [];
    if (isMerchUnclaimed) extraNotes.push(`- Paket merch (${merchQty} Photocard Eksklusif) Anda juga tercatat belum diambil.`);
    if (isNotCheckedIn) extraNotes.push('- Tiket Anda juga tercatat belum check-in di meja registrasi.');
    return {
      hint: 'Pengingat sesi Cheki',
      message: [
        `Halo Kak ${buyerName}, kami dari panitia ${eventTitle} (${cinemaLoc}).`,
        `Untuk pesanan #${a.orderId} (${a.tierLabel}), Kakak memiliki hak *${chekiDesc}*. Apakah Kakak sudah mengikuti sesi foto Cheki? Jika belum, silakan segera merapat ke antrean sesi Cheki / hubungi meja panitia ya Kak.`,
        ...(extraNotes.length ? [extraNotes.join('\n')] : []),
        'Terima kasih!'
      ].join('\n\n')
    };
  }

  if (nobarQuickFilter === 'merch_unclaimed' && isMerchUnclaimed) {
    return {
      hint: 'Ingatkan ambil Merch',
      message: [
        `Halo Kak ${buyerName}, kami dari panitia ${eventTitle} (${cinemaLoc}).`,
        `Berdasarkan data kami, paket merch untuk pesanan #${a.orderId} (*${merchQty} Photocard Eksklusif Aika Sesilia*) tercatat *belum diambil*.`,
        `Silakan tunjukkan E-Tiket QR Anda ke meja panitia untuk pengambilan merch ya Kak.${hasCheki ? ` Jika belum sesi foto ${chekiDesc}, silakan sekalian konfirmasi ke panitia.` : ''}`,
        'Terima kasih!'
      ].join('\n\n')
    };
  }

  const issues = [];
  const hints = [];
  if (isNotCheckedIn) {
    hints.push('Belum hadir');
    issues.push('- Status kehadiran/check-in tiket masih tercatat *BELUM HADIR* (belum scan QR di meja registrasi).');
  }
  if (isMerchUnclaimed) {
    hints.push('Merch belum diambil');
    issues.push(`- Paket merch (*${merchQty} Photocard Eksklusif Aika Sesilia*) tercatat *BELUM DIAMBIL*.`);
  }
  if (hasCheki) {
    hints.push('Info Cheki');
    issues.push(`- Hak foto *${chekiDesc}*: silakan konfirmasi / merapat ke panitia jika belum melaksanakan sesi Cheki.`);
  }

  if (issues.length > 0) {
    return {
      hint: hints.join(' • '),
      message: [
        `Halo Kak ${buyerName}, kami dari panitia ${eventTitle} (${cinemaLoc}).`,
        `Menginformasikan status pesanan tiket Anda (#${a.orderId} - ${a.tierLabel}, ${seatQty} kursi):`,
        issues.join('\n'),
        `Silakan konfirmasi atau temui meja panitia di lokasi dengan menunjukkan E-Tiket QR Anda ya Kak. Terima kasih!`
      ].join('\n\n')
    };
  }

  return {
    hint: 'Chat WhatsApp peserta',
    message: `Halo Kak ${buyerName}, kami dari panitia ${eventTitle} menghubungi terkait pesanan tiket #${a.orderId} (${a.tierLabel}).`
  };
}

function openAdminAttendeeWhatsapp(orderId) {
  const cleanId = String(orderId || '').trim().toUpperCase();
  const attendee = (adminNobarData && Array.isArray(adminNobarData.attendees))
    ? adminNobarData.attendees.find(item => String(item.orderId || '').toUpperCase() === cleanId)
    : null;
  if (!attendee) {
    showToast('Data peserta tidak ditemukan.');
    return;
  }
  const wa62 = normalizeAdminWaNumber(attendee.phone);
  if (!wa62) {
    showToast('Nomor WhatsApp peserta tidak valid / belum diisi.');
    return;
  }
  const { message } = buildAdminAttendeeStatusWaInfo(attendee);
  window.open(`https://wa.me/${wa62}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
}

async function openNobarManualWaModal() {
  if (isCurrentNobarArchiveView) {
    showToast('Pendaftaran manual hanya tersedia di Event Nobar yang sedang aktif.');
    return;
  }
  if (!adminNobarData || !adminNobarData.config || !adminNobarData.stats) {
    await loadAdminNobar();
  }
  const cfg = (adminNobarData && adminNobarData.config) || {};
  const st = (adminNobarData && adminNobarData.stats) || {};
  const tierEl = document.getElementById('manualWaTier');
  if (tierEl) {
    const regLeft = Number(st.regularRemaining ?? 0);
    const vipLeft = Number(st.vipRemaining ?? 0);
    tierEl.innerHTML = `
      <option value="regular" ${regLeft <= 0 ? 'disabled' : ''}>Tiket Reguler — ${formatPrice(cfg.priceRegular || 60000)} ${regLeft <= 0 ? '(SOLD OUT)' : `(Sisa ${regLeft})`}</option>
      <option value="regular_merch" ${regLeft <= 0 ? 'disabled' : ''}>Tiket Reguler+ — ${formatPrice(cfg.priceRegularMerch || 100000)} ${regLeft <= 0 ? '(SOLD OUT)' : `(Sisa ${regLeft})`}</option>
      <option value="vip" ${vipLeft <= 0 ? 'disabled' : ''}>Tiket VIP — ${formatPrice(cfg.priceVip || 350000)} ${vipLeft <= 0 ? '(SOLD OUT)' : `(Sisa ${vipLeft})`}</option>
    `;
    if (regLeft > 0) {
      tierEl.value = 'regular';
    } else if (vipLeft > 0) {
      tierEl.value = 'vip';
    }
  }

  const polGroup = document.getElementById('manualWaPolaroidGroup');
  const polSelect = document.getElementById('manualWaPolaroidQty');
  const polEnabled = cfg.polaroidEnabled !== false;
  if (polGroup) polGroup.style.display = polEnabled ? 'block' : 'none';
  if (polSelect) {
    const maxPol = Math.max(1, parseInt(cfg.maxPolaroidPerOrder, 10) || 10);
    const polPrice = cfg.pricePolaroid || 60000;
    let opts = '<option value="0">0 Foto (Tidak tambah)</option>';
    for (let i = 1; i <= maxPol; i++) {
      opts += `<option value="${i}">${i} Foto (+${formatPrice(polPrice * i)})</option>`;
    }
    polSelect.innerHTML = opts;
    polSelect.value = '0';
  }

  const phoneEl = document.getElementById('manualWaPhone');
  const emailEl = document.getElementById('manualWaEmail');
  const notesEl = document.getElementById('manualWaNotes');
  const sendEmailEl = document.getElementById('manualWaSendEmail');
  if (phoneEl) phoneEl.value = '';
  if (emailEl) emailEl.value = '';
  if (notesEl) notesEl.value = 'Daftar manual via WhatsApp (Lunas QRIS)';
  if (sendEmailEl) sendEmailEl.checked = true;
  clearManualWaProof();

  handleManualWaTierChange();
  document.getElementById('nobarManualWaModal')?.classList.add('show');
}

function closeNobarManualWaModal() {
  document.getElementById('nobarManualWaModal')?.classList.remove('show');
}

function handleManualWaTierChange() {
  const tier = document.getElementById('manualWaTier')?.value || 'regular';
  const qtyEl = document.getElementById('manualWaQty');
  const cfg = (adminNobarData && adminNobarData.config) || {};
  const st = (adminNobarData && adminNobarData.stats) || {};
  if (qtyEl) {
    const prev = parseInt(qtyEl.value, 10) || 1;
    const maxQty = tier === 'vip'
      ? 1
      : Math.max(1, Math.min(20, Number(st.regularRemaining ?? (cfg.maxRegularPerOrder || 5)) || 1));
    let html = '';
    for (let i = 1; i <= maxQty; i++) {
      html += `<option value="${i}">${i} Tiket</option>`;
    }
    qtyEl.innerHTML = html;
    qtyEl.value = String(Math.min(prev, maxQty));
    qtyEl.disabled = tier === 'vip';
  }
  renderManualWaParticipantInputs();
}

function renderManualWaParticipantInputs() {
  const wrap = document.getElementById('manualWaParticipantsWrap');
  const qty = Math.max(1, parseInt(document.getElementById('manualWaQty')?.value, 10) || 1);
  if (wrap) {
    const existing = [...wrap.querySelectorAll('input')].map(el => el.value);
    wrap.innerHTML = Array.from({ length: qty }, (_, idx) => `
      <input type="text" class="manual-wa-participant-input" required
        placeholder="Nama Lengkap Peserta #${idx + 1} *"
        value="${escapeHtml(existing[idx] || '')}" />
    `).join('');
  }
  updateManualWaTotalPreview();
}

function updateManualWaTotalPreview() {
  const cfg = (adminNobarData && adminNobarData.config) || {};
  const tier = document.getElementById('manualWaTier')?.value || 'regular';
  const qty = Math.max(1, parseInt(document.getElementById('manualWaQty')?.value, 10) || 1);
  const polQty = cfg.polaroidEnabled === false
    ? 0
    : Math.max(0, parseInt(document.getElementById('manualWaPolaroidQty')?.value, 10) || 0);
  const unitPrice = tier === 'vip'
    ? (cfg.priceVip || 350000)
    : tier === 'regular_merch'
      ? (cfg.priceRegularMerch || 100000)
      : (cfg.priceRegular || 60000);
  const tierName = tier === 'vip' ? 'Tiket VIP' : tier === 'regular_merch' ? 'Tiket Reguler+' : 'Tiket Reguler';
  const polPrice = cfg.pricePolaroid || 60000;
  const total = (unitPrice * qty) + (polPrice * polQty);

  const breakEl = document.getElementById('manualWaTotalBreakdown');
  const amtEl = document.getElementById('manualWaTotalAmount');
  if (breakEl) {
    breakEl.textContent = `${qty} × ${tierName} (${formatPrice(unitPrice * qty)})` + (polQty > 0 ? ` + ${polQty} Polaroid (${formatPrice(polPrice * polQty)})` : '');
  }
  if (amtEl) {
    amtEl.textContent = formatPrice(total);
  }
}

async function submitNobarManualWaOrder(event) {
  event.preventDefault();
  const btn = document.getElementById('btnSubmitManualWa');
  const origText = btn ? btn.textContent : 'Simpan & Buat E-Tiket QR';
  const tier = document.getElementById('manualWaTier')?.value || 'regular';
  const qty = Math.max(1, parseInt(document.getElementById('manualWaQty')?.value, 10) || 1);
  const participants = [...document.querySelectorAll('#manualWaParticipantsWrap .manual-wa-participant-input')]
    .map(el => el.value.trim())
    .filter(Boolean);
  const phone = (document.getElementById('manualWaPhone')?.value || '').trim();
  const email = (document.getElementById('manualWaEmail')?.value || '').trim();
  const sendEmail = Boolean(document.getElementById('manualWaSendEmail')?.checked);
  const polaroidQty = Math.max(0, parseInt(document.getElementById('manualWaPolaroidQty')?.value, 10) || 0);
  const notes = (document.getElementById('manualWaNotes')?.value || '').trim();

  if (participants.length !== qty) {
    showToast(`Mohon lengkapi ${qty} nama peserta terlebih dahulu.`);
    return;
  }
  if (phone.replace(/[^0-9]/g, '').length < 8) {
    showToast('Nomor WhatsApp pembeli wajib diisi minimal 8 digit.');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Menyimpan & Membuat QR...';
  }

  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_create_manual_order',
        tier,
        qty,
        participants,
        customerName: participants[0],
        phone,
        email,
        sendEmail,
        polaroidQty,
        notes,
        paymentProof: pendingManualWaProofDataUrl || ''
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal mendaftarkan peserta via WhatsApp');

    clearManualWaProof();
    closeNobarManualWaModal();
    showToast(data.message || 'Peserta berhasil didaftarkan & QR siap dikirim!');
    await loadAdminNobar();
    showAdminEticketQrModal({
      orderId: data.orderId,
      ticketToken: data.ticketToken,
      qrCodeDataUrl: data.qrCodeDataUrl,
      ticketDetails: data.ticketDetails
    });
  } catch (err) {
    showToast('Error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

async function openAdminNobarQrModal(orderId) {
  if (!orderId) return;
  try {
    showToast('Memuat E-Tiket QR...');
    const res = await adminFetch('/api/nobar?qr_order_id=' + encodeURIComponent(orderId));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal memuat E-Tiket QR');
    showAdminEticketQrModal(data);
  } catch (err) {
    showToast('Error: ' + err.message);
  }
}

function showAdminEticketQrModal(payload) {
  if (!payload || !payload.qrCodeDataUrl) return;
  currentAdminEticketPayload = payload;
  const d = payload.ticketDetails || {};
  const isVip = d.tier === 'vip';

  const card = document.getElementById('eticketPreviewCard');
  if (card) {
    card.style.background = isVip
      ? 'linear-gradient(160deg,#520c56 0%,#27042b 58%,#050206 100%)'
      : 'linear-gradient(160deg,#062a63 0%,#04143b 65%,#03091f 100%)';
    card.style.borderColor = isVip ? 'rgba(216,180,254,0.6)' : 'rgba(56,189,248,0.52)';
  }

  const srcBadge = document.getElementById('eticketSourceBadge');
  if (srcBadge) srcBadge.style.display = d.registrationSource === 'whatsapp_manual' ? 'inline-block' : 'none';

  const evTitleEl = document.getElementById('eticketEventTitle');
  if (evTitleEl) evTitleEl.textContent = d.eventTitle || 'Nobar Bioskop Aika Sesilia';
  const movieSubEl = document.getElementById('eticketMovieSub');
  if (movieSubEl) movieSubEl.textContent = d.movieTitle ? `🎬 ${d.movieTitle}` : '';
  const qrImg = document.getElementById('eticketQrImg');
  if (qrImg) qrImg.src = payload.qrCodeDataUrl;
  const oidEl = document.getElementById('eticketOrderId');
  if (oidEl) oidEl.textContent = '#' + (payload.orderId || d.orderId || '');
  const tierQtyEl = document.getElementById('eticketTierQty');
  if (tierQtyEl) tierQtyEl.textContent = `${d.shortLabel || d.tierLabel || 'Tiket Nobar'} (${d.qty || 1} Kursi)`;
  const partsEl = document.getElementById('eticketParticipants');
  if (partsEl) partsEl.textContent = (d.participants || [d.customerName || '-']).join(', ');
  const schedEl = document.getElementById('eticketSchedule');
  if (schedEl) schedEl.textContent = [d.eventDate, d.eventTime].filter(Boolean).join(' • ') || '-';
  const locEl = document.getElementById('eticketLocation');
  if (locEl) locEl.textContent = d.cinemaLocation || '-';

  const extras = [];
  const etQty = Math.max(1, parseInt(d.qty, 10) || 1);
  if (d.includesMerch) extras.push(etQty > 1 ? `${etQty * 2} Photocard Eksklusif (${etQty}×2)` : '2 Photocard Eksklusif');
  if ((parseInt(d.polaroidQty, 10) || 0) > 0) extras.push(`${parseInt(d.polaroidQty, 10)}x Foto Polaroid`);
  const extrasRow = document.getElementById('eticketExtrasRow');
  const extrasEl = document.getElementById('eticketExtras');
  if (extrasRow && extrasEl) {
    if (extras.length) {
      extrasRow.style.display = 'flex';
      extrasEl.textContent = extras.join(' + ');
    } else {
      extrasRow.style.display = 'none';
    }
  }

  const totEl = document.getElementById('eticketTotal');
  if (totEl) totEl.textContent = formatPrice(d.total || 0);

  const waBtn = document.getElementById('btnEticketSendWa');
  if (waBtn) {
    waBtn.disabled = !normalizeAdminWaNumber(d.phone);
  }

  document.getElementById('nobarEticketQrModal')?.classList.add('show');
}

function closeAdminNobarQrModal() {
  document.getElementById('nobarEticketQrModal')?.classList.remove('show');
}

function buildAdminBuyerWaMessage(payload) {
  const d = (payload && payload.ticketDetails) || {};
  const oid = payload.orderId || d.orderId || '';
  const firstName = (d.participants && d.participants[0]) || d.customerName || 'Kak';
  const partsStr = (d.participants || [firstName]).map((p, i) => `${i + 1}. ${p}`).join('\n');
  const extras = [];
  const waQty = Math.max(1, parseInt(d.qty, 10) || 1);
  if (d.includesMerch) extras.push(`${waQty * 2} Photocard Eksklusif${waQty > 1 ? ` (${waQty} tiket × 2)` : ''} (Ambil di Lokasi)`);
  if ((parseInt(d.polaroidQty, 10) || 0) > 0) extras.push(`${parseInt(d.polaroidQty, 10)}x Foto Polaroid`);
  return (
    `Halo Kak ${firstName}! Pembayaran Tiket Nobar Anda sudah terkonfirmasi LUNAS ✅\n\n` +
    `🎟️ *E-TIKET RESMI NOBAR BIOSKOP*\n` +
    `• No. Invoice: *#${oid}*\n` +
    `• Event: ${d.eventTitle || 'Nobar Bioskop Aika Sesilia'}${d.movieTitle ? ` (${d.movieTitle})` : ''}\n` +
    `• Kategori: *${d.shortLabel || d.tierLabel || 'Tiket Nobar'}* (${d.qty || 1} Kursi)\n` +
    `• Daftar Peserta:\n${partsStr}\n` +
    `• Jadwal: ${[d.eventDate, d.eventTime].filter(Boolean).join(' • ') || '-'}\n` +
    `• Lokasi: ${d.cinemaLocation || '-'}\n` +
    (extras.length ? `• Bonus / Add-on: ${extras.join(' + ')}\n` : '') +
    `• Total Lunas: *${formatPrice(d.total || 0)}*\n\n` +
    `Simpan gambar *QR Code E-Tiket* yang saya kirim ini dan tunjukkan ke panitia saat check-in di bioskop ya! Sampai jumpa di acara~`
  );
}

function openBuyerWaFromEticketModal() {
  if (!currentAdminEticketPayload) return;
  const d = currentAdminEticketPayload.ticketDetails || {};
  const wa62 = normalizeAdminWaNumber(d.phone);
  if (!wa62) {
    showToast('Nomor WhatsApp pembeli belum tersedia.');
    return;
  }
  const text = buildAdminBuyerWaMessage(currentAdminEticketPayload);
  window.open(`https://wa.me/${wa62}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}

async function copyBuyerWaMessageFromEticketModal() {
  if (!currentAdminEticketPayload) return;
  const text = buildAdminBuyerWaMessage(currentAdminEticketPayload);
  try {
    await navigator.clipboard.writeText(text);
    showToast('Pesan konfirmasi WA berhasil disalin!');
  } catch (_) {
    showToast('Gagal menyalin otomatis. Silakan gunakan tombol Buka Chat WA.');
  }
}

function downloadAdminPlainQrPng() {
  if (!currentAdminEticketPayload || !currentAdminEticketPayload.qrCodeDataUrl) return;
  const oid = currentAdminEticketPayload.orderId || 'eticket';
  const a = document.createElement('a');
  a.href = currentAdminEticketPayload.qrCodeDataUrl;
  a.download = `QR-NOBAR-${oid}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast(`QR polos #${oid} berhasil diunduh!`);
}

function downloadAdminEticketCardPng() {
  if (!currentAdminEticketPayload || !currentAdminEticketPayload.qrCodeDataUrl) return;
  const payload = currentAdminEticketPayload;
  const d = payload.ticketDetails || {};
  const oid = payload.orderId || d.orderId || 'NOBAR';
  const isVip = d.tier === 'vip';

  const qrImg = new Image();
  qrImg.onload = () => {
    const W = 900;
    const participants = Array.isArray(d.participants) && d.participants.length ? d.participants : [d.customerName || 'Peserta'];
    const extras = [];
    const cardQty = Math.max(1, parseInt(d.qty, 10) || 1);
    if (d.includesMerch) extras.push(cardQty > 1 ? `${cardQty * 2} Photocard Eksklusif (${cardQty}×2)` : '2 Photocard Eksklusif');
    if ((parseInt(d.polaroidQty, 10) || 0) > 0) extras.push(`${parseInt(d.polaroidQty, 10)}x Foto Polaroid`);

    const detailRows = [
      ['Kategori Tiket', `${d.shortLabel || d.tierLabel || 'Tiket Nobar'} (${d.qty || 1} Kursi)`],
      ['Peserta', participants.join(', ')],
      ['Jadwal', [d.eventDate, d.eventTime].filter(Boolean).join(' • ') || '-'],
      ['Lokasi', d.cinemaLocation || '-']
    ];
    if (extras.length) detailRows.push(['Bonus / Add-on', extras.join(' + ')]);
    detailRows.push(['Total Lunas', formatPrice(d.total || 0)]);

    const H = 980 + detailRows.length * 54;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Outer dark background
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    if (isVip) {
      bgGrad.addColorStop(0, '#520c56');
      bgGrad.addColorStop(0.55, '#220426');
      bgGrad.addColorStop(1, '#060208');
    } else {
      bgGrad.addColorStop(0, '#073573');
      bgGrad.addColorStop(0.55, '#041845');
      bgGrad.addColorStop(1, '#020921');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Border frame
    ctx.strokeStyle = isVip ? 'rgba(216,180,254,0.65)' : 'rgba(56,189,248,0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // Header badge
    ctx.fillStyle = 'rgba(34,197,94,0.22)';
    ctx.fillRect(W / 2 - 175, 58, 350, 44);
    ctx.strokeStyle = 'rgba(74,222,128,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(W / 2 - 175, 58, 350, 44);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('E-TIKET RESMI • LUNAS', W / 2, 87);

    // Event & Movie title
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(String(d.eventTitle || 'Nobar Bioskop Aika Sesilia').slice(0, 42), W / 2, 152);
    if (d.movieTitle) {
      ctx.fillStyle = isVip ? '#e9d5ff' : '#7dd3fc';
      ctx.font = '600 24px sans-serif';
      ctx.fillText(String(d.movieTitle).slice(0, 52), W / 2, 192);
    }

    // White QR Card Box
    const qrSize = 400;
    const qrBoxPad = 28;
    const boxX = (W - (qrSize + qrBoxPad * 2)) / 2;
    const boxY = 225;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(boxX, boxY, qrSize + qrBoxPad * 2, qrSize + qrBoxPad * 2);
    ctx.drawImage(qrImg, boxX + qrBoxPad, boxY + qrBoxPad, qrSize, qrSize);

    // Invoice ID
    ctx.fillStyle = isVip ? '#f5d0fe' : '#38bdf8';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('#' + oid, W / 2, boxY + qrSize + qrBoxPad * 2 + 56);

    // Info panel
    const panelX = 64;
    const panelY = boxY + qrSize + qrBoxPad * 2 + 88;
    const panelW = W - 128;
    const panelH = detailRows.length * 54 + 44;
    ctx.fillStyle = 'rgba(3,9,31,0.72)';
    ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(panelX, panelY, panelW, panelH);

    let curY = panelY + 46;
    detailRows.forEach(([label, val], idx) => {
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(148,163,184,0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(panelX + 24, curY - 34);
        ctx.lineTo(panelX + panelW - 24, curY - 34);
        ctx.stroke();
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 22px sans-serif';
      ctx.fillText(label, panelX + 28, curY);

      ctx.textAlign = 'right';
      ctx.fillStyle = label === 'Total Lunas' ? '#4ade80' : label === 'Bonus / Add-on' ? '#fde047' : '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      const strVal = String(val || '-');
      ctx.fillText(strVal.length > 38 ? strVal.slice(0, 35) + '...' : strVal, panelX + panelW - 28, curY);
      curY += 54;
    });

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 20px sans-serif';
    ctx.fillText('Tunjukkan E-Tiket QR ini kepada panitia saat check-in di lokasi bioskop.', W / 2, H - 56);

    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `ETIKET-NOBAR-${oid}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast(`Kartu E-Tiket #${oid} (PNG) berhasil diunduh!`);
  };
  qrImg.src = payload.qrCodeDataUrl;
}

// ── ORDERS ──
let currentOrderFilter = 'all';
let adminMerchOrdersCache = [];
let currentAdminDetailOrder = null;

const ADMIN_WA_ICON_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.59 5.96L0 24l6.29-1.65a11.86 11.86 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.18-3.47-8.42ZM12.07 21.8h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.87 9.87 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7.01c0 5.46-4.44 9.87-9.91 9.87Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.06 2.88 1.21 3.08.15.2 2.09 3.2 5.07 4.48.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z"/></svg>';

function parseAdminOrderShipping(order) {
  if (!order || !order.shipping) return {};
  if (typeof order.shipping === 'object') return order.shipping;
  try { return JSON.parse(order.shipping) || {}; } catch (e) { return {}; }
}

function buildAdminMerchOrderWaInfo(order) {
  const shipObj = parseAdminOrderShipping(order);
  const buyerName = String(order?.customerName || 'Kak').trim() || 'Kak';
  const orderId = String(order?.id || '-').trim();
  const st = String(order?.status || '').toLowerCase();
  const totalVal = Number(order?.total) || 0;
  const isDp = Boolean(shipObj.paymentScheme === 'dp50' || shipObj.isDp);
  const dpAmount = Number(shipObj.dpAmount) || Math.ceil(totalVal * 0.5);
  const remainingAmount = Number(shipObj.remainingAmount) || Math.max(0, totalVal - dpAmount);
  const pelunasanSt = String(shipObj.pelunasanStatus || 'unpaid').toLowerCase();
  const isCod = String(shipObj.method || '').toLowerCase() === 'cod_event';
  const shippingName = String(shipObj.name || (isCod ? 'COD di Event' : 'JNE Reguler')).trim();
  const resi = String(shipObj.resi || '').trim();
  const items = Array.isArray(order?.items) ? order.items : [];
  const itemSummary = items.length > 0
    ? items.map(i => `${i.name}${i.size ? ` (${i.size})` : ''} ×${parseInt(i.qty, 10) || 1}`).join(', ')
    : 'Merch Aika Sesilia';

  if (st === 'pending' || st === 'payment_pending' || st === 'pending_payment') {
    if (shipObj.reuploadRequested) {
      const noteText = shipObj.reuploadNote ? ` (Catatan: ${shipObj.reuploadNote})` : '';
      return {
        hint: 'Minta upload ulang bukti',
        message: [
          `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia.`,
          `Untuk pesanan #${orderId} (${itemSummary}), bukti pembayaran yang sebelumnya diunggah belum dapat diverifikasi${noteText}.`,
          `Silakan unggah ulang bukti transfer ${isDp ? `DP 50% sebesar *${formatPrice(dpAmount)}*` : `sebesar *${formatPrice(totalVal)}*`} melalui menu Profil > Riwayat Pesanan ya Kak. Jika ada kendala, silakan balas pesan ini. Terima kasih!`
        ].join('\n\n')
      };
    }
    return {
      hint: isDp ? 'Ingatkan pembayaran DP 50%' : 'Ingatkan pembayaran',
      message: [
        `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia.`,
        `Pesanan merch Anda (#${orderId} — ${itemSummary}) saat ini masih *menunggu pembayaran / konfirmasi bukti transfer* ${isDp ? `(DP 50%: *${formatPrice(dpAmount)}* dari total ${formatPrice(totalVal)})` : `(Total: *${formatPrice(totalVal)}*)`}.`,
        `Jika sudah melakukan transfer atau membutuhkan bantuan, silakan balas pesan ini ya Kak. Terima kasih!`
      ].join('\n\n')
    };
  }

  if (isDp && (st === 'paid' || st === 'processing') && pelunasanSt !== 'verified') {
    if (pelunasanSt === 'rejected') {
      const rejectNote = shipObj.pelunasanRejectNote || shipObj.pelunasanNote || '';
      return {
        hint: 'Minta upload ulang pelunasan',
        message: [
          `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia.`,
          `Bukti pelunasan sisa 50% (*${formatPrice(remainingAmount)}*) untuk pesanan #${orderId} (${itemSummary}) belum dapat diverifikasi${rejectNote ? ` (Catatan: ${rejectNote})` : ''}.`,
          `Mohon unggah ulang bukti transfer pelunasan melalui menu Profil > Riwayat Pesanan agar pesanan dapat segera kami proses. Terima kasih!`
        ].join('\n\n')
      };
    }
    if (pelunasanSt === 'pending_verification') {
      return {
        hint: 'Konfirmasi bukti pelunasan masuk',
        message: [
          `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia.`,
          `Bukti pelunasan sisa 50% (*${formatPrice(remainingAmount)}*) untuk pesanan #${orderId} (${itemSummary}) sudah kami terima dan saat ini sedang dalam proses pengecekan. Kami akan kabari kembali setelah terverifikasi ya Kak. Terima kasih!`
        ].join('\n\n')
      };
    }
    return {
      hint: 'Tagih pelunasan DP 50%',
      message: [
        `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia.`,
        `Pembayaran DP 50% untuk pesanan #${orderId} (${itemSummary}) sudah terverifikasi. Saat ini masih terdapat *sisa tagihan pelunasan sebesar ${formatPrice(remainingAmount)}*.`,
        isCod
          ? `Pelunasan dapat dilakukan melalui menu Profil > Riwayat Pesanan atau langsung saat pengambilan COD di Event ya Kak.`
          : `Silakan lakukan pelunasan melalui menu Profil > Riwayat Pesanan agar pesanan Anda dapat segera kami kirimkan via ekspedisi ya Kak.`,
        `Jika ada pertanyaan, silakan balas pesan ini. Terima kasih!`
      ].join('\n\n')
    };
  }

  if (st === 'shipped') {
    return {
      hint: resi ? 'Kirim info resi pengiriman' : 'Info pesanan sedang dikirim',
      message: [
        `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia.`,
        `Pesanan merch Anda (#${orderId} — ${itemSummary}) sudah *dikirim* melalui *${shippingName}*.`,
        resi
          ? `Nomor Resi: *${resi}*`
          : `Nomor resi pengiriman akan segera kami perbarui di halaman Profil > Riwayat Pesanan.`,
        `Mohon ditunggu kedatangan paketnya dan kabari kami jika sudah diterima dengan baik ya Kak. Terima kasih!`
      ].join('\n\n')
    };
  }

  if (st === 'paid' || st === 'processing') {
    return {
      hint: isCod ? 'Info persiapan pengambilan COD' : 'Info pesanan sedang dikemas',
      message: [
        `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia.`,
        `Pembayaran pesanan #${orderId} (${itemSummary}) sudah *terverifikasi lunas* dan saat ini sedang dalam tahap *pengemasan / persiapan*${isCod ? ' untuk pengambilan COD di Event' : ` (${shippingName})`}.`,
        isCod
          ? `Kami akan menginfokan jadwal & titik pengambilan saat mendekati hari event ya Kak. Terima kasih sudah memesan!`
          : `Kami akan segera menginformasikan nomor resi begitu paket diserahkan ke ekspedisi ya Kak. Terima kasih sudah memesan!`
      ].join('\n\n')
    };
  }

  if (st === 'completed') {
    return {
      hint: 'Konfirmasi pesanan selesai',
      message: [
        `Halo Kak ${buyerName}, terima kasih sudah berbelanja di Merch Aika Sesilia!`,
        `Pesanan #${orderId} (${itemSummary}) tercatat sudah *selesai*. Semoga merch-nya suka ya Kak! Jika ada kendala atau pertanyaan seputar pesanan, silakan balas pesan ini.`
      ].join('\n\n')
    };
  }

  if (st === 'cancelled') {
    return {
      hint: 'Info pesanan dibatalkan',
      message: `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia menghubungi terkait pesanan #${orderId} yang berstatus *dibatalkan*. Jika Kakak masih berminat memesan kembali atau ada pertanyaan, silakan balas pesan ini ya Kak.`
    };
  }

  return {
    hint: 'Chat WhatsApp pembeli',
    message: `Halo Kak ${buyerName}, kami dari Admin Merch Aika Sesilia menghubungi terkait pesanan #${orderId}.`
  };
}

function openAdminMerchOrderWhatsapp(orderId, useModalDraft = false) {
  const cleanId = String(orderId || '').trim().toUpperCase();
  let order = null;
  if (currentAdminDetailOrder && String(currentAdminDetailOrder.id || '').toUpperCase() === cleanId) {
    order = currentAdminDetailOrder;
  } else if (Array.isArray(adminMerchOrdersCache)) {
    order = adminMerchOrdersCache.find(item => String(item.id || '').toUpperCase() === cleanId) || null;
  }
  if (!order) {
    showToast('Data pesanan tidak ditemukan.');
    return;
  }
  const wa62 = normalizeAdminWaNumber(order.phone);
  if (!wa62) {
    showToast('Nomor WhatsApp pembeli tidak valid / belum diisi.');
    return;
  }
  let targetOrder = order;
  if (useModalDraft) {
    const statusEl = document.getElementById('updateStatus');
    const resiEl = document.getElementById('updateResi');
    const draftStatus = statusEl ? String(statusEl.value || '').trim() : '';
    const draftResi = resiEl ? String(resiEl.value || '').trim() : '';
    const baseShip = parseAdminOrderShipping(order);
    targetOrder = {
      ...order,
      status: draftStatus || order.status,
      shipping: { ...baseShip, resi: draftResi || baseShip.resi || '' }
    };
  }
  const { message } = buildAdminMerchOrderWaInfo(targetOrder);
  window.open(`https://wa.me/${wa62}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
}

async function renderOrders(filter = 'all') {
  if (isNobarAdmin) return;
  currentOrderFilter = filter;
  let orders = (await Orders.getAll()).filter(o => !isNobarOrderRecord(o));
  if (filter !== 'all') orders = orders.filter(o => o.status === filter);
  orders = [...orders].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  adminMerchOrdersCache = orders;

  document.getElementById('orderCountLabel').textContent = `${orders.length} pesanan`;

  const el = document.getElementById('orderTableBody');
  el.innerHTML = orders.map(o => {
    const shipObj = parseAdminOrderShipping(o);
    const isNobarOrder = Boolean(shipObj.isNobar);
    const nbTicket = shipObj.nobarTicket || null;
    const isDp = !isNobarOrder && (shipObj.paymentScheme === 'dp50' || shipObj.isDp);
    const dpAmount = Number(shipObj.dpAmount) || Math.ceil((Number(o.total) || 0) * 0.5);
    const remainingAmount = Number(shipObj.remainingAmount) || Math.max(0, (Number(o.total) || 0) - dpAmount);
    const safeOid = escapeHtml(o.id);
    const waPhone62 = normalizeAdminWaNumber(o.phone);
    const waHintText = waPhone62 ? buildAdminMerchOrderWaInfo(o).hint : '';
    const phoneBtnHtml = waPhone62
      ? `<div><button type="button" class="nobar-phone-wa-btn" data-oid="${safeOid}" onclick="openAdminMerchOrderWhatsapp(this.dataset.oid)" title="Klik untuk chat WhatsApp (${escapeHtml(waHintText)})">${ADMIN_WA_ICON_SVG}<span>${escapeHtml(o.phone)}</span></button></div>`
      : '';

    return `
<tr>
  <td style="font-family:monospace;color:var(--aqua);font-size:0.8rem;white-space:nowrap;">${safeOid}</td>
  <td class="td-name">
    ${escapeHtml(o.customerName)}<br>
    <span style="font-size:0.75rem;color:var(--text-muted)">${escapeHtml(o.email)}</span>
    ${phoneBtnHtml}
    ${(o.notes || o.note) ? `<div style="margin-top:3px;font-size:0.73rem;color:var(--gold);display:inline-flex;align-items:center;gap:3px;" title="${escapeHtml(o.notes || o.note)}">📝 <em>Ada catatan</em></div>` : ''}
  </td>
  <td style="font-size:0.8rem">${(o.items || []).map(i => `${escapeHtml(i.name)}${i.size ? ` (Size ${escapeHtml(i.size)})` : ''} ×${parseInt(i.qty, 10) || 1}`).join('<br>')}</td>
  <td class="td-price">
    ${formatPrice(o.total)}
    ${isDp ? `
      <div style="font-size:0.73rem;color:#fde047;font-weight:600;margin-top:3px;">
        DP: ${formatPrice(dpAmount)}
        ${shipObj?.pelunasanStatus === 'verified'
          ? '<div style="color:#4ade80;font-weight:700;margin-top:2px;">✅ Lunas 100%</div>'
          : shipObj?.pelunasanStatus === 'pending_verification'
            ? '<div style="color:#38bdf8;font-weight:700;margin-top:2px;">💳 Bukti Pelunasan Masuk!</div>'
            : shipObj?.pelunasanStatus === 'rejected'
              ? '<div style="color:#fb923c;font-weight:700;margin-top:2px;">⚠️ Pelunasan Ditolak</div>'
              : `<div style="color:var(--text-muted);font-weight:normal;">Sisa: ${formatPrice(remainingAmount)}</div>`}
      </div>
    ` : ''}
  </td>
  <td style="font-size:0.8rem">${escapeHtml(shipObj?.name || o.shipping?.name || '-')}</td>
  <td>
    ${statusBadge(o.status, Boolean(shipObj?.isNobar))}
    ${o.status === 'pending' && shipObj?.reuploadRequested ? '<div style="margin-top:4px;font-size:0.7rem;color:#fb923c;font-weight:700;">🔄 Menunggu Upload Ulang</div>' : ''}
  </td>
  <td style="font-size:0.75rem;color:var(--text-muted)">
    ${o.date ? new Date(o.date).toLocaleString('id-ID', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}
  </td>
  <td>
    <div class="action-btns">
      <button class="btn-edit" data-oid="${safeOid}" onclick="viewOrder(this.dataset.oid)">👁 Detail</button>
      <button class="btn-del" data-oid="${safeOid}" onclick="deleteOrder(this.dataset.oid)">🗑 Hapus</button>
    </div>
  </td>
</tr>
  `;
  }).join('') || '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:2rem">Belum ada pesanan.</td></tr>';
}

function filterOrders(val) { renderOrders(val); }

function statusBadge(status, isNobar = false) {
  const map = { paid: 'status-paid', pending: 'status-pending', cancelled: 'status-cancelled', processing: 'status-processing', payment_pending: 'status-pending', pending_payment: 'status-pending', shipped: 'status-shipped', completed: 'status-completed' };
  const label = { paid: '📦 Dikemas', pending: '⏳ Menunggu Pembayaran', cancelled: '❌ Dibatalkan', processing: '🔄 Diproses', payment_pending: '💳 Belum Verifikasi', pending_payment: '💳 Belum Verifikasi', shipped: '🚚 Dikirim', completed: '✅ Selesai' };
  const nobarLabel = { paid: '🎟️ Terverifikasi', pending: '⏳ Menunggu Verifikasi', cancelled: '❌ Dibatalkan', processing: '🔄 Diproses', payment_pending: '⏳ Menunggu Verifikasi', pending_payment: '⏳ Menunggu Verifikasi', shipped: '🎟️ Terverifikasi', completed: '✅ Selesai (Check-in)' };
  const lbl = isNobar ? (nobarLabel[status] || label[status] || status) : (label[status] || status);
  return `<span class="status-badge ${map[status] || 'status-pending'}">${lbl}</span>`;
}

async function exportAllOrdersCSV() {
  try {
    showToast('⏳ Menyiapkan file CSV semua pesanan...');
    const status = currentOrderFilter || 'all';
    const query = new URLSearchParams({ all: 'true' });
    if (status !== 'all') query.set('status', status);

    const res = await adminFetch(`/api/order-export?${query.toString()}`);
    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || 'Gagal mengekspor CSV pesanan');
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const downloadName = status === 'all'
      ? `semua-pesanan-aika-${dateStr}.csv`
      : `pesanan-${status}-aika-${dateStr}.csv`;

    const link = document.createElement('a');
    link.href = url;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('✅ Berhasil mengunduh CSV semua pesanan!');
  } catch (err) {
    showToast('❌ ' + err.message);
  }
}

async function viewOrder(id) {
  try {
    const res = await adminFetch('/api/orders?id=' + encodeURIComponent(id));
    const order = await res.json();
    if (!res.ok) {
      showToast(order.error || 'Gagal memuat detail pesanan');
      return;
    }
    if (!order) return;
    currentAdminDetailOrder = order;
    const content = document.getElementById('orderDetailContent');

    const shipObj = parseAdminOrderShipping(order);
    const isNobarOrder = Boolean(shipObj.isNobar);
    const nbTicket = shipObj.nobarTicket || null;
    const isDp = !isNobarOrder && (shipObj.paymentScheme === 'dp50' || shipObj.isDp);
    const dpAmount = Number(shipObj.dpAmount) || Math.ceil((Number(order.total) || 0) * 0.5);
    const remainingAmount = Number(shipObj.remainingAmount) || Math.max(0, (Number(order.total) || 0) - dpAmount);
    const buyerNote = (order.notes || order.note || (shipObj && (shipObj.notes || shipObj.note)) || '').trim();
    const buyerPhone = (order.phone || '').trim();
    const buyerWa62 = normalizeAdminWaNumber(buyerPhone);
    const modalWaHint = (!isNobarOrder && buyerWa62) ? buildAdminMerchOrderWaInfo(order).hint : '';

    const safeOrderId = escapeHtml(order.id);
    const safeProofUrl = sanitizeImageUrl(order.payment_proof);
    const safePelunasanUrl = sanitizeImageUrl(order.pelunasan_proof);
    const pelunasanSt = String(shipObj.pelunasanStatus || 'unpaid');
    const isInitialVerified = ['paid', 'shipped', 'completed'].includes(order.status);

    // Render Bukti Pembayaran 1 (Awal / DP 50%)
    const paymentProofHTML = safeProofUrl ? `
<div style="background:rgba(76,175,80,0.08);border:2px solid ${shipObj.reuploadRequested && order.status === 'pending' ? '#f59e0b' : '#4caf50'};border-radius:10px;padding:1.25rem;margin-bottom:1.2rem">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;flex-wrap:wrap;gap:0.5rem;">
    <h4 style="color:#4ade80;margin:0;font-size:0.93rem">📸 BUKTI PEMBAYARAN ${isNobarOrder ? 'QRIS TIKET NOBAR' : (isDp ? '1 — DP 50% (UANG MUKA)' : 'QRIS (100%)')}</h4>
    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;">
      ${isDp ? `<span style="background:rgba(234,179,8,0.2);color:#fde047;border:1px solid rgba(234,179,8,0.4);padding:3px 9px;border-radius:12px;font-size:0.74rem;font-weight:bold;">Tagihan DP: ${formatPrice(dpAmount)}</span>` : ''}
      ${isInitialVerified ? '<span style="background:rgba(34,197,94,0.2);color:#4ade80;border:1px solid rgba(34,197,94,0.45);padding:3px 9px;border-radius:12px;font-size:0.74rem;font-weight:bold;">✅ Sudah Diverifikasi</span>' : ''}
      ${shipObj.reuploadRequested && order.status === 'pending' ? '<span style="background:rgba(245,158,11,0.2);color:#fbbf24;border:1px solid rgba(245,158,11,0.45);padding:3px 9px;border-radius:12px;font-size:0.74rem;font-weight:bold;">🔄 Menunggu Upload Ulang Pembeli</span>' : ''}
    </div>
  </div>
  ${isDp ? `
    <p style="font-size:0.81rem;color:var(--text-muted);margin:0 0 0.85rem 0;line-height:1.4;">
      Pembeli memilih <strong>DP 50%</strong>. Pastikan bukti pertama bernilai <strong>${formatPrice(dpAmount)}</strong>. Sisa tagihan pelunasan: <strong style="color:var(--gold);">${formatPrice(remainingAmount)}</strong>.
    </p>
  ` : ''}
  ${shipObj.reuploadRequested && shipObj.reuploadNote ? `
    <div style="background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.4);border-radius:8px;padding:0.65rem 0.85rem;margin-bottom:0.85rem;font-size:0.8rem;color:#fde68a;">
      <strong>Catatan Upload Ulang ke Pembeli:</strong> ${escapeHtml(shipObj.reuploadNote)}
    </div>
  ` : ''}
  <div style="background:var(--white);border-radius:8px;padding:0.85rem;text-align:center;margin-bottom:0.9rem;max-height:380px;overflow:auto">
    <img src="${safeProofUrl}" alt="Bukti Transfer Awal" style="max-width:100%;height:auto;border-radius:4px;" />
  </div>
  ${!isInitialVerified && order.status !== 'cancelled' ? `
    <div style="display:flex;gap:0.6rem;flex-wrap:wrap">
      <button class="btn-primary" data-oid="${safeOrderId}" onclick="verifyPayment(this.dataset.oid)" style="flex:1.2;min-width:170px;background:#22c55e;border-color:#22c55e;padding:0.75rem">
${isNobarOrder ? '🎟️ Verifikasi Pembayaran &amp; Terbitkan Tiket Resmi' : (`✅ Verifikasi ${isDp ? 'DP 50%' : ''} &amp; Dikemas`)}
  </button>
      <button class="btn-secondary" data-oid="${safeOrderId}" onclick="requestReuploadInitial(this.dataset.oid)" style="flex:1;min-width:155px;border-color:#f59e0b;color:#fde047;padding:0.75rem">🔄 Minta Upload Ulang</button>
      <button class="btn-secondary" data-oid="${safeOrderId}" onclick="rejectPayment(this.dataset.oid)" style="flex:0.9;min-width:140px;border-color:#ef4444;color:#fca5a5;padding:0.75rem">❌ Tolak &amp; Batalkan</button>
    </div>
  ` : `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
      <span style="font-size:0.8rem;color:#4ade80;font-weight:600;">✓ Bukti pembayaran awal telah terverifikasi</span>
      <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
        ${isNobarOrder && order.status !== 'cancelled' ? `
          <input type="file" id="attachNobarProofInput-${safeOrderId}" accept="image/jpeg,image/png,image/webp" style="display:none;" onchange="uploadAdminNobarProofForOrder('${safeOrderId}', event)" />
          <button type="button" class="btn-secondary" onclick="document.getElementById('attachNobarProofInput-${safeOrderId}').click()" style="padding:0.4rem 0.75rem;font-size:0.76rem;border-color:rgba(56,189,248,0.45);color:#7dd3fc;">📎 Ganti Bukti</button>
        ` : ''}
        ${order.status !== 'cancelled' && order.status !== 'completed' ? `<button class="btn-secondary" data-oid="${safeOrderId}" onclick="requestReuploadInitial(this.dataset.oid)" style="padding:0.4rem 0.75rem;font-size:0.76rem;border-color:rgba(245,158,11,0.45);color:#fde047;">🔄 Minta Upload Ulang</button>` : ''}
      </div>
    </div>
  `}
</div>
  ` : (isNobarOrder && order.status !== 'cancelled' ? `
<div style="background:rgba(41,182,246,0.08);border:1.5px dashed rgba(56,189,248,0.45);border-radius:10px;padding:1rem 1.15rem;margin-bottom:1.2rem;display:flex;align-items:center;justify-content:space-between;gap:0.85rem;flex-wrap:wrap;">
  <div style="font-size:0.83rem;color:#cbd5e1;line-height:1.45;">
    <strong style="color:#7dd3fc;display:block;margin-bottom:2px;">📸 Belum Ada Screenshot Bukti Transfer</strong>
    ${order.status === 'pending'
      ? 'Pembeli belum mengunggah bukti pembayaran, atau Admin bisa langsung mengunggah bukti dari WhatsApp.'
      : 'Pesanan manual WA ini belum dilampiri foto bukti transfer QRIS. Unggah di sini untuk arsip dashboard.'}
  </div>
  <div>
    <input type="file" id="attachNobarProofInput-${safeOrderId}" accept="image/jpeg,image/png,image/webp" style="display:none;" onchange="uploadAdminNobarProofForOrder('${safeOrderId}', event)" />
    <button type="button" class="btn-primary" onclick="document.getElementById('attachNobarProofInput-${safeOrderId}').click()" style="padding:0.55rem 1rem;border-radius:8px;font-size:0.8rem;font-weight:800;white-space:nowrap;">
      📤 Upload Bukti Bayar WA
    </button>
  </div>
</div>
  ` : (order.status === 'pending' ? `
<div style="background:rgba(245,158,11,0.1);border:1px dashed rgba(245,158,11,0.45);border-radius:10px;padding:1rem;margin-bottom:1.2rem;font-size:0.83rem;color:#fde68a;">
  ⏳ Pembeli belum mengunggah bukti pembayaran awal. Pembeli dapat mengunggahnya melalui menu <strong>Profil &gt; Riwayat Pesanan</strong>.
</div>
  ` : ''));

    // Render Bukti Pembayaran 2 (Pelunasan Sisa 50% untuk skema DP)
    const pelunasanSectionHTML = isDp ? `
<div style="background:rgba(2,132,199,0.1);border:2px solid ${pelunasanSt === 'verified' ? '#22c55e' : pelunasanSt === 'pending_verification' ? '#38bdf8' : 'rgba(56,189,248,0.35)'};border-radius:10px;padding:1.25rem;margin-bottom:1.5rem">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem;flex-wrap:wrap;gap:0.5rem;">
    <h4 style="color:#38bdf8;margin:0;font-size:0.93rem">💳 BUKTI PEMBAYARAN 2 — PELUNASAN SISA 50% (${formatPrice(remainingAmount)})</h4>
    ${pelunasanSt === 'verified'
        ? '<span style="background:rgba(34,197,94,0.2);color:#4ade80;border:1px solid rgba(34,197,94,0.5);padding:3px 10px;border-radius:12px;font-size:0.75rem;font-weight:bold;">✅ LUNAS 100%</span>'
        : pelunasanSt === 'pending_verification'
          ? '<span style="background:rgba(56,189,248,0.2);color:#7dd3fc;border:1px solid rgba(56,189,248,0.5);padding:3px 10px;border-radius:12px;font-size:0.75rem;font-weight:bold;">⏳ Menunggu Verifikasi Pelunasan</span>'
          : pelunasanSt === 'rejected'
            ? '<span style="background:rgba(251,146,60,0.2);color:#fdba74;border:1px solid rgba(251,146,60,0.5);padding:3px 10px;border-radius:12px;font-size:0.75rem;font-weight:bold;">⚠️ Ditolak — Menunggu Upload Ulang</span>'
            : '<span style="background:rgba(148,163,184,0.16);color:var(--text-muted);border:1px solid rgba(148,163,184,0.35);padding:3px 10px;border-radius:12px;font-size:0.75rem;font-weight:bold;">⏳ Belum Dilunasi</span>'}
  </div>
  ${safePelunasanUrl ? `
    <div style="background:var(--white);border-radius:8px;padding:0.85rem;text-align:center;margin-bottom:0.9rem;max-height:380px;overflow:auto">
      <img src="${safePelunasanUrl}" alt="Bukti Pelunasan Sisa 50%" style="max-width:100%;height:auto;border-radius:4px;" />
    </div>
    ${pelunasanSt !== 'verified' ? `
      <div style="display:flex;gap:0.65rem;flex-wrap:wrap">
        <button class="btn-primary" data-oid="${safeOrderId}" onclick="verifyPelunasan(this.dataset.oid, false)" style="flex:1.2;background:#16a34a;border-color:#16a34a;padding:0.75rem">✅ Verifikasi Pelunasan 100%</button>
        <button class="btn-secondary" data-oid="${safeOrderId}" onclick="rejectPelunasan(this.dataset.oid)" style="flex:1;border-color:#f59e0b;color:#fde047;padding:0.75rem">🔄 Minta Upload Ulang Pelunasan</button>
      </div>
    ` : `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
        <span style="font-size:0.82rem;color:#4ade80;font-weight:700;">✅ Pelunasan sisa 50% telah diverifikasi — Pesanan Lunas 100%!</span>
        <button class="btn-secondary" data-oid="${safeOrderId}" onclick="rejectPelunasan(this.dataset.oid)" style="padding:0.4rem 0.75rem;font-size:0.75rem;border-color:rgba(245,158,11,0.45);color:#fde047;">🔄 Minta Upload Ulang</button>
      </div>
    `}
  ` : `
    <p style="font-size:0.82rem;color:var(--text-muted);margin:0 0 0.75rem 0;line-height:1.45;">
      ${pelunasanSt === 'verified'
        ? '✅ Pesanan ini telah ditandai <strong>Lunas 100%</strong> secara manual (COD / Tunai).'
        : isInitialVerified
          ? 'Pembeli belum mengunggah bukti pelunasan sisa 50%. Pembeli dapat mengunggahnya di <strong>Profil &gt; Riwayat Pesanan</strong>, atau Anda dapat menandai lunas manual jika dibayar tunai saat COD Event.'
          : 'Menunggu verifikasi DP 50% pertama sebelum pembeli dapat mengunggah bukti pelunasan sisa 50%.'}
    </p>
    ${isInitialVerified && pelunasanSt !== 'verified' ? `
      <button class="btn-secondary" data-oid="${safeOrderId}" onclick="verifyPelunasan(this.dataset.oid, true)" style="border-color:#22c55e;color:#4ade80;padding:0.55rem 1rem;font-size:0.8rem;">
        ✅ Tandai Lunas 100% Manual (COD / Tunai)
      </button>
    ` : ''}
  `}
</div>
  ` : '';

    // isNobarOrder & nbTicket declared at top of viewOrder
    const nobarDetailSectionHTML = isNobarOrder && nbTicket ? `
<div style="background:rgba(2,132,199,0.12);border:1.5px solid ${nbTicket.tier === 'vip' ? '#fde047' : 'var(--aqua)'};border-radius:10px;padding:1.15rem;margin-bottom:1.25rem">
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.6rem;">
    <h4 style="color:${nbTicket.tier === 'vip' ? '#fde047' : 'var(--aqua)'};margin:0;font-size:0.93rem">TIKET NOBAR BIOSKOP — ${escapeHtml(nbTicket.tierLabel || nbTicket.tier)}</h4>
    <span style="background:rgba(41,182,246,0.2);color:var(--white);padding:3px 10px;border-radius:50px;font-size:0.75rem;font-weight:800;">${parseInt(nbTicket.qty, 10) || 1} Kursi</span>
  </div>
  <div style="font-size:0.85rem;color:var(--white);line-height:1.6;">
    <div><strong>Daftar Nama Peserta (${(nbTicket.participants || []).length} orang):</strong></div>
    <ol style="margin:0.3rem 0 0.6rem 1.25rem;padding:0;color:var(--aqua);font-weight:700;">
      ${(nbTicket.participants || []).map(p => `<li>${escapeHtml(p)}</li>`).join('')}
    </ol>
    <div><strong>Aturan Kursi:</strong> ${escapeHtml(nbTicket.seatRule || '-')}</div>
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-top:0.4rem;">
      <div style="color:${(parseInt(nbTicket.polaroidQty, 10) || 0) > 0 ? '#7dd3fc' : 'var(--text-muted)'}; font-weight:${(parseInt(nbTicket.polaroidQty, 10) || 0) > 0 ? '700' : '500'};">
        📸 Foto Polaroid: <strong>${parseInt(nbTicket.polaroidQty, 10) || 0} Foto</strong>${(parseInt(nbTicket.polaroidQty, 10) || 0) > 0 ? ` (${formatPrice(nbTicket.polaroidTotal || 0)})` : ''}
      </div>
      ${String(order.status || '').toLowerCase() !== 'cancelled' ? `
        <button type="button" class="btn-secondary" data-oid="${safeOrderId}" onclick="openNobarPolaroidModal(this.dataset.oid)" style="padding:0.25rem 0.7rem;font-size:0.74rem;border-color:rgba(56,189,248,0.5);color:#7dd3fc;">
          📸 Tambah / Edit Polaroid
        </button>
      ` : ''}
    </div>
    ${Array.isArray(nbTicket.polaroidOtsLogs) && nbTicket.polaroidOtsLogs.length > 0 ? `
      <div style="margin-top:0.35rem;font-size:0.74rem;color:#94a3b8;display:flex;gap:0.35rem;flex-wrap:wrap;">
        ${nbTicket.polaroidOtsLogs.map(log => {
          const sign = (Number(log.deltaQty) || 0) > 0 ? `+${log.deltaQty}` : `${log.deltaQty}`;
          const color = (Number(log.deltaQty) || 0) > 0 ? '#4ade80' : '#fbbf24';
          return `<span style="background:rgba(3,9,31,0.65);border:1px solid rgba(148,163,184,0.28);padding:2px 7px;border-radius:999px;color:${color};font-weight:700;">OTS ${sign} (${escapeHtml(formatPolaroidOtsMethodLabel(log.paymentMethod))})</span>`;
        }).join('')}
      </div>
    ` : ''}
    ${nbTicket.includesMerch ? `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-top:0.35rem;">
        <div>
          <strong>Paket Merch Bundel:</strong> <span style="color:var(--gold);">${(() => { const q = Math.max(1, parseInt(nbTicket.qty, 10) || 1); return q > 1 ? `${q * 2} Photocard Eksklusif Aika Sesilia (${q} tiket × 2 — Ambil di Lokasi)` : '2 Photocard Eksklusif Aika Sesilia (Ambil di Lokasi)'; })()}</span>
          ${nbTicket.merchClaimed ? '<span style="color:#4ade80;font-weight:700;"> (Sudah Diambil ✓)</span>' : ''}
        </div>
        ${['paid', 'completed'].includes(String(order.status || '').toLowerCase()) ? `
          <button type="button" class="btn-secondary" onclick="toggleNobarMerchClaimed('${safeOrderId}', ${!nbTicket.merchClaimed})" style="padding:0.25rem 0.7rem;font-size:0.74rem;border-color:${nbTicket.merchClaimed ? 'rgba(148,163,184,0.4)' : 'rgba(234,179,8,0.5)'};color:${nbTicket.merchClaimed ? 'var(--text-muted)' : '#fde047'};">
            ${nbTicket.merchClaimed ? 'Reset Status Merch' : '🎁 Tandai Merch Diambil'}
          </button>
        ` : ''}
      </div>
    ` : ''}
    ${nbTicket.checkedIn || order.status === 'completed' ? `
      <div style="margin-top:0.5rem;padding:0.45rem 0.75rem;background:rgba(34,197,94,0.16);border:1px solid rgba(34,197,94,0.4);border-radius:8px;color:#4ade80;font-size:0.8rem;font-weight:700;">
        ✅ SUDAH CHECK-IN DI BIOSKOP ${nbTicket.checkedInAt ? `(${new Date(nbTicket.checkedInAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} WIB${nbTicket.checkedInBy ? ' • oleh ' + escapeHtml(nbTicket.checkedInBy) : ''})` : ''}
      </div>
    ` : ''}
    ${order.status === 'pending' && !order.payment_proof && nbTicket.paymentExpiresAt ? `
      <div style="margin-top:0.5rem;padding:0.45rem 0.75rem;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.4);border-radius:8px;color:#fde68a;font-size:0.8rem;">
        ⏱️ Kursi dikunci sementara hingga <strong>${new Date(nbTicket.paymentExpiresAt).toLocaleString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB</strong> (otomatis batal jika belum bayar).
      </div>
    ` : ''}
  </div>
</div>
  ` : '';

    content.innerHTML = `
${paymentProofHTML}
${pelunasanSectionHTML}
${nobarDetailSectionHTML}
<div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1.5rem">
  <div class="form-group"><label>Order ID</label><input readonly value="${safeOrderId}" style="background:rgba(3,9,31,0.6)"></div>
  <div class="form-group"><label>Status</label><input readonly value="${escapeHtml(order.status)}" style="background:rgba(3,9,31,0.6)"></div>
  <div class="form-group"><label>Customer</label><input readonly value="${escapeHtml(order.customerName)}" style="background:rgba(3,9,31,0.6)"></div>
  <div class="form-group"><label>Email</label><input readonly value="${escapeHtml(order.email)}" style="background:rgba(3,9,31,0.6)"></div>
  <div class="form-group">
    <label>No. HP / WhatsApp</label>
    ${!isNobarOrder && buyerWa62 ? `
      <div class="order-modal-phone-row">
        <input readonly value="${escapeHtml(buyerPhone)}" style="background:rgba(3,9,31,0.6)">
        <button type="button" class="order-modal-wa-btn" data-oid="${safeOrderId}" onclick="openAdminMerchOrderWhatsapp(this.dataset.oid, true)" title="Klik untuk chat WhatsApp (${escapeHtml(modalWaHint)})">${ADMIN_WA_ICON_SVG}<span>Chat WA</span></button>
      </div>
    ` : `<input readonly value="${escapeHtml(buyerPhone || '-')}" style="background:rgba(3,9,31,0.6)">`}
  </div>
  <div class="form-group"><label>Skema Pembayaran</label><input readonly value="${isDp ? 'DP 50% (Uang Muka)' : 'Bayar Penuh (100%)'}" style="background:rgba(3,9,31,0.6); color:${isDp ? '#fde047' : 'var(--aqua)'}; font-weight:bold;"></div>
  ${isDp ? `
    <div class="form-group"><label>Nominal DP 50% (Transfer)</label><input readonly value="${formatPrice(dpAmount)}" style="background:rgba(3,9,31,0.6); color:#4ade80; font-weight:bold;"></div>
  ` : `
    <div class="form-group"><label>Nominal Pembayaran</label><input readonly value="${formatPrice(order.total)}" style="background:rgba(3,9,31,0.6); color:var(--aqua); font-weight:bold;"></div>
  `}
  <div class="form-group" style="grid-column:1/-1"><label>Alamat</label><input readonly value="${escapeHtml(order.address || '-')}" style="background:rgba(3,9,31,0.6)"></div>
  <div class="form-group" style="grid-column:1/-1">
    <label style="display:flex;align-items:center;gap:6px;color:var(--gold);font-weight:bold;">
      <span>📝 Catatan Pesanan dari Pembeli</span>
    </label>
    <div style="background:rgba(3,9,31,0.7);border:1px solid ${buyerNote ? 'rgba(234,179,8,0.4)' : 'var(--card-border)'};border-radius:8px;padding:0.9rem;color:${buyerNote ? '#fff' : 'var(--text-muted)'};font-size:0.9rem;line-height:1.5;min-height:48px;white-space:pre-wrap;">${buyerNote ? escapeHtml(buyerNote) : '<em>(Tidak ada catatan dari pembeli)</em>'}</div>
  </div>
  <div class="form-group" style="grid-column:1/-1"><label>Tanggal & Waktu Pesan</label><input readonly value="${order.date ? new Date(order.date).toLocaleString('id-ID', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-'}" style="background:rgba(3,9,31,0.6); color: var(--aqua);"></div>
</div>
<div style="background:rgba(3,9,31,0.5);border:1px solid var(--card-border);border-radius:8px;padding:1rem;margin-bottom:1rem">
  <h4 style="color:var(--aqua);margin-bottom:0.8rem;font-size:0.85rem">ITEM PESANAN</h4>
  ${(order.items || []).map(i => `<div style="display:flex;justify-content:space-between;font-size:0.85rem;padding:0.3rem 0;color:var(--text-muted)"><span>${escapeHtml(i.name)}${i.size ? ` (Size ${escapeHtml(i.size)})` : ''} ×${parseInt(i.qty, 10) || 1}</span><span style="color:var(--aqua)">${formatPrice((Number(i.price) || 0) * (parseInt(i.qty, 10) || 1))}</span></div>`).join('')}
  ${Number(shipObj.sizeSurcharge) > 0 ? `<div style="display:flex;justify-content:space-between;font-size:0.85rem;padding:0.3rem 0;color:var(--text-muted)"><span>Biaya Varian Size</span><span style="color:var(--aqua)">+ ${formatPrice(shipObj.sizeSurcharge)}</span></div>` : ''}
  ${Number(shipObj.price) > 0 ? `<div style="display:flex;justify-content:space-between;font-size:0.85rem;padding:0.3rem 0;color:var(--text-muted)"><span>Ongkos Kirim (${escapeHtml(shipObj.name || 'Pengiriman')})</span><span style="color:var(--aqua)">${formatPrice(shipObj.price)}</span></div>` : ''}
  ${shipObj.discount && Number(shipObj.discount.amount) > 0 ? `<div style="display:flex;justify-content:space-between;font-size:0.85rem;padding:0.3rem 0;color:var(--gold)"><span>Diskon (${escapeHtml(shipObj.discount.code || 'Promo')})</span><span>- ${formatPrice(shipObj.discount.amount)}</span></div>` : ''}
  <hr style="border-color:rgba(41,182,246,0.1);margin:0.8rem 0">
  <div style="display:flex;justify-content:space-between;font-size:0.9rem;font-weight:700"><span style="color:var(--white)">Total Nilai Pesanan</span><span style="color:var(--aqua)">${formatPrice(order.total)}</span></div>
  ${isDp ? `
    <div style="display:flex;justify-content:space-between;font-size:0.88rem;color:#4ade80;font-weight:700;margin-top:0.35rem"><span>Tagihan DP 50%</span><span>${formatPrice(dpAmount)}</span></div>
    ${pelunasanSt === 'verified' ? `
      <div style="display:flex;justify-content:space-between;font-size:0.88rem;color:#4ade80;font-weight:700;margin-top:0.25rem"><span>Pelunasan Sisa 50% (✅ Lunas 100%)</span><span>${formatPrice(remainingAmount)}</span></div>
    ` : `
      <div style="display:flex;justify-content:space-between;font-size:0.85rem;color:var(--gold);font-weight:700;margin-top:0.25rem"><span>Sisa Tagihan Pelunasan</span><span>${formatPrice(remainingAmount)}</span></div>
    `}
  ` : ''}
</div>
${isNobarOrder ? `
  <div class="form-group" style="background:rgba(2,132,199,0.08);border:1.5px solid rgba(2,132,199,0.35);border-radius:8px;padding:0.95rem;margin-bottom:1rem;">
    <label style="color:var(--aqua);font-weight:700;display:flex;align-items:center;gap:6px;margin-bottom:0.55rem;font-size:0.88rem;">
      <span>🎟️ Update Status Tiket Nobar Bioskop</span>
      <span style="font-size:0.75rem;font-weight:normal;color:var(--text-muted);">(Tanpa status Dikemas / Dikirim ekspedisi)</span>
    </label>
    <select id="updateStatus" style="background:rgba(3,9,31,0.85);border:1px solid var(--card-border);border-radius:8px;padding:0.8rem 1rem;color:var(--white);width:100%;font-family:var(--font-body);font-size:0.9rem;">
      <option value="pending" ${order.status === 'pending' || order.status === 'payment_pending' ? 'selected' : ''}>⏳ Menunggu Verifikasi Pembayaran</option>
      <option value="paid" ${order.status === 'paid' ? 'selected' : ''}>🎟️ Terverifikasi (Tiket Resmi Aktif)</option>
      <option value="completed" ${order.status === 'completed' ? 'selected' : ''}>✅ Selesai (Check-in / Hadir di Bioskop)</option>
      <option value="cancelled" ${order.status === 'cancelled' ? 'selected' : ''}>❌ Dibatalkan / Pembayaran Ditolak</option>
    </select>
    <input type="hidden" id="updateResi" value="">
  </div>
` : `
  <div class="form-group">
    <label>Update Status</label>
    <select id="updateStatus" onchange="const rw=document.getElementById('resiWrap');if(rw)rw.style.display=this.value==='shipped'?'block':'none'" style="background:rgba(3,9,31,0.6);border:1px solid var(--card-border);border-radius:8px;padding:0.8rem 1rem;color:var(--white);width:100%;font-family:var(--font-body)">
      <option value="pending" ${order.status === 'pending' || order.status === 'payment_pending' ? 'selected' : ''}>⏳ Menunggu Pembayaran</option>
      <option value="paid" ${order.status === 'paid' ? 'selected' : ''}>📦 Dikemas</option>
      <option value="shipped" ${order.status === 'shipped' ? 'selected' : ''}>🚚 Dikirim</option>
      <option value="completed" ${order.status === 'completed' ? 'selected' : ''}>✅ Selesai</option>
      <option value="cancelled" ${order.status === 'cancelled' ? 'selected' : ''}>❌ Dibatalkan</option>
    </select>
  </div>
  <div class="form-group" id="resiWrap" style="display:${order.status === 'shipped' ? 'block' : 'none'}">
    <label>Nomor Resi (Jika Dikirim)</label>
    <input type="text" id="updateResi" value="${escapeHtml(shipObj?.resi || (order.shipping && order.shipping.resi) || '')}" placeholder="Contoh: JNE..." style="background:rgba(3,9,31,0.6)">
  </div>
`}
  `;
    const modalTitleEl = document.getElementById('orderModalTitle');
    if (modalTitleEl) {
      modalTitleEl.textContent = isNobarOrder ? '🎟️ Detail Pesanan Tiket Nobar' : '📦 Detail Pesanan';
    }
    const delModalBtn = document.getElementById('deleteOrderModalBtn');
    if (delModalBtn) {
      delModalBtn.style.display = 'inline-flex';
      delModalBtn.textContent = isNobarOrder ? '🗑 Hapus Tiket' : '🗑 Hapus Pesanan';
      delModalBtn.onclick = () => deleteOrder(order.id, true);
    }
    const btn = document.getElementById('markPaidBtn');
    btn.textContent = isNobarOrder ? '💾 Simpan Status Tiket & Kirim Email' : '💾 Update Status & Kirim Email';
    btn.onclick = async () => {
      const st = document.getElementById('updateStatus').value;
      const resiEl = document.getElementById('updateResi');
      const resiVal = resiEl ? resiEl.value : '';

      try {
        const updateRes = await adminFetch('/api/orders', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, status: st, resi: resiVal })
        });
        const updateData = await updateRes.json().catch(() => ({}));
        if (!updateRes.ok) {
          showToast('❌ ' + (updateData.error || 'Gagal memperbarui status pesanan'));
          return;
        }

        showToast('✅ Status pesanan diperbarui & notifikasi email dikirim!');
        closeOrderModal();
        renderOrders(currentOrderFilter);
        renderDashboard();
        if (document.getElementById('tab-nobar')?.classList.contains('active')) loadAdminNobar();
      } catch (err) {
        showToast('❌ Error: ' + err.message);
      }
    };
    document.getElementById('orderModal').classList.add('show');
  } catch (err) {
    console.error('viewOrder error:', err);
    showToast('❌ Gagal membuka detail pesanan: ' + err.message);
  }
}

async function verifyPayment(orderId) {
  const isNobar = Boolean(document.getElementById('tab-nobar')?.classList.contains('active') || isNobarAdmin || (adminNobarData && adminNobarData.attendees?.some(a => a.orderId === orderId)));
  const confirmMsg = isNobar
    ? 'Verifikasi bukti transfer QRIS pesanan tiket #' + orderId + ' dan aktifkan tiket resmi?'
    : 'Verifikasi pembayaran pesanan ini dan ubah status ke "Dikemas"?';
  if (!confirm(confirmMsg)) return;

  try {
    const res = await adminFetch('/api/orders', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: orderId, status: 'paid' })
    });

    if (res.ok) {
      showToast(isNobar ? '✅ Pembayaran tiket terverifikasi! Tiket resmi aktif.' : '✅ Pembayaran terverifikasi! Status berubah ke Dikemas.');
      closeOrderModal();
      renderOrders(currentOrderFilter);
      renderDashboard();
      if (document.getElementById('tab-nobar')?.classList.contains('active') || isNobarAdmin) {
        loadAdminNobar();
      }
    }
  } catch (err) {
    showToast('❌ Error: ' + err.message);
  }
}

async function rejectPayment(orderId) {
  const isNobar = Boolean(document.getElementById('tab-nobar')?.classList.contains('active') || isNobarAdmin || (adminNobarData && adminNobarData.attendees?.some(a => a.orderId === orderId)));
  const confirmMsg = isNobar
    ? 'Tolak pembayaran dan BATALKAN pesanan tiket ini (kuota kursi dikembalikan)?'
    : 'Tolak pembayaran dan BATALKAN pesanan ini (stok dikembalikan)? Jika hanya ingin meminta pembeli mengunggah ulang bukti transfer tanpa membatalkan pesanan, gunakan tombol "Minta Upload Ulang".';
  if (!confirm(confirmMsg)) return;

  try {
    const res = await adminFetch('/api/orders', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: orderId, status: 'cancelled' })
    });

    if (res.ok) {
      showToast(isNobar ? '❌ Pembayaran tiket ditolak. Pesanan tiket dibatalkan.' : '❌ Pembayaran ditolak. Pesanan dibatalkan.');
      closeOrderModal();
      renderOrders(currentOrderFilter);
      renderDashboard();
      if (document.getElementById('tab-nobar')?.classList.contains('active') || isNobarAdmin) {
        loadAdminNobar();
      }
    }
  } catch (err) {
    showToast('❌ Error: ' + err.message);
  }
}

async function requestReuploadInitial(orderId) {
  const note = prompt(
    'Masukkan alasan / catatan untuk pembeli (stok pesanan tetap aman & pembeli bisa upload ulang di halaman Profil):',
    'Bukti transfer kurang jelas atau nominal belum sesuai. Mohon unggah ulang screenshot bukti transfer yang benar.'
  );
  if (note === null) return;

  try {
    const res = await adminFetch('/api/orders', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: orderId,
        status: 'pending',
        paymentAction: 'request_reupload_initial',
        actionNote: note.trim()
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Gagal meminta upload ulang');

    showToast('🔄 Permintaan upload ulang dikirim ke pembeli!');
    await viewOrder(orderId);
    renderOrders(currentOrderFilter);
  } catch (err) {
    showToast('❌ Error: ' + err.message);
  }
}

async function verifyPelunasan(orderId, isManualCod = false) {
  const msg = isManualCod
    ? 'Tandai pesanan DP 50% ini sudah LUNAS 100% secara manual (COD / Tunai)?'
    : 'Verifikasi bukti pelunasan sisa 50% ini dan nyatakan pesanan LUNAS 100%?';
  if (!confirm(msg)) return;

  try {
    const res = await adminFetch('/api/orders', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: orderId,
        paymentAction: 'verify_pelunasan',
        actionNote: isManualCod ? 'Pelunasan COD / Tunai dikonfirmasi manual oleh admin' : ''
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Gagal memverifikasi pelunasan');

    showToast('✅ Pelunasan terverifikasi! Pesanan kini Lunas 100%.');
    await viewOrder(orderId);
    renderOrders(currentOrderFilter);
  } catch (err) {
    showToast('❌ Error: ' + err.message);
  }
}

async function rejectPelunasan(orderId) {
  const note = prompt(
    'Masukkan catatan untuk pembeli agar mengunggah ulang bukti pelunasan sisa 50%:',
    'Bukti pelunasan sisa 50% kurang jelas atau nominal belum sesuai. Mohon unggah ulang.'
  );
  if (note === null) return;

  try {
    const res = await adminFetch('/api/orders', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: orderId,
        paymentAction: 'reject_pelunasan',
        actionNote: note.trim()
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Gagal menolak bukti pelunasan');

    showToast('⚠️ Bukti pelunasan ditolak. Pembeli diminta upload ulang.');
    await viewOrder(orderId);
    renderOrders(currentOrderFilter);
  } catch (err) {
    showToast('❌ Error: ' + err.message);
  }
}

function closeOrderModal() {
  document.getElementById('orderModal').classList.remove('show');
  const delModalBtn = document.getElementById('deleteOrderModalBtn');
  if (delModalBtn) {
    delModalBtn.style.display = 'none';
    delModalBtn.onclick = null;
  }
}

async function deleteOrder(id, fromModal = false) {
  const isNobar = Boolean(document.getElementById('tab-nobar')?.classList.contains('active') || isNobarAdmin || (adminNobarData && adminNobarData.attendees?.some(a => a.orderId === id)));
  const msg = isNobar
    ? `Apakah Anda yakin ingin MENGHAPUS pesanan tiket ${id} secara permanen? (Kuota kursi akan dikembalikan & urutan invoice disinkronkan)`
    : `Apakah Anda yakin ingin menghapus pesanan ${id} secara permanen?`;
  if (!confirm(msg)) return;
  try {
    await Orders.delete(id);
    showToast('🗑 Pesanan ' + id + ' berhasil dihapus');
    if (fromModal) closeOrderModal();
    if (!isNobarAdmin) {
      renderOrders(currentOrderFilter);
      renderDashboard();
    }
    if (document.getElementById('tab-nobar')?.classList.contains('active') || isNobarAdmin) {
      await loadAdminNobar();
    }
  } catch (e) {
    showToast('⚠ Gagal menghapus: ' + e.message);
  }
}

async function deleteAllNobarOrders() {
  if (isNobarAdmin) return;
  const count = (adminNobarData && Array.isArray(adminNobarData.attendees)) ? adminNobarData.attendees.length : 0;
  if (count === 0) {
    showToast('ℹ️ Belum ada pesanan tiket Nobar pada event ini untuk dihapus.');
    return;
  }
  const targetEvId = selectedAdminNobarEventId || (adminNobarData.config && adminNobarData.config.eventId) || 'nobar-event-1';
  const targetEvName = targetEvId === 'all'
    ? 'SEMUA EVENT (TERMASUK ARSIP LAMA)'
    : ((adminNobarData.viewedConfig && adminNobarData.viewedConfig.eventTitle) || targetEvId);

  if (!confirm(`⚠️ Yakin ingin MENGHAPUS ${count} pesanan tiket pada "${targetEvName}" secara permanen?\n\nArsip event lainnya TIDAK akan ikut terhapus.`)) {
    return;
  }
  try {
    const res = await adminFetch('/api/nobar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_event_orders', eventId: targetEvId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal menghapus pesanan event ini');
    showToast('🗑 ' + (data.message || 'Pesanan tiket pada event ini berhasil dihapus!'));
    if (!isNobarAdmin) {
      renderOrders(currentOrderFilter);
      renderDashboard();
    }
    await loadAdminNobar(targetEvId);
  } catch (e) {
    showToast('⚠ Gagal menghapus tiket: ' + e.message);
  }
}

// ── SETTINGS ──
function triggerFilePicker(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.click();
}

let adminVouchers = [];
let editingVoucherCode = null;

function formatVoucherValue(voucher) {
  if (voucher.type === 'percent') {
    return `${voucher.value}%`;
  }
  return formatPrice(voucher.value);
}

function formatVoucherDateRange(voucher) {
  const start = voucher.startsAt ? new Date(voucher.startsAt).toLocaleString('id-ID') : 'Langsung aktif';
  const end = voucher.expiresAt ? new Date(voucher.expiresAt).toLocaleString('id-ID') : 'Tanpa batas';
  return `${start}<br><span style="color:var(--text-muted)">s/d ${end}</span>`;
}

function voucherIsCurrentlyActive(voucher) {
  if (voucher.isActive === false) return false;
  const now = Date.now();
  const startsAt = voucher.startsAt ? new Date(voucher.startsAt).getTime() : null;
  const expiresAt = voucher.expiresAt ? new Date(voucher.expiresAt).getTime() : null;
  if (startsAt && startsAt > now) return false;
  if (expiresAt && expiresAt < now) return false;
  return true;
}

function resetVoucherForm() {
  editingVoucherCode = null;
  document.getElementById('voucherCode').value = '';
  document.getElementById('voucherCode').readOnly = false;
  document.getElementById('voucherLabel').value = '';
  document.getElementById('voucherType').value = 'percent';
  document.getElementById('voucherValue').value = '';
  document.getElementById('voucherMinPurchase').value = '';
  document.getElementById('voucherMaxDiscount').value = '';
  document.getElementById('voucherMaxUses').value = '';
  document.getElementById('voucherStartsAt').value = '';
  document.getElementById('voucherExpiresAt').value = '';
  document.getElementById('voucherDescription').value = '';
  document.getElementById('voucherOncePerUser').checked = true;
  document.getElementById('voucherIsActive').checked = true;
  document.getElementById('saveVoucherBtn').textContent = 'Simpan Voucher';
  toggleVoucherTypeHint();
}

function toggleVoucherTypeHint() {
  const type = document.getElementById('voucherType').value;
  const hint = document.getElementById('voucherTypeHint');
  hint.textContent = type === 'percent'
    ? 'Tipe persen menghitung diskon dari subtotal belanja.'
    : 'Tipe nominal memotong total dengan jumlah rupiah tetap.';
}

function populateVoucherForm(code) {
  const voucher = adminVouchers.find(item => item.code === code);
  if (!voucher) return;

  editingVoucherCode = voucher.code;
  document.getElementById('voucherCode').value = voucher.code;
  document.getElementById('voucherCode').readOnly = true;
  document.getElementById('voucherLabel').value = voucher.label || '';
  document.getElementById('voucherType').value = voucher.type || 'percent';
  document.getElementById('voucherValue').value = voucher.value || '';
  document.getElementById('voucherMinPurchase').value = voucher.minPurchase || '';
  document.getElementById('voucherMaxDiscount').value = voucher.maxDiscount || '';
  document.getElementById('voucherMaxUses').value = voucher.maxUses != null ? voucher.maxUses : '';
  document.getElementById('voucherStartsAt').value = voucher.startsAt ? new Date(voucher.startsAt).toISOString().slice(0, 16) : '';
  document.getElementById('voucherExpiresAt').value = voucher.expiresAt ? new Date(voucher.expiresAt).toISOString().slice(0, 16) : '';
  document.getElementById('voucherDescription').value = voucher.description || '';
  document.getElementById('voucherOncePerUser').checked = Boolean(voucher.oncePerUser);
  document.getElementById('voucherIsActive').checked = voucher.isActive !== false;
  document.getElementById('saveVoucherBtn').textContent = 'Update Voucher';
  toggleVoucherTypeHint();
}

function renderVouchers() {
  const tbody = document.getElementById('voucherTableBody');
  if (!tbody) return;

  if (!adminVouchers.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:2rem">Belum ada voucher. Tambahkan voucher pertamamu!</td></tr>';
    return;
  }

  tbody.innerHTML = adminVouchers.map(voucher => {
    const safeVCode = escapeHtml(voucher.code);
    const usedCount = Number(voucher.usedCount) || 0;
    const hasQuota = voucher.maxUses != null;
    const isQuotaFull = Boolean(voucher.isQuotaFull || (hasQuota && usedCount >= Number(voucher.maxUses)));
    const quotaHtml = hasQuota
      ? `<div style="font-size:0.82rem;font-weight:700;color:${isQuotaFull ? '#f87171' : '#4ade80'}">${usedCount} / ${voucher.maxUses} terpakai</div>`
      : `<div style="font-size:0.8rem;color:var(--text-muted)"><strong style="color:var(--white)">${usedCount}x</strong> terpakai (Tanpa batas)</div>`;
    const perUserHtml = voucher.oncePerUser
      ? '<span style="display:inline-block;margin-top:3px;font-size:0.7rem;padding:2px 7px;border-radius:10px;background:rgba(41,182,246,0.14);color:var(--aqua);border:1px solid rgba(41,182,246,0.3);">🔒 1x / Akun</span>'
      : '<span style="display:inline-block;margin-top:3px;font-size:0.7rem;padding:2px 7px;border-radius:10px;background:rgba(148,163,184,0.12);color:var(--text-muted);">♾️ Bebas / Akun</span>';

    const statusHtml = !voucherIsCurrentlyActive(voucher)
      ? '<span class="status-badge status-pending">Nonaktif</span>'
      : isQuotaFull
        ? '<span class="status-badge status-cancelled">Kuota Habis</span>'
        : '<span class="status-badge status-paid">Aktif</span>';

    return `
<tr style="border-bottom:1px solid var(--card-border)">
  <td style="font-family:monospace;color:var(--aqua);font-weight:700">${safeVCode}</td>
  <td>
    <div style="color:var(--white);font-weight:700">${escapeHtml(voucher.label)}</div>
    <div style="font-size:0.8rem;color:var(--text-muted)">${formatVoucherValue(voucher)}${voucher.description ? ` • ${escapeHtml(voucher.description)}` : ''}</div>
  </td>
  <td>${voucher.minPurchase ? formatPrice(voucher.minPurchase) : 'Tidak ada'}</td>
  <td>${quotaHtml}${perUserHtml}</td>
  <td>${statusHtml}</td>
  <td style="font-size:0.8rem">${formatVoucherDateRange(voucher)}</td>
  <td>
    <div class="action-btns">
      <button class="btn-edit" data-vcode="${safeVCode}" onclick="populateVoucherForm(this.dataset.vcode)">✏ Edit</button>
      <button class="btn-del" data-vcode="${safeVCode}" onclick="deleteVoucher(this.dataset.vcode)">🗑</button>
    </div>
  </td>
</tr>
  `;
  }).join('');
}

async function loadVouchers() {
  try {
    const res = await adminFetch('/api/vouchers');
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memuat voucher');
    }
    adminVouchers = (data.vouchers || []).sort((a, b) => a.code.localeCompare(b.code));
    renderVouchers();
  } catch (err) {
    console.error('Gagal load vouchers:', err);
    showToast('❌ ' + err.message);
  }
}

async function saveVoucher() {
  const code = document.getElementById('voucherCode').value.trim().toUpperCase();
  const payload = {
    code,
    label: document.getElementById('voucherLabel').value.trim(),
    type: document.getElementById('voucherType').value,
    value: parseInt(document.getElementById('voucherValue').value, 10),
    minPurchase: parseInt(document.getElementById('voucherMinPurchase').value, 10) || 0,
    maxDiscount: document.getElementById('voucherMaxDiscount').value.trim(),
    maxUses: document.getElementById('voucherMaxUses').value.trim(),
    oncePerUser: document.getElementById('voucherOncePerUser').checked,
    startsAt: document.getElementById('voucherStartsAt').value || null,
    expiresAt: document.getElementById('voucherExpiresAt').value || null,
    description: document.getElementById('voucherDescription').value.trim(),
    isActive: document.getElementById('voucherIsActive').checked
  };

  if (!payload.code || !payload.label || !payload.value) {
    showToast('⚠ Kode, label, dan nilai voucher wajib diisi');
    return;
  }

  const btn = document.getElementById('saveVoucherBtn');
  const initialText = btn.textContent;
  btn.disabled = true;
  btn.textContent = editingVoucherCode ? 'Mengupdate...' : 'Menyimpan...';

  try {
    const method = editingVoucherCode ? 'PUT' : 'POST';
    const res = await adminFetch('/api/vouchers', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyimpan voucher');
    }

    showToast(`✅ Voucher ${payload.code} berhasil ${editingVoucherCode ? 'diperbarui' : 'ditambahkan'}`);
    resetVoucherForm();
    await loadVouchers();
  } catch (err) {
    showToast('❌ ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = initialText;
  }
}

async function deleteVoucher(code) {
  if (!confirm(`Hapus voucher ${code}?`)) return;

  try {
    const res = await adminFetch(`/api/vouchers?code=${encodeURIComponent(code)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menghapus voucher');
    }
    if (editingVoucherCode === code) {
      resetVoucherForm();
    }
    showToast(`🗑 Voucher ${code} dihapus`);
    await loadVouchers();
  } catch (err) {
    showToast('❌ ' + err.message);
  }
}

async function changeAdminPassword() {
  const currentPassword = document.getElementById('adminCurrentPassword').value;
  const newPassword = document.getElementById('adminNewPassword').value;
  const confirmPassword = document.getElementById('adminConfirmPassword').value;
  const btn = document.getElementById('changeAdminPasswordBtn');

  if (!currentPassword || !newPassword || !confirmPassword) {
    showToast('⚠ Semua field password wajib diisi');
    return;
  }

  if (newPassword.length < 8) {
    showToast('⚠ Password baru minimal 8 karakter');
    return;
  }

  if (newPassword !== confirmPassword) {
    showToast('⚠ Konfirmasi password baru tidak cocok');
    return;
  }

  const initialLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';

  try {
    const res = await adminFetch('/api/admin-change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || 'Gagal mengubah password admin');
    }

    document.getElementById('adminCurrentPassword').value = '';
    document.getElementById('adminNewPassword').value = '';
    document.getElementById('adminConfirmPassword').value = '';
    showToast('✅ Password admin berhasil diperbarui');
  } catch (error) {
    showToast('❌ ' + error.message);
  } finally {
    btn.disabled = false;
    btn.textContent = initialLabel;
  }
}

async function loadSettings() {
  if (isNobarAdmin) return;
  try {
    const res = await fetch('/api/settings');
    const data = await res.json();
    if (data.hero_image) {
      document.getElementById('heroImageUrl').value = data.hero_image;
      document.getElementById('heroImagePreview').src = data.hero_image;
      document.getElementById('heroImagePreview').style.display = 'block';
    }
    await Promise.all([loadVouchers(), loadNobarAdminAccounts()]);
  } catch (err) {
    console.error('Gagal load settings:', err);
  }
}

// ── KELOLA AKUN ADMIN NOBAR (SUPERADMIN ONLY) ──
let nobarAdminAccountsCache = [];

function openNobarAccountsSettings() {
  if (isNobarAdmin) return;
  showTab('settings').then(() => {
    const el = document.getElementById('nobarAdminAccountsCard');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

async function loadNobarAdminAccounts() {
  if (isNobarAdmin) return;
  const tbody = document.getElementById('nobarAdminAccountsTableBody');
  if (!tbody) return;
  try {
    const res = await adminFetch('/api/admin-accounts?t=' + Date.now());
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Gagal memuat akun panitia');
    nobarAdminAccountsCache = Array.isArray(data.accounts) ? data.accounts : [];
    renderNobarAdminAccountsTable(nobarAdminAccountsCache);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#f87171;padding:1rem;">${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderNobarAdminAccountsTable(accounts) {
  const tbody = document.getElementById('nobarAdminAccountsTableBody');
  if (!tbody) return;
  if (!accounts.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:1.25rem;">Belum ada akun Panitia / Admin Nobar. Tambahkan lewat formulir di atas bila diperlukan.</td></tr>';
    return;
  }
  tbody.innerHTML = accounts.map(acc => {
    const isActive = String(acc.status || '').toLowerCase() === 'active';
    const lastLoginText = acc.last_login
      ? new Date(acc.last_login).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'Belum pernah login';
    return `
      <tr>
        <td><strong style="color:var(--white);">${escapeHtml(acc.username)}</strong></td>
        <td><span style="display:inline-block;padding:3px 10px;border-radius:12px;background:rgba(41,182,246,0.14);border:1px solid rgba(41,182,246,0.35);color:var(--aqua);font-size:0.76rem;font-weight:700;">Nobar Only</span></td>
        <td>
          ${isActive
        ? '<span style="display:inline-block;padding:3px 10px;border-radius:12px;background:rgba(34,197,94,0.16);border:1px solid rgba(34,197,94,0.4);color:#4ade80;font-size:0.76rem;font-weight:700;">● Aktif</span>'
        : '<span style="display:inline-block;padding:3px 10px;border-radius:12px;background:rgba(248,113,113,0.15);border:1px solid rgba(248,113,113,0.4);color:#f87171;font-size:0.76rem;font-weight:700;">⏸ Nonaktif</span>'}
        </td>
        <td style="font-size:0.82rem;color:var(--text-muted);">${escapeHtml(lastLoginText)}</td>
        <td>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
            <button type="button" class="btn-secondary" data-id="${acc.id}" onclick="openNobarAdminPwdModal(this.dataset.id)" style="padding:0.35rem 0.7rem;font-size:0.78rem;border-color:rgba(41,182,246,0.45);color:var(--aqua);">🔑 Ganti Password</button>
            <button type="button" class="btn-secondary" data-id="${acc.id}" data-next="${isActive ? 'inactive' : 'active'}" onclick="toggleNobarAdminStatus(this.dataset.id, this.dataset.next)" style="padding:0.35rem 0.7rem;font-size:0.78rem;border-color:${isActive ? 'rgba(250,204,21,0.45)' : 'rgba(34,197,94,0.45)'};color:${isActive ? '#fde047' : '#4ade80'};">${isActive ? '⏸ Nonaktifkan' : '▶ Aktifkan'}</button>
            <button type="button" class="btn-secondary" data-id="${acc.id}" onclick="deleteNobarAdminAccount(this.dataset.id)" style="padding:0.35rem 0.7rem;font-size:0.78rem;border-color:rgba(248,113,113,0.45);color:#f87171;">🗑 Hapus</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

async function createNobarAdminAccount() {
  const usernameEl = document.getElementById('newNobarAdminUsername');
  const passwordEl = document.getElementById('newNobarAdminPassword');
  const btn = document.getElementById('createNobarAdminBtn');
  const username = (usernameEl.value || '').trim();
  const password = passwordEl.value || '';

  if (!username || username.length < 3) {
    showToast('⚠ Username panitia minimal 3 karakter');
    return;
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
    showToast('⚠ Username hanya boleh huruf, angka, titik, _ atau -');
    return;
  }
  if (password.length < 8) {
    showToast('⚠ Password minimal 8 karakter');
    return;
  }

  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';
  try {
    const res = await adminFetch('/api/admin-accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Gagal menambah akun panitia');
    usernameEl.value = '';
    passwordEl.value = '';
    showToast('✅ ' + (data.message || 'Akun Admin Nobar ditambahkan'));
    await loadNobarAdminAccounts();
  } catch (err) {
    showToast('❌ ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
}

function openNobarAdminPwdModal(id) {
  const acc = nobarAdminAccountsCache.find(a => String(a.id) === String(id));
  if (!acc) return;
  document.getElementById('nobarPwdTargetId').value = acc.id;
  document.getElementById('nobarPwdTargetUsername').textContent = acc.username;
  document.getElementById('nobarResetNewPassword').value = '';
  document.getElementById('nobarResetConfirmPassword').value = '';
  document.getElementById('nobarAdminPwdModal').classList.add('show');
}

function closeNobarAdminPwdModal() {
  document.getElementById('nobarAdminPwdModal').classList.remove('show');
}

async function submitNobarAdminPasswordReset() {
  const id = document.getElementById('nobarPwdTargetId').value;
  const newPassword = document.getElementById('nobarResetNewPassword').value || '';
  const confirmPassword = document.getElementById('nobarResetConfirmPassword').value || '';
  const btn = document.getElementById('saveNobarAdminPwdBtn');

  if (newPassword.length < 8) {
    showToast('⚠ Password baru minimal 8 karakter');
    return;
  }
  if (newPassword !== confirmPassword) {
    showToast('⚠ Konfirmasi password tidak cocok');
    return;
  }

  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';
  try {
    const res = await adminFetch('/api/admin-accounts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, newPassword })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Gagal memperbarui password');
    closeNobarAdminPwdModal();
    showToast('✅ ' + (data.message || 'Password panitia diperbarui'));
    await loadNobarAdminAccounts();
  } catch (err) {
    showToast('❌ ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
}

async function toggleNobarAdminStatus(id, nextStatus) {
  const acc = nobarAdminAccountsCache.find(a => String(a.id) === String(id));
  const label = acc ? acc.username : id;
  const verb = nextStatus === 'active' ? 'mengaktifkan' : 'menonaktifkan';
  if (!confirm(`Yakin ingin ${verb} akun Panitia "${label}"?`)) return;

  try {
    const res = await adminFetch('/api/admin-accounts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: nextStatus })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Gagal mengubah status akun');
    showToast('✅ ' + (data.message || 'Status akun diperbarui'));
    await loadNobarAdminAccounts();
  } catch (err) {
    showToast('❌ ' + err.message);
  }
}

async function deleteNobarAdminAccount(id) {
  const acc = nobarAdminAccountsCache.find(a => String(a.id) === String(id));
  const label = acc ? acc.username : id;
  if (!confirm(`Hapus permanen akun Panitia "${label}"? Akun ini tidak akan bisa login lagi.`)) return;

  try {
    const res = await adminFetch('/api/admin-accounts?id=' + encodeURIComponent(id), {
      method: 'DELETE'
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Gagal menghapus akun');
    showToast('🗑 ' + (data.message || 'Akun panitia dihapus'));
    await loadNobarAdminAccounts();
  } catch (err) {
    showToast('❌ ' + err.message);
  }
}

let cropper;

function previewHeroImage(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  if (file.size > 8 * 1024 * 1024) { showToast('Ukuran maksimal 8MB!'); return; }

  const reader = new FileReader();
  reader.onload = e => {
    // Tampilkan modal crop
    const cropperModal = document.getElementById('cropperModal');
    const image = document.getElementById('cropperImage');

    image.src = e.target.result;
    cropperModal.classList.add('show');

    // Hapus instance cropper lama jika ada
    if (cropper) { cropper.destroy(); }

    // Inisialisasi Cropper baru
    cropper = new Cropper(image, {
      aspectRatio: 1, // Bikin kotak supaya pas di lingkaran
      viewMode: 1,
      autoCropArea: 1,
      background: false
    });

    // Reset input biar bisa masukin file yang sama ulang
    input.value = '';
  };
  reader.readAsDataURL(file);
}

function closeCropperModal() {
  document.getElementById('cropperModal').classList.remove('show');
  if (cropper) {
    cropper.destroy();
    cropper = null;
  }
}

function applyCrop() {
  if (!cropper) return;

  // Dapatkan gambar hasil crop dari canvas (resolusi medium biar ga kegedean nyimpennya di database)
  const canvas = cropper.getCroppedCanvas({
    width: 600,
    height: 600,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high'
  });

  // Ubah ke base64 JPEG
  const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.85);

  document.getElementById('heroImagePreview').src = croppedDataUrl;
  document.getElementById('heroImagePreview').style.display = 'block';
  document.getElementById('heroImageUrl').value = croppedDataUrl;

  closeCropperModal();
  showToast('✓ Crop diterapkan! Klik Set Foto & Simpan untuk menyimpan permanen.');
}

async function saveHeroImage() {
  const hero_image = document.getElementById('heroImageUrl').value;
  if (!hero_image) { showToast('Pilih foto terlebih dahulu!'); return; }

  try {
    const res = await adminFetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hero_image })
    });
    if (!res.ok) throw new Error('Gagal simpan foto');
    const data = await res.json();
    if (data.hero_image) {
      document.getElementById('heroImageUrl').value = data.hero_image;
      document.getElementById('heroImagePreview').src = data.hero_image;
    }
    showToast('✓ Foto profil utama berhasil diperbarui!');
  } catch (err) {
    showToast('❌ Gagal: ' + err.message);
  }
}

// ── SALES REPORT ──
const monthNames = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
let currentReportData = null;

async function loadSalesReport(month, clickedBtn) {
  const year = new Date().getFullYear();
  const btnSelector = document.querySelectorAll('#tab-sales-report .stat-card:first-child button');

  // Highlight selected month cleanly
  btnSelector.forEach(btn => {
    btn.style.background = 'transparent';
    btn.style.borderColor = 'var(--card-border)';
    btn.style.color = 'var(--text-muted)';
  });
  const activeBtn = clickedBtn || (typeof event !== 'undefined' && event ? event.target : null);
  if (activeBtn) {
    activeBtn.style.background = 'rgba(41, 182, 246, 0.2)';
    activeBtn.style.borderColor = 'var(--aqua)';
    activeBtn.style.color = 'var(--white)';
  }

  showToast('⏳ Loading laporan...');

  try {
    const res = await adminFetch(`/api/sales-report?month=${month}&year=${year}`);
    if (!res.ok) throw new Error('Gagal load laporan');

    const data = await res.json();
    currentReportData = { ...data, month };

    // Hide empty state, show report
    document.getElementById('reportEmpty').style.display = 'none';
    document.getElementById('reportSummary').style.display = 'grid';
    document.getElementById('reportTableContainer').style.display = 'block';

    // Update summary
    const monthData = data.monthly[month];
    const monthTotal = Object.values(monthData || {}).reduce((sum, p) => sum + (p.revenue || 0), 0);
    const itemsTotal = Object.values(monthData || {}).reduce((sum, p) => sum + (p.quantity || 0), 0);
    const productCount = Object.keys(monthData || {}).length;

    document.getElementById('reportMonthTotal').innerText = formatCurrency(monthTotal);
    document.getElementById('reportItemsTotal').innerText = itemsTotal;
    document.getElementById('reportProductCount').innerText = productCount;

    // Render table
    const tbody = document.getElementById('reportTableBody');
    tbody.innerHTML = '';

    Object.values(monthData || {}).forEach(product => {
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid var(--card-border)';
      tr.innerHTML = `
    <td style="padding:1rem;color:var(--white)">${escapeHtml(product.name)}</td>
    <td style="padding:1rem;text-align:center;color:var(--aqua);font-weight:700">${parseInt(product.quantity, 10) || 0}</td>
    <td style="padding:1rem;text-align:right;color:#86efac;font-weight:700">${formatCurrency(product.revenue)}</td>
  `;
      tbody.appendChild(tr);
    });

    if (productCount === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="padding:2rem;text-align:center;color:var(--text-muted)">Tidak ada penjualan di bulan ini</td></tr>';
    }

    showToast(`✅ Laporan ${monthNames[month]} dimuat (${productCount} produk)`);
  } catch (err) {
    console.error(err);
    showToast('❌ Error: ' + err.message);
  }
}

function formatCurrency(amount) {
  return 'Rp ' + Math.round(amount).toLocaleString('id-ID');
}

async function downloadReportCSV() {
  if (!currentReportData) {
    showToast('⚠ Load laporan terlebih dahulu!');
    return;
  }

  const month = currentReportData.month;
  const year = currentReportData.year || new Date().getFullYear();
  const monthData = currentReportData.monthly[month];

  let csv = `LAPORAN PENJUALAN - ${monthNames[month]} ${year}\n`;
  csv += `Generated: ${new Date().toLocaleString('id-ID')}\n`;
  csv += `\nNama Produk,Kuantitas,Total Harga\n`;

  let grandTotal = 0;
  Object.values(monthData || {}).forEach(product => {
    csv += `"${product.name}",${product.quantity},${product.revenue}\n`;
    grandTotal += product.revenue;
  });

  csv += `\nTOTAL,${Object.values(monthData || {}).reduce((sum, p) => sum + p.quantity, 0)},${grandTotal}\n`;

  // Download
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `laporan-${monthNames[month]}-${year}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast('✅ CSV berhasil diunduh!');
}

async function downloadReportExcel() {
  if (!currentReportData) {
    showToast('⚠ Load laporan terlebih dahulu!');
    return;
  }

  showToast('⏳ Generating Excel file...');

  // For now, download as CSV with Excel extension
  // For true Excel format, implement with xlsx library later
  const month = currentReportData.month;
  const year = currentReportData.year || new Date().getFullYear();
  const monthData = currentReportData.monthly[month];

  // Tab-separated format also opens nicely in Excel
  let tsv = `Laporan Penjualan - ${monthNames[month]} ${year}\n`;
  tsv += `Generated: ${new Date().toLocaleString('id-ID')}\n`;
  tsv += `\nNama Produk\tKuantitas\tTotal Harga\n`;

  let grandTotal = 0;
  Object.values(monthData || {}).forEach(product => {
    tsv += `${product.name}\t${product.quantity}\t${product.revenue}\n`;
    grandTotal += product.revenue;
  });

  tsv += `\nTOTAL\t${Object.values(monthData || {}).reduce((sum, p) => sum + p.quantity, 0)}\t${grandTotal}\n`;

  const blob = new Blob([tsv], { type: 'text/plain;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `laporan-${monthNames[month]}-${year}.xlsx`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast('✅ Excel berhasil diunduh!');
}
