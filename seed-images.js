const db = require('./db');

try {
  db.prepare("ALTER TABLE gyms ADD COLUMN image_url TEXT DEFAULT '/images/gym-combined-1.jpg'").run();
} catch (_) {}

const photoPools = {
  female: {
    covers: ['/images/gym-female-1.jpg', '/images/gym-female-2.jpg', '/images/gym-female-3.jpg'],
    gallery: ['/images/trainer-1.jpg', '/images/locker-3.jpg']
  },
  male: {
    covers: ['/images/gym-male-1.jpg', '/images/gym-male-2.jpg', '/images/gym-gallery-1.avif'],
    gallery: ['/images/trainer-2.jpg', '/images/locker-1.jpg']
  },
  combined: {
    covers: ['/images/gym-combined-1.jpg', '/images/gym-combined-2.jpg'],
    gallery: ['/images/trainer-1.jpg', '/images/locker-2.jpg']
  }
};

const gyms = db.prepare('SELECT id, gym_type FROM gyms').all();
const updateGym = db.prepare('UPDATE gyms SET image_url = ? WHERE id = ?');

let hasMediaTable = false;
try {
  db.prepare('SELECT 1 FROM gym_media LIMIT 1').get();
  hasMediaTable = true;
} catch (_) {}

const insertMedia = hasMediaTable
  ? db.prepare("INSERT INTO gym_media (gym_id, type, url, is_cover) VALUES (?, 'photo', ?, ?)")
  : null;

if (hasMediaTable) {
  db.prepare("DELETE FROM gym_media WHERE type = 'photo'").run();
}

gyms.forEach((g, idx) => {
  const pool = photoPools[g.gym_type] || photoPools.combined;
  const cover = pool.covers[idx % pool.covers.length];

  updateGym.run(cover, g.id);

  if (insertMedia) {
    insertMedia.run(g.id, cover, 1);
    pool.gallery.forEach(extraUrl => insertMedia.run(g.id, extraUrl, 0));
  }
});

console.log(`Updated cover, trainer & facility gallery photos for ${gyms.length} gyms!`);