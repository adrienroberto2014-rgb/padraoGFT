import { 
  collection, 
  doc, 
  arrayUnion, 
  arrayRemove,
  Timestamp, 
  Firestore,
  writeBatch
} from 'firebase/firestore';

export interface PendingOfflineCheckIn {
  localId: string;
  timestamp: number;
  tenantId: string;
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  modality: string;
  source: 'tablet' | 'facial' | 'manual' | 'qr' | 'chamada';
  isGympass?: boolean;
  notes?: string;
  synced?: boolean;
  retries?: number;
  lastError?: string;
  status?: 'pending' | 'syncing' | 'failed';
}

export interface PendingOfflinePresence {
  localId: string;
  timestamp: number;
  tenantId: string;
  classId: string;
  studentId: string;
  dateStr?: string;
  action: 'add' | 'remove';
}

type Listener = (count: number) => void;
const listeners: Set<Listener> = new Set();

const notifyListeners = (tenantId: string) => {
  const count = OfflineStorageService.getPendingTotalCount(tenantId);
  listeners.forEach(l => {
    try {
      l(count);
    } catch (e) {
      console.error("Error in offline listener:", e);
    }
  });
};

export class OfflineStorageService {
  // --- Student Cache ---
  static setCachedStudents(tenantId: string, students: any[]) {
    try {
      if (!students || students.length === 0) return;
      const serializable = students.map(s => ({
        id: s.id,
        name: s.name,
        email: s.email,
        phone: s.phone,
        cpf: s.cpf,
        status: s.status,
        planId: s.planId,
        category: s.category,
        modalities: s.modalities,
        photoUrl: s.photoUrl,
        gympassId: s.gympassId,
        faceDescriptor: s.faceDescriptor
      }));
      localStorage.setItem(`offline_students_${tenantId}`, JSON.stringify(serializable));
    } catch (e) {
      console.warn("Could not cache students offline:", e);
    }
  }

  static getCachedStudents(tenantId: string): any[] {
    try {
      const data = localStorage.getItem(`offline_students_${tenantId}`);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      console.warn("Could not read cached students:", e);
      return [];
    }
  }

  // --- Classes Cache ---
  static setCachedClasses(tenantId: string, classes: any[]) {
    try {
      if (!classes || classes.length === 0) return;
      localStorage.setItem(`offline_classes_${tenantId}`, JSON.stringify(classes));
    } catch (e) {
      console.warn("Could not cache classes offline:", e);
    }
  }

  static getCachedClasses(tenantId: string): any[] {
    try {
      const data = localStorage.getItem(`offline_classes_${tenantId}`);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  }

  // --- Plans Cache ---
  static setCachedPlans(tenantId: string, plans: any[]) {
    try {
      if (!plans) return;
      localStorage.setItem(`offline_plans_${tenantId}`, JSON.stringify(plans));
    } catch (e) {
      console.warn("Could not cache plans offline:", e);
    }
  }

  static getCachedPlans(tenantId: string): any[] {
    try {
      const data = localStorage.getItem(`offline_plans_${tenantId}`);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  }

  // --- Quota Cooldown Management ---
  static isQuotaCoolingDown(): boolean {
    try {
      const cooldownUntil = localStorage.getItem('offline_quota_cooldown_until');
      if (!cooldownUntil) return false;
      const until = Number(cooldownUntil);
      if (Date.now() < until) return true;
      localStorage.removeItem('offline_quota_cooldown_until');
      return false;
    } catch {
      return false;
    }
  }

  static setQuotaCooldown(durationMs: number = 10 * 60 * 1000) {
    try {
      localStorage.setItem('offline_quota_cooldown_until', String(Date.now() + durationMs));
    } catch (e) {
      console.warn("Could not set quota cooldown:", e);
    }
  }

  static clearQuotaCooldown() {
    try {
      localStorage.removeItem('offline_quota_cooldown_until');
    } catch (e) {
      console.warn("Could not clear quota cooldown:", e);
    }
  }

  static getQuotaCooldownRemaining(): number {
    try {
      const cooldownUntil = localStorage.getItem('offline_quota_cooldown_until');
      if (!cooldownUntil) return 0;
      const remaining = Number(cooldownUntil) - Date.now();
      return remaining > 0 ? remaining : 0;
    } catch {
      return 0;
    }
  }

  // --- Pending Check-Ins Queue ---
  static getPendingCheckIns(tenantId: string): PendingOfflineCheckIn[] {
    try {
      const data = localStorage.getItem(`offline_pending_checkins_${tenantId}`);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  }

  static addPendingCheckIn(
    tenantId: string, 
    checkIn: Omit<PendingOfflineCheckIn, 'localId' | 'timestamp' | 'tenantId'>
  ): PendingOfflineCheckIn {
    const items = this.getPendingCheckIns(tenantId);
    const now = Date.now();

    // Deduplication: Avoid duplicate check-in queued for the same student and class within 15 minutes
    const existing = items.find(i => 
      i.studentId === checkIn.studentId && 
      i.classId === checkIn.classId &&
      (now - (i.timestamp || 0)) < 15 * 60 * 1000
    );

    if (existing) {
      console.log(`[OfflineQueue] Duplicate check-in skipped for student ${checkIn.studentName} in class ${checkIn.className}`);
      return existing;
    }

    const newItem: PendingOfflineCheckIn = {
      ...checkIn,
      localId: `offline_ci_${now}_${Math.random().toString(36).substring(2, 8)}`,
      timestamp: now,
      tenantId,
      retries: 0,
      status: 'pending'
    };

    items.push(newItem);
    localStorage.setItem(`offline_pending_checkins_${tenantId}`, JSON.stringify(items));
    notifyListeners(tenantId);
    return newItem;
  }

  static removePendingCheckIn(tenantId: string, localId: string) {
    const items = this.getPendingCheckIns(tenantId).filter(i => i.localId !== localId);
    localStorage.setItem(`offline_pending_checkins_${tenantId}`, JSON.stringify(items));
    notifyListeners(tenantId);
  }

  static removePendingCheckIns(tenantId: string, localIds: string[]) {
    if (!localIds || localIds.length === 0) return;
    const idsSet = new Set(localIds);
    const items = this.getPendingCheckIns(tenantId).filter(i => !idsSet.has(i.localId));
    localStorage.setItem(`offline_pending_checkins_${tenantId}`, JSON.stringify(items));
    notifyListeners(tenantId);
  }

  static incrementRetries(tenantId: string, localIds: string[], errorMessage: string) {
    if (!localIds || localIds.length === 0) return;
    const idsSet = new Set(localIds);
    const items = this.getPendingCheckIns(tenantId).map(i => {
      if (idsSet.has(i.localId)) {
        return {
          ...i,
          retries: (i.retries || 0) + 1,
          lastError: errorMessage,
          status: 'failed' as const
        };
      }
      return i;
    });
    localStorage.setItem(`offline_pending_checkins_${tenantId}`, JSON.stringify(items));
  }

  // --- Pending Presences Queue ---
  static getPendingPresences(tenantId: string): PendingOfflinePresence[] {
    try {
      const data = localStorage.getItem(`offline_pending_presences_${tenantId}`);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  }

  static addPendingPresence(
    tenantId: string, 
    presence: Omit<PendingOfflinePresence, 'localId' | 'timestamp' | 'tenantId'>
  ): PendingOfflinePresence {
    const items = this.getPendingPresences(tenantId);
    const now = Date.now();

    // Deduplication for same student, class, action within 5 minutes
    const existing = items.find(i =>
      i.studentId === presence.studentId &&
      i.classId === presence.classId &&
      i.action === presence.action &&
      (now - (i.timestamp || 0)) < 5 * 60 * 1000
    );

    if (existing) {
      return existing;
    }

    const newItem: PendingOfflinePresence = {
      ...presence,
      localId: `offline_pr_${now}_${Math.random().toString(36).substring(2, 8)}`,
      timestamp: now,
      tenantId
    };

    items.push(newItem);
    localStorage.setItem(`offline_pending_presences_${tenantId}`, JSON.stringify(items));
    notifyListeners(tenantId);
    return newItem;
  }

  static removePendingPresence(tenantId: string, localId: string) {
    const items = this.getPendingPresences(tenantId).filter(i => i.localId !== localId);
    localStorage.setItem(`offline_pending_presences_${tenantId}`, JSON.stringify(items));
    notifyListeners(tenantId);
  }

  static removePendingPresences(tenantId: string, localIds: string[]) {
    if (!localIds || localIds.length === 0) return;
    const idsSet = new Set(localIds);
    const items = this.getPendingPresences(tenantId).filter(i => !idsSet.has(i.localId));
    localStorage.setItem(`offline_pending_presences_${tenantId}`, JSON.stringify(items));
    notifyListeners(tenantId);
  }

  // --- Total Count & Subscription ---
  static getPendingTotalCount(tenantId: string): number {
    return this.getPendingCheckIns(tenantId).length + this.getPendingPresences(tenantId).length;
  }

  static subscribeToPendingCount(tenantId: string, callback: (count: number) => void): () => void {
    listeners.add(callback);
    callback(this.getPendingTotalCount(tenantId));
    return () => {
      listeners.delete(callback);
    };
  }

  // --- Synchronization Engine (Batched & Quota Protected) ---
  static async syncAllPending(
    db: Firestore, 
    tenantId: string
  ): Promise<{ checkInsSynced: number; presencesSynced: number; errors: any[] }> {
    if (!db || !tenantId) {
      return { checkInsSynced: 0, presencesSynced: 0, errors: ["Database or tenant ID missing"] };
    }

    // 1. Check if we are in quota cooldown
    if (this.isQuotaCoolingDown()) {
      const remainingMin = Math.ceil(this.getQuotaCooldownRemaining() / 60000);
      return { 
        checkInsSynced: 0, 
        presencesSynced: 0, 
        errors: [`Sincronização em pausa: limite de cota do Firebase atingido. Nova tentativa em ~${remainingMin} min.`] 
      };
    }

    const pendingCheckIns = this.getPendingCheckIns(tenantId);
    const pendingPresences = this.getPendingPresences(tenantId);

    let checkInsSynced = 0;
    let presencesSynced = 0;
    const errors: any[] = [];

    // 2. Sync Pending Check-Ins using Batched Writes (Chunked into max 100 docs per commit)
    const chunkSize = 100;
    for (let i = 0; i < pendingCheckIns.length; i += chunkSize) {
      const chunk = pendingCheckIns.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      const classPresencesMap = new Map<string, Set<string>>();
      const syncedLocalIds: string[] = [];

      for (const item of chunk) {
        const checkInDocRef = doc(collection(db, 'checkins'));
        batch.set(checkInDocRef, {
          studentId: item.studentId,
          studentName: item.studentName,
          classId: item.classId,
          className: item.className,
          modality: item.modality || 'Jiu-Jitsu',
          source: item.source || 'tablet',
          isGympass: Boolean(item.isGympass),
          tenantId: item.tenantId,
          time: Timestamp.fromMillis(item.timestamp),
          createdAt: Timestamp.fromMillis(item.timestamp),
          syncedFromOffline: true
        });

        // Group class presence to update each class only ONCE per batch
        if (item.classId && item.classId !== 'manual_list') {
          if (!classPresencesMap.has(item.classId)) {
            classPresencesMap.set(item.classId, new Set());
          }
          classPresencesMap.get(item.classId)!.add(item.studentId);
        }

        syncedLocalIds.push(item.localId);
      }

      // Add batched class presence updates
      for (const [classId, studentIdsSet] of classPresencesMap.entries()) {
        const classRef = doc(db, 'classes', classId);
        batch.set(classRef, {
          presence: arrayUnion(...Array.from(studentIdsSet))
        }, { merge: true });
      }

      try {
        await batch.commit();
        // Remove successfully committed items
        this.removePendingCheckIns(tenantId, syncedLocalIds);
        checkInsSynced += chunk.length;
      } catch (err: any) {
        console.error("Error committing batch check-ins:", err);
        const errMsg = err?.message || String(err);
        if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('resource-exhausted') || err?.code === 'resource-exhausted') {
          this.setQuotaCooldown(10 * 60 * 1000); // 10 min cooldown
          errors.push({ 
            type: 'quota_exceeded', 
            error: "Cota diária do Firebase atingida. Os check-ins permanecem salvos localmente na fila com segurança." 
          });
          break; // Stop attempting subsequent batches
        } else {
          this.incrementRetries(tenantId, syncedLocalIds, errMsg);
          errors.push({ type: 'checkin_batch', error: errMsg });
        }
      }
    }

    // 3. Sync Pending Presences using Batched Writes
    if (!this.isQuotaCoolingDown() && pendingPresences.length > 0) {
      for (let i = 0; i < pendingPresences.length; i += chunkSize) {
        const chunk = pendingPresences.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        const syncedPresenceIds: string[] = [];

        for (const item of chunk) {
          if (item.classId && item.classId !== 'manual_list') {
            const classRef = doc(db, 'classes', item.classId);
            if (item.action === 'add') {
              batch.set(classRef, { presence: arrayUnion(item.studentId) }, { merge: true });
            } else {
              batch.set(classRef, { presence: arrayRemove(item.studentId) }, { merge: true });
            }
          }
          syncedPresenceIds.push(item.localId);
        }

        try {
          await batch.commit();
          this.removePendingPresences(tenantId, syncedPresenceIds);
          presencesSynced += chunk.length;
        } catch (err: any) {
          console.error("Error committing batch presences:", err);
          const errMsg = err?.message || String(err);
          if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('resource-exhausted') || err?.code === 'resource-exhausted') {
            this.setQuotaCooldown(10 * 60 * 1000);
            errors.push({ type: 'quota_exceeded', error: "Cota diária do Firebase atingida." });
            break;
          } else {
            errors.push({ type: 'presence_batch', error: errMsg });
          }
        }
      }
    }

    notifyListeners(tenantId);
    return { checkInsSynced, presencesSynced, errors };
  }
}
