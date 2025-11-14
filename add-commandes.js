const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

async function addCommandes() {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');

    console.log('🍷 Ajout de commandes de test...');

    // 1. Vérifier s'il y a des clients et vins
    const clients = await client.query('SELECT id FROM clients LIMIT 1');
    const vins = await client.query('SELECT id, prix FROM vins LIMIT 2');

    if (clients.rows.length === 0) {
      console.log('❌ Aucun client trouvé. Création d\'un client...');
      await client.query(`
        INSERT INTO clients (nom, email, telephone, adresse, ville, code_postal) 
        VALUES ('Client Test', 'test@email.com', '0123456789', '123 Rue Test', 'Paris', '75001')
      `);
    }

    if (vins.rows.length === 0) {
      console.log('❌ Aucun vin trouvé. Création de vins...');
      await client.query(`
        INSERT INTO categories_vin (nom) VALUES ('Rouge'), ('Blanc');
        
        INSERT INTO vins (nom, prix, stock, categorie_id) VALUES 
        ('Vin Rouge Test', 25.00, 50, 1),
        ('Vin Blanc Test', 18.00, 30, 2);
      `);
    }

    // Récupérer les IDs
    const clientResult = await client.query('SELECT id FROM clients LIMIT 1');
    const vinsResult = await client.query('SELECT id, prix FROM vins LIMIT 2');

    const clientId = clientResult.rows[0].id;
    const vin1 = vinsResult.rows[0];
    const vin2 = vinsResult.rows[1];

    // 2. Créer des commandes
    console.log('📦 Création des commandes...');

    // Commande 1
    const totalHT1 = (vin1.prix * 2) + (vin2.prix * 1);
    const tva1 = totalHT1 * 0.20;
    const totalTTC1 = totalHT1 + tva1;

    const commande1 = await client.query(`
      INSERT INTO commandes (numero_commande, client_id, total_ht, tva, total_ttc, adresse_livraison, mode_paiement, statut) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id
    `, ['CMD-' + Date.now(), clientId, totalHT1, tva1, totalTTC1, '123 Rue du Vin, Paris', 'carte', 'confirmee']);

    await client.query(`
      INSERT INTO details_commande (commande_id, vin_id, quantite, prix_unitaire, sous_total) 
      VALUES ($1, $2, $3, $4, $5)
    `, [commande1.rows[0].id, vin1.id, 2, vin1.prix, vin1.prix * 2]);

    await client.query(`
      INSERT INTO details_commande (commande_id, vin_id, quantite, prix_unitaire, sous_total) 
      VALUES ($1, $2, $3, $4, $5)
    `, [commande1.rows[0].id, vin2.id, 1, vin2.prix, vin2.prix]);

    // Commande 2
    const totalHT2 = vin1.prix * 3;
    const tva2 = totalHT2 * 0.20;
    const totalTTC2 = totalHT2 + tva2;

    const commande2 = await client.query(`
      INSERT INTO commandes (numero_commande, client_id, total_ht, tva, total_ttc, adresse_livraison, mode_paiement, statut) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id
    `, ['CMD-' + (Date.now() + 1), clientId, totalHT2, tva2, totalTTC2, '456 Avenue des Vignes, Bordeaux', 'virement', 'livree']);

    await client.query(`
      INSERT INTO details_commande (commande_id, vin_id, quantite, prix_unitaire, sous_total) 
      VALUES ($1, $2, $3, $4, $5)
    `, [commande2.rows[0].id, vin1.id, 3, vin1.prix, vin1.prix * 3]);

    // Ajouter l'historique des statuts
    await client.query(`
      INSERT INTO statut_commandes (commande_id, statut, notes) 
      VALUES 
      ($1, 'en_attente', 'Commande créée'),
      ($1, 'confirmee', 'Paiement confirmé'),
      ($2, 'en_attente', 'Commande créée'),
      ($2, 'confirmee', 'Paiement reçu'),
      ($2, 'expediee', 'Colis expédié'),
      ($2, 'livree', 'Livraison effectuée')
    `, [commande1.rows[0].id, commande2.rows[0].id]);

    await client.query('COMMIT');
    
    console.log('✅ Commandes créées avec succès!');
    console.log(`📊 2 commandes ajoutées à la base de données`);
    console.log(`👤 Client: ${clientId}`);
    console.log(`🍷 Vins utilisés: ${vin1.id}, ${vin2.id}`);

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erreur:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

addCommandes();