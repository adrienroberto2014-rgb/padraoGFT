import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { OfflineStorageService, PendingOfflineCheckIn } from '../../services/offlineStorageService';
import toast from 'react-hot-toast';

export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [pendingCheckIns, setPendingCheckIns] = useState<PendingOfflineCheckIn[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [isQuotaPaused, setIsQuotaPaused] = useState<boolean>(false);
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState<number>(0);

  const { tenantDb, tenantId } = useAuth();
  const activeTenantId = tenantId || 'default_gym';

  // Sync execution
  const syncNow = useCallback(async (silent: boolean = false) => {
    if (!tenantDb || !activeTenantId) return { checkInsSynced: 0, presencesSynced: 0, errors: [] };
    
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (!silent) {
        toast.error("Dispositivo sem conexão com a internet. Os registros continuam salvos na fila local.", { id: 'sync-offline' });
      }
      return { checkInsSynced: 0, presencesSynced: 0, errors: ["Offline"] };
    }

    if (OfflineStorageService.isQuotaCoolingDown()) {
      const remainingMin = Math.ceil(OfflineStorageService.getQuotaCooldownRemaining() / 60000);
      setIsQuotaPaused(true);
      setCooldownRemainingMs(OfflineStorageService.getQuotaCooldownRemaining());
      if (!silent) {
        toast.error(`Cota diária do Firebase atingida. Os registros estão seguros na fila e sincronizarão em ~${remainingMin} min.`, { id: 'sync-quota' });
      }
      return { checkInsSynced: 0, presencesSynced: 0, errors: ["Quota cooldown"] };
    }

    const count = OfflineStorageService.getPendingTotalCount(activeTenantId);
    if (count === 0) {
      return { checkInsSynced: 0, presencesSynced: 0, errors: [] };
    }

    setIsSyncing(true);
    try {
      const result = await OfflineStorageService.syncAllPending(tenantDb, activeTenantId);
      setLastSyncTime(new Date());

      const quotaExceeded = result.errors.some((e: any) => e?.type === 'quota_exceeded');
      if (quotaExceeded) {
        setIsQuotaPaused(true);
        setCooldownRemainingMs(OfflineStorageService.getQuotaCooldownRemaining());
        toast.error("Cota do Firebase atingida. Check-ins salvos localmente na fila com segurança.", { id: 'sync-quota', duration: 6000 });
      } else {
        setIsQuotaPaused(false);
        setCooldownRemainingMs(0);
      }

      const totalSynced = result.checkInsSynced + result.presencesSynced;
      if (totalSynced > 0) {
        toast.success(`Fila sincronizada: ${totalSynced} check-in(s) salvo(s) na nuvem!`, {
          id: 'sync-success',
          duration: 4000
        });
      }
      return result;
    } catch (e: any) {
      console.error("Queue sync error:", e);
      if (!silent) {
        toast.error("Falha ao sincronizar fila offline. Nova tentativa em breve.", { id: 'sync-error' });
      }
      return { checkInsSynced: 0, presencesSynced: 0, errors: [e] };
    } finally {
      setIsSyncing(false);
      setPendingCheckIns(OfflineStorageService.getPendingCheckIns(activeTenantId));
    }
  }, [tenantDb, activeTenantId]);

  const syncNowRef = useRef(syncNow);
  useEffect(() => {
    syncNowRef.current = syncNow;
  }, [syncNow]);

  const debounceTimerRef = useRef<any>(null);
  const triggerDebouncedSync = useCallback((delayMs: number = 3000) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      syncNowRef.current(true);
    }, delayMs);
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      toast.success("Conexão com a internet restabelecida! Processando fila offline...", { id: 'network-status', duration: 4000 });
      // Trigger automatic sync
      syncNowRef.current(false);
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.error("Dispositivo offline. Todos os check-ins serão salvos na fila local.", { 
        id: 'network-status', 
        duration: 5000 
      });
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        // Auto-sync when user wakes up tablet
        const pending = OfflineStorageService.getPendingTotalCount(activeTenantId);
        if (pending > 0 && !OfflineStorageService.isQuotaCoolingDown()) {
          syncNowRef.current(true);
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    // Initial check
    setIsOnline(navigator.onLine);
    setPendingCount(OfflineStorageService.getPendingTotalCount(activeTenantId));
    setPendingCheckIns(OfflineStorageService.getPendingCheckIns(activeTenantId));
    setIsQuotaPaused(OfflineStorageService.isQuotaCoolingDown());
    setCooldownRemainingMs(OfflineStorageService.getQuotaCooldownRemaining());

    // Subscribe to pending queue changes
    const unsubscribePending = OfflineStorageService.subscribeToPendingCount(activeTenantId, (count) => {
      setPendingCount(count);
      setPendingCheckIns(OfflineStorageService.getPendingCheckIns(activeTenantId));
    });

    // Background interval check every 30 seconds
    const intervalTimer = setInterval(() => {
      const coolingDown = OfflineStorageService.isQuotaCoolingDown();
      setIsQuotaPaused(coolingDown);
      setCooldownRemainingMs(OfflineStorageService.getQuotaCooldownRemaining());

      if (navigator.onLine && !coolingDown) {
        const count = OfflineStorageService.getPendingTotalCount(activeTenantId);
        if (count > 0) {
          syncNowRef.current(true);
        }
      }
    }, 30000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(intervalTimer);
      unsubscribePending();
    };
  }, [activeTenantId]);

  return {
    isOnline,
    pendingCount,
    pendingCheckIns,
    isSyncing,
    lastSyncTime,
    isQuotaPaused,
    cooldownRemainingMs,
    syncNow,
    triggerDebouncedSync
  };
}
