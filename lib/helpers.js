// XSS attack theke bachar jonno user-er input HTML escape korar helper
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Taka format korar helper (jemon: 1500 -> ৳1,500)
function formatBDT(amount) {
  const num = Math.round(Number(amount) || 0);
  return '৳' + num.toLocaleString('en-BD');
}

module.exports = {
  escapeHtml,
  formatBDT
};