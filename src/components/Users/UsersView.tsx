import React, { useState } from 'react';
import { 
  Shield, 
  Mail, 
  User as UserIcon, 
  CheckCircle2, 
  XCircle, 
  Edit2, 
  Trash2, 
  Search, 
  Settings as SettingsIcon, 
  Plus, 
  X, 
  Lock, 
  Check,
  Activity,
  Clock,
  ShieldCheck,
  History,
  ArrowRight,
  DollarSign,
  Filter,
  RefreshCw
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { collection, onSnapshot } from 'firebase/firestore';
import { BOOTSTRAP_SUPER_ADMIN_EMAILS, useAuth } from '../../contexts/AuthContext';
import { useUsers } from '../../application/hooks/useUsers';
import { useRoles } from '../../application/hooks/useRoles';
import { useStudents } from '../../application/hooks/useStudents';
import { useAuditLogs } from '../../application/hooks/useAuditLogs';
import { cn } from '../../utils/formatters';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'motion/react';

const AVAILABLE_PERMISSIONS = [
  { id: 'dashboard', label: 'Dashboard', description: 'Acesso ao painel principal e estatísticas' },
  { id: 'students', label: 'Alunos', description: 'Gestão de alunos, matrículas e graduações' },
  { id: 'instructors', label: 'Professores', description: 'Gestão de professores e instrutores' },
  { id: 'classes', label: 'Aulas', description: 'Criação e gestão de horários de aulas' },
  { id: 'mensalidades', label: 'Mensalidades', description: 'Controle de pagamentos de alunos' },
  { id: 'finance', label: 'Financeiro', description: 'Gestão de despesas e fluxo de caixa completo' },
  { id: 'inventory', label: 'Estoque', icon: 'ShoppingCart', description: 'Controle de produtos e vendas' },
  { id: 'users', label: 'Usuários', description: 'Gestão de acessos e cargos do sistema' },
  { id: 'website', label: 'Construtor de Site', description: 'Criação e edição do site público da academia' },
  { id: 'settings', label: 'Configurações', description: 'Configurações gerais da academia' },
  { id: 'checkin', label: 'Check-in', description: 'Acesso ao módulo de check-in' },
  { id: 'reports', label: 'Relatórios', description: 'Visualização de relatórios detalhados' }
];

const DEFAULT_ROLES = [
  { id: 'admin', name: 'Administrador', isStandard: true, defaultPermissions: { dashboard: true, students: true, instructors: true, classes: true, mensalidades: true, finance: true, inventory: true, website: true, settings: true, users: true, checkin: true, reports: true } },
  { id: 'tenant_admin', name: 'Admin do Sistema', isStandard: true, defaultPermissions: { dashboard: true, students: true, instructors: true, classes: true, mensalidades: true, finance: true, inventory: true, website: true, settings: true, users: true, checkin: true, reports: true } },
  { id: 'receptionist', name: 'Recepção', isStandard: true, defaultPermissions: { dashboard: true, students: true, instructors: true, classes: true, mensalidades: true, finance: true, inventory: true, website: false, settings: false, users: false, checkin: true, reports: true } },
  { id: 'professor', name: 'Professor', isStandard: true, defaultPermissions: { dashboard: true, students: true, instructors: true, classes: true, mensalidades: false, finance: false, inventory: false, website: false, settings: false, users: false, checkin: true, reports: false } },
  { id: 'user', name: 'Aluno', isStandard: true, defaultPermissions: { dashboard: false, students: false, instructors: false, classes: false, mensalidades: false, finance: false, inventory: false, website: false, settings: false, users: false, checkin: false, reports: false } },
  { id: 'checkin_tablet', name: 'Tablet Check-in', isStandard: true, defaultPermissions: { dashboard: false, students: false, instructors: false, classes: false, mensalidades: false, finance: false, inventory: false, website: false, settings: false, users: false, checkin: true, reports: false } }
];

export const UsersView = () => {
  const [activeSubTab, setActiveSubTab] = useState<'users' | 'roles' | 'pre-register' | 'logs'>('users');
  const [searchTerm, setSearchTerm] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logActionFilter, setLogActionFilter] = useState<string>('all');
  const { isSuperAdmin, masterDb } = useAuth();
  const [dynamicSuperAdminEmails, setDynamicSuperAdminEmails] = useState<string[]>([]);
  const { users, updateUser, deleteUser, addUser, updatePassword } = useUsers(true);
  const { roles, addRole, updateRole, deleteRole } = useRoles(true);
  const { students } = useStudents(true, true);
  const { logs, loading: logsLoading } = useAuditLogs(true);

  React.useEffect(() => {
    if (!isSuperAdmin || !masterDb) {
      setDynamicSuperAdminEmails([]);
      return;
    }
    const unsub = onSnapshot(
      collection(masterDb, 'super_admins'),
      (snap) => {
        const emails = snap.docs
          .filter((d) => d.data()?.active !== false)
          .map((d) => (d.data()?.email || d.id || '').toLowerCase().trim())
          .filter(Boolean);
        setDynamicSuperAdminEmails(emails);
      },
      () => {
        setDynamicSuperAdminEmails([]);
      }
    );
    return () => unsub();
  }, [isSuperAdmin, masterDb]);

  const superAdminEmailSet = React.useMemo(
    () =>
      new Set([
        ...BOOTSTRAP_SUPER_ADMIN_EMAILS.map((e) => e.toLowerCase().trim()),
        ...dynamicSuperAdminEmails
      ]),
    [dynamicSuperAdminEmails]
  );

  const filteredLogs = React.useMemo(() => {
    return logs.filter(log => {
      const q = logSearch.toLowerCase().trim();
      const matchesSearch = 
        !q ||
        (log.adminName && log.adminName.toLowerCase().includes(q)) ||
        (log.adminEmail && log.adminEmail.toLowerCase().includes(q)) ||
        (log.studentName && log.studentName.toLowerCase().includes(q)) ||
        (log.description && log.description.toLowerCase().includes(q));
      
      const matchesAction = logActionFilter === 'all' || log.action === logActionFilter;
      return matchesSearch && matchesAction;
    });
  }, [logs, logSearch, logActionFilter]);

  const displayRoles = React.useMemo(() => {
    const roleMap = new Map<string, any>();
    DEFAULT_ROLES.forEach(defRole => {
      const dbRole = roles.find((r: any) => r.id === defRole.id);
      if (dbRole) {
        roleMap.set(defRole.id, {
          ...dbRole,
          isStandard: true
        });
      } else {
        roleMap.set(defRole.id, {
          id: defRole.id,
          name: defRole.name,
          permissions: defRole.defaultPermissions,
          isStandard: true
        });
      }
    });

    roles.forEach((r: any) => {
      if (r.id && !roleMap.has(r.id)) {
        roleMap.set(r.id, r);
      }
    });

    return Array.from(roleMap.values());
  }, [roles]);

  const standardRoleIds = React.useMemo(
    () => new Set(DEFAULT_ROLES.map((r) => r.id)),
    []
  );

  const customRoles = React.useMemo(
    () => roles.filter((r: any) => r.id && !standardRoleIds.has(r.id)),
    [roles, standardRoleIds]
  );

  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [selectedUserForPassword, setSelectedUserForPassword] = useState<any>(null);
  const [newPassword, setNewPassword] = useState("");
  
  const [editingRole, setEditingRole] = useState<any>(null);
  const [roleFormData, setRoleFormData] = useState({
    name: '',
    permissions: AVAILABLE_PERMISSIONS.reduce((acc, curr) => ({ ...acc, [curr.id]: false }), {} as any)
  });
  const [userFormData, setUserFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'user',
    approved: true,
    studentId: '',
    googleOnly: false
  });

  const handleUpdateRole = async (userId: string, newRole: string) => {
    const targetUser = users.find((u) => u.id === userId);
    if (
      targetUser?.email &&
      superAdminEmailSet.has(targetUser.email.toLowerCase().trim()) &&
      newRole !== 'admin'
    ) {
      toast.error('Contas Super Admin são gerenciadas exclusivamente no CMS.');
      return;
    }

    try {
      await updateUser(userId, { role: newRole });
      toast.success("Cargo atualizado!");
    } catch (error: any) {
      console.error("Error updating role:", error);
      let detail: any = null;
      try {
        if (error.message?.includes('{')) {
          detail = JSON.parse(error.message);
        }
      } catch {
        detail = null;
      }
      toast.error(`Erro ao atualizar cargo: ${detail?.error || error.message || 'Permissão negada'}`);
    }
  };

  const handleToggleApproval = async (userId: string, currentStatus: boolean) => {
    try {
      await updateUser(userId, { approved: !currentStatus });
      toast.success(!currentStatus ? "Usuário aprovado!" : "Acesso revogado!");
    } catch (error: any) {
      console.error("Error toggling approval:", error);
      const detail = error.message?.includes('{') ? JSON.parse(error.message) : null;
      toast.error(`Erro ao alterar status: ${detail?.error || error.message || 'Permissão negada'}`);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const userId = userFormData.email.toLowerCase().trim();
      const payload = { ...userFormData, id: userId };
      
      if (userFormData.googleOnly) {
        delete (payload as any).password;
      }
      
      await addUser(payload as any);
      toast.success(userFormData.googleOnly ? "Usuário cadastrado para Google Login!" : "Usuário criado com sucesso!");
      setIsUserModalOpen(false);
      setUserFormData({
        name: '',
        email: '',
        password: '',
        role: 'user',
        approved: true,
        studentId: '',
        googleOnly: false
      });
    } catch (error: any) {
      console.error("Error creating user:", error);
      
      if (error.message?.includes('Identity Toolkit')) {
        const confirmGoogleOnly = confirm(
          "A API de criação de contas com senha está desativada no seu Firebase.\n\n" +
          "Deseja cadastrar este usuário apenas para 'Entrar com Google'? (Ele não terá senha manual, mas poderá entrar usando a conta Google dele)."
        );
        
        if (confirmGoogleOnly) {
          try {
            const userId = userFormData.email.toLowerCase().trim();
            // Remove password to trigger Firestore-only creation
            const { password, ...rest } = userFormData;
            await addUser({ ...rest, id: userId } as any);
            toast.success("Usuário cadastrado para acesso via Google!");
            setIsUserModalOpen(false);
            return;
          } catch (innerError: any) {
            toast.error("Erro no cadastro alternativo: " + innerError.message);
            return;
          }
        }
      }

      toast.error(error.message || "Erro ao criar usuário.", {
        duration: 10000 // Show link for longer
      });
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserForPassword || !newPassword) return;
    
    if (newPassword.length < 6) {
      toast.error("A senha deve ter pelo menos 6 caracteres.");
      return;
    }

    try {
      await updatePassword(selectedUserForPassword.id, newPassword);
      toast.success("Senha atualizada com sucesso!");
      setIsPasswordModalOpen(false);
      setNewPassword("");
      setSelectedUserForPassword(null);
    } catch (error: any) {
      toast.error(error.message || "Erro ao atualizar senha.");
      if (error.message?.includes('PERMISSION_DENIED') || error.message?.includes('Identity Toolkit')) {
        toast.error("A API de gerenciamento de senhas está desativada. Considere usar o Pré-cadastro Google.", { duration: 6000 });
      }
    }
  };

  const filteredUsers = users.filter((u) => {
    const normalizedEmail = (u.email || '').toLowerCase().trim();
    if (u.role === 'superadmin' || (normalizedEmail && superAdminEmailSet.has(normalizedEmail))) {
      return false;
    }
    return (
      u.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email?.toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRole) {
        await updateRole(editingRole.id, roleFormData);
        toast.success("Cargo atualizado!");
      } else {
        await addRole(roleFormData);
        toast.success("Cargo criado!");
      }
      setIsRoleModalOpen(false);
      setEditingRole(null);
      setRoleFormData({
        name: '',
        permissions: AVAILABLE_PERMISSIONS.reduce((acc, curr) => ({ ...acc, [curr.id]: false }), {} as any)
      });
    } catch (error) {
      toast.error("Erro ao salvar cargo.");
    }
  };

  const handleEditRole = (role: any) => {
    setEditingRole(role);
    const mergedPerms: any = {
      ...AVAILABLE_PERMISSIONS.reduce((acc, curr) => ({ ...acc, [curr.id]: false }), {} as any),
      ...(role.permissions || {})
    };
    if (
      (role.id === 'admin' || role.id === 'tenant_admin') ||
      (role.permissions && typeof role.permissions.website !== 'boolean' && role.permissions.settings === true)
    ) {
      mergedPerms.website = true;
    }
    setRoleFormData({
      name: role.name,
      permissions: mergedPerms
    });
    setIsRoleModalOpen(true);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-black text-black dark:text-white italic uppercase tracking-tighter">Acessos</h1>
          <p className="text-gray-500 dark:text-zinc-400 font-medium">Gerencie usuários, cargos e permissões do sistema.</p>
        </div>
        <div className="flex bg-gray-100 dark:bg-zinc-800/80 p-1 rounded-2xl border border-transparent dark:border-zinc-700/50 overflow-x-auto">
          <button 
            onClick={() => setActiveSubTab('users')}
            className={cn(
              "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0",
              activeSubTab === 'users' ? "bg-white dark:bg-zinc-900 text-black dark:text-white shadow-sm" : "text-gray-400 dark:text-zinc-400 hover:text-gray-600 dark:hover:text-zinc-200"
            )}
          >
            Usuários
          </button>
          <button 
            onClick={() => setActiveSubTab('roles')}
            className={cn(
              "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0",
              activeSubTab === 'roles' ? "bg-white dark:bg-zinc-900 text-black dark:text-white shadow-sm" : "text-gray-400 dark:text-zinc-400 hover:text-gray-600 dark:hover:text-zinc-200"
            )}
          >
            Cargos
          </button>
          <button 
            onClick={() => setActiveSubTab('pre-register')}
            className={cn(
              "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0",
              activeSubTab === 'pre-register' ? "bg-white dark:bg-zinc-900 text-black dark:text-white shadow-sm" : "text-gray-400 dark:text-zinc-400 hover:text-gray-600 dark:hover:text-zinc-200"
            )}
          >
            Pré-cadastro
          </button>
          <button 
            onClick={() => setActiveSubTab('logs')}
            className={cn(
              "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 shrink-0",
              activeSubTab === 'logs' ? "bg-white dark:bg-zinc-900 text-black dark:text-white shadow-sm" : "text-gray-400 dark:text-zinc-400 hover:text-gray-600 dark:hover:text-zinc-200"
            )}
          >
            <Activity className="w-3.5 h-3.5" />
            Logs de Auditoria
          </button>
        </div>
      </header>

      {activeSubTab === 'users' ? (
        <div className="p-6 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 shadow-sm rounded-[32px]">
          <div className="flex flex-col md:flex-row gap-4 mb-8">
            <div className="relative flex-1">
              <Search className="absolute w-5 h-5 text-gray-400 dark:text-zinc-500 left-4 top-1/2 -translate-y-1/2" />
              <input 
                type="text" 
                placeholder="Buscar usuários..." 
                className="w-full pl-12 pr-4 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-zinc-500"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button 
              onClick={() => setIsUserModalOpen(true)}
              className="px-8 py-4 bg-black dark:bg-white text-white dark:text-black rounded-2xl font-black uppercase italic tracking-widest hover:bg-gray-800 dark:hover:bg-zinc-200 transition-all shadow-xl flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              Novo Usuário
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left border-b border-gray-50 dark:border-zinc-800">
                  <th className="pb-4 px-4 text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500">Usuário</th>
                  <th className="pb-4 px-4 text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500">Cargo</th>
                  <th className="pb-4 px-4 text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500">Status</th>
                  <th className="pb-4 px-4 text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-zinc-800/60">
                {filteredUsers.map(user => (
                  <tr key={`user-row-${user.id}`} className="group hover:bg-gray-50/50 dark:hover:bg-zinc-800/40 transition-colors">
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-zinc-800 flex items-center justify-center text-gray-400 dark:text-zinc-400 font-bold overflow-hidden">
                          {user.photoURL ? <img src={user.photoURL} className="w-full h-full object-cover" alt="" /> : user.name?.charAt(0)}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-gray-900 dark:text-white">{user.name}</p>
                          <p className="text-[10px] text-gray-400 dark:text-zinc-500 font-medium">
                            {user.email}
                            {user.studentId && (
                              <span className="ml-2 px-2 py-0.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-full font-bold">
                                Aluno: {students.find(s => s.id === user.studentId)?.name || 'Perfil Vinculado'}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <select 
                        className="bg-transparent border-none text-xs font-bold text-gray-600 dark:text-zinc-300 focus:ring-0 cursor-pointer"
                        value={user.role || 'user'}
                        onChange={(e) => handleUpdateRole(user.id, e.target.value)}
                      >
                        <optgroup label="Cargos Padrão" className="dark:bg-zinc-900">
                          <option value="admin">Administrador</option>
                          <option value="tenant_admin">Admin do Sistema</option>
                          <option value="receptionist">Recepção</option>
                          <option value="professor">Professor</option>
                          <option value="user">Aluno</option>
                          <option value="checkin_tablet">Tablet Check-in</option>
                        </optgroup>
                        {customRoles.length > 0 && (
                          <optgroup label="Cargos Personalizados" className="dark:bg-zinc-900">
                            {customRoles.map(r => (
                              <option key={r.id} value={r.id}>{r.name}</option>
                            ))}
                          </optgroup>
                        )}
                        {user.role && !standardRoleIds.has(user.role) && !customRoles.some(r => r.id === user.role) && (
                          <option value={user.role}>{user.role}</option>
                        )}
                      </select>
                    </td>
                    <td className="py-4 px-4">
                      <button 
                        onClick={() => handleToggleApproval(user.id, user.approved)}
                        className={cn(
                          "flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest transition-all",
                          user.approved ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400" : "bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400"
                        )}
                      >
                        {user.approved ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {user.approved ? 'Aprovado' : 'Pendente'}
                      </button>
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={() => {
                            setSelectedUserForPassword(user);
                            setIsPasswordModalOpen(true);
                          }}
                          className="p-2 text-gray-300 dark:text-zinc-600 hover:text-black dark:hover:text-white transition-colors"
                          title="Alterar Senha"
                        >
                          <Lock className="w-5 h-5" />
                        </button>
                        <button 
                          onClick={async () => {
                            if (confirm("Excluir este usuário permanentemente?")) {
                              try {
                                await deleteUser(user.id);
                                toast.success("Usuário removido");
                              } catch (error: any) {
                                console.error("Error deleting user:", error);
                                const detail = error.message?.includes('{') ? JSON.parse(error.message) : null;
                                toast.error(`Erro ao excluir: ${detail?.error || error.message || 'Permissão negada'}`);
                              }
                            }
                          }}
                          className="p-2 text-gray-300 dark:text-zinc-600 hover:text-rose-500 transition-colors"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeSubTab === 'roles' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <button 
              onClick={() => {
                setEditingRole(null);
                setRoleFormData({
                  name: '',
                  permissions: AVAILABLE_PERMISSIONS.reduce((acc, curr) => ({ ...acc, [curr.id]: false }), {} as any)
                });
                setIsRoleModalOpen(true);
              }}
              className="p-8 border-2 border-dashed border-gray-200 dark:border-zinc-800 rounded-[32px] flex flex-col items-center justify-center gap-4 hover:border-black dark:hover:border-zinc-600 hover:bg-gray-50 dark:hover:bg-zinc-900/50 transition-all group"
            >
              <div className="w-12 h-12 bg-gray-100 dark:bg-zinc-800 rounded-2xl flex items-center justify-center text-gray-400 dark:text-zinc-400 group-hover:bg-black group-hover:text-white dark:group-hover:bg-white dark:group-hover:text-black transition-all">
                <Plus className="w-6 h-6" />
              </div>
              <p className="text-sm font-black uppercase italic tracking-widest text-gray-900 dark:text-white">Novo Cargo</p>
            </button>

            {displayRoles.map(role => (
              <div key={role.id} className="p-8 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 rounded-[32px] shadow-sm hover:shadow-xl transition-all relative group">
                <div className="flex items-center justify-between mb-6">
                  <div className="w-12 h-12 bg-gray-50 dark:bg-zinc-800 rounded-2xl flex items-center justify-center text-black dark:text-white">
                    <Shield className="w-6 h-6" />
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button 
                      onClick={() => handleEditRole(role)}
                      className="p-2 text-gray-400 hover:text-black dark:hover:text-white transition-colors"
                      title="Editar permissões"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {!role.isStandard && (
                      <button 
                        onClick={async () => {
                          if (confirm(`Excluir o cargo "${role.name}"?`)) {
                            await deleteRole(role.id);
                            toast.success("Cargo excluído");
                          }
                        }}
                        className="p-2 text-gray-400 hover:text-rose-500 transition-colors"
                        title="Excluir cargo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <h3 className="text-xl font-black text-black dark:text-white italic uppercase tracking-tighter">{role.name}</h3>
                  {role.isStandard && (
                    <span className="text-[9px] font-extrabold bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                      Padrão
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-zinc-400 font-bold uppercase tracking-widest">
                  {Object.values(role.permissions || {}).filter(v => v === true).length} Permissões Ativas
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : activeSubTab === 'pre-register' ? (
        <div className="max-w-2xl mx-auto p-12 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 shadow-sm rounded-[40px] animate-in slide-in-from-bottom-8 duration-700">
          <div className="text-center mb-12">
            <div className="w-20 h-20 bg-blue-50 dark:bg-blue-900/30 rounded-[24px] flex items-center justify-center text-blue-600 dark:text-blue-400 mx-auto mb-6">
              <Shield className="w-10 h-10" />
            </div>
            <h2 className="text-3xl font-black text-black dark:text-white italic uppercase tracking-tighter">Pré-cadastro Google</h2>
            <p className="text-gray-500 dark:text-zinc-400 font-medium max-w-md mx-auto mt-2">
              Cadastre usuários para acesso simplificado via conta Google. Ideal para contornar problemas de senha manual.
            </p>
          </div>

          <form 
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const userId = userFormData.email.toLowerCase().trim();
                const { password, ...rest } = userFormData;
                await addUser({ ...rest, id: userId, googleOnly: true } as any);
                toast.success("Usuário pré-cadastrado com sucesso!");
                setUserFormData({
                  name: '',
                  email: '',
                  password: '',
                  role: 'user',
                  approved: true,
                  studentId: '',
                  googleOnly: false
                });
              } catch (error: any) {
                toast.error(error.message || "Erro no pré-cadastro");
              }
            }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Nome Completo</label>
              <input 
                required
                type="text" 
                placeholder="Nome do colaborador ou aluno"
                className="w-full px-8 py-5 bg-gray-50 dark:bg-zinc-800 border-none rounded-3xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold text-gray-900 dark:text-white"
                value={userFormData.name}
                onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">E-mail Google</label>
              <input 
                required
                type="email" 
                placeholder="Ex: usuario@gmail.com"
                className="w-full px-8 py-5 bg-gray-50 dark:bg-zinc-800 border-none rounded-3xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold text-gray-900 dark:text-white"
                value={userFormData.email}
                onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Cargo</label>
                <select 
                  className="w-full px-8 py-5 bg-gray-50 dark:bg-zinc-800 border-none rounded-3xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold appearance-none cursor-pointer text-gray-900 dark:text-white"
                  value={userFormData.role}
                  onChange={(e) => setUserFormData({ ...userFormData, role: e.target.value })}
                >
                  <option value="admin">Administrador</option>
                  <option value="tenant_admin">Admin do Sistema</option>
                  <option value="receptionist">Recepção</option>
                  <option value="professor">Professor</option>
                  <option value="user">Aluno</option>
                  {customRoles.map(r => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Vincular Aluno</label>
                <select 
                  className="w-full px-8 py-5 bg-gray-50 dark:bg-zinc-800 border-none rounded-3xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold appearance-none cursor-pointer text-gray-900 dark:text-white"
                  value={userFormData.studentId}
                  onChange={(e) => setUserFormData({ ...userFormData, studentId: e.target.value })}
                >
                  <option value="">Opcional</option>
                  {students.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-6 bg-blue-50 dark:bg-blue-900/20 rounded-[32px] border border-blue-100 dark:border-blue-900/30 flex items-start gap-4">
              <div className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center shrink-0">
                <Check className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-blue-700 dark:text-blue-300">Fluxo Moderno</p>
                <p className="text-[10px] text-blue-600 dark:text-blue-400 leading-relaxed mt-1">
                  Ao salvar, o usuário já poderá logar usando o botão <strong>"Entrar com Google"</strong>. 
                  Não há necessidade de gerenciar senhas manuais.
                </p>
              </div>
            </div>

            <button 
              type="submit" 
              className="w-full py-6 bg-black dark:bg-white text-white dark:text-black font-black rounded-[32px] hover:bg-gray-800 dark:hover:bg-zinc-200 transition-all uppercase italic tracking-widest shadow-xl flex items-center justify-center gap-3"
            >
              <Plus className="w-6 h-6" />
              Finalizar Pré-cadastro
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-6 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 shadow-sm rounded-[28px] flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-2xl flex items-center justify-center shrink-0">
                <Activity className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500">Total de Registros</p>
                <p className="text-2xl font-black text-black dark:text-white">{logs.length}</p>
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 shadow-sm rounded-[28px] flex items-center gap-4">
              <div className="w-12 h-12 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center shrink-0">
                <DollarSign className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500">Alterações Financeiras</p>
                <p className="text-2xl font-black text-black dark:text-white">
                  {logs.filter(l => l.category === 'payment' || l.action?.includes('PAYMENT')).length}
                </p>
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 shadow-sm rounded-[28px] flex items-center gap-4">
              <div className="w-12 h-12 bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded-2xl flex items-center justify-center shrink-0">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500">Última Operação</p>
                <p className="text-xs font-bold text-black dark:text-white truncate max-w-[160px]">
                  {logs[0]?.createdAt 
                    ? format(logs[0].createdAt.toDate ? logs[0].createdAt.toDate() : new Date(logs[0].createdAt), 'dd/MM/yyyy HH:mm', { locale: ptBR })
                    : 'Nenhum registro'}
                </p>
              </div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="p-6 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 shadow-sm rounded-[32px] space-y-6">
            <div className="flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center">
              <div className="relative flex-1">
                <Search className="absolute w-5 h-5 text-gray-400 dark:text-zinc-500 left-4 top-1/2 -translate-y-1/2" />
                <input 
                  type="text" 
                  placeholder="Buscar por admin, aluno ou alteração realizada..." 
                  className="w-full pl-12 pr-4 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all text-sm font-medium text-gray-900 dark:text-white"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                />
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-2 md:pb-0">
                <button
                  onClick={() => setLogActionFilter('all')}
                  className={cn(
                    "px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                    logActionFilter === 'all' 
                      ? "bg-black dark:bg-white text-white dark:text-black shadow-sm" 
                      : "bg-gray-50 dark:bg-zinc-800 text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-700"
                  )}
                >
                  Todas as Ações
                </button>
                <button
                  onClick={() => setLogActionFilter('UPDATE_PAYMENT_STATUS')}
                  className={cn(
                    "px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                    logActionFilter === 'UPDATE_PAYMENT_STATUS' 
                      ? "bg-amber-500 text-white shadow-sm" 
                      : "bg-gray-50 dark:bg-zinc-800 text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-700"
                  )}
                >
                  Status / Vencimento
                </button>
                <button
                  onClick={() => setLogActionFilter('RECEIVE_PAYMENT')}
                  className={cn(
                    "px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                    logActionFilter === 'RECEIVE_PAYMENT' 
                      ? "bg-emerald-600 text-white shadow-sm" 
                      : "bg-gray-50 dark:bg-zinc-800 text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-700"
                  )}
                >
                  Recebimento
                </button>
                <button
                  onClick={() => setLogActionFilter('RECEIVE_INSTALLMENT')}
                  className={cn(
                    "px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                    logActionFilter === 'RECEIVE_INSTALLMENT' 
                      ? "bg-blue-600 text-white shadow-sm" 
                      : "bg-gray-50 dark:bg-zinc-800 text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-700"
                  )}
                >
                  Parcelas
                </button>
              </div>
            </div>

            {/* Logs List */}
            {logsLoading ? (
              <div className="p-12 text-center text-gray-400 dark:text-zinc-500 flex flex-col items-center justify-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-gray-400 dark:text-zinc-500" />
                <p className="text-sm font-medium">Carregando logs de auditoria...</p>
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="p-12 text-center border-2 border-dashed border-gray-100 dark:border-zinc-800 rounded-3xl flex flex-col items-center justify-center gap-3">
                <div className="w-12 h-12 bg-gray-50 dark:bg-zinc-800 text-gray-400 dark:text-zinc-500 rounded-2xl flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <p className="text-base font-bold text-gray-700 dark:text-zinc-300">Nenhum registro de log encontrado</p>
                <p className="text-xs text-gray-400 dark:text-zinc-500 max-w-sm">
                  {logSearch ? 'Nenhum resultado corresponde aos filtros aplicados.' : 'As alterações de status de pagamento, vencimento e recebimentos feitas por administradores serão registradas aqui.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-zinc-800 overflow-hidden">
                {filteredLogs.map((log, lIdx) => {
                  const logDate = log.createdAt?.toDate ? log.createdAt.toDate() : (log.createdAt ? new Date(log.createdAt) : new Date());
                  const isStatusChange = log.action === 'UPDATE_PAYMENT_STATUS';
                  const isReceive = log.action === 'RECEIVE_PAYMENT';
                  const isInstallment = log.action === 'RECEIVE_INSTALLMENT';
                  const isDelete = log.action === 'DELETE_PAYMENT';

                  return (
                    <div key={`audit-log-${log.id || lIdx}-${lIdx}`} className="py-4 hover:bg-gray-50/70 dark:hover:bg-zinc-800/40 p-4 rounded-2xl transition-colors">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        {/* Admin and Date */}
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-gray-900 dark:bg-zinc-700 text-white font-black text-xs flex items-center justify-center shrink-0 uppercase shadow-sm">
                            {log.adminName ? log.adminName.slice(0, 2) : 'AD'}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-black text-black dark:text-white">{log.adminName}</span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-zinc-300">
                                Admin
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-zinc-500 font-medium mt-0.5">
                              <Clock className="w-3.5 h-3.5" />
                              <span>{format(logDate, "dd/MM/yyyy 'às' HH:mm:ss", { locale: ptBR })}</span>
                              {log.adminEmail && (
                                <>
                                  <span>•</span>
                                  <span className="text-gray-400 dark:text-zinc-500 truncate max-w-[180px]">{log.adminEmail}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Action Badge & Student Name */}
                        <div className="flex items-center gap-2 flex-wrap">
                          {log.studentName && (
                            <span className="text-xs font-bold px-3 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-lg flex items-center gap-1.5 border border-blue-100/50 dark:border-blue-900/40">
                              <UserIcon className="w-3.5 h-3.5" />
                              Aluno: {log.studentName}
                            </span>
                          )}

                          {isStatusChange && (
                            <span className="text-xs font-bold px-3 py-1 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 rounded-lg border border-amber-100 dark:border-amber-900/40">
                              Alteração de Status/Vencimento
                            </span>
                          )}
                          {isReceive && (
                            <span className="text-xs font-bold px-3 py-1 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 rounded-lg border border-emerald-100 dark:border-emerald-900/40">
                              Recebimento de Mensalidade
                            </span>
                          )}
                          {isInstallment && (
                            <span className="text-xs font-bold px-3 py-1 bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 rounded-lg border border-sky-100 dark:border-sky-900/40">
                              Recebimento de Parcela
                            </span>
                          )}
                          {isDelete && (
                            <span className="text-xs font-bold px-3 py-1 bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 rounded-lg border border-rose-100 dark:border-rose-900/40">
                              Exclusão de Pagamento
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Description & Detail */}
                      <div className="mt-3 pl-13 pr-2">
                        <div className="p-3 bg-gray-50 dark:bg-zinc-800/60 rounded-xl border border-gray-100 dark:border-zinc-800 text-xs font-medium text-gray-800 dark:text-zinc-200 leading-relaxed">
                          {log.description}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <AnimatePresence>
        {isRoleModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setIsRoleModalOpen(false)} 
              className="absolute inset-0 bg-black/60 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }} 
              animate={{ opacity: 1, scale: 1 }} 
              exit={{ opacity: 0, scale: 0.95 }} 
              className="relative w-full max-w-2xl bg-white dark:bg-zinc-900 rounded-[40px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-transparent dark:border-zinc-800"
            >
              <div className="p-8 border-b border-gray-100 dark:border-zinc-800 flex items-center justify-between bg-gray-50/50 dark:bg-zinc-800/50">
                <div>
                  <h2 className="text-2xl font-black text-black dark:text-white italic uppercase tracking-tighter">
                    {editingRole ? 'Editar Cargo' : 'Novo Cargo'}
                  </h2>
                  <p className="text-sm text-gray-500 dark:text-zinc-400 font-medium">Defina o nome e as permissões de acesso.</p>
                </div>
                <button 
                  onClick={() => setIsRoleModalOpen(false)}
                  className="p-3 bg-white dark:bg-zinc-800 rounded-2xl shadow-sm text-gray-400 dark:text-zinc-400 hover:text-black dark:hover:text-white transition-colors border border-transparent dark:border-zinc-700"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleSaveRole} className="flex-1 overflow-y-auto p-8 space-y-8">
                <div className="space-y-4">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Nome do Cargo</label>
                  <input 
                    required
                    disabled={editingRole?.isStandard}
                    type="text" 
                    placeholder="Ex: Consultor Técnico"
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all font-bold text-gray-900 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed"
                    value={roleFormData.name}
                    onChange={(e) => setRoleFormData({ ...roleFormData, name: e.target.value })}
                  />
                </div>

                <div className="space-y-6">
                  <h3 className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Permissões de Módulo</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {AVAILABLE_PERMISSIONS.map(permission => (
                      <button
                        key={permission.id}
                        type="button"
                        onClick={() => setRoleFormData({
                          ...roleFormData,
                          permissions: {
                            ...roleFormData.permissions,
                            [permission.id]: !roleFormData.permissions[permission.id]
                          }
                        })}
                        className={cn(
                          "flex items-start gap-4 p-4 rounded-3xl border-2 transition-all text-left group",
                          roleFormData.permissions[permission.id] 
                            ? "bg-black dark:bg-white border-black dark:border-white text-white dark:text-black shadow-lg" 
                            : "bg-white dark:bg-zinc-800/60 border-gray-100 dark:border-zinc-700/60 text-gray-900 dark:text-white hover:border-gray-300 dark:hover:border-zinc-600"
                        )}
                      >
                        <div className={cn(
                          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors",
                          roleFormData.permissions[permission.id] ? "bg-white/10 dark:bg-black/10" : "bg-gray-50 dark:bg-zinc-700 text-gray-400 dark:text-zinc-400"
                        )}>
                          {roleFormData.permissions[permission.id] ? <Check className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                        </div>
                        <div>
                          <p className="text-sm font-black uppercase italic tracking-tighter leading-tight">{permission.label}</p>
                          <p className={cn(
                            "text-[10px] font-bold mt-1 leading-snug",
                            roleFormData.permissions[permission.id] ? "text-gray-400 dark:text-zinc-600" : "text-gray-400 dark:text-zinc-400"
                          )}>
                            {permission.description}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <button 
                  type="submit" 
                  className="w-full py-5 bg-black dark:bg-white text-white dark:text-black font-black rounded-[24px] hover:bg-gray-800 dark:hover:bg-zinc-200 transition-all uppercase italic tracking-widest shadow-xl flex items-center justify-center gap-3"
                >
                  <Check className="w-6 h-6" />
                  {editingRole ? 'Atualizar Cargo' : 'Criar Cargo'}
                </button>
              </form>
            </motion.div>
          </div>
        )}

        {isUserModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setIsUserModalOpen(false)} 
              className="absolute inset-0 bg-black/60 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }} 
              animate={{ opacity: 1, scale: 1 }} 
              exit={{ opacity: 0, scale: 0.95 }} 
              className="relative w-full max-w-lg bg-white dark:bg-zinc-900 rounded-[40px] shadow-2xl overflow-hidden border border-transparent dark:border-zinc-800"
            >
              <div className="p-8 border-b border-gray-100 dark:border-zinc-800 flex items-center justify-between bg-gray-50/50 dark:bg-zinc-800/50">
                <div>
                  <h2 className="text-2xl font-black text-black dark:text-white italic uppercase tracking-tighter">Novo Usuário</h2>
                  <p className="text-sm text-gray-500 dark:text-zinc-400 font-medium">Cadastre um novo colaborador ou aluno.</p>
                </div>
                <button 
                  onClick={() => setIsUserModalOpen(false)}
                  className="p-3 bg-white dark:bg-zinc-800 rounded-2xl shadow-sm text-gray-400 dark:text-zinc-400 hover:text-black dark:hover:text-white transition-colors border border-transparent dark:border-zinc-700"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleCreateUser} className="p-8 space-y-6 max-h-[70vh] overflow-y-auto">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Nome Completo</label>
                  <input 
                    required
                    type="text" 
                    placeholder="Nome do usuário"
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all font-bold text-gray-900 dark:text-white"
                    value={userFormData.name}
                    onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">E-mail</label>
                  <input 
                    required
                    type="email" 
                    placeholder="Email para acesso"
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all font-bold text-gray-900 dark:text-white"
                    value={userFormData.email}
                    onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Cargo</label>
                  <select 
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all font-bold appearance-none cursor-pointer text-gray-900 dark:text-white"
                    value={userFormData.role}
                    onChange={(e) => setUserFormData({ ...userFormData, role: e.target.value })}
                  >
                    <option value="admin">Administrador</option>
                    <option value="tenant_admin">Admin do Sistema</option>
                    <option value="receptionist">Recepção</option>
                    <option value="professor">Professor</option>
                    <option value="user">Aluno</option>
                    <option value="checkin_tablet">Tablet Check-in</option>
                    {customRoles.map(r => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Vincular a Aluno (Opcional)</label>
                  <select 
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all font-bold appearance-none cursor-pointer text-gray-900 dark:text-white"
                    value={userFormData.studentId}
                    onChange={(e) => {
                      const sid = e.target.value;
                      const student = students.find(s => s.id === sid);
                      setUserFormData({ 
                        ...userFormData, 
                        studentId: sid,
                        // Auto-fill if empty
                        name: !userFormData.name && student ? student.name : userFormData.name,
                        email: !userFormData.email && student ? student.email : userFormData.email
                      });
                    }}
                  >
                    <option value="">Nenhum aluno selecionado</option>
                    {students.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.email})</option>
                    ))}
                  </select>
                  <p className="text-[10px] text-gray-400 dark:text-zinc-500 ml-4">Isso vinculará este usuário ao perfil de um aluno existente.</p>
                </div>

                <div className="flex items-center gap-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-2xl border border-blue-100 dark:border-blue-900/30">
                  <button
                    type="button"
                    onClick={() => setUserFormData({ ...userFormData, googleOnly: !userFormData.googleOnly })}
                    className={cn(
                      "w-12 h-6 rounded-full transition-all relative",
                      userFormData.googleOnly ? "bg-blue-500" : "bg-gray-300 dark:bg-zinc-700"
                    )}
                  >
                    <div className={cn(
                      "absolute top-1 w-4 h-4 bg-white rounded-full transition-all",
                      userFormData.googleOnly ? "left-7" : "left-1"
                    )} />
                  </button>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-blue-700 dark:text-blue-300">Acesso apenas via Google</p>
                    <p className="text-[10px] text-blue-600 dark:text-blue-400">Não exige senha. Recomendado se a API do Firebase estiver desativada.</p>
                  </div>
                </div>

                {!userFormData.googleOnly && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between ml-4">
                      <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500">Senha</label>
                      <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-2 py-0.5 rounded-full uppercase tracking-tighter">Requer Auth API</span>
                    </div>
                    <input 
                      required
                      type="password" 
                      placeholder="Defina uma senha"
                      className="w-full px-6 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all font-bold text-gray-900 dark:text-white"
                      value={userFormData.password}
                      onChange={(e) => setUserFormData({ ...userFormData, password: e.target.value })}
                    />
                  </div>
                )}

                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 rounded-2xl border border-amber-100 dark:border-amber-900/30">
                  <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 leading-relaxed">
                    <Shield className="w-3 h-3 inline mr-1" />
                    <strong>Nota:</strong> O usuário já poderá acessar o sistema usando este e-mail e a senha definida acima.
                  </p>
                </div>

                <div className="flex items-center gap-4 p-4 bg-gray-50 dark:bg-zinc-800 rounded-2xl border-2 border-transparent">
                  <button
                    type="button"
                    onClick={() => setUserFormData({ ...userFormData, approved: !userFormData.approved })}
                    className={cn(
                      "w-12 h-6 rounded-full transition-all relative",
                      userFormData.approved ? "bg-emerald-500" : "bg-gray-300 dark:bg-zinc-700"
                    )}
                  >
                    <div className={cn(
                      "absolute top-1 w-4 h-4 bg-white rounded-full transition-all",
                      userFormData.approved ? "left-7" : "left-1"
                    )} />
                  </button>
                  <span className="text-xs font-bold text-gray-600 dark:text-zinc-300">Acesso já aprovado</span>
                </div>

                <button 
                  type="submit" 
                  className="w-full py-5 bg-black dark:bg-white text-white dark:text-black font-black rounded-[24px] hover:bg-gray-800 dark:hover:bg-zinc-200 transition-all uppercase italic tracking-widest shadow-xl flex items-center justify-center gap-3"
                >
                  <Plus className="w-6 h-6" />
                  Criar Usuário
                </button>
              </form>
            </motion.div>
          </div>
        )}
        {isPasswordModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setIsPasswordModalOpen(false)} 
              className="absolute inset-0 bg-black/60 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }} 
              animate={{ opacity: 1, scale: 1 }} 
              exit={{ opacity: 0, scale: 0.95 }} 
              className="relative w-full max-w-md bg-white dark:bg-zinc-900 rounded-[40px] shadow-2xl overflow-hidden border border-transparent dark:border-zinc-800"
            >
              <div className="p-8 border-b border-gray-100 dark:border-zinc-800 flex items-center justify-between bg-gray-50/50 dark:bg-zinc-800/50">
                <div>
                  <h2 className="text-2xl font-black text-black dark:text-white italic uppercase tracking-tighter whitespace-nowrap">Alterar Senha</h2>
                  <p className="text-sm text-gray-500 dark:text-zinc-400 font-medium">Defina uma nova senha para o usuário.</p>
                </div>
                <button 
                  onClick={() => setIsPasswordModalOpen(false)}
                  className="p-3 bg-white dark:bg-zinc-800 rounded-2xl shadow-sm text-gray-400 dark:text-zinc-400 hover:text-black dark:hover:text-white transition-colors border border-transparent dark:border-zinc-700"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleUpdatePassword} className="p-8 space-y-6">
                <div className="p-4 bg-gray-50 dark:bg-zinc-800 rounded-2xl border border-gray-100 dark:border-zinc-700 mb-4">
                  <p className="text-xs font-bold text-gray-500 dark:text-zinc-400 uppercase tracking-widest mb-1">Usuário</p>
                  <p className="text-sm font-black text-black dark:text-white">{selectedUserForPassword?.name}</p>
                  <p className="text-[10px] text-gray-400 dark:text-zinc-500 font-medium">{selectedUserForPassword?.email}</p>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-zinc-500 ml-4">Nova Senha</label>
                  <input 
                    required
                    type="password" 
                    placeholder="Mínimo 6 caracteres"
                    className="w-full px-6 py-4 bg-gray-50 dark:bg-zinc-800 border-none rounded-2xl focus:ring-2 focus:ring-gray-200 dark:focus:ring-zinc-700 outline-none transition-all font-bold text-gray-900 dark:text-white"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoFocus
                  />
                </div>

                <button 
                  type="submit" 
                  className="w-full py-5 bg-black dark:bg-white text-white dark:text-black font-black rounded-[24px] hover:bg-gray-800 dark:hover:bg-zinc-200 transition-all uppercase italic tracking-widest shadow-xl flex items-center justify-center gap-3"
                >
                  <Check className="w-6 h-6" />
                  Salvar Nova Senha
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
