const path = require('path');

// Types MIME autorisés
const allowedMimeTypes = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg'
};

// Filtre pour les images
const imageFilter = (req, file, cb) => {
  // Vérifier le type MIME
  if (allowedMimeTypes[file.mimetype]) {
    cb(null, true);
  } else {
    cb(new Error(
      `Type de fichier non supporté. Types autorisés: ${Object.keys(allowedMimeTypes).join(', ')}`
    ), false);
  }
};

// Filtre pour les documents
const documentFilter = (req, file, cb) => {
  const allowedDocs = {
    'application/pdf': 'pdf',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx'
  };
  
  if (allowedDocs[file.mimetype]) {
    cb(null, true);
  } else {
    cb(new Error('Seuls les documents PDF, DOC et DOCX sont autorisés'), false);
  }
};

// Validation par extension de fichier
const checkFileType = (file, cb) => {
  const filetypes = /jpeg|jpg|png|gif|webp/;
  const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = filetypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb(new Error('Seules les images sont autorisées'));
  }
};

module.exports = {
  imageFilter,
  documentFilter,
  checkFileType,
  allowedMimeTypes
};