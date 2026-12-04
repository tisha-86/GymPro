require('dotenv').config();

const express = require('express');
const session = require('express-session');
const path = require('path');
const db = require('./db');
const { requireRole } = require('./lib/helpers');

const homeRoutes = require('./routes/home');
const authRoutes = require('./routes/auth');
const gymRoutes = require('./routes/gyms');
const matchRoutes = require('./routes/match');
const ownerRoutes = require('./routes/owner');
const adminRoutes = require('./routes/admin');
const customerRoutes = require('./routes/customer');
const chatRoutes = require('./routes/chat');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: process.env.SESSION_SECRET || 'gympro_secret_fallback',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 }
}));

// All Application Routes
app.use('/', homeRoutes);
app.use('/', authRoutes);
app.use('/', gymRoutes);
app.use('/', matchRoutes);
app.use('/', ownerRoutes);
app.use('/', adminRoutes);
app.use('/', customerRoutes);
app.use('/', chatRoutes);

// Save / Unsave Gym (Customer only)
app.post('/save/:gymId', requireRole('customer'), (req, res) => {
  const gymId = Number(req.params.gymId);
  const userId = req.session.user.id;
  const exists = db.prepare('SELECT 1 FROM saved_gyms WHERE user_id = ? AND gym_id = ?').get(userId, gymId);
  if (exists) {
    db.prepare('DELETE FROM saved_gyms WHERE user_id = ? AND gym_id = ?').run(userId, gymId);
  } else {
    db.prepare('INSERT OR IGNORE INTO saved_gyms (user_id, gym_id) VALUES (?, ?)').run(userId, gymId);
  }
  res.redirect(req.get('Referer') || '/gyms');
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});