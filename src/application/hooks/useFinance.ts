import { usePayments } from './usePayments';
import { useInstallments } from './useInstallments';
import { useStudents } from './useStudents';
import { usePlans } from './usePlans';
import { useAuditLogs } from './useAuditLogs';
import { useAuth } from '../../contexts/AuthContext';
import { Timestamp } from 'firebase/firestore';
import toast from 'react-hot-toast';

export const useFinance = (enabled: boolean = true) => {
  const { isAdmin, permissions } = useAuth();
  
  const paymentsHook = usePayments(enabled && (isAdmin || permissions?.finance), isAdmin);
  const installmentsHook = useInstallments(enabled && (isAdmin || permissions?.finance));
  const studentsHook = useStudents(enabled, isAdmin || permissions?.students);
  const plansHook = usePlans(enabled);
  const { logActivity } = useAuditLogs(enabled && (isAdmin || permissions?.finance));

  const receiveInstallment = async (installment: any, method?: string) => {
    try {
      const finalMethod = method || installment.paymentMethod || 'Pix';
      
      // 1. Update installment status
      await installmentsHook.updateInstallment(installment.id, { 
        status: 'paid',
        paidAt: new Date(),
        paymentMethod: finalMethod
      });

      // 2. Add to cash flow (payments)
      await paymentsHook.processPayment({
        studentId: installment.studentId,
        studentName: installment.studentName,
        amount: installment.amount,
        method: finalMethod,
        type: 'venda',
        notes: `Parcela ${installment.installmentNumber}/${installment.totalInstallments} - ${installment.productName}`,
        date: Timestamp.now()
      });

      // 3. Log audit event
      await logActivity({
        action: 'RECEIVE_INSTALLMENT',
        category: 'payment',
        studentId: installment.studentId,
        studentName: installment.studentName,
        description: `Recebeu parcela ${installment.installmentNumber}/${installment.totalInstallments} (${installment.productName}) no valor de R$ ${Number(installment.amount || 0).toFixed(2)} via ${finalMethod}. Status alterado de Pendente para Pago.`,
        details: {
          previousStatus: 'pending',
          newStatus: 'paid',
          amount: installment.amount,
          method: finalMethod,
          productName: installment.productName
        }
      });

      toast.success("Parcela recebida!");
    } catch (error) {
      toast.error("Erro ao processar recebimento.");
      throw error;
    }
  };

  const registerPayment = async (data: {
    studentId: string;
    amount: number;
    method: any;
    period: string;
    date: Date;
    monthsCount?: number;
    notes?: string;
  }) => {
    try {
      const student = studentsHook.students.find(s => s.id === data.studentId);
      const plan = plansHook.plans.find(p => p.id === student?.planId);
      
      const payload = {
        studentId: data.studentId,
        studentName: student?.name || 'Avulso',
        amount: data.amount,
        method: data.method,
        type: student ? 'mensalidade' as const : 'other' as const,
        date: Timestamp.fromDate(data.date),
        period: data.period,
        notes: data.notes || (student ? plan?.name : 'Outro') || 'Outro'
      };

      if (student) {
        const totalDuration = (plan?.durationMonths || 1) * (data.monthsCount || 1);
        await paymentsHook.processMensalidade(payload, student, totalDuration);
        
        // Log audit event for student payment status change
        await logActivity({
          action: 'RECEIVE_PAYMENT',
          category: 'payment',
          studentId: student.id,
          studentName: student.name,
          description: `Registrou recebimento de mensalidade de R$ ${Number(data.amount || 0).toFixed(2)} via ${data.method} (Período: ${data.period}, ${data.monthsCount || 1} mês(es)). Status de pagamento atualizado para Em Dia.`,
          details: {
            amount: data.amount,
            method: data.method,
            period: data.period,
            monthsCount: data.monthsCount || 1,
            newStatus: 'paid'
          }
        });
      } else {
        await paymentsHook.processPayment(payload);
        await logActivity({
          action: 'RECEIVE_PAYMENT',
          category: 'payment',
          studentName: 'Avulso',
          description: `Registrou recebimento avulso de R$ ${Number(data.amount || 0).toFixed(2)} via ${data.method}.`,
          details: {
            amount: data.amount,
            method: data.method
          }
        });
      }

      toast.success("Pagamento registrado!");
    } catch (error) {
      toast.error("Erro ao registrar pagamento.");
      throw error;
    }
  };

  const updatePaymentWithLog = async (id: string, data: any) => {
    await paymentsHook.updatePayment(id, data);
    await logActivity({
      action: 'UPDATE_PAYMENT_STATUS',
      category: 'payment',
      studentId: data.studentId,
      studentName: data.studentName,
      description: `Atualizou registro de pagamento (#${id.slice(0, 6)}): ${data.status ? `Status: ${data.status}` : ''} ${data.amount ? `Valor: R$ ${data.amount}` : ''}`.trim(),
      details: data
    });
  };

  const deletePaymentWithLog = async (id: string, paymentInfo?: any) => {
    await paymentsHook.deletePayment(id);
    await logActivity({
      action: 'DELETE_PAYMENT',
      category: 'payment',
      studentId: paymentInfo?.studentId,
      studentName: paymentInfo?.studentName,
      description: `Excluiu registro de pagamento (#${id.slice(0, 6)}) ${paymentInfo?.studentName ? `do aluno ${paymentInfo.studentName}` : ''} ${paymentInfo?.amount ? `no valor de R$ ${paymentInfo.amount}` : ''}`.trim(),
      details: paymentInfo
    });
  };

  return {
    payments: paymentsHook.payments,
    installments: installmentsHook.installments,
    loading: paymentsHook.loading || installmentsHook.loading,
    receiveInstallment,
    registerPayment,
    updatePayment: updatePaymentWithLog,
    deletePayment: deletePaymentWithLog,
    deleteInstallment: installmentsHook.deleteInstallment,
    createInstallments: async (data: {
      studentId: string;
      productName: string;
      totalAmount: number;
      installmentsCount: number;
      startDate: Date;
      paymentMethod: string;
    }) => {
      try {
        const student = studentsHook.students.find(s => s.id === data.studentId);
        const installmentAmount = data.totalAmount / data.installmentsCount;
        const saleId = `manual_${Date.now()}`;

        for (let i = 1; i <= data.installmentsCount; i++) {
          const dueDate = new Date(data.startDate);
          dueDate.setMonth(dueDate.getMonth() + i - 1);

          await installmentsHook.addInstallment({
            studentId: data.studentId,
            studentName: student?.name || 'Visitante',
            productName: data.productName,
            amount: installmentAmount,
            installmentNumber: i,
            totalInstallments: data.installmentsCount,
            dueDate: Timestamp.fromDate(dueDate),
            status: 'pending',
            saleId: saleId,
            paymentMethod: data.paymentMethod
          } as any);
        }
        toast.success(`${data.installmentsCount} parcelas geradas com sucesso!`);
      } catch (error) {
        console.error("Error creating installments:", error);
        toast.error("Erro ao gerar parcelas.");
        throw error;
      }
    }
  };
};
