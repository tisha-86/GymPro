const db = require('./db');
require('dotenv').config();

const express = require('express');
const path = require('path');
const { renderLayout } = require('./lib/layout');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Test Home Route using our new Layout, Navbar & Footer
app.get('/', (req, res) => {
  const html = renderLayout({
    title: 'Home',
    active: 'home',
    user: null,
    content: `
      <div style="background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 40px; text-align: center;">
        <h1 style="color: var(--primary); margin-bottom: 10px;">Navbar, Theme & Footer Ready!</h1>
        <p style="color: var(--muted);">Upore Search icon (🔍) click kore dekho search box khule kina, ar screen choto kore mobile menu check koro.</p>
      </div>
    `
  });
  res.send(html);
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});