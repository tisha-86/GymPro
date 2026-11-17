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

// Gym type badge HTML generator
function gymTypeBadge(type) {
  if (type === 'male') return '<span class="badge badge-male">Male Only</span>';
  if (type === 'female') return '<span class="badge badge-female">Female Only</span>';
  return '<span class="badge badge-combined">Combined</span>';
}

// Offer-er baki din (days left) calculate kora
function daysLeft(endDateStr) {
  const end = new Date(endDateStr + 'T23:59:59');
  const diff = Math.ceil((end - new Date()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
}

module.exports = {
  escapeHtml,
  formatBDT,
  gymTypeBadge,
  daysLeft
};