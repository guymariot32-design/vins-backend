const express = require('express');
const router = express.Router();
const db = require('../db');
const upload = require('../config/multer');

// GET - Obtenir toutes les catégories
router.get('/categories', async (req, res) => {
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

// POST - Créer une nouvelle catégorie
router.post('/categories', async (req, res) => {
  try {
    const { nom, description } = req.body;
    
    const result = await db.query(
      'INSERT INTO categories_vin (nom, description) VALUES ($1, $2) RETURNING *',
      [nom, description]
    );
    
    res.status(201).json({
      message: '✅ Catégorie créée avec succès',
      categorie: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur création catégorie:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la création de la catégorie',
      details: error.message 
    });
  }
});

// GET - Obtenir tous les vins
router.get('/', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        v.*,
        c.nom as categorie_nom
      FROM vins v
      LEFT JOIN categories_vin c ON v.categorie_id = c.id
      WHERE v.statut = 'actif'
      ORDER BY v.nom
    `);
    res.json({
      vins: result.rows,
      total: result.rows.length
    });
  } catch (error) {
    console.error('Erreur récupération vins:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST - Créer un nouveau vin
router.post('/',upload.single('image'), async (req, res) => {
  try {
    const { nom, description, prix, annee, region, cepage, stock, categorie_id, image_url } = req.body;
    const image= `/uploads/${req.body.filename}`;
    const result = await db.query(
      `INSERT INTO vins (nom, description, prix, annee, region, cepage, stock, categorie_id, image_url) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [nom, description, prix, annee, region, cepage, stock, categorie_id, image]
    );
    
    res.status(201).json({
      message: '✅ Vin créé avec succès',
      vin: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur création vin:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la création du vin',
      details: error.message 
    });
  }
});

// PUT - Mettre à jour un vin
router.put('/:id', async (req, res) => {
  try {
    const { nom, description, prix, annee, region, cepage, stock, categorie_id, image_url } = req.body;
    
    const result = await db.query(
      `UPDATE vins 
       SET nom = $1, description = $2, prix = $3, annee = $4, region = $5, cepage = $6, stock = $7, categorie_id = $8, image_url = $9
       WHERE id = $10 RETURNING *`,
      [nom, description, prix, annee, region, cepage, stock, categorie_id, image_url, req.params.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vin non trouvé' });
    }
    
    res.json({
      message: '✅ Vin mis à jour avec succès',
      vin: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur mise à jour vin:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour du vin',
      details: error.message 
    });
  }
});

// DELETE - Supprimer un vin
router.delete('/:id', async (req, res) => {
  try {
    const result = await db.query(
      'UPDATE vins SET statut = $1 WHERE id = $2 RETURNING *',
      ['inactif', req.params.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vin non trouvé' });
    }
    
    res.json({
      message: '✅ Vin supprimé avec succès',
      vin: result.rows[0]
    });
  } catch (error) {
    console.error('Erreur suppression vin:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la suppression du vin',
      details: error.message 
    });
  }
});

// PUT - Mettre à jour le stock
router.put('/:id/stock', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { quantite, type_mouvement, notes } = req.body;
    
    if (!quantite || !type_mouvement) {
      return res.status(400).json({ error: 'La quantité et le type de mouvement sont obligatoires' });
    }
    
    if (!['entree', 'sortie', 'ajustement'].includes(type_mouvement)) {
      return res.status(400).json({ error: 'Type de mouvement invalide' });
    }

    // Mettre à jour le stock
    if (type_mouvement === 'entree') {
      await client.query(
        'UPDATE vins SET stock = stock + $1 WHERE id = $2',
        [quantite, req.params.id]
      );
    } else if (type_mouvement === 'sortie') {
      await client.query(
        'UPDATE vins SET stock = stock - $1 WHERE id = $2',
        [quantite, req.params.id]
      );
    }
    
    // Enregistrer le mouvement
    await client.query(
      `INSERT INTO mouvements_stock (vin_id, type_mouvement, quantite, notes) 
       VALUES ($1, $2, $3, $4)`,
      [req.params.id, type_mouvement, quantite, notes || '']
    );
    
    await client.query('COMMIT');
    
    res.json({ 
      message: '✅ Stock mis à jour avec succès',
      type_mouvement: type_mouvement,
      quantite: quantite
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur mise à jour stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour du stock',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

module.exports = router;