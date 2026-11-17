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
    <div class="auth-box">
      <h2 style="margin-bottom: 6px;">Welcome Back</h2>
      <p style="color: var(--muted); font-size: 0.9rem; margin-bottom: 20px;">Select your role and sign in to GymPro.</p>

      ${error ? `<div class="alert alert-error">${escapeHtml(error)}</div>` : ''}
      ${success ? `<div class="alert alert-success">${escapeHtml(success)}</div>` : ''}

      <form action="/login" method="POST">
        <label style="display:block; font-weight:600; font-size:0.9rem; margin-bottom:6px;">Login As</label>
        <div class="role-tabs">
          <label class="role-option">
            <input type="radio" name="role" value="customer" checked> Customer
          </label>
          <label class="role-option">
            <input type="radio" name="role" value="owner"> Gym Owner
          </label>
          <label class="role-option">
            <input type="radio" name="role" value="admin"> Admin
          </label>
        </div>

        <div class="form-group">
          <label for="email">Email Address</label>
          <input type="email" id="email" name="email" class="form-control" required placeholder="user@gympro.com">
        </div>

        <div class="form-group">
          <label for="password">Password</label>
          <input type="password" id="password" name="password" class="form-control" required placeholder="••••••••">
        </div>

        <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 6px;">Login</button>
      </form>

      <div style="margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border); font-size: 0.85rem; color: var(--muted);">
        <strong>Demo Accounts:</strong><br>
        Customer: <code>user@gympro.com</code> / <code>user123</code><br>
        Owner: <code>owner@gympro.com</code> / <code>owner123</code><br>
        Admin: <code>admin@gympro.com</code> / <code>admin123</code>
      </div>

      <p style="text-align:center; margin-top:16px; font-size:0.9rem;">
        Don't have an account? <a href="/register" style="color:var(--primary); font-weight:600;">Sign up</a>
      </p>
    </div>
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

  // Confirmed rule: Login fails if account role does not match chosen role
  if (user.role !== role) {
    return res.redirect('/login?error=' + encodeURIComponent(`This account is not registered as ${role}.`));
  }

  const isMatch = bcrypt.compareSync(password, user.password_hash);
  if (!isMatch) {
    return res.redirect('/login?error=' + encodeURIComponent('Invalid email or password.'));
  }

  // Session-e user info save kora
  req.session.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };

  // Role onujayi nijeder area-te pathano
  if (user.role === 'admin') return res.redirect('/admin');
  if (user.role === 'owner') return res.redirect('/owner');
  return res.redirect('/account');
});

// ===== GET /register =====
router.get('/register', (req, res) => {
  const error = req.query.error || '';
  const defaultRole = req.query.role === 'owner' ? 'owner' : 'customer';

  const content = `
    <div class="auth-box" style="max-width: 540px;">
      <h2 style="margin-bottom: 6px;">Create an Account</h2>
      <p style="color: var(--muted); font-size: 0.9rem; margin-bottom: 20px;">Join GymPro as a member or list your gym.</p>

      ${error ? `<div class="alert alert-error">${escapeHtml(error)}</div>` : ''}

      <form action="/register" method="POST">
        <label style="display:block; font-weight:600; font-size:0.9rem; margin-bottom:6px;">Register As</label>
        <div class="role-tabs" style="grid-template-columns: 1fr 1fr;">
          <label class="role-option">
            <input type="radio" name="role" value="customer" ${defaultRole === 'customer' ? 'checked' : ''} onchange="toggleOwnerFields()"> Customer
          </label>
          <label class="role-option">
            <input type="radio" name="role" value="owner" ${defaultRole === 'owner' ? 'checked' : ''} onchange="toggleOwnerFields()"> Gym Owner
          </label>
        </div>

        <div class="form-group">
          <label for="name">Full Name</label>
          <input type="text" id="name" name="name" class="form-control" required placeholder="e.g., Tanvir Ahmed">
        </div>

        <div class="form-group">
          <label for="email">Email Address</label>
          <input type="email" id="email" name="email" class="form-control" required placeholder="you@example.com">
        </div>

        <div class="form-group">
          <label for="phone">Phone Number</label>
          <input type="text" id="phone" name="phone" class="form-control" required placeholder="017XXXXXXXX">
        </div>

        <div class="form-group">
          <label for="password">Password (min 6 characters)</label>
          <input type="password" id="password" name="password" class="form-control" required minlength="6">
        </div>

        <!-- Gym Owner Extra Fields -->
        <div class="owner-fields ${defaultRole === 'owner' ? 'show' : ''}" id="ownerFields">
          <h4 style="margin-bottom: 12px; color: var(--primary);">Gym Details (Pending Admin Approval)</h4>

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

          <div class="form-group">
            <label for="area">Area</label>
            <input type="text" id="area" name="area" class="form-control" placeholder="e.g., Dhanmondi, Uttara, Mirpur">
          </div>

          <div class="form-group">
            <label for="address">Full Address</label>
            <input type="text" id="address" name="address" class="form-control" placeholder="House, Road, Block, Dhaka">
          </div>
        </div>

        <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 8px;">Create Account</button>
      </form>

      <p style="text-align:center; margin-top:16px; font-size:0.9rem;">
        Already have an account? <a href="/login" style="color:var(--primary); font-weight:600;">Login</a>
      </p>
    </div>

    <script>
      function toggleOwnerFields() {
        const isOwner = document.querySelector('input[name="role"]:checked').value === 'owner';
        const box = document.getElementById('ownerFields');
        box.classList.toggle('show', isOwner);
        box.querySelectorAll('input, select').forEach(el => {
          el.required = isOwner;
        });
      }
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

  // Transaction-e user ar (owner hole) pending gym create kora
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