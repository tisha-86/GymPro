const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const db = require('../db');
const { renderLayout } = require('../lib/layout');
const { escapeHtml, makeSlug } = require('../lib/helpers');

// ===== GET /login =====
router.get('/login', (req, res) => {
  const error = req.query.error || '';
  const success = req.query.success || '';

  const content = `
    <style>
      .auth-split-wrap {
        max-width: 920px;
        margin: 24px auto;
        display: grid;
        grid-template-columns: 1fr 1.15fr;
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 20px;
        overflow: hidden;
        box-shadow: 0 20px 45px rgba(15, 30, 54, 0.10);
      }
      .auth-brand-side {
        background: linear-gradient(155deg, rgba(15, 30, 54, 0.94) 0%, rgba(15, 30, 54, 0.85) 55%, rgba(128, 0, 32, 0.82) 100%), url('/images/hero-gym.jpg') center/cover no-repeat;
        color: #FFFFFF;
        padding: 40px 32px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .auth-form-side {
        padding: 38px 36px;
        background: var(--surface);
      }
      .role-pill-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        background: var(--bg);
        padding: 5px;
        border-radius: 12px;
        border: 1px solid var(--border);
        margin-bottom: 18px;
      }
      .role-pill {
        text-align: center;
        padding: 9px 6px;
        border-radius: 9px;
        font-size: 0.86rem;
        font-weight: 700;
        cursor: pointer;
        color: var(--muted);
        transition: all 0.18s ease;
        user-select: none;
      }
      .role-pill input { display: none; }
      .role-pill.active {
        background: #0F1E36;
        color: #FFFFFF;
        box-shadow: 0 4px 10px rgba(15, 30, 54, 0.18);
      }
      .pass-wrap {
        position: relative;
      }
      .pass-toggle {
        position: absolute;
        right: 12px;
        top: 50%;
        transform: translateY(-50%);
        background: none;
        border: none;
        cursor: pointer;
        font-size: 0.85rem;
        color: var(--muted);
        font-weight: 600;
      }
      .demo-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        margin-top: 8px;
      }
      .demo-btn {
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 7px 8px;
        font-size: 0.78rem;
        font-weight: 700;
        color: #0F1E36;
        cursor: pointer;
        text-align: center;
        transition: 0.15s;
      }
      .demo-btn:hover {
        border-color: #0D9488;
        background: #E6F4F1;
        color: #0D9488;
      }
      @media (max-width: 780px) {
        .auth-split-wrap { grid-template-columns: 1fr; }
        .auth-brand-side { padding: 28px 24px; }
        .auth-form-side { padding: 28px 24px; }
      }
    </style>

    <div class="auth-split-wrap">
      <!-- Left Brand Visual Panel -->
      <div class="auth-brand-side">
        <div>
          <span style="display:inline-block; background:rgba(13, 148, 136, 0.25); border:1px solid #0D9488; color:#5EEAD4; padding:4px 12px; border-radius:999px; font-size:0.76rem; font-weight:700; letter-spacing:0.5px; margin-bottom:16px;">
            GYMPRO BD PLATFORM
          </span>
          <h2 style="color:#FFFFFF; font-size:1.75rem; line-height:1.25; margin-bottom:12px;">
            Your Fitness Journey, Simplified.
          </h2>
          <p style="color:#CBD5E1; font-size:0.92rem; line-height:1.55;">
            Compare verified gyms across Dhaka, customize packages with add-ons, and manage instant digital memberships in one place.
          </p>
        </div>

        <div style="margin-top:28px; display:flex; flex-direction:column; gap:10px; font-size:0.88rem; color:#E2E8F0;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="background:#0D9488; color:#fff; width:22px; height:22px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:800;">✓</span>
            <span>Verified Male, Female & Combined Gyms</span>
          </div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="background:#0D9488; color:#fff; width:22px; height:22px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:800;">✓</span>
            <span>Smart Match & AI Gym Advisor</span>
          </div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="background:#0D9488; color:#fff; width:22px; height:22px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:800;">✓</span>
            <span>Instant SSLCommerz Checkout & Receipts</span>
          </div>
        </div>
      </div>

      <!-- Right Form Panel -->
      <div class="auth-form-side">
        <h2 style="margin-bottom: 4px; color:#0F1E36; font-size:1.55rem;">Welcome Back</h2>
        <p style="color: var(--muted); font-size: 0.9rem; margin-bottom: 18px;">Choose your account role and sign in.</p>

        ${error ? `<div class="alert alert-error">${escapeHtml(error)}</div>` : ''}
        ${success ? `<div class="alert alert-success">${escapeHtml(success)}</div>` : ''}

        <form action="/login" method="POST" id="loginForm">
          <label style="display:block; font-weight:600; font-size:0.85rem; margin-bottom:6px; color:var(--text);">Sign In As</label>
          <div class="role-pill-grid" id="rolePills">
            <label class="role-pill active" data-role="customer">
              <input type="radio" name="role" value="customer" checked> Customer
            </label>
            <label class="role-pill" data-role="owner">
              <input type="radio" name="role" value="owner"> Gym Owner
            </label>
            <label class="role-pill" data-role="admin">
              <input type="radio" name="role" value="admin"> Admin
            </label>
          </div>

          <div class="form-group">
            <label for="email">Email Address</label>
            <input type="email" id="email" name="email" class="form-control" required placeholder="user@gympro.com">
          </div>

          <div class="form-group">
            <label for="password">Password</label>
            <div class="pass-wrap">
              <input type="password" id="password" name="password" class="form-control" required placeholder="Enter your password" style="padding-right:60px;">
              <button type="button" class="pass-toggle" onclick="togglePass('password', this)">Show</button>
            </div>
          </div>

          <button type="submit" class="btn btn-primary" style="width: 100%; padding: 12px; font-size: 0.98rem; margin-top: 4px; background:#0F1E36;">
            Sign In →
          </button>
        </form>

        <div style="margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--border);">
          <div style="font-size: 0.8rem; color: var(--muted); font-weight:600;">Quick Demo Fill (1-Click):</div>
          <div class="demo-grid">
            <button type="button" class="demo-btn" onclick="fillDemo('customer', 'user@gympro.com', 'user123')">Customer</button>
            <button type="button" class="demo-btn" onclick="fillDemo('owner', 'owner@gympro.com', 'owner123')">Gym Owner</button>
            <button type="button" class="demo-btn" onclick="fillDemo('admin', 'admin@gympro.com', 'admin123')">Admin</button>
          </div>
        </div>

        <p style="text-align:center; margin-top:18px; font-size:0.9rem; color:var(--muted);">
          New to GymPro? <a href="/register" style="color:#0D9488; font-weight:700;">Create an account</a>
        </p>
      </div>
    </div>

    <script>
      const pills = document.querySelectorAll('.role-pill');
      function selectRolePill(role) {
        pills.forEach(p => {
          const isTarget = p.dataset.role === role;
          p.classList.toggle('active', isTarget);
          p.querySelector('input').checked = isTarget;
        });
      }
      pills.forEach(p => {
        p.addEventListener('click', () => selectRolePill(p.dataset.role));
      });

      function fillDemo(role, email, pass) {
        selectRolePill(role);
        document.getElementById('email').value = email;
        document.getElementById('password').value = pass;
      }

      function togglePass(id, btn) {
        const input = document.getElementById(id);
        const isHidden = input.type === 'password';
        input.type = isHidden ? 'text' : 'password';
        btn.textContent = isHidden ? 'Hide' : 'Show';
      }
    </script>
  `;

  res.send(renderLayout({
    title: 'Login',
    user: req.session.user,
    content
  }));
});

// ===== POST /login =====
router.post('/login', (req, res) => {
  const { email, password, role } = req.body;

  if (!email || !password || !role) {
    return res.redirect('/login?error=' + encodeURIComponent('Please fill all fields and select a role.'));
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());

  if (!user) {
    return res.redirect('/login?error=' + encodeURIComponent('Invalid email or password.'));
  }

  if (user.status === 'blocked') {
    return res.redirect('/login?error=' + encodeURIComponent('Your account is blocked. Contact admin.'));
  }

  if (user.role !== role) {
    return res.redirect('/login?error=' + encodeURIComponent(`This account is not registered as ${role}.`));
  }

  const isMatch = bcrypt.compareSync(password, user.password_hash);
  if (!isMatch) {
    return res.redirect('/login?error=' + encodeURIComponent('Invalid email or password.'));
  }

  req.session.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };

  if (user.role === 'admin') return res.redirect('/admin');
  if (user.role === 'owner') return res.redirect('/owner');
  return res.redirect('/account');
});

// ===== GET /register =====
router.get('/register', (req, res) => {
  const error = req.query.error || '';
  const defaultRole = req.query.role === 'owner' ? 'owner' : 'customer';

  const content = `
    <style>
      .reg-split-wrap {
        max-width: 960px;
        margin: 24px auto;
        display: grid;
        grid-template-columns: 0.9fr 1.35fr;
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 20px;
        overflow: hidden;
        box-shadow: 0 20px 45px rgba(15, 30, 54, 0.10);
      }
      .reg-brand-side {
        background: linear-gradient(155deg, rgba(15, 30, 54, 0.94) 0%, rgba(13, 148, 136, 0.86) 100%), url('/images/gym-combined-1.jpg') center/cover no-repeat;
        color: #FFFFFF;
        padding: 40px 30px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .reg-form-side {
        padding: 34px 36px;
        background: var(--surface);
      }
      .reg-role-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        background: var(--bg);
        padding: 5px;
        border-radius: 12px;
        border: 1px solid var(--border);
        margin-bottom: 18px;
      }
      .reg-role-pill {
        text-align: center;
        padding: 10px 8px;
        border-radius: 9px;
        font-size: 0.88rem;
        font-weight: 700;
        cursor: pointer;
        color: var(--muted);
        transition: 0.18s;
      }
      .reg-role-pill input { display: none; }
      .reg-role-pill.active {
        background: #0F1E36;
        color: #FFFFFF;
      }
      .two-col {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }
      @media (max-width: 800px) {
        .reg-split-wrap { grid-template-columns: 1fr; }
        .two-col { grid-template-columns: 1fr; }
      }
    </style>

    <div class="reg-split-wrap">
      <!-- Left Info Side -->
      <div class="reg-brand-side">
        <div>
          <span style="display:inline-block; background:rgba(255,255,255,0.18); color:#FFFFFF; padding:4px 12px; border-radius:999px; font-size:0.76rem; font-weight:700; margin-bottom:14px;">
            JOIN GYMPRO TODAY
          </span>
          <h2 style="color:#FFFFFF; font-size:1.7rem; line-height:1.25; margin-bottom:12px;">
            Start Training or Grow Your Gym Business
          </h2>
          <p style="color:#E2E8F0; font-size:0.9rem; line-height:1.55;">
            Members get instant digital memberships and discounts. Gym owners get a dedicated storefront, analytics, and member management.
          </p>
        </div>

        <div style="background:rgba(15,30,54,0.55); border:1px solid rgba(255,255,255,0.2); border-radius:12px; padding:14px; font-size:0.84rem; color:#F1F5F9;">
          <strong>Gym Owner Note:</strong> New gym listings are reviewed by our admin team before going live on the marketplace.
        </div>
      </div>

      <!-- Right Registration Form -->
      <div class="reg-form-side">
        <h2 style="margin-bottom: 4px; color:#0F1E36;">Create Your Account</h2>
        <p style="color: var(--muted); font-size: 0.9rem; margin-bottom: 16px;">Select whether you are joining as a member or listing a gym.</p>

        ${error ? `<div class="alert alert-error">${escapeHtml(error)}</div>` : ''}

        <form action="/register" method="POST">
          <div class="reg-role-grid" id="regRoleGrid">
            <label class="reg-role-pill ${defaultRole === 'customer' ? 'active' : ''}" data-role="customer">
              <input type="radio" name="role" value="customer" ${defaultRole === 'customer' ? 'checked' : ''}> Customer (Member)
            </label>
            <label class="reg-role-pill ${defaultRole === 'owner' ? 'active' : ''}" data-role="owner">
              <input type="radio" name="role" value="owner" ${defaultRole === 'owner' ? 'checked' : ''}> Gym Owner
            </label>
          </div>

          <div class="two-col">
            <div class="form-group">
              <label for="name">Full Name</label>
              <input type="text" id="name" name="name" class="form-control" required placeholder="e.g., Tanvir Ahmed">
            </div>
            <div class="form-group">
              <label for="phone">Phone Number</label>
              <input type="text" id="phone" name="phone" class="form-control" required placeholder="017XXXXXXXX">
            </div>
          </div>

          <div class="two-col">
            <div class="form-group">
              <label for="email">Email Address</label>
              <input type="email" id="email" name="email" class="form-control" required placeholder="you@example.com">
            </div>
            <div class="form-group">
              <label for="password">Password (min 6 chars)</label>
              <input type="password" id="password" name="password" class="form-control" required minlength="6" placeholder="••••••">
            </div>
          </div>

          <!-- Gym Owner Extra Fields -->
          <div class="owner-fields ${defaultRole === 'owner' ? 'show' : ''}" id="ownerFields">
            <h4 style="margin-bottom: 12px; color: #0F1E36;">Gym Details (Pending Admin Approval)</h4>

            <div class="two-col">
              <div class="form-group">
                <label for="gym_name">Gym Name</label>
                <input type="text" id="gym_name" name="gym_name" class="form-control" placeholder="e.g., PowerZone Fitness">
              </div>

              <div class="form-group">
                <label for="gym_type">Gym Type</label>
                <select id="gym_type" name="gym_type" class="form-control">
                  <option value="combined">Combined (Male, Female & Unisex)</option>
                  <option value="male">Male Only</option>
                  <option value="female">Female Only</option>
                </select>
              </div>
            </div>

            <div class="two-col">
              <div class="form-group">
                <label for="area">Area</label>
                <input type="text" id="area" name="area" class="form-control" placeholder="e.g., Dhanmondi, Uttara">
              </div>

              <div class="form-group">
                <label for="address">Full Address</label>
                <input type="text" id="address" name="address" class="form-control" placeholder="House, Road, Block, Dhaka">
              </div>
            </div>
          </div>

          <button type="submit" class="btn btn-primary" style="width: 100%; padding: 12px; margin-top: 8px; background:#0D9488; border-color:#0D9488; font-weight:700;">
            Create Account →
          </button>
        </form>

        <p style="text-align:center; margin-top:16px; font-size:0.9rem; color:var(--muted);">
          Already have an account? <a href="/login" style="color:#0F1E36; font-weight:700;">Sign in</a>
        </p>
      </div>
    </div>

    <script>
      const regPills = document.querySelectorAll('.reg-role-pill');
      function toggleOwnerFields(roleOverride) {
        const currentRole = roleOverride || document.querySelector('input[name="role"]:checked').value;
        regPills.forEach(p => {
          const active = p.dataset.role === currentRole;
          p.classList.toggle('active', active);
          p.querySelector('input').checked = active;
        });
        const isOwner = currentRole === 'owner';
        const box = document.getElementById('ownerFields');
        box.classList.toggle('show', isOwner);
        box.querySelectorAll('input, select').forEach(el => {
          el.required = isOwner;
        });
      }
      regPills.forEach(p => {
        p.addEventListener('click', () => toggleOwnerFields(p.dataset.role));
      });
      toggleOwnerFields();
    </script>
  `;

  res.send(renderLayout({
    title: 'Register',
    user: req.session.user,
    content
  }));
});

// ===== POST /register =====
router.post('/register', (req, res) => {
  const { role, name, email, phone, password, gym_name, gym_type, area, address } = req.body;

  if (!name || !email || !password || !['customer', 'owner'].includes(role)) {
    return res.redirect('/register?error=' + encodeURIComponent('Please fill all required fields.'));
  }

  if (password.length < 6) {
    return res.redirect('/register?error=' + encodeURIComponent('Password must be at least 6 characters.'));
  }

  if (role === 'owner' && (!gym_name || !gym_type || !area || !address)) {
    return res.redirect('/register?role=owner&error=' + encodeURIComponent('Please fill all gym details.'));
  }

  const cleanEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    return res.redirect('/register?error=' + encodeURIComponent('Email already registered. Please login.'));
  }

  const hash = bcrypt.hashSync(password, 10);

  const registerTx = db.transaction(() => {
    const userResult = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, status)
      VALUES (?, ?, ?, ?, ?, 'active')
    `).run(name.trim(), cleanEmail, (phone || '').trim(), hash, role);

    const newUserId = userResult.lastInsertRowid;

    if (role === 'owner') {
      db.prepare(`
        INSERT INTO gyms (owner_id, name, slug, gym_type, address, area, phone, email, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `).run(
        newUserId,
        gym_name.trim(),
        makeSlug(gym_name),
        gym_type,
        address.trim(),
        area.trim(),
        (phone || '').trim(),
        cleanEmail
      );
    }

    return newUserId;
  });

  const userId = registerTx();

  req.session.user = {
    id: userId,
    name: name.trim(),
    email: cleanEmail,
    role
  };

  if (role === 'owner') return res.redirect('/owner');
  return res.redirect('/account');
});

// ===== POST /logout =====
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

module.exports = router;