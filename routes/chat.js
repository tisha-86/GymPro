const express = require('express');
const router = express.Router();
const db = require('../db');

// Simple in-memory rate limiter per session/IP (max 15 requests per minute)
const rateMap = new Map();
function isRateLimited(key) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const entry = rateMap.get(key) || { count: 0, start: now };
  if (now - entry.start > windowMs) {
    rateMap.set(key, { count: 1, start: now });
    return false;
  }
  entry.count += 1;
  rateMap.set(key, entry);
  return entry.count > 15;
}

// Helper: Build Single-Gym Grounded Context (No cross-gym data)
function buildSingleGymContext(gymId) {
  const today = new Date().toISOString().slice(0, 10);
  const gym = db.prepare("SELECT * FROM gyms WHERE id = ? AND status = 'approved'").get(gymId)
    || db.prepare("SELECT * FROM gyms WHERE status = 'approved' LIMIT 1").get();
  if (!gym) return null;

  const hoursText = gym.hours || gym.opening_hours || gym.operating_hours || 'Contact gym for exact hours';
  const packages = db.prepare('SELECT * FROM packages WHERE gym_id = ?').all(gym.id);
  const addons = db.prepare('SELECT * FROM addons WHERE gym_id = ?').all(gym.id);
  const offers = db.prepare("SELECT * FROM offers WHERE gym_id = ? AND status = 'active'").all(gym.id);
  const facilities = db.prepare('SELECT f.name FROM facilities f JOIN gym_facilities gf ON gf.facility_id = f.id WHERE gf.gym_id = ?').all(gym.id).map(r => r.name);
  let equipment = [];
  let faqs = [];
  try { equipment = db.prepare('SELECT * FROM gym_equipment WHERE gym_id = ?').all(gym.id); } catch (_) {}
  try { faqs = db.prepare('SELECT * FROM gym_faqs WHERE gym_id = ?').all(gym.id); } catch (_) {}

  const pkgText = packages.length
    ? packages.map(p => p.name + ' [' + p.audience + '] - BDT ' + p.price + ' for ' + p.duration_months + ' month(s)').join('; ')
    : 'None listed';

  const addonText = addons.length
    ? addons.map(a => a.name + ' (+BDT ' + a.price + ')').join('; ')
    : 'None';

  const offerText = offers.length
    ? offers.map(o => o.title + ' (' + o.discount_percent + '% OFF until ' + o.end_date + ')').join('; ')
    : 'No active offers';

  const equipText = equipment.length
    ? equipment.map(e => e.name + ' (' + e.quantity + ')').join(', ')
    : 'None listed';

  const faqText = faqs.length
    ? faqs.map(f => '  Q: ' + f.question + '\n  A: ' + f.answer).join('\n')
    : '  No FAQs added yet.';

  const contextText = [
    'GYM PROFILE (STRICTLY ONLY USE THIS DATA):',
    '- Name: ' + gym.name,
    '- Type / Gender Policy: ' + gym.gym_type,
    '- Area & Address: ' + gym.area + ', ' + gym.address,
    '- Operating Hours: ' + hoursText,
    '- Phone: ' + (gym.phone || 'Not listed') + ' | Email: ' + (gym.email || 'Not listed'),
    '- Description: ' + (gym.description || 'N/A'),
    '- Facilities: ' + (facilities.length ? facilities.join(', ') : 'None listed'),
    '- Equipment: ' + equipText,
    '- Packages: ' + pkgText,
    '- Optional Add-ons: ' + addonText,
    '- Active Offers: ' + offerText,
    '- Owner FAQs:\n' + faqText
  ].join('\n');

  return { gym, hoursText, packages, addons, offers, facilities, equipment, faqs, contextText };
}

// Helper: Build Platform-Wide Grounded Context
function buildPlatformContext() {
  const today = new Date().toISOString().slice(0, 10);
  const gyms = db.prepare("SELECT * FROM gyms WHERE status = 'approved'").all();

  const lines = gyms.map(g => {
    const minPkg = db.prepare('SELECT MIN(price) AS min_p FROM packages WHERE gym_id = ? AND is_active = 1').get(g.id);
    const offer = db.prepare("SELECT title, discount_percent FROM offers WHERE gym_id = ? AND status = 'active' AND start_date <= ? AND end_date >= ? ORDER BY discount_percent DESC LIMIT 1").get(g.id, today, today);
    const facs = db.prepare('SELECT f.name FROM facilities f JOIN gym_facilities gf ON gf.facility_id = f.id WHERE gf.gym_id = ?').all(g.id).map(r => r.name);
    const priceStr = minPkg && minPkg.min_p ? 'BDT ' + minPkg.min_p : 'N/A';
    const offerStr = offer ? ', ActiveOffer=' + offer.title + ' (' + offer.discount_percent + '% OFF)' : '';
    return '- ' + g.name + ' (/gyms/' + g.slug + '): Type=' + g.gym_type + ', Area=' + g.area + ', StartsFrom=' + priceStr + ', Facilities=[' + facs.join(', ') + ']' + offerStr;
  });

  return {
    gyms,
    contextText: 'APPROVED GYMS ON GYMPRO PLATFORM:\n' + lines.join('\n')
  };
}

// Helper: Deterministic Grounded Fallback (Zero Hallucination when LLM API key is absent)
function generateLocalGroundedReply(question, singleData, platformData) {
  const q = question.toLowerCase();

  // Case A: Single-Gym Scope
  if (singleData) {
    const { gym, hoursText, packages, addons, offers, facilities, faqs } = singleData;

    for (const f of faqs) {
      const words = f.question.toLowerCase().split(/\W+/).filter(w => w.length > 3);
      if (words.some(w => q.includes(w))) {
        return f.answer + ' (From ' + gym.name + ' FAQ)';
      }
    }

    if (q.includes('price') || q.includes('fee') || q.includes('cost') || q.includes('package') || q.includes('tk') || q.includes('taka') || q.includes('dam') || q.includes('koto')) {
      if (!packages.length) return gym.name + ' has not published package prices yet. Please call ' + (gym.phone || 'the gym') + ' for details.';
      const list = packages.map(p => p.name + ' (' + p.audience + '): BDT ' + p.price + ' for ' + p.duration_months + ' month(s)').join(' | ');
      const offerNote = offers.length ? ' Active offer: ' + offers[0].title + ' (' + offers[0].discount_percent + '% OFF).' : '';
      return 'Packages at ' + gym.name + ': ' + list + '.' + offerNote;
    }

    if (q.includes('time') || q.includes('hour') || q.includes('open') || q.includes('close') || q.includes('kokhon') || q.includes('somoy')) {
      return gym.name + ' operating hours: ' + hoursText + '. Location: ' + gym.address + ', ' + gym.area + '.';
    }

    if (q.includes('female') || q.includes('ladies') || q.includes('women') || q.includes('male') || q.includes('gender') || q.includes('meye') || q.includes('chele')) {
      return gym.name + ' is categorized as "' + gym.gym_type + '". Available package audiences: ' + (packages.map(p => p.audience).join(', ') || 'check packages tab') + '.';
    }

    if (q.includes('facility') || q.includes('facilities') || q.includes('ac') || q.includes('trainer') || q.includes('addon') || q.includes('offer') || q.includes('discount')) {
      const facList = facilities.join(', ') || 'None listed';
      const addonList = addons.map(a => a.name + ' (BDT ' + a.price + ')').join(', ') || 'None';
      const offerList = offers.map(o => o.title + ' (' + o.discount_percent + '% OFF)').join(', ') || 'None currently';
      return gym.name + ' facilities: ' + facList + '. Optional add-ons: ' + addonList + '. Active offers: ' + offerList + '.';
    }

    return 'I only have verified details listed on ' + gym.name + "'s profile (" + gym.gym_type + ', located in ' + gym.area + ', hours: ' + hoursText + '). For specific inquiries not listed here, please contact ' + gym.name + ' directly at ' + (gym.phone || gym.email || 'their front desk') + '.';
  }

  // Case B: Platform-Wide Scope
  const { gyms } = platformData;
  let filtered = [...gyms];
  if (q.includes('female') || q.includes('ladies') || q.includes('women') || q.includes('meye')) {
    filtered = filtered.filter(g => g.gym_type === 'female' || g.gym_type === 'combined');
  } else if (q.includes('male') || q.includes('men') || q.includes('chele')) {
    filtered = filtered.filter(g => g.gym_type === 'male' || g.gym_type === 'combined');
  }

  const areaMatch = filtered.find(g => q.includes(g.area.toLowerCase()));
  if (areaMatch) {
    filtered = filtered.filter(g => g.area.toLowerCase() === areaMatch.area.toLowerCase());
  }

  if (!filtered.length) {
    return 'No approved gyms matched those exact criteria right now. Try browsing all gyms on the Find Gyms page or using Smart Match!';
  }

  const top = filtered.slice(0, 3).map(g => g.name + ' (' + g.gym_type + ', ' + g.area + ')').join(', ');
  return "Based on GymPro's verified listings, here are matching gyms: " + top + '. Open any gym page to customize packages or run Smart Match for a 100-point personalized score!';
}

// ===== POST /chat (Dual-Scope AI Chatbot Endpoint) =====
router.post('/chat', async (req, res) => {
  try {
    const user = (req.session && req.session.user) ? req.session.user : null;
    const rateKey = user ? 'user_' + user.id : 'ip_' + (req.ip || 'local');

    if (isRateLimited(rateKey)) {
      return res.status(429).json({ reply: 'Too many messages. Please wait a minute before asking again.' });
    }

    const body = req.body || {};
    const question = String(body.question || body.message || '').trim().slice(0, 500);
    const gymId = body.gym_id ? Number(body.gym_id) : null;

    if (!question) {
      return res.status(400).json({ reply: 'Please type a question first.' });
    }

    let singleData = null;
    let platformData = null;
    let systemPrompt = '';

    if (gymId) {
      singleData = buildSingleGymContext(gymId);
      if (!singleData) {
        return res.status(404).json({ reply: 'Gym not found or not currently active.' });
      }
      systemPrompt = [
        'You are the official AI assistant exclusively for "' + singleData.gym.name + '" on GymPro.',
        'STRICT RULES:',
        '1. Answer ONLY using the facts provided in the GYM PROFILE below.',
        '2. NEVER mention, compare, or leak information about any other gym.',
        '3. Support English, Bangla, and Banglish naturally (reply in the same language style the user asked in).',
        '4. If the answer is not in the provided data, clearly say you do not have that information and share the gym contact phone/email. Never guess or invent facts.',
        '',
        singleData.contextText
      ].join('\n');
    } else {
      platformData = buildPlatformContext();
      systemPrompt = [
        'You are the GymPro Platform AI Assistant helping users discover verified gyms in Bangladesh.',
        'STRICT RULES:',
        '1. Recommend ONLY gyms from the APPROVED GYMS list below.',
        '2. Support English, Bangla, and Banglish naturally.',
        '3. Keep answers concise, helpful, and grounded in the exact database facts provided. Never invent gyms, prices, or offers.',
        '',
        platformData.contextText
      ].join('\n');
    }

    let reply = '';
    const apiKey = process.env.OPENAI_API_KEY;

    if (apiKey && apiKey !== 'your_openai_api_key') {
      try {
        const apiRes = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + apiKey
          },
          body: JSON.stringify({
            model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: question }
            ],
            temperature: 0.2,
            max_tokens: 300
          })
        });
        const data = await apiRes.json();
        if (data && data.choices && data.choices[0] && data.choices[0].message) {
          reply = data.choices[0].message.content.trim();
        }
      } catch (err) {
        console.error('LLM API error, using grounded fallback:', err.message);
      }
    }

    if (!reply) {
      reply = generateLocalGroundedReply(question, singleData, platformData);
    }

    try {
      db.prepare(`
        INSERT INTO chat_logs (user_id, gym_id, question, answer)
        VALUES (?, ?, ?, ?)
      `).run(user ? user.id : null, gymId || null, question, reply);
    } catch (logErr) {
      console.error('Chat log skipped:', logErr.message);
    }

    return res.json({ reply });
  } catch (err) {
    console.error('POST /chat error:', err.message);
    return res.status(500).json({ reply: 'Chat error: ' + err.message });
  }
});

module.exports = router;