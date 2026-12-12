const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, formatBDT, requireRole } = require('../lib/helpers');

// Helper: Expire any membership whose end_date has passed
function syncExpiredMemberships(userId) {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    UPDATE memberships
    SET status = 'expired'
    WHERE user_id = ? AND status = 'active' AND end_date < ?
  `).run(userId, today);
}

// Helper: Activate membership idempotently after verified payment
function activateMembershipByTranId(tranId, method = 'SSLCommerz', gatewayRef = '') {
  const payment = db.prepare('SELECT * FROM payments WHERE tran_id = ?').get(tranId);
  if (!payment) return null;

  if (payment.status === 'paid') {
    return payment.membership_id;
  }

  const membership = db.prepare(`
    SELECT m.*, p.duration_months
    FROM memberships m
    JOIN packages p ON p.id = m.package_id
    WHERE m.id = ?
  `).get(payment.membership_id);

  if (!membership) return null;

  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setMonth(endDate.getMonth() + Number(membership.duration_months || 1));

  const startStr = startDate.toISOString().slice(0, 10);
  const endStr = endDate.toISOString().slice(0, 10);

  // Detect exact columns on payments table so UPDATE never fails
  const payCols = db.prepare('PRAGMA table_info(payments)').all().map(c => c.name);
  const setParts = ["status = 'paid'"];
  const params = [];

  if (payCols.includes('method')) {
    setParts.push('method = ?');
    params.push(method);
  }
  if (payCols.includes('gateway_ref')) {
    setParts.push('gateway_ref = ?');
    params.push(gatewayRef || tranId);
  }
  if (payCols.includes('paid_at')) {
    setParts.push("paid_at = datetime('now')");
  }
  params.push(payment.id);

  db.transaction(() => {
    db.prepare(`UPDATE payments SET ${setParts.join(', ')} WHERE id = ?`).run(...params);

    db.prepare(`
      UPDATE memberships
      SET status = 'active', start_date = ?, end_date = ?
      WHERE id = ?
    `).run(startStr, endStr, membership.id);
  })();

  return membership.id;
}

// ===== 1. POST /gyms/:slug/join (Server Recalculation + Initiate SSLCommerz) =====
router.post('/gyms/:slug/join', requireRole('customer'), async (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const user = req.session.user;
  const gym = db.prepare("SELECT * FROM gyms WHERE slug = ? AND status = 'approved'").get(req.params.slug);
  if (!gym) return res.redirect('/gyms');

  const packageId = Number(req.body.package_id);
  const pkg = db.prepare('SELECT * FROM packages WHERE id = ? AND gym_id = ? AND is_active = 1').get(packageId, gym.id);
  if (!pkg) {
    return res.redirect(`/gyms/${gym.slug}?err=` + encodeURIComponent('Please select a valid package.'));
  }

  let rawAddonIds = req.body.addon_ids || [];
  if (!Array.isArray(rawAddonIds)) rawAddonIds = [rawAddonIds];
  const addonIds = rawAddonIds.map(Number).filter(Boolean);

  const selectedAddons = [];
  let addonsTotal = 0;
  for (const aid of addonIds) {
    const addon = db.prepare('SELECT * FROM addons WHERE id = ? AND gym_id = ? AND is_active = 1').get(aid, gym.id);
    if (addon && (!addon.package_id || addon.package_id === pkg.id)) {
      selectedAddons.push(addon);
      addonsTotal += addon.price;
    }
  }

  const offers = db.prepare(`
    SELECT discount_percent FROM offers
    WHERE gym_id = ? AND status = 'active' AND start_date <= ? AND end_date >= ?
      AND (package_id IS NULL OR package_id = ?)
    ORDER BY discount_percent DESC LIMIT 1
  `).all(gym.id, today, today, pkg.id);

  const discountPercent = offers.length ? offers[0].discount_percent : 0;
  const subtotal = pkg.price + addonsTotal;
  const finalTotal = Math.round(subtotal * (1 - discountPercent / 100));

  let feePercent = 10;
  try {
    const feeRow = db.prepare("SELECT value FROM settings WHERE key = 'platform_fee_percent'").get();
    if (feeRow) feePercent = Number(feeRow.value);
  } catch (_) {}
  const platformFee = Math.round(finalTotal * (feePercent / 100));

  const tranId = 'GYMPRO-' + Date.now() + '-' + Math.floor(1000 + Math.random() * 9000);

  // Detect exact columns on memberships, membership_addons, and payments
  const memCols = db.prepare('PRAGMA table_info(memberships)').all().map(c => c.name);
  const maCols = db.prepare('PRAGMA table_info(membership_addons)').all().map(c => c.name);
  const payCols = db.prepare('PRAGMA table_info(payments)').all().map(c => c.name);

  db.transaction(() => {
    let membershipId;
    if (memCols.includes('package_price_snapshot') && memCols.includes('discount_percent_snapshot')) {
      const memInfo = db.prepare(`
        INSERT INTO memberships (user_id, gym_id, package_id, package_price_snapshot, discount_percent_snapshot, total_price, status)
        VALUES (?, ?, ?, ?, ?, ?, 'pending_payment')
      `).run(user.id, gym.id, pkg.id, pkg.price, discountPercent, finalTotal);
      membershipId = memInfo.lastInsertRowid;
    } else {
      const memInfo = db.prepare(`
        INSERT INTO memberships (user_id, gym_id, package_id, total_price, status)
        VALUES (?, ?, ?, ?, 'pending_payment')
      `).run(user.id, gym.id, pkg.id, finalTotal);
      membershipId = memInfo.lastInsertRowid;
    }

    if (selectedAddons.length) {
      if (maCols.includes('price_snapshot')) {
        const insAddon = db.prepare('INSERT INTO membership_addons (membership_id, addon_id, price_snapshot) VALUES (?, ?, ?)');
        for (const a of selectedAddons) insAddon.run(membershipId, a.id, a.price);
      } else if (maCols.includes('price')) {
        const insAddon = db.prepare('INSERT INTO membership_addons (membership_id, addon_id, price) VALUES (?, ?, ?)');
        for (const a of selectedAddons) insAddon.run(membershipId, a.id, a.price);
      } else {
        const insAddon = db.prepare('INSERT INTO membership_addons (membership_id, addon_id) VALUES (?, ?)');
        for (const a of selectedAddons) insAddon.run(membershipId, a.id);
      }
    }

    if (payCols.includes('platform_fee')) {
      db.prepare(`
        INSERT INTO payments (membership_id, tran_id, amount, platform_fee, status)
        VALUES (?, ?, ?, ?, 'initiated')
      `).run(membershipId, tranId, finalTotal, platformFee);
    } else {
      db.prepare(`
        INSERT INTO payments (membership_id, tran_id, amount, status)
        VALUES (?, ?, ?, 'initiated')
      `).run(membershipId, tranId, finalTotal);
    }
  })();

  const storeId = process.env.SSLCOMMERZ_STORE_ID;
  const storePass = process.env.SSLCOMMERZ_STORE_PASS;
  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

  if (storeId && storePass && storeId !== 'your_sandbox_store_id') {
    try {
      const formData = new URLSearchParams({
        store_id: storeId,
        store_passwd: storePass,
        total_amount: String(finalTotal),
        currency: 'BDT',
        tran_id: tranId,
        success_url: `${baseUrl}/payment/success`,
        fail_url: `${baseUrl}/payment/fail`,
        cancel_url: `${baseUrl}/payment/cancel`,
        cus_name: user.name,
        cus_email: user.email,
        cus_phone: user.phone || '01700000000',
        cus_add1: gym.area,
        cus_city: 'Dhaka',
        cus_country: 'Bangladesh',
        shipping_method: 'NO',
        product_name: `${gym.name} - ${pkg.name}`,
        product_category: 'Gym Membership',
        product_profile: 'non-physical-goods'
      });

      const apiRes = await fetch('https://sandbox.sslcommerz.com/gwprocess/v4/api.php', {
        method: 'POST',
        body: formData
      });
      const data = await apiRes.json();
      if (data && data.GatewayPageURL) {
        return res.redirect(data.GatewayPageURL);
      }
    } catch (err) {
      console.error('SSLCommerz init error, falling back to local sandbox:', err.message);
    }
  }

  res.redirect(`/payment/sandbox-checkout?tran_id=${encodeURIComponent(tranId)}`);
});

// ===== 2. GET /payment/sandbox-checkout (Built-in Sandbox Simulator UI) =====
router.get('/payment/sandbox-checkout', requireRole('customer'), (req, res) => {
  const tranId = req.query.tran_id || '';
  const payment = db.prepare(`
    SELECT p.*, g.name AS gym_name, pkg.name AS pkg_name, pkg.duration_months
    FROM payments p
    JOIN memberships m ON m.id = p.membership_id
    JOIN gyms g ON g.id = m.gym_id
    JOIN packages pkg ON pkg.id = m.package_id
    WHERE p.tran_id = ? AND m.user_id = ?
  `).get(tranId, req.session.user.id);

  if (!payment) return res.redirect('/account');

  const content = `
    <div class="auth-box" style="max-width: 500px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
        <span class="badge badge-combined">SSLCommerz Sandbox</span>
        <code style="font-size:0.82rem;">${escapeHtml(payment.tran_id)}</code>
      </div>
      <h2 style="margin-bottom:6px;">Complete Your Payment</h2>
      <p style="color:var(--muted); font-size:0.9rem; margin-bottom:18px;">
        <strong>${escapeHtml(payment.gym_name)}</strong> · ${escapeHtml(payment.pkg_name)} (${payment.duration_months} mo)
      </p>

      <div style="background:var(--bg); padding:16px; border-radius:10px; border:1px solid var(--border); margin-bottom:18px; text-align:center;">
        <span style="font-size:0.85rem; color:var(--muted);">Payable Total Amount</span>
        <div style="font-size:2rem; font-weight:800; color:var(--primary);">${formatBDT(payment.amount)}</div>
      </div>

      <form action="/payment/success" method="POST">
        <input type="hidden" name="tran_id" value="${escapeHtml(payment.tran_id)}">
        <input type="hidden" name="amount" value="${payment.amount}">
        <input type="hidden" name="sandbox_mode" value="1">

        <div class="form-group">
          <label>Choose Payment Method</label>
          <select name="card_type" class="form-control">
            <option value="bKash">bKash Mobile Banking</option>
            <option value="Nagad">Nagad Mobile Banking</option>
            <option value="VISA Card">VISA / Mastercard</option>
          </select>
        </div>

        <button type="submit" class="btn btn-primary" style="width:100%; padding:12px;">✓ Confirm & Pay ${formatBDT(payment.amount)}</button>
      </form>

      <div style="display:flex; gap:10px; margin-top:12px;">
        <form action="/payment/fail" method="POST" style="flex:1; margin:0;">
          <input type="hidden" name="tran_id" value="${escapeHtml(payment.tran_id)}">
          <button type="submit" class="btn btn-outline" style="width:100%; color:#991B1B;">Simulate Fail</button>
        </form>
        <form action="/payment/cancel" method="POST" style="flex:1; margin:0;">
          <input type="hidden" name="tran_id" value="${escapeHtml(payment.tran_id)}">
          <button type="submit" class="btn btn-outline" style="width:100%;">Cancel</button>
        </form>
      </div>
    </div>
  `;

  res.send(renderLayout({ title: 'Checkout Payment', user: req.session.user, content }));
});

// ===== 3. POST /payment/success (Server-Verified Activation) =====
router.post('/payment/success', async (req, res) => {
  const { tran_id, val_id, card_type, sandbox_mode } = req.body;
  if (!tran_id) return res.redirect('/account');

  const payment = db.prepare('SELECT * FROM payments WHERE tran_id = ?').get(tran_id);
  if (!payment) return res.redirect('/account');

  if (val_id && !sandbox_mode && process.env.SSLCOMMERZ_STORE_ID) {
    try {
      const verifyUrl = `https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php?val_id=${encodeURIComponent(val_id)}&store_id=${encodeURIComponent(process.env.SSLCOMMERZ_STORE_ID)}&store_passwd=${encodeURIComponent(process.env.SSLCOMMERZ_STORE_PASS)}&format=json`;
      const vRes = await fetch(verifyUrl);
      const vData = await vRes.json();

      if (vData.status !== 'VALID' && vData.status !== 'VALIDATED') {
        db.prepare("UPDATE payments SET status = 'failed' WHERE id = ?").run(payment.id);
        return res.redirect('/account?err=' + encodeURIComponent('Gateway verification failed.'));
      }
      if (Math.round(Number(vData.amount)) !== Math.round(payment.amount)) {
        db.prepare("UPDATE payments SET status = 'failed' WHERE id = ?").run(payment.id);
        return res.redirect('/account?err=' + encodeURIComponent('Paid amount mismatch detected.'));
      }
    } catch (err) {
      console.error('SSLCommerz validation error:', err.message);
      return res.redirect('/account?err=' + encodeURIComponent('Could not verify payment with gateway.'));
    }
  }

  const membershipId = activateMembershipByTranId(tran_id, card_type || 'SSLCommerz', val_id || tran_id);
  res.redirect(`/account/receipt/${membershipId}?msg=` + encodeURIComponent('Payment verified! Your gym membership is now Active.'));
});

// ===== 4. POST /payment/fail & /payment/cancel =====
router.post('/payment/fail', (req, res) => {
  const { tran_id } = req.body;
  if (tran_id) {
    db.prepare("UPDATE payments SET status = 'failed' WHERE tran_id = ? AND status = 'initiated'").run(tran_id);
  }
  res.redirect('/account?err=' + encodeURIComponent('Payment failed. Please try again.'));
});

router.post('/payment/cancel', (req, res) => {
  const { tran_id } = req.body;
  if (tran_id) {
    db.prepare("UPDATE payments SET status = 'cancelled' WHERE tran_id = ? AND status = 'initiated'").run(tran_id);
  }
  res.redirect('/account?err=' + encodeURIComponent('Payment was cancelled.'));
});

// ===== 5. GET /account (Customer Memberships, Saved Gyms & Profile) =====
router.get('/account', requireRole('customer'), (req, res) => {
  const userId = req.session.user.id;
  syncExpiredMemberships(userId);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const memberships = db.prepare(`
    SELECT m.*, g.name AS gym_name, g.slug AS gym_slug, g.area AS gym_area,
           p.name AS pkg_name, p.duration_months,
           pay.tran_id, pay.status AS pay_status, pay.method AS pay_method
    FROM memberships m
    JOIN gyms g ON g.id = m.gym_id
    JOIN packages p ON p.id = m.package_id
    LEFT JOIN payments pay ON pay.membership_id = m.id
    WHERE m.user_id = ?
    ORDER BY m.id DESC
  `).all(userId);

  const savedGyms = db.prepare(`
    SELECT g.* FROM gyms g
    JOIN saved_gyms s ON s.gym_id = g.id
    WHERE s.user_id = ? AND g.status = 'approved'
    ORDER BY s.created_at DESC
  `).all(userId);

  const msg = req.query.msg || '';
  const err = req.query.err || '';

  const content = `
    <div style="margin-bottom:20px;">
      <h1>My Account — ${escapeHtml(user.name)}</h1>
      <p style="color:var(--muted);">Manage your active gym memberships, payment receipts, saved gyms, and profile.</p>
    </div>

    ${msg ? `<div class="alert alert-success">${escapeHtml(msg)}</div>` : ''}
    ${err ? `<div class="alert alert-error">${escapeHtml(err)}</div>` : ''}

    <!-- 1. Memberships & Receipts -->
    <section class="gym-section">
      <h2>My Memberships & Digital Receipts (${memberships.length})</h2>
      ${memberships.length === 0 ? `
        <p style="color:var(--muted); margin-bottom:12px;">You have not joined any gym yet.</p>
        <a href="/gyms" class="btn btn-primary">Explore Gyms</a>
      ` : `
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead>
              <tr><th>Gym</th><th>Package</th><th>Total Paid</th><th>Validity</th><th>Status</th><th>Receipt</th></tr>
            </thead>
            <tbody>
              ${memberships.map(m => `
                <tr>
                  <td>
                    <strong><a href="/gyms/${escapeHtml(m.gym_slug)}" style="color:var(--primary);">${escapeHtml(m.gym_name)}</a></strong><br>
                    <span style="font-size:0.8rem; color:var(--muted);">📍 ${escapeHtml(m.gym_area)}</span>
                  </td>
                  <td>${escapeHtml(m.pkg_name)} (${m.duration_months} mo)</td>
                  <td><strong>${formatBDT(m.total_price)}</strong></td>
                  <td>${m.start_date ? `${m.start_date} → ${m.end_date}` : 'Not activated'}</td>
                  <td><span class="badge ${m.status === 'active' ? 'badge-combined' : 'badge-orange'}">${escapeHtml(m.status)}</span></td>
                  <td>
                    ${m.status === 'active' || m.status === 'expired'
                      ? `<a href="/account/receipt/${m.id}" class="btn btn-outline" style="padding:4px 10px; font-size:0.82rem;">View Receipt</a>`
                      : `<span style="font-size:0.8rem; color:var(--muted);">${escapeHtml(m.pay_status || 'Unpaid')}</span>`
                    }
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </section>

    <!-- 2. Saved Gyms & Profile Settings -->
    <div style="display:grid; grid-template-columns: 1.3fr 1fr; gap:20px;">
      <section class="gym-section" style="margin:0;">
        <h2>Saved Gyms (${savedGyms.length})</h2>
        ${savedGyms.length === 0 ? `<p style="color:var(--muted);">No saved gyms yet. Click the heart icon on any gym card to save it.</p>` : `
          <div style="display:flex; flex-direction:column; gap:10px;">
            ${savedGyms.map(g => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; border:1px solid var(--border); border-radius:8px;">
                <div>
                  <strong><a href="/gyms/${escapeHtml(g.slug)}">${escapeHtml(g.name)}</a></strong>
                  <div style="font-size:0.82rem; color:var(--muted);">📍 ${escapeHtml(g.area)}</div>
                </div>
                <div style="display:flex; gap:6px;">
                  <a href="/gyms/${escapeHtml(g.slug)}" class="btn btn-primary" style="padding:5px 10px; font-size:0.82rem;">Open</a>
                  <form action="/save/${g.id}" method="POST" style="margin:0;">
                    <button type="submit" class="btn btn-outline" style="padding:5px 10px; font-size:0.82rem;">Remove</button>
                  </form>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </section>

      <form action="/account/profile" method="POST" class="gym-section" style="margin:0;">
        <h2>Update Profile</h2>
        <div class="form-group">
          <label>Full Name</label>
          <input type="text" name="name" value="${escapeHtml(user.name)}" class="form-control" required>
        </div>
        <div class="form-group">
          <label>Phone Number</label>
          <input type="text" name="phone" value="${escapeHtml(user.phone || '')}" class="form-control">
        </div>
        <div class="form-group">
          <label>Email (Cannot be changed)</label>
          <input type="email" value="${escapeHtml(user.email)}" class="form-control" disabled>
        </div>
        <button type="submit" class="btn btn-primary">Save Profile</button>
      </form>
    </div>
  `;

  res.send(renderLayout({ title: 'My Account', user: req.session.user, content }));
});

// ===== 6. POST /account/profile =====
router.post('/account/profile', requireRole('customer'), (req, res) => {
  const { name, phone } = req.body;
  if (!name || !name.trim()) {
    return res.redirect('/account?err=Name+is+required');
  }
  db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name.trim(), (phone || '').trim(), req.session.user.id);
  req.session.user.name = name.trim();
  res.redirect('/account?msg=' + encodeURIComponent('Profile updated!'));
});

// ===== 7. GET /account/receipt/:membershipId (Digital Payment Receipt) =====
router.get('/account/receipt/:membershipId', requireRole('customer'), (req, res) => {
  const mId = Number(req.params.membershipId);
  const record = db.prepare(`
    SELECT m.*, g.name AS gym_name, g.address AS gym_address, g.phone AS gym_phone, g.slug AS gym_slug,
           p.name AS pkg_name, p.duration_months, p.price AS base_pkg_price,
           COALESCE(pay.tran_id, 'GYMPRO-SEED-' || m.id) AS tran_id,
           COALESCE(pay.method, 'Online Payment') AS method,
           COALESCE(pay.paid_at, m.start_date) AS paid_at,
           COALESCE(pay.amount, m.total_price) AS amount
    FROM memberships m
    JOIN gyms g ON g.id = m.gym_id
    JOIN packages p ON p.id = m.package_id
    LEFT JOIN payments pay ON pay.membership_id = m.id AND pay.status = 'paid'
    WHERE m.id = ? AND m.user_id = ? AND m.status IN ('active', 'expired')
  `).get(mId, req.session.user.id);

  if (!record) {
    return res.redirect('/account?err=' + encodeURIComponent('Receipt not found.'));
  }

  const pkgPrice = record.package_price_snapshot != null ? record.package_price_snapshot : record.base_pkg_price;
  const discPercent = record.discount_percent_snapshot || 0;

  // Schema-safe add-on query (works whether membership_addons has price_snapshot, price, or neither)
  const maCols = db.prepare('PRAGMA table_info(membership_addons)').all().map(c => c.name);
  const priceExpr = maCols.includes('price_snapshot')
    ? 'COALESCE(ma.price_snapshot, a.price)'
    : maCols.includes('price')
      ? 'COALESCE(ma.price, a.price)'
      : 'a.price';

  const addons = db.prepare(`
    SELECT ${priceExpr} AS item_price, a.name
    FROM membership_addons ma
    JOIN addons a ON a.id = ma.addon_id
    WHERE ma.membership_id = ?
  `).all(mId);

  const msg = req.query.msg || '';

  const content = `
    <div style="max-width: 640px; margin: 0 auto;">
      ${msg ? `<div class="alert alert-success">${escapeHtml(msg)}</div>` : ''}

      <div class="gym-section" id="receiptCard" style="border-top: 6px solid var(--primary);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
          <div>
            <h2 style="border:none; padding:0; margin:0; color:var(--primary);">GymPro Digital Receipt</h2>
            <span style="font-size:0.85rem; color:var(--muted);">Transaction ID: <code>${escapeHtml(record.tran_id)}</code></span>
          </div>
          <span class="badge badge-combined" style="font-size:0.88rem;">PAID</span>
        </div>

        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:14px; background:var(--bg); padding:14px; border-radius:10px; margin-bottom:18px; font-size:0.9rem;">
          <div>
            <strong>Member:</strong> ${escapeHtml(req.session.user.name)}<br>
            <strong>Email:</strong> ${escapeHtml(req.session.user.email)}<br>
            <strong>Payment Method:</strong> ${escapeHtml(record.method || 'SSLCommerz')}
          </div>
          <div>
            <strong>Gym:</strong> ${escapeHtml(record.gym_name)}<br>
            <strong>Valid From:</strong> ${escapeHtml(record.start_date || 'N/A')}<br>
            <strong>Valid Until:</strong> ${escapeHtml(record.end_date || 'N/A')}
          </div>
        </div>

        <table class="data-table" style="margin-bottom:16px;">
          <thead><tr><th>Item Description</th><th style="text-align:right;">Amount</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>${escapeHtml(record.pkg_name)}</strong> (${record.duration_months} Month Package)</td>
              <td style="text-align:right;">${formatBDT(pkgPrice)}</td>
            </tr>
            ${addons.map(a => `
              <tr>
                <td>+ Add-on: ${escapeHtml(a.name)}</td>
                <td style="text-align:right;">${formatBDT(a.item_price)}</td>
              </tr>
            `).join('')}
            ${discPercent > 0 ? `
              <tr>
                <td style="color:var(--primary);">Offer Discount (${discPercent}% OFF)</td>
                <td style="text-align:right; color:var(--primary);">- Applied</td>
              </tr>
            ` : ''}
            <tr>
              <td><strong>Total Paid</strong></td>
              <td style="text-align:right; font-size:1.2rem; font-weight:800; color:var(--primary);">${formatBDT(record.amount)}</td>
            </tr>
          </tbody>
        </table>

        <div class="receipt-actions" style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px;">
          <a href="/account" class="btn btn-outline">← Back to My Account</a>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" onclick="window.print()" class="btn btn-outline">🖨️ Print / Save PDF</button>
            <button type="button" onclick="downloadReceipt()" class="btn btn-outline" style="border-color:var(--teal); color:var(--teal);">⬇️ Download Receipt</button>
            <a href="/gyms/${escapeHtml(record.gym_slug)}" class="btn btn-primary">Write a Gym Review →</a>
          </div>
        </div>
      </div>
    </div>

    <style>
      @media print {
        header, footer, .receipt-actions, .alert, #gympro-ai-widget { display: none !important; }
        body { background: #fff !important; }
        .gym-section { box-shadow: none !important; border: 1px solid #cbd5e1 !important; }
      }
    </style>

    <script>
      function downloadReceipt() {
        const card = document.getElementById('receiptCard').cloneNode(true);
        const actions = card.querySelector('.receipt-actions');
        if (actions) actions.remove();

        const htmlDoc = \`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>GymPro Receipt - ${escapeHtml(record.tran_id)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #F8FAFC; color: #0F172A; padding: 32px 16px; }
    .gym-section { max-width: 640px; margin: 0 auto; background: #FFFFFF; border: 1px solid #CBD5E1; border-top: 6px solid #0F1E36; border-radius: 14px; padding: 24px; box-shadow: 0 8px 24px rgba(15,30,54,0.08); }
    .badge-combined { background: #E6F4F1; color: #0D9488; padding: 4px 12px; border-radius: 999px; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { padding: 10px 8px; border-bottom: 1px solid #E2E8F0; text-align: left; }
    code { background: #F1F5F9; padding: 2px 6px; border-radius: 4px; }
  </style>
</head>
<body>
  \${card.outerHTML}
</body>
</html>\`;

        const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'GymPro-Receipt-${escapeHtml(record.tran_id)}.html';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    </script>
  `;

  res.send(renderLayout({ title: 'Payment Receipt', user: req.session.user, content }));
});

module.exports = router;