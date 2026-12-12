const { escapeHtml } = require('./helpers');

/**
 * Main layout wrapper function
 * @param {Object} options - { title, active, user, content, showAiButton }
 */
function renderLayout({ title = 'GymPro', active = '', user = null, content = '', showAiButton = true }) {
  let dashboardUrl = '/account';
  let dashboardLabel = 'My Account';
  if (user && user.role === 'owner') {
    dashboardUrl = '/owner';
    dashboardLabel = 'Owner Dashboard';
  } else if (user && user.role === 'admin') {
    dashboardUrl = '/admin';
    dashboardLabel = 'Admin Panel';
  }

  const authSection = user
    ? `
      <div class="user-menu">
        <button type="button" class="btn btn-outline" id="userMenuBtn">
          ${escapeHtml(user.name)} ▾
        </button>
        <div class="user-dropdown" id="userDropdown">
          <a href="${dashboardUrl}">${dashboardLabel}</a>
          <form action="/logout" method="POST" style="margin:0;">
            <button type="submit">Logout</button>
          </form>
        </div>
      </div>
    `
    : `
      <a href="/login" class="btn btn-outline">Login</a>
      <a href="/register" class="btn btn-primary" style="background:#0F1E36; border-color:#0F1E36;">Sign up</a>
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} | GymPro</title>
  <link rel="icon" type="image/jpeg" href="/images/logo.jpg">
  <link rel="stylesheet" href="/style.css">
  <style>
    :root {
      --primary: #0F1E36;
      --accent: #800020;
      --teal: #0D9488;
    }
    .brand-logo-wrap {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      font-weight: 800;
      font-size: 1.35rem;
      color: #0F1E36;
    }
    .brand-logo-wrap img {
      height: 40px;
      width: 40px;
      object-fit: cover;
      border-radius: 10px;
      border: 2px solid #0D9488;
      box-shadow: 0 2px 8px rgba(15, 30, 54, 0.15);
    }
    .brand-bd-pill {
      background: #800020;
      color: #FFFFFF;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.5px;
    }
    #gympro-ai-fab {
      position: fixed;
      bottom: 24px;
      right: 24px;
      background: #0F1E36;
      color: #FFFFFF;
      border: 2px solid #0D9488;
      border-radius: 999px;
      padding: 12px 20px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 10px 25px rgba(15, 30, 54, 0.25);
      z-index: 9999;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    #gympro-ai-fab:hover {
      background: #0D9488;
    }
    #gympro-ai-box {
      position: fixed;
      bottom: 84px;
      right: 24px;
      width: 350px;
      max-width: calc(100vw - 32px);
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      border-radius: 16px;
      box-shadow: 0 20px 40px rgba(15, 30, 54, 0.22);
      z-index: 9999;
      display: none;
      flex-direction: column;
      overflow: hidden;
    }
    #gympro-ai-box.open {
      display: flex;
    }
    .ai-box-header {
      background: #0F1E36;
      color: #FFFFFF;
      padding: 14px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 600;
    }
    #ai-messages {
      height: 290px;
      overflow-y: auto;
      padding: 14px;
      background: #F8FAFC;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 14px;
    }
    .ai-msg {
      padding: 10px 12px;
      border-radius: 12px;
      max-width: 85%;
      line-height: 1.45;
    }
    .ai-msg.bot {
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      color: #0F1E36;
      align-self: flex-start;
    }
    .ai-msg.user {
      background: #800020;
      color: #FFFFFF;
      align-self: flex-end;
    }
    .ai-input-row {
      display: flex;
      border-top: 1px solid #E2E8F0;
      padding: 8px;
      background: #FFFFFF;
      gap: 6px;
    }
    .ai-input-row input {
      flex: 1;
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 14px;
    }
    .ai-input-row button {
      background: #0D9488;
      color: #FFFFFF;
      border: none;
      border-radius: 8px;
      padding: 8px 14px;
      font-weight: 600;
      cursor: pointer;
    }
  </style>
</head>
<body>

  <!-- NAVBAR -->
  <header class="navbar">
    <div class="container nav-inner">
      <a href="/" class="brand-logo-wrap">
        <img src="/images/logo.jpg" alt="GymPro Logo" onerror="this.style.display='none'">
        <span>GymPro <span class="brand-bd-pill">BD</span></span>
      </a>

      <nav class="nav-links" id="navLinks">
        <a href="/gyms" class="${active === 'gyms' ? 'active' : ''}">Find gyms</a>
        <a href="/gyms?offer=1" class="${active === 'offers' ? 'active' : ''}">Offers</a>
        <a href="/match" class="${active === 'match' ? 'active' : ''}">Smart Match</a>
      </nav>

      <div class="nav-actions">
        <button type="button" class="icon-btn" id="searchToggleBtn" aria-label="Search gyms" title="Search">
          🔍
        </button>

        ${authSection}

        <button type="button" class="icon-btn hamburger" id="hamburgerBtn" aria-label="Menu">
          ☰
        </button>
      </div>
    </div>

    <div class="nav-search-bar" id="navSearchBar">
      <div class="container">
        <form action="/gyms" method="GET" class="nav-search-form">
          <input type="text" name="q" placeholder="Search gym by name or area (e.g., Dhanmondi, Mirpur, Uttara)..." required>
          <button type="submit" class="btn btn-primary">Search</button>
        </form>
      </div>
    </div>
  </header>

  <!-- MAIN PAGE CONTENT -->
  <main>
    <div class="container">
      ${content}
    </div>
  </main>

  <!-- FLOATING RAG AI CHATBOT WIDGET -->
  ${showAiButton ? `
    <button type="button" id="gympro-ai-fab" onclick="toggleGymProAI()">
      ✨ Ask AI
    </button>

    <div id="gympro-ai-box" data-gym-id="">
      <div class="ai-box-header">
        <span id="ai-box-title">GymPro AI Assistant</span>
        <button type="button" onclick="toggleGymProAI()" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer;">✕</button>
      </div>
      <div id="ai-messages">
        <div class="ai-msg bot">Assalamu Alaikum! Ask me about gyms, packages, fees, areas, or offers in English, Bangla, or Banglish.</div>
      </div>
      <form class="ai-input-row" onsubmit="sendGymProAI(event)">
        <input type="text" id="ai-question-input" placeholder="Ask about gyms or fees..." required />
        <button type="submit">Send</button>
      </form>
    </div>
  ` : ''}

  <!-- 4-COLUMN FOOTER -->
  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <a href="/" class="brand-logo-wrap" style="margin-bottom: 10px;">
            <img src="/images/logo.jpg" alt="GymPro Logo" onerror="this.style.display='none'">
            <span>GymPro <span class="brand-bd-pill">BD</span></span>
          </a>
          <p>Find, compare, customize and join the best gyms across Bangladesh in one place.</p>
        </div>
        <div>
          <h4>Explore</h4>
          <ul>
            <li><a href="/gyms">Find Gyms</a></li>
            <li><a href="/gyms?offer=1">Best Offers</a></li>
            <li><a href="/match">Smart Match</a></li>
            <li><a href="/compare">Compare Gyms</a></li>
          </ul>
        </div>
        <div>
          <h4>For Gym Owners</h4>
          <ul>
            <li><a href="/register?role=owner">Register Your Gym</a></li>
            <li><a href="/login">Owner Login</a></li>
          </ul>
        </div>
        <div>
          <h4>Support</h4>
          <ul>
            <li>Dhaka, Bangladesh</li>
            <li>support@gympro.local</li>
            <li>Practicum Project 2026</li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        &copy; 2026 GymPro. Built for University Practicum Project.
      </div>
    </div>
  </footer>

  <!-- Browser JS for Navbar & RAG Chatbot -->
  <script>
    const searchBtn = document.getElementById('searchToggleBtn');
    const searchBar = document.getElementById('navSearchBar');
    if (searchBtn && searchBar) {
      searchBtn.addEventListener('click', () => {
        searchBar.classList.toggle('open');
        const input = searchBar.querySelector('input');
        if (searchBar.classList.contains('open') && input) input.focus();
      });
    }

    const hamburgerBtn = document.getElementById('hamburgerBtn');
    const navLinks = document.getElementById('navLinks');
    if (hamburgerBtn && navLinks) {
      hamburgerBtn.addEventListener('click', () => {
        navLinks.classList.toggle('open');
      });
    }

    const userMenuBtn = document.getElementById('userMenuBtn');
    const userDropdown = document.getElementById('userDropdown');
    if (userMenuBtn && userDropdown) {
      userMenuBtn.addEventListener('click', () => {
        userDropdown.classList.toggle('open');
      });
    }

    function toggleGymProAI(gymId, gymName) {
      const box = document.getElementById('gympro-ai-box');
      const title = document.getElementById('ai-box-title');
      if (!box) return;
      if (gymId) {
        box.dataset.gymId = String(gymId);
        if (title) title.textContent = (gymName || 'Gym') + ' AI Assistant';
      }
      box.classList.toggle('open');
      if (box.classList.contains('open')) {
        const inp = document.getElementById('ai-question-input');
        if (inp) inp.focus();
      }
    }

    async function sendGymProAI(e) {
      e.preventDefault();
      const input = document.getElementById('ai-question-input');
      const messages = document.getElementById('ai-messages');
      const box = document.getElementById('gympro-ai-box');
      const question = input.value.trim();
      if (!question) return;

      const userDiv = document.createElement('div');
      userDiv.className = 'ai-msg user';
      userDiv.textContent = question;
      messages.appendChild(userDiv);
      input.value = '';
      messages.scrollTop = messages.scrollHeight;

      const botDiv = document.createElement('div');
      botDiv.className = 'ai-msg bot';
      botDiv.textContent = 'Thinking...';
      messages.appendChild(botDiv);
      messages.scrollTop = messages.scrollHeight;

      try {
        const payload = { question: question };
        if (box && box.dataset.gymId) {
          payload.gym_id = Number(box.dataset.gymId);
        }

        const res = await fetch('/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        botDiv.textContent = data.reply || 'No response received.';
      } catch (err) {
        botDiv.textContent = 'Connection error. Please try again.';
      }
      messages.scrollTop = messages.scrollHeight;
    }
  </script>
</body>
</html>`;
}

module.exports = { renderLayout };