const { escapeHtml } = require('./helpers');

function renderLayout({ title = 'GymPro', user = null, activeNav = '', showAiButton = true, content = '' }) {
  let navLinks = '';
  let showFloatingAI = false;

  if (!user) {
    showFloatingAI = showAiButton;
    navLinks = `
      <a href="/" class="${activeNav === 'home' ? 'active' : ''}">Home</a>
      <a href="/gyms" class="${activeNav === 'gyms' ? 'active' : ''}">Find Gyms</a>
      <a href="/compare" class="${activeNav === 'compare' ? 'active' : ''}">Compare Gyms</a>
      <a href="/match" class="${activeNav === 'match' ? 'active' : ''}">Smart Match</a>
      <a href="/login" class="${activeNav === 'login' ? 'active' : ''}">Login</a>
      <a href="/register" class="btn btn-primary btn-sm">Sign Up</a>
    `;
  } else if (user.role === 'customer') {
    showFloatingAI = showAiButton;
    navLinks = `
      <a href="/" class="${activeNav === 'home' ? 'active' : ''}">Home</a>
      <a href="/gyms" class="${activeNav === 'gyms' ? 'active' : ''}">Find Gyms</a>
      <a href="/compare" class="${activeNav === 'compare' ? 'active' : ''}">Compare Gyms</a>
      <a href="/match" class="${activeNav === 'match' ? 'active' : ''}">Smart Match</a>
      <a href="/account" class="${activeNav === 'account' ? 'active' : ''}">My Account</a>
      <form action="/logout" method="POST" style="display:inline;margin:0;">
        <button type="submit" class="btn btn-outline btn-sm">Logout (${escapeHtml(user.name)})</button>
      </form>
    `;
  } else if (user.role === 'owner') {
    navLinks = `
      <a href="/owner/dashboard" class="${activeNav === 'owner' ? 'active' : ''}">Owner Dashboard</a>
      <form action="/logout" method="POST" style="display:inline;margin:0;">
        <button type="submit" class="btn btn-outline btn-sm">Logout (${escapeHtml(user.name)})</button>
      </form>
    `;
  } else if (user.role === 'admin') {
    navLinks = `
      <a href="/admin/dashboard" class="${activeNav === 'admin' ? 'active' : ''}">Admin Panel</a>
      <form action="/logout" method="POST" style="display:inline;margin:0;">
        <button type="submit" class="btn btn-outline btn-sm">Logout (${escapeHtml(user.name)})</button>
      </form>
    `;
  }

  const floatingWidget = showFloatingAI ? `
    <div id="gpAiFloating" style="position:fixed; bottom:22px; right:22px; z-index:999;">
      <button type="button" onclick="toggleGlobalAi()" class="btn btn-primary" style="border-radius:999px; padding:12px 18px; box-shadow:0 8px 20px rgba(15,118,110,0.3);">
        💬 Ask GymPro AI
      </button>
      <div id="gpAiDrawer" style="display:none; width:340px; max-width:90vw; background:#fff; border:1px solid var(--border); border-radius:14px; box-shadow:0 12px 30px rgba(0,0,0,0.14); margin-top:10px; overflow:hidden;">
        <div style="background:var(--primary); color:#fff; padding:12px 16px; display:flex; justify-content:space-between; align-items:center;">
          <strong style="font-size:0.95rem;">GymPro Platform AI</strong>
          <button type="button" onclick="toggleGlobalAi()" style="background:none; border:none; color:#fff; font-size:1.1rem; cursor:pointer;">✕</button>
        </div>
        <div id="gpGlobalChatBox" style="height:230px; overflow-y:auto; padding:12px; background:var(--bg); font-size:0.88rem; display:flex; flex-direction:column; gap:8px;">
          <div style="background:#fff; padding:8px 12px; border-radius:10px; border:1px solid var(--border);">
            Hi! Ask me to recommend gyms by area, budget, or gender preference (English, Bangla, or Banglish).
          </div>
        </div>
        <form onsubmit="sendGlobalChat(event)" style="display:flex; gap:6px; padding:10px; border-top:1px solid var(--border); background:#fff;">
          <input type="text" id="gpGlobalInput" class="form-control" placeholder="e.g. Best female gym in Dhanmondi?" style="padding:8px 10px; font-size:0.88rem;" required>
          <button type="submit" class="btn btn-primary" style="padding:8px 12px;">Send</button>
        </form>
      </div>
    </div>
    <script>
      function toggleGlobalAi() {
        const d = document.getElementById('gpAiDrawer');
        d.style.display = d.style.display === 'none' ? 'block' : 'none';
      }
      async function sendGlobalChat(e) {
        e.preventDefault();
        const input = document.getElementById('gpGlobalInput');
        const box = document.getElementById('gpGlobalChatBox');
        const q = input.value.trim();
        if (!q) return;
        box.innerHTML += '<div style="align-self:flex-end; background:var(--primary); color:#fff; padding:8px 12px; border-radius:10px; max-width:85%;">' + q.replace(/</g,'&lt;') + '</div>';
        input.value = '';
        box.scrollTop = box.scrollHeight;
        try {
          const res = await fetch('/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question: q })
          });
          const data = await res.json();
          box.innerHTML += '<div style="align-self:flex-start; background:#fff; border:1px solid var(--border); padding:8px 12px; border-radius:10px; max-width:88%;">' + (data.reply || 'No response').replace(/</g,'&lt;') + '</div>';
        } catch (err) {
          box.innerHTML += '<div style="color:#991B1B; font-size:0.82rem;">Error contacting AI.</div>';
        }
        box.scrollTop = box.scrollHeight;
      }
    </script>
  ` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} — GymPro</title>
  <link rel="stylesheet" href="/css/style.css">
</head>
<body>
  <header class="navbar">
    <div class="container nav-inner">
      <a href="${user && user.role === 'owner' ? '/owner/dashboard' : user && user.role === 'admin' ? '/admin/dashboard' : '/'}" class="brand">
        Gym<span>Pro</span>
      </a>
      <nav class="nav-links">
        ${navLinks}
      </nav>
    </div>
  </header>

  <main class="container main-content">
    ${content}
  </main>

  ${floatingWidget}

  <footer class="footer">
    <div class="container">
      <p>© ${new Date().getFullYear()} GymPro Multi-Gym Platform. Built for Smarter Fitness Decisions.</p>
    </div>
  </footer>
</body>
</html>`;
}

module.exports = { renderLayout };