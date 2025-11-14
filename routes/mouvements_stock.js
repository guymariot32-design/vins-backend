const express = require('express');
const router = express.Router();
const db = require('../db');

// GET - Obtenir tous les mouvements de stock (avec filtres avancés)
router.get('/', async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 50, 
      vin_id, 
      type_mouvement, 
      date_debut, 
      date_fin,
      reference
    } = req.query;
    
    const offset = (page - 1) * limit;

    let query = `
      SELECT 
        ms.*,
        v.nom as vin_nom,
        v.prix as vin_prix_actuel,
        v.region as vin_region,
        v.annee as vin_annee,
        cat.nom as categorie_nom,
        COALESCE(v.stock, 0) as stock_actuel
      FROM mouvements_stock ms
      JOIN vins v ON ms.vin_id = v.id
      LEFT JOIN categories_vin cat ON v.categorie_id = cat.id
    `;

    let countQuery = `
      SELECT COUNT(*) 
      FROM mouvements_stock ms
      JOIN vins v ON ms.vin_id = v.id
    `;

    const queryParams = [];
    const countParams = [];
    let whereAdded = false;

    // Filtres
    if (vin_id) {
      query += ` WHERE ms.vin_id = $${queryParams.length + 1}`;
      countQuery += ` WHERE ms.vin_id = $${countParams.length + 1}`;
      queryParams.push(vin_id);
      countParams.push(vin_id);
      whereAdded = true;
    }

    if (type_mouvement) {
      const operator = whereAdded ? 'AND' : 'WHERE';
      query += ` ${operator} ms.type_mouvement = $${queryParams.length + 1}`;
      countQuery += ` ${operator} ms.type_mouvement = $${countParams.length + 1}`;
      queryParams.push(type_mouvement);
      countParams.push(type_mouvement);
      whereAdded = true;
    }

    if (date_debut) {
      const operator = whereAdded ? 'AND' : 'WHERE';
      query += ` ${operator} DATE(ms.date_mouvement) >= $${queryParams.length + 1}`;
      countQuery += ` ${operator} DATE(ms.date_mouvement) >= $${countParams.length + 1}`;
      queryParams.push(date_debut);
      countParams.push(date_debut);
      whereAdded = true;
    }

    if (date_fin) {
      const operator = whereAdded ? 'AND' : 'WHERE';
      query += ` ${operator} DATE(ms.date_mouvement) <= $${queryParams.length + 1}`;
      countQuery += ` ${operator} DATE(ms.date_mouvement) <= $${countParams.length + 1}`;
      queryParams.push(date_fin);
      countParams.push(date_fin);
      whereAdded = true;
    }

    if (reference) {
      const operator = whereAdded ? 'AND' : 'WHERE';
      query += ` ${operator} ms.reference ILIKE $${queryParams.length + 1}`;
      countQuery += ` ${operator} ms.reference ILIKE $${countParams.length + 1}`;
      queryParams.push(`%${reference}%`);
      countParams.push(`%${reference}%`);
    }

    query += ` ORDER BY ms.date_mouvement DESC, ms.id DESC 
               LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`;
    queryParams.push(parseInt(limit), offset);

    const [result, countResult] = await Promise.all([
      db.query(query, queryParams),
      db.query(countQuery, countParams)
    ]);

    res.json({
      mouvements: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(countResult.rows[0].count / limit)
      },
      filtres: {
        vin_id: vin_id || null,
        type_mouvement: type_mouvement || null,
        date_debut: date_debut || null,
        date_fin: date_fin || null,
        reference: reference || null
      }
    });

  } catch (error) {
    console.error('Erreur récupération mouvements stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des mouvements de stock',
      details: error.message 
    });
  }
});

// GET - Obtenir un mouvement de stock spécifique
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        ms.*,
        v.nom as vin_nom,
        v.prix as vin_prix_actuel,
        v.region as vin_region,
        v.annee as vin_annee,
        v.cepage as vin_cepage,
        cat.nom as categorie_nom,
        COALESCE(v.stock, 0) as stock_actuel
      FROM mouvements_stock ms
      JOIN vins v ON ms.vin_id = v.id
      LEFT JOIN categories_vin cat ON v.categorie_id = cat.id
      WHERE ms.id = $1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Mouvement de stock non trouvé' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Erreur récupération mouvement stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération du mouvement de stock',
      details: error.message 
    });
  }
});

// GET - Obtenir les mouvements de stock d'un vin spécifique
router.get('/vin/:vinId', async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;

    const [result, countResult, vinInfo] = await Promise.all([
      db.query(`
        SELECT 
          ms.*,
          v.nom as vin_nom,
          v.stock as stock_actuel
        FROM mouvements_stock ms
        JOIN vins v ON ms.vin_id = v.id
        WHERE ms.vin_id = $1
        ORDER BY ms.date_mouvement DESC, ms.id DESC
        LIMIT $2 OFFSET $3
      `, [req.params.vinId, parseInt(limit), offset]),
      
      db.query('SELECT COUNT(*) FROM mouvements_stock WHERE vin_id = $1', [req.params.vinId]),
      
      db.query('SELECT nom, stock FROM vins WHERE id = $1', [req.params.vinId])
    ]);

    if (vinInfo.rows.length === 0) {
      return res.status(404).json({ error: 'Vin non trouvé' });
    }

    // Calculer les totaux
    const totals = await db.query(`
      SELECT 
        COALESCE(SUM(quantite) FILTER (WHERE type_mouvement = 'entree'), 0) as total_entrees,
        COALESCE(SUM(quantite) FILTER (WHERE type_mouvement = 'sortie'), 0) as total_sorties,
        COALESCE(SUM(quantite) FILTER (WHERE type_mouvement = 'ajustement'), 0) as total_ajustements
      FROM mouvements_stock 
      WHERE vin_id = $1
    `, [req.params.vinId]);

    res.json({
      vin: vinInfo.rows[0],
      mouvements: result.rows,
      totals: totals.rows[0],
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(countResult.rows[0].count / limit)
      }
    });

  } catch (error) {
    console.error('Erreur récupération mouvements vin:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des mouvements du vin',
      details: error.message 
    });
  }
});

// POST - Créer un nouveau mouvement de stock
router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { 
      vin_id, 
      type_mouvement, 
      quantite, 
      reference, 
      notes 
    } = req.body;

    // Validation
    if (!vin_id || !type_mouvement || !quantite) {
      return res.status(400).json({ 
        error: 'vin_id, type_mouvement et quantite sont obligatoires' 
      });
    }

    const typesValides = ['entree', 'sortie', 'ajustement'];
    if (!typesValides.includes(type_mouvement)) {
      return res.status(400).json({ 
        error: 'Type de mouvement invalide',
        types_valides: typesValides 
      });
    }

    if (quantite <= 0) {
      return res.status(400).json({ 
        error: 'La quantité doit être supérieure à 0' 
      });
    }

    // Vérifier si le vin existe
    const vinResult = await client.query(
      'SELECT id, nom, stock FROM vins WHERE id = $1',
      [vin_id]
    );

    if (vinResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vin non trouvé' });
    }

    const vin = vinResult.rows[0];

    // Vérifier le stock pour les sorties
    if (type_mouvement === 'sortie' && vin.stock < quantite) {
      return res.status(400).json({ 
        error: `Stock insuffisant pour "${vin.nom}". Stock disponible: ${vin.stock}` 
      });
    }

    // Calculer le nouveau stock
    let nouveauStock = vin.stock;
    if (type_mouvement === 'entree') {
      nouveauStock += quantite;
    } else if (type_mouvement === 'sortie') {
      nouveauStock -= quantite;
    } else if (type_mouvement === 'ajustement') {
      nouveauStock = quantite; // L'ajustement définit directement le stock
    }

    // Mettre à jour le stock du vin
    await client.query(
      'UPDATE vins SET stock = $1 WHERE id = $2',
      [nouveauStock, vin_id]
    );

    // Créer le mouvement de stock
    const result = await client.query(
      `INSERT INTO mouvements_stock (
        vin_id, type_mouvement, quantite, reference, notes
      ) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [vin_id, type_mouvement, quantite, reference, notes]
    );

    await client.query('COMMIT');

    res.status(201).json({
      message: '✅ Mouvement de stock créé avec succès',
      mouvement: result.rows[0],
      stock: {
        ancien: vin.stock,
        nouveau: nouveauStock,
        variation: type_mouvement === 'ajustement' ? 
          nouveauStock - vin.stock : 
          (type_mouvement === 'entree' ? quantite : -quantite)
      }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur création mouvement stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la création du mouvement de stock',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// POST - Ajustement de stock (méthode simplifiée)
router.post('/ajustement', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { vin_id, nouveau_stock, notes } = req.body;

    // Validation
    if (!vin_id || nouveau_stock === undefined) {
      return res.status(400).json({ 
        error: 'vin_id et nouveau_stock sont obligatoires' 
      });
    }

    if (nouveau_stock < 0) {
      return res.status(400).json({ 
        error: 'Le stock ne peut pas être négatif' 
      });
    }

    // Vérifier si le vin existe
    const vinResult = await client.query(
      'SELECT id, nom, stock FROM vins WHERE id = $1',
      [vin_id]
    );

    if (vinResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vin non trouvé' });
    }

    const vin = vinResult.rows[0];
    const difference = nouveau_stock - vin.stock;

    // Mettre à jour le stock
    await client.query(
      'UPDATE vins SET stock = $1 WHERE id = $2',
      [nouveau_stock, vin_id]
    );

    // Créer le mouvement d'ajustement
    const result = await client.query(
      `INSERT INTO mouvements_stock (
        vin_id, type_mouvement, quantite, reference, notes
      ) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [
        vin_id, 
        'ajustement', 
        Math.abs(difference), 
        'AJUSTEMENT',
        notes || `Ajustement: ${vin.stock} → ${nouveau_stock} (${difference > 0 ? '+' : ''}${difference})`
      ]
    );

    await client.query('COMMIT');

    res.status(201).json({
      message: '✅ Stock ajusté avec succès',
      mouvement: result.rows[0],
      ajustement: {
        ancien_stock: vin.stock,
        nouveau_stock: nouveau_stock,
        difference: difference
      }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur ajustement stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de l\'ajustement du stock',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// PUT - Mettre à jour un mouvement de stock
router.put('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { notes } = req.body;
    const mouvementId = req.params.id;

    // Récupérer le mouvement actuel
    const currentMouvement = await client.query(
      'SELECT * FROM mouvements_stock WHERE id = $1',
      [mouvementId]
    );

    if (currentMouvement.rows.length === 0) {
      return res.status(404).json({ error: 'Mouvement de stock non trouvé' });
    }

    // Seules les notes peuvent être modifiées (pour l'audit trail)
    const result = await client.query(
      'UPDATE mouvements_stock SET notes = $1 WHERE id = $2 RETURNING *',
      [notes, mouvementId]
    );

    await client.query('COMMIT');

    res.json({
      message: '✅ Mouvement de stock mis à jour avec succès',
      mouvement: result.rows[0],
      champ_modifie: 'notes'
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur mise à jour mouvement stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour du mouvement de stock',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// DELETE - Supprimer un mouvement de stock (avec ajustement du stock)
router.delete('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const mouvementId = req.params.id;

    // Récupérer le mouvement à supprimer
    const mouvementResult = await client.query(
      'SELECT * FROM mouvements_stock WHERE id = $1',
      [mouvementId]
    );

    if (mouvementResult.rows.length === 0) {
      return res.status(404).json({ error: 'Mouvement de stock non trouvé' });
    }

    const mouvement = mouvementResult.rows[0];

    // Récupérer le stock actuel du vin
    const vinResult = await client.query(
      'SELECT stock FROM vins WHERE id = $1',
      [mouvement.vin_id]
    );

    if (vinResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vin non trouvé' });
    }

    const stockActuel = vinResult.rows[0].stock;

    // Calculer le stock corrigé
    let nouveauStock = stockActuel;
    if (mouvement.type_mouvement === 'entree') {
      nouveauStock -= mouvement.quantite;
    } else if (mouvement.type_mouvement === 'sortie') {
      nouveauStock += mouvement.quantite;
    }
    // Pour les ajustements, on ne peut pas facilement revenir en arrière
    // On laisse donc le stock actuel

    if (mouvement.type_mouvement !== 'ajustement') {
      // Mettre à jour le stock
      await client.query(
        'UPDATE vins SET stock = $1 WHERE id = $2',
        [nouveauStock, mouvement.vin_id]
      );
    }

    // Supprimer le mouvement
    await client.query('DELETE FROM mouvements_stock WHERE id = $1', [mouvementId]);

    await client.query('COMMIT');

    res.json({
      message: '✅ Mouvement de stock supprimé avec succès',
      mouvement_supprime: mouvement,
      stock_corrige: mouvement.type_mouvement !== 'ajustement' ? {
        ancien: stockActuel,
        nouveau: nouveauStock
      } : null,
      avertissement: mouvement.type_mouvement === 'ajustement' ? 
        'Le stock n\'a pas été modifié car il s\'agissait d\'un ajustement' : null
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur suppression mouvement stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la suppression du mouvement de stock',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// GET - Statistiques des mouvements de stock
router.get('/stats/globales', async (req, res) => {
  try {
    const { periode = '30', vin_id } = req.query;

    let query = `
      SELECT 
        COUNT(*) as total_mouvements,
        COUNT(*) FILTER (WHERE type_mouvement = 'entree') as entrees,
        COUNT(*) FILTER (WHERE type_mouvement = 'sortie') as sorties,
        COUNT(*) FILTER (WHERE type_mouvement = 'ajustement') as ajustements,
        COALESCE(SUM(quantite) FILTER (WHERE type_mouvement = 'entree'), 0) as quantite_entree,
        COALESCE(SUM(quantite) FILTER (WHERE type_mouvement = 'sortie'), 0) as quantite_sortie,
        COALESCE(SUM(quantite) FILTER (WHERE type_mouvement = 'ajustement'), 0) as quantite_ajustement
      FROM mouvements_stock
      WHERE date_mouvement >= CURRENT_DATE - INTERVAL '${periode} days'
    `;

    const params = [];
    if (vin_id) {
      query += ` AND vin_id = $1`;
      params.push(vin_id);
    }

    const stats = await db.query(query, params);

    // Top 10 des vins avec le plus de mouvements
    const topVins = await db.query(`
      SELECT 
        v.id,
        v.nom,
        v.region,
        COUNT(ms.id) as nombre_mouvements,
        COALESCE(SUM(ms.quantite) FILTER (WHERE ms.type_mouvement = 'entree'), 0) as total_entrees,
        COALESCE(SUM(ms.quantite) FILTER (WHERE ms.type_mouvement = 'sortie'), 0) as total_sorties
      FROM vins v
      LEFT JOIN mouvements_stock ms ON v.id = ms.vin_id
        AND ms.date_mouvement >= CURRENT_DATE - INTERVAL '${periode} days'
      GROUP BY v.id, v.nom, v.region
      ORDER BY nombre_mouvements DESC, total_sorties DESC
      LIMIT 10
    `);

    res.json({
      periode_jours: parseInt(periode),
      stats: stats.rows[0],
      top_vins: topVins.rows,
      filtre_vin: vin_id || 'tous'
    });

  } catch (error) {
    console.error('Erreur statistiques mouvements:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des statistiques des mouvements',
      details: error.message 
    });
  }
});

// GET - Alertes stock bas
router.get('/alertes/stock-bas', async (req, res) => {
  try {
    const { seuil = 10 } = req.query;

    const vinsStockBas = await db.query(`
      SELECT 
        v.id,
        v.nom,
        v.region,
        v.annee,
        v.stock,
        v.prix,
        cat.nom as categorie,
        COUNT(ms.id) FILTER (WHERE ms.type_mouvement = 'sortie' AND ms.date_mouvement >= CURRENT_DATE - INTERVAL '7 days') as sorties_7_jours
      FROM vins v
      LEFT JOIN categories_vin cat ON v.categorie_id = cat.id
      LEFT JOIN mouvements_stock ms ON v.id = ms.vin_id
      WHERE v.stock <= $1
        AND v.statut = 'actif'
      GROUP BY v.id, v.nom, v.region, v.annee, v.stock, v.prix, cat.nom
      ORDER BY v.stock ASC, sorties_7_jours DESC
    `, [parseInt(seuil)]);

    res.json({
      seuil: parseInt(seuil),
      alertes: vinsStockBas.rows,
      total_alertes: vinsStockBas.rows.length
    });

  } catch (error) {
    console.error('Erreur alertes stock:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des alertes stock',
      details: error.message 
    });
  }
});

module.exports = router;