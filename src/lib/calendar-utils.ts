import { CalendarEvent } from '../types';
import { parseSafeDateOrNull } from './utils';

export const getTypeStyle = (type: CalendarEvent['type'], startDate?: string, title?: string) => {
  const titleLower = (title || '').toLowerCase();
  switch (type) {
    case 'holiday':
    case 'holiday_nac': {
      if (titleLower.includes('servidor') || titleLower.includes('antônio') || titleLower.includes('professor')) {
        return 'bg-indigo-50 text-indigo-700 border-indigo-100/50 shadow-sm font-semibold italic';
      }
      return 'bg-red-50 text-red-700 border-red-100/50 shadow-sm font-semibold';
    }
    case 'holiday_est':
      return 'bg-indigo-50 text-indigo-700 border-indigo-100/50 shadow-sm font-semibold';
    case 'holiday_mun':
      return 'bg-amber-50 text-amber-700 border-amber-100/50 shadow-sm font-semibold';
    case 'exam': 
      return 'bg-orange-50 text-orange-700 border-orange-100 font-semibold';
    case 'start_term': 
    case 'end_term':
      return 'bg-slate-900 text-white border-slate-950 font-semibold shadow-sm';
    case 'class_day': {
      if (startDate) {
        const date = parseSafeDateOrNull(startDate);
        const weekday = date ? date.getDay() : -1;
        if (weekday === 1) return 'bg-slate-100 text-slate-800 border-slate-300 shadow-xs font-black text-[9.5px] uppercase tracking-wider';
        if (weekday === 2) return 'bg-cyan-50 text-cyan-800 border-cyan-200 shadow-xs font-black text-[9.5px] uppercase tracking-wider';
        if (weekday === 3) return 'bg-sky-50 text-sky-800 border-sky-200 shadow-xs font-black text-[9.5px] uppercase tracking-wider';
        if (weekday === 4) return 'bg-amber-50 text-amber-800 border-amber-200 shadow-xs font-black text-[9.5px] uppercase tracking-wider';
        if (weekday === 5) return 'bg-rose-50 text-rose-800 border-rose-200 shadow-xs font-black text-[9.5px] uppercase tracking-wider';
        if (weekday === 6) return 'bg-teal-50 text-teal-800 border-teal-200 shadow-xs font-black text-[9.5px] uppercase tracking-wider';
      }
      return 'bg-teal-50 text-teal-800 border-teal-200 font-black text-[9.5px] uppercase tracking-wider';
    }
    case 'excused_class': 
      return 'bg-slate-100 text-slate-600 border-slate-300 opacity-90 font-black text-[9px] uppercase tracking-tighter';
    case 'cancelled_class':
      return 'bg-rose-50 text-rose-600 border-rose-200 opacity-90 font-black text-[9px] uppercase tracking-tighter';
    default: return 'bg-slate-50 text-slate-700 border-slate-200 font-black text-[9px] uppercase tracking-wider';
  }
};

export const getTypeText = (type: CalendarEvent['type'], _description?: string) => {
  switch (type) {
    case 'holiday':
    case 'holiday_nac': return 'Feriado Nacional';
    case 'holiday_est': return 'Feriado Estadual';
    case 'holiday_mun': return 'Feriado Municipal';
    case 'exam': return 'Avaliação';
    case 'start_term': return 'Início Letivo';
    case 'end_term': return 'Término Letivo';
    case 'class_day': return 'Dia de Aula';
    case 'excused_class': return 'Abonada';
    case 'cancelled_class': return 'Cancelada';
    default: return 'Evento';
  }
};

export const getTypeColor = (type: CalendarEvent['type'], startDate?: string) => {
  switch (type) {
    case 'holiday':
    case 'holiday_nac': return 'bg-red-500';
    case 'holiday_est': return 'bg-slate-500';
    case 'holiday_mun': return 'bg-amber-500';
    case 'exam': return 'bg-orange-500';
    case 'start_term': return 'bg-slate-900';
    case 'end_term': return 'bg-slate-800';
    case 'class_day': {
      if (startDate) {
        const date = parseSafeDateOrNull(startDate);
        const weekday = date ? date.getDay() : -1;
        if (weekday === 3) return 'bg-sky-600';
        if (weekday === 4) return 'bg-amber-500';
      }
      return 'bg-teal-600';
    }
    case 'excused_class': return 'bg-slate-400';
    case 'cancelled_class': return 'bg-rose-500';
    default: return 'bg-slate-400';
  }
};
