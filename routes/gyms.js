const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, formatBDT, gymTypeBadge, daysLeft } = require('../lib/helpers');

// ===== GET /gyms (Find Gyms with Search Icon, Filters & Sort) =====
router.get('/gyms', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const { q = '', type = '', area = '', max = '', facility = '', rating = '', offer = '', sort = 'rating' } = req.query;

  // Dynamic SQL WHERE conditions
  const conditions = ["g.status = 'approved'"];
  const params = [today, today, today, today]; // Subquery dates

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

  // Outer HAVING filters (calculated columns: min_monthly, avg_rating, best_discount)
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

  // Sorting rule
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

  // Note: first 2 params in subquery are today, today; remove duplicate 2 if not needed
  const gyms = db.prepare(sql).all(today, today, ...params.slice(4));

  const allFacilities = db.prepare('SELECT * FROM facilities ORDER BY name ASC').all();
  const getGymFacs = db.prepare(`
    SELECT f.name FROM facilities f
    JOIN gym_facilities gf ON gf.facility_id = f.id
    WHERE gf.gym_id = ? LIMIT 4
  `);

  // Logged-in customer-er saved gyms list
  const savedSet = new Set();
  if (req.session.user && req.session.user.role === 'customer') {
    const rows = db.prepare('SELECT gym_id FROM saved_gyms WHERE user_id = ?').all(req.session.user.id);
    rows.forEach(r => savedSet.add(r.gym_id));
  }

  const content = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
      <div>
        <h1>${offer === '1' ? '🔥 Gyms with Live Offers' : 'Find Gyms'}</h1>
        <p style="color:var(--muted); font-size:0.92rem;">Showing ${gyms.length} approved gym(s)</p>
      </div>
      <div style="display:flex; gap:10px; align-items:center;">
        <!-- Inline Search Icon Button (FR-23) -->
        <button type="button" class="icon-btn" id="pageSearchToggle" title="Search by name or area">🔍</button>
        <a href="/compare" class="btn btn-outline">Compare Gyms</a>
      </div>
    </div>

    <!-- Collapsible Search Box on Find Gyms Page -->
    <div id="pageSearchBox" style="display:${q ? 'block' : 'none'}; margin-bottom:16px;">
      <form action="/gyms" method="GET" style="display:flex; gap:10px;">
        <input type="text" name="q" value="${escapeHtml(q)}" class="form-control" placeholder="Search gym name or area...">
        <button type="submit" class="btn btn-primary">Search</button>
      </form>
    </div>

    <!-- Filter & Sort Form -->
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

    <!-- Gym Cards Grid -->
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
          const coverStyle = gym.cover_url ? `background-image: linear-gradient(rgba(0,0,0,0.35), rgba(0,0,0,0.55)), url('${escapeHtml(gym.cover_url)}');` : '';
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

    <!-- Floating Compare Action Bar -->
    <div class="compare-float-bar" id="compareFloatBar">
      <span id="compareCountText">0 gyms selected</span>
      <button type="button" class="btn btn-accent" style="padding:6px 14px; font-size:0.85rem;" onclick="goToCompare()">Compare Now →</button>
    </div>

    <script>
      // Toggle search box on Find Gyms page
      const pSearchBtn = document.getElementById('pageSearchToggle');
      const pSearchBox = document.getElementById('pageSearchBox');
      if (pSearchBtn && pSearchBox) {
        pSearchBtn.addEventListener('click', () => {
          pSearchBox.style.display = pSearchBox.style.display === 'none' ? 'block' : 'none';
        });
      }

      // Compare up to 3 gyms logic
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

// ===== GET /compare (Compare up to 3 Gyms with Best Value Highlight) =====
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

  const getFacs = db.prepare(`
    SELECT f.name FROM facilities f
    JOIN gym_facilities gf ON gf.facility_id = f.id
    WHERE gf.gym_id = ?
  `);

  gyms.forEach(g => {
    g.facilities = getFacs.all(g.id).map(f => f.name);
    g.min_daily = g.min_monthly ? Math.round(g.min_monthly / 30) : null;
  });

  // Find best values for highlighting
  const validPrices = gyms.map(g => g.min_monthly).filter(p => p !== null);
  const lowestPrice = validPrices.length ? Math.min(...validPrices) : null;

  const validRatings = gyms.map(g => g.avg_rating || 0);
  const highestRating = Math.max(...validRatings);

  const validOffers = gyms.map(g => g.best_discount || 0);
  const highestOffer = Math.max(...validOffers);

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
            ${gyms.map(g => `
              <td>
                <h3 style="margin-bottom:4px;"><a href="/gyms/${escapeHtml(g.slug)}" style="color:var(--primary);">${escapeHtml(g.name)}</a></h3>
                <span style="font-size:0.85rem; color:var(--muted);">📍 ${escapeHtml(g.area)}</span>
              </td>
            `).join('')}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Gym Type</th>
            ${gyms.map(g => `<td>${gymTypeBadge(g.gym_type)}</td>`).join('')}
          </tr>
          <tr>
            <th>Cheapest / Month</th>
            ${gyms.map(g => {
              const isBest = lowestPrice !== null && g.min_monthly === lowestPrice;
              return `<td class="${isBest ? 'best-cell' : ''}">${g.min_monthly ? formatBDT(g.min_monthly) + '/mo' : 'N/A'} ${isBest ? '✓ Best' : ''}</td>`;
            }).join('')}
          </tr>
          <tr>
            <th>Cheapest / Day</th>
            ${gyms.map(g => {
              const isBest = lowestPrice !== null && g.min_monthly === lowestPrice;
              return `<td class="${isBest ? 'best-cell' : ''}">${g.min_daily ? formatBDT(g.min_daily) + '/day' : 'N/A'}</td>`;
            }).join('')}
          </tr>
          <tr>
            <th>Member Rating</th>
            ${gyms.map(g => {
              const isBest = highestRating > 0 && (g.avg_rating || 0) === highestRating;
              return `<td class="${isBest ? 'best-cell' : ''}">⭐ ${g.avg_rating || 'No ratings yet'} ${isBest ? '✓ Top' : ''}</td>`;
            }).join('')}
          </tr>
          <tr>
            <th>Best Live Offer</th>
            ${gyms.map(g => {
              const isBest = highestOffer > 0 && (g.best_discount || 0) === highestOffer;
              return `<td class="${isBest ? 'best-cell' : ''}">${g.best_discount ? g.best_discount + '% OFF' : 'None'} ${isBest ? '✓ Best' : ''}</td>`;
            }).join('')}
          </tr>
          <tr>
            <th>Opening Hours</th>
            ${gyms.map(g => `<td>${escapeHtml(g.opening_hours || 'Contact gym')}</td>`).join('')}
          </tr>
          <tr>
            <th>Facilities</th>
            ${gyms.map(g => {
              const isBest = maxFacCount > 0 && g.facilities.length === maxFacCount;
              return `<td class="${isBest ? 'best-cell' : ''}">${g.facilities.length ? g.facilities.map(f => escapeHtml(f)).join(', ') : 'None listed'}</td>`;
            }).join('')}
          </tr>
          <tr>
            <th>Action</th>
            ${gyms.map(g => `<td><a href="/gyms/${escapeHtml(g.slug)}" class="btn btn-primary" style="width:100%;">View & Join</a></td>`).join('')}
          </tr>
        </tbody>
      </table>
    </div>
  `;

  res.send(renderLayout({
    title: 'Compare Gyms',
    user: req.session.user,
    content
  }));
});

module.exports = router;