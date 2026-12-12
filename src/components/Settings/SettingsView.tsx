import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Edit2, 
  Trash2, 
  Upload, 
  X, 
  AlertCircle, 
  Download, 
  Database,
  Shield,
  Palette,
  Layout as LayoutIcon,
  FileJson,
  Package,
  CreditCard,
  User as UserIcon,
  ShieldCheck,
  Link,
  Check,
  Image as ImageIcon,
  Cloud,
  Link2,
  FolderSync,
  FolderOpen,
  RefreshCw,
  Search
} from 'lucide-react';
import { parseGoogleDriveUrl } from '../../utils/googleDriveHelper';
import {
  connectGoogleDrive,
  getDriveAccessToken,
  subscribeDriveTokenState,
  listDriveFolders,
  listDriveFolderImages,
  getDriveFolderMetadata,
  DriveFolderItem
} from '../../services/googleDriveService';
import { useAuth } from '../../contexts/AuthContext';
import { cn, normalizeBeltName } from '../../utils/formatters';
import { compressImage } from '../../utils/imageCompressor';
import { Logo } from '../ui/Logo';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import * as XLSX from 'xlsx';
import { useBelts } from '../../application/hooks/useBelts';
import { useBeltCategories } from '../../application/hooks/useBeltCategories';
import { useSettings } from '../../application/hooks/useSettings';
import { useBackups } from '../../application/hooks/useBackups';

interface SettingsViewProps {
  allData?: {
    students: any[];
    payments: any[];
    sales: any[];
    expenses: any[];
    products: any[];
    checkIns: any[];
    evaluations: any[];
    plans: any[];
    instructors: any[];
  };
}

export const SettingsView = ({ allData }: SettingsViewProps) => {
  const [activeSubTab, setActiveSubTab] = useState('belts');
  const [isGeneratingBackupLocal, setIsGeneratingBackupLocal] = useState(false);
  
  const { belts, saveBelt, deleteBelt } = useBelts();
  const { categories: beltCategories, saveCategory: saveBeltCategory, deleteCategory: deleteBeltCategory } = useBeltCategories();
  const { settings, secrets, updateSettings, updateSecrets } = useSettings();
  const { backups, loading: backupsLoading, error: backupsError, saveBackup, getBackupContent } = useBackups();
  const [backupActionError, setBackupActionError] = useState<string | null>(null);
  const autoBackupAttemptedRef = React.useRef(false);

  const [newCategoryName, setNewCategoryName] = useState('');

  // Belts State
  const [isBeltModalOpen, setIsBeltModalOpen] = useState(false);
  const [beltForm, setBeltForm] = useState<{
    name: string;
    color: string;
    color2: string;
    categories: string[];
    category: string;
    order: number;
  }>({ 
    name: '', 
    color: '#000000', 
    color2: '', 
    categories: ['Adulto'],
    category: 'Adulto', 
    order: 0 
  });
  const [editingBelt, setEditingBelt] = useState<any>(null);

  const [logoPreview, setLogoPreview] = useState<string | null>(settings?.logoUrl || null);
  const [isSavingLogo, setIsSavingLogo] = useState(false);
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    stripePublicKey: settings?.stripePublicKey || '',
    stripeSecretKey: secrets?.stripeSecretKey || '',
    mercadoPagoPublicKey: settings?.mercadoPagoPublicKey || '',
    mercadoPagoAccessToken: secrets?.mercadoPagoAccessToken || '',
    paymentProvider: settings?.paymentProvider || 'None'
  });

  const [isSavingIntegrations, setIsSavingIntegrations] = useState(false);
  const [gympassForm, setGympassForm] = useState({
    clientId: secrets?.gympassClientId || '',
    clientSecret: secrets?.gympassClientSecret || ''
  });

  const { isAdmin, user, linkGoogle, unlinkGoogle } = useAuth();

  useEffect(() => {
    if (settings || secrets) {
      if (settings?.logoUrl) setLogoPreview(settings.logoUrl);
      setPaymentForm({
        stripePublicKey: settings?.stripePublicKey || '',
        stripeSecretKey: secrets?.stripeSecretKey || '',
        mercadoPagoPublicKey: settings?.mercadoPagoPublicKey || '',
        mercadoPagoAccessToken: secrets?.mercadoPagoAccessToken || '',
        paymentProvider: settings?.paymentProvider || 'None'
      });
      setGympassForm({
        clientId: secrets?.gympassClientId || '',
        clientSecret: secrets?.gympassClientSecret || ''
      });
    }
  }, [settings, secrets]);

  const [trainingPhotos, setTrainingPhotos] = useState<any[]>([]);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const trainingPhotosInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings?.trainingPhotos && Array.isArray(settings.trainingPhotos)) {
      setTrainingPhotos(settings.trainingPhotos);
    }
  }, [settings?.trainingPhotos]);

  const handleTrainingPhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingPhotos(true);
    const toastId = toast.loading(`Comprimindo e salvando ${files.length} foto(s)...`);
    try {
      const newItems: any[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const compressed = await compressImage(file, 1600, 0.82);
        newItems.push({
          id: `custom_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          url: compressed,
          title: file.name.replace(/\.[^/.]+$/, "").substring(0, 30) || 'Treino GFTeam',
          subtitle: 'Foto da Academia',
          isCustom: true
        });
      }
      const updated = [...trainingPhotos, ...newItems];
      setTrainingPhotos(updated);
      await updateSettings({ trainingPhotos: updated });
      toast.success(`${newItems.length} foto(s) do treino adicionada(s) ao protetor de tela!`, { id: toastId });
    } catch (err: any) {
      toast.error("Erro ao salvar fotos do treino.", { id: toastId });
    } finally {
      setIsUploadingPhotos(false);
      if (trainingPhotosInputRef.current) trainingPhotosInputRef.current.value = '';
    }
  };

  const handleRemoveTrainingPhoto = async (id: string) => {
    const updated = trainingPhotos.filter(p => p.id !== id);
    setTrainingPhotos(updated);
    try {
      await updateSettings({ trainingPhotos: updated });
      toast.success("Foto removida do protetor de tela.");
    } catch {
      toast.error("Erro ao remover foto.");
    }
  };

  // Google Drive photo link & automated folder sync state & handlers
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [driveUrlInput, setDriveUrlInput] = useState('');
  const [driveTitleInput, setDriveTitleInput] = useState('');

  const [hasDriveToken, setHasDriveToken] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [isSyncingDriveFolder, setIsSyncingDriveFolder] = useState(false);
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState(false);
  const [driveFolders, setDriveFolders] = useState<DriveFolderItem[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [folderSearchQuery, setFolderSearchQuery] = useState('');
  const [manualFolderInput, setManualFolderInput] = useState('');
  const [confirmUnlinkFolder, setConfirmUnlinkFolder] = useState(false);

  const driveFolderConfig = settings?.driveFolderConfig || null;

  useEffect(() => {
    return subscribeDriveTokenState(setHasDriveToken);
  }, []);

  const syncDriveFolderById = async (folderId: string, providedName?: string, silent: boolean = false) => {
    const token = getDriveAccessToken();
    if (!token) {
      if (!silent) toast.error('Conecte sua conta Google Drive primeiro.');
      return;
    }

    setIsSyncingDriveFolder(true);
    const toastId = silent ? undefined : toast.loading('Sincronizando fotos da pasta do Google Drive...');
    try {
      let folderName = providedName;
      let folderShared = true;
      try {
        const meta = await getDriveFolderMetadata(folderId, token);
        folderName = meta.name || folderName || 'Pasta do Treino';
        folderShared = Boolean(meta.shared);
      } catch {
        folderName = folderName || 'Pasta do Treino';
      }

      const driveImages = await listDriveFolderImages(folderId, token, folderName);

      // Preserve manual / local photos while replacing previous automated folder sync entries
      const nonFolderPhotos = (trainingPhotos || []).filter((p: any) => !p.isDriveFolderSync);
      const updatedPhotos = [...driveImages, ...nonFolderPhotos];

      setTrainingPhotos(updatedPhotos);
      await updateSettings({
        trainingPhotos: updatedPhotos,
        driveFolderConfig: {
          folderId,
          folderName,
          autoSync: true,
          lastSyncAt: new Date().toISOString(),
          photoCount: driveImages.length,
          folderShared
        }
      });

      setIsFolderPickerOpen(false);
      setManualFolderInput('');

      if (!silent) {
        if (driveImages.length === 0) {
          toast.success(`Pasta "${folderName}" vinculada, mas nenhuma imagem foi encontrada nela ainda.`, { id: toastId });
        } else {
          toast.success(`${driveImages.length} foto(s) sincronizada(s) da pasta "${folderName}"!`, { id: toastId });
        }
      }
    } catch (err: any) {
      console.error('Erro ao sincronizar pasta do Drive:', err);
      if (!silent) {
        toast.error(err?.message || 'Erro ao sincronizar pasta do Google Drive.', { id: toastId });
      }
    } finally {
      setIsSyncingDriveFolder(false);
    }
  };

  // Auto-sync Drive folder silently when Admin enters Settings with an active Drive token
  const autoSyncedFolderRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (
      hasDriveToken &&
      driveFolderConfig?.folderId &&
      driveFolderConfig?.autoSync &&
      autoSyncedFolderRef.current !== driveFolderConfig.folderId
    ) {
      autoSyncedFolderRef.current = driveFolderConfig.folderId;
      syncDriveFolderById(driveFolderConfig.folderId, driveFolderConfig.folderName, true);
    }
  }, [hasDriveToken, driveFolderConfig?.folderId, driveFolderConfig?.autoSync]);

  const handleConnectGoogleDrive = async () => {
    setIsConnectingDrive(true);
    try {
      const { accessToken } = await connectGoogleDrive();
      toast.success('Google Drive conectado com sucesso!');
      // Open folder picker immediately after connecting if no folder is configured yet
      if (driveFolderConfig?.folderId) {
        await syncDriveFolderById(driveFolderConfig.folderId, driveFolderConfig.folderName, false);
      } else {
        setIsFolderPickerOpen(true);
        setIsLoadingFolders(true);
        try {
          const folders = await listDriveFolders(accessToken);
          setDriveFolders(folders);
        } finally {
          setIsLoadingFolders(false);
        }
      }
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') {
        toast('Autorização cancelada.');
      } else {
        toast.error(err?.message || 'Não foi possível conectar ao Google Drive.');
      }
    } finally {
      setIsConnectingDrive(false);
    }
  };

  const handleLoadDriveFolders = async (search?: string) => {
    const token = getDriveAccessToken();
    if (!token) {
      toast.error('Conecte sua conta Google Drive primeiro.');
      return;
    }
    setIsFolderPickerOpen(true);
    setIsLoadingFolders(true);
    try {
      const folders = await listDriveFolders(token, search);
      setDriveFolders(folders);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao listar pastas do Google Drive.');
    } finally {
      setIsLoadingFolders(false);
    }
  };

  const handleLinkManualFolderUrl = async () => {
    const raw = manualFolderInput.trim();
    if (!raw) return;

    const parsed = parseGoogleDriveUrl(raw);
    let folderId = parsed.isFolder && parsed.fileId ? parsed.fileId : '';
    if (!folderId && /^[a-zA-Z0-9_-]{15,}$/.test(raw)) {
      folderId = raw;
    }

    if (!folderId) {
      toast.error('Cole o link de uma pasta do Google Drive (ex: https://drive.google.com/drive/folders/...).');
      return;
    }

    await syncDriveFolderById(folderId);
  };

  const handleUnlinkDriveFolder = async () => {
    const nonFolderPhotos = (trainingPhotos || []).filter((p: any) => !p.isDriveFolderSync);
    setTrainingPhotos(nonFolderPhotos);
    setConfirmUnlinkFolder(false);
    try {
      await updateSettings({
        trainingPhotos: nonFolderPhotos,
        driveFolderConfig: null
      });
      toast.success('Pasta do Google Drive desvinculada.');
    } catch {
      toast.error('Erro ao desvincular pasta.');
    }
  };

  const handleAddDriveLink = async () => {
    const raw = driveUrlInput.trim();
    if (!raw) {
      toast.error('Cole um link válido do Google Drive.');
      return;
    }

    const parsed = parseGoogleDriveUrl(raw);
    if (!parsed.isValid) {
      toast.error(parsed.error || 'Link do Google Drive inválido.');
      return;
    }

    if (parsed.isFolder && parsed.fileId) {
      if (hasDriveToken) {
        setIsDriveModalOpen(false);
        await syncDriveFolderById(parsed.fileId);
        return;
      }
      toast.error('Para pastas completas, use o painel "Modo Pasta Automatizada" acima e conecte sua conta Google.');
      return;
    }

    const newItem = {
      id: `drive_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      url: parsed.directImageUrl!,
      title: driveTitleInput.trim() || 'Foto Google Drive',
      subtitle: 'Google Drive CDN',
      isCustom: true,
      isDrive: true,
      originalDriveUrl: raw
    };

    const updated = [...trainingPhotos, newItem];
    setTrainingPhotos(updated);

    try {
      await updateSettings({ trainingPhotos: updated });
      toast.success('Foto do Google Drive vinculada! Consumo zero de armazenamento do banco.');
      setDriveUrlInput('');
      setDriveTitleInput('');
      setIsDriveModalOpen(false);
    } catch {
      toast.error('Erro ao salvar foto do Google Drive.');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Limit to 1MB to avoid Firestore document size limits with base64
    if (file.size > 1024 * 1024) {
      toast.error("A imagem deve ter menos de 1MB");
      return;
    }

    setIsSavingLogo(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64String = reader.result as string;
      try {
        await updateSettings({
          logoUrl: base64String,
        });
        setLogoPreview(base64String);
        toast.success("Logo atualizada com sucesso!");
      } catch (error) {
        console.error("Error saving logo:", error);
        toast.error("Erro ao salvar logo.");
      } finally {
        setIsSavingLogo(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const closeBeltModal = () => {
    setIsBeltModalOpen(false);
    setEditingBelt(null);
  };

  const handleSaveBelt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const dataToSave = {
        ...beltForm,
        category: beltForm.categories.join(' / ') || 'Adulto',
        categories: beltForm.categories
      };
      await saveBelt(editingBelt?.id || null, dataToSave);
      closeBeltModal();
    } catch (error) {
      // toast.error is handled in the hook
    }
  };

  const handleSavePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPayment(true);
    try {
      // Split public and private
      const publicData = {
        stripePublicKey: paymentForm.stripePublicKey,
        mercadoPagoPublicKey: paymentForm.mercadoPagoPublicKey,
        paymentProvider: paymentForm.paymentProvider as any,
      };
      
      const privateData = {
        stripeSecretKey: paymentForm.stripeSecretKey,
        mercadoPagoAccessToken: paymentForm.mercadoPagoAccessToken,
      };

      await Promise.all([
        updateSettings(publicData),
        updateSecrets(privateData)
      ]);

      toast.success("Configurações de pagamento atualizadas!");
    } catch (error) {
      console.error("Error saving payment settings:", error);
      toast.error("Erro ao salvar configurações de pagamento.");
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleSaveGympassSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingIntegrations(true);
    try {
      const privateData = {
        gympassClientId: gympassForm.clientId,
        gympassClientSecret: gympassForm.clientSecret,
      };

      await updateSecrets(privateData);
      toast.success("Configurações do Gympass atualizadas!");
    } catch (error) {
      console.error("Error saving Gympass settings:", error);
      toast.error("Erro ao salvar configurações do Gympass.");
    } finally {
      setIsSavingIntegrations(false);
    }
  };

  const sanitizeForCloudBackup = (raw: any) => {
    const cleanValue = (val: any): any => {
      if (val === null || val === undefined) return val;
      if (typeof val === 'string') {
        if (val.startsWith('data:image/') && val.length > 4096) {
          return '[imagem_base64_omitida_na_nuvem]';
        }
        return val;
      }
      if (typeof val !== 'object') return val;
      if (val instanceof Date) return val.toISOString();
      if (typeof val.toDate === 'function') {
        try { return val.toDate().toISOString(); } catch { return String(val); }
      }
      if (typeof val.seconds === 'number') {
        return new Date(val.seconds * 1000).toISOString();
      }
      if (Array.isArray(val)) {
        return val.map(cleanValue);
      }
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(val)) {
        if (v !== undefined) {
          out[k] = cleanValue(v);
        }
      }
      return out;
    };
    return cleanValue(raw);
  };

  const handleCloudBackup = async (type: 'Manual' | 'Automatic' = 'Manual') => {
    if (!allData) {
      if (type === 'Manual') toast.error('Nenhum dado carregado para backup.');
      return;
    }
    setIsGeneratingBackupLocal(true);
    setBackupActionError(null);
    const loadingToast = type === 'Manual' ? toast.loading("Gerando backup na nuvem...") : null;

    try {
      const sanitized = sanitizeForCloudBackup(allData);
      const backupData = JSON.stringify(sanitized);
      const fileName = `OssManager_Backup_${new Date().toISOString().replace(/:/g, '-')}.json`;

      await saveBackup({
        fileName,
        size: new Blob([backupData]).size,
        type,
        collections: Object.keys(allData),
        data: backupData
      });

      if (loadingToast) toast.success("Backup salvo na nuvem!", { id: loadingToast });
    } catch (error: any) {
      console.error("Backup error:", error);
      const msg = error?.message || 'Erro desconhecido ao salvar backup.';
      setBackupActionError(msg);
      if (loadingToast) toast.error(`Erro ao salvar backup: ${msg}`, { id: loadingToast });
    } finally {
      setIsGeneratingBackupLocal(false);
    }
  };

  // Automatic backup check (waits for backups query to settle, runs once per session)
  useEffect(() => {
    if (activeSubTab !== 'data' || backupsLoading || autoBackupAttemptedRef.current || !allData) {
      return;
    }

    const lastAutomatic = backups.find(b => b.type === 'Automatic');
    const lastMs = lastAutomatic?.createdAt?.toDate
      ? lastAutomatic.createdAt.toDate().getTime()
      : (lastAutomatic ? Date.now() : 0);

    const shouldBackup = !lastAutomatic || (Date.now() - lastMs > 24 * 60 * 60 * 1000);

    if (shouldBackup && !isGeneratingBackupLocal) {
      autoBackupAttemptedRef.current = true;
      handleCloudBackup('Automatic');
    } else if (lastAutomatic) {
      autoBackupAttemptedRef.current = true;
    }
  }, [activeSubTab, backupsLoading, backups, allData, isGeneratingBackupLocal]);

  const handleExportAllData = () => {
    if (!allData) {
      toast.error("Dados ainda não carregados.");
      return;
    }
    try {
      const wb = XLSX.utils.book_new();
      let sheetCount = 0;

      Object.entries(allData).forEach(([name, data]) => {
        if (Array.isArray(data) && data.length > 0) {
          const sanitizedRows = data.map(item => {
            const newItem: Record<string, any> = {};
            Object.entries(item || {}).forEach(([key, val]: [string, any]) => {
              if (val === undefined || val === null) {
                newItem[key] = '';
              } else if (typeof val?.toDate === 'function') {
                try { newItem[key] = val.toDate().toLocaleString(); } catch { newItem[key] = ''; }
              } else if (typeof val?.seconds === 'number') {
                newItem[key] = new Date(val.seconds * 1000).toLocaleString();
              } else if (val instanceof Date) {
                newItem[key] = val.toLocaleString();
              } else if (typeof val === 'string') {
                if (val.startsWith('data:image/')) {
                  newItem[key] = '[Imagem Base64]';
                } else {
                  newItem[key] = val.length > 32000 ? `${val.slice(0, 32000)}...` : val;
                }
              } else if (Array.isArray(val) || typeof val === 'object') {
                if (key === 'faceDescriptor') {
                  newItem[key] = '[Biometria Facial]';
                } else {
                  const str = JSON.stringify(val);
                  newItem[key] = str.length > 32000 ? `${str.slice(0, 32000)}...` : str;
                }
              } else {
                newItem[key] = val;
              }
            });
            return newItem;
          });

          const ws = XLSX.utils.json_to_sheet(sanitizedRows);
          XLSX.utils.book_append_sheet(wb, ws, (name.charAt(0).toUpperCase() + name.slice(1)).slice(0, 31));
          sheetCount += 1;
        }
      });

      if (sheetCount === 0) {
        toast.error("Não há registros nas tabelas para exportar.");
        return;
      }

      XLSX.writeFile(wb, `OssManager_Backup_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success("Exportação concluída!");
    } catch (error) {
      console.error("Export error:", error);
      toast.error("Erro ao exportar dados para Excel.");
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-black text-black dark:text-white italic uppercase tracking-tighter">Configurações</h1>
          <p className="text-gray-500 dark:text-gray-400 font-medium">Gerencie as definições do sistema.</p>
        </div>
      </header>

      <div className="flex gap-4 border-b border-gray-100 dark:border-white/5 pb-4 overflow-x-auto">
        {[
          { id: 'belts', label: 'Faixas', icon: Shield },
          { id: 'logo', label: 'Identidade & Protetor', icon: Palette },
          { id: 'payments', label: 'Pagamentos', icon: CreditCard },
          { id: 'integrations', label: 'Integrações', icon: Package },
          { id: 'data', label: 'Dados & Backup', icon: Database },
          { id: 'account', label: 'Minha Conta', icon: UserIcon }
        ].map(tab => (
          <button 
            key={tab.id}
            onClick={() => setActiveSubTab(tab.id)}
            className={cn(
              "flex items-center gap-2 px-6 py-2 rounded-xl font-bold text-sm transition-all whitespace-nowrap",
              activeSubTab === tab.id 
                ? "bg-black text-white dark:bg-white dark:text-black shadow-lg" 
                : "text-gray-400 dark:text-gray-500 hover:bg-gray-50 dark:hover:bg-white/5"
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {activeSubTab === 'belts' && (
        <div className="space-y-6">
          {/* Section 1: Gerenciamento de Categorias de Faixa */}
          <div className="bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-white/5">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Shield className="w-5 h-5 text-amber-500" />
                  Categorias de Faixa
                </h3>
                <p className="text-xs text-gray-400 dark:text-gray-500">
                  Gerencie as categorias de alunos/faixas da sua academia. Ao criar uma faixa, você pode associá-la a uma ou mais destas categorias.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Nova categoria..."
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (newCategoryName.trim()) {
                        saveBeltCategory(null, newCategoryName);
                        setNewCategoryName('');
                      }
                    }
                  }}
                  className="px-4 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newCategoryName.trim()) {
                      saveBeltCategory(null, newCategoryName);
                      setNewCategoryName('');
                    } else {
                      toast.error("Digite o nome da categoria");
                    }
                  }}
                  className="px-4 py-2 bg-black text-white dark:bg-white dark:text-black font-bold rounded-xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all text-xs flex items-center gap-1.5 shrink-0 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {beltCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="group flex items-center gap-2 px-3.5 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20 rounded-2xl text-xs font-bold text-gray-800 dark:text-gray-200 transition-all"
                >
                  <span>{cat.name}</span>
                  <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => {
                        const name = window.prompt("Editar nome da categoria:", cat.name);
                        if (name && name.trim()) {
                          saveBeltCategory(cat.id, name.trim());
                        }
                      }}
                      className="p-1 text-gray-400 hover:text-black dark:hover:text-white hover:bg-gray-200/60 dark:hover:bg-white/10 rounded-md transition-colors"
                      title="Editar Categoria"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Excluir a categoria "${cat.name}"?`)) {
                          deleteBeltCategory(cat.id);
                        }
                      }}
                      className="p-1 text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors"
                      title="Excluir Categoria"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: Lista de Faixas Cadastradas */}
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">Faixas Cadastradas</h2>
            <button 
              onClick={() => { 
                setEditingBelt(null); 
                const defaultCat = beltCategories[0]?.name || 'Adulto';
                setBeltForm({
                  name: '',
                  color: '#000000',
                  color2: '',
                  categories: [defaultCat],
                  category: defaultCat,
                  order: belts.length
                });
                setIsBeltModalOpen(true); 
              }}
              className="px-4 py-2 bg-black text-white dark:bg-white dark:text-black font-bold rounded-xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all shadow-md text-sm"
            >
              Nova Faixa
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {belts.map((belt, index) => {
              const categoriesList: string[] = Array.isArray(belt.categories) && belt.categories.length > 0
                ? belt.categories
                : (belt.category ? belt.category.split('/').map((c: string) => c.trim()).filter(Boolean) : ['Adulto']);

              return (
                <div key={`settings-belt-${belt.id}-${index}`} className="p-6 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] shadow-sm flex items-center justify-between group">
                  <div className="flex items-center gap-4 min-w-0">
                    <div 
                      className="w-12 h-12 rounded-2xl shadow-inner border border-gray-100 dark:border-white/10 overflow-hidden relative shrink-0" 
                      style={{ backgroundColor: belt.color }}
                    >
                      {belt.color2 && (
                        <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${belt.color} 50%, ${belt.color2} 50%)` }} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 dark:text-white truncate">{normalizeBeltName(belt.name)}</p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {categoriesList.map((cat, cIdx) => (
                          <span key={cIdx} className="px-2 py-0.5 bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-400 text-[9px] font-black uppercase rounded-md tracking-wider">
                            {cat}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    <button 
                      onClick={() => { 
                        setEditingBelt(belt); 
                        let initialCategories: string[] = [];
                        if (Array.isArray(belt.categories) && belt.categories.length > 0) {
                          initialCategories = belt.categories;
                        } else if (belt.category) {
                          if (belt.category === 'Ambas' || belt.category === 'Ambas / Todas') {
                            initialCategories = beltCategories.map(c => c.name);
                          } else if (belt.category.includes('/')) {
                            initialCategories = belt.category.split('/').map((c: string) => c.trim()).filter(Boolean);
                          } else {
                            initialCategories = [belt.category];
                          }
                        } else {
                          initialCategories = [beltCategories[0]?.name || 'Adulto'];
                        }
                        setBeltForm({
                          name: belt.name || '',
                          color: belt.color || '#000000',
                          color2: belt.color2 || '',
                          categories: initialCategories,
                          category: initialCategories.join(' / '),
                          order: belt.order || 0
                        });
                        setIsBeltModalOpen(true); 
                      }}
                      className="p-1.5 text-gray-400 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg transition-all"
                      title="Editar faixa"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={async () => {
                        if (window.confirm(`Deseja realmente excluir a faixa "${belt.name}"?`)) {
                          await deleteBelt(belt.id);
                        }
                      }}
                      className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-all"
                      title="Excluir faixa"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeSubTab === 'logo' && (
        <div className="max-w-4xl space-y-8">
          {/* Logo da Academia */}
          <div className="p-8 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] shadow-sm space-y-6">
            <div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Palette className="w-5 h-5 text-red-600" />
                Logo da Academia
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">Personalize a identidade visual exibida no sistema e na tela de check-in.</p>
            </div>
            <div className="flex flex-col items-center justify-center p-12 border-2 border-dashed border-gray-100 dark:border-white/10 rounded-[32px] bg-gray-50/50 dark:bg-white/2 relative">
              {isSavingLogo && (
                <div className="absolute inset-0 z-10 bg-white/60 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center rounded-[32px]">
                  <div className="w-8 h-8 border-4 border-black dark:border-white border-t-transparent rounded-full animate-spin" />
                </div>
              )}
              <div className="relative group">
                <div className="max-h-48 rounded-2xl shadow-lg overflow-hidden bg-white dark:bg-zinc-800 p-4">
                  <Logo customSrc={logoPreview} size="md" />
                </div>
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl flex items-center justify-center">
                  <label className="cursor-pointer p-4 bg-white dark:bg-zinc-800 rounded-full shadow-xl hover:scale-110 transition-transform">
                    <Upload className="w-6 h-6 text-gray-900 dark:text-white" />
                    <input type="file" className="hidden" accept="image/*" onChange={handleLogoUpload} disabled={isSavingLogo} />
                  </label>
                </div>
              </div>
              <p className="mt-4 text-xs text-gray-400">Passe o mouse ou toque para alterar o logotipo (PNG ou JPG recomendado)</p>
            </div>
          </div>

          {/* Fotos do Treino para o Protetor de Tela do Tablet */}
          <div className="p-8 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-red-600" />
                  Fotos do Treino (Protetor de Tela do Tablet)
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Adicione fotos reais das aulas, graduações e tatame para passar no tablet quando estiver ocioso.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={trainingPhotosInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleTrainingPhotosUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => setIsDriveModalOpen(true)}
                  className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-600/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
                  title="Vincular foto hospedada no Google Drive (consumo zero do banco)"
                >
                  <Cloud className="w-4 h-4" />
                  <span>Link do Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => trainingPhotosInputRef.current?.click()}
                  disabled={isUploadingPhotos}
                  className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl font-bold text-sm shadow-lg shadow-red-600/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
                >
                  {isUploadingPhotos ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Otimizando & Enviando...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>Upload de Arquivo</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Modo Pasta Automatizada (Google Drive API) */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-500/10 via-indigo-500/5 to-transparent border border-blue-500/20 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <FolderSync className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-gray-900 dark:text-white">
                        Modo Pasta Automatizada (Google Drive)
                      </h3>
                      {driveFolderConfig?.folderId && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold">
                          <Check className="w-3 h-3" /> Ativo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5 leading-relaxed">
                      Escolha uma pasta do Google Drive e todas as fotos adicionadas nela serão sincronizadas automaticamente para o tablet — com <strong>0% de uso</strong> da cota de imagens do banco.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {!hasDriveToken ? (
                    <button
                      type="button"
                      onClick={handleConnectGoogleDrive}
                      disabled={isConnectingDrive}
                      className="gsi-material-button inline-flex items-center gap-3 px-4 py-2.5 bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 rounded-xl font-medium text-sm shadow-sm transition-all disabled:opacity-60"
                    >
                      <div className="w-5 h-5 shrink-0">
                        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                          <path fill="none" d="M0 0h48v48H0z" />
                        </svg>
                      </div>
                      <span>{isConnectingDrive ? 'Conectando...' : 'Sign in with Google'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleLoadDriveFolders()}
                        className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-md transition-all"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>{driveFolderConfig?.folderId ? 'Trocar Pasta' : 'Escolher Pasta do Drive'}</span>
                      </button>

                      {driveFolderConfig?.folderId && (
                        <button
                          type="button"
                          onClick={() => syncDriveFolderById(driveFolderConfig.folderId, driveFolderConfig.folderName, false)}
                          disabled={isSyncingDriveFolder}
                          className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-md transition-all"
                        >
                          <RefreshCw className={cn("w-4 h-4", isSyncingDriveFolder && "animate-spin")} />
                          <span>{isSyncingDriveFolder ? 'Sincronizando...' : 'Sincronizar Agora'}</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {driveFolderConfig?.folderId && (
                <div className="p-3.5 rounded-xl bg-white/70 dark:bg-black/30 border border-blue-500/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-blue-500" />
                      <span>Pasta vinculada: {driveFolderConfig.folderName || driveFolderConfig.folderId}</span>
                    </p>
                    <p className="text-gray-500 dark:text-gray-400 text-[11px]">
                      {driveFolderConfig.photoCount ?? 0} foto(s) sincronizada(s)
                      {driveFolderConfig.lastSyncAt && ` • Última sincronização: ${format(new Date(driveFolderConfig.lastSyncAt), 'dd/MM/yyyy HH:mm')}`}
                    </p>
                    {driveFolderConfig.folderShared === false && (
                      <p className="text-amber-600 dark:text-amber-400 text-[11px] font-semibold pt-1">
                        Dica: Compartilhe esta pasta no Google Drive como "Qualquer pessoa com o link pode ver" para que o tablet exiba todas as imagens mesmo sem login Google no balcão.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setConfirmUnlinkFolder(true)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-500/10 transition-colors self-start sm:self-center"
                  >
                    Desvincular Pasta
                  </button>
                </div>
              )}

              {confirmUnlinkFolder && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <span className="text-rose-700 dark:text-rose-300 font-semibold">
                    Deseja desvincular a pasta "{driveFolderConfig?.folderName}" e remover suas fotos sincronizadas do protetor de tela?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmUnlinkFolder(false)}
                      className="px-3 py-1.5 rounded-lg bg-white/60 dark:bg-white/10 font-bold text-gray-700 dark:text-gray-200"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleUnlinkDriveFolder}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700"
                    >
                      Confirmar Desvínculo
                    </button>
                  </div>
                </div>
              )}

              {/* Seletor de Pasta do Google Drive */}
              {isFolderPickerOpen && hasDriveToken && (
                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-950 border border-blue-500/30 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-blue-500" />
                      Selecione uma Pasta do seu Google Drive
                    </h4>
                    <button
                      type="button"
                      onClick={() => setIsFolderPickerOpen(false)}
                      className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Busca nas pastas */}
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Buscar pasta pelo nome..."
                        value={folderSearchQuery}
                        onChange={(e) => setFolderSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleLoadDriveFolders(folderSearchQuery);
                          }
                        }}
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-zinc-900 text-xs text-gray-900 dark:text-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleLoadDriveFolders(folderSearchQuery)}
                      className="px-4 py-2 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-black text-xs font-bold"
                    >
                      Buscar
                    </button>
                  </div>

                  {isLoadingFolders ? (
                    <div className="py-6 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-blue-500" />
                      <span>Carregando suas pastas do Google Drive...</span>
                    </div>
                  ) : driveFolders.length > 0 ? (
                    <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                      {driveFolders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          disabled={isSyncingDriveFolder}
                          onClick={() => syncDriveFolderById(folder.id, folder.name, false)}
                          className={cn(
                            "p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 hover:border-blue-500 hover:bg-blue-500/5",
                            driveFolderConfig?.folderId === folder.id
                              ? "border-emerald-500 bg-emerald-500/5"
                              : "border-gray-200 dark:border-white/10"
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FolderOpen className="w-4 h-4 text-blue-500 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-gray-900 dark:text-white truncate">{folder.name}</p>
                              <p className="text-[10px] text-gray-400">
                                {folder.shared ? 'Compartilhada' : 'Privada'}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 shrink-0">
                            Selecionar
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500 text-center py-4">
                      Nenhuma pasta encontrada. Você também pode colar o link da pasta abaixo.
                    </p>
                  )}

                  {/* Colar link direto da pasta */}
                  <div className="pt-2 border-t border-gray-100 dark:border-white/10 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Ou cole o link da pasta: https://drive.google.com/drive/folders/..."
                      value={manualFolderInput}
                      onChange={(e) => setManualFolderInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-zinc-900 text-xs text-gray-900 dark:text-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleLinkManualFolderUrl}
                      disabled={!manualFolderInput.trim() || isSyncingDriveFolder}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shrink-0"
                    >
                      Vincular Link da Pasta
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Dica de compressão e Google Drive */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-700 dark:text-blue-300 flex items-start gap-3">
                <Cloud className="w-4 h-4 mt-0.5 shrink-0 text-blue-500" />
                <div>
                  <span className="font-bold">Google Drive (0% de banco):</span> Fotos vinculadas pelo Google Drive não ocupam espaço na cota do Firebase. Armazena apenas a URL leve do CDN de alta velocidade do Google.
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-600 dark:text-amber-400 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold">Compressão Automática:</span> Fotos enviadas por arquivo são redimensionadas no navegador antes do upload para garantir imagens leves em Full HD.
                </div>
              </div>
            </div>

            {/* Grid de Fotos */}
            {trainingPhotos && trainingPhotos.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {trainingPhotos.map((photo, idx) => (
                  <div
                    key={photo.id || idx}
                    className="group relative aspect-video rounded-2xl overflow-hidden border border-gray-200 dark:border-white/10 bg-zinc-950 shadow-sm hover:shadow-md transition-all"
                  >
                    <img
                      src={photo.url}
                      alt={photo.title || 'Foto do treino'}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent flex flex-col justify-end p-3">
                      <div className="flex items-center gap-1.5 mb-1">
                        {photo.isDrive && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600/80 text-white text-[9px] font-bold">
                            <Cloud className="w-2.5 h-2.5" /> Drive
                          </span>
                        )}
                        <p className="text-white text-xs font-bold truncate">
                          {photo.title || `Foto #${idx + 1}`}
                        </p>
                      </div>
                      {photo.subtitle && (
                        <p className="text-white/60 text-[10px] truncate">{photo.subtitle}</p>
                      )}
                    </div>
                    {/* Botão de excluir */}
                    <button
                      type="button"
                      onClick={() => handleRemoveTrainingPhoto(photo.id)}
                      className="absolute top-2 right-2 p-2 bg-black/70 hover:bg-red-600 text-white rounded-xl backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all shadow-lg hover:scale-110"
                      title="Remover foto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 px-4 border-2 border-dashed border-gray-200 dark:border-white/10 rounded-2xl">
                <ImageIcon className="w-10 h-10 mx-auto text-gray-400 mb-2" />
                <p className="text-sm font-bold text-gray-700 dark:text-gray-300">Nenhuma foto personalizada cadastrada</p>
                <p className="text-xs text-gray-400 mt-1 max-w-md mx-auto">
                  O protetor de tela do tablet usará automaticamente as fotos em alta resolução da equipe GFTeam Limeira. Clique em "Link do Google Drive" ou "Upload de Arquivo" acima para incluir fotos reais dos seus alunos e aulas!
                </p>
              </div>
            )}

            {/* Modal para adicionar foto via Google Drive */}
            <AnimatePresence>
              {isDriveModalOpen && (
                <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-white/10 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                          <Cloud className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="font-bold text-base text-gray-900 dark:text-white">Adicionar Foto do Google Drive</h3>
                          <p className="text-xs text-gray-500 dark:text-gray-400">Consumo zero de armazenamento no Firebase</p>
                        </div>
                      </div>
                      <button
                        onClick={() => setIsDriveModalOpen(false)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/5"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                          Link de Compartilhamento da Foto no Drive:
                        </label>
                        <input
                          type="url"
                          placeholder="https://drive.google.com/file/d/..."
                          value={driveUrlInput}
                          onChange={(e) => setDriveUrlInput(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-white/10 bg-gray-50 dark:bg-zinc-800 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                          Título ou Descrição da Foto (Opcional):
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: Treino Noturno No-Gi, Graduação 2026..."
                          value={driveTitleInput}
                          onChange={(e) => setDriveTitleInput(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-white/10 bg-gray-50 dark:bg-zinc-800 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/40 text-xs text-blue-900 dark:text-blue-300 space-y-1.5">
                        <p className="font-bold flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5" /> Como pegar o link no Google Drive:
                        </p>
                        <ol className="list-decimal pl-4 space-y-1 text-[11px] leading-relaxed text-blue-800 dark:text-blue-300/90">
                          <li>Abra o Google Drive no computador ou celular.</li>
                          <li>Clique com o botão direito na foto do treino &gt; <strong>Compartilhar</strong>.</li>
                          <li>Em "Acesso geral", altere de "Restrito" para <strong>"Qualquer pessoa com o link"</strong>.</li>
                          <li>Clique em <strong>Copiar link</strong> e cole no campo acima.</li>
                        </ol>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsDriveModalOpen(false)}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleAddDriveLink}
                        disabled={!driveUrlInput.trim()}
                        className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-lg shadow-blue-600/20 flex items-center gap-2"
                      >
                        <Cloud className="w-4 h-4" />
                        <span>Vincular Foto</span>
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {activeSubTab === 'payments' && (
        <div className="max-w-2xl space-y-6">
          <div className="p-8 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] shadow-sm space-y-8">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-emerald-100 dark:bg-emerald-500/10 rounded-2xl">
                <CreditCard className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">Integração de Pagamentos</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">Configure as APIs para recebimento online.</p>
              </div>
            </div>

            <form onSubmit={handleSavePaymentSettings} className="space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Provedor de Pagamento</label>
                <select 
                  className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none appearance-none font-bold"
                  value={paymentForm.paymentProvider}
                  onChange={e => setPaymentForm({...paymentForm, paymentProvider: e.target.value})}
                >
                  <option value="None">Desativado</option>
                  <option value="Stripe">Stripe (Global)</option>
                  <option value="MercadoPago">Mercado Pago (Brasil)</option>
                </select>
              </div>

              {paymentForm.paymentProvider === 'MercadoPago' && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4 pt-4 border-t border-gray-100 dark:border-white/5"
                >
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Mercado Pago Public Key</label>
                    <input 
                      type="text"
                      className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                      placeholder="APP_USR-..."
                      value={paymentForm.mercadoPagoPublicKey}
                      onChange={e => setPaymentForm({...paymentForm, mercadoPagoPublicKey: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Mercado Pago Access Token</label>
                    <input 
                      type="password"
                      className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                      placeholder="APP_USR-..."
                      value={paymentForm.mercadoPagoAccessToken}
                      onChange={e => setPaymentForm({...paymentForm, mercadoPagoAccessToken: e.target.value})}
                    />
                  </div>
                </motion.div>
              )}

              {paymentForm.paymentProvider === 'Stripe' && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4 pt-4 border-t border-gray-100 dark:border-white/5"
                >
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Stripe Publishable Key</label>
                    <input 
                      type="text"
                      className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                      placeholder="pk_test_..."
                      value={paymentForm.stripePublicKey}
                      onChange={e => setPaymentForm({...paymentForm, stripePublicKey: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Stripe Secret Key</label>
                    <input 
                      type="password"
                      className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                      placeholder="sk_test_..."
                      value={paymentForm.stripeSecretKey}
                      onChange={e => setPaymentForm({...paymentForm, stripeSecretKey: e.target.value})}
                    />
                  </div>
                  <div className="p-4 bg-amber-50 dark:bg-amber-500/10 rounded-2xl flex gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
                    <p className="text-[10px] text-amber-700 dark:text-amber-300 font-medium leading-relaxed">
                      Lembre-se: Chaves secretas nunca devem ser compartilhadas. Elas serão salvas de forma segura no seu banco de dados privado.
                    </p>
                  </div>
                </motion.div>
              )}

              <button 
                type="submit" 
                disabled={isSavingPayment}
                className="w-full py-4 bg-black text-white dark:bg-white dark:text-black font-black rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all uppercase italic shadow-lg active:scale-95 flex items-center justify-center gap-2"
              >
                {isSavingPayment ? (
                  <div className="w-5 h-5 border-2 border-white dark:border-black border-t-transparent rounded-full animate-spin" />
                ) : (
                  "Salvar Configurações"
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {activeSubTab === 'integrations' && (
        <div className="max-w-2xl space-y-6">
          <div className="p-8 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] shadow-sm space-y-8">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-100 dark:bg-blue-500/10 rounded-2xl">
                <Package className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">Integração Wellhub (Gympass)</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">Conecte sua academia ao ecossistema global da Wellhub.</p>
              </div>
            </div>

            <form onSubmit={handleSaveGympassSettings} className="space-y-6">
              <div className="p-4 bg-blue-50 dark:bg-blue-500/10 rounded-2xl border border-blue-100 dark:border-blue-500/20">
                <p className="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
                  Para obter suas chaves de API, acesse o <strong>Portal do Parceiro Wellhub</strong> e solicite acesso às <strong>Partner APIs</strong>.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Client ID (API Key)</label>
                  <input 
                    type="text"
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                    placeholder="Seu Client ID fornecido pelo Gympass"
                    value={gympassForm.clientId}
                    onChange={e => setGympassForm({...gympassForm, clientId: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Client Secret</label>
                  <input 
                    type="password"
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                    placeholder="Seu Client Secret (Segredo da API)"
                    value={gympassForm.clientSecret}
                    onChange={e => setGympassForm({...gympassForm, clientSecret: e.target.value})}
                  />
                </div>
              </div>

              <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 rounded-2xl flex gap-3">
                <Shield className="w-5 h-5 text-emerald-500 shrink-0" />
                <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium leading-relaxed">
                  Estes dados são sensíveis e ficarão armazenados em um bando de dados isolado e criptografado, acessível apenas por administradores do sistema.
                </p>
              </div>

              <button 
                type="submit" 
                disabled={isSavingIntegrations}
                className="w-full py-4 bg-black text-white dark:bg-white dark:text-black font-black rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all uppercase italic shadow-lg active:scale-95 flex items-center justify-center gap-2"
              >
                {isSavingIntegrations ? (
                  <div className="w-5 h-5 border-2 border-white dark:border-black border-t-transparent rounded-full animate-spin" />
                ) : (
                  "Ativar Integração"
                )}
              </button>
            </form>

            {/* Mercado Pago Section in Integrations */}
            <div className="pt-8 border-t border-gray-100 dark:border-white/5 space-y-6">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-blue-100 dark:bg-blue-500/10 rounded-2xl">
                  <CreditCard className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Mercado Pago</h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400">Configuração rápida para pagamentos via PIX e Cartão.</p>
                </div>
              </div>

              <form onSubmit={handleSavePaymentSettings} className="space-y-6">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Public Key</label>
                    <input 
                      type="text"
                      className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                      placeholder="APP_USR-..."
                      value={paymentForm.mercadoPagoPublicKey}
                      onChange={e => setPaymentForm({...paymentForm, mercadoPagoPublicKey: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 ml-2">Access Token</label>
                    <input 
                      type="password"
                      className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none font-mono text-xs"
                      placeholder="APP_USR-..."
                      value={paymentForm.mercadoPagoAccessToken}
                      onChange={e => setPaymentForm({...paymentForm, mercadoPagoAccessToken: e.target.value})}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <input 
                    type="checkbox"
                    id="enableMP"
                    checked={paymentForm.paymentProvider === 'MercadoPago'}
                    onChange={e => setPaymentForm({...paymentForm, paymentProvider: e.target.checked ? 'MercadoPago' : 'None'})}
                    className="w-5 h-5 rounded border-gray-300 dark:border-white/20 text-black dark:text-white focus:ring-black dark:focus:ring-white bg-white dark:bg-zinc-800"
                  />
                  <label htmlFor="enableMP" className="text-sm font-bold text-gray-700 dark:text-gray-300">Ativar Mercado Pago como provedor principal</label>
                </div>

                <button 
                  type="submit" 
                  disabled={isSavingPayment}
                  className="w-full py-4 bg-blue-600 text-white font-black rounded-2xl hover:bg-blue-700 transition-all uppercase italic shadow-lg active:scale-95 flex items-center justify-center gap-2"
                >
                  {isSavingPayment ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    "Salvar Mercado Pago"
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'data' && (
        <div className="max-w-4xl space-y-6">
          <div className="p-8 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] shadow-sm space-y-8">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-blue-100 dark:bg-blue-500/10 rounded-2xl">
                    <Database className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">Gestão de Backups</h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Backups automáticos e manuais em nuvem.</p>
                  </div>
                </div>
                <button 
                  onClick={() => handleCloudBackup('Manual')}
                  disabled={isGeneratingBackupLocal}
                  className="px-6 py-3 bg-black text-white dark:bg-white dark:text-black font-bold rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all flex items-center gap-2 italic uppercase tracking-tighter text-xs disabled:opacity-50"
                >
                  <div className={cn("w-2 h-2 rounded-full bg-emerald-400 animate-pulse", isGeneratingBackupLocal && "bg-gray-400")} />
                  {isGeneratingBackupLocal ? 'Gerando...' : 'Backup Instantâneo'}
                </button>
              </div>

            {(backupActionError || backupsError) && (
              <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-3">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold">Aviso no Backup:</span> {backupActionError || backupsError}
                </div>
              </div>
            )}
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button 
                onClick={handleExportAllData}
                className="flex flex-col items-center justify-center p-8 bg-gray-50 dark:bg-white/5 rounded-[32px] border border-gray-100 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10 transition-all group"
              >
                <div className="p-4 bg-white dark:bg-zinc-800 rounded-2xl shadow-sm mb-4 group-hover:scale-110 transition-transform">
                  <Download className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                </div>
                <span className="font-bold text-gray-900 dark:text-white">Exportar Excel</span>
                <span className="text-[10px] text-gray-400 font-bold uppercase mt-1">Planilha Local</span>
              </button>

              <button 
                onClick={() => {
                  try {
                    const jsonPayload = JSON.stringify(allData || {}, null, 2);
                    const blob = new Blob([jsonPayload], { type: 'application/json;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `OssManager_Backup_${new Date().toISOString().split('T')[0]}.json`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    toast.success("Backup JSON baixado!");
                  } catch (err) {
                    console.error("JSON export error:", err);
                    toast.error("Erro ao exportar backup JSON.");
                  }
                }}
                className="flex flex-col items-center justify-center p-8 bg-gray-50 dark:bg-white/5 rounded-[32px] border border-gray-100 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10 transition-all group"
              >
                <div className="p-4 bg-white dark:bg-zinc-800 rounded-2xl shadow-sm mb-4 group-hover:scale-110 transition-transform">
                  <FileJson className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <span className="font-bold text-gray-900 dark:text-white">Exportar JSON</span>
                <span className="text-[10px] text-gray-400 font-bold uppercase mt-1">Completo (Local)</span>
              </button>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 ml-4">Histórico de Backups na Nuvem</h3>
              <div className="overflow-hidden border border-gray-50 dark:border-white/5 rounded-[28px]">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 dark:bg-white/5 border-b border-gray-50 dark:border-white/5">
                    <tr>
                      <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">Data</th>
                      <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">Tipo</th>
                      <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">Tamanho</th>
                      <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 dark:divide-white/5">
                    {backups.map(backup => (
                      <tr key={backup.id} className="hover:bg-gray-50/50 dark:hover:bg-white/5 transition-colors">
                        <td className="px-6 py-4">
                          <p className="text-xs font-black text-gray-900 dark:text-white">
                            {backup.createdAt?.toDate ? format(backup.createdAt.toDate(), 'dd/MM/yyyy HH:mm') : 'Agora'}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <span className={cn(
                            "px-2 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest",
                            backup.type === 'Automatic' ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400" : "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          )}>
                            {backup.type === 'Automatic' ? 'Automático' : 'Manual'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-[10px] font-bold text-gray-400">{((backup.size || 0) / 1024).toFixed(1)} KB</p>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button 
                            onClick={async () => {
                              const toastId = toast.loading("Baixando backup...");
                              try {
                                const content = await getBackupContent(backup);
                                if (!content) {
                                  toast.error("Conteúdo do backup indisponível.", { id: toastId });
                                  return;
                                }
                                const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = backup.fileName || 'OssManager_Backup.json';
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                setTimeout(() => URL.revokeObjectURL(url), 1000);
                                toast.success("Backup baixado!", { id: toastId });
                              } catch {
                                toast.error("Erro ao baixar backup.", { id: toastId });
                              }
                            }}
                            className="p-2 text-gray-400 hover:text-black dark:hover:text-white transition-colors"
                            title="Baixar arquivo JSON deste backup"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {backups.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-6 py-12 text-center text-gray-400 text-xs italic">
                          {backupsLoading ? 'Carregando backups...' : 'Nenhum backup em nuvem encontrado.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
      {activeSubTab === 'account' && (
        <div className="max-w-2xl space-y-6">
          <div className="p-8 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] shadow-sm space-y-8">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-100 dark:bg-blue-500/10 rounded-2xl">
                <UserIcon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">Segurança da Conta</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">Gerencie seu acesso e vínculos externos.</p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="p-6 bg-gray-50 dark:bg-white/5 rounded-3xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500">E-mail de Login</p>
                    <p className="font-bold text-gray-900 dark:text-white">{user?.email}</p>
                  </div>
                  <div className="px-3 py-1 bg-gray-200 dark:bg-zinc-800 text-gray-600 dark:text-gray-300 text-[8px] font-black uppercase rounded-lg tracking-widest">
                    Padrão
                  </div>
                </div>
              </div>

              <div className="p-6 border border-gray-100 dark:border-white/10 rounded-3xl space-y-6">
                <div className="flex items-start justify-between">
                  <div className="flex gap-4">
                    <div className="p-3 bg-gray-100 dark:bg-zinc-800 rounded-2xl">
                      <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="Google" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 dark:text-white">Google Authentication</h3>
                      <p className="text-xs text-gray-500 dark:text-gray-400 max-w-xs">Permite que você acesse o sistema sem precisar digitar sua senha.</p>
                    </div>
                  </div>
                  
                  {user?.providerData.some(p => p.providerId === 'google.com') ? (
                    <div className="flex flex-col items-end gap-2">
                      <span className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase rounded-full tracking-widest">
                        <ShieldCheck className="w-3 h-3" />
                        Vinculado
                      </span>
                      <button 
                        onClick={async () => {
                          if (window.confirm("Deseja realmente desvincular sua conta Google?")) {
                            try {
                              await unlinkGoogle();
                              toast.success("Conta Google desvinculada!");
                            } catch (error) {
                              toast.error("Erro ao desvincular conta.");
                            }
                          }
                        }}
                        className="text-[10px] font-bold text-rose-500 hover:underline"
                      >
                        Desvincular
                      </button>
                    </div>
                  ) : (
                    <button 
                      onClick={async () => {
                        try {
                          await linkGoogle();
                          toast.success("Conta Google vinculada com sucesso!");
                        } catch (error) {
                          toast.error("Erro ao vincular conta. Tente novamente.");
                        }
                      }}
                      className="flex items-center gap-2 px-6 py-3 bg-black text-white dark:bg-white dark:text-black font-black text-xs rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all uppercase italic tracking-tighter"
                    >
                      <Link className="w-4 h-4" />
                      Vincular Agora
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <AnimatePresence>
        {isBeltModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closeBeltModal} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="relative w-full max-w-md bg-white dark:bg-zinc-900 border border-transparent dark:border-white/10 rounded-[40px] shadow-2xl overflow-hidden p-8">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-black text-black dark:text-white italic uppercase tracking-tighter">{editingBelt ? 'Editar Faixa' : 'Nova Faixa'}</h2>
                <button type="button" onClick={closeBeltModal} className="p-2 text-gray-400 hover:text-black dark:hover:text-white rounded-full hover:bg-gray-100 dark:hover:bg-white/10 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveBelt} className="space-y-4">
                <input required placeholder="Nome da Faixa" className="w-full px-6 py-4 bg-gray-50 dark:bg-white/5 border border-transparent dark:border-white/10 text-gray-900 dark:text-white rounded-2xl outline-none" value={beltForm.name} onChange={e => setBeltForm({...beltForm, name: e.target.value})} />
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-400 dark:text-gray-500 ml-2">Cor Principal</label>
                    <input type="color" className="w-full h-12 bg-gray-50 dark:bg-zinc-800 rounded-xl outline-none p-1" value={beltForm.color} onChange={e => setBeltForm({...beltForm, color: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-400 dark:text-gray-500 ml-2">Cor Secundária (Opcional)</label>
                    <input type="color" className="w-full h-12 bg-gray-50 dark:bg-zinc-800 rounded-xl outline-none p-1" value={beltForm.color2} onChange={e => setBeltForm({...beltForm, color2: e.target.value})} />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between ml-2">
                    <label className="text-xs font-bold text-gray-400 dark:text-gray-500">Categorias da Faixa</label>
                    <span className="text-[10px] text-gray-400 dark:text-gray-500 font-medium">
                      (Selecione uma ou mais)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(() => {
                      const ALL_CATS = beltCategories.map(c => c.name);
                      const catOptions = [
                        ...beltCategories.map(c => ({ id: c.name, label: c.name })),
                        { id: 'Todas', label: 'Todas' }
                      ];

                      return catOptions.map(cat => {
                        const isSelected = cat.id === 'Todas' 
                          ? ALL_CATS.length > 0 && ALL_CATS.every(c => (beltForm.categories || []).includes(c))
                          : (beltForm.categories || []).includes(cat.id);

                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              const currentCats = beltForm.categories || [];
                              let updated: string[];
                              if (cat.id === 'Todas') {
                                if (ALL_CATS.every(c => currentCats.includes(c))) {
                                  updated = [ALL_CATS[0] || 'Adulto'];
                                } else {
                                  updated = [...ALL_CATS];
                                }
                              } else {
                                if (currentCats.includes(cat.id)) {
                                  updated = currentCats.filter(c => c !== cat.id);
                                  if (updated.length === 0) updated = [cat.id];
                                } else {
                                  updated = [...currentCats, cat.id];
                                }
                              }
                              setBeltForm({
                                ...beltForm,
                                categories: updated,
                                category: updated.join(' / ')
                              });
                            }}
                            className={cn(
                              "py-2.5 px-3 rounded-xl font-bold transition-all text-xs flex items-center justify-between border",
                              isSelected 
                                ? "bg-black text-white dark:bg-white dark:text-black border-black dark:border-white shadow-sm" 
                                : "bg-gray-50 dark:bg-white/5 text-gray-400 dark:text-gray-400 border-gray-100 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10 hover:text-gray-700 dark:hover:text-gray-200"
                            )}
                          >
                            <span className="truncate">{cat.label}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600 shrink-0 ml-1" />}
                          </button>
                        );
                      });
                    })()}
                  </div>

                  <div className="pt-1 flex items-center justify-between ml-2">
                    {beltForm.categories && beltForm.categories.length > 0 && (
                      <p className="text-[10px] text-gray-400 dark:text-gray-500 font-medium">
                        Selecionadas: <strong className="text-gray-800 dark:text-gray-200 font-bold">{(beltForm.categories || []).join(', ')}</strong>
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const name = window.prompt("Digite o nome da nova categoria de faixa:");
                        if (name && name.trim()) {
                          const trimmed = name.trim();
                          saveBeltCategory(null, trimmed);
                          const updated = Array.from(new Set([...(beltForm.categories || []), trimmed]));
                          setBeltForm({
                            ...beltForm,
                            categories: updated,
                            category: updated.join(' / ')
                          });
                        }
                      }}
                      className="text-[10px] text-black dark:text-white font-bold hover:underline flex items-center gap-1 ml-auto"
                    >
                      <Plus className="w-3 h-3" />
                      + Criar Categoria
                    </button>
                  </div>
                </div>
                <button type="submit" className="w-full py-4 bg-black text-white dark:bg-white dark:text-black font-black rounded-2xl hover:bg-gray-800 dark:hover:bg-gray-200 transition-all uppercase italic">Salvar</button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
