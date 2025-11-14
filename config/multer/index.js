const multer = require('multer');
const path = require('path');
const storage = require('./storage');
const fileFilters = require('./filters');
const limits = require('./limits');

// Configuration principale de Multer
const upload = multer({
  storage: storage,
  fileFilter: fileFilters.imageFilter,
  limits: limits.imageLimits
});

// Export des configurations spécifiques
module.exports = {
  // Pour upload single
  single: (fieldName) => upload.single(fieldName),
  
  // Pour upload multiple
  array: (fieldName, maxCount) => upload.array(fieldName, maxCount),
  
  // Pour upload de champs multiples
  fields: (fields) => upload.fields(fields),
  
  // Configuration complète pour usage personnalisé
  upload,
  
  // Export des composants individuels
  storage,
  fileFilters,
  limits
};