import { Firestore, doc, getDoc, setDoc, collection, getDocs, writeBatch, addDoc } from 'firebase/firestore';

export async function seedTenantData(db: Firestore) {
  const tenantId = 'default_gym';
  const SEED_KEY = `tenant_seeded_${tenantId}_v2`;
  
  if (typeof window !== 'undefined' && localStorage.getItem(SEED_KEY) === 'true') {
    return;
  }

  const tenantRef = doc(db, 'tenants', tenantId);
  
  try {
    const tenantSnap = await getDoc(tenantRef);
    
    // 1. Create initial tenant if it doesn't exist
    if (!tenantSnap.exists()) {
      console.log('Seeding initial tenant...');
      await setDoc(tenantRef, {
        id: tenantId,
        name: 'GF Team',
        plan: 'pro',
        status: 'active',
        createdAt: new Date().toISOString()
      });
    }

    // 2. Seed default belts only if not present
    const beltsRef = collection(db, 'belts');
    const beltsSnap = await getDocs(beltsRef);
    if (beltsSnap.empty) {
      console.log('Seeding default belts...');
      const defaultBelts = [
        { name: 'Branca', color: '#FFFFFF', order: 1, category: 'Ambas' },
        { name: 'Cinza', color: '#808080', order: 2, category: 'Infantil' },
        { name: 'Amarela', color: '#FFFF00', order: 3, category: 'Infantil' },
        { name: 'Laranja', color: '#FFA500', order: 4, category: 'Infantil' },
        { name: 'Verde', color: '#008000', order: 5, category: 'Infantil' },
        { name: 'Azul', color: '#0000FF', order: 6, category: 'Adulto' },
        { name: 'Roxa', color: '#800080', order: 7, category: 'Adulto' },
        { name: 'Marrom', color: '#8B4513', order: 8, category: 'Adulto' },
        { name: 'Preta', color: '#000000', order: 9, category: 'Adulto' }
      ];

      for (const belt of defaultBelts) {
        await addDoc(beltsRef, {
          ...belt,
          tenantId,
          createdAt: new Date().toISOString()
        });
      }
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem(SEED_KEY, 'true');
    }
  } catch (error) {
    console.warn('Tenant seed skipped or failed (quota or offline):', error);
  }
}
