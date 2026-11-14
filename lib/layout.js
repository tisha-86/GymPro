const { escapeHtml } = require('./helpers');

/**
 * Main layout wrapper function
 * @param {Object} options - { title, active, user, content, showAiButton }
 */
function renderLayout({ title = 'GymPro', active = '', user = null, content = '', showAiButton = true }) {
  // User login kora thakle tar role onujayi dashboard link thik kora
  let dashboardUrl = '/account';
  let dashboardLabel = 'My Account';
  if (user && user.role === 'owner') {
    dashboardUrl = '/owner';
    dashboardLabel = 'Owner Dashboard';
  } else if (user && user.role === 'admin') {
    dashboardUrl = '/admin';
    dashboardLabel = 'Admin Panel';
  }

  // Navbar-er right side: Login/Signup othoba Logged-in User Dropdown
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
      <a href="/register" class="btn btn-primary">Sign up</a>
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} | GymPro</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>

  <!-- NAVBAR (No Owner or Admin links here - confirmed rule) -->
  <header class="navbar">
    <div class="container nav-inner">
      <a href="/" class="brand">GymPro <span>BD</span></a>

      <nav class="nav-links" id="navLinks">
        <a href="/gyms" class="${active === 'gyms' ? 'active' : ''}">Find gyms</a>
        <a href="/gyms?offer=1" class="${active === 'offers' ? 'active' : ''}">Offers</a>
        <a href="/match" class="${active === 'match' ? 'active' : ''}">Smart Match</a>
      </nav>

      <div class="nav-actions">
        <!-- Search Icon Button -->
        <button type="button" class="icon-btn" id="searchToggleBtn" aria-label="Search gyms" title="Search">
          🔍
        </button>

        ${authSection}

        <!-- Mobile Hamburger Button -->
        <button type="button" class="icon-btn hamburger" id="hamburgerBtn" aria-label="Menu">
          ☰
        </button>
      </div>
    </div>

    <!-- Expandable Search Box -->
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

  <!-- FLOATING ASK AI BUTTON (On Customer/Public Pages) -->
  ${showAiButton ? `
    <button type="button" class="floating-ai-btn" id="floatingAiBtn">
      ✨ Ask AI
    </button>
  ` : ''}

  <!-- 4-COLUMN FOOTER -->
  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <a href="/" class="brand" style="margin-bottom: 10px;">GymPro <span>BD</span></a>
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

  <!-- Small Browser JS for Navbar Search, Dropdown & Mobile Menu -->
  <script>
    // Toggle Search Bar
    const searchBtn = document.getElementById('searchToggleBtn');
    const searchBar = document.getElementById('navSearchBar');
    if (searchBtn && searchBar) {
      searchBtn.addEventListener('click', () => {
        searchBar.classList.toggle('open');
        const input = searchBar.querySelector('input');
        if (searchBar.classList.contains('open') && input) input.focus();
      });
    }

    // Toggle Mobile Hamburger Menu
    const hamburgerBtn = document.getElementById('hamburgerBtn');
    const navLinks = document.getElementById('navLinks');
    if (hamburgerBtn && navLinks) {
      hamburgerBtn.addEventListener('click', () => {
        navLinks.classList.toggle('open');
      });
    }

    // Toggle User Dropdown
    const userMenuBtn = document.getElementById('userMenuBtn');
    const userDropdown = document.getElementById('userDropdown');
    if (userMenuBtn && userDropdown) {
      userMenuBtn.addEventListener('click', () => {
        userDropdown.classList.toggle('open');
      });
    }
  </script>
</body>
</html>`;
}

module.exports = { renderLayout };