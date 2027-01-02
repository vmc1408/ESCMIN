import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Calendar as CalendarIcon, 
  Plus, 
  Search, 
  Filter,
  Trash2,
  Edit2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  RefreshCw,
  Loader2,
  Check,
  X,
  School,
  BookOpen,
  Star,
  FileText,
  Settings,
  CalendarDays,
  Layout,
  Flag,
  MapPin,
  AlertCircle,
  Map as MapIcon,
  ArrowUpAZ,
  ArrowDownZA,
  ListFilter,
  CalendarPlus,
  GraduationCap,
  Bookmark,
  Settings2,
  Calendar,
  Globe,
  Target,
  CheckCircle2,
  ArrowRight,
  Printer,
  FileDown,
  LayoutGrid,
  Divide,
  Ban,
  Sparkles,
  RotateCcw,
  Building2,
  Copy
} from 'lucide-react';
import { cn, maskDate, formatDateForDisplay, parseDateToDB, DATE_INPUT_MIN, DATE_INPUT_MAX, isValidDateString, sanitizeDateInput, detectCourseFromClass } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { sanitizeAcademicSettings, normalizeClassWeekdays, getClassWeekdays, normalizeScheduleDate, resolveAcademicSettingsForUnit } from '../lib/academicUtils';
import { fetchAll, saveData, saveBatch, deleteData, fetchQuery, handleDbError, fetchById, deleteQuery, getInstitutionSettings } from '../lib/database';
import { useAuth } from '../contexts/AuthContext';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useCalendarHelpers } from '../hooks/useCalendar';
import { getTypeStyle, getTypeText, getTypeColor } from '../lib/calendar-utils';
import { CalendarEvent, AcademicSettings, Class, Subject, InstitutionSettings, Course } from '../types';
import { HolidayListReport } from '../components/calendar/HolidayListReport';
import { AcademicScheduleSplash } from '../components/calendar/AcademicScheduleSplash';
import { DayMonthClassReport, computeDayMonthReportData } from '../components/calendar/DayMonthClassReport';
import { HabilitationModal } from '../components/HabilitationModal';
import { AnnualCalendarManager } from '../components/calendar/AnnualCalendarManager';
import { StandardReportSheet } from '../components/print/StandardPrintLayout';
import { useUnits } from '../contexts/UnitContext';
import { isItemInUnit, getItemUnitId } from '../lib/unitService';

const isMatrizUnitSelection = (unitId?: string | null): boolean => {
  const norm = (unitId || '').trim().toLowerCase();
  return !norm || norm === 'all' || norm === 'todas' || norm === 'matriz' || norm === 'mat' || norm === 'sede' || norm === 'sede / matriz' || norm === 'global';
};

const getSettingsDocIdForUnit = (unitId?: string | null): string => {
  return isMatrizUnitSelection(unitId) ? 'current' : `academic_settings_${unitId}`;
};

const deriveRootTermsWithFallback = (settingsObj: any) => {
  let term1_start = normalizeScheduleDate(settingsObj?.term1_start || '');
  let term1_end = normalizeScheduleDate(settingsObj?.term1_end || '');
  let term2_start = normalizeScheduleDate(settingsObj?.term2_start || '');
  let term2_end = normalizeScheduleDate(settingsObj?.term2_end || '');

  const wt = settingsObj?.weekday_terms;
  if (wt && typeof wt === 'object') {
    const orderedKeys = Array.from(new Set([
      ...(Array.isArray(settingsObj?.class_weekdays) ? settingsObj.class_weekdays.map(String) : []),
      ...Object.keys(wt)
    ]));
    for (const k of orderedKeys) {
      if (k === '0') continue;
      const dayTerms = wt[k] || wt[Number(k)];
      if (!dayTerms || typeof dayTerms !== 'object') continue;
      if (!term1_start && dayTerms.term1_start) term1_start = normalizeScheduleDate(dayTerms.term1_start);
      if (!term1_end && dayTerms.term1_end) term1_end = normalizeScheduleDate(dayTerms.term1_end);
      if (!term2_start && dayTerms.term2_start) term2_start = normalizeScheduleDate(dayTerms.term2_start);
      if (!term2_end && dayTerms.term2_end) term2_end = normalizeScheduleDate(dayTerms.term2_end);
    }
  }

  return { term1_start, term1_end, term2_start, term2_end };
};

export function AcademicCalendar() {
  const navigate = useNavigate();
  const { userAuth, isAdmin, isDirector, isSecretary, isAssistant, isTeacher, canDelete } = useAuth();
  const canManageCalendar = isAdmin || isDirector || isSecretary || isAssistant || !isTeacher;
  const { selectedUnitId, activeUnits, hasMultipleUnits, getUnitName, isItemInActiveUnit, isRestricted, canSwitchUnit } = useUnits();
  const { getEaster, getHolidaysForYear, getPeriodType } = useCalendarHelpers();
  
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [institution, setInstitution] = useState<InstitutionSettings | null>(null);
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [weekdayFilter, setWeekdayFilter] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [editScope, setEditScope] = useState<'all' | 'specific'>('specific');

  const getWeekdayName = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        const dateObj = new Date(year, month, day);
        const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
        return weekdays[dateObj.getDay()];
      }
    } catch (e) {
      console.error(e);
    }
    return '';
  };

  const getWeekdayIndex = (dateStr: string) => {
    if (!dateStr) return -1;
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        return new Date(year, month, day).getDay();
      }
    } catch (e) {
      console.error(e);
    }
    return -1;
  };

  const classMatchesWeekday = (c: Class, targetDay: number | undefined | null) => {
    if (targetDay === undefined || targetDay === null) return false;
    let rawDays: any = c.days_of_week;
    if (typeof rawDays === 'string') {
      try {
        rawDays = JSON.parse(rawDays);
      } catch (e) {
        rawDays = rawDays.split(',').map((s: string) => s.trim());
      }
    }

    const dayMap: Record<string, number> = {
      'Domingo': 0, 'Segunda': 1, 'Terça': 2, 'Quarta': 3, 'Quinta': 4, 'Sexta': 5, 'Sábado': 6,
      'domingo': 0, 'segunda': 1, 'terça': 2, 'quarta': 3, 'quinta': 4, 'sexta': 5, 'sábado': 6,
      'Segunda-feira': 1, 'Terça-feira': 2, 'Quarta-feira': 3, 'Quinta-feira': 4, 'Sexta-feira': 5, 'Sábado-feira': 6,
      'segunda-feira': 1, 'terça-feira': 2, 'quarta-feira': 3, 'quinta-feira': 4, 'sexta-feira': 5,
      'Sabado': 6, 'sabado': 6
    };

    let targetWeekdays: number[] = [];
    if (Array.isArray(rawDays) && rawDays.length > 0) {
      targetWeekdays = rawDays
        .map((d: string) => {
          if (dayMap[d] !== undefined) return dayMap[d];
          const normalized = d.charAt(0).toUpperCase() + d.slice(1).toLowerCase();
          return dayMap[normalized];
        })
        .filter((d: number | undefined) => d !== undefined);
    } else if (c.name) {
      const lowerName = c.name.toLowerCase();
      if (lowerName.includes('domingo')) targetWeekdays.push(0);
      if (lowerName.includes('segunda') || lowerName.includes('2ª')) targetWeekdays.push(1);
      if (lowerName.includes('terça') || lowerName.includes('terca') || lowerName.includes('3ª')) targetWeekdays.push(2);
      if (lowerName.includes('quarta') || lowerName.includes('4ª')) targetWeekdays.push(3);
      if (lowerName.includes('quinta') || lowerName.includes('5ª')) targetWeekdays.push(4);
      if (lowerName.includes('sexta') || lowerName.includes('6ª')) targetWeekdays.push(5);
      if (lowerName.includes('sábado') || lowerName.includes('sabado') || lowerName.includes('sáb') || lowerName.includes('sab')) targetWeekdays.push(6);
    }

    return targetWeekdays.includes(targetDay);
  };

  const isClassRegularOnDate = (c: Class, dateStr: string) => {
    if (!dateStr) return false;
    const weekdayIndex = getWeekdayIndex(dateStr);
    if (weekdayIndex === -1) return false;
    return getClassWeekdays(c, academicSettings, events).includes(weekdayIndex);
  };

  const getFilteredClassesForDate = (dateStr: string, _currentClassId?: string) => {
    const unitClasses = (classes || []).filter(c => {
      if (selectedUnitId && selectedUnitId !== 'all') {
        return isItemInUnit(c.unit_id || (c as any).polo, selectedUnitId, activeUnits);
      }
      return true;
    });

    if (!dateStr) return unitClasses;
    const weekdayIndex = getWeekdayIndex(dateStr);
    if (weekdayIndex === -1) return unitClasses;

    return [...unitClasses].sort((a, b) => {
      const aMatch = getClassWeekdays(a, academicSettings, events).includes(weekdayIndex) ? 1 : 0;
      const bMatch = getClassWeekdays(b, academicSettings, events).includes(weekdayIndex) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return (a.name || '').localeCompare(b.name || '');
    });
  };

  const getLiturgicalColorObj = (dateStr: string) => {
    if (!dateStr) return { color: '#10b981', label: 'Tempo Comum' };
    try {
      const parts = dateStr.split('-');
      if (parts.length !== 3) return { color: '#10b981', label: 'Tempo Comum' };
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1; // 0-indexed
      const day = parseInt(parts[2], 10);
      
      const targetDate = new Date(year, month, day);
      targetDate.setHours(0, 0, 0, 0);
      const targetTime = targetDate.getTime();

      // Algoritmo Computus para cálculo do Domingo de Páscoa (Meeus/Jones/Butcher)
      const a = year % 19;
      const b = Math.floor(year / 100);
      const c = year % 100;
      const d = Math.floor(b / 4);
      const e = b % 4;
      const f = Math.floor((b + 8) / 25);
      const g = Math.floor((b - f + 1) / 3);
      const h = (19 * a + b - d - g + 15) % 30;
      const i = Math.floor(c / 4);
      const k = c % 4;
      const l = (32 + 2 * e + 2 * i - h - k) % 7;
      const m = Math.floor((a + 11 * h + 22 * l) / 451);
      const monthE = Math.floor((h + l - 7 * m + 114) / 31);
      const dayE = ((h + l - 7 * m + 114) % 31) + 1;
      
      const easterDate = new Date(year, monthE - 1, dayE);
      easterDate.setHours(0, 0, 0, 0);
      const easterTime = easterDate.getTime();

      const ONE_DAY = 24 * 60 * 60 * 1000;

      // Datas móveis liturgicamente referenciadas
      const ashWednesdayTime = easterTime - 46 * ONE_DAY;
      const holyThursdayTime = easterTime - 3 * ONE_DAY;
      const goodFridayTime = easterTime - 2 * ONE_DAY;
      const HolySaturdayTime = easterTime - 1 * ONE_DAY;
      const pentecostTime = easterTime + 49 * ONE_DAY;
      const corpusChristiTime = easterTime + 60 * ONE_DAY;

      // Advento e Natal do ano corrente
      const christmas = new Date(year, 11, 25);
      christmas.setHours(0, 0, 0, 0);
      const christmasTime = christmas.getTime();

      const christmasDay = christmas.getDay();
      const daysToSubtract = (christmasDay === 0 ? 7 : christmasDay) + 21;
      const adventStartDate = new Date(year, 11, 25 - daysToSubtract);
      adventStartDate.setHours(0, 0, 0, 0);
      const adventStartTime = adventStartDate.getTime();

      // Fim do tempo do Natal (geralmente Epifania / Batismo do Senhor, simplificado para 13 de Janeiro)
      const endOfChristmasDate = new Date(year, 0, 13);
      endOfChristmasDate.setHours(0, 0, 0, 0);
      const endOfChristmasTime = endOfChristmasDate.getTime();

      // Fim do tempo de Natal do ano anterior, caso estejamos em Janeiro
      const endOfPrevChristmasTime = new Date(year, 0, 13).getTime();

      // 1. Quaresma (Quarta-feira de Cinzas até Quarta-feira Santa, roxo/violeta)
      if (targetTime >= ashWednesdayTime && targetTime < holyThursdayTime) {
        return { color: '#8b5cf6', label: 'Quaresma (Roxo)' };
      }

      // 2. Sexta-feira Santa (Vermelho)
      if (targetTime === goodFridayTime) {
        return { color: '#ef4444', label: 'Sexta-feira Santa (Vermelho)' };
      }

      // 3. Tríduo Pascal (Quinta-feira Santa e Sábado de Aleluia, Branco)
      if (targetTime === holyThursdayTime || targetTime === HolySaturdayTime) {
        return { color: '#f59e0b', label: 'Tríduo Pascal (Branco)' };
      }

      // 4. Tempo Pascal (Páscoa até o Sábado antes de Pentecostes, Branco)
      if (targetTime >= easterTime && targetTime < pentecostTime) {
        return { color: '#f59e0b', label: 'Tempo Pascal (Branco)' };
      }

      // 5. Pentecostes (Vermelho)
      if (targetTime === pentecostTime) {
        return { color: '#ef4444', label: 'Pentecostes (Vermelho)' };
      }

      // 6. Corpus Christi (Branco)
      if (targetTime === corpusChristiTime) {
        return { color: '#f59e0b', label: 'Corpus Christi (Branco)' };
      }

      // 7. Advento (Início do Advento até 24 de Dezembro, Roxo)
      if (targetTime >= adventStartTime && targetTime < christmasTime) {
        return { color: '#8b5cf6', label: 'Advento (Roxo)' };
      }

      // 8. Natal (25 de Dezembro até o Batismo do Senhor em Janeiro do ano seguinte, Branco)
      if (targetTime >= christmasTime || (targetTime <= endOfPrevChristmasTime)) {
        return { color: '#f59e0b', label: 'Tempo do Natal (Branco)' };
      }

      // 9. Tempo Comum (Verde)
      return { color: '#10b981', label: 'Tempo Comum (Verde)' };
    } catch (e) {
      console.error(e);
    }
    return { color: '#10b981', label: 'Tempo Comum' };
  };

  const renderCalendarLegend = () => (
    <div className="mt-8 pt-6 border-t border-slate-100 space-y-4">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-1.5 h-4 bg-slate-400 rounded-full" />
        <h5 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">Legenda do Calendário e Referências</h5>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Coluna 1: Status de Aula */}
        <div className="space-y-3 bg-slate-50/40 p-4 border border-slate-100 rounded-lg">
          <h6 className="text-[9px] font-extrabold text-slate-700 uppercase tracking-widest pb-1 border-b border-slate-200">
            Estrutura & Status de Aula
          </h6>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 flex items-center justify-center bg-sky-50 border border-sky-100 text-sky-800 font-bold text-[9px] shadow-sm shrink-0">
                Q
              </div>
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Turmas de Quarta-feira</span>
                <span className="text-slate-400 text-[9px] font-medium">Fundo azul claro</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 flex items-center justify-center bg-amber-50 border border-amber-100 text-amber-800 font-bold text-[9px] shadow-sm shrink-0">
                Q
              </div>
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Turmas de Quinta-feira</span>
                <span className="text-slate-400 text-[9px] font-medium">Fundo laranja/âmbar claro</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 flex items-center justify-center bg-white border border-slate-200 text-slate-700 font-bold text-[9px] relative shadow-sm overflow-hidden shrink-0">
                X
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10 select-none">
                  <svg className="w-full h-full stroke-rose-500/55" viewBox="0 0 100 100" preserveAspectRatio="none">
                    <line x1="15" y1="15" x2="85" y2="85" strokeWidth="6" strokeLinecap="round" />
                    <line x1="85" y1="15" x2="15" y2="85" strokeWidth="6" strokeLinecap="round" />
                  </svg>
                </div>
              </div>
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Aula Cancelada / Suspensa</span>
                <span className="text-slate-400 text-[9px] font-medium">Marcada com "X" (mantém os dados)</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 flex items-center justify-center bg-slate-50 border border-slate-100 text-slate-600 font-bold text-[10px] shadow-sm shrink-0">
                A
              </div>
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Aula Abonada / Dispensa / Recesso</span>
                <span className="text-slate-400 text-[9px] font-medium">Fundo cinza e texto cinza dão destaque neutro</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 bg-red-50 text-red-600 border border-red-100 bg-stripes-red flex items-center justify-center text-[10px] font-extrabold shadow-sm shrink-0">
                F
              </div>
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Feriados Principais / Nacionais</span>
                <span className="text-slate-400 text-[9px] font-medium">Listrado vermelho com destaque claro</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 bg-orange-50 text-orange-600 border border-orange-100 flex items-center justify-center text-[10px] font-extrabold shadow-sm shrink-0">
                P
              </div>
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Período de Avaliação / Exames</span>
                <span className="text-slate-400 text-[9px] font-medium">Identificado por alertas laranja-pêssego</span>
              </div>
            </div>
          </div>
        </div>

        {/* Coluna 2: Anos Litúrgicos Católicos */}
        <div className="space-y-3 bg-slate-50/40 p-4 border border-slate-100 rounded-lg">
          <h6 className="text-[9px] font-extrabold text-slate-700 uppercase tracking-widest pb-1 border-b border-slate-200">
            Contornos do Ano Litúrgico (Passar Mouse ou Visualizar Dia)
          </h6>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-lg border-[2px] border-[#10b981] bg-white shrink-0 shadow-sm" />
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Tempo Comum (Verde)</span>
                <span className="text-slate-400 text-[9px] font-medium">Esperança, maturidade e caminhada da Igreja</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-lg border-[2px] border-[#8b5cf6] bg-white shrink-0 shadow-sm" />
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Quaresma / Advento (Roxo)</span>
                <span className="text-slate-400 text-[9px] font-medium">Preparação espiritual, conversão e expectativa</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-lg border-[2px] border-[#f59e0b] bg-white shrink-0 shadow-sm" />
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Natal / Páscoa / Corpus Christi (Branco)</span>
                <span className="text-slate-400 text-[9px] font-medium">Glória divina, comemoração e Ressurreição</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-4 h-4 rounded-lg border-[2px] border-[#ef4444] bg-white shrink-0 shadow-sm" />
              <div className="text-[10px]">
                <span className="font-bold text-slate-700 block">Sexta-feira da Paixão / Pentecostes (Vermelho)</span>
                <span className="text-slate-400 text-[9px] font-medium">Martírio, fogo do Espírito Santo e amor extremo</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const [currentDate, setCurrentDate] = useState(new Date());
  const [showStats, setShowStats] = useState<boolean>(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get('view');
  const [viewMode, setViewMode] = useState<'year' | 'list' | 'month' | 'management' | 'annual'>('month');
  const [activeTab, setActiveTab] = useState<'calendar' | 'record'>('calendar');

  useEffect(() => {
    if (viewParam === 'management') {
      setViewMode('management');
      setActiveTab('record');
      setShowSettings(false);
    } else if (viewParam === 'year') {
      setViewMode('year');
      setActiveTab('calendar');
      setShowSettings(false);
    } else if (viewParam === 'list') {
      setViewMode('list');
      setActiveTab('calendar');
      setShowSettings(false);
    } else if (viewParam === 'reports') {
      setViewMode('month');
      setActiveTab('calendar');
      setShowSettings(false);
      setShowPrintOptions(true);
    } else if (viewParam === 'parameters') {
      setViewMode('month');
      setActiveTab('calendar');
      setShowSettings(true);
    } else if (viewParam === 'annual') {
      setViewMode('annual');
      setActiveTab('calendar');
      setShowSettings(false);
    } else if (viewParam === 'habilitation') {
      setViewMode('month');
      setActiveTab('calendar');
      setShowSettings(false);
      setShowHabilitation(true);
    } else {
      setViewMode('month');
      setActiveTab('calendar');
      setShowSettings(false);
    }
  }, [viewParam]);
  const [inspectingClassId, setInspectingClassId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showHabilitation, setShowHabilitation] = useState(false);
  const [editingDayIndex, setEditingDayIndex] = useState<number>(1);
  const [selectedWeekdayDetail, setSelectedWeekdayDetail] = useState<number | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    id?: string;
    title: string;
    message: React.ReactNode;
    action: () => Promise<void>;
    type: 'danger' | 'info';
  } | null>(null);
  const [selectedDaysToDelete, setSelectedDaysToDelete] = useState<number[]>([1, 2, 3, 4, 5]);
  const [isClassDeletionMode, setIsClassDeletionMode] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'title'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [showPrintOptions, setShowPrintOptions] = useState(false);
  const [showInlineDaysReport, setShowInlineDaysReport] = useState(false);
  const [printType, setPrintType] = useState<'class_schedule' | 'days_and_months' | 'days_consolidated' | 'days_detailed' | 'holiday_list' | 'annual_poster' | 'monthly_grid' | null>(null);
  const [printFilters, setPrintFilters] = useState({
    class_id: 'all',
    weekday: 'all' as number | 'all',
    month: 'all' as number | 'all'
  });
  
  const [academicSettings, setAcademicSettings] = useState<AcademicSettings>({
    term1_start: '',
    term1_end: '',
    term2_start: '',
    term2_end: '',
    class_weekdays: [3], 
    weekday_titles: { 3: 'Aula, Classe(s) Turma(s) de Quarta-feira' },
    target_class_ids: []
  });

  const dayColors = [
    'text-slate-600',   // Dom
    'text-slate-800',     // Seg
    'text-slate-800',  // Ter
    'text-emerald-600', // Qua
    'text-yellow-500',  // Qui
    'text-rose-600',     // Sex
    'text-violet-600'  // Sáb
  ];

  const dayBgColors = [
    'bg-slate-50',
    'bg-slate-50',
    'bg-slate-50',
    'bg-emerald-50',
    'bg-yellow-50',
    'bg-rose-50',
    'bg-violet-50'
  ];

  const dayActiveColors = [
    'bg-slate-600 text-white border-slate-600 shadow-slate-100',
    'bg-slate-800 text-white border-blue-600 shadow-none',
    'bg-slate-800 text-white border-indigo-600 shadow-none',
    'bg-emerald-600 text-white border-emerald-600 shadow-emerald-100',
    'bg-yellow-300 text-slate-800 border-yellow-300 shadow-yellow-100',
    'bg-rose-600 text-white border-rose-600 shadow-rose-100',
    'bg-violet-600 text-white border-violet-600 shadow-violet-100'
  ];

  // Helper para identificar semanas únicas
  const getWeekId = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    d.setHours(0,0,0,0);
    // Ajuste para encontrar a quinta-feira da mesma semana (ISO 8601)
    d.setDate(d.getDate() + 4 - (d.getDay() || 7));
    const yearStart = new Date(d.getFullYear(), 0, 1);
    const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return `${d.getFullYear()}-W${weekNo}`;
  };

  const [settingsForm, setSettingsForm] = useState<AcademicSettings>({
    term1_start: '',
    term1_end: '',
    term2_start: '',
    term2_end: '',
    class_weekdays: [3],
    weekday_titles: { 3: 'Aula, Classe(s) Turma(s) de Quarta-feira' },
    target_class_ids: []
  });

  const [activeStep, setActiveStep] = useState(1);

  // Memoize settings loading to prevent loops
  const [lastLoadedKey, setLastLoadedKey] = useState('');

  const summarizeClassesByCourse = (
    classItems: Class[], 
    subjectsList: Subject[] = [], 
    eventSubjectId?: string
  ): string => {
    if (!classItems || classItems.length === 0) {
      if (eventSubjectId) {
        const s = subjectsList.find(sub => sub.id === eventSubjectId);
        if (s) {
          const matchedCourse = courses.find(c => 
            (c.name && s.name.toLowerCase().includes(c.name.toLowerCase())) ||
            (c.code && s.code && s.code.toLowerCase().includes(c.code.toLowerCase()))
          );
          if (matchedCourse) return matchedCourse.name;
          return s.name;
        }
      }
      return '';
    }

    const courseNames = new Set<string>();

    classItems.forEach(cls => {
      // 1. Direct course field on class if present
      if (cls.course && cls.course.trim()) {
        const courseTrimmed = cls.course.trim();
        const matched = courses.find(c => 
          c.name.toLowerCase() === courseTrimmed.toLowerCase() || 
          (c.code && c.code.toLowerCase() === courseTrimmed.toLowerCase())
        );
        courseNames.add(matched ? matched.name : courseTrimmed);
        return;
      }

      // 2. Detect course using helper and registered courses
      const detected = detectCourseFromClass(cls, courses);
      if (detected) {
        courseNames.add(detected);
        return;
      }

      // 3. Fallback: clean class name to course title
      if (cls.name) {
        const cleanName = cls.name
          .replace(/\s*\b(19|20)\d{2}\b/gi, '')
          .replace(/\s*-\s*\d+.*$/i, '')
          .replace(/\s*\(.*?\)/gi, '')
          .replace(/\s*Turma\s*[A-Z0-9]*/gi, '')
          .replace(/\s*Semestre\s*[1-2]/gi, '')
          .replace(/\s*Ano\s*[1-9]/gi, '')
          .trim();
        if (cleanName) {
          courseNames.add(cleanName);
        } else {
          courseNames.add(cls.name.trim());
        }
      }
    });

    if (courseNames.size === 0 && eventSubjectId) {
      const s = subjectsList.find(sub => sub.id === eventSubjectId);
      if (s) courseNames.add(s.name);
    }

    return Array.from(courseNames).join(', ');
  };

  const summarizeClassesByDiscipline = summarizeClassesByCourse;

  const getWeekdayDataForDoc = (i: number, parsedDoc: AcademicSettings, currentEventsList?: CalendarEvent[]) => {
    const activeEvents = currentEventsList || events || [];
    const docWeekdays = normalizeClassWeekdays(parsedDoc.class_weekdays, []);
    const isRegisteredInWeekdays = docWeekdays.includes(i);
      
    const classesFromSettings = (parsedDoc.weekday_classes || {})[i] || 
      (parsedDoc.weekday_classes || {})[String(i)] || [];
      
    const classesFromEvents = activeEvents
      .filter(e => {
        if (!e.start_date) return false;
        const d = new Date(e.start_date + 'T00:00:00');
        const isAuto = e.type === 'class_day';
        return isAuto && d.getDay() === i && e.class_id;
      })
      .map(e => e.class_id!);

    const dayMap: Record<string, number> = {
      'Domingo': 0, 'Segunda': 1, 'Terça': 2, 'Quarta': 3, 'Quinta': 4, 'Sexta': 5, 'Sábado': 6,
      'domingo': 0, 'segunda': 1, 'terça': 2, 'quarta': 3, 'quinta': 4, 'sexta': 5, 'sábado': 6,
      'Segunda-feira': 1, 'Terça-feira': 2, 'Quarta-feira': 3, 'Quinta-feira': 4, 'Sexta-feira': 5, 'Sábado-feira': 6,
      'segunda-feira': 1, 'terça-feira': 2, 'quarta-feira': 3, 'quinta-feira': 4, 'sexta-feira': 5,
      'Sabado': 6, 'sabado': 6
    };

    const classesFromClassMetadata = (classes || [])
      .filter(c => {
        let rawDays: any = c.days_of_week;
        if (typeof rawDays === 'string') {
          try {
            rawDays = JSON.parse(rawDays);
          } catch (e) {
            rawDays = rawDays.split(',').map((s: string) => s.trim());
          }
        }

        let targetWeekdays: number[] = [];
        if (Array.isArray(rawDays) && rawDays.length > 0) {
          targetWeekdays = rawDays
            .map((d: string) => {
              if (dayMap[d] !== undefined) return dayMap[d];
              const normalized = d.charAt(0).toUpperCase() + d.slice(1).toLowerCase();
              return dayMap[normalized];
            })
            .filter((d: number | undefined) => d !== undefined);
        } else if (c.name) {
          const lowerName = c.name.toLowerCase();
          if (lowerName.includes('domingo')) targetWeekdays.push(0);
          if (lowerName.includes('segunda') || lowerName.includes('2ª')) targetWeekdays.push(1);
          if (lowerName.includes('terça') || lowerName.includes('terca') || lowerName.includes('3ª')) targetWeekdays.push(2);
          if (lowerName.includes('quarta') || lowerName.includes('4ª')) targetWeekdays.push(3);
          if (lowerName.includes('quinta') || lowerName.includes('5ª')) targetWeekdays.push(4);
          if (lowerName.includes('sexta') || lowerName.includes('6ª')) targetWeekdays.push(5);
          if (lowerName.includes('sábado') || lowerName.includes('sabado') || lowerName.includes('sáb') || lowerName.includes('sab')) targetWeekdays.push(6);
        }
        return targetWeekdays.includes(i);
      })
      .map(c => c.id);
      
    let uniqueClassIds = [];
    if (isRegisteredInWeekdays) {
      uniqueClassIds = classesFromSettings;
    } else {
      uniqueClassIds = [...new Set([...classesFromEvents, ...classesFromClassMetadata])];
    }
    
    // Fallback to top-level target_class_ids if day matches and no specific weekday classes exist across the document
    const hasAnyWeekdayClassesMapped = Object.keys(parsedDoc.weekday_classes || {}).some(
      k => Array.isArray(parsedDoc.weekday_classes[k]) && parsedDoc.weekday_classes[k].length > 0
    );
    if (uniqueClassIds.length === 0 && isRegisteredInWeekdays && !hasAnyWeekdayClassesMapped && parsedDoc.target_class_ids && parsedDoc.target_class_ids.length > 0) {
      uniqueClassIds = parsedDoc.target_class_ids;
    }
    
    const hasAnySavedInfo = isRegisteredInWeekdays;
    
    let title = '';
    if (hasAnySavedInfo) {
      title = (parsedDoc.weekday_titles || {})[i] || (parsedDoc.weekday_titles || {})[String(i)] || '';
    }

    if (title && title.includes('undefined')) {
      const weekdayName = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][Number(i)];
      title = title.replace('undefined', weekdayName || '');
    }

    // Self-healing: if title matches a term boundary label like Término/Início do Semestre/Ano Letivo, discard it and regenerate
    if (title) {
      const termTitles = ["Início do 1º", "Término do 1º", "Início do 2º", "Término do Ano Letivo", "Início do 1º Semestre", "Término do 1º Semestre", "Início do 2º Semestre"];
      if (termTitles.some(t => title.startsWith(t))) {
        title = '';
      }
    }
    
    if (!title) {
      const titleFromEvent = activeEvents.find(e => {
        if (!e.start_date) return false;
        const d = new Date(e.start_date + 'T00:00:00');
        const isAuto = e.type === 'class_day';
        return isAuto && d.getDay() === i && e.title;
      })?.title;
      
      if (titleFromEvent) {
        title = titleFromEvent.split(' - ')[0];
      } else {
        const weekdayName = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][Number(i)];
        title = `Aula, Classe(s) Turma(s) de ${weekdayName}`;
      }
    }
    
    return {
      hasAnySavedInfo,
      classIds: uniqueClassIds,
      title
    };
  };

  const getWeekdayData = (i: number) => {
    return getWeekdayDataForDoc(i, academicSettings);
  };

  const inferTermsForWeekday = (
    day: number,
    eventsList: CalendarEvent[],
    rootTerms: { term1_start?: string; term1_end?: string; term2_start?: string; term2_end?: string } = {}
  ) => {
    // 1. Events on this specific weekday
    const dayEvents = (eventsList || []).filter(e => {
      if (!e.start_date) return false;
      const d = new Date(e.start_date + 'T00:00:00');
      return d.getDay() === day;
    });

    const isTerm1Start = (e: CalendarEvent) => (e.type === 'start_term' || e.title?.toLowerCase().includes('início') || e.title?.toLowerCase().includes('inicio')) && (e.title?.includes('1º') || e.title?.includes('1o') || e.title?.includes('1°'));
    const isTerm1End = (e: CalendarEvent) => (e.type === 'end_term' || e.title?.toLowerCase().includes('término') || e.title?.toLowerCase().includes('termino')) && (e.title?.includes('1º') || e.title?.includes('1o') || e.title?.includes('1°'));
    const isTerm2Start = (e: CalendarEvent) => (e.type === 'start_term' || e.title?.toLowerCase().includes('início') || e.title?.toLowerCase().includes('inicio')) && (e.title?.includes('2º') || e.title?.includes('2o') || e.title?.includes('2°'));
    const isTerm2End = (e: CalendarEvent) => (e.type === 'end_term' || e.title?.toLowerCase().includes('término') || e.title?.toLowerCase().includes('termino')) && (e.title?.includes('2º') || e.title?.includes('2o') || e.title?.includes('2°') || e.title?.toLowerCase().includes('ano letivo'));

    const t1s = dayEvents.find(isTerm1Start);
    const t1e = dayEvents.find(isTerm1End);
    const t2s = dayEvents.find(isTerm2Start);
    const t2e = dayEvents.find(isTerm2End);

    // 2. Global term boundary events across all calendar events
    const gT1s = (eventsList || []).find(isTerm1Start);
    const gT1e = (eventsList || []).find(isTerm1End);
    const gT2s = (eventsList || []).find(isTerm2Start);
    const gT2e = (eventsList || []).find(isTerm2End);

    // 3. First and last class days if term events are not explicit
    let firstClassSem1 = '';
    let lastClassSem1 = '';
    let firstClassSem2 = '';
    let lastClassSem2 = '';

    const classDaysThisWeekday = dayEvents
      .filter(e => e.type === 'class_day' && e.start_date)
      .map(e => e.start_date)
      .sort();

    if (classDaysThisWeekday.length > 0) {
      const sem1Classes = classDaysThisWeekday.filter(d => {
        const month = parseInt(d.split('-')[1], 10);
        return month <= 7;
      });
      const sem2Classes = classDaysThisWeekday.filter(d => {
        const month = parseInt(d.split('-')[1], 10);
        return month >= 8;
      });

      if (sem1Classes.length > 0) {
        firstClassSem1 = sem1Classes[0];
        lastClassSem1 = sem1Classes[sem1Classes.length - 1];
      }
      if (sem2Classes.length > 0) {
        firstClassSem2 = sem2Classes[0];
        lastClassSem2 = sem2Classes[sem2Classes.length - 1];
      }
    }

    return {
      term1_start: t1s?.start_date || rootTerms.term1_start || gT1s?.start_date || firstClassSem1 || '',
      term1_end: t1e?.start_date || rootTerms.term1_end || gT1e?.start_date || lastClassSem1 || '',
      term2_start: t2s?.start_date || rootTerms.term2_start || gT2s?.start_date || firstClassSem2 || '',
      term2_end: t2e?.start_date || rootTerms.term2_end || gT2e?.start_date || lastClassSem2 || '',
    };
  };

  // Estados para Gestão de Parâmetros por Unidade/Polo ou Matriz
  const [settingsTargetUnitId, setSettingsTargetUnitId] = useState<string>('matriz');
  const [allAcademicSettingsList, setAllAcademicSettingsList] = useState<any[]>([]);
  const [isTargetCustom, setIsTargetCustom] = useState<boolean>(false);
  const [matrizBaselineSettings, setMatrizBaselineSettings] = useState<AcademicSettings | null>(null);

  const loadSettings = async (targetId?: string) => {
    try {
      const activeTargetId = targetId || 'current';
      const data = await fetchById('academic_settings', activeTargetId);
      const isCustomFound = !!data;
      const freshEvents = await fetchAll('calendar_events', '*', 'start_date');
      if (freshEvents) {
        setEvents(freshEvents);
      }
      
      // Load local storage exclusively for this unit/settings key (never inherit Matriz)
      let localData: any = {};
      try {
        const stored = localStorage.getItem(`academic_settings_${activeTargetId}`)
          || (activeTargetId.startsWith('academic_settings_') ? localStorage.getItem(activeTargetId) : null);
        if (stored) {
          localData = JSON.parse(stored);
        }
      } catch (locErr) {
        console.warn("Erro ao buscar academic_settings do localStorage", locErr);
      }

      if (data || localData.id) {
        const mergedData = {
          ...localData,
          ...(data || {})
        };

        const activeWeekdays = normalizeClassWeekdays(
          mergedData.class_weekdays ?? data?.class_weekdays ?? localData.class_weekdays,
          [3]
        );

        const existingTerms = {
          ...(localData.weekday_terms || {}),
          ...(mergedData.weekday_terms || {})
        };
        // Expurga qualquer registro indevido de Domingo
        delete existingTerms[0];
        delete existingTerms['0'];

        // Apenas dias ativos em activeWeekdays (e estritamente de Segunda a Sábado) são enriquecidos
        const enrichedWeekdayTerms: Record<number, any> = { ...existingTerms };
        const allRelevantDays = new Set<number>(activeWeekdays.length > 0 ? activeWeekdays : [3]);

        allRelevantDays.forEach(day => {
          if (day < 1 || day > 6) return;
          const currentDayTerms = enrichedWeekdayTerms[day] || enrichedWeekdayTerms[String(day)] || {};
          const inferred = inferTermsForWeekday(day, freshEvents || [], mergedData);
          
          enrichedWeekdayTerms[day] = {
            term1_start: currentDayTerms.term1_start || inferred.term1_start || '',
            term1_end: currentDayTerms.term1_end || inferred.term1_end || '',
            term2_start: currentDayTerms.term2_start || inferred.term2_start || '',
            term2_end: currentDayTerms.term2_end || inferred.term2_end || '',
          };
        });

        // Limpeza cirúrgica de eventos indevidos criados no domingo no calendário
        const sundayAutoEventIds = (freshEvents || []).filter(e => {
          if (e.start_date && (e.type === 'class_day' || e.description?.toLowerCase().includes('cronograma automático'))) {
            const dt = new Date(e.start_date + 'T00:00:00');
            return dt.getDay() === 0;
          }
          return false;
        }).map(e => e.id).filter(Boolean);

        if (sundayAutoEventIds.length > 0) {
          deleteQuery('calendar_events', [{ field: 'id', operator: 'in', value: sundayAutoEventIds }]).catch(console.warn);
          setEvents(prev => prev.filter(e => !sundayAutoEventIds.includes(e.id)));
        }

        const parsed = sanitizeAcademicSettings({
          ...mergedData,
          term1_start: mergedData.term1_start || '',
          term1_end: mergedData.term1_end || '',
          term2_start: mergedData.term2_start || '',
          term2_end: mergedData.term2_end || '',
          class_weekdays: activeWeekdays.length > 0 ? activeWeekdays : [3],
          weekday_titles: mergedData.weekday_titles || localData.weekday_titles || {},
          target_class_ids: Array.isArray(mergedData.target_class_ids) ? mergedData.target_class_ids : [],
          weekday_classes: mergedData.weekday_classes || localData.weekday_classes || {},
          weekday_terms: enrichedWeekdayTerms
        });

        try {
          localStorage.setItem(`academic_settings_${activeTargetId}`, JSON.stringify(parsed));
          if (activeTargetId === 'current') {
            localStorage.setItem('academic_settings_current', JSON.stringify(parsed));
          }
        } catch {}

        const activeScreenSettingsId = getSettingsDocIdForUnit(selectedUnitId);
        if (activeTargetId === 'current') {
          setMatrizBaselineSettings(parsed);
        }
        if (activeTargetId === activeScreenSettingsId) {
          setAcademicSettings(parsed);
        }

        const defaultDay = activeWeekdays.length > 0 ? activeWeekdays[0] : 3;
        const savedDefaultClasses = parsed.weekday_classes?.[defaultDay] || parsed.weekday_classes?.[String(defaultDay)];
        const defaultClassIds = Array.isArray(savedDefaultClasses)
          ? savedDefaultClasses
          : classes.filter(c => classMatchesWeekday(c, defaultDay)).map(c => c.id);

        setSettingsForm({
          ...parsed,
          target_class_ids: defaultClassIds
        });
        setEditingDayIndex(defaultDay);
        setSelectedWeekdayDetail(defaultDay);
        return { parsed, isCustomFound };
      } else {
        const derivedUnitId = activeTargetId.startsWith('academic_settings_')
          ? activeTargetId.replace('academic_settings_', '')
          : 'matriz';
        const emptyUnitSettings: AcademicSettings = sanitizeAcademicSettings({
          id: activeTargetId,
          unit_id: derivedUnitId,
          term1_start: '',
          term1_end: '',
          term2_start: '',
          term2_end: '',
          class_weekdays: [],
          weekday_titles: {},
          target_class_ids: [],
          weekday_classes: {},
          weekday_terms: {}
        });
        setSettingsForm(emptyUnitSettings);
        setEditingDayIndex(null);
        setSelectedWeekdayDetail(null);
        return { parsed: emptyUnitSettings, isCustomFound: false };
      }
    } catch (err) {
      console.error("Error loading settings:", err);
    }
  };

  const loadAllSettingsAndSelectUnit = async (targetUnitId: string) => {
    try {
      const allSettings = await fetchAll('academic_settings');
      const settingsArr = Array.isArray(allSettings) ? allSettings : [];
      setAllAcademicSettingsList(settingsArr);
      
      const matriz = settingsArr.find((s: any) => s && (s.id === 'current' || s.unit_id === 'matriz')) 
        || null;
      if (matriz) setMatrizBaselineSettings(matriz);

      await switchSettingsUnit(targetUnitId, settingsArr, matriz);
    } catch (err) {
      console.error("Erro ao carregar configurações de unidades:", err);
      await loadSettings(targetUnitId && targetUnitId !== 'matriz' && targetUnitId !== 'all' ? `academic_settings_${targetUnitId}` : 'current');
    }
  };

  const switchSettingsUnit = async (targetUnitId: string, customList?: any[], _defaultMatriz?: any) => {
    if (!canSwitchUnit && isRestricted && selectedUnitId && selectedUnitId !== 'all' && targetUnitId !== selectedUnitId) {
      return;
    }
    setSettingsTargetUnitId(targetUnitId);
    setEditingDayIndex(null);
    setSelectedWeekdayDetail(null);

    const list = customList || allAcademicSettingsList;
    const isMatriz = targetUnitId === 'matriz' || targetUnitId === 'all';
    
    if (isMatriz) {
      setIsTargetCustom(false);
      await loadSettings('current');
      return;
    }

    const targetId = `academic_settings_${targetUnitId}`;
    const customRecord = list.find((s: any) => s && (s.id === targetId || s.unit_id === targetUnitId));
    let hasLocalCustom = false;
    try {
      hasLocalCustom = !!localStorage.getItem(targetId) || !!localStorage.getItem(`academic_settings_${targetId}`);
    } catch {}

    const isCustom = !!customRecord || hasLocalCustom;
    setIsTargetCustom(isCustom);
    // Cada polo tem calendário independente — carrega exclusivamente o documento deste polo
    await loadSettings(targetId);
  };

  const handleEnableCustomForUnit = () => {
    setIsTargetCustom(true);
    if (matrizBaselineSettings) {
      setSettingsForm(prev => ({
        ...prev,
        term1_start: matrizBaselineSettings.term1_start || prev.term1_start,
        term1_end: matrizBaselineSettings.term1_end || prev.term1_end,
        term2_start: matrizBaselineSettings.term2_start || prev.term2_start,
        term2_end: matrizBaselineSettings.term2_end || prev.term2_end,
        class_weekdays: normalizeClassWeekdays(matrizBaselineSettings.class_weekdays ?? prev.class_weekdays, [3]),
        weekday_titles: { ...(matrizBaselineSettings.weekday_titles || prev.weekday_titles) },
        weekday_terms: { ...(matrizBaselineSettings.weekday_terms || prev.weekday_terms) },
      }));
    }
    setNotification({
      type: 'success',
      message: `Personalização ativada para ${getUnitName(settingsTargetUnitId)}. Defina os dias e datas exclusivos e clique em Salvar.`
    });
  };

  const handleCopyMatrizDates = () => {
    const base = matrizBaselineSettings || academicSettings;
    if (!base) return;
    setSettingsForm(prev => ({
      ...prev,
      term1_start: base.term1_start || prev.term1_start,
      term1_end: base.term1_end || prev.term1_end,
      term2_start: base.term2_start || prev.term2_start,
      term2_end: base.term2_end || prev.term2_end,
      weekday_terms: { ...(base.weekday_terms || {}) }
    }));
    setNotification({
      type: 'success',
      message: 'Datas semestrais copiadas da Matriz para este polo.'
    });
  };

  const handleResetToMatriz = async () => {
    if (settingsTargetUnitId === 'matriz') return;
    setConfirmModalConfig({
      id: 'reset_unit_to_matriz',
      type: 'danger',
      title: 'Restaurar Padrão da Matriz?',
      message: `Tem certeza que deseja remover as personalizações de ${getUnitName(settingsTargetUnitId)}? O polo voltará a herdar automaticamente os dias de aula e datas da Matriz.`,
      action: async () => {
        try {
          setIsSyncing(true);
          const targetId = `academic_settings_${settingsTargetUnitId}`;
          await deleteData('academic_settings', targetId);
          try {
            localStorage.removeItem(targetId);
            localStorage.removeItem(`academic_settings_${targetId}`);
            localStorage.removeItem(`academic_settings_${settingsTargetUnitId}`);
          } catch {}

          setAllAcademicSettingsList(prev => (prev || []).filter(s => s && s.id !== targetId && s.unit_id !== settingsTargetUnitId));
          window.dispatchEvent(new Event('academic-settings-updated'));
          window.dispatchEvent(new Event('units-updated'));

          setIsTargetCustom(false);
          await loadSettings('current');
          setNotification({
            type: 'success',
            message: `O polo ${getUnitName(settingsTargetUnitId)} agora está herdando o cronograma da Matriz.`
          });
        } catch (e) {
          console.error('Erro ao resetar para matriz:', e);
          setNotification({ type: 'err', message: 'Erro ao restaurar cronograma da Matriz.' });
        } finally {
          setIsSyncing(false);
        }
      }
    });
    setShowConfirmModal(true);
  };

  useEffect(() => {
    if (showSettings) {
      const initialTarget = (selectedUnitId && selectedUnitId !== 'all' && selectedUnitId !== 'matriz') 
        ? selectedUnitId 
        : 'matriz';
      setSettingsTargetUnitId(initialTarget);
      loadAllSettingsAndSelectUnit(initialTarget);
    }
  }, [showSettings, selectedUnitId]);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    start_date: '',
    end_date: '',
    type: 'class_day' as CalendarEvent['type'],
    class_id: '',
    subject_id: ''
  });

  const isFormChanged = useMemo(() => {
    if (!selectedEvent) {
      return formData.title.trim() !== '' && formData.start_date !== '';
    }

    const cleanEventTitle = selectedEvent.title
      .replace(/^Dia de Aula - /, '')
      .replace(/\s*\(\d+\s*turmas\)$/i, '')
      .split(' - ')[0]
      .trim();
      
    const originalDescription = selectedEvent.description || '';
    const originalStartDate = selectedEvent.start_date || '';
    const originalEndDate = selectedEvent.end_date || selectedEvent.start_date || '';
    const originalType = selectedEvent.type || 'class_day';
    const originalClassId = selectedEvent.class_id || '';
    const originalSubjectId = selectedEvent.subject_id || '';

    const currentDescription = formData.description || '';
    const currentEndDate = formData.end_date || formData.start_date || '';
    const currentClassId = formData.class_id || '';
    const currentSubjectId = formData.subject_id || '';

    const originalScope = (selectedEvent.class_id || selectedEvent.type === 'excused_class') ? 'specific' : 'all';

    return (
      formData.title.trim() !== cleanEventTitle ||
      currentDescription !== originalDescription ||
      formData.start_date !== originalStartDate ||
      currentEndDate !== originalEndDate ||
      formData.type !== originalType ||
      currentClassId !== originalClassId ||
      currentSubjectId !== originalSubjectId ||
      editScope !== originalScope
    );
  }, [formData, selectedEvent, editScope]);

  const fetchData = React.useCallback(async () => {
    try {
      const isMatrizOrAll = isMatrizUnitSelection(selectedUnitId);
      const targetSettingsId = getSettingsDocIdForUnit(selectedUnitId);

      const fetchResults = await Promise.allSettled([
        fetchAll('calendar_events', '*', 'start_date'),
        fetchQuery('classes', [{ field: 'status', operator: '==', value: 'Ativo' }]),
        fetchQuery('subjects', [{ field: 'status', operator: '==', value: 'Ativo' }]),
        fetchAll('academic_settings'),
        fetchAll('courses')
      ]);

      const rawEvents: CalendarEvent[] = fetchResults[0].status === 'fulfilled' ? fetchResults[0].value : [];
      
      // Strict deduplication of events in memory and background database cleanup of duplicate records
      const seenEventKeys = new Set<string>();
      const deduplicatedEvents: CalendarEvent[] = [];
      const duplicateIdsToDelete: string[] = [];

      (rawEvents || []).forEach(e => {
        if (!e.start_date || !e.type) return;
        if (String(e.title || '').startsWith('SISTEMA_')) return;
        const baseTitle = (e.title || '').split(' - ')[0].trim().toLowerCase();
        const eventUnitKey = (e.unit_id || 'matriz').toLowerCase();
        const key = `${e.start_date}_${e.type}_${e.class_id || 'all'}_${eventUnitKey}_${baseTitle}`;
        
        if (seenEventKeys.has(key)) {
          if (e.id) duplicateIdsToDelete.push(e.id);
        } else {
          seenEventKeys.add(key);
          deduplicatedEvents.push(e);
        }
      });

      if (duplicateIdsToDelete.length > 0) {
        deleteQuery('calendar_events', [{ field: 'id', operator: 'in', value: duplicateIdsToDelete }]).catch(err => {
          console.warn('Background cleanup of duplicate events:', err);
        });
      }

      const allRawClasses: Class[] = fetchResults[1].status === 'fulfilled' ? fetchResults[1].value : [];
      const classesData = (selectedUnitId && selectedUnitId !== 'all')
        ? allRawClasses.filter((c: any) => isItemInUnit(c.unit_id || (c as any).polo, selectedUnitId, activeUnits))
        : allRawClasses;

      const allRawSubjects: Subject[] = fetchResults[2].status === 'fulfilled' ? fetchResults[2].value : [];
      const subjectsData = (selectedUnitId && selectedUnitId !== 'all')
        ? allRawSubjects.filter((s: any) => !s.unit_id || s.unit_id === 'all' || isItemInUnit(s.unit_id, selectedUnitId, activeUnits))
        : allRawSubjects;

      const allSettingsList: any[] = fetchResults[3].status === 'fulfilled' && Array.isArray(fetchResults[3].value)
        ? fetchResults[3].value
        : [];
      if (allSettingsList.length > 0) {
        setAllAcademicSettingsList(allSettingsList);
        const matrizDoc = allSettingsList.find((s: any) => s && (s.id === 'current' || s.id === 'academic_settings_matriz'));
        if (matrizDoc) setMatrizBaselineSettings(matrizDoc);
      }

      // Resolve settings strictly for the active unit (Matriz -> 'current', other polo -> 'academic_settings_<unitId>')
      let settingsData: any = null;
      if (isMatrizOrAll) {
        settingsData =
          allSettingsList.find((s: any) => s && s.id === 'current')
          || allSettingsList.find((s: any) => s && s.id === 'academic_settings_matriz')
          || allSettingsList.find((s: any) => s && s.id === 'matriz')
          || allSettingsList.find((s: any) => s && s.id?.startsWith?.('academic_settings_') && s.unit_id === 'matriz')
          || null;
      } else {
        const selNorm = selectedUnitId.trim().toLowerCase();
        settingsData =
          allSettingsList.find((s: any) => s && s.id === targetSettingsId)
          || allSettingsList.find((s: any) => s && s.id === selectedUnitId)
          || allSettingsList.find((s: any) => s && s.id?.startsWith?.('academic_settings_') && s.unit_id && s.unit_id.toLowerCase() === selNorm)
          || null;
      }

      if (!settingsData) {
        settingsData = await fetchById('academic_settings', targetSettingsId).catch(() => null);
        if (!settingsData && isMatrizOrAll) {
          settingsData = await fetchById('academic_settings', 'academic_settings_matriz').catch(() => null);
        }
      }

      const coursesData = fetchResults[4].status === 'fulfilled' ? fetchResults[4].value : [];

      // Build mapping of class id to unit
      const classIdToUnitMap = new Map<string, string>();
      allRawClasses.forEach((c: any) => {
        if (c.id) classIdToUnitMap.set(c.id, c.unit_id || (c as any).polo || 'matriz');
      });

      // Filter events by active unit strictly
      const PUBLIC_HOLIDAY_TYPES = ['holiday', 'holiday_nac', 'holiday_est', 'holiday_mun'];
      const eventsData = (selectedUnitId && selectedUnitId !== 'all')
        ? deduplicatedEvents.filter((ev: CalendarEvent) => {
            // Direct event unit_id takes priority
            if (ev.unit_id) {
              return isItemInUnit(ev.unit_id, selectedUnitId, activeUnits);
            }
            // Associated class unit
            if (ev.class_id) {
              const classUnit = classIdToUnitMap.get(ev.class_id);
              return classUnit ? isItemInUnit(classUnit, selectedUnitId, activeUnits) : false;
            }
            // Only public civic holidays (nac/est/mun) without unit_id apply to all polos;
            // legacy untagged institutional events & class schedules belong solely to Matriz
            return PUBLIC_HOLIDAY_TYPES.includes(ev.type) || isMatrizOrAll;
          })
        : deduplicatedEvents;

      const sortedClasses = (classesData || []).sort((a: any, b: any) => {
        const extract = (s: string) => {
          const match = s.match(/\d+/);
          const yrStr = match ? match[0] : '0';
          let yr = parseInt(yrStr);
          if (yrStr.length === 2) yr += 2000;
          const name = s.replace(/\d+/, '').trim().toLowerCase();
          return { yr, name };
        };
        const infoA = extract(a.name || '');
        const infoB = extract(b.name || '');
        // Sort primarily by Year Descending
        if (infoA.yr !== infoB.yr) return infoB.yr - infoA.yr;
        // Then by Name
        return infoA.name.localeCompare(infoB.name);
      });

      setEvents(eventsData || []);
      setClasses(sortedClasses);
      setSubjects(subjectsData || []);
      setCourses(coursesData || []);
      
      const settingsObj = settingsData;
      
      // Load local storage strictly for the selected unit (never fallback to Matriz)
      let localData: any = {};
      try {
        const stored = isMatrizOrAll
          ? (
              localStorage.getItem('academic_settings_current')
              || localStorage.getItem('academic_settings_academic_settings_matriz')
              || localStorage.getItem('academic_settings_matriz')
            )
          : (
              localStorage.getItem(`academic_settings_${targetSettingsId}`)
              || localStorage.getItem(`academic_settings_${selectedUnitId}`)
              || localStorage.getItem(targetSettingsId)
            );
        if (stored) {
          localData = JSON.parse(stored);
        }
      } catch (locErr) {
        console.warn("Erro ao buscar academic_settings do localStorage", locErr);
      }

      if (settingsObj || localData.id) {
        const mergedData = {
          ...localData,
          ...(settingsObj || {})
        };

        const normalizedWeekdayTerms: Record<number | string, any> = {};
        if (mergedData.weekday_terms && typeof mergedData.weekday_terms === 'object') {
          Object.entries(mergedData.weekday_terms).forEach(([k, v]: [string, any]) => {
            if (k === '0' || !v || typeof v !== 'object') return;
            normalizedWeekdayTerms[k] = {
              term1_start: normalizeScheduleDate(v.term1_start || ''),
              term1_end: normalizeScheduleDate(v.term1_end || ''),
              term2_start: normalizeScheduleDate(v.term2_start || ''),
              term2_end: normalizeScheduleDate(v.term2_end || ''),
            };
          });
        }

        const mergedWithNormTerms = {
          ...mergedData,
          weekday_terms: normalizedWeekdayTerms
        };
        const rootFallbacks = deriveRootTermsWithFallback(mergedWithNormTerms);
        const resolvedWeekdays = normalizeClassWeekdays(mergedData.class_weekdays ?? mergedData.class_weekday, [3]);

        setAcademicSettings(sanitizeAcademicSettings({
          ...mergedData,
          term1_start: rootFallbacks.term1_start,
          term1_end: rootFallbacks.term1_end,
          term2_start: rootFallbacks.term2_start,
          term2_end: rootFallbacks.term2_end,
          target_class_ids: mergedData.target_class_ids || (mergedData.target_class_id ? [mergedData.target_class_id] : []),
          weekday_titles: mergedData.weekday_titles || { 3: 'Dia de Aula' },
          weekday_classes: mergedData.weekday_classes || {},
          weekday_terms: normalizedWeekdayTerms,
          class_weekdays: resolvedWeekdays
        }));
      } else {
        setAcademicSettings(sanitizeAcademicSettings({
          id: targetSettingsId,
          unit_id: isMatrizOrAll ? 'matriz' : selectedUnitId,
          term1_start: '',
          term1_end: '',
          term2_start: '',
          term2_end: '',
          target_class_id: '',
          target_class_ids: [],
          weekday_titles: {},
          weekday_classes: {},
          weekday_terms: {},
          class_weekdays: []
        }));
      }
      
      return {
        events: eventsData || [],
        classes: sortedClasses,
        subjects: subjectsData || [],
        settings: settingsData
      };
    } catch (error) {
      console.error('Error fetching calendar data:', error);
      return null;
    } finally {
      setLoading(false);
    }
  }, [selectedUnitId, activeUnits]);

  useEffect(() => {
    fetchData();
    const fetchInstitution = async () => {
      const inst = await getInstitutionSettings();
      if (inst) setInstitution(inst);
    };
    fetchInstitution();
  }, [fetchData]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input/textarea
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (viewMode === 'month') {
        if (e.key === 'ArrowLeft') prevMonth();
        if (e.key === 'ArrowRight') nextMonth();
      } else if (viewMode === 'year') {
        if (e.key === 'ArrowLeft') prevYear();
        if (e.key === 'ArrowRight') nextYear();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewMode]);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);
  const [syncMessage, setSyncMessage] = useState('');
  const [notification, setNotification] = useState<{ type: 'success' | 'err', message: string } | null>(null);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // Auto-sync feriados quando o administrador entra na página ou muda o ano
  const syncInProgress = React.useRef(false);

  useEffect(() => {
    if (canManageCalendar && !loading && !syncInProgress.current) {
      const currentYear = currentDate.getFullYear();
      const yearHolidays = events.filter(e => {
        const d = new Date(e.start_date + 'T00:00:00');
        const isHoliday = e.type === 'holiday' || e.type === 'holiday_nac' || e.type === 'holiday_est' || e.type === 'holiday_mun';
        return isHoliday && d.getFullYear() === currentYear;
      });
      
      // Se houver menos de 10 feriados, provável que falte sincronizar este ano
      if (yearHolidays.length < 10) {
        syncHolidays(true); 
      }
    }
  }, [canManageCalendar, loading, events.length, currentDate.getFullYear()]);

  const syncHolidays = async (silent = false) => {
    if (!userAuth || syncInProgress.current) return;
    syncInProgress.current = true;
    if (!silent) {
      setIsSyncing(true);
      setSyncProgress(20);
      setSyncMessage('Sincronizando feriados nacionais...');
    }
    try {
      const itemsToUpdate: any[] = [];
      let newCount = 0;
      let updatedCount = 0;
      const currentYear = currentDate.getFullYear();
      const dynamicHolidays = getHolidaysForYear(currentYear);

      const totalH = dynamicHolidays.length;
      for (let i = 0; i < totalH; i++) {
        const h = dynamicHolidays[i];
        if (!silent) {
          setSyncProgress(20 + Math.floor((i / totalH) * 40));
          setSyncMessage(`Verificando: ${h.title}`);
        }
        let description = 'Feriado Nacional';
        let type: CalendarEvent['type'] = 'holiday_nac';
        
        if (h.category === 'estadual') {
          description = 'Feriado Estadual';
          type = 'holiday_est';
        }
        if (h.category === 'municipal') {
          description = 'Feriado Municipal';
          type = 'holiday_mun';
        }

        // Check for existing holiday on this date OR with this title
        const existingEvent = events.find(e => 
          e.start_date === h.date && 
          (e.type?.includes('holiday') || e.title === h.title)
        );

        if (!existingEvent) {
          itemsToUpdate.push({
            title: h.title,
            start_date: h.date,
            end_date: h.date,
            type: type,
            description: description,
            user_id: userAuth.uid,
            created_at: new Date().toISOString()
          });
          newCount++;
        } else if (existingEvent.description !== description || existingEvent.title !== h.title || existingEvent.type !== type) {
          itemsToUpdate.push({
            id: existingEvent.id,
            title: h.title,
            start_date: h.date,
            end_date: h.date,
            type: type,
            description: description,
            updated_at: new Date().toISOString()
          });
          updatedCount++;
        }
      }

      if (itemsToUpdate.length > 0) {
        if (!silent) setSyncMessage('Salvando alterações...');
        await saveBatch('calendar_events', itemsToUpdate, 45000); // 45s timeout for batch
        if (!silent) setSyncProgress(90);
        await fetchData(); // Refresh events after sync
      }

      if (!silent) {
        setSyncProgress(100);
        if (itemsToUpdate.length > 0) {
          setNotification({ 
            type: 'success', 
            message: `Sincronização concluída! ${newCount} novos e ${updatedCount} atualizados.` 
          });
        }
      }
    } catch (error: any) {
      const isOfflineError = 
        (typeof window !== 'undefined' && !window.navigator.onLine) || 
        error?.message?.toLowerCase().includes('offline') || 
        error?.message?.toLowerCase().includes('failed to fetch') || 
        error?.message?.toLowerCase().includes('network error');

      if (isOfflineError) {
        console.warn("Dispositivo offline ao sincronizar feriados (Ignorado):", error?.message || error);
      } else {
        console.error("Error syncing holidays:", error);
      }
      if (!silent) setNotification({ type: 'err', message: 'Erro ao sincronizar feriados.' });
    } finally {
      syncInProgress.current = false;
      if (!silent) {
        setTimeout(() => {
          setIsSyncing(false);
          setSyncProgress(0);
        }, 500);
      }
    }
  };


  const clearClassDays = async (days?: number[]) => {
    if (!canManageCalendar) return;
    if (!canDelete) {
      setNotification({ type: 'err', message: 'Ação não permitida: O perfil de Assistente é vedado de excluir registros.' });
      return;
    }
    
    if (!days) {
      if (selectedWeekdayDetail !== null) {
        setConfirmModalConfig({
          id: 'clear_classes_single',
          title: "Excluir Registros",
          message: (
            <span>
              Atenção: este procedimento irá excluir todos os registros de dia aula gerados para{" "}
              <span className="mx-1 px-3 py-1 bg-indigo-600 text-white font-sans font-bold text-[10px] uppercase tracking-wider inline-block select-all rounded-lg shadow-sm animate-pulse">
                {['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][selectedWeekdayDetail]}
              </span>{" "}
              no calendário. Aulas canceladas e abonadas neste dia também serão excluídas do sistema.
            </span>
          ),
          type: 'danger',
          action: async () => {
            await clearClassDays([selectedWeekdayDetail]);
          }
        });
        setShowConfirmModal(true);
        return;
      }
      
      // No weekday has been selected
      setNotification({
        type: 'err',
        message: 'Por favor, selecione um dia da semana no painel (DOM, SEG, TER, etc.) para excluir seus registros.'
      });
      setConfirmModalConfig({
        id: 'no_weekday_selected',
        title: "Selecionar Dia Obrigatório",
        message: "Por favor, selecione primeiro um dia de aula no painel de ajustes (entre Domingo e Sábado) para poder executar a exclusão dos registros das aulas associadas.",
        type: 'info',
        action: async () => {
          setShowConfirmModal(false);
        }
      });
      setShowConfirmModal(true);
      return;
    }

    setShowConfirmModal(false);
    setIsClassDeletionMode(false);
    setIsSyncing(true);
    setSyncProgress(5);
    setSyncMessage('Iniciando limpeza seletiva...');

    try {
      setSyncProgress(15);
      setSyncMessage('Analisando registros (Passo 1/2)...');
      
      const freshData = await fetchData();
      const allCurrentEvents = freshData?.events || [];
      
      const toDelete = allCurrentEvents.filter(e => {
        const desc = (e.description || '').toLowerCase();
        const title = (e.title || '').toLowerCase();
        const type = e.type;
        
        const isTargetType = ['class_day', 'cancelled_class', 'excused_class', 'start_term', 'end_term'].includes(type) || 
                            title.includes('dia de aula') || 
                            desc.includes('cronograma automático');

        if (!isTargetType) return false;

        const isManualHoliday = type.includes('holiday') && !desc.includes('cronograma automático');
        if (isManualHoliday) return false;

        if (selectedUnitId && selectedUnitId !== 'all') {
          const evUnit = e.unit_id || (e.class_id ? classes.find(c => c.id === e.class_id)?.unit_id : undefined) || 'matriz';
          if (!isItemInUnit(evUnit, selectedUnitId, activeUnits)) return false;
        }

        const eventDate = new Date(e.start_date + 'T12:00:00');
        const weekday = eventDate.getDay();
        
        return days.includes(weekday);
      });

      if (toDelete.length > 0) {
        setSyncProgress(40);
        setSyncMessage(`Excluindo ${toDelete.length} registros...`);
        
        const batchSize = 100;
        for (let i = 0; i < toDelete.length; i += batchSize) {
          const chunk = toDelete.slice(i, i + batchSize);
          const ids = chunk.map(item => item.id);
          await deleteQuery('calendar_events', [{ field: 'id', operator: 'in', value: ids }]);
          setSyncProgress(40 + Math.floor((i / toDelete.length) * 50));
        }
      }

      setSyncProgress(95);
      setSyncMessage('Atualizando calendário...');
      await fetchData();
      
      setSyncProgress(100);
      setNotification({ type: 'success', message: 'Cronograma removido com sucesso para os dias selecionados.' });
    } catch (error) {
      console.error("Erro na limpeza:", error);
      setNotification({ type: 'err', message: 'Houve um problema na exclusão. Tente novamente.' });
    } finally {
      setTimeout(() => {
        setIsSyncing(false);
        setSyncProgress(0);
        setSyncMessage('');
      }, 1000);
    }
  };

  const generateClassDays = async (customSettings?: any) => {
    if (!userAuth) return;
    setIsSyncing(true);
    setSyncProgress(5);
    setSyncMessage('Preparando geração do cronograma...');
    
    const settings = customSettings || academicSettings;
    
    try {
      setSyncProgress(15);
      setSyncMessage('Sincronizando base de feriados...');
      // First, ensure holidays are up to date for the current year
      await syncHolidays(true);

      setSyncProgress(25);
      setSyncMessage('Limpando registros anteriores...');
      // --- SURGICAL CLEAR: Scope strictly to the unit being saved/generated ---
      const rawUnitCandidate = settings?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');
      const isMatrizTarget = isMatrizUnitSelection(rawUnitCandidate);
      const targetUnit = isMatrizTarget ? 'matriz' : rawUnitCandidate;

      const [allPriorRaw, allRawClasses] = await Promise.all([
        fetchAll('calendar_events', '*', 'start_date'),
        fetchQuery('classes', [{ field: 'status', operator: '==', value: 'Ativo' }]).catch(() => classes)
      ]);
      const allClassesPool: Class[] = (Array.isArray(allRawClasses) && allRawClasses.length > 0) ? allRawClasses : classes;

      const priorAutoIds = (allPriorRaw || []).filter((e: any) => {
        const desc = (e.description || '').toLowerCase();
        const title = (e.title || '').toLowerCase();
        const type = e.type;
        const isSunday = e.start_date ? new Date(e.start_date + 'T00:00:00').getDay() === 0 : false;
        const evUnit = e.unit_id || (e.class_id ? allClassesPool.find(c => c.id === e.class_id)?.unit_id : undefined) || 'matriz';

        // Domingo NUNCA é dia de aula: expurga aulas no domingo desta unidade
        if (isSunday && (type === 'class_day' || desc.includes('cronograma automático'))) {
          return isItemInUnit(evUnit, targetUnit, activeUnits);
        }

        const isAuto = type === 'class_day' || 
               type === 'start_term' || 
               type === 'end_term' || 
               desc.includes('cronograma automático') || 
               title.includes('dia de aula');
        if (!isAuto) return false;
        return isItemInUnit(evUnit, targetUnit, activeUnits);
      }).map((e: any) => e.id).filter(Boolean);

      if (priorAutoIds.length > 0) {
        const deleteBatchSize = 80;
        for (let i = 0; i < priorAutoIds.length; i += deleteBatchSize) {
          const chunk = priorAutoIds.slice(i, i + deleteBatchSize);
          await deleteQuery('calendar_events', [{ field: 'id', operator: 'in', value: chunk }]);
        }
      }

      setSyncProgress(40);
      setSyncMessage('Preparando novos eventos...');
      const refreshedRaw = await fetchAll('calendar_events', '*', 'start_date');
      const PUBLIC_HOLIDAY_TYPES = ['holiday', 'holiday_nac', 'holiday_est', 'holiday_mun'];
      const currentEvents = (refreshedRaw || []).filter((ev: CalendarEvent) => {
        if (ev.unit_id) return isItemInUnit(ev.unit_id, targetUnit, activeUnits);
        if (ev.class_id) {
          const cls = allClassesPool.find(c => c.id === ev.class_id);
          const classUnit = cls ? (getItemUnitId(cls) || 'matriz') : undefined;
          return classUnit ? isItemInUnit(classUnit, targetUnit, activeUnits) : false;
        }
        return PUBLIC_HOLIDAY_TYPES.includes(ev.type) || isMatrizTarget;
      });

      const effectiveRootTerms = deriveRootTermsWithFallback(settings);
      const unitClassesPool = allClassesPool.filter(c => isItemInUnit(getItemUnitId(c) || c.unit_id, targetUnit, activeUnits));

      const newEvents: any[] = [];
      // Apenas dias letivos oficiais válidos (1 a 6 = Segunda a Sábado; nunca 0 = Domingo)
      const activeWeekdays = (Array.isArray(settings.class_weekdays) ? settings.class_weekdays : [])
        .map(Number)
        .filter(d => !isNaN(d) && d >= 1 && d <= 6);

      // Fetch blocking dates (holidays + recesses/vacations/suspensions + unit-wide cancelled_class)
      const holidayDates = new Set<string>();
      const NON_BLOCKING_TITLES = ['servidor público', 'santo antônio', 'dia do professor', 'consciência negra'];
      
      currentEvents.filter(e => {
        const isH = Boolean(e.type?.includes('holiday'));
        const tLower = (e.title || '').toLowerCase();
        const isExplicitBreak = e.type === 'event' && (tLower.includes('férias') || tLower.includes('recesso') || tLower.includes('suspensão'));
        const isUnitCancelled = e.type === 'cancelled_class' && !e.class_id;
        if (!isH && !isExplicitBreak && !isUnitCancelled) return false;
        if (isH && NON_BLOCKING_TITLES.some(nb => tLower.includes(nb))) return false;
        return true;
      }).forEach(h => {
        holidayDates.add(h.start_date);
        if (h.end_date && h.end_date !== h.start_date) {
          let curr = new Date(h.start_date + 'T00:00:00');
          const end = new Date(h.end_date + 'T00:00:00');
          while (curr <= end) {
            const hYr = curr.getFullYear();
            const hMo = String(curr.getMonth() + 1).padStart(2, '0');
            const hDy = String(curr.getDate()).padStart(2, '0');
            holidayDates.add(`${hYr}-${hMo}-${hDy}`);
            curr.setDate(curr.getDate() + 1);
          }
        }
      });

      // Generation loop per registered weekday
      for (let wIdx = 0; wIdx < activeWeekdays.length; wIdx++) {
        const weekdayNum = Number(activeWeekdays[wIdx]);
        // Retrieve class links for this weekday or default to unified
        const linkedClassIds = settings.weekday_classes?.[weekdayNum] || settings.weekday_classes?.[String(weekdayNum)] || [];
        const finalTargetIds = linkedClassIds.length > 0 ? linkedClassIds : [null];

        // Retrieve terms specific to this weekday or fallback to effective root cycle terms!
        const dayTerms = settings.weekday_terms?.[weekdayNum] || settings.weekday_terms?.[String(weekdayNum)] || {};
        const activeT1Start = normalizeScheduleDate(dayTerms.term1_start || effectiveRootTerms.term1_start || '');
        const activeT1End = normalizeScheduleDate(dayTerms.term1_end || effectiveRootTerms.term1_end || '');
        const activeT2Start = normalizeScheduleDate(dayTerms.term2_start || effectiveRootTerms.term2_start || '');
        const activeT2End = normalizeScheduleDate(dayTerms.term2_end || effectiveRootTerms.term2_end || '');

        const weekdayRanges = [
          { start: new Date(activeT1Start + 'T00:00:00'), end: new Date(activeT1End + 'T00:00:00') },
          { start: new Date(activeT2Start + 'T00:00:00'), end: new Date(activeT2End + 'T00:00:00') }
        ];

        for (let i = 0; i < finalTargetIds.length; i++) {
          const tid = finalTargetIds[i];
          const targetClass = tid ? (unitClassesPool.find(c => c.id === tid) || allClassesPool.find(c => c.id === tid)) : null;
          const classLabel = targetClass ? ` - ${targetClass.name}` : '';
          const eventSignature = `Cronograma automático`;
          const effectiveEventUnitId = (targetClass ? (getItemUnitId(targetClass) || targetClass.unit_id) : undefined) || targetUnit;
          
          setSyncMessage(`Calculando aulas: ${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'][weekdayNum]} - ${targetClass?.name || 'Geral'}`);
          setSyncProgress(45 + Math.floor(((wIdx * finalTargetIds.length + i) / Math.max(1, activeWeekdays.length * finalTargetIds.length)) * 30));

          // Add Term Start/End
          const termEvents = [
            { date: activeT1Start, title: `Início do 1º Semestre${classLabel}`, type: 'start_term' },
            { date: activeT1End, title: `Término do 1º Semestre${classLabel}`, type: 'end_term' },
            { date: activeT2Start, title: `Início do 2º Semestre${classLabel}`, type: 'start_term' },
            { date: activeT2End, title: `Término do Ano Letivo${classLabel}`, type: 'end_term' }
          ];

          for (const te of termEvents) {
            if (!te.date) continue;
            newEvents.push({
              title: te.title,
              start_date: te.date,
              end_date: te.date,
              type: te.type,
              description: eventSignature,
              class_id: tid,
              unit_id: effectiveEventUnitId,
              user_id: userAuth?.uid || null,
              created_at: new Date().toISOString()
            });
          }

          // Specific excused or cancelled dates for THIS class
          const classExcusedDates = new Set(
            currentEvents
              .filter(e => (e.type === 'excused_class' || e.type === 'cancelled_class') && (!tid ? !e.class_id : (!e.class_id || String(e.class_id) === String(tid))))
              .map(e => e.start_date)
          );

          for (const range of weekdayRanges) {
            if (isNaN(range.start.getTime()) || isNaN(range.end.getTime())) continue;
            let currentDateObj = new Date(range.start);

            while (currentDateObj <= range.end) {
              const weekday = currentDateObj.getDay();
              
              if (weekday === weekdayNum) {
                // Timezone-safe year, month, and day strings from local date parts
                const yr = currentDateObj.getFullYear();
                const mo = String(currentDateObj.getMonth() + 1).padStart(2, '0');
                const dy = String(currentDateObj.getDate()).padStart(2, '0');
                const dateStr = `${yr}-${mo}-${dy}`;

                const defaultName = `Aula, Classe(s) Turma(s) de ${['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][weekday]}`;
                const dayTitle = (settings.weekday_titles?.[weekday] || settings.weekday_titles?.[String(weekday)] || defaultName) + classLabel;

                if (!holidayDates.has(dateStr) && !classExcusedDates.has(dateStr)) {
                  newEvents.push({
                    title: dayTitle,
                    start_date: dateStr,
                    end_date: dateStr,
                    type: 'class_day',
                    description: eventSignature,
                    class_id: tid,
                    unit_id: effectiveEventUnitId,
                    user_id: userAuth?.uid || null,
                    created_at: new Date().toISOString()
                  });
                }
              }
              currentDateObj.setDate(currentDateObj.getDate() + 1);
            }
          }
        }
      }

      setSyncProgress(85);
      setSyncMessage(`Gravando ${newEvents.length} registros...`);
      if (newEvents.length > 0) {
        const saveChunkSize = 150;
        for (let i = 0; i < newEvents.length; i += saveChunkSize) {
          const chunk = newEvents.slice(i, i + saveChunkSize);
          await saveBatch('calendar_events', chunk, 45000);
        }
      }
      
      setSyncProgress(95);
      setSyncMessage('Finalizando...');
      await fetchData();
      setSyncProgress(100);
      setNotification({
        type: newEvents.length > 0 ? 'success' : 'err',
        message: newEvents.length > 0
          ? `Cronograma gerado com sucesso (${newEvents.length} registros)!`
          : 'Parâmetros salvos, mas nenhuma data de início/término de semestre foi definida para gerar aulas.'
      });
    } catch (error) {
      console.error("Error generating class days:", error);
      setNotification({ type: 'err', message: 'Erro ao gerar cronograma.' });
    } finally {
      setTimeout(() => {
        setIsSyncing(false);
        setSyncProgress(0);
        setSyncMessage('');
      }, 500);
    }
  };


  const executeSave = async () => {
    if (!userAuth) return;
    setIsSyncing(true);

    try {
      const dbStartDate = parseDateToDB(formData.start_date);
      if (!dbStartDate) {
        setNotification({ type: 'err', message: 'Data de início inválida (informe uma data real com ano entre 1900 e 2100).' });
        setIsSyncing(false);
        return;
      }
      if (formData.end_date && !parseDateToDB(formData.end_date)) {
        setNotification({ type: 'err', message: 'Data de término inválida (informe uma data real com ano entre 1900 e 2100).' });
        setIsSyncing(false);
        return;
      }

      const targetClass = formData.class_id ? classes.find(c => c.id === formData.class_id) : null;
      const effectiveUnitId = targetClass?.unit_id || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      const data = {
        title: formData.title,
        description: formData.description,
        start_date: dbStartDate,
        end_date: parseDateToDB(formData.end_date) || null,
        type: formData.type,
        class_id: formData.class_id || null,
        subject_id: formData.subject_id || null,
        unit_id: selectedEvent?.unit_id || effectiveUnitId,
        user_id: userAuth.uid,
        updated_at: new Date().toISOString()
      };

      const isAcademic = ['class_day', 'excused_class', 'cancelled_class', 'exam', 'start_term', 'end_term'].includes(formData.type);
      const activeEditScope = formData.type === 'excused_class' ? 'specific' : editScope;
      
      if (selectedEvent && isAcademic) {
        if (activeEditScope === 'all') {
          // Update ONLY events on that day belonging to the same polo/unidade
          const relatedEvents = events.filter(ev => {
            if (ev.start_date !== selectedEvent.start_date) return false;
            if (!['class_day', 'excused_class', 'cancelled_class', 'exam', 'start_term', 'end_term'].includes(ev.type)) return false;
            const evUnit = ev.unit_id || (ev.class_id ? classes.find(c => c.id === ev.class_id)?.unit_id : undefined) || 'matriz';
            return isItemInUnit(evUnit, data.unit_id, activeUnits);
          });

          if (relatedEvents.length > 1) {
            // Atualização de todas as turmas do dia em lote
            const updates = relatedEvents.map(re => saveData('calendar_events', re.id, {
              ...re,
              title: data.title + (re.title.includes(' - ') ? ' - ' + re.title.split(' - ')[1] : ''),
              type: data.type,
              description: data.description,
              start_date: data.start_date,
              end_date: data.end_date,
              updated_at: data.updated_at
            }));
            await Promise.all(updates);
          } else {
            // Apenas um evento, salve como Geral (class_id: null)
            await saveData('calendar_events', selectedEvent.id, {
              ...data,
              class_id: null
            });
          }
        } else {
          // Salva apenas esse evento específico (Classe / Turma)
          if (formData.type === 'excused_class' && !formData.class_id) {
            setNotification({ type: 'err', message: 'Por favor, selecione uma turma de aula para abonar.' });
            setIsSyncing(false);
            return;
          }
          await saveData('calendar_events', selectedEvent.id, {
            ...data,
            class_id: formData.class_id || null
          });
        }
      } else {
        // Criando novo ou não acadêmico
        if (!selectedEvent && activeEditScope === 'all' && isAcademic) {
          // Criando um novo evento com classe_id null (Período Total)
          await saveData('calendar_events', null, {
            ...data,
            class_id: null
          });
        } else {
          if (formData.type === 'excused_class' && !formData.class_id) {
            setNotification({ type: 'err', message: 'Por favor, selecione uma turma de aula para abonar.' });
            setIsSyncing(false);
            return;
          }
          await saveData('calendar_events', selectedEvent?.id || null, {
            ...data,
            class_id: formData.class_id || null
          });
        }
      }
      
      setNotification({ type: 'success', message: `Evento ${selectedEvent ? 'atualizado' : 'criado'} com sucesso!` });
      setIsEditing(false);
      setSelectedEvent(null);
      setFormData({
        title: '',
        description: '',
        start_date: '',
        end_date: '',
        type: 'class_day',
        class_id: '',
        subject_id: ''
      });
      await fetchData();
    } catch (error: any) {
      console.error('Error saving calendar event:', error);
      const errorMsg = error.message || 'Erro ao salvar';
      setNotification({ type: 'err', message: `Erro ao salvar evento: ${errorMsg}` });
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userAuth) return;
    if (!canManageCalendar) return;

    const isEditingMode = !!selectedEvent;
    const scopeLabel = editScope === 'all' ? 'Período Total (Todas as turmas do dia)' : `Classe/Turma Específica (${classes.find(c => c.id === formData.class_id)?.name || 'Geral'})`;

    setConfirmModalConfig({
      type: 'info',
      title: isEditingMode ? 'Confirmar Alteração' : 'Criar Novo Registro',
      message: `Deseja realmente ${isEditingMode ? 'salvar as alterações no' : 'criar este'} registro "${formData.title}" para o dia ${formData.start_date} (${getWeekdayName(formData.start_date)})?\n\nEscopo de aplicação: ${scopeLabel}\n\nVocê tem certeza que deseja prosseguir com esta ação?`,
      action: async () => {
        await executeSave();
        setShowConfirmModal(false);
      }
    });
    setShowConfirmModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    handlePreSubmit(e);
  };

  const handleEdit = (event: CalendarEvent & { _count?: number }) => {
    const isDerived = typeof event.id === 'string' && event.id.startsWith('derived_');
    setSelectedEvent(isDerived ? null : event);
    setEditScope((event.class_id || event.type === 'excused_class') ? 'specific' : 'all');
    // Remove os contadores "(x turmas)" do título ao editar
    const cleanTitle = event.title
      .replace(/^Dia de Aula - /, '')
      .replace(/\s*\(\d+\s*turmas\)$/i, '')
      .split(' - ')[0]
      .trim();

    setFormData({
      title: cleanTitle,
      description: event.description,
      start_date: event.start_date,
      end_date: event.end_date || event.start_date,
      type: event.type,
      class_id: event.class_id || '',
      subject_id: event.subject_id || ''
    });
    setIsEditing(true);
  };

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleDelete = async (id: string, bypassConfirm = false) => {
    if (!canDelete) {
      setNotification({ type: 'err', message: 'Ação não permitida: O perfil de Assistente é vedado de excluir registros.' });
      return;
    }
    const eventToDelete = events.find(e => e.id === id);
    if (!eventToDelete) return;

    if (!bypassConfirm) {
      setConfirmModalConfig({
        type: 'danger',
        title: 'Excluir Lançamento',
        message: `Deseja realmente excluir permanentemente o registro "${eventToDelete.title}" para o dia ${eventToDelete.start_date} (${getWeekdayName(eventToDelete.start_date)})?\n\nEsta ação removerá o registro para todas as turmas vinculadas e não poderá ser desfeita.`,
        action: async () => {
          // Close the confirmation and edit modals instantly so the UI responds immediately!
          setShowConfirmModal(false);
          setIsEditing(false);
          await handleDelete(id, true);
        }
      });
      setShowConfirmModal(true);
      return;
    }

    try {
      // Optimistic UI Update & surgical deletion scoped strictly to the event's polo/unit
      const targetStartDate = eventToDelete.start_date;
      const targetType = eventToDelete.type;
      const targetTitle = eventToDelete.title;
      const targetUnit = eventToDelete.unit_id || (eventToDelete.class_id ? classes.find(c => c.id === eventToDelete.class_id)?.unit_id : undefined) || (selectedUnitId && selectedUnitId !== 'all' ? selectedUnitId : 'matriz');

      const matchingIds = events
        .filter(e => {
          const isSameDayAndType = e.start_date === targetStartDate && e.type === targetType;
          if (!isSameDayAndType) return false;
          if ((targetType === 'event' || targetType === 'exam') && e.title !== targetTitle) return false;
          const evUnit = e.unit_id || (e.class_id ? classes.find(c => c.id === e.class_id)?.unit_id : undefined) || 'matriz';
          return isItemInUnit(evUnit, targetUnit, activeUnits);
        })
        .map(e => e.id)
        .filter(Boolean);

      const idsSet = new Set(matchingIds.length > 0 ? matchingIds : [id]);

      setEvents(prev => prev.filter(e => !idsSet.has(e.id)));

      if (matchingIds.length > 0) {
        await deleteQuery('calendar_events', [{ field: 'id', operator: 'in', value: matchingIds }]);
      } else {
        await deleteData('calendar_events', id);
      }
      
      setNotification({ type: 'success', message: 'Registros removidos com sucesso!' });
      setConfirmDeleteId(null);
      // Quietly fetch fresh data from the server in the background to sync up
      fetchData();
    } catch (error: any) {
      console.error('Erro ao excluir:', error);
      setNotification({ 
        type: 'err', 
        message: 'Erro ao excluir instâncias: Verifique sua conexão ou permissões.' 
      });
      // Restore events in case of database failure by refetching
      fetchData();
    }
  };

  const isSyncingInPage = isSyncing; // Avoid naming conflict if any

  const todayStr = React.useMemo(() => {
    const d = new Date();
    return d.toLocaleDateString('en-CA');
  }, []);

  const totalHolidays = useMemo(() => {
    const currentYear = currentDate.getFullYear().toString();
    return events.filter(e => e.type?.includes('holiday') && e.start_date.startsWith(currentYear)).length;
  }, [events, currentDate]);

  const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

  const prevYear = () => {
    setCurrentDate(prev => new Date(prev.getFullYear() - 1, prev.getMonth()));
  };

  const nextYear = () => {
    setCurrentDate(prev => new Date(prev.getFullYear() + 1, prev.getMonth()));
  };

  const prevMonth = () => {
    setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1));
  };

  const nextMonth = () => {
    setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1));
  };

  // Ensure active configured class weekdays in academicSettings always reflect on calendar & counters even before manual regeneration
  const effectiveEvents = React.useMemo(() => {
    const year = currentDate.getFullYear();
    const yearStr = String(year);
    const baseEvents = events || [];
    const yearEvents = baseEvents.filter(e => e.start_date?.startsWith(yearStr));
    const activeWeekdays = normalizeClassWeekdays(academicSettings.class_weekdays, []);
    if (activeWeekdays.length === 0) return baseEvents;

    const NON_BLOCKING = ['servidor público', 'santo antônio', 'dia do professor', 'consciência negra'];
    const blockingHolidays = new Set<string>();
    yearEvents.forEach(e => {
      const tLow = (e.title || '').toLowerCase();
      const isHoliday = !!e.type?.includes('holiday');
      const isExplicitBreak = e.type === 'event' && (tLow.includes('férias') || tLow.includes('recesso') || tLow.includes('suspensão'));
      if (!isHoliday && !isExplicitBreak) return;
      if (isHoliday && NON_BLOCKING.some(nb => tLow.includes(nb))) return;
      blockingHolidays.add(e.start_date);
      if (e.end_date && e.end_date !== e.start_date) {
        const cur = new Date(e.start_date + 'T12:00:00');
        const end = new Date(e.end_date + 'T12:00:00');
        while (cur <= end) {
          const y = cur.getFullYear();
          const m = String(cur.getMonth() + 1).padStart(2, '0');
          const d = String(cur.getDate()).padStart(2, '0');
          blockingHolidays.add(`${y}-${m}-${d}`);
          cur.setDate(cur.getDate() + 1);
        }
      }
    });

    const derived: CalendarEvent[] = [];
    const weekdayNamesFull = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

    const effectiveRootTerms = deriveRootTermsWithFallback(academicSettings);

    activeWeekdays.forEach(wDay => {
      const dayTerms = academicSettings.weekday_terms?.[wDay] || academicSettings.weekday_terms?.[String(wDay)] || {};
      const hasOwnDayTerms = Boolean(dayTerms.term1_start || dayTerms.term1_end || dayTerms.term2_start || dayTerms.term2_end);
      const inferredTerms = (!hasOwnDayTerms && !effectiveRootTerms.term1_start)
        ? inferTermsForWeekday(wDay, yearEvents, academicSettings)
        : null;

      const t1s = normalizeScheduleDate(dayTerms.term1_start || effectiveRootTerms.term1_start || inferredTerms?.term1_start || '');
      const t1e = normalizeScheduleDate(dayTerms.term1_end || effectiveRootTerms.term1_end || inferredTerms?.term1_end || '');
      const t2s = normalizeScheduleDate(dayTerms.term2_start || effectiveRootTerms.term2_start || inferredTerms?.term2_start || '');
      const t2e = normalizeScheduleDate(dayTerms.term2_end || effectiveRootTerms.term2_end || inferredTerms?.term2_end || '');

      const ranges = [
        { s: t1s, e: t1e },
        { s: t2s, e: t2e }
      ].filter(r => r.s && r.e && (r.s.startsWith(yearStr) || r.e.startsWith(yearStr) || (r.s <= `${yearStr}-12-31` && r.e >= `${yearStr}-01-01`)));

      if (ranges.length === 0) return;

      // Compute all valid expected class dates strictly within this weekday's semester bounds
      const expectedDatesSet = new Set<string>();
      ranges.forEach(r => {
        const cur = new Date(r.s + 'T12:00:00');
        const end = new Date(r.e + 'T12:00:00');
        if (isNaN(cur.getTime()) || isNaN(end.getTime())) return;
        while (cur <= end) {
          if (cur.getDay() === wDay && cur.getFullYear() === year) {
            const dateStr = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
            if (!blockingHolidays.has(dateStr)) {
              expectedDatesSet.add(dateStr);
            }
          }
          cur.setDate(cur.getDate() + 1);
        }
      });

      const uniqueExpectedDates = Array.from(expectedDatesSet).sort();
      if (uniqueExpectedDates.length === 0) return;

      const existingAcademicOnWday = yearEvents.filter(e => {
        if (!e.start_date || !['class_day', 'excused_class', 'cancelled_class'].includes(e.type)) return false;
        return new Date(e.start_date + 'T12:00:00').getDay() === wDay;
      });
      const existingDatesOnWday = new Set(existingAcademicOnWday.map(e => e.start_date));
      const existingAutoDatesOnWday = new Set(
        existingAcademicOnWday
          .filter(e => {
            const desc = (e.description || '').toLowerCase();
            return desc.includes('cronograma automático') || desc.includes('calendário anual');
          })
          .map(e => e.start_date)
      );

      // Only skip fallback synthesis when the automatic schedule was already generated for this weekday
      // (>= 5 auto dates and at least 50% of expected semester dates), preserving deliberate single-date deletions.
      const isSchedulePopulated =
        existingAutoDatesOnWday.size >= 5 &&
        existingDatesOnWday.size >= Math.ceil(uniqueExpectedDates.length * 0.5);

      if (isSchedulePopulated) return;

      const configuredIds: string[] = academicSettings.weekday_classes?.[wDay] || academicSettings.weekday_classes?.[String(wDay)] || [];
      let targetClasses = configuredIds
        .map(id => classes.find(c => c.id === id))
        .filter(Boolean) as Class[];
      if (targetClasses.length === 0) {
        targetClasses = classes.filter(c => getClassWeekdays(c, academicSettings, yearEvents).includes(wDay));
      }
      const classIdsOrNull: (string | undefined)[] = targetClasses.length > 0
        ? targetClasses.map(c => c.id)
        : [undefined];

      const rawDayTitle = (academicSettings.weekday_titles?.[wDay] || academicSettings.weekday_titles?.[String(wDay)] || '').trim();
      const cleanDayTitle = rawDayTitle && !/^(1º|2º|1o|2o)\s*semestre$/i.test(rawDayTitle)
        ? rawDayTitle
        : `Aula Regular (${weekdayNamesFull[wDay]})`;

      uniqueExpectedDates.forEach(dateStr => {
        if (existingDatesOnWday.has(dateStr)) return;
        classIdsOrNull.forEach(cid => {
          const cls = cid ? classes.find(c => c.id === cid) : null;
          derived.push({
            id: `derived_${wDay}_${dateStr}_${cid || 'all'}`,
            title: cls ? `${cleanDayTitle} - ${cls.name}` : cleanDayTitle,
            start_date: dateStr,
            end_date: dateStr,
            type: 'class_day',
            description: 'Cronograma automático',
            class_id: cid,
            unit_id: cls?.unit_id || (selectedUnitId !== 'all' ? selectedUnitId : 'matriz'),
            user_id: userAuth?.uid || '',
            created_at: ''
          });
        });
      });
    });

    return derived.length > 0 ? [...baseEvents, ...derived] : baseEvents;
  }, [events, academicSettings, classes, currentDate.getFullYear(), selectedUnitId]);

  // Helper to resolve clean event label + linked classes (Turmas) for screen and A4 print cells
  const getDayEventCellDisplay = React.useCallback((event: CalendarEvent, rawDayEvents: CalendarEvent[], dateStr: string) => {
    const cleanRaw = (t: string) => (t || '')
      .replace(/\[METADATA:\{[\s\S]*?\}\]/g, '')
      .replace(/\[SUBJECTS:\[[\s\S]*?\]\]/g, '')
      .replace(/\s*[\]\}]\]\s*$/g, '')
      .replace(/^Dia de Aula - /i, '')
      .replace(/^Aula Normal - /i, '')
      .replace(/^Aula - /i, '')
      .split(' - ')[0]
      .trim();

    const baseTitle = cleanRaw(event.title);
    const wDay = getWeekdayIndex(dateStr);
    const weekdayShortNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    let eventLabel = baseTitle;
    if (event.type === 'class_day') {
      const isGenericOrTermOnly = !baseTitle ||
        /^(dia de aula|aula|aula normal|calendário anual|(1º|2º|1o|2o)\s*semestre)$/i.test(baseTitle) ||
        /^aula,\s*classe\(s\)/i.test(baseTitle);
      if (isGenericOrTermOnly) {
        const monthNum = parseInt((dateStr.split('-')[1] || '1'), 10);
        const semTag = monthNum <= 7 ? '1º Sem.' : '2º Sem.';
        eventLabel = `Aula (${weekdayShortNames[wDay] || ''} • ${semTag})`;
      }
    } else if (event.type === 'excused_class' && (!baseTitle || /^(1º|2º)\s*semestre$/i.test(baseTitle))) {
      eventLabel = 'Aula Abonada';
    } else if (event.type === 'cancelled_class' && (!baseTitle || /^(1º|2º)\s*semestre$/i.test(baseTitle))) {
      eventLabel = 'Aula Cancelada';
    }

    const matchingEvents = rawDayEvents.filter(re => cleanRaw(re.title) === baseTitle && re.type === event.type);
    const directClassIds = Array.from(new Set(matchingEvents.map(re => re.class_id).filter(Boolean))) as string[];
    let relatedClasses = directClassIds.map(id => classes.find(c => c.id === id)).filter(Boolean) as Class[];

    const isAcademicOrExam = ['class_day', 'excused_class', 'cancelled_class', 'exam', 'start_term', 'end_term'].includes(event.type);
    if (relatedClasses.length === 0 && isAcademicOrExam && wDay >= 1 && wDay <= 6) {
      const configuredIds: string[] = academicSettings.weekday_classes?.[wDay] || academicSettings.weekday_classes?.[String(wDay)] || [];
      relatedClasses = configuredIds.map(id => classes.find(c => c.id === id)).filter(Boolean) as Class[];
      if (relatedClasses.length === 0) {
        relatedClasses = classes.filter(c => getClassWeekdays(c, academicSettings, effectiveEvents).includes(wDay));
      }
    }

    const classNamesList = relatedClasses.map(c => c.name);
    const courseSummary = summarizeClassesByCourse(relatedClasses, subjects, event.subject_id);

    return {
      eventLabel,
      relatedClasses,
      classNamesList,
      courseSummary
    };
  }, [classes, subjects, academicSettings, effectiveEvents]);

  // Deduplicate events for the current year
  const uniqueYearEvents = React.useMemo(() => {
    let filtered = effectiveEvents.filter(e => {
      if (!e.start_date) return false;
      const date = new Date(e.start_date + 'T12:00:00');
      const matchesYear = date.getFullYear() === currentDate.getFullYear();
      return matchesYear;
    });

    return filtered.reduce((acc, current) => {
      // Agrupa visualmente eventos do mesmo tipo no mesmo dia que tenham o MESMO título base
      const baseTitle = current.title.split(' - ')[0].trim();
      const isAcademic = current.type === 'class_day' || current.type === 'excused_class' || 
                        current.type === 'cancelled_class' || current.type === 'exam' ||
                        current.type === 'start_term' || current.type === 'end_term';
      
      const existingIndex = acc.findIndex(item => 
        item.start_date === current.start_date && 
        item.type === current.type &&
        (isAcademic 
          ? (item.title.split(' - ')[0].trim() === baseTitle)
          : item.title === current.title)
      );

      if (existingIndex === -1) {
        acc.push({ ...current, _count: 1, _unique_classes: new Set([String(current.class_id)]) });
      } else {
        acc[existingIndex]._count = (acc[existingIndex]._count || 1) + 1;
        if (current.class_id) acc[existingIndex]._unique_classes?.add(String(current.class_id));
      }
      return acc;
    }, [] as (CalendarEvent & { _count?: number; _unique_classes?: Set<string> })[]).map(event => {
      // For all academic events, simplify to "baseTitle" to keep a single clean marking
      const isAcademic = ['class_day', 'excused_class', 'cancelled_class', 'exam', 'start_term', 'end_term'].includes(event.type);
      
      if (isAcademic) {
        const baseTitle = event.title.split(' - ')[0].trim();
        return {
          ...event,
          title: baseTitle
        };
      }
      return event;
    });
  }, [effectiveEvents, currentDate.getFullYear(), classes]);

  const filteredEvents = React.useMemo(() => {
    return uniqueYearEvents.filter(event => {
      if (String(event.title || '').startsWith('SISTEMA_')) return false;
      const matchesSearch = event.title.toLowerCase().includes(search.toLowerCase()) ||
                           event.description.toLowerCase().includes(search.toLowerCase());
      const matchesType = typeFilter === 'all' || 
                         (typeFilter === 'term' ? (event.type === 'start_term' || event.type === 'end_term' || event.type === 'class_day') : 
                          typeFilter === 'holidays_all' ? event.type.includes('holiday') :
                          typeFilter === 'holiday_nac' ? (event.type === 'holiday_nac' || (event.type === 'holiday' && !(event.description || '').toLowerCase().includes('estadual') && !(event.description || '').toLowerCase().includes('municipal'))) :
                          typeFilter === 'holiday_est' ? (event.type === 'holiday_est' || (event.type === 'holiday' && (event.description || '').toLowerCase().includes('estadual'))) :
                          typeFilter === 'holiday_mun' ? (event.type === 'holiday_mun' || (event.type === 'holiday' && (event.description || '').toLowerCase().includes('municipal'))) : 
                          event.type === typeFilter);
      
      const matchesWeekday = weekdayFilter === null || (event.type === 'class_day' && new Date(event.start_date + 'T00:00:00').getDay() === weekdayFilter);
      
      return matchesSearch && matchesType && matchesWeekday;
    }).sort((a, b) => {
      const multiplier = sortOrder === 'asc' ? 1 : -1;
      if (sortBy === 'date') {
        return a.start_date.localeCompare(b.start_date) * multiplier;
      }
      return a.title.localeCompare(b.title) * multiplier;
    });
  }, [uniqueYearEvents, search, typeFilter, weekdayFilter, sortBy, sortOrder]);

  // Eventos para impressão: Ignoram filtros de UI e desduplicação agressiva
  const printEvents = React.useMemo(() => {
    return effectiveEvents.filter(e => {
      if (String(e.title || '').startsWith('SISTEMA_')) return false;
      const date = new Date(e.start_date + 'T00:00:00');
      return date.getFullYear() === currentDate.getFullYear();
    }).sort((a, b) => {
      // Sort by date first
      const dateCompare = a.start_date.localeCompare(b.start_date);
      if (dateCompare !== 0) return dateCompare;
      
      // Secondary sort: Priority keywords for events on the same day
      const aTitle = a.title.toLowerCase();
      const bTitle = b.title.toLowerCase();
      
      // Keywords that should appear first on that day
      const firstKeywords = ['início', 'inicio', 'abertura', 'aula inaugural', 'boas-vindas'];
      // Keywords that should appear last
      const lastKeywords = ['término', 'termino', 'encerramento', 'final'];

      const aIsFirst = firstKeywords.some(k => aTitle.includes(k)) || a.type === 'start_term';
      const bIsFirst = firstKeywords.some(k => bTitle.includes(k)) || b.type === 'start_term';
      
      if (aIsFirst && !bIsFirst) return -1;
      if (!aIsFirst && bIsFirst) return 1;

      const aIsLast = lastKeywords.some(k => aTitle.includes(k)) || a.type === 'end_term';
      const bIsLast = lastKeywords.some(k => bTitle.includes(k)) || b.type === 'end_term';

      if (aIsLast && !bIsLast) return 1;
      if (!aIsLast && bIsLast) return -1;
      
      return a.title.localeCompare(b.title);
    });
  }, [effectiveEvents, currentDate.getFullYear()]);

  const involvedClasses = React.useMemo(() => {
    if (printFilters.class_id !== 'all') {
      return classes.filter(c => c.id === printFilters.class_id);
    }
    const classIds = new Set<string>();
    printEvents.forEach(e => {
      const matchesWeekday = printFilters.weekday === 'all' || new Date(e.start_date + 'T00:00:00').getDay() === printFilters.weekday;
      const isAcademic = ['class_day', 'start_term', 'end_term', 'exam'].includes(e.type);
      if (matchesWeekday && isAcademic && e.class_id) {
        classIds.add(e.class_id);
      }
    });
    const filtered = classes.filter(c => classIds.has(c.id));
    return [...filtered].sort((a, b) => {
      const extract = (s: string) => {
        const match = s.match(/\d+/);
        const yrStr = match ? match[0] : '0';
        let yr = parseInt(yrStr);
        if (yrStr.length === 2) yr += 2000;
        const name = s.replace(/\d+/, '').trim().toLowerCase();
        return { yr, name };
      };
      const infoA = extract(a.name || '');
      const infoB = extract(b.name || '');
      if (infoA.name !== infoB.name) return infoA.name.localeCompare(infoB.name);
      return infoB.yr - infoA.yr;
    });
  }, [printEvents, printFilters, classes]);

  const printGroupedEvents = React.useMemo(() => {
    return printEvents.reduce((acc, event) => {
      const date = new Date(event.start_date + 'T00:00:00');
      
      // Filter by month if specified
      if (printFilters.month !== 'all' && date.getMonth() !== printFilters.month) {
        return acc;
      }

      const monthYear = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      if (!acc[monthYear]) acc[monthYear] = [];
      acc[monthYear].push(event);
      return acc;
    }, {} as Record<string, CalendarEvent[]>);
  }, [printEvents, printFilters.month]);

  // Group events by month
  const groupedEvents = filteredEvents.reduce((acc, event) => {
    // Force local date interpretation
    const date = new Date(event.start_date + 'T00:00:00');
    const monthYear = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    if (!acc[monthYear]) acc[monthYear] = [];
    acc[monthYear].push(event);
    return acc;
  }, {} as Record<string, CalendarEvent[]>);

  // Blocking holiday dates for the active year so stray class records on holidays are never double/mis-counted
  const blockingHolidayDates = React.useMemo(() => {
    const set = new Set<string>();
    const nonBlocking = ['servidor público', 'santo antônio', 'dia do professor', 'consciência negra'];
    uniqueYearEvents.forEach(e => {
      if (!e.type?.includes('holiday')) return;
      const tLow = (e.title || '').toLowerCase();
      if (nonBlocking.some(nb => tLow.includes(nb))) return;
      set.add(e.start_date);
      if (e.end_date && e.end_date !== e.start_date) {
        const cur = new Date(e.start_date + 'T12:00:00');
        const end = new Date(e.end_date + 'T12:00:00');
        while (cur <= end) {
          set.add(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`);
          cur.setDate(cur.getDate() + 1);
        }
      }
    });
    return set;
  }, [uniqueYearEvents]);

  // Improved Stats for the filters using the memoized unique events (date-deduplicated)
  const getEventCount = (type: string, weekday?: number) => {
    if (type === 'all') return uniqueYearEvents.length;
    
    if (type === 'class_day') {
      const validClassEvents = uniqueYearEvents.filter(
        e => e.type === 'class_day' && e.start_date && !blockingHolidayDates.has(e.start_date)
      );
      if (weekday !== undefined) {
        const uniqueDates = Array.from(new Set(
          validClassEvents
            .filter(e => new Date(e.start_date + 'T12:00:00').getDay() === weekday)
            .map(e => e.start_date)
        ));
        return {
          weeks: new Set(uniqueDates.map(d => getWeekId(d))).size,
          days: uniqueDates.length
        };
      }
      const uniqueAllDates = Array.from(new Set(validClassEvents.map(e => e.start_date)));
      return {
        weeks: new Set(uniqueAllDates.map(d => getWeekId(d))).size,
        days: uniqueAllDates.length
      };
    }

    if (type === 'term') {
      return uniqueYearEvents.filter(e => e.type === 'start_term' || e.type === 'end_term' || e.type === 'class_day').length;
    }

    if (type === 'holidays_all') {
      return uniqueYearEvents.filter(e => e.type.includes('holiday')).length;
    }

    if (type === 'holiday_nac') {
      return uniqueYearEvents.filter(e => e.type === 'holiday_nac' || (e.type === 'holiday' && !(e.description || '').toLowerCase().includes('estadual') && !(e.description || '').toLowerCase().includes('municipal'))).length;
    }

    if (type === 'holiday_est') {
      return uniqueYearEvents.filter(e => e.type === 'holiday_est' || (e.type === 'holiday' && (e.description || '').toLowerCase().includes('estadual'))).length;
    }

    if (type === 'holiday_mun') {
      return uniqueYearEvents.filter(e => e.type === 'holiday_mun' || (e.type === 'holiday' && (e.description || '').toLowerCase().includes('municipal'))).length;
    }

    return uniqueYearEvents.filter(e => e.type === type).length;
  };

  // Função para calcular progresso de aulas passadas vs total (contagem por datas únicas)
  const getClassProgress = (weekday: number) => {
    const uniqueClassDates = Array.from(new Set(
      uniqueYearEvents
        .filter(e =>
          e.type === 'class_day' &&
          !!e.start_date &&
          !blockingHolidayDates.has(e.start_date) &&
          new Date(e.start_date + 'T12:00:00').getDay() === weekday
        )
        .map(e => e.start_date)
    ));
    
    const total = uniqueClassDates.length;
    const completed = uniqueClassDates.filter(d => d < todayStr).length;
    const remaining = total - completed;
    
    return { total, completed, remaining };
  };

  // Helper unificado para sincronizar Grade Acadêmica (lista por turma, inspeção e estatísticas) com effectiveEvents
  const getClassManagementData = React.useCallback((cls: Class, yearStr: string) => {
    const yearEvents = effectiveEvents.filter(e => e.start_date && e.start_date.startsWith(yearStr));
    const targetWeekdays = getClassWeekdays(cls, academicSettings, yearEvents);

    const specificEvents = yearEvents.filter(e => String(e.class_id) === String(cls.id));
    const specificDatesSet = new Set(specificEvents.map(e => e.start_date));

    const globalWeekdayEvents = yearEvents.filter(e => {
      if (e.class_id) return false;
      const isAcademic = ['class_day', 'excused_class', 'cancelled_class', 'exam'].includes(e.type);
      if (!isAcademic) return false;
      if (specificDatesSet.has(e.start_date)) return false;
      if (targetWeekdays.length === 0) return false;
      const wDay = new Date(e.start_date + 'T12:00:00').getDay();
      return targetWeekdays.includes(wDay);
    });

    const combinedEvents = [...specificEvents, ...globalWeekdayEvents].filter(e => {
      const isAcademic = ['class_day', 'excused_class', 'cancelled_class'].includes(e.type);
      if (!isAcademic) return true;
      if (e.type === 'class_day' && blockingHolidayDates.has(e.start_date)) return false;
      if (targetWeekdays.length > 0) {
        const wDay = new Date(e.start_date + 'T12:00:00').getDay();
        return targetWeekdays.includes(wDay);
      }
      return true;
    });

    const uniqueByDateType = new Map<string, CalendarEvent>();
    combinedEvents.forEach(e => {
      const key = `${e.start_date}_${e.type}`;
      const existing = uniqueByDateType.get(key);
      if (!existing || (String(existing.id).startsWith('derived_') && !String(e.id).startsWith('derived_')) || (!existing.class_id && e.class_id)) {
        uniqueByDateType.set(key, e);
      }
    });

    const uniqueEvents = Array.from(uniqueByDateType.values()).sort((a, b) => a.start_date.localeCompare(b.start_date));
    const classDaysList = uniqueEvents.filter(e => e.type === 'class_day');
    const letivos = classDaysList.length;
    const completed = classDaysList.filter(e => e.start_date < todayStr).length;
    const excused = uniqueEvents.filter(e => e.type === 'excused_class').length;
    const cancelled = uniqueEvents.filter(e => e.type === 'cancelled_class').length;

    const scheduleRangeEvents = uniqueEvents.filter(e => ['class_day', 'excused_class', 'start_term', 'end_term', 'exam'].includes(e.type));
    const startDate = scheduleRangeEvents.length > 0 ? scheduleRangeEvents[0].start_date : '';
    const endDate = scheduleRangeEvents.length > 0 ? scheduleRangeEvents[scheduleRangeEvents.length - 1].start_date : '';

    return {
      targetWeekdays,
      uniqueEvents,
      letivos,
      completed,
      excused,
      cancelled,
      startDate,
      endDate
    };
  }, [effectiveEvents, academicSettings, blockingHolidayDates, todayStr]);

  const renderIntegratedToolbar = () => {
    return null;
  };


  return (
    <>
      <div className="w-full space-y-3 sm:space-y-3.5 pb-6 print:hidden">
        {/* Sticky Header Wrapper */}
        <div className="sticky top-0 z-[25] bg-[#E7EEF5] py-2.5 sm:py-3 border-b-2 border-slate-300 -mx-2 sm:-mx-3.5 lg:-mx-5 px-2 sm:px-3.5 lg:px-5 space-y-2.5 shadow-xs mb-2.5 sm:mb-3.5">
          {/* Row 1: Identidade da Página e Hierarquia de Ações (Configurar -> Imprimir -> Criar) */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2.5 md:gap-4">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 bg-slate-800 rounded-lg border border-slate-900 flex items-center justify-center shrink-0 shadow-xs">
                <Calendar className="text-white" size={17} />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight uppercase font-sans truncate">Cronograma Acadêmico</h1>
                <p className="hidden md:block text-[9px] sm:text-[9.5px] font-semibold text-slate-600 uppercase tracking-wider">Gestão de ciclos letivos, turmas e atividades escolares.</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-start md:justify-end">
              {canManageCalendar && (
                <>
                  <button 
                    onClick={() => {
                      setShowSettings(true);
                    }}
                    className={cn(
                      "h-[36px] px-2.5 sm:px-3 flex items-center gap-1.5 transition-all rounded-lg text-[10px] font-bold uppercase tracking-wider border shadow-2xs active:scale-95 cursor-pointer whitespace-nowrap shrink-0",
                      showSettings
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 border-slate-200"
                    )}
                    title="Configurar dias semanais, turmas vinculadas e semestres por unidade"
                  >
                    <Settings size={14} className={cn("shrink-0", showSettings ? "text-blue-300" : "text-slate-500")} />
                    <span className="hidden sm:inline">Parâmetros</span>
                  </button>

                  <button 
                    onClick={() => {
                      if (viewMode === 'annual') {
                        setSearchParams({ view: 'month' });
                      } else {
                        setSearchParams({ view: 'annual' });
                      }
                    }}
                    className={cn(
                      "h-[36px] px-2.5 sm:px-3 flex items-center gap-1.5 transition-all rounded-lg text-[10px] font-bold uppercase tracking-wider active:scale-95 shadow-xs cursor-pointer whitespace-nowrap shrink-0",
                      viewMode === 'annual'
                        ? "bg-slate-900 text-white ring-2 ring-blue-500/30"
                        : "bg-slate-700 text-white hover:bg-slate-800"
                    )}
                    title={viewMode === 'annual' ? "Voltar ao Calendário Mensal" : "Abrir planejamento, recessos, ajustes pontuais e homologação anual"}
                  >
                    <CalendarDays size={14} className="text-blue-300 shrink-0" />
                    <span className="hidden sm:inline">{viewMode === 'annual' ? 'Voltar ao Calendário' : 'Calendário Anual'}</span>
                    <span className="inline sm:hidden">Anual</span>
                  </button>
                </>
              )}

              <button 
                onClick={() => setShowPrintOptions(true)}
                title="Abrir centro de impressão e exportar relatórios do calendário"
                className={cn(SYS_BTN.doc, "h-[36px] px-2.5 sm:px-3.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0")}
              >
                <Printer size={14} className="shrink-0" />
                <span className="hidden sm:inline">Imprimir Relatórios</span>
                <span className="inline sm:hidden">Relatórios</span>
              </button>

              {canManageCalendar && (
                <>
                  <div className="hidden sm:block w-px h-5 bg-slate-200 mx-0.5 shrink-0" />
                  <button 
                    onClick={() => {
                      setSelectedEvent(null);
                      setEditScope('specific');
                      setFormData({
                        title: 'Dia de Aula',
                        description: '',
                        start_date: '',
                        end_date: '',
                        type: 'class_day',
                        class_id: '',
                        subject_id: ''
                      });
                      setIsEditing(true);
                    }}
                    className={cn(SYS_BTN.new, "h-[36px] px-3 sm:px-4 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 ml-auto sm:ml-0")}
                    title="Novo Registro"
                  >
                    <Plus size={14} className="shrink-0" />
                    <span className="hidden sm:inline">Novo Registro</span>
                    <span className="inline sm:hidden">Novo</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Row 2: Controles de Visão e Período à Esquerda; Resumo de Aulas à Direita */}
          {viewMode !== 'management' && viewMode !== 'annual' && (
            <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-2.5 pt-2 border-t border-slate-100 animate-in fade-in duration-300">
              
              {/* Esquerda: Seletor de Visão + Navegação de Período */}
              <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
                {/* Seletor de Visão */}
                <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200/70 shadow-inner h-[36px] w-fit shrink-0">
                  <button 
                    onClick={() => setViewMode('month')}
                    title="Visualizar calendário no modo mensal"
                    className={cn(
                      "px-2.5 sm:px-3 py-1 rounded-md text-[9px] sm:text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap",
                      viewMode === 'month' ? "bg-white text-slate-900 shadow-xs border border-slate-200/70" : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    Mês
                  </button>
                  <button 
                    onClick={() => setViewMode('year')}
                    title="Visualizar calendário panorâmico do ano inteiro"
                    className={cn(
                      "px-2.5 sm:px-3 py-1 rounded-md text-[9px] sm:text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap",
                      viewMode === 'year' ? "bg-white text-slate-900 shadow-xs border border-slate-200/70" : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    Ano
                  </button>
                  <button 
                    onClick={() => setViewMode('list')}
                    title="Visualizar eventos e aulas em formato de lista cronológica"
                    className={cn(
                      "px-2.5 sm:px-3 py-1 rounded-md text-[9px] sm:text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap",
                      viewMode === 'list' ? "bg-white text-slate-900 shadow-xs border border-slate-200/70" : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    Lista
                  </button>
                </div>

                {/* Navegação de Data Dinâmica */}
                <div className="flex items-center bg-white border border-slate-200 rounded-lg px-1 h-[36px] shadow-2xs w-fit shrink-0 animate-in fade-in zoom-in-95 duration-200">
                  <button 
                    onClick={viewMode === 'month' ? prevMonth : prevYear}
                    className="p-1.5 hover:bg-slate-100 rounded-md transition-all text-slate-500 hover:text-slate-900 active:scale-90 cursor-pointer"
                    title={viewMode === 'month' ? 'Mês anterior' : 'Ano anterior'}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  
                  <div className="px-3 min-w-[115px] text-center border-x border-slate-100 font-sans whitespace-nowrap">
                    <span className="text-[10px] sm:text-[11px] font-bold text-slate-800 uppercase tracking-[0.06em] select-none">
                      {viewMode === 'month' 
                        ? currentDate.toLocaleDateString('pt-BR', { month: 'long' }).replace('.', '')
                        : currentDate.getFullYear()
                      }
                    </span>
                    {viewMode === 'month' && (
                      <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 ml-1.5 tabular-nums select-none">
                        {currentDate.getFullYear()}
                      </span>
                    )}
                  </div>

                  <button 
                    onClick={viewMode === 'month' ? nextMonth : nextYear}
                    className="p-1.5 hover:bg-slate-100 rounded-md transition-all text-slate-500 hover:text-slate-900 active:scale-90 cursor-pointer"
                    title={viewMode === 'month' ? 'Próximo mês' : 'Próximo ano'}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>

                {/* Botão de Resumo (Apenas Visível no Mobile/Tablet) */}
                <button
                  onClick={() => setShowStats(!showStats)}
                  className="lg:hidden ml-auto h-[36px] px-2.5 flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg text-[9px] font-bold uppercase tracking-wider transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                  title="Exibir Resumo de Aulas"
                >
                  <Filter size={12} className="text-slate-500" />
                  <span>{showStats ? 'Ocultar Resumo' : 'Resumo'}</span>
                </button>
              </div>

              {/* Direita: Painel Unificado de Contagem por Dia da Semana Ativo */}
              <div className={cn(
                "items-center justify-start lg:justify-end",
                showStats ? "flex animate-in slide-in-from-top-2 duration-200" : "hidden lg:flex"
              )}>
                {(() => {
                  const activeWeekdays = normalizeClassWeekdays(academicSettings.class_weekdays, []);
                  if (activeWeekdays.length === 0) return null;
                  const weekdayShortLabels: Record<number, string> = {
                    1: 'Segunda', 2: 'Terça', 3: 'Quarta', 4: 'Quinta', 5: 'Sexta', 6: 'Sábado'
                  };
                  const weekdayAccentText: Record<number, string> = {
                    1: 'text-teal-700',
                    2: 'text-emerald-700',
                    3: 'text-sky-700',
                    4: 'text-amber-700',
                    5: 'text-rose-700',
                    6: 'text-violet-700'
                  };
                  return (
                    <div className="inline-flex flex-wrap items-center bg-slate-50/90 border border-slate-200 rounded-lg min-h-[36px] divide-y sm:divide-y-0 sm:divide-x divide-slate-200 shadow-2xs overflow-hidden">
                      {activeWeekdays.map((wDay) => {
                        const count = getEventCount('class_day', wDay);
                        const days = typeof count === 'object' ? count.days : 0;
                        const progress = getClassProgress(wDay);
                        return (
                          <div
                            key={`header-stat-wday-${wDay}`}
                            className="flex items-center gap-2 px-3 py-1.5 font-sans whitespace-nowrap"
                          >
                            <span className="text-[9.5px] font-bold text-slate-600 uppercase tracking-wider">
                              {weekdayShortLabels[wDay] || `Dia ${wDay}`}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <div className="flex items-baseline gap-1 tabular-nums">
                              <span className="text-[11px] font-extrabold text-slate-900 leading-none">{days}</span>
                              <span className={cn("text-[9px] font-bold uppercase tracking-tight", weekdayAccentText[wDay] || 'text-teal-700')}>
                                {days === 1 ? 'Aula' : 'Aulas'}
                              </span>
                            </div>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <div className="flex items-baseline gap-1 tabular-nums">
                              <span className="text-[11px] font-extrabold text-orange-600 leading-none">{progress.remaining}</span>
                              <span className="text-[8.5px] font-bold text-slate-500 uppercase tracking-tight">
                                {progress.remaining === 1 ? 'Resta' : 'Restam'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </div>





      {/* Overlay de Sincronização e Progresso */}
      <AnimatePresence>
        {isSyncing && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-6"
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-lg p-8 max-w-sm w-full shadow-2xl border border-slate-100 flex flex-col items-center text-center"
            >
              <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-6 relative">
                <RefreshCw size={24} className="text-slate-800 animate-spin" />
                <div className="absolute inset-0 rounded-full border-4 border-slate-200 border-t-blue-600 animate-spin" style={{ animationDuration: '3s' }} />
              </div>
              
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-widest mb-2">Processando...</h3>
              <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider mb-6 h-4">
                {syncMessage || 'Sincronizando dados...'}
              </p>

              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
                <motion.div 
                  className="h-full bg-slate-800"
                  initial={{ width: 0 }}
                  animate={{ width: `${isNaN(Number(syncProgress)) ? 0 : syncProgress}%` }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.5 }}
                />
              </div>
              <div className="flex justify-between w-full">
                <span className="text-[10px] font-bold text-slate-800">{syncProgress}%</span>
                <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Aguarde</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Splash do Cronograma Acadêmico (Ciclo Letivo, Semestres e Dias de Aula) */}
      {viewMode !== 'management' && viewMode !== 'annual' && (
        <AcademicScheduleSplash 
          settings={academicSettings} 
          className="mb-4 animate-in fade-in duration-200" 
          onOpenDaysReport={() => setShowInlineDaysReport(prev => !prev)}
        />
      )}

      {/* Relatório de Dias e Meses de Aula Inline (Integrado ao Cronograma) */}
      {viewMode !== 'management' && viewMode !== 'annual' && showInlineDaysReport && (
        <div className="mb-6 animate-in fade-in slide-in-from-top-4 duration-300">
          <DayMonthClassReport
            events={effectiveEvents}
            currentYear={currentDate.getFullYear().toString()}
            institution={institution}
            isInlineView={true}
            onPrint={() => {
              setPrintType('days_and_months');
              setTimeout(() => {
                try {
                  window.print();
                } catch (e) {
                  console.error(e);
                }
              }, 150);
            }}
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {notification && (
          <div className="fixed top-8 left-1/2 -translate-x-1/2 z-[10000]">
            <motion.div 
              initial={{ opacity: 0, y: -20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className={cn(
                "px-8 py-4 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center gap-3 shadow-2xl",
                notification.type === 'success' ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
              )}
            >
              {notification.type === 'success' ? <Check size={16} /> : <X size={16} />}
              {notification.message}
            </motion.div>
          </div>
        )}

        <div className="lg:col-span-12 space-y-6">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-10 h-10 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin" />
            </div>
          ) : viewMode === 'management' ? (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {inspectingClassId ? (
                // --- MODO INSPEÇÃO DE TURMA ---
                (() => {
                  const currentCls = classes.find(c => c.id === inspectingClassId);
                  const currentYearStr = currentDate.getFullYear().toString();
                  const mgmtData = currentCls ? getClassManagementData(currentCls, currentYearStr) : null;
                  const weekdayLabels: Record<number, string> = {
                    1: 'Segunda-feira', 2: 'Terça-feira', 3: 'Quarta-feira', 4: 'Quinta-feira', 5: 'Sexta-feira', 6: 'Sábado'
                  };
                  const activeWeekdayNames = (mgmtData?.targetWeekdays || []).map(d => weekdayLabels[d]).filter(Boolean).join(', ');

                  return (
                    <div className="space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <button 
                            onClick={() => setInspectingClassId(null)}
                            className="w-10 h-10 flex items-center justify-center bg-white text-slate-500 hover:bg-[#0F2A30] hover:text-white transition-all rounded-lg border border-slate-200 cursor-pointer"
                            title="Voltar para lista de turmas"
                          >
                            <ChevronLeft size={18} />
                          </button>
                          <div>
                            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                              {currentCls?.name}
                            </h2>
                            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                              Cronograma de Aulas Detalhado • {currentYearStr}
                              {activeWeekdayNames ? ` · ${activeWeekdayNames}` : ''}
                              {mgmtData ? ` · ${mgmtData.completed}/${mgmtData.letivos} concluídas` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center bg-white border border-slate-200 rounded-lg px-1 h-[36px] shadow-2xs">
                            <button onClick={prevYear} className="p-1.5 hover:bg-slate-100 rounded-md text-slate-500 hover:text-slate-900 cursor-pointer" title="Ano anterior">
                              <ChevronLeft size={14} />
                            </button>
                            <span className="px-2.5 text-xs font-bold text-slate-800 tabular-nums">{currentYearStr}</span>
                            <button onClick={nextYear} className="p-1.5 hover:bg-slate-100 rounded-md text-slate-500 hover:text-slate-900 cursor-pointer" title="Próximo ano">
                              <ChevronRight size={14} />
                            </button>
                          </div>
                          <button 
                            onClick={() => {
                              setSettingsForm(prev => ({
                                ...prev,
                                target_class_ids: [inspectingClassId]
                              }));
                              setShowSettings(true);
                            }}
                            title="Abrir ajustes de regras semanais e semestres para esta turma"
                            className={cn(SYS_BTN.doc, "h-[36px] px-4 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center gap-2")}
                          >
                            <Settings size={14} />
                            Ajustar Regras
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4">
                        {/* Lista Cronológica */}
                        <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-x-auto min-h-[400px]">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200">
                                <th className="px-8 py-5 text-[10px] font-bold text-slate-400 uppercase tracking-widest w-16">#</th>
                                <th className="px-8 py-5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Data</th>
                                <th className="px-8 py-5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Semana</th>
                                <th className="px-8 py-5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Título do Registro</th>
                                <th className="px-8 py-5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Status</th>
                                <th className="px-8 py-5 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">Ações</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(() => {
                                const listEvents = mgmtData?.uniqueEvents || [];
                                if (listEvents.length === 0) {
                                  return (
                                    <tr>
                                      <td colSpan={6} className="px-8 py-14 text-center text-xs font-medium text-slate-500">
                                        Nenhuma data de aula registrada para esta turma em {currentYearStr}. Verifique o dia da semana da turma ou os parâmetros letivos.
                                      </td>
                                    </tr>
                                  );
                                }
                                return listEvents.map((ev, idx) => {
                                  const date = new Date(ev.start_date + 'T12:00:00');
                                  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'long' });
                                  const isDerivedOrGlobal = (typeof ev.id === 'string' && ev.id.startsWith('derived_')) || !ev.class_id;

                                  return (
                                    <tr key={`${ev.id}_${ev.start_date}`} className={cn(
                                      "hover:bg-slate-50/50 transition-colors group",
                                      ev.type === 'excused_class' && "opacity-60 grayscale-[0.5]"
                                    )}>
                                      <td className="px-8 py-4 text-xs font-bold text-slate-400 tabular-nums">
                                        {String(idx + 1).padStart(2, '0')}
                                      </td>
                                      <td className="px-8 py-4">
                                        <div className="flex flex-col">
                                          <span className="text-sm font-bold text-slate-900 tabular-nums">{formatDateForDisplay(ev.start_date)}</span>
                                          <span className="text-[10px] font-bold text-slate-500 uppercase">{weekday}</span>
                                        </div>
                                      </td>
                                      <td className="px-8 py-4">
                                        <span className="text-[10px] font-mono font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                                          W{getWeekId(ev.start_date).split('W')[1]}
                                        </span>
                                      </td>
                                      <td className="px-8 py-4">
                                        <span className="text-sm font-bold text-slate-600">{ev.title}</span>
                                      </td>
                                      <td className="px-8 py-4">
                                        <span className={cn(
                                          "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                                          ev.type === 'class_day' ? "bg-slate-50 text-blue-700 border-slate-200" : 
                                          ev.type === 'cancelled_class' ? "bg-rose-50 text-rose-700 border-rose-100" :
                                          ev.type === 'exam' ? "bg-amber-50 text-amber-700 border-amber-200" :
                                          "bg-slate-100 text-slate-500 border-slate-200"
                                        )}>
                                          {ev.type === 'class_day' ? 'Letivo' : ev.type === 'cancelled_class' ? 'Cancelado' : ev.type === 'exam' ? 'Avaliação' : 'Abonado'}
                                        </span>
                                      </td>
                                      <td className="px-8 py-4 text-right">
                                        <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                          <button 
                                            onClick={async () => {
                                              let nextType: CalendarEvent['type'] = 'class_day';
                                              let nextTitle = 'Dia de Aula';
                                              
                                              if (ev.type === 'class_day') {
                                                nextType = 'excused_class';
                                                nextTitle = 'Aula Abonada';
                                              } else if (ev.type === 'excused_class') {
                                                nextType = 'cancelled_class';
                                                nextTitle = 'Aula Cancelada';
                                              }

                                              if (isDerivedOrGlobal) {
                                                await saveData('calendar_events', null, {
                                                  title: nextTitle + (currentCls ? ` - ${currentCls.name}` : ''),
                                                  description: ev.description || 'Ajuste via Grade Acadêmica',
                                                  start_date: ev.start_date,
                                                  end_date: ev.end_date || ev.start_date,
                                                  type: nextType,
                                                  class_id: currentCls?.id || null,
                                                  unit_id: currentCls?.unit_id || ev.unit_id || (selectedUnitId !== 'all' ? selectedUnitId : 'matriz'),
                                                  user_id: userAuth?.uid || '',
                                                  created_at: new Date().toISOString()
                                                });
                                              } else {
                                                const baseTitle = ev.title.split(' - ')[0].trim();
                                                const relatedEvents = events.filter(rv => 
                                                  rv.start_date === ev.start_date && 
                                                  ['class_day', 'excused_class', 'cancelled_class'].includes(rv.type) &&
                                                  rv.title.split(' - ')[0].trim() === baseTitle
                                                );

                                                if (relatedEvents.length > 1) {
                                                  const updates = relatedEvents.map(re => {
                                                    const suffix = re.title.includes(' - ') ? ' - ' + re.title.split(' - ')[1] : '';
                                                    return saveData('calendar_events', re.id, { 
                                                      ...re, 
                                                      type: nextType, 
                                                      title: nextTitle + suffix 
                                                    });
                                                  });
                                                  await Promise.all(updates);
                                                } else {
                                                  await saveData('calendar_events', ev.id, { ...ev, type: nextType, title: nextTitle });
                                                }
                                              }
                                              
                                              fetchData();
                                            }}
                                            className={cn(
                                              "p-2 rounded-lg transition-all cursor-pointer",
                                              ev.type === 'class_day' ? "bg-slate-100 text-slate-400 hover:bg-slate-900 hover:text-white" : 
                                              ev.type === 'cancelled_class' ? "bg-rose-100 text-rose-600 hover:bg-rose-600 hover:text-white" :
                                              "bg-blue-100 text-slate-800 hover:bg-slate-800 hover:text-white"
                                            )}
                                            title={ev.type === 'class_day' ? 'Abonar Aula' : ev.type === 'excused_class' ? 'Cancelar Aula' : 'Retornar para Letivo'}
                                          >
                                            <CheckCircle2 size={16} />
                                          </button>
                                          {canDelete && (
                                            <button 
                                              onClick={async () => {
                                                if (isDerivedOrGlobal) {
                                                  await saveData('calendar_events', null, {
                                                    title: `Aula Cancelada${currentCls ? ` - ${currentCls.name}` : ''}`,
                                                    description: 'Data removida via Grade Acadêmica',
                                                    start_date: ev.start_date,
                                                    end_date: ev.end_date || ev.start_date,
                                                    type: 'cancelled_class',
                                                    class_id: currentCls?.id || null,
                                                    unit_id: currentCls?.unit_id || ev.unit_id || (selectedUnitId !== 'all' ? selectedUnitId : 'matriz'),
                                                    user_id: userAuth?.uid || '',
                                                    created_at: new Date().toISOString()
                                                  });
                                                  fetchData();
                                                } else {
                                                  handleDelete(ev.id);
                                                }
                                              }}
                                              className="p-2 bg-rose-50 text-rose-400 hover:bg-rose-600 hover:text-white rounded-lg transition-all cursor-pointer"
                                              title={isDerivedOrGlobal ? 'Cancelar esta data' : 'Remover Data'}
                                            >
                                              <Trash2 size={16} />
                                            </button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                });
                              })()}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                // --- MODO LISTA DE TURMAS ---
                (() => {
                  const currentYearStr = currentDate.getFullYear().toString();
                  const weekdayLabels: Record<number, string> = {
                    1: 'Segunda-feira', 2: 'Terça-feira', 3: 'Quarta-feira', 4: 'Quinta-feira', 5: 'Sexta-feira', 6: 'Sábado'
                  };
                  const yearEvents = effectiveEvents.filter(e => e.start_date && e.start_date.startsWith(currentYearStr));
                  const holidayDates = new Set(
                    yearEvents
                      .filter(e => e.type?.includes('holiday') && blockingHolidayDates.has(e.start_date))
                      .map(e => e.start_date)
                  );
                  const allHolidayCount = new Set(
                    yearEvents
                      .filter(e => e.type?.includes('holiday'))
                      .map(e => e.start_date)
                  ).size;

                  const academicInstitutionDates = new Set(
                    yearEvents
                      .filter(e =>
                        (e.type === 'class_day' && !blockingHolidayDates.has(e.start_date)) ||
                        e.type === 'excused_class' ||
                        e.type === 'exam' ||
                        (e.type === 'event' && e.title?.toLowerCase().includes('aula'))
                      )
                      .map(e => e.start_date)
                  );

                  const classSummaries = classes.map(cls => ({
                    cls,
                    summary: getClassManagementData(cls, currentYearStr)
                  }));

                  const activeSummaries = classSummaries.filter(item => !item.cls.status || item.cls.status === 'Ativo');
                  const totalTurmasAulas = activeSummaries.reduce((sum, item) => sum + item.summary.letivos, 0);
                  const totalTurmasAulasConcluidas = activeSummaries.reduce((sum, item) => sum + item.summary.completed, 0);
                  const completionRate = totalTurmasAulas > 0 ? Math.round((totalTurmasAulasConcluidas / totalTurmasAulas) * 100) : 0;

                  return (
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
                      <div className="xl:col-span-2 space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Cronograma de Aulas por Turma</h2>
                            <p className="text-[11px] text-slate-500 font-bold uppercase tracking-widest">Resumo anual ({currentYearStr}) e ajuste individual de datas</p>
                          </div>

                          <div className="flex items-center bg-white border border-slate-200 rounded-lg px-1 h-[36px] shadow-2xs shrink-0">
                            <button
                              onClick={prevYear}
                              className="p-1.5 hover:bg-slate-100 rounded-md transition-all text-slate-500 hover:text-slate-900 cursor-pointer"
                              title="Ano anterior"
                            >
                              <ChevronLeft size={14} />
                            </button>
                            <span className="px-3 text-xs font-bold text-slate-800 tabular-nums select-none">
                              {currentYearStr}
                            </span>
                            <button
                              onClick={nextYear}
                              className="p-1.5 hover:bg-slate-100 rounded-md transition-all text-slate-500 hover:text-slate-900 cursor-pointer"
                              title="Próximo ano"
                            >
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        </div>

                        <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200">
                                <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Turma</th>
                                <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Início/Fim</th>
                                <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Dias Letivos</th>
                                <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Concluídas</th>
                                <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">Ações</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {classSummaries.map(({ cls, summary }) => {
                                const weekdayText = summary.targetWeekdays
                                  .map(d => weekdayLabels[d])
                                  .filter(Boolean)
                                  .join(' / ');

                                return (
                                  <tr key={cls.id} className="hover:bg-slate-50/50 transition-colors">
                                    <td className="px-6 py-4">
                                      <div className="flex flex-col">
                                        <span className="text-sm font-bold text-slate-900">{cls.name}</span>
                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">
                                          {cls.code}{weekdayText ? ` · ${weekdayText}` : ''}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                      <div className="flex flex-col items-center tabular-nums">
                                        <span className="text-[10px] font-bold text-slate-600">
                                          {summary.startDate ? formatDateForDisplay(summary.startDate) : '-'}
                                        </span>
                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">até</span>
                                        <span className="text-[10px] font-bold text-slate-600">
                                          {summary.endDate ? formatDateForDisplay(summary.endDate) : '-'}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                      <div className="flex flex-col items-center gap-0.5 tabular-nums">
                                        <span className={cn(
                                          "px-3 py-1 rounded-full text-[11px] font-bold border",
                                          summary.letivos > 0 ? "bg-slate-50 text-teal-700 border-teal-200/80" : "bg-slate-50 text-slate-400 border-slate-100"
                                        )}>
                                          {summary.letivos} {summary.letivos === 1 ? 'DIA' : 'DIAS'}
                                        </span>
                                        {summary.excused > 0 && (
                                          <span className="text-[9px] font-bold text-slate-400 uppercase italic">
                                            ({summary.excused} {summary.excused === 1 ? 'abonado' : 'abonados'})
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                      <div className="flex flex-col items-center gap-1 tabular-nums">
                                        <span className="text-xs font-bold text-slate-700">{summary.completed} / {summary.letivos}</span>
                                        <div className="w-16 h-1 bg-slate-100 rounded-full overflow-hidden">
                                          <div 
                                            className="h-full bg-emerald-500 transition-all duration-300" 
                                            style={{ width: `${summary.letivos ? (summary.completed / summary.letivos) * 100 : 0}%` }}
                                          />
                                        </div>
                                      </div>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                      <div className="flex items-center justify-end gap-2">
                                        <button 
                                          onClick={() => setInspectingClassId(cls.id)}
                                          title={`Visualizar cronograma detalhado da turma ${cls.name}`}
                                          className={cn(SYS_BTN.doc, "px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest whitespace-nowrap")}
                                        >
                                          Ver Lista
                                        </button>
                                        <button 
                                          onClick={() => {
                                            setSettingsForm({
                                              ...academicSettings,
                                              target_class_ids: [cls.id]
                                            });
                                            setLastLoadedKey('custom');
                                            setShowSettings(true);
                                          }}
                                          className={cn(SYS_BTN.doc, "p-2 rounded-lg")}
                                          title="Configurações"
                                        >
                                          <Settings2 size={16} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="space-y-6">
                        <div>
                          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Estatísticas de {currentYearStr}</h2>
                          <p className="text-[11px] text-slate-500 font-bold uppercase tracking-widest">Resumo geral da instituição</p>
                        </div>
                        
                        <div className="grid grid-cols-1 gap-4">
                          <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
                            <div className="flex items-center gap-4">
                              <div className="w-12 h-12 bg-slate-50 rounded-lg flex items-center justify-center text-slate-800">
                                <Bookmark size={24} />
                              </div>
                              <div>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Feriados Únicos</p>
                                <p className="text-2xl font-bold text-slate-900 tabular-nums">{allHolidayCount || holidayDates.size}</p>
                              </div>
                            </div>
                            <div className="h-px bg-slate-100 w-full" />
                            <div className="grid grid-cols-2 gap-4">
                              <div className="flex items-center gap-4">
                                <div className="w-12 h-12 bg-emerald-50 rounded-lg flex items-center justify-center text-emerald-600">
                                  <Calendar size={24} />
                                </div>
                                <div>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Dias Letivos</p>
                                  <p className="text-lg font-bold text-slate-900 tabular-nums">{academicInstitutionDates.size}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-4">
                                <div className="w-12 h-12 bg-slate-50 rounded-lg flex items-center justify-center text-slate-800">
                                  <GraduationCap size={24} />
                                </div>
                                <div>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Aulas</p>
                                  <p className="text-lg font-bold text-slate-900 tabular-nums">{totalTurmasAulas}</p>
                                </div>
                              </div>
                            </div>
                            <div className="h-px bg-slate-100 w-full" />
                            <div className="space-y-1.5 pt-1">
                              <div className="flex justify-between items-center text-xs">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Aulas Concluídas</span>
                                <span className="font-bold text-slate-800 tabular-nums">{totalTurmasAulasConcluidas} / {totalTurmasAulas} ({completionRate}%)</span>
                              </div>
                              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div 
                                  className="h-full bg-emerald-500 transition-all duration-500" 
                                  style={{ width: `${completionRate}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          ) : viewMode === 'month' ? (
            <div className="space-y-6 animate-in fade-in zoom-in-95 duration-500">
              <div className="bg-white p-2 sm:p-4 md:p-8 rounded-lg shadow-sm overflow-visible border border-slate-100">
                {/* Calendário Mensal Estilizado */}
                <div className="grid grid-cols-7 gap-px bg-slate-300 border border-slate-300 rounded-lg overflow-visible shadow-xs">
                  {['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map(day => (
                    <div key={day} className="bg-slate-100/90 py-2.5 sm:py-3 text-center border-b border-slate-300">
                      <span className="text-[9px] sm:text-[10px] font-extrabold text-slate-600 uppercase tracking-[0.1em] sm:tracking-[0.2em]">{day.substring(0, 3)}</span>
                    </div>
                  ))}
                  
                  {/* Células Vazias (Início do Mês) */}
                  {Array.from({ length: firstDayOfMonth(currentDate.getFullYear(), currentDate.getMonth()) }).map((_, i) => (
                    <div key={`empty-month-${i}`} className="bg-slate-50/40 min-h-[65px] sm:min-h-[90px] md:min-h-[130px] border-r border-b border-slate-200/80" />
                  ))}

                  {/* Dias do Mês */}
                  {Array.from({ length: daysInMonth(currentDate.getFullYear(), currentDate.getMonth()) }).map((_, i) => {
                    const day = i + 1;
                    const dateStr = `${currentDate.getFullYear()}-${(currentDate.getMonth() + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
                    // Use filteredEvents which is already deduplicated
                    const dayEvents = filteredEvents.filter(e => e.start_date === dateStr || (e.end_date && dateStr >= e.start_date && dateStr <= e.end_date))
                      .sort((a, b) => {
                        const typeOrder: Record<string, number> = { 
                          'class_day': 1, 
                          'start_term': 2, 
                          'end_term': 3, 
                          'exam': 4, 
                          'holiday': 5, 
                          'holiday_nac': 6, 
                          'holiday_est': 7, 
                          'holiday_mun': 8, 
                          'event': 9, 
                          'excused_class': 10 
                        };
                        const orderA = typeOrder[a.type] || 99;
                        const orderB = typeOrder[b.type] || 99;
                        return orderA - orderB;
                      });

                    const rawDayEvents = effectiveEvents.filter(e => 
                      e.start_date === dateStr || (e.end_date && dateStr >= e.start_date && dateStr <= e.end_date)
                    );
                    const isToday = todayStr === dateStr;
                    const periodType = getPeriodType(dateStr, academicSettings);
                    const isCancelled = dayEvents.some(e => e.type === 'cancelled_class');
                    const isExcused = dayEvents.some(e => e.type === 'excused_class');
                    const isVacation = periodType === 'vacation' || periodType === 'recess' || dayEvents.some(e => e.title.toLowerCase().includes('férias') || e.title.toLowerCase().includes('recesso'));
                    const isHolidayCell = dayEvents.some(e => {
                      const isH = e.type?.includes('holiday');
                      if (!isH) return false;
                      const titleLower = e.title?.toLowerCase() || '';
                      return !['servidor público', 'santo antônio', 'dia do professor'].some(nb => titleLower.includes(nb));
                    });

                    const hasClassDay = dayEvents.some(e => e.type === 'class_day' || e.type === 'excused_class');
                    const wDay = getWeekdayIndex(dateStr);
                    const WEEKDAY_CELL_BG: Record<number, string> = {
                      1: 'bg-teal-50/50',
                      2: 'bg-emerald-50/50',
                      3: 'bg-sky-50/60',
                      4: 'bg-amber-50/60',
                      5: 'bg-rose-50/50',
                      6: 'bg-violet-50/50'
                    };
                    const classDayBg = hasClassDay ? (WEEKDAY_CELL_BG[wDay] || 'bg-teal-50/40') : '';

                    return (
                      <motion.div 
                        key={`month-day-${day}`}
                        whileHover={{ scale: 1.01, zIndex: 50 }}
                        whileTap={{ scale: 0.98, backgroundColor: 'rgba(13, 148, 136, 0.06)' }}
                        onClick={() => {
                          if (canManageCalendar) {
                            setEditScope('specific');
                            setFormData({
                              title: 'Dia de Aula',
                              description: '',
                              start_date: dateStr,
                              end_date: dateStr,
                              type: 'class_day',
                              class_id: '',
                              subject_id: ''
                            });
                            setSelectedEvent(null);
                            setIsEditing(true);
                          }
                        }}
                        className={cn(
                          "min-h-[65px] sm:min-h-[90px] md:min-h-[130px] p-1 sm:p-1.5 md:p-2 flex flex-col gap-1 transition-all group/cell overflow-visible cursor-pointer relative border-r border-b border-slate-200/90",
                          !isToday && !isVacation && !isHolidayCell && !classDayBg ? "bg-white" : "",
                          classDayBg,
                          isToday && "bg-slate-50/20",
                          isVacation && "bg-stripes-slate",
                          isHolidayCell && "bg-stripes-red"
                        )}
                      >
                        {/* Contorno da cor litúrgica católica do dia ao passar o mouse */}
                        <div 
                          className="absolute inset-0 pointer-events-none opacity-0 group-hover/cell:opacity-100 transition-opacity duration-300 z-10 -m-[1px]"
                          style={{
                            borderColor: getLiturgicalColorObj(dateStr).color,
                            borderWidth: '2px',
                            borderStyle: 'solid'
                          }}
                          title={getLiturgicalColorObj(dateStr).label}
                        />

                        {/* Indicador visual de Aula Cancelada (um "X" translúcido sobre a célula) */}
                        {isCancelled && (
                          <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10 select-none">
                            <svg className="w-full h-full stroke-rose-500/40" viewBox="0 0 100 100" preserveAspectRatio="none">
                              <line x1="5" y1="5" x2="95" y2="95" strokeWidth="3" strokeLinecap="round" />
                              <line x1="95" y1="5" x2="5" y2="95" strokeWidth="3" strokeLinecap="round" />
                            </svg>
                          </div>
                        )}

                        <div className="flex justify-between items-start">
                          <div className="relative group/date">
                            <span className={cn(
                              "w-5 h-5 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-[10px] sm:text-xs font-bold transition-all",
                              isToday ? "bg-slate-800 text-white shadow-lg shadow-none" : "text-slate-500 group-hover/cell:text-slate-800"
                            )}>
                              {day}
                            </span>

                            {/* Tooltip do Dia (Resumo) - Agora vinculado apenas ao número do dia */}
                            {dayEvents.length > 0 && (
                              <div className="absolute left-0 bottom-full mb-2 w-max min-w-[160px] max-w-[240px] z-[250] pointer-events-none hidden group-hover/date:block animate-in fade-in slide-in-from-bottom-2 duration-300">
                                <div className="bg-white border border-slate-200 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.3)] rounded-lg p-4 text-[10px] font-bold text-slate-700 whitespace-normal leading-tight ring-4 ring-black/5">
                                  <div className="text-slate-400 text-[8px] uppercase tracking-[0.2em] mb-3 pb-2 border-b border-slate-50 flex justify-between items-center">
                                    <span>Resumo do Dia {day}</span>
                                    <Calendar size={10} />
                                  </div>
                                  <div className="space-y-3">
                                    {dayEvents.map(de => {
                                      const cls = classes.find(c => c.id === de.class_id);
                                      const isH = de.type.includes('holiday');
                                      return (
                                        <div key={`summary-${de.id}`} className="space-y-1.5">
                                          <div className="flex items-center gap-2">
                                            <div className={cn("w-2 h-2 rounded-full shrink-0", isH ? "bg-red-500" : "bg-slate-500")} />
                                            <span className={cn("uppercase", isH ? "text-red-600" : "text-slate-800")}>
                                              {de.title.replace(/\[METADATA:\{[\s\S]*?\}\]/g, '').split(' - ')[0]}
                                            </span>
                                          </div>
                                          {cls && (
                                            <div className="flex items-center gap-2 pl-4 text-slate-500 font-medium text-[9px]">
                                              <School size={10} className="text-slate-300" />
                                              <span>Turma: {cls.name}</span>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="absolute -bottom-1.5 left-3 w-3 h-3 bg-white border-r border-b border-slate-200 rotate-45" />
                              </div>
                            )}
                          </div>
                          {canManageCalendar && (
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEvent(null);
                                setEditScope('specific');
                                setFormData({
                                  title: 'Dia de Aula',
                                  description: '',
                                  start_date: dateStr,
                                  end_date: dateStr,
                                  type: 'class_day',
                                  class_id: '',
                                  subject_id: ''
                                });
                                setIsEditing(true);
                              }}
                              title={`Adicionar novo evento ou registro em ${dateStr}`}
                              className="hidden md:block opacity-0 group-hover/cell:opacity-100 p-1 text-teal-800 hover:bg-teal-100 rounded-lg transition-all cursor-pointer"
                            >
                              <Plus size={14} />
                            </button>
                          )}
                        </div>

                        {/* Resumo de Eventos e Turmas - Desktop View */}
                        <div className="hidden md:flex flex-col gap-1 mt-1 overflow-visible flex-1 pb-1">
                          {dayEvents.map(event => {
                            const { eventLabel, classNamesList, courseSummary } = getDayEventCellDisplay(event, rawDayEvents, dateStr);
                            return (
                            <div 
                              key={event.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEdit(event);
                              }}
                                className={cn(
                                  "relative group px-1.5 py-1 rounded-lg text-[8px] font-bold whitespace-normal break-words leading-[1.15] cursor-pointer transition-all hover:brightness-95 active:scale-95 border hover:z-30",
                                  getTypeStyle(event.type, event.start_date, event.title)
                                )}
                            >
                              {event.type === 'excused_class' || event.type === 'cancelled_class' ? (
                                <div className="flex flex-col py-0.5">
                                  <span className={cn(
                                    "block font-bold",
                                    event.type === 'cancelled_class' ? "line-through text-rose-500" : "text-slate-700"
                                  )}>
                                    {eventLabel}
                                  </span>
                                  {classNamesList.length > 0 ? (
                                    <span className="text-[7px] font-semibold opacity-95 block mt-0.5 text-slate-700">
                                      {classNamesList.join(' • ')}
                                    </span>
                                  ) : courseSummary ? (
                                    <span className="text-[7px] font-medium opacity-90 block mt-0.5">
                                      {courseSummary}
                                    </span>
                                  ) : null}
                                  <span className="text-[6px] font-bold opacity-100 tracking-wider text-slate-500 mt-0.5 no-underline block leading-none">
                                    {event.type === 'excused_class' ? 'ABONADA' : 'CANCELADA'}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-col">
                                  <span className="block font-bold">
                                    {eventLabel}
                                  </span>
                                  {classNamesList.length > 0 ? (
                                    <span className="text-[7px] font-semibold opacity-95 block mt-0.5">
                                      {classNamesList.join(' • ')}
                                    </span>
                                  ) : courseSummary ? (
                                    <span className="text-[7px] font-medium opacity-90 block mt-0.5">
                                      {courseSummary}
                                    </span>
                                  ) : null}
                                </div>
                              )}

                              {/* Tooltip Detalhado no Calendar Grid */}
                              <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-3 w-max min-w-[140px] max-w-[220px] z-[200] pointer-events-none hidden group-hover:block animate-in fade-in slide-in-from-bottom-2 duration-200">
                                <div className="bg-white border border-slate-200 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.2)] rounded-lg p-3.5 text-[10px] font-bold text-slate-700 whitespace-normal leading-tight ring-4 ring-black/5">
                                  <div className="text-slate-800 mb-2.5 border-b border-blue-50 pb-2 flex items-center gap-2">
                                    <div className={cn(
                                      "w-2 h-2 rounded-full shrink-0 shadow-sm", 
                                      event.type?.includes('holiday') ? "bg-red-500" : event.type === 'exam' ? "bg-orange-500" : "bg-slate-500"
                                    )} />
                                    <span className="truncate max-w-[170px] uppercase tracking-wide">
                                      {eventLabel}
                                    </span>
                                  </div>
                                  <div className="space-y-1.5 text-slate-600">
                                    {(() => {
                                      const { relatedClasses, courseSummary: tipCourse } = getDayEventCellDisplay(event, rawDayEvents, dateStr);
                                      const sbj = subjects.find(s => s.id === event.subject_id);
                                      return (
                                        <>
                                          {tipCourse && (
                                            <div className="flex items-center gap-1.5 text-[9px] text-slate-800 font-bold pb-1 border-b border-slate-50">
                                              <GraduationCap size={10} className="text-slate-400 shrink-0" />
                                              <span>Curso: {tipCourse}</span>
                                            </div>
                                          )}
                                          {relatedClasses.length > 0 && (
                                            <div className="flex flex-col gap-0.5 text-[9px] text-slate-500 leading-normal">
                                              <span className="text-slate-400 font-bold uppercase tracking-wider text-[8px] flex items-center gap-1">
                                                <School size={8} /> {relatedClasses.length > 1 ? 'Turmas' : 'Turma'}
                                              </span>
                                              <span className="text-slate-800 font-bold">
                                                {relatedClasses.map(c => c.name).join(', ')}
                                              </span>
                                            </div>
                                          )}
                                          {sbj && sbj.name !== tipCourse && (
                                            <div className="flex items-center gap-2 border-t border-slate-50 pt-1.5">
                                              <BookOpen size={10} className="text-slate-400" />
                                              <span className="truncate">{sbj.name}</span>
                                            </div>
                                          )}
                                          {event.description && (
                                            <div className="text-slate-400 font-medium text-[9px] mt-1.5 border-t border-slate-50 pt-1.5 leading-snug italic">
                                              {event.description}
                                            </div>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>
                                </div>
                                {/* Seta do Tooltip */}
                                <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-white border-r border-b border-slate-200 rotate-45" />
                              </div>
                            </div>
                          );})}
                        </div>

                        {/* Resumo de Eventos - Mobile View (Dots Compactos) */}
                        <div className="flex md:hidden flex-wrap gap-1 justify-center mt-auto pb-1">
                          {dayEvents
                            .slice(0, 3)
                            .map(event => (
                              <div 
                                key={event.id}
                                className={cn(
                                  "w-1.5 h-1.5 rounded-full border border-white/60 shadow-xs",
                                  getTypeColor(event.type, event.start_date)
                                )}
                                title={event.title}
                              />
                          ))}
                          {dayEvents.length > 3 && (
                            <span className="text-[7px] font-black text-slate-400 leading-none self-center">
                              +
                            </span>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}

                  {/* Células Vazias (Fim do Mês) */}
                  {(() => {
                    const totalCells = firstDayOfMonth(currentDate.getFullYear(), currentDate.getMonth()) + daysInMonth(currentDate.getFullYear(), currentDate.getMonth());
                    const remaining = (7 - (totalCells % 7)) % 7;
                    return Array.from({ length: remaining }).map((_, i) => (
                      <div key={`empty-end-${i}`} className="bg-white/50 min-h-[65px] sm:min-h-[90px] md:min-h-[130px]" />
                    ));
                  })()}
                </div>

                {renderCalendarLegend()}
              </div>
            </div>
          ) : viewMode === 'year' ? (
            <div className="space-y-8 animate-in fade-in duration-500">
              <div className="bg-white p-8 rounded-lg border border-slate-100 shadow-sm">
                <div className="space-y-12">
                      {/* Primeiro Semestre */}
                  <div className="space-y-6">
                    <div className="flex items-center gap-3">
                      <div className="w-1.5 h-6 bg-slate-800 rounded-full" />
                      <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.2em]">Fluxo do Primeiro Semestre</h4>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                      {[0, 1, 2, 3, 4, 5].map(monthIndex => (
                        <div key={monthIndex} className="p-6 bg-slate-50/50 rounded-lg border border-slate-100 hover:bg-white hover:shadow-xl transition-all duration-300">
                          <h5 className="text-[10px] font-bold text-slate-800 uppercase tracking-widest text-center mb-6 border-b border-slate-200 pb-4">
                            {new Date(currentDate.getFullYear(), monthIndex).toLocaleDateString('pt-BR', { month: 'long' })}
                          </h5>
                          <div className="grid grid-cols-7 gap-1.5">
                            {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, idx) => (
                              <div key={`sem1-${monthIndex}-${d}-${idx}`} className="text-center text-[9px] font-bold text-slate-300 uppercase py-2">{d}</div>
                            ))}
                            {Array.from({ length: firstDayOfMonth(currentDate.getFullYear(), monthIndex) }).map((_, i) => (
                              <div key={`empty-${monthIndex}-${i}`} className="aspect-square" />
                            ))}
                            {Array.from({ length: daysInMonth(currentDate.getFullYear(), monthIndex) }).map((_, i) => {
                              const day = i + 1;
                              const dateStr = `${currentDate.getFullYear()}-${(monthIndex + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
                              const dayEvents = filteredEvents.filter(e => e.start_date === dateStr || (e.end_date && dateStr >= e.start_date && dateStr <= e.end_date));
                              const holiday = dayEvents.find(e => e.type.includes('holiday'));
                              const periodType = getPeriodType(dateStr, academicSettings);
                              const isVacation = periodType === 'vacation' || periodType === 'recess' || dayEvents.some(e => e.title.toLowerCase().includes('férias') || e.title.toLowerCase().includes('recesso'));
                              const isToday = todayStr === dateStr;
                              const hasClassDay = dayEvents.some(e => e.type === 'class_day');
                              const isCancelled = dayEvents.some(e => e.type === 'cancelled_class');
                              const wDay = getWeekdayIndex(dateStr);

                              return (
                                <div 
                                  key={`${monthIndex}-${day}`}
                                  onClick={() => dayEvents.length > 0 && handleEdit(dayEvents[0])}
                                  className={cn(
                                    "aspect-square flex items-center justify-center rounded-lg text-[10px] font-bold transition-all relative border w-full overflow-visible group cursor-pointer hover:z-30",
                                    holiday 
                                      ? "bg-red-50 text-red-600 border-red-100 shadow-sm bg-stripes-red"
                                      : isVacation
                                        ? "bg-slate-50 text-slate-600 border-slate-100 shadow-sm bg-stripes-slate"
                                        : hasClassDay
                                          ? (wDay === 3 ? "bg-sky-50 text-sky-800 border-sky-100 shadow-sm" : wDay === 4 ? "bg-amber-50 text-amber-800 border-amber-100 shadow-sm" : "bg-slate-50 text-slate-800 border-slate-200 shadow-sm")
                                          : dayEvents.length > 0 
                                            ? "bg-slate-50 text-slate-800 border-slate-200 shadow-sm"
                                            : isToday ? "bg-slate-800 text-white border-blue-700 shadow-md scale-110 z-10" : "bg-transparent text-slate-400 border-transparent hover:bg-white hover:border-slate-200"
                                  )}
                                  style={isToday ? {} : {
                                    borderColor: getLiturgicalColorObj(dateStr).color,
                                    borderWidth: '1.5px',
                                    borderStyle: 'solid'
                                  }}
                                  title={getLiturgicalColorObj(dateStr).label}
                                >
                                  {day}

                                  {isCancelled && (
                                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10 select-none">
                                      <svg className="w-full h-full stroke-rose-500/50" viewBox="0 0 100 100" preserveAspectRatio="none">
                                        <line x1="15" y1="15" x2="85" y2="85" strokeWidth="6" strokeLinecap="round" />
                                        <line x1="85" y1="15" x2="15" y2="85" strokeWidth="6" strokeLinecap="round" />
                                      </svg>
                                    </div>
                                  )}

                                  {/* Tooltip no Year View */}
                                  {dayEvents.length > 0 && (
                                    <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-3 w-max min-w-[125px] max-w-[185px] z-[200] pointer-events-none hidden group-hover:block animate-in fade-in slide-in-from-bottom-2 duration-200">
                                      <div className="bg-white border border-slate-200 shadow-2xl rounded-lg p-3 text-[9px] font-bold text-slate-700 whitespace-normal leading-tight ring-4 ring-black/5">
                                        <div className="space-y-2.5">
                                          {dayEvents.slice(0, 3).map(de => (
                                            <div key={de.id} className="border-b border-slate-50 last:border-0 pb-2 last:pb-0">
                                              <div className="text-slate-800 flex items-center gap-2 mb-1">
                                                <div className={cn("w-1.5 h-1.5 rounded-full shadow-sm", de.type.includes('holiday') ? "bg-red-500" : "bg-slate-500")} />
                                                <span className="truncate uppercase tracking-tight">{de.title.split(' - ')[0]}</span>
                                              </div>
                                              <div className="flex items-center gap-1.5 text-[8px] text-slate-400 font-medium">
                                                <School size={8} />
                                                {classes.find(c => c.id === de.class_id)?.name || 'Geral'}
                                              </div>
                                            </div>
                                          ))}
                                          {dayEvents.length > 3 && (
                                            <div className="text-[7px] text-slate-300 text-center uppercase tracking-widest pt-1 border-t border-slate-50">
                                              + {dayEvents.length - 3} outros
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                      <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-white border-r border-b border-slate-200 rotate-45" />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Segundo Semestre */}
                  <div className="space-y-6">
                    <div className="flex items-center gap-3">
                      <div className="w-1.5 h-6 bg-emerald-600 rounded-full" />
                      <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.2em]">Fluxo do Segundo Semestre</h4>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                       {[6, 7, 8, 9, 10, 11].map(monthIndex => (
                        <div key={monthIndex} className="p-6 bg-slate-50/50 rounded-lg border border-slate-100 hover:bg-white hover:shadow-xl transition-all duration-300">
                          <h5 className="text-[10px] font-bold text-slate-800 uppercase tracking-widest text-center mb-6 border-b border-slate-200 pb-4">
                            {new Date(currentDate.getFullYear(), monthIndex).toLocaleDateString('pt-BR', { month: 'long' })}
                          </h5>
                          <div className="grid grid-cols-7 gap-1.5">
                            {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, idx) => (
                              <div key={`sem2-${monthIndex}-${d}-${idx}`} className="text-center text-[9px] font-bold text-slate-300 uppercase py-2">{d}</div>
                            ))}
                            {Array.from({ length: firstDayOfMonth(currentDate.getFullYear(), monthIndex) }).map((_, i) => (
                              <div key={`empty-${monthIndex}-${i}`} className="aspect-square" />
                            ))}
                            {Array.from({ length: daysInMonth(currentDate.getFullYear(), monthIndex) }).map((_, i) => {
                              const day = i + 1;
                              const dateStr = `${currentDate.getFullYear()}-${(monthIndex + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
                              const dayEvents = filteredEvents.filter(e => e.start_date === dateStr || (e.end_date && dateStr >= e.start_date && dateStr <= e.end_date));
                              const holiday = dayEvents.find(e => e.type.includes('holiday'));
                              const periodType = getPeriodType(dateStr, academicSettings);
                              const isVacation = periodType === 'vacation' || periodType === 'recess' || dayEvents.some(e => e.title.toLowerCase().includes('férias') || e.title.toLowerCase().includes('recesso'));
                              const isToday = todayStr === dateStr;
                              const hasClassDay = dayEvents.some(e => e.type === 'class_day');
                              const isCancelled = dayEvents.some(e => e.type === 'cancelled_class');
                              const wDay = getWeekdayIndex(dateStr);

                              return (
                                <div 
                                  key={`${monthIndex}-${day}`}
                                  onClick={() => dayEvents.length > 0 && handleEdit(dayEvents[0])}
                                  className={cn(
                                    "aspect-square flex items-center justify-center rounded-lg text-[10px] font-bold transition-all relative border w-full overflow-visible group cursor-pointer hover:z-30",
                                    holiday 
                                      ? "bg-red-50 text-red-600 border-red-100 shadow-sm bg-stripes-red"
                                      : isVacation
                                        ? "bg-slate-50 text-slate-600 border-slate-100 shadow-sm bg-stripes-slate"
                                        : hasClassDay
                                          ? (wDay === 3 ? "bg-sky-50 text-sky-800 border-sky-100 shadow-sm" : wDay === 4 ? "bg-amber-50 text-amber-800 border-amber-100 shadow-sm" : "bg-slate-50 text-slate-800 border-slate-200 shadow-sm")
                                          : dayEvents.length > 0 
                                            ? "bg-slate-50 text-slate-800 border-slate-200 shadow-sm"
                                            : isToday ? "bg-slate-800 text-white border-blue-700 shadow-md scale-110 z-10" : "bg-transparent text-slate-400 border-transparent hover:bg-white hover:border-slate-200"
                                  )}
                                  style={isToday ? {} : {
                                    borderColor: getLiturgicalColorObj(dateStr).color,
                                    borderWidth: '1.5px',
                                    borderStyle: 'solid'
                                  }}
                                  title={getLiturgicalColorObj(dateStr).label}
                                >
                                  {day}

                                  {isCancelled && (
                                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10 select-none">
                                      <svg className="w-full h-full stroke-rose-500/50" viewBox="0 0 100 100" preserveAspectRatio="none">
                                        <line x1="15" y1="15" x2="85" y2="85" strokeWidth="6" strokeLinecap="round" />
                                        <line x1="85" y1="15" x2="15" y2="85" strokeWidth="6" strokeLinecap="round" />
                                      </svg>
                                    </div>
                                  )}

                                  {/* Tooltip no Year View (Semestre 2) */}
                                  {dayEvents.length > 0 && (
                                    <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-3 w-max min-w-[125px] max-w-[185px] z-[200] pointer-events-none hidden group-hover:block animate-in fade-in slide-in-from-bottom-2 duration-200">
                                      <div className="bg-white border border-slate-200 shadow-2xl rounded-lg p-3 text-[9px] font-bold text-slate-700 whitespace-normal leading-tight ring-4 ring-black/5">
                                        <div className="space-y-2.5">
                                          {dayEvents.slice(0, 3).map(de => (
                                            <div key={de.id} className="border-b border-slate-50 last:border-0 pb-2 last:pb-0">
                                              <div className="text-slate-800 flex items-center gap-2 mb-1">
                                                <div className={cn("w-1.5 h-1.5 rounded-full shadow-sm", de.type.includes('holiday') ? "bg-red-500" : "bg-slate-500")} />
                                                <span className="truncate uppercase tracking-tight">{de.title.split(' - ')[0]}</span>
                                              </div>
                                              <div className="flex items-center gap-1.5 text-[8px] text-slate-400 font-medium">
                                                <School size={8} />
                                                {classes.find(c => c.id === de.class_id)?.name || 'Geral'}
                                              </div>
                                            </div>
                                          ))}
                                          {dayEvents.length > 3 && (
                                            <div className="text-[7px] text-slate-300 text-center uppercase tracking-widest pt-1 border-t border-slate-50">
                                              + {dayEvents.length - 3} outros
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                      <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-white border-r border-b border-slate-200 rotate-45" />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {renderCalendarLegend()}
              </div>
            </div>
          ) : viewMode === 'annual' ? (
            <div className="space-y-4 animate-in fade-in duration-300">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-2xs print:hidden">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSearchParams({ view: 'month' })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                    title="Retornar à grade mensal do calendário"
                  >
                    <ChevronLeft size={14} />
                    <span>Calendário Mensal</span>
                  </button>
                  <span className="text-xs text-slate-500 font-medium hidden sm:inline">
                    Planejamento anual, recessos, feriados locais, ajustes pontuais e homologação de versões
                  </span>
                </div>
                {canManageCalendar && (
                  <button
                    type="button"
                    onClick={() => setShowSettings(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold transition-colors cursor-pointer"
                    title="Abrir Parâmetros Semanais e Semestres (Por Turma)"
                  >
                    <Settings size={13} className="text-slate-500" />
                    <span>Ajustar Parâmetros Semanais</span>
                  </button>
                )}
              </div>

              <AnnualCalendarManager
                onClose={() => setSearchParams({ view: 'month' })}
                onCalendarPublished={async () => {
                  await fetchData();
                  setNotification({ type: 'success', message: 'Calendário anual publicado com sucesso! Eventos e parâmetros sincronizados.' });
                }}
                initialYear={currentDate.getFullYear()}
              />
            </div>
          ) : viewMode === 'list' && Object.keys(groupedEvents).length > 0 ? (
            <div className="space-y-12 animate-in fade-in duration-500">
              <div className="bg-white p-6 rounded-lg border border-slate-100 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-slate-50 text-slate-800 rounded-lg border border-slate-200/50">
                    <ListFilter size={18} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-widest leading-none">Ordenação da Lista</h3>
                  </div>
                </div>
                
                <div className="flex items-center gap-4">
                  <div className="flex bg-slate-50 p-1 rounded-lg border border-slate-100">
                    <button 
                      onClick={() => setSortBy('date')}
                      title="Ordenar lista cronologicamente por data"
                      className={cn(
                        "px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all",
                        sortBy === 'date' ? "bg-white text-slate-800 shadow-sm" : "text-slate-400 hover:text-slate-600"
                      )}
                    >
                      Data
                    </button>
                    <button 
                      onClick={() => setSortBy('title')}
                      title="Ordenar lista alfabeticamente por título"
                      className={cn(
                        "px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all",
                        sortBy === 'title' ? "bg-white text-slate-800 shadow-sm" : "text-slate-400 hover:text-slate-600"
                      )}
                    >
                      Título
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <button 
                      onClick={() => setSortOrder('asc')}
                      className={cn(
                        "p-2.5 rounded-lg transition-all border",
                        sortOrder === 'asc' ? "bg-slate-800 border-blue-700 text-white shadow-lg shadow-none scale-105" : "bg-white border-slate-200 text-slate-400 hover:bg-slate-50"
                      )}
                      title="Ordem Crescente"
                    >
                      <ArrowUpAZ size={16} />
                    </button>
                    <button 
                      onClick={() => setSortOrder('desc')}
                      className={cn(
                        "p-2.5 rounded-lg transition-all border",
                        sortOrder === 'desc' ? "bg-slate-800 border-blue-700 text-white shadow-lg shadow-none scale-105" : "bg-white border-slate-200 text-slate-400 hover:bg-slate-50"
                      )}
                      title="Ordem Decrescente"
                    >
                      <ArrowDownZA size={16} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Seção 1: Eventos e Feriados Manuais */}
              {(Object.entries(groupedEvents) as [string, CalendarEvent[]][]).some(([_, events]) => events.some(e => e.type !== 'class_day' && !e.description?.includes('Cronograma automático'))) && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4 px-2">
                    <h2 className="text-[10px] font-bold text-slate-800 uppercase tracking-[0.3em] bg-slate-50 px-4 py-1.5 rounded-full border border-slate-200">Eventos de Referência</h2>
                    <div className="h-px flex-1 bg-slate-100" />
                  </div>
                  
                  {(Object.entries(groupedEvents) as [string, CalendarEvent[]][]).map(([month, monthEvents]) => {
                    const manualEvents = monthEvents.filter(e => e.type !== 'class_day' && e.type !== 'event' && !e.description?.includes('Cronograma automático'));
                    if (manualEvents.length === 0) return null;

                    return (
                      <div key={`manual-${month}`} className="bg-white rounded-lg border border-slate-100 shadow-sm overflow-hidden">
                        <div className="bg-slate-50/50 px-6 py-3 border-b border-slate-100">
                          <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                            <CalendarIcon size={12} className="text-slate-700" />
                            {month}
                          </h3>
                        </div>
                        <div className="divide-y divide-slate-50">
                          {manualEvents.map(event => (
                            <motion.div 
                              layout
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              key={event.id} 
                              className="px-6 py-4 hover:bg-slate-50/30 transition-all group cursor-pointer flex items-center justify-between gap-6"
                              onClick={() => handleEdit(event)}
                            >
                              <div className="flex items-center gap-6 flex-1 min-w-0">
                                {/* Data Compacta */}
                                <div className="flex flex-col items-center justify-center min-w-[50px] py-1 bg-slate-50 rounded-lg border border-slate-100 group-hover:bg-white group-hover:border-slate-200 transition-colors">
                                  <span className="text-[14px] font-bold text-slate-800 leading-none">
                                    {new Date(event.start_date + 'T00:00:00').getDate()}
                                  </span>
                                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter">
                                    {new Date(event.start_date + 'T00:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                                  </span>
                                </div>

                                <div className="flex flex-col gap-1 flex-1 min-w-0">
                                  <div className="flex items-center gap-3">
                                    <span className={cn(
                                      "px-2 py-0.5 rounded-lg text-[8px] font-bold uppercase tracking-widest border shrink-0",
                                      getTypeStyle(event.type, event.start_date, event.title)
                                    )}>
                                      {getTypeText(event.type, event.description)}
                                    </span>
                                    <h4 className="text-sm font-bold text-slate-800 truncate">
                                      {event.title.replace(/^Dia de Aula - /, '')}
                                    </h4>
                                  </div>
                                  
                                  <div className="flex items-center gap-4">
                                    {event.end_date && event.end_date !== event.start_date && (
                                      <span className="text-[9px] font-bold text-slate-800 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                                        Até {new Date(event.end_date + 'T00:00:00').toLocaleDateString('pt-BR')}
                                      </span>
                                    )}
                                    {(event.class_id || event.subject_id) && (
                                      <div className="flex items-center gap-3">
                                        {event.class_id && (
                                          <span className="text-[9px] font-bold text-slate-400 flex items-center gap-1 uppercase tracking-tight">
                                            <School size={10} />
                                            {classes.find(c => c.id === event.class_id)?.name}
                                          </span>
                                        )}
                                        {event.subject_id && (
                                          <span className="text-[9px] font-bold text-slate-400 flex items-center gap-1 uppercase tracking-tight">
                                            <BookOpen size={10} />
                                            {subjects.find(s => s.id === event.subject_id)?.name}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {event.description && !event.description.includes('Cronograma automático') && (
                                      <span className="text-[10px] font-medium text-slate-400 truncate opacity-60 italic">— {event.description}</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              
                              {canManageCalendar && (
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleEdit(event);
                                    }}
                                    title={`Editar registro: ${event.title}`}
                                    className="p-2 text-slate-400 hover:text-slate-800 hover:bg-white rounded-lg transition-all border border-transparent hover:border-slate-200 shadow-sm hover:shadow-md"
                                  >
                                    <Edit2 size={14} />
                                  </button>
                                  {canDelete && (
                                    <button 
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDelete(event.id, confirmDeleteId === event.id);
                                      }}
                                      title={confirmDeleteId === event.id ? "Clique novamente para confirmar a exclusão" : `Excluir registro: ${event.title}`}
                                      className={cn(
                                        "p-2 rounded-lg transition-all border border-transparent",
                                        confirmDeleteId === event.id 
                                          ? "bg-red-600 text-white animate-pulse shadow-lg" 
                                          : "text-slate-400 hover:text-red-600 hover:bg-white hover:border-red-100 hover:shadow-md"
                                      )}
                                    >
                                      {confirmDeleteId === event.id ? <Check size={14} /> : <Trash2 size={14} />}
                                    </button>
                                  )}
                                </div>
                              )}
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Seção 2: Cronograma Automático */}
              {(Object.entries(groupedEvents) as [string, CalendarEvent[]][]).some(([_, events]) => events.some(e => e.type === 'class_day' || e.description?.includes('Cronograma automático'))) && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4 px-2">
                    <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.3em] bg-slate-100 px-4 py-1.5 rounded-full border border-slate-200">Cronograma de Aulas</h2>
                    <div className="h-px flex-1 bg-slate-100" />
                  </div>
                  
                  {(Object.entries(groupedEvents) as [string, CalendarEvent[]][]).map(([month, monthEvents]) => {
                    const autoEvents = monthEvents.filter(e => e.type === 'class_day' || e.description?.includes('Cronograma automático'));
                    if (autoEvents.length === 0) return null;

                    return (
                      <div key={`auto-${month}`} className="bg-white rounded-lg border border-slate-100 shadow-sm overflow-hidden">
                        <div className="bg-slate-50/50 px-6 py-3 border-b border-slate-100">
                          <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                            <BookOpen size={12} />
                            {month}
                          </h3>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-50">
                          {autoEvents.map(eventItem => {
                            const event = eventItem as any;
                            return (
                              <motion.div 
                                layout
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                key={event.id} 
                                className="p-4 hover:bg-slate-50 transition-all group cursor-pointer flex items-center gap-4"
                                onClick={() => handleEdit(event)}
                              >
                              <div className="w-10 h-10 flex flex-col items-center justify-center bg-slate-100 border border-slate-200 p-0.5 rounded-lg group-hover:bg-white group-hover:border-slate-200 transition-all">
                                <span className="text-[13px] font-bold text-slate-700 leading-none">
                                  {new Date(event.start_date + 'T00:00:00').getDate()}
                                </span>
                                <span className="text-[7px] font-bold text-slate-400 uppercase tracking-tighter">
                                  {new Date(event.start_date + 'T00:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                                </span>
                              </div>
                              <div className="flex-1 min-w-0">
                                <h4 className="text-[11px] font-bold text-slate-800 truncate uppercase tracking-tight">
                                  {event.title.replace(/^Dia de Aula - /, '')}
                                </h4>
                                <div className="flex items-center gap-2">
                                  <span className="text-[8px] font-bold text-slate-700 uppercase tracking-widest">Aula Normal</span>
                                  <div className="w-1 h-1 bg-slate-100 rounded-full" />
                                  <span className="text-[8px] font-bold text-slate-400 uppercase truncate">
                                    {event._count && event._count > 1 ? 'Múltiplas Turmas' : (classes.find(c => c.id === event.class_id)?.name || 'Geral')}
                                  </span>
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white p-8 rounded-lg border-2 border-dashed border-slate-200 text-center flex flex-col items-center gap-4">
              <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-lg flex items-center justify-center">
                <CalendarIcon size={24} />
              </div>
              <div>
                <p className="text-base font-bold text-slate-600">Nenhum evento encontrado</p>
                <p className="text-xs text-slate-400">Tente ajustar seus filtros ou pesquisar por outro termo.</p>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>


      <AnimatePresence>
        {isEditing && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[200] flex items-center justify-center p-2 sm:p-4 print:hidden">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="bg-white max-w-lg w-full rounded-lg shadow-2xl overflow-hidden border border-slate-200 max-h-[96vh] flex flex-col"
            >
              <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-100 relative shrink-0">
                <button 
                  type="button"
                  onClick={() => setIsEditing(false)}
                  title="Fechar janela de edição de evento"
                  className="absolute top-4 sm:top-5 right-4 sm:right-6 p-1.5 hover:bg-slate-50 rounded-lg transition-all text-slate-400 hover:text-slate-600"
                >
                  <X size={18} />
                </button>
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shadow-sm border",
                    getTypeStyle(formData.type)
                  )}>
                    <CalendarPlus size={16} className="sm:size-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-800 tracking-tight leading-tight">
                      {selectedEvent ? 'Editar Registro' : 'Novo Registro'}
                    </h3>
                    <p className="text-[8px] sm:text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-0.5 whitespace-nowrap">Gestão de Calendário</p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 custom-scrollbar">
                {!canManageCalendar && (
                  <div className="bg-amber-50 border border-amber-200 p-2.5 sm:p-3 rounded-lg flex items-start gap-2">
                    <Info size={14} className="text-amber-600 mt-0.5 shrink-0" />
                    <p className="text-[10px] font-bold text-amber-800 leading-tight text-left">Somente leitura. Apenas administradores podem fazer alterações.</p>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1">Tipo de Registro</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2">
                    {(() => {
                      const EVENT_TYPE_STYLES: Record<string, { card: string; icon: string; text: string; dot: string }> = {
                        holiday_nac: {
                          card: 'bg-rose-50 border-rose-600 ring-2 ring-rose-100',
                          icon: 'bg-rose-600 text-white',
                          text: 'text-rose-700',
                          dot: 'bg-rose-600 shadow-rose-200'
                        },
                        holiday_mun: {
                          card: 'bg-amber-50 border-amber-600 ring-2 ring-amber-100',
                          icon: 'bg-amber-600 text-white',
                          text: 'text-amber-700',
                          dot: 'bg-amber-600 shadow-amber-200'
                        },
                        exam: {
                          card: 'bg-orange-50 border-orange-600 ring-2 ring-orange-100',
                          icon: 'bg-orange-600 text-white',
                          text: 'text-orange-700',
                          dot: 'bg-orange-600 shadow-orange-200'
                        },
                        class_day: {
                          card: 'bg-teal-50 border-teal-600 ring-2 ring-teal-100',
                          icon: 'bg-teal-600 text-white',
                          text: 'text-teal-800',
                          dot: 'bg-teal-600 shadow-teal-200'
                        },
                        excused_class: {
                          card: 'bg-slate-50 border-slate-600 ring-2 ring-slate-200',
                          icon: 'bg-slate-600 text-white',
                          text: 'text-slate-700',
                          dot: 'bg-slate-600 shadow-slate-200'
                        },
                        cancelled_class: {
                          card: 'bg-rose-50 border-rose-600 ring-2 ring-rose-100',
                          icon: 'bg-rose-600 text-white',
                          text: 'text-rose-700',
                          dot: 'bg-rose-600 shadow-rose-200'
                        }
                      };
                      return [
                        { id: 'holiday_nac', label: 'Nacional', icon: <Globe size={12} />, desc: 'Feriado Federal' },
                        { id: 'holiday_mun', label: 'Municipal', icon: <MapPin size={12} />, desc: 'Padroeiro/Local' },
                        { id: 'exam', label: 'Avaliação', icon: <GraduationCap size={12} />, desc: 'Provas/Testes' },
                        { id: 'class_day', label: 'Aula Normal', icon: <BookOpen size={12} />, desc: 'Dia Letivo' },
                        { id: 'excused_class', label: 'Aula Abonada', icon: <Divide size={12} />, desc: 'Dispensa/Abono' },
                        { id: 'cancelled_class', label: 'Aula Cancelada', icon: <Ban size={12} />, desc: 'Aula Nula' }
                      ].map(type => {
                        const isSelected = formData.type === type.id;
                        const activeStyle = EVENT_TYPE_STYLES[type.id] || EVENT_TYPE_STYLES.class_day;
                        return (
                          <button
                            key={type.id}
                            type="button"
                            disabled={!canManageCalendar}
                            title={`Selecionar tipo: ${type.label} (${type.desc})`}
                            onClick={() => {
                              if (formData.type === type.id) {
                                setFormData({ ...formData, type: 'class_day', title: 'Aula Normal' });
                              } else {
                                const isExcused = type.id === 'excused_class';
                                const isCancelled = type.id === 'cancelled_class';
                                const defaultClassId = isCancelled ? '' : formData.class_id;
                                setFormData({
                                  ...formData, 
                                  type: type.id as any,
                                  title: type.label,
                                  class_id: defaultClassId
                                });
                                if (isCancelled) {
                                  setEditScope('all');
                                } else if (isExcused) {
                                  setEditScope('specific');
                                }
                              }
                            }}
                            className={cn(
                              "relative flex flex-col p-2 sm:p-2.5 rounded-lg border-2 transition-all text-left group cursor-pointer",
                              isSelected
                                ? activeStyle.card
                                : "bg-white border-slate-100 opacity-65 grayscale hover:grayscale-0 hover:opacity-100 hover:border-slate-200"
                            )}
                          >
                            <div className={cn(
                              "w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center mb-1 sm:mb-1.5 transition-transform group-hover:scale-110",
                              isSelected ? activeStyle.icon : "bg-slate-100 text-slate-400"
                            )}>
                              {type.icon}
                            </div>
                            <p className={cn(
                              "text-[10px] sm:text-[11px] font-bold uppercase tracking-tight leading-tight",
                              isSelected ? activeStyle.text : "text-slate-500"
                            )}>{type.label}</p>
                            <p className="hidden xs:block text-[8px] sm:text-[8.5px] font-medium text-slate-400 leading-none mt-0.5">{type.desc}</p>
                            
                            {isSelected && (
                              <div className={cn("absolute top-1 sm:top-1.5 right-1 sm:right-1.5 w-3 h-3 sm:w-3.5 sm:h-3.5 flex items-center justify-center rounded-full shadow-sm", activeStyle.dot)}>
                                <Check size={6} className="text-white" />
                              </div>
                            )}
                          </button>
                        );
                      });
                    })()}
                    </div>
                  </div>

                  {/* Datas */}
                  <div className="space-y-2">
                    <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1 block">Período</label>
                    <div className="grid grid-cols-2 gap-2 sm:gap-3">
                      <div className="relative">
                        <input 
                          required
                          readOnly={!canManageCalendar}
                          type="date"
                          min={DATE_INPUT_MIN}
                          max={DATE_INPUT_MAX}
                          title="Selecionar data de início do evento"
                          value={formData.start_date}
                          onChange={e => {
                            const newDate = sanitizeDateInput(e.target.value, formData.start_date);
                            setFormData({
                              ...formData, 
                              start_date: newDate, 
                              end_date: isValidDateString(newDate) && (!formData.end_date || formData.end_date < newDate) ? newDate : formData.end_date
                            });
                          }}
                          className={cn(
                            "w-full px-3 sm:px-4 py-2 sm:py-2.5 border rounded-lg text-xs font-bold text-slate-700 focus:ring-4 focus:bg-white transition-all outline-none",
                            formData.start_date && !isValidDateString(formData.start_date)
                              ? "bg-rose-50/40 border-rose-500 focus:ring-rose-500/10 focus:border-rose-600"
                              : "bg-slate-50 border-slate-200 focus:ring-teal-500/10 focus:border-teal-600"
                          )}
                        />
                        <span className="absolute -top-1.5 left-2 px-1 bg-white text-[6.5px] font-bold text-slate-400 uppercase border border-slate-100 rounded font-sans">Início</span>
                      </div>
                      <div className="relative">
                        <input 
                          readOnly={!canManageCalendar}
                          type="date"
                          min={DATE_INPUT_MIN}
                          max={DATE_INPUT_MAX}
                          title="Selecionar data de término do evento"
                          value={formData.end_date}
                          onChange={e => setFormData({...formData, end_date: sanitizeDateInput(e.target.value, formData.end_date)})}
                          className={cn(
                            "w-full px-3 sm:px-4 py-2 sm:py-2.5 border rounded-lg text-xs font-bold text-slate-700 focus:ring-4 focus:bg-white transition-all outline-none",
                            formData.end_date && !isValidDateString(formData.end_date)
                              ? "bg-rose-50/40 border-rose-500 focus:ring-rose-500/10 focus:border-rose-600"
                              : "bg-slate-50 border-slate-200 focus:ring-teal-500/10 focus:border-teal-600"
                          )}
                        />
                        <span className="absolute -top-1.5 left-2 px-1 bg-white text-[6.5px] font-bold text-slate-400 uppercase border border-slate-100 rounded font-sans">Término</span>
                      </div>
                    </div>
                  </div>

                  {/* Título e Escopo de Aplicação */}
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1 font-sans">Identificação</label>
                      <input 
                        required
                        readOnly={!canManageCalendar}
                        type="text"
                        placeholder="Título do evento..."
                        title="Informar o título ou descrição breve do registro no calendário"
                        value={formData.title}
                        onChange={e => setFormData({...formData, title: e.target.value})}
                        className="w-full px-3 sm:px-4 py-2 sm:py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:ring-4 focus:ring-teal-500/10 focus:bg-white focus:border-teal-600 transition-all outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1 block mb-1 font-sans">Escopo do Registro</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={!canManageCalendar || formData.type === 'excused_class'}
                            title="Aplicar este registro a todas as turmas do período selecionado"
                            onClick={() => {
                              setEditScope('all');
                              setFormData(prev => ({ ...prev, class_id: '' }));
                            }}
                            className={cn(
                              "py-2 sm:py-2.5 px-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider border rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer",
                              editScope === 'all'
                                ? "bg-[#0F2A30] border-[#0F2A30] text-white shadow-md"
                                : "bg-white border-slate-200 text-slate-500 hover:bg-slate-100",
                              formData.type === 'excused_class' && "opacity-50 cursor-not-allowed bg-slate-50 border-slate-100 text-slate-300"
                            )}
                          >
                            Período Total
                          </button>
                          <button
                            type="button"
                            disabled={!canManageCalendar}
                            title="Aplicar este registro especificamente a uma turma"
                            onClick={() => {
                              setEditScope('specific');
                            }}
                            className={cn(
                              "py-2 sm:py-2.5 px-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider border rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer",
                              editScope === 'specific'
                                ? "bg-[#0F2A30] border-[#0F2A30] text-white shadow-md"
                                : "bg-white border-slate-200 text-slate-500 hover:bg-slate-100"
                            )}
                          >
                            Classe / Turma
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1 block font-sans">
                          {editScope === 'all' ? 'Dia de Aula Afetado' : 'Vincular Turma'}
                        </label>
                        {editScope === 'all' ? (
                          <div className="w-full px-3 py-2 sm:py-2.5 bg-slate-50 border border-slate-100 rounded-lg text-xs font-bold text-slate-400 cursor-not-allowed uppercase">
                            Todas as Turmas ({getWeekdayName(formData.start_date) || 'Dia Selecionado'})
                          </div>
                        ) : (
                          <select
                            required={editScope === 'specific'}
                            disabled={!canManageCalendar}
                            title="Selecionar a turma vinculada a este evento"
                            value={formData.class_id}
                            onChange={e => setFormData({...formData, class_id: e.target.value})}
                            className="w-full px-3 py-2 sm:py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 appearance-none focus:ring-4 focus:ring-teal-500/10 focus:bg-white focus:border-teal-600 transition-all outline-none"
                          >
                            <option value="">Selecione a Turma...</option>
                            {getFilteredClassesForDate(formData.start_date, formData.class_id).map(c => (
                              <option key={c.id} value={c.id}>
                                {c.name}{isClassRegularOnDate(c, formData.start_date) ? ' [Dia Regular]' : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex gap-2 pt-3 border-t border-slate-200 shrink-0">
                  {selectedEvent && canManageCalendar && canDelete && (
                    <button 
                      type="button"
                      onClick={() => handleDelete(selectedEvent.id)}
                      className={cn(SYS_BTN.delete, "p-2 sm:p-3")}
                      title="Excluir Lançamento"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                  <button 
                    type="button"
                    onClick={() => setIsEditing(false)}
                    title="Cancelar e fechar formulário"
                    className={cn(SYS_BTN.cancel, "flex-1 py-2 sm:py-3 px-3 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest")}
                  >
                    Fechar
                  </button>

                  {canManageCalendar && (
                    <button 
                      type="submit"
                      disabled={isSyncing || !isFormChanged}
                      title={selectedEvent ? "Confirmar alterações no registro do calendário" : "Criar novo registro no calendário"}
                      className={cn(
                        (isSyncing || !isFormChanged)
                          ? "flex-[2] py-2 sm:py-3 px-3 rounded-lg text-[9px] sm:text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5 bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                          : cn(SYS_BTN.save, "flex-[2] py-2 sm:py-3 px-3 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest")
                      )}
                    >
                      {isSyncing ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                      {selectedEvent ? 'Confirmar' : 'Criar'}
                    </button>
                  )}
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSettings && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[200] flex items-center justify-center p-2 sm:p-4 print:hidden">
            <motion.div 
              initial={{ scale: 0.99, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.99, opacity: 0 }}
              className="bg-white w-full h-auto max-h-[96vh] rounded-lg shadow-2xl overflow-hidden border border-slate-200 flex flex-col transition-all lg:max-w-4xl max-w-2xl"
            >
              {/* Header Exclusivo de Parâmetros Semanais e Semestres */}
              <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 relative bg-white shrink-0 print:hidden">
                <button 
                  type="button"
                  title="Fechar parâmetros semanais e semestres"
                  onClick={() => {
                    setShowSettings(false);
                    if (searchParams.get('view') === 'parameters') {
                      setSearchParams({ view: 'month' });
                    }
                  }}
                  className="absolute top-3 sm:top-4 right-4 sm:right-5 p-2 hover:bg-slate-50 rounded transition-all text-slate-400 cursor-pointer"
                >
                  <X size={18} />
                </button>
                
                <div className="flex items-center gap-2.5 sm:gap-3 pr-10">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 bg-slate-50 text-slate-600 rounded flex items-center justify-center border border-slate-100">
                    <Settings size={16} className="sm:size-[18px]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight leading-tight">Parâmetros Semanais e Semestres (Por Turma)</h3>
                      {settingsTargetUnitId && settingsTargetUnitId !== 'matriz' && (
                        <span className="px-2 py-0.5 rounded text-[9.5px] font-extrabold bg-blue-100 text-blue-900 uppercase tracking-wider">
                          {getUnitName(settingsTargetUnitId)}
                        </span>
                      )}
                    </div>
                    <p className="text-[8px] sm:text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                      {settingsTargetUnitId && settingsTargetUnitId !== 'matriz'
                        ? 'Dias semanais, turmas e ciclos exclusivos deste polo'
                        : 'Ajuste de aulas recorrentes semanais, semestres e feriados'}
                    </p>
                  </div>
                </div>
              </div>
              
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 sm:py-4 bg-slate-50/30">
                {/* Seletor de Unidade / Polo e Gestão de Cronograma Integrado */}
                <div className="mb-4 bg-white border border-slate-200/90 rounded-lg p-3 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Building2 size={16} className="text-slate-500 shrink-0" />
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                        Configuração de Cronograma da Unidade:
                      </span>
                    </div>

                    {/* Seletor de Unidades / Polos */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(!isRestricted || canSwitchUnit) && (
                        <button
                          type="button"
                          title="Configurar cronograma exclusivo da Matriz"
                          onClick={() => switchSettingsUnit('matriz')}
                          className={cn(
                            "px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider rounded-lg border transition-all cursor-pointer",
                            settingsTargetUnitId === 'matriz'
                              ? "bg-[#0F2A30] text-white border-[#0F2A30] shadow-xs"
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                          )}
                        >
                          Matriz - Itapegica
                        </button>
                      )}

                      {activeUnits
                        .filter(u => u.id !== 'matriz')
                        .filter(u => (!isRestricted || canSwitchUnit) || u.id === selectedUnitId)
                        .map(unit => {
                          const hasCustom = allAcademicSettingsList.some(s => s && (s.id === `academic_settings_${unit.id}` || s.unit_id === unit.id));
                          return (
                            <button
                              key={unit.id}
                              type="button"
                              title={`Configurar cronograma independente para a unidade ${unit.name}`}
                              onClick={() => switchSettingsUnit(unit.id)}
                              className={cn(
                                "px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1.5",
                                settingsTargetUnitId === unit.id
                                  ? "bg-teal-700 text-white border-teal-700 shadow-xs"
                                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                              )}
                            >
                              <span>{unit.name}</span>
                              {hasCustom && (
                                <span className={cn(
                                  "w-1.5 h-1.5 rounded-full",
                                  settingsTargetUnitId === unit.id ? "bg-amber-300" : "bg-teal-600"
                                )} title="Cronograma próprio configurado" />
                              )}
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* Status e Ações do Polo Selecionado */}
                  {settingsTargetUnitId !== 'matriz' ? (
                    <div className={cn(
                      "p-2.5 border rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs transition-colors",
                      isTargetCustom 
                        ? "bg-teal-50/70 border-teal-200 text-teal-950"
                        : "bg-amber-50/60 border-amber-200 text-amber-950"
                    )}>
                      <div className="flex items-center gap-2.5">
                        {isTargetCustom ? (
                          <Sparkles size={16} className="text-teal-600 shrink-0" />
                        ) : (
                          <Building2 size={16} className="text-amber-600 shrink-0" />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-[11px] uppercase tracking-wide">
                              Cronograma Independente: {getUnitName(settingsTargetUnitId)}
                            </span>
                            <span className={cn(
                              "px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider",
                              isTargetCustom 
                                ? "bg-teal-200/80 text-teal-900" 
                                : "bg-amber-200/80 text-amber-900"
                            )}>
                              {isTargetCustom ? 'Cronograma Próprio Ativo' : 'Sem Cronograma Configurado'}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-600 mt-0.5">
                            Cada unidade/polo possui calendário letivo e dias de aula independentes. Defina abaixo os dias da semana, turmas e datas exclusivas de {getUnitName(settingsTargetUnitId)}.
                          </p>
                        </div>
                      </div>

                      {canSwitchUnit && (
                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={handleCopyMatrizDates}
                            className="flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer shadow-2xs"
                            title="Opcional: preenche os campos abaixo copiando apenas as datas semestrais da Matriz"
                          >
                            <Copy size={12} className="text-slate-500" />
                            Copiar Datas da Matriz
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-2 bg-slate-50 border border-slate-200/70 text-[10px] text-slate-500 flex items-center gap-2">
                      <Info size={13} className="text-slate-400 shrink-0" />
                      <span>
                        Configurando o <strong>Calendário da Matriz - Itapegica</strong>. Este cronograma aplica-se exclusivamente à unidade Matriz; os demais polos mantêm seus próprios calendários independentes.
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  
                  {/* Left Column (5 cols): Weekday selection and Term Date Parameters */}
                  <div className="lg:col-span-5 space-y-4">
                    {/* 1. SELEÇÃO DO DIA DA SEMANA */}
                    <div className="space-y-2">
                      <div className="space-y-0.5">
                        <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-0.5 block">Dias de Aula no Calendário</h4>
                        <p className="text-[11px] text-slate-500 pl-0.5">Selecione o dia da semana para configurar.</p>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 sm:gap-1.5">
                        {[
                          { label: 'Seg', num: 1 },
                          { label: 'Ter', num: 2 },
                          { label: 'Qua', num: 3 },
                          { label: 'Qui', num: 4 },
                          { label: 'Sex', num: 5 },
                          { label: 'Sáb', num: 6 }
                        ].map(({ label: day, num: i }) => {
                          const isSelected = selectedWeekdayDetail === i;
                          const isAlreadyRegistered = (settingsForm.class_weekdays || []).includes(i);
                          
                          // Dynamically evaluate if this day has actual custom rule / personalized parameters saved
                          const activeTerms = settingsForm.weekday_terms?.[i] || settingsForm.weekday_terms?.[String(i)];
                          const hasCustomDates = !!(activeTerms && (activeTerms.term1_start || activeTerms.term1_end || activeTerms.term2_start || activeTerms.term2_end));
                          
                          const activeDayClasses = isSelected
                            ? settingsForm.target_class_ids
                            : (settingsForm.weekday_classes?.[i] || settingsForm.weekday_classes?.[String(i)]);
                          const linkedCount = Array.isArray(activeDayClasses) ? activeDayClasses.length : 0;
                          const hasCustomClasses = linkedCount > 0;
                          
                          const hasCustomRule = hasCustomDates || hasCustomClasses;

                          return (
                            <button
                              key={day}
                              type="button"
                              title={`Configurar dia da semana: ${day}`}
                              onClick={() => {
                                const nextActiveDay = i;

                                // Persist current selected weekday's linked classes before switching tabs!
                                const updatedWeekdayClasses = { ...(settingsForm.weekday_classes || {}) };
                                if (selectedWeekdayDetail !== null && selectedWeekdayDetail >= 1 && selectedWeekdayDetail <= 6) {
                                  updatedWeekdayClasses[selectedWeekdayDetail] = settingsForm.target_class_ids || [];
                                }
                                
                                // Retrieve classes already mapped for this weekday or auto-match from class schedules
                                const savedWeekdayClasses = updatedWeekdayClasses[nextActiveDay]
                                  || updatedWeekdayClasses[String(nextActiveDay)]
                                  || academicSettings.weekday_classes?.[nextActiveDay]
                                  || academicSettings.weekday_classes?.[String(nextActiveDay)];

                                const associatedClassIds = classes
                                  .filter(c => classMatchesWeekday(c, nextActiveDay))
                                  .map(c => c.id);

                                const nextClassIds = Array.isArray(savedWeekdayClasses)
                                  ? savedWeekdayClasses
                                  : associatedClassIds;

                                // Retrieve terms for this day if already present
                                const existingDayTerms = settingsForm.weekday_terms?.[nextActiveDay] 
                                  || settingsForm.weekday_terms?.[String(nextActiveDay)]
                                  || academicSettings.weekday_terms?.[nextActiveDay]
                                  || academicSettings.weekday_terms?.[String(nextActiveDay)];

                                const nextWeekdayTerms = { ...(settingsForm.weekday_terms || {}) };
                                if (existingDayTerms && (existingDayTerms.term1_start || existingDayTerms.term1_end || existingDayTerms.term2_start || existingDayTerms.term2_end)) {
                                  nextWeekdayTerms[nextActiveDay] = existingDayTerms;
                                }

                                setSettingsForm({
                                  ...settingsForm,
                                  weekday_classes: updatedWeekdayClasses,
                                  target_class_ids: nextClassIds,
                                  weekday_terms: nextWeekdayTerms
                                });
                                setEditingDayIndex(nextActiveDay);
                                setSelectedWeekdayDetail(nextActiveDay);
                              }}
                              className={cn(
                                "py-2 px-1.5 rounded-lg border flex flex-col items-center gap-1 transition-all relative cursor-pointer",
                                isSelected 
                                  ? "bg-[#0F2A30] text-white border-[#0F2A30] shadow-md z-10" 
                                  : isAlreadyRegistered
                                    ? "bg-teal-50/70 text-teal-800 border-teal-200 hover:border-teal-300"
                                    : "bg-white text-slate-500 border-slate-100 hover:border-slate-200"
                              )}
                            >
                              <span className="text-[9px] font-bold uppercase tracking-wider">{day}</span>
                              <div className={cn(
                                "w-1.5 h-1.5 rounded-full",
                                isSelected ? "bg-teal-300" : isAlreadyRegistered ? "bg-teal-600" : "bg-slate-200"
                              )} />
                              {linkedCount > 0 ? (
                                <span className={cn(
                                  "text-[7px] font-extrabold uppercase tracking-tight leading-none",
                                  isSelected ? "text-teal-200" : "text-teal-700"
                                )}>
                                  {linkedCount} {linkedCount === 1 ? 'turma' : 'turmas'}
                                </span>
                              ) : hasCustomRule ? (
                                <span className={cn(
                                  "absolute top-0.5 right-0.5 text-[6px] font-bold uppercase tracking-tighter",
                                  isSelected ? "text-teal-200" : "text-teal-600"
                                )}>
                                  OK
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 3. PERÍODOS LETIVOS GERAIS DO ANO */}
                    {selectedWeekdayDetail !== null ? (() => {
                      const activeDay = selectedWeekdayDetail;
                      const activeTerms = settingsForm.weekday_terms?.[activeDay] || settingsForm.weekday_terms?.[String(activeDay)] || {};
                      
                      const isDayActiveInForm = (settingsForm.class_weekdays || []).includes(activeDay);
                      const hasCustomDates = !!(activeTerms.term1_start || activeTerms.term1_end || activeTerms.term2_start || activeTerms.term2_end);

                      if (!isDayActiveInForm) {
                        return (
                          <div className="border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center space-y-2 py-8 animate-in fade-in duration-300">
                            <CalendarDays className="text-slate-300 mx-auto" size={24} />
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-normal">
                              Período Letivo Indisponível
                            </p>
                            <p className="text-[10px] text-slate-400 leading-normal max-w-[200px] mx-auto mt-1 font-sans">
                              Este dia está desativado. Ative este dia da semana na agenda ao lado para configurar seus períodos letivos próprios.
                            </p>
                          </div>
                        );
                      }

                      // Render empty custom inputs directly for activated weekdays
                      return (
                        <div className="border border-slate-200 bg-white p-3.5 space-y-3 animate-in fade-in duration-300">
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                            <div className="space-y-0.5">
                              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-sans">
                                Períodos Letivos - {['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][activeDay]}
                              </h4>
                              <p className="text-[10px] text-emerald-600 font-bold leading-none uppercase tracking-wide">⚙️ CONFIGURAR CRONOGRAMA</p>
                            </div>
                            {hasCustomDates && (
                              <button
                                type="button"
                                onClick={() => {
                                  const updatedTerms = { ...(settingsForm.weekday_terms || {}) };
                                  delete updatedTerms[activeDay];
                                  delete updatedTerms[String(activeDay)];
                                  setSettingsForm({
                                    ...settingsForm,
                                    weekday_terms: updatedTerms
                                  });
                                }}
                                className="py-1 px-2 border border-slate-100 hover:bg-slate-50 hover:text-red-600 text-slate-400 text-[8.5px] font-bold uppercase tracking-wider transition-all cursor-pointer font-sans"
                                title="Limpar datas deste dia"
                              >
                                Limpar Datas
                              </button>
                            )}
                          </div>

                          <div className="space-y-3">
                            {[
                              { term: 1, label: '1º Semestre' },
                              { term: 2, label: '2º Semestre' }
                            ].map((t) => {
                              const valStartRaw = t.term === 1 ? (activeTerms.term1_start || '') : (activeTerms.term2_start || '');
                              const valEndRaw = t.term === 1 ? (activeTerms.term1_end || '') : (activeTerms.term2_end || '');

                              const valStart = (valStartRaw.includes('-') && /^\d{4}-\d{2}-\d{2}$/.test(valStartRaw)) ? valStartRaw : (parseDateToDB(valStartRaw) || '');
                              const valEnd = (valEndRaw.includes('-') && /^\d{4}-\d{2}-\d{2}$/.test(valEndRaw)) ? valEndRaw : (parseDateToDB(valEndRaw) || '');

                              return (
                                <div key={t.term} className="space-y-1.5 pb-2 last:pb-0 border-b border-slate-100 last:border-b-0">
                                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">{t.label}</span>
                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="space-y-0.5">
                                      <label className="text-[7px] font-bold text-slate-400 uppercase block">Início</label>
                                      <input 
                                        type="date" 
                                        min={DATE_INPUT_MIN}
                                        max={DATE_INPUT_MAX}
                                        title={`Definir data de início do ${t.label}`}
                                        value={valStart}
                                        onChange={e => {
                                          const updatedTerms = { ...(settingsForm.weekday_terms || {}) };
                                          const currentTerms = updatedTerms[activeDay] || updatedTerms[String(activeDay)] || {};
                                          updatedTerms[activeDay] = {
                                            ...currentTerms,
                                            [t.term === 1 ? 'term1_start' : 'term2_start']: sanitizeDateInput(e.target.value, valStart)
                                          };
                                          setSettingsForm({
                                            ...settingsForm,
                                            weekday_terms: updatedTerms
                                          });
                                        }}
                                        className={cn(
                                          "un-styled-input w-full border rounded-lg py-1.5 px-2 text-xs font-bold text-slate-700 outline-none transition-all",
                                          valStart && !isValidDateString(valStart)
                                            ? "bg-rose-50/40 border-rose-500 focus:border-rose-600"
                                            : "bg-white border-slate-200 focus:border-indigo-300"
                                        )}
                                      />
                                    </div>
                                    <div className="space-y-0.5">
                                      <label className="text-[7px] font-bold text-slate-400 uppercase block">Término</label>
                                      <input 
                                        type="date" 
                                        min={DATE_INPUT_MIN}
                                        max={DATE_INPUT_MAX}
                                        title={`Definir data de término do ${t.label}`}
                                        value={valEnd}
                                        onChange={e => {
                                          const updatedTerms = { ...(settingsForm.weekday_terms || {}) };
                                          const currentTerms = updatedTerms[activeDay] || updatedTerms[String(activeDay)] || {};
                                          updatedTerms[activeDay] = {
                                            ...currentTerms,
                                            [t.term === 1 ? 'term1_end' : 'term2_end']: sanitizeDateInput(e.target.value, valEnd)
                                          };
                                          setSettingsForm({
                                            ...settingsForm,
                                            weekday_terms: updatedTerms
                                          });
                                        }}
                                        className={cn(
                                          "un-styled-input w-full border rounded-lg py-1.5 px-2 text-xs font-bold text-slate-700 outline-none transition-all",
                                          valEnd && !isValidDateString(valEnd)
                                            ? "bg-rose-50/40 border-rose-500 focus:border-rose-600"
                                            : "bg-white border-slate-200 focus:border-indigo-300"
                                        )}
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <p className="text-[8.5px] text-slate-400 leading-normal font-sans italic mt-1">
                            * Se deixados em branco, o sistema usará o período padrão geral do calendário anual ao gerar as aulas.
                          </p>
                        </div>
                      );
                    })() : (
                      <div className="border border-dashed border-slate-200 bg-white p-6 text-center">
                        <CalendarDays className="text-slate-300 mx-auto mb-2" size={24} />
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-normal text-slate-500 font-sans">
                          Período Letivo
                        </p>
                        <p className="text-[9px] text-slate-400 leading-normal max-w-[150px] mx-auto mt-1 font-sans">
                          Selecione um dia de aula acima para habilitar as datas.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Right Column (7 cols): Weekday Title parameter & Class matching selection */}
                  <div className="lg:col-span-7 flex flex-col justify-between space-y-3 self-stretch">
                    <div className="space-y-3 flex-1">
                      {selectedWeekdayDetail !== null ? (
                        <div className="space-y-3 animate-in fade-in duration-300">
                          {/* Status de Registro Existente com Toggle Direto */}
                          {(() => {
                            const activeDay = selectedWeekdayDetail;
                            const isDayActiveInForm = (settingsForm.class_weekdays || []).includes(activeDay);
                            return (
                              <div className={cn(
                                "p-3 rounded-lg flex items-center justify-between gap-3 border transition-all duration-300",
                                isDayActiveInForm 
                                  ? "bg-teal-50/50 border-teal-200 shadow-inner" 
                                  : "bg-slate-50 border-slate-200"
                              )}>
                                <div className="flex items-center gap-2">
                                  <span className={cn(
                                    "w-2 h-2 rounded-full",
                                    isDayActiveInForm ? "bg-teal-600 animate-pulse" : "bg-slate-300"
                                  )} />
                                  <div>
                                    <span className="font-bold text-slate-800 text-[10px] uppercase tracking-wide block">
                                      Agenda das Aulas de {['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][activeDay]}
                                    </span>
                                    <span className="text-[10px] text-slate-500 font-medium leading-tight block mt-0.5">
                                      {isDayActiveInForm 
                                        ? (() => {
                                            const hasSavedRecords = events.some(e => {
                                              if (e.description?.includes('Cronograma automático') && e.start_date) {
                                                const dt = new Date(e.start_date + 'T00:00:00');
                                                return dt.getDay() === activeDay;
                                              }
                                              return false;
                                            });

                                            if (hasSavedRecords) {
                                              return (
                                                <span className="text-red-600 font-semibold block bg-red-50/60 p-1.5 border border-red-100/50 mt-1">
                                                  ⚠️ Existem registros salvos para este dia de aula. Exclua os registros deste dia se quiser desativá-lo.
                                                </span>
                                              );
                                            }
                                            return "Este dia está ativado e as aulas automáticas serão geradas.";
                                        })()
                                        : "Este dia está desativado. Nenhuma aula será gerada para este dia."}
                                    </span>
                                  </div>
                                </div>
                                
                                <button
                                  type="button"
                                  title={isDayActiveInForm ? "Desativar este dia da semana para geração automática" : "Ativar este dia da semana para geração automática"}
                                  onClick={() => {
                                    const isAlreadyActive = (settingsForm.class_weekdays || []).includes(activeDay);
                                    
                                    if (isAlreadyActive) {
                                      // Prevent deactivation if there are saved records
                                      const hasSavedRecords = events.some(e => {
                                        if (e.description?.includes('Cronograma automático') && e.start_date) {
                                          const dt = new Date(e.start_date + 'T00:00:00');
                                          return dt.getDay() === activeDay;
                                        }
                                        return false;
                                      });

                                      if (hasSavedRecords) {
                                        setNotification({
                                          type: 'err',
                                          message: 'Não é permitido desativar este dia porque existem registros de aula salvos. Vá em "Excluir Registros" e remova as aulas deste dia primeiro.'
                                        });
                                        return;
                                      }
                                    }

                                    const updatedWeekdays = isAlreadyActive
                                      ? (settingsForm.class_weekdays || []).filter(x => x !== activeDay)
                                      : [...(settingsForm.class_weekdays || []), activeDay];
                                    
                                    const updatedWeekdayTerms = { ...(settingsForm.weekday_terms || {}) };
                                    let nextT1Start = '';
                                    let nextT1End = '';
                                    let nextT2Start = '';
                                    let nextT2End = '';

                                    if (isAlreadyActive) {
                                      // Deactivating: clear terms for this day
                                      delete updatedWeekdayTerms[activeDay];
                                      delete updatedWeekdayTerms[String(activeDay)];
                                    } else {
                                      // Activating: Keep existing stored terms if they exist in the database, or infer from current calendar
                                      const storedTerms = academicSettings.weekday_terms?.[activeDay] || academicSettings.weekday_terms?.[String(activeDay)];
                                      if (storedTerms && (storedTerms.term1_start || storedTerms.term1_end || storedTerms.term2_start || storedTerms.term2_end)) {
                                        updatedWeekdayTerms[activeDay] = storedTerms;
                                      } else {
                                        const inferred = inferTermsForWeekday(activeDay, events, settingsForm);
                                        if (inferred.term1_start || inferred.term1_end || inferred.term2_start || inferred.term2_end) {
                                          updatedWeekdayTerms[activeDay] = inferred;
                                        }
                                      }
                                    }

                                    setSettingsForm({
                                      ...settingsForm,
                                      class_weekdays: updatedWeekdays,
                                      weekday_terms: updatedWeekdayTerms
                                    });
                                  }}
                                  className={cn(
                                    "font-bold py-1.5 px-3 rounded-lg text-[9px] uppercase tracking-wider shrink-0",
                                    isDayActiveInForm
                                      ? SYS_BTN.delete
                                      : SYS_BTN.save
                                  )}
                                >
                                  {isDayActiveInForm ? 'Desativar Dia' : 'Ativar Dia'}
                                </button>
                              </div>
                            );
                          })()}

                           {/* CONFIGURAÇÃO DO EVENTO DESTE DIA */}
                           {(() => {
                             const activeDay = selectedWeekdayDetail;
                             const isDayActiveInForm = (settingsForm.class_weekdays || []).includes(activeDay);
                             return (
                               <div className={cn(
                                 "bg-white p-4 border border-slate-200/85 space-y-3 transition-all duration-300 relative",
                                 !isDayActiveInForm && "opacity-45 pointer-events-none select-none"
                               )}>
                                 {!isDayActiveInForm && (
                                   <div className="absolute inset-0 bg-slate-50/10 z-10 flex items-center justify-center p-4">
                                     <span className="bg-slate-950 text-white text-[8px] font-bold uppercase tracking-wider px-2 py-1 shadow-sm">
                                       ⚠️ Ative este dia acima para configurar
                                     </span>
                                   </div>
                                 )}
                                 {/* Campo Título */}
                                 <div className="space-y-1">
                                   <div className="flex justify-between items-center">
                                     <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                       Título da Aula para {['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][activeDay]}
                                     </label>
                                     <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                                       {(((settingsForm.weekday_titles || {})[activeDay] !== undefined 
                                         ? (settingsForm.weekday_titles || {})[activeDay] 
                                         : (settingsForm.weekday_titles || {})[String(activeDay)]) || '').length}/45
                                     </span>
                                   </div>
                                   <input 
                                     type="text"
                                     maxLength={45}
                                     title="Informar o título padrão gerado para as aulas deste dia da semana"
                                     placeholder={`Ex: Aula, Classe(s) Turma(s) de ${['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][activeDay]}...`}
                                     value={(settingsForm.weekday_titles || {})[activeDay] !== undefined 
                                       ? (settingsForm.weekday_titles || {})[activeDay] 
                                       : ((settingsForm.weekday_titles || {})[String(activeDay)] || '')}
                                     onChange={(e) => setSettingsForm({
                                       ...settingsForm,
                                       weekday_titles: { 
                                         ...(settingsForm.weekday_titles || {}), 
                                         [activeDay]: e.target.value 
                                       }
                                     })}
                                     className="w-full bg-slate-50 border border-slate-200 rounded-lg py-1.5 px-2.5 text-xs font-bold text-slate-700 outline-none focus:ring-4 focus:ring-slate-100 focus:bg-white focus:border-slate-300 transition-all font-sans"
                                   />
                                 </div>

                                 {/* Lista de Turmas Integrada no mesmo bloco */}
                                 <div className="space-y-1.5">
                                   <div className="flex items-center justify-between">
                                     <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block font-sans">
                                       Turmas Vinculadas a este dia {settingsTargetUnitId !== 'matriz' && `(${getUnitName(settingsTargetUnitId)})`}
                                     </label>
                                     <div className="flex gap-2">
                                       <button 
                                         type="button"
                                         title="Selecionar todas as turmas compatíveis com este dia"
                                         onClick={() => {
                                           const filteredClassIds = classes.filter(c => {
                                             const matchesDay = classMatchesWeekday(c, activeDay);
                                             if (!matchesDay) return false;
                                             if (settingsTargetUnitId && settingsTargetUnitId !== 'matriz' && settingsTargetUnitId !== 'all') {
                                               return isItemInUnit(c.unit_id, settingsTargetUnitId, activeUnits);
                                             }
                                             return true;
                                           }).map(c => c.id);
                                           setSettingsForm({ 
                                             ...settingsForm, 
                                             target_class_ids: filteredClassIds,
                                             weekday_classes: {
                                               ...(settingsForm.weekday_classes || {}),
                                               [activeDay]: filteredClassIds
                                             }
                                           });
                                         }}
                                         className="text-[9px] font-bold text-slate-800 uppercase tracking-wider hover:underline font-sans cursor-pointer"
                                       >
                                         Toda Turma
                                       </button>
                                       <span className="text-slate-200">|</span>
                                       <button 
                                         type="button"
                                         title="Remover todas as turmas vinculadas deste dia"
                                         onClick={() => {
                                           setSettingsForm({ 
                                             ...settingsForm, 
                                             target_class_ids: [],
                                             weekday_classes: {
                                               ...(settingsForm.weekday_classes || {}),
                                               [activeDay]: []
                                             }
                                           });
                                         }}
                                         className="text-[9px] font-bold text-slate-400 uppercase tracking-wider hover:underline font-sans cursor-pointer"
                                       >
                                         Limpar
                                       </button>
                                     </div>
                                   </div>

                                   <div className="flex flex-wrap gap-1.5 max-h-[110px] overflow-y-auto pr-1 border border-slate-100 p-2 bg-slate-50/50">
                                     {classes.filter(c => {
                                       const matchesDay = classMatchesWeekday(c, activeDay);
                                       if (!matchesDay) return false;
                                       if (settingsTargetUnitId && settingsTargetUnitId !== 'matriz' && settingsTargetUnitId !== 'all') {
                                         return isItemInUnit(c.unit_id, settingsTargetUnitId, activeUnits);
                                       }
                                       return true;
                                     }).length === 0 ? (
                                       <div className="w-full py-2 text-center">
                                         <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest font-sans">
                                           {settingsTargetUnitId !== 'matriz'
                                             ? `Nenhuma turma de ${getUnitName(settingsTargetUnitId)} cadastrada para este dia`
                                             : 'Nenhuma turma cadastrada para este dia'}
                                         </p>
                                       </div>
                                     ) : (
                                       classes.filter(c => {
                                         const matchesDay = classMatchesWeekday(c, activeDay);
                                         if (!matchesDay) return false;
                                         if (settingsTargetUnitId && settingsTargetUnitId !== 'matriz' && settingsTargetUnitId !== 'all') {
                                           return isItemInUnit(c.unit_id, settingsTargetUnitId, activeUnits);
                                         }
                                         return true;
                                       }).map((c) => {
                                         const isSelected = settingsForm.target_class_ids.includes(c.id);
                                         return (
                                           <button
                                             key={c.id}
                                             type="button"
                                             title={isSelected ? `Desvincular turma ${c.name} deste dia` : `Vincular turma ${c.name} a este dia`}
                                             onClick={() => {
                                               const nextClassIds = isSelected
                                                 ? settingsForm.target_class_ids.filter(id => id !== c.id)
                                                 : [...settingsForm.target_class_ids, c.id];
                                               setSettingsForm({
                                                 ...settingsForm,
                                                 target_class_ids: nextClassIds,
                                                 weekday_classes: {
                                                   ...(settingsForm.weekday_classes || {}),
                                                   [activeDay]: nextClassIds
                                                 }
                                               });
                                             }}
                                             className={cn(
                                               "inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold border transition-all rounded-full cursor-pointer",
                                               isSelected 
                                                 ? "bg-slate-900 border-slate-900 text-white shadow-sm" 
                                                 : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300"
                                             )}
                                           >
                                             <div className={cn(
                                               "w-1 h-1 rounded-full transition-all",
                                               isSelected ? "bg-emerald-400" : "bg-slate-300"
                                             )} />
                                             <span className="font-sans">{c.name}</span>
                                           </button>
                                         );
                                       })
                                     )}
                                   </div>
                                 </div>
                               </div>
                             );
                           })()}
                        </div>
                      ) : (
                        <div className="h-auto min-h-[160px] py-6 flex flex-col items-center justify-center border border-dashed border-slate-200 bg-white text-center space-y-1.5 shadow-sm rounded-lg">
                          <CalendarDays className="text-slate-200 animate-pulse" size={32} />
                          <div>
                            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest leading-normal">
                              Nenhum Dia Selecionado
                            </p>
                            <p className="text-[9px] text-slate-400 font-medium leading-normal max-w-[240px] mx-auto mt-0.5">
                              Selecione primeiro um dia de aula no painel ao lado para habilitar as turmas associadas e os períodos letivos.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Feriados do Calendário Frame/Card */}
                    {(() => {
                      const curYear = currentDate.getFullYear();
                      const holidaysForYear = events.filter(e => {
                        const d = new Date(e.start_date + 'T00:00:00');
                        const isHoliday = e.type === 'holiday' || e.type === 'holiday_nac' || e.type === 'holiday_est' || e.type === 'holiday_mun';
                        return isHoliday && d.getFullYear() === curYear;
                      });
                      const countHolidays = holidaysForYear.length;

                      return (
                        <div className="border border-slate-200 bg-white p-3 space-y-2.5 shadow-xs rounded-lg">
                          <div className="flex items-center gap-2 border-b border-slate-100 pb-1.5">
                            <div className="w-5 h-5 bg-teal-50 text-teal-700 rounded-lg flex items-center justify-center border border-teal-200">
                              <RefreshCw size={10} />
                            </div>
                            <div>
                              <h4 className="text-[10px] font-bold text-slate-700 uppercase tracking-widest block font-sans">
                                Feriados do Calendário
                              </h4>
                              <p className="text-[8px] text-slate-400 font-bold uppercase tracking-wider leading-none">
                                Base de Feriados de {curYear}
                              </p>
                            </div>
                          </div>

                          <div className="bg-slate-50 p-2 border border-slate-100 rounded-lg">
                            <p className="text-[10px] text-slate-500 leading-normal font-sans">
                              {countHolidays > 0 ? (
                                <>
                                  Atualmente existem <strong className="text-teal-700">{countHolidays}</strong> feriados nacionais e facultativos sincronizados para o ano de <strong>{curYear}</strong>.
                                </>
                              ) : (
                                <>
                                  Você ainda não sincronizou os feriados nacionais para o ano de <strong>{curYear}</strong>.
                                </>
                              )}
                            </p>
                          </div>

                          <button
                            type="button"
                            title="Sincronizar feriados nacionais oficiais para o ano selecionado"
                            onClick={async () => {
                              setIsSyncing(true);
                              setSyncMessage('Sincronizando feriados nacionais...');
                              setSyncProgress(30);
                              await syncHolidays();
                              setSyncProgress(80);
                              await fetchData();
                              setSyncProgress(100);
                              setTimeout(() => {
                                setIsSyncing(false);
                                setSyncProgress(0);
                              }, 500);
                            }}
                            disabled={isSyncing}
                            className="w-full py-1.5 px-3 bg-teal-50 hover:bg-teal-100/70 border border-teal-200 text-teal-800 hover:text-teal-900 rounded-lg transition-all text-[9px] font-bold uppercase tracking-wider cursor-pointer font-sans flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <RefreshCw size={10} className={cn(isSyncing && "animate-spin")} />
                            Sincronizar Feriados Reais
                          </button>
                        </div>
                      );
                    })()}
                  </div>

                </div>
              </div>

              {/* Botões do Rodapé */}
              <div className="px-4 sm:px-6 py-3 sm:py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 shrink-0">
                <div>
                  <button 
                    title="Fechar painel de parâmetros sem aplicar alterações"
                    onClick={() => {
                      setShowSettings(false);
                      if (searchParams.get('view') === 'parameters') {
                        setSearchParams({ view: 'month' });
                      }
                    }}
                    className={cn(SYS_BTN.cancel, "w-full sm:w-auto px-4 py-2 sm:px-5 sm:py-2.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest")}
                  >
                    <X size={12} className="text-slate-500" />
                    Fechar Ajustes
                  </button>
                </div>
                
                <div className="flex flex-col xs:flex-row items-stretch xs:items-center gap-2 justify-end">
                  {canManageCalendar && canDelete && (
                    <button 
                      title="Excluir registros automáticos de dias de aula"
                      onClick={() => clearClassDays()}
                      disabled={isSyncing}
                      className={cn(SYS_BTN.delete, "px-3 py-2 sm:px-4 sm:py-2.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest")}
                    >
                      <Trash2 size={12} />
                      Excluir Registros
                    </button>
                  )}

                  <button 
                    title="Salvar parâmetros e recalcular aulas automáticas no calendário"
                    onClick={() => {
                      const activeWeekdaysList = (settingsForm.class_weekdays || [])
                        .map(Number)
                        .filter(d => !isNaN(d) && d >= 1 && d <= 6);

                      if (activeWeekdaysList.length === 0) {
                        setNotification({ type: 'err', message: 'Selecione pelo menos um dia da semana para ter aulas no calendário.' });
                        return;
                      }

                      // Merge currently active day's target_class_ids so all active weekdays are validated before saving
                      const previewWeekdayClasses: Record<number | string, string[]> = {
                        ...(academicSettings.weekday_classes || {}),
                        ...(settingsForm.weekday_classes || {})
                      };
                      if (selectedWeekdayDetail !== null && selectedWeekdayDetail >= 1 && selectedWeekdayDetail <= 6) {
                        previewWeekdayClasses[selectedWeekdayDetail] = settingsForm.target_class_ids || [];
                      }

                      const weekdayFullNames: Record<number, string> = {
                        1: 'Segunda-feira', 2: 'Terça-feira', 3: 'Quarta-feira',
                        4: 'Quinta-feira', 5: 'Sexta-feira', 6: 'Sábado'
                      };
                      const missingDay = activeWeekdaysList.find(d => {
                        const list = previewWeekdayClasses[d] || previewWeekdayClasses[String(d)] || [];
                        return !Array.isArray(list) || list.length === 0;
                      });
                      if (missingDay !== undefined) {
                        setNotification({
                          type: 'err',
                          message: `Selecione pelo menos uma turma para o dia ativado (${weekdayFullNames[missingDay] || missingDay}).`
                        });
                        return;
                      }

                      // Validar se existe alguma data inválida nas configurações dos períodos por dia da semana
                      const invalidDayTerm = activeWeekdaysList.find(d => {
                        const dt = settingsForm.weekday_terms?.[d] || settingsForm.weekday_terms?.[String(d)];
                        if (!dt) return false;
                        return (
                          (dt.term1_start && !isValidDateString(dt.term1_start)) ||
                          (dt.term1_end && !isValidDateString(dt.term1_end)) ||
                          (dt.term2_start && !isValidDateString(dt.term2_start)) ||
                          (dt.term2_end && !isValidDateString(dt.term2_end))
                        );
                      });
                      if (invalidDayTerm !== undefined) {
                        setNotification({
                          type: 'err',
                          message: `Existe uma data inválida nas datas de semestre para ${weekdayFullNames[invalidDayTerm] || invalidDayTerm} (informe datas reais com ano entre 1900 e 2100).`
                        });
                        return;
                      }

                      // Root fallbacks
                      const rootT1Start = parseDateToDB(settingsForm.term1_start) || parseDateToDB(academicSettings.term1_start) || '';
                      const rootT1End = parseDateToDB(settingsForm.term1_end) || parseDateToDB(academicSettings.term1_end) || '';
                      const rootT2Start = parseDateToDB(settingsForm.term2_start) || parseDateToDB(academicSettings.term2_start) || '';
                      const rootT2End = parseDateToDB(settingsForm.term2_end) || parseDateToDB(academicSettings.term2_end) || '';

                      setConfirmModalConfig({
                        id: 'save_academic_settings',
                        type: 'danger',
                        title: 'Confirmar Geração das Aulas',
                        message: 'Tem certeza de que deseja atualizar as configurações letivas e recalcular as aulas automáticas no calendário? Esta ação recalculará as datas com base nos períodos letivos e turmas associadas a cada dia da semana. Todas as aulas automáticas anteriores serão excluídas e regeneradas.',
                        action: async () => {
                          setShowConfirmModal(false);
                          setIsSyncing(true);
                          try {
                            const nextWeekdays = activeWeekdaysList;
                            
                            // Build final merged classes safely preserving every day's choices
                            const finalFormClasses = {
                              ...(academicSettings.weekday_classes || {}),
                              ...(settingsForm.weekday_classes || {}),
                            };
                            delete finalFormClasses[0];
                            delete finalFormClasses['0'];
                            
                            // Only update active day if user has a selected weekday detail active and valid
                            if (selectedWeekdayDetail !== null && selectedWeekdayDetail >= 1 && selectedWeekdayDetail <= 6) {
                              finalFormClasses[selectedWeekdayDetail] = settingsForm.target_class_ids || [];
                            }

                            // Build final merged terms safely preserving every day's choices
                            const finalFormTerms = {
                              ...(academicSettings.weekday_terms || {}),
                              ...(settingsForm.weekday_terms || {}),
                            };
                            delete finalFormTerms[0];
                            delete finalFormTerms['0'];

                            // If there is an active day, check if it has custom terms. If not, make sure it is removed so it doesn't get saved as custom.
                            if (selectedWeekdayDetail !== null && selectedWeekdayDetail >= 1 && selectedWeekdayDetail <= 6) {
                              const activeDayTerms = settingsForm.weekday_terms?.[selectedWeekdayDetail]
                                || settingsForm.weekday_terms?.[String(selectedWeekdayDetail)]
                                || {};
                              
                              const hasCustom = !!(activeDayTerms.term1_start || activeDayTerms.term1_end || activeDayTerms.term2_start || activeDayTerms.term2_end);
                              
                              if (hasCustom) {
                                finalFormTerms[selectedWeekdayDetail] = {
                                  term1_start: parseDateToDB(activeDayTerms.term1_start),
                                  term1_end: parseDateToDB(activeDayTerms.term1_end),
                                  term2_start: parseDateToDB(activeDayTerms.term2_start),
                                  term2_end: parseDateToDB(activeDayTerms.term2_end),
                                };
                              } else {
                                delete finalFormTerms[selectedWeekdayDetail];
                                delete finalFormTerms[String(selectedWeekdayDetail)];
                              }
                            }

                            const nextWeekdayClasses: Record<number, string[]> = {};
                            const nextWeekdayTerms: Record<number, any> = {};
                            const nextTitles: Record<number, string> = {};

                            nextWeekdays.forEach(d => {
                              if (d < 1 || d > 6) return;
                              // Retrieve and store merged classes for this day
                              const classesForDay = finalFormClasses[d] 
                                || finalFormClasses[String(d)] 
                                || [];
                              nextWeekdayClasses[d] = classesForDay;

                              // Retrieve and store merged terms for this day ONLY if actual custom dates are present
                              const termsForDay = finalFormTerms[d] 
                                || finalFormTerms[String(d)];
                              
                              if (termsForDay && (termsForDay.term1_start || termsForDay.term1_end || termsForDay.term2_start || termsForDay.term2_end)) {
                                nextWeekdayTerms[d] = {
                                  term1_start: parseDateToDB(termsForDay.term1_start),
                                  term1_end: parseDateToDB(termsForDay.term1_end),
                                  term2_start: parseDateToDB(termsForDay.term2_start),
                                  term2_end: parseDateToDB(termsForDay.term2_end)
                                };
                              }

                              // Retrieve and store merged titles for this day
                              const titleForDay = settingsForm.weekday_titles?.[d]
                                || settingsForm.weekday_titles?.[String(d)]
                                || academicSettings.weekday_titles?.[d]
                                || academicSettings.weekday_titles?.[String(d)]
                                || `Aula, Classe(s) Turma(s) de ${['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][d]}`;
                              nextTitles[d] = titleForDay;
                            });

                            const isTargetMatriz = settingsTargetUnitId === 'matriz' || settingsTargetUnitId === 'all';
                            const targetSettingsId = isTargetMatriz ? 'current' : `academic_settings_${settingsTargetUnitId}`;

                            const fallbackRootTerms = deriveRootTermsWithFallback({
                              term1_start: rootT1Start,
                              term1_end: rootT1End,
                              term2_start: rootT2Start,
                              term2_end: rootT2End,
                              class_weekdays: nextWeekdays,
                              weekday_terms: nextWeekdayTerms
                            });

                            const updatedSettings: AcademicSettings = sanitizeAcademicSettings({
                              id: targetSettingsId,
                              unit_id: isTargetMatriz ? 'matriz' : settingsTargetUnitId,
                              term1_start: rootT1Start || fallbackRootTerms.term1_start || '',
                              term1_end: rootT1End || fallbackRootTerms.term1_end || '',
                              term2_start: rootT2Start || fallbackRootTerms.term2_start || '',
                              term2_end: rootT2End || fallbackRootTerms.term2_end || '',
                              class_weekdays: nextWeekdays,
                              weekday_titles: nextTitles,
                              target_class_ids: selectedWeekdayDetail !== null ? settingsForm.target_class_ids : [],
                              weekday_classes: nextWeekdayClasses,
                              weekday_terms: nextWeekdayTerms
                            });
                            
                            // Save globally or per unit
                            await saveData('academic_settings', targetSettingsId, updatedSettings);
                            try {
                              localStorage.setItem(`academic_settings_${targetSettingsId}`, JSON.stringify(updatedSettings));
                              if (!isTargetMatriz) {
                                localStorage.setItem(`academic_settings_${settingsTargetUnitId}`, JSON.stringify(updatedSettings));
                              }
                              if (targetSettingsId === 'current' || isTargetMatriz) {
                                localStorage.setItem('academic_settings_current', JSON.stringify(updatedSettings));
                              }
                            } catch (e) {
                              console.warn("Storage write error:", e);
                            }

                            // Update local list of settings
                            setAllAcademicSettingsList(prev => {
                              const filtered = (prev || []).filter(s => s && s.id !== targetSettingsId && !(s.id?.startsWith?.('academic_settings_') && s.unit_id === (isTargetMatriz ? 'matriz' : settingsTargetUnitId)));
                              return [...filtered, updatedSettings];
                            });
                            if (!isTargetMatriz) {
                              setIsTargetCustom(true);
                            } else {
                              setMatrizBaselineSettings(updatedSettings);
                            }

                            window.dispatchEvent(new Event('academic-settings-updated'));
                            window.dispatchEvent(new Event('units-updated'));
                            
                            // Collect all associated class ids from all configured weekdays
                            const allClassIdsSet = new Set<string>();
                            Object.values(nextWeekdayClasses).forEach((classesList) => {
                              if (Array.isArray(classesList)) {
                                classesList.forEach(cid => {
                                  if (cid) allClassIdsSet.add(cid);
                                });
                              }
                            });
                            
                            const classIdsArr = Array.from(allClassIdsSet);
                            if (classIdsArr.length > 0) {
                              await Promise.allSettled(
                                classIdsArr.map(cid => saveData('academic_settings', cid, { ...updatedSettings, id: cid }))
                              );
                              try {
                                classIdsArr.forEach(cid => {
                                  localStorage.setItem(`academic_settings_${cid}`, JSON.stringify(updatedSettings));
                                });
                              } catch (e) {
                                console.warn("Storage write error for class:", e);
                              }
                            }

                            const activeScreenSettingsId = getSettingsDocIdForUnit(selectedUnitId);
                            if (targetSettingsId === activeScreenSettingsId) {
                              setAcademicSettings(updatedSettings);
                            }
                            setSettingsForm({
                              ...updatedSettings,
                              target_class_ids: selectedWeekdayDetail !== null ? settingsForm.target_class_ids : []
                            });
                            await generateClassDays(updatedSettings);

                            setShowSettings(false);
                            if (searchParams.get('view') === 'parameters') {
                              setSearchParams({ view: 'month' });
                            }
                          } catch (error) {
                            console.error("Error saving:", error);
                            setNotification({ type: 'err', message: 'Falha ao salvar os parâmetros do calendário.' });
                          } finally {
                            setIsSyncing(false);
                          }
                        }
                      });
                      setShowConfirmModal(true);
                    }}
                    disabled={isSyncing}
                    className={cn(SYS_BTN.save, "px-3 py-2 sm:px-5 sm:py-2.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest")}
                  >
                    {isSyncing ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                    Salvar e Atualizar Calendário
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Habilitação e Encerramento de Turmas */}
      <div className="print:hidden">
        <HabilitationModal
          isOpen={showHabilitation}
          onClose={() => {
            setShowHabilitation(false);
            if (searchParams.get('view') === 'habilitation') {
              setSearchParams({ view: 'month' });
            }
          }}
          classes={classes}
          courses={courses}
          subjects={subjects}
          onUpdated={() => {
            fetchData();
          }}
          onOpenClass={(cls, year) => {
            setShowHabilitation(false);
            navigate('/classes', {
              state: {
                openClassId: cls.id,
                academicYearFilter: year
              }
            });
          }}
        />
      </div>

      <AnimatePresence>
        {showConfirmModal && confirmModalConfig && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[300] flex items-center justify-center p-4 print:hidden">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="bg-white max-w-sm w-full rounded-lg shadow-2xl overflow-hidden border border-slate-100"
            >
              <div className="p-8 text-center space-y-6">
                <div className={cn(
                  "w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-2 shadow-inner",
                  confirmModalConfig.type === 'danger' ? "bg-red-50 text-red-600" : "bg-slate-50 text-slate-800"
                )}>
                  {confirmModalConfig.type === 'danger' ? <Trash2 size={32} /> : <Info size={32} />}
                </div>
                
                <div className="space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-lg font-bold text-slate-800 uppercase tracking-tight">{confirmModalConfig.title}</h3>
                    <p className="text-xs font-medium text-slate-500 leading-relaxed">
                      {confirmModalConfig.message}
                    </p>
                  </div>

                  {confirmModalConfig.id === 'clear_classes' && (
                    <div className="flex flex-wrap justify-center gap-2 py-2">
                      {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day, i) => {
                        const isSelected = selectedDaysToDelete.includes(i);
                        return (
                          <button
                            key={`${day}-${i}`}
                            title={isSelected ? `Desmarcar ${day} para exclusão` : `Selecionar ${day} para excluir registros`}
                            onClick={() => {
                              if (isSelected) {
                                setSelectedDaysToDelete(selectedDaysToDelete.filter(d => d !== i));
                              } else {
                                setSelectedDaysToDelete([...selectedDaysToDelete, i]);
                              }
                            }}
                            className={cn(
                              "px-3 py-2 rounded-lg flex items-center justify-center text-[9px] font-bold uppercase transition-all shadow-sm border",
                              isSelected 
                                ? "bg-red-600 border-red-600 text-white shadow-red-100" 
                                : "bg-white border-slate-100 text-slate-400"
                            )}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className={cn(
                  confirmModalConfig.id === 'no_weekday_selected' ? "flex pt-2" : "grid grid-cols-2 gap-3 pt-2"
                )}>
                  {confirmModalConfig.id === 'no_weekday_selected' ? (
                    <button 
                      title="Fechar aviso e voltar aos parâmetros"
                      onClick={() => setShowConfirmModal(false)}
                      className={cn(SYS_BTN.save, "w-full py-4 text-[10px] font-bold uppercase tracking-widest")}
                    >
                      Entendido, Voltar
                    </button>
                  ) : (
                    <>
                      <button 
                        title="Cancelar esta ação e fechar confirmação"
                        onClick={() => {
                          setShowConfirmModal(false);
                          setIsClassDeletionMode(false);
                        }}
                        className={cn(SYS_BTN.cancel, "py-4 text-[10px] font-bold uppercase tracking-widest")}
                      >
                        Cancelar
                      </button>
                      <button 
                        title="Confirmar e executar a ação selecionada"
                        onClick={() => {
                          if (confirmModalConfig.id === 'clear_classes') {
                            if (selectedDaysToDelete.length === 0) {
                              setNotification({ type: 'err', message: 'Selecione ao menos um dia para excluir.' });
                              return;
                            }
                            clearClassDays(selectedDaysToDelete);
                          } else {
                            confirmModalConfig.action();
                          }
                        }}
                        className={cn(
                          confirmModalConfig.type === 'danger' ? SYS_BTN.deleteConfirm : SYS_BTN.save,
                          "py-4 text-[10px] font-bold uppercase tracking-widest"
                        )}
                      >
                        Confirmar
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Opções de Impressão */}
      <AnimatePresence>
        {showPrintOptions && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[250] flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:hidden">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-lg p-4 sm:p-6 md:p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 my-auto"
            >
              <div className="flex items-center justify-between mb-6 sm:mb-8">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-slate-100 text-slate-700 rounded-lg border border-slate-200">
                    <Printer size={24} />
                  </div>
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-slate-800 uppercase tracking-tighter leading-none">Centro de Impressão</h2>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Selecione o formato de relatório desejado (Padrão Oficial A4)</p>
                  </div>
                </div>
                <button 
                  title="Fechar centro de impressão"
                  onClick={() => {
                    setShowPrintOptions(false);
                    setPrintType(null);
                    if (searchParams.get('view') === 'reports') {
                      setSearchParams({ view: 'month' });
                    }
                  }}
                  className="p-2 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
                >
                  <X size={20} className="text-slate-400" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-6 sm:mb-8">
                {[
                  { id: 'class_schedule', title: 'Relatório de Aulas', icon: FileDown, desc: 'Lista mensal filtrável por turma e dia.' },
                  { id: 'days_consolidated', title: 'Aulas Consolidado', icon: Calendar, desc: 'Totais de aulas de cada mês separados por dia da semana.' },
                  { id: 'days_detailed', title: 'Aulas Detalhado', icon: CalendarDays, desc: 'Relação dos dias individuais de aula definidos no cronograma.' },
                  { id: 'holiday_list', title: 'Lista de Feriados', icon: Bookmark, desc: 'Listagem completa dos feriados nacionais e locais.' },
                  { id: 'annual_poster', title: 'Pôster Anual', icon: Target, desc: 'Grade compacta de 12 meses em página única.' },
                  { id: 'monthly_grid', title: 'Calendário Mensal', icon: LayoutGrid, desc: 'Visualização clássica do mês com grade estruturada.' }
                ].map((option) => (
                  <button
                    key={option.id}
                    title={`Selecionar relatório: ${option.title} — ${option.desc}`}
                    onClick={() => setPrintType(option.id as any)}
                    className={cn(
                      "p-4 sm:p-5 rounded-lg border-2 transition-all text-left flex flex-col gap-2.5 group cursor-pointer",
                      printType === option.id 
                        ? "bg-slate-900 border-blue-500 text-white shadow-xl scale-[1.02]" 
                        : "bg-slate-50 border-slate-100 hover:border-slate-300 text-slate-600"
                    )}
                  >
                    <option.icon size={22} className={printType === option.id ? "text-blue-300" : "text-slate-700"} />
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-widest leading-tight">{option.title}</h3>
                      <p className={cn("text-[8.5px] mt-1.5 font-medium leading-relaxed", printType === option.id ? "text-slate-300" : "text-slate-400")}>
                        {option.desc}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              {(printType === 'class_schedule' || printType === 'days_and_months' || printType === 'days_consolidated' || printType === 'days_detailed' || printType === 'monthly_grid') && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4 p-4 sm:p-6 bg-slate-50 rounded-lg border border-slate-100 mb-6 sm:mb-8"
                >
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-2">
                    <Filter size={14} /> Filtros de Relatório
                  </h4>
                  <div className={cn(
                    "grid gap-4 sm:gap-6",
                    (printType === 'days_and_months' || printType === 'days_consolidated' || printType === 'days_detailed') ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
                  )}>
                    {printType !== 'days_and_months' && printType !== 'days_consolidated' && printType !== 'days_detailed' && (
                      <div className="space-y-1.5">
                        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.2em] ml-1">Turma Específica</label>
                        <select 
                          title="Filtrar relatório por turma específica ou todas"
                          value={printFilters.class_id}
                          onChange={(e) => setPrintFilters(prev => ({ ...prev, class_id: e.target.value }))}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-teal-500/15"
                        >
                          <option value="all">Todas as Turmas Ativas</option>
                          {classes.map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.2em] ml-1">Período de Exibição</label>
                      <select 
                        title="Filtrar relatório por mês ou ano completo"
                        value={printFilters.month}
                        onChange={(e) => setPrintFilters(prev => ({ ...prev, month: e.target.value === 'all' ? 'all' : parseInt(e.target.value) }))}
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-teal-500/15"
                      >
                        <option value="all">Todo o Ano Letivo</option>
                        {Array.from({ length: 12 }, (_, i) => (
                          <option key={i} value={i}>
                            {new Date(2024, i, 1).toLocaleDateString('pt-BR', { month: 'long' })}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.2em] ml-1">Dia da Semana</label>
                      <select 
                        title="Filtrar relatório por dia da semana"
                        value={printFilters.weekday}
                        onChange={(e) => setPrintFilters(prev => ({ ...prev, weekday: e.target.value === 'all' ? 'all' : parseInt(e.target.value) }))}
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-teal-500/15"
                      >
                        <option value="all">Todos os Dias de Aula</option>
                        <option value="1">Segunda-feira</option>
                        <option value="2">Terça-feira</option>
                        <option value="3">Quarta-feira</option>
                        <option value="4">Quinta-feira</option>
                        <option value="5">Sexta-feira</option>
                        <option value="6">Sábado</option>
                      </select>
                    </div>
                  </div>
                </motion.div>
              )}

              <div className="flex gap-3">
                <button 
                  title="Cancelar e fechar opções de impressão"
                  onClick={() => {
                    setShowPrintOptions(false);
                    setPrintType(null);
                    if (searchParams.get('view') === 'reports') {
                      setSearchParams({ view: 'month' });
                    }
                  }}
                  className={cn(SYS_BTN.cancel, "flex-1 py-4 px-6 text-[10px] font-bold uppercase tracking-widest")}
                >
                  Cancelar
                </button>
                <button 
                  disabled={!printType}
                  title="Gerar impressão oficial A4 do relatório selecionado"
                  onClick={() => {
                    try {
                      window.print();
                    } catch (err) {
                      console.error("Print failed:", err);
                      setNotification({
                        type: 'err',
                        message: 'A impressão direta é bloqueada pelo navegador dentro do painel de visualização. Por favor, abra o sistema em uma nova aba (botão no canto superior direito) para imprimir com sucesso.'
                      });
                    }
                  }}
                  className={cn(SYS_BTN.printPrimary, "flex-[2] py-4 px-6 text-[10px] font-bold uppercase tracking-widest disabled:grayscale")}
                >
                  Gerar Impressão Agora
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Relatórios para Impressão (Apenas via @media print) */}
      <div id="printable-calendar" className={cn("bg-white p-0 m-0 w-full print:space-y-0", viewMode === 'annual' ? "hidden" : "hidden print:block")}>
        {(() => {
          const yearStr = currentDate.getFullYear().toString();
          const selectedClassName = printFilters.class_id === 'all'
            ? 'Todas as Turmas Ativas'
            : (classes.find(c => c.id === printFilters.class_id)?.name || 'Turma Selecionada');
          const weekdayLabelMap: Record<number, string> = {
            1: 'Segunda-feira', 2: 'Terça-feira', 3: 'Quarta-feira',
            4: 'Quinta-feira', 5: 'Sexta-feira', 6: 'Sábado'
          };
          const selectedWeekdayLabel = printFilters.weekday === 'all'
            ? 'Todos os Dias'
            : (weekdayLabelMap[printFilters.weekday] || 'Dia');
          const filterSummary = `Ano Letivo: ${yearStr} • Turma: ${selectedClassName} • Dia: ${selectedWeekdayLabel}`;

          // 1. Relatório 1: Cronograma de Aulas (Paginado em A4)
          if (printType === 'class_schedule') {
            type ScheduleChunk = {
              month: string;
              count: number;
              isAllClasses: boolean;
              dateRows?: [string, CalendarEvent[]][];
              classRows?: CalendarEvent[];
              yearLessons?: CalendarEvent[];
            };
            const schedulePages: ScheduleChunk[][] = [];
            let currentChunks: ScheduleChunk[] = [];
            let currentRowsUsed = 0;
            const MAX_ROWS_PER_PAGE = 17;

            Object.entries(printGroupedEvents).forEach(([month, monthEvents]) => {
              const autoEvents = monthEvents.filter(e => {
                const isAcademic = ['class_day', 'start_term', 'end_term', 'exam', 'holiday', 'holiday_nac', 'holiday_est', 'holiday_mun', 'excused_class', 'cancelled_class'].includes(e.type);
                const isGlobal = !e.class_id;
                const matchesClass = printFilters.class_id === 'all' || e.class_id === printFilters.class_id || isGlobal;
                const matchesWeekday = printFilters.weekday === 'all' || new Date(e.start_date + 'T00:00:00').getDay() === printFilters.weekday;
                return isAcademic && matchesClass && matchesWeekday;
              });

              if (autoEvents.length === 0) return;

              const showByDate = printFilters.class_id === 'all';
              if (showByDate) {
                const dateGroups: Record<string, CalendarEvent[]> = {};
                autoEvents.forEach(e => {
                  if (!dateGroups[e.start_date]) dateGroups[e.start_date] = [];
                  dateGroups[e.start_date].push(e);
                });
                const sortedDateEntries = Object.entries(dateGroups).sort();
                const uniqueDatesSet = new Set<string>();
                autoEvents.forEach(e => {
                  if (['class_day', 'exam', 'excused_class'].includes(e.type)) {
                    uniqueDatesSet.add(e.start_date);
                  }
                });

                let idx = 0;
                while (idx < sortedDateEntries.length) {
                  const available = MAX_ROWS_PER_PAGE - currentRowsUsed;
                  if (available < 3) {
                    schedulePages.push(currentChunks);
                    currentChunks = [];
                    currentRowsUsed = 0;
                    continue;
                  }
                  const take = Math.max(1, available - 1);
                  const slice = sortedDateEntries.slice(idx, idx + take);
                  currentChunks.push({
                    month: idx === 0 ? month : `${month} (cont.)`,
                    count: uniqueDatesSet.size,
                    isAllClasses: true,
                    dateRows: slice
                  });
                  currentRowsUsed += slice.length + 1;
                  idx += slice.length;
                }
              } else {
                const targetClassObj = classes.find(c => String(c.id) === String(printFilters.class_id));
                const yearLessons = targetClassObj
                  ? getClassManagementData(targetClassObj, yearStr).uniqueEvents.filter(e => ['class_day', 'exam', 'excused_class'].includes(e.type))
                  : effectiveEvents
                      .filter(e =>
                        e.start_date.startsWith(yearStr) &&
                        String(e.class_id) === String(printFilters.class_id) &&
                        ['class_day', 'exam', 'excused_class'].includes(e.type) &&
                        !blockingHolidayDates.has(e.start_date) &&
                        !effectiveEvents.some(h => h.type === 'cancelled_class' && h.start_date === e.start_date)
                      )
                      .sort((a, b) => a.start_date.localeCompare(b.start_date));
                const specificCount = autoEvents.filter(e => ['class_day', 'exam', 'excused_class'].includes(e.type)).length;

                let idx = 0;
                while (idx < autoEvents.length) {
                  const available = MAX_ROWS_PER_PAGE - currentRowsUsed;
                  if (available < 3) {
                    schedulePages.push(currentChunks);
                    currentChunks = [];
                    currentRowsUsed = 0;
                    continue;
                  }
                  const take = Math.max(1, available - 1);
                  const slice = autoEvents.slice(idx, idx + take);
                  currentChunks.push({
                    month: idx === 0 ? month : `${month} (cont.)`,
                    count: specificCount,
                    isAllClasses: false,
                    classRows: slice,
                    yearLessons
                  });
                  currentRowsUsed += slice.length + 1;
                  idx += slice.length;
                }
              }
            });

            if (currentChunks.length > 0) schedulePages.push(currentChunks);

            if (schedulePages.length === 0) {
              return (
                <StandardReportSheet
                  inst={institution}
                  title="CRONOGRAMA ACADÊMICO DE AULAS"
                  filterText={filterSummary}
                  pageNumber={1}
                  totalPages={1}
                >
                  <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl text-xs font-bold text-slate-400 uppercase">
                    Nenhum registro encontrado para os filtros selecionados.
                  </div>
                </StandardReportSheet>
              );
            }

            return schedulePages.map((pageChunks, pIdx) => (
              <StandardReportSheet
                key={`sched-page-${pIdx}`}
                inst={institution}
                title="CRONOGRAMA ACADÊMICO DE AULAS"
                filterText={filterSummary}
                pageNumber={pIdx + 1}
                totalPages={schedulePages.length}
                className={pIdx > 0 ? 'page-break' : ''}
              >
                <div className="space-y-4">
                  {pageChunks.map((chunk, cIdx) => (
                    <div key={`chunk-${pIdx}-${cIdx}`} className="space-y-1.5">
                      <div className="flex items-center justify-between border-b-2 border-slate-800 pb-0.5 mb-1.5">
                        <h3 className="text-[10pt] font-black text-slate-900 uppercase tracking-wider">{chunk.month}</h3>
                        <span className="text-[7.5pt] font-bold text-slate-500 uppercase">
                          {chunk.count} {chunk.count === 1 ? 'Aula' : 'Aulas'}
                        </span>
                      </div>

                      {chunk.isAllClasses && chunk.dateRows ? (
                        <div className="divide-y divide-slate-100">
                          {chunk.dateRows.map(([dateStr, dayEventsList]) => {
                            const dateObj = new Date(dateStr + 'T00:00:00');
                            const infoGroups: Record<string, { event: CalendarEvent; classNames: string[] }> = {};
                            dayEventsList.forEach(e => {
                              const baseTitle = e.title.replace(/^Dia de Aula - /, '').split(' - ')[0].trim();
                              const groupKey = `${baseTitle}|${e.type}`;
                              const className = classes.find(c => c.id === e.class_id)?.name || 'Geral';
                              if (!infoGroups[groupKey]) infoGroups[groupKey] = { event: e, classNames: [] };
                              if (!infoGroups[groupKey].classNames.includes(className)) infoGroups[groupKey].classNames.push(className);
                            });

                            return (
                              <div key={`pr-row-${dateStr}`} className="avoid-break grid grid-cols-[50px_1fr] gap-3 py-1.5 items-start">
                                <div className="flex flex-col items-center justify-center border-r border-slate-200 pr-2">
                                  <span className="text-[11pt] font-black text-slate-900 leading-none">{dateObj.getDate()}</span>
                                  <span className="text-[6.5pt] font-bold text-slate-500 uppercase">
                                    {dateObj.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                                  </span>
                                </div>
                                <div className="space-y-1">
                                  {Object.values(infoGroups).map(({ event, classNames }) => {
                                    const isImportant = ['start_term', 'end_term', 'exam'].includes(event.type);
                                    const isHoliday = event.type?.includes('holiday') || event.title.toLowerCase().includes('férias') || event.title.toLowerCase().includes('feriado');
                                    const isCancelled = event.type === 'cancelled_class';
                                    const displayTitle = event.title
                                      .replace(/\[METADATA:\{[\s\S]*?\}\]/g, '')
                                      .replace(/\[SUBJECTS:\[[\s\S]*?\]\]/g, '')
                                      .replace(/\s*[\]\}]\]\s*$/g, '')
                                      .replace(/^Dia de Aula - /, '')
                                      .trim();

                                    return (
                                      <div key={event.id} className={cn("flex items-center justify-between gap-2 px-1.5 py-0.5 rounded", (isHoliday || isCancelled) && "bg-slate-50 border border-slate-200")}>
                                        <div className="flex-1 min-w-0">
                                          <p className={cn(
                                            "text-[8pt] font-bold leading-tight",
                                            isImportant ? "text-amber-800" :
                                            isHoliday ? "text-slate-600 italic" :
                                            isCancelled ? "text-rose-500 line-through" :
                                            "text-slate-900"
                                          )}>
                                            {displayTitle}
                                          </p>
                                          <p className="text-[6.5pt] font-semibold text-slate-500 uppercase tracking-tight leading-tight">
                                            {[...classNames].sort().join(', ')}
                                            {event.description && !event.description.toLowerCase().includes('automático') && ` • ${event.description.replace(/\[METADATA:\{[\s\S]*?\}\]/g, '').trim()}`}
                                          </p>
                                        </div>
                                        <span className={cn(
                                          "text-[6.5pt] font-black px-1.5 py-0.5 rounded border uppercase shrink-0",
                                          event.type === 'class_day' ? "bg-teal-50 text-teal-800 border-teal-200" :
                                          event.type === 'exam' ? "bg-amber-50 text-amber-800 border-amber-200" :
                                          event.type === 'start_term' ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                                          event.type === 'excused_class' ? "bg-slate-100 text-slate-600 border-slate-200" :
                                          event.type === 'cancelled_class' ? "bg-rose-50 text-rose-600 border-rose-200" :
                                          "bg-slate-100 text-slate-600 border-slate-200"
                                        )}>
                                          {event.type === 'class_day' ? 'Aula Regular' :
                                           event.type === 'exam' ? 'Avaliação' :
                                           event.type === 'start_term' ? 'Início' :
                                           event.type === 'end_term' ? 'Término' :
                                           event.type === 'excused_class' ? 'Abonada' :
                                           event.type === 'cancelled_class' ? 'Cancelada' :
                                           isHoliday ? 'Feriado/Recesso' : 'Atividade'}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : chunk.classRows ? (
                        <div className="divide-y divide-slate-100">
                          {chunk.classRows.map(event => {
                            const date = new Date(event.start_date + 'T00:00:00');
                            const isImportant = ['start_term', 'end_term', 'exam'].includes(event.type);
                            const isHoliday = event.type?.includes('holiday') || event.title.toLowerCase().includes('férias') || event.title.toLowerCase().includes('feriado');
                            const lessonIdx = (chunk.yearLessons || []).findIndex(l => l.id === event.id);
                            const lessonNumber = lessonIdx !== -1 ? lessonIdx + 1 : null;

                            return (
                              <div key={event.id} className={cn("avoid-break grid grid-cols-[50px_1fr] gap-3 py-1.5 items-start", isHoliday && "bg-slate-50 px-1.5 rounded")}>
                                <div className="flex flex-col items-center justify-center border-r border-slate-200 pr-2">
                                  <span className="text-[11pt] font-black text-slate-900 leading-none">{date.getDate()}</span>
                                  <span className="text-[6.5pt] font-bold text-slate-500 uppercase">
                                    {date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      {lessonNumber && (
                                        <span className="px-1.5 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded text-[6.5pt] font-black uppercase shrink-0">
                                          Aula {lessonNumber}
                                        </span>
                                      )}
                                      <p className={cn("text-[8pt] font-bold leading-tight", isImportant ? "text-amber-800" : isHoliday ? "text-slate-600 italic" : "text-slate-800")}>
                                        {event.title.replace(/\[METADATA:\{[\s\S]*?\}\]/g, '').replace(/\s*[\]\}]\]\s*$/g, '').replace(/^Dia de Aula - /, '').trim()}
                                      </p>
                                    </div>
                                    <p className="text-[6.5pt] font-semibold text-slate-400 uppercase mt-0.5">
                                      {event.type === 'class_day' ? 'Aula Regular' :
                                       event.type === 'exam' ? 'Avaliação' :
                                       event.type === 'excused_class' ? 'Aula Abonada' :
                                       event.type === 'cancelled_class' ? 'Aula Cancelada' :
                                       isHoliday ? 'Feriado / Recesso' : 'Atividade'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </StandardReportSheet>
            ));
          }

          // 2. Relatórios: Dias e Meses de Aula (Consolidado / Detalhado / Ambos) em A4
          if (printType === 'days_and_months' || printType === 'days_consolidated' || printType === 'days_detailed') {
            const { weekdaySections, totalAnnualAllWeekdays, synopticTable } = computeDayMonthReportData(
              effectiveEvents,
              yearStr,
              printFilters.weekday,
              printFilters.month
            );

            if (weekdaySections.length === 0) {
              return (
                <StandardReportSheet
                  inst={institution}
                  title="CRONOGRAMA: DIAS E MESES DE AULA"
                  filterText={filterSummary}
                  pageNumber={1}
                  totalPages={1}
                >
                  <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl text-xs font-bold text-slate-400 uppercase">
                    Nenhum dia de aula definido no cronograma de {yearStr}.
                  </div>
                </StandardReportSheet>
              );
            }

            const includeConsolidated = printType === 'days_consolidated' || printType === 'days_and_months';
            const includeDetailed = printType === 'days_detailed' || printType === 'days_and_months';
            const totalPages = (includeConsolidated ? 1 : 0) + (includeDetailed ? weekdaySections.length : 0);
            let pageCounter = 0;

            return (
              <>
                {includeConsolidated && (() => {
                  pageCounter += 1;
                  return (
                    <StandardReportSheet
                      key="dm-consolidated"
                      inst={institution}
                      title="CRONOGRAMA: DIAS E MESES (CONSOLIDADO)"
                      filterText={filterSummary}
                      pageNumber={pageCounter}
                      totalPages={totalPages}
                    >
                      <div className="space-y-4">
                        <div className="border border-slate-300 rounded-lg overflow-hidden">
                          <table className="w-full text-center border-collapse text-slate-800 text-[8.5pt]">
                            <thead>
                              <tr className="bg-slate-100 border-b border-slate-300 text-[7.5pt] font-black uppercase text-slate-700">
                                <th className="py-2 px-3 text-left border-r border-slate-200">Mês</th>
                                {weekdaySections.map(w => (
                                  <th key={`pr-sinop-th-${w.weekday}`} className="py-2 px-2 border-r border-slate-200">
                                    {w.weekdayName}
                                  </th>
                                ))}
                                <th className="py-2 px-3 bg-slate-200 text-slate-900 font-black">Total Mês</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {synopticTable.map(row => (
                                <tr key={`pr-sinop-tr-${row.monthIndex}`} className={row.monthTotal > 0 ? "bg-white" : "bg-slate-50/70 opacity-65"}>
                                  <td className="py-1.5 px-3 text-left font-black text-slate-900 border-r border-slate-200 uppercase text-[8pt]">
                                    {row.monthName}
                                  </td>
                                  {weekdaySections.map(w => {
                                    const count = row.cells[w.weekday] || 0;
                                    return (
                                      <td key={`pr-sinop-c-${row.monthIndex}-${w.weekday}`} className="py-1.5 px-2 border-r border-slate-200 font-bold">
                                        {count > 0 ? `${count} ${count === 1 ? 'aula' : 'aulas'}` : '-'}
                                      </td>
                                    );
                                  })}
                                  <td className="py-1.5 px-3 font-black bg-slate-100 text-slate-950">
                                    {row.monthTotal > 0 ? `${row.monthTotal} ${row.monthTotal === 1 ? 'aula' : 'aulas'}` : '-'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="bg-slate-200 border-t-2 border-slate-400 font-black text-[8.5pt] uppercase text-slate-950">
                                <td className="py-2 px-3 text-left border-r border-slate-300">Total Anual</td>
                                {weekdaySections.map(w => (
                                  <td key={`pr-sinop-f-${w.weekday}`} className="py-2 px-2 border-r border-slate-300">
                                    {w.totalAnnualClasses} aulas
                                  </td>
                                ))}
                                <td className="py-2 px-3 bg-slate-300 font-black">{totalAnnualAllWeekdays} aulas</td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>

                        <div className="bg-[#0F2A30] text-white p-3.5 rounded-lg flex items-center justify-between">
                          <div>
                            <span className="text-[7pt] font-bold uppercase tracking-widest text-teal-200 block">Consolidação {yearStr}</span>
                            <span className="text-[10pt] font-black uppercase">Total Geral de Dias Letivos:</span>
                          </div>
                          <span className="text-[16pt] font-black">{totalAnnualAllWeekdays} aulas</span>
                        </div>
                      </div>
                    </StandardReportSheet>
                  );
                })()}

                {includeDetailed && weekdaySections.map((wSection) => {
                  pageCounter += 1;
                  return (
                    <StandardReportSheet
                      key={`dm-det-${wSection.weekday}`}
                      inst={institution}
                      title={`DIAS E MESES DE AULA — ${wSection.weekdayName.toUpperCase()}`}
                      filterText={filterSummary}
                      pageNumber={pageCounter}
                      totalPages={totalPages}
                      className={pageCounter > 1 ? 'page-break' : ''}
                    >
                      <div className="space-y-3">
                        <div className="border-2 border-slate-300 rounded-lg overflow-hidden">
                          <div className="px-3.5 py-2 bg-slate-100 border-b-2 border-slate-300 flex items-center justify-between">
                            <span className="text-[9.5pt] font-black uppercase text-slate-900">{wSection.weekdayName}</span>
                            <span className="text-[8.5pt] font-black uppercase text-teal-900 bg-white px-2.5 py-0.5 rounded border border-slate-300">
                              Total: {wSection.totalAnnualClasses} aulas
                            </span>
                          </div>
                          <div className="divide-y divide-slate-200">
                            {wSection.months.map(m => (
                              <div key={`pr-m-${wSection.weekday}-${m.monthIndex}`} className="px-3.5 py-2 flex items-center justify-between gap-3">
                                <div className="min-w-[140px]">
                                  <span className="text-[8.5pt] font-black uppercase text-slate-900 block">{m.monthName}</span>
                                  <span className="text-[7pt] font-bold text-teal-800 uppercase">{m.totalClasses} {m.totalClasses === 1 ? 'aula' : 'aulas'}</span>
                                </div>
                                <div className="flex-1 flex flex-wrap items-center gap-1">
                                  {m.days.map(dayNum => (
                                    <span
                                      key={`pr-badge-${wSection.weekday}-${m.monthIndex}-${dayNum}`}
                                      className="inline-flex items-center justify-center font-black text-[8pt] px-2 py-0.5 rounded border border-slate-300 bg-slate-50 text-slate-900"
                                    >
                                      {String(dayNum).padStart(2, '0')}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </StandardReportSheet>
                  );
                })}
              </>
            );
          }

          // 3. Relatório: Listagem Oficial de Feriados (Paginado em A4)
          if (printType === 'holiday_list') {
            let holidays = events.filter(e => {
              const isHoliday = e.type?.includes('holiday');
              const inYear = e.start_date?.startsWith(yearStr);
              const titleLower = e.title?.toLowerCase() || '';
              const isExcl = titleLower.includes('santo antônio') || titleLower.includes('servidor público');
              return isHoliday && inYear && !isExcl;
            });
            if (!holidays.some(h => h.start_date.endsWith('-01-25'))) {
              holidays.push({
                id: 'manual-sp-h',
                title: 'Aniv. de São Paulo',
                start_date: `${yearStr}-01-25`,
                type: 'holiday_est'
              } as CalendarEvent);
            }
            holidays = holidays.sort((a, b) => a.start_date.localeCompare(b.start_date));

            const HOLIDAYS_PER_PAGE = 20;
            const holidayChunks: CalendarEvent[][] = [];
            for (let i = 0; i < holidays.length; i += HOLIDAYS_PER_PAGE) {
              holidayChunks.push(holidays.slice(i, i + HOLIDAYS_PER_PAGE));
            }
            if (holidayChunks.length === 0) holidayChunks.push([]);

            return holidayChunks.map((chunk, pIdx) => (
              <StandardReportSheet
                key={`hol-page-${pIdx}`}
                inst={institution}
                title="LISTAGEM OFICIAL DE FERIADOS"
                filterText={`Ano Letivo: ${yearStr} • Feriados Nacionais, Estaduais e Municipais`}
                pageNumber={pIdx + 1}
                totalPages={holidayChunks.length}
                className={pIdx > 0 ? 'page-break' : ''}
              >
                <HolidayListReport
                  holidays={chunk}
                  currentYear={yearStr}
                  totalCount={holidays.length}
                  showSummaryRow={pIdx === holidayChunks.length - 1}
                />
              </StandardReportSheet>
            ));
          }

          // 4. Relatório: Pôster Anual (1 folha A4 distribuída integralmente)
          if (printType === 'annual_poster') {
            return (
              <StandardReportSheet
                inst={institution}
                title={`CALENDÁRIO ESCOLAR ANUAL ${yearStr}`}
                filterText={filterSummary}
                pageNumber={1}
                totalPages={1}
              >
                <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
                  <div className="grid grid-cols-3 grid-rows-4 gap-x-2.5 gap-y-2 flex-1 min-h-0">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(monthIndex => {
                      const yr = currentDate.getFullYear();
                      const firstDay = firstDayOfMonth(yr, monthIndex);
                      const daysCount = daysInMonth(yr, monthIndex);
                      const weekRows = Math.ceil((firstDay + daysCount) / 7);
                      const trailingBlanks = weekRows * 7 - firstDay - daysCount;

                      return (
                        <div key={`poster-${monthIndex}`} className="avoid-break p-1.5 border border-slate-300 rounded bg-white flex flex-col h-full min-h-0">
                          <h4 className="text-[7.5pt] font-black text-center uppercase tracking-wider mb-1 border-b border-slate-200 pb-0.5 text-slate-900 shrink-0">
                            {new Date(yr, monthIndex).toLocaleDateString('pt-BR', { month: 'long' })}
                          </h4>
                          <div className="grid grid-cols-7 gap-0.5 mb-0.5 shrink-0">
                            {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => (
                              <div key={`poster-h-${monthIndex}-${i}`} className="text-center text-[6pt] font-bold text-slate-500">{d}</div>
                            ))}
                          </div>
                          <div
                            className="grid grid-cols-7 gap-0.5 flex-1 min-h-0"
                            style={{ gridTemplateRows: `repeat(${weekRows}, minmax(0, 1fr))` }}
                          >
                            {Array.from({ length: firstDay }).map((_, i) => (
                              <div key={`poster-empty-${monthIndex}-${i}`} className="h-full min-h-0" />
                            ))}
                            {Array.from({ length: daysCount }).map((_, i) => {
                              const day = i + 1;
                              const dateStr = `${yr}-${(monthIndex + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
                              const dayEvents = printEvents.filter(e => {
                                const matchesDate = e.start_date === dateStr || (e.end_date && dateStr >= e.start_date && dateStr <= e.end_date);
                                const matchesClass = printFilters.class_id === 'all' || !e.class_id || e.class_id === printFilters.class_id;
                                return matchesDate && matchesClass;
                              });
                              const title = dayEvents.map(e => e.title.toLowerCase()).join(' ');
                              const isNational = dayEvents.some(e => e.type === 'holiday_nac' || (e.type === 'holiday' && title.includes('nacional')));
                              const isState = dayEvents.some(e => e.type === 'holiday_est' || (e.type === 'holiday' && title.includes('estadual')));
                              const isMunicipal = dayEvents.some(e => e.type === 'holiday_mun' || (e.type === 'holiday' && (title.includes('municipal') || title.includes('padroeir'))));
                              const isHolidayGeneral = dayEvents.some(e => e.type?.includes('holiday') || title.includes('recesso') || title.includes('feriado'));
                              const isExam = dayEvents.some(e => e.type === 'exam');
                              const isCustomEvent = dayEvents.some(e => e.type === 'event');
                              const periodType = getPeriodType(dateStr, academicSettings);
                              const isVacation = periodType === 'vacation' || periodType === 'recess' || dayEvents.some(e => e.title.toLowerCase().includes('férias') || e.title.toLowerCase().includes('recesso'));
                              const isStart = dayEvents.some(e => e.type === 'start_term');
                              const isEnd = dayEvents.some(e => e.type === 'end_term');
                              const isClass = dayEvents.some(e => e.type === 'class_day');
                              const isCancelled = dayEvents.some(e => e.type === 'cancelled_class');
                              const wDay = getWeekdayIndex(dateStr);

                              let bgColor = 'bg-transparent';
                              let textColor = 'text-slate-500';
                              let borderColor = 'border-slate-100';

                              if (isNational) { bgColor = 'bg-red-600'; textColor = 'text-white'; borderColor = 'border-red-700'; }
                              else if (isState) { bgColor = 'bg-purple-600'; textColor = 'text-white'; borderColor = 'border-purple-700'; }
                              else if (isMunicipal) { bgColor = 'bg-orange-600'; textColor = 'text-white'; borderColor = 'border-orange-700'; }
                              else if (isHolidayGeneral) { bgColor = 'bg-red-500'; textColor = 'text-white'; borderColor = 'border-red-600'; }
                              else if (isExam) { bgColor = 'bg-amber-400'; textColor = 'text-white'; borderColor = 'border-amber-500'; }
                              else if (isStart || isEnd) { bgColor = 'bg-[#0F2A30]'; textColor = 'text-white'; borderColor = 'border-[#0F2A30]'; }
                              else if (isClass) {
                                if (wDay === 3) { bgColor = 'bg-sky-50'; textColor = 'text-sky-900'; borderColor = 'border-sky-300'; }
                                else if (wDay === 4) { bgColor = 'bg-amber-50'; textColor = 'text-amber-900'; borderColor = 'border-amber-300'; }
                                else if (wDay === 1 || wDay === 2) { bgColor = 'bg-teal-50'; textColor = 'text-teal-900'; borderColor = 'border-teal-300'; }
                                else { bgColor = 'bg-violet-50'; textColor = 'text-violet-900'; borderColor = 'border-violet-300'; }
                              }
                              else if (isCustomEvent) { bgColor = 'bg-indigo-50'; textColor = 'text-indigo-900'; borderColor = 'border-indigo-300'; }
                              else if (isVacation) { bgColor = 'bg-slate-100'; textColor = 'text-slate-600'; borderColor = 'border-slate-200'; }

                              return (
                                <div
                                  key={`poster-day-${monthIndex}-${day}`}
                                  className={cn(
                                    "h-full min-h-0 flex items-center justify-center rounded-sm text-[7pt] font-bold border relative overflow-hidden",
                                    bgColor, textColor, borderColor
                                  )}
                                >
                                  {day}
                                  {isCancelled && (
                                    <span className="absolute inset-0 flex items-center justify-center text-rose-600 font-black text-[7pt]">×</span>
                                  )}
                                </div>
                              );
                            })}
                            {Array.from({ length: trailingBlanks }).map((_, i) => (
                              <div key={`poster-trail-${monthIndex}-${i}`} className="h-full min-h-0" />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex flex-wrap justify-center gap-x-5 gap-y-1 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
                      <span className="text-[7pt] font-bold text-slate-800 uppercase">Feriado</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-sky-50 border border-sky-300 inline-block" />
                      <span className="text-[7pt] font-bold text-slate-800 uppercase">Quarta-feira</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-50 border border-amber-300 inline-block" />
                      <span className="text-[7pt] font-bold text-slate-800 uppercase">Quinta-feira</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-teal-50 border border-teal-300 inline-block" />
                      <span className="text-[7pt] font-bold text-slate-800 uppercase">Outros Dias de Aula</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" />
                      <span className="text-[7pt] font-bold text-slate-800 uppercase">Avaliação</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#0F2A30] inline-block" />
                      <span className="text-[7pt] font-bold text-slate-800 uppercase">Início/Término Semestre</span>
                    </div>
                  </div>
                </div>
              </StandardReportSheet>
            );
          }

          // 5. Relatório: Calendário Mensal (1 mês por página A4, distribuído em toda a folha)
          if (printType === 'monthly_grid') {
            const monthsToRender = printFilters.month === 'all'
              ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
              : [printFilters.month];
            const year = currentDate.getFullYear();

            return monthsToRender.map((monthIndex, mIdx) => {
              const firstDay = firstDayOfMonth(year, monthIndex);
              const days = daysInMonth(year, monthIndex);
              const weekRows = Math.ceil((firstDay + days) / 7);
              const trailingBlanks = weekRows * 7 - firstDay - days;
              const monthName = new Date(year, monthIndex).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
              const WEEKDAY_GRID_BG: Record<number, string> = {
                1: 'bg-teal-50/50',
                2: 'bg-emerald-50/50',
                3: 'bg-sky-50/60',
                4: 'bg-amber-50/60',
                5: 'bg-rose-50/50',
                6: 'bg-violet-50/50'
              };

              return (
                <StandardReportSheet
                  key={`grid-month-sheet-${monthIndex}`}
                  inst={institution}
                  title={`CALENDÁRIO MENSAL — ${monthName.toUpperCase()}`}
                  filterText={filterSummary}
                  pageNumber={mIdx + 1}
                  totalPages={monthsToRender.length}
                  className={mIdx > 0 ? 'page-break' : ''}
                >
                  <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
                    <div className="flex-1 min-h-0 flex flex-col border border-slate-400 rounded overflow-hidden bg-slate-300">
                      <div className="grid grid-cols-7 gap-px bg-slate-300 border-b border-slate-400 shrink-0">
                        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(day => (
                          <div key={`gm-h-${day}`} className="bg-slate-100 py-1.5 text-center">
                            <span className="text-[7.5pt] font-black text-slate-800 uppercase tracking-wider">{day}</span>
                          </div>
                        ))}
                      </div>

                      <div
                        className="flex-1 min-h-0 grid grid-cols-7 gap-px bg-slate-300"
                        style={{ gridTemplateRows: `repeat(${weekRows}, minmax(0, 1fr))` }}
                      >
                        {Array.from({ length: firstDay }).map((_, i) => (
                          <div
                            key={`grid-empty-${monthIndex}-${i}`}
                            className="bg-slate-50/75 h-full min-h-0"
                          />
                        ))}

                        {Array.from({ length: days }).map((_, i) => {
                          const day = i + 1;
                          const dateStr = `${year}-${(monthIndex + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
                          const rawDayEvents = printEvents.filter(e => {
                            const matchesDate = e.start_date === dateStr || (e.end_date && dateStr >= e.start_date && dateStr <= e.end_date);
                            const matchesClass = printFilters.class_id === 'all' || !e.class_id || e.class_id === printFilters.class_id;
                            const matchesWeekday = printFilters.weekday === 'all' || new Date(dateStr + 'T00:00:00').getDay() === printFilters.weekday;
                            return matchesDate && matchesClass && matchesWeekday;
                          });

                          const dayEvents = rawDayEvents.reduce((acc, curr) => {
                            const norm = (t: string) => t
                              .replace(/^Dia de Aula - /i, '')
                              .replace(/^Aula Normal - /i, '')
                              .replace(/^Aula - /i, '')
                              .split(' - ')[0]
                              .trim();
                            const normalizedTitle = norm(curr.title);
                            if (curr.type === 'exam') {
                              acc.push(curr);
                            } else if (!acc.some(item => norm(item.title) === normalizedTitle && item.type === curr.type)) {
                              acc.push(curr);
                            }
                            return acc;
                          }, [] as CalendarEvent[]);

                          const periodType = getPeriodType(dateStr, academicSettings);
                          const isVacation = periodType === 'vacation' || periodType === 'recess' || dayEvents.some(e => e.title.toLowerCase().includes('férias') || e.title.toLowerCase().includes('recesso'));
                          const isHolidayGrid = dayEvents.some(e => {
                            const isH = e.type?.includes('holiday');
                            if (!isH) return false;
                            const titleLower = e.title?.toLowerCase() || '';
                            return !['servidor público', 'santo antônio', 'dia do professor'].some(nb => titleLower.includes(nb));
                          });
                          const hasClassDay = dayEvents.some(e => e.type === 'class_day' || e.type === 'excused_class');
                          const isCancelled = dayEvents.some(e => e.type === 'cancelled_class');
                          const wDay = getWeekdayIndex(dateStr);
                          const classDayBg = hasClassDay ? (WEEKDAY_GRID_BG[wDay] || 'bg-teal-50/40') : '';

                          return (
                            <div
                              key={`grid-day-${monthIndex}-${day}`}
                              className={cn(
                                "h-full min-h-0 p-1.5 flex flex-col gap-1 overflow-hidden relative",
                                !isVacation && !isHolidayGrid && !classDayBg ? "bg-white" : "",
                                classDayBg,
                                isVacation && "bg-stripes-slate",
                                isHolidayGrid && "bg-stripes-red"
                              )}
                            >
                              <div className="flex items-center justify-between shrink-0">
                                <span className="text-[9pt] font-black text-slate-900 leading-none">{day}</span>
                                <div className="flex items-center gap-1">
                                  {isHolidayGrid && (
                                    <span className="text-[6pt] font-black text-red-700 bg-red-100 border border-red-300 px-1 rounded leading-tight">F</span>
                                  )}
                                  {dayEvents.some(e => e.type === 'exam') && (
                                    <span className="text-[6pt] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1 rounded leading-tight">P</span>
                                  )}
                                  {isCancelled && (
                                    <span className="text-[8pt] font-black text-rose-600 leading-none">×</span>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-col gap-1 overflow-hidden flex-1 min-h-0">
                                {dayEvents
                                  .slice(0, 4)
                                  .map(event => {
                                    const { eventLabel, classNamesList, courseSummary } = getDayEventCellDisplay(event, rawDayEvents, dateStr);
                                    const isCancelledEv = event.type === 'cancelled_class';
                                    const isExcusedEv = event.type === 'excused_class';
                                    const turmasDisplay = classNamesList.length > 0
                                      ? classNamesList.join(' • ')
                                      : courseSummary;

                                    return (
                                      <div
                                        key={event.id}
                                        className={cn(
                                          "px-1 py-0.5 rounded text-[6.2pt] leading-[1.15] border",
                                          getTypeStyle(event.type, event.start_date, event.title)
                                        )}
                                      >
                                        <span className={cn(
                                          "block font-black uppercase tracking-tight break-words",
                                          isCancelledEv && "line-through text-rose-600"
                                        )}>
                                          {eventLabel}
                                          {isExcusedEv && ' (Abonada)'}
                                          {isCancelledEv && ' (Cancelada)'}
                                        </span>
                                        {turmasDisplay && (
                                          <span className="block text-[5.8pt] font-semibold text-slate-800 mt-0.5 leading-[1.15] break-words">
                                            Turma(s): {turmasDisplay}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                {dayEvents.length > 4 && (
                                  <span className="text-[5.8pt] font-black text-slate-600 uppercase">
                                    +{dayEvents.length - 4} mais
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {Array.from({ length: trailingBlanks }).map((_, i) => (
                          <div
                            key={`grid-trail-${monthIndex}-${i}`}
                            className="bg-slate-50/75 h-full min-h-0"
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-center items-center gap-x-5 gap-y-1 py-1.5 border-t border-slate-200 shrink-0">
                      <span className="text-[7pt] font-bold text-slate-700 uppercase">F: Feriado / Recesso</span>
                      <span className="text-[7pt] font-bold text-slate-700 uppercase">P: Avaliação / Prova</span>
                      <span className="text-[7pt] font-bold text-sky-800 uppercase">Quarta-feira (Azul)</span>
                      <span className="text-[7pt] font-bold text-amber-800 uppercase">Quinta-feira (Laranja)</span>
                      <span className="text-[7pt] font-bold text-indigo-800 uppercase">Evento Acadêmico</span>
                      <span className="text-[7pt] font-bold text-rose-700 uppercase">× Cancelada</span>
                    </div>
                  </div>
                </StandardReportSheet>
              );
            });
          }

          return null;
        })()}
      </div>
    </>
  );
}
