export interface AuditLog {
  id: string;
  tenantId: string;
  adminId?: string;
  adminName: string;
  adminEmail?: string;
  action: 'UPDATE_PAYMENT_STATUS' | 'RECEIVE_PAYMENT' | 'RECEIVE_INSTALLMENT' | 'UPDATE_NEXT_PAYMENT_DATE' | 'DELETE_PAYMENT' | 'OTHER';
  category: 'payment' | 'student' | 'user' | 'system';
  studentId?: string;
  studentName?: string;
  description: string;
  details?: {
    previousStatus?: string;
    newStatus?: string;
    amount?: number;
    method?: string;
    period?: string;
    previousDate?: string;
    newDate?: string;
    [key: string]: any;
  };
  createdAt: any;
}
