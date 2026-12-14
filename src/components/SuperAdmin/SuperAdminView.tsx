import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ShieldCheck,
  Plus,
  Search,
  Edit2,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
  Database,
  Building2,
  Mail,
  Trash2,
  Lock,
  Unlock,
  Copy,
  Info,
  Globe,
  LogIn,
  LogOut,
  Sun,
  Moon,
  Users,
  ArrowLeft,
  LayoutTemplate,
  ToggleLeft,
  ToggleRight
} from 'lucide-react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc
} from 'firebase/firestore';
import { BOOTSTRAP_SUPER_ADMIN_EMAILS, useAuth } from '../../contexts/AuthContext';
import { cn } from '../../utils/formatters';
import { useLicenses } from '../../application/hooks/useLicenses';
import { authService } from '../../application/services/AuthService';
import { ensureDefaultAcademyLicense } from '../../infrastructure/firebase/seed';
import { WebsiteBuilderView } from '../WebsiteBuilder/WebsiteBuilderView';
import { normalizeDomainHost } from '../../infrastructure/firebase/domainMappings';

interface SuperAdminViewProps {
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  isDarkMode = false,
  onToggleDarkMode
}) => {
  const { user, masterDb, sendResetEmail, enterAcademy, logout } = useAuth();
  const {
    licenses,
    loading,
    saveLicense,
    deleteLicense,
    updateLicenseStatus,
    updateFirebaseConfig
  } = useLicenses();

  const [cmsSection, setCmsSection] = useState<'academies' | 'superadmins'>('academies');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [builderLicenseId, setBuilderLicenseId] = useState<string | null>(null);

  // CMS Super Admins state
  const [dynamicSuperAdmins, setDynamicSuperAdmins] = useState<any[]>([]);
  const [superAdminsLoading, setSuperAdminsLoading] = useState(true);
  const [superAdminSearch, setSuperAdminSearch] = useState('');
  const [isSuperAdminModalOpen, setIsSuperAdminModalOpen] = useState(false);
  const [editingSuperAdminEmail, setEditingSuperAdminEmail] = useState<string | null>(null);
  const [superAdminForm, setSuperAdminForm] = useState({
    name: '',
    email: '',
    password: '',
    active: true
  });
  const [deleteSuperAdminEmail, setDeleteSuperAdminEmail] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    academyName: '',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
    plan: 'pro',
    websiteBuilderEnabled: true,
    customDomain: '',
    expiresAt: format(new Date(new Date().setFullYear(new Date().getFullYear() + 1)), 'yyyy-MM-dd')
  });

  const [isEditing, setIsEditing] = useState(false);
  const [editingLicenseId, setEditingLicenseId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const activeBuilderLicense = useMemo(
    () => (builderLicenseId ? licenses.find((l) => l.id === builderLicenseId) || null : null),
    [builderLicenseId, licenses]
  );

  // Ensure the primary/current academy is auto-registered in the CMS catalog
  useEffect(() => {
    if (!loading && user?.email) {
      const hasDefault = licenses.some(
        (l) => l.id === 'default_gym' || l.tenantId === 'default_gym'
      );
      if (!hasDefault) {
        ensureDefaultAcademyLicense(masterDb, user.email);
      }
    }
  }, [loading, licenses, masterDb, user?.email]);

  // Keep every academy's tenants/{tid} doc synchronized with its CMS license
  const syncedTenantKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (loading || licenses.length === 0) return;
    let cancelled = false;

    const syncTenants = async () => {
      for (const lic of licenses) {
        if (cancelled) break;
        const tid = lic.tenantId || lic.slug || lic.id;
        if (!tid) continue;
        const expectedBuilder = lic.websiteBuilderEnabled !== false;
        const expectedSlug = lic.slug || tid;
        const expectedPlan = lic.plan || 'basic';
        const expectedStatus = lic.status || 'active';
        const cacheKey = `${tid}:${expectedBuilder}:${expectedSlug}:${expectedPlan}:${expectedStatus}`;
        if (syncedTenantKeysRef.current.has(cacheKey)) continue;
        syncedTenantKeysRef.current.add(cacheKey);

        try {
          const tenantRef = doc(masterDb, 'tenants', tid);
          const tenantSnap = await getDoc(tenantRef);
          if (cancelled) break;
          const tData = tenantSnap.exists() ? tenantSnap.data() : null;
          if (
            !tData ||
            tData.websiteBuilderEnabled !== expectedBuilder ||
            tData.slug !== expectedSlug ||
            tData.plan !== expectedPlan ||
            tData.status !== expectedStatus
          ) {
            await setDoc(
              tenantRef,
              {
                id: tid,
                ...(lic.academyName ? { name: lic.academyName } : {}),
                slug: expectedSlug,
                plan: expectedPlan,
                status: expectedStatus,
                websiteBuilderEnabled: expectedBuilder,
                updatedAt: serverTimestamp()
              },
              { merge: true }
            );
          }
        } catch {
          // ignore transient sync failure
        }
      }
    };

    syncTenants();
    return () => {
      cancelled = true;
    };
  }, [loading, licenses, masterDb]);

  // Subscribe to CMS-configured Super Admins
  useEffect(() => {
    setSuperAdminsLoading(true);
    const unsub = onSnapshot(
      collection(masterDb, 'super_admins'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data()
        }));
        setDynamicSuperAdmins(list);
        setSuperAdminsLoading(false);
      },
      (err) => {
        console.error('Erro ao carregar Super Admins:', err);
        setSuperAdminsLoading(false);
      }
    );
    return () => unsub();
  }, [masterDb]);

  const combinedSuperAdmins = useMemo(() => {
    const bootstrapSet = new Set(BOOTSTRAP_SUPER_ADMIN_EMAILS.map((e) => e.toLowerCase()));
    const map = new Map<string, any>();

    BOOTSTRAP_SUPER_ADMIN_EMAILS.forEach((email) => {
      const normalized = email.toLowerCase();
      map.set(normalized, {
        id: normalized,
        email: normalized,
        name: normalized.split('@')[0],
        active: true,
        isBootstrap: true,
        addedBy: 'Sistema'
      });
    });

    dynamicSuperAdmins.forEach((item) => {
      const normalized = (item.email || item.id || '').toLowerCase().trim();
      if (!normalized) return;
      if (bootstrapSet.has(normalized)) {
        const prev = map.get(normalized);
        map.set(normalized, {
          ...prev,
          name: item.name || prev?.name,
          isBootstrap: true,
          active: true
        });
      } else {
        map.set(normalized, {
          ...item,
          id: normalized,
          email: normalized,
          active: item.active !== false,
          isBootstrap: false
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.isBootstrap && !b.isBootstrap) return -1;
      if (!a.isBootstrap && b.isBootstrap) return 1;
      return (a.email || '').localeCompare(b.email || '');
    });
  }, [dynamicSuperAdmins]);

  const filteredSuperAdmins = useMemo(() => {
    const q = superAdminSearch.toLowerCase().trim();
    if (!q) return combinedSuperAdmins;
    return combinedSuperAdmins.filter(
      (sa) =>
        sa.name?.toLowerCase().includes(q) ||
        sa.email?.toLowerCase().includes(q)
    );
  }, [combinedSuperAdmins, superAdminSearch]);

  const handleSaveSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = superAdminForm.email.toLowerCase().trim();
    const trimmedName = superAdminForm.name.trim();
    if (!normalizedEmail || !trimmedName) {
      toast.error('Preencha nome e e-mail.');
      return;
    }

    const loadingToast = toast.loading(
      editingSuperAdminEmail ? 'Atualizando Super Admin...' : 'Adicionando Super Admin...'
    );
    try {
      if (!editingSuperAdminEmail && superAdminForm.password) {
        if (superAdminForm.password.length < 6) {
          toast.error('A senha inicial deve ter no mínimo 6 caracteres.', { id: loadingToast });
          return;
        }
        try {
          await authService.createUserWithoutLogout(normalizedEmail, superAdminForm.password);
        } catch (authErr: any) {
          if (authErr.code === 'auth/email-already-in-use') {
            toast.error(
              'Este e-mail já possui conta no sistema. A senha existente foi mantida.',
              { duration: 5000 }
            );
          } else {
            toast.error('Erro ao criar conta de acesso: ' + authErr.message, {
              id: loadingToast
            });
            return;
          }
        }
      }

      const existingRecord = dynamicSuperAdmins.find(
        (d) => (d.email || d.id || '').toLowerCase() === normalizedEmail
      );

      const payload: Record<string, any> = {
        email: normalizedEmail,
        name: trimmedName,
        active: BOOTSTRAP_SUPER_ADMIN_EMAILS.includes(normalizedEmail)
          ? true
          : superAdminForm.active,
        addedBy:
          existingRecord?.addedBy || (user?.email || 'cms').toLowerCase().trim(),
        updatedAt: serverTimestamp()
      };

      if (!existingRecord) {
        payload.createdAt = serverTimestamp();
      } else if (existingRecord.createdAt) {
        payload.createdAt = existingRecord.createdAt;
      }

      await setDoc(doc(masterDb, 'super_admins', normalizedEmail), payload, {
        merge: true
      });

      toast.success(
        editingSuperAdminEmail
          ? 'Super Admin atualizado!'
          : 'Super Admin configurado no CMS!',
        { id: loadingToast }
      );
      setIsSuperAdminModalOpen(false);
      setEditingSuperAdminEmail(null);
      setSuperAdminForm({ name: '', email: '', password: '', active: true });
    } catch (err: any) {
      console.error('Erro ao salvar Super Admin:', err);
      toast.error('Erro ao salvar Super Admin: ' + (err?.message || 'Permissão negada'), {
        id: loadingToast
      });
    }
  };

  const handleToggleSuperAdminStatus = async (item: any) => {
    if (item.isBootstrap) {
      toast.error('Contas Super Admin principais não podem ser desativadas.');
      return;
    }
    if (item.email === user?.email?.toLowerCase().trim()) {
      toast.error('Você não pode desativar sua própria conta ativa no CMS.');
      return;
    }
    try {
      const nextActive = !item.active;
      const payload: Record<string, any> = {
        email: item.email,
        name: item.name || item.email.split('@')[0],
        active: nextActive,
        addedBy: item.addedBy || (user?.email || 'cms').toLowerCase().trim(),
        updatedAt: serverTimestamp()
      };
      if (item.createdAt) {
        payload.createdAt = item.createdAt;
      }
      await setDoc(doc(masterDb, 'super_admins', item.email), payload, { merge: true });
      toast.success(
        nextActive
          ? `${item.email} reativado como Super Admin!`
          : `${item.email} desativado do CMS.`
      );
    } catch (err: any) {
      toast.error('Erro ao atualizar status: ' + (err?.message || 'Permissão negada'));
    }
  };

  const confirmDeleteSuperAdmin = async () => {
    if (!deleteSuperAdminEmail) return;
    try {
      await deleteDoc(doc(masterDb, 'super_admins', deleteSuperAdminEmail));
      toast.success('Super Admin removido do CMS.');
      setDeleteSuperAdminEmail(null);
    } catch (err: any) {
      toast.error('Erro ao remover Super Admin: ' + (err?.message || 'Permissão negada'));
    }
  };

  const filteredLicenses = useMemo(() => {
    return licenses.filter((l) => {
      const matchesSearch =
        l.academyName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        l.ownerEmail?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        l.slug?.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus =
        statusFilter === 'all' ? true : (l.status || 'active') === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [licenses, searchTerm, statusFilter]);

  const totalStudentsNetwork = useMemo(
    () => licenses.reduce((acc, l) => acc + (Number(l.stats?.studentCount) || 0), 0),
    [licenses]
  );

  const expiringCount = useMemo(
    () =>
      licenses.filter(
        (l) =>
          l.expiresAt?.seconds &&
          new Date(l.expiresAt.seconds * 1000) < new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      ).length,
    [licenses]
  );

  const handleDeleteClick = (license: any) => {
    if (license.isDefaultAcademy || license.id === 'default_gym') {
      toast.error('A unidade principal do sistema não pode ser removida.');
      return;
    }
    setDeleteConfirmId(license.id);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmId) return;
    try {
      await deleteLicense(deleteConfirmId);
      setDeleteConfirmId(null);
    } catch (err) {
      console.error('Delete error:', err);
    }
  };

  const handleCreateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const loadingToast = toast.loading(
      isEditing ? 'Atualizando academia...' : 'Cadastrando academia e conta de acesso...'
    );
    try {
      const email = formData.ownerEmail.toLowerCase().trim();

      if (formData.ownerPassword) {
        try {
          await authService.createUserWithoutLogout(email, formData.ownerPassword);
        } catch (authErr: any) {
          if (authErr.code === 'auth/email-already-in-use') {
            toast.error(
              'Este e-mail já possui conta no sistema. A senha definida aqui não substituiu a existente.',
              { duration: 6000 }
            );
          } else {
            console.error('Auth creation error:', authErr);
            if (!isEditing) {
              toast.error('Erro ao criar conta de acesso: ' + authErr.message, {
                id: loadingToast
              });
              return;
            }
          }
        }
      }

      const generatedSlug = formData.academyName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

      const existingLicense = isEditing
        ? licenses.find((l) => l.id === editingLicenseId)
        : null;

      const resolvedSlug = existingLicense?.slug || generatedSlug || `academia-${Date.now()}`;
      const resolvedTenantId = existingLicense?.tenantId || resolvedSlug;

      const licenseData: any = {
        academyName: formData.academyName.trim(),
        ownerName: formData.ownerName.trim(),
        ownerEmail: email,
        slug: resolvedSlug,
        tenantId: resolvedTenantId,
        plan: formData.plan,
        websiteBuilderEnabled: formData.websiteBuilderEnabled,
        customDomain: normalizeDomainHost(formData.customDomain),
        status: existingLicense?.status || 'active',
        expiresAt: new Date(formData.expiresAt)
      };

      if (!isEditing) {
        licenseData.createdAt = new Date();
      }

      const licenseId = isEditing && editingLicenseId ? editingLicenseId : email;
      await saveLicense(licenseId, licenseData);

      toast.success(isEditing ? 'Academia atualizada!' : 'Academia cadastrada com sucesso!', {
        id: loadingToast
      });
      setIsModalOpen(false);
      setIsEditing(false);
      setEditingLicenseId(null);
      setFormData({
        academyName: '',
        ownerName: '',
        ownerEmail: '',
        ownerPassword: '',
        plan: 'pro',
        websiteBuilderEnabled: true,
        customDomain: '',
        expiresAt: format(new Date(new Date().setFullYear(new Date().getFullYear() + 1)), 'yyyy-MM-dd')
      });
    } catch (err) {
      console.error('Save license error:', err);
      toast.error('Erro ao salvar academia.', { id: loadingToast });
    }
  };

  const handleEditClick = (license: any) => {
    setIsEditing(true);
    setEditingLicenseId(license.id);
    setFormData({
      academyName: license.academyName || '',
      ownerName: license.ownerName || '',
      ownerEmail: license.ownerEmail || '',
      ownerPassword: '',
      plan: license.plan || 'enterprise',
      websiteBuilderEnabled: license.websiteBuilderEnabled !== false,
      customDomain: license.customDomain || '',
      expiresAt: license.expiresAt?.seconds
        ? format(new Date(license.expiresAt.seconds * 1000), 'yyyy-MM-dd')
        : format(new Date(new Date().setFullYear(new Date().getFullYear() + 1)), 'yyyy-MM-dd')
    });
    setIsModalOpen(true);
  };

  const toggleWebsiteBuilder = async (license: any) => {
    try {
      const nextEnabled = license.websiteBuilderEnabled === false;
      await saveLicense(license.id, { websiteBuilderEnabled: nextEnabled });
      toast.success(
        nextEnabled
          ? `Construtor de Site ativado para ${license.academyName}!`
          : `Construtor de Site removido de ${license.academyName}.`
      );
    } catch {
      // handled in hook
    }
  };

  const toggleLicenseStatus = async (license: any) => {
    try {
      const newStatus = license.status === 'active' ? 'blocked' : 'active';
      await updateLicenseStatus(license.id, newStatus);
      toast.success(`Academia ${newStatus === 'active' ? 'ativada' : 'bloqueada'}!`);
    } catch {
      // handled in hook
    }
  };

  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [editingLicense, setEditingLicense] = useState<any>(null);
  const [configFormData, setConfigFormData] = useState({
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: ''
  });

  const handleOpenConfig = (license: any) => {
    setEditingLicense(license);
    const existingConfig = license.externalFirebaseConfig || {};
    setConfigFormData({
      apiKey: existingConfig.apiKey || '',
      authDomain: existingConfig.authDomain || '',
      projectId: existingConfig.projectId || '',
      storageBucket: existingConfig.storageBucket || '',
      messagingSenderId: existingConfig.messagingSenderId || '',
      appId: existingConfig.appId || ''
    });
    setIsConfigModalOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLicense) return;

    try {
      await updateFirebaseConfig(editingLicense.id, configFormData);
      toast.success('Configuração de banco de dados atualizada!');
      setIsConfigModalOpen(false);
    } catch {
      // handled in hook
    }
  };

  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);

  const securityRules = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}`;

  const copyRules = () => {
    navigator.clipboard.writeText(securityRules);
    toast.success('Regras copiadas!');
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Dedicated Top Bar for Super Admin CMS Session */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md">
        <div className="max-w-[1400px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
                DojoSync CMS
              </span>
            </div>

            {!activeBuilderLicense && (
              <nav className="hidden md:flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCmsSection('academies')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                    cmsSection === 'academies'
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  )}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Academias
                </button>
                <button
                  type="button"
                  onClick={() => setCmsSection('superadmins')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                    cmsSection === 'superadmins'
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  )}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Super Admins ({combinedSuperAdmins.filter((s) => s.active).length})
                </button>
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                title="Alternar tema"
              >
                {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsSupportModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              Central Técnica
            </button>

            {cmsSection === 'superadmins' && !activeBuilderLicense ? (
              <button
                type="button"
                onClick={() => {
                  setEditingSuperAdminEmail(null);
                  setSuperAdminForm({ name: '', email: '', password: '', active: true });
                  setIsSuperAdminModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Novo Super Admin
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setEditingLicenseId(null);
                  setFormData({
                    academyName: '',
                    ownerName: '',
                    ownerEmail: '',
                    ownerPassword: '',
                    plan: 'pro',
                    websiteBuilderEnabled: true,
                    customDomain: '',
                    expiresAt: format(
                      new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
                      'yyyy-MM-dd'
                    )
                  });
                  setIsModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Nova Academia
              </button>
            )}

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors whitespace-nowrap shrink-0"
              title={user?.email || 'Sair'}
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {activeBuilderLicense ? (
        <main className="max-w-[1440px] mx-auto px-5 sm:px-8 py-6 space-y-6">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setBuilderLicenseId(null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Voltar às Academias
              </button>
              <div className="min-w-0">
                <p className="text-xs text-zinc-500">
                  Editor do Super Administrador · {activeBuilderLicense.slug || activeBuilderLicense.tenantId}
                </p>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white truncate">
                  {activeBuilderLicense.academyName}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => toggleWebsiteBuilder(activeBuilderLicense)}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0',
                  activeBuilderLicense.websiteBuilderEnabled !== false
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                )}
              >
                {activeBuilderLicense.websiteBuilderEnabled !== false ? (
                  <>
                    <ToggleRight className="w-4 h-4" /> Construtor Liberado no Painel do Cliente
                  </>
                ) : (
                  <>
                    <ToggleLeft className="w-4 h-4" /> Construtor Removido do Painel do Cliente
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  enterAcademy(activeBuilderLicense.slug || activeBuilderLicense.id.split('@')[0])
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Acessar Painel da Unidade
              </button>
            </div>
          </div>

          <WebsiteBuilderView
            targetAcademy={{
              licenseId: activeBuilderLicense.id,
              tenantId:
                activeBuilderLicense.tenantId ||
                activeBuilderLicense.slug ||
                activeBuilderLicense.id,
              slug:
                activeBuilderLicense.slug ||
                activeBuilderLicense.tenantId ||
                activeBuilderLicense.id.split('@')[0],
              name: activeBuilderLicense.academyName,
              plan:
                activeBuilderLicense.plan === 'pro' ||
                activeBuilderLicense.plan === 'enterprise' ||
                activeBuilderLicense.plan === 'basic'
                  ? activeBuilderLicense.plan
                  : 'basic',
              customDomain: activeBuilderLicense.customDomain || '',
              websiteBuilderEnabled: activeBuilderLicense.websiteBuilderEnabled !== false
            }}
          />
        </main>
      ) : cmsSection === 'superadmins' ? (
      <main className="max-w-[1400px] mx-auto px-5 sm:px-8 py-8 space-y-8">
        <div className="flex md:hidden items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg self-start w-fit">
          <button
            type="button"
            onClick={() => setCmsSection('academies')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-zinc-600 dark:text-zinc-400"
          >
            <Building2 className="w-3.5 h-3.5" />
            Academias
          </button>
          <button
            type="button"
            onClick={() => setCmsSection('superadmins')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Super Admins
          </button>
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Sessão Super Administrador · {user?.email}
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Usuários Super Admin
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Gerencie quem possui acesso ao CMS da plataforma, cadastro de academias e construtor global.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Total Super Admins
              </p>
              <p className="text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {combinedSuperAdmins.length}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Ativos no CMS
              </p>
              <p className="text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {combinedSuperAdmins.filter((s) => s.active).length}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Configurados pelo CMS
              </p>
              <p className="text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {combinedSuperAdmins.filter((s) => !s.isBootstrap).length}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600">
              <Users className="w-5 h-5" />
            </div>
          </div>
        </div>

        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Contas com acesso ao DojoSync CMS
            </p>
            <div className="relative w-full sm:w-80">
              <Search className="absolute w-4 h-4 text-zinc-400 left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar nome ou e-mail..."
                className="w-full pl-10 pr-4 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm outline-none focus:border-zinc-900 dark:focus:border-white"
                value={superAdminSearch}
                onChange={(e) => setSuperAdminSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-50/60 dark:bg-zinc-950/30">
                  <th className="px-6 py-3.5">Super Administrador</th>
                  <th className="px-6 py-3.5">Origem</th>
                  <th className="px-6 py-3.5">Adicionado por</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {superAdminsLoading && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-sm text-zinc-500">
                      Carregando Super Admins...
                    </td>
                  </tr>
                )}

                {!superAdminsLoading &&
                  filteredSuperAdmins.map((sa) => {
                    const isSelf = sa.email === user?.email?.toLowerCase().trim();
                    return (
                      <tr
                        key={sa.email}
                        className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors text-sm"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 flex items-center justify-center font-bold text-xs uppercase shrink-0">
                              {(sa.name || sa.email).slice(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-zinc-900 dark:text-white truncate">
                                {sa.name} {isSelf && <span className="text-xs text-emerald-600 font-medium">· Você</span>}
                              </p>
                              <p className="text-xs text-zinc-500 truncate">{sa.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                          {sa.isBootstrap ? 'Principal · Protegido' : 'Configurado no CMS'}
                        </td>
                        <td className="px-6 py-4 text-xs text-zinc-500">
                          {sa.addedBy || 'Sistema'}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 text-xs font-medium',
                              sa.active ? 'text-emerald-600' : 'text-rose-600'
                            )}
                          >
                            {sa.active ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Ativo
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" /> Inativo
                              </>
                            )}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSuperAdminEmail(sa.email);
                                setSuperAdminForm({
                                  name: sa.name || '',
                                  email: sa.email,
                                  password: '',
                                  active: sa.active !== false
                                });
                                setIsSuperAdminModalOpen(true);
                              }}
                              className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                              title="Editar nome"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await sendResetEmail(sa.email);
                                  toast.success(`E-mail de redefinição enviado para ${sa.email}!`);
                                } catch {
                                  toast.error('Erro ao enviar redefinição de senha.');
                                }
                              }}
                              className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                              title="Enviar redefinição de senha"
                            >
                              <Mail className="w-4 h-4" />
                            </button>

                            {!sa.isBootstrap && !isSelf && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSuperAdminStatus(sa)}
                                  className={cn(
                                    'p-2 rounded-lg transition-colors',
                                    sa.active
                                      ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                      : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                  )}
                                  title={sa.active ? 'Desativar acesso CMS' : 'Reativar acesso CMS'}
                                >
                                  {sa.active ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteSuperAdminEmail(sa.email)}
                                  className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors"
                                  title="Remover Super Admin"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                {!superAdminsLoading && filteredSuperAdmins.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-sm text-zinc-500">
                      Nenhum Super Admin encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      ) : (
      <main className="max-w-[1400px] mx-auto px-5 sm:px-8 py-8 space-y-8">
        <div className="flex md:hidden items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg self-start w-fit">
          <button
            type="button"
            onClick={() => setCmsSection('academies')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm"
          >
            <Building2 className="w-3.5 h-3.5" />
            Academias
          </button>
          <button
            type="button"
            onClick={() => setCmsSection('superadmins')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-zinc-600 dark:text-zinc-400"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Super Admins ({combinedSuperAdmins.filter((s) => s.active).length})
          </button>
        </div>

        {/* Intro Heading */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Sessão Super Administrador · {user?.email}
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Academias Cadastradas
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Selecione uma academia para abrir o painel de gestão completo ou administre planos,
              licenças e sites.
            </p>
          </div>
        </div>

        {/* Clean 3-KPI Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Academias Ativas
              </p>
              <p className="text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {licenses.filter((l) => l.status !== 'blocked').length}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Alunos na Rede
              </p>
              <p className="text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {totalStudentsNetwork}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
              <Users className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Bloqueadas / Vencendo em 30d
              </p>
              <p className="text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {licenses.filter((l) => l.status === 'blocked').length} · {expiringCount}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600">
              <Clock className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Academies Directory Table */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg self-start">
              {(
                [
                  { id: 'all', label: `Todas (${licenses.length})` },
                  {
                    id: 'active',
                    label: `Ativas (${licenses.filter((l) => l.status !== 'blocked').length})`
                  },
                  {
                    id: 'blocked',
                    label: `Bloqueadas (${licenses.filter((l) => l.status === 'blocked').length})`
                  }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0',
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="absolute w-4 h-4 text-zinc-400 left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar academia, slug ou e-mail..."
                className="w-full pl-10 pr-4 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm outline-none focus:border-zinc-900 dark:focus:border-white"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-50/60 dark:bg-zinc-950/30">
                  <th className="px-6 py-3.5">Academia / Domínio</th>
                  <th className="px-6 py-3.5 text-right">Alunos</th>
                  <th className="px-6 py-3.5">Plano</th>
                  <th className="px-6 py-3.5">Construtor de Site</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Expira em</th>
                  <th className="px-6 py-3.5">Banco</th>
                  <th className="px-6 py-3.5 text-right">Acesso & Gestão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {loading && (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-sm text-zinc-500">
                      Carregando academias cadastradas...
                    </td>
                  </tr>
                )}

                {!loading &&
                  filteredLicenses.map((license) => {
                    const resolvedSlug = license.slug || license.id.split('@')[0];
                    const gymLink = `${window.location.origin}/?gym=${resolvedSlug}`;
                    const siteLink = `${window.location.origin}/?site=${resolvedSlug}`;
                    const normalizedDomain = normalizeDomainHost(license.customDomain);
                    const builderEnabled = license.websiteBuilderEnabled !== false;
                    const studentCount = Number(license.stats?.studentCount) || 0;
                    const isBlocked = license.status === 'blocked';
                    const isMain = Boolean(
                      license.isDefaultAcademy || license.id === 'default_gym'
                    );

                    return (
                      <tr
                        key={license.id}
                        className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors text-sm"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-zinc-100 dark:bg-zinc-800 rounded-lg flex items-center justify-center text-zinc-500 overflow-hidden shrink-0">
                              {license.branding?.logoUrl ? (
                                <img
                                  src={license.branding.logoUrl}
                                  className="w-full h-full object-cover"
                                  alt=""
                                />
                              ) : (
                                <Building2 className="w-5 h-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="font-semibold text-zinc-900 dark:text-white truncate">
                                  {license.academyName}
                                </p>
                                {isMain && (
                                  <span className="text-xs text-emerald-600 font-medium">
                                    · Unidade Principal
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-zinc-500 truncate">
                                {license.ownerEmail} · <span className="font-mono">{resolvedSlug}</span>
                              </p>
                              {normalizedDomain && (
                                <p className="text-xs text-emerald-600 font-mono truncate">
                                  {normalizedDomain}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-6 py-4 text-right font-mono tabular-nums font-semibold">
                          {studentCount}
                        </td>

                        <td className="px-6 py-4">
                          <span className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                            {license.plan || 'basic'}
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          <button
                            type="button"
                            onClick={() => toggleWebsiteBuilder(license)}
                            className={cn(
                              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap',
                              builderEnabled
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'border-zinc-200 bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                            )}
                            title={
                              builderEnabled
                                ? 'Clique para remover o construtor desta academia'
                                : 'Clique para adicionar o construtor para esta academia'
                            }
                          >
                            {builderEnabled ? (
                              <>
                                <ToggleRight className="w-3.5 h-3.5" /> Ativo
                              </>
                            ) : (
                              <>
                                <ToggleLeft className="w-3.5 h-3.5" /> Removido
                              </>
                            )}
                          </button>
                        </td>

                        <td className="px-6 py-4">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 text-xs font-medium',
                              isBlocked ? 'text-rose-600' : 'text-emerald-600'
                            )}
                          >
                            {isBlocked ? (
                              <>
                                <Lock className="w-3.5 h-3.5" /> Bloqueada
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Ativa
                              </>
                            )}
                          </span>
                        </td>

                        <td className="px-6 py-4 font-mono tabular-nums text-xs text-zinc-500">
                          {license.expiresAt?.seconds
                            ? format(new Date(license.expiresAt.seconds * 1000), 'dd/MM/yyyy')
                            : 'Vitalícia'}
                        </td>

                        <td className="px-6 py-4">
                          <button
                            type="button"
                            onClick={() => handleOpenConfig(license)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                          >
                            <Database className="w-3.5 h-3.5" />
                            {license.externalFirebaseConfig?.apiKey ? 'Externo' : 'Sistema Master'}
                          </button>
                        </td>

                        <td className="px-6 py-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => enterAcademy(resolvedSlug)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                            >
                              <LogIn className="w-3.5 h-3.5" />
                              Acessar Academia
                            </button>

                            <button
                              type="button"
                              onClick={() => setBuilderLicenseId(license.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                              title="Abrir Construtor de Site no CMS"
                            >
                              <LayoutTemplate className="w-3.5 h-3.5" />
                              Site
                            </button>

                            <a
                              href={
                                normalizedDomain
                                  ? `${window.location.origin}/?domain=${normalizedDomain}`
                                  : siteLink
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                              title={
                                normalizedDomain
                                  ? `Simular domínio ${normalizedDomain}`
                                  : 'Abrir Site Público (?site)'
                              }
                            >
                              <Globe className="w-4 h-4" />
                            </a>

                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(
                                  normalizedDomain ? `https://${normalizedDomain}` : gymLink
                                );
                                toast.success(
                                  normalizedDomain
                                    ? 'Domínio da academia copiado!'
                                    : 'Link de acesso da unidade copiado!'
                                );
                              }}
                              className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                              title={
                                normalizedDomain
                                  ? `Copiar https://${normalizedDomain}`
                                  : 'Copiar Link do Painel (?gym)'
                              }
                            >
                              <Copy className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleEditClick(license)}
                              className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                              title="Editar Academia e Plano"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleLicenseStatus(license)}
                              className={cn(
                                'p-2 rounded-lg transition-colors',
                                isBlocked
                                  ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                  : 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                              )}
                              title={isBlocked ? 'Reativar Academia' : 'Bloquear Acesso'}
                            >
                              {isBlocked ? (
                                <Unlock className="w-4 h-4" />
                              ) : (
                                <Lock className="w-4 h-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={async () => {
                                if (
                                  window.confirm(
                                    `Enviar e-mail de redefinição de senha para ${license.ownerEmail}?`
                                  )
                                ) {
                                  try {
                                    await sendResetEmail(license.ownerEmail);
                                    toast.success('E-mail de redefinição enviado!');
                                  } catch {
                                    toast.error('Erro ao enviar e-mail.');
                                  }
                                }
                              }}
                              className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                              title="Enviar Redefinição de Senha"
                            >
                              <Mail className="w-4 h-4" />
                            </button>

                            {!isMain && (
                              <button
                                type="button"
                                onClick={() => handleDeleteClick(license)}
                                className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors"
                                title="Excluir Licença"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                {!loading && filteredLicenses.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-6 py-16 text-center text-sm text-zinc-500">
                      Nenhuma academia encontrada com esse filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      )}

      {/* Modal Nova / Editar Academia */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            onClick={() => {
              setIsModalOpen(false);
              setIsEditing(false);
            }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 sm:p-8 text-left space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                {isEditing ? 'Editar Academia' : 'Cadastrar Nova Academia'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  setIsEditing(false);
                }}
                className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateLicense} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Nome da Academia
                </label>
                <input
                  required
                  type="text"
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm outline-none focus:border-zinc-900"
                  value={formData.academyName}
                  onChange={(e) => setFormData({ ...formData, academyName: e.target.value })}
                  placeholder="Ex: Dojo Central"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Responsável
                  </label>
                  <input
                    required
                    type="text"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm outline-none"
                    value={formData.ownerName}
                    onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
                    placeholder="Nome completo"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    E-mail (Login da Unidade)
                  </label>
                  <input
                    required
                    type="email"
                    disabled={isEditing}
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm outline-none disabled:opacity-50"
                    value={formData.ownerEmail}
                    onChange={(e) => setFormData({ ...formData, ownerEmail: e.target.value })}
                    placeholder="email@academia.com"
                  />
                </div>
              </div>

              {!isEditing && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Senha Inicial (opcional se usar Google)
                  </label>
                  <input
                    type="text"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm font-mono outline-none"
                    value={formData.ownerPassword}
                    onChange={(e) => setFormData({ ...formData, ownerPassword: e.target.value })}
                    placeholder="Mínimo 6 caracteres"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Plano (define gestão e site)
                  </label>
                  <select
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm font-medium outline-none"
                    value={formData.plan}
                    onChange={(e) => setFormData({ ...formData, plan: e.target.value })}
                  >
                    <option value="basic">Basic</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Expiração da Licença
                  </label>
                  <input
                    type="date"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm font-mono outline-none"
                    value={formData.expiresAt}
                    onChange={(e) => setFormData({ ...formData, expiresAt: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Domínio Próprio do Cliente (opcional)
                </label>
                <input
                  type="text"
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm font-mono outline-none"
                  value={formData.customDomain}
                  onChange={(e) => setFormData({ ...formData, customDomain: e.target.value })}
                  placeholder="www.academiacliente.com.br"
                />
                <p className="text-xs text-zinc-500">
                  Quando apontado para esta plataforma, professores e alunos acessam o site e o painel direto por este domínio.
                </p>
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 cursor-pointer">
                <div>
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Liberar Construtor de Site para o cliente
                  </p>
                  <p className="text-xs text-zinc-500">
                    Você sempre poderá editar no CMS mesmo se ocultar do painel da academia.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={formData.websiteBuilderEnabled}
                  onChange={(e) =>
                    setFormData({ ...formData, websiteBuilderEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-zinc-900"
                />
              </label>

              <button
                type="submit"
                className="w-full py-3 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-semibold text-sm rounded-lg hover:opacity-90 transition-opacity"
              >
                {isEditing ? 'Salvar Alterações' : 'Cadastrar e Liberar Academia'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmação de Exclusão */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <div
            onClick={() => setDeleteConfirmId(null)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">Excluir Licença?</h2>
            <p className="text-sm text-zinc-500">
              Esta ação removerá o acesso administrativo desta academia no CMS.
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={confirmDelete}
                className="w-full py-2.5 bg-rose-600 text-white font-semibold text-sm rounded-lg hover:bg-rose-700"
              >
                Sim, Excluir
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="w-full py-2.5 border border-zinc-200 dark:border-zinc-700 text-sm font-medium rounded-lg"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Configuração Firebase Externo */}
      {isConfigModalOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div
            onClick={() => setIsConfigModalOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                  Firebase Externo (Opcional)
                </h2>
                <p className="text-xs text-zinc-500">{editingLicense?.academyName}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsConfigModalOpen(false)}
                className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="grid grid-cols-2 gap-4">
              {Object.keys(configFormData).map((key) => (
                <div
                  key={key}
                  className={cn(
                    'space-y-1',
                    key === 'apiKey' || key === 'authDomain' ? 'col-span-2' : ''
                  )}
                >
                  <label className="text-xs font-medium text-zinc-500">{key}</label>
                  <input
                    required
                    type="text"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg font-mono text-xs outline-none"
                    value={(configFormData as any)[key]}
                    onChange={(e) =>
                      setConfigFormData({ ...configFormData, [key]: e.target.value })
                    }
                  />
                </div>
              ))}

              <div className="col-span-2 pt-2">
                <button
                  type="submit"
                  className="w-full py-3 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-semibold text-sm rounded-lg"
                >
                  Salvar Configuração
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Suporte Técnico */}
      {isSupportModalOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div
            onClick={() => setIsSupportModalOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Central Técnica</h2>
                <p className="text-xs text-zinc-500">
                  Configurações para unidades que utilizam banco Firebase próprio
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSupportModalOpen(false)}
                className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Regras do Firestore (Banco Externo)
                  </h3>
                  <button
                    type="button"
                    onClick={copyRules}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 rounded-lg text-xs font-semibold"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copiar
                  </button>
                </div>
                <pre className="p-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-mono text-zinc-600 dark:text-zinc-400 overflow-x-auto">
                  {securityRules}
                </pre>
                <div className="p-3.5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl flex gap-3">
                  <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <p className="text-xs text-blue-800 dark:text-blue-200 leading-relaxed">
                    Para academias que usam o banco padrão da plataforma, nenhuma configuração
                    externa é necessária.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Domínio Autorizado
                </h3>
                <div className="p-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl flex items-center justify-between">
                  <code className="text-xs font-mono">{window.location.hostname}</code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(window.location.hostname);
                      toast.success('Domínio copiado!');
                    }}
                    className="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal Novo / Editar Super Admin */}
      {isSuperAdminModalOpen && (
        <div className="fixed inset-0 z-[105] flex items-center justify-center p-4">
          <div
            onClick={() => {
              setIsSuperAdminModalOpen(false);
              setEditingSuperAdminEmail(null);
            }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 sm:p-8 text-left space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                  {editingSuperAdminEmail ? 'Editar Super Admin' : 'Novo Super Admin'}
                </h2>
                <p className="text-xs text-zinc-500">
                  Acesso completo ao CMS de academias e construtor global
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsSuperAdminModalOpen(false);
                  setEditingSuperAdminEmail(null);
                }}
                className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSuperAdmin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Nome Completo
                </label>
                <input
                  required
                  type="text"
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm outline-none focus:border-zinc-900"
                  value={superAdminForm.name}
                  onChange={(e) => setSuperAdminForm({ ...superAdminForm, name: e.target.value })}
                  placeholder="Ex: João Silva"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  E-mail de Acesso (Google ou Senha)
                </label>
                <input
                  required
                  type="email"
                  disabled={!!editingSuperAdminEmail}
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm outline-none disabled:opacity-50"
                  value={superAdminForm.email}
                  onChange={(e) => setSuperAdminForm({ ...superAdminForm, email: e.target.value })}
                  placeholder="admin@dojosync.com"
                />
              </div>

              {!editingSuperAdminEmail && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Senha Inicial (opcional se usar Google)
                  </label>
                  <input
                    type="text"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm font-mono outline-none"
                    value={superAdminForm.password}
                    onChange={(e) =>
                      setSuperAdminForm({ ...superAdminForm, password: e.target.value })
                    }
                    placeholder="Mínimo 6 caracteres"
                  />
                </div>
              )}

              {!BOOTSTRAP_SUPER_ADMIN_EMAILS.includes(superAdminForm.email.toLowerCase().trim()) &&
                superAdminForm.email.toLowerCase().trim() !== user?.email?.toLowerCase().trim() && (
                  <label className="flex items-center justify-between p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Acesso ativo ao CMS
                      </p>
                      <p className="text-xs text-zinc-500">
                        Permite entrar no painel global DojoSync CMS.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={superAdminForm.active}
                      onChange={(e) =>
                        setSuperAdminForm({ ...superAdminForm, active: e.target.checked })
                      }
                      className="w-4 h-4 accent-zinc-900"
                    />
                  </label>
                )}

              <button
                type="submit"
                className="w-full py-3 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-semibold text-sm rounded-lg hover:opacity-90 transition-opacity"
              >
                {editingSuperAdminEmail ? 'Salvar Alterações' : 'Salvar Super Admin'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Remoção de Super Admin */}
      {deleteSuperAdminEmail && (
        <div className="fixed inset-0 z-[115] flex items-center justify-center p-4">
          <div
            onClick={() => setDeleteSuperAdminEmail(null)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              Remover Super Admin?
            </h2>
            <p className="text-sm text-zinc-500">
              {deleteSuperAdminEmail} perderá imediatamente o acesso ao DojoSync CMS.
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={confirmDeleteSuperAdmin}
                className="w-full py-2.5 bg-rose-600 text-white font-semibold text-sm rounded-lg hover:bg-rose-700"
              >
                Sim, Remover
              </button>
              <button
                type="button"
                onClick={() => setDeleteSuperAdminEmail(null)}
                className="w-full py-2.5 border border-zinc-200 dark:border-zinc-700 text-sm font-medium rounded-lg"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
