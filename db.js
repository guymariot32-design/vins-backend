const { Pool } = require('pg');
require('dotenv').config();
const path = require('path');
const cors = require('cors');

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// Test de la connexion
pool.on('connect', () => {
  console.log('Connecté à la base de données PostgreSQL');
});

pool.on('error', (err) => {
  console.error('Erreur de connexion à la base de données:', err);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};