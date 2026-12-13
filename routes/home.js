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

  // 2. Best Offers
  const bestOffers = db.prepare(`
    SELECT o.*, g.name AS gym_name, g.slug AS gym_slug, g.area AS gym_area, g.gym_type
    FROM offers o
    JOIN gyms g ON g.id = o.gym_id
    WHERE o.status = 'active' AND g.status = 'approved' AND o.start_date <= ? AND o.end_date >= ?
    ORDER BY o.discount_percent DESC
    LIMIT 3
  `).all(today, today);

  // 3. Popular Approved Gyms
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

  // 4. Verified Member Reviews
  const recentReviews = db.prepare(`
    SELECT r.*, u.name AS user_name, g.name AS gym_name, g.slug AS gym_slug, g.area AS gym_area
    FROM reviews r
    JOIN users u ON u.id = r.user_id
    JOIN gyms g ON g.id = r.gym_id
    WHERE r.status = 'visible' AND g.status = 'approved'
    ORDER BY r.rating DESC, r.id DESC
    LIMIT 3
  `).all();

  const getFacs = db.prepare(`
    SELECT f.name FROM facilities f
    JOIN gym_facilities gf ON gf.facility_id = f.id
    WHERE gf.gym_id = ?
    LIMIT 4
  `);

  const popularAreas = ['Dhanmondi', 'Uttara', 'Mirpur', 'Banani', 'Bashundhara'];

  const content = `
    <!-- 1. PREMIUM HERO SECTION -->
    <section class="hero" style="
      background: linear-gradient(135deg, rgba(15, 30, 54, 0.88) 0%, rgba(15, 30, 54, 0.74) 55%, rgba(128, 0, 32, 0.64) 100%), url('/images/hero-gym.jpg') center/cover no-repeat;
      color: #FFFFFF;
      border-radius: 20px;
      padding: 60px 28px;
      box-shadow: 0 20px 45px rgba(15, 30, 54, 0.22);
      border: 1px solid rgba(255, 255, 255, 0.12);
    ">
      <div style="display:inline-block; background:rgba(13, 148, 136, 0.22); border:1px solid #0D9488; color:#5EEAD4; padding:5px 14px; border-radius:999px; font-size:0.8rem; font-weight:700; margin-bottom:14px; letter-spacing:0.5px;">
        VERIFIED GYM MARKETPLACE & SMART MATCH
      </div>
      <h1 style="color:#FFFFFF; font-size:2.35rem; margin-bottom:12px; text-shadow:0 2px 10px rgba(0,0,0,0.35);">
        Find, Customize & Join Your Ideal Gym
      </h1>
      <p style="color:#E2E8F0; max-width:630px; margin:0 auto 24px; font-size:1.02rem;">
        Compare prices per month, explore facilities, use Smart Match, and pay securely online with bKash, Nagad, or card.
      </p>

      <form action="/gyms" method="GET" style="
        max-width: 650px;
        margin: 0 auto;
        background: rgba(255, 255, 255, 0.97);
        backdrop-filter: blur(8px);
        padding: 5px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        gap: 4px;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.25);
        border: 1px solid rgba(255, 255, 255, 0.45);
      ">
        <input type="text" name="q" placeholder="Search gym name or area..." style="
          flex: 1;
          border: none;
          outline: none;
          background: transparent;
          padding: 9px 14px;
          font-size: 0.92rem;
          color: #0F1E36;
        ">
        <span style="width:1px; height:22px; background:#E2E8F0;"></span>
        <select name="type" aria-label="Gym type" style="
          border: none;
          outline: none;
          background: transparent;
          padding: 9px 10px;
          font-size: 0.9rem;
          font-weight: 600;
          color: #334155;
          cursor: pointer;
        ">
          <option value="">All Types</option>
          <option value="male">Male Only</option>
          <option value="female">Female Only</option>
          <option value="combined">Combined</option>
        </select>
        <button type="submit" class="btn btn-primary" style="padding: 10px 22px; white-space: nowrap;">
          Find Gyms
        </button>
      </form>

      <div class="area-chips" style="margin-top:20px; color:#CBD5E1;">
        <span>Popular areas:</span>
        ${popularAreas.map(area => `
          <a href="/gyms?area=${encodeURIComponent(area)}" class="chip" style="background:rgba(255,255,255,0.14); color:#FFFFFF; border:1px solid rgba(255,255,255,0.25);">
            ${area}
          </a>
        `).join('')}
      </div>
    </section>

    <!-- 2. STATS STRIP -->
    <section class="stats-grid">
      <div class="stat-card"><strong style="color:#0F1E36;">${totalGyms}</strong><span>Verified Gyms</span></div>
      <div class="stat-card"><strong style="color:#0D9488;">${activeMembers}</strong><span>Active Members</span></div>
      <div class="stat-card"><strong style="color:#800020;">${liveOffersCount}</strong><span>Live Offers</span></div>
      <div class="stat-card"><strong style="color:#0F1E36;">${totalReviews}</strong><span>Member Reviews</span></div>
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
      <a href="/gyms?type=male" class="type-card" style="
        background: linear-gradient(to top, rgba(15, 30, 54, 0.92) 20%, rgba(15, 30, 54, 0.35) 100%), url('/images/gym-male-1.jpg') center/cover no-repeat;
        color: #FFFFFF;
        min-height: 210px;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        border: none;
      ">
        <div style="margin-bottom:8px;">${gymTypeBadge('male')}</div>
        <h3 style="color:#FFFFFF; margin-bottom:4px;">Male Only Gyms</h3>
        <p style="color:#E2E8F0; font-size:0.88rem; margin:0;">Dedicated strength, bodybuilding & cardio centers exclusively for men.</p>
      </a>

      <a href="/gyms?type=female" class="type-card" style="
        background: linear-gradient(to top, rgba(128, 0, 32, 0.90) 20%, rgba(15, 30, 54, 0.30) 100%), url('/images/gym-female-2.jpg') center/cover no-repeat;
        color: #FFFFFF;
        min-height: 210px;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        border: none;
      ">
        <div style="margin-bottom:8px;">${gymTypeBadge('female')}</div>
        <h3 style="color:#FFFFFF; margin-bottom:4px;">Female Only Gyms</h3>
        <p style="color:#E2E8F0; font-size:0.88rem; margin:0;">Private studios with female trainers, yoga, aerobics & fitness programs.</p>
      </a>

      <a href="/gyms?type=combined" class="type-card" style="
        background: linear-gradient(to top, rgba(15, 30, 54, 0.92) 20%, rgba(13, 148, 136, 0.32) 100%), url('/images/gym-combined-1.jpg') center/cover no-repeat;
        color: #FFFFFF;
        min-height: 210px;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        border: none;
      ">
        <div style="margin-bottom:8px;">${gymTypeBadge('combined')}</div>
        <h3 style="color:#FFFFFF; margin-bottom:4px;">Combined Gyms</h3>
        <p style="color:#E2E8F0; font-size:0.88rem; margin:0;">Gyms offering separate male, female, and unisex membership packages.</p>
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
        const fallbackImg = gym.gym_type === 'female'
          ? '/images/gym-female-1.jpg'
          : gym.gym_type === 'male'
            ? '/images/gym-male-1.jpg'
            : '/images/gym-combined-1.jpg';
        const coverImg = gym.cover_url || gym.image_url || fallbackImg;
        const coverStyle = `background-image: linear-gradient(rgba(15,30,54,0.32), rgba(15,30,54,0.62)), url('${escapeHtml(coverImg)}');`;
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
                <a href="/gyms/${escapeHtml(gym.slug)}" class="btn btn-outline" style="padding:6px 14px; font-size:0.85rem;">View Gym</a>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </section>

    <!-- 6. SMART MATCH INTERACTIVE BANNER -->
    <section style="
      margin: 34px 0 10px;
      background: linear-gradient(125deg, #0F1E36 0%, #1E3A5F 60%, #0D9488 100%);
      border-radius: 18px;
      padding: 28px 30px;
      color: #FFFFFF;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 18px;
      box-shadow: 0 14px 32px rgba(15, 30, 54, 0.16);
    ">
      <div style="max-width: 620px;">
        <span style="display:inline-block; background:rgba(255,255,255,0.16); padding:4px 12px; border-radius:999px; font-size:0.78rem; font-weight:700; margin-bottom:8px;">
          🎯 SMART GYM MATCHER
        </span>
        <h2 style="color:#FFFFFF; margin:0 0 6px; font-size:1.45rem;">Not sure which gym fits your budget & goals?</h2>
        <p style="color:#E2E8F0; margin:0; font-size:0.94rem;">
          Answer 4 quick preferences (area, monthly budget, gym type, and must-have facilities) to get your top 3 ranked gym matches instantly.
        </p>
      </div>
      <a href="/match" class="btn btn-outline">
        Launch Smart Match →
      </a>
    </section>

    <!-- 7. VERIFIED MEMBER REVIEWS -->
    ${recentReviews.length ? `
      <div class="section-head">
        <h2>⭐ Verified Member Experiences</h2>
        <a href="/gyms" class="btn btn-outline">Read more reviews</a>
      </div>
      <section class="grid-3">
        ${recentReviews.map(r => `
          <div class="type-card" style="display:flex; flex-direction:column; justify-content:space-between; border-top:4px solid #0F1E36;">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span style="color:#D97706; font-weight:800; letter-spacing:1px;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
                <span class="badge badge-combined" style="font-size:0.75rem;">Verified Member</span>
              </div>
              <p style="color:var(--text); font-size:0.92rem; line-height:1.5; margin-bottom:14px;">“${escapeHtml(r.comment)}”</p>
            </div>
            <div style="border-top:1px solid var(--border); padding-top:10px; display:flex; justify-content:space-between; align-items:center; font-size:0.84rem;">
              <strong>${escapeHtml(r.user_name)}</strong>
              <a href="/gyms/${escapeHtml(r.gym_slug)}" style="color:var(--primary); font-weight:700;">${escapeHtml(r.gym_name)} →</a>
            </div>
          </div>
        `).join('')}
      </section>
    ` : ''}

    <!-- 8. OWNER CALL TO ACTION -->
    <section class="cta-banner" style="background: linear-gradient(135deg, #0F1E36 0%, #1E293B 100%); color:#FFFFFF; border:1px solid #334155;">
      <div>
        <h2 style="margin-bottom:6px; color:#FFFFFF;">Own a gym? Register your gym on GymPro</h2>
        <p style="color:#CBD5E1;">Create your dedicated gym page, publish packages & offers, and reach thousands of members.</p>
      </div>
      <a href="/register?role=owner" class="btn btn-outline">Register Your Gym →</a>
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