const express = require('express');
const cors = require('cors');
require('dotenv').config();
const path = require('path');


const db = require('./db');
const clientRoutes = require('./routes/clients');
const vinRoutes = require('./routes/vins');
const commandeRoutes = require('./routes/commandes');
const categorieRoutes = require('./routes/categories'); // ← Ajouter cette ligne
const detailsCommandeRoutes = require('./routes/details_commande');
const livraisonsRoutes = require('./routes/livraisons');
const mouvementsStockRoutes = require('./routes/mouvements_stock');

const app = express();
const PORT = process.env.PORT || 3000;
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Middleware
app.use(cors());
app.use(cors({
  origin: 'http://localhost:3001', // Port de Next.js
  credentials: true
}));
app.use(express.json());

// Routes
app.use('/api/clients', clientRoutes);
app.use('/api/vins', vinRoutes);
app.use('/api/commandes', commandeRoutes);
app.use('/api/categories_vin', categorieRoutes); // ← Ajouter cette ligne
app.use('/api/details_commande', detailsCommandeRoutes);
app.use('/api/livraisons', livraisonsRoutes);
app.use('/api/mouvements_stock', mouvementsStockRoutes);




// Route de test
app.get('/api/test', async (req, res) => {
  try {
    const result = await db.query('SELECT NOW() as current_time');
    res.json({ 
      message: '✅ API fonctionne correctement', 
      timestamp: result.rows[0].current_time,
      status: 'success'
    });
  } catch (error) {
    console.error('Erreur test API:', error);
    res.status(500).json({ 
      error: error.message,
      status: 'error'
    });
  }
});

// Route pour tester la connexion DB
app.get('/api/test-db', async (req, res) => {
  try {
    const result = await db.query('SELECT version() as postgres_version');
    res.json({
      message: '✅ Connexion PostgreSQL réussie',
      version: result.rows[0].postgres_version,
      status: 'success'
    });
  } catch (error) {
    res.status(500).json({
      error: '❌ Erreur de connexion à la base de données: ' + error.message,
      status: 'error'
    });
  }
});

// Route d'accueil
app.get('/', (req, res) => {
  res.json({
    message: '🚀 API de suivi de commandes de vin',
    endpoints: {
      test: '/api/test',
      test_db: '/api/test-db',
      clients: '/api/clients',
      vins: '/api/vins',
      commandes: '/api/commandes',
      categories_vin: '/api/categories_vin' // ← Ajouter cette ligne
    },
    status: 'active'
  });
});

// Gestion des routes non trouvées
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Route non trouvée',
    path: req.originalUrl,
    available_endpoints: [
      'GET /',
      'GET /api/test',
      'GET /api/test-db',
      'GET /api/clients',
      'POST /api/clients',
      'GET /api/vins', 
      'POST /api/vins',
      'GET /api/commandes',
      'POST /api/commandes',
      'GET /api/categories_vin',
      'POST /api/categories_vin'
    ]
  });
});

// Gestion des erreurs globales
app.use((error, req, res, next) => {
  console.error('Erreur globale:', error);
  res.status(500).json({
    error: 'Erreur interne du serveur',
    message: error.message
  });
});

// Démarrer le serveur
app.listen(PORT, () => {
  console.log(`🚀 Serveur démarré sur le port ${PORT}`);
  console.log(`📊 API disponible sur: http://localhost:${PORT}/api`);
  console.log(`🔍 Testez la connexion: http://localhost:${PORT}/api/test`);
  console.log(`🗄️  Testez la base de données: http://localhost:${PORT}/api/test-db`);
  console.log(`🍷 Catégories: http://localhost:${PORT}/api/categories_vin`);
});