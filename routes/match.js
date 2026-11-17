const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, formatBDT, gymTypeBadge } = require('../lib/helpers');

// Reusable Smart Match scoring function (Step 12-e Platform AI Chatbot-eo eta use hobe)
function runSmartMatch({ gender = 'any', goal = 'general', area = '', budget = 0, wantedFacilities = [] }) {
  const today = new Date().toISOString().slice(0, 10);

  let gyms = db.prepare(`
    SELECT g.*,
      (SELECT MIN(price / duration_months) FROM packages p WHERE p.gym_id = g.id AND p.is_active = 1) AS min_monthly,
      (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.gym_id = g.id AND r.status = 'visible') AS avg_rating,
      (SELECT MAX(discount_percent) FROM offers o WHERE o.gym_id = g.id AND o.status = 'active' AND o.start_date <= ? AND o.end_date >= ?) AS best_discount
    FROM gyms g
    WHERE g.status = 'approved'
  `).all(today, today);

  // Gender safety filter: Male user does not see female-only; female does not see male-only
  if (gender === 'male') {
    gyms = gyms.filter(g => g.gym_type !== 'female');
  } else if (gender === 'female') {
    gyms = gyms.filter(g => g.gym_type !== 'male');
  }

  const getFacs = db.prepare(`
    SELECT f.id, f.name FROM facilities f
    JOIN gym_facilities gf ON gf.facility_id = f.id
    WHERE gf.gym_id = ?
  `);

  const scored = gyms.map(gym => {
    const facs = getFacs.all(gym.id);
    const facIds = new Set(facs.map(f => String(f.id)));
    const facNamesLower = facs.map(f => f.name.toLowerCase());

    let score = 0;
    const reasons = [];

    // 1. Budget (35 points)
    const b = Number(budget);
    if (b > 0 && gym.min_monthly) {
      if (gym.min_monthly <= b) {
        score += 35;
        reasons.push(`Fits within your ৳${b} monthly budget (${formatBDT(gym.min_monthly)}/mo)`);
      } else if (gym.min_monthly <= b * 1.2) {
        score += 15;
        reasons.push(`Slightly above budget at ${formatBDT(gym.min_monthly)}/mo`);
      }
    } else if (!b && gym.min_monthly) {
      score += 20;
    }

    // 2. Area (20 points)
    if (area.trim() && gym.area.toLowerCase().includes(area.trim().toLowerCase())) {
      score += 20;
      reasons.push(`Located in ${gym.area}`);
    }

    // 3. Facilities (25 points)
    if (wantedFacilities.length > 0) {
      const matchedCount = wantedFacilities.filter(id => facIds.has(String(id))).length;
      const pts = 25 * (matchedCount / wantedFacilities.length);
      score += pts;
      if (matchedCount > 0) {
        reasons.push(`Has ${matchedCount}/${wantedFacilities.length} of your must-have facilities`);
      }
    } else {
      score += 15;
    }

    // 4. Goal (10 points)
    if (goal === 'lose_weight') {
      if (facNamesLower.some(n => n.includes('cardio'))) {
        score += 10;
        reasons.push('Equipped with Cardio Zone for weight loss');
      } else {
        score += 3;
      }
    } else if (goal === 'build_muscle') {
      if (facNamesLower.some(n => n.includes('trainer'))) {
        score += 10;
        reasons.push('Includes Personal Trainer support for muscle building');
      } else {
        score += 3;
      }
    } else if (goal === 'yoga') {
      if (facNamesLower.some(n => n.includes('yoga')) || gym.name.toLowerCase().includes('yoga')) {
        score += 10;
        reasons.push('Dedicated Yoga facilities available');
      } else {
        score += 3;
      }
    } else {
      score += 10;
      reasons.push('Great all-round setup for general fitness');
    }

    // 5. Rating (up to 6 pts) + Live Offer (4 pts)
    if (gym.avg_rating) {
      score += (gym.avg_rating / 5) * 6;
      if (gym.avg_rating >= 4) reasons.push(`Highly rated (${gym.avg_rating} ★)`);
    }
    if (gym.best_discount) {
      score += 4;
      reasons.push(`Active ${gym.best_discount}% OFF offer`);
    }

    // Never above 99%
    const matchPercent = Math.min(99, Math.max(10, Math.round(score)));

    return {
      ...gym,
      facilities: facs.map(f => f.name),
      matchPercent,
      reasons
    };
  });

  // Sort highest score first and return top 3
  scored.sort((a, b) => b.matchPercent - a.matchPercent);
  return scored.slice(0, 3);
}

// ===== GET /match =====
router.get('/match', (req, res) => {
  const { submitted = '', gender = 'any', goal = 'general', area = '', budget = '' } = req.query;
  let wantedFacilities = req.query.facilities || [];
  if (!Array.isArray(wantedFacilities)) wantedFacilities = [wantedFacilities];

  const allFacilities = db.prepare('SELECT * FROM facilities ORDER BY name ASC').all();

  const results = submitted === '1'
    ? runSmartMatch({ gender, goal, area, budget, wantedFacilities })
    : [];

  const content = `
    <div style="max-width: 860px; margin: 0 auto;">
      <h1>🎯 Smart Gym Match</h1>
      <p style="color:var(--muted); margin-bottom:20px;">Tell us your preferences. Our rule-based engine scores every gym out of 100 and recommends your top 3 matches with clear reasons.</p>

      <form action="/match" method="GET" class="filter-panel">
        <input type="hidden" name="submitted" value="1">

        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:14px; margin-bottom:16px;">
          <div class="form-group" style="margin:0;">
            <label for="gender">I am</label>
            <select id="gender" name="gender" class="form-control">
              <option value="any" ${gender === 'any' ? 'selected' : ''}>Any / No Preference</option>
              <option value="male" ${gender === 'male' ? 'selected' : ''}>Male</option>
              <option value="female" ${gender === 'female' ? 'selected' : ''}>Female</option>
            </select>
          </div>

          <div class="form-group" style="margin:0;">
            <label for="goal">Primary Fitness Goal</label>
            <select id="goal" name="goal" class="form-control">
              <option value="general" ${goal === 'general' ? 'selected' : ''}>General Fitness</option>
              <option value="lose_weight" ${goal === 'lose_weight' ? 'selected' : ''}>Lose Weight</option>
              <option value="build_muscle" ${goal === 'build_muscle' ? 'selected' : ''}>Build Muscle</option>
              <option value="yoga" ${goal === 'yoga' ? 'selected' : ''}>Yoga & Flexibility</option>
            </select>
          </div>

          <div class="form-group" style="margin:0;">
            <label for="area">Preferred Area</label>
            <input type="text" id="area" name="area" value="${escapeHtml(area)}" class="form-control" placeholder="e.g. Dhanmondi, Uttara">
          </div>

          <div class="form-group" style="margin:0;">
            <label for="budget">Monthly Budget (৳)</label>
            <input type="number" id="budget" name="budget" value="${escapeHtml(budget)}" class="form-control" placeholder="e.g. 2500">
          </div>
        </div>

        <div class="form-group">
          <label>Must-Have Facilities</label>
          <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:6px;">
            ${allFacilities.map(f => `
              <label style="background:var(--bg); border:1px solid var(--border); padding:6px 12px; border-radius:8px; font-size:0.88rem; cursor:pointer;">
                <input type="checkbox" name="facilities" value="${f.id}" ${wantedFacilities.includes(String(f.id)) ? 'checked' : ''}>
                ${escapeHtml(f.name)}
              </label>
            `).join('')}
          </div>
        </div>

        <button type="submit" class="btn btn-primary" style="padding:10px 24px;">Find My Top 3 Matches</button>
      </form>

      ${submitted === '1' ? `
        <h2 style="margin: 26px 0 14px;">Top ${results.length} Recommended Gyms</h2>
        ${results.length === 0 ? `
          <div class="type-card"><p>No matching gyms found for your selection. Try broadening your filters.</p></div>
        ` : `
          <div style="display:flex; flex-direction:column; gap:16px;">
            ${results.map((gym, index) => `
              <div class="gym-section" style="margin:0; border-left: 5px solid var(--primary);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
                  <div>
                    <div style="display:flex; gap:8px; align-items:center; margin-bottom:6px;">
                      <span class="badge badge-orange">#${index + 1} Match · ${gym.matchPercent}% Score</span>
                      ${gymTypeBadge(gym.gym_type)}
                    </div>
                    <h3><a href="/gyms/${escapeHtml(gym.slug)}" style="color:var(--primary);">${escapeHtml(gym.name)}</a></h3>
                    <p style="color:var(--muted); font-size:0.9rem;">📍 ${escapeHtml(gym.area)} · From <strong>${gym.min_monthly ? formatBDT(gym.min_monthly) + '/mo' : 'N/A'}</strong></p>
                  </div>
                  <a href="/gyms/${escapeHtml(gym.slug)}" class="btn btn-primary">Open Gym & Join →</a>
                </div>

                <div style="margin-top:12px; background:var(--bg); padding:12px 14px; border-radius:8px;">
                  <strong style="font-size:0.86rem; color:var(--text);">Why this gym matched:</strong>
                  <ul style="margin:6px 0 0 18px; font-size:0.88rem; color:var(--muted);">
                    ${gym.reasons.map(r => `<li>${escapeHtml(r)}</li>`).join('')}
                  </ul>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      ` : ''}
    </div>
  `;

  res.send(renderLayout({
    title: 'Smart Match',
    active: 'match',
    user: req.session.user,
    content
  }));
});

module.exports = router;
module.exports.runSmartMatch = runSmartMatch;