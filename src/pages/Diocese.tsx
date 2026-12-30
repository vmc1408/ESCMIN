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
import { StandardReportHeader, StandardReportFooter } from '../components/print/StandardPrintLayout';
import {
  drawStandardReportHeader,
  drawStandardReportFooter,
  preloadReportLogoDataUrl
} from '../lib/pdfReportHelper';

type TabType = 'dashboard' | 'foranias' | 'parishes' | 'clergy';

const DetailField = ({ label, value, icon, fullWidth = false }: { label: string, value: any, icon: React.ReactNode, fullWidth?: boolean }) => (
  <div className={cn("space-y-1.5 min-w-0", fullWidth ? "md:col-span-2" : "")}>
    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1 border-l-2 border-blue-500/20">{label}</label>
    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200/80 min-w-0">
      <div className="text-blue-500 shrink-0">
        {icon}
      </div>
      <span className="text-sm font-semibold text-slate-700 break-all select-all">{value || 'Não informado'}</span>
    </div>
  </div>
);

const SummaryCard = ({ label, value, icon, color }: { label: string, value: number, icon: React.ReactNode, color: string }) => (
  <div className="bg-white p-5 rounded-lg border border-slate-200/80 shadow-sm flex items-center gap-4 group transition-all duration-200">
    <div className={cn("w-12 h-12 rounded-lg flex items-center justify-center text-white shadow-sm", color)}>
      {icon}
    </div>
    <div>
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">{label}</p>
      <p className="text-2xl font-bold text-slate-800 tracking-tight">{value}</p>
    </div>
  </div>
);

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
  const [sortBy, setSortBy] = useState<'name' | 'date'>('name');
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

  const handleView = (item: any) => {
    setSelectedItem(item);
    setIsViewing(true);
  };

  const getNextCode = (items: any[]) => {
    if (!items || items.length === 0) return '01';
    const codes = items.map(i => parseInt(i.code)).filter(c => !isNaN(c));
    if (codes.length === 0) return '01';
    const max = Math.max(...codes);
    return (max + 1).toString().padStart(2, '0');
  };

  const handleAddNew = () => {
    setSelectedItem(null);
    if (activeTab === 'foranias') {
      setForariaForm({
        code: getNextCode(foraries),
        name: '',
        priest_id: '',
        priest_name: ''
      });
    } else if (activeTab === 'parishes' || activeTab === 'dashboard') {
      setParishForm({
        code: getNextCode(parishes),
        name: '',
        forania_id: '',
        priest_id: '',
        priest_name: '',
        address_street: '',
        address_number: '',
        address_neighborhood: '',
        address_city: 'Guarulhos',
        address_state: 'SP',
        address_zip: '',
        email: '',
        phone: '',
        cnpj: '',
        foundation_date: ''
      });
    } else {
      setClergyForm({
        code: getNextCode(clergy),
        name: '',
        address: '',
        address_number: '',
        address_neighborhood: '',
        address_city: 'Guarulhos',
        address_state: 'SP',
        phone_mobile: '',
        phone_whatsapp: '',
        email: '',
        parish_id: '',
        forania_id: '',
        role: 'pároco'
      });
    }
    setIsEditing(true);
  };

  const handleEdit = (item: any) => {
    setSelectedItem(item);
    if (activeTab === 'foranias') {
      const foraniaData = { ...item };
      if (!foraniaData.priest_id && foraniaData.priest_name) {
        const priest = clergy.find(c => c.name === foraniaData.priest_name);
        if (priest) foraniaData.priest_id = priest.id;
      }
      setForariaForm(foraniaData);
    } else if (activeTab === 'parishes' || activeTab === 'dashboard') {
      setParishForm({
        address_city: 'Guarulhos',
        address_state: 'SP',
        cnpj: '',
        ...item,
        foundation_date: item.foundation_date
      });
    } else {
      setClergyForm({
        address_city: 'Guarulhos',
        address_state: 'SP',
        forania_id: '',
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
      const collection = activeTab === 'foranias' ? 'foraries' : (activeTab === 'parishes' || activeTab === 'dashboard') ? 'parishes' : 'clergy_leity';
      let data = { ...(activeTab === 'foranias' ? forariaForm : (activeTab === 'parishes' || activeTab === 'dashboard') ? parishForm : clergyForm) };
      
      // Prepare data for DB
      const dataForDB = { ...data };
      
      if (activeTab === 'parishes' || activeTab === 'dashboard') {
        const foundationDate = (dataForDB as any).foundation_date;
        if (foundationDate && !isValidDateString(foundationDate, { minYear: 1500, maxYear: 2100 })) {
          setNotification({ type: 'error', message: 'Data de fundação inválida. Informe uma data real com ano entre 1500 e 2100.' });
          setLoading(false);
          return;
        }
        const parsed = foundationDate ? parseDateToDB(foundationDate, { minYear: 1500, maxYear: 2100 }) : null;
        
        if (parsed) {
          (dataForDB as any).foundation_date = parsed;
        } else {
          // Explicitly delete if empty to avoid sending "" to a DATE column
          delete (dataForDB as any).foundation_date;
        }
      }
      
      if (activeTab === 'clergy') {
        // Automatically sync forania_id from parish if missing but parish is present
        if (!(dataForDB as any).forania_id && (dataForDB as any).parish_id) {
          const p = parishes.find(par => par.id === (dataForDB as any).parish_id);
          if (p) (dataForDB as any).forania_id = p.forania_id;
        }
      }
      
      const docId = selectedItem?.id || (dataForDB as any).code;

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

  const handleDeleteClick = (item: any) => {
    if (!canDelete) {
      setNotification({ type: 'error', message: 'Acesso restrito: seu perfil não possui permissão para excluir cadastros.' });
      return;
    }
    setItemToDelete(item);
    setIsDeleting(true);
  };

  const handleDeleteConfirm = async () => {
    if (!canDelete || !itemToDelete?.id) return;
    
    try {
      setLoading(true);
      const collection = activeTab === 'foranias' ? 'foraries' : activeTab === 'parishes' ? 'parishes' : 'clergy_leity';
      
      console.log(`[handleDeleteConfirm] Iniciando exclusão de ${itemToDelete.id} (code: ${itemToDelete.code}) na coleção ${collection}`);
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
    let baseItems: any[] = [];
    if (activeTab === 'dashboard') {
      const anyFilter = search.trim() || filterForania || filterParish || filterClergyMember || filterRole;
      if (!anyFilter) return [];

      let typesToShow = new Set(['forania', 'parish', 'clergy']);
      
      if (!search.trim()) {
        if (filterClergyMember) {
          typesToShow = new Set(['clergy']);
        } else if (filterParish) {
          if (filterParish === 'all') {
            typesToShow = new Set(['parish']);
          } else {
            typesToShow = new Set(['parish', 'clergy']);
          }
        } else if (filterForania) {
          if (filterForania === 'all') {
            typesToShow = new Set(['parish']);
          } else {
            typesToShow = new Set(['forania', 'parish', 'clergy']);
          }
        }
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

    return baseItems.filter(item => {
      const query = search.toLowerCase().trim();
      
      // Robust search: checks own fields
      const matchesSearchOwn = !query || Object.entries(item).some(([key, val]) => {
        if (['_type', 'id', 'forania_id', 'parish_id', 'priest_id', 'user_id', 'created_at', 'updated_at'].includes(key)) return false;
        return String(val || '').toLowerCase().includes(query);
      });

      // Robust search: checks linked fields (Cross-reference search)
      let matchesSearchLinked = false;
      if (query) {
        if (item._type === 'parish') {
          // Search parish by forania name or priest name
          const fName = foraries.find(f => f.id === item.forania_id)?.name.toLowerCase() || '';
          const pName = item.priest_name?.toLowerCase() || '';
          if (fName.includes(query) || pName.includes(query)) matchesSearchLinked = true;
        } else if (item._type === 'clergy') {
          // Search clergy by parish name or forania name
          const pName = parishes.find(p => p.id === item.parish_id)?.name.toLowerCase() || '';
          const fName = foraries.find(f => f.id === item.forania_id)?.name.toLowerCase() || '';
          if (pName.includes(query) || fName.includes(query)) matchesSearchLinked = true;
        } else if (item._type === 'forania') {
          // Search forania by its priest name (already covered by own fields, but good for clarity)
          const pName = item.priest_name?.toLowerCase() || '';
          if (pName.includes(query)) matchesSearchLinked = true;
        }
      }

      const matchesSearch = matchesSearchOwn || matchesSearchLinked;
      
      // Secondary Filters (Forania / Parish / Clergy / Role)
      const matchesForania = !filterForania || filterForania === 'all' || (
        item._type === 'forania' ? item.id === filterForania :
        item._type === 'parish' ? item.forania_id === filterForania :
        item._type === 'clergy' ? (
          item.forania_id === filterForania || 
          (item.parish_id && parishes.find(p => p.id === item.parish_id)?.forania_id === filterForania)
        ) : false
      );

      const matchesParish = !filterParish || filterParish === 'all' || (
        item._type === 'parish' ? item.id === filterParish :
        item._type === 'clergy' ? item.parish_id === filterParish :
        item._type === 'forania' ? parishes.some(p => p.id === filterParish && p.forania_id === item.id) : false
      );

      const matchesClergyMember = !filterClergyMember || filterClergyMember === 'all' || (
        item._type === 'clergy' ? item.id === filterClergyMember :
        item._type === 'parish' ? (
          item.priest_id === filterClergyMember ||
          clergy.some(c => c.id === filterClergyMember && c.parish_id === item.id)
        ) :
        item._type === 'forania' ? (
          clergy.some(c => c.id === filterClergyMember && (
            c.forania_id === item.id || 
            (c.parish_id && parishes.find(p => p.id === c.parish_id)?.forania_id === item.id)
          ))
        ) : false
      );

      const matchesRole = !filterRole || (
        item._type === 'clergy' ? item.role === filterRole : false
      );
      
      return matchesSearch && matchesForania && matchesParish && matchesClergyMember && (activeTab === 'clergy' || activeTab === 'dashboard' ? matchesRole : true);
    });
  })()
    .sort((a: any, b: any) => {
      let valA: any, valB: any;
      
      if (sortBy === 'name') {
        valA = String(a.name || '').toLowerCase();
        valB = String(b.name || '').toLowerCase();
      } else if (sortBy === 'date') {
        valA = a.foundation_date || a.created_at || '';
        valB = b.foundation_date || b.created_at || '';
      } else {
        valA = String(a.name || '').toLowerCase();
        valB = String(b.name || '').toLowerCase();
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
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
        <>
          <PageHeader
            title="Gestão da Diocese"
            description="Painel Central de paróquias, foranias e clero para controle de uso exclusivo e interno."
            icon={Scroll}
          />

          {/* Summary Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 print:hidden">
            <SummaryCard label="Foranias" value={foraries.length} icon={<MapIcon size={20} />} color="bg-slate-700" />
            <SummaryCard label="Paróquias" value={parishes.length} icon={<Church size={20} />} color="bg-blue-600" />
            <SummaryCard label="Clero e Diáconos" value={clergy.length} icon={<Users size={20} />} color="bg-slate-800" />
          </div>

      {/* Nav Tabs */}
      <div className="flex flex-col md:flex-row items-center gap-3 sm:gap-4 print:hidden">
        <div className="flex items-center gap-1 p-1 bg-slate-100/50 rounded-lg border border-slate-200 w-full md:w-fit">
          <button
            onClick={() => { 
              setActiveTab('dashboard'); 
              setIsEditing(false); 
              setSearch('');
              setFilterForania('');
              setFilterParish('');
              setFilterClergyMember('');
              setFilterRole('');
            }}
            title="Visualizar painel geral integrado de paróquias, foranias e clero"
            className={cn(
              "flex-1 md:flex-none px-6 py-2 rounded-md text-[9px] font-bold uppercase tracking-widest tracking-wider transition-all flex items-center justify-center gap-2",
              activeTab === 'dashboard' ? "bg-white text-blue-600 shadow-sm border border-slate-200" : "text-slate-400 hover:text-slate-600"
            )}
          >
            <Layers size={14} />
            Geral
          </button>
          <button
            onClick={() => { setActiveTab('parishes'); setIsEditing(false); setFilterParish(''); }}
            title="Visualizar e gerenciar o cadastro de paróquias"
            className={cn(
              "flex-1 md:flex-none px-6 py-2 rounded-md text-[9px] font-bold uppercase tracking-widest tracking-wider transition-all flex items-center justify-center gap-2",
              activeTab === 'parishes' ? "bg-white text-blue-600 shadow-sm border border-slate-200" : "text-slate-400 hover:text-slate-600"
            )}
          >
            <Church size={14} />
            Paróquias
          </button>
          <button
            onClick={() => { setActiveTab('foranias'); setIsEditing(false); setFilterForania(''); }}
            title="Visualizar e gerenciar as foranias da diocese"
            className={cn(
              "flex-1 md:flex-none px-6 py-2 rounded-md text-[9px] font-bold uppercase tracking-widest tracking-wider transition-all flex items-center justify-center gap-2",
              activeTab === 'foranias' ? "bg-white text-blue-600 shadow-sm border border-slate-200" : "text-slate-400 hover:text-slate-600"
            )}
          >
            <MapIcon size={14} />
            Foranias
          </button>
          <button
            onClick={() => { setActiveTab('clergy'); setIsEditing(false); setFilterClergyMember(''); }}
            title="Visualizar e gerenciar padres, diáconos e demais membros do clero"
            className={cn(
              "flex-1 md:flex-none px-6 py-2 rounded-md text-[9px] font-bold uppercase tracking-widest tracking-wider transition-all flex items-center justify-center gap-2",
              activeTab === 'clergy' ? "bg-white text-blue-600 shadow-sm border border-slate-200" : "text-slate-400 hover:text-slate-600"
            )}
          >
            <Shield size={14} />
            Clero/Diaconia
          </button>
        </div>

        <button
          onClick={handleAddNew}
          title="Adicionar um novo cadastro na aba selecionada"
          className={cn(SYS_BTN.new, "w-full md:w-auto px-5 py-2.5 text-[10px] font-bold uppercase tracking-widest gap-3")}
        >
          <Plus size={16} />
          Novo Cadastro
        </button>
      </div>

      {/* Filters Hub */}
      <div className="bg-white p-5 rounded-lg shadow-sm border border-slate-200 flex flex-col md:flex-row items-center gap-4 print:hidden">
        <div className="flex-1 flex items-center gap-3 w-full bg-slate-50 px-4 py-2 border border-slate-200 rounded-lg focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/10 transition-all">
          <Search className="text-slate-400" size={16} />
          <input 
            type="text"
            placeholder="Qualquer informação (Nome, Padre, CNPJ, Cidade...)"
            title="Buscar por nome, padre responsável, CNPJ, cidade ou telefone"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="flex-1 bg-transparent border-none focus:ring-0 text-sm font-semibold text-slate-700 placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto shrink-0">
          {/* Forania Filter - Hidden only if we are in Foranias tab and user considers search box as "auto-busca" */}
          {activeTab !== 'foranias' && (
            <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <MapIcon size={14} className="text-indigo-400" />
              <select
                value={filterForania}
                onChange={(e) => {
                  setFilterForania(e.target.value);
                  setFilterParish('');
                  setFilterClergyMember('');
                }}
                title="Filtrar registros por forania"
                className="bg-transparent border-none text-[9px] font-bold uppercase tracking-widest text-slate-500 focus:ring-0 cursor-pointer p-0"
              >
                <option value="">Selecionar Forania...</option>
                <option value="all">Todas as Foranias</option>
                {foraries.map((f, fIdx) => (
                  <option key={`dio-for-opt-f-${f.id || fIdx}-${fIdx}`} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Parish Filter - Hidden if in Parishes tab */}
          {activeTab !== 'parishes' && (
            <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <Church size={14} className="text-blue-400" />
              <select
                value={filterParish}
                onChange={(e) => {
                  setFilterParish(e.target.value);
                  if (e.target.value !== 'all' && e.target.value !== '') {
                    const p = parishes.find(par => par.id === e.target.value);
                    if (p && !filterForania) setFilterForania(p.forania_id);
                  }
                  setFilterClergyMember('');
                }}
                title="Filtrar registros por paróquia"
                className="bg-transparent border-none text-[9px] font-bold uppercase tracking-widest text-slate-500 focus:ring-0 cursor-pointer p-0 max-w-[120px]"
              >
                <option value="">Selecionar Paróquia...</option>
                <option value="all">Todas as Paróquias</option>
                {parishes
                  .filter(p => !filterForania || filterForania === 'all' || p.forania_id === filterForania)
                  .map((p, pIdx) => (
                    <option key={`dio-par-opt-p-${p.id || pIdx}-${pIdx}`} value={p.id}>{p.name}</option>
                  ))}
              </select>
            </div>
          )}

          {/* Clergy Filter - Hidden if in Clergy tab */}
          {activeTab !== 'clergy' && (
            <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <User size={14} className="text-amber-400" />
              <select
                value={filterClergyMember}
                onChange={(e) => {
                  setFilterClergyMember(e.target.value);
                  if (e.target.value !== 'all' && e.target.value !== '') {
                    const c = clergy.find(cle => cle.id === e.target.value);
                    if (c) {
                      if (c.forania_id && (!filterForania || filterForania === 'all')) setFilterForania(c.forania_id);
                      if (c.parish_id && (!filterParish || filterParish === 'all')) setFilterParish(c.parish_id);
                    }
                  }
                }}
                title="Filtrar registros por membro do clero"
                className="bg-transparent border-none text-[9px] font-bold uppercase tracking-widest text-slate-500 focus:ring-0 cursor-pointer p-0 max-w-[120px]"
              >
                <option value="">Selecionar Clero...</option>
                <option value="all">Todo o Clero</option>
                {clergy
                  .filter(c => {
                    if ((!filterForania || filterForania === 'all') && (!filterParish || filterParish === 'all')) return true;
                    const matchesForania = !filterForania || filterForania === 'all' || c.forania_id === filterForania || parishes.find(p => p.id === c.parish_id)?.forania_id === filterForania;
                    const matchesParish = !filterParish || filterParish === 'all' || c.parish_id === filterParish;
                    return matchesForania && matchesParish;
                  })
                  .map((c, cIdx) => (
                    <option key={`dio-cle-opt-c-${c.id || cIdx}-${cIdx}`} value={c.id}>{c.name}</option>
                  ))}
              </select>
            </div>
          )}

          {activeTab === 'clergy' && (
            <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <Shield size={14} className="text-slate-400" />
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                title="Filtrar membros do clero por cargo ou função"
                className="bg-transparent border-none text-[9px] font-bold uppercase tracking-widest text-slate-500 focus:ring-0 cursor-pointer p-0"
              >
                <option value="">Todos Cargos</option>
                <option value="pároco">Pároco</option>
                <option value="vigário">Vigário</option>
                <option value="diácono">Diácono</option>
                <option value="seminarista">Seminarista</option>
              </select>
            </div>
          )}

          <div className="px-3 py-2 bg-blue-50 text-blue-600 rounded-lg text-[9px] font-bold uppercase tracking-widest shrink-0 border border-blue-100">
            {filteredItems.length} registros
          </div>
        </div>
      </div>

      {/* Main Content View */}
      <div className="space-y-4">
        {loading ? (
          <div className="bg-white p-12 rounded-lg shadow-sm border border-slate-200 text-center flex flex-col items-center justify-center gap-6">
            <div className="relative">
              <div className="w-16 h-16 border-4 border-slate-100 border-t-blue-600 rounded-full animate-spin"></div>
              <Scroll className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-blue-600" size={24} />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-800">Organizando Hub Diocese</p>
              <p className="text-slate-400 font-semibold uppercase text-[10px] tracking-widest mt-2">Sincronizando dados eclesiásticos...</p>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-white p-12 rounded-lg border border-slate-200 border-dashed text-center">
            <div className="w-12 h-12 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-200">
              {activeTab === 'dashboard' && !(search || filterForania || filterParish || filterClergyMember) ? (
                <Filter size={20} className="text-slate-400" />
              ) : (
                <Search size={20} className="text-slate-400" />
              )}
            </div>
            <h3 className="text-lg font-bold text-slate-800 mb-2">
              {activeTab === 'dashboard' && !(search || filterForania || filterParish || filterClergyMember) 
                ? 'Selecione um filtro para começar' 
                : 'Sem resultados encontrados'}
            </h3>
            <p className="text-slate-400 font-semibold max-w-xs mx-auto text-xs">
              {activeTab === 'dashboard' && !(search || filterForania || filterParish || filterClergyMember)
                ? 'Utilize os filtros acima para visualizar os dados integrados da diocese.'
                : 'Tente ajustar sua busca ou limpar os filtros aplicados.'}
            </p>
            <button 
              onClick={() => { setSearch(''); setFilterForania(''); setFilterParish(''); setFilterClergyMember(''); setFilterRole(''); }}
              title="Remover todos os filtros aplicados na consulta"
              className="mt-6 px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-md text-[10px] font-bold uppercase tracking-widest hover:bg-slate-50 transition-all shadow-sm"
            >
              Limpar Filtros
            </button>
          </div>
        ) : activeTab === 'dashboard' ? (
          /* INTEGRATED VIEW - THE "MASTER TABLE" - SHOWS ALL CATEGORIES */
          <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 border-b border-slate-100">
                    <th className="px-6 py-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest underline decoration-blue-500/30 underline-offset-4">Tipo / Cadastro</th>
                    <th className="px-6 py-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest hidden md:table-cell underline decoration-blue-500/30 underline-offset-4">Região / Forania</th>
                    <th className="px-6 py-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest underline decoration-blue-500/30 underline-offset-4">Responsável / Cargo</th>
                    <th className="px-6 py-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest hidden lg:table-cell underline decoration-blue-500/30 underline-offset-4">Contato / Localização</th>
                    <th className="px-6 py-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-right print:hidden underline decoration-blue-500/30 underline-offset-4">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredItems.map((item: any) => (
                    <motion.tr 
                      key={`${item._type}-${item.id}`} 
                      className="group hover:bg-blue-50/30 transition-colors"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-4">
                          <div className={cn(
                            "w-10 h-10 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 shadow-inner",
                            item._type === 'parish' ? "bg-blue-50 text-blue-600" : 
                            item._type === 'forania' ? "bg-slate-50 text-slate-600" : "bg-amber-50 text-amber-600"
                          )}>
                            {item._type === 'parish' ? <Church size={18} /> : 
                             item._type === 'forania' ? <MapIcon size={18} /> : <User size={18} />}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 mb-0.5">
                              <span className={cn(
                                "text-[8px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded",
                                item._type === 'parish' ? "bg-blue-100 text-blue-700" : 
                                item._type === 'forania' ? "bg-slate-100 text-slate-700" : "bg-amber-100 text-amber-700"
                              )}>
                                {item._type === 'parish' ? 'Paróquia' : item._type === 'forania' ? 'Forania' : 'Clero/Membro'}
                              </span>
                            </div>
                            <h5 className="font-bold text-slate-800 leading-tight group-hover:text-blue-700 transition-colors uppercase tracking-tight">{item.name}</h5>
                          </div>
                        </div>
                      </td>
                      <td className="px-8 py-6 hidden md:table-cell">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <MapIcon size={14} className="text-blue-400" />
                            <span className="text-sm font-bold text-slate-600 truncate max-w-[150px]">
                              {item._type === 'forania' ? 'Própria Forania' : 
                               (foraries.find(f => f.id === item.forania_id)?.name || 'S/ Forania')}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <div className="flex flex-col">
                           <div className="flex items-center gap-2">
                            <User size={14} className="text-amber-500" />
                            <span className="text-sm font-bold text-slate-700 leading-none">
                              {item._type === 'clergy' ? item.role : (item.priest_name || 'A definir')}
                            </span>
                           </div>
                           {item._type === 'parish' && (
                             <div className="flex items-center gap-2 mt-2">
                               <Users size={12} className="text-blue-400" />
                               <span className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">
                                 {clergy.filter(c => c.parish_id === item.id).length} Membros
                               </span>
                             </div>
                           )}
                           {item._type === 'clergy' && (
                             <div className="flex items-center gap-2 mt-2">
                               <Church size={12} className="text-amber-400" />
                               <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest truncate max-w-[150px]">
                                 {parishes.find(p => p.id === item.parish_id)?.name || 'Avulso'}
                               </span>
                             </div>
                           )}
                        </div>
                      </td>
                      <td className="px-8 py-6 hidden lg:table-cell max-w-xs">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                            <Phone size={12} className="text-slate-300" /> {item.phone || item.phone_mobile || '---'}
                          </div>
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-400 truncate">
                            <MapPin size={12} className="text-red-300" /> {item.address_street || item.address_city || '---'}
                          </div>
                        </div>
                      </td>
                      <td className="px-8 py-6 text-right print:hidden">
                        <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-all">
                          <button 
                            onClick={() => {
                              // Ensure activeTab is set correctly for the item in view/edit
                              if (item._type === 'parish') { setActiveTab('parishes'); handleView(item); }
                              else if (item._type === 'forania') { setActiveTab('foranias'); handleView(item); }
                              else { setActiveTab('clergy'); handleView(item); }
                            }} 
                            title={`Abrir ficha completa de ${item.name}`}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-all shadow-sm border border-blue-100 text-[10px] font-bold uppercase tracking-wider"
                          >
                            <Eye size={14} />
                            Ficha
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* PREVIOUS LIST VIEWS (for other categories like Clergy directly) */
          <div className="grid gap-4 print:block">
            {filteredItems.map((item: any) => (
              <div key={`${item._type}-${item.id}`} className="bg-white p-5 rounded-lg border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-200 transition-all group relative overflow-hidden print:border-slate-300 print:mb-4 print:shadow-none">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-blue-600 opacity-20 group-hover:opacity-100 transition-opacity" />
                
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="flex items-start gap-5 flex-1">
                    <div className="w-14 h-14 bg-slate-50 text-slate-400 rounded-lg flex items-center justify-center group-hover:bg-blue-50 group-hover:text-blue-600 transition-all shrink-0 shadow-inner group-hover:scale-105 duration-300">
                      {activeTab === 'foranias' ? <MapIcon size={24} /> : activeTab === 'parishes' ? <Church size={24} /> : <User size={24} />}
                    </div>
                    <div className="space-y-2 flex-1">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          {activeTab === 'clergy' && (
                            <span className="px-2 py-0.5 bg-amber-50 text-amber-600 rounded text-[9px] font-bold uppercase tracking-widest border border-amber-100">
                              {item.role}
                            </span>
                          )}
                          {activeTab === 'parishes' && item.foundation_date && (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded text-[9px] font-bold uppercase tracking-widest border border-emerald-100 flex items-center gap-1">
                              <Scroll size={10} />
                              Fundada em: {formatDate(item.foundation_date)}
                            </span>
                          )}
                        </div>
                        <h4 className="text-lg font-bold text-slate-800 group-hover:text-blue-600 transition-colors leading-tight">{item.name}</h4>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 mt-3">
                          {activeTab === 'foranias' ? (
                            <p className="text-sm font-bold text-slate-500 flex items-center gap-2 italic">
                              <User size={14} className="text-blue-500" />
                              Pe. Forâneo: {item.priest_name || 'Não informado'}
                            </p>
                          ) : activeTab === 'parishes' ? (
                            <>
                              <p className="text-sm font-bold text-slate-500 flex items-center gap-2 italic">
                                <User size={14} className="text-blue-500" />
                                Pároco: {item.priest_name || 'Não informado'}
                              </p>
                              <p className="text-xs font-medium text-slate-400 flex items-center gap-2">
                                <MapIcon size={12} />
                                {foraries.find(f => f.id === item.forania_id)?.name || 'Forania não vinculada'}
                              </p>
                              {item.cnpj && (
                                <p className="text-[10px] font-black text-slate-400 flex items-center gap-2 uppercase tracking-tighter">
                                  <Building2 size={12} className="text-blue-400" />
                                  CNPJ: {item.cnpj}
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="text-sm font-bold text-slate-500 flex items-center gap-2 italic">
                              <Church size={14} className="text-blue-500" />
                              Paróquia: {parishes.find(p => p.id === item.parish_id)?.name || 'Nenhuma paróquia'}
                            </p>
                          )}
                        </div>
                      </div>

                      {(item.phone || item.email || item.phone_mobile) && (
                        <div className="flex flex-wrap gap-4 pt-3 border-t border-slate-50">
                          {item.phone && (
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 bg-slate-50 px-2 py-1 rounded-lg">
                              <Phone size={14} className="text-blue-400" />
                              {item.phone}
                            </div>
                          )}
                          {item.email && (
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 bg-slate-50 px-2 py-1 rounded-lg">
                              <Mail size={14} className="text-blue-400" />
                              {item.email}
                            </div>
                          )}
                          {item.phone_mobile && (
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 bg-slate-50 px-2 py-1 rounded-lg">
                              <PhoneCall size={14} className="text-blue-400" />
                              {item.phone_mobile}
                              {item.phone_mobile_is_whatsapp && (
                                <MessageCircle size={14} className="text-emerald-500" />
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 md:opacity-0 group-hover:opacity-100 transition-all shrink-0 mt-4 md:mt-0">
                    <button onClick={() => handleView(item)} title={`Visualizar ficha de ${item.name}`} className={cn(SYS_BTN.doc, "p-2")}><Eye size={16} /></button>
                    <button onClick={() => handleEdit(item)} title={`Editar cadastro de ${item.name}`} className={cn(SYS_BTN.editSoft, "p-2")}><Edit2 size={16} /></button>
                    {canDelete && (
                      <button onClick={() => handleDeleteClick(item)} title={`Excluir cadastro de ${item.name}`} className={cn(SYS_BTN.delete, "p-2")}><Trash2 size={16} /></button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

        {/* Modal Form */}
        <AnimatePresence>
          {isEditing && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm print:hidden">
              <motion.div
                initial={{ scale: 0.95, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 20 }}
                className="bg-white w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl shadow-lg border border-slate-200 p-6 space-y-6 custom-scrollbar"
              >
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                      {activeTab === 'foranias' ? <MapIcon size={20} /> : activeTab === 'parishes' ? <Church size={20} /> : <User size={20} />}
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-800">
                        {selectedItem ? 'Editar' : 'Novo'} {activeTab === 'foranias' ? 'Forania' : activeTab === 'parishes' ? 'Paróquia' : 'Clero/Leigo'}
                      </h3>
                      <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest">Código: #{activeTab === 'foranias' ? forariaForm.code : activeTab === 'parishes' ? parishForm.code : clergyForm.code}</p>
                    </div>
                  </div>
                  <button onClick={() => setIsEditing(false)} title="Fechar formulário" className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all">
                    <X size={20} />
                  </button>
                </div>

                <form onSubmit={handleSave} className="space-y-4">
                  {/* FORANIAS FORM */}
                  {activeTab === 'foranias' && (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Número de Cadastro (Sequencial)</label>
                          <input 
                            type="text"
                            readOnly
                            value={forariaForm.code || ''}
                            title="Código sequencial de cadastro da forania"
                            className="w-full px-4 py-2 bg-slate-100 border border-slate-200 rounded-lg text-sm font-semibold text-slate-500 cursor-not-allowed"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Nome da Forania</label>
                          <input 
                            type="text"
                            required
                            value={forariaForm.name || ''}
                            onChange={e => setForariaForm({...forariaForm, name: e.target.value})}
                            title="Digite o nome da forania"
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500 transition-all placeholder:text-slate-400"
                            placeholder="Ex: Forania Norte"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Padre Forâneo</label>
                        <div className="relative">
                          <User size={16} className="absolute left-3.5 top-2.5 text-slate-400 pointer-events-none" />
                          <select 
                            value={forariaForm.priest_id || ''}
                            onChange={e => {
                              const priest = clergy.find(c => c.id === e.target.value);
                              setForariaForm({
                                ...forariaForm, 
                                priest_id: e.target.value,
                                priest_name: priest ? priest.name : ''
                              });
                            }}
                            title="Selecione o padre forâneo responsável"
                            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500 transition-all appearance-none"
                          >
                            <option value="">Selecione um Padre...</option>
                            {clergy
                              .sort((a, b) => a.name.localeCompare(b.name))
                              .map((c, cIdx) => (
                                <option key={`dio-clergy-opt-${c.id || cIdx}-${cIdx}`} value={c.id}>{c.name}</option>
                              ))
                            }
                          </select>
                        </div>
                      </div>
                    </>
                  )}

                  {/* PARISHES FORM */}
                  {(activeTab === 'parishes' || activeTab === 'dashboard') && (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-1 col-span-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Cod. Cadastro</label>
                          <input 
                            type="text"
                            readOnly
                            value={parishForm.code || ''}
                            title="Código sequencial de cadastro da paróquia"
                            className="w-full px-4 py-2 bg-slate-100 border border-slate-200 rounded-lg text-sm font-semibold text-slate-500"
                          />
                        </div>
                        <div className="space-y-1 col-span-2">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Nome da Paróquia</label>
                          <input 
                            type="text"
                            required
                            value={parishForm.name || ''}
                            onChange={e => setParishForm({...parishForm, name: e.target.value})}
                            title="Digite o nome completo da paróquia"
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            placeholder="Nome Completo da Unidade"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Forania</label>
                          <select 
                            required
                            value={parishForm.forania_id || ''}
                            onChange={e => setParishForm({...parishForm, forania_id: e.target.value})}
                            title="Selecione a forania à qual a paróquia pertence"
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                          >
                            <option value="">Selecione...</option>
                            {foraries.map((f, fIdx) => (
                              <option key={`dio-for-opt-${f.id || fIdx}-${fIdx}`} value={f.id}>{f.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Padre Responsável (Pároco)</label>
                          <select 
                            value={parishForm.priest_id || ''}
                            onChange={e => {
                              const selected = clergy.find(c => c.id === e.target.value);
                              setParishForm({
                                ...parishForm, 
                                priest_id: e.target.value,
                                priest_name: selected?.name || ''
                              });
                            }}
                            title="Selecione o pároco responsável pela paróquia"
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                          >
                            <option value="">Selecione no clero...</option>
                            {clergy.map((c, cIdx) => (
                              <option key={`dio-cl-p-opt-${c.id || cIdx}-${cIdx}`} value={c.id}>{c.name} ({c.role})</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {selectedItem && (
                        <div className="p-5 bg-blue-50/20 rounded-lg border border-blue-100 space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-[11px] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-2">
                              <Users size={14} />
                              Equipe de Clero e Diáconos
                            </h4>
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-[9px] font-bold uppercase border border-blue-100">
                              {clergy.filter(c => c.parish_id === selectedItem.id).length} Vinculados
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setClergyForm({
                                  ...clergyForm,
                                  parish_id: selectedItem.id,
                                  forania_id: selectedItem.forania_id,
                                  code: getNextCode(clergy)
                                });
                                setActiveTab('clergy');
                                setIsEditing(true);
                                setSelectedItem(null);
                              }}
                              title="Vincular novo membro do clero ou diácono a esta paróquia"
                              className="text-[10px] font-bold text-blue-600 hover:underline hover:text-blue-700 uppercase flex items-center gap-1"
                            >
                              <PlusCircle size={12} />
                              Vincular Novo Membro
                            </button>
                          </div>
                          
                          <div className="space-y-2">
                            {(() => {
                              const members = clergy.filter(c => c.parish_id === selectedItem.id);
                              if (members.length === 0) return <p className="text-xs text-slate-400 italic bg-white/50 p-4 rounded-lg border border-dashed border-blue-100 text-center">Nenhum membro cadastrado nesta unidade.</p>;
                              
                              const roleOrder: Record<string, number> = { 'pároco': 1, 'vigário': 2, 'diácono': 3, 'seminarista': 4, 'leigo formado': 5 };
                              const sorted = [...members].sort((a, b) => (roleOrder[a.role] || 9) - (roleOrder[b.role] || 9));

                              return sorted.map((m, mIdx) => (
                                <div key={`dio-cl-mbr-${m.id || mIdx}-${mIdx}`} className="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-200 group/item hover:border-blue-400 hover:shadow-sm transition-all">
                                  <div className="flex items-center gap-3">
                                    <div className={cn(
                                      "w-8 h-8 rounded flex items-center justify-center text-xs font-bold",
                                      m.role === 'pároco' ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"
                                    )}>
                                      {m.name.charAt(0)}
                                    </div>
                                    <div>
                                      <p className="text-sm font-semibold text-slate-700">{m.name}</p>
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{m.role}</p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => { setActiveTab('clergy'); handleEdit(m); }}
                                    title="Editar cadastro deste membro"
                                    className={cn(SYS_BTN.editSoft, "p-1.5 opacity-0 group-hover/item:opacity-100")}
                                  >
                                    <Edit2 size={14} />
                                  </button>
                                </div>
                              ));
                            })()}
                          </div>
                        </div>
                      )}

                      <div className="p-5 bg-slate-50/50 rounded-lg border border-slate-200 space-y-4">
                        <h4 className="text-[11px] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-2">
                          <Scroll size={14} />
                          Informações Históricas e Contato
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">CNPJ</label>
                            <input 
                              type="text"
                              value={parishForm.cnpj || ''}
                              onChange={e => setParishForm({...parishForm, cnpj: e.target.value})}
                              placeholder="00.000.000/0000-00"
                              title="Digite o CNPJ da paróquia"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Data de Fundação</label>
                              {parishForm.foundation_date && !isValidDateString(parishForm.foundation_date, { minYear: 1500, maxYear: 2100 }) && (
                                <span className="text-[10px] font-bold text-rose-600">Data inválida (1500–2100)</span>
                              )}
                            </div>
                            <input 
                              type="date"
                              min={HISTORICAL_DATE_INPUT_MIN}
                              max={DATE_INPUT_MAX}
                              value={parishForm.foundation_date || ''}
                              onChange={e => setParishForm({...parishForm, foundation_date: sanitizeDateInput(e.target.value, parishForm.foundation_date)})}
                              title="Selecione a data de fundação da paróquia"
                              className={cn(
                                "w-full px-4 py-2 bg-white border rounded-lg text-sm font-medium text-slate-700 focus:ring-4",
                                parishForm.foundation_date && !isValidDateString(parishForm.foundation_date, { minYear: 1500, maxYear: 2100 })
                                  ? "border-rose-500 bg-rose-50/40 focus:ring-rose-100/50 focus:border-rose-600"
                                  : "border-slate-200 focus:ring-blue-100/50 focus:border-blue-500"
                              )}
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Telefone Fixo</label>
                            <input 
                              type="text"
                              value={parishForm.phone || ''}
                              onChange={e => setParishForm({...parishForm, phone: maskPhone(e.target.value)})}
                              placeholder="(00) 0000-0000"
                              title="Digite o telefone fixo da paróquia"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Telefone Celular</label>
                            <input 
                              type="text"
                              value={parishForm.phone_mobile || ''}
                              onChange={e => setParishForm({...parishForm, phone_mobile: maskPhone(e.target.value)})}
                              placeholder="(00) 00000-0000"
                              title="Digite o telefone celular da paróquia"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">E-mail</label>
                            <input 
                              type="email"
                              value={parishForm.email || ''}
                              onChange={e => setParishForm({...parishForm, email: e.target.value})}
                              placeholder="paroquia@diocese.org.br"
                              title="Digite o e-mail de contato da paróquia"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Observações Gerais</label>
                          <textarea 
                            value={parishForm.notes || ''}
                            onChange={e => setParishForm({...parishForm, notes: e.target.value})}
                            rows={3}
                            placeholder="Informações adicionais sobre a paróquia..."
                            title="Digite observações gerais sobre a paróquia"
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium resize-none focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div className="p-5 bg-slate-50/50 rounded-lg border border-slate-200 space-y-4">
                        <h4 className="text-[11px] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-2">
                          <MapPin size={14} />
                          Localização
                        </h4>
                        <div className="grid grid-cols-12 gap-4">
                          {/* Linha 1: CEP (estilo Correios com fundo/sombra azulada), Logradouro e Número */}
                          <div className="col-span-12 sm:col-span-3 lg:col-span-2 space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-blue-900 uppercase tracking-widest pl-1 flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 inline-block"></span>
                                CEP
                              </label>
                              {loadingParishCep && (
                                <span className="text-[10px] text-blue-600 flex items-center gap-1 font-medium">
                                  <Loader2 size={10} className="animate-spin" /> Buscando...
                                </span>
                              )}
                              {parishCepSuccess && (
                                <span className="text-[10px] text-emerald-600 flex items-center gap-1 font-medium">
                                  <CheckCircle2 size={10} /> OK!
                                </span>
                              )}
                            </div>
                            <input 
                              type="text"
                              value={parishForm.address_zip || ''}
                              onChange={e => handleParishCepChange(e.target.value)}
                              placeholder="00000-000"
                              maxLength={9}
                              title="Digite o CEP para buscar o endereço automaticamente"
                              className="w-full px-3 py-2 bg-blue-50/70 border border-blue-200 rounded-lg text-sm font-mono font-bold text-blue-950 shadow-xs shadow-blue-500/10 focus:bg-white focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500 transition-all"
                            />
                          </div>

                          <div className="col-span-12 sm:col-span-7 lg:col-span-9 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Logradouro (Rua, Av...)</label>
                            <input 
                              type="text"
                              value={parishForm.address_street || ''}
                              onChange={e => setParishForm({...parishForm, address_street: e.target.value})}
                              placeholder="Ex: Rua das Flores"
                              title="Digite o logradouro da paróquia"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>

                          <div className="col-span-12 sm:col-span-2 lg:col-span-1 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Número</label>
                            <input 
                              type="text"
                              value={parishForm.address_number || ''}
                              onChange={e => setParishForm({...parishForm, address_number: e.target.value})}
                              maxLength={6}
                              placeholder="SN"
                              title="Digite o número do endereço"
                              className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono font-bold text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500 text-center"
                            />
                          </div>

                          {/* Linha 2: Complemento, Bairro, Cidade e UF na mesma linha em perfeito alinhamento */}
                          <div className="col-span-12 sm:col-span-3 lg:col-span-3 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Complemento</label>
                            <input 
                              type="text"
                              value={parishForm.address_complement || ''}
                              onChange={e => setParishForm({...parishForm, address_complement: e.target.value})}
                              placeholder="Apto, Bloco..."
                              title="Digite o complemento do endereço"
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>

                          <div className="col-span-12 sm:col-span-4 lg:col-span-4 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Bairro</label>
                            <input 
                              type="text"
                              value={parishForm.address_neighborhood || ''}
                              onChange={e => setParishForm({...parishForm, address_neighborhood: e.target.value})}
                              placeholder="Bairro"
                              title="Digite o bairro da paróquia"
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>

                          <div className="col-span-12 sm:col-span-3 lg:col-span-4 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Cidade</label>
                            <input 
                              type="text"
                              value={parishForm.address_city || ''}
                              onChange={e => setParishForm({...parishForm, address_city: e.target.value})}
                              placeholder="Cidade"
                              title="Digite a cidade da paróquia"
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                            />
                          </div>

                          <div className="col-span-12 sm:col-span-2 lg:col-span-1 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">UF</label>
                            <input 
                              type="text"
                              value={parishForm.address_state || ''}
                              onChange={e => setParishForm({...parishForm, address_state: e.target.value.toUpperCase()})}
                              placeholder="SP"
                              maxLength={2}
                              title="Digite a sigla do estado (UF)"
                              className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500 uppercase text-center"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {/* CLERGY FORM */}
                  {activeTab === 'clergy' && (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Cód. Clero</label>
                          <input type="text" readOnly value={clergyForm.code || ''} title="Código sequencial de cadastro do clero" className="w-full px-4 py-2 bg-slate-100 border border-slate-200 rounded-lg text-sm font-bold text-slate-500" />
                        </div>
                        <div className="space-y-1 col-span-2">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Nome Completo</label>
                          <input 
                            type="text" 
                            required 
                            title="Digite o nome completo do membro"
                            value={clergyForm.name || ''} 
                            onChange={e => setClergyForm({...clergyForm, name: e.target.value})} 
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Identificação / Função</label>
                          <select 
                            required 
                            title="Selecione a função eclesial do membro"
                            value={clergyForm.role || ''} 
                            onChange={e => setClergyForm({...clergyForm, role: e.target.value as ClergyRole})} 
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500 font-bold"
                          >
                            <option value="pároco">Pároco</option>
                            <option value="vigário">Vigário</option>
                            <option value="diácono">Diácono</option>
                            <option value="seminarista">Seminarista</option>
                            <option value="leigo formado">Leigo Formado</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Paróquia Vinculada</label>
                          <select 
                            required 
                            title="Selecione a paróquia vinculada"
                            value={clergyForm.parish_id || ''} 
                            onChange={e => setClergyForm({...clergyForm, parish_id: e.target.value})} 
                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500"
                          >
                            <option value="">Selecione a sede...</option>
                            {parishes.map((p, pIdx) => (
                              <option key={`dio-par-sede-opt-${p.id || pIdx}-${pIdx}`} value={p.id}>{p.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="p-5 bg-slate-50/50 rounded-lg border border-slate-200 space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                          <div className="md:col-span-3">
                            <input 
                              type="text" 
                              title="Digite o logradouro residencial"
                              value={clergyForm.address || ''} 
                              onChange={e => setClergyForm({...clergyForm, address: e.target.value})} 
                              placeholder="Endereço (Rua, Av...)"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                            />
                          </div>
                          <div className="md:col-span-1">
                            <input 
                              type="text" 
                              title="Digite o número residencial"
                              value={clergyForm.address_number || ''} 
                              onChange={e => setClergyForm({...clergyForm, address_number: e.target.value})} 
                              placeholder="Nº"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                          <div className="md:col-span-2">
                            <input 
                              type="text" 
                              title="Digite o bairro residencial"
                              value={clergyForm.address_neighborhood || ''} 
                                                placeholder="Bairro"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                            />
                          </div>
                          <div className="md:col-span-1">
                            <input 
                              type="text" 
                              title="Digite a cidade residencial"
                              value={clergyForm.address_city || ''} 
                              onChange={e => setClergyForm({...clergyForm, address_city: e.target.value})} 
                              placeholder="Cidade"
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                            />
                          </div>
                          <div className="md:col-span-1">
                            <input 
                              type="text" 
                              title="Digite a sigla do estado (UF)"
                              value={clergyForm.address_state || ''} 
                              onChange={e => setClergyForm({...clergyForm, address_state: e.target.value.toUpperCase()})} 
                              placeholder="UF"
                              maxLength={2}
                              className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500 uppercase" 
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">Celular</label>
                            <div className="relative">
                              <PhoneCall size={14} className="absolute left-3 top-2.5 text-slate-400" />
                              <input 
                                type="text" 
                                title="Digite o telefone celular do membro"
                                value={clergyForm.phone_mobile || ''} 
                                onChange={e => setClergyForm({...clergyForm, phone_mobile: maskPhone(e.target.value)})} 
                                className="w-full pl-9 pr-10 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                              />
                              <button
                                type="button"
                                onClick={() => setClergyForm({ ...clergyForm, phone_mobile_is_whatsapp: !clergyForm.phone_mobile_is_whatsapp })}
                                className={cn(
                                  "absolute right-2 top-1/2 -translate-y-1/2 transition-all p-1 rounded-md",
                                  clergyForm.phone_mobile_is_whatsapp ? "text-green-500 bg-green-50" : "text-slate-300 hover:text-slate-400"
                                )}
                                title={clergyForm.phone_mobile_is_whatsapp ? "Número com WhatsApp" : "Marcar como WhatsApp"}
                              >
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.72.937 3.659 1.43 5.623 1.43h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
                              </svg>
                            </button>
                          </div>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">WhatsApp</label>
                            <div className="relative">
                              <MessageCircle size={14} className="absolute left-3 top-2.5 text-emerald-500" />
                              <input 
                                type="text" 
                                title="Digite o número de WhatsApp do membro"
                                value={clergyForm.phone_whatsapp || ''} 
                                onChange={e => setClergyForm({...clergyForm, phone_whatsapp: maskPhone(e.target.value)})} 
                                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                              />
                            </div>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pl-1">E-mail</label>
                          <div className="relative">
                            <Mail size={14} className="absolute left-3 top-2.5 text-slate-400" />
                            <input 
                              type="email" 
                              title="Digite o e-mail de contato do membro"
                              value={clergyForm.email || ''} 
                              onChange={e => setClergyForm({...clergyForm, email: e.target.value})} 
                              className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 focus:ring-4 focus:ring-blue-100/50 focus:border-blue-500" 
                              placeholder="exemplo@email.com"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex gap-4 pt-4 sticky bottom-0 bg-white pb-2">
                    <button
                      type="button"
                      title="Cancelar edição e fechar formulário"
                      onClick={() => setIsEditing(false)}
                      className={cn(SYS_BTN.cancel, "flex-1 px-4 py-2.5 text-xs font-bold uppercase tracking-widest")}
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      title="Salvar registro cadastrado"
                      className={cn(SYS_BTN.save, "flex-[2] px-4 py-2.5 text-xs font-bold uppercase tracking-widest")}
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      Salvar Registro
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
        </>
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

      <AnimatePresence>
        {isViewing && selectedItem && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm print:hidden">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-xl shadow-lg border border-slate-200 w-full max-w-2xl overflow-hidden"
            >
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-slate-50/50 to-white relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full -mr-16 -mt-16" />
                <div className="flex items-center gap-4 relative z-10">
                  <div className="w-12 h-12 bg-blue-600 text-white rounded-lg flex items-center justify-center shadow-sm">
                    {activeTab === 'foranias' ? <MapIcon size={24} /> : (activeTab === 'parishes' || activeTab === 'dashboard') ? <Church size={24} /> : <User size={24} />}
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-800 tracking-tight">Ficha Detalhada</h3>
                  </div>
                </div>
                <button onClick={() => setIsViewing(false)} title="Fechar visualização da ficha detalhada" className="p-2 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-all border border-slate-200 relative z-10">
                  <X size={20} />
                </button>
              </div>

              <div className="p-8 max-h-[70vh] overflow-y-auto space-y-8 custom-scrollbar">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {activeTab === 'foranias' && (
                    <>
                      <DetailField label="Nome da Forania" value={selectedItem.name} icon={<MapIcon size={14} />} fullWidth />
                      <DetailField label="Padre Forâneo" value={selectedItem.priest_name} icon={<User size={14} />} fullWidth />
                    </>
                  )}

                  {(activeTab === 'parishes' || activeTab === 'dashboard') && (
                    <>
                      <DetailField label="Nome da Unidade" value={selectedItem.name} icon={<Church size={14} />} fullWidth />
                      <DetailField label="Forania" value={foraries.find(f => f.id === selectedItem.forania_id)?.name} icon={<MapIcon size={14} />} />
                      <DetailField label="Padre Responsável" value={selectedItem.priest_name} icon={<User size={14} />} />
                      <DetailField label="CNPJ" value={selectedItem.cnpj} icon={<Building2 size={14} />} />
                      <DetailField label="Data de Fundação" value={selectedItem.foundation_date ? new Date(selectedItem.foundation_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Não informada'} icon={<Scroll size={14} />} />
                      <DetailField label="Endereço" value={`${selectedItem.address_street || ''}, ${selectedItem.address_number || ''}`} icon={<MapPin size={14} />} fullWidth />
                      <DetailField label="Bairro" value={selectedItem.address_neighborhood} icon={<MapPin size={14} />} />
                      <DetailField label="Cidade/UF" value={`${selectedItem.address_city || ''} - ${selectedItem.address_state || ''}`} icon={<MapPin size={14} />} />
                      <DetailField label="E-mail Institucional" value={selectedItem.email} icon={<Mail size={14} />} fullWidth />
                      <DetailField label="Telefone Fixo" value={selectedItem.phone} icon={<Phone size={14} />} />
                      <DetailField label="Telefone Celular" value={selectedItem.phone_mobile} icon={<PhoneCall size={14} />} />
                      
                      {selectedItem.notes && (
                        <div className="md:col-span-2 space-y-1.5">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1 border-l-2 border-amber-500/20">Observações</label>
                          <div className="p-3 bg-amber-50/20 rounded-lg border border-amber-100/50 text-sm font-medium text-slate-600 italic">
                            {selectedItem.notes}
                          </div>
                        </div>
                      )}

                      <div className="md:col-span-2 pt-4 border-t border-slate-200">
                        <div className="flex items-center justify-between mb-4">
                          <h4 className="text-[11px] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-2">
                            <Users size={14} />
                            Equipe / Membros do Clero
                          </h4>
                          <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-md text-[9px] font-bold uppercase">
                            {clergy.filter(c => c.parish_id === selectedItem.id).length} Vinculados
                          </span>
                        </div>
                        <div className="space-y-2">
                          {(() => {
                            const members = clergy.filter(c => c.parish_id === selectedItem.id);
                            if (members.length === 0) return <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-lg text-center border border-slate-100">Nenhum membro cadastrado nesta unidade.</p>;
                            
                            const roleOrder: Record<string, number> = { 'pároco': 1, 'vigário': 2, 'diácono': 3, 'seminarista': 4, 'leigo formado': 5 };
                            const sorted = [...members].sort((a, b) => (roleOrder[a.role] || 9) - (roleOrder[b.role] || 9));

                            return sorted.map((m, mIdx) => (
                              <div key={`dio-par-mem-${m.id || mIdx}-${mIdx}`} className="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-200/80">
                                <div className="flex items-center gap-3">
                                  <div className={cn(
                                    "w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold",
                                    m.role === 'pároco' ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"
                                  )}>
                                    {m.name.charAt(0)}
                                  </div>
                                  <div>
                                    <p className="text-sm font-bold text-slate-700">{m.name}</p>
                                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{m.role}</p>
                                  </div>
                                </div>
                                <div className="flex gap-2">
                                  {m.phone_mobile && <span className="text-[10px] font-bold text-slate-400">{m.phone_mobile}</span>}
                                </div>
                              </div>
                            ));
                          })()}
                        </div>
                      </div>
                    </>
                  )}

                  {activeTab === 'clergy' && (
                    <>
                      <DetailField label="Nome Completo" value={selectedItem.name} icon={<User size={14} />} fullWidth />
                      <DetailField label="Função/Identificação" value={selectedItem.role} icon={<Shield size={14} />} />
                      <DetailField label="Paróquia Vinculada" value={parishes.find(p => p.id === selectedItem.parish_id)?.name} icon={<Church size={14} />} />
                      <DetailField label="E-mail" value={selectedItem.email} icon={<Mail size={14} />} fullWidth />
                      <DetailField label="Endereço Residencial" value={`${selectedItem.address || ''}, ${selectedItem.address_number || ''}`} icon={<MapPin size={14} />} fullWidth />
                      <DetailField label="Bairro" value={selectedItem.address_neighborhood} icon={<MapPin size={14} />} />
                      <DetailField label="Cidade/UF" value={`${selectedItem.address_city || ''} - ${selectedItem.address_state || ''}`} icon={<MapPin size={14} />} />
                      <DetailField label="Celular" value={selectedItem.phone_mobile} icon={<Phone size={14} />} />
                      <DetailField label="WhatsApp" value={selectedItem.phone_whatsapp} icon={<MessageCircle size={14} />} />
                    </>
                  )}
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
                <button 
                  onClick={() => setIsViewing(false)}
                  title="Fechar ficha detalhada"
                  className={cn(SYS_BTN.cancel, "px-5 py-2.5 text-xs font-bold uppercase tracking-wider")}
                >
                  Fechar
                </button>
                <button 
                  onClick={() => {
                    setIsViewing(false);
                    handleEdit(selectedItem);
                  }}
                  title="Abrir este registro para edição"
                  className={cn(SYS_BTN.edit, "px-5 py-2.5 text-xs font-bold uppercase tracking-wider")}
                >
                  <Edit2 size={14} />
                  Editar Registro
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Deletion Confirmation Modal */}
      <AnimatePresence>
        {isDeleting && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm print:hidden">
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="bg-white w-full max-w-md rounded-xl shadow-lg border border-slate-200 p-6 space-y-6 text-center"
            >
              <div className="w-16 h-16 bg-red-50 text-red-500 rounded-lg flex items-center justify-center mx-auto mb-2 border border-red-100">
                <Trash2 size={32} />
              </div>
              
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-slate-800">Confirmar Exclusão</h3>
                <p className="text-slate-500 font-medium leading-relaxed text-sm">
                  Tem certeza que deseja excluir permanentemente <span className="text-red-600 font-bold">"{itemToDelete?.name}"</span>? Esta ação não pode ser desfeita.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2">
                <button
                  onClick={() => { setIsDeleting(false); setItemToDelete(null); }}
                  title="Cancelar exclusão e manter cadastro"
                  className={cn(SYS_BTN.cancel, "px-6 py-2.5 text-xs font-bold uppercase tracking-wider")}
                >
                  Cancelar
                </button>
                <button
                  onClick={handleDeleteConfirm}
                  disabled={loading}
                  title="Confirmar exclusão permanente deste cadastro"
                  className={cn(SYS_BTN.deleteConfirm, "px-6 py-2.5 text-xs font-bold uppercase tracking-wider")}
                >
                  {loading ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    "Excluir Agora"
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {notification && (
        <div className={cn(
          "fixed bottom-8 left-1/2 -translate-x-1/2 px-6 py-4 rounded-lg shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-bottom-5 z-[10000] print:hidden",
          notification.type === 'success' ? "bg-emerald-500 text-white" : "bg-red-500 text-white"
        )}>
          {notification.type === 'success' ? <Loader2 size={20} className="animate-spin" /> : <AlertCircle size={20} />}
          <span className="font-bold">{notification.message}</span>
        </div>
      )}
    </div>
  );
}
