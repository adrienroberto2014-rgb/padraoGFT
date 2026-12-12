import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  reauthenticateWithPopup,
  linkWithPopup,
  User
} from 'firebase/auth';
import { auth } from '../firebase';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.readonly'];

export interface DriveFolderItem {
  id: string;
  name: string;
  shared?: boolean;
  modifiedTime?: string;
}

export interface DrivePhotoSyncItem {
  id: string;
  driveFileId: string;
  url: string;
  thumbnailUrl?: string;
  title: string;
  subtitle: string;
  isCustom: true;
  isDrive: true;
  isDriveFolderSync: true;
  isShared: boolean;
  mimeType?: string;
}

// In-memory cache ONLY (never persisted to localStorage or sessionStorage)
let cachedDriveAccessToken: string | null = null;
const privateImageBlobCache = new Map<string, string>();
const authListeners = new Set<(hasToken: boolean) => void>();

const notifyTokenListeners = () => {
  const hasToken = Boolean(cachedDriveAccessToken);
  authListeners.forEach((cb) => {
    try {
      cb(hasToken);
    } catch {
      // ignore listener errors
    }
  });
};

// Clear in-memory token automatically on Firebase sign-out
onAuthStateChanged(auth, (user: User | null) => {
  if (!user) {
    cachedDriveAccessToken = null;
    privateImageBlobCache.forEach((blobUrl) => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    });
    privateImageBlobCache.clear();
    notifyTokenListeners();
  }
});

export function subscribeDriveTokenState(callback: (hasToken: boolean) => void): () => void {
  authListeners.add(callback);
  callback(Boolean(cachedDriveAccessToken));
  return () => {
    authListeners.delete(callback);
  };
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  notifyTokenListeners();
}

function buildDriveProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({
    prompt: 'consent',
    include_granted_scopes: 'true'
  });
  return provider;
}

/**
 * Authenticates with Google via existing Firebase Auth instance and obtains
 * an in-memory OAuth access token with `drive.readonly` permission.
 */
export async function connectGoogleDrive(): Promise<{ accessToken: string; email?: string | null }> {
  const provider = buildDriveProvider();
  const currentUser = auth.currentUser;

  let result;
  if (currentUser) {
    const hasGoogleProvider = currentUser.providerData.some((p) => p.providerId === 'google.com');
    if (hasGoogleProvider) {
      try {
        result = await reauthenticateWithPopup(currentUser, provider);
      } catch (err: any) {
        if (err?.code === 'auth/user-mismatch') {
          throw new Error('Selecione a mesma conta Google usada para acessar o sistema.');
        }
        throw err;
      }
    } else {
      try {
        result = await linkWithPopup(currentUser, provider);
      } catch (err: any) {
        if (err?.code === 'auth/credential-already-in-use' || err?.code === 'auth/email-already-in-use') {
          throw new Error(
            'Esta conta Google já está cadastrada como um acesso separado. Entre com o botão "Acessar com Google" na tela de login para conectar o Drive.'
          );
        }
        throw err;
      }
    }
  } else {
    result = await signInWithPopup(auth, provider);
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Não foi possível obter a permissão de leitura do Google Drive.');
  }

  cachedDriveAccessToken = credential.accessToken;
  notifyTokenListeners();

  return {
    accessToken: cachedDriveAccessToken,
    email: result.user?.email
  };
}

async function driveApiFetch<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (response.status === 401 || response.status === 403) {
    if (response.status === 401) {
      clearDriveAccessToken();
    }
    const errBody = await response.json().catch(() => ({}));
    const message = errBody?.error?.message || 'Sessão do Google Drive expirada ou sem permissão.';
    const err: any = new Error(message);
    err.status = response.status;
    throw err;
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Erro na API do Google Drive (${response.status}).`);
  }

  return (await response.json()) as T;
}

/**
 * Lists Google Drive folders accessible by the authenticated user.
 */
export async function listDriveFolders(
  accessToken: string,
  searchQuery?: string
): Promise<DriveFolderItem[]> {
  let q = "mimeType = 'application/vnd.google-apps.folder' and trashed = false";
  if (searchQuery && searchQuery.trim()) {
    const escaped = searchQuery.trim().replace(/'/g, "\\'");
    q += ` and name contains '${escaped}'`;
  }

  const params = new URLSearchParams({
    q,
    pageSize: '30',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,shared,modifiedTime)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true'
  });

  const data = await driveApiFetch<{ files?: DriveFolderItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  return data.files || [];
}

/**
 * Fetches metadata for a specific Drive folder by ID.
 */
export async function getDriveFolderMetadata(
  folderId: string,
  accessToken: string
): Promise<DriveFolderItem> {
  const params = new URLSearchParams({
    fields: 'id,name,shared,modifiedTime',
    supportsAllDrives: 'true'
  });

  return await driveApiFetch<DriveFolderItem>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?${params.toString()}`,
    accessToken
  );
}

/**
 * Lists all image files inside a Google Drive folder and converts them into
 * lightweight screen-saver items backed by Google CDN URLs.
 */
export async function listDriveFolderImages(
  folderId: string,
  accessToken: string,
  folderName?: string
): Promise<DrivePhotoSyncItem[]> {
  const escapedId = folderId.replace(/'/g, "\\'");
  const q = `'${escapedId}' in parents and mimeType contains 'image/' and trashed = false`;

  const params = new URLSearchParams({
    q,
    pageSize: '60',
    orderBy: 'createdTime desc',
    fields: 'files(id,name,mimeType,thumbnailLink,shared,createdTime)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true'
  });

  const data = await driveApiFetch<{
    files?: Array<{
      id: string;
      name: string;
      mimeType?: string;
      thumbnailLink?: string;
      shared?: boolean;
    }>;
  }>(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, accessToken);

  const files = data.files || [];
  return files.map((file) => {
    const cleanTitle = (file.name || 'Foto do Treino')
      .replace(/\.[^/.]+$/, '')
      .substring(0, 48);

    // Primary high-speed Google CDN image endpoint (works on tablet without Drive OAuth if folder/files are shared)
    const cdnUrl = `https://lh3.googleusercontent.com/d/${file.id}`;
    // High-res thumbnail URL fallback if needed
    const highResThumb = file.thumbnailLink
      ? file.thumbnailLink.replace(/=s\d+$/, '=s1600')
      : undefined;

    return {
      id: `drive_folder_${file.id}`,
      driveFileId: file.id,
      url: cdnUrl,
      thumbnailUrl: highResThumb,
      title: cleanTitle,
      subtitle: folderName ? `Drive: ${folderName}` : 'Pasta Google Drive',
      isCustom: true,
      isDrive: true,
      isDriveFolderSync: true,
      isShared: Boolean(file.shared),
      mimeType: file.mimeType
    };
  });
}

/**
 * Fallback loader for private Google Drive images when an in-memory access token exists.
 */
export async function fetchDriveImageBlobUrl(
  fileId: string,
  accessToken: string
): Promise<string | null> {
  if (!fileId || !accessToken) return null;

  const existing = privateImageBlobCache.get(fileId);
  if (existing) return existing;

  try {
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );
    if (!response.ok) return null;
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    privateImageBlobCache.set(fileId, blobUrl);
    return blobUrl;
  } catch {
    return null;
  }
}
