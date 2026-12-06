/**
 * Daftar Provinsi, Kota/Kabupaten, dan Estimasi Tarif JNE Reguler (dari Jakarta Timur)
 * Digunakan bersama oleh checkout.html & profile.html.
 * Sinkron 100% dengan api/_lib/shipping-rates.js.
 */
(function (global) {
  const AIKA_SHIPPING_REGIONS = {
    'DKI Jakarta': [
      { name: 'Jakarta Pusat', cost: 10000 },
      { name: 'Jakarta Utara', cost: 10000 },
      { name: 'Jakarta Barat', cost: 10000 },
      { name: 'Jakarta Selatan', cost: 10000 },
      { name: 'Jakarta Timur', cost: 10000 },
      { name: 'Kepulauan Seribu', cost: 20000 }
    ],
    'Banten': [
      { name: 'Kota Tangerang', cost: 10000 },
      { name: 'Kota Tangerang Selatan', cost: 10000 },
      { name: 'Kab. Tangerang', cost: 11000 },
      { name: 'Kota Serang', cost: 12000 },
      { name: 'Kota Cilegon', cost: 12000 },
      { name: 'Kab. Serang', cost: 12000 },
      { name: 'Kab. Lebak', cost: 13000 },
      { name: 'Kab. Pandeglang', cost: 13000 }
    ],
    'Jawa Barat': [
      { name: 'Kota Bekasi', cost: 10000 },
      { name: 'Kab. Bekasi', cost: 11000 },
      { name: 'Kota Depok', cost: 10000 },
      { name: 'Kota Bogor', cost: 10000 },
      { name: 'Kab. Bogor', cost: 11000 },
      { name: 'Kota Bandung', cost: 12000 },
      { name: 'Kab. Bandung', cost: 14000 },
      { name: 'Kab. Bandung Barat', cost: 14000 },
      { name: 'Kota Cimahi', cost: 12000 },
      { name: 'Kota Cirebon', cost: 12000 },
      { name: 'Kab. Cirebon', cost: 14000 },
      { name: 'Kab. Karawang', cost: 12000 },
      { name: 'Kab. Purwakarta', cost: 12000 },
      { name: 'Kab. Subang', cost: 14000 },
      { name: 'Kota Sukabumi', cost: 12000 },
      { name: 'Kab. Sukabumi', cost: 14000 },
      { name: 'Kab. Cianjur', cost: 14000 },
      { name: 'Kab. Garut', cost: 15000 },
      { name: 'Kota Tasikmalaya', cost: 15000 },
      { name: 'Kab. Tasikmalaya', cost: 16000 },
      { name: 'Kab. Indramayu', cost: 14000 },
      { name: 'Kab. Sumedang', cost: 14000 },
      { name: 'Kab. Majalengka', cost: 14000 },
      { name: 'Kab. Kuningan', cost: 15000 },
      { name: 'Kab. Ciamis', cost: 16000 },
      { name: 'Kota Banjar', cost: 16000 },
      { name: 'Kota / Kab. Lainnya (Jawa Barat)', cost: 15000 }
    ],
    'DI Yogyakarta': [
      { name: 'Kota Yogyakarta', cost: 18000 },
      { name: 'Kab. Sleman', cost: 18000 },
      { name: 'Kab. Bantul', cost: 18000 },
      { name: 'Kab. Kulon Progo', cost: 19000 },
      { name: 'Kab. Gunungkidul', cost: 19000 }
    ],
    'Jawa Tengah': [
      { name: 'Kota Semarang', cost: 19000 },
      { name: 'Kab. Semarang', cost: 19000 },
      { name: 'Kota Surakarta (Solo)', cost: 19000 },
      { name: 'Kab. Banyumas', cost: 20000 },
      { name: 'Kota Tegal', cost: 16000 },
      { name: 'Kota Pekalongan', cost: 17000 },
      { name: 'Kota Magelang', cost: 19000 },
      { name: 'Kab. Magelang', cost: 20000 },
      { name: 'Kota Salatiga', cost: 19000 },
      { name: 'Kab. Klaten', cost: 19000 },
      { name: 'Kab. Sukoharjo', cost: 19000 },
      { name: 'Kab. Karanganyar', cost: 20000 },
      { name: 'Kab. Cilacap', cost: 20000 },
      { name: 'Kab. Kebumen', cost: 20000 },
      { name: 'Kab. Kudus', cost: 20000 },
      { name: 'Kab. Jepara', cost: 20000 },
      { name: 'Kab. Pati', cost: 20000 },
      { name: 'Kab. Pemalang', cost: 17000 },
      { name: 'Kab. Brebes', cost: 16000 },
      { name: 'Kab. Purbalingga', cost: 20000 },
      { name: 'Kab. Wonosobo', cost: 20000 },
      { name: 'Kab. Boyolali', cost: 19000 },
      { name: 'Kota / Kab. Lainnya (Jawa Tengah)', cost: 20000 }
    ],
    'Jawa Timur': [
      { name: 'Kota Surabaya', cost: 20000 },
      { name: 'Kab. Sidoarjo', cost: 21000 },
      { name: 'Kota Malang', cost: 21000 },
      { name: 'Kab. Malang', cost: 22000 },
      { name: 'Kota Batu', cost: 22000 },
      { name: 'Kab. Gresik', cost: 21000 },
      { name: 'Kota Kediri', cost: 22000 },
      { name: 'Kab. Kediri', cost: 23000 },
      { name: 'Kota Mojokerto', cost: 21000 },
      { name: 'Kab. Mojokerto', cost: 22000 },
      { name: 'Kab. Jember', cost: 23000 },
      { name: 'Kab. Banyuwangi', cost: 25000 },
      { name: 'Kota Madiun', cost: 21000 },
      { name: 'Kota Blitar', cost: 22000 },
      { name: 'Kota Pasuruan', cost: 21000 },
      { name: 'Kota Probolinggo', cost: 22000 },
      { name: 'Kab. Lamongan', cost: 22000 },
      { name: 'Kab. Tuban', cost: 23000 },
      { name: 'Kab. Bojonegoro', cost: 23000 },
      { name: 'Kab. Jombang', cost: 22000 },
      { name: 'Kab. Tulungagung', cost: 23000 },
      { name: 'Kab. Ponorogo', cost: 23000 },
      { name: 'Kab. Nganjuk', cost: 22000 },
      { name: 'Kota / Kab. Lainnya (Jawa Timur)', cost: 23000 }
    ],
    'Bali': [
      { name: 'Kota Denpasar', cost: 28000 },
      { name: 'Kab. Badung', cost: 28000 },
      { name: 'Kab. Gianyar', cost: 30000 },
      { name: 'Kab. Tabanan', cost: 30000 },
      { name: 'Kab. Buleleng', cost: 32000 },
      { name: 'Kota / Kab. Lainnya (Bali)', cost: 32000 }
    ],
    'Lampung': [
      { name: 'Kota Bandar Lampung', cost: 22000 },
      { name: 'Kota Metro', cost: 24000 },
      { name: 'Kab. Lampung Selatan', cost: 24000 },
      { name: 'Kota / Kab. Lainnya (Lampung)', cost: 26000 }
    ],
    'Sumatera Selatan': [
      { name: 'Kota Palembang', cost: 23000 },
      { name: 'Kota Prabumulih', cost: 26000 },
      { name: 'Kota Lubuklinggau', cost: 28000 },
      { name: 'Kota / Kab. Lainnya (Sumatera Selatan)', cost: 30000 }
    ],
    'Sumatera Barat': [
      { name: 'Kota Padang', cost: 35000 },
      { name: 'Kota Bukittinggi', cost: 38000 },
      { name: 'Kota Payakumbuh', cost: 38000 },
      { name: 'Kota / Kab. Lainnya (Sumatera Barat)', cost: 40000 }
    ],
    'Sumatera Utara': [
      { name: 'Kota Medan', cost: 37000 },
      { name: 'Kab. Deli Serdang', cost: 39000 },
      { name: 'Kota Binjai', cost: 39000 },
      { name: 'Kota Pematangsiantar', cost: 40000 },
      { name: 'Kota Tebing Tinggi', cost: 40000 },
      { name: 'Kota / Kab. Lainnya (Sumatera Utara)', cost: 42000 }
    ],
    'Riau & Kep. Riau': [
      { name: 'Kota Pekanbaru', cost: 34000 },
      { name: 'Kota Dumai', cost: 37000 },
      { name: 'Kota Batam', cost: 36000 },
      { name: 'Kota Tanjung Pinang', cost: 38000 },
      { name: 'Kota / Kab. Lainnya (Riau / Kepri)', cost: 40000 }
    ],
    'Aceh, Jambi, Bengkulu & Babel': [
      { name: 'Kota Banda Aceh', cost: 44000 },
      { name: 'Kota Lhokseumawe', cost: 46000 },
      { name: 'Kota Jambi', cost: 28000 },
      { name: 'Kota Bengkulu', cost: 30000 },
      { name: 'Kota Pangkal Pinang', cost: 28000 },
      { name: 'Kota / Kab. Lainnya (Aceh / Jambi / Bengkulu / Babel)', cost: 44000 }
    ],
    'Kalimantan Timur & Utara': [
      { name: 'Kota Balikpapan', cost: 42000 },
      { name: 'Kota Samarinda', cost: 43000 },
      { name: 'Kota Bontang', cost: 46000 },
      { name: 'Kota Tarakan', cost: 49000 },
      { name: 'Kota / Kab. Lainnya (Kaltim / Kaltara)', cost: 50000 }
    ],
    'Kalimantan Barat, Tengah & Selatan': [
      { name: 'Kota Pontianak', cost: 30000 },
      { name: 'Kota Singkawang', cost: 34000 },
      { name: 'Kota Palangka Raya', cost: 40000 },
      { name: 'Kota Banjarmasin', cost: 38000 },
      { name: 'Kota Banjarbaru', cost: 38000 },
      { name: 'Kota / Kab. Lainnya (Kalbar / Kalteng / Kalsel)', cost: 42000 }
    ],
    'Sulawesi Selatan & Barat': [
      { name: 'Kota Makassar', cost: 38000 },
      { name: 'Kota Parepare', cost: 44000 },
      { name: 'Kota Palopo', cost: 44000 },
      { name: 'Kab. Gowa', cost: 40000 },
      { name: 'Kota Mamuju', cost: 46000 },
      { name: 'Kota / Kab. Lainnya (Sulsel / Sulbar)', cost: 48000 }
    ],
    'Sulawesi Utara, Tengah, Tenggara & Gorontalo': [
      { name: 'Kota Manado', cost: 48000 },
      { name: 'Kota Bitung', cost: 50000 },
      { name: 'Kota Palu', cost: 48000 },
      { name: 'Kota Kendari', cost: 50000 },
      { name: 'Kota Gorontalo', cost: 50000 },
      { name: 'Kota / Kab. Lainnya (Sulawesi Lainnya)', cost: 55000 }
    ],
    'Nusa Tenggara (NTB & NTT)': [
      { name: 'Kota Mataram', cost: 34000 },
      { name: 'Kab. Lombok Barat', cost: 36000 },
      { name: 'Kota Bima', cost: 42000 },
      { name: 'Kota Kupang', cost: 54000 },
      { name: 'Kota / Kab. Lainnya (NTB / NTT)', cost: 55000 }
    ],
    'Maluku & Papua': [
      { name: 'Kota Ambon', cost: 65000 },
      { name: 'Kota Ternate', cost: 68000 },
      { name: 'Kota Jayapura', cost: 85000 },
      { name: 'Kota Sorong', cost: 78000 },
      { name: 'Kota Manokwari', cost: 85000 },
      { name: 'Kota Timika', cost: 90000 },
      { name: 'Kota / Kab. Lainnya (Maluku / Papua)', cost: 90000 }
    ]
  };

  function populateAikaProvinceSelect(selectEl, selectedProvince) {
    if (!selectEl) return;
    const prev = selectedProvince !== undefined ? String(selectedProvince || '') : String(selectEl.value || '');
    selectEl.innerHTML = '<option value="">-- Pilih Provinsi --</option>';
    Object.keys(AIKA_SHIPPING_REGIONS).forEach((prov) => {
      const opt = document.createElement('option');
      opt.value = prov;
      opt.textContent = prov;
      if (prev && prov.toLowerCase() === prev.toLowerCase()) opt.selected = true;
      selectEl.appendChild(opt);
    });
  }

  global.AIKA_SHIPPING_REGIONS = AIKA_SHIPPING_REGIONS;
  global.populateAikaProvinceSelect = populateAikaProvinceSelect;
})(window);
