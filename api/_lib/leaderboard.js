const { query } = require('./_db');

function maskEmail(email) {
  if (!email || typeof email !== 'string') return null;
  const parts = email.split('@');
  if (parts.length !== 2) return null;
  const name = parts[0];
  const domain = parts[1];
  const maskedName = name.length <= 2 ? name[0] + '***' : name.slice(0, 2) + '***' + name.slice(-1);
  return `${maskedName}@${domain}`;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    if (req.method === 'GET') {
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));

      // Fetch top buyers — only registered accounts so unmatched/manual WA guests never collapse into "Anonymous".
      // If a manual WA buyer later registers or signs in with Google using the same email, their past orders match automatically.
      const result = await query(`
        SELECT
          u.email,
          u.username,
          u.avatar,
          COUNT(o.id) as total_orders,
          SUM(o.total) as total_spent,
          SUM((SELECT COUNT(*) FROM jsonb_array_elements(o.items))) as total_items,
          MAX(o.date) as last_order_date
        FROM orders o
        INNER JOIN users u ON LOWER(TRIM(u.email)) = LOWER(TRIM(o.email))
        WHERE LOWER(o.status) IN ('paid', 'shipped', 'completed')
        GROUP BY u.id, u.email, u.username, u.avatar
        ORDER BY total_spent DESC, total_orders DESC
        LIMIT $1
      `, [limit]);

      const leaderboard = result.rows.map((row, index) => ({
        rank: index + 1,
        email: maskEmail(row.email),
        username: row.username || 'Member',
        avatar: row.avatar || null,
        total_spent: parseInt(row.total_spent, 10) || 0,
        total_orders: parseInt(row.total_orders, 10) || 0,
        total_items: parseInt(row.total_items, 10) || 0,
        last_order_date: row.last_order_date
      }));

      return res.status(200).json({
        success: true,
        count: leaderboard.length,
        data: leaderboard
      });

    } else {
      return res.status(405).json({ error: 'Method not allowed' });
    }

  } catch (err) {
    console.error('Leaderboard API error:', err);
    return res.status(500).json({ error: 'Internal server error: ' + err.message });
  }
};
