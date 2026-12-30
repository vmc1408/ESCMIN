import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  Church, 
  Map as MapIcon, 
  Plus, 
  Search, 
  Edit2, 
  Trash2, 
  Save, 
  X, 
  Loader2,
  ChevronRight,
  Phone,
  Mail,
  MapPin,
  User,
  Hash,
  AlertCircle,
  Printer,
  Scroll,
  Users,
  Building2,
  PhoneCall,
  PlusCircle,
  MessageCircle,
  Layers,
  Eye,
  Shield,
  Filter,
  Download,
  FileText,
  CheckCircle2,
  FileDown,
  Bookmark,
  Target,
  LayoutGrid,
  SlidersHorizontal
} from 'lucide-react';
import { fetchAll, saveData, deleteData, getInstitutionSettings } from '../lib/database';
import { cn, maskCEP, maskPhone, maskDate, formatDate, formatDateForDisplay, parseDateToDB, getTodayLocalYYYYMMDD, HISTORICAL_DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { fetchAddressByCEP } from '../lib/cepUtils';
import { motion, AnimatePresence } from 'motion/react';
import { Parish, Foraria, ClergyLeity, ClergyRole, InstitutionSettings } from '../types';
import {
  DioceseReportType,
  formatCNPJ,
  formatParishAddress,
  formatPriestName,
  getParishClergy,
  getParishResponsibleName,
  getClergyRoleRank,
  formatClergyRoleLabel
} from '../types/diocese';
import { useAuth } from '../contexts/AuthContext';
import { PageHeader } from '../components/PageHeader';
import {
  DioceseReportsView,
  DioceseReportOrientation,
  DioceseReportPrintMode,
  DioceseReportDetailMode
} from '../components/diocese/DioceseReportsView';
import {
  DiocesePrintPreviewModal,
  DioceseSectionTable,
  PaginatedSectionChunk,
  buildDioceseReportSections,
  getRecommendedDioceseOrientation
} from '../components/diocese/DiocesePrintPreviewModal';
import {
  DioceseManagementView,
  DioceseManagementTab,
  DioceseSortBy,
  DioceseEntityFilter
} from '../components/diocese/DioceseManagementView';
import { StandardReportHeader, StandardReportFooter } from '../components/print/StandardPrintLayout';
import {
  drawStandardReportHeader,
  drawStandardReportFooter,
  preloadReportLogoDataUrl
} from '../lib/pdfReportHelper';

type TabType = DioceseManagementTab;

export function Diocese() {
  const { user: userAuth, canDelete } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentView = searchParams.get('view') === 'reports' ? 'reports' : 'management';

  const [activeTab, setActiveTab ] = useState<TabType>('dashboard');
  const [parishes, setParishes] = useState<Parish[]>([]);
  const [foraries, setForaries] = useState<Foraria[]>([]);
  const [isPrintingReport, setIsPrintingReport] = useState(false);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [previewPrintPages, setPreviewPrintPages] = useState<PaginatedSectionChunk[][] | null>(null);

  useEffect(() => {
    const handleAfterPrint = () => {
      setIsPrintingReport(false);
      setPreviewPrintPages(null);
      setIsPrintPreviewOpen(false);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);
  const [clergy, setClergy] = useState<ClergyLeity[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterForania, setFilterForania] = useState<string>('');
  const [filterParish, setFilterParish] = useState<string>('');
  const [filterClergyMember, setFilterClergyMember] = useState<string>('');
  const [filterRole, setFilterRole] = useState<string>('');
  const [filterEntityType, setFilterEntityType] = useState<DioceseEntityFilter>('all');
  const [sortBy, setSortBy] = useState<DioceseSortBy>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [isEditing, setIsEditing] = useState(false);
  const [isViewing, setIsViewing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<any>(null);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  const [institution, setInstitution] = useState<InstitutionSettings | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  // Report States
  const [reportType, setReportType] = useState<DioceseReportType>('parishes_by_forania');
  const [reportForaniaFilter, setReportForaniaFilter] = useState<string>('all');
  const [reportSearch, setReportSearch] = useState('');
  const [reportParishesByForaniaSort, setReportParishesByForaniaSort] = useState<'name' | 'cnpj'>('cnpj');
  const [reportClergyRoleFilter, setReportClergyRoleFilter] = useState<string>('all');
  const [reportClergyGroupBy, setReportClergyGroupBy] = useState<'none' | 'forania' | 'role'>('none');
  const [reportParishesCnpjSort, setReportParishesCnpjSort] = useState<'name' | 'cnpj'>('cnpj');
  const [reportOrientation, setReportOrientation] = useState<DioceseReportOrientation>(() =>
    getRecommendedDioceseOrientation('parishes_by_forania', 'completo')
  );
  const [reportPrintMode, setReportPrintMode] = useState<DioceseReportPrintMode>('continuous');
  const [reportDetailMode, setReportDetailMode] = useState<DioceseReportDetailMode>('completo');
  const [includeEmissionDate, setIncludeEmissionDate] = useState(false);

  const handleChangeReportType = (nextType: DioceseReportType) => {
    setReportType(nextType);
    setReportOrientation(getRecommendedDioceseOrientation(nextType, reportDetailMode));
    if (nextType === 'forania_summary' || nextType === 'parishes_cnpj_list') {
      setReportPrintMode('continuous');
    }
  };

  const handleChangeReportDetailMode = (nextMode: DioceseReportDetailMode) => {
    setReportDetailMode(nextMode);
    setReportOrientation(getRecommendedDioceseOrientation(reportType, nextMode));
  };

  const handleChangeClergyGroupBy = (nextGroup: 'none' | 'forania' | 'role') => {
    setReportClergyGroupBy(nextGroup);
    if (nextGroup === 'none') {
      setReportPrintMode('continuous');
    }
  };

  // Form States
  const [forariaForm, setForariaForm] = useState<Partial<Foraria>>({
    code: '',
    name: '',
    priest_id: '',
    priest_name: ''
  });

  const [parishForm, setParishForm] = useState<Partial<Parish>>({
    code: '',
    name: '',
    forania_id: '',
    priest_id: '',
    priest_name: '',
    address: '',
    address_street: '',
    address_number: '',
    address_complement: '',
    address_neighborhood: '',
    address_city: 'Guarulhos',
    address_state: 'SP',
    address_zip: '',
    email: '',
    phone: '',
    foundation_date: ''
  });

  // Estados e busca automática de CEP da Paróquia
  const [loadingParishCep, setLoadingParishCep] = useState(false);
  const [parishCepSuccess, setParishCepSuccess] = useState(false);

  const handleParishCepChange = async (val: string) => {
    const formatted = maskCEP(val);
    setParishForm(prev => ({ ...prev, address_zip: formatted }));

    const cleanDigits = formatted.replace(/\D/g, '');
    if (cleanDigits.length === 8) {
      try {
        setLoadingParishCep(true);
        const data = await fetchAddressByCEP(cleanDigits);
        if (data && !data.erro) {
          setParishForm(prev => ({
            ...prev,
            address_street: data.logradouro || prev.address_street || '',
            address_complement: data.complemento || prev.address_complement || '',
            address_neighborhood: data.bairro || prev.address_neighborhood || '',
            address_city: data.localidade || prev.address_city || '',
            address_state: data.uf || prev.address_state || ''
          }));
          setParishCepSuccess(true);
          setTimeout(() => setParishCepSuccess(false), 4000);
        }
      } catch (err) {
        console.warn('Erro ao consultar ViaCEP:', err);
      } finally {
        setLoadingParishCep(false);
      }
    }
  };

  const [clergyForm, setClergyForm] = useState<Partial<ClergyLeity>>({
    code: '',
    name: '',
    address: '',
    address_number: '',
    address_neighborhood: '',
    address_city: 'Guarulhos',
    address_state: 'SP',
    phone_mobile: '',
    phone_mobile_is_whatsapp: false,
    phone_whatsapp: '',
    email: '',
    parish_id: '',
    role: 'pároco'
  });


  const fetchData = async () => {
    try {
      setLoading(true);
      const [pData, fData, cData, instData] = await Promise.all([
        fetchAll('parishes', '*', 'name', true),
        fetchAll('foraries', '*', 'code', true),
        fetchAll('clergy_leity', '*', 'code', true),
        getInstitutionSettings().catch(() => null)
      ]);
      setParishes(pData || []);
      setForaries(fData || []);
      setClergy(cData || []);
      if (instData) {
        setInstitution(instData);
      }
    } catch (error) {
      console.error('Error fetching diocese data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const handleView = (item: any, itemType?: 'forania' | 'parish' | 'clergy') => {
    setSelectedItem(itemType ? { ...item, _type: itemType } : item);
    setIsViewing(true);
  };

  const getNextCode = (items: any[]) => {
    if (!items || items.length === 0) return '01';
    const codes = items.map(i => parseInt(i.code)).filter(c => !isNaN(c));
    if (codes.length === 0) return '01';
    const max = Math.max(...codes);
    return (max + 1).toString().padStart(2, '0');
  };

  const handleAddNew = (forcedTab?: TabType) => {
    const targetTab = forcedTab || activeTab;
    const effectiveTab: TabType = targetTab === 'dashboard' ? 'parishes' : targetTab;
    if (activeTab !== effectiveTab && targetTab !== 'dashboard') {
      setActiveTab(effectiveTab);
    }
    setSelectedItem(null);
    if (effectiveTab === 'foranias') {
      setForariaForm({
        code: getNextCode(foraries),
        name: '',
        priest_id: '',
        priest_name: ''
      });
    } else if (effectiveTab === 'parishes') {
      setParishForm({
        code: getNextCode(parishes),
        name: '',
        forania_id: filterForania && filterForania !== 'all' && filterForania !== 'none' ? filterForania : '',
        priest_id: '',
        priest_name: '',
        address_street: '',
        address_number: '',
        address_complement: '',
        address_neighborhood: '',
        address_city: 'Guarulhos',
        address_state: 'SP',
        address_zip: '',
        email: '',
        phone: '',
        phone_mobile: '',
        cnpj: '',
        foundation_date: '',
        notes: ''
      });
    } else {
      const preselectedParish =
        filterParish && filterParish !== 'all' ? parishes.find(p => p.id === filterParish) : undefined;
      setClergyForm({
        code: getNextCode(clergy),
        name: '',
        address: '',
        address_number: '',
        address_neighborhood: '',
        address_city: 'Guarulhos',
        address_state: 'SP',
        phone_mobile: '',
        phone_mobile_is_whatsapp: false,
        phone_whatsapp: '',
        email: '',
        parish_id: preselectedParish?.id || '',
        forania_id: preselectedParish?.forania_id || '',
        role: (filterRole as ClergyRole) || 'pároco'
      });
    }
    setIsEditing(true);
  };

  const handleLinkNewClergyToParish = (parish: Parish) => {
    setSelectedItem(null);
    setClergyForm({
      code: getNextCode(clergy),
      name: '',
      address: '',
      address_number: '',
      address_neighborhood: '',
      address_city: parish.address_city || 'Guarulhos',
      address_state: parish.address_state || 'SP',
      phone_mobile: '',
      phone_mobile_is_whatsapp: false,
      phone_whatsapp: '',
      email: '',
      parish_id: parish.id,
      forania_id: parish.forania_id || '',
      role: 'pároco'
    });
    setActiveTab('clergy');
    setIsEditing(true);
  };

  const handleEdit = (item: any, itemType?: 'forania' | 'parish' | 'clergy') => {
    const resolvedType =
      itemType ||
      item?._type ||
      (activeTab === 'foranias' ? 'forania' : activeTab === 'clergy' ? 'clergy' : 'parish');

    if (resolvedType === 'forania' && activeTab !== 'foranias') setActiveTab('foranias');
    if (resolvedType === 'parish' && activeTab !== 'parishes') setActiveTab('parishes');
    if (resolvedType === 'clergy' && activeTab !== 'clergy') setActiveTab('clergy');

    setSelectedItem({ ...item, _type: resolvedType });

    if (resolvedType === 'forania') {
      const foraniaData = { ...item };
      if (!foraniaData.priest_id && foraniaData.priest_name) {
        const priest = clergy.find(c => c.name === foraniaData.priest_name);
        if (priest) foraniaData.priest_id = priest.id;
      }
      setForariaForm(foraniaData);
    } else if (resolvedType === 'parish') {
      setParishForm({
        address_city: 'Guarulhos',
        address_state: 'SP',
        cnpj: '',
        ...item,
        foundation_date: item.foundation_date || ''
      });
    } else {
      const linkedParish = parishes.find(p => p.id === item.parish_id);
      setClergyForm({
        address_city: 'Guarulhos',
        address_state: 'SP',
        forania_id: item.forania_id || linkedParish?.forania_id || '',
        ...item
      });
    }
    setIsEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userAuth) return;

    try {
      setLoading(true);
      const collection =
        activeTab === 'foranias'
          ? 'foraries'
          : activeTab === 'parishes' || activeTab === 'dashboard'
          ? 'parishes'
          : 'clergy_leity';
      const data = {
        ...(activeTab === 'foranias'
          ? forariaForm
          : activeTab === 'parishes' || activeTab === 'dashboard'
          ? parishForm
          : clergyForm)
      };

      const dataForDB: Record<string, any> = { ...data };
      delete dataForDB._type;

      if (activeTab === 'parishes' || activeTab === 'dashboard') {
        const foundationDate = dataForDB.foundation_date;
        if (foundationDate && !isValidDateString(foundationDate, { minYear: 1500, maxYear: 2100 })) {
          setNotification({ type: 'error', message: 'Data de fundação inválida. Informe uma data real com ano entre 1500 e 2100.' });
          setLoading(false);
          return;
        }
        const parsed = foundationDate ? parseDateToDB(foundationDate, { minYear: 1500, maxYear: 2100 }) : null;

        if (parsed) {
          dataForDB.foundation_date = parsed;
        } else {
          delete dataForDB.foundation_date;
        }
      }

      if (activeTab === 'clergy') {
        if (dataForDB.parish_id) {
          const p = parishes.find(par => par.id === dataForDB.parish_id);
          if (p?.forania_id) dataForDB.forania_id = p.forania_id;
        }
        if (dataForDB.phone_mobile_is_whatsapp) {
          dataForDB.phone_whatsapp = dataForDB.phone_mobile || '';
        }
      }

      const docId = selectedItem?.id || dataForDB.code;

      await saveData(collection, docId as string, {
        ...dataForDB,
        user_id: userAuth.uid,
        created_at: selectedItem?.created_at || new Date().toISOString()
      });

      setNotification({ type: 'success', message: 'Registro salvo com sucesso!' });
      setIsEditing(false);
      fetchData();
    } catch (error) {
      console.error('Save error:', error);
      setNotification({ type: 'error', message: 'Erro ao salvar registro.' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteClick = (item: any, itemType?: 'forania' | 'parish' | 'clergy') => {
    if (!canDelete) {
      setNotification({ type: 'error', message: 'Acesso restrito: seu perfil não possui permissão para excluir cadastros.' });
      return;
    }
    const resolvedType =
      itemType ||
      item?._type ||
      (activeTab === 'foranias' ? 'forania' : activeTab === 'parishes' ? 'parish' : 'clergy');
    setItemToDelete({ ...item, _type: resolvedType });
    setIsDeleting(true);
  };

  const handleDeleteConfirm = async () => {
    if (!canDelete || !itemToDelete?.id) return;

    try {
      setLoading(true);
      const resolvedType = itemToDelete._type;
      const collection =
        resolvedType === 'forania'
          ? 'foraries'
          : resolvedType === 'parish'
          ? 'parishes'
          : resolvedType === 'clergy'
          ? 'clergy_leity'
          : activeTab === 'foranias'
          ? 'foraries'
          : activeTab === 'parishes'
          ? 'parishes'
          : 'clergy_leity';

      await deleteData(collection, itemToDelete.id);

      setNotification({ type: 'success', message: 'Registro excluído!' });
      fetchData();
    } catch (error) {
      console.error('Erro na exclusão:', error);
      setNotification({ type: 'error', message: 'Erro ao excluir o registro.' });
    } finally {
      setIsDeleting(false);
      setItemToDelete(null);
      setLoading(false);
    }
  };

  const sortReportParishes = (list: Parish[], sortMode: 'name' | 'cnpj') =>
    list.slice().sort((a, b) => {
      if (sortMode === 'cnpj') {
        const cleanA = (a.cnpj || '').replace(/\D/g, '');
        const cleanB = (b.cnpj || '').replace(/\D/g, '');
        if (!cleanA && !cleanB) return a.name.localeCompare(b.name);
        if (!cleanA) return 1;
        if (!cleanB) return -1;
        return cleanA.localeCompare(cleanB);
      }
      return a.name.localeCompare(b.name);
    });

  const getReportTitle = () => {
    if (reportType === 'forania_summary') return 'QUADRO DE FORANIAS';
    if (reportType === 'clergy_directory') return 'DIRETÓRIO DO CLERO';
    if (reportType === 'parishes_cnpj_list') return 'PARÓQUIAS E CNPJ';
    return 'PARÓQUIAS POR FORANIA';
  };

  const getReportFilterSummary = () => {
    const parts: string[] = [];

    // Short report mode label
    if (reportType === 'forania_summary') {
      parts.push(reportDetailMode === 'resumido' ? 'RESUMIDO' : reportDetailMode === 'simplificado' ? 'SIMPLIFICADO' : 'COMPLETO');
    } else if (reportType === 'clergy_directory') {
      parts.push(reportDetailMode === 'completo' ? 'DETALHADO' : reportDetailMode === 'simplificado' ? 'SIMPLIFICADO' : 'RESUMIDO');
    } else {
      parts.push(reportDetailMode === 'completo' ? 'COMPLETO' : reportDetailMode === 'simplificado' ? 'SIMPLIFICADO' : 'RESUMIDO');
    }

    // Scope
    if (reportForaniaFilter !== 'all') {
      const selectedForania = foraries.find(f => f.id === reportForaniaFilter);
      if (selectedForania) {
        parts.push(`ESPECÍFICO: ${selectedForania.code ? `FOR. ${selectedForania.code} ` : ''}${selectedForania.name.toUpperCase()}`);
      }
    }

    // Type-specific compact flags
    if (reportType === 'parishes_by_forania') {
      const effectiveSort = reportDetailMode === 'completo' ? reportParishesByForaniaSort : 'name';
      parts.push(effectiveSort === 'cnpj' ? 'ORDEM: CNPJ' : 'ORDEM: NOME');
    }

    if (reportType === 'parishes_cnpj_list') {
      parts.push(reportParishesCnpjSort === 'cnpj' ? 'ORDEM: CNPJ' : 'ORDEM: NOME');
    }

    if (reportType === 'clergy_directory') {
      if (reportClergyRoleFilter !== 'all') {
        parts.push(`FUNÇÃO: ${reportClergyRoleFilter.toUpperCase()}`);
      }
      if (reportClergyGroupBy === 'forania') {
        parts.push('POR FORANIA');
      } else if (reportClergyGroupBy === 'role') {
        parts.push('POR FUNÇÃO');
      }
    }

    if (reportSearch.trim()) {
      parts.push(`BUSCA: "${reportSearch.trim().toUpperCase()}"`);
    }

    const stats = getFilteredReportStats();
    if (reportType === 'forania_summary') {
      parts.push(`${stats.foraniasCount} ${stats.foraniasCount === 1 ? 'FORANIA' : 'FORANIAS'}`);
      parts.push(`${stats.parishesCount} ${stats.parishesCount === 1 ? 'PARÓQUIA' : 'PARÓQUIAS'}`);
    } else {
      parts.push(`${stats.parishesCount} ${stats.parishesCount === 1 ? 'PARÓQUIA' : 'PARÓQUIAS'}`);
      parts.push(`${stats.priestsCount} ${stats.priestsCount === 1 ? 'PADRE' : 'PADRES'}`);
      parts.push(`${stats.deaconsCount} ${stats.deaconsCount === 1 ? 'DIÁCONO' : 'DIÁCONOS'}`);
    }

    return parts.join(' • ');
  };

  const getFilteredReportStats = () => {
    const foraniasToFilter = reportForaniaFilter === 'all' 
      ? foraries 
      : foraries.filter(f => f.id === reportForaniaFilter);

    const matchedParishes: Parish[] = [];
    const matchedForaniasSet = new Set<string>();

    foraniasToFilter.forEach(f => {
      const pList = parishes.filter(p => p.forania_id === f.id);
      const filteredPList = reportSearch.trim()
        ? pList.filter(p => {
            const q = reportSearch.toLowerCase().trim();
            const cData = getParishClergy(p, clergy);
            const priestMatch = cData.priests.some(pr => pr.name.toLowerCase().includes(q));
            const deaconMatch = cData.deacons.some(d => d.toLowerCase().includes(q));
            return p.name.toLowerCase().includes(q) || (p.cnpj && p.cnpj.toLowerCase().includes(q)) || priestMatch || deaconMatch;
          })
        : pList;

      if (filteredPList.length > 0) {
        matchedForaniasSet.add(f.id);
        matchedParishes.push(...filteredPList);
      }
    });

    if (reportForaniaFilter === 'all') {
      const unassigned = parishes.filter(p => !p.forania_id || !foraries.some(f => f.id === p.forania_id));
      const filteredUnassigned = reportSearch.trim()
        ? unassigned.filter(p => {
            const q = reportSearch.toLowerCase().trim();
            const cData = getParishClergy(p, clergy);
            const priestMatch = cData.priests.some(pr => pr.name.toLowerCase().includes(q));
            const deaconMatch = cData.deacons.some(d => d.toLowerCase().includes(q));
            return p.name.toLowerCase().includes(q) || (p.cnpj && p.cnpj.toLowerCase().includes(q)) || priestMatch || deaconMatch;
          })
        : unassigned;
      matchedParishes.push(...filteredUnassigned);
    }

    let priestCount = 0;
    let deaconCount = 0;

    if (reportType === 'clergy_directory') {
      let cl = clergy;
      if (reportForaniaFilter !== 'all') {
        const pIds = new Set(matchedParishes.map(p => p.id));
        cl = cl.filter(c => c.parish_id && pIds.has(c.parish_id));
      }
      if (reportClergyRoleFilter !== 'all') {
        cl = cl.filter(c => (c.role || '').toLowerCase() === reportClergyRoleFilter.toLowerCase());
      }
      if (reportSearch.trim()) {
        const q = reportSearch.toLowerCase().trim();
        cl = cl.filter(c => {
          const parish = parishes.find(p => p.id === c.parish_id);
          return (
            c.name.toLowerCase().includes(q) || 
            (c.role && c.role.toLowerCase().includes(q)) || 
            (parish && parish.name.toLowerCase().includes(q)) ||
            (c.email && c.email.toLowerCase().includes(q)) ||
            (c.phone && c.phone.toLowerCase().includes(q))
          );
        });
      }
      priestCount = cl.filter(c => (c.role || '').toLowerCase() !== 'diácono').length;
      deaconCount = cl.filter(c => (c.role || '').toLowerCase() === 'diácono').length;
    } else {
      matchedParishes.forEach(p => {
        const cData = getParishClergy(p, clergy);
        priestCount += cData.priests.length;
        deaconCount += cData.deacons.length;
      });
    }

    return {
      foraniasCount: reportForaniaFilter === 'all' ? foraries.length : matchedForaniasSet.size,
      parishesCount: matchedParishes.length,
      priestsCount: priestCount,
      deaconsCount: deaconCount
    };
  };

  const generateDiocesePDFDoc = async () => {
    const doc = new jsPDF({ orientation: reportOrientation, unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 12;
    const contentWidth = pageWidth - margin * 2;
    const footerSafeBottom = 22;

    const logoDataUrl = await preloadReportLogoDataUrl(institution?.logo_url);
    const reportTitle = getReportTitle();
    const filterSummary = getReportFilterSummary();
    const isFull = reportDetailMode === 'completo';
    const isSimplified = reportDetailMode === 'simplificado';
    const isCompact = reportDetailMode === 'resumido';

    const drawHeader = () =>
      drawStandardReportHeader(
        doc,
        institution,
        reportTitle,
        filterSummary,
        margin,
        logoDataUrl,
        !includeEmissionDate
      );

    const drawGroupBanner = (text: string, y: number) => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.rect(margin, y, contentWidth, 7, 'FD');
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      const fitted = doc.splitTextToSize(text, contentWidth - 6)[0] || text;
      doc.text(fitted, margin + 3, y + 4.8);
      return y + 7;
    };

    const baseTableStyles = {
      fontSize: isCompact ? 7 : 7.5,
      cellPadding: isCompact ? 1.8 : 2.3,
      valign: 'top' as const,
      textColor: [30, 41, 59] as [number, number, number],
      lineColor: [226, 232, 240] as [number, number, number],
      lineWidth: 0.2
    };

    const baseHeadStyles = {
      fillColor: [241, 245, 249] as [number, number, number],
      textColor: [15, 23, 42] as [number, number, number],
      fontStyle: 'bold' as const,
      fontSize: isCompact ? 6.8 : 7.2
    };

    let currentY = drawHeader();

    if (reportType === 'forania_summary') {
      const targetForaries = (reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter))
        .filter(f => {
          const q = reportSearch.toLowerCase().trim();
          if (!q) return true;
          return f.name.toLowerCase().includes(q) || (f.priest_name && f.priest_name.toLowerCase().includes(q));
        });

      let totalParishes = 0;
      let totalPriests = 0;
      let totalDeacons = 0;

      const summaryRows = targetForaries.map(f => {
        const foraniaParishes = parishes.filter(p => p.forania_id === f.id);
        let pCount = 0;
        let dCount = 0;
        foraniaParishes.forEach(p => {
          const cData = getParishClergy(p, clergy);
          pCount += cData.priests.length;
          dCount += cData.deacons.length;
        });
        totalParishes += foraniaParishes.length;
        totalPriests += pCount;
        totalDeacons += dCount;

        const code = f.code || '—';
        const fLabel = f.name.toUpperCase();
        const vicar = f.priest_name ? formatPriestName(f.priest_name) : 'A designar';
        if (isCompact) return [code, fLabel, String(foraniaParishes.length)];
        if (isSimplified) return [fLabel, vicar, String(foraniaParishes.length)];
        return [code, fLabel, vicar, String(foraniaParishes.length), String(pCount), String(dCount), String(pCount + dCount)];
      });

      const footRow = isCompact
        ? [[`TOTAL (${targetForaries.length})`, '', String(totalParishes)]]
        : isSimplified
        ? [[`TOTAL (${targetForaries.length})`, '', String(totalParishes)]]
        : [[`TOTAL`, `${targetForaries.length} ${targetForaries.length === 1 ? 'forania' : 'foranias'}`, '', String(totalParishes), String(totalPriests), String(totalDeacons), String(totalPriests + totalDeacons)]];

      const head = isCompact
        ? [['CÓD.', 'FORANIA', 'PARÓQUIAS']]
        : isSimplified
        ? [['FORANIA', 'VIGÁRIO FORÂNEO', 'PARÓQUIAS']]
        : [['CÓD.', 'FORANIA', 'VIGÁRIO FORÂNEO', 'PARÓQUIAS', 'PADRES', 'DIÁCONOS', 'TOTAL CLERO']];

      const colStyles: any = isCompact
        ? {
            0: { cellWidth: contentWidth * 0.14, halign: 'center' },
            1: { cellWidth: contentWidth * 0.68, fontStyle: 'bold' },
            2: { cellWidth: contentWidth * 0.18, halign: 'right' }
          }
        : isSimplified
        ? {
            0: { cellWidth: contentWidth * 0.40, fontStyle: 'bold' },
            1: { cellWidth: contentWidth * 0.45 },
            2: { cellWidth: contentWidth * 0.15, halign: 'right' }
          }
        : {
            0: { cellWidth: contentWidth * 0.08, halign: 'center' },
            1: { cellWidth: contentWidth * 0.27, fontStyle: 'bold' },
            2: { cellWidth: contentWidth * 0.29 },
            3: { cellWidth: contentWidth * 0.10, halign: 'right' },
            4: { cellWidth: contentWidth * 0.08, halign: 'right' },
            5: { cellWidth: contentWidth * 0.09, halign: 'right' },
            6: { cellWidth: contentWidth * 0.09, halign: 'right', fontStyle: 'bold' }
          };

      autoTable(doc, {
        startY: currentY,
        head,
        body: summaryRows.length > 0 ? summaryRows : [Array(head[0].length).fill('—').map((v, i) => (i === 0 ? 'Nenhum registro.' : v))],
        foot: summaryRows.length > 0 ? footRow : undefined,
        footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.2 },
        margin: { left: margin, right: margin, bottom: footerSafeBottom },
        styles: baseTableStyles,
        headStyles: baseHeadStyles,
        columnStyles: colStyles,
        theme: 'grid'
      });
    } else if (reportType === 'clergy_directory') {
      let filteredClergy = [...clergy];
      if (reportForaniaFilter !== 'all') {
        filteredClergy = filteredClergy.filter(c => {
          const parish = parishes.find(p => p.id === c.parish_id);
          return (parish?.forania_id || c.forania_id) === reportForaniaFilter;
        });
      }
      if (reportClergyRoleFilter !== 'all') {
        filteredClergy = filteredClergy.filter(c => (c.role || '').toLowerCase() === reportClergyRoleFilter.toLowerCase());
      }
      if (reportSearch.trim()) {
        const q = reportSearch.toLowerCase().trim();
        filteredClergy = filteredClergy.filter(c => {
          const parish = parishes.find(p => p.id === c.parish_id);
          return (
            c.name.toLowerCase().includes(q) ||
            (c.role && c.role.toLowerCase().includes(q)) ||
            (parish && parish.name.toLowerCase().includes(q)) ||
            (c.email && c.email.toLowerCase().includes(q)) ||
            (c.phone && c.phone.toLowerCase().includes(q))
          );
        });
      }

      const renderClergyTable = (rows: any[], head: string[][], colStyles: any) => {
        autoTable(doc, {
          startY: currentY,
          head,
          body: rows.length > 0 ? rows : [Array(head[0].length).fill('—').map((v, i) => (i === 0 ? 'Nenhum registro.' : v))],
          margin: { left: margin, right: margin, bottom: footerSafeBottom },
          styles: baseTableStyles,
          headStyles: baseHeadStyles,
          columnStyles: colStyles,
          theme: 'grid'
        });
        currentY = (doc as any).lastAutoTable.finalY + 5;
      };

      if (reportClergyGroupBy === 'forania') {
        const foraniasToDisplay = reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);
        let rendered = 0;

        for (const forania of foraniasToDisplay) {
          const foraniaClergy = filteredClergy
            .filter(c => {
              const parish = parishes.find(p => p.id === c.parish_id);
              return (parish?.forania_id || c.forania_id) === forania.id;
            })
            .sort((a, b) => {
              const rankA = getClergyRoleRank(a.role);
              const rankB = getClergyRoleRank(b.role);
              if (rankA !== rankB) return rankA - rankB;
              return a.name.localeCompare(b.name);
            });

          if (foraniaClergy.length === 0 && (reportSearch.trim() || reportClergyRoleFilter !== 'all')) continue;

          if (rendered > 0 && (reportPrintMode === 'group_per_page' || currentY > pageHeight - footerSafeBottom - 26)) {
            doc.addPage();
            currentY = drawHeader();
          }
          rendered++;

          const vicarPart = forania.priest_name && !isCompact ? ` • Vigário Forâneo: ${formatPriestName(forania.priest_name)}` : '';
          const title = `${forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}${forania.name.toUpperCase()}${vicarPart} (${foraniaClergy.length})`;
          currentY = drawGroupBanner(title, currentY);

          const head = isCompact
            ? [['NOME', 'FUNÇÃO']]
            : isSimplified
            ? [['NOME', 'FUNÇÃO', 'PARÓQUIA']]
            : [['NOME', 'FUNÇÃO', 'PARÓQUIA', 'CONTATO']];

          const colStyles: any = isCompact
            ? { 0: { cellWidth: contentWidth * 0.65, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.35 } }
            : isSimplified
            ? { 0: { cellWidth: contentWidth * 0.38, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.24 }, 2: { cellWidth: contentWidth * 0.38 } }
            : { 0: { cellWidth: contentWidth * 0.28, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.18 }, 2: { cellWidth: contentWidth * 0.28 }, 3: { cellWidth: contentWidth * 0.26 } };

          const rows = foraniaClergy.map(c => {
            const parish = parishes.find(p => p.id === c.parish_id);
            const contact = [c.phone, c.email].filter(Boolean).join(' • ') || '—';
            const role = (c.role || 'Clérigo').toUpperCase();
            if (isCompact) return [c.name, role];
            if (isSimplified) return [c.name, role, parish?.name || 'Cúria / Geral'];
            return [c.name, role, parish?.name || 'Cúria / Geral', contact];
          });

          renderClergyTable(rows, head, colStyles);
        }
      } else if (reportClergyGroupBy === 'role') {
        const distinctRoles = Array.from(new Set(filteredClergy.map(c => (c.role || 'Outros').trim()))).sort((a, b) => {
          const rankA = getClergyRoleRank(a);
          const rankB = getClergyRoleRank(b);
          if (rankA !== rankB) return rankA - rankB;
          return a.localeCompare(b);
        });
        let rendered = 0;

        for (const roleName of distinctRoles) {
          const roleClergy = filteredClergy
            .filter(c => (c.role || 'Outros').trim().toLowerCase() === roleName.toLowerCase())
            .sort((a, b) => a.name.localeCompare(b.name));
          if (roleClergy.length === 0) continue;

          if (rendered > 0 && (reportPrintMode === 'group_per_page' || currentY > pageHeight - footerSafeBottom - 26)) {
            doc.addPage();
            currentY = drawHeader();
          }
          rendered++;

          currentY = drawGroupBanner(`${roleName.toUpperCase()} (${roleClergy.length})`, currentY);

          const head = isCompact
            ? [['NOME', 'FORANIA']]
            : isSimplified
            ? [['NOME', 'PARÓQUIA', 'FORANIA']]
            : [['NOME', 'PARÓQUIA', 'FORANIA', 'CONTATO']];

          const colStyles: any = isCompact
            ? { 0: { cellWidth: contentWidth * 0.65, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.35 } }
            : isSimplified
            ? { 0: { cellWidth: contentWidth * 0.38, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.38 }, 2: { cellWidth: contentWidth * 0.24 } }
            : { 0: { cellWidth: contentWidth * 0.28, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.29 }, 2: { cellWidth: contentWidth * 0.17 }, 3: { cellWidth: contentWidth * 0.26 } };

          const rows = roleClergy.map(c => {
            const parish = parishes.find(p => p.id === c.parish_id);
            const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
            const contact = [c.phone, c.email].filter(Boolean).join(' • ') || '—';
            if (isCompact) return [c.name, forania ? forania.name : '—'];
            if (isSimplified) return [c.name, parish?.name || 'Cúria / Geral', forania ? forania.name : '—'];
            return [c.name, parish?.name || 'Cúria / Geral', forania ? forania.name : '—', contact];
          });

          renderClergyTable(rows, head, colStyles);
        }
      } else {
        filteredClergy.sort((a, b) => a.name.localeCompare(b.name));
        const head = isCompact
          ? [['NOME', 'FUNÇÃO']]
          : isSimplified
          ? [['NOME', 'FUNÇÃO', 'PARÓQUIA']]
          : [['NOME', 'FUNÇÃO', 'PARÓQUIA', 'FORANIA', 'CONTATO']];

        const colStyles: any = isCompact
          ? { 0: { cellWidth: contentWidth * 0.65, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.35 } }
          : isSimplified
          ? { 0: { cellWidth: contentWidth * 0.38, fontStyle: 'bold' }, 1: { cellWidth: contentWidth * 0.24 }, 2: { cellWidth: contentWidth * 0.38 } }
          : {
              0: { cellWidth: contentWidth * 0.24, fontStyle: 'bold' },
              1: { cellWidth: contentWidth * 0.15 },
              2: { cellWidth: contentWidth * 0.25 },
              3: { cellWidth: contentWidth * 0.14 },
              4: { cellWidth: contentWidth * 0.22 }
            };

        const rows = filteredClergy.map(c => {
          const parish = parishes.find(p => p.id === c.parish_id);
          const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
          const contact = [c.phone, c.email].filter(Boolean).join(' • ') || '—';
          const role = (c.role || 'Clérigo').toUpperCase();
          if (isCompact) return [c.name, role];
          if (isSimplified) return [c.name, role, parish?.name || 'Cúria / Geral'];
          return [c.name, role, parish?.name || 'Cúria / Geral', forania ? forania.name : '—', contact];
        });

        renderClergyTable(rows, head, colStyles);
      }
    } else if (reportType === 'parishes_cnpj_list') {
      const filteredParishes = sortReportParishes(
        parishes.filter(p => {
          if (reportForaniaFilter !== 'all' && p.forania_id !== reportForaniaFilter) return false;
          const q = reportSearch.toLowerCase().trim();
          if (!q) return true;
          return (
            p.name.toLowerCase().includes(q) ||
            (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
            (p.address_neighborhood && p.address_neighborhood.toLowerCase().includes(q)) ||
            (p.address_city && p.address_city.toLowerCase().includes(q))
          );
        }),
        reportParishesCnpjSort
      );

      const cnpjWidth = Math.max(37, contentWidth * 0.18);
      const head = isCompact
        ? [['PARÓQUIA', 'CNPJ']]
        : isSimplified
        ? [['PARÓQUIA', 'CNPJ', 'FORANIA', 'CIDADE']]
        : [['PARÓQUIA', 'CNPJ', 'FORANIA', 'BAIRRO / CIDADE', 'CONTATO']];

      const colStyles: any = isCompact
        ? {
            0: { cellWidth: contentWidth - cnpjWidth, fontStyle: 'bold' },
            1: { cellWidth: cnpjWidth, fontStyle: 'bold' }
          }
        : isSimplified
        ? {
            0: { cellWidth: (contentWidth - cnpjWidth) * 0.46, fontStyle: 'bold' },
            1: { cellWidth: cnpjWidth, fontStyle: 'bold' },
            2: { cellWidth: (contentWidth - cnpjWidth) * 0.28 },
            3: { cellWidth: (contentWidth - cnpjWidth) * 0.26 }
          }
        : {
            0: { cellWidth: (contentWidth - cnpjWidth) * 0.32, fontStyle: 'bold' },
            1: { cellWidth: cnpjWidth, fontStyle: 'bold' },
            2: { cellWidth: (contentWidth - cnpjWidth) * 0.18 },
            3: { cellWidth: (contentWidth - cnpjWidth) * 0.25 },
            4: { cellWidth: (contentWidth - cnpjWidth) * 0.25 }
          };

      const rows = filteredParishes.map(p => {
        const forania = foraries.find(f => f.id === p.forania_id);
        const loc = [p.address_neighborhood, p.address_city ? `${p.address_city}${p.address_state ? `/${p.address_state}` : ''}` : ''].filter(Boolean).join(' · ') || '—';
        const contact = [p.phone, p.email].filter(Boolean).join(' · ') || '—';
        if (isCompact) return [p.name, formatCNPJ(p.cnpj)];
        if (isSimplified) return [p.name, formatCNPJ(p.cnpj), forania ? forania.name : 'Sem Forania', p.address_city || '—'];
        return [p.name, formatCNPJ(p.cnpj), forania ? forania.name : 'Sem Forania', loc, contact];
      });

      autoTable(doc, {
        startY: currentY,
        head,
        body: rows.length > 0 ? rows : [Array(head[0].length).fill('—').map((v, i) => (i === 0 ? 'Nenhuma paróquia encontrada.' : v))],
        margin: { left: margin, right: margin, bottom: footerSafeBottom },
        styles: baseTableStyles,
        headStyles: baseHeadStyles,
        columnStyles: colStyles,
        theme: 'grid'
      });
    } else {
      // Default: parishes_by_forania
      const foraniasToDisplay = reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);
      const parishesWithoutForania = parishes.filter(p => !p.forania_id || !foraries.some(f => f.id === p.forania_id));
      const cnpjWidth = Math.max(36, contentWidth * 0.17);
      const restWidth = contentWidth - cnpjWidth;

      const effectiveParishesSort: 'name' | 'cnpj' = isFull ? reportParishesByForaniaSort : 'name';
      const buildParishRows = (list: Parish[]) =>
        list.map(p => {
          const cData = getParishClergy(p, clergy);
          const addrText = formatParishAddress(p);
          const phone = (p.phone || p.phone_mobile || '').trim();
          const email = (p.email || '').trim();
          const contactCell = [phone ? `Tel: ${phone}` : '', email].filter(Boolean).join('\n') || '—';

          if (isCompact) {
            const parishCell = `${p.name}${addrText ? `\n${addrText}` : ''}`;
            return [parishCell, contactCell];
          }
          if (isSimplified) {
            const parishCell = `${p.name}${addrText ? `\n${addrText}` : ''}`;
            const responsible = getParishResponsibleName(p, clergy) || 'A designar';
            return [parishCell, responsible, contactCell];
          }
          const contactLine = [phone ? `Tel: ${phone}` : '', email].filter(Boolean).join(' · ');
          const parishCell = `${p.name}${addrText ? `\n${addrText}` : ''}${contactLine ? `\n${contactLine}` : ''}`;
          const priestsCell = cData.priests.length > 0
            ? cData.priests.map(pr => `${pr.name} (${pr.role})`).join('\n')
            : 'A designar';
          const deaconsCell = cData.deacons.length > 0 ? cData.deacons.join('\n') : '—';
          return [parishCell, formatCNPJ(p.cnpj), priestsCell, deaconsCell];
        });

      const parishHead = isCompact
        ? [['PARÓQUIA / ENDEREÇO', 'CONTATO']]
        : isSimplified
        ? [['PARÓQUIA / ENDEREÇO', 'RESPONSÁVEL', 'CONTATO']]
        : [['PARÓQUIA / ENDEREÇO / CONTATO', 'CNPJ', 'PADRE(S) E FUNÇÃO', 'DIÁCONO(S)']];

      const parishColStyles: any = isCompact
        ? {
            0: { cellWidth: contentWidth * 0.62 },
            1: { cellWidth: contentWidth * 0.38 }
          }
        : isSimplified
        ? {
            0: { cellWidth: contentWidth * 0.44 },
            1: { cellWidth: contentWidth * 0.28 },
            2: { cellWidth: contentWidth * 0.28 }
          }
        : {
            0: { cellWidth: restWidth * 0.42 },
            1: { cellWidth: cnpjWidth, fontStyle: 'bold' },
            2: { cellWidth: restWidth * 0.35 },
            3: { cellWidth: restWidth * 0.23 }
          };

      let renderedCount = 0;

      for (const forania of foraniasToDisplay) {
        const baseList = parishes.filter(p => p.forania_id === forania.id);
        const filtered = sortReportParishes(
          reportSearch.trim()
            ? baseList.filter(p => {
                const q = reportSearch.toLowerCase().trim();
                const cData = getParishClergy(p, clergy);
                return (
                  p.name.toLowerCase().includes(q) ||
                  (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                  cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
                  cData.deacons.some(d => d.toLowerCase().includes(q))
                );
              })
            : baseList,
          effectiveParishesSort
        );

        if (filtered.length === 0 && reportSearch.trim()) continue;

        if (renderedCount > 0 && (reportPrintMode === 'group_per_page' || currentY > pageHeight - footerSafeBottom - 26)) {
          doc.addPage();
          currentY = drawHeader();
        }
        renderedCount++;

        const vicarText = forania.priest_name && isFull ? ` • Padre Forâneo: ${formatPriestName(forania.priest_name)}` : '';
        const bannerText = `${forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}${forania.name.toUpperCase()}${vicarText} (${filtered.length})`;
        currentY = drawGroupBanner(bannerText, currentY);

        const tableData =
          filtered.length > 0
            ? buildParishRows(filtered)
            : [Array(parishHead[0].length).fill('—').map((v, i) => (i === 0 ? 'Nenhuma paróquia vinculada.' : v))];
        autoTable(doc, {
          startY: currentY,
          head: parishHead,
          body: tableData,
          margin: { left: margin, right: margin, bottom: footerSafeBottom },
          styles: baseTableStyles,
          headStyles: baseHeadStyles,
          columnStyles: parishColStyles,
          theme: 'grid'
        });
        currentY = (doc as any).lastAutoTable.finalY + 5;
      }

      if (reportForaniaFilter === 'all' && parishesWithoutForania.length > 0) {
        const unassigned = sortReportParishes(
          reportSearch.trim()
            ? parishesWithoutForania.filter(p => {
                const q = reportSearch.toLowerCase().trim();
                const cData = getParishClergy(p, clergy);
                return (
                  p.name.toLowerCase().includes(q) ||
                  (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                  cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
                  cData.deacons.some(d => d.toLowerCase().includes(q))
                );
              })
            : parishesWithoutForania,
          effectiveParishesSort
        );

        if (unassigned.length > 0) {
          if (renderedCount > 0 && (reportPrintMode === 'group_per_page' || currentY > pageHeight - footerSafeBottom - 26)) {
            doc.addPage();
            currentY = drawHeader();
          }
          currentY = drawGroupBanner(`SEM FORANIA DEFINIDA (${unassigned.length})`, currentY);
          autoTable(doc, {
            startY: currentY,
            head: parishHead,
            body: buildParishRows(unassigned),
            margin: { left: margin, right: margin, bottom: footerSafeBottom },
            styles: baseTableStyles,
            headStyles: baseHeadStyles,
            columnStyles: parishColStyles,
            theme: 'grid'
          });
        }
      }
    }

    drawStandardReportFooter(doc, institution, margin);
    return doc;
  };

  const handlePrint = () => {
    setIsPrintPreviewOpen(true);
  };

  const handleConfirmPrintFromPreview = (pages: PaginatedSectionChunk[][]) => {
    try {
      setPreviewPrintPages(pages);
      setIsPrintingReport(true);
      setIsPrintPreviewOpen(false);
      setTimeout(() => {
        window.print();
      }, 120);
    } catch (error) {
      setIsPrintingReport(false);
      setPreviewPrintPages(null);
      setIsPrintPreviewOpen(false);
      console.warn('Falha ao acionar impressão direta, exportando PDF:', error);
      handleExportPDF();
    }
  };

  const handleExportPDF = async () => {
    try {
      const doc = await generateDiocesePDFDoc();
      if (!doc) return;
      doc.save(`Relatorio_Diocese_${reportType}_${getTodayLocalYYYYMMDD()}.pdf`);
      setNotification({ type: 'success', message: 'Relatório em PDF gerado com sucesso!' });
    } catch (error) {
      console.error('Error generating PDF:', error);
      setNotification({ type: 'error', message: 'Erro ao gerar o arquivo PDF.' });
    }
  };

  const filteredItems = (() => {
    const norm = (s?: string | null) =>
      (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

    let baseItems: any[] = [];
    if (activeTab === 'dashboard') {
      const anyFilter =
        search.trim() ||
        (filterForania && filterForania !== 'all') ||
        (filterParish && filterParish !== 'all') ||
        (filterClergyMember && filterClergyMember !== 'all') ||
        filterRole ||
        filterEntityType !== 'all';
      if (!anyFilter) return [];

      let typesToShow = new Set(['forania', 'parish', 'clergy']);
      if (filterEntityType !== 'all') {
        typesToShow = new Set([filterEntityType]);
      }

      if (typesToShow.has('forania')) baseItems.push(...foraries.map(f => ({ ...f, _type: 'forania' })));
      if (typesToShow.has('parish')) baseItems.push(...parishes.map(p => ({ ...p, _type: 'parish' })));
      if (typesToShow.has('clergy')) baseItems.push(...clergy.map(c => ({ ...c, _type: 'clergy' })));
    } else if (activeTab === 'foranias') {
      baseItems = foraries.map(f => ({ ...f, _type: 'forania' }));
    } else if (activeTab === 'parishes') {
      baseItems = parishes.map(p => ({ ...p, _type: 'parish' }));
    } else {
      baseItems = clergy.map(c => ({ ...c, _type: 'clergy' }));
    }

    const query = norm(search);
    const normalizedFilterRole = norm(filterRole);

    return baseItems.filter(item => {
      const matchesSearchOwn =
        !query ||
        Object.entries(item).some(([key, val]) => {
          if (['_type', 'id', 'forania_id', 'parish_id', 'priest_id', 'user_id', 'created_at', 'updated_at'].includes(key)) {
            return false;
          }
          return norm(String(val || '')).includes(query);
        });

      let matchesSearchLinked = false;
      if (query) {
        if (item._type === 'parish') {
          const fName = norm(foraries.find(f => f.id === item.forania_id)?.name);
          const pName = norm(item.priest_name);
          const cMatch = clergy
            .filter(c => c.parish_id === item.id)
            .some(c => norm(c.name).includes(query));
          if (fName.includes(query) || pName.includes(query) || cMatch) matchesSearchLinked = true;
        } else if (item._type === 'clergy') {
          const pName = norm(parishes.find(p => p.id === item.parish_id)?.name);
          const fName = norm(
            foraries.find(f => f.id === (parishes.find(p => p.id === item.parish_id)?.forania_id || item.forania_id))?.name
          );
          if (pName.includes(query) || fName.includes(query)) matchesSearchLinked = true;
        } else if (item._type === 'forania') {
          if (norm(item.priest_name).includes(query)) matchesSearchLinked = true;
        }
      }

      const matchesSearch = matchesSearchOwn || matchesSearchLinked;

      const matchesForania =
        !filterForania ||
        filterForania === 'all' ||
        (filterForania === 'none'
          ? item._type === 'parish' && (!item.forania_id || !foraries.some(f => f.id === item.forania_id))
          : item._type === 'forania'
          ? item.id === filterForania
          : item._type === 'parish'
          ? item.forania_id === filterForania
          : item._type === 'clergy'
          ? item.forania_id === filterForania ||
            (item.parish_id && parishes.find(p => p.id === item.parish_id)?.forania_id === filterForania)
          : false);

      const matchesParish =
        !filterParish ||
        filterParish === 'all' ||
        (item._type === 'parish'
          ? item.id === filterParish
          : item._type === 'clergy'
          ? item.parish_id === filterParish
          : item._type === 'forania'
          ? parishes.some(p => p.id === filterParish && p.forania_id === item.id)
          : false);

      const matchesClergyMember =
        !filterClergyMember ||
        filterClergyMember === 'all' ||
        (item._type === 'clergy'
          ? item.id === filterClergyMember
          : item._type === 'parish'
          ? item.priest_id === filterClergyMember ||
            clergy.some(c => c.id === filterClergyMember && c.parish_id === item.id)
          : item._type === 'forania'
          ? clergy.some(
              c =>
                c.id === filterClergyMember &&
                (c.forania_id === item.id ||
                  (c.parish_id && parishes.find(p => p.id === c.parish_id)?.forania_id === item.id))
            )
          : false);

      const matchesRole = !normalizedFilterRole || (item._type === 'clergy' && norm(item.role) === normalizedFilterRole);

      return (
        matchesSearch &&
        matchesForania &&
        matchesParish &&
        matchesClergyMember &&
        (activeTab === 'clergy' || activeTab === 'dashboard' ? matchesRole : true)
      );
    });
  })().sort((a: any, b: any) => {
    const dir = sortOrder === 'asc' ? 1 : -1;

    if (sortBy === 'code') {
      const codeA = parseInt(String(a.code || ''), 10);
      const codeB = parseInt(String(b.code || ''), 10);
      if (!isNaN(codeA) && !isNaN(codeB) && codeA !== codeB) return (codeA - codeB) * dir;
      return String(a.code || '').localeCompare(String(b.code || '')) * dir;
    }

    if (sortBy === 'cnpj') {
      const cA = String(a.cnpj || '').replace(/\D/g, '');
      const cB = String(b.cnpj || '').replace(/\D/g, '');
      if (!cA && !cB) return String(a.name || '').localeCompare(String(b.name || '')) * dir;
      if (!cA) return 1;
      if (!cB) return -1;
      return cA.localeCompare(cB) * dir;
    }

    if (sortBy === 'role') {
      const rA = getClergyRoleRank(a.role);
      const rB = getClergyRoleRank(b.role);
      if (rA !== rB) return (rA - rB) * dir;
      return String(a.name || '').localeCompare(String(b.name || '')) * dir;
    }

    if (sortBy === 'date') {
      const dA = String(a.foundation_date || a.created_at || '');
      const dB = String(b.foundation_date || b.created_at || '');
      return dA.localeCompare(dB) * dir;
    }

    return String(a.name || '').localeCompare(String(b.name || '')) * dir;
  });

  return (
    <div className="w-full space-y-3 sm:space-y-3.5 pb-6">
      {currentView === 'reports' ? (
        <DioceseReportsView
          parishes={parishes}
          foraries={foraries}
          clergy={clergy}
          institution={institution}
          reportType={reportType}
          setReportType={handleChangeReportType}
          reportForaniaFilter={reportForaniaFilter}
          setReportForaniaFilter={setReportForaniaFilter}
          reportSearch={reportSearch}
          setReportSearch={setReportSearch}
          reportParishesByForaniaSort={reportParishesByForaniaSort}
          setReportParishesByForaniaSort={setReportParishesByForaniaSort}
          reportClergyRoleFilter={reportClergyRoleFilter}
          setReportClergyRoleFilter={setReportClergyRoleFilter}
          reportClergyGroupBy={reportClergyGroupBy}
          setReportClergyGroupBy={handleChangeClergyGroupBy}
          reportParishesCnpjSort={reportParishesCnpjSort}
          setReportParishesCnpjSort={setReportParishesCnpjSort}
          reportOrientation={reportOrientation}
          reportPrintMode={reportPrintMode}
          reportDetailMode={reportDetailMode}
          setReportDetailMode={handleChangeReportDetailMode}
          includeEmissionDate={includeEmissionDate}
          handlePrint={handlePrint}
          handleExportPDF={handleExportPDF}
          getFilteredReportStats={getFilteredReportStats}
          getReportTitle={getReportTitle}
          getReportFilterSummary={getReportFilterSummary}
        />
      ) : (
        <DioceseManagementView
          loading={loading}
          canDelete={canDelete}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          parishes={parishes}
          foraries={foraries}
          clergy={clergy}
          filteredItems={filteredItems}
          search={search}
          setSearch={setSearch}
          filterForania={filterForania}
          setFilterForania={setFilterForania}
          filterParish={filterParish}
          setFilterParish={setFilterParish}
          filterClergyMember={filterClergyMember}
          setFilterClergyMember={setFilterClergyMember}
          filterRole={filterRole}
          setFilterRole={setFilterRole}
          filterEntityType={filterEntityType}
          setFilterEntityType={setFilterEntityType}
          sortBy={sortBy}
          setSortBy={setSortBy}
          sortOrder={sortOrder}
          setSortOrder={setSortOrder}
          isEditing={isEditing}
          setIsEditing={setIsEditing}
          isViewing={isViewing}
          setIsViewing={setIsViewing}
          selectedItem={selectedItem}
          forariaForm={forariaForm}
          setForariaForm={setForariaForm}
          parishForm={parishForm}
          setParishForm={setParishForm}
          clergyForm={clergyForm}
          setClergyForm={setClergyForm}
          loadingParishCep={loadingParishCep}
          parishCepSuccess={parishCepSuccess}
          handleParishCepChange={handleParishCepChange}
          onOpenReports={() => setSearchParams({ view: 'reports' })}
          onAddNew={handleAddNew}
          onView={handleView}
          onEdit={handleEdit}
          onDelete={handleDeleteClick}
          onSave={handleSave}
          onLinkNewClergyToParish={handleLinkNewClergyToParish}
        />
      )}

      {/* PRINT REPORT - STANDARDIZED OFFICIAL DIOCESAN REPORT (works for both Print button and Ctrl+P) */}
      {(currentView === 'reports' || isPrintingReport) && (
        <div id="printable-diocese-report" className={cn('hidden print:block bg-white text-slate-900 w-full', previewPrintPages && 'diocese-preview-mode')} ref={printRef}>
          <style>{`
            @media print {
              @page {
                size: A4 ${reportOrientation};
                margin: ${previewPrintPages ? '0' : '10mm 12mm'};
              }
              html, body {
                width: 100% !important;
                min-width: 0 !important;
                max-width: 100% !important;
                height: auto !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                overflow: visible !important;
              }
              #root, main {
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                overflow: visible !important;
              }
              #printable-diocese-report table {
                width: 100% !important;
                border-collapse: collapse !important;
              }
              #printable-diocese-report thead {
                display: table-header-group !important;
              }
              #printable-diocese-report tr:not(.diocese-shell-row) {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }
              #printable-diocese-report tr.diocese-shell-row {
                break-inside: auto !important;
                page-break-inside: auto !important;
              }
              #printable-diocese-report .diocese-group-heading {
                break-after: avoid !important;
                page-break-after: avoid !important;
              }
              #printable-diocese-report .diocese-print-shell {
                width: 100% !important;
                border: none !important;
                border-collapse: collapse !important;
                margin: 0 !important;
                padding: 0 !important;
              }
              #printable-diocese-report .diocese-print-shell > thead {
                display: table-header-group !important;
              }
              #printable-diocese-report .diocese-print-shell > tfoot {
                display: table-footer-group !important;
              }
              #printable-diocese-report .diocese-print-shell > thead > tr > td,
              #printable-diocese-report .diocese-print-shell > tbody > tr > td,
              #printable-diocese-report .diocese-print-shell > tfoot > tr > td {
                border: none !important;
                padding: 0 !important;
                background: transparent !important;
              }
              #printable-diocese-report .diocese-print-shell > thead > tr > td {
                padding-bottom: 2mm !important;
              }
              #printable-diocese-report .diocese-print-shell > tfoot > tr > td {
                height: 18mm !important;
              }
              #printable-diocese-report .diocese-group-page + .diocese-group-page {
                break-before: page !important;
                page-break-before: always !important;
              }
              #printable-diocese-report .printable-fixed-footer {
                position: fixed !important;
                bottom: 0 !important;
                left: 0 !important;
                right: 0 !important;
                width: 100% !important;
                display: block !important;
                visibility: visible !important;
                opacity: 1 !important;
                background: #ffffff !important;
                z-index: 9999 !important;
                margin: 0 !important;
                padding: 0 !important;
                box-sizing: border-box !important;
              }
              #printable-diocese-report .diocese-preview-sheet {
                width: ${reportOrientation === 'landscape' ? '297mm' : '210mm'} !important;
                height: ${reportOrientation === 'landscape' ? '209.5mm' : '296.5mm'} !important;
                padding: 10mm 12mm !important;
                box-sizing: border-box !important;
                display: flex !important;
                flex-direction: column !important;
                justify-content: space-between !important;
                overflow: hidden !important;
                background: #ffffff !important;
                break-after: page !important;
                page-break-after: always !important;
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }
              #printable-diocese-report .diocese-preview-sheet:last-child {
                break-after: auto !important;
                page-break-after: auto !important;
              }
              #printable-diocese-report.diocese-preview-mode {
                width: ${reportOrientation === 'landscape' ? '297mm' : '210mm'} !important;
                margin: 0 !important;
                padding: 0 !important;
              }
            }
          `}</style>

          {previewPrintPages ? (
            <div className="w-full">
              {previewPrintPages.map((chunks, pIdx) => (
                <article key={`dio-pv-print-${pIdx}`} className="diocese-preview-sheet text-slate-900">
                  <StandardReportHeader
                    inst={institution}
                    title={getReportTitle()}
                    filterText={getReportFilterSummary()}
                    hideEmission={!includeEmissionDate}
                  />
                  <div className="flex-1 min-h-0 overflow-hidden">
                    {chunks.length > 0 ? (
                      chunks.map((chunk) => (
                        <DioceseSectionTable key={`prn-${pIdx}-${chunk.key}`} chunk={chunk} />
                      ))
                    ) : (
                      <p className="py-12 text-center text-[8pt] text-slate-400 italic">
                        Nenhum registro encontrado para os filtros aplicados.
                      </p>
                    )}
                  </div>
                  <StandardReportFooter
                    inst={institution}
                    pageNumber={pIdx + 1}
                    totalPages={previewPrintPages.length}
                  />
                </article>
              ))}
            </div>
          ) : (() => {
            const isFull = reportDetailMode === 'completo';
            const isSimplified = reportDetailMode === 'simplificado';
            const isCompact = reportDetailMode === 'resumido';
            const splitByGroup =
              reportPrintMode === 'group_per_page' &&
              (reportType === 'parishes_by_forania' ||
                (reportType === 'clergy_directory' && reportClergyGroupBy !== 'none'));

            const renderHeader = () => (
              <StandardReportHeader
                inst={institution}
                title={getReportTitle()}
                filterText={getReportFilterSummary()}
                hideEmission={!includeEmissionDate}
              />
            );
            const renderGroupPage = (key: string, content: React.ReactNode) => (
              <article key={key} className="diocese-group-page w-full bg-white text-slate-900">
                <table className="diocese-print-shell w-full border-collapse">
                  <thead className="print:table-header-group">
                    <tr className="diocese-shell-row">
                      <td>{renderHeader()}</td>
                    </tr>
                  </thead>
                  <tfoot className="print:table-footer-group printable-footer-group">
                    <tr className="diocese-shell-row">
                      <td className="printable-footer-spacer p-0 border-none" aria-hidden="true">
                        <div className="h-[18mm]" aria-hidden="true" />
                      </td>
                    </tr>
                  </tfoot>
                  <tbody>
                    <tr className="diocese-shell-row">
                      <td className="align-top">{content}</td>
                    </tr>
                  </tbody>
                </table>
              </article>
            );

            // Model 1: parishes_by_forania
            if (reportType === 'parishes_by_forania') {
              const effectivePrintSort: 'name' | 'cnpj' = isFull ? reportParishesByForaniaSort : 'name';
              const targetForaries = reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);
              const groupNodes: { key: string; node: React.ReactNode }[] = [];

              const renderPrintParishTable = (list: Parish[], emptyLabel: string) => (
                <table className="w-full text-left text-[7.5pt] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-300 text-slate-900 font-bold uppercase text-[7pt]">
                      {isFull && (
                        <>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 w-[35%]">Paróquia / Endereço / Contato</th>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 whitespace-nowrap w-[17%]">CNPJ</th>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 w-[28%]">Padre(s) e Função</th>
                          <th className="py-1.5 px-2.5 w-[20%]">Diácono(s)</th>
                        </>
                      )}
                      {isSimplified && (
                        <>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 w-[44%]">Paróquia / Endereço</th>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 w-[28%]">Responsável</th>
                          <th className="py-1.5 px-2.5 w-[28%]">Contato</th>
                        </>
                      )}
                      {isCompact && (
                        <>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 w-[62%]">Paróquia / Endereço</th>
                          <th className="py-1.5 px-2.5 w-[38%]">Contato</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {list.length > 0 ? (
                      list.map((parish, pIdx) => {
                        const clergyData = getParishClergy(parish, clergy);
                        const responsibleName = getParishResponsibleName(parish, clergy);
                        const addressText = formatParishAddress(parish);
                        const phone = (parish.phone || parish.phone_mobile || '').trim();
                        const email = (parish.email || '').trim();
                        return (
                          <tr key={`dio-prn-par-${parish.id || pIdx}-${pIdx}`} className="border-b border-slate-200">
                            {isFull && (
                              <>
                                <td className="px-2.5 py-1.5 align-top border-r border-slate-200">
                                  <p className="font-bold text-slate-900 uppercase text-[7.8pt] leading-tight">{parish.name}</p>
                                  {addressText && (
                                    <p className="text-[7pt] text-slate-600 mt-0.5">{addressText}</p>
                                  )}
                                  {(phone || email) && (
                                    <p className="text-[6.8pt] text-slate-500 mt-0.5 break-all">
                                      {[phone ? `Tel: ${phone}` : '', email].filter(Boolean).join(' · ')}
                                    </p>
                                  )}
                                </td>
                                <td className="px-2.5 py-1.5 align-top border-r border-slate-200 whitespace-nowrap font-mono font-bold text-slate-800 text-[7.5pt]">
                                  {formatCNPJ(parish.cnpj)}
                                </td>
                                <td className="px-2.5 py-1.5 align-top border-r border-slate-200">
                                  {clergyData.priests.length > 0 ? (
                                    <div className="space-y-0.5">
                                      {clergyData.priests.map((p, idx) => (
                                        <div key={`dio-prn-pr-${p.name}-${idx}`} className="leading-tight">
                                          <span className="font-bold text-slate-800 text-[7.5pt]">{p.name}</span>
                                          <span className="text-[6.8pt] font-medium uppercase text-slate-500 ml-1">({p.role})</span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 italic text-[7pt]">A designar</span>
                                  )}
                                </td>
                                <td className="px-2.5 py-1.5 align-top">
                                  {clergyData.deacons.length > 0 ? (
                                    <div className="space-y-0.5">
                                      {clergyData.deacons.map((d, idx) => (
                                        <p key={`dio-prn-dc-${d}-${idx}`} className="font-semibold text-slate-700 text-[7.5pt] leading-tight">{d}</p>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 text-[7pt]">—</span>
                                  )}
                                </td>
                              </>
                            )}

                            {isSimplified && (
                              <>
                                <td className="px-2.5 py-1.5 align-top border-r border-slate-200">
                                  <p className="font-bold text-slate-900 uppercase text-[7.6pt] leading-tight">{parish.name}</p>
                                  {addressText && (
                                    <p className="text-[7pt] text-slate-600 mt-0.5">{addressText}</p>
                                  )}
                                </td>
                                <td className="px-2.5 py-1.5 align-top border-r border-slate-200 text-slate-800 text-[7.5pt] leading-snug">
                                  {responsibleName || <span className="text-slate-400 italic">A designar</span>}
                                </td>
                                <td className="px-2.5 py-1.5 align-top text-slate-700 text-[7.2pt] leading-snug">
                                  {phone || email ? (
                                    <div className="space-y-0.5">
                                      {phone && <p className="whitespace-nowrap">{phone}</p>}
                                      {email && <p className="text-slate-600 break-all">{email}</p>}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                              </>
                            )}

                            {isCompact && (
                              <>
                                <td className="px-2.5 py-1.5 align-top border-r border-slate-200">
                                  <p className="font-bold text-slate-900 uppercase text-[7.5pt] leading-tight">{parish.name}</p>
                                  {addressText && (
                                    <p className="text-[6.9pt] text-slate-600 mt-0.5">{addressText}</p>
                                  )}
                                </td>
                                <td className="px-2.5 py-1.5 align-top text-slate-700 text-[7.2pt] leading-snug">
                                  {phone || email ? (
                                    <div className="space-y-0.5">
                                      {phone && <p className="whitespace-nowrap">{phone}</p>}
                                      {email && <p className="text-slate-600 break-all">{email}</p>}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={isFull ? 4 : isSimplified ? 3 : 2} className="py-2.5 text-center text-slate-400 italic text-[7.5pt]">
                          {emptyLabel}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              );

              targetForaries.forEach((forania, fIdx) => {
                const baseList = parishes.filter(p => p.forania_id === forania.id);
                const filteredForaniaParishes = sortReportParishes(
                  reportSearch.trim()
                    ? baseList.filter(p => {
                        const q = reportSearch.toLowerCase().trim();
                        const cData = getParishClergy(p, clergy);
                        return (
                          p.name.toLowerCase().includes(q) ||
                          (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                          cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
                          cData.deacons.some(d => d.toLowerCase().includes(q))
                        );
                      })
                    : baseList,
                  effectivePrintSort
                );

                if (filteredForaniaParishes.length === 0 && reportSearch.trim()) return;

                groupNodes.push({
                  key: `dio-prn-for-${forania.id || fIdx}-${fIdx}`,
                  node: (
                    <section className={splitByGroup ? '' : 'mb-5'}>
                      <div className="diocese-group-heading bg-slate-100 px-3 py-1.5 flex items-center justify-between border border-slate-300 border-b-0 text-slate-900">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-[8.5pt] uppercase tracking-wider">
                            {forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}
                            {forania.name}
                          </span>
                          {forania.priest_name && isFull && (
                            <span className="text-[7.5pt] font-medium text-slate-600 border-l border-slate-300 pl-2">
                              Padre Forâneo: <strong className="text-slate-900 font-bold">{formatPriestName(forania.priest_name)}</strong>
                            </span>
                          )}
                        </div>
                        <span className="text-[7.5pt] font-bold uppercase tracking-wider text-slate-700 whitespace-nowrap">
                          {filteredForaniaParishes.length} {filteredForaniaParishes.length === 1 ? 'Paróquia' : 'Paróquias'}
                        </span>
                      </div>
                      {renderPrintParishTable(filteredForaniaParishes, 'Nenhuma paróquia vinculada.')}
                    </section>
                  )
                });
              });

              if (reportForaniaFilter === 'all') {
                const unassigned = sortReportParishes(
                  parishes.filter(p => {
                    if (p.forania_id && foraries.some(f => f.id === p.forania_id)) return false;
                    const q = reportSearch.toLowerCase().trim();
                    if (!q) return true;
                    const cData = getParishClergy(p, clergy);
                    return (
                      p.name.toLowerCase().includes(q) ||
                      (p.cnpj && p.cnpj.toLowerCase().includes(q)) ||
                      cData.priests.some(pr => pr.name.toLowerCase().includes(q)) ||
                      cData.deacons.some(d => d.toLowerCase().includes(q))
                    );
                  }),
                  effectivePrintSort
                );
                if (unassigned.length > 0) {
                  groupNodes.push({
                    key: 'dio-prn-unassigned',
                    node: (
                      <section className={splitByGroup ? '' : 'mb-5'}>
                        <div className="diocese-group-heading bg-slate-100 px-3 py-1.5 flex items-center justify-between border border-slate-300 border-b-0 text-slate-900">
                          <span className="font-bold text-[8.5pt] uppercase tracking-wider">Sem Forania Definida</span>
                          <span className="text-[7.5pt] font-bold uppercase tracking-wider text-slate-700 whitespace-nowrap">
                            {unassigned.length} {unassigned.length === 1 ? 'Paróquia' : 'Paróquias'}
                          </span>
                        </div>
                        {renderPrintParishTable(unassigned, 'Nenhuma paróquia encontrada.')}
                      </section>
                    )
                  });
                }
              }

              if (splitByGroup && groupNodes.length > 0) {
                return (
                  <div className="w-full">
                    {groupNodes.map(item => renderGroupPage(item.key, item.node))}
                  </div>
                );
              }

              return renderGroupPage(
                'dio-prn-for-continuous',
                groupNodes.length > 0 ? (
                  <div>{groupNodes.map(item => <React.Fragment key={item.key}>{item.node}</React.Fragment>)}</div>
                ) : (
                  <p className="py-8 text-center text-[8pt] text-slate-400 italic">Nenhum registro encontrado para os filtros aplicados.</p>
                )
              );
            }

            // Model 2: forania_summary
            if (reportType === 'forania_summary') {
              const summaryRows = (reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter))
                .filter(f => {
                  const q = reportSearch.toLowerCase().trim();
                  if (!q) return true;
                  return f.name.toLowerCase().includes(q) || (f.priest_name && f.priest_name.toLowerCase().includes(q));
                })
                .map(forania => {
                  const foraniaParishes = parishes.filter(p => p.forania_id === forania.id);
                  let pCount = 0;
                  let dCount = 0;
                  foraniaParishes.forEach(p => {
                    const cData = getParishClergy(p, clergy);
                    pCount += cData.priests.length;
                    dCount += cData.deacons.length;
                  });
                  return { forania, parishesCount: foraniaParishes.length, pCount, dCount };
                });
              const totalParishes = summaryRows.reduce((acc, r) => acc + r.parishesCount, 0);
              const totalPriests = summaryRows.reduce((acc, r) => acc + r.pCount, 0);
              const totalDeacons = summaryRows.reduce((acc, r) => acc + r.dCount, 0);

              return renderGroupPage(
                'dio-prn-for-summary',
                <table className="w-full text-left text-[8pt] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[7.2pt]">
                      {(isFull || isCompact) && <th className="py-1.5 px-2.5 border-r border-slate-300 w-14 text-center">Cód.</th>}
                      <th className="py-1.5 px-2.5 border-r border-slate-300">Forania</th>
                      {!isCompact && <th className="py-1.5 px-2.5 border-r border-slate-300">Vigário Forâneo</th>}
                      <th className="py-1.5 px-2.5 text-right w-20 border-r border-slate-300">Paróquias</th>
                      {isFull && (
                        <>
                          <th className="py-1.5 px-2.5 text-right w-16 border-r border-slate-300">Padres</th>
                          <th className="py-1.5 px-2.5 text-right w-18 border-r border-slate-300">Diáconos</th>
                          <th className="py-1.5 px-2.5 text-right w-20">Total Clero</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {summaryRows.map(({ forania, parishesCount, pCount, dCount }, fIdx) => (
                      <tr key={`dio-prn-sum-for-${forania.id || fIdx}-${fIdx}`} className="border-b border-slate-200">
                        {(isFull || isCompact) && (
                          <td className="py-1.5 px-2.5 text-center font-mono text-slate-600 border-r border-slate-200">
                            {forania.code || '—'}
                          </td>
                        )}
                        <td className="py-1.5 px-2.5 font-bold text-slate-900 uppercase border-r border-slate-200">
                          {forania.name}
                        </td>
                        {!isCompact && (
                          <td className="py-1.5 px-2.5 text-slate-800 border-r border-slate-200">
                            {forania.priest_name ? formatPriestName(forania.priest_name) : <span className="text-slate-400 italic">A designar</span>}
                          </td>
                        )}
                        <td className="py-1.5 px-2.5 text-right font-bold text-slate-800 border-r border-slate-200">{parishesCount}</td>
                        {isFull && (
                          <>
                            <td className="py-1.5 px-2.5 text-right text-slate-700 border-r border-slate-200">{pCount}</td>
                            <td className="py-1.5 px-2.5 text-right text-slate-700 border-r border-slate-200">{dCount}</td>
                            <td className="py-1.5 px-2.5 text-right font-bold text-slate-900">{pCount + dCount}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-300 font-bold text-slate-900 text-[7.5pt]">
                      <td colSpan={isCompact ? 2 : isFull ? 3 : 2} className="py-1.5 px-2.5 uppercase border-r border-slate-200">
                        Total ({summaryRows.length} {summaryRows.length === 1 ? 'forania' : 'foranias'})
                      </td>
                      <td className="py-1.5 px-2.5 text-right border-r border-slate-200">{totalParishes}</td>
                      {isFull && (
                        <>
                          <td className="py-1.5 px-2.5 text-right border-r border-slate-200">{totalPriests}</td>
                          <td className="py-1.5 px-2.5 text-right border-r border-slate-200">{totalDeacons}</td>
                          <td className="py-1.5 px-2.5 text-right">{totalPriests + totalDeacons}</td>
                        </>
                      )}
                    </tr>
                  </tfoot>
                </table>
              );
            }

            // Model 3: clergy_directory
            if (reportType === 'clergy_directory') {
              const filteredClergy = clergy.filter(c => {
                if (reportForaniaFilter !== 'all') {
                  const parish = parishes.find(p => p.id === c.parish_id);
                  if ((parish?.forania_id || c.forania_id) !== reportForaniaFilter) return false;
                }
                if (reportClergyRoleFilter !== 'all' && (c.role || '').toLowerCase() !== reportClergyRoleFilter.toLowerCase()) {
                  return false;
                }
                const q = reportSearch.toLowerCase().trim();
                if (!q) return true;
                const parish = parishes.find(p => p.id === c.parish_id);
                return (
                  c.name.toLowerCase().includes(q) ||
                  (c.role && c.role.toLowerCase().includes(q)) ||
                  (c.email && c.email.toLowerCase().includes(q)) ||
                  (c.phone && c.phone.toLowerCase().includes(q)) ||
                  (parish?.name?.toLowerCase().includes(q) || false)
                );
              });

              if (reportClergyGroupBy === 'forania') {
                const foraniasToDisplay = reportForaniaFilter === 'all' ? foraries : foraries.filter(f => f.id === reportForaniaFilter);
                const groupNodes: { key: string; node: React.ReactNode }[] = [];

                foraniasToDisplay.forEach((forania, fIdx) => {
                  const list = filteredClergy
                    .filter(c => {
                      const parish = parishes.find(p => p.id === c.parish_id);
                      return (parish?.forania_id || c.forania_id) === forania.id;
                    })
                    .sort((a, b) => {
                      const rankA = getClergyRoleRank(a.role);
                      const rankB = getClergyRoleRank(b.role);
                      if (rankA !== rankB) return rankA - rankB;
                      return a.name.localeCompare(b.name);
                    });
                  if (list.length === 0 && (reportSearch.trim() || reportClergyRoleFilter !== 'all')) return;
                  groupNodes.push({
                    key: `dio-prn-c-for-${forania.id || fIdx}-${fIdx}`,
                    node: (
                      <section className={splitByGroup ? '' : 'mb-5'}>
                        <div className="diocese-group-heading bg-slate-100 px-3 py-1.5 flex items-center justify-between border border-slate-300 border-b-0 text-slate-900">
                          <span className="font-bold text-[8.5pt] uppercase tracking-wider">
                            {forania.code ? `FORANIA ${forania.code} — ` : 'FORANIA '}{forania.name}
                            {forania.priest_name && !isCompact ? ` • Vigário Forâneo: ${formatPriestName(forania.priest_name)}` : ''}
                          </span>
                          <span className="text-[7.5pt] font-bold uppercase whitespace-nowrap">{list.length}</span>
                        </div>
                        <table className="w-full text-left text-[7.5pt] border-collapse border border-slate-300">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-300 text-slate-900 font-bold uppercase text-[7pt]">
                              <th className="py-1.5 px-2.5 border-r border-slate-300">Nome</th>
                              <th className="py-1.5 px-2.5 border-r border-slate-300 w-[20%]">Função</th>
                              {!isCompact && <th className="py-1.5 px-2.5 border-r border-slate-300 w-[28%]">Paróquia</th>}
                              {isFull && <th className="py-1.5 px-2.5 w-[22%]">Contato</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((c, cIdx) => {
                              const parish = parishes.find(p => p.id === c.parish_id);
                              return (
                                <tr key={`dio-prn-cf-${c.id || cIdx}-${cIdx}`} className="border-b border-slate-200">
                                  <td className="py-1.5 px-2.5 font-bold text-slate-900 border-r border-slate-200">{c.name}</td>
                                  <td className="py-1.5 px-2.5 font-semibold uppercase text-[7pt] border-r border-slate-200">{c.role || 'Clérigo'}</td>
                                  {!isCompact && <td className="py-1.5 px-2.5 border-r border-slate-200">{parish ? parish.name : 'Cúria / Geral'}</td>}
                                  {isFull && <td className="py-1.5 px-2.5 text-[7pt] break-all">{[c.phone, c.email].filter(Boolean).join(' • ') || '—'}</td>}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </section>
                    )
                  });
                });

                if (splitByGroup && groupNodes.length > 0) {
                  return <div className="w-full">{groupNodes.map(item => renderGroupPage(item.key, item.node))}</div>;
                }
                return renderGroupPage(
                  'dio-prn-c-for-continuous',
                  <div>{groupNodes.map(item => <React.Fragment key={item.key}>{item.node}</React.Fragment>)}</div>
                );
              }

              if (reportClergyGroupBy === 'role') {
                const rolesList = Array.from(new Set(filteredClergy.map(c => c.role || 'Outros'))).sort((a, b) => {
                  const rankA = getClergyRoleRank(a);
                  const rankB = getClergyRoleRank(b);
                  if (rankA !== rankB) return rankA - rankB;
                  return a.localeCompare(b);
                });
                const groupNodes: { key: string; node: React.ReactNode }[] = [];

                rolesList.forEach((roleName, rIdx) => {
                  const list = filteredClergy
                    .filter(c => (c.role || 'Outros') === roleName)
                    .sort((a, b) => a.name.localeCompare(b.name));
                  groupNodes.push({
                    key: `dio-prn-c-r-${roleName}-${rIdx}`,
                    node: (
                      <section className={splitByGroup ? '' : 'mb-5'}>
                        <div className="diocese-group-heading bg-slate-100 px-3 py-1.5 flex items-center justify-between border border-slate-300 border-b-0 text-slate-900">
                          <span className="font-bold text-[8.5pt] uppercase tracking-wider">{roleName}</span>
                          <span className="text-[7.5pt] font-bold uppercase whitespace-nowrap">{list.length}</span>
                        </div>
                        <table className="w-full text-left text-[7.5pt] border-collapse border border-slate-300">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-300 text-slate-900 font-bold uppercase text-[7pt]">
                              <th className="py-1.5 px-2.5 border-r border-slate-300">Nome</th>
                              {!isCompact && <th className="py-1.5 px-2.5 border-r border-slate-300 w-[30%]">Paróquia</th>}
                              <th className="py-1.5 px-2.5 border-r border-slate-300 w-[20%]">Forania</th>
                              {isFull && <th className="py-1.5 px-2.5 w-[22%]">Contato</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((c, cIdx) => {
                              const parish = parishes.find(p => p.id === c.parish_id);
                              const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                              return (
                                <tr key={`dio-prn-cr-${c.id || cIdx}-${cIdx}`} className="border-b border-slate-200">
                                  <td className="py-1.5 px-2.5 font-bold text-slate-900 border-r border-slate-200">{c.name}</td>
                                  {!isCompact && <td className="py-1.5 px-2.5 border-r border-slate-200">{parish ? parish.name : 'Cúria / Geral'}</td>}
                                  <td className="py-1.5 px-2.5 border-r border-slate-200">{forania ? forania.name : '—'}</td>
                                  {isFull && <td className="py-1.5 px-2.5 text-[7pt] break-all">{[c.phone, c.email].filter(Boolean).join(' • ') || '—'}</td>}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </section>
                    )
                  });
                });

                if (splitByGroup && groupNodes.length > 0) {
                  return <div className="w-full">{groupNodes.map(item => renderGroupPage(item.key, item.node))}</div>;
                }
                return renderGroupPage(
                  'dio-prn-c-role-continuous',
                  <div>{groupNodes.map(item => <React.Fragment key={item.key}>{item.node}</React.Fragment>)}</div>
                );
              }

              return renderGroupPage(
                'dio-prn-c-flat',
                <table className="w-full text-left text-[7.5pt] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[7pt]">
                      <th className="py-1.5 px-2.5 border-r border-slate-300">Nome</th>
                      <th className="py-1.5 px-2.5 border-r border-slate-300 w-[18%]">Função</th>
                      {!isCompact && <th className="py-1.5 px-2.5 border-r border-slate-300 w-[28%]">Paróquia</th>}
                      {isFull && <th className="py-1.5 px-2.5 border-r border-slate-300 w-[15%]">Forania</th>}
                      {isFull && <th className="py-1.5 px-2.5 w-[20%]">Contato</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredClergy
                      .slice()
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((c, cIdx) => {
                        const parish = parishes.find(p => p.id === c.parish_id);
                        const forania = foraries.find(f => f.id === (parish?.forania_id || c.forania_id));
                        return (
                          <tr key={`dio-prn-c-${c.id || cIdx}-${cIdx}`} className="border-b border-slate-200">
                            <td className="py-1.5 px-2.5 font-bold text-slate-900 border-r border-slate-200">{c.name}</td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-700 uppercase text-[7pt] border-r border-slate-200">{c.role || 'Clérigo'}</td>
                            {!isCompact && (
                              <td className="py-1.5 px-2.5 text-slate-800 border-r border-slate-200">{parish ? parish.name : 'Cúria / Geral'}</td>
                            )}
                            {isFull && <td className="py-1.5 px-2.5 text-slate-700 border-r border-slate-200">{forania ? forania.name : '—'}</td>}
                            {isFull && <td className="py-1.5 px-2.5 text-slate-600 text-[7pt] break-all">{[c.phone, c.email].filter(Boolean).join(' • ') || '—'}</td>}
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              );
            }

            // Model 4: parishes_cnpj_list
            return renderGroupPage(
              'dio-prn-cnpj',
              <table className="w-full text-left text-[7.5pt] border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold uppercase text-[7pt]">
                    <th className="py-1.5 px-2.5 border-r border-slate-300">Paróquia</th>
                    <th className="py-1.5 px-2.5 border-r border-slate-300 whitespace-nowrap w-[19%]">CNPJ</th>
                    {!isCompact && <th className="py-1.5 px-2.5 border-r border-slate-300 w-[18%]">Forania</th>}
                    {isSimplified && <th className="py-1.5 px-2.5 w-[20%]">Cidade</th>}
                    {isFull && <th className="py-1.5 px-2.5 border-r border-slate-300 w-[22%]">Bairro / Cidade</th>}
                    {isFull && <th className="py-1.5 px-2.5 w-[18%]">Contato</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortReportParishes(
                    parishes.filter(p => {
                      if (reportForaniaFilter !== 'all' && p.forania_id !== reportForaniaFilter) return false;
                      const q = reportSearch.toLowerCase().trim();
                      if (!q) return true;
                      return p.name.toLowerCase().includes(q) || (p.cnpj && p.cnpj.toLowerCase().includes(q));
                    }),
                    reportParishesCnpjSort
                  ).map((p, pIdx) => {
                    const f = foraries.find(forania => forania.id === p.forania_id);
                    return (
                      <tr key={`dio-prn-cnpj-p-${p.id || pIdx}-${pIdx}`} className="border-b border-slate-200">
                        <td className="py-1.5 px-2.5 font-bold text-slate-900 border-r border-slate-200">{p.name}</td>
                        <td className="py-1.5 px-2.5 font-mono font-bold text-slate-800 whitespace-nowrap border-r border-slate-200">{formatCNPJ(p.cnpj)}</td>
                        {!isCompact && <td className="py-1.5 px-2.5 text-slate-700 border-r border-slate-200">{f ? f.name : 'Sem Forania'}</td>}
                        {isSimplified && <td className="py-1.5 px-2.5 text-slate-600">{p.address_city || '—'}</td>}
                        {isFull && (
                          <td className="py-1.5 px-2.5 text-slate-600 border-r border-slate-200">
                            {[p.address_neighborhood, p.address_city].filter(Boolean).join(' · ') || '—'}
                          </td>
                        )}
                        {isFull && (
                          <td className="py-1.5 px-2.5 text-slate-600 text-[7pt] break-all">
                            {[p.phone, p.email].filter(Boolean).join(' · ') || '—'}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            );
          })()}

          {!previewPrintPages && (
            <div className="printable-fixed-footer">
              <StandardReportFooter inst={institution} hidePagination />
            </div>
          )}
        </div>
      )}

      {currentView === 'reports' && (
        <DiocesePrintPreviewModal
          isOpen={isPrintPreviewOpen}
          onClose={() => setIsPrintPreviewOpen(false)}
          institution={institution}
          reportType={reportType}
          reportDetailMode={reportDetailMode}
          reportTitle={getReportTitle()}
          filterSummary={getReportFilterSummary()}
          sections={buildDioceseReportSections({
            reportType,
            reportDetailMode,
            reportForaniaFilter,
            reportSearch,
            reportParishesByForaniaSort,
            reportParishesCnpjSort,
            reportClergyRoleFilter,
            reportClergyGroupBy,
            parishes,
            foraries,
            clergy
          })}
          supportsGrouping={
            reportType === 'parishes_by_forania' ||
            (reportType === 'clergy_directory' && reportClergyGroupBy !== 'none')
          }
          orientation={reportOrientation}
          setOrientation={setReportOrientation}
          printMode={reportPrintMode}
          setPrintMode={setReportPrintMode}
          includeEmissionDate={includeEmissionDate}
          setIncludeEmissionDate={setIncludeEmissionDate}
          onConfirmPrint={handleConfirmPrintFromPreview}
          onExportPDF={handleExportPDF}
        />
      )}

      {/* Deletion Confirmation Modal */}
      <AnimatePresence>
        {isDeleting && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs print:hidden">
            <motion.div
              initial={{ scale: 0.98, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0, y: 8 }}
              transition={{ duration: 0.16 }}
              className="bg-white w-full max-w-md rounded-lg shadow-xl border border-slate-200 overflow-hidden"
            >
              <div className="px-6 py-5 space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-rose-50 text-rose-600 rounded-md flex items-center justify-center border border-rose-100 shrink-0">
                    <Trash2 size={17} />
                  </div>
                  <h3 className="text-[15px] font-semibold text-slate-900">Confirmar exclusão</h3>
                </div>
                <p className="text-[13px] text-slate-600 leading-relaxed pt-1">
                  Tem certeza que deseja excluir permanentemente <strong className="text-slate-900">{itemToDelete?.name}</strong>? Esta ação não pode ser desfeita.
                </p>
              </div>

              <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => { setIsDeleting(false); setItemToDelete(null); }}
                  className={cn(SYS_BTN.cancel, 'h-9 px-4 text-[12px] font-semibold')}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleDeleteConfirm}
                  disabled={loading}
                  className={cn(SYS_BTN.deleteConfirm, 'h-9 px-4 text-[12px] font-semibold')}
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : 'Excluir'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {notification && (
        <div
          className={cn(
            'fixed bottom-6 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-lg shadow-lg border flex items-center gap-2.5 text-[12.5px] font-semibold z-[10000] print:hidden',
            notification.type === 'success'
              ? 'bg-slate-900 text-white border-slate-800'
              : 'bg-rose-600 text-white border-rose-700'
          )}
        >
          {notification.type === 'success' ? (
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle size={16} className="shrink-0" />
          )}
          <span>{notification.message}</span>
        </div>
      )}
    </div>
  );
}
