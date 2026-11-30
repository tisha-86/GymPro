const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, formatBDT, gymTypeBadge, requireRole } = require('../lib/helpers');

// Helper: Render Admin Sub-Navigation + Page Wrapper
function renderAdminPage(req, res, activeTab, title, bodyHtml) {
  const tabs = [
    { id: 'dash', label: 'Dashboard', href: '/admin' },
    { id: 'gyms', label: 'Gyms & Approvals', href: '/admin/gyms' },
    { id: 'users', label: 'Users', href: '/admin/users' },
    { id: 'moderation', label: 'Offers & Reviews', href: '/admin/moderation' },
    { id: 'settings', label: 'Facilities & Fee', href: '/admin/settings' },
    { id: 'payments', label: 'Payments & Payouts', href: '/admin/payments' }
  ];

  const msg = req.query.msg || '';
  const err = req.query.err || '';

  const content = `
    <div style="margin-bottom: 16px;">
      <h1>Admin Control Panel</h1>
      <p style="color:var(--muted); font-size:0.9rem;">Manage gyms, approvals, users, platform fees, and content visibility.</p>
    </div>

    <div class="aud-tabs" style="margin-bottom:22px;">
      ${tabs.map(t => `<a href="${t.href}" class="aud-tab ${activeTab === t.id ? 'active' : ''}">${t.label}</a>`).join('')}
    </div>

    ${msg ? `<div class="alert alert-success">${escapeHtml(msg)}</div>` : ''}
    ${err ? `<div class="alert alert-error">${escapeHtml(err)}</div>` : ''}

    ${bodyHtml}
  `;

  res.send(renderLayout({
    title,
    user: req.session.user,
    showAiButton: false,
    content
  }));
}

// Protect all /admin routes
router.use('/admin', requireRole('admin'));

// ===== 1. GET /admin (Dashboard Counts) =====
router.get('/admin', (req, res) => {
  const liveGyms = db.prepare("SELECT COUNT(*) AS c FROM gyms WHERE status = 'approved'").get().c;
  const pendingGyms = db.prepare("SELECT COUNT(*) AS c FROM gyms WHERE status = 'pending'").get().c;
  const customers = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'customer'").get().c;
  const activeMemberships = db.prepare("SELECT COUNT(*) AS c FROM memberships WHERE status = 'active'").get().c;
  const payStats = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total, COALESCE(SUM(platform_fee), 0) AS fee FROM payments WHERE status = 'paid'").get();

  renderAdminPage(req, res, 'dash', 'Admin Dashboard', `
    <div class="stats-grid" style="grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));">
      <div class="stat-card"><strong>${liveGyms}</strong><span>Live Approved Gyms</span></div>
      <div class="stat-card"><strong style="color:#D97706;">${pendingGyms}</strong><span>Pending Approvals</span></div>
      <div class="stat-card"><strong>${customers}</strong><span>Total Customers</span></div>
      <div class="stat-card"><strong>${activeMemberships}</strong><span>Active Memberships</span></div>
      <div class="stat-card"><strong>${formatBDT(payStats.total)}</strong><span>Collected Payments</span></div>
      <div class="stat-card"><strong>${formatBDT(payStats.fee)}</strong><span>Platform Fee Earned</span></div>
    </div>

    ${pendingGyms > 0 ? `
      <div class="alert alert-error" style="display:flex; justify-content:space-between; align-items:center;">
        <span>You have <strong>${pendingGyms}</strong> gym(s) waiting for approval.</span>
        <a href="/admin/gyms" class="btn btn-primary" style="padding:6px 14px; font-size:0.85rem;">Review Now →</a>
      </div>
    ` : ''}
  `);
});

// ===== 2. GET & POST /admin/gyms (Approve, Reject, Suspend, Reinstate) =====
router.get('/admin/gyms', (req, res) => {
  const gyms = db.prepare(`
    SELECT g.*, u.name AS owner_name, u.email AS owner_email
    FROM gyms g
    JOIN users u ON u.id = g.owner_id
    ORDER BY CASE g.status WHEN 'pending' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END, g.id DESC
  `).all();

  renderAdminPage(req, res, 'gyms', 'Gym Approvals & Management', `
    <div class="gym-section">
      <h2>All Registered Gyms (${gyms.length})</h2>
      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr><th>Gym</th><th>Type</th><th>Area</th><th>Owner</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${gyms.map(g => `
              <tr>
                <td>
                  <strong>${escapeHtml(g.name)}</strong><br>
                  <span style="font-size:0.8rem; color:var(--muted);">${escapeHtml(g.address)}</span>
                </td>
                <td>${gymTypeBadge(g.gym_type)}</td>
                <td>${escapeHtml(g.area)}</td>
                <td>${escapeHtml(g.owner_name)}<br><span style="font-size:0.8rem; color:var(--muted);">${escapeHtml(g.owner_email)}</span></td>
                <td>
                  <strong style="text-transform:uppercase;">${escapeHtml(g.status)}</strong>
                  ${g.reject_reason ? `<br><span style="font-size:0.78rem; color:#991B1B;">Reason: ${escapeHtml(g.reject_reason)}</span>` : ''}
                </td>
                <td>
                  <div style="display:flex; flex-wrap:wrap; gap:6px;">
                    ${g.status !== 'approved' ? `
                      <form action="/admin/gyms/${g.id}/status" method="POST" style="margin:0;">
                        <input type="hidden" name="status" value="approved">
                        <button type="submit" class="btn btn-primary" style="padding:4px 10px; font-size:0.8rem;">Approve</button>
                      </form>
                    ` : ''}

                    ${g.status === 'pending' ? `
                      <form action="/admin/gyms/${g.id}/status" method="POST" style="display:flex; gap:4px; margin:0;">
                        <input type="hidden" name="status" value="rejected">
                        <input type="text" name="reject_reason" placeholder="Reject reason" required style="padding:4px 6px; border:1px solid var(--border); border-radius:6px; font-size:0.78rem; width:110px;">
                        <button type="submit" class="btn btn-outline" style="padding:4px 8px; font-size:0.8rem; color:#991B1B;">Reject</button>
                      </form>
                    ` : ''}

                    ${g.status === 'approved' ? `
                      <form action="/admin/gyms/${g.id}/status" method="POST" style="margin:0;">
                        <input type="hidden" name="status" value="suspended">
                        <button type="submit" class="btn btn-outline" style="padding:4px 10px; font-size:0.8rem; color:#B45309;">Suspend</button>
                      </form>
                    ` : ''}
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `);
});

router.post('/admin/gyms/:id/status', (req, res) => {
  const gymId = Number(req.params.id);
  const { status, reject_reason } = req.body;
  if (!['approved', 'rejected', 'suspended'].includes(status)) {
    return res.redirect('/admin/gyms?err=Invalid+status');
  }
  const reason = status === 'rejected' ? (reject_reason || 'Did not meet requirements').trim() : null;
  db.prepare('UPDATE gyms SET status = ?, reject_reason = ? WHERE id = ?').run(status, reason, gymId);
  res.redirect('/admin/gyms?msg=' + encodeURIComponent(`Gym status updated to ${status}.`));
});

// ===== 3. GET & POST /admin/users =====
router.get('/admin/users', (req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY id DESC').all();

  renderAdminPage(req, res, 'users', 'Manage Users', `
    <div class="gym-section">
      <h2>Platform Users (${users.length})</h2>
      <table class="data-table">
        <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${users.map(u => `
            <tr>
              <td>#${u.id}</td>
              <td><strong>${escapeHtml(u.name)}</strong></td>
              <td>${escapeHtml(u.email)}</td>
              <td>${escapeHtml(u.phone || '-')}</td>
              <td style="text-transform:uppercase; font-weight:600;">${escapeHtml(u.role)}</td>
              <td>${escapeHtml(u.status)}</td>
              <td>
                ${u.role !== 'admin' ? `
                  <form action="/admin/users/${u.id}/toggle" method="POST" style="margin:0;">
                    <button type="submit" class="btn btn-outline" style="padding:4px 10px; font-size:0.8rem;">
                      ${u.status === 'active' ? 'Block' : 'Unblock'}
                    </button>
                  </form>
                ` : '<span style="color:var(--muted); font-size:0.8rem;">Protected</span>'}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `);
});

router.post('/admin/users/:id/toggle', (req, res) => {
  const uid = Number(req.params.id);
  const u = db.prepare('SELECT status, role FROM users WHERE id = ?').get(uid);
  if (u && u.role !== 'admin') {
    const nextStatus = u.status === 'active' ? 'blocked' : 'active';
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(nextStatus, uid);
  }
  res.redirect('/admin/users?msg=' + encodeURIComponent('User status updated.'));
});

// ===== 4. GET & POST /admin/moderation (Hide/Show Offers & Reviews) =====
router.get('/admin/moderation', (req, res) => {
  const offers = db.prepare('SELECT o.*, g.name AS gym_name FROM offers o JOIN gyms g ON g.id = o.gym_id ORDER BY o.id DESC').all();
  const reviews = db.prepare('SELECT r.*, g.name AS gym_name, u.name AS user_name FROM reviews r JOIN gyms g ON g.id = r.gym_id JOIN users u ON u.id = r.user_id ORDER BY r.id DESC').all();

  renderAdminPage(req, res, 'moderation', 'Offers & Reviews Moderation', `
    <div class="gym-section">
      <h2>All Offers (${offers.length})</h2>
      <table class="data-table">
        <thead><tr><th>Gym</th><th>Title</th><th>Discount</th><th>Valid Till</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${offers.map(o => `
            <tr>
              <td>${escapeHtml(o.gym_name)}</td>
              <td><strong>${escapeHtml(o.title)}</strong></td>
              <td>${o.discount_percent}%</td>
              <td>${escapeHtml(o.end_date)}</td>
              <td>${escapeHtml(o.status)}</td>
              <td>
                <form action="/admin/offers/${o.id}/toggle" method="POST" style="margin:0;">
                  <button type="submit" class="btn btn-outline" style="padding:4px 10px; font-size:0.8rem;">
                    ${o.status === 'active' ? 'Hide' : 'Show'}
                  </button>
                </form>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="6">No offers found.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="gym-section">
      <h2>All Member Reviews (${reviews.length})</h2>
      <table class="data-table">
        <thead><tr><th>Gym</th><th>Customer</th><th>Rating</th><th>Comment</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${reviews.map(r => `
            <tr>
              <td>${escapeHtml(r.gym_name)}</td>
              <td>${escapeHtml(r.user_name)}</td>
              <td>⭐ ${r.rating}</td>
              <td>${escapeHtml(r.comment)}</td>
              <td>${escapeHtml(r.status)}</td>
              <td>
                <form action="/admin/reviews/${r.id}/toggle" method="POST" style="margin:0;">
                  <button type="submit" class="btn btn-outline" style="padding:4px 10px; font-size:0.8rem;">
                    ${r.status === 'visible' ? 'Hide' : 'Show'}
                  </button>
                </form>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="6">No reviews found.</td></tr>'}
        </tbody>
      </table>
    </div>
  `);
});

router.post('/admin/offers/:id/toggle', (req, res) => {
  const o = db.prepare('SELECT status FROM offers WHERE id = ?').get(Number(req.params.id));
  if (o) {
    db.prepare('UPDATE offers SET status = ? WHERE id = ?').run(o.status === 'active' ? 'hidden' : 'active', Number(req.params.id));
  }
  res.redirect('/admin/moderation?msg=' + encodeURIComponent('Offer visibility updated.'));
});

router.post('/admin/reviews/:id/toggle', (req, res) => {
  const r = db.prepare('SELECT status FROM reviews WHERE id = ?').get(Number(req.params.id));
  if (r) {
    db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(r.status === 'visible' ? 'hidden' : 'visible', Number(req.params.id));
  }
  res.redirect('/admin/moderation?msg=' + encodeURIComponent('Review visibility updated.'));
});

// ===== 5. GET & POST /admin/settings (Facilities & Platform Fee) =====
router.get('/admin/settings', (req, res) => {
  const feeRow = db.prepare("SELECT value FROM settings WHERE key = 'platform_fee_percent'").get();
  const currentFee = feeRow ? feeRow.value : '10';
  const facilities = db.prepare('SELECT * FROM facilities ORDER BY name ASC').all();

  renderAdminPage(req, res, 'settings', 'Facilities & Platform Fee', `
    <div style="display:grid; grid-template-columns: 1fr 1.5fr; gap:20px;">
      <form action="/admin/settings/fee" method="POST" class="gym-section" style="margin:0;">
        <h2>Platform Commission Fee</h2>
        <p style="color:var(--muted); font-size:0.88rem; margin-bottom:12px;">Percentage deducted from each online membership payment.</p>
        <div class="form-group">
          <label>Platform Fee (%)</label>
          <input type="number" name="platform_fee_percent" value="${escapeHtml(currentFee)}" min="0" max="50" class="form-control" required>
        </div>
        <button type="submit" class="btn btn-primary">Save Fee Percentage</button>
      </form>

      <div class="gym-section" style="margin:0;">
        <h2>Master Facilities List (${facilities.length})</h2>
        <form action="/admin/facilities" method="POST" style="display:flex; gap:8px; margin-bottom:14px;">
          <input type="text" name="name" class="form-control" placeholder="New facility (e.g. Swimming Pool)" required>
          <button type="submit" class="btn btn-primary">Add</button>
        </form>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          ${facilities.map(f => `
            <span class="fac-tag" style="display:inline-flex; align-items:center; gap:6px; padding:6px 10px; font-size:0.88rem;">
              ${escapeHtml(f.name)}
              <form action="/admin/facilities/${f.id}/delete" method="POST" style="margin:0;">
                <button type="submit" style="border:none; background:none; color:#991B1B; font-weight:700; cursor:pointer;">×</button>
              </form>
            </span>
          `).join('')}
        </div>
      </div>
    </div>
  `);
});

router.post('/admin/settings/fee', (req, res) => {
  const fee = Math.min(50, Math.max(0, Number(req.body.platform_fee_percent) || 0));
  db.prepare("INSERT INTO settings (key, value) VALUES ('platform_fee_percent', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(fee));
  res.redirect('/admin/settings?msg=' + encodeURIComponent(`Platform fee updated to ${fee}%.`));
});

router.post('/admin/facilities', (req, res) => {
  const name = (req.body.name || '').trim();
  if (name) {
    db.prepare('INSERT OR IGNORE INTO facilities (name) VALUES (?)').run(name);
  }
  res.redirect('/admin/settings?msg=' + encodeURIComponent('Facility added!'));
});

router.post('/admin/facilities/:id/delete', (req, res) => {
  db.prepare('DELETE FROM facilities WHERE id = ?').run(Number(req.params.id));
  res.redirect('/admin/settings?msg=' + encodeURIComponent('Facility removed.'));
});

// ===== 6. GET /admin/payments (All Payments & Gym Share) =====
router.get('/admin/payments', (req, res) => {
  const payments = db.prepare(`
    SELECT p.*, g.name AS gym_name, u.name AS customer_name
    FROM payments p
    JOIN memberships m ON m.id = p.membership_id
    JOIN gyms g ON g.id = m.gym_id
    JOIN users u ON u.id = m.user_id
    ORDER BY p.id DESC
  `).all();

  renderAdminPage(req, res, 'payments', 'All Platform Payments', `
    <div class="gym-section">
      <h2>Payment Transactions & Manual Payout Tracker</h2>
      <p style="color:var(--muted); font-size:0.88rem; margin-bottom:14px;">Note: Gym share payout is processed manually outside the platform in this version.</p>
      <table class="data-table">
        <thead><tr><th>Tran ID</th><th>Gym</th><th>Customer</th><th>Method</th><th>Amount</th><th>Platform Fee</th><th>Pay to Gym</th><th>Status</th></tr></thead>
        <tbody>
          ${payments.map(p => `
            <tr>
              <td><code>${escapeHtml(p.tran_id)}</code></td>
              <td><strong>${escapeHtml(p.gym_name)}</strong></td>
              <td>${escapeHtml(p.customer_name)}</td>
              <td>${escapeHtml(p.method || 'SSLCommerz')}</td>
              <td>${formatBDT(p.amount)}</td>
              <td>${formatBDT(p.platform_fee)}</td>
              <td><strong style="color:var(--primary);">${formatBDT(p.amount - p.platform_fee)}</strong></td>
              <td>${escapeHtml(p.status)}</td>
            </tr>
          `).join('') || '<tr><td colspan="8">No payments recorded yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `);
});

module.exports = router;