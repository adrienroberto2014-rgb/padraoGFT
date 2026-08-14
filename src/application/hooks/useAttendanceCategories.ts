import { useState, useEffect } from 'react';
import { collection, doc, addDoc, setDoc, deleteDoc, onSnapshot, query, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

export interface AttendanceCategoryItem {
  id: string;
  name: string;
  tenantId?: string;
  order?: number;
}

export const INITIAL_ATTENDANCE_CATEGORIES = [
  'Adulto',
  'Juvenil',
  'Infantil',
  'Mistos Adultos - Faixa coloridas',
  'Adultos - Faixa Branca e Azul',
  'Kids e Teem - Branca a Verde e Projeto',
  'Professores',
  'Feminino'
];

export function useAttendanceCategories() {
  const [categories, setCategories] = useState<AttendanceCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { tenantDb, tenantId, user } = useAuth();

  useEffect(() => {
    if (!tenantDb || !user) {
      setCategories(INITIAL_ATTENDANCE_CATEGORIES.map((cat, idx) => ({
        id: `default-${idx}`,
        name: cat,
        order: idx
      })));
      setLoading(false);
      return;
    }

    const q = query(collection(tenantDb, 'attendanceCategories'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as AttendanceCategoryItem[];
      
      if (tenantId && tenantId !== 'default_gym') {
        data = data.filter(item => !item.tenantId || item.tenantId === tenantId || item.tenantId === 'default_gym');
      }

      if (data.length === 0) {
        // Fallback to default categories if none in Firestore
        const defaults = INITIAL_ATTENDANCE_CATEGORIES.map((cat, idx) => ({
          id: `default-${idx}`,
          name: cat,
          order: idx
        }));
        setCategories(defaults);
      } else {
        // Sort by order or creation
        data.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
        setCategories(data);
      }
      setLoading(false);
    }, (error) => {
      console.error("Error subscribing to attendanceCategories:", error);
      setCategories(INITIAL_ATTENDANCE_CATEGORIES.map((cat, idx) => ({
        id: `default-${idx}`,
        name: cat,
        order: idx
      })));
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
        await setDoc(doc(tenantDb, 'attendanceCategories', id), payload, { merge: true });
        toast.success("Categoria atualizada!");
      } else {
        // If it was a default category or new category
        const norm = trimmed.toLowerCase();
        const existing = categories.find(c => c.name.toLowerCase() === norm && !c.id.startsWith('default-'));
        if (existing) {
          await setDoc(doc(tenantDb, 'attendanceCategories', existing.id), payload, { merge: true });
        } else {
          await addDoc(collection(tenantDb, 'attendanceCategories'), {
            ...payload,
            order: categories.length,
            createdAt: serverTimestamp()
          });
        }
        toast.success("Categoria salva!");
      }
    } catch (error) {
      console.error("Error saving attendance category:", error);
      toast.error("Erro ao salvar categoria.");
    }
  };

  const deleteCategory = async (id: string) => {
    if (!tenantDb) return;
    try {
      if (!id.startsWith('default-')) {
        await deleteDoc(doc(tenantDb, 'attendanceCategories', id));
      }
      toast.success("Categoria removida!");
    } catch (error) {
      console.error("Error deleting attendance category:", error);
      toast.error("Erro ao remover categoria.");
    }
  };

  return { categories, loading, saveCategory, deleteCategory };
}
