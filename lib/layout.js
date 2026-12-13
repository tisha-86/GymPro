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
          <span style="width:8px; height:8px; border-radius:50%; background:#0D9488; display:inline-block;"></span>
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
      <a href="/register" class="btn btn-primary">Sign up</a>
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
    /* ==========================================================================
       GYMPRO LUXURY DESIGN SYSTEM (GLOBAL OVERRIDE FOR ALL PAGES)
       ========================================================================== */
    :root {
      --primary: #0F1E36;
      --primary-hover: #1B3258;
      --primary-soft: #E8EEF5;
      --accent: #800020;
      --accent-hover: #630018;
      --accent-soft: #FDF2F4;
      --teal: #0D9488;
      --teal-hover: #0F766E;
      --teal-soft: #E6F4F1;
      --bg: #F1F5F9;
      --surface: #FFFFFF;
      --border: #DCE3EC;
      --text: #0F172A;
      --muted: #475569;
    }

    body {
      background: var(--bg) !important;
      color: var(--text) !important;
      -webkit-font-smoothing: antialiased;
    }

    /* ===== PREMIUM GLASS NAVBAR ===== */
    .navbar {
      background: rgba(255, 255, 255, 0.94) !important;
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border) !important;
      box-shadow: 0 4px 20px rgba(15, 30, 54, 0.05);
      position: sticky;
      top: 0;
      z-index: 1000;
    }

    .brand-logo-wrap {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      font-weight: 800;
      font-size: 1.38rem;
      color: var(--primary);
      letter-spacing: -0.3px;
    }
    .brand-logo-wrap img {
      height: 42px;
      width: 42px;
      object-fit: cover;
      border-radius: 11px;
      border: 2px solid var(--teal);
      box-shadow: 0 4px 10px rgba(15, 30, 54, 0.14);
    }
    .brand-bd-pill {
      background: linear-gradient(135deg, #800020 0%, #A30029 100%);
      color: #FFFFFF;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 0.7rem;
      font-weight: 800;
      letter-spacing: 0.6px;
      box-shadow: 0 2px 6px rgba(128, 0, 32, 0.25);
    }

    /* Segmented Capsule Nav Pill Group */
    .nav-links {
      display: flex;
      align-items: center;
      gap: 6px;
      background: #F8FAFC;
      padding: 5px;
      border-radius: 14px;
      border: 1px solid #E2E8F0;
    }
    .nav-links a {
      display: inline-flex;
      align-items: center;
      padding: 8px 16px;
      border-radius: 10px;
      font-size: 0.88rem;
      font-weight: 700;
      color: #334155 !important;
      background: transparent;
      border: 1px solid transparent;
      text-decoration: none;
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .nav-links a:hover {
      background: #FFFFFF;
      color: var(--primary) !important;
      border-color: #CBD5E1;
      box-shadow: 0 2px 6px rgba(15, 30, 54, 0.06);
    }
    .nav-links a.active {
      background: linear-gradient(135deg, #0F1E36 0%, #1B3258 100%) !important;
      color: #FFFFFF !important;
      border-color: #0F1E36 !important;
      box-shadow: 0 4px 12px rgba(15, 30, 54, 0.22);
    }

    /* ===== UNIFIED PREMIUM BUTTONS ACROSS ALL PAGES ===== */
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 9px 18px;
      border-radius: 10px !important;
      font-size: 0.89rem;
      font-weight: 700;
      letter-spacing: 0.2px;
      text-decoration: none;
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
      border: 1.5px solid transparent;
    }

    /* Primary: Midnight Navy Gradient */
    .btn-primary {
      background: linear-gradient(135deg, #0F1E36 0%, #1B3258 100%) !important;
      border-color: #0F1E36 !important;
      color: #FFFFFF !important;
      box-shadow: 0 4px 12px rgba(15, 30, 54, 0.18);
    }
    .btn-primary:hover {
      background: linear-gradient(135deg, #1B3258 0%, #264475 100%) !important;
      transform: translateY(-1px);
      box-shadow: 0 6px 18px rgba(15, 30, 54, 0.26);
    }

    /* Accent: Signature Emerald Teal (Used for Pay Online & Primary Conversion) */
    .btn-accent {
      background: linear-gradient(135deg, #0D9488 0%, #0F766E 100%) !important;
      border-color: #0D9488 !important;
      color: #FFFFFF !important;
      box-shadow: 0 4px 14px rgba(13, 148, 136, 0.25);
    }
    .btn-accent:hover {
      background: linear-gradient(135deg, #0F766E 0%, #115E59 100%) !important;
      transform: translateY(-1px);
      box-shadow: 0 6px 18px rgba(13, 148, 136, 0.32);
    }

    /* Outline: Crisp Porcelain White with Slate Border */
    .btn-outline {
      background: #FFFFFF !important;
      border-color: #CBD5E1 !important;
      color: var(--primary) !important;
      box-shadow: 0 2px 5px rgba(15, 30, 54, 0.04);
    }
    .btn-outline:hover {
      background: #F8FAFC !important;
      border-color: var(--primary) !important;
      color: var(--primary) !important;
      transform: translateY(-1px);
      box-shadow: 0 4px 10px rgba(15, 30, 54, 0.08);
    }

    /* ===== PREMIUM CARDS, TABLES, BADGES & INPUTS ===== */
    .card, .type-card, .gym-section, .filter-panel, .stat-card, .auth-box, .compare-table-wrap {
      background: #FFFFFF !important;
      border: 1px solid var(--border) !important;
      border-radius: 16px !important;
      box-shadow: 0 6px 22px rgba(15, 30, 54, 0.05) !important;
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .card:hover {
      transform: translateY(-3px);
      box-shadow: 0 14px 30px rgba(15, 30, 54, 0.09) !important;
    }

    .badge-combined {
      background: var(--teal-soft) !important;
      color: var(--teal-hover) !important;
      border: 1px solid rgba(13, 148, 136, 0.25);
      font-weight: 700;
    }
    .badge-orange {
      background: var(--accent-soft) !important;
      color: var(--accent) !important;
      border: 1px solid rgba(128, 0, 32, 0.22);
      font-weight: 700;
    }

    .form-control {
      border: 1.5px solid #CBD5E1 !important;
      border-radius: 10px !important;
      transition: border-color 0.18s ease, box-shadow 0.18s ease;
    }
    .form-control:focus {
      outline: none !important;
      border-color: var(--teal) !important;
      box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.15) !important;
    }

    .data-table th {
      background: #F8FAFC !important;
      color: var(--primary) !important;
      font-weight: 700;
      border-bottom: 2px solid var(--border) !important;
    }

    .footer {
      background: #0F1E36 !important;
      color: #CBD5E1 !important;
      border-top: 3px solid var(--teal);
    }
    .footer h4, .footer .brand-logo-wrap {
      color: #FFFFFF !important;
    }
    .footer a {
      color: #94A3B8 !important;
    }
    .footer a:hover {
      color: #5EEAD4 !important;
    }
    .footer-bottom {
      border-top-color: rgba(255, 255, 255, 0.1) !important;
      color: #94A3B8 !important;
    }

    /* ===== FLOATING AI WIDGET ===== */
    #gympro-ai-fab {
      position: fixed;
      bottom: 24px;
      right: 24px;
      background: linear-gradient(135deg, #0F1E36 0%, #1B3258 100%);
      color: #FFFFFF;
      border: 2px solid var(--teal);
      border-radius: 999px;
      padding: 12px 22px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 10px 28px rgba(15, 30, 54, 0.28);
      z-index: 9999;
      display: flex;
      align-items: center;
      gap: 8px;
      transition: all 0.2s ease;
    }
    #gympro-ai-fab:hover {
      transform: translateY(-2px);
      box-shadow: 0 14px 32px rgba(13, 148, 136, 0.32);
    }
    #gympro-ai-box {
      position: fixed;
      bottom: 84px;
      right: 24px;
      width: 350px;
      max-width: calc(100vw - 32px);
      background: #FFFFFF;
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: 0 20px 45px rgba(15, 30, 54, 0.24);
      z-index: 9999;
      display: none;
      flex-direction: column;
      overflow: hidden;
    }
    #gympro-ai-box.open {
      display: flex;
    }
    .ai-box-header {
      background: linear-gradient(135deg, #0F1E36 0%, #1B3258 100%);
      color: #FFFFFF;
      padding: 14px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 700;
      border-bottom: 2px solid var(--teal);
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
      color: var(--primary);
      align-self: flex-start;
    }
    .ai-msg.user {
      background: var(--primary);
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
      border: 1.5px solid #CBD5E1;
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 14px;
    }
    .ai-input-row button {
      background: var(--teal);
      color: #FFFFFF;
      border: none;
      border-radius: 8px;
      padding: 8px 14px;
      font-weight: 700;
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
        <a href="/" class="${active === 'home' ? 'active' : ''}">Home</a>
        <a href="/gyms" class="${active === 'gyms' ? 'active' : ''}">Find Gyms</a>
        <a href="/gyms?offer=1" class="${active === 'offers' ? 'active' : ''}">Offers</a>
        <a href="/match" class="${active === 'match' ? 'active' : ''}">Smart Match</a>
        <a href="/compare" class="${active === 'compare' ? 'active' : ''}">Compare</a>
      </nav>

      <div class="nav-actions">
        ${authSection}

        <button type="button" class="icon-btn hamburger" id="hamburgerBtn" aria-label="Menu">
          ☰
        </button>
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