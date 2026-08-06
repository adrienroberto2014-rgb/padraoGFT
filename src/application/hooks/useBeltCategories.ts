import { useState, useEffect } from 'react';
import { collection, doc, addDoc, updateDoc, setDoc, deleteDoc, onSnapshot, query, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

export interface BeltCategoryItem {
  id: string;
  name: string;
  tenantId?: string;
}

const DEFAULT_CATEGORIES = ['Infantil', 'Juvenil', 'Adulto', 'Máster', 'Feminino'];

export function useBeltCategories() {
  const [categories, setCategories] = useState<BeltCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { tenantDb, tenantId, user } = useAuth();

  useEffect(() => {
    if (!tenantDb || !user) {
      setLoading(false);
      return;
    }

    const q = query(collection(tenantDb, 'beltCategories'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as BeltCategoryItem[];
      if (tenantId) {
        data = data.filter(item => !item.tenantId || item.tenantId === tenantId);
      }

      // If empty in DB, provide standard defaults
      if (data.length === 0) {
        const defaults = DEFAULT_CATEGORIES.map(cat => ({
          id: `default-${cat.toLowerCase()}`,
          name: cat
        }));
        setCategories(defaults);
      } else {
        // Deduplicate by normalized name
        const map = new Map<string, BeltCategoryItem>();
        for (const item of data) {
          const norm = (item.name || '').trim().toLowerCase();
          if (norm && !map.has(norm)) {
            map.set(norm, item);
          }
        }
        setCategories(Array.from(map.values()));
      }
      setLoading(false);
    }, (error) => {
      console.error("Error subscribing to beltCategories:", error);
      // Fallback to defaults on error or permission issue
      setCategories(DEFAULT_CATEGORIES.map(cat => ({ id: `default-${cat.toLowerCase()}`, name: cat })));
      setLoading(false);
    });

    return () => unsubscribe();
  }, [tenantDb, tenantId, user]);

  const saveCategory = async (id: string | null, name: string) => {
    if (!tenantDb) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    try {
      const payload = {
        name: trimmed,
        tenantId: tenantId || 'default_gym',
        updatedAt: serverTimestamp()
      };

      if (id && !id.startsWith('default-')) {
        await setDoc(doc(tenantDb, 'beltCategories', id), payload, { merge: true });
        toast.success("Categoria atualizada!");
      } else {
        // Check if exists
        const norm = trimmed.toLowerCase();
        const existing = categories.find(c => c.name.toLowerCase() === norm);
        if (existing && !existing.id.startsWith('default-')) {
          await setDoc(doc(tenantDb, 'beltCategories', existing.id), payload, { merge: true });
        } else {
          await addDoc(collection(tenantDb, 'beltCategories'), {
            ...payload,
            createdAt: serverTimestamp()
          });
        }
        toast.success("Categoria salva!");
      }
    } catch (error) {
      console.error("Error saving belt category:", error);
      toast.error("Erro ao salvar categoria de faixa.");
    }
  };

  const deleteCategory = async (id: string) => {
    if (!tenantDb) return;
    try {
      if (!id.startsWith('default-')) {
        await deleteDoc(doc(tenantDb, 'beltCategories', id));
      }
      toast.success("Categoria removida!");
    } catch (error) {
      console.error("Error deleting belt category:", error);
      toast.error("Erro ao remover categoria.");
    }
  };

  return { categories, loading, saveCategory, deleteCategory };
}
