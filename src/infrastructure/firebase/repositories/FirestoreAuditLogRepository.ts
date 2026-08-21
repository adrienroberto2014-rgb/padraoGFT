import { 
  Firestore, 
  orderBy, 
  limit, 
  QueryConstraint,
  Timestamp
} from 'firebase/firestore';
import { AuditLog } from '../../../core/entities/AuditLog';
import { BaseFirestoreRepository } from './BaseFirestoreRepository';

export class FirestoreAuditLogRepository extends BaseFirestoreRepository<AuditLog> {
  constructor(db: Firestore, tenantId: string = 'default_gym') {
    super(db, 'audit_logs', 'createdAt', tenantId);
  }

  async logAction(logData: Omit<AuditLog, 'id' | 'createdAt' | 'tenantId'> & { createdAt?: any }): Promise<string> {
    const payload = {
      ...logData,
      tenantId: this.tenantId,
      createdAt: logData.createdAt || Timestamp.now()
    };
    return await this.save(payload as any);
  }

  subscribeLogs(callback: (logs: AuditLog[]) => void, maxLimit: number = 100): () => void {
    const constraints: QueryConstraint[] = [
      orderBy('createdAt', 'desc'),
      limit(maxLimit)
    ];
    return this.subscribeWithConstraints(callback, ...constraints);
  }
}
