const { query } = require('./_db');
const { requireFullAdmin } = require('./admin-auth');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!requireFullAdmin(req, res)) {
    return;
  }

  try {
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

      return res.status(200).json({
        success: true,
        user,
        orderStats,
        orders,
        addresses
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
    console.error('Fetch users error:', err.message);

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
