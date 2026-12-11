import { useState, useEffect, useMemo, useCallback } from 'react';
import { CheckIn, CheckInFilters } from '../../core/entities/CheckIn';
import { FirestoreCheckInRepository } from '../../infrastructure/firebase/repositories/FirestoreCheckInRepository';
import { useAuth } from '../../contexts/AuthContext';
import { CheckInService } from '../services/CheckInService';

export function useCheckIn(enabled: boolean, isAdmin?: boolean, studentIds?: string[], limitCount: number = 50) {
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [loading, setLoading] = useState(true);
  const { tenantDb, tenantId, user } = useAuth();

  const repository = useMemo(() => {
    return tenantDb ? new FirestoreCheckInRepository(tenantDb, tenantId) : null;
  }, [tenantDb, tenantId]);

  const service = useMemo(() => {
    return (repository && tenantDb) ? new CheckInService(repository, tenantDb) : null;
  }, [repository, tenantDb]);

  useEffect(() => {
    if (!enabled || !repository || !user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    
    const filters: CheckInFilters = {
      limit: limitCount
    };

    if (isAdmin) {
      // Fetch for admin or tablet
    } else if (studentIds && studentIds.length > 0) {
      filters.studentIds = studentIds;
    } else {
      // Not admin and no student IDs - don't fetch anything
      setCheckIns([]);
      setLoading(false);
      return;
    }
    
    const unsubscribe = repository.subscribe((data) => {
      setCheckIns(data);
      setLoading(false);
    }, filters);

    return () => unsubscribe();
  }, [enabled, repository, isAdmin, Array.isArray(studentIds) ? studentIds.join(',') : studentIds, limitCount]);

  const registerCheckIn = useCallback(async (checkIn: Partial<CheckIn>, classData: any) => {
    if (!service) throw new Error("Service not initialized");
    return await service.registerCheckIn(checkIn, classData);
  }, [service]);

  const saveCheckIn = useCallback(async (checkInData: Partial<CheckIn>) => {
    if (!repository) throw new Error("Repository not initialized");
    return await repository.save(checkInData as any);
  }, [repository]);

  const deleteCheckIn = useCallback(async (id: string) => {
    if (!repository) throw new Error("Repository not initialized");
    return await repository.delete(id);
  }, [repository]);

  return { checkIns, loading, registerCheckIn, saveCheckIn, deleteCheckIn };
}
