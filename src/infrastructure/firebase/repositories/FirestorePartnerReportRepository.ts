import { Firestore } from 'firebase/firestore';
import { BaseFirestoreRepository } from './BaseFirestoreRepository';
import { SavedPartnerReport } from '../../../core/entities/PartnerAccessReport';

export class FirestorePartnerReportRepository extends BaseFirestoreRepository<SavedPartnerReport> {
  constructor(db: Firestore, tenantId: string = 'default_gym') {
    super(db, 'partner_access_reports', 'uploadedAt', tenantId);
  }

  async findAll(): Promise<SavedPartnerReport[]> {
    return this.getWithConstraints();
  }

  subscribe(callback: (data: SavedPartnerReport[]) => void): () => void {
    return this.subscribeWithConstraints(callback);
  }

  async addReport(report: Omit<SavedPartnerReport, 'id'>): Promise<string> {
    return this.save(report);
  }

  async deleteReport(id: string): Promise<void> {
    return this.delete(id);
  }
}
