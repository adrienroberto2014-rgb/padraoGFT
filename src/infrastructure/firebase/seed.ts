import {
  Firestore,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  query,
  where,
  limit,
  serverTimestamp
} from 'firebase/firestore';

export async function ensureDefaultAcademyLicense(db: Firestore, superAdminEmail?: string | null) {
  const tenantId = 'default_gym';

  try {
    // Check default_gym license directly first, then fallback to any license mapped to default_gym
    const directDefaultSnap = await getDoc(doc(db, 'licenses', tenantId));
    const existingLicenseDoc = directDefaultSnap.exists()
      ? directDefaultSnap
      : (
          await getDocs(
            query(collection(db, 'licenses'), where('tenantId', '==', tenantId), limit(1))
          )
        ).docs[0];

    if (existingLicenseDoc && existingLicenseDoc.exists()) {
      const existingLicense = existingLicenseDoc.data();
      const expectedBuilderEnabled = existingLicense.websiteBuilderEnabled !== false;
      const expectedSlug = existingLicense.slug || 'gfteam-limeira';
      const expectedPlan = existingLicense.plan || 'enterprise';
      const expectedStatus = existingLicense.status || 'active';
      const tenantSnap = await getDoc(doc(db, 'tenants', tenantId));
      const tenantData = tenantSnap.exists() ? tenantSnap.data() : null;
      if (
        !tenantData ||
        tenantData.websiteBuilderEnabled !== expectedBuilderEnabled ||
        tenantData.slug !== expectedSlug ||
        tenantData.plan !== expectedPlan ||
        tenantData.status !== expectedStatus
      ) {
        await setDoc(
          doc(db, 'tenants', tenantId),
          {
            id: tenantId,
            slug: expectedSlug,
            plan: expectedPlan,
            status: expectedStatus,
            websiteBuilderEnabled: expectedBuilderEnabled,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      }
      return;
    }

    const defaultLicenseRef = doc(db, 'licenses', tenantId);
    const defaultLicenseSnap = await getDoc(defaultLicenseRef);
    if (defaultLicenseSnap.exists()) {
      return;
    }

    // Read existing tenant metadata or settings to preserve academy name
    const tenantSnap = await getDoc(doc(db, 'tenants', tenantId));
    const tenantData = tenantSnap.exists() ? tenantSnap.data() : null;
    const rawName = tenantData?.name;
    const academyName =
      rawName && rawName !== 'GF Team' ? String(rawName) : 'GFTeam Limeira';

    // Count existing students under default_gym for accurate CMS KPIs
    let studentCount = 0;
    try {
      const studentsSnap = await getDocs(
        query(collection(db, 'students'), where('tenantId', '==', tenantId), limit(500))
      );
      studentCount = studentsSnap.size;
    } catch {
      studentCount = 0;
    }

    const oneYearFromNow = new Date();
    oneYearFromNow.setFullYear(oneYearFromNow.getFullYear() + 1);

    await setDoc(defaultLicenseRef, {
      academyName,
      ownerName: 'Administração Principal',
      ownerEmail: (superAdminEmail || 'contato@gfteamlimeira.com.br').toLowerCase().trim(),
      slug: 'gfteam-limeira',
      tenantId,
      plan: 'enterprise',
      status: 'active',
      websiteBuilderEnabled: true,
      isDefaultAcademy: true,
      stats: {
        studentCount,
        lastSync: serverTimestamp()
      },
      expiresAt: oneYearFromNow,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await setDoc(
      doc(db, 'tenants', tenantId),
      {
        id: tenantId,
        name: academyName,
        slug: 'gfteam-limeira',
        plan: 'enterprise',
        status: 'active',
        websiteBuilderEnabled: true,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not auto-register default academy license:', err);
  }
}

export async function seedTenantData(db: Firestore, superAdminEmail?: string | null) {
  const tenantId = 'default_gym';

  // Always verify that the main academy is registered in the CMS licenses catalog
  await ensureDefaultAcademyLicense(db, superAdminEmail);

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
        name: 'GFTeam Limeira',
        slug: 'gfteam-limeira',
        plan: 'enterprise',
        status: 'active',
        createdAt: new Date().toISOString()
      });
    }

    // 2. Seed default belts only if not present
    const beltsRef = collection(db, 'belts');
    const beltsSnap = await getDocs(query(beltsRef, limit(5)));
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
