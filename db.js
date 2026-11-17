const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

// SQLite database file open/create kora
const db = new Database(path.join(__dirname, 'gympro.db'));

// Foreign keys enable kora (SQLite-e default off thake)
db.pragma('foreign_keys = ON');

// ===== 1. CREATE ALL TABLES (16 Tables + Settings) =====
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('customer', 'owner', 'admin')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'blocked')),
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS gyms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    gym_type TEXT NOT NULL CHECK(gym_type IN ('male', 'female', 'combined')),
    address TEXT NOT NULL,
    area TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    opening_hours TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'suspended')),
    reject_reason TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (owner_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS gym_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('photo', 'video')),
    url TEXT NOT NULL,
    is_cover INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS facilities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS gym_facilities (
    gym_id INTEGER NOT NULL,
    facility_id INTEGER NOT NULL,
    PRIMARY KEY (gym_id, facility_id),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
    FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS gym_equipment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    category TEXT,
    quantity INTEGER DEFAULT 1,
    details TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    duration_months INTEGER NOT NULL DEFAULT 1,
    audience TEXT NOT NULL CHECK(audience IN ('male', 'female', 'unisex')),
    included_items TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS addons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER NOT NULL,
    package_id INTEGER,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
    FOREIGN KEY (package_id) REFERENCES packages(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    discount_percent INTEGER NOT NULL,
    package_id INTEGER,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'hidden')),
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
    FOREIGN KEY (package_id) REFERENCES packages(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS memberships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id INTEGER NOT NULL,
    package_id INTEGER NOT NULL,
    offer_id INTEGER,
    total_price REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment', 'active', 'expired', 'cancelled')),
    start_date TEXT,
    end_date TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    FOREIGN KEY (package_id) REFERENCES packages(id),
    FOREIGN KEY (offer_id) REFERENCES offers(id)
  );

  CREATE TABLE IF NOT EXISTS membership_addons (
    membership_id INTEGER NOT NULL,
    addon_id INTEGER NOT NULL,
    price REAL NOT NULL,
    PRIMARY KEY (membership_id, addon_id),
    FOREIGN KEY (membership_id) REFERENCES memberships(id) ON DELETE CASCADE,
    FOREIGN KEY (addon_id) REFERENCES addons(id)
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    membership_id INTEGER NOT NULL,
    method TEXT,
    amount REAL NOT NULL,
    platform_fee REAL NOT NULL DEFAULT 0,
    tran_id TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'initiated' CHECK(status IN ('initiated', 'paid', 'failed', 'cancelled')),
    paid_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (membership_id) REFERENCES memberships(id)
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT,
    status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible', 'hidden')),
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE (gym_id, user_id),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS saved_gyms (
    user_id INTEGER NOT NULL,
    gym_id INTEGER NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, gym_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS gym_faqs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gym_id INTEGER NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS chat_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    gym_id INTEGER,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (gym_id) REFERENCES gyms(id)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// ===== 2. SEED DEMO DATA (Jodi database khali thake) =====
function seedDemoData() {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) return; // Age thekei data thakle ar insert korbe na

  console.log('Seeding initial demo data into gympro.db...');

  // Default platform fee setting (10%)
  db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run('platform_fee_percent', '10');

  // Demo Users (Confirmed demo credentials)
  const insertUser = db.prepare(`
    INSERT INTO users (name, email, phone, password_hash, role, status)
    VALUES (?, ?, ?, ?, ?, 'active')
  `);

  const adminId = insertUser.run('Platform Admin', 'admin@gympro.com', '01700000001', bcrypt.hashSync('admin123', 10), 'admin').lastInsertRowid;
  const owner1Id = insertUser.run('Tanvir Ahmed', 'owner@gympro.com', '01700000002', bcrypt.hashSync('owner123', 10), 'owner').lastInsertRowid;
  const owner2Id = insertUser.run('Nusrat Jahan', 'owner2@gympro.com', '01700000003', bcrypt.hashSync('owner123', 10), 'owner').lastInsertRowid;
  const owner3Id = insertUser.run('Rafiul Islam', 'owner3@gympro.com', '01700000004', bcrypt.hashSync('owner123', 10), 'owner').lastInsertRowid;
  const owner4Id = insertUser.run('Sadia Rahman', 'owner4@gympro.com', '01700000005', bcrypt.hashSync('owner123', 10), 'owner').lastInsertRowid;
  const owner5Id = insertUser.run('Mahmud Hasan', 'owner5@gympro.com', '01700000006', bcrypt.hashSync('owner123', 10), 'owner').lastInsertRowid;
  const customerId = insertUser.run('Tisha Rahman', 'user@gympro.com', '01700000007', bcrypt.hashSync('user123', 10), 'customer').lastInsertRowid;

  // Facilities List
  const facilityNames = ['AC', 'Cardio Zone', 'Personal Trainer', 'Locker', 'Shower', 'Parking', 'Sauna', 'Steam Bath', 'Yoga Studio', 'Nutrition Bar'];
  const insertFac = db.prepare('INSERT INTO facilities (name) VALUES (?)');
  const facMap = {};
  for (const name of facilityNames) {
    facMap[name] = insertFac.run(name).lastInsertRowid;
  }

  // 5 Demo Gyms (All 3 types: male, female, combined)
  const insertGym = db.prepare(`
    INSERT INTO gyms (owner_id, name, slug, description, gym_type, address, area, phone, email, opening_hours, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')
  `);

  const gym1 = insertGym.run(
    owner1Id, 'IronPulse Fitness', 'ironpulse-fitness',
    'Modern strength and cardio training center in the heart of Dhanmondi with certified trainers and imported equipment.',
    'combined', 'House 42, Road 7/A, Dhanmondi, Dhaka', 'Dhanmondi', '01711111101', 'info@ironpulse.bd', '6:00 AM - 11:00 PM'
  ).lastInsertRowid;

  const gym2 = insertGym.run(
    owner2Id, 'HerFit Ladies Studio', 'herfit-ladies-studio',
    'Exclusive women-only fitness, aerobics, and yoga studio with female trainers and complete privacy.',
    'female', 'Level 4, Concord Tower, Uttara Sector 7, Dhaka', 'Uttara', '01711111102', 'hello@herfit.bd', '8:00 AM - 9:00 PM'
  ).lastInsertRowid;

  const gym3 = insertGym.run(
    owner3Id, 'Titan Men Gym', 'titan-men-gym',
    'Hardcore bodybuilding and powerlifting gym for men with heavy free weights and dedicated coaching.',
    'male', 'Plot 15, Mirpur 10 Circle, Dhaka', 'Mirpur', '01711111103', 'titan@gympro.bd', '6:30 AM - 11:30 PM'
  ).lastInsertRowid;

  const gym4 = insertGym.run(
    owner4Id, 'ZenCore Wellness & Yoga', 'zencore-wellness-yoga',
    'Peaceful combined gym focusing on yoga, weight loss, functional training, and recovery.',
    'combined', 'Road 11, Block F, Banani, Dhaka', 'Banani', '01711111104', 'zencore@gympro.bd', '7:00 AM - 10:00 PM'
  ).lastInsertRowid;

  const gym5 = insertGym.run(
    owner5Id, 'MetroFlex Gym', 'metroflex-gym',
    'Affordable neighborhood fitness center with full cardio zone, strength machines, and locker facilities.',
    'combined', '24 Green Road, Bashundhara R/A Gate, Dhaka', 'Bashundhara', '01711111105', 'metroflex@gympro.bd', '6:00 AM - 10:30 PM'
  ).lastInsertRowid;

  // Link Facilities to Gyms
  const linkFac = db.prepare('INSERT INTO gym_facilities (gym_id, facility_id) VALUES (?, ?)');
  ['AC', 'Cardio Zone', 'Personal Trainer', 'Locker', 'Shower', 'Parking'].forEach(f => linkFac.run(gym1, facMap[f]));
  ['AC', 'Cardio Zone', 'Personal Trainer', 'Locker', 'Yoga Studio'].forEach(f => linkFac.run(gym2, facMap[f]));
  ['Cardio Zone', 'Personal Trainer', 'Locker', 'Nutrition Bar'].forEach(f => linkFac.run(gym3, facMap[f]));
  ['AC', 'Cardio Zone', 'Yoga Studio', 'Sauna', 'Shower', 'Parking'].forEach(f => linkFac.run(gym4, facMap[f]));
  ['AC', 'Cardio Zone', 'Locker'].forEach(f => linkFac.run(gym5, facMap[f]));

  // Packages (Strictly following audience rules)
  const insertPkg = db.prepare(`
    INSERT INTO packages (gym_id, name, price, duration_months, audience, included_items, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);
  const pkg1 = insertPkg.run(gym1, 'Monthly All-Access', 2500, 1, 'unisex', 'Full gym floor, Cardio zone, Locker access').lastInsertRowid;
  insertPkg.run(gym1, 'Quarterly Pro', 6600, 3, 'unisex', 'Full gym floor, 2 PT sessions, Diet chart');
  insertPkg.run(gym1, 'Ladies Morning Pass', 2000, 1, 'female', '7 AM - 12 PM access, Cardio & Strength');

  const pkg2 = insertPkg.run(gym2, 'Ladies Monthly Fitness', 2200, 1, 'female', 'Gym + Group Aerobics + Locker').lastInsertRowid;
  insertPkg.run(gym2, 'Ladies 3-Month Transformation', 6000, 3, 'female', 'Gym + Yoga + Weekly body checkup');

  const pkg3 = insertPkg.run(gym3, 'Men Monthly Heavy', 1500, 1, 'male', 'All weight machines, Free weights, Cardio').lastInsertRowid;
  insertPkg.run(gym3, 'Men 6-Month Beast Mode', 7800, 6, 'male', 'Full access + Workout plan');

  const pkg4 = insertPkg.run(gym4, 'Mind & Body Monthly', 3000, 1, 'unisex', 'Unlimited Yoga + Cardio + Sauna').lastInsertRowid;
  const pkg5 = insertPkg.run(gym5, 'Student Saver Monthly', 1200, 1, 'unisex', 'Full gym & cardio access').lastInsertRowid;

  // Add-ons
  const insertAddon = db.prepare('INSERT INTO addons (gym_id, package_id, name, price, is_active) VALUES (?, NULL, ?, ?, 1)');
  insertAddon.run(gym1, 'Personal Trainer (8 Sessions)', 2000);
  insertAddon.run(gym1, 'Dedicated Monthly Locker', 400);
  insertAddon.run(gym2, 'Private Yoga Coaching (4 Sessions)', 1500);
  insertAddon.run(gym3, 'Custom Diet & Supplement Plan', 800);

  // Live Offers (Future end_date so they show countdown)
  const today = new Date().toISOString().slice(0, 10);
  const in10Days = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const in5Days = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const in15Days = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const insertOffer = db.prepare(`
    INSERT INTO offers (gym_id, title, discount_percent, package_id, start_date, end_date, status)
    VALUES (?, ?, ?, NULL, ?, ?, 'active')
  `);
  insertOffer.run(gym1, 'Winter Fitness Fest 20% OFF', 20, today, in10Days);
  insertOffer.run(gym2, 'Women Wellness Special 25% OFF', 25, today, in5Days);
  insertOffer.run(gym5, 'New Member Flat 15% OFF', 15, today, in15Days);

  // Sample Equipment
  const insertEq = db.prepare('INSERT INTO gym_equipment (gym_id, name, category, quantity, details) VALUES (?, ?, ?, ?, ?)');
  insertEq.run(gym1, 'Commercial Treadmill', 'Cardio', 8, 'Precor incline motorized treadmills');
  insertEq.run(gym1, 'Olympic Squat Rack', 'Strength', 3, 'Heavy-duty power racks with bumper plates');
  insertEq.run(gym2, 'Spinning Bikes', 'Cardio', 10, 'Magnetic resistance indoor cycles');
  insertEq.run(gym3, 'Dumbbell Set (2.5kg - 50kg)', 'Free Weights', 2, 'Full rubber-coated hex dumbbell rack');

  // Sample FAQ
  const insertFaq = db.prepare('INSERT INTO gym_faqs (gym_id, question, answer) VALUES (?, ?, ?)');
  insertFaq.run(gym1, 'Is parking available?', 'Yes, we have free basement parking for both bikes and cars.');
  insertFaq.run(gym2, 'Are all trainers female?', 'Yes, 100% of our trainers and support staff are female.');

  // Sample Reviews & Active Membership so rating shows up
  db.prepare(`
    INSERT INTO memberships (user_id, gym_id, package_id, total_price, status, start_date, end_date)
    VALUES (?, ?, ?, 2000, 'active', ?, ?)
  `).run(customerId, gym1, pkg1, today, in15Days);

  db.prepare(`
    INSERT INTO reviews (gym_id, user_id, rating, comment, status)
    VALUES (?, ?, 5, 'Very clean environment, great AC and helpful trainers!', 'visible')
  `).run(gym1, customerId);

  console.log('Demo data seeded successfully!');
}

seedDemoData();

module.exports = db;