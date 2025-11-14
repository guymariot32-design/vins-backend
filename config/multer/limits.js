// Limitations des uploads
const limits = {
  // Pour les images
  imageLimits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 1 // Nombre maximum de fichiers
  },
  
  // Pour les galleries (multiple images)
  galleryLimits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 10 // Maximum 10 images
  },
  
  // Pour les documents
  documentLimits: {
    fileSize: 10 * 1024 * 1024, // 10MB
    files: 1
  },
  
  // Pour les avatars
  avatarLimits: {
    fileSize: 2 * 1024 * 1024, // 2MB
    files: 1
  }
};

// Gestionnaire d'erreurs pour les limites
const handleLimitError = (error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'Fichier trop volumineux',
        details: `Taille maximale: ${limits.imageLimits.fileSize / (1024 * 1024)}MB`
      });
    }
    
    if (error.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({
        error: 'Trop de fichiers',
        details: `Maximum ${limits.imageLimits.files} fichier(s) autorisé(s)`
      });
    }
    
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        error: 'Champ de fichier inattendu'
      });
    }
  }
  
  next(error);
};

module.exports = {
  ...limits,
  handleLimitError
};