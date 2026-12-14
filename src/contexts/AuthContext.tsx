import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { onAuthStateChanged, User, Auth, GoogleAuthProvider, linkWithPopup, unlink, EmailAuthProvider, sendPasswordResetEmail, updatePassword } from 'firebase/auth';
import { auth as masterAuth, db as masterDb, createTenantInstance, logout as firebaseLogout, loginWithEmail as firebaseLoginWithEmail, registerWithEmail as firebaseRegisterWithEmail, googleProvider } from '../firebase';
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp, onSnapshot, collection, query, where, Firestore, DocumentReference, DocumentSnapshot, DocumentData } from 'firebase/firestore';
import { seedTenantData } from '../infrastructure/firebase/seed';
import { handleFirestoreError, OperationType } from '../utils/errorHandlers';

export type UserRole = 'admin' | 'tenant_admin' | 'receptionist' | 'professor' | 'user' | 'checkin_tablet' | string;

export interface UserPermissions {
  dashboard: boolean;
  students: boolean;
  finance: boolean;
  inventory: boolean;
  classes: boolean;
  settings: boolean;
  users: boolean;
  checkin: boolean;
  reports: boolean;
  [key: string]: boolean;
}

const DEFAULT_PERMISSIONS: Record<string, UserPermissions> = {
  admin: {
    dashboard: true, students: true, instructors: true, classes: true, mensalidades: true, finance: true, inventory: true, settings: true, users: true, checkin: true, reports: true, website: true
  },
  tenant_admin: {
    dashboard: true, students: true, instructors: true, classes: true, mensalidades: true, finance: true, inventory: true, settings: true, users: true, checkin: true, reports: true, website: true
  },
  receptionist: {
    dashboard: true, students: true, instructors: true, classes: true, mensalidades: true, finance: true, inventory: true, settings: false, users: false, checkin: true, reports: true, website: false
  },
  professor: {
    dashboard: true, students: true, instructors: true, classes: true, mensalidades: false, finance: false, inventory: false, settings: false, users: false, checkin: true, reports: false, website: false
  },
  user: {
    dashboard: false, students: false, instructors: false, classes: false, mensalidades: false, finance: false, inventory: false, settings: false, users: false, checkin: false, reports: false, website: false
  },
  checkin_tablet: {
    dashboard: false, students: false, instructors: false, classes: false, mensalidades: false, finance: false, inventory: false, settings: false, users: false, checkin: true, reports: false, website: false
  }
};

export interface Tenant {
  id: string;
  name: string;
  plan: string;
  status: 'active' | 'inactive' | 'pending';
  slug: string;
  config?: any;
}

interface AuthContextType {
  user: User | null; // Auth object
  currentUser: any | null; // Database user profile
  currentTenant: Tenant | null;
  loading: boolean;
  role: UserRole;
  permissions: UserPermissions;
  isApproved: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isReceptionist: boolean;
  isProfessor: boolean;
  isCheckInTablet: boolean;
  licenseStatus: 'active' | 'blocked' | 'pending' | 'none';
  gymInfo: {
    name: string;
    slug: string;
    tenantId?: string;
    isExternal: boolean;
    plan?: 'basic' | 'pro' | 'enterprise';
    logoUrl?: string;
    customDomain?: string;
    websiteBuilderEnabled?: boolean;
    config?: any;
  } | null;
  activeGymSlug: string | null;
  academyPlan: 'basic' | 'pro' | 'enterprise';
  websiteBuilderEnabled: boolean;
  tenantDb: Firestore;
  masterDb: Firestore;
  tenantId: string;
  enterAcademy: (slug: string) => void;
  exitAcademy: () => void;
  logout: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string) => Promise<void>;
  linkGoogle: () => Promise<void>;
  unlinkGoogle: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  updateMyPassword: (newPass: string) => Promise<void>;
  syncGymStats: (stats: { studentCount: number }) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({ 
  user: null, 
  currentUser: null,
  currentTenant: null,
  loading: true, 
  role: 'user',
  permissions: DEFAULT_PERMISSIONS.user,
  isApproved: false,
  isAdmin: false,
  isSuperAdmin: false,
  isReceptionist: false,
  isProfessor: false,
  isCheckInTablet: false,
  licenseStatus: 'none',
  gymInfo: null,
  activeGymSlug: null,
  academyPlan: 'basic',
  websiteBuilderEnabled: true,
  tenantDb: masterDb,
  masterDb: masterDb,
  tenantId: 'default_gym',
  enterAcademy: () => {},
  exitAcademy: () => {},
  logout: async () => {},
  loginWithEmail: async () => {},
  registerWithEmail: async () => {},
  linkGoogle: async () => {},
  unlinkGoogle: async () => {},
  sendResetEmail: async () => {},
  updateMyPassword: async () => {},
  syncGymStats: async () => {}
});

export const BOOTSTRAP_SUPER_ADMIN_EMAILS = [
  "rodrigues.ueslei@gmail.com",
  "rodrigues.ueslei02@gmail.com",
  "ueslei.rodrigues@gmail.com",
  "adrienroberto2014@gmail.com"
];

const SUPER_ADMIN_EMAILS = BOOTSTRAP_SUPER_ADMIN_EMAILS;

const CHECKIN_TABLET_EMAILS = [
  "balcaogfteamlimeira@gmail.com"
];

interface InitialGymContext {
  name: string;
  slug: string;
  tenantId: string;
  customDomain?: string;
  websiteBuilderEnabled?: boolean;
}

export function AuthProvider({
  children,
  initialGymSlug = null,
  initialGymContext = null
}: {
  children: React.ReactNode;
  initialGymSlug?: string | null;
  initialGymContext?: InitialGymContext | null;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [currentTenant, setCurrentTenant] = useState<Tenant | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<UserRole>('user');
  const [permissions, setPermissions] = useState<UserPermissions>(DEFAULT_PERMISSIONS.user);
  const [isApproved, setIsApproved] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState<'active' | 'blocked' | 'pending' | 'none'>('none');
  const [gymInfo, setGymInfo] = useState<{
    name: string;
    slug: string;
    tenantId?: string;
    isExternal: boolean;
    plan?: 'basic' | 'pro' | 'enterprise';
    logoUrl?: string;
    customDomain?: string;
    websiteBuilderEnabled?: boolean;
    config?: any;
  } | null>(() =>
    initialGymContext
      ? {
          name: initialGymContext.name,
          slug: initialGymContext.slug,
          tenantId: initialGymContext.tenantId,
          isExternal: false,
          customDomain: initialGymContext.customDomain,
          websiteBuilderEnabled: initialGymContext.websiteBuilderEnabled
        }
      : null
  );
  const [licenseLoading, setLicenseLoading] = useState(false);
  const [isLicenseOwner, setIsLicenseOwner] = useState(false);
  const unsubRoleDocRef = React.useRef<(() => void) | null>(null);

  const [gymSlug, setGymSlug] = useState<string | null>(() => {
    if (initialGymSlug) return initialGymSlug;
    if (typeof window === 'undefined') return null;
    const slug = new URLSearchParams(window.location.search).get('gym');
    return slug ? slug.trim() : null;
  });
  const [hasSeeded, setHasSeeded] = useState(false);
  const [isDynamicSuperAdmin, setIsDynamicSuperAdmin] = useState(false);

  useEffect(() => {
    if (initialGymSlug) {
      setGymSlug(initialGymSlug);
    }
  }, [initialGymSlug]);

  // Listen to dynamic Super Admin record in /super_admins/{email}
  useEffect(() => {
    const normalized = (user?.email || '').toLowerCase().trim();
    if (!normalized || SUPER_ADMIN_EMAILS.includes(normalized)) {
      setIsDynamicSuperAdmin(false);
      return;
    }

    const unsub = onSnapshot(
      doc(masterDb, 'super_admins', normalized),
      (snap) => {
        setIsDynamicSuperAdmin(snap.exists() && snap.data()?.active !== false);
      },
      () => {
        setIsDynamicSuperAdmin(false);
      }
    );

    return () => unsub();
  }, [user?.email]);

  const isSuperAdmin = useMemo(
    () =>
      (!!user?.email && SUPER_ADMIN_EMAILS.includes(user.email.toLowerCase())) ||
      isDynamicSuperAdmin,
    [user?.email, isDynamicSuperAdmin]
  );

  const enterAcademy = useCallback((slug: string) => {
    if (!slug) return;
    setLicenseLoading(true);
    setGymSlug(slug);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('gym', slug);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const exitAcademy = useCallback(() => {
    setGymSlug(null);
    setGymInfo(null);
    setLicenseStatus('none');
    setIsLicenseOwner(false);
    setLicenseLoading(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('gym');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  }, []);

  // Seed initial tenant & auto-register main academy in CMS - ONLY FOR SUPER ADMIN
  useEffect(() => {
    if (isSuperAdmin && !hasSeeded) {
      seedTenantData(masterDb, user?.email)
        .then(() => setHasSeeded(true))
        .catch(err => console.error("Error seeding tenant data:", err));
    }
  }, [hasSeeded, isSuperAdmin, user?.email]);

  // Public branding lookup when accessing via ?gym=slug or custom domain (works before & after login)
  useEffect(() => {
    if (!gymSlug) return;
    let cancelled = false;

    const loadPublicSiteBranding = async () => {
      try {
        const siteSnap = await getDoc(doc(masterDb, 'academy_sites', gymSlug));
        if (cancelled) return;
        if (siteSnap.exists()) {
          const siteData = siteSnap.data();
          setGymInfo((prev) => ({
            name: siteData.identity?.academyName || prev?.name || 'Academia',
            slug: siteSnap.id,
            tenantId: siteData.tenantId || prev?.tenantId || siteSnap.id,
            isExternal: prev?.isExternal || false,
            plan:
              siteData.plan === 'pro' || siteData.plan === 'enterprise' || siteData.plan === 'basic'
                ? siteData.plan
                : prev?.plan,
            logoUrl: siteData.identity?.logoUrl || prev?.logoUrl,
            customDomain: siteData.identity?.customDomain || prev?.customDomain,
            websiteBuilderEnabled: prev?.websiteBuilderEnabled ?? true,
            config: prev?.config
          }));
        } else if (initialGymContext) {
          setGymInfo((prev) =>
            prev || {
              name: initialGymContext.name,
              slug: initialGymContext.slug,
              tenantId: initialGymContext.tenantId,
              isExternal: false,
              customDomain: initialGymContext.customDomain,
              websiteBuilderEnabled: initialGymContext.websiteBuilderEnabled
            }
          );
        }
      } catch {
        // Unpublished site before auth is expected to stay private
      }
    };

    loadPublicSiteBranding();
    return () => {
      cancelled = true;
    };
  }, [gymSlug, initialGymContext]);

  // Fetch Gym Info based on slug (for SuperAdmin CMS entry) or user license
  useEffect(() => {
    let unsub: (() => void) | null = null;
    const isUserSuper = isSuperAdmin;

    const loadBySlug = (slug: string) => {
      const q = query(collection(masterDb, 'licenses'), where('slug', '==', slug));
      unsub = onSnapshot(q, (snapshot) => {
        if (!snapshot.empty) {
          const license = snapshot.docs[0].data();
          const resolvedTenantId = license.tenantId || license.slug || 'default_gym';
          setGymInfo((prev) => ({
            name: license.academyName || prev?.name || 'Academia',
            slug: license.slug || slug,
            tenantId: resolvedTenantId,
            isExternal: !!license.externalFirebaseConfig?.apiKey,
            plan: (license.plan === 'pro' || license.plan === 'enterprise' || license.plan === 'basic') ? license.plan : 'basic',
            logoUrl: prev?.logoUrl || license.branding?.logoUrl,
            customDomain: license.customDomain || prev?.customDomain || '',
            websiteBuilderEnabled: license.websiteBuilderEnabled !== false,
            config: license.externalFirebaseConfig
          }));
          setLicenseStatus(license.status || 'active');
          const isOwnerByEmail = !!user?.email && snapshot.docs[0].id === user.email.toLowerCase().trim();
          setIsLicenseOwner(isOwnerByEmail);
        } else {
          setGymInfo(null);
          setLicenseStatus('none');
          setIsLicenseOwner(false);
        }
        setLicenseLoading(false);
      }, (err) => {
        setLicenseLoading(false);
        setIsLicenseOwner(false);
        handleFirestoreError(err, OperationType.LIST, 'licenses');
      });
    };

    if (gymSlug && user && isUserSuper) {
      setLicenseLoading(true);
      loadBySlug(gymSlug);
    } else if (user && !isUserSuper) {
      setLicenseLoading(true);
      const licenseId = (user.email || '').toLowerCase().trim();
      if (!licenseId) {
        setLicenseLoading(false);
        setIsLicenseOwner(false);
        return;
      }
      unsub = onSnapshot(doc(masterDb, 'licenses', licenseId), (docSnap) => {
        if (docSnap.exists()) {
          const license = docSnap.data();
          const resolvedTenantId = license.tenantId || license.slug || 'default_gym';
          setGymInfo((prev) => ({
            name: license.academyName || prev?.name || 'Academia',
            slug: license.slug || 'setup',
            tenantId: resolvedTenantId,
            isExternal: !!license.externalFirebaseConfig?.apiKey,
            plan: (license.plan === 'pro' || license.plan === 'enterprise' || license.plan === 'basic') ? license.plan : 'basic',
            logoUrl: prev?.logoUrl || license.branding?.logoUrl,
            customDomain: license.customDomain || prev?.customDomain || '',
            websiteBuilderEnabled: license.websiteBuilderEnabled !== false,
            config: license.externalFirebaseConfig
          }));
          setLicenseStatus(license.status || 'active');
          setIsLicenseOwner(true);
        } else {
          setLicenseStatus('none');
          setIsLicenseOwner(false);
        }
        setLicenseLoading(false);
      }, (err) => {
        setLicenseLoading(false);
        setIsLicenseOwner(false);
        handleFirestoreError(err, OperationType.GET, `licenses/${licenseId}`);
      });
    } else {
      setLicenseLoading(false);
      setLicenseStatus('none');
      setIsLicenseOwner(false);
    }

    return () => {
      if (unsub) unsub();
    };
  }, [gymSlug, user, isSuperAdmin]);

  // Dynamic Tenant Instances
  const tenantInstances = useMemo(() => {
    try {
      // Use specific fields for stability
      const configKey = gymInfo?.config?.apiKey;
      const configId = gymInfo?.config?.projectId;
      
      if (configKey && configId) {
        return createTenantInstance(gymInfo.config);
      }
    } catch (err) {
      console.error("Critical Tenant Init Error:", err);
    }
    return { auth: masterAuth, db: masterDb };
  }, [gymInfo?.config?.apiKey, gymInfo?.config?.projectId]); // Stable dependencies

  const tenantDb = tenantInstances.db;

  const tenantId = useMemo(() => {
    if (gymSlug && gymInfo) {
      return gymInfo.tenantId || gymInfo.slug || 'default_gym';
    }
    if (gymInfo?.tenantId) return gymInfo.tenantId;
    if (currentUser?.tenantId) return currentUser.tenantId;
    return gymInfo?.slug || 'default_gym';
  }, [gymSlug, gymInfo, currentUser?.tenantId]);

  const academyPlan = useMemo<'basic' | 'pro' | 'enterprise'>(() => {
    if (gymInfo?.plan === 'basic' || gymInfo?.plan === 'pro' || gymInfo?.plan === 'enterprise') {
      return gymInfo.plan;
    }
    if (currentTenant?.plan === 'enterprise' || currentTenant?.plan === 'pro' || currentTenant?.plan === 'basic') {
      return currentTenant.plan as 'basic' | 'pro' | 'enterprise';
    }
    if (isSuperAdmin) return 'enterprise';
    return 'basic';
  }, [gymInfo?.plan, currentTenant?.plan, isSuperAdmin]);

  const websiteBuilderEnabled = useMemo(() => {
    if (gymInfo && typeof gymInfo.websiteBuilderEnabled === 'boolean') {
      return gymInfo.websiteBuilderEnabled;
    }
    if (currentTenant && typeof (currentTenant as any).websiteBuilderEnabled === 'boolean') {
      return (currentTenant as any).websiteBuilderEnabled;
    }
    return true;
  }, [gymInfo, currentTenant]);

  // Failsafe to ensure app doesn't stay stuck on "Autenticando"
  useEffect(() => {
    const timer = setTimeout(() => {
      if (loading) {
        console.warn("AuthContext: Failsafe triggered. Forcing loading=false");
        setLoading(false);
      }
    }, 10000); // 10 seconds max
    return () => clearTimeout(timer);
  }, [loading]);

  // Helper to fetch and set permissions based on role
  const updatePermissions = async (roleName: string, cleanupRef: { current: (() => void) | null }) => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }

    const normalizedKey = String(roleName || '').toLowerCase().trim();
    const fallbackDefaults = DEFAULT_PERMISSIONS[normalizedKey] || DEFAULT_PERMISSIONS.user;

    cleanupRef.current = onSnapshot(doc(tenantDb, 'roles', roleName), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const rolePerms = (data.permissions || {}) as Partial<UserPermissions>;
        const merged: UserPermissions = { ...fallbackDefaults, ...rolePerms };
        if (typeof rolePerms.website !== 'boolean' && merged.settings === true) {
          merged.website = true;
        }
        setPermissions(merged);
      } else {
        setPermissions(fallbackDefaults);
      }
    }, (error) => {
      console.warn(`Error or permission denied listening to roles/${roleName}, using defaults:`, error);
      setPermissions(fallbackDefaults);
    });
  };

  // 1. Listen to Auth State
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(masterAuth, (authUser) => {
      setUser(authUser);
      if (!authUser) {
        setLoading(false);
        setRole('user');
        setPermissions(DEFAULT_PERMISSIONS.user);
        setIsApproved(false);
        setIsDynamicSuperAdmin(false);
        setLicenseStatus('none');
        if (!gymSlug) {
          setGymInfo(null);
        }
        setIsLicenseOwner(false);
      }
    });

    return () => unsubscribeAuth();
  }, [gymSlug]);

  // 2. Fetch User Profile and Role (Master or Tenant)
  useEffect(() => {
    if (!user) {
      console.log("AuthContext: No user yet in Profile Effect.");
      return;
    }

    let unsubUserDoc: (() => void) | null = null;
    let unsubTenantDoc: (() => void) | null = null;
    
    // We wait for gymInfo to be resolved (either found by slug or missing) 
    // before determining where to look for the user profile.
    if (licenseLoading) {
      console.log("AuthContext: License is still loading, waiting for Profile Setup.");
      return;
    }

    let cancelled = false;

    const getDocWithRetry = async (docRef: DocumentReference<DocumentData>, retries = 2): Promise<DocumentSnapshot<DocumentData>> => {
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          return await getDoc(docRef);
        } catch (err: any) {
          const msg = String(err?.message || '').toLowerCase();
          const isTransientOffline =
            err?.code === 'unavailable' ||
            msg.includes('client is offline') ||
            msg.includes('failed to get document');
          if (!isTransientOffline || attempt === retries || cancelled) {
            throw err;
          }
          await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        }
      }
      throw new Error('Failed to fetch document after retries');
    };

    const setupUserProfile = async () => {
      try {
        const normalizedEmail = (user.email || '').toLowerCase().trim();
        let isDynamicSuper = false;
        if (normalizedEmail && !SUPER_ADMIN_EMAILS.includes(normalizedEmail)) {
          try {
            const saSnap = await getDocWithRetry(doc(masterDb, 'super_admins', normalizedEmail));
            if (cancelled) return;
            isDynamicSuper = saSnap.exists() && saSnap.data()?.active !== false;
          } catch {
            isDynamicSuper = false;
          }
        }
        setIsDynamicSuperAdmin(isDynamicSuper);
        const isUserSuperAdmin =
          !!normalizedEmail && (SUPER_ADMIN_EMAILS.includes(normalizedEmail) || isDynamicSuper);
        
        // Always load profile from Master first
        const masterUserDocRef = doc(masterDb, 'users', user.uid);
        const masterUserDoc = await getDocWithRetry(masterUserDocRef);
        if (cancelled) return;
        
        let profileData: any = null;

        if (masterUserDoc.exists()) {
          const rawMasterData = masterUserDoc.data();
          profileData = { ...rawMasterData, id: masterUserDoc.id };

          if (rawMasterData?.id && rawMasterData.id !== user.uid) {
            await setDoc(masterUserDocRef, { id: user.uid }, { merge: true });
          }
          
          // If the UID-based profile is NOT approved, check if there is an email-based pre-approval
          if (!profileData.approved && normalizedEmail) {
            const emailDocRef = doc(masterDb, 'users', normalizedEmail);
            const emailDoc = await getDocWithRetry(emailDocRef);
            if (cancelled) return;
            
            if (emailDoc.exists()) {
              console.log("AuthContext: Found pre-approval for existing unapproved user. Merging.");
              const { id: _staleEmailId, ...cleanEmailData } = emailDoc.data();
              profileData = {
                ...profileData,
                ...cleanEmailData,
                id: user.uid,
                uid: user.uid,
                email: user.email,
                approved: cleanEmailData.approved ?? true,
                updatedAt: serverTimestamp()
              };
              await setDoc(masterUserDocRef, profileData, { merge: true });
              try { await deleteDoc(emailDocRef); } catch (e) {}
            }
          }
        } else {
          console.log("AuthContext: Profile not found in master. Checking for pre-approved by email.");
          const emailDoc = normalizedEmail
            ? await getDocWithRetry(doc(masterDb, 'users', normalizedEmail))
            : null;
          if (cancelled) return;

          if (emailDoc && emailDoc.exists()) {
            const emailDocRef = doc(masterDb, 'users', normalizedEmail);
            const { id: _staleEmailId, ...cleanEmailData } = emailDoc.data();
            profileData = {
              ...cleanEmailData,
              id: user.uid,
              uid: user.uid,
              name: user.displayName || cleanEmailData.name || 'Admin',
              email: user.email,
              role: cleanEmailData.role || 'admin',
              approved: cleanEmailData.approved ?? true,
              tenantId: cleanEmailData.tenantId || 'default_gym'
            };
            await setDoc(masterUserDocRef, { ...profileData, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
            try { await deleteDoc(emailDocRef); } catch (e) {}
          } else {
            console.log("AuthContext: User not pre-registered. Creating blocked profile for", user.email);
            profileData = {
              uid: user.uid,
              name: user.displayName || 'Usuário Não Registrado',
              email: user.email,
              role: 'user',
              approved: false,
              tenantId: initialGymContext?.tenantId || gymInfo?.tenantId || gymSlug || 'default_gym'
            };
            await setDoc(masterUserDocRef, { ...profileData, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
          }
        }

        // Fix tablet check-in or superadmin missing flags
        const isTablet = !!normalizedEmail && CHECKIN_TABLET_EMAILS.includes(normalizedEmail);
        if (isTablet) {
          if (profileData.role !== 'checkin_tablet' || !profileData.approved) {
            profileData.role = 'checkin_tablet';
            profileData.name = 'Balcão';
            profileData.approved = true;
            await setDoc(masterUserDocRef, { role: 'checkin_tablet', name: 'Balcão', approved: true }, { merge: true });
          }
        } else if (isUserSuperAdmin && (profileData.role !== 'admin' || !profileData.approved)) {
          profileData.role = 'admin';
          profileData.approved = true;
          await setDoc(masterUserDocRef, { role: 'admin', approved: true }, { merge: true });
        }

        if (cancelled) return;
        setCurrentUser(profileData);
        setRole(profileData.role);
        setIsApproved(profileData.approved);

        // Load & Subscribe to Tenant Metadata in real time
        const tid = (isLicenseOwner && gymInfo?.tenantId) ? gymInfo.tenantId : (profileData.tenantId || 'default_gym');
        const tenantDocRef = doc(masterDb, 'tenants', tid);
        const applyTenantData = (tId: string, tData: any) => {
          setCurrentTenant({ id: tId, ...tData } as Tenant);

          if (!isUserSuperAdmin) {
            setGymInfo((prev) => ({
              name: tData.name || prev?.name || 'Academia',
              slug: tData.slug || prev?.slug || tid,
              tenantId: tid,
              isExternal: Boolean(tData.config || prev?.isExternal),
              plan:
                tData.plan === 'basic' || tData.plan === 'pro' || tData.plan === 'enterprise'
                  ? tData.plan
                  : prev?.plan,
              logoUrl: prev?.logoUrl,
              customDomain: tData.customDomain || prev?.customDomain || '',
              websiteBuilderEnabled:
                isLicenseOwner && typeof prev?.websiteBuilderEnabled === 'boolean'
                  ? prev.websiteBuilderEnabled
                  : typeof tData.websiteBuilderEnabled === 'boolean'
                    ? tData.websiteBuilderEnabled
                    : prev?.websiteBuilderEnabled ?? true,
              config: tData.config || prev?.config
            }));
            setLicenseStatus(tData.status === 'blocked' ? 'blocked' : 'active');
          }
        };

        const tenantDoc = await getDocWithRetry(tenantDocRef);
        if (cancelled) return;
        if (tenantDoc.exists()) {
          applyTenantData(tenantDoc.id, tenantDoc.data());
        }

        unsubTenantDoc = onSnapshot(
          tenantDocRef,
          (tSnap) => {
            if (tSnap.exists()) {
              applyTenantData(tSnap.id, tSnap.data());
            }
          },
          () => {
            // Non-blocking fallback to initial tenant doc read
          }
        );

        // Listen for profile changes AFTER initial setup
        unsubUserDoc = onSnapshot(masterUserDocRef, (docSnap) => {
          if (docSnap.exists()) {
            const data: any = { ...docSnap.data(), id: docSnap.id };
            setCurrentUser(data);
            setIsApproved(data.approved || false);
            setRole(data.role || 'user');
          }
        }, (err) => {
          // Failure here is often due to the doc not existing yet or permissions changing
          console.warn("AuthContext: Profile listener error (expected if doc changing):", err.message);
        });

      } catch (error) {
        console.error("AuthContext: Profile setup error:", error);
      } finally {
        setLoading(false);
      }
    };

    setupUserProfile();

    return () => {
      cancelled = true;
      if (unsubUserDoc) unsubUserDoc();
      if (unsubTenantDoc) unsubTenantDoc();
    };
  }, [user, gymInfo?.config?.apiKey, tenantDb, licenseLoading, gymSlug, licenseStatus]); // Use more specific dependencies

  const normalizedRole = String(role || '').toLowerCase().trim();
  const isCheckInTablet = normalizedRole === 'checkin_tablet' || (!!user?.email && CHECKIN_TABLET_EMAILS.includes(user.email.toLowerCase()));
  const isAdmin = (normalizedRole === 'admin' || normalizedRole === 'tenant_admin' || normalizedRole === 'administrador' || isSuperAdmin || isLicenseOwner) && !isCheckInTablet;
  const isApprovedFinal = isApproved || isSuperAdmin || isLicenseOwner;

  useEffect(() => {
    const effectiveRole = isLicenseOwner ? 'admin' : role;
    if (user && effectiveRole) {
      updatePermissions(effectiveRole, unsubRoleDocRef);
    }
  }, [user, role, isLicenseOwner, tenantDb]);

  const logout = async () => {
    try {
      await firebaseLogout();
    } catch (error) {
      console.error("Error during logout:", error);
    }
  };

  const loginWithEmail = async (email: string, pass: string) => {
    setLoading(true);
    try {
      await firebaseLoginWithEmail(email, pass);
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const registerWithEmail = async (email: string, pass: string) => {
    setLoading(true);
    try {
      await firebaseRegisterWithEmail(email, pass);
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const linkGoogle = async () => {
    if (!user) return;
    try {
      await linkWithPopup(user, googleProvider);
      // Force user update in state
      setUser({ ...masterAuth.currentUser! });
    } catch (error) {
      console.error("Link Google error:", error);
      throw error;
    }
  };

  const unlinkGoogle = async () => {
    if (!user) return;
    try {
      await unlink(user, GoogleAuthProvider.PROVIDER_ID);
      setUser({ ...masterAuth.currentUser! });
    } catch (error) {
      console.error("Unlink Google error:", error);
      throw error;
    }
  };

  const sendResetEmail = async (email: string) => {
    try {
      await sendPasswordResetEmail(masterAuth, email);
    } catch (error) {
      console.error("Reset Email Error:", error);
      throw error;
    }
  };

  const updateMyPassword = async (newPass: string) => {
    if (!masterAuth.currentUser) return;
    try {
      await updatePassword(masterAuth.currentUser, newPass);
    } catch (error) {
      console.error("Update Password Error:", error);
      throw error;
    }
  };

  const syncGymStats = useCallback(async (stats: { studentCount: number }) => {
    if (!user?.email || isSuperAdmin) return;
    const licenseId = user.email.toLowerCase().trim();
    try {
      await setDoc(doc(masterDb, 'licenses', licenseId), {
        stats: {
          studentCount: stats.studentCount,
          lastSync: serverTimestamp()
        }
      }, { merge: true });
    } catch (e) {
      console.error("Master sync error:", e);
    }
  }, [user?.email, isSuperAdmin]);

  return (
    <AuthContext.Provider value={{ 
      user, 
      currentUser,
      currentTenant,
      loading: loading || licenseLoading, 
      role, 
      permissions, 
      isApproved: isApprovedFinal, 
      isAdmin, 
      isSuperAdmin,
      isReceptionist: role === 'receptionist', 
      isProfessor: role === 'professor', 
      isCheckInTablet,
      licenseStatus,
      gymInfo,
      activeGymSlug: gymSlug,
      academyPlan,
      websiteBuilderEnabled,
      tenantDb,
      masterDb,
      tenantId,
      enterAcademy,
      exitAcademy,
      logout,
      loginWithEmail,
      registerWithEmail,
      linkGoogle,
      unlinkGoogle,
      sendResetEmail,
      updateMyPassword,
      syncGymStats
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
