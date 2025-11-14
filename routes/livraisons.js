const express = require('express');
const router = express.Router();
const db = require('../db');

// GET - Obtenir toutes les livraisons (avec filtres)
router.get('/', async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 50, 
      statut, 
      transporteur,
      date_debut,
      date_fin
    } = req.query;
    
    const offset = (page - 1) * limit;

    let query = `
      SELECT 
        l.*,
        c.numero_commande,
        c.date_commande,
        c.total_ttc,
        c.statut as commande_statut,
        cl.nom as client_nom,
        cl.telephone as client_telephone,
        cl.email as client_email
      FROM livraisons l
      JOIN commandes c ON l.commande_id = c.id
      JOIN clients cl ON c.client_id = cl.id
    `;

    let countQuery = `
      SELECT COUNT(*) 
      FROM livraisons l
      JOIN commandes c ON l.commande_id = c.id
    `;

    const queryParams = [];
    const countParams = [];
    let whereAdded = false;

    // Filtres
    if (statut) {
      query += ` WHERE l.statut = $${queryParams.length + 1}`;
      countQuery += ` WHERE l.statut = $${countParams.length + 1}`;
      queryParams.push(statut);
      countParams.push(statut);
      whereAdded = true;
    }

    if (transporteur) {
      const operator = whereAdded ? 'AND' : 'WHERE';
      query += ` ${operator} l.transporteur = $${queryParams.length + 1}`;
      countQuery += ` ${operator} l.transporteur = $${countParams.length + 1}`;
      queryParams.push(transporteur);
      countParams.push(transporteur);
      whereAdded = true;
    }

    if (date_debut) {
      const operator = whereAdded ? 'AND' : 'WHERE';
      query += ` ${operator} DATE(l.date_expedition) >= $${queryParams.length + 1}`;
      countQuery += ` ${operator} DATE(l.date_expedition) >= $${countParams.length + 1}`;
      queryParams.push(date_debut);
      countParams.push(date_debut);
      whereAdded = true;
    }

    if (date_fin) {
      const operator = whereAdded ? 'AND' : 'WHERE';
      query += ` ${operator} DATE(l.date_expedition) <= $${queryParams.length + 1}`;
      countQuery += ` ${operator} DATE(l.date_expedition) <= $${countParams.length + 1}`;
      queryParams.push(date_fin);
      countParams.push(date_fin);
    }

    query += ` ORDER BY l.date_expedition DESC NULLS LAST, l.id DESC 
               LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`;
    queryParams.push(parseInt(limit), offset);

    const [result, countResult] = await Promise.all([
      db.query(query, queryParams),
      db.query(countQuery, countParams)
    ]);

    // Obtenir la liste des transporteurs disponibles
    const transporteursResult = await db.query(`
      SELECT DISTINCT transporteur 
      FROM livraisons 
      WHERE transporteur IS NOT NULL 
      ORDER BY transporteur
    `);

    res.json({
      livraisons: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(countResult.rows[0].count / limit)
      },
      filtres: {
        statut: statut || null,
        transporteur: transporteur || null,
        date_debut: date_debut || null,
        date_fin: date_fin || null
      },
      transporteurs_disponibles: transporteursResult.rows.map(t => t.transporteur)
    });

  } catch (error) {
    console.error('Erreur récupération livraisons:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des livraisons',
      details: error.message 
    });
  }
});

// GET - Obtenir une livraison spécifique
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        l.*,
        c.numero_commande,
        c.date_commande,
        c.total_ttc,
        c.statut as commande_statut,
        c.adresse_livraison,
        cl.nom as client_nom,
        cl.telephone as client_telephone,
        cl.email as client_email,
        cl.adresse as client_adresse,
        cl.ville as client_ville,
        cl.code_postal as client_code_postal
      FROM livraisons l
      JOIN commandes c ON l.commande_id = c.id
      JOIN clients cl ON c.client_id = cl.id
      WHERE l.id = $1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Livraison non trouvée' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Erreur récupération livraison:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération de la livraison',
      details: error.message 
    });
  }
});

// GET - Obtenir la livraison d'une commande spécifique
router.get('/commande/:commandeId', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        l.*,
        c.numero_commande,
        c.date_commande,
        c.total_ttc,
        cl.nom as client_nom
      FROM livraisons l
      JOIN commandes c ON l.commande_id = c.id
      JOIN clients cl ON c.client_id = cl.id
      WHERE l.commande_id = $1
    `, [req.params.commandeId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ 
        error: 'Aucune livraison trouvée pour cette commande',
        commande_id: req.params.commandeId
      });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Erreur récupération livraison commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération de la livraison de la commande',
      details: error.message 
    });
  }
});

// POST - Créer une nouvelle livraison
router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { 
      commande_id, 
      transporteur, 
      numero_suivi, 
      date_expedition, 
      date_livraison_estimee,
      adresse_livraison,
      notes 
    } = req.body;

    // Validation
    if (!commande_id) {
      return res.status(400).json({ 
        error: 'commande_id est obligatoire' 
      });
    }

    // Vérifier si la commande existe
    const commandeResult = await client.query(
      'SELECT id, statut, adresse_livraison FROM commandes WHERE id = $1',
      [commande_id]
    );

    if (commandeResult.rows.length === 0) {
      return res.status(404).json({ error: 'Commande non trouvée' });
    }

    const commande = commandeResult.rows[0];

    // Vérifier si une livraison existe déjà pour cette commande
    const livraisonExistante = await client.query(
      'SELECT id FROM livraisons WHERE commande_id = $1',
      [commande_id]
    );

    if (livraisonExistante.rows.length > 0) {
      return res.status(400).json({ 
        error: 'Une livraison existe déjà pour cette commande',
        livraison_id: livraisonExistante.rows[0].id
      });
    }

    // Créer la livraison
    const result = await client.query(
      `INSERT INTO livraisons (
        commande_id, transporteur, numero_suivi, date_expedition, 
        date_livraison_estimee, adresse_livraison, notes, statut
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        commande_id,
        transporteur,
        numero_suivi,
        date_expedition || new Date(),
        date_livraison_estimee,
        adresse_livraison || commande.adresse_livraison,
        notes,
        'en_preparation'
      ]
    );

    // Mettre à jour le statut de la commande
    await client.query(
      'UPDATE commandes SET statut = $1 WHERE id = $2',
      ['expediee', commande_id]
    );

    // Ajouter dans l'historique des statuts
    await client.query(
      'INSERT INTO statut_commandes (commande_id, statut, notes) VALUES ($1, $2, $3)',
      [commande_id, 'expediee', `Livraison créée - Transporteur: ${transporteur}`]
    );

    await client.query('COMMIT');

    res.status(201).json({
      message: '✅ Livraison créée avec succès',
      livraison: result.rows[0],
      commande_mise_a_jour: {
        id: commande_id,
        nouveau_statut: 'expediee'
      }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur création livraison:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la création de la livraison',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// PUT - Mettre à jour une livraison
router.put('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { 
      transporteur, 
      numero_suivi, 
      date_expedition, 
      date_livraison_estimee,
      date_livraison_reelle,
      adresse_livraison,
      notes,
      statut
    } = req.body;

    const livraisonId = req.params.id;

    // Récupérer la livraison actuelle
    const currentLivraison = await client.query(
      'SELECT * FROM livraisons WHERE id = $1',
      [livraisonId]
    );

    if (currentLivraison.rows.length === 0) {
      return res.status(404).json({ error: 'Livraison non trouvée' });
    }

    const current = currentLivraison.rows[0];

    // Mettre à jour la livraison
    const result = await client.query(
      `UPDATE livraisons 
       SET transporteur = $1, numero_suivi = $2, date_expedition = $3, 
           date_livraison_estimee = $4, date_livraison_reelle = $5,
           adresse_livraison = $6, notes = $7, statut = $8
       WHERE id = $9 RETURNING *`,
      [
        transporteur !== undefined ? transporteur : current.transporteur,
        numero_suivi !== undefined ? numero_suivi : current.numero_suivi,
        date_expedition !== undefined ? date_expedition : current.date_expedition,
        date_livraison_estimee !== undefined ? date_livraison_estimee : current.date_livraison_estimee,
        date_livraison_reelle !== undefined ? date_livraison_reelle : current.date_livraison_reelle,
        adresse_livraison !== undefined ? adresse_livraison : current.adresse_livraison,
        notes !== undefined ? notes : current.notes,
        statut !== undefined ? statut : current.statut,
        livraisonId
      ]
    );

    // Si le statut de livraison change à "livree", mettre à jour la commande
    if (statut === 'livree' && current.statut !== 'livree') {
      await client.query(
        'UPDATE commandes SET statut = $1, date_livraison_reelle = $2 WHERE id = $3',
        ['livree', date_livraison_reelle || new Date(), current.commande_id]
      );

      // Ajouter dans l'historique des statuts
      await client.query(
        'INSERT INTO statut_commandes (commande_id, statut, notes) VALUES ($1, $2, $3)',
        [current.commande_id, 'livree', 'Livraison effectuée avec succès']
      );
    }

    await client.query('COMMIT');

    res.json({
      message: '✅ Livraison mise à jour avec succès',
      livraison: result.rows[0],
      commande_mise_a_jour: statut === 'livree' ? {
        id: current.commande_id,
        nouveau_statut: 'livree'
      } : null
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur mise à jour livraison:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour de la livraison',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// PUT - Mettre à jour le statut d'une livraison
router.put('/:id/statut', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { statut, notes } = req.body;
    const livraisonId = req.params.id;

    const statutsValides = ['en_preparation', 'expediee', 'en_transit', 'livree', 'retour', 'annulee'];
    
    if (!statutsValides.includes(statut)) {
      return res.status(400).json({ 
        error: 'Statut invalide',
        statuts_valides: statutsValides 
      });
    }

    // Récupérer la livraison actuelle
    const currentLivraison = await client.query(
      'SELECT * FROM livraisons WHERE id = $1',
      [livraisonId]
    );

    if (currentLivraison.rows.length === 0) {
      return res.status(404).json({ error: 'Livraison non trouvée' });
    }

    const current = currentLivraison.rows[0];

    // Mettre à jour le statut
    const result = await client.query(
      'UPDATE livraisons SET statut = $1 WHERE id = $2 RETURNING *',
      [statut, livraisonId]
    );

    // Si le statut change à "livree", mettre à jour la commande
    if (statut === 'livree' && current.statut !== 'livree') {
      await client.query(
        'UPDATE commandes SET statut = $1, date_livraison_reelle = $2 WHERE id = $3',
        ['livree', new Date(), current.commande_id]
      );

      // Ajouter dans l'historique des statuts
      await client.query(
        'INSERT INTO statut_commandes (commande_id, statut, notes) VALUES ($1, $2, $3)',
        [current.commande_id, 'livree', notes || 'Livraison effectuée']
      );
    }

    await client.query('COMMIT');

    res.json({
      message: '✅ Statut de livraison mis à jour avec succès',
      livraison: result.rows[0],
      ancien_statut: current.statut,
      nouveau_statut: statut
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur mise à jour statut livraison:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour du statut de livraison',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// DELETE - Supprimer une livraison
router.delete('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const livraisonId = req.params.id;

    // Récupérer la livraison à supprimer
    const livraisonResult = await client.query(
      'SELECT * FROM livraisons WHERE id = $1',
      [livraisonId]
    );

    if (livraisonResult.rows.length === 0) {
      return res.status(404).json({ error: 'Livraison non trouvée' });
    }

    const livraison = livraisonResult.rows[0];

    // Revenir au statut précédent de la commande
    await client.query(
      'UPDATE commandes SET statut = $1 WHERE id = $2',
      ['confirmee', livraison.commande_id]
    );

    // Ajouter dans l'historique des statuts
    await client.query(
      'INSERT INTO statut_commandes (commande_id, statut, notes) VALUES ($1, $2, $3)',
      [livraison.commande_id, 'confirmee', 'Livraison annulée - Retour au statut précédent']
    );

    // Supprimer la livraison
    await client.query('DELETE FROM livraisons WHERE id = $1', [livraisonId]);

    await client.query('COMMIT');

    res.json({
      message: '✅ Livraison supprimée avec succès',
      livraison_supprimee: livraison,
      commande_mise_a_jour: {
        id: livraison.commande_id,
        nouveau_statut: 'confirmee'
      }
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur suppression livraison:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la suppression de la livraison',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// GET - Statistiques des livraisons
router.get('/stats/globales', async (req, res) => {
  try {
    const { periode = '30' } = req.query;

    const stats = await db.query(`
      SELECT 
        COUNT(*) as total_livraisons,
        COUNT(*) FILTER (WHERE statut = 'livree') as livrees,
        COUNT(*) FILTER (WHERE statut = 'en_transit') as en_transit,
        COUNT(*) FILTER (WHERE statut = 'en_preparation') as en_preparation,
        COUNT(*) FILTER (WHERE statut = 'retour') as retours,
        COUNT(*) FILTER (WHERE statut = 'annulee') as annulees,
        AVG(DATE_PART('day', date_livraison_reelle - date_expedition)) as delai_moyen_jours
      FROM livraisons
      WHERE date_expedition >= CURRENT_DATE - INTERVAL '${periode} days'
    `);

    const transporteurs = await db.query(`
      SELECT 
        transporteur,
        COUNT(*) as nombre_livraisons,
        COUNT(*) FILTER (WHERE statut = 'livree') as livrees
      FROM livraisons
      WHERE transporteur IS NOT NULL
        AND date_expedition >= CURRENT_DATE - INTERVAL '${periode} days'
      GROUP BY transporteur
      ORDER BY nombre_livraisons DESC
    `);

    res.json({
      periode_jours: parseInt(periode),
      stats: stats.rows[0],
      transporteurs: transporteurs.rows
    });

  } catch (error) {
    console.error('Erreur statistiques livraisons:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des statistiques de livraison',
      details: error.message 
    });
  }
});

module.exports = router;