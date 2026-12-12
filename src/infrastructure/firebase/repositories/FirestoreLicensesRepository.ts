import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  getDoc,
  deleteDoc,
  serverTimestamp,
  query,
  where,
  limit
} from 'firebase/firestore';
import { db } from '../../../firebase';
import { ILicensesRepository } from '../../../application/ports/ILicensesRepository';
import { Observable } from 'rxjs';
import { handleFirestoreError, OperationType } from '../../../utils/errorHandlers';
import { normalizeDomainHost, syncDomainMapping } from '../domainMappings';

function sortLicensesList(list: any[]): any[] {
  return [...list].sort((a, b) => {
    if (a.isDefaultAcademy && !b.isDefaultAcademy) return -1;
    if (!a.isDefaultAcademy && b.isDefaultAcademy) return 1;
    const tA = a.createdAt?.seconds ? a.createdAt.seconds : 0;
    const tB = b.createdAt?.seconds ? b.createdAt.seconds : 0;
    return tB - tA;
  });
}

export class FirestoreLicensesRepository implements ILicensesRepository {
  private collectionName = 'licenses';

  async getLicenses(): Promise<any[]> {
    try {
      const q = query(collection(db, this.collectionName), limit(200));
      const snapshot = await getDocs(q);
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      return sortLicensesList(data);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, this.collectionName);
      return [];
    }
  }

  subscribeLicenses(): Observable<any[]> {
    return new Observable(observer => {
      const q = query(collection(db, this.collectionName), limit(200));
      const unsubscribe = onSnapshot(
        q,
        snapshot => {
          const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
          observer.next(sortLicensesList(data));
        },
        error => {
          handleFirestoreError(error, OperationType.LIST, this.collectionName);
          observer.error(error);
        }
      );
      return unsubscribe;
    });
  }

  async saveLicense(id: string, data: any): Promise<void> {
    const licenseRef = doc(db, this.collectionName, id);

    // If it's a partial update, merge existing fields so tenant & domain sync stays complete
    const existing = await getDoc(licenseRef);
    const existingData = existing.exists() ? existing.data() : {};
    const fullData = { ...existingData, ...data };

    const resolvedTenantId = fullData.tenantId || fullData.slug || id;
    const resolvedSlug = fullData.slug || resolvedTenantId;
    const resolvedBuilderEnabled = fullData.websiteBuilderEnabled !== false;
    const normalizedCustomDomain =
      'customDomain' in data
        ? normalizeDomainHost(data.customDomain)
        : normalizeDomainHost(fullData.customDomain);

    const payloadToSave: any = {
      ...data,
      tenantId: resolvedTenantId,
      websiteBuilderEnabled: resolvedBuilderEnabled,
      updatedAt: serverTimestamp()
    };

    if ('customDomain' in data) {
      payloadToSave.customDomain = normalizedCustomDomain;
    }

    await setDoc(licenseRef, payloadToSave, { merge: true });

    // Sync to tenants collection for multi-tenant support
    if (resolvedTenantId) {
      const tenantRef = doc(db, 'tenants', resolvedTenantId);
      const tenantData: any = {
        id: resolvedTenantId,
        websiteBuilderEnabled: resolvedBuilderEnabled,
        updatedAt: serverTimestamp()
      };

      if (fullData.academyName) tenantData.name = fullData.academyName;
      if (resolvedSlug) tenantData.slug = resolvedSlug;
      if (fullData.plan) tenantData.plan = fullData.plan;
      if (fullData.status) tenantData.status = fullData.status;
      if (fullData.ownerEmail) tenantData.ownerEmail = fullData.ownerEmail;
      if (fullData.externalFirebaseConfig) tenantData.config = fullData.externalFirebaseConfig;
      if ('customDomain' in data || normalizedCustomDomain) {
        tenantData.customDomain = normalizedCustomDomain;
      }

      await setDoc(tenantRef, tenantData, { merge: true });

      // Keep custom domain routing synchronized
      if ('customDomain' in data || 'websiteBuilderEnabled' in data || 'slug' in data || 'academyName' in data) {
        let sitePublished = false;
        try {
          const siteSnap = await getDoc(doc(db, 'academy_sites', resolvedSlug));
          if (siteSnap.exists()) {
            sitePublished = Boolean(siteSnap.data().published);
          }
        } catch {
          // ignore if site not created yet
        }

        await syncDomainMapping({
          domain: normalizedCustomDomain,
          previousDomain: existingData?.customDomain,
          siteSlug: resolvedSlug,
          tenantId: resolvedTenantId,
          academyName: fullData.academyName || 'Academia',
          published: sitePublished,
          websiteBuilderEnabled: resolvedBuilderEnabled
        });
      }

      // Ensure admin user profile exists ONLY for non-default external academy owners (never overwrite SuperAdmin profile)
      if (fullData.ownerEmail && !fullData.isDefaultAcademy && id !== 'default_gym') {
        await this.createAdminProfile(fullData.ownerEmail, resolvedTenantId, fullData.ownerName);
      }
    }
  }

  async createAdminProfile(email: string, tenantId: string, name?: string): Promise<void> {
    const normalized = email.toLowerCase().trim();
    if (!normalized) return;

    const existingSnap = await getDocs(
      query(collection(db, 'users'), where('email', '==', normalized), limit(1))
    );

    if (!existingSnap.empty) {
      const existingDoc = existingSnap.docs[0];
      const existingData = existingDoc.data();
      const preservedRole =
        existingData.role && existingData.role !== 'user' ? existingData.role : 'tenant_admin';
      await setDoc(
        existingDoc.ref,
        {
          id: existingDoc.id,
          email: normalized,
          name: existingData.name || name || 'Admin',
          role: preservedRole,
          tenantId,
          approved: true,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      return;
    }

    const userRef = doc(db, 'users', normalized);
    await setDoc(
      userRef,
      {
        id: normalized,
        email: normalized,
        name: name || 'Admin',
        role: 'tenant_admin',
        tenantId,
        approved: true,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  }

  async deleteLicense(id: string): Promise<void> {
    const licenseRef = doc(db, this.collectionName, id);
    const snap = await getDoc(licenseRef);
    if (snap.exists()) {
      const data = snap.data();
      if (data?.customDomain) {
        await syncDomainMapping({
          domain: '',
          previousDomain: data.customDomain,
          siteSlug: data.slug || id,
          tenantId: data.tenantId || data.slug || id,
          academyName: data.academyName || 'Academia'
        });
      }
    }
    await deleteDoc(licenseRef);
  }
}
