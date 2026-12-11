export interface PartnerAccessRecordItem {
  id: string;
  rawDate: string;
  displayDate: string;
  isoDate: string; // YYYY-MM-DD
  studentName: string;
  userId?: string;
  planOrCategory?: string;
  platform: 'Gympass / Wellhub' | 'TotalPass' | 'Outro';
  status?: string;
  validationCode?: string;
  unitOrGym?: string;
  price?: number;
}

export interface SavedPartnerReport {
  id: string;
  fileName: string;
  system: 'Gympass / Wellhub' | 'TotalPass' | 'Misto' | 'Outro';
  startDate: string;
  endDate: string;
  totalAccesses: number;
  totalStudents: number;
  totalRepass: number;
  uploadedAt: string;
  uploadedBy: string;
  notes?: string;
  batchPlan?: string;
  unitPrice?: number;
  tenantId: string;
  records: PartnerAccessRecordItem[];
  createdAt?: any;
  updatedAt?: any;
}
