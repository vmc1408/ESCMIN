import React, { useState, useEffect } from 'react';
import { Camera, RefreshCw, ChevronDown, CheckCircle2, XCircle, Shield, Plus, Search, Edit2, Trash2, Save, X, Loader2, Mail, User, MoreVertical, Key, Zap, LogIn, Upload, GraduationCap, BookOpen, Building2 } from 'lucide-react';
import { fetchAll, saveData, deleteData, uploadImage, fetchById, fetchQuery } from '../lib/database';
import { supabase } from '../lib/supabase';
import { cn } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { motion, AnimatePresence } from 'motion/react';
import { UserProfile, UserRole, Teacher } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useUnits } from '../contexts/UnitContext';
import { findTeacherForUser } from '../lib/teacherScope';
import { getItemUnitId, isItemInUnit } from '../lib/unitService';
import { PageHeader } from '../components/PageHeader';
import Webcam from 'react-webcam';

export function Users() {
  const { user: userAuth, profile: currentProfile, refreshProfile, isAdmin, isDirector, isSecretary, switchUser } = useAuth();
  const { units, activeUnits, getUnitName, isRestricted, selectedUnitId } = useUnits();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [sortBy, setSortBy] = useState<'name' | 'created_at'>('name');
  const [groupBy, setGroupBy] = useState<'none' | 'role' | 'status'>('none');
  const [notification, setNotification] = useState<{ type: 'success' | 'err', message: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'directory' | 'permissions'>('directory');

  // Webcam
  const webcamRef = React.useRef<Webcam>(null);
  const [showWebcam, setShowWebcam] = useState(false);

  const closeWebcam = React.useCallback(() => {
    try {
      const stream = (webcamRef.current as any)?.stream || ((webcamRef.current as any)?.video?.srcObject as MediaStream | null);
      if (stream && typeof stream.getTracks === 'function') {
        stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
      }
    } catch {}
    setShowWebcam(false);
  }, []);

  useEffect(() => {
    if (!isEditing && showWebcam) {
      closeWebcam();
    }
  }, [isEditing, showWebcam, closeWebcam]);

  // Form
  const [formData, setFormData] = useState({
    email: '',
    name: '',
    role: 'secretario' as UserRole,
    status: 'active' as 'active' | 'inactive',
    avatar_url: '',
    pin: '',
    teacher_id: '',
    unit_id: 'all'
  });

  const [passwordData, setPasswordData] = useState({ newPassword: '', confirmPassword: '' });
  const [newEmail, setNewEmail] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [updatingSecurity, setUpdatingSecurity] = useState(false);

  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 8000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const handleResetPassword = async (email: string) => {
    if (!email) return;
    try {
      setSendingReset(true);
      
      if (userAuth?.uid === 'master-admin') {
        setNotification({ type: 'success', message: 'Simulação: E-mail de redefinição enviado com sucesso!' });
        return;
      }
      
      const { error } = await supabase.auth.resetPasswordForEmail(email.toLowerCase().trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      
      if (error) throw error;
      
      setNotification({ 
        type: 'success', 
        message: 'E-mail de redefinição enviado para o ESCMIN! Verifique sua caixa de entrada.' 
      });
    } catch (error: any) {
      console.error('Erro ao enviar reset:', error);
      setNotification({ type: 'err', message: 'Erro ao enviar e-mail. Verifique se o endereço está correto.' });
    } finally {
      setSendingReset(false);
    }
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      let managers: UserProfile[] = [];
      let registered: any[] = [];
      let teachersData: Teacher[] = [];

      if (isAdmin || isDirector) {
        // Admins and Directors can see everyone
        const [usersData, registryData, loadedTeachers] = await Promise.all([
          fetchAll('users', '*', 'name'),
          fetchAll('email_registry', '*', 'email'),
          fetchAll('teachers', '*', 'name')
        ]);
        managers = usersData as UserProfile[];
        registered = registryData as any[];
        teachersData = (loadedTeachers as Teacher[]) || [];
      } else if (currentProfile) {
        // Secretaries (or others) only see themselves
        managers = [currentProfile];
        const loadedTeachers = await fetchAll('teachers', '*', 'name');
        teachersData = (loadedTeachers as Teacher[]) || [];
      }
      setTeachers(teachersData);
      
      // deduplication Logic: Prioritize profiles with UID over pre-registered ones (Email ID)
      const uniqueUsersMap = new Map<string, UserProfile>();
      
      // 1. Process Managers first
      if (managers && managers.length > 0) {
        managers.forEach(u => {
          // Use lowercase email as primary key to properly group and deduplicate duplicates
          const key = u.email?.toLowerCase().trim() || u.id || Math.random().toString();
          const existing = uniqueUsersMap.get(key);
          
          const isPreReg = u.is_pre_registered === true;
          
          if (!existing) {
            uniqueUsersMap.set(key, u);
          } else {
            const existingIsPreReg = existing.is_pre_registered === true;
            if (existingIsPreReg && !isPreReg) {
               uniqueUsersMap.set(key, u);
            }
          }
        });
      }

      // 2. Add those from email_registry who are not in uniqueUsersMap yet
      if (registered && registered.length > 0) {
        registered.forEach(reg => {
          if (!reg.email) return;
          const emailKey = reg.email.toLowerCase().trim();
          
          // Check if this email is already represented in uniqueUsersMap
          const alreadyRepresented = Array.from(uniqueUsersMap.values()).some(u => u.email?.toLowerCase() === emailKey);
          
          if (!alreadyRepresented) {
            // Create a virtual profile for the UI
            uniqueUsersMap.set(emailKey, {
              id: reg.id || emailKey,
              email: reg.email,
              name: reg.name || reg.email.split('@')[0],
              role: (reg.role as any) || 'secretario',
              status: 'inactive', // Default to inactive if profile not created
              is_pre_registered: true,
              teacher_id: reg.teacher_id || undefined,
              unit_id: getItemUnitId(reg) || 'all',
              created_at: reg.registered_at || reg.created_at || new Date().toISOString()
            } as UserProfile);
          }
        });
      }
      
      setUsers(Array.from(uniqueUsersMap.values()));
    } catch (error) {
      console.error('Error fetching users:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [isAdmin, isDirector, isSecretary, currentProfile]);

  const handleEdit = (user: UserProfile) => {
    // RBAC check: only admin can edit anyone. Director can edit secretaries, assistants, teachers and self. User can edit self.
    const canEdit = isAdmin || 
                  (isDirector && (user.role === 'secretario' || user.role === 'assistente' || user.role === 'professor' || user.role === 'docente' || user.id === userAuth?.uid)) ||
                  (user.id === userAuth?.uid);
    
    if (!canEdit) {
      setNotification({ type: 'err', message: 'Você não tem permissão para editar este perfil.' });
      return;
    }

    const matchedTeacher = (user.role === 'professor' || user.role === 'docente') 
      ? findTeacherForUser(user, teachers) 
      : null;

    setSelectedUser(user);
    setFormData({
      email: user.email,
      name: user.name || user.full_name || '',
      role: user.role,
      status: user.status,
      avatar_url: user.avatar_url || '',
      pin: user.pin || '',
      teacher_id: user.teacher_id || matchedTeacher?.id || '',
      unit_id: getItemUnitId(user) || 'all'
    });
    setNewEmail(user.email);
    setPasswordData({ newPassword: '', confirmPassword: '' });
    closeWebcam();
    setIsEditing(true);
  };

  const handleAddNew = () => {
    setSelectedUser(null);
    setFormData({
      email: '',
      name: '',
      role: 'secretario',
      status: 'active',
      avatar_url: '',
      pin: '',
      teacher_id: '',
      unit_id: isRestricted ? selectedUnitId : 'all'
    });
    setNewEmail('');
    setPasswordData({ newPassword: '', confirmPassword: '' });
    closeWebcam();
    setIsEditing(true);
  };

  const handleCapture = async () => {
    if (!webcamRef.current) return;
    
    const imageSrc = webcamRef.current.getScreenshot();
    if (!imageSrc) return;

    try {
      setUploadingAvatar(true);
      // Convert base64 to blob
      const res = await fetch(imageSrc);
      const blob = await res.blob();
      const file = new File([blob], `webcam_${Date.now()}.jpg`, { type: 'image/jpeg' });
      
      const url = await uploadImage(file, 'students', `avatars/${Date.now()}_webcam.jpg`);
      setFormData(prev => ({ ...prev, avatar_url: url }));
      setNotification({ type: 'success', message: 'Foto capturada e salva!' });
      closeWebcam();
    } catch (error) {
      setNotification({ type: 'err', message: 'Erro ao capturar foto.' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploadingAvatar(true);
      const url = await uploadImage(file, 'students', `avatars/${Date.now()}_${file.name}`);
      setFormData(prev => ({ ...prev, avatar_url: url }));
      setNotification({ type: 'success', message: 'Avatar carregado com sucesso!' });
    } catch (error) {
      setNotification({ type: 'err', message: 'Erro ao carregar avatar.' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleUpdateSecurity = async () => {
    if (!userAuth || userAuth.uid !== selectedUser?.id || userAuth.uid === 'master-admin') {
      setNotification({ type: 'err', message: 'Configurações de segurança não podem ser alteradas no modo Master/Demo.' });
      return;
    }
    
    setUpdatingSecurity(true);
    try {
      // 1. Update Email if changed
      if (newEmail !== userAuth.email && newEmail) {
        const { error } = await supabase.auth.updateUser({ email: newEmail });
        if (error) throw error;
        setNotification({ type: 'success', message: 'Verificação enviada para o novo e-mail!' });
      }

      // 2. Update Password if provided
      if (passwordData.newPassword) {
        if (passwordData.newPassword !== passwordData.confirmPassword) {
          throw new Error('As senhas não coincidem');
        }
        const { error } = await supabase.auth.updateUser({ password: passwordData.newPassword });
        if (error) throw error;
        setNotification({ type: 'success', message: 'Senha atualizada com sucesso!' });
        setPasswordData({ newPassword: '', confirmPassword: '' });
      }
    } catch (error: any) {
      setNotification({ type: 'err', message: error.message });
    } finally {
      setUpdatingSecurity(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Security check: Non-admins (e.g. Diretor) cannot assign admin role, edit admins, or alter their own role
      if (!isAdmin) {
        if (formData.role === 'admin') {
          throw new Error('Somente o Administrador Geral pode atribuir ou conceder o perfil de Administrador.');
        }
        if (selectedUser && selectedUser.role === 'admin') {
          throw new Error('Você não tem permissão para modificar um perfil de Administrador.');
        }
        if (selectedUser && userAuth?.uid === selectedUser.id && formData.role !== selectedUser.role) {
          throw new Error('Você não tem permissão para alterar seu próprio nível de acesso.');
        }
      }

      if (selectedUser) {
        // Safety Check: Last Admin
        const activeAdmins = users.filter(u => u.role === 'admin' && u.status === 'active');
        const isEditingLastAdmin = selectedUser.role === 'admin' && 
                                  selectedUser.status === 'active' && 
                                  activeAdmins.length === 1 && 
                                  activeAdmins[0].id === selectedUser.id;

        const isDeactivatingOrChangingRole = formData.status === 'inactive' || formData.role !== 'admin';

        if (isEditingLastAdmin && isDeactivatingOrChangingRole) {
          throw new Error('Não é possível desativar ou alterar o cargo do único administrador ativo do sistema.');
        }

        const resolvedUnitId = (isRestricted ? selectedUnitId : formData.unit_id) || 'all';
        const rawObs = (selectedUser as any).observations;
        const cleanObservations = typeof rawObs === 'string'
          ? rawObs.replace(/\s*\[UNIT_ID:[^\]]+\]/g, '').trim()
          : rawObs;

        // Sync name/full_name
        const updatePayload = {
          ...selectedUser,
          ...formData,
          unit_id: resolvedUnitId,
          ...(cleanObservations !== undefined ? { observations: cleanObservations } : {}),
          is_pre_registered: selectedUser.is_pre_registered,
          full_name: formData.name,
          last_login: selectedUser.last_login || null,
          created_at: selectedUser.created_at,
          updated_at: new Date().toISOString()
        };

        // Security check: Prevent self-demotion
        if (userAuth?.uid === selectedUser.id) {
          if (formData.role !== 'admin' && selectedUser.role === 'admin') {
            throw new Error('Você não pode remover seu próprio privilégio de Administrador.');
          }
          if (formData.status !== 'active' && selectedUser.status === 'active') {
             // Inactivating self is risky, checking if last admin
             const activeAdmins = users.filter(u => u.role === 'admin' && u.status === 'active');
             if (activeAdmins.length === 1 && activeAdmins[0].id === userAuth.uid) {
               throw new Error('Você é o único administrador ativo do sistema e não pode desativar seu próprio perfil.');
             }
          }
        }

        // Security check: Protect last admin when editing others
        if (selectedUser.role === 'admin' && selectedUser.status === 'active') {
          const activeAdmins = users.filter(u => u.role === 'admin' && u.status === 'active');
          const isLeavingSystemWithoutAdmin = activeAdmins.length === 1 && 
                                           activeAdmins[0].id === selectedUser.id && 
                                           (formData.role !== 'admin' || formData.status !== 'active');
          
          if (isLeavingSystemWithoutAdmin) {
            throw new Error('Este é o único administrador ativo. Promova outro usuário a Administrador antes de alterar este perfil.');
          }
        }

        await saveData('users', selectedUser.id, updatePayload);
        
        // Sincroniza com email_registry se o usuário tiver e-mail cadastrado
        if (selectedUser.email) {
          const emailId = selectedUser.email.toLowerCase().trim();
          try {
            const registryCheck = await fetchById('email_registry', emailId).catch(() => null);
            const rawRegObs = (registryCheck as any)?.observations;
            const cleanRegObs = typeof rawRegObs === 'string'
              ? rawRegObs.replace(/\s*\[UNIT_ID:[^\]]+\]/g, '').trim()
              : rawRegObs;
            await saveData('email_registry', emailId, {
              ...(registryCheck || { id: emailId, email: emailId, registered_at: new Date().toISOString(), status: 'active' }),
              id: emailId,
              email: emailId,
              role: formData.role,
              teacher_id: formData.teacher_id || null,
              unit_id: resolvedUnitId,
              ...(cleanRegObs !== undefined ? { observations: cleanRegObs } : {})
            });
            console.log("[Segurança] Registro central em email_registry atualizado para o cargo e polo:", formData.role, resolvedUnitId);
          } catch (regErr) {
            console.warn("Falha ao atualizar email_registry durante edição:", regErr);
          }

          try {
            localStorage.setItem(`user_unit_${emailId}`, resolvedUnitId);
            localStorage.setItem(`user_unit_${selectedUser.id}`, resolvedUnitId);
          } catch {}
        }
        
        // Handle security if it's the current user
        if (userAuth?.uid === selectedUser.id) {
          try {
            await supabase.auth.updateUser({
              data: { unit_id: resolvedUnitId }
            });
          } catch {}
          try {
            if (resolvedUnitId !== 'all') {
              localStorage.setItem('selected_global_unit_id', resolvedUnitId);
            }
            window.dispatchEvent(new Event('units-updated'));
          } catch {}
          if (newEmail !== userAuth.email || passwordData.newPassword) {
            await handleUpdateSecurity();
          }
        }

        if (userAuth?.uid === selectedUser.id && refreshProfile) {
          await refreshProfile();
        }

        setNotification({ type: 'success', message: 'Usuário atualizado com sucesso!' });
      } else {
        // New user - Save to Firestore
        const emailId = formData.email.toLowerCase().trim();
        
        // 1. Check in current list first (performance)
        const existsLocally = users.find(u => u.email.toLowerCase() === emailId);
        if (existsLocally) {
          throw new Error('Este e-mail já possui um cadastro no sistema. Localize-o na lista para editar ou reativar.');
        }

        // 2. CHECK DEDICATED REGISTRY (CARTORIO DIGITAL)
        try {
          // Check by ID first (faster)
          const registryCheck = await fetchById('email_registry', emailId);
          if (registryCheck) {
            throw new Error('BLOQUEIO CENTRAL: Este e-mail já foi utilizado em um cadastro anterior. Por segurança, o sistema impede a reutilização imediata. Para liberar este e-mail, o administrador deve acessar o "Cartório de Registros" e remover o bloqueio.');
          }
        } catch (regErr: any) {
          if (regErr.message.includes('BLOQUEIO CENTRAL')) throw regErr;
          console.warn('Registro histórico não disponível:', regErr.message);
        }

        // 2. Double check by fetching across all sources (safety)
        try {
          // 2a. Check by ID (pre-registered)
          const preRegData = await fetchById('users', emailId);
          if (preRegData && preRegData.is_pre_registered === false && preRegData.id !== emailId) {
             throw new Error('Este e-mail já está vinculado a um perfil ativo no sistema (UID).');
          }

          // Check by email field
          const existingMatches = await fetchQuery('users', 'email', '==', emailId);
          if (existingMatches && existingMatches.length > 0) {
             const realProfile = existingMatches.find(m => m.id !== emailId);
             if (realProfile) {
               throw new Error('Este e-mail já está vinculado a um perfil ativo no sistema.');
             }
          }
        } catch (e: any) {
          if (e.message.includes('vinculado') || e.message.includes('ativa')) throw e;
        }

        const assignedUnitId = (isRestricted ? selectedUnitId : formData.unit_id) || 'all';

        // 3. Register in the global registry FIRST
        try {
          await saveData('email_registry', emailId, { 
            id: emailId,
            email: emailId, 
            role: formData.role,
            teacher_id: formData.teacher_id || null,
            unit_id: assignedUnitId,
            registered_at: new Date().toISOString(),
            status: 'blocked'
          });
        } catch (regErr) {
          console.warn("Registry update failed, but proceeding.");
        }

        // 4. Save the user profile
        await saveData('users', emailId, {
          id: emailId,
          email: emailId,
          name: formData.name,
          full_name: formData.name,
          role: formData.role,
          status: formData.status,
          pin: formData.pin,
          teacher_id: formData.teacher_id || null,
          unit_id: assignedUnitId,
          created_at: new Date().toISOString(),
          is_pre_registered: true
        });

        try {
          localStorage.setItem(`user_unit_${emailId}`, assignedUnitId);
        } catch {}

        setNotification({ type: 'success', message: 'Usuário pré-cadastrado com sucesso!' });
      }
      setIsEditing(false);
      fetchData();
    } catch (error: any) {
      setNotification({ type: 'err', message: error.message || 'Erro ao salvar usuário.' });
    } finally {
      setLoading(false);
      setTimeout(() => setNotification(null), 4000);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const targetUser = users.find(u => u.id === id);
      if (!targetUser) return;

      if (!isAdmin && (targetUser.role === 'admin' || targetUser.role === 'diretor')) {
        throw new Error('Acesso restrito: apenas o Administrador Geral pode excluir administradores ou diretores.');
      }

      console.log('Iniciando exclusão do usuário:', id);
      setLoading(true);

      // Safety Check: Self-Deletion
      if (userAuth?.uid === id) {
        throw new Error('Você não pode excluir seu próprio perfil administrativo. Se deseja sair, outro administrador deve remover seu acesso.');
      }

      // Safety Check: Last Admin
      const activeAdmins = users.filter(u => u.role === 'admin' && u.status === 'active');
      const isDeletingLastAdmin = targetUser.role === 'admin' && 
                                 targetUser.status === 'active' && 
                                 activeAdmins.length === 1 && 
                                 activeAdmins[0].id === targetUser.id;

      if (isDeletingLastAdmin) {
        throw new Error('Não é possível excluir o único administrador ativo do sistema.');
      }

      await deleteData('users', id);
      
      // Limpeza do Cartório de E-mails para permitir recadastro futuro
      if (targetUser.email) {
        const emailToUnblock = targetUser.email.toLowerCase().trim();
        try {
          // No email_registry, o ID é o próprio e-mail
          await deleteData('email_registry', emailToUnblock);
          console.log(`[Segurança] E-mail ${emailToUnblock} liberado para novo uso.`);
        } catch (e) {
          console.log('E-mail não constava no registro central.');
        }

        // Extra safety: Try to delete by email too if it's different from ID (cleanup ghost profiles)
        if (emailToUnblock !== id.toLowerCase()) {
           try {
             await deleteData('users', emailToUnblock);
           } catch (e) {
             console.log('Sem perfil fantasma para limpar.');
           }
        }
      }
      
      setNotification({ type: 'success', message: 'Usuário removido com sucesso!' });
      setIsDeleting(null);
      fetchData();
    } catch (error: any) {
      console.error('Erro ao excluir usuário:', error);
      setNotification({ type: 'err', message: error.message || 'Falha ao excluir usuário. Verifique suas permissões.' });
      setIsDeleting(null);
      setLoading(false);
      setTimeout(() => setNotification(null), 8000);
      return; // Return early to avoid the finally notification clear if we want a specific duration
    } finally {
      if (loading) { // Only clear if we were loading (successful path)
        setLoading(false);
        setTimeout(() => setNotification(null), 4000);
      }
    }
  };

  const sortedUsers = [...users].sort((a, b) => {
    if (sortBy === 'name') {
      return (a.name || '').localeCompare(b.name || '');
    } else {
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    }
  });

  const getRoleColor = (role: string, status?: string) => {
    if (status === 'inactive') return 'bg-slate-100 text-slate-500 border-slate-200';
    
    switch (role?.toLowerCase()) {
      case 'administrador':
      case 'admin':
        return 'bg-violet-50 text-violet-600 border-violet-100';
      case 'diretor':
        return 'bg-emerald-50 text-emerald-600 border-emerald-100';
      case 'secretario':
        return 'bg-amber-50 text-amber-600 border-amber-100';
      case 'assistente':
        return 'bg-blue-50 text-blue-600 border-blue-100';
      case 'professor':
      case 'docente':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      default:
        return 'bg-slate-50 text-slate-500 border-slate-100';
    }
  };

  const getRoleIconColor = (role: string, status?: string) => {
    if (status === 'inactive') return 'bg-slate-50 text-slate-400';
    
    switch (role?.toLowerCase()) {
      case 'administrador':
      case 'admin':
        return 'bg-violet-50 text-violet-500';
      case 'diretor':
        return 'bg-emerald-50 text-emerald-500';
      case 'secretario':
        return 'bg-amber-50 text-amber-500';
      case 'assistente':
        return 'bg-blue-50 text-blue-500';
      case 'professor':
      case 'docente':
        return 'bg-indigo-50 text-indigo-600';
      default:
        return 'bg-slate-50 text-slate-400';
    }
  };

  const filteredUsers = sortedUsers.filter(u => {
    // 1. Search Filter
    const matchesSearch = (u.name || '').toLowerCase().includes(search.toLowerCase()) ||
                         (u.email || '').toLowerCase().includes(search.toLowerCase());
    
    if (!matchesSearch) return false;

    // 2. Role-Based Access Control (RBAC) & Unit Filter
    // ALWAYS permit self-visibility (Identification)
    const isSelf = u.id === userAuth?.uid || (u.email && userAuth?.email && u.email.toLowerCase() === userAuth?.email?.toLowerCase());
    if (isSelf) return true;

    if (isRestricted) {
      const targetUnit = getItemUnitId(u);
      if (!targetUnit || targetUnit === 'all' || !isItemInUnit(targetUnit, selectedUnitId, units)) {
        return false;
      }
    }

    if (isAdmin) return true; // Admin sees everyone in scope
    
    if (isDirector) {
      // Director sees secretaries, assistants and teachers in scope
      return u.role === 'secretario' || u.role === 'assistente' || u.role === 'professor' || u.role === 'docente';
    }
    
    // Secretary / Assistant / Teacher only see themselves (already handled by isSelf above)
    return false;
  });

  const groupedUsers = React.useMemo(() => {
    if (groupBy === 'none') {
      return { 'Todos os Usuários': filteredUsers };
    }
    
    return filteredUsers.reduce((acc, user) => {
      const key = groupBy === 'role' ? user.role : user.status;
      const groupName = groupBy === 'role' 
        ? (key === 'admin' ? 'Administradores' : key === 'diretor' ? 'Diretoria' : key === 'secretario' ? 'Secretários Acadêmicos' : key === 'assistente' ? 'Assistentes de Secretaria' : 'Professores e Docentes')
        : (key === 'active' ? 'Ativos' : 'Inativos');
        
      if (!acc[groupName]) acc[groupName] = [];
      acc[groupName].push(user);
      return acc;
    }, {} as Record<string, UserProfile[]>);
  }, [filteredUsers, groupBy]);

  const activeUsers = users.filter(u => u.status === 'active').length;
  const suspendedUsers = users.filter(u => u.status === 'inactive').length;

  return (
    <div className="w-full space-y-3 sm:space-y-3.5 pb-6">
      {/* Dynamic Header */}
      <PageHeader
        title={(isAdmin || isDirector) ? 'Controle de Acessos' : 'Meu Perfil'}
        description={(isAdmin || isDirector) ? 'Gerenciamento centralizado de credenciais e privilégios.' : 'Segurança e informações da sua conta institucional.'}
        icon={Shield}
      >
        {(isAdmin || isDirector) && (
          <button
            onClick={handleAddNew}
            title="Cadastrar novo gestor ou usuário no sistema"
            className={cn(SYS_BTN.new, "px-5 py-2.5 text-[10px] font-bold uppercase tracking-widest group")}
          >
            <Plus size={14} className="group-hover:rotate-90 transition-transform" />
            Novo Gestor
          </button>
        )}
      </PageHeader>

      <div className="w-full flex flex-col gap-3 sm:gap-3.5">
        {/* Operational Indicators - Compact */}
        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <User size={20} />
            </div>
            <div>
              <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Base Total</p>
              <h4 className="text-xl font-black text-[#131b2e] leading-none">{users.length}</h4>
            </div>
          </div>
          
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 size={20} />
            </div>
            <div>
              <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Ativos</p>
              <h4 className="text-xl font-black text-[#131b2e] leading-none">{activeUsers}</h4>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <XCircle size={20} />
            </div>
            <div>
              <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Suspensos</p>
              <h4 className="text-xl font-black text-[#131b2e] leading-none">{suspendedUsers}</h4>
            </div>
          </div>

          <div className="bg-[#00174b] p-4 rounded-2xl shadow-lg flex items-center gap-4 text-white">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center backdrop-blur-md">
              <Shield size={20} />
            </div>
            <div>
              <p className="text-[8px] font-black text-white/50 uppercase tracking-widest">Segurança</p>
              <h4 className="text-xs font-black leading-tight">ISO-27001 Ativa</h4>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {notification && (
          <motion.div 
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[10000] w-full max-w-md px-4"
          >
            <div className={cn(
              "p-6 rounded-2xl flex items-center justify-between shadow-2xl border-2",
              notification.type === 'success' ? "bg-emerald-50 text-emerald-800 border-emerald-100" : "bg-red-50 text-red-800 border-red-100"
            )}>
              <div className="flex items-center gap-4">
                <div className={cn(
                  "p-2 rounded-xl",
                  notification.type === 'success' ? "bg-emerald-500 text-white" : "bg-red-500 text-white"
                )}>
                  {notification.type === 'success' ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
                </div>
                <div>
                  <h5 className="font-black text-sm uppercase tracking-widest leading-none mb-1">Status do Sistema</h5>
                  <p className="text-sm font-bold opacity-80 leading-tight">{notification.message}</p>
                </div>
              </div>
              <button onClick={() => setNotification(null)} title="Fechar notificação" className="hover:rotate-90 transition-transform p-2 ml-2">
                <X size={20} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tabs de Visualização */}
      <div className="w-full flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab('directory')}
          title="Visualizar lista de gestores e usuários cadastrados"
          className={cn(
            "pb-3 px-6 text-[10px] font-black uppercase tracking-wider border-b-2 transition-all flex items-center gap-2",
            activeTab === 'directory'
              ? "border-[#00174b] text-[#00174b]"
              : "border-transparent text-slate-400 hover:text-slate-600"
          )}
        >
          <User size={14} />
          Gestores Cadastrados
        </button>
        <button
          onClick={() => setActiveTab('permissions')}
          title="Consultar matriz de permissões por nível de acesso"
          className={cn(
            "pb-3 px-6 text-[10px] font-black uppercase tracking-wider border-b-2 transition-all flex items-center gap-2",
            activeTab === 'permissions'
              ? "border-[#00174b] text-[#00174b]"
              : "border-transparent text-slate-400 hover:text-slate-600"
          )}
        >
          <Shield size={14} />
          Matriz de Permissões (Níveis de Acesso)
        </button>
      </div>

      {activeTab === 'directory' ? (
        <>
          {/* Main Content Area */}
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden min-h-[500px] flex flex-col">
        {/* Unified Search Bar - Refined */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-4 bg-slate-50/20">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input 
              type="text"
              placeholder="Pesquisar gestor..."
              title="Pesquisar usuários por nome, e-mail ou cargo"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-11 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-[#131b2e] focus:border-blue-400 focus:ring-4 focus:ring-blue-50 transition-all outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2 py-1">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2 ml-1">Ordem:</span>
              <button 
                onClick={() => setSortBy('name')}
                title="Ordenar lista por nome"
                className={cn(
                  "px-2 py-1 rounded-lg text-[9px] font-bold transition-all",
                  sortBy === 'name' ? "bg-[#00174b] text-white" : "text-slate-400 hover:bg-slate-50"
                )}
              >
                NOME
              </button>
              <button 
                onClick={() => setSortBy('created_at')}
                title="Ordenar lista por data de criação"
                className={cn(
                  "px-2 py-1 rounded-lg text-[9px] font-bold transition-all",
                  sortBy === 'created_at' ? "bg-[#00174b] text-white" : "text-slate-400 hover:bg-slate-50"
                )}
              >
                DATA
              </button>
            </div>

            <div className="flex items-center bg-white border border-slate-200 rounded-xl px-2 py-1">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2 ml-1">Agrupar:</span>
              <button 
                onClick={() => setGroupBy('none')}
                title="Exibir lista sem agrupamento"
                className={cn(
                  "px-2 py-1 rounded-lg text-[9px] font-bold transition-all",
                  groupBy === 'none' ? "bg-[#00174b] text-white" : "text-slate-400 hover:bg-slate-50"
                )}
              >
                OFF
              </button>
              <button 
                onClick={() => setGroupBy('role')}
                title="Agrupar usuários por cargo"
                className={cn(
                  "px-2 py-1 rounded-lg text-[9px] font-bold transition-all",
                  groupBy === 'role' ? "bg-[#00174b] text-white" : "text-slate-400 hover:bg-slate-50"
                )}
              >
                CARGO
              </button>
              <button 
                onClick={() => setGroupBy('status')}
                title="Agrupar usuários por status"
                className={cn(
                  "px-2 py-1 rounded-lg text-[9px] font-bold transition-all",
                  groupBy === 'status' ? "bg-[#00174b] text-white" : "text-slate-400 hover:bg-slate-50"
                )}
              >
                STATUS
              </button>
            </div>

            <button 
              onClick={fetchData}
              className="p-2.5 bg-white text-slate-400 hover:text-blue-600 border border-slate-200 rounded-xl transition-all shadow-sm active:scale-95"
              title="Sincronizar"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <div className="h-6 w-px bg-slate-200 mx-1" />
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{filteredUsers.length} registros</span>
        </div>
      </div>

      {/* Enterprise Data Grid - Tightened */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-left hidden md:table">
            <thead>
              <tr className="border-b border-slate-50">
                <th className="px-8 py-3 text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/50">Identificação</th>
                <th className="px-8 py-3 text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/50">Criação</th>
                <th className="px-8 py-3 text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/50">Acesso</th>
                <th className="px-8 py-3 text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/50 text-center">Status</th>
                <th className="px-8 py-3 text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/50 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 text-[11px]">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={5} className="px-8 py-6">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-slate-100 rounded-xl" />
                        <div className="space-y-2 flex-1">
                          <div className="h-4 bg-slate-100 rounded w-1/4" />
                          <div className="h-3 bg-slate-100 rounded w-1/5" />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))
              ) : Object.keys(groupedUsers).length > 0 ? (
                (Object.entries(groupedUsers) as [string, UserProfile[]][]).map(([group, groupItems]) => (
                  <React.Fragment key={group}>
                    {groupBy !== 'none' && (
                      <tr className="bg-slate-50/50">
                        <td colSpan={5} className="px-8 py-2 text-[10px] font-black text-slate-400 uppercase tracking-widest border-y border-slate-100">
                          {group} ({groupItems.length})
                        </td>
                      </tr>
                    )}
                    {groupItems.map(user => (
                      <tr key={user.id} className="hover:bg-blue-50/30 transition-all group">
                        <td className="px-8 py-4">
                          <div className="flex items-center gap-4">
                            <div className="relative shrink-0">
                              <div className={cn(
                              "w-11 h-11 rounded-xl bg-white flex items-center justify-center font-black text-lg border shadow-sm overflow-hidden transition-all",
                              getRoleIconColor(user.role || '', user.status),
                              (user.status === 'inactive') ? "grayscale opacity-60" : ""
                            )}>
                              {user.avatar_url ? (
                                <img src={user.avatar_url} alt="" className="w-full h-full object-cover" />
                              ) : (
                                (user.name || '?').charAt(0).toUpperCase()
                              )}
                            </div>
                            <div className={cn(
                              "absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-white",
                              (user.status === 'active') ? "bg-emerald-500 shadow-sm" : "bg-slate-300"
                            )} />
                          </div>
                          <div className="min-w-0">
                            <p className={cn(
                              "font-black text-sm leading-tight uppercase truncate max-w-[200px]",
                              (user.status === 'inactive') ? "text-slate-400" : "text-[#131b2e]"
                            )}>
                              {user.name}
                            </p>
                              <p className="text-[10px] font-bold text-slate-400 truncate max-w-[180px]">
                                {user.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-8 py-4">
                          <div className="flex flex-col">
                            <span className="text-[10px] font-bold text-slate-600">
                              {user.created_at ? new Date(user.created_at).toLocaleDateString('pt-BR') : 'N/D'}
                            </span>
                            <span className="text-[8px] font-black text-slate-400 uppercase tracking-tighter">
                              {user.created_at ? new Date(user.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}
                            </span>
                          </div>
                        </td>
                        <td className="px-8 py-4">
                          <div className="flex flex-col gap-1 items-start">
                            <span className={cn(
                              "px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest border",
                              getRoleColor(user.role || '', user.status)
                            )}>
                              {user.role === 'admin' ? 'Administrador' : user.role === 'diretor' ? 'Diretoria' : user.role === 'secretario' ? 'Secretário Acadêmico' : user.role === 'assistente' ? 'Assistente de Secretaria' : 'Professor / Docente'}
                            </span>
                            {(() => {
                              const userUnit = getItemUnitId(user);
                              return userUnit && userUnit !== 'all' ? (
                                <span 
                                  className="inline-flex items-center gap-1 text-[8px] font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100 max-w-[190px] truncate"
                                  title={`Polo: ${getUnitName(userUnit)}`}
                                >
                                  <Building2 size={10} className="text-blue-600 shrink-0" />
                                  <span className="truncate">{getUnitName(userUnit)}</span>
                                </span>
                              ) : (
                                <span 
                                  className="inline-flex items-center gap-1 text-[8px] font-semibold text-slate-500 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200"
                                  title="Acesso a todas as unidades e filiais"
                                >
                                  <Building2 size={10} className="text-slate-400 shrink-0" />
                                  <span>Acesso Global</span>
                                </span>
                              );
                            })()}
                            {(user.role === 'professor' || user.role === 'docente') && (() => {
                              const linked = teachers.find(t => t.id === user.teacher_id) || findTeacherForUser(user, teachers);
                              return linked ? (
                                <span className="inline-flex items-center gap-1 text-[8px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100 max-w-[180px] truncate" title={`Docente vinculado: ${linked.name}`}>
                                  <GraduationCap size={10} className="shrink-0" />
                                  <span className="truncate">{linked.name}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[7px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                  Sem docente vinculado
                                </span>
                              );
                            })()}
                          </div>
                        </td>
                        <td className="px-8 py-4">
                          <div className="flex items-center justify-center gap-2">
                            <div className={cn(
                              "w-1.5 h-1.5 rounded-full",
                              user.status === 'active' ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-slate-300"
                            )} />
                            <span className={cn(
                              "text-[9px] font-black uppercase tracking-widest",
                              user.status === 'active' ? "text-emerald-700" : "text-slate-400"
                            )}>
                              {user.status === 'active' ? 'Ativo' : 'Inativo'}
                            </span>
                          </div>
                        </td>
                        <td className="px-8 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                             {isAdmin && user.id !== currentProfile?.id && (
                               <button 
                                 onClick={() => switchUser(user)}
                                 className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                                 title="Acessar como este usuário"
                               >
                                 <LogIn size={16} />
                               </button>
                             )}
                            <button 
                              onClick={() => handleEdit(user)}
                              title="Editar cadastro e permissões deste usuário"
                              className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                            >
                              <Edit2 size={16} />
                            </button>
                            {(isAdmin || (isDirector && (user.role === 'secretario' || user.role === 'assistente' || user.role === 'professor' || user.role === 'docente'))) && user.id !== userAuth?.uid && (
                              <button 
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setIsDeleting(user.id);
                                }}
                                className="p-3 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all shadow-sm bg-white border border-slate-100"
                                title="Remover Usuário"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-10 py-24 text-center text-slate-300 italic font-medium text-sm">Nenhum registro localizado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    {/* Mobile Card Layout - Enterprise Style */}
    <div className="md:hidden space-y-3">
        {filteredUsers.length > 0 ? (
          filteredUsers.map(user => (
            <div key={user.id} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className={cn(
                      "w-10 h-10 rounded-xl bg-white border shadow-sm flex items-center justify-center text-lg font-black transition-all overflow-hidden",
                      getRoleIconColor(user.role || '', user.status),
                      (user.status === 'inactive') ? "grayscale opacity-60 border-slate-100" : ""
                    )}>
                      {user.avatar_url ? <img src={user.avatar_url} className="w-full h-full object-cover" /> : (user.name || '?').charAt(0).toUpperCase()}
                    </div>
                    <div className={cn("absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white", (user.status === 'active') ? "bg-emerald-500" : "bg-slate-300")} />
                  </div>
                  <div>
                    <h4 className={cn(
                      "font-black text-xs leading-tight uppercase tracking-tight",
                      (user.status === 'inactive') ? "text-slate-400" : "text-[#131b2e]"
                    )}>
                      {user.name}
                    </h4>
                    <p className="text-[10px] font-bold text-slate-400 truncate max-w-[150px]">{user.email}</p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={cn(
                    "px-2 py-0.5 rounded-md text-[8px] font-black uppercase tracking-widest border",
                    getRoleColor(user.role || '', user.status)
                  )}>
                    {user.role === 'admin' ? 'Administrador' : user.role === 'diretor' ? 'Diretoria' : user.role === 'secretario' ? 'Secretário Acadêmico' : user.role === 'assistente' ? 'Assistente de Secretaria' : 'Professor / Docente'}
                  </span>
                  {(() => {
                    const userUnit = getItemUnitId(user);
                    return userUnit && userUnit !== 'all' ? (
                      <span className="inline-flex items-center gap-1 text-[7.5px] font-bold text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100 max-w-[130px] truncate">
                        <Building2 size={9} className="text-blue-600 shrink-0" />
                        <span className="truncate">{getUnitName(userUnit)}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[7.5px] font-medium text-slate-500 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200">
                        <Building2 size={9} className="text-slate-400 shrink-0" />
                        <span>Global</span>
                      </span>
                    );
                  })()}
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-50">
                {isAdmin && user.id !== currentProfile?.id && (
                   <button 
                     onClick={() => switchUser(user)} 
                     title="Acessar sistema como este usuário"
                     className={cn(SYS_BTN.doc, "px-4 py-2 text-[9px] font-black")}
                   >
                     <LogIn size={12} />
                     ACESSAR
                   </button>
                )}
                <button onClick={() => handleEdit(user)} title="Editar dados e permissões do usuário" className={cn(SYS_BTN.editSoft, "px-4 py-2 text-[9px] font-black")}>
                  <Edit2 size={12} />
                  EDITAR
                </button>
                {(isAdmin || (isDirector && (user.role === 'secretario' || user.role === 'assistente' || user.role === 'professor' || user.role === 'docente'))) && user.id !== userAuth?.uid && (
                  <button 
                    title="Remover este usuário do sistema"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDeleting(user.id);
                    }}
                    className={cn(SYS_BTN.delete, "p-3 rounded-xl")}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="bg-white p-12 rounded-2xl border border-slate-100 text-center">
            <p className="text-slate-400 font-bold text-xs uppercase tracking-widest italic">Nenhum registro localizado</p>
          </div>
        )}
      </div>
      </>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-100 shadow-lg overflow-hidden p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 animate-fadeIn">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-6">
            <div>
              <h3 className="text-lg font-black text-[#131b2e] uppercase tracking-tight flex items-center gap-2">
                <Shield className="text-blue-600 animate-pulse" size={20} />
                Matriz de Níveis de Acesso & Segurança
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-1">
                Conheça as permissões, responsabilidades e limites operacionais de cada cargo cadastrado no sistema.
              </p>
            </div>
            <div className="px-3 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-wider self-start md:self-auto">
              Regras Seguras (LGPD)
            </div>
          </div>

          {/* Cards for each Profile */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {/* Admin */}
            <div className="p-5 bg-violet-50/50 rounded-2xl border border-violet-100 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center font-bold text-xs">
                    A
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black text-violet-800 uppercase tracking-wider leading-tight">Administrador</h4>
                    <p className="text-[8px] text-violet-600/70 font-bold uppercase tracking-wider">Governança Total</p>
                  </div>
                </div>
                <p className="text-[10px] text-slate-600 font-medium leading-relaxed">
                  Controle irrestrito sobre dados, usuários, backups, segurança e parâmetros críticos do sistema.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-violet-100/50 flex flex-wrap gap-1">
                <span className="px-1.5 py-0.5 bg-violet-100/50 text-violet-700 rounded text-[8px] font-black uppercase tracking-wider">Usuários</span>
                <span className="px-1.5 py-0.5 bg-violet-100/50 text-violet-700 rounded text-[8px] font-black uppercase tracking-wider">Backups</span>
                <span className="px-1.5 py-0.5 bg-violet-100/50 text-violet-700 rounded text-[8px] font-black uppercase tracking-wider">Config</span>
              </div>
            </div>

            {/* Diretor */}
            <div className="p-5 bg-emerald-50/50 rounded-2xl border border-emerald-100 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                    D
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black text-emerald-800 uppercase tracking-wider leading-tight">Diretoria Escola</h4>
                    <p className="text-[8px] text-emerald-600/70 font-bold uppercase tracking-wider">Gestão Executiva</p>
                  </div>
                </div>
                <p className="text-[10px] text-slate-600 font-medium leading-relaxed">
                  Acesso ao fluxo financeiro, relatórios consolidados, escala de professores e controle de secretários.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-emerald-100/50 flex flex-wrap gap-1">
                <span className="px-1.5 py-0.5 bg-emerald-100/50 text-emerald-700 rounded text-[8px] font-black uppercase tracking-wider">Financeiro</span>
                <span className="px-1.5 py-0.5 bg-emerald-100/50 text-emerald-700 rounded text-[8px] font-black uppercase tracking-wider">Professores</span>
                <span className="px-1.5 py-0.5 bg-emerald-100/50 text-emerald-700 rounded text-[8px] font-black uppercase tracking-wider">Fichas</span>
              </div>
            </div>

            {/* Secretário Acadêmico */}
            <div className="p-5 bg-amber-50/50 rounded-2xl border border-amber-100 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center font-bold text-xs">
                    SA
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black text-amber-800 uppercase tracking-wider leading-tight">Secretário Acadêmico</h4>
                    <p className="text-[8px] text-amber-600/70 font-bold uppercase tracking-wider">Operações Avançadas</p>
                  </div>
                </div>
                <p className="text-[10px] text-slate-600 font-medium leading-relaxed">
                  Controle total de notas, chamadas, calendários, guias, emissão de recibos e recebimento de contribuições.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-amber-100/50 flex flex-wrap gap-1">
                <span className="px-1.5 py-0.5 bg-amber-100/50 text-amber-700 rounded text-[8px] font-black uppercase tracking-wider">Notas & Faltas</span>
                <span className="px-1.5 py-0.5 bg-amber-100/50 text-amber-700 rounded text-[8px] font-black uppercase tracking-wider">Finanças</span>
                <span className="px-1.5 py-0.5 bg-amber-100/50 text-amber-700 rounded text-[8px] font-black uppercase tracking-wider">Calendário</span>
              </div>
            </div>

            {/* Assistente */}
            <div className="p-5 bg-blue-50/50 rounded-2xl border border-blue-100 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                    AS
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black text-blue-800 uppercase tracking-wider leading-tight">Assistente de Secretaria</h4>
                    <p className="text-[8px] text-blue-600/70 font-bold uppercase tracking-wider">Nível Operacional Básico</p>
                  </div>
                </div>
                <p className="text-[10px] text-slate-600 font-medium leading-relaxed">
                  Operações básicas diárias: matrículas de alunos, lançamentos de frequência, visualização de notas e impressos.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-blue-100/50 flex flex-wrap gap-1">
                <span className="px-1.5 py-0.5 bg-blue-100/50 text-blue-700 rounded text-[8px] font-black uppercase tracking-wider">Alunos</span>
                <span className="px-1.5 py-0.5 bg-blue-100/50 text-blue-700 rounded text-[8px] font-black uppercase tracking-wider">Matrículas</span>
                <span className="px-1.5 py-0.5 bg-blue-100/50 text-blue-700 rounded text-[8px] font-black uppercase tracking-wider">Faltas</span>
              </div>
            </div>

            {/* Professor / Docente */}
            <div className="p-5 bg-indigo-50/50 rounded-2xl border border-indigo-100 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">
                    PF
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black text-indigo-800 uppercase tracking-wider leading-tight">Professor / Docente</h4>
                    <p className="text-[8px] text-indigo-600/70 font-bold uppercase tracking-wider">Foco Pedagógico</p>
                  </div>
                </div>
                <p className="text-[10px] text-slate-600 font-medium leading-relaxed">
                  Acesso restrito exclusivamente ao lançamento de presença (chamadas) e apontamento de notas das disciplinas.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-indigo-100/50 flex flex-wrap gap-1">
                <span className="px-1.5 py-0.5 bg-indigo-100/50 text-indigo-700 rounded text-[8px] font-black uppercase tracking-wider">Presença</span>
                <span className="px-1.5 py-0.5 bg-indigo-100/50 text-indigo-700 rounded text-[8px] font-black uppercase tracking-wider">Chamadas</span>
                <span className="px-1.5 py-0.5 bg-indigo-100/50 text-indigo-700 rounded text-[8px] font-black uppercase tracking-wider">Notas</span>
              </div>
            </div>
          </div>

          {/* Interactive Matrix Grid */}
          <div className="border border-slate-100 rounded-2xl overflow-hidden bg-slate-50/20">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-xs font-black text-[#131b2e] uppercase tracking-tight">Tabela Detalhada de Módulos & Permissões</h4>
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Enforçado em tempo real</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-sans">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/30 text-slate-400 text-[9px] font-black uppercase tracking-widest">
                    <th className="px-6 py-3">Módulo / Recurso</th>
                    <th className="px-6 py-3">Administrador</th>
                    <th className="px-6 py-3">Diretoria</th>
                    <th className="px-6 py-3">Secretário Acadêmico</th>
                    <th className="px-6 py-3">Assistente Secretaria</th>
                    <th className="px-6 py-3">Professor / Docente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    { name: "Gestão de Alunos & Fichas Individualizadas", path: "/students", admin: "Total (L/E)", director: "Total (L/E)", secretary: "Total (L/E)", assistant: "Total (L/E)", teacher: "Bloqueado", blockTeach: true },
                    { name: "Lançamento de Notas, Chamadas & Boletins", path: "/attendance", admin: "Total (L/E)", director: "Total (L/E)", secretary: "Total (L/E)", assistant: "Total (L/E)", teacher: "Total (L/E)", blockTeach: false },
                    { name: "Calendário Acadêmico & Turmas", path: "/calendar", admin: "Total (L/E)", director: "Total (L/E)", secretary: "Total (L/E)", assistant: "Total (L/E)", blockAsst: false, teacher: "Bloqueado", blockTeach: true },
                    { name: "Controle Financeiro (Pix, Recibo Avulso, Contribuições)", path: "/contributions", admin: "Total (L/E)", director: "Total (L/E)", secretary: "Total (L/E)", assistant: "Total (L/E)", blockAsst: false, teacher: "Bloqueado", blockTeach: true },
                    { name: "Gestão de Professores & Escala Docente", path: "/teachers", admin: "Total (L/E)", director: "Total (L/E)", secretary: "Total (L/E)", assistant: "Total (L/E)", blockAsst: false, teacher: "Bloqueado", blockTeach: true },
                    { name: "Emissão de Relatórios Consolidados", path: "/reports", admin: "Total (L/E)", director: "Total (L/E)", secretary: "Total (L/E)", assistant: "Bloqueado", blockAsst: true, teacher: "Bloqueado", blockTeach: true },
                    { name: "Guia da Diocese", path: "/parishes", admin: "Total (L/E)", director: "Total (L/E)", secretary: "Total (L/E)", assistant: "Bloqueado", blockAsst: true, teacher: "Bloqueado", blockTeach: true },
                    { name: "Controle de Usuários & Logins", path: "/users", admin: "Total (L/E)", director: "Apenas Secretaria", secretary: "Bloqueado", assistant: "Bloqueado", blockSec: true, blockAsst: true, teacher: "Bloqueado", blockTeach: true },
                    { name: "Configurações Gerais do Sistema & Segurança", path: "/settings", admin: "Total (L/E)", director: "Abas Inst. e Acadêmico", secretary: "Abas Inst. e Acadêmico", assistant: "Bloqueado", blockAsst: true, teacher: "Bloqueado", blockTeach: true },
                    { name: "Cópias de Segurança (Backups) & Recuperação", path: "/backup", admin: "Total (L/E)", director: "Apenas Gerar/Baixar", secretary: "Apenas Gerar/Baixar", assistant: "Bloqueado", blockAsst: true, teacher: "Bloqueado", blockTeach: true },
                    { name: "Importações em Massa de Planilhas", path: "/import", admin: "Total (L/E)", director: "Bloqueado", secretary: "Bloqueado", assistant: "Bloqueado", blockDir: true, blockSec: true, blockAsst: true, teacher: "Bloqueado", blockTeach: true },
                    { name: "Arquivo Morto", path: "/archive", admin: "Total (L/E)", director: "Bloqueado", secretary: "Bloqueado", assistant: "Bloqueado", blockDir: true, blockSec: true, blockAsst: true, teacher: "Bloqueado", blockTeach: true },
                  ].map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50 transition-all">
                      <td className="px-6 py-4">
                        <div className="font-black text-[#131b2e]">{row.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">{row.path}</div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-1 bg-violet-50 text-violet-700 border border-violet-100 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                          <CheckCircle2 size={12} className="text-violet-500" />
                          {row.admin}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {row.blockDir ? (
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-400 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <XCircle size={12} className="text-slate-400" />
                            {row.director}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <CheckCircle2 size={12} className="text-emerald-500" />
                            {row.director}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {row.blockSec ? (
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-400 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <XCircle size={12} className="text-slate-400" />
                            {row.secretary}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-amber-50 text-amber-700 border border-amber-100 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <CheckCircle2 size={12} className="text-amber-500" />
                            {row.secretary}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {row.blockAsst ? (
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-400 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <XCircle size={12} className="text-slate-400" />
                            {row.assistant}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-100 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <CheckCircle2 size={12} className="text-blue-500" />
                            {row.assistant}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {row.blockTeach ? (
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-400 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <XCircle size={12} className="text-slate-400" />
                            {row.teacher}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-full font-bold text-[10px] uppercase flex items-center gap-1.5 w-max">
                            <CheckCircle2 size={12} className="text-indigo-500" />
                            {row.teacher}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      <AnimatePresence>
        {isDeleting && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#00174b]/40 backdrop-blur-sm"
              onClick={() => setIsDeleting(null)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative z-10 space-y-6"
            >
              <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center text-red-500 mx-auto">
                <Trash2 size={32} />
              </div>
              <div className="text-center space-y-2">
                <h3 className="text-xl font-black text-[#131b2e] uppercase tracking-tight">Confirmar Exclusão</h3>
                <p className="text-sm text-slate-500 font-medium">
                  Deseja realmente remover este usuário? Esta ação é irreversível e removerá todo o acesso ao sistema.
                </p>
              </div>
              <div className="flex gap-4">
                <button 
                  onClick={() => setIsDeleting(null)}
                  title="Cancelar exclusão do usuário"
                  className={cn(SYS_BTN.cancel, "flex-1 py-4 px-6 rounded-2xl text-xs font-bold")}
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => handleDelete(isDeleting)}
                  disabled={loading}
                  title="Confirmar remoção definitiva do usuário"
                  className={cn(SYS_BTN.deleteConfirm, "flex-1 py-4 px-6 rounded-2xl text-xs font-bold shadow-lg shadow-rose-500/20")}
                >
                  {loading ? <Loader2 className="animate-spin" size={20} /> : 'Excluir'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* High-Performance Configuration Modal */}
      <AnimatePresence>
        {isEditing && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 md:p-8">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                closeWebcam();
                setIsEditing(false);
              }}
              className="absolute inset-0 bg-[#00174b]/60 backdrop-blur-md"
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-4xl bg-white rounded-[1.5rem] shadow-2xl flex flex-col md:flex-row max-h-[92vh] overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              {/* Left Column: Side Info */}
              <div className="w-full md:w-[280px] bg-slate-50 border-r border-slate-100 flex flex-col shrink-0">
                <div className="p-6 space-y-6">
                  {/* Photo Management - Refined */}
                  <div className="space-y-4 flex flex-col items-center text-center">
                    <div className="relative">
                      <div className="w-32 h-32 rounded-3xl bg-white flex items-center justify-center overflow-hidden border border-slate-200 shadow-lg relative bg-slate-50">
                        {showWebcam ? (
                          <Webcam
                            audio={false}
                            ref={webcamRef}
                            screenshotFormat="image/jpeg"
                            className="w-full h-full object-cover"
                            videoConstraints={{ facingMode: "user" }}
                            mirrored={true}
                            imageSmoothing={true}
                            screenshotQuality={0.92}
                            disablePictureInPicture={true}
                            forceScreenshotSourceSize={false}
                            onUserMedia={() => console.log('Camera active')}
                            onUserMediaError={() => setNotification({ type: 'err', message: 'Erro ao acessar webcam' })}
                          />
                        ) : formData.avatar_url ? (
                          <img src={formData.avatar_url} className="w-full h-full object-cover" alt="Profile" />
                        ) : (
                          <User className="text-slate-200" size={48} />
                        )}
                        {uploadingAvatar && (
                          <div className="absolute inset-0 bg-white/80 flex items-center justify-center z-10 transition-all">
                            <Loader2 className="animate-spin text-blue-600" size={24} />
                          </div>
                        )}
                      </div>
                      
                      <div className="absolute -bottom-1 -right-1 flex flex-col gap-1.5">
                        <label className="w-8 h-8 bg-[#00174b] text-white rounded-lg flex items-center justify-center shadow-md cursor-pointer hover:bg-blue-700 transition-all border-2 border-white" title="Fazer Upload de Foto">
                          <Upload size={14} />
                          <input type="file" title="Selecionar arquivo de foto para o perfil" className="hidden" accept="image/*" onChange={handleAvatarUpload} />
                        </label>
                        <button 
                          type="button"
                          onClick={() => (showWebcam ? closeWebcam() : setShowWebcam(true))}
                          className={cn(
                            "w-8 h-8 rounded-lg flex items-center justify-center shadow-md transition-all border-2 border-white",
                            showWebcam ? "bg-red-500 text-white" : "bg-blue-600 text-white"
                          )}
                          title="Tirar Foto com Webcam"
                        >
                          {showWebcam ? <X size={14} /> : <Camera size={14} />}
                        </button>
                      </div>
                    </div>

                    {showWebcam && (
                      <button
                        type="button"
                        onClick={handleCapture}
                        disabled={uploadingAvatar}
                        title="Capturar foto atual da webcam"
                        className="px-4 py-1.5 bg-emerald-500 text-white rounded-lg text-[8px] font-black uppercase tracking-widest shadow-md hover:bg-emerald-600 transition-colors flex items-center gap-1"
                      >
                        <Camera size={12} />
                        Capturar
                      </button>
                    )}
                    
                    <div className="space-y-0.5 px-2 w-full truncate">
                        <h3 className="text-sm font-black text-[#131b2e] leading-tight truncate px-2">
                          {formData.name || (selectedUser ? 'Identidade' : 'Novo Perfil')}
                        </h3>
                        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">
                          {selectedUser ? `ID: ${selectedUser.id}` : 'MODO DE CADASTRO'}
                        </p>
                    </div>
                  </div>

                  <div className="space-y-3 pt-6 border-t border-slate-100 flex-1">
                    <div className="p-4 bg-white rounded-2xl border border-slate-100 shadow-sm space-y-2 transition-all">
                       <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest opacity-60">Cargo Proposto</p>
                       <div className="flex items-center gap-3">
                         <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                            <Shield size={16} />
                         </div>
                         <span className="font-black text-[11px] text-[#131b2e] uppercase tracking-tight">
                            {formData.role === 'admin' ? 'Administrador' : formData.role === 'diretor' ? 'Diretoria' : formData.role === 'secretario' ? 'Secretário Acadêmico' : formData.role === 'assistente' ? 'Assistente de Secretaria' : 'Professor / Docente'}
                         </span>
                       </div>
                    </div>
                    <div className="p-4 bg-white rounded-2xl border border-slate-100 shadow-sm space-y-2 transition-all">
                       <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest opacity-60">Status Inicial</p>
                       <div className="flex items-center gap-3">
                         <div className={cn("w-2 h-2 rounded-full", formData.status === 'active' ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-slate-300")} />
                         <span className={cn("font-black text-[11px] uppercase tracking-tight", formData.status === 'active' ? "text-emerald-600" : "text-slate-400")}>
                           {formData.status === 'active' ? 'Ativo / Autorizado' : 'Suspenso / Bloqueado'}
                         </span>
                       </div>
                    </div>
                  </div>
                </div>

                <div className="mt-auto p-6 border-t border-slate-100 bg-slate-50/50">
                    <p className="text-[8px] text-slate-400 font-bold leading-tight">
                      Painel de controle institucional. As ações são registradas conforme LGPD.
                    </p>
                </div>
              </div>

              {/* Right Column: Configuration Controls */}
              <div className="flex-1 flex flex-col bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10 shrink-0">
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "w-8 h-8 rounded-lg flex items-center justify-center",
                      selectedUser ? "bg-blue-50 text-blue-600" : "bg-emerald-50 text-emerald-600"
                    )}>
                       {selectedUser ? <Edit2 size={16} /> : <Plus size={16} />}
                    </div>
                    <h4 className="text-sm font-black text-[#131b2e] uppercase tracking-tight">
                      {selectedUser ? 'Preferências de Perfil' : 'Cadastro de Novo Usuário'}
                    </h4>
                  </div>
                  <button 
                    onClick={() => setIsEditing(false)}
                    title="Fechar formulário de usuário"
                    className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg transition-all"
                  >
                    <X size={20} />
                  </button>
                </div>

                <div className="p-6 flex-1 overflow-y-auto">
                  <form id="user-form" onSubmit={handleSave} className="space-y-5">
                    <section className="space-y-4">
                       <div className="flex items-center gap-2">
                         <div className="px-2 py-0.5 bg-[#131b2e] text-white text-[7px] font-black rounded-md uppercase tracking-widest">01</div>
                         <h5 className="text-[10px] font-black text-[#131b2e] uppercase tracking-widest">Identificação</h5>
                       </div>

                       <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-1">Nome Completo</label>
                            <input 
                              required
                              type="text"
                              title="Digite o nome completo do usuário"
                              value={formData.name}
                              onChange={e => setFormData({...formData, name: e.target.value})}
                              placeholder="Digite o nome..."
                              className="w-full px-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-[#131b2e] focus:bg-white focus:border-blue-200 transition-all outline-none"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-1">E-mail Corporativo</label>
                            <input 
                              required
                              type="email"
                              title="Digite o e-mail corporativo de acesso"
                              value={formData.email}
                              onChange={e => setFormData({...formData, email: e.target.value})}
                              placeholder="corporativo@escola.com.br"
                              className="w-full px-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-[#131b2e] focus:bg-white focus:border-blue-200 transition-all outline-none"
                            />
                          </div>
                       </div>
                    </section>

                    {(isAdmin || isDirector) && (
                      <section className="space-y-4">
                         <div className="flex items-center gap-2">
                           <div className="px-2 py-0.5 bg-blue-600 text-white text-[7px] font-black rounded-md uppercase tracking-widest">02</div>
                           <h5 className="text-[10px] font-black text-[#131b2e] uppercase tracking-widest">Acesso e Privilégios</h5>
                         </div>

                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                              <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-1">Cargo</label>
                              <div className="relative">
                                <select
                                  title="Selecione o cargo e nível de permissão"
                                  disabled={!isAdmin && Boolean(selectedUser && userAuth?.uid === selectedUser.id)}
                                  value={formData.role}
                                  onChange={e => setFormData({...formData, role: e.target.value as UserRole})}
                                  className="w-full px-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-[#131b2e] appearance-none focus:bg-white focus:border-blue-200 transition-all outline-none cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                                >
                                  {isAdmin && <option value="admin">Administrador Geral</option>}
                                  <option value="diretor">Diretoria Escola</option>
                                  <option value="secretario">Secretário Acadêmico</option>
                                  <option value="assistente">Assistente de Secretaria</option>
                                  <option value="professor">Professor / Docente</option>
                                </select>
                                <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-1">Estado</label>
                              <div className="relative">
                                <select
                                  title="Selecione o status de autorização do usuário"
                                  value={formData.status}
                                  onChange={e => setFormData({...formData, status: e.target.value as any})}
                                  className="w-full px-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-[#131b2e] appearance-none focus:bg-white focus:border-blue-200 transition-all outline-none cursor-pointer"
                                >
                                  <option value="active">✓ AUTORIZADO</option>
                                  <option value="inactive">✕ SUSPENSO</option>
                                </select>
                                <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                              </div>
                            </div>

                            <div className="space-y-1 md:col-span-2">
                              <div className="flex items-center justify-between">
                                <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                                  <Building2 size={12} className="text-blue-600" />
                                  Unidade de Acesso / Polo Educacional
                                </label>
                                <span className="text-[7.5px] font-bold text-slate-400 uppercase">
                                  Escopo Operacional
                                </span>
                              </div>
                              <div className="relative">
                                <select
                                  title="Selecione a unidade ou polo de acesso permitido"
                                  disabled={isRestricted}
                                  value={(isRestricted ? selectedUnitId : formData.unit_id) || 'all'}
                                  onChange={e => setFormData({...formData, unit_id: e.target.value})}
                                  className="w-full px-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-[#131b2e] appearance-none focus:bg-white focus:border-blue-200 transition-all outline-none cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                                >
                                  <option value="all">🌐 Todas as Unidades (Acesso Geral / Sede + Filiais)</option>
                                  {activeUnits.map(u => {
                                    const isMain = u.is_main || u.id === 'matriz';
                                    return (
                                      <option key={u.id} value={u.id}>
                                        {isMain ? '🏛️ Matriz: ' : '🏢 Filial: '} {u.name} {u.city ? `(${u.city})` : ''}
                                      </option>
                                    );
                                  })}
                                </select>
                                <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                              </div>
                              <p className="text-[8px] font-medium text-slate-500 mt-1 ml-1 leading-relaxed">
                                {isRestricted
                                  ? `Seu acesso está vinculado exclusivamente à unidade ${getUnitName(selectedUnitId)}. Novos usuários ou edições ficam restritos a este polo.`
                                  : formData.unit_id === 'all' 
                                    ? 'Este usuário terá visão global consolidada, podendo transitar livremente por todos os polos e sede.' 
                                    : `Usuário restrito: acessará e gerenciará estritamente os alunos, turmas, notas e relatórios vinculados a esta unidade.`
                                }
                              </p>
                            </div>
                         </div>

                         {/* Docente Vinculado para Perfil de Professor */}
                         {(formData.role === 'professor' || formData.role === 'docente') && (
                           <div className="bg-indigo-50/70 p-4 rounded-2xl border border-indigo-100 space-y-3">
                             <div className="flex items-center gap-2">
                               <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                                 <GraduationCap size={16} />
                               </div>
                               <div>
                                 <p className="text-[9px] font-black text-[#131b2e] uppercase tracking-tight">Docente Vinculado</p>
                                 <p className="text-[7px] font-bold text-slate-500 uppercase tracking-widest">
                                   Define quais turmas e disciplinas o professor pode visualizar e lançar notas/frequência
                                 </p>
                               </div>
                             </div>
                             <div className="space-y-1">
                               <label className="text-[8px] font-black text-indigo-950 uppercase tracking-widest ml-1">
                                 Selecione o Professor da Escala
                               </label>
                               <div className="relative">
                                 <select
                                   title="Vincular usuário a um professor cadastrado na escala docente"
                                    value={formData.teacher_id}
                                   onChange={e => {
                                     const tId = e.target.value;
                                     const foundTeacher = teachers.find(t => t.id === tId);
                                     setFormData(prev => ({
                                       ...prev,
                                       teacher_id: tId,
                                       name: (!prev.name || prev.name === prev.email?.split('@')[0]) && foundTeacher ? foundTeacher.name : prev.name
                                     }));
                                   }}
                                   className="w-full px-4 py-2 bg-white border border-indigo-200 rounded-xl text-[11px] font-bold text-[#131b2e] appearance-none focus:bg-white focus:border-indigo-400 transition-all outline-none cursor-pointer"
                                 >
                                   <option value="">-- Detectar automaticamente por e-mail ou nome --</option>
                                   {teachers.map(t => (
                                     <option key={t.id} value={t.id}>
                                       {t.name} {t.email ? `(${t.email})` : ''}
                                     </option>
                                   ))}
                                 </select>
                                 <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-indigo-500 pointer-events-none" />
                               </div>
                               {formData.teacher_id ? (
                                 <p className="text-[8px] font-bold text-emerald-700 mt-1 ml-1 flex items-center gap-1">
                                   <CheckCircle2 size={10} />
                                   Docente vinculado: {teachers.find(t => t.id === formData.teacher_id)?.name}
                                 </p>
                               ) : (
                                 <p className="text-[8px] font-medium text-slate-500 mt-1 ml-1">
                                   💡 Se não selecionar manualmente, o sistema fará a associação automática pelo e-mail ou nome compatível.
                                 </p>
                               )}
                             </div>
                           </div>
                         )}

                         {/* PIN Configuration Field */}
                         <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-100 space-y-3">
                           <div className="flex items-center justify-between">
                             <div className="flex items-center gap-2">
                               <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                                 <Shield size={16} />
                               </div>
                               <div>
                                 <p className="text-[9px] font-black text-[#131b2e] uppercase tracking-tight">Segurança por PIN</p>
                                 <p className="text-[7px] font-bold text-slate-400 uppercase tracking-widest">Código de 4 dígitos para bloqueio de tela</p>
                               </div>
                             </div>
                             {formData.pin ? (
                               <div className="px-2 py-0.5 bg-green-50 text-green-600 rounded-md text-[7px] font-black uppercase tracking-widest border border-green-100">Configurado</div>
                             ) : (
                               <div className="px-2 py-0.5 bg-slate-100 text-slate-400 rounded-md text-[7px] font-black uppercase tracking-widest border border-slate-200">Não Definido</div>
                             )}
                           </div>
                           
                           <div className="flex items-center gap-3">
                             <div className="flex-1">
                               <input 
                                 type="text"
                                 maxLength={4}
                                 inputMode="numeric"
                                 pattern="[0-9]*"
                                 title="Definir PIN numérico de 4 dígitos para desbloqueio rápido de tela"
                                  placeholder="Digite 4 números (ex: 1234)"
                                 value={formData.pin}
                                 onChange={e => setFormData({...formData, pin: e.target.value.replace(/\D/g, '').slice(0, 4)})}
                                 className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-black tracking-[0.4em] text-center text-[#131b2e] focus:border-amber-400 focus:ring-4 focus:ring-amber-50 transition-all outline-none"
                               />
                             </div>
                             {formData.pin && (
                               <button 
                                 type="button"
                                 onClick={() => setFormData({...formData, pin: ''})}
                                 className="p-2 text-slate-400 hover:text-red-500 transition-all"
                                 title="Remover PIN"
                               >
                                 <XCircle size={18} />
                               </button>
                             )}
                           </div>
                         </div>
                      </section>
                    )}

                    {(selectedUser && userAuth?.uid === selectedUser.id) && (
                      <section className="space-y-4 p-4 bg-orange-50/50 rounded-2xl border border-orange-100">
                         <div className="flex items-center gap-2">
                           <div className="px-2 py-0.5 bg-orange-600 text-white text-[7px] font-black rounded-md uppercase tracking-widest">03</div>
                           <h5 className="text-[10px] font-black text-orange-950 uppercase tracking-widest">Segurança (Auto-Gestão)</h5>
                         </div>

                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                              <label className="text-[8px] font-black text-orange-800/60 uppercase tracking-widest ml-1">Nova Senha</label>
                              <div className="relative">
                                <input 
                                  type="password"
                                  title="Digite a nova senha de acesso"
                                  value={passwordData.newPassword}
                                  onChange={e => setPasswordData({...passwordData, newPassword: e.target.value})}
                                  placeholder="••••••••"
                                  className="w-full px-4 py-2 bg-white border border-orange-200 rounded-xl text-[11px] font-bold text-[#131b2e] focus:border-orange-400 outline-none transition-all pr-10"
                                />
                                <Key size={12} className="absolute right-4 top-1/2 -translate-y-1/2 text-orange-300" />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[8px] font-black text-orange-800/60 uppercase tracking-widest ml-1">Confirmar</label>
                              <div className="relative">
                                <input 
                                  type="password"
                                  title="Confirme a nova senha digitada"
                                  value={passwordData.confirmPassword}
                                  onChange={e => setPasswordData({...passwordData, confirmPassword: e.target.value})}
                                  placeholder="••••••••"
                                  className="w-full px-4 py-2 bg-white border border-orange-200 rounded-xl text-[11px] font-bold text-[#131b2e] focus:border-orange-400 outline-none transition-all pr-10"
                                />
                                <Key size={12} className="absolute right-4 top-1/2 -translate-y-1/2 text-orange-300" />
                              </div>
                            </div>
                         </div>
                      </section>
                    )}

                    {(selectedUser && isAdmin && userAuth?.uid !== selectedUser.id) && (
                      <section className="space-y-4 p-4 bg-blue-50/50 rounded-2xl border border-blue-100">
                         <div className="flex items-center gap-2">
                           <div className="px-2 py-0.5 bg-blue-600 text-white text-[7px] font-black rounded-md uppercase tracking-widest">03</div>
                           <h5 className="text-[10px] font-black text-blue-950 uppercase tracking-widest">Acesso de Administrador</h5>
                         </div>
                         
                         <div className="p-4 bg-white rounded-xl border border-blue-100 space-y-3">
                           <p className="text-[10px] font-medium text-slate-500 leading-relaxed">
                             Como administrador, você pode solicitar a redefinição de senha para este usuário. Um e-mail de recuperação para o sistema <span className="font-bold text-blue-600">ESCMIN</span> será enviado para <span className="font-bold text-blue-600">{selectedUser.email}</span>.
                           </p>
                           <button
                             type="button"
                             onClick={() => handleResetPassword(selectedUser.email)}
                             disabled={sendingReset}
                             title="Enviar e-mail de redefinição de senha para o usuário"
                             className="w-full py-3 bg-blue-600 text-white rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-blue-700 shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                           >
                             {sendingReset ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                             Enviar E-mail de Redefinição
                           </button>
                         </div>
                      </section>
                    )}
                  </form>
                </div>

                {/* Footer Controls */}
                <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between shrink-0">
                  <button 
                    onClick={() => {
                      closeWebcam();
                      setIsEditing(false);
                    }}
                    title="Descartar alterações e fechar"
                    className={cn(SYS_BTN.cancel, "px-4 py-2 font-bold uppercase tracking-widest text-[9px]")}
                  >
                    Descartar
                  </button>
                  <button 
                    form="user-form"
                    type="submit"
                    disabled={loading}
                    title={selectedUser ? 'Salvar alterações do usuário' : 'Confirmar cadastro do novo usuário'}
                    className={cn(SYS_BTN.save, "px-6 py-2.5 rounded-xl font-bold uppercase tracking-widest text-[9px]")}
                  >
                    {loading ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                    {selectedUser ? 'Aplicar Modificações' : 'Confirmar Cadastro'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
