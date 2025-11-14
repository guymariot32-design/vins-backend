const express = require('express');
const router = express.Router();
const db = require('../db');

// GET - Obtenir tous les clients
router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM clients ORDER BY date_inscription DESC');
    res.json({
      clients: result.rows,
      total: result.rows.length
    });
  } catch (error) {
    console.error('Erreur récupération clients:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET - Obtenir un client spécifique
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM clients WHERE id = $1', [req.params.id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client non trouvé' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erreur récupération client:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST - Créer un nouveau client
router.post('/', async (req, res) => {
  try {
    const { nom, email, telephone, adresse, ville, code_postal, pays } = req.body;
    
    if (!nom || !email) {
      return res.status(400).json({ error: 'Le nom et l\'email sont obligatoires' });
    }

    const result = await db.query(
      `INSERT INTO clients (nom, email, telephone, adresse, ville, code_postal, pays) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [nom, email, telephone, adresse, ville, code_postal, pays || 'France']
    );
    
    res.status(201).json({
      message: '✅ Client créé avec succès',
      client: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur création client:', error);
    
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Un client avec cet email existe déjà' });
    }
    
    res.status(500).json({ 
      error: 'Erreur lors de la création du client',
      details: error.message 
    });
  }
});



// PUT - Mettre à jour un client
router.put('/:id', async (req, res) => {
  try {
    const { nom, email, telephone, adresse, ville, code_postal, pays } = req.body;
    
    const result = await db.query(
      `UPDATE clients 
       SET nom = $1, email = $2, telephone = $3, adresse = $4, ville = $5, code_postal = $6, pays = $7
       WHERE id = $8 RETURNING *`,
      [nom, email, telephone, adresse, ville, code_postal, pays, req.params.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client non trouvé' });
    }
    
    res.json({
      message: '✅ Client mis à jour avec succès',
      client: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur mise à jour client:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour du client',
      details: error.message 
    });
  }
});

// DELETE - Supprimer un client
router.delete('/:id', async (req, res) => {
  try {
    const result = await db.query(
      'UPDATE clients SET statut = $1 WHERE id = $2 RETURNING *',
      ['inactif', req.params.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client non trouvé' });
    }
    
    res.json({
      message: '✅ Client supprimé avec succès',
      client: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur suppression client:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la suppression du client',
      details: error.message 
    });
  }
});

// GET - Commandes d'un client
router.get('/:id/commandes', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        c.*,
        COUNT(dc.id) as nombre_articles,
        SUM(dc.quantite) as total_articles
      FROM commandes c
      LEFT JOIN details_commande dc ON c.id = dc.commande_id
      WHERE c.client_id = $1
      GROUP BY c.id
      ORDER BY c.date_commande DESC
    `, [req.params.id]);
    
    res.json({
      commandes: result.rows,
      total: result.rows.length
    });
  } catch (error) {
    console.error('Erreur récupération commandes client:', error);
    res.status(500).json({ error: error.message });
  }
});


module.exports = router;