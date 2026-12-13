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

// ===== SCHEMA-SAFE DB HELPERS =====
function getTableCols(tableName) {
  try {
    return new Set(db.prepare(`PRAGMA table_info(${tableName})`).all().map(c => c.name));
  } catch (_) {
    return new Set();
  }
}

function safeInsert(tableName, dataObj) {
  const cols = getTableCols(tableName);
  const keys = Object.keys(dataObj).filter(k => cols.has(k) && dataObj[k] !== undefined);
  const placeholders = keys.map(() => '?').join(', ');
  const values = keys.map(k => dataObj[k]);
  return db.prepare(`INSERT INTO ${tableName} (${keys.join(', ')}) VALUES (${placeholders})`).run(...values);
}

function safeUpdate(tableName, id, gymId, dataObj) {
  const cols = getTableCols(tableName);
  const keys = Object.keys(dataObj).filter(k => cols.has(k) && dataObj[k] !== undefined);
  if (!keys.length) return;
  const setClause = keys.map(k => `${k} = ?`).join(', ');
  const values = keys.map(k => dataObj[k]);
  return db.prepare(`UPDATE ${tableName} SET ${setClause} WHERE id = ? AND gym_id = ?`).run(...values, id, gymId);
}

// ===== GET /owner/dashboard =====
router.get(['/owner', '/owner/dashboard'], requireRole('owner'), (req, res) => {
  const ownerId = req.session.user.id;
  const msg = req.query.msg || '';
  const err = req.query.err || '';

  const gym = db.prepare('SELECT * FROM gyms WHERE owner_id = ?').get(ownerId);

  if (!gym) {
    const content = `
      <div class="auth-box" style="max-width: 620px; margin: 24px auto; padding: 28px;">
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
    return res.send(renderLayout({ title: 'Create Gym Profile', user: req.session.user, active: 'owner', content }));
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

  const payCols = getTableCols('payments');
  const feeSelect = payCols.has('platform_fee') ? 'COALESCE(SUM(p.platform_fee), 0)' : '0';
  const earnings = db.prepare(`
    SELECT COALESCE(SUM(p.amount), 0) AS gross, ${feeSelect} AS fee
    FROM payments p
    JOIN memberships m ON m.id = p.membership_id
    WHERE m.gym_id = ? AND p.status = 'paid'
  `).get(gym.id);

  const statusBadge = gym.status === 'approved' ? 'badge-combined' : (gym.status === 'pending' ? 'badge-orange' : 'badge-female');

  const content = `
    <style>
      .owner-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
      .item-card { border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; margin-bottom: 8px; background: #FAFBFC; }
      .item-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 0.87rem; }
      .item-actions { display: flex; gap: 6px; flex-shrink: 0; }
      .edit-drawer { display: none; margin-top: 10px; padding-top: 10px; border-top: 1px dashed #CBD5E1; }
      .edit-drawer.open { display: block; }
      @media (max-width: 820px) { .owner-grid-2 { grid-template-columns: 1fr; } }
    </style>

    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:20px;">
      <div>
        <h1>Owner Dashboard — ${escapeHtml(gym.name)}</h1>
        <p style="color:var(--muted);">
          Status: <span class="badge ${statusBadge}">${escapeHtml(gym.status)}</span>
          ${gym.status === 'approved' ? ` · <a href="/gyms/${escapeHtml(gym.slug)}" style="color:var(--primary); font-weight:700;">View Public Page →</a>` : ''}
        </p>
      </div>
      <div style="background:#fff; padding:12px 18px; border-radius:12px; border:1px solid var(--border); text-align:right;">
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
            <label style="display:inline-flex; align-items:center; gap:5px; font-weight:normal; background:var(--bg); padding:6px 11px; border-radius:8px; border:1px solid var(--border); cursor:pointer;">
              <input type="checkbox" name="facility_ids" value="${f.id}" ${selectedFacIds.has(f.id) ? 'checked' : ''}>${escapeHtml(f.name)}
            </label>
          `).join('')}
        </div>
      </div>
      <button type="submit" class="btn btn-primary">Save Gym Profile</button>
    </form>

    <!-- 2. Packages & 3. Add-ons -->
    <div class="owner-grid-2">
      <section class="gym-section" style="margin:0;">
        <h2>2. Membership Packages (${packages.length})</h2>
        <form action="/owner/packages" method="POST" style="margin-bottom:14px;">
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-bottom:8px;">
            <input type="text" name="name" placeholder="Package Name" class="form-control" required>
            <input type="number" name="price" placeholder="Price (BDT)" min="1" class="form-control" required>
            <input type="number" name="duration_months" placeholder="Months (e.g. 1)" min="1" value="1" class="form-control" required>
            <select name="audience" class="form-control">
              <option value="all">Audience: All</option>
              <option value="male">Male Only</option>
              <option value="female">Female Only</option>
              <option value="student">Student</option>
            </select>
          </div>
          <input type="text" name="features" placeholder="Features (comma-separated)" class="form-control" style="margin-bottom:8px;">
          <button type="submit" class="btn btn-primary">+ Add Package</button>
        </form>

        ${packages.map(p => `
          <div class="item-card">
            <div class="item-row">
              <div>
                <strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.audience || 'all')}) — <strong>${formatBDT(p.price)}</strong> /${p.duration_months} mo
                ${p.features ? `<div style="font-size:0.78rem; color:var(--muted);">${escapeHtml(p.features)}</div>` : ''}
              </div>
              <div class="item-actions">
                <button type="button" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem;" onclick="toggleEdit('pkg-edit-${p.id}')">Edit</button>
                <form action="/owner/packages/${p.id}/delete" method="POST" style="margin:0;">
                  <button type="submit" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem; color:#991B1B;">Delete</button>
                </form>
              </div>
            </div>
            <form action="/owner/packages/${p.id}/update" method="POST" class="edit-drawer" id="pkg-edit-${p.id}">
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px; margin-bottom:6px;">
                <input type="text" name="name" value="${escapeHtml(p.name)}" class="form-control" required>
                <input type="number" name="price" value="${p.price}" min="1" class="form-control" required>
                <input type="number" name="duration_months" value="${p.duration_months}" min="1" class="form-control" required>
                <select name="audience" class="form-control">
                  <option value="all" ${p.audience === 'all' ? 'selected' : ''}>Audience: All</option>
                  <option value="male" ${p.audience === 'male' ? 'selected' : ''}>Male Only</option>
                  <option value="female" ${p.audience === 'female' ? 'selected' : ''}>Female Only</option>
                  <option value="student" ${p.audience === 'student' ? 'selected' : ''}>Student</option>
                </select>
              </div>
              <input type="text" name="features" value="${escapeHtml(p.features || '')}" placeholder="Features" class="form-control" style="margin-bottom:6px;">
              <button type="submit" class="btn btn-accent" style="padding:5px 12px; font-size:0.8rem;">Save Changes</button>
            </form>
          </div>
        `).join('')}
      </section>

      <section class="gym-section" style="margin:0;">
        <h2>3. Optional Add-ons (${addons.length})</h2>
        <form action="/owner/addons" method="POST" style="margin-bottom:14px;">
          <div style="display:grid; grid-template-columns: 1.5fr 1fr; gap:8px; margin-bottom:8px;">
            <input type="text" name="name" placeholder="Add-on (e.g. Personal Trainer)" class="form-control" required>
            <input type="number" name="price" placeholder="Price (BDT)" min="1" class="form-control" required>
          </div>
          <input type="text" name="description" placeholder="Short description (optional)" class="form-control" style="margin-bottom:8px;">
          <button type="submit" class="btn btn-primary">+ Add Add-on</button>
        </form>

        ${addons.map(a => `
          <div class="item-card">
            <div class="item-row">
              <div>
                <strong>${escapeHtml(a.name)}</strong> — <strong>+${formatBDT(a.price)}</strong>
                ${a.description ? `<div style="font-size:0.78rem; color:var(--muted);">${escapeHtml(a.description)}</div>` : ''}
              </div>
              <div class="item-actions">
                <button type="button" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem;" onclick="toggleEdit('addon-edit-${a.id}')">Edit</button>
                <form action="/owner/addons/${a.id}/delete" method="POST" style="margin:0;">
                  <button type="submit" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem; color:#991B1B;">Delete</button>
                </form>
              </div>
            </div>
            <form action="/owner/addons/${a.id}/update" method="POST" class="edit-drawer" id="addon-edit-${a.id}">
              <div style="display:grid; grid-template-columns: 1.5fr 1fr; gap:6px; margin-bottom:6px;">
                <input type="text" name="name" value="${escapeHtml(a.name)}" class="form-control" required>
                <input type="number" name="price" value="${a.price}" min="1" class="form-control" required>
              </div>
              <input type="text" name="description" value="${escapeHtml(a.description || '')}" placeholder="Description" class="form-control" style="margin-bottom:6px;">
              <button type="submit" class="btn btn-accent" style="padding:5px 12px; font-size:0.8rem;">Save Changes</button>
            </form>
          </div>
        `).join('')}
      </section>
    </div>

    <!-- 4. Promotional Offers & 5. Equipment -->
    <div class="owner-grid-2">
      <section class="gym-section" style="margin:0;">
        <h2>4. Promotional Offers (${offers.length})</h2>
        <form action="/owner/offers" method="POST" style="margin-bottom:14px;">
          <div style="display:grid; grid-template-columns: 1.5fr 1fr; gap:8px; margin-bottom:8px;">
            <input type="text" name="title" placeholder="Offer Title" class="form-control" required>
            <input type="number" name="discount_percent" placeholder="Discount %" min="1" max="90" class="form-control" required>
            <input type="date" name="start_date" class="form-control" required>
            <input type="date" name="end_date" class="form-control" required>
          </div>
          <button type="submit" class="btn btn-primary">+ Launch Offer</button>
        </form>

        ${offers.map(o => `
          <div class="item-card">
            <div class="item-row">
              <div><strong>${escapeHtml(o.title)}</strong> (${o.discount_percent}% OFF) · Ends ${escapeHtml(o.end_date)}</div>
              <div class="item-actions">
                <button type="button" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem;" onclick="toggleEdit('offer-edit-${o.id}')">Edit</button>
                <form action="/owner/offers/${o.id}/delete" method="POST" style="margin:0;">
                  <button type="submit" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem; color:#991B1B;">Delete</button>
                </form>
              </div>
            </div>
            <form action="/owner/offers/${o.id}/update" method="POST" class="edit-drawer" id="offer-edit-${o.id}">
              <div style="display:grid; grid-template-columns: 1.5fr 1fr; gap:6px; margin-bottom:6px;">
                <input type="text" name="title" value="${escapeHtml(o.title)}" class="form-control" required>
                <input type="number" name="discount_percent" value="${o.discount_percent}" min="1" max="90" class="form-control" required>
                <input type="date" name="start_date" value="${escapeHtml(o.start_date)}" class="form-control" required>
                <input type="date" name="end_date" value="${escapeHtml(o.end_date)}" class="form-control" required>
              </div>
              <button type="submit" class="btn btn-accent" style="padding:5px 12px; font-size:0.8rem;">Save Changes</button>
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
          <button type="submit" class="btn btn-primary">+ Add Equipment</button>
        </form>

        ${equipment.map(e => `
          <div class="item-card">
            <div class="item-row">
              <div><strong>${escapeHtml(e.name)}</strong> (${escapeHtml(e.category || 'General')}) ×${e.quantity || 1}</div>
              <div class="item-actions">
                <button type="button" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem;" onclick="toggleEdit('eq-edit-${e.id}')">Edit</button>
                <form action="/owner/equipment/${e.id}/delete" method="POST" style="margin:0;">
                  <button type="submit" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem; color:#991B1B;">Delete</button>
                </form>
              </div>
            </div>
            <form action="/owner/equipment/${e.id}/update" method="POST" class="edit-drawer" id="eq-edit-${e.id}">
              <div style="display:grid; grid-template-columns: 1.5fr 1fr 0.7fr; gap:6px; margin-bottom:6px;">
                <input type="text" name="name" value="${escapeHtml(e.name)}" class="form-control" required>
                <input type="text" name="category" value="${escapeHtml(e.category || 'General')}" class="form-control">
                <input type="number" name="quantity" value="${e.quantity || 1}" min="1" class="form-control" required>
              </div>
              <button type="submit" class="btn btn-accent" style="padding:5px 12px; font-size:0.8rem;">Save Changes</button>
            </form>
          </div>
        `).join('')}
      </section>
    </div>

    <!-- 6. Photos / Videos & 7. AI FAQs -->
    <div class="owner-grid-2">
      <section class="gym-section" style="margin:0;">
        <h2>6. Photos & YouTube Tour (${media.length})</h2>
        <form action="/owner/media/photo" method="POST" enctype="multipart/form-data" style="display:flex; gap:8px; margin-bottom:10px;">
          <input type="file" name="photo" accept="image/*" class="form-control" required>
          <button type="submit" class="btn btn-primary" style="white-space:nowrap;">Upload Photo</button>
        </form>
        <form action="/owner/media/video" method="POST" style="display:flex; gap:8px; margin-bottom:12px;">
          <input type="url" name="youtube_url" placeholder="YouTube Video URL" class="form-control" required>
          <button type="submit" class="btn btn-outline" style="white-space:nowrap;">Add Video</button>
        </form>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          ${media.map(m => {
            const mType = m.type || m.media_type || 'photo';
            return `
              <div style="border:1px solid var(--border); padding:6px 10px; border-radius:8px; font-size:0.82rem; display:flex; align-items:center; gap:6px; background:#FAFBFC;">
                <span>${mType === 'photo' ? '🖼️ Photo' : '▶️ Video'}</span>
                <form action="/owner/media/${m.id}/delete" method="POST" style="margin:0;">
                  <button type="submit" style="background:none; border:none; color:#991B1B; cursor:pointer; font-weight:bold;">×</button>
                </form>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="gym-section" style="margin:0;">
        <h2>7. AI Chatbot Knowledge Base / FAQs (${faqs.length})</h2>
        <form action="/owner/faqs" method="POST" style="margin-bottom:12px;">
          <input type="text" name="question" placeholder="Question (e.g. Is parking available?)" class="form-control" style="margin-bottom:6px;" required>
          <input type="text" name="answer" placeholder="Verified Answer" class="form-control" style="margin-bottom:6px;" required>
          <button type="submit" class="btn btn-primary">+ Save FAQ for AI</button>
        </form>

        ${faqs.map(f => `
          <div class="item-card">
            <div class="item-row">
              <div>
                <strong>Q: ${escapeHtml(f.question)}</strong>
                <div style="color:var(--muted); font-size:0.82rem;">A: ${escapeHtml(f.answer)}</div>
              </div>
              <div class="item-actions">
                <button type="button" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem;" onclick="toggleEdit('faq-edit-${f.id}')">Edit</button>
                <form action="/owner/faqs/${f.id}/delete" method="POST" style="margin:0;">
                  <button type="submit" class="btn btn-outline" style="padding:3px 9px; font-size:0.78rem; color:#991B1B;">Delete</button>
                </form>
              </div>
            </div>
            <form action="/owner/faqs/${f.id}/update" method="POST" class="edit-drawer" id="faq-edit-${f.id}">
              <input type="text" name="question" value="${escapeHtml(f.question)}" class="form-control" style="margin-bottom:6px;" required>
              <input type="text" name="answer" value="${escapeHtml(f.answer)}" class="form-control" style="margin-bottom:6px;" required>
              <button type="submit" class="btn btn-accent" style="padding:5px 12px; font-size:0.8rem;">Save Changes</button>
            </form>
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
                  <td>${m.start_date ? `${m.start_date} → ${m.end_date}` : 'Pending'}</td>
                  <td><span class="badge ${m.status === 'active' ? 'badge-combined' : 'badge-orange'}">${escapeHtml(m.status)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </section>

    <script>
      function toggleEdit(id) {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('open');
      }
    </script>
  `;

  res.send(renderLayout({ title: 'Owner Dashboard', user: req.session.user, active: 'owner', content }));
});

// ===== Create / Update Gym =====
router.post('/owner/gym/create', requireRole('owner'), (req, res) => {
  try {
    const { name, gym_type, area, address, phone, hours, description } = req.body;
    if (!name || !area || !address) return res.redirect('/owner/dashboard?err=Required+fields+missing');
    const slug = makeSlug(name);
    safeInsert('gyms', {
      owner_id: req.session.user.id,
      name: name.trim(),
      slug,
      gym_type: gym_type || 'combined',
      area: area.trim(),
      address: address.trim(),
      phone: (phone || '').trim(),
      email: req.session.user.email,
      hours: (hours || '').trim(),
      description: (description || '').trim(),
      status: 'pending'
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Gym submitted for Admin approval!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/gym/update', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT * FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { name, gym_type, area, address, phone, email, hours, description } = req.body;
    let facIds = req.body.facility_ids || [];
    if (!Array.isArray(facIds)) facIds = [facIds];

    db.transaction(() => {
      const cols = getTableCols('gyms');
      const updates = {
        name: name.trim(),
        gym_type,
        area: area.trim(),
        address: address.trim(),
        phone: (phone || '').trim(),
        email: (email || '').trim(),
        hours: (hours || '').trim(),
        description: (description || '').trim()
      };
      const keys = Object.keys(updates).filter(k => cols.has(k));
      const setClause = keys.map(k => `${k} = ?`).join(', ');
      db.prepare(`UPDATE gyms SET ${setClause} WHERE id = ?`).run(...keys.map(k => updates[k]), gym.id);

      db.prepare('DELETE FROM gym_facilities WHERE gym_id = ?').run(gym.id);
      const ins = db.prepare('INSERT OR IGNORE INTO gym_facilities (gym_id, facility_id) VALUES (?, ?)');
      for (const fid of facIds) {
        if (Number(fid)) ins.run(gym.id, Number(fid));
      }
    })();

    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Gym profile updated!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

// ===== Packages CRUD =====
router.post('/owner/packages', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { name, price, duration_months, audience, features } = req.body;
    safeInsert('packages', {
      gym_id: gym.id,
      name: name.trim(),
      price: Number(price),
      duration_months: Number(duration_months || 1),
      audience: audience || 'all',
      features: (features || '').trim(),
      is_active: 1
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Package added!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/packages/:id/update', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { name, price, duration_months, audience, features } = req.body;
    safeUpdate('packages', Number(req.params.id), gym.id, {
      name: name.trim(),
      price: Number(price),
      duration_months: Number(duration_months || 1),
      audience: audience || 'all',
      features: (features || '').trim()
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Package updated!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/packages/:id/delete', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym) db.prepare('DELETE FROM packages WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Package deleted!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent('Cannot delete package that already has active memberships.'));
  }
});

// ===== Add-ons CRUD (Schema-Safe) =====
router.post('/owner/addons', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { name, price, description } = req.body;
    safeInsert('addons', {
      gym_id: gym.id,
      name: name.trim(),
      price: Number(price),
      description: (description || '').trim(),
      is_active: 1
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Add-on added!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/addons/:id/update', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { name, price, description } = req.body;
    safeUpdate('addons', Number(req.params.id), gym.id, {
      name: name.trim(),
      price: Number(price),
      description: (description || '').trim()
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Add-on updated!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/addons/:id/delete', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym) db.prepare('DELETE FROM addons WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Add-on deleted!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

// ===== Offers CRUD =====
router.post('/owner/offers', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { title, discount_percent, start_date, end_date } = req.body;
    safeInsert('offers', {
      gym_id: gym.id,
      title: title.trim(),
      discount_percent: Number(discount_percent),
      start_date,
      end_date,
      status: 'active'
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Offer created!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/offers/:id/update', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { title, discount_percent, start_date, end_date } = req.body;
    safeUpdate('offers', Number(req.params.id), gym.id, {
      title: title.trim(),
      discount_percent: Number(discount_percent),
      start_date,
      end_date
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Offer updated!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/offers/:id/delete', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym) db.prepare('DELETE FROM offers WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Offer deleted!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

// ===== Equipment CRUD =====
router.post('/owner/equipment', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { name, category, quantity } = req.body;
    safeInsert('gym_equipment', {
      gym_id: gym.id,
      name: name.trim(),
      category: (category || 'General').trim(),
      quantity: Number(quantity || 1)
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Equipment added!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/equipment/:id/update', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { name, category, quantity } = req.body;
    safeUpdate('gym_equipment', Number(req.params.id), gym.id, {
      name: name.trim(),
      category: (category || 'General').trim(),
      quantity: Number(quantity || 1)
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Equipment updated!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/equipment/:id/delete', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym) db.prepare('DELETE FROM gym_equipment WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Equipment deleted!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

// ===== Media CRUD (Handles both type & media_type columns) =====
router.post('/owner/media/photo', requireRole('owner'), upload.single('photo'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym && req.file) {
      safeInsert('gym_media', {
        gym_id: gym.id,
        type: 'photo',
        media_type: 'photo',
        url: '/uploads/' + req.file.filename
      });
    }
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Photo uploaded!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/media/video', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym && req.body.youtube_url) {
      safeInsert('gym_media', {
        gym_id: gym.id,
        type: 'video',
        media_type: 'video',
        url: req.body.youtube_url.trim()
      });
    }
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Video added!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/media/:id/delete', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym) db.prepare('DELETE FROM gym_media WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('Media deleted!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

// ===== FAQs CRUD =====
router.post('/owner/faqs', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { question, answer } = req.body;
    safeInsert('gym_faqs', {
      gym_id: gym.id,
      question: question.trim(),
      answer: answer.trim()
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('FAQ added!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/faqs/:id/update', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (!gym) return res.redirect('/owner/dashboard');
    const { question, answer } = req.body;
    safeUpdate('gym_faqs', Number(req.params.id), gym.id, {
      question: question.trim(),
      answer: answer.trim()
    });
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('FAQ updated!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

router.post('/owner/faqs/:id/delete', requireRole('owner'), (req, res) => {
  try {
    const gym = db.prepare('SELECT id FROM gyms WHERE owner_id = ?').get(req.session.user.id);
    if (gym) db.prepare('DELETE FROM gym_faqs WHERE id = ? AND gym_id = ?').run(Number(req.params.id), gym.id);
    res.redirect('/owner/dashboard?msg=' + encodeURIComponent('FAQ deleted!'));
  } catch (e) {
    res.redirect('/owner/dashboard?err=' + encodeURIComponent(e.message));
  }
});

module.exports = router;