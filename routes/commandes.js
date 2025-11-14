const express = require('express');
const router = express.Router();
const db = require('../db');



// GET - Obtenir toutes les commandes
router.get('/', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        c.*,
        cl.nom as client_nom,
        cl.email as client_email
      FROM commandes c
      JOIN clients cl ON c.client_id = cl.id
      ORDER BY c.date_commande DESC
    `);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Erreur récupération commandes:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération des commandes',
      details: error.message 
    });
  }
});

// GET - Obtenir une commande spécifique
router.get('/:id', async (req, res) => {
  try {
    const commandeId = req.params.id;
    
    const commandeResult = await db.query(`
      SELECT 
        c.*,
        cl.nom as client_nom,
        cl.email as client_email,
        cl.telephone as client_telephone
      FROM commandes c
      JOIN clients cl ON c.client_id = cl.id
      WHERE c.id = $1
    `, [commandeId]);
    
    if (commandeResult.rows.length === 0) {
      return res.status(404).json({ error: 'Commande non trouvée' });
    }
    
    const detailsResult = await db.query(`
      SELECT 
        dc.*,
        v.nom as vin_nom,
        v.description as vin_description
      FROM details_commande dc
      JOIN vins v ON dc.vin_id = v.id
      WHERE dc.commande_id = $1
    `, [commandeId]);
    
    res.json({
      commande: commandeResult.rows[0],
      details: detailsResult.rows
    });
    
  } catch (error) {
    console.error('Erreur récupération commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la récupération de la commande',
      details: error.message 
    });
  }
  
});



// POST - Créer une nouvelle commande (CORRIGÉ)
router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    // RÉCUPÉRER LE STATUT DU BODY
    const { client_id, details, adresse_livraison, mode_paiement, statut } = req.body;
    
    if (!client_id || !details || !Array.isArray(details) || details.length === 0) {
      return res.status(400).json({ 
        error: 'Client ID et détails de commande sont obligatoires' 
      });
    }
    
    const numeroCommande = 'CMD-' + Date.now();
    
    let totalHT = 0;
    const detailsAvecPrix = await Promise.all(
      details.map(async (detail) => {
        const vinResult = await client.query(
          'SELECT prix, stock FROM vins WHERE id = $1',
          [detail.vin_id]
        );
        
        if (vinResult.rows.length === 0) {
          throw new Error(`Vin avec ID ${detail.vin_id} non trouvé`);
        }
        
        const prixUnitaire = vinResult.rows[0].prix;
        const stockDisponible = vinResult.rows[0].stock;
        
        if (stockDisponible < detail.quantite) {
          throw new Error(`Stock insuffisant pour le vin ID ${detail.vin_id}. Stock disponible: ${stockDisponible}`);
        }
        
        const sousTotal = prixUnitaire * detail.quantite;
        totalHT += sousTotal;
        
        return {
          ...detail,
          prix_unitaire: prixUnitaire,
          sous_total: sousTotal
        };
      })
    );
    
    const tva = totalHT * 0.20;
    const totalTTC = totalHT;
    
    // UTILISER LE STATUT DU BODY OU 'en_attente' PAR DÉFAUT
    const statutCommande = statut || 'en_attente';
    
    const commandeResult = await client.query(
      `INSERT INTO commandes (
        numero_commande, client_id, total_ht, tva, total_ttc, 
        adresse_livraison, mode_paiement, statut
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        numeroCommande, 
        client_id, 
        totalHT, 
        tva, 
        totalTTC, 
        adresse_livraison, 
        mode_paiement, 
        statutCommande  // ← CORRECTION ICI
      ]
    );
    
    const commande = commandeResult.rows[0];
    
    for (const detail of detailsAvecPrix) {
      await client.query(
        `INSERT INTO details_commande (
          commande_id, vin_id, quantite, prix_unitaire, sous_total
        ) VALUES ($1, $2, $3, $4, $5)`,
        [commande.id, detail.vin_id, detail.quantite, detail.prix_unitaire, detail.sous_total]
      );
      
      await client.query(
        'UPDATE vins SET stock = stock - $1 WHERE id = $2',
        [detail.quantite, detail.vin_id]
      );
    }
    
    await client.query('COMMIT');
    
    res.status(201).json({
      message: '✅ Commande créée avec succès',
      commande: commande
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur création commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la création de la commande',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// PUT - Mettre à jour le statut d'une commande
router.put('/:id/statut', async (req, res) => {
  try {
    const { statut, notes } = req.body;
    const commandeId = req.params.id;
    
    await db.query('BEGIN');
    
    await db.query(
      'UPDATE commandes SET statut = $1 WHERE id = $2',
      [statut, commandeId]
    );
    
    await db.query(
      'INSERT INTO statut_commandes (commande_id, statut, notes) VALUES ($1, $2, $3)',
      [commandeId, statut, notes || '']
    );
    
    await db.query('COMMIT');
    
    res.json({ message: '✅ Statut mis à jour avec succès' });
    
  } catch (error) {
    await db.query('ROLLBACK');
    console.error('Erreur mise à jour statut:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la mise à jour du statut',
      details: error.message 
    });
  }

  
});



// GET - Statistiques globales
router.get('/stats/globales', async (req, res) => {
  try {
    const stats = await db.query(`
      SELECT 
        COUNT(*) as total_commandes,
        COALESCE(SUM(total_ttc), 0) as chiffre_affaires,
        COALESCE(AVG(total_ttc), 0) as panier_moyen,
        COUNT(DISTINCT client_id) as clients_actifs
      FROM commandes
      WHERE date_commande >= CURRENT_DATE - INTERVAL '30 days'
    `);
    
    const statuts = await db.query(`
      SELECT statut, COUNT(*) as nombre
      FROM commandes
      GROUP BY statut
    `);
    
    res.json({
      stats: stats.rows[0],
      repartition_statuts: statuts.rows
    });
    
  } catch (error) {
    console.error('Erreur chargement stats:', error);
    res.status(500).json({ 
      error: 'Erreur lors du chargement des statistiques',
      details: error.message 
    });
  }
  
});

// PUT - Modifier une commande complète
router.put('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const commandeId = req.params.id;
    const { client_id, details, adresse_livraison, mode_paiement, statut } = req.body;
    
    // Vérifier si la commande existe
    const commandeExistante = await client.query(
      'SELECT * FROM commandes WHERE id = $1',
      [commandeId]
    );
    
    if (commandeExistante.rows.length === 0) {
      return res.status(404).json({ error: 'Commande non trouvée' });
    }
    
    // Récupérer les anciens détails pour restaurer le stock
    const anciensDetails = await client.query(
      'SELECT * FROM details_commande WHERE commande_id = $1',
      [commandeId]
    );
    
    // Restaurer le stock des anciens vins
    for (const detail of anciensDetails.rows) {
      await client.query(
        'UPDATE vins SET stock = stock + $1 WHERE id = $2',
        [detail.quantite, detail.vin_id]
      );
    }
    
    // Supprimer les anciens détails
    await client.query(
      'DELETE FROM details_commande WHERE commande_id = $1',
      [commandeId]
    );
    
    // Recalculer le total avec les nouveaux détails
    let totalHT = 0;
    const detailsAvecPrix = await Promise.all(
      details.map(async (detail) => {
        const vinResult = await client.query(
          'SELECT prix, stock FROM vins WHERE id = $1',
          [detail.vin_id]
        );
        
        if (vinResult.rows.length === 0) {
          throw new Error(`Vin avec ID ${detail.vin_id} non trouvé`);
        }
        
        const prixUnitaire = vinResult.rows[0].prix;
        const stockDisponible = vinResult.rows[0].stock;
        
        if (stockDisponible < detail.quantite) {
          throw new Error(`Stock insuffisant pour le vin ID ${detail.vin_id}. Stock disponible: ${stockDisponible}`);
        }
        
        const sousTotal = prixUnitaire * detail.quantite;
        totalHT += sousTotal;
        
        return {
          ...detail,
          prix_unitaire: prixUnitaire,
          sous_total: sousTotal
        };
      })
    );
    
    const tva = totalHT * 0.20;
    const totalTTC = totalHT + tva;
    
    // Mettre à jour la commande
    const commandeResult = await client.query(
      `UPDATE commandes SET 
        client_id = $1, 
        total_ht = $2, 
        tva = $3, 
        total_ttc = $4, 
        adresse_livraison = $5, 
        mode_paiement = $6, 
        statut = $7,
        date_maj = CURRENT_TIMESTAMP
      WHERE id = $8 RETURNING *`,
      [
        client_id, 
        totalHT, 
        tva, 
        totalTTC, 
        adresse_livraison, 
        mode_paiement, 
        statut,
        commandeId
      ]
    );
    
    // Ajouter les nouveaux détails
    for (const detail of detailsAvecPrix) {
      await client.query(
        `INSERT INTO details_commande (
          commande_id, vin_id, quantite, prix_unitaire, sous_total
        ) VALUES ($1, $2, $3, $4, $5)`,
        [commandeId, detail.vin_id, detail.quantite, detail.prix_unitaire, detail.sous_total]
      );
      
      // Déduire le nouveau stock
      await client.query(
        'UPDATE vins SET stock = stock - $1 WHERE id = $2',
        [detail.quantite, detail.vin_id]
      );
    }
    
    await client.query('COMMIT');
    
    res.json({
      message: '✅ Commande modifiée avec succès',
      commande: commandeResult.rows[0]
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur modification commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la modification de la commande',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// DELETE - Supprimer une commande
router.delete('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const commandeId = req.params.id;
    
    // Vérifier si la commande existe
    const commandeExistante = await client.query(
      'SELECT * FROM commandes WHERE id = $1',
      [commandeId]
    );
    
    if (commandeExistante.rows.length === 0) {
      return res.status(404).json({ error: 'Commande non trouvée' });
    }
    
    // Récupérer les détails pour restaurer le stock
    const details = await client.query(
      'SELECT * FROM details_commande WHERE commande_id = $1',
      [commandeId]
    );
    
    // Restaurer le stock
    for (const detail of details.rows) {
      await client.query(
        'UPDATE vins SET stock = stock + $1 WHERE id = $2',
        [detail.quantite, detail.vin_id]
      );
    }
    
    // Supprimer l'historique des statuts
    await client.query(
      'DELETE FROM statut_commandes WHERE commande_id = $1',
      [commandeId]
    );
    
    // Supprimer les détails de la commande
    await client.query(
      'DELETE FROM details_commande WHERE commande_id = $1',
      [commandeId]
    );
    
    // Supprimer la commande
    await client.query(
      'DELETE FROM commandes WHERE id = $1',
      [commandeId]
    );
    
    await client.query('COMMIT');
    
    res.json({ message: '✅ Commande supprimée avec succès' });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erreur suppression commande:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la suppression de la commande',
      details: error.message 
    });
  } finally {
    client.release();
  }
});


module.exports = router;