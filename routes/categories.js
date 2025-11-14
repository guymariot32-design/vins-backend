const express = require('express');
const router = express.Router();
const db = require('../db');

// GET - Obtenir toutes les catégories
router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM categories_vin ORDER BY nom');
    res.json(result.rows);
  } catch (error) {
    console.error('Erreur récupération catégories:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des catégories',
      details: error.message 
    });
  }
});

// GET - Obtenir une catégorie spécifique
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM categories_vin WHERE id = $1', [req.params.id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Catégorie non trouvée' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erreur récupération catégorie:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération de la catégorie',
      details: error.message 
    });
  }
});

// POST - Créer une nouvelle catégorie
router.post('/', async (req, res) => {
  try {
    const { nom, description } = req.body;
    
    if (!nom) {
      return res.status(400).json({ error: 'Le nom de la catégorie est obligatoire' });
    }

    const result = await db.query(
      'INSERT INTO categories_vin (nom, description) VALUES ($1, $2) RETURNING *',
      [nom, description || '']
    );
    
    res.status(201).json({
      message: '✅ Catégorie créée avec succès',
      categorie: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur création catégorie:', error);
    
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Une catégorie avec ce nom existe déjà' });
    }
    
    res.status(500).json({ 
      error: 'Erreur lors de la création de la catégorie',
      details: error.message 
    });
  }
});

// PUT - Mettre à jour une catégorie
router.put('/:id', async (req, res) => {
  try {
    const { nom, description } = req.body;
    
    const result = await db.query(
      'UPDATE categories_vin SET nom = $1, description = $2 WHERE id = $3 RETURNING *',
      [nom, description, req.params.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Catégorie non trouvée' });
    }
    
    res.json({
      message: '✅ Catégorie mise à jour avec succès',
      categorie: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur mise à jour catégorie:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour de la catégorie',
      details: error.message 
    });
  }
});

// DELETE - Supprimer une catégorie
router.delete('/:id', async (req, res) => {
  try {
    // Vérifier si la catégorie est utilisée par des vins
    const vinsResult = await db.query('SELECT COUNT(*) FROM vins WHERE categorie_id = $1', [req.params.id]);
    const count = parseInt(vinsResult.rows[0].count);
    
    if (count > 0) {
      return res.status(400).json({ 
        error: 'Impossible de supprimer cette catégorie',
        details: `La catégorie est utilisée par ${count} vin(s)`
      });
    }
    
    const result = await db.query('DELETE FROM categories_vin WHERE id = $1 RETURNING *', [req.params.id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Catégorie non trouvée' });
    }
    
    res.json({
      message: '✅ Catégorie supprimée avec succès',
      categorie: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur suppression catégorie:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la suppression de la catégorie',
      details: error.message 
    });
  }
});

module.exports = router;