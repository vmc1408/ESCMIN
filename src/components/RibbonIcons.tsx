import React from 'react';
import { ShortcutItem } from '../lib/favoriteShortcuts';

interface RibbonIconProps {
  path: string;
  size: number;
  fallbackIcon?: ShortcutItem['icon'];
  fallbackColor?: string;
}

const KNOWN_ICON_KEYS = new Set<string>([
  '/',
  '/dashboard',
  // Financeiro
  '/treasury',
  '/accounts-payable',
  '/receipts',
  '/contributions',
  '/pix-conference',
  '/impressos?type=quitacao',
  '/chart-of-accounts',
  '/chart-of-accounts?tab=contas',
  '/chart-of-accounts?tab=padroes',
  '/boletim-financeiro',
  '/prestacao-contas',
  '/financial-report',
  '/financial',
  '/settings?tab=financial',
  // Secretaria / Cadastros
  '/students',
  '/student-ficha',
  '/classes',
  '/courses',
  '/subjects',
  '/teachers',
  '/cadastros-relatorios',
  '/archive',
  '/import',
  // Impressos
  '/impressos',
  '/impressos?type=carta',
  '/impressos?type=ficha',
  '/impressos?type=declaracao',
  '/impressos?type=carteirinhas',
  '/impressos?type=etiquetas',
  // Acadêmico
  '/attendance',
  '/monthly-attendance',
  '/assessments',
  '/grades',
  '/bulletin',
  '/documents',
  '/calendar',
  '/calendar?view=month',
  '/calendar?view=annual',
  '/calendar?view=management',
  '/calendar?view=parameters',
  '/calendar?view=habilitation',
  // Diocese & Sistema
  '/parishes',
  '/parishes?view=management',
  '/parishes?view=reports',
  '/users',
  '/settings',
  '/settings?tab=database',
  '/backup',
  // Grupos da barra lateral
  'group:cadastros',
  'group:avaliacoes',
  'group:frequencia',
  'group:cronograma',
  'group:financeiro',
  'group:impressos',
  'group:diocese',
  'group:configuracoes',
]);

export function hasRibbonIcon(path: string): boolean {
  if (KNOWN_ICON_KEYS.has(path)) return true;
  const base = path.split('?')[0];
  return KNOWN_ICON_KEYS.has(base);
}

/**
 * Compact flat-duotone vector icons shared across the ERP Ribbon, Sidebar, and PageHeaders.
 * Designed for crisp rendering on both light (white / slate-50) and dark (teal-950) surfaces.
 */
export function RibbonIcon({ path, size, fallbackIcon: FallbackIcon, fallbackColor = '' }: RibbonIconProps) {
  const s = size;
  const renderSvg = (key: string): React.ReactNode | null => {
    switch (key) {
      // Dashboard / Visão Geral
      case '/':
      case '/dashboard':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="3" width="8" height="8" rx="2" fill="#0D9488" />
            <rect x="13" y="3" width="8" height="5" rx="1.6" fill="#38BDF8" />
            <rect x="13" y="10" width="8" height="11" rx="2" fill="#2563EB" />
            <rect x="3" y="13" width="8" height="8" rx="2" fill="#5EEAD4" />
          </svg>
        );

      // Financeiro — Caixa e Bancos
      case '/treasury':
      case 'group:financeiro':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="2.5" y="6" width="19" height="14" rx="2.5" fill="#10B981" />
            <path d="M2.5 8.5A2.5 2.5 0 0 1 5 6h14a2.5 2.5 0 0 1 2.5 2.5V10H2.5V8.5Z" fill="#047857" />
            <rect x="5" y="4" width="12" height="3" rx="1" fill="#6EE7B7" />
            <path d="M15.5 12h6v4h-6a2 2 0 1 1 0-4Z" fill="#D1FAE5" />
            <circle cx="16.5" cy="14" r="1" fill="#047857" />
          </svg>
        );

      // Contas a Pagar
      case '/accounts-payable':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="4.5" width="16" height="16" rx="2.2" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.2" />
            <path d="M3 6.7A2.2 2.2 0 0 1 5.2 4.5h11.6A2.2 2.2 0 0 1 19 6.7V9H3V6.7Z" fill="#F59E0B" />
            <rect x="6.5" y="2.5" width="2" height="3.5" rx="1" fill="#B45309" />
            <rect x="13.5" y="2.5" width="2" height="3.5" rx="1" fill="#B45309" />
            <rect x="6" y="11.5" width="5" height="2" rx="0.6" fill="#F59E0B" />
            <rect x="6" y="15" width="3.5" height="2" rx="0.6" fill="#FBBF24" />
            <circle cx="17.5" cy="17.5" r="4.5" fill="#EA580C" />
            <path d="M17.5 15v2.7l1.8 1.1" stroke="#FFF" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Recibo Avulso
      case '/receipts':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M5 3.5h14v17l-2.3-1.4-2.3 1.4-2.4-1.4-2.4 1.4-2.3-1.4L5 20.5v-17Z" fill="#F1F5F9" stroke="#64748B" strokeWidth="1" />
            <rect x="8" y="6.5" width="8" height="1.6" rx="0.8" fill="#475569" />
            <rect x="8" y="10" width="5" height="1.4" rx="0.7" fill="#94A3B8" />
            <rect x="8" y="13" width="8" height="1.4" rx="0.7" fill="#94A3B8" />
            <circle cx="15.5" cy="15.5" r="3" fill="#10B981" />
            <path d="M15.5 14v3M14.4 15.1c0-.5.5-.8 1.1-.8s1.1.3 1.1.7-.4.6-1.1.7-1.1.3-1.1.8.5.7 1.1.7 1.1-.3 1.1-.7" stroke="#FFF" strokeWidth="0.9" strokeLinecap="round" />
          </svg>
        );

      // Contribuições / Mensalidades
      case '/contributions':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <circle cx="12" cy="12" r="9.5" fill="#7C3AED" />
            <circle cx="12" cy="12" r="7.2" fill="#8B5CF6" stroke="#DDD6FE" strokeWidth="1" />
            <path d="M12 7.5v9M9.7 10c0-1 .9-1.7 2.3-1.7 1.3 0 2.2.6 2.2 1.5s-.7 1.3-2.2 1.6c-1.5.3-2.3.8-2.3 1.8s1 1.7 2.4 1.7 2.2-.7 2.2-1.6" stroke="#FFF" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        );

      // Mensalidades & Regras (Configuração Financeira)
      case '/settings?tab=financial':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <circle cx="12" cy="12" r="9.5" fill="#059669" />
            <circle cx="12" cy="12" r="7" fill="#10B981" stroke="#D1FAE5" strokeWidth="1" />
            <path d="M12 7.5v9M9.8 10c0-1 .9-1.6 2.2-1.6s2.1.6 2.1 1.4-.6 1.3-2.1 1.6-2.2.8-2.2 1.7.9 1.6 2.3 1.6 2.1-.6 2.1-1.5" stroke="#FFF" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        );

      // Conferência Pix
      case '/pix-conference':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M12 2.5 21.5 12 12 21.5 2.5 12 12 2.5Z" fill="#06B6D4" />
            <path d="M12 5.2 18.8 12 12 18.8 5.2 12 12 5.2Z" fill="#ECFEFF" />
            <path d="M9.2 10.2 12 13l2.8-2.8M9.2 13.8 12 11l2.8 2.8" stroke="#0891B2" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Declaração Financeira
      case '/impressos?type=quitacao':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="2.5" width="14" height="19" rx="2" fill="#ECFDF5" stroke="#10B981" strokeWidth="1.1" />
            <rect x="7" y="6" width="8" height="1.5" rx="0.7" fill="#059669" />
            <rect x="7" y="9.5" width="6" height="1.3" rx="0.6" fill="#6EE7B7" />
            <rect x="7" y="12.5" width="8" height="1.3" rx="0.6" fill="#6EE7B7" />
            <circle cx="17.5" cy="17.5" r="4.5" fill="#059669" />
            <path d="m15.6 17.5 1.3 1.3 2.5-2.6" stroke="#FFF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Cadastro Financeiro (Plano de Contas)
      case '/chart-of-accounts':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="3.5" width="18" height="17" rx="2" fill="#2563EB" />
            <rect x="5" y="5.5" width="6.2" height="13" rx="1" fill="#EFF6FF" />
            <rect x="12.8" y="5.5" width="6.2" height="13" rx="1" fill="#DBEAFE" />
            <rect x="6.5" y="8" width="3.2" height="1.3" rx="0.6" fill="#3B82F6" />
            <rect x="6.5" y="11" width="3.2" height="1.3" rx="0.6" fill="#60A5FA" />
            <rect x="14.2" y="8" width="3.2" height="1.3" rx="0.6" fill="#2563EB" />
            <rect x="14.2" y="11" width="3.2" height="1.3" rx="0.6" fill="#3B82F6" />
          </svg>
        );

      // Cadastro Caixa / Banco
      case '/chart-of-accounts?tab=contas':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M12 3 3 8h18L12 3Z" fill="#0D9488" />
            <rect x="4" y="8" width="16" height="2" fill="#0F766E" />
            <rect x="5.5" y="10" width="2.4" height="7" fill="#CCFBF1" stroke="#0F766E" strokeWidth="0.6" />
            <rect x="10.8" y="10" width="2.4" height="7" fill="#CCFBF1" stroke="#0F766E" strokeWidth="0.6" />
            <rect x="16.1" y="10" width="2.4" height="7" fill="#CCFBF1" stroke="#0F766E" strokeWidth="0.6" />
            <rect x="3" y="17" width="18" height="3" rx="0.8" fill="#14B8A6" />
          </svg>
        );

      // Históricos Padrão
      case '/chart-of-accounts?tab=padroes':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="3" width="16" height="18" rx="2" fill="#64748B" />
            <rect x="6" y="5" width="12" height="14" rx="1" fill="#F8FAFC" />
            <rect x="8" y="8" width="8" height="1.6" rx="0.8" fill="#475569" />
            <rect x="8" y="11.2" width="6.5" height="1.3" rx="0.6" fill="#94A3B8" />
            <rect x="8" y="14.2" width="8" height="1.3" rx="0.6" fill="#94A3B8" />
          </svg>
        );

      // Boletim Financeiro
      case '/boletim-financeiro':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3.5" y="2.5" width="17" height="19" rx="2" fill="#A7F3D0" stroke="#059669" strokeWidth="1" />
            <rect x="6.5" y="5.5" width="11" height="2" rx="0.8" fill="#047857" />
            <rect x="7" y="13.5" width="2.4" height="5" rx="0.5" fill="#059669" />
            <rect x="10.8" y="10.5" width="2.4" height="8" rx="0.5" fill="#047857" />
            <rect x="14.6" y="12" width="2.4" height="6.5" rx="0.5" fill="#10B981" />
          </svg>
        );

      // Prestação de Contas
      case '/prestacao-contas':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="3.5" width="15" height="18" rx="2" fill="#C7D2FE" stroke="#4338CA" strokeWidth="1" />
            <rect x="8" y="2" width="7" height="3.2" rx="1" fill="#4F46E5" />
            <rect x="7" y="8.5" width="9" height="1.5" rx="0.7" fill="#4338CA" />
            <rect x="7" y="12" width="6" height="1.4" rx="0.7" fill="#6366F1" />
            <circle cx="16.5" cy="17" r="3.8" fill="#10B981" />
            <path d="m14.9 17 1.1 1.1 2.2-2.2" stroke="#FFF" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Relatório Financeiro
      case '/financial-report':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3.5" y="2.5" width="17" height="19" rx="2" fill="#F1F5F9" stroke="#64748B" strokeWidth="1" />
            <rect x="6.5" y="5.5" width="5" height="4" rx="0.8" fill="#F59E0B" />
            <rect x="13" y="5.5" width="4.5" height="1.5" rx="0.6" fill="#64748B" />
            <rect x="13" y="8" width="4.5" height="1.5" rx="0.6" fill="#94A3B8" />
            <rect x="6.5" y="12" width="11" height="1.4" rx="0.6" fill="#94A3B8" />
            <rect x="6.5" y="15" width="11" height="1.4" rx="0.6" fill="#64748B" />
            <rect x="6.5" y="18" width="7" height="1.4" rx="0.6" fill="#059669" />
          </svg>
        );

      // Dashboard Financeiro
      case '/financial':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="2.5" y="4" width="19" height="16" rx="2.2" fill="#0F766E" />
            <rect x="4.5" y="6" width="15" height="12" rx="1" fill="#F0FDFA" />
            <rect x="6.5" y="12" width="2.4" height="4" rx="0.5" fill="#14B8A6" />
            <rect x="10.8" y="9.5" width="2.4" height="6.5" rx="0.5" fill="#0D9488" />
            <rect x="15.1" y="7.5" width="2.4" height="8.5" rx="0.5" fill="#0F766E" />
          </svg>
        );

      // Secretaria — Alunos
      case '/students':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <circle cx="9.5" cy="8" r="3.8" fill="#60A5FA" />
            <path d="M3 19.5c0-3.3 2.9-5.8 6.5-5.8s6.5 2.5 6.5 5.8v.5H3v-.5Z" fill="#2563EB" />
            <circle cx="18" cy="10" r="3.8" fill="#10B981" />
            <path d="M18 8.3v3.4M16.3 10h3.4" stroke="#FFF" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        );

      // Controle e Histórico (Ficha)
      case '/student-ficha':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3.5" y="3" width="17" height="18" rx="2" fill="#FFE4E6" stroke="#E11D48" strokeWidth="1" />
            <rect x="6" y="5.5" width="12" height="2.4" rx="0.8" fill="#E11D48" />
            <circle cx="9.5" cy="12.5" r="2.2" fill="#F43F5E" />
            <rect x="13" y="11" width="4.5" height="1.4" rx="0.6" fill="#BE123C" />
            <rect x="13" y="13.5" width="3.5" height="1.2" rx="0.6" fill="#FB7185" />
            <rect x="6.5" y="17" width="11" height="1.4" rx="0.6" fill="#FDA4AF" />
          </svg>
        );

      // Turmas / Classes
      case '/classes':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M12 3 2.5 9h19L12 3Z" fill="#059669" />
            <rect x="4" y="9" width="16" height="11" fill="#D1FAE5" stroke="#047857" strokeWidth="1" />
            <rect x="10" y="13.5" width="4" height="6.5" rx="0.6" fill="#047857" />
            <rect x="6.2" y="11.5" width="2.4" height="2.4" rx="0.4" fill="#10B981" />
            <rect x="15.4" y="11.5" width="2.4" height="2.4" rx="0.4" fill="#10B981" />
          </svg>
        );

      // Cursos & Grupo Cadastros
      case '/courses':
      case 'group:cadastros':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M12 4 2 9l10 5 10-5-10-5Z" fill="#7C3AED" />
            <path d="M6 11.2v4.3c0 1.4 2.7 3 6 3s6-1.6 6-3v-4.3l-6 3-6-3Z" fill="#A78BFA" />
            <path d="M21 9.5v5" stroke="#C4B5FD" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        );

      // Disciplinas
      case '/subjects':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M3 5.5A1.5 1.5 0 0 1 4.5 4H12v16H4.5A1.5 1.5 0 0 1 3 18.5v-13Z" fill="#14B8A6" />
            <path d="M21 5.5A1.5 1.5 0 0 0 19.5 4H12v16h7.5a1.5 1.5 0 0 0 1.5-1.5v-13Z" fill="#CCFBF1" stroke="#0F766E" strokeWidth="1" />
            <rect x="14" y="8" width="4.5" height="1.3" rx="0.6" fill="#0F766E" />
            <rect x="14" y="11" width="4.5" height="1.3" rx="0.6" fill="#14B8A6" />
          </svg>
        );

      // Professores
      case '/teachers':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="3.5" width="18" height="17" rx="2.5" fill="#E0E7FF" stroke="#4F46E5" strokeWidth="1" />
            <circle cx="12" cy="9.5" r="3" fill="#4F46E5" />
            <path d="M6.5 18c.4-2.8 2.7-4.5 5.5-4.5s5.1 1.7 5.5 4.5H6.5Z" fill="#6366F1" />
          </svg>
        );

      // Relatórios Cadastrais
      case '/cadastros-relatorios':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="3.5" width="16" height="18" rx="2" fill="#CFFAFE" stroke="#0891B2" strokeWidth="1" />
            <rect x="8.5" y="2" width="7" height="3" rx="1" fill="#0E7490" />
            <rect x="7" y="8.5" width="10" height="1.5" rx="0.7" fill="#0891B2" />
            <rect x="7" y="12" width="10" height="1.4" rx="0.7" fill="#22D3EE" />
            <rect x="7" y="15.5" width="7" height="1.4" rx="0.7" fill="#0891B2" />
          </svg>
        );

      // Arquivo Morto
      case '/archive':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="4.5" width="18" height="4.2" rx="1.2" fill="#94A3B8" />
            <rect x="4.5" y="8.7" width="15" height="11" rx="1.5" fill="#E2E8F0" stroke="#64748B" strokeWidth="1" />
            <rect x="9.5" y="12.2" width="5" height="2" rx="0.8" fill="#475569" />
          </svg>
        );

      // Importação
      case '/import':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="4" width="18" height="16" rx="2.2" fill="#EDE9FE" stroke="#7C3AED" strokeWidth="1" />
            <path d="M12 16V8.5m0 0-3 3m3-3 3 3" stroke="#6D28D9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="7" y="16.8" width="10" height="1.6" rx="0.8" fill="#8B5CF6" />
          </svg>
        );

      // Gerar Impressos & Grupo Impressos
      case '/impressos':
      case 'group:impressos':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="6" y="3" width="12" height="6" rx="1" fill="#E0F2FE" stroke="#0284C7" strokeWidth="1" />
            <rect x="3" y="8.5" width="18" height="9" rx="2" fill="#0284C7" />
            <rect x="6" y="13.5" width="12" height="7.5" rx="1" fill="#F8FAFC" stroke="#0369A1" strokeWidth="1" />
            <rect x="8" y="16" width="8" height="1.2" rx="0.6" fill="#38BDF8" />
            <circle cx="17.5" cy="11.2" r="1" fill="#BAE6FD" />
          </svg>
        );

      // Carta de Apresentação
      case '/impressos?type=carta':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="2.5" y="5" width="19" height="14" rx="2" fill="#E0F2FE" stroke="#0284C7" strokeWidth="1.1" />
            <path d="m3.2 6 8.8 6.5L20.8 6" stroke="#0369A1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="18.2" cy="16.5" r="3.4" fill="#10B981" />
            <path d="m16.7 16.5 1 1 2-2" stroke="#FFF" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Ficha de Inscrição
      case '/impressos?type=ficha':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="2.5" width="16" height="19" rx="2" fill="#FFF1F2" stroke="#E11D48" strokeWidth="1" />
            <circle cx="12" cy="8.8" r="2.6" fill="#F43F5E" />
            <path d="M7.5 14.5c.5-2 2.2-3 4.5-3s4 1 4.5 3H7.5Z" fill="#FB7185" />
            <rect x="7" y="17" width="10" height="1.5" rx="0.7" fill="#E11D48" />
          </svg>
        );

      // Declaração de Matrícula
      case '/impressos?type=declaracao':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="2.5" width="14.5" height="19" rx="2" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1" />
            <rect x="7" y="6.2" width="8.5" height="1.6" rx="0.8" fill="#1D4ED8" />
            <rect x="7" y="9.8" width="8.5" height="1.3" rx="0.6" fill="#60A5FA" />
            <rect x="7" y="13" width="6" height="1.3" rx="0.6" fill="#93C5FD" />
            <circle cx="17.5" cy="17.2" r="4" fill="#2563EB" />
            <path d="m15.8 17.2 1.2 1.2 2.3-2.3" stroke="#FFF" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Etiqueta Carteirinha
      case '/impressos?type=carteirinhas':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="2.5" y="5" width="19" height="14" rx="2.2" fill="#CCFBF1" stroke="#0D9488" strokeWidth="1" />
            <rect x="2.5" y="5" width="19" height="3.5" rx="1.2" fill="#0F766E" />
            <circle cx="8" cy="13" r="2.2" fill="#14B8A6" />
            <rect x="12" y="11.5" width="6.5" height="1.5" rx="0.7" fill="#0F766E" />
            <rect x="12" y="14.2" width="4.5" height="1.3" rx="0.6" fill="#2DD4BF" />
          </svg>
        );

      // Etiquetas de Endereço
      case '/impressos?type=etiquetas':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h6.3l7.7 7.7a1.5 1.5 0 0 1 0 2.1l-5.7 5.7a1.5 1.5 0 0 1-2.1 0L4 11.8V5.5Z" fill="#FDE68A" stroke="#D97706" strokeWidth="1.1" />
            <circle cx="8.5" cy="8.5" r="1.6" fill="#B45309" />
          </svg>
        );

      // Acadêmico — Lançar Chamada
      case '/attendance':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="4" width="16" height="17.5" rx="2" fill="#D1FAE5" stroke="#059669" strokeWidth="1" />
            <rect x="8" y="2" width="8" height="3.5" rx="1" fill="#047857" />
            <path d="m8.2 13 2.5 2.5 5-5.2" stroke="#059669" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Lista de Chamada Mensal & Grupo Frequência
      case '/monthly-attendance':
      case 'group:frequencia':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="4.5" width="18" height="16.5" rx="2" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1" />
            <rect x="3" y="4.5" width="18" height="4.5" rx="2" fill="#2563EB" />
            <rect x="6.5" y="11.5" width="2.6" height="2.2" rx="0.5" fill="#1D4ED8" />
            <rect x="10.7" y="11.5" width="2.6" height="2.2" rx="0.5" fill="#60A5FA" />
            <rect x="14.9" y="11.5" width="2.6" height="2.2" rx="0.5" fill="#1D4ED8" />
            <rect x="6.5" y="15.5" width="2.6" height="2.2" rx="0.5" fill="#60A5FA" />
            <rect x="10.7" y="15.5" width="2.6" height="2.2" rx="0.5" fill="#10B981" />
          </svg>
        );

      // Cadastrar Avaliações
      case '/assessments':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3.5" y="3" width="15" height="18" rx="2" fill="#FEF3C7" stroke="#D97706" strokeWidth="1" />
            <rect x="6.5" y="7" width="8.5" height="1.5" rx="0.7" fill="#B45309" />
            <rect x="6.5" y="10.5" width="7" height="1.4" rx="0.6" fill="#F59E0B" />
            <rect x="6.5" y="14" width="5" height="1.4" rx="0.6" fill="#FBBF24" />
            <path d="m14.2 17.5 4.8-4.8 2 2-4.8 4.8-2.6.6.6-2.6Z" fill="#D97706" />
          </svg>
        );

      // Apontamento de Notas & Grupo Avaliações
      case '/grades':
      case 'group:avaliacoes':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3.5" y="2.5" width="17" height="19" rx="2" fill="#E0E7FF" stroke="#4F46E5" strokeWidth="1" />
            <rect x="6" y="6" width="5.5" height="3" rx="0.5" fill="#4F46E5" />
            <rect x="12.5" y="6" width="5.5" height="3" rx="0.5" fill="#818CF8" />
            <rect x="6" y="10.5" width="5.5" height="3" rx="0.5" fill="#A5B4FC" />
            <rect x="12.5" y="10.5" width="5.5" height="3" rx="0.5" fill="#6366F1" />
            <rect x="6" y="15" width="12" height="3" rx="0.5" fill="#10B981" />
          </svg>
        );

      // Boletim de Notas
      case '/bulletin':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3.5" y="3" width="17" height="18" rx="2" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1" />
            <rect x="6.5" y="6" width="11" height="2" rx="0.6" fill="#1D4ED8" />
            <rect x="6.5" y="10" width="6" height="1.5" rx="0.6" fill="#60A5FA" />
            <rect x="6.5" y="13" width="8" height="1.5" rx="0.6" fill="#93C5FD" />
            <circle cx="15.5" cy="16.5" r="3" fill="#10B981" />
            <path d="m14.2 16.5.9.9 1.9-1.9" stroke="#FFF" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Certificados & Diplomas
      case '/documents':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="4" width="18" height="13.5" rx="1.8" fill="#F3E8FF" stroke="#7C3AED" strokeWidth="1" />
            <rect x="6" y="7" width="8" height="1.5" rx="0.6" fill="#6D28D9" />
            <rect x="6" y="10" width="6" height="1.3" rx="0.6" fill="#A78BFA" />
            <circle cx="16.5" cy="14" r="3" fill="#F59E0B" />
            <path d="M15 16.5v4.5l1.5-1 1.5 1v-4.5" fill="#D97706" />
          </svg>
        );

      // Calendário Letivo / Anual & Grupo Cronograma
      case '/calendar':
      case '/calendar?view=month':
      case '/calendar?view=annual':
      case 'group:cronograma':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="4.5" width="18" height="16.5" rx="2" fill="#FEF3C7" stroke="#D97706" strokeWidth="1" />
            <path d="M3 6.5A2 2 0 0 1 5 4.5h14a2 2 0 0 1 2 2V9H3V6.5Z" fill="#D97706" />
            <rect x="7" y="2.5" width="2" height="3.8" rx="1" fill="#92400E" />
            <rect x="15" y="2.5" width="2" height="3.8" rx="1" fill="#92400E" />
            <rect x="6.5" y="12" width="3" height="2.6" rx="0.5" fill="#F59E0B" />
            <rect x="10.5" y="12" width="3" height="2.6" rx="0.5" fill="#FBBF24" />
            <rect x="14.5" y="12" width="3" height="2.6" rx="0.5" fill="#F59E0B" />
            <rect x="6.5" y="16" width="3" height="2.6" rx="0.5" fill="#FBBF24" />
            <rect x="10.5" y="16" width="3" height="2.6" rx="0.5" fill="#B45309" />
          </svg>
        );

      // Grade Acadêmica
      case '/calendar?view=management':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="4.5" width="18" height="15.5" rx="2" fill="#E0F2FE" stroke="#0284C7" strokeWidth="1" />
            <rect x="3" y="4.5" width="18" height="3.8" rx="1.2" fill="#0284C7" />
            <rect x="5.8" y="10.5" width="5.2" height="3" rx="0.6" fill="#0EA5E9" />
            <rect x="12.5" y="10.5" width="5.7" height="3" rx="0.6" fill="#38BDF8" />
            <rect x="5.8" y="14.8" width="8.5" height="3" rx="0.6" fill="#0369A1" />
          </svg>
        );

      // Parâmetros Letivos
      case '/calendar?view=parameters':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="3" y="3.5" width="18" height="17" rx="2.2" fill="#E2E8F0" stroke="#64748B" strokeWidth="1" />
            <rect x="6" y="8" width="12" height="1.8" rx="0.9" fill="#94A3B8" />
            <circle cx="9.5" cy="8.9" r="2.2" fill="#0284C7" />
            <rect x="6" y="14.2" width="12" height="1.8" rx="0.9" fill="#94A3B8" />
            <circle cx="14.5" cy="15.1" r="2.2" fill="#0D9488" />
          </svg>
        );

      // Habilitações
      case '/calendar?view=habilitation':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M12 2.5 14.3 9l6.7 2.3-6.7 2.3L12 20.5l-2.3-6.9L3 11.3 9.7 9 12 2.5Z" fill="#F59E0B" />
            <circle cx="18.2" cy="5.8" r="1.8" fill="#FDE047" />
            <circle cx="6.2" cy="17.8" r="1.3" fill="#FBBF24" />
          </svg>
        );

      // Gestão da Diocese & Grupo Diocese
      case '/parishes':
      case '/parishes?view=management':
      case 'group:diocese':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M12 2.5v3M10.5 4h3" stroke="#FBBF24" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M12 6 5 11v9.5h14V11l-7-5Z" fill="#FEF3C7" stroke="#B45309" strokeWidth="1" />
            <path d="M12 6 5 11h14l-7-5Z" fill="#D97706" />
            <path d="M10 20.5v-4.5a2 2 0 1 1 4 0v4.5h-4Z" fill="#92400E" />
          </svg>
        );

      // Relatórios da Diocese
      case '/parishes?view=reports':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <rect x="4" y="3" width="16" height="18" rx="2" fill="#FEF3C7" stroke="#B45309" strokeWidth="1" />
            <path d="M12 6v3M10.5 7.5h3" stroke="#B45309" strokeWidth="1.3" strokeLinecap="round" />
            <rect x="7" y="11.5" width="10" height="1.5" rx="0.7" fill="#D97706" />
            <rect x="7" y="14.5" width="10" height="1.4" rx="0.7" fill="#F59E0B" />
            <rect x="7" y="17.5" width="7" height="1.4" rx="0.7" fill="#D97706" />
          </svg>
        );

      // Usuários
      case '/users':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <circle cx="9.2" cy="8.5" r="3.4" fill="#60A5FA" />
            <path d="M3 19.2c0-3 2.7-5.2 6.2-5.2s6.2 2.2 6.2 5.2H3Z" fill="#2563EB" />
            <circle cx="16.8" cy="9.5" r="2.6" fill="#94A3B8" />
            <path d="M14.5 19.2c.2-2.2 1.8-3.8 4-3.8 1.5 0 2.7.7 3 1.9v1.9h-7Z" fill="#64748B" />
          </svg>
        );

      // Configurações & Grupo Configurações
      case '/settings':
      case 'group:configuracoes':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <path d="M12 2.5 14 4.2l2.6-.3 1 2.4 2.4 1-.3 2.6 1.7 2-1.7 2 .3 2.6-2.4 1-1 2.4-2.6-.3-2 1.7-2-1.7-2.6.3-1-2.4-2.4-1 .3-2.6L2.6 12l1.7-2-.3-2.6 2.4-1 1-2.4 2.6.3L12 2.5Z" fill="#94A3B8" stroke="#475569" strokeWidth="0.6" />
            <circle cx="12" cy="12" r="4" fill="#F8FAFC" />
            <circle cx="12" cy="12" r="2" fill="#475569" />
          </svg>
        );

      // Backup do Sistema
      case '/backup':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <ellipse cx="12" cy="6" rx="7.5" ry="3" fill="#3B82F6" />
            <path d="M4.5 6v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6" fill="#60A5FA" />
            <path d="M4.5 12v5.5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V12" fill="#2563EB" />
            <ellipse cx="12" cy="6" rx="7.5" ry="3" fill="#93C5FD" />
            <circle cx="17.5" cy="17.5" r="4.2" fill="#10B981" />
            <path d="m15.7 17.5 1.2 1.2 2.4-2.4" stroke="#FFF" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );

      // Base de Dados & SQL
      case '/settings?tab=database':
        return (
          <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className="shrink-0">
            <ellipse cx="12" cy="6" rx="7.5" ry="2.8" fill="#818CF8" />
            <path d="M4.5 6v5.5c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6" fill="#6366F1" />
            <path d="M4.5 11.5v5.5c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-5.5" fill="#4338CA" />
            <ellipse cx="12" cy="6" rx="7.5" ry="2.8" fill="#C7D2FE" />
          </svg>
        );

      default:
        return null;
    }
  };

  const exact = renderSvg(path);
  if (exact) return <>{exact}</>;

  const base = path.split('?')[0];
  const byBase = renderSvg(base);
  if (byBase) return <>{byBase}</>;

  if (!FallbackIcon) return null;
  return <FallbackIcon size={Math.round(s * 0.72)} strokeWidth={1.85} className={`shrink-0 ${fallbackColor}`} />;
}
