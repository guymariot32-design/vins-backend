const express = require('express');
const router = express.Router();
const db = require('../db');

// GET - Obtenir tous les détails de commande (avec pagination)
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 50, commande_id } = req.query;
    const offset = (page - 1) * limit;

    let query = `
      SELECT 
        dc.*,
        v.nom as vin_nom,
        v.prix as vin_prix_actuel,
        v.region as vin_region,
        v.annee as vin_annee,
        c.numero_commande,
        c.date_commande,
        cl.nom as client_nom
      FROM details_commande dc
      JOIN vins v ON dc.vin_id = v.id
      JOIN commandes c ON dc.commande_id = c.id
      JOIN clients cl ON c.client_id = cl.id
    `;

    let countQuery = `
      SELECT COUNT(*) 
      FROM details_commande dc
      JOIN commandes c ON dc.commande_id = c.id
    `;

    const queryParams = [];
    const countParams = [];

    if (commande_id) {
      query += ` WHERE dc.commande_id = $${queryParams.length + 1}`;
      countQuery += ` WHERE dc.commande_id = $${countParams.length + 1}`;
      queryParams.push(commande_id);
      countParams.push(commande_id);
    }

    query += ` ORDER BY dc.id DESC LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`;
    queryParams.push(parseInt(limit), offset);

    const [result, countResult] = await Promise.all([
      db.query(query, queryParams),
      db.query(countQuery, countParams)
    ]);

    res.json({
      details: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(countResult.rows[0].count / limit)
      }
    });

  } catch (error) {
    console.error('Erreur récupération détails commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des détails de commande',
      details: error.message 
    });
  }
});

// GET - Obtenir un détail de commande spécifique
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        dc.*,
        v.nom as vin_nom,
        v.description as vin_description,
        v.prix as vin_prix_actuel,
        v.region as vin_region,
        v.annee as vin_annee,
        v.cepage as vin_cepage,
        c.numero_commande,
        c.date_commande,
        c.statut as commande_statut,
        cl.nom as client_nom,
        cl.email as client_email
      FROM details_commande dc
      JOIN vins v ON dc.vin_id = v.id
      JOIN commandes c ON dc.commande_id = c.id
      JOIN clients cl ON c.client_id = cl.id
      WHERE dc.id = $1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Détail de commande non trouvé' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Erreur récupération détail commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération du détail de commande',
      details: error.message 
    });
  }
});

// GET - Obtenir les détails d'une commande spécifique
router.get('/commande/:commandeId', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        dc.*,
        v.nom as vin_nom,
        v.description as vin_description,
        v.region as vin_region,
        v.annee as vin_annee,
        v.cepage as vin_cepage,
        v.image_url as vin_image,
        cat.nom as categorie_nom
      FROM details_commande dc
      JOIN vins v ON dc.vin_id = v.id
      LEFT JOIN categories_vin cat ON v.categorie_id = cat.id
      WHERE dc.commande_id = $1
      ORDER BY dc.id
    `, [req.params.commandeId]);

    res.json({
      details: result.rows,
      total: result.rows.length,
      total_articles: result.rows.reduce((sum, item) => sum + item.quantite, 0),
      total_montant: result.rows.reduce((sum, item) => sum + item.sous_total, 0)
    });

  } catch (error) {
    console.error('Erreur récupération détails commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des détails de la commande',
      details: error.message 
    });
  }
});

// POST - Ajouter un produit à une commande existante
router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { commande_id, vin_id, quantite } = req.body;

    // Validation
    if (!commande_id || !vin_id || !quantite) {
      return res.status(400).json({ 
        error: 'commande_id, vin_id et quantite sont obligatoires' 
      });
    }

    // Vérifier si la commande existe et son statut
    const commandeResult = await client.query(
      'SELECT statut FROM commandes WHERE id = $1',
      [commande_id]
    );

    if (commandeResult.rows.length === 0) {
      return res.status(404).json({ error: 'Commande non trouvée' });
    }

    const commandeStatut = commandeResult.rows[0].statut;
    if (commandeStatut === 'livree' || commandeStatut === 'annulee') {
      return res.status(400).json({ 
        error: 'Impossible de modifier une commande déjà livrée ou annulée' 
      });
    }

    // Vérifier le stock
    const vinResult = await client.query(
      'SELECT prix, stock, nom FROM vins WHERE id = $1',
      [vin_id]
    );

    if (vinResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vin non trouvé' });
    }

    const vin = vinResult.rows[0];
    if (vin.stock < quantite) {
      return res.status(400).json({ 
        error: `Stock insuffisant pour "${vin.nom}". Stock disponible: ${vin.stock}` 
      });
    }

    const prixUnitaire = vin.prix;
    const sousTotal = prixUnitaire * quantite;

    // Vérifier si le vin est déjà dans la commande
    const existingDetail = await client.query(
      'SELECT id, quantite FROM details_commande WHERE commande_id = $1 AND vin_id = $2',
      [commande_id, vin_id]
    );

    let result;
    if (existingDetail.rows.length > 0) {
      // Mettre à jour la quantité existante
      const newQuantite = existingDetail.rows[0].quantite + quantite;
      const newSousTotal = prixUnitaire * newQuantite;

      result = await client.query(
        'UPDATE details_commande SET quantite = $1, sous_total = $2 WHERE id = $3 RETURNING *',
        [newQuantite, newSousTotal, existingDetail.rows[0].id]
      );
    } else {
      // Créer un nouveau détail
      result = await client.query(
        `INSERT INTO details_commande (commande_id, vin_id, quantite, prix_unitaire, sous_total) 
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [commande_id, vin_id, quantite, prixUnitaire, sousTotal]
      );
    }

    // Mettre à jour le stock
    await client.query(
      'UPDATE vins SET stock = stock - $1 WHERE id = $2',
      [quantite, vin_id]
    );

    // Mettre à jour le total de la commande
    await client.query(`
      UPDATE commandes 
      SET total_ht = (
        SELECT SUM(sous_total) FROM details_commande WHERE commande_id = $1
      ),
      tva = (
        SELECT SUM(sous_total) * 0.20 FROM details_commande WHERE commande_id = $1
      ),
      total_ttc = (
        SELECT SUM(sous_total) * 1.20 FROM details_commande WHERE commande_id = $1
      )
      WHERE id = $1
    `, [commande_id]);

    // Enregistrer le mouvement de stock
    await client.query(
      `INSERT INTO mouvements_stock (vin_id, type_mouvement, quantite, reference, notes) 
       VALUES ($1, $2, $3, $4, $5)`,
      [
        vin_id, 
        'sortie', 
        quantite, 
        `CMD-${commande_id}`,
        `Ajout commande - ${quantite} x ${vin.nom}`
      ]
    );

    await client.query('COMMIT');

    res.status(201).json({
      message: existingDetail.rows.length > 0 ? 
        '✅ Quantité mise à jour dans la commande' : 
        '✅ Produit ajouté à la commande',
      detail: result.rows[0]
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur ajout détail commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de l\'ajout du produit à la commande',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// PUT - Modifier un détail de commande
router.put('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { quantite } = req.body;
    const detailId = req.params.id;

    if (!quantite || quantite < 1) {
      return res.status(400).json({ error: 'La quantité doit être supérieure à 0' });
    }

    // Récupérer le détail actuel
    const currentDetail = await client.query(`
      SELECT dc.*, v.stock as vin_stock, v.nom as vin_nom, v.prix as vin_prix, c.statut as commande_statut
      FROM details_commande dc
      JOIN vins v ON dc.vin_id = v.id
      JOIN commandes c ON dc.commande_id = c.id
      WHERE dc.id = $1
    `, [detailId]);

    if (currentDetail.rows.length === 0) {
      return res.status(404).json({ error: 'Détail de commande non trouvé' });
    }

    const current = currentDetail.rows[0];

    // Vérifier le statut de la commande
    if (current.commande_statut === 'livree' || current.commande_statut === 'annulee') {
      return res.status(400).json({ 
        error: 'Impossible de modifier une commande déjà livrée ou annulée' 
      });
    }

    const differenceQuantite = quantite - current.quantite;

    // Vérifier le stock si augmentation de quantité
    if (differenceQuantite > 0 && current.vin_stock < differenceQuantite) {
      return res.status(400).json({ 
        error: `Stock insuffisant pour "${current.vin_nom}". Stock disponible: ${current.vin_stock}` 
      });
    }

    const nouveauSousTotal = current.vin_prix * quantite;

    // Mettre à jour le détail
    const result = await client.query(
      'UPDATE details_commande SET quantite = $1, sous_total = $2 WHERE id = $3 RETURNING *',
      [quantite, nouveauSousTotal, detailId]
    );

    // Ajuster le stock
    if (differenceQuantite !== 0) {
      await client.query(
        'UPDATE vins SET stock = stock - $1 WHERE id = $2',
        [differenceQuantite, current.vin_id]
      );

      // Enregistrer le mouvement de stock
      await client.query(
        `INSERT INTO mouvements_stock (vin_id, type_mouvement, quantite, reference, notes) 
         VALUES ($1, $2, $3, $4, $5)`,
        [
          current.vin_id, 
          differenceQuantite > 0 ? 'sortie' : 'entree', 
          Math.abs(differenceQuantite), 
          `CMD-${current.commande_id}`,
          `Modification commande - ${differenceQuantite > 0 ? '+' : ''}${differenceQuantite} x ${current.vin_nom}`
        ]
      );
    }

    // Mettre à jour le total de la commande
    await client.query(`
      UPDATE commandes 
      SET total_ht = (
        SELECT SUM(sous_total) FROM details_commande WHERE commande_id = $1
      ),
      tva = (
        SELECT SUM(sous_total) * 0.20 FROM details_commande WHERE commande_id = $1
      ),
      total_ttc = (
        SELECT SUM(sous_total) * 1.20 FROM details_commande WHERE commande_id = $1
      )
      WHERE id = $1
    `, [current.commande_id]);

    await client.query('COMMIT');

    res.json({
      message: '✅ Détail de commande mis à jour avec succès',
      detail: result.rows[0],
      difference_stock: differenceQuantite
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur mise à jour détail commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour du détail de commande',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// DELETE - Supprimer un détail de commande
router.delete('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const detailId = req.params.id;

    // Récupérer le détail à supprimer
    const detailResult = await client.query(`
      SELECT dc.*, v.nom as vin_nom, c.statut as commande_statut
      FROM details_commande dc
      JOIN vins v ON dc.vin_id = v.id
      JOIN commandes c ON dc.commande_id = c.id
      WHERE dc.id = $1
    `, [detailId]);

    if (detailResult.rows.length === 0) {
      return res.status(404).json({ error: 'Détail de commande non trouvé' });
    }

    const detail = detailResult.rows[0];

    // Vérifier le statut de la commande
    if (detail.commande_statut === 'livree' || detail.commande_statut === 'annulee') {
      return res.status(400).json({ 
        error: 'Impossible de modifier une commande déjà livrée ou annulée' 
      });
    }

    // Restaurer le stock
    await client.query(
      'UPDATE vins SET stock = stock + $1 WHERE id = $2',
      [detail.quantite, detail.vin_id]
    );

    // Enregistrer le mouvement de stock
    await client.query(
      `INSERT INTO mouvements_stock (vin_id, type_mouvement, quantite, reference, notes) 
       VALUES ($1, $2, $3, $4, $5)`,
      [
        detail.vin_id, 
        'entree', 
        detail.quantite, 
        `CMD-${detail.commande_id}`,
        `Suppression commande - ${detail.quantite} x ${detail.vin_nom}`
      ]
    );

    // Supprimer le détail
    await client.query('DELETE FROM details_commande WHERE id = $1', [detailId]);

    // Mettre à jour le total de la commande
    await client.query(`
      UPDATE commandes 
      SET total_ht = (
        SELECT COALESCE(SUM(sous_total), 0) FROM details_commande WHERE commande_id = $1
      ),
      tva = (
        SELECT COALESCE(SUM(sous_total) * 0.20, 0) FROM details_commande WHERE commande_id = $1
      ),
      total_ttc = (
        SELECT COALESCE(SUM(sous_total) * 1.20, 0) FROM details_commande WHERE commande_id = $1
      )
      WHERE id = $1
    `, [detail.commande_id]);

    await client.query('COMMIT');

    res.json({
      message: '✅ Produit supprimé de la commande avec succès',
      detail_supprime: detail,
      stock_restaure: detail.quantite
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur suppression détail commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la suppression du produit de la commande',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// GET - Statistiques des produits les plus vendus
router.get('/stats/produits-populaires', async (req, res) => {
  try {
    const { limit = 10, periode = '30' } = req.query;

    const result = await db.query(`
      SELECT 
        v.id,
        v.nom,
        v.region,
        v.annee,
        cat.nom as categorie,
        SUM(dc.quantite) as total_vendu,
        SUM(dc.sous_total) as chiffre_affaires,
        COUNT(DISTINCT dc.commande_id) as nombre_commandes
      FROM details_commande dc
      JOIN vins v ON dc.vin_id = v.id
      JOIN commandes c ON dc.commande_id = c.id
      LEFT JOIN categories_vin cat ON v.categorie_id = cat.id
      WHERE c.date_commande >= CURRENT_DATE - INTERVAL '${periode} days'
        AND c.statut NOT IN ('annulee')
      GROUP BY v.id, v.nom, v.region, v.annee, cat.nom
      ORDER BY total_vendu DESC
      LIMIT $1
    `, [parseInt(limit)]);

    res.json({
      periode_jours: parseInt(periode),
      produits_populaires: result.rows
    });

  } catch (error) {
    console.error('Erreur statistiques produits:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des statistiques produits',
      details: error.message 
    });
  }
});



module.exports = router;