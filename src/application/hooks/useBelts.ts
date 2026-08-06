import { useState, useEffect } from 'react';
import { Firestore, collection, doc, addDoc, getDocs, setDoc, deleteDoc, onSnapshot, query, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

export function useBelts() {
  const [belts, setBelts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { tenantDb, tenantId, user } = useAuth();

  useEffect(() => {
    if (!tenantDb || !user) {
      setLoading(false);
      return;
    }

    const q = query(collection(tenantDb, 'belts'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];
      if (tenantId) {
        data = data.filter(item => !item.tenantId || item.tenantId === tenantId);
      }

      const getDocTimestamp = (item: any) => {
        const u = item.updatedAt || item.createdAt;
        if (!u) return 0;
        if (typeof u.toMillis === 'function') return u.toMillis();
        if (typeof u.seconds === 'number') return u.seconds * 1000;
        if (typeof u === 'string') {
          const t = new Date(u).getTime();
          return isNaN(t) ? 0 : t;
        }
        return 0;
      };

      const getCategoryScore = (item: any) => {
        if (Array.isArray(item.categories) && item.categories.length > 0) return 2;
        if (typeof item.category === 'string' && item.category.trim()) return 1;
        return 0;
      };

      // Deduplicate belts by normalized name/id to prevent duplicate display
      const mapByName = new Map<string, any>();
      for (const item of data) {
        const normName = (item.name || '').trim().toLowerCase();
        const key = normName || item.id;
        if (!mapByName.has(key)) {
          mapByName.set(key, item);
        } else {
          const existing = mapByName.get(key);
          const itemTime = getDocTimestamp(item);
          const existingTime = getDocTimestamp(existing);
          const itemCatScore = getCategoryScore(item);
          const existingCatScore = getCategoryScore(existing);

          // Always prefer newer updated document
          if (itemTime > existingTime) {
            mapByName.set(key, item);
          } else if (itemTime === existingTime) {
            // Prefer document with explicit categories array
            if (itemCatScore > existingCatScore) {
              mapByName.set(key, item);
            } else if (itemCatScore === existingCatScore && item.tenantId && !existing.tenantId) {
              mapByName.set(key, item);
            }
          }
        }
      }

      const deduplicated = Array.from(mapByName.values());
      deduplicated.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      setBelts(deduplicated);
      setLoading(false);
    }, (error) => {
      console.error("Error subscribing to belts:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [tenantDb, tenantId, user]);

  const saveBelt = async (id: string | null, data: any) => {
    if (!tenantDb) return;
    try {
      const beltData = {
        ...data,
        tenantId: tenantId || 'default_gym',
        updatedAt: serverTimestamp()
      };

      const norm = (data.name || '').trim().toLowerCase();

      // Query ALL documents in the 'belts' collection in Firestore to locate all duplicates
      const snap = await getDocs(collection(tenantDb, 'belts'));
      const allMatchingDocs = snap.docs.filter(d => {
        const name = (d.data().name || '').trim().toLowerCase();
        return name === norm;
      });

      let targetId = id;
      if (!targetId && allMatchingDocs.length > 0) {
        targetId = allMatchingDocs[0].id;
      }

      if (targetId) {
        // Save/update the primary document
        await setDoc(doc(tenantDb, 'belts', targetId), beltData, { merge: true });

        // Clean up or synchronize any duplicate documents in Firestore so no stale versions exist
        for (const duplicateDoc of allMatchingDocs) {
          if (duplicateDoc.id !== targetId) {
            try {
              await deleteDoc(doc(tenantDb, 'belts', duplicateDoc.id));
            } catch (e) {
              await setDoc(doc(tenantDb, 'belts', duplicateDoc.id), beltData, { merge: true });
            }
          }
        }

        toast.success("Faixa atualizada!");
      } else {
        await addDoc(collection(tenantDb, 'belts'), {
          ...beltData,
          createdAt: serverTimestamp()
        });
        toast.success("Faixa criada!");
      }
    } catch (error) {
      console.error("Error saving belt:", error);
      toast.error("Erro ao salvar faixa.");
      throw error;
    }
  };

  const deleteBelt = async (id: string) => {
    if (!tenantDb) return;
    try {
      const targetBelt = belts.find(b => b.id === id);
      const norm = targetBelt ? (targetBelt.name || '').trim().toLowerCase() : '';

      if (norm) {
        const snap = await getDocs(collection(tenantDb, 'belts'));
        const allMatchingDocs = snap.docs.filter(d => {
          const name = (d.data().name || '').trim().toLowerCase();
          return name === norm;
        });
        for (const matchingDoc of allMatchingDocs) {
          await deleteDoc(doc(tenantDb, 'belts', matchingDoc.id));
        }
      } else {
        await deleteDoc(doc(tenantDb, 'belts', id));
      }
      toast.success("Faixa excluída!");
    } catch (error) {
      console.error("Error deleting belt:", error);
      toast.error("Erro ao excluir faixa.");
      throw error;
    }
  };

  return { belts, loading, saveBelt, deleteBelt };
}
