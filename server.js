require('dotenv').config();

const express = require('express');
const session = require('express-session');
const path = require('path');
const db = require('./db');
const { renderLayout } = require('./lib/layout');
const { requireRole, escapeHtml } = require('./lib/helpers');

const homeRoutes = require('./routes/home');
const authRoutes = require('./routes/auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Session middleware
app.use(session({
  secret: process.env.SESSION_SECRET || 'gympro_secret_fallback',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 } // 1 day
}));

// Public & Auth Routes
app.use('/', homeRoutes);
app.use('/', authRoutes);

// Temporary placeholders for role dashboards (amra porer step-gulote egulo full banabo)
app.get('/account', requireRole('customer'), (req, res) => {
  res.send(renderLayout({
    title: 'My Account',
    user: req.session.user,
    content: `<h2>Welcome, ${escapeHtml(req.session.user.name)}! (Customer Area)</h2><p>Memberships, receipts & saved gyms will appear here.</p>`
  }));
});

app.get('/owner', requireRole('owner'), (req, res) => {
  const gym = db.prepare('SELECT * FROM gyms WHERE owner_id = ?').get(req.session.user.id);
  res.send(renderLayout({
    title: 'Owner Dashboard',
    user: req.session.user,
    showAiButton: false,
    content: `<h2>Owner Dashboard — ${escapeHtml(gym ? gym.name : 'My Gym')}</h2><p>Gym Status: <strong>${escapeHtml(gym ? gym.status : 'N/A')}</strong></p>`
  }));
});

app.get('/admin', requireRole('admin'), (req, res) => {
  res.send(renderLayout({
    title: 'Admin Panel',
    user: req.session.user,
    showAiButton: false,
    content: `<h2>Admin Panel — ${escapeHtml(req.session.user.name)}</h2><p>Gym approvals, users & platform settings will appear here.</p>`
  }));
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});