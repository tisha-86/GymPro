const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, formatBDT, gymTypeBadge, daysLeft } = require('../lib/helpers');

router.get('/', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);

  // 1. Stats Strip Data
  const totalGyms = db.prepare("SELECT COUNT(*) AS c FROM gyms WHERE status = 'approved'").get().c;
  const activeMembers = db.prepare("SELECT COUNT(*) AS c FROM memberships WHERE status = 'active'").get().c;
  const liveOffersCount = db.prepare(`
    SELECT COUNT(*) AS c FROM offers o
    JOIN gyms g ON g.id = o.gym_id
    WHERE o.status = 'active' AND g.status = 'approved' AND o.start_date <= ? AND o.end_date >= ?
  `).get(today, today).c;
  const totalReviews = db.prepare("SELECT COUNT(*) AS c FROM reviews WHERE status = 'visible'").get().c;

  // 2. Best Offers (Sorted by highest discount, active & not expired)
  const bestOffers = db.prepare(`
    SELECT o.*, g.name AS gym_name, g.slug AS gym_slug, g.area AS gym_area, g.gym_type
    FROM offers o
    JOIN gyms g ON g.id = o.gym_id
    WHERE o.status = 'active' AND g.status = 'approved' AND o.start_date <= ? AND o.end_date >= ?
    ORDER BY o.discount_percent DESC
    LIMIT 3
  `).all(today, today);

  // 3. Popular Approved Gyms (with min monthly price, rating, and best offer)
  const popularGyms = db.prepare(`
    SELECT g.*,
      (SELECT MIN(price / duration_months) FROM packages p WHERE p.gym_id = g.id AND p.is_active = 1) AS min_monthly,
      (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.gym_id = g.id AND r.status = 'visible') AS avg_rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.gym_id = g.id AND r.status = 'visible') AS review_count,
      (SELECT MAX(discount_percent) FROM offers o WHERE o.gym_id = g.id AND o.status = 'active' AND o.start_date <= ? AND o.end_date >= ?) AS best_discount,
      (SELECT url FROM gym_media m WHERE m.gym_id = g.id AND m.type = 'photo' ORDER BY m.is_cover DESC, m.id ASC LIMIT 1) AS cover_url
    FROM gyms g
    WHERE g.status = 'approved'
    ORDER BY avg_rating DESC, g.id ASC
    LIMIT 6
  `).all(today, today);

  // Prottek gym-er facilities fetch kora
  const getFacs = db.prepare(`
    SELECT f.name FROM facilities f
    JOIN gym_facilities gf ON gf.facility_id = f.id
    WHERE gf.gym_id = ?
    LIMIT 4
  `);

  const popularAreas = ['Dhanmondi', 'Uttara', 'Mirpur', 'Banani', 'Bashundhara'];

  const content = `
    <!-- 1. HERO SECTION -->
    <section class="hero">
      <h1>Find, Customize & Join Your Ideal Gym</h1>
      <p>Compare prices per month, explore facilities, use Smart Match, and pay securely online with bKash, Nagad, or card.</p>

      <form action="/gyms" method="GET" class="hero-search">
        <input type="text" name="q" placeholder="Search by gym name or area...">
        <select name="type" aria-label="Gym type">
          <option value="">All Gym Types</option>
          <option value="male">Male Only</option>
          <option value="female">Female Only</option>
          <option value="combined">Combined</option>
        </select>
        <button type="submit" class="btn btn-primary">Find Gyms</button>
      </form>

      <div class="area-chips">
        <span>Popular areas:</span>
        ${popularAreas.map(area => `<a href="/gyms?area=${encodeURIComponent(area)}" class="chip">${area}</a>`).join('')}
      </div>
    </section>

    <!-- 2. STATS STRIP -->
    <section class="stats-grid">
      <div class="stat-card"><strong>${totalGyms}</strong><span>Verified Gyms</span></div>
      <div class="stat-card"><strong>${activeMembers}</strong><span>Active Members</span></div>
      <div class="stat-card"><strong>${liveOffersCount}</strong><span>Live Offers</span></div>
      <div class="stat-card"><strong>${totalReviews}</strong><span>Member Reviews</span></div>
    </section>

    <!-- 3. BEST OFFERS -->
    <div class="section-head">
      <h2>🔥 Best Live Offers</h2>
      <a href="/gyms?offer=1" class="btn btn-outline">View all offers</a>
    </div>
    <section class="grid-3">
      ${bestOffers.length ? bestOffers.map(offer => `
        <div class="card">
          <div class="card-body">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="badge badge-orange">${offer.discount_percent}% OFF</span>
              <span style="font-size:0.82rem; color:#B45309; font-weight:600;">⏳ Ends in ${daysLeft(offer.end_date)} days</span>
            </div>
            <h3 style="margin-top:6px;">${escapeHtml(offer.title)}</h3>
            <p style="color:var(--muted); font-size:0.9rem;">
              At <strong>${escapeHtml(offer.gym_name)}</strong> · ${escapeHtml(offer.gym_area)}
            </p>
            <div class="card-footer">
              ${gymTypeBadge(offer.gym_type)}
              <a href="/gyms/${escapeHtml(offer.gym_slug)}" class="btn btn-primary" style="padding:6px 14px; font-size:0.85rem;">Claim Offer</a>
            </div>
          </div>
        </div>
      `).join('') : '<p style="color:var(--muted);">No live offers right now.</p>'}
    </section>

    <!-- 4. BROWSE BY GYM TYPE -->
    <div class="section-head">
      <h2>Browse by Gym Type</h2>
    </div>
    <section class="grid-3">
      <a href="/gyms?type=male" class="type-card">
        <div>${gymTypeBadge('male')}</div>
        <h3>Male Only Gyms</h3>
        <p style="color:var(--muted); font-size:0.9rem;">Dedicated strength, bodybuilding & cardio centers exclusively for men.</p>
      </a>
      <a href="/gyms?type=female" class="type-card">
        <div>${gymTypeBadge('female')}</div>
        <h3>Female Only Gyms</h3>
        <p style="color:var(--muted); font-size:0.9rem;">Private studios with female trainers, yoga, aerobics & fitness programs.</p>
      </a>
      <a href="/gyms?type=combined" class="type-card">
        <div>${gymTypeBadge('combined')}</div>
        <h3>Combined Gyms</h3>
        <p style="color:var(--muted); font-size:0.9rem;">Gyms offering separate male, female, and unisex membership packages.</p>
      </a>
    </section>

    <!-- 5. POPULAR GYMS -->
    <div class="section-head">
      <h2>Popular Gyms</h2>
      <a href="/gyms" class="btn btn-outline">Explore all gyms</a>
    </div>
    <section class="grid-3">
      ${popularGyms.map(gym => {
        const facs = getFacs.all(gym.id);
        const coverStyle = gym.cover_url ? `background-image: linear-gradient(rgba(0,0,0,0.35), rgba(0,0,0,0.55)), url('${escapeHtml(gym.cover_url)}');` : '';
        return `
          <div class="card">
            <div class="card-cover" style="${coverStyle}">
              <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                ${gymTypeBadge(gym.gym_type)}
                ${gym.best_discount ? `<span class="badge badge-orange">${gym.best_discount}% OFF</span>` : ''}
              </div>
              <div style="font-size:0.85rem; opacity:0.95;">📍 ${escapeHtml(gym.area)}</div>
            </div>
            <div class="card-body">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <h3><a href="/gyms/${escapeHtml(gym.slug)}">${escapeHtml(gym.name)}</a></h3>
                <span style="font-weight:700; font-size:0.9rem;">⭐ ${gym.avg_rating || 'New'}</span>
              </div>
              <div class="fac-tags">
                ${facs.map(f => `<span class="fac-tag">${escapeHtml(f.name)}</span>`).join('')}
              </div>
              <div class="card-footer">
                <div>
                  <span style="font-size:0.8rem; color:var(--muted);">From</span>
                  <strong style="color:var(--primary); font-size:1.05rem;">${gym.min_monthly ? formatBDT(gym.min_monthly) + '/mo' : 'Contact'}</strong>
                </div>
                <a href="/gyms/${escapeHtml(gym.slug)}" class="btn btn-outline" style="padding:6px 12px; font-size:0.85rem;">View Gym</a>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </section>

    <!-- 6. HOW IT WORKS -->
    <div class="section-head">
      <h2>How GymPro Works</h2>
    </div>
    <section class="grid-3">
      <div class="type-card">
        <strong style="color:var(--primary); font-size:1.1rem;">1. Find & Compare</strong>
        <p style="color:var(--muted); font-size:0.9rem;">Filter gyms by area, budget, type, and facilities, or let Smart Match score the top 3 gyms for you.</p>
      </div>
      <div class="type-card">
        <strong style="color:var(--primary); font-size:1.1rem;">2. Customize Inside the Gym</strong>
        <p style="color:var(--muted); font-size:0.9rem;">Choose a package that matches your audience and add optional personal training or locker add-ons.</p>
      </div>
      <div class="type-card">
        <strong style="color:var(--primary); font-size:1.1rem;">3. Pay Online & Start</strong>
        <p style="color:var(--muted); font-size:0.9rem;">Pay securely via bKash, Nagad, or card and get instant digital membership activation and receipt.</p>
      </div>
    </section>

    <!-- 7. OWNER CALL TO ACTION -->
    <section class="cta-banner">
      <div>
        <h2 style="margin-bottom:6px;">Own a gym? Register your gym on GymPro</h2>
        <p style="color:var(--muted);">Create your dedicated gym page, publish packages & offers, and reach thousands of members.</p>
      </div>
      <a href="/register?role=owner" class="btn btn-accent">Register Your Gym →</a>
    </section>
  `;

  res.send(renderLayout({
    title: 'Home',
    active: 'home',
    user: req.session ? req.session.user : null,
    content
  }));
});

module.exports = router;