const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, formatBDT, requireRole } = require('../lib/helpers');

// Ensure upload directory exists
const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, 'gym_' + Date.now() + '_' + Math.floor(Math.random() * 1000) + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, allowed.includes(ext));
  }
});

function makeSlug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Math.floor(100 + Math.random() * 900);
}

// ===== GET /owner/dashboard =====
router.get(['/owner', '/owner/dashboard'], requireRole('owner'), (req, res) => {
  const ownerId = req.session.user.id;
  const msg = req.query.msg || '';
  const err = req.query.err || '';

  const gym = db.prepare('SELECT * FROM gyms WHERE owner_id = ?').get(ownerId);

  if (!gym) {
    const content = `
      <div class="auth-box" style="max-width: 620px;">
        <h2>Register Your Gym on GymPro</h2>
        <p style="color:var(--muted); margin-bottom:16px;">Submit your gym profile for Admin verification to start accepting online memberships.</p>
        ${err ? `<div class="alert alert-error">${escapeHtml(err)}</div>` : ''}
        <form action="/owner/gym/create" method="POST">
          <div class="form-group">
            <label>Gym Name *</label>
            <input type="text" name="name" class="form-control" required>
          </div>
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px;">
            <div class="form-group">
              <label>Gym Type / Gender Policy *</label>
              <select name="gym_type" class="form-control" required>
                <option value="combined">Combined (Male & Female)</option>
                <option value="male">Male Only</option>
                <option value="female">Female Only</option>
              </select>
            </div>
            <div class="form-group">
              <label>Area / Neighborhood *</label>
              <input type="text" name="area" placeholder="e.g. Dhanmondi, Uttara, Gulshan" class="form-control" required>
            </div>
          </div>
          <div class="form-group">
            <label>Full Address *</label>
            <input type="text" name="address" class="form-control" required>
          </div>
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px;">
            <div class="form-group">
              <label>Phone *</label>
              <input type="text" name="phone" class="form-control" required>
            </div>
            <div class="form-group">
              <label>Operating Hours</label>
              <input type="text" name="hours" placeholder="e.g. 6:00 AM - 11:00 PM" class="form-control">
            </div>
          </div>
          <div class="form-group">
            <label>Description</label>
            <textarea name="description" rows="3" class="form-control"></textarea>
          </div>
          <button type="submit" class="btn btn-primary">Submit Gym for Approval</button>
        </form>
      </div>
    `;
    return res.send(renderLayout({ title: 'Create Gym Profile', user: req.session.user, activeNav: 'owner', content }));
  }

  const packages = db.prepare('SELECT * FROM packages WHERE gym_id = ? ORDER BY id DESC').all(gym.id);
  const addons = db.prepare('SELECT * FROM addons WHERE gym_id = ? ORDER BY id DESC').all(gym.id);
  const offers = db.prepare('SELECT * FROM offers WHERE gym_id = ? ORDER BY id DESC').all(gym.id);
  const allFacilities = db.prepare('SELECT * FROM facilities ORDER BY name ASC').all();
  const selectedFacIds = new Set(db.prepare('SELECT facility_id FROM gym_facilities WHERE gym_id = ?').all(gym.id).map(r => r.facility_id));
  const equipment = db.prepare('SELECT * FROM gym_equipment WHERE gym_id = ? ORDER BY id DESC').all(gym.id);
  const media = db.prepare('SELECT * FROM gym_media WHERE gym_id = ? ORDER BY id DESC').all(gym.id);
  const faqs = db.prepare('SELECT * FROM gym_faqs WHERE gym_id = ? ORDER BY id DESC').all(gym.id);

  const members = db.prepare(`
    SELECT m.*, u.name AS member_name, u.email AS member_email, u.phone AS member_phone, p.name AS pkg_name
    FROM memberships m
    JOIN users u ON u.id = m.user_id
    JOIN packages p ON p.id = m.package_id
    WHERE m.gym_id = ?
    ORDER BY m.id DESC
  `).all(gym.id);

  const earnings = db.prepare(`
    SELECT COALESCE(SUM(p.amount), 0) AS gross, COALESCE(SUM(p.platform_fee), 0) AS fee
    FROM payments p
    JOIN memberships m ON m.id = p.membership_id
    WHERE m.gym_id = ? AND p.status = 'paid'
  `).get(gym.id);

  const statusBadge = gym.status === 'approved' ? 'badge-combined' : (gym.status === 'pending' ? 'badge-orange' : 'badge-female');

  const content = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:20px;">
      <div>
        <h1>Owner Dashboard — ${escapeHtml(gym.name)}</h1>
        <p style="color:var(--muted);">
          Status: <span class="badge ${statusBadge}">${escapeHtml(gym.status)}</span>
          ${gym.status === 'approved' ? ` · <a href="/gyms/${escapeHtml(gym.slug)}" style="color:var(--primary); font-weight:600;">View Public Page →</a>` : ''}
        </p>
      </div>
      <div style="background:#fff; padding:12px 18px; border-radius:10px; border:1px solid var(--border); text-align:right;">
        <div style="font-size:0.8rem; color:var(--muted);">Net Earnings (After Platform Fee)</div>
        <div style="font-size:1.4rem; font-weight:800; color:var(--primary);">${formatBDT(earnings.gross - earnings.fee)}</div>
      </div>
    </div>

    ${msg ? `<div class="alert alert-success">${escapeHtml(msg)}</div>` : ''}
    ${err ? `<div class="alert alert-error">${escapeHtml(err)}</div>` : ''}

    <!-- 1. Gym Profile & Facilities -->
    <form action="/owner/gym/update" method="POST" class="gym-section">
      <h2>1. Gym Profile & Facilities</h2>
      <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px;">
        <div class="form-group">
          <label>Gym Name</label>
          <input type="text" name="name" value="${escapeHtml(gym.name)}" class="form-control" required>
        </div>
        <div class="form-group">
          <label>Gym Type</label>
          <select name="gym_type" class="form-control">
            <option value="combined" ${gym.gym_type === 'combined' ? 'selected' : ''}>Combined</option>
            <option value="male" ${gym.gym_type === 'male' ? 'selected' : ''}>Male Only</option>
            <option value="female" ${gym.gym_type === 'female' ? 'selected' : ''}>Female Only</option>
          </select>
        </div>
        <div class="form-group">
          <label>Area</label>
          <input type="text" name="area" value="${escapeHtml(gym.area)}" class="form-control" required>
        </div>
        <div class="form-group">
          <label>Operating Hours</label>
          <input type="text" name="hours" value="${escapeHtml(gym.hours || '')}" class="form-control">
        </div>
        <div class="form-group">
          <label>Phone</label>
          <input type="text" name="phone" value="${escapeHtml(gym.phone || '')}" class="form-control">
        </div>
        <div class="form-group">
          <label>Email</label>
          <input type="email" name="email" value="${escapeHtml(gym.email || '')}" class="form-control">
        </div>
      </div>
      <div class="form-group">
        <label>Address</label>
        <input type="text" name="address" value="${escapeHtml(gym.address)}" class="form-control" required>
      </div>
      <div class="form-group">
        <label>Description</label>
        <textarea name="description" rows="2" class="form-control">${escapeHtml(gym.description || '')}</textarea>
      </div>
      <div class="form-group">
        <label>Available Facilities</label>
        <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:6px;">
          ${allFacilities.map(f => `
            <label style="display:inline-flex; align-items:center; gap:5px; font-weight:normal; background:var(--bg); padding:5px 10px; border-radius:6px; border:1px solid var(--border);">
              <input type="checkbox" name="facility_ids" value="${f.id}" ${selectedFacIds.has(f.id) ? 'checked' : ''}>${escapeHtml(f.name)}
            </label>
          `).join('')}
        </div>
      </div>
      <button type="submit" class="btn btn-primary">Save Gym Profile</button>
    </form>

    <!-- 2. Packages & Add-ons -->
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px; margin-bottom:20px;">
      <section class="gym-section" style="margin:0;">
        <h2>2. Membership Packages (${packages.length})</h2>
        <form action="/owner/packages" method="POST" style="margin-bottom:14px;">
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-bottom:8px;">
            <input type="text" name="name" placeholder="Package Name" class="form-control" required>
            <input type="number" name="price" placeholder="Price (BDT)" class="form-control" required>
            <input type="number" name="duration_months" placeholder="Months (e.g. 1)" min="1" value="1" class="form-control" required>
            <select name="audience" class="form-control">
              <option value="all">Audience: All</option>
              <option value="male">Male Only</option>
              <option value="female">Female Only</option>
              <option value="student">Student</option>
            </select>
          </div>
          <input type="text" name="features" placeholder="Features (comma-separated)" class="form-control" style="margin-bottom:8px;">
          <button type="submit" class="btn btn-primary btn-sm">+ Add Package</button>
        </form>
        ${packages.map(p => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px; border:1px solid var(--border); border-radius:8px; margin-bottom:6px; font-size:0.86rem;">
            <div><strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.audience)}) — ${formatBDT(p.price)} /${p.duration_months} mo</div>
            <form action="/owner/packages/${p.id}/delete" method="POST" style="margin:0;">
              <button type="submit" class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:#991B1B;">Delete</button>
            </form>
          </div>
        `).join('')}
      </section>

      <section class="gym-section" style="margin:0;">
        <h2>3. Optional Add-ons (${addons.length})</h2>
        <form action="/owner/addons" method="POST" style="margin-bottom:14px;">
          <div style="display:grid; grid-template-columns: 1.5fr 1fr; gap:8px; margin-bottom:8px;">
            <input type="text" name="name" placeholder="Add-on (e.g. Personal Trainer)" class="form-control" required>
            <input type="number" name="price" placeholder="Price (BDT)" class="form-control" required>
          </div>
          <input type="text" name="description" placeholder="Short description" class="form-control" style="margin-bottom:8px;">
          <button type="submit" class="btn btn-primary btn-sm">+ Add Add-on</button>
        </form>
        ${addons.map(a => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px; border:1px solid var(--border); border-radius:8px; margin-bottom:6px; font-size:0.86rem;">
            <div><strong>${escapeHtml(a.name)}</strong> — +${formatBDT(a.price)}</div>
            <form action="/owner/addons/${a.id}/delete" method="POST" style="margin:0;">
              <button type="submit" class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:#991B1B;">Delete</button>
            </form>
          </div>
        `).join('')}
      </section>
    </div>

    <!-- 4. Promotional Offers & Equipment -->
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px; margin-bottom:20px;">
      <section class="gym-section" style="margin:0;">
        <h2>4. Promotional Offers (${offers.length})</h2>
        <form action="/owner/offers" method="POST" style="margin-bottom:14px;">
          <div style="display:grid; grid-template-columns: 1.5fr 1fr; gap:8px; margin-bottom:8px;">
            <input type="text" name="title" placeholder="Offer Title" class="form-control" required>
            <input type="number" name="discount_percent" placeholder="Discount %" min="1" max="90" class="form-control" required>
            <input type="date" name="start_date" class="form-control" required>
            <input type="date" name="end_date" class="form-control" required>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">+ Launch Offer</button>
        </form>
        ${offers.map(o => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px; border:1px solid var(--border); border-radius:8px; margin-bottom:6px; font-size:0.86rem;">
            <div><strong>${escapeHtml(o.title)}</strong> (${o.discount_percent}\% OFF) · Ends ${escapeHtml(o.end_date)}</div>
            <form action="/owner/offers/${o.id}/delete" method="POST" style="margin:0;">
              <button type="submit" class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:#991B1B;">Delete</button>
            </form>
          </div>
        `).join('')}
      </section>

      <section class="gym-section" style="margin:0;">
        <h2>5. Gym Equipment (${equipment.length})</h2>
        <form action="/owner/equipment" method="POST" style="margin-bottom:14px;">
          <div style="display:grid; grid-template-columns: 1.5fr 1fr 0.7fr; gap:8px; margin-bottom:8px;">
            <input type="text" name="name" placeholder="Equipment Name" class="form-control" required>
            <input type="text" name="category" placeholder="Category (Cardio/Weights)" class="form-control">
            <input type="number" name="quantity" value="1" min="1" class="form-control" required>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">+ Add Equipment</button>
        </form>
        ${equipment.map(e => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px; border:1px solid var(--border); border-radius:8px; margin-bottom:6px; font-size:0.86rem;">
            <div><strong>${escapeHtml(e.name)}</strong> (${escapeHtml(e.category || 'General')}) ×${e.quantity}</div>
            <form action="/owner/equipment/${e.id}/delete" method="POST" style="margin:0;">
              <button type="submit" class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:#991B1B;">Delete</button>
            </form>
          </div>
        `).join('')}
      </section>
    </div>

    <!-- 6. Photos / Videos & AI FAQs -->
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:20px; margin-bottom:20px;">
      <section class="gym-section" style="margin:0;">
        <h2>6. Photos & YouTube Tour (${media.length})</h2>
        <form action="/owner/media/photo" method="POST" enctype="multipart/form-data" style="display:flex; gap:8px; margin-bottom:10px;">
          <input type="file" name="photo" accept="image/*" class="form-control" required>
          <button type="submit" class="btn btn-primary btn-sm">Upload Photo</button>
        </form>
        <form action="/owner/media/video" method="POST" style="display:flex; gap:8px; margin-bottom:12px;">
          <input type="url" name="youtube_url" placeholder="YouTube Video URL" class="form-control" required>
          <button type="submit" class="btn btn-outline btn-sm">Add Video</button>
        </form>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          ${media.map(m => `
            <div style="border:1px solid var(--border); padding:6px 10px; border-radius:6px; font-size:0.82rem; display:flex; align-items:center; gap:6px;">
              <span>${m.media_type === 'photo' ? '🖼️ Photo' : '▶️ Video'}</span>
              <form action="/owner/media/${m.id}/delete" method="POST" style="margin:0;">
                <button type="submit" style="background:none; border:none; color:#991B1B; cursor:pointer; font-weight:bold;">×</button>
              </form>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="gym-section" style="margin:0;">
        <h2>7. AI Chatbot Knowledge Base / FAQs (${faqs.length})</h2>
        <form action="/owner/faqs" method="POST" style="margin-bottom:12px;">
          <input type="text" name="question" placeholder="Question (e.g. Is parking available?)" class="form-control" style="margin-bottom:6px;" required>
          <input type="text" name="answer" placeholder="Verified Answer" class="form-control" style="margin-bottom:6px;" required>
          <button type="submit" class="btn btn-primary btn-sm">+ Save FAQ for AI</button>
        </form>
        ${faqs.map(f => `
          <div style="padding:8px; border:1px solid var(--border); border-radius:8px; margin-bottom:6px; font-size:0.84rem;">
            <div style="display:flex; justify-content:space-between;">
              <strong>Q: ${escapeHtml(f.question)}</strong>
              <form action="/owner/faqs/${f.id}/delete" method="POST" style="margin:0;">
                <button type="submit" style="background:none; border:none; color:#991B1B; cursor:pointer;">Delete</button>
              </form>
            </div>
            <div style="color:var(--muted);">A: ${escapeHtml(f.answer)}</div>
          </div>
        `).join('')}
      </section>
    </div>

    <!-- 8. Enrolled Members -->
    <section class="gym-section">
      <h2>8. Enrolled Members (${members.length})</h2>
      ${members.length === 0 ? `<p style="color:var(--muted);">No members enrolled yet.</p>` : `
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>Member</th><th>Package</th><th>Paid</th><th>Validity</th><th>Status</th></tr></thead>
            <tbody>
              ${members.map(m => `
                <tr>
                  <td><strong>${escapeHtml(m.member_name)}</strong><br><span style="font-size:0.8rem; color:var(--muted);">${escapeHtml(m.member_email)}</span></td>
                  <td>${escapeHtml(m.pkg_name)}</td>
                  <td>${formatBDT(m.total_price)}</td>
                  <td>${m.start_date ? `${m.start_date} →${m.end_date}` : 'Pending'}</td>
                  <td><span class="badge ${m.status === 'active' ? 'badge-combined' : 'badge-orange'}">${escapeHtml(m.status)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;

  res.send(renderLayout({ title: 'Owner Dashboard', user: req.session.user, activeNav: 'owner', content }));
});

// ===== Create / Update Gym =====
router.post('/owner/gym/create', requireRole('owner'), (req, res) => {
  const { name, gym_type, area, address, phone, hours, description } = req.body;
  if (!name || !area || !address) return res.redirect('/owner/dashboard?err=Required+fields+missing');
  const slug = makeSlug(name);
  db.prepare(`
    INSERT INTO gyms (owner_id, name, slug, gym_type, area, address, phone, email, hours, description, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
  `).run(req.session.user.id, name.trim(), slug, gym_type || 'combined', area.trim(), address.trim(), (phone || '').trim(), req.session.user.email, (hours || '').trim(), (description || '').trim());
  res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Gym submitted for Admin approval!'));
});

router.post('/owner/gym/update', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT * FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (!gym) return res.redirect('/owner/dashboard');
  const { name, gym_type, area, address, phone, email, hours, description } = req.body;
  let facIds = req.body.facility_ids || [];
  if (!Array.isArray(facIds)) facIds = [facIds];

  db.transaction(() => {
    db.prepare(`
      UPDATE gyms SET name = ?, gym_type = ?, area = ?, address = ?, phone = ?, email = ?, hours = ?, description = ?
      WHERE id = ?
    `).run(name.trim(), gym_type, area.trim(), address.trim(), (phone || '').trim(), (email || '').trim(), (hours || '').trim(), (description || '').trim(), gym.id);

    db.prepare('DELETE FROM gym_facilities WHERE gym_id = ?').run(gym.id);
    const ins = db.prepare('INSERT OR IGNORE INTO gym_facilities (gym_id, facility_id) VALUES (?, ?)');
    for (const fid of facIds) {
      if (Number(fid)) ins.run(gym.id, Number(fid));
    }
  })();

  res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Gym profile updated!'));
});

// ===== Packages, Addons, Offers, Equipment, Media, FAQs CRUD =====
router.post('/owner/packages', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (!gym) return res.redirect('/owner/dashboard');
  const { name, price, duration_months, audience, features } = req.body;
  db.prepare('INSERT INTO packages (gym_id, name, price, duration_months, audience, features) VALUES (?, ?, ?, ?, ?, ?)').run(
    gym.id, name.trim(), Number(price), Number(duration_months || 1), audience || 'all', (features || '').trim()
  );
  res.redirect('/owner/dashboard?msg=Package+added');
});

router.post('/owner/packages/:id/delete', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym) db.prepare('DELETE FROM packages WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
  res.redirect('/owner/dashboard?msg=Package+deleted');
});

router.post('/owner/addons', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (!gym) return res.redirect('/owner/dashboard');
  const { name, price, description } = req.body;
  db.prepare('INSERT INTO addons (gym_id, name, price, description) VALUES (?, ?, ?, ?)').run(gym.id, name.trim(), Number(price), (description || '').trim());
  res.redirect('/owner/dashboard?msg=Add-on+added');
});

router.post('/owner/addons/:id/delete', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym) db.prepare('DELETE FROM addons WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
  res.redirect('/owner/dashboard?msg=Add-on+deleted');
});

router.post('/owner/offers', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (!gym) return res.redirect('/owner/dashboard');
  const { title, discount_percent, start_date, end_date } = req.body;
  db.prepare('INSERT INTO offers (gym_id, title, discount_percent, start_date, end_date, status) VALUES (?, ?, ?, ?, ?, ?)').run(
    gym.id, title.trim(), Number(discount_percent), start_date, end_date, 'active'
  );
  res.redirect('/owner/dashboard?msg=Offer+created');
});

router.post('/owner/offers/:id/delete', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym) db.prepare('DELETE FROM offers WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
  res.redirect('/owner/dashboard?msg=Offer+deleted');
});

router.post('/owner/equipment', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (!gym) return res.redirect('/owner/dashboard');
  const { name, category, quantity } = req.body;
  db.prepare('INSERT INTO gym_equipment (gym_id, name, category, quantity) VALUES (?, ?, ?, ?)').run(gym.id, name.trim(), (category || 'General').trim(), Number(quantity || 1));
  res.redirect('/owner/dashboard?msg=Equipment+added');
});

router.post('/owner/equipment/:id/delete', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym) db.prepare('DELETE FROM gym_equipment WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
  res.redirect('/owner/dashboard?msg=Equipment+deleted');
});

router.post('/owner/media/photo', requireRole('owner'), upload.single('photo'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym && req.file) {
    db.prepare('INSERT INTO gym_media (gym_id, media_type, url) VALUES (?, ?, ?)').run(gym.id, 'photo', '/uploads/' + req.file.filename);
  }
  res.redirect('/owner/dashboard?msg=Photo+uploaded');
});

router.post('/owner/media/video', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym && req.body.youtube_url) {
    db.prepare('INSERT INTO gym_media (gym_id, media_type, url) VALUES (?, ?, ?)').run(gym.id, 'video', req.body.youtube_url.trim());
  }
  res.redirect('/owner/dashboard?msg=Video+added');
});

router.post('/owner/media/:id/delete', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym) db.prepare('DELETE FROM gym_media WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
  res.redirect('/owner/dashboard?msg=Media+deleted');
});

router.post('/owner/faqs', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (!gym) return res.redirect('/owner/dashboard');
  const { question, answer } = req.body;
  db.prepare('INSERT INTO gym_faqs (gym_id, question, answer) VALUES (?, ?, ?)').run(gym.id, question.trim(), answer.trim());
  res.redirect('/owner/dashboard?msg=FAQ+added');
});

router.post('/owner/faqs/:id/delete', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  if (gym) db.prepare('DELETE FROM gym_faqs WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
  res.redirect('/owner/dashboard?msg=FAQ+deleted');
});

module.exports = router;