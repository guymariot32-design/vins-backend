const multer = require('multer');
const path = require('path');
const fs = require('fs');

// S'assurer que le dossier uploads existe
const uploadDir = 'uploads/images';
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configuration du stockage disque
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  
  filename: (req, file, cb) => {
    // Générer un nom de fichier unique
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const fileExtension = path.extname(file.originalname);
    const originalName = path.basename(file.originalname, fileExtension);
    
    // Nom de fichier sécurisé
    const safeFileName = originalName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 50);
    
    const finalFileName = `product-${safeFileName}-${uniqueSuffix}${fileExtension}`;
    cb(null, finalFileName);
  }
});

// Stockage mémoire (pour les petits fichiers)
const memoryStorage = multer.memoryStorage();

module.exports = {
  diskStorage: storage,
  memoryStorage: memoryStorage,
  default: storage
};