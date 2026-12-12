const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, formatBDT, gymTypeBadge, daysLeft, requireRole } = require('../lib/helpers');

// ===== 1. GET /gyms (Find Gyms with Search Icon, Filters & Sort) =====
router.get('/gyms', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const { q = '', type = '', area = '', max = '', facility = '', rating = '', offer = '', sort = 'rating' } = req.query;

  const conditions = ["g.status = 'approved'"];
  const params = [];

  if (q.trim()) {
    conditions.push('(g.name LIKE ? OR g.area LIKE ? OR g.address LIKE ?)');
    const like = `%${q.trim()}%`;
    params.push(like, like, like);
  }
  if (['male', 'female', 'combined'].includes(type)) {
    conditions.push('g.gym_type = ?');
    params.push(type);
  }
  if (area.trim()) {
    conditions.push('g.area LIKE ?');
    params.push(`%${area.trim()}%`);
  }
  if (facility) {
    conditions.push('EXISTS (SELECT 1 FROM gym_facilities gf WHERE gf.gym_id = g.id AND gf.facility_id = ?)');
    params.push(Number(facility));
  }

  const having = [];
  if (max && Number(max) > 0) {
    having.push('min_monthly <= ?');
    params.push(Number(max));
  }
  if (rating && Number(rating) > 0) {
    having.push('COALESCE(avg_rating, 0) >= ?');
    params.push(Number(rating));
  }
  if (offer === '1') {
    having.push('best_discount IS NOT NULL');
  }

  let orderBy = 'COALESCE(avg_rating, 0) DESC, g.id DESC';
  if (sort === 'price_asc') orderBy = 'COALESCE(min_monthly, 999999) ASC';
  if (sort === 'newest') orderBy = 'g.id DESC';

  const sql = `
    SELECT g.*,
      (SELECT MIN(price / duration_months) FROM packages p WHERE p.gym_id = g.id AND p.is_active = 1) AS min_monthly,
      (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.gym_id = g.id AND r.status = 'visible') AS avg_rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.gym_id = g.id AND r.status = 'visible') AS review_count,
      (SELECT MAX(discount_percent) FROM offers o WHERE o.gym_id = g.id AND o.status = 'active' AND o.start_date <= ? AND o.end_date >= ?) AS best_discount,
      (SELECT url FROM gym_media m WHERE m.gym_id = g.id AND m.type = 'photo' ORDER BY m.is_cover DESC, m.id ASC LIMIT 1) AS cover_url
    FROM gyms g
    WHERE ${conditions.join(' AND ')}
    GROUP BY g.id
    ${having.length ? 'HAVING ' + having.join(' AND ') : ''}
    ORDER BY ${orderBy}
  `;

  const gyms = db.prepare(sql).all(today, today, ...params);
  const allFacilities = db.prepare('SELECT * FROM facilities ORDER BY name ASC').all();
  const getGymFacs = db.prepare(`
    SELECT f.name FROM facilities f
    JOIN gym_facilities gf ON gf.facility_id = f.id
    WHERE gf.gym_id = ? LIMIT 4
  `);

  const savedSet = new Set();
  if (req.session.user && req.session.user.role === 'customer') {
    db.prepare('SELECT gym_id FROM saved_gyms WHERE user_id = ?').all(req.session.user.id)
      .forEach(r => savedSet.add(r.gym_id));
  }

  const content = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
      <div>
        <h1>${offer === '1' ? '🔥 Gyms with Live Offers' : 'Find Gyms'}</h1>
        <p style="color:var(--muted); font-size:0.92rem;">Showing ${gyms.length} approved gym(s)</p>
      </div>
      <div style="display:flex; gap:10px; align-items:center;">
        <button type="button" class="icon-btn" id="pageSearchToggle" title="Search by name or area">🔍</button>
        <a href="/compare" class="btn btn-outline">Compare Gyms</a>
      </div>
    </div>

    <div id="pageSearchBox" style="display:${q ? 'block' : 'none'}; margin-bottom:16px;">
      <form action="/gyms" method="GET" style="display:flex; gap:10px;">
        <input type="text" name="q" value="${escapeHtml(q)}" class="form-control" placeholder="Search gym name or area...">
        <button type="submit" class="btn btn-primary">Search</button>
      </form>
    </div>

    <form action="/gyms" method="GET" class="filter-panel">
      <input type="hidden" name="q" value="${escapeHtml(q)}">
      <div class="filter-grid">
        <div>
          <label style="font-size:0.82rem; font-weight:600;">Gym Type</label>
          <select name="type" class="form-control">
            <option value="">All Types</option>
            <option value="male" ${type === 'male' ? 'selected' : ''}>Male Only</option>
            <option value="female" ${type === 'female' ? 'selected' : ''}>Female Only</option>
            <option value="combined" ${type === 'combined' ? 'selected' : ''}>Combined</option>
          </select>
        </div>
        <div>
          <label style="font-size:0.82rem; font-weight:600;">Area</label>
          <input type="text" name="area" value="${escapeHtml(area)}" class="form-control" placeholder="e.g. Dhanmondi">
        </div>
        <div>
          <label style="font-size:0.82rem; font-weight:600;">Max Monthly (৳)</label>
          <input type="number" name="max" value="${escapeHtml(max)}" class="form-control" placeholder="e.g. 2500">
        </div>
        <div>
          <label style="font-size:0.82rem; font-weight:600;">Facility</label>
          <select name="facility" class="form-control">
            <option value="">Any Facility</option>
            ${allFacilities.map(f => `<option value="${f.id}" ${String(facility) === String(f.id) ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="font-size:0.82rem; font-weight:600;">Min Rating</label>
          <select name="rating" class="form-control">
            <option value="">Any Rating</option>
            <option value="4" ${rating === '4' ? 'selected' : ''}>4.0+ ⭐</option>
            <option value="3" ${rating === '3' ? 'selected' : ''}>3.0+ ⭐</option>
          </select>
        </div>
        <div>
          <label style="font-size:0.82rem; font-weight:600;">Sort By</label>
          <select name="sort" class="form-control">
            <option value="rating" ${sort === 'rating' ? 'selected' : ''}>Highest Rated</option>
            <option value="price_asc" ${sort === 'price_asc' ? 'selected' : ''}>Price: Low to High</option>
            <option value="newest" ${sort === 'newest' ? 'selected' : ''}>Newest First</option>
          </select>
        </div>
        <div style="display:flex; gap:8px;">
          <button type="submit" class="btn btn-primary" style="flex:1;">Filter</button>
          <a href="/gyms" class="btn btn-outline">Reset</a>
        </div>
      </div>
    </form>

    ${gyms.length === 0 ? `
      <div class="type-card" style="text-align:center; padding:40px;">
        <h3>No gyms matched your filters</h3>
        <p style="color:var(--muted);">Try clearing filters or increasing your monthly budget.</p>
        <div style="margin-top:12px;"><a href="/gyms" class="btn btn-primary">Show All Gyms</a></div>
      </div>
    ` : `
      <div class="grid-3">
        ${gyms.map(gym => {
          const facs = getGymFacs.all(gym.id);
          const coverImg = gym.cover_url || gym.image_url || '/images/default-gym.jpg';
          const coverStyle = `background-image: linear-gradient(rgba(15,30,54,0.35), rgba(15,30,54,0.6)), url('${escapeHtml(coverImg)}');`;
          const isSaved = savedSet.has(gym.id);
          return `
            <div class="card">
              <div class="card-cover" style="${coverStyle}">
                <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                  ${gymTypeBadge(gym.gym_type)}
                  ${gym.best_discount ? `<span class="badge badge-orange">${gym.best_discount}% OFF</span>` : ''}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span style="font-size:0.85rem;">📍 ${escapeHtml(gym.area)}</span>
                  <label style="background:rgba(255,255,255,0.92); color:#14231F; padding:3px 8px; border-radius:6px; font-size:0.78rem; font-weight:600; cursor:pointer;">
                    <input type="checkbox" class="compare-check" value="${gym.id}"> Compare
                  </label>
                </div>
              </div>
              <div class="card-body">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <h3><a href="/gyms/${escapeHtml(gym.slug)}">${escapeHtml(gym.name)}</a></h3>
                  <span style="font-weight:700; font-size:0.9rem;">⭐ ${gym.avg_rating || 'New'} (${gym.review_count})</span>
                </div>
                <div class="fac-tags">
                  ${facs.map(f => `<span class="fac-tag">${escapeHtml(f.name)}</span>`).join('')}
                </div>
                <div class="card-footer">
                  <div>
                    <span style="font-size:0.8rem; color:var(--muted);">From</span>
                    <strong style="color:var(--primary); font-size:1.05rem;">${gym.min_monthly ? formatBDT(gym.min_monthly) + '/mo' : 'Contact'}</strong>
                  </div>
                  <div style="display:flex; gap:6px;">
                    ${req.session.user && req.session.user.role === 'customer' ? `
                      <form action="/save/${gym.id}" method="POST" style="margin:0;">
                        <button type="submit" class="icon-btn" title="${isSaved ? 'Saved' : 'Save gym'}">${isSaved ? '❤️' : '🤍'}</button>
                      </form>
                    ` : ''}
                    <a href="/gyms/${escapeHtml(gym.slug)}" class="btn btn-primary" style="padding:6px 12px; font-size:0.85rem;">Open Gym</a>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `}

    <div class="compare-float-bar" id="compareFloatBar">
      <span id="compareCountText">0 gyms selected</span>
      <button type="button" class="btn btn-accent" style="padding:6px 14px; font-size:0.85rem;" onclick="goToCompare()">Compare Now →</button>
    </div>

    <script>
      const pSearchBtn = document.getElementById('pageSearchToggle');
      const pSearchBox = document.getElementById('pageSearchBox');
      if (pSearchBtn && pSearchBox) {
        pSearchBtn.addEventListener('click', () => {
          pSearchBox.style.display = pSearchBox.style.display === 'none' ? 'block' : 'none';
        });
      }
      const checks = document.querySelectorAll('.compare-check');
      const floatBar = document.getElementById('compareFloatBar');
      const countText = document.getElementById('compareCountText');
      checks.forEach(cb => {
        cb.addEventListener('change', () => {
          const selected = Array.from(checks).filter(c => c.checked);
          if (selected.length > 3) {
            cb.checked = false;
            alert('You can compare up to 3 gyms at once.');
            return;
          }
          countText.textContent = selected.length + ' gym(s) selected';
          floatBar.classList.toggle('show', selected.length >= 2);
        });
      });
      function goToCompare() {
        const ids = Array.from(checks).filter(c => c.checked).map(c => 'ids=' + c.value);
        if (ids.length < 2) return alert('Select at least 2 gyms to compare.');
        window.location.href = '/compare?' + ids.join('&');
      }
    </script>
  `;

  res.send(renderLayout({
    title: offer === '1' ? 'Best Offers' : 'Find Gyms',
    active: offer === '1' ? 'offers' : 'gyms',
    user: req.session.user,
    content
  }));
});

// ===== 2. GET /compare =====
router.get('/compare', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  let ids = req.query.ids || [];
  if (!Array.isArray(ids)) ids = [ids];
  ids = ids.map(Number).filter(Boolean).slice(0, 3);

  const allApproved = db.prepare("SELECT id, name, area FROM gyms WHERE status = 'approved' ORDER BY name ASC").all();

  if (ids.length < 2) {
    const content = `
      <h1>Compare Gyms (Up to 3)</h1>
      <p style="color:var(--muted); margin-bottom:20px;">Select 2 or 3 gyms below to compare prices, ratings, facilities, and offers side by side.</p>
      <form action="/compare" method="GET" class="filter-panel" style="max-width:600px;">
        <div class="form-group">
          <label>Gym 1</label>
          <select name="ids" class="form-control" required>
            <option value="">-- Choose Gym 1 --</option>
            ${allApproved.map(g => `<option value="${g.id}">${escapeHtml(g.name)} (${escapeHtml(g.area)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Gym 2</label>
          <select name="ids" class="form-control" required>
            <option value="">-- Choose Gym 2 --</option>
            ${allApproved.map(g => `<option value="${g.id}">${escapeHtml(g.name)} (${escapeHtml(g.area)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Gym 3 (Optional)</label>
          <select name="ids" class="form-control">
            <option value="">-- Optional Gym 3 --</option>
            ${allApproved.map(g => `<option value="${g.id}">${escapeHtml(g.name)} (${escapeHtml(g.area)})</option>`).join('')}
          </select>
        </div>
        <button type="submit" class="btn btn-primary">Compare Selected Gyms</button>
      </form>
    `;
    return res.send(renderLayout({ title: 'Compare Gyms', user: req.session.user, content }));
  }

  const placeholders = ids.map(() => '?').join(',');
  const gyms = db.prepare(`
    SELECT g.*,
      (SELECT MIN(price / duration_months) FROM packages p WHERE p.gym_id = g.id AND p.is_active = 1) AS min_monthly,
      (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.gym_id = g.id AND r.status = 'visible') AS avg_rating,
      (SELECT MAX(discount_percent) FROM offers o WHERE o.gym_id = g.id AND o.status = 'active' AND o.start_date <= ? AND o.end_date >= ?) AS best_discount
    FROM gyms g
    WHERE g.status = 'approved' AND g.id IN (${placeholders})
  `).all(today, today, ...ids);

  const getFacs = db.prepare('SELECT f.name FROM facilities f JOIN gym_facilities gf ON gf.facility_id = f.id WHERE gf.gym_id = ?');
  gyms.forEach(g => {
    g.facilities = getFacs.all(g.id).map(f => f.name);
    g.min_daily = g.min_monthly ? Math.round(g.min_monthly / 30) : null;
  });

  const validPrices = gyms.map(g => g.min_monthly).filter(p => p !== null);
  const lowestPrice = validPrices.length ? Math.min(...validPrices) : null;
  const highestRating = Math.max(...gyms.map(g => g.avg_rating || 0));
  const highestOffer = Math.max(...gyms.map(g => g.best_discount || 0));
  const maxFacCount = Math.max(...gyms.map(g => g.facilities.length));

  const content = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
      <div>
        <h1>Gym Comparison</h1>
        <p style="color:var(--muted); font-size:0.9rem;">Highlighted cells show the best value in each category.</p>
      </div>
      <a href="/compare" class="btn btn-outline">Change Gyms</a>
    </div>
    <div class="compare-table-wrap">
      <table class="compare-table">
        <thead>
          <tr>
            <th>Feature</th>
            ${gyms.map(g => `<td><h3><a href="/gyms/${escapeHtml(g.slug)}" style="color:var(--primary);">${escapeHtml(g.name)}</a></h3><span style="font-size:0.85rem; color:var(--muted);">📍 ${escapeHtml(g.area)}</span></td>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr><th>Gym Type</th>${gyms.map(g => `<td>${gymTypeBadge(g.gym_type)}</td>`).join('')}</tr>
          <tr><th>Cheapest / Month</th>${gyms.map(g => { const b = lowestPrice !== null && g.min_monthly === lowestPrice; return `<td class="${b ? 'best-cell' : ''}">${g.min_monthly ? formatBDT(g.min_monthly) + '/mo' : 'N/A'} ${b ? '✓ Best' : ''}</td>`; }).join('')}</tr>
          <tr><th>Cheapest / Day</th>${gyms.map(g => { const b = lowestPrice !== null && g.min_monthly === lowestPrice; return `<td class="${b ? 'best-cell' : ''}">${g.min_daily ? formatBDT(g.min_daily) + '/day' : 'N/A'}</td>`; }).join('')}</tr>
          <tr><th>Member Rating</th>${gyms.map(g => { const b = highestRating > 0 && (g.avg_rating || 0) === highestRating; return `<td class="${b ? 'best-cell' : ''}">⭐ ${g.avg_rating || 'New'} ${b ? '✓ Top' : ''}</td>`; }).join('')}</tr>
          <tr><th>Best Live Offer</th>${gyms.map(g => { const b = highestOffer > 0 && (g.best_discount || 0) === highestOffer; return `<td class="${b ? 'best-cell' : ''}">${g.best_discount ? g.best_discount + '% OFF' : 'None'} ${b ? '✓ Best' : ''}</td>`; }).join('')}</tr>
          <tr><th>Opening Hours</th>${gyms.map(g => `<td>${escapeHtml(g.opening_hours || g.hours || 'Contact gym')}</td>`).join('')}</tr>
          <tr><th>Facilities</th>${gyms.map(g => { const b = maxFacCount > 0 && g.facilities.length === maxFacCount; return `<td class="${b ? 'best-cell' : ''}">${g.facilities.length ? g.facilities.map(f => escapeHtml(f)).join(', ') : 'None'}</td>`; }).join('')}</tr>
          <tr><th>Action</th>${gyms.map(g => `<td><a href="/gyms/${escapeHtml(g.slug)}" class="btn btn-primary" style="width:100%;">View & Join</a></td>`).join('')}</tr>
        </tbody>
      </table>
    </div>
  `;
  res.send(renderLayout({ title: 'Compare Gyms', user: req.session.user, content }));
});

// ===== 3. GET /gyms/:slug (Single Gym Page — Everything Inside) =====
router.get('/gyms/:slug', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const gym = db.prepare("SELECT * FROM gyms WHERE slug = ? AND status = 'approved'").get(req.params.slug);

  if (!gym) {
    return res.status(404).send(renderLayout({
      title: 'Gym Not Found',
      user: req.session.user,
      content: `<div class="type-card" style="text-align:center; padding:40px;"><h2>Gym Not Found</h2><p>This gym may not exist or is awaiting approval.</p><a href="/gyms" class="btn btn-primary" style="margin-top:12px;">Back to Find Gyms</a></div>`
    }));
  }

  // Fetch all gym-specific details
  const packages = db.prepare('SELECT * FROM packages WHERE gym_id = ? AND is_active = 1 ORDER BY price ASC').all(gym.id);
  const addons = db.prepare('SELECT * FROM addons WHERE gym_id = ? AND is_active = 1 ORDER BY price ASC').all(gym.id);
  const offers = db.prepare("SELECT * FROM offers WHERE gym_id = ? AND status = 'active' AND start_date <= ? AND end_date >= ? ORDER BY discount_percent DESC").all(gym.id, today, today);
  const facilities = db.prepare('SELECT f.name FROM facilities f JOIN gym_facilities gf ON gf.facility_id = f.id WHERE gf.gym_id = ? ORDER BY f.name').all(gym.id);
  const equipment = db.prepare('SELECT * FROM gym_equipment WHERE gym_id = ? ORDER BY category, name').all(gym.id);
  const photos = db.prepare("SELECT * FROM gym_media WHERE gym_id = ? AND type = 'photo' ORDER BY is_cover DESC, id ASC").all(gym.id);
  const videos = db.prepare("SELECT * FROM gym_media WHERE gym_id = ? AND type = 'video' ORDER BY id ASC").all(gym.id);
  const reviews = db.prepare(`
    SELECT r.*, u.name AS user_name FROM reviews r
    JOIN users u ON u.id = r.user_id
    WHERE r.gym_id = ? AND r.status = 'visible'
    ORDER BY r.id DESC
  `).all(gym.id);
  const faqs = db.prepare('SELECT * FROM gym_faqs WHERE gym_id = ? ORDER BY id ASC').all(gym.id);

  // Rating summary
  const avgRating = reviews.length
    ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
    : null;

  // Audience tabs only for audiences that exist in this gym's packages
  const audiences = [...new Set(packages.map(p => p.audience))];

  // Check if current logged-in customer can review (paid membership at this gym & hasn't reviewed yet)
  let canReview = false;
  let isSaved = false;
  if (req.session.user && req.session.user.role === 'customer') {
    const uid = req.session.user.id;
    isSaved = !!db.prepare('SELECT 1 FROM saved_gyms WHERE user_id = ? AND gym_id = ?').get(uid, gym.id);
    const hasPaidMembership = db.prepare("SELECT 1 FROM memberships WHERE user_id = ? AND gym_id = ? AND status IN ('active', 'expired')").get(uid, gym.id);
    const alreadyReviewed = db.prepare('SELECT 1 FROM reviews WHERE user_id = ? AND gym_id = ?').get(uid, gym.id);
    canReview = !!hasPaidMembership && !alreadyReviewed;
  }

  // Helper to find best discount for a given package
  function getBestDiscountForPkg(pkgId) {
    let best = 0;
    for (const o of offers) {
      if (o.package_id === null || o.package_id === pkgId) {
        if (o.discount_percent > best) best = o.discount_percent;
      }
    }
    return best;
  }

  const msg = req.query.msg || '';
  const err = req.query.err || '';
  const hoursDisplay = gym.opening_hours || gym.hours || 'Contact for hours';

  const content = `
    ${msg ? `<div class="alert alert-success">${escapeHtml(msg)}</div>` : ''}
    ${err ? `<div class="alert alert-error">${escapeHtml(err)}</div>` : ''}

    <!-- 1. OVERVIEW HEADER -->
    <section class="gym-header-box">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:14px;">
        <div>
          <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;">
            ${gymTypeBadge(gym.gym_type)}
            <span style="font-weight:700;">⭐ ${avgRating || 'New'} (${reviews.length} reviews)</span>
          </div>
          <h1 style="font-size:2rem; margin-bottom:6px;">${escapeHtml(gym.name)}</h1>
          <p style="color:var(--muted);">📍 ${escapeHtml(gym.address)} (${escapeHtml(gym.area)}) · 🕒 ${escapeHtml(hoursDisplay)}</p>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          ${req.session.user && req.session.user.role === 'customer' ? `
            <form action="/save/${gym.id}" method="POST">
              <button type="submit" class="btn btn-outline">${isSaved ? '❤️ Saved' : '🤍 Save Gym'}</button>
            </form>
          ` : ''}
          <button type="button" class="btn btn-outline" onclick="toggleGymProAI(${gym.id}, '${escapeHtml(gym.name).replace(/'/g, "\\'")}')">✨ Ask Gym AI</button>
          <a href="#packages-section" class="btn btn-primary">Customize & Join ↓</a>
        </div>
      </div>

      ${gym.description ? `<p style="margin-top:16px; color:var(--text);">${escapeHtml(gym.description)}</p>` : ''}
    </section>

    <!-- 2. LIVE OFFERS -->
    ${offers.length ? `
      <section class="gym-section" style="background: var(--accent-soft); border-color: var(--accent);">
        <h2 style="border-bottom-color: rgba(0,0,0,0.1);">🔥 Active Offers at ${escapeHtml(gym.name)}</h2>
        <div class="grid-3">
          ${offers.map(o => `
            <div style="background:var(--surface); padding:14px; border-radius:10px; border:1px solid var(--border);">
              <span class="badge badge-orange">${o.discount_percent}% OFF</span>
              <h4 style="margin:6px 0 4px;">${escapeHtml(o.title)}</h4>
              <p style="font-size:0.85rem; color:#B45309; font-weight:600;">⏳ Ends in ${daysLeft(o.end_date)} days (Valid till ${escapeHtml(o.end_date)})</p>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}

    <!-- 3. PACKAGES & LIVE CUSTOMIZER (FR-16 to FR-19) -->
    <section class="gym-section" id="packages-section">
      <h2>Packages & Live Customization</h2>

      ${audiences.length > 1 ? `
        <div class="aud-tabs" id="audTabs">
          <button type="button" class="aud-tab active" data-aud="all">All (${packages.length})</button>
          ${audiences.map(a => `<button type="button" class="aud-tab" data-aud="${a}" style="text-transform:capitalize;">${a}</button>`).join('')}
        </div>
      ` : ''}

      ${packages.length === 0 ? `<p style="color:var(--muted);">No active packages published yet.</p>` : `
        <form action="/gyms/${escapeHtml(gym.slug)}/join" method="POST" id="joinForm">
          <div class="grid-3" style="margin-bottom:20px;">
            ${packages.map((p, idx) => {
              const disc = getBestDiscountForPkg(p.id);
              const discountedTotal = Math.round(p.price * (1 - disc / 100));
              const perMonth = Math.round(discountedTotal / p.duration_months);
              const perDay = Math.round(perMonth / 30);
              return `
                <label class="pkg-card ${idx === 0 ? 'selected' : ''}" data-aud="${p.audience}">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span class="badge badge-combined" style="text-transform:capitalize;">${p.audience}</span>
                    <input type="radio" name="package_id" value="${p.id}" data-price="${p.price}" data-disc="${disc}" ${idx === 0 ? 'checked' : ''} onchange="recalcTotal()">
                  </div>
                  <h3 style="margin-top:4px;">${escapeHtml(p.name)}</h3>
                  <div style="font-size:0.85rem; color:var(--muted);">${p.duration_months} Month(s)</div>

                  <div style="margin:6px 0;">
                    ${disc > 0 ? `<span style="text-decoration:line-through; color:var(--muted); font-size:0.9rem;">${formatBDT(p.price)}</span> ` : ''}
                    <strong style="font-size:1.35rem; color:var(--primary);">${formatBDT(discountedTotal)}</strong>
                    ${disc > 0 ? `<span class="badge badge-orange">${disc}% OFF</span>` : ''}
                  </div>

                  <div style="font-size:0.84rem; color:var(--text); background:var(--bg); padding:6px 10px; border-radius:6px;">
                    <strong>${formatBDT(perMonth)}/month</strong> · Only <strong>${formatBDT(perDay)}/day</strong>
                  </div>

                  ${p.included_items ? `<p style="font-size:0.85rem; color:var(--muted); margin-top:4px;">✓ ${escapeHtml(p.included_items)}</p>` : ''}
                </label>
              `;
            }).join('')}
          </div>

          <!-- Optional Add-ons belonging to this gym -->
          ${addons.length ? `
            <div style="margin-bottom:20px;">
              <h3 style="font-size:1.05rem; margin-bottom:10px;">Optional Add-ons (Customize Your Plan)</h3>
              ${addons.map(a => `
                <label class="addon-item" data-pkg="${a.package_id || ''}">
                  <span>
                    <input type="checkbox" name="addon_ids" value="${a.id}" data-price="${a.price}" onchange="recalcTotal()">
                    <strong style="margin-left:8px;">${escapeHtml(a.name)}</strong>
                  </span>
                  <span style="font-weight:700; color:var(--primary);">+ ${formatBDT(a.price)}</span>
                </label>
              `).join('')}
            </div>
          ` : ''}

          <!-- Live Total & Join CTA -->
          <div style="background:var(--bg); border:1px solid var(--border); border-radius:12px; padding:18px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:14px;">
            <div>
              <span style="font-size:0.88rem; color:var(--muted);">Estimated Total (Best Offer Applied):</span>
              <div style="font-size:1.6rem; font-weight:800; color:var(--primary);" id="liveTotalText">৳0</div>
              <span style="font-size:0.8rem; color:var(--muted);" id="liveDiscountNote"></span>
            </div>
            <div>
              ${req.session.user && req.session.user.role === 'customer'
                ? `<button type="submit" class="btn btn-accent" style="padding:12px 24px; font-size:1rem;">Proceed to Pay Online →</button>`
                : `<a href="/login" class="btn btn-primary">Login as Customer to Join</a>`
              }
            </div>
          </div>
        </form>
      `}
    </section>

    <!-- 4. FACILITIES & EQUIPMENT -->
    <div style="display:grid; grid-template-columns: 1fr 1.4fr; gap:20px; margin-bottom:22px;">
      <section class="gym-section" style="margin-bottom:0;">
        <h2>Facilities</h2>
        ${facilities.length ? `
          <div class="fac-tags">
            ${facilities.map(f => `<span class="fac-tag" style="font-size:0.88rem; padding:6px 12px;">✓ ${escapeHtml(f.name)}</span>`).join('')}
          </div>
        ` : `<p style="color:var(--muted);">No facilities listed yet.</p>`}
      </section>

      <section class="gym-section" style="margin-bottom:0;">
        <h2>Equipment List</h2>
        ${equipment.length ? `
          <table class="data-table">
            <thead><tr><th>Equipment</th><th>Category</th><th>Qty</th><th>Details</th></tr></thead>
            <tbody>
              ${equipment.map(e => `
                <tr>
                  <td><strong>${escapeHtml(e.name)}</strong></td>
                  <td>${escapeHtml(e.category || '-')}</td>
                  <td>${e.quantity}</td>
                  <td style="color:var(--muted);">${escapeHtml(e.details || '-')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : `<p style="color:var(--muted);">No equipment added yet.</p>`}
      </section>
    </div>

    <!-- 5. PHOTOS & VIDEOS -->
    <section class="gym-section">
      <h2>Photos & Videos</h2>
      ${photos.length ? `
        <div class="media-grid" style="margin-bottom:16px;">
          ${photos.map(p => `<img src="${escapeHtml(p.url)}" alt="${escapeHtml(gym.name)} photo">`).join('')}
        </div>
      ` : `<p style="color:var(--muted); margin-bottom:10px;">No photos uploaded yet.</p>`}

      ${videos.length ? `
        <h4 style="margin-bottom:8px;">Video Links</h4>
        <ul style="padding-left:18px;">
          ${videos.map(v => `<li style="margin-bottom:6px;"><a href="${escapeHtml(v.url)}" target="_blank" rel="noopener" style="color:var(--primary); text-decoration:underline;">▶ Watch Video (${escapeHtml(v.url)})</a></li>`).join('')}
        </ul>
      ` : ''}
    </section>

    <!-- 6. REVIEWS -->
    <section class="gym-section">
      <h2>Member Reviews (${reviews.length})</h2>
      ${canReview ? `
        <form action="/gyms/${gym.id}/review" method="POST" style="background:var(--bg); padding:16px; border-radius:10px; margin-bottom:18px;">
          <h4 style="margin-bottom:8px;">Write a Review</h4>
          <div style="display:flex; gap:12px; flex-wrap:wrap; margin-bottom:10px;">
            <select name="rating" class="form-control" style="max-width:160px;" required>
              <option value="5">5 ★ - Excellent</option>
              <option value="4">4 ★ - Very Good</option>
              <option value="3">3 ★ - Good</option>
              <option value="2">2 ★ - Fair</option>
              <option value="1">1 ★ - Poor</option>
            </select>
            <input type="text" name="comment" class="form-control" style="flex:1;" placeholder="Share your experience at this gym..." required>
            <button type="submit" class="btn btn-primary">Post Review</button>
          </div>
        </form>
      ` : ''}

      ${reviews.length ? reviews.map(r => `
        <div class="review-box">
          <div style="display:flex; justify-content:space-between;">
            <strong>${escapeHtml(r.user_name)}</strong>
            <span style="color:#D97706; font-weight:700;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
          </div>
          <p style="color:var(--muted); margin-top:4px;">${escapeHtml(r.comment)}</p>
        </div>
      `).join('') : `<p style="color:var(--muted);">No reviews yet. Join this gym to leave the first review!</p>`}
    </section>

    <!-- 7. CONTACT & GYM FAQ / ASK AI -->
    <div style="display:grid; grid-template-columns: 1fr 1.4fr; gap:20px;">
      <section class="gym-section">
        <h2>Contact Details</h2>
        <p style="margin-bottom:8px;"><strong>📍 Address:</strong> ${escapeHtml(gym.address)}</p>
        <p style="margin-bottom:8px;"><strong>📞 Phone:</strong> ${escapeHtml(gym.phone || 'Not provided')}</p>
        <p style="margin-bottom:8px;"><strong>✉️ Email:</strong> ${escapeHtml(gym.email || 'Not provided')}</p>
        <p><strong>🕒 Hours:</strong> ${escapeHtml(hoursDisplay)}</p>
      </section>

      <section class="gym-section" id="gym-ai-section">
        <h2>Ask AI & Gym FAQ</h2>
        ${faqs.length ? `
          <div style="margin-bottom:14px;">
            ${faqs.map(f => `
              <details style="border:1px solid var(--border); border-radius:8px; padding:10px 12px; margin-bottom:8px; background:var(--bg);">
                <summary style="font-weight:600; cursor:pointer;">${escapeHtml(f.question)}</summary>
                <p style="margin-top:6px; color:var(--muted); font-size:0.9rem;">${escapeHtml(f.answer)}</p>
              </details>
            `).join('')}
          </div>
        ` : ''}

        <!-- Gym-specific AI Chat Box -->
        <div id="gymChatHistory" style="max-height:180px; overflow-y:auto; margin-bottom:10px; font-size:0.9rem;"></div>
        <form id="gymChatForm" style="display:flex; gap:8px;">
          <input type="text" id="gymChatInput" class="form-control" placeholder="Ask anything about ${escapeHtml(gym.name)} (packages, trainers, timing)..." required>
          <button type="submit" class="btn btn-primary">Ask AI</button>
        </form>
      </section>
    </div>

    <script>
      // Audience Tabs Filter
      const tabs = document.querySelectorAll('.aud-tab');
      const pkgCards = document.querySelectorAll('.pkg-card');
      tabs.forEach(tab => {
        tab.addEventListener('click', () => {
          tabs.forEach(t => t.classList.remove('active'));
          tab.classList.add('active');
          const aud = tab.dataset.aud;
          pkgCards.forEach(card => {
            card.style.display = (aud === 'all' || card.dataset.aud === aud) ? 'flex' : 'none';
          });
        });
      });

      // Live Total Price Calculation (Package + Chosen Add-ons - Best Offer %)
      function recalcTotal() {
        const selectedPkg = document.querySelector('input[name="package_id"]:checked');
        if (!selectedPkg) return;

        pkgCards.forEach(c => c.classList.remove('selected'));
        selectedPkg.closest('.pkg-card').classList.add('selected');

        const pkgId = selectedPkg.value;
        const pkgPrice = Number(selectedPkg.dataset.price || 0);
        const disc = Number(selectedPkg.dataset.disc || 0);

        let addonsSum = 0;
        document.querySelectorAll('.addon-item').forEach(item => {
          const targetPkg = item.dataset.pkg;
          const cb = item.querySelector('input[type="checkbox"]');
          if (targetPkg && targetPkg !== pkgId) {
            item.style.display = 'none';
            cb.checked = false;
          } else {
            item.style.display = 'flex';
            if (cb.checked) addonsSum += Number(cb.dataset.price || 0);
          }
        });

        const subtotal = pkgPrice + addonsSum;
        const finalTotal = Math.round(subtotal * (1 - disc / 100));

        document.getElementById('liveTotalText').textContent = '৳' + finalTotal.toLocaleString('en-BD');
        document.getElementById('liveDiscountNote').textContent = disc > 0
          ? 'Includes ' + disc + '% offer discount (Saved ৳' + (subtotal - finalTotal).toLocaleString('en-BD') + ')'
          : 'No active offer discount applied';
      }
      recalcTotal();

      // Gym-specific Ask AI handler
      const gymChatForm = document.getElementById('gymChatForm');
      if (gymChatForm) {
        gymChatForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const input = document.getElementById('gymChatInput');
          const box = document.getElementById('gymChatHistory');
          const q = input.value.trim();
          if (!q) return;

          const userMsg = document.createElement('div');
          userMsg.style.marginBottom = '6px';
          userMsg.innerHTML = '<strong>You:</strong> ' + q.replace(/</g, '&lt;');
          box.appendChild(userMsg);
          input.value = '';

          const replyMsg = document.createElement('div');
          replyMsg.style.cssText = 'background:var(--primary-soft); padding:8px 12px; border-radius:8px; margin-bottom:8px;';
          replyMsg.innerHTML = '<strong>Gym AI:</strong> Thinking...';
          box.appendChild(replyMsg);
          box.scrollTop = box.scrollHeight;

          try {
            const res = await fetch('/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ question: q, gym_id: ${gym.id} })
            });
            const data = await res.json();
            replyMsg.innerHTML = '<strong>Gym AI:</strong> ' + (data.reply || 'No reply').replace(/</g, '&lt;');
            box.scrollTop = box.scrollHeight;
          } catch (err) {
            replyMsg.style.color = '#991B1B';
            replyMsg.textContent = 'Connection error. Please try again.';
          }
        });
      }
    </script>
  `;

  res.send(renderLayout({
    title: gym.name,
    active: 'gyms',
    user: req.session.user,
    content
  }));
});

// ===== 4. POST /gyms/:id/review (Paid Members Only, 1 per gym) =====
router.post('/gyms/:id/review', requireRole('customer'), (req, res) => {
  const gymId = Number(req.params.id);
  const userId = req.session.user.id;
  const rating = Number(req.body.rating);
  const comment = (req.body.comment || '').trim();

  const gym = db.prepare('SELECT slug FROM gyms WHERE id = ?').get(gymId);
  if (!gym) return res.redirect('/gyms');

  const hasPaid = db.prepare("SELECT 1 FROM memberships WHERE user_id = ? AND gym_id = ? AND status IN ('active', 'expired')").get(userId, gymId);
  if (!hasPaid) {
    return res.redirect(`/gyms/${gym.slug}?err=` + encodeURIComponent('Only members who joined this gym can review.'));
  }

  if (rating < 1 || rating > 5 || !comment) {
    return res.redirect(`/gyms/${gym.slug}?err=` + encodeURIComponent('Please provide a valid rating and comment.'));
  }

  try {
    db.prepare('INSERT INTO reviews (gym_id, user_id, rating, comment, status) VALUES (?, ?, ?, ?, ?)')
      .run(gymId, userId, rating, comment, 'visible');
    res.redirect(`/gyms/${gym.slug}?msg=` + encodeURIComponent('Thank you! Your review has been published.'));
  } catch (e) {
    res.redirect(`/gyms/${gym.slug}?err=` + encodeURIComponent('You have already reviewed this gym.'));
  }
});

module.exports = router;