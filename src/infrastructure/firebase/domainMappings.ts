import { doc, getDoc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db as masterDb } from '../../firebase';

const PLATFORM_HOST_SUFFIXES = [
  'localhost',
  '127.0.0.1',
  '.run.app',
  '.web.app',
  '.firebaseapp.com',
  '.aistudio.google.com',
  '.googleusercontent.com'
];

export function normalizeDomainHost(raw?: string | null): string {
  if (!raw) return '';
  let cleaned = raw.trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//, '');
  cleaned = cleaned.split('/')[0];
  cleaned = cleaned.split(':')[0];
  cleaned = cleaned.replace(/^www\./, '');
  cleaned = cleaned.replace(/\.+$/, '');
  if (!cleaned || cleaned.length < 3 || cleaned.length > 160) return '';
  if (!/^[a-z0-9.\-]+$/.test(cleaned)) return '';
  return cleaned;
}

export function isPlatformHost(host?: string | null): boolean {
  const normalized = normalizeDomainHost(host);
  if (!normalized) return true;
  return PLATFORM_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith('.') ? normalized.endsWith(suffix) : normalized === suffix
  );
}

export interface DomainMappingRecord {
  domain: string;
  siteSlug: string;
  tenantId: string;
  academyName: string;
  published: boolean;
  websiteBuilderEnabled: boolean;
}

export async function fetchDomainMapping(host: string): Promise<DomainMappingRecord | null> {
  const normalized = normalizeDomainHost(host);
  if (!normalized || isPlatformHost(normalized)) return null;
  try {
    const snap = await getDoc(doc(masterDb, 'domain_mappings', normalized));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      domain: snap.id,
      siteSlug: data.siteSlug || data.tenantId || 'default_gym',
      tenantId: data.tenantId || 'default_gym',
      academyName: data.academyName || 'Academia',
      published: Boolean(data.published),
      websiteBuilderEnabled: data.websiteBuilderEnabled !== false
    };
  } catch (err) {
    console.warn('Domain mapping lookup failed:', err);
    return null;
  }
}

export async function syncDomainMapping(params: {
  domain?: string;
  previousDomain?: string;
  siteSlug: string;
  tenantId: string;
  academyName: string;
  published?: boolean;
  websiteBuilderEnabled?: boolean;
}): Promise<void> {
  const nextDomain = normalizeDomainHost(params.domain);
  const prevDomain = normalizeDomainHost(params.previousDomain);

  if (prevDomain && prevDomain !== nextDomain) {
    try {
      const prevSnap = await getDoc(doc(masterDb, 'domain_mappings', prevDomain));
      if (prevSnap.exists() && prevSnap.data().tenantId === params.tenantId) {
        await deleteDoc(doc(masterDb, 'domain_mappings', prevDomain));
      }
    } catch {
      // ignore cleanup error
    }
  }

  if (!nextDomain || isPlatformHost(nextDomain)) return;

  await setDoc(
    doc(masterDb, 'domain_mappings', nextDomain),
    {
      domain: nextDomain,
      siteSlug: params.siteSlug,
      tenantId: params.tenantId,
      academyName: (params.academyName || 'Academia').slice(0, 200),
      published: Boolean(params.published),
      websiteBuilderEnabled: params.websiteBuilderEnabled !== false,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}
