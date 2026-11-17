require('dotenv').config();

const express = require('express');
const path = require('path');
const db = require('./db'); // Database initialize & seed

const homeRoutes = require('./routes/home');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.use('/', homeRoutes);

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});