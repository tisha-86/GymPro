function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBDT(amount) {
  const num = Math.round(Number(amount) || 0);
  return '৳' + num.toLocaleString('en-BD');
}

function gymTypeBadge(type) {
  if (type === 'male') return '<span class="badge badge-male">Male Only</span>';
  if (type === 'female') return '<span class="badge badge-female">Female Only</span>';
  return '<span class="badge badge-combined">Combined</span>';
}

function daysLeft(endDateStr) {
  const end = new Date(endDateStr + 'T23:59:59');
  const diff = Math.ceil((end - new Date()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
}

// Gym name theke URL-friendly unique slug banano (e.g. "Power Gym" -> "power-gym-1731")
function makeSlug(name) {
  const base = String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (base || 'gym') + '-' + Math.floor(1000 + Math.random() * 9000);
}

// Role protection middleware (Owner/Admin/Customer area protect korar jonno)
function requireRole(role) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.redirect('/login');
    }
    if (req.session.user.role !== role) {
      return res.status(403).send('Access Denied: Wrong role.');
    }
    next();
  };
}

module.exports = {
  escapeHtml,
  formatBDT,
  gymTypeBadge,
  daysLeft,
  makeSlug,
  requireRole
};