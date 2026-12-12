import { useState, useEffect, useCallback } from 'react';
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  where,
  limit,
  getDocs,
  writeBatch,
  doc,
  serverTimestamp
} from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';

const INLINE_LIMIT_BYTES = 600 * 1024; // Safe margin well under Firestore's 1 MiB document limit
const CHUNK_CHAR_SIZE = 500 * 1024;

export function useBackups() {
  const [backups, setBackups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { tenantDb, tenantId, isAdmin } = useAuth();

  useEffect(() => {
    if (!tenantDb || !isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const activeTenantId = tenantId || 'default_gym';

    // Query scoped by tenantId (matches security rules) without composite index requirement
    const q = query(
      collection(tenantDb, 'backups'),
      where('tenantId', '==', activeTenantId),
      limit(30)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => {
            const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAt || 0).getTime();
            const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAt || 0).getTime();
            return bTime - aTime;
          });
        setBackups(data);
        setLoading(false);
        setError(null);
      },
      (err) => {
        console.warn('Backups subscription permission denied or failed:', err.message);
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [tenantDb, tenantId, isAdmin]);

  const saveBackup = useCallback(
    async (backup: {
      fileName: string;
      size: number;
      type: 'Manual' | 'Automatic';
      collections: string[];
      data: string;
    }) => {
      if (!tenantDb) throw new Error('Banco de dados não inicializado.');
      const activeTenantId = tenantId || 'default_gym';
      const byteSize = new Blob([backup.data]).size;

      if (byteSize <= INLINE_LIMIT_BYTES) {
        await addDoc(collection(tenantDb, 'backups'), {
          fileName: backup.fileName,
          size: byteSize,
          type: backup.type,
          collections: backup.collections,
          data: backup.data,
          chunked: false,
          tenantId: activeTenantId,
          createdAt: serverTimestamp()
        });
        return;
      }

      // Split large backups across backup_chunks docs to stay under Firestore's 1MB per-doc cap
      const chunks: string[] = [];
      for (let i = 0; i < backup.data.length; i += CHUNK_CHAR_SIZE) {
        chunks.push(backup.data.slice(i, i + CHUNK_CHAR_SIZE));
      }

      const backupDocRef = await addDoc(collection(tenantDb, 'backups'), {
        fileName: backup.fileName,
        size: byteSize,
        type: backup.type,
        collections: backup.collections,
        chunked: true,
        chunkCount: chunks.length,
        tenantId: activeTenantId,
        createdAt: serverTimestamp()
      });

      const batch = writeBatch(tenantDb);
      chunks.forEach((chunkStr, idx) => {
        const chunkRef = doc(collection(tenantDb, 'backup_chunks'));
        batch.set(chunkRef, {
          backupId: backupDocRef.id,
          index: idx,
          total: chunks.length,
          data: chunkStr,
          tenantId: activeTenantId,
          createdAt: serverTimestamp()
        });
      });
      await batch.commit();
    },
    [tenantDb, tenantId]
  );

  const getBackupContent = useCallback(
    async (backup: any): Promise<string | null> => {
      if (!backup) return null;
      if (backup.data) return backup.data;
      if (!backup.chunked || !tenantDb) return null;

      const activeTenantId = tenantId || 'default_gym';
      const q = query(
        collection(tenantDb, 'backup_chunks'),
        where('tenantId', '==', activeTenantId),
        where('backupId', '==', backup.id)
      );
      const snap = await getDocs(q);
      const sorted = snap.docs
        .map((d) => d.data())
        .sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0));
      return sorted.map((c: any) => c.data || '').join('');
    },
    [tenantDb, tenantId]
  );

  return { backups, loading, error, saveBackup, getBackupContent };
}
