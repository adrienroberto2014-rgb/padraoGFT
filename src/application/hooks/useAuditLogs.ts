import { useState, useEffect, useMemo, useCallback } from 'react';
import { AuditLog } from '../../core/entities/AuditLog';
import { FirestoreAuditLogRepository } from '../../infrastructure/firebase/repositories/FirestoreAuditLogRepository';
import { useAuth } from '../../contexts/AuthContext';
import { Timestamp } from 'firebase/firestore';

export function useAuditLogs(enabled: boolean = true) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const { tenantDb, tenantId, user } = useAuth();

  const repository = useMemo(() => {
    return tenantDb ? new FirestoreAuditLogRepository(tenantDb, tenantId) : null;
  }, [tenantDb, tenantId]);

  useEffect(() => {
    if (!enabled || !repository || !user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = repository.subscribeLogs((data) => {
      setLogs(data);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [enabled, repository, user]);

  const logActivity = useCallback(async (data: {
    action: AuditLog['action'];
    category?: AuditLog['category'];
    studentId?: string;
    studentName?: string;
    description: string;
    details?: AuditLog['details'];
  }) => {
    if (!repository) return;
    try {
      const adminName = user?.displayName || user?.email?.split('@')[0] || 'Administrador';
      const adminEmail = user?.email || '';
      const adminId = user?.uid || '';

      await repository.logAction({
        adminId,
        adminName,
        adminEmail,
        action: data.action,
        category: data.category || 'payment',
        studentId: data.studentId,
        studentName: data.studentName,
        description: data.description,
        details: data.details,
        createdAt: Timestamp.now()
      });
    } catch (err) {
      console.warn("Audit log recording failed (non-blocking):", err);
    }
  }, [repository, user]);

  return { logs, loading, logActivity };
}
