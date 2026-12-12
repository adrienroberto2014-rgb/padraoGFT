import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where
} from 'firebase/firestore';
import { db as masterDb } from '../../firebase';
import { useAuth } from '../../contexts/AuthContext';
import { handleFirestoreError, OperationType } from '../../utils/errorHandlers';
import { AcademySiteConfig, SitePlanTier, WebsiteLead } from '../../types/website';
import { createDefaultSiteConfig, sanitizeSiteForPlan, sanitizeSlug } from '../../components/WebsiteBuilder/siteDefaults';
import { normalizeDomainHost, syncDomainMapping } from '../../infrastructure/firebase/domainMappings';

export interface TargetAcademySiteContext {
  licenseId?: string;
  tenantId: string;
  slug: string;
  name?: string;
  plan?: SitePlanTier;
  customDomain?: string;
  websiteBuilderEnabled?: boolean;
}

export function useAcademySite(options?: {
  planOverride?: SitePlanTier;
  targetAcademy?: TargetAcademySiteContext;
}) {
  const { user, tenantId: authTenantId, gymInfo, academyPlan, isAdmin, isSuperAdmin } = useAuth();

  const resolvedTenantId = options?.targetAcademy?.tenantId || authTenantId || 'default_gym';
  const resolvedAcademyName = options?.targetAcademy?.name || gymInfo?.name;
  const effectivePlan: SitePlanTier =
    options?.planOverride || options?.targetAcademy?.plan || academyPlan || 'basic';
  const defaultSlug = useMemo(
    () =>
      sanitizeSlug(
        options?.targetAcademy?.slug ||
          gymInfo?.slug ||
          (resolvedTenantId === 'default_gym' ? 'gfteam-limeira' : resolvedTenantId)
      ),
    [options?.targetAcademy?.slug, gymInfo?.slug, resolvedTenantId]
  );

  const [site, setSite] = useState<AcademySiteConfig | null>(null);
  const [leads, setLeads] = useState<WebsiteLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Load existing site for the target tenant
  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const loadSite = async () => {
      try {
        const q = query(
          collection(masterDb, 'academy_sites'),
          where('tenantId', '==', resolvedTenantId),
          limit(1)
        );
        const snap = await getDocs(q);
        if (cancelled) return;

        const fallbackCustomDomain =
          options?.targetAcademy?.customDomain || gymInfo?.customDomain || '';

        if (!snap.empty) {
          const existing = snap.docs[0].data() as AcademySiteConfig;
          const hydrated: AcademySiteConfig = {
            ...existing,
            slug: snap.docs[0].id,
            identity: {
              ...existing.identity,
              customDomain: existing.identity?.customDomain || fallbackCustomDomain
            }
          };
          setSite(sanitizeSiteForPlan(hydrated, effectivePlan));
        } else {
          const directSnap = await getDoc(doc(masterDb, 'academy_sites', defaultSlug));
          if (cancelled) return;
          if (directSnap.exists()) {
            const data = directSnap.data() as AcademySiteConfig;
            if (data.tenantId === resolvedTenantId) {
              setSite(
                sanitizeSiteForPlan(
                  {
                    ...data,
                    slug: directSnap.id,
                    identity: {
                      ...data.identity,
                      customDomain: data.identity?.customDomain || fallbackCustomDomain
                    }
                  },
                  effectivePlan
                )
              );
            } else {
              const created = createDefaultSiteConfig({
                slug: `${defaultSlug}-${resolvedTenantId.slice(0, 6)}`,
                tenantId: resolvedTenantId,
                plan: effectivePlan,
                academyName: resolvedAcademyName
              });
              if (fallbackCustomDomain) {
                created.identity.customDomain = fallbackCustomDomain;
              }
              setSite(created);
            }
          } else {
            const created = createDefaultSiteConfig({
              slug: defaultSlug,
              tenantId: resolvedTenantId,
              plan: effectivePlan,
              academyName: resolvedAcademyName
            });
            if (fallbackCustomDomain) {
              created.identity.customDomain = fallbackCustomDomain;
            }
            setSite(created);
          }
        }
      } catch (err) {
        console.error('Erro ao carregar site da academia:', err);
        setSite(
          createDefaultSiteConfig({
            slug: defaultSlug,
            tenantId: resolvedTenantId,
            plan: effectivePlan,
            academyName: resolvedAcademyName
          })
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadSite();
    return () => {
      cancelled = true;
    };
  }, [
    user,
    resolvedTenantId,
    defaultSlug,
    resolvedAcademyName,
    effectivePlan,
    options?.targetAcademy?.customDomain,
    gymInfo?.customDomain
  ]);

  // Listen to leads captured from this academy's site
  useEffect(() => {
    if (!user || (!isAdmin && !isSuperAdmin)) {
      setLeads([]);
      return;
    }

    const q = query(
      collection(masterDb, 'website_leads'),
      where('tenantId', '==', resolvedTenantId),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WebsiteLead, 'id'>)
        }));
        list.sort((a, b) => {
          const tA = a.createdAt?.seconds ? a.createdAt.seconds : 0;
          const tB = b.createdAt?.seconds ? b.createdAt.seconds : 0;
          return tB - tA;
        });
        setLeads(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'website_leads');
      }
    );

    return () => unsubscribe();
  }, [user, resolvedTenantId, isAdmin, isSuperAdmin]);

  const saveSite = useCallback(
    async (draft: AcademySiteConfig, previousSlug?: string): Promise<AcademySiteConfig> => {
      setSaving(true);
      const previousDomain = site?.identity?.customDomain;
      try {
        const normalizedDomain = normalizeDomainHost(draft.identity?.customDomain);
        const sanitized = sanitizeSiteForPlan(
          {
            ...draft,
            tenantId: resolvedTenantId || draft.tenantId || 'default_gym',
            identity: {
              ...draft.identity,
              customDomain: normalizedDomain
            }
          },
          effectivePlan
        );

        const payload = {
          ...sanitized,
          updatedAt: serverTimestamp()
        };

        await setDoc(doc(masterDb, 'academy_sites', sanitized.slug), payload, { merge: false });

        // Clean up previous slug doc if user renamed slug
        if (previousSlug && previousSlug !== sanitized.slug) {
          try {
            const oldDoc = await getDoc(doc(masterDb, 'academy_sites', previousSlug));
            if (oldDoc.exists() && oldDoc.data().tenantId === sanitized.tenantId) {
              await deleteDoc(doc(masterDb, 'academy_sites', previousSlug));
            }
          } catch {
            // ignore cleanup errors
          }
        }

        // Sync custom domain mapping so client domain opens this site & portal
        await syncDomainMapping({
          domain: normalizedDomain,
          previousDomain,
          siteSlug: sanitized.slug,
          tenantId: sanitized.tenantId,
          academyName: sanitized.identity.academyName,
          published: sanitized.published,
          websiteBuilderEnabled: options?.targetAcademy?.websiteBuilderEnabled ?? true
        });

        // If SuperAdmin is saving from CMS, keep license customDomain & slug updated too
        if (isSuperAdmin && options?.targetAcademy?.licenseId) {
          await setDoc(
            doc(masterDb, 'licenses', options.targetAcademy.licenseId),
            {
              slug: sanitized.slug,
              customDomain: normalizedDomain,
              updatedAt: serverTimestamp()
            },
            { merge: true }
          );
          await setDoc(
            doc(masterDb, 'tenants', sanitized.tenantId),
            {
              slug: sanitized.slug,
              customDomain: normalizedDomain,
              updatedAt: serverTimestamp()
            },
            { merge: true }
          );
        }

        setSite(sanitized);
        return sanitized;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `academy_sites/${draft.slug}`);
        throw error;
      } finally {
        setSaving(false);
      }
    },
    [resolvedTenantId, effectivePlan, site?.identity?.customDomain, isSuperAdmin, options?.targetAcademy]
  );

  const updateLeadStatus = useCallback(
    async (leadId: string, status: WebsiteLead['status']) => {
      try {
        await updateDoc(doc(masterDb, 'website_leads', leadId), {
          status,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `website_leads/${leadId}`);
      }
    },
    []
  );

  const deleteLead = useCallback(async (leadId: string) => {
    try {
      await deleteDoc(doc(masterDb, 'website_leads', leadId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `website_leads/${leadId}`);
    }
  }, []);

  return {
    site,
    leads,
    loading,
    saving,
    effectivePlan,
    saveSite,
    updateLeadStatus,
    deleteLead
  };
}

export async function fetchPublicAcademySite(siteSlug: string): Promise<AcademySiteConfig | null> {
  const normalized = sanitizeSlug(siteSlug);
  const snap = await getDoc(doc(masterDb, 'academy_sites', normalized));
  if (!snap.exists()) return null;
  const data = snap.data() as AcademySiteConfig;
  if (!data.published) return null;
  return { ...data, slug: snap.id };
}

export async function submitPublicWebsiteLead(input: {
  siteSlug: string;
  tenantId: string;
  name: string;
  phone: string;
  email?: string;
  interest?: string;
  message?: string;
}): Promise<void> {
  const leadId = `lead_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload: Record<string, any> = {
    siteSlug: sanitizeSlug(input.siteSlug),
    tenantId: input.tenantId,
    name: input.name.trim().slice(0, 120),
    phone: input.phone.trim().slice(0, 40),
    status: 'new',
    createdAt: serverTimestamp()
  };

  if (input.email && input.email.trim()) {
    payload.email = input.email.trim().slice(0, 160);
  }
  if (input.interest && input.interest.trim()) {
    payload.interest = input.interest.trim().slice(0, 120);
  }
  if (input.message && input.message.trim()) {
    payload.message = input.message.trim().slice(0, 1000);
  }

  await setDoc(doc(masterDb, 'website_leads', leadId), payload);
}
