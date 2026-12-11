import { useState, useEffect } from 'react';
import { collection, doc, addDoc, getDocs, setDoc, deleteDoc, onSnapshot, query, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

export interface BeltItem {
  id: string;
  name: string;
  color: string;
  color2?: string;
  category?: string;
  categories?: string[];
  order?: number;
  tenantId?: string;
  hidden?: boolean;
}

export const DEFAULT_BELTS: BeltItem[] = [
  { id: 'default-branca', name: 'Branca', color: '#FFFFFF', order: 1, categories: ['Adulto', 'Kids', 'Juvenil'], category: 'Adulto / Kids / Juvenil' },
  { id: 'default-cinza', name: 'Cinza', color: '#808080', order: 2, categories: ['Kids'], category: 'Kids' },
  { id: 'default-amarela', name: 'Amarela', color: '#FFFF00', order: 3, categories: ['Kids'], category: 'Kids' },
  { id: 'default-laranja', name: 'Laranja', color: '#FFA500', order: 4, categories: ['Kids'], category: 'Kids' },
  { id: 'default-verde', name: 'Verde', color: '#008000', order: 5, categories: ['Kids'], category: 'Kids' },
  { id: 'default-azul', name: 'Azul', color: '#0000FF', order: 6, categories: ['Adulto', 'Juvenil'], category: 'Adulto / Juvenil' },
  { id: 'default-roxa', name: 'Roxa', color: '#800080', order: 7, categories: ['Adulto'], category: 'Adulto' },
  { id: 'default-marrom', name: 'Marrom', color: '#8B4513', order: 8, categories: ['Adulto'], category: 'Adulto' },
  { id: 'default-preta', name: 'Preta', color: '#000000', order: 9, categories: ['Adulto'], category: 'Adulto' }
];

export function useBelts(enabled: boolean = true) {
  const [belts, setBelts] = useState<BeltItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { tenantDb, tenantId, user } = useAuth();

  useEffect(() => {
    if (!enabled || !tenantDb || !user) {
      setBelts(DEFAULT_BELTS);
      setLoading(false);
      return;
    }

    const q = query(collection(tenantDb, 'belts'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const firestoreData = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as BeltItem[];
      
      // Filter out items belonging to other tenants if tenantId is defined and non-empty
      const tenantData = firestoreData.filter(item => {
        if (!tenantId || tenantId === 'default_gym') return true;
        return !item.tenantId || item.tenantId === tenantId || item.tenantId === 'default_gym';
      });

      // Create map of Firestore documents indexed by normalized belt name
      const firestoreMap = new Map<string, BeltItem>();
      for (const item of tenantData) {
        const norm = (item.name || '').trim().toLowerCase();
        if (norm) {
          if (!firestoreMap.has(norm)) {
            firestoreMap.set(norm, item);
          } else {
            const existing = firestoreMap.get(norm)!;
            const existingHasCats = Array.isArray(existing.categories) && existing.categories.length > 0;
            const itemHasCats = Array.isArray(item.categories) && item.categories.length > 0;
            if (itemHasCats && !existingHasCats) {
              firestoreMap.set(norm, item);
            }
          }
        }
      }

      // Merge defaults with Firestore docs
      const mergedMap = new Map<string, BeltItem>();
      for (const defBelt of DEFAULT_BELTS) {
        const norm = defBelt.name.toLowerCase();
        if (firestoreMap.has(norm)) {
          const fsBelt = firestoreMap.get(norm)!;
          if (!fsBelt.hidden) {
            mergedMap.set(norm, fsBelt);
          }
        } else {
          mergedMap.set(norm, defBelt);
        }
      }

      // Append custom (non-default) belts from Firestore
      for (const [norm, fsBelt] of firestoreMap.entries()) {
        if (!mergedMap.has(norm) && !fsBelt.hidden) {
          mergedMap.set(norm, fsBelt);
        }
      }

      const result = Array.from(mergedMap.values());
      result.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

      setBelts(result);
      setLoading(false);
    }, (error) => {
      console.error("Error subscribing to belts:", error);
      setBelts(DEFAULT_BELTS);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [tenantDb, tenantId, user, enabled]);

  const saveBelt = async (id: string | null, data: any) => {
    if (!tenantDb) return;
    try {
      const norm = (data.name || '').trim().toLowerCase();
      const categories = Array.isArray(data.categories) && data.categories.length > 0
        ? data.categories
        : (data.category ? data.category.split('/').map((c: string) => c.trim()).filter(Boolean) : ['Adulto']);

      const payload = {
        name: data.name ? data.name.trim() : 'Nova Faixa',
        color: data.color || '#000000',
        color2: data.color2 || '',
        categories,
        category: categories.join(' / '),
        order: typeof data.order === 'number' ? data.order : 0,
        tenantId: tenantId || 'default_gym',
        updatedAt: serverTimestamp(),
        hidden: false
      };

      let targetDocId: string | null = null;
      if (id && !id.startsWith('default-')) {
        targetDocId = id;
      } else if (norm) {
        const snap = await getDocs(collection(tenantDb, 'belts'));
        const match = snap.docs.find(d => (d.data().name || '').trim().toLowerCase() === norm);
        if (match) {
          targetDocId = match.id;
        }
      }

      if (targetDocId) {
        await setDoc(doc(tenantDb, 'belts', targetDocId), payload, { merge: true });
        toast.success("Faixa atualizada!");
      } else {
        await addDoc(collection(tenantDb, 'belts'), {
          ...payload,
          createdAt: serverTimestamp()
        });
        toast.success("Faixa salva!");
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
      if (id && !id.startsWith('default-')) {
        await deleteDoc(doc(tenantDb, 'belts', id));
      } else {
        const belt = belts.find(b => b.id === id);
        if (belt?.name) {
          const norm = belt.name.trim().toLowerCase();
          const snap = await getDocs(collection(tenantDb, 'belts'));
          const match = snap.docs.find(d => (d.data().name || '').trim().toLowerCase() === norm);
          if (match) {
            await deleteDoc(doc(tenantDb, 'belts', match.id));
          } else {
            await addDoc(collection(tenantDb, 'belts'), {
              name: belt.name,
              hidden: true,
              tenantId: tenantId || 'default_gym',
              createdAt: serverTimestamp()
            });
          }
        }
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
