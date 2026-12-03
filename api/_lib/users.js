const { query } = require('./_db');
const { requireFullAdmin } = require('./admin-auth');
const { createMailTransport, getRequiredEnv } = require('./env');
const { escapeHtml } = require('./order-lifecycle');

const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const STORE_PUBLIC_URL = 'https://www.merch-aika.my.id';

let ensuredEmailLogsTable = false;

async function ensureUserEmailLogsTable() {
  if (ensuredEmailLogsTable) return;
  await query(`
    CREATE TABLE IF NOT EXISTS user_email_logs (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      user_email VARCHAR(255) NOT NULL,
      template_type VARCHAR(40) NOT NULL,
      product_id VARCHAR(120),
      product_name VARCHAR(255),
      subject VARCHAR(255) NOT NULL,
      message TEXT,
      sent_by VARCHAR(100) NOT NULL,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    CREATE INDEX IF NOT EXISTS idx_user_email_logs_user_id ON user_email_logs (user_id, sent_at DESC)
  `);
  ensuredEmailLogsTable = true;
}

function formatIdr(amount) {
  return 'Rp ' + (Number(amount) || 0).toLocaleString('id-ID');
}

function extractPublicProductImage(product) {
  if (!product) return '';
  let candidates = [];
  if (typeof product.image === 'string' && product.image.trim()) {
    candidates.push(product.image.trim());
  }
  let imgs = product.images;
  if (typeof imgs === 'string') {
    try { imgs = JSON.parse(imgs); } catch (_) { imgs = []; }
  }
  if (Array.isArray(imgs)) {
    for (const u of imgs) {
      if (typeof u === 'string' && u.trim()) candidates.push(u.trim());
    }
  }
  for (const url of candidates) {
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith('/')) return `${STORE_PUBLIC_URL}${url}`;
    if (url.startsWith('images/')) return `${STORE_PUBLIC_URL}/${url}`;
  }
  return '';
}

function buildUserNotificationEmail({ user, templateType, product, subject, message }) {
  const safeName = escapeHtml(user.username || 'Kak');
  const safeMessageHtml = escapeHtml(message || '')
    .replace(/\r\n|\r|\n/g, '<br>');

  const badgeMap = {
    new_product: { text: '✨ PRODUK BARU TERSEDIA', bg: '#0284c7', color: '#ffffff' },
    restock: { text: '📦 RESTOCK — STOK TERSEDIA KEMBALI', bg: '#16a34a', color: '#ffffff' },
    custom: { text: '💌 PESAN DARI AIKA SESILIA STORE', bg: '#1e3a8a', color: '#7dd3fc' }
  };
  const badge = badgeMap[templateType] || badgeMap.custom;

  const shopUrl = product && product.category
    ? `${STORE_PUBLIC_URL}/shop?category=${encodeURIComponent(product.category)}`
    : `${STORE_PUBLIC_URL}/shop`;

  let productCardHtml = '';
  let productPlainText = '';

  if (product) {
    const prodImg = extractPublicProductImage(product);
    const safeProdName = escapeHtml(product.name || 'Produk Merch Aika');
    const safeCat = escapeHtml(product.category || 'Merch Resmi');
    const safeDesc = escapeHtml(String(product.description || '').slice(0, 220));
    const price = Number(product.price) || 0;
    const oldPrice = Number(product.oldPrice || product.old_price) || 0;
    const stock = Math.max(0, parseInt(product.stock, 10) || 0);

    productPlainText = `\nProduk: ${product.name}\nHarga: ${formatIdr(price)}${stock > 0 ? `\nStok tersedia: ${stock} pcs` : ''}\nLink Toko: ${shopUrl}\n`;

    productCardHtml = `
      <div style="margin:20px 0;background:#071a3e;border:1px solid rgba(56,189,248,0.35);border-radius:14px;overflow:hidden;">
        ${prodImg ? `
          <div style="background:#03091f;text-align:center;padding:12px;">
            <img src="${escapeHtml(prodImg)}" alt="${safeProdName}" style="max-width:100%;max-height:260px;border-radius:10px;display:inline-block;object-fit:contain;" />
          </div>
        ` : ''}
        <div style="padding:18px 20px;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#38bdf8;margin-bottom:4px;">${safeCat}</div>
          <div style="font-size:18px;font-weight:800;color:#ffffff;line-height:1.3;margin-bottom:8px;">${safeProdName}</div>
          ${safeDesc ? `<div style="font-size:13px;color:#cbd5e1;line-height:1.5;margin-bottom:12px;">${safeDesc}</div>` : ''}
          <div style="margin-bottom:14px;">
            <span style="font-size:18px;font-weight:800;color:#4ade80;">${formatIdr(price)}</span>
            ${oldPrice > price ? `<span style="font-size:13px;color:#94a3b8;text-decoration:line-through;margin-left:8px;">${formatIdr(oldPrice)}</span>` : ''}
            ${stock > 0 ? `<span style="display:inline-block;margin-left:10px;background:rgba(34,197,94,0.18);color:#86efac;border:1px solid rgba(74,222,128,0.4);padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;">Stok: ${stock}</span>` : ''}
          </div>
          <a href="${escapeHtml(shopUrl)}" target="_blank" rel="noopener noreferrer"
             style="display:inline-block;background:linear-gradient(135deg,#0284c7,#38bdf8);color:#ffffff;text-decoration:none;font-weight:800;font-size:14px;padding:11px 22px;border-radius:10px;">
            Lihat &amp; Beli di Toko &rarr;
          </a>
        </div>
      </div>
    `;
  }

  const html = `
<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#02081f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#e2e8f0;">
  <div style="max-width:580px;margin:0 auto;padding:24px 16px;">
    <div style="background:linear-gradient(160deg,#08204d 0%,#041232 100%);border:1px solid rgba(56,189,248,0.28);border-radius:18px;overflow:hidden;">
      <div style="padding:22px 24px 18px;border-bottom:1px solid rgba(56,189,248,0.18);text-align:center;">
        <div style="font-size:18px;font-weight:800;color:#ffffff;letter-spacing:0.03em;">&#10022; Aika Sesilia Official Store</div>
        <div style="margin-top:10px;">
          <span style="display:inline-block;background:${badge.bg};color:${badge.color};font-size:11px;font-weight:800;letter-spacing:0.06em;padding:5px 12px;border-radius:999px;">
            ${badge.text}
          </span>
        </div>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 12px;font-size:15px;color:#ffffff;">Halo, <strong>${safeName}</strong>!</p>
        <div style="font-size:14px;line-height:1.65;color:#cbd5e1;margin-bottom:16px;">${safeMessageHtml}</div>
        ${productCardHtml}
        ${!product ? `
          <div style="margin:20px 0 8px;">
            <a href="${escapeHtml(shopUrl)}" target="_blank" rel="noopener noreferrer"
               style="display:inline-block;background:linear-gradient(135deg,#0284c7,#38bdf8);color:#ffffff;text-decoration:none;font-weight:800;font-size:14px;padding:11px 22px;border-radius:10px;">
              Kunjungi Aika Sesilia Store &rarr;
            </a>
          </div>
        ` : ''}
      </div>
      <div style="padding:16px 24px;background:rgba(2,8,31,0.55);border-top:1px solid rgba(56,189,248,0.14);text-align:center;font-size:11px;color:#94a3b8;line-height:1.5;">
        Email ini dikirim oleh Admin Aika Sesilia Official Store.<br>
        <a href="${STORE_PUBLIC_URL}" style="color:#38bdf8;text-decoration:none;">www.merch-aika.my.id</a>
      </div>
    </div>
  </div>
</body>
</html>`.trim();

  const text = `Halo, ${user.username || 'Kak'}!\n\n${message || ''}\n${productPlainText}\nKunjungi toko: ${shopUrl}\n\n— Aika Sesilia Official Store`;

  return { html, text, subject };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const adminUser = requireFullAdmin(req, res);
  if (!adminUser) {
    return;
  }

  try {
    // ── POST: SEND PERSONAL EMAIL TO SINGLE USER + LOG HISTORY ──
    if (req.method === 'POST') {
      const body = req.body || {};
      const action = String(body.action || '').trim();
      if (action !== 'send_user_email') {
        return res.status(400).json({ success: false, error: 'Action tidak dikenali.' });
      }

      const rawUserId = String(body.userId || '').trim();
      if (!/^\d+$/.test(rawUserId)) {
        return res.status(400).json({ success: false, error: 'ID user tidak valid.' });
      }

      const templateType = ['new_product', 'restock', 'custom'].includes(String(body.templateType || '').trim())
        ? String(body.templateType).trim()
        : 'custom';

      const subject = String(body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
      const message = String(body.message || '').trim().slice(0, 1500);
      const productId = String(body.productId || '').trim().slice(0, 120);

      if (!subject) {
        return res.status(400).json({ success: false, error: 'Subjek email wajib diisi.' });
      }
      if (!message) {
        return res.status(400).json({ success: false, error: 'Isi pesan email wajib diisi.' });
      }
      if ((templateType === 'new_product' || templateType === 'restock') && !productId) {
        return res.status(400).json({ success: false, error: 'Silakan pilih produk terlebih dahulu.' });
      }

      const userRes = await query(
        'SELECT id, username, email, verified FROM users WHERE id = $1 LIMIT 1',
        [rawUserId]
      );
      if (!userRes.rows.length) {
        return res.status(404).json({ success: false, error: 'User tidak ditemukan.' });
      }

      const targetUser = userRes.rows[0];
      const targetEmail = String(targetUser.email || '').trim().toLowerCase();
      if (!EMAIL_REGEX.test(targetEmail) || targetEmail.endsWith('@nobar.manual')) {
        return res.status(400).json({ success: false, error: 'Alamat email user tidak valid atau merupakan akun manual tanpa email.' });
      }

      let selectedProduct = null;
      if (productId) {
        const prodRes = await query(
          'SELECT id, name, category, description, price, "oldPrice", stock, badge, image, images FROM products WHERE id = $1 LIMIT 1',
          [productId]
        );
        if (!prodRes.rows.length) {
          return res.status(404).json({ success: false, error: 'Produk yang dipilih tidak ditemukan.' });
        }
        selectedProduct = prodRes.rows[0];
      }

      await ensureUserEmailLogsTable();

      // Anti-dobel klik: cegah kirim subjek sama ke user sama dalam 15 detik
      const recentCheck = await query(
        `SELECT id FROM user_email_logs
         WHERE user_id = $1 AND subject = $2 AND sent_at > NOW() - INTERVAL '15 seconds'
         LIMIT 1`,
        [targetUser.id, subject]
      );
      if (recentCheck.rows.length > 0) {
        return res.status(429).json({
          success: false,
          error: 'Email dengan subjek yang sama baru saja dikirim ke user ini. Tunggu beberapa detik.'
        });
      }

      const { html, text } = buildUserNotificationEmail({
        user: targetUser,
        templateType,
        product: selectedProduct,
        subject,
        message
      });

      let emailUser;
      let transporter;
      try {
        emailUser = getRequiredEnv('EMAIL_USER');
        transporter = createMailTransport();
      } catch (envErr) {
        return res.status(503).json({
          success: false,
          error: 'Konfigurasi email SMTP (EMAIL_USER / EMAIL_PASS) belum diatur di environment server ini.'
        });
      }

      await transporter.sendMail({
        from: `"Aika Sesilia Official Store" <${emailUser}>`,
        to: targetEmail,
        subject,
        text,
        html
      });

      const adminActor = adminUser.username || String(adminUser.adminId) || 'Admin';
      const insertLog = await query(
        `INSERT INTO user_email_logs (
           user_id, user_email, template_type, product_id, product_name, subject, message, sent_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, user_id, user_email, template_type, product_id, product_name, subject, message, sent_by, sent_at`,
        [
          targetUser.id,
          targetEmail,
          templateType,
          selectedProduct ? selectedProduct.id : null,
          selectedProduct ? selectedProduct.name : null,
          subject,
          message,
          adminActor
        ]
      );

      return res.status(200).json({
        success: true,
        message: `Email berhasil dikirim ke ${targetEmail}`,
        log: insertLog.rows[0]
      });
    }

    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    const requestedId = req.query && req.query.id ? String(req.query.id).trim() : '';

    if (requestedId) {
      if (!/^\d+$/.test(requestedId)) {
        return res.status(400).json({ success: false, error: 'ID user tidak valid' });
      }

      const userRes = await query(
        `SELECT id, username, email, phone, verified, verified_at, avatar, auth_provider, created_at, updated_at
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [requestedId]
      );

      if (!userRes.rows.length) {
        return res.status(404).json({ success: false, error: 'User tidak ditemukan' });
      }

      const user = userRes.rows[0];
      const userEmail = String(user.email || '').trim().toLowerCase();

      let orders = [];
      let orderStats = { totalOrders: 0, verifiedOrders: 0, totalSpent: 0 };
      try {
        const ordersRes = await query(
          `SELECT id, "customerName", status, total, items, shipping, date
           FROM orders
           WHERE LOWER(email) = $1
           ORDER BY date DESC
           LIMIT 30`,
          [userEmail]
        );
        orders = ordersRes.rows || [];

        const statsRes = await query(
          `SELECT
             COUNT(*)::int AS total_orders,
             COUNT(*) FILTER (WHERE LOWER(status) IN ('paid', 'shipped', 'completed'))::int AS verified_orders,
             COALESCE(SUM(total) FILTER (WHERE LOWER(status) IN ('paid', 'shipped', 'completed')), 0)::bigint AS total_spent
           FROM orders
           WHERE LOWER(email) = $1`,
          [userEmail]
        );
        const s = statsRes.rows[0] || {};
        orderStats = {
          totalOrders: Number(s.total_orders) || 0,
          verifiedOrders: Number(s.verified_orders) || 0,
          totalSpent: Number(s.total_spent) || 0
        };
      } catch (orderErr) {
        if (orderErr.code !== '42P01') throw orderErr;
      }

      let addresses = [];
      try {
        const addrRes = await query(
          `SELECT id, label, recipient_name, phone, province, city, postal_code, full_address, is_primary, created_at
           FROM user_addresses
           WHERE LOWER(user_email) = $1
           ORDER BY is_primary DESC, created_at DESC`,
          [userEmail]
        );
        addresses = addrRes.rows || [];
      } catch (addrErr) {
        if (addrErr.code !== '42P01') throw addrErr;
      }

      let emailLogs = [];
      try {
        await ensureUserEmailLogsTable();
        const logRes = await query(
          `SELECT id, user_id, user_email, template_type, product_id, product_name, subject, message, sent_by, sent_at
           FROM user_email_logs
           WHERE user_id = $1
           ORDER BY sent_at DESC
           LIMIT 20`,
          [user.id]
        );
        emailLogs = logRes.rows || [];
      } catch (logErr) {
        if (logErr.code !== '42P01') throw logErr;
      }

      return res.status(200).json({
        success: true,
        user,
        orderStats,
        orders,
        addresses,
        emailLogs
      });
    }

    const result = await query(
      `SELECT id, username, email, phone, verified, verified_at, auth_provider, created_at, updated_at
       FROM users
       ORDER BY created_at DESC`
    );

    return res.status(200).json({
      success: true,
      users: result.rows
    });
  } catch (err) {
    console.error('Users API error:', err.message);

    if (err.code === '42P01') {
      return res.status(200).json({
        success: true,
        users: []
      });
    }

    if (String(err.message || '').includes('data transfer quota')) {
      return res.status(503).json({
        success: false,
        error: 'Kuota transfer Neon habis',
        detail: 'Project Neon kamu sedang melebihi data transfer quota. Upgrade paket atau tunggu reset quota agar data users bisa dimuat.'
      });
    }

    return res.status(500).json({ error: 'Terjadi kesalahan server', detail: err.message });
  }
};
