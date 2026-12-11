/**
 * Utilitários para converter links do Google Drive em URLs diretas de imagem
 * que podem ser renderizadas diretamente em tags <img> sem consumir banda
 * do servidor ou estourar cotas do Firebase.
 */

export interface GoogleDriveParseResult {
  isDrive: boolean;
  directUrl: string;
  directImageUrl?: string;
  fileId?: string;
  isFolder: boolean;
  isValid: boolean;
  error?: string;
}

export function parseGoogleDriveUrl(inputUrl: string): GoogleDriveParseResult {
  if (!inputUrl || !inputUrl.trim()) {
    return {
      isDrive: false,
      directUrl: '',
      isFolder: false,
      isValid: false,
      error: 'Por favor, insira um link válido.'
    };
  }

  const url = inputUrl.trim();

  // Pattern 1: https://drive.google.com/file/d/FILE_ID/view...
  const fileDPattern = /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i;
  const matchD = url.match(fileDPattern);
  if (matchD && matchD[1]) {
    const fileId = matchD[1];
    const directUrl = `https://lh3.googleusercontent.com/d/${fileId}`;
    return {
      isDrive: true,
      fileId,
      directUrl,
      directImageUrl: directUrl,
      isFolder: false,
      isValid: true
    };
  }

  // Pattern 2: https://drive.google.com/open?id=FILE_ID or uc?id=FILE_ID
  const idParamPattern = /drive\.google\.com\/(?:open|uc)\?(?:.*&)?id=([a-zA-Z0-9_-]+)/i;
  const matchId = url.match(idParamPattern);
  if (matchId && matchId[1]) {
    const fileId = matchId[1];
    const directUrl = `https://lh3.googleusercontent.com/d/${fileId}`;
    return {
      isDrive: true,
      fileId,
      directUrl,
      directImageUrl: directUrl,
      isFolder: false,
      isValid: true
    };
  }

  // Pattern 3: Google Drive Folder link: https://drive.google.com/drive/folders/FOLDER_ID
  const folderPattern = /drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/i;
  const matchFolder = url.match(folderPattern);
  if (matchFolder && matchFolder[1]) {
    return {
      isDrive: true,
      fileId: matchFolder[1],
      directUrl: url,
      isFolder: true,
      isValid: true
    };
  }

  // Standard Web Image URL (Imgur, Cloudinary, AWS S3, HTTPS image links)
  if (/^https?:\/\/.+/i.test(url)) {
    return {
      isDrive: false,
      directUrl: url,
      directImageUrl: url,
      isFolder: false,
      isValid: true
    };
  }

  return {
    isDrive: false,
    directUrl: '',
    isFolder: false,
    isValid: false,
    error: 'Formato de URL não reconhecido. Use um link do Google Drive ou endereço web válido.'
  };
}
