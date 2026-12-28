// Sistema de Identidade Visual e Cores Exclusivas por Unidade / Polo
export type UnitColorKey = 'blue' | 'emerald' | 'amber' | 'purple' | 'teal' | 'rose' | 'indigo' | 'cyan' | 'slate';

export interface UnitColorTheme {
  key: UnitColorKey;
  label: string;
  primary: string;         // Hexadecimal principal
  ringColor: string;
  // Classes para quadros e frames
  frameBg: string;         // Fundo suave do frame/seção
  frameBorder: string;     // Borda do frame
  frameBorderTop: string;  // Borda de topo do frame
  cardBg: string;          // Fundo suave dos quadros de síntese
  cardBorder: string;      // Borda dos quadros
  cardHoverBorder: string; // Borda de hover dos quadros
  // Badges e textos
  accentBar: string;       // Marcador vertical de seção
  textAccent: string;      // Texto de destaque
  textDark: string;        // Texto escuro
  badgeBg: string;         // Fundo de pill/badge
  badgeText: string;       // Texto de badge
  badgeBorder: string;     // Borda de badge
  // Caixas de ícones
  iconBox: string;         // Container do ícone
  iconText: string;        // Cor do ícone
  // Botões e controles
  buttonPrimary: string;   // Botão sólido
  buttonSecondary: string; // Botão suave / secundário
  buttonHover: string;
  // Barras de progresso e indicadores
  progressBar: string;     // Barra de ocupação
  dotIndicator: string;    // Indicador circular da unidade logada
  dotPing: string;         // Efeito pulsante suave
  // Identidade discreta na Sidebar, Navbar e Cabeçalho
  sidebarEdge: string;         // Faixa vertical esquerda da sidebar
  sidebarActiveBg: string;     // Fundo e anel do item ativo no menu
  sidebarActiveSoftBg: string; // Grupo ativo recolhido
  sidebarActiveOpenBg: string; // Grupo ativo expandido
  sidebarHoverBg: string;      // Hover discreto no menu
  sidebarSubBorder: string;    // Linha guia dos submenus
  sidebarCardBg: string;       // Card do seletor de unidade (fechado/fixo)
  sidebarCardOpenBg: string;   // Card do seletor de unidade (aberto)
  sidebarBadge: string;        // Etiqueta escrita Matriz / Filial na sidebar
  sidebarAccentText: string;   // Texto de destaque suave sobre fundo escuro
  sidebarIconBox: string;      // Caixa de ícone na sidebar (fixo/docente)
  headerTopBorder: string;     // Faixa superior fina da Navbar
  pageHeaderBorder: string;    // Borda inferior do PageHeader
}

export const UNIT_COLOR_THEMES: Record<UnitColorKey, UnitColorTheme> = {
  // Azul Suave
  blue: {
    key: 'blue',
    label: 'Azul Suave',
    primary: '#3b82f6',
    ringColor: 'ring-blue-400',
    frameBg: 'bg-gradient-to-b from-blue-50/35 via-slate-50/20 to-white',
    frameBorder: 'border-blue-200/70',
    frameBorderTop: 'border-t-[3px] border-t-blue-500/80',
    cardBg: 'bg-gradient-to-br from-blue-50/30 via-white to-white',
    cardBorder: 'border-blue-200/80',
    cardHoverBorder: 'hover:border-blue-400',
    accentBar: 'bg-blue-500',
    textAccent: 'text-blue-700',
    textDark: 'text-blue-950',
    badgeBg: 'bg-blue-50',
    badgeText: 'text-blue-700',
    badgeBorder: 'border-blue-200',
    iconBox: 'bg-blue-50 border border-blue-200/80 text-blue-600',
    iconText: 'text-blue-600',
    buttonPrimary: 'bg-blue-600 hover:bg-blue-700 text-white',
    buttonSecondary: 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200',
    buttonHover: 'hover:bg-blue-50 hover:text-blue-700',
    progressBar: 'bg-blue-500',
    dotIndicator: 'bg-blue-400',
    dotPing: 'bg-blue-300',
    sidebarEdge: 'border-l-[3px] border-l-blue-400/75',
    sidebarActiveBg: 'bg-blue-600/85 text-white shadow-sm ring-1 ring-blue-300/40 font-semibold',
    sidebarActiveSoftBg: 'bg-blue-800/35 text-white',
    sidebarActiveOpenBg: 'bg-blue-900/30 text-white',
    sidebarHoverBg: 'hover:bg-white/[0.07]',
    sidebarSubBorder: 'border-blue-400/25',
    sidebarCardBg: 'bg-white/[0.05] hover:bg-white/[0.09] border-blue-300/30 hover:border-blue-300/55 text-slate-100',
    sidebarCardOpenBg: 'bg-white/[0.1] border-blue-300/65 text-white',
    sidebarBadge: 'bg-blue-400/15 border-blue-300/35 text-blue-200',
    sidebarAccentText: 'text-blue-200/90',
    sidebarIconBox: 'bg-blue-400/15 border border-blue-300/30 text-blue-200',
    headerTopBorder: 'border-t-[3px] border-t-blue-500/80',
    pageHeaderBorder: 'border-b-2 border-b-blue-400/50',
  },

  // Esmeralda / Verde Floresta - Excelente para Polo Grs Pimentas
  emerald: {
    key: 'emerald',
    label: 'Verde Esmeralda',
    primary: '#059669',
    ringColor: 'ring-emerald-400',
    frameBg: 'bg-gradient-to-b from-emerald-50/40 via-slate-50/20 to-white',
    frameBorder: 'border-emerald-200/80',
    frameBorderTop: 'border-t-4 border-t-emerald-600',
    cardBg: 'bg-gradient-to-br from-emerald-50/30 via-white to-white',
    cardBorder: 'border-emerald-200/80',
    cardHoverBorder: 'hover:border-emerald-400',
    accentBar: 'bg-emerald-600',
    textAccent: 'text-emerald-700',
    textDark: 'text-emerald-950',
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-800',
    badgeBorder: 'border-emerald-200',
    iconBox: 'bg-emerald-50 border border-emerald-200/90 text-emerald-700',
    iconText: 'text-emerald-700',
    buttonPrimary: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    buttonSecondary: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200',
    buttonHover: 'hover:bg-emerald-50 hover:text-emerald-800',
    progressBar: 'bg-emerald-600',
    dotIndicator: 'bg-emerald-500',
    dotPing: 'bg-emerald-400',
    sidebarEdge: 'border-l-[3px] border-l-emerald-400/75',
    sidebarActiveBg: 'bg-emerald-700/85 text-white shadow-sm ring-1 ring-emerald-400/40 font-semibold',
    sidebarActiveSoftBg: 'bg-emerald-800/35 text-white',
    sidebarActiveOpenBg: 'bg-emerald-900/30 text-white',
    sidebarHoverBg: 'hover:bg-white/[0.07]',
    sidebarSubBorder: 'border-emerald-400/25',
    sidebarCardBg: 'bg-white/[0.05] hover:bg-white/[0.09] border-emerald-400/30 hover:border-emerald-300/55 text-slate-100',
    sidebarCardOpenBg: 'bg-white/[0.1] border-emerald-300/70 text-white',
    sidebarBadge: 'bg-emerald-500/15 border-emerald-300/35 text-emerald-200',
    sidebarAccentText: 'text-emerald-200/90',
    sidebarIconBox: 'bg-emerald-500/15 border border-emerald-300/30 text-emerald-200',
    headerTopBorder: 'border-t-[3px] border-t-emerald-600/80',
    pageHeaderBorder: 'border-b-2 border-b-emerald-500/45',
  },

  // Âmbar / Dourado Solar
  amber: {
    key: 'amber',
    label: 'Âmbar Dourado',
    primary: '#d97706',
    ringColor: 'ring-amber-400',
    frameBg: 'bg-gradient-to-b from-amber-50/40 via-slate-50/20 to-white',
    frameBorder: 'border-amber-200/80',
    frameBorderTop: 'border-t-4 border-t-amber-500',
    cardBg: 'bg-gradient-to-br from-amber-50/30 via-white to-white',
    cardBorder: 'border-amber-200/80',
    cardHoverBorder: 'hover:border-amber-400',
    accentBar: 'bg-amber-500',
    textAccent: 'text-amber-700',
    textDark: 'text-amber-950',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-800',
    badgeBorder: 'border-amber-200',
    iconBox: 'bg-amber-50 border border-amber-200/90 text-amber-700',
    iconText: 'text-amber-700',
    buttonPrimary: 'bg-amber-600 hover:bg-amber-700 text-white',
    buttonSecondary: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200',
    buttonHover: 'hover:bg-amber-50 hover:text-amber-800',
    progressBar: 'bg-amber-500',
    dotIndicator: 'bg-amber-500',
    dotPing: 'bg-amber-400',
    sidebarEdge: 'border-l-[3px] border-l-amber-400',
    sidebarActiveBg: 'bg-amber-600 text-white shadow-sm ring-1 ring-amber-400/50 font-semibold',
    sidebarActiveSoftBg: 'bg-amber-900/45 text-white',
    sidebarActiveOpenBg: 'bg-amber-950/50 text-white',
    sidebarHoverBg: 'hover:bg-amber-500/15',
    sidebarSubBorder: 'border-amber-400/35',
    sidebarCardBg: 'bg-amber-950/45 hover:bg-amber-900/40 border-amber-500/40 hover:border-amber-400/75 text-slate-100',
    sidebarCardOpenBg: 'bg-amber-950/75 border-amber-400 text-white',
    sidebarBadge: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
    sidebarAccentText: 'text-amber-300',
    sidebarIconBox: 'bg-amber-500/20 border border-amber-400/40 text-amber-300',
    headerTopBorder: 'border-t-[3px] border-t-amber-500',
    pageHeaderBorder: 'border-b-2 border-b-amber-500/55',
  },

  // Púrpura / Violeta Real
  purple: {
    key: 'purple',
    label: 'Púrpura Imperial',
    primary: '#7c3aed',
    ringColor: 'ring-purple-400',
    frameBg: 'bg-gradient-to-b from-purple-50/40 via-slate-50/20 to-white',
    frameBorder: 'border-purple-200/80',
    frameBorderTop: 'border-t-4 border-t-purple-600',
    cardBg: 'bg-gradient-to-br from-purple-50/30 via-white to-white',
    cardBorder: 'border-purple-200/80',
    cardHoverBorder: 'hover:border-purple-400',
    accentBar: 'bg-purple-600',
    textAccent: 'text-purple-700',
    textDark: 'text-purple-950',
    badgeBg: 'bg-purple-50',
    badgeText: 'text-purple-800',
    badgeBorder: 'border-purple-200',
    iconBox: 'bg-purple-50 border border-purple-200/90 text-purple-700',
    iconText: 'text-purple-700',
    buttonPrimary: 'bg-purple-600 hover:bg-purple-700 text-white',
    buttonSecondary: 'bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200',
    buttonHover: 'hover:bg-purple-50 hover:text-purple-800',
    progressBar: 'bg-purple-600',
    dotIndicator: 'bg-purple-600',
    dotPing: 'bg-purple-400',
    sidebarEdge: 'border-l-[3px] border-l-purple-500',
    sidebarActiveBg: 'bg-purple-600 text-white shadow-sm ring-1 ring-purple-400/50 font-semibold',
    sidebarActiveSoftBg: 'bg-purple-900/50 text-white',
    sidebarActiveOpenBg: 'bg-purple-950/55 text-white',
    sidebarHoverBg: 'hover:bg-purple-500/15',
    sidebarSubBorder: 'border-purple-400/35',
    sidebarCardBg: 'bg-purple-950/50 hover:bg-purple-900/45 border-purple-500/40 hover:border-purple-400/75 text-slate-100',
    sidebarCardOpenBg: 'bg-purple-950/80 border-purple-400 text-white',
    sidebarBadge: 'bg-purple-500/20 border-purple-400/45 text-purple-200',
    sidebarAccentText: 'text-purple-300',
    sidebarIconBox: 'bg-purple-500/20 border border-purple-400/40 text-purple-300',
    headerTopBorder: 'border-t-[3px] border-t-purple-600',
    pageHeaderBorder: 'border-b-2 border-b-purple-500/55',
  },

  // Verde Petróleo Original da Marca - Padrão Sede / Matriz (com toque dourado sutil)
  teal: {
    key: 'teal',
    label: 'Verde Petróleo Original (Sede / Matriz)',
    primary: '#0d9488',
    ringColor: 'ring-teal-400',
    frameBg: 'bg-gradient-to-b from-teal-50/35 via-slate-50/20 to-white',
    frameBorder: 'border-teal-200/75',
    frameBorderTop: 'border-t-[3px] border-t-teal-600',
    cardBg: 'bg-gradient-to-br from-teal-50/30 via-white to-white',
    cardBorder: 'border-teal-200/80',
    cardHoverBorder: 'hover:border-teal-400',
    accentBar: 'bg-teal-600',
    textAccent: 'text-teal-700',
    textDark: 'text-teal-950',
    badgeBg: 'bg-teal-50',
    badgeText: 'text-teal-800',
    badgeBorder: 'border-teal-200',
    iconBox: 'bg-teal-50 border border-teal-200/90 text-teal-700',
    iconText: 'text-teal-700',
    buttonPrimary: 'bg-teal-600 hover:bg-teal-700 text-white',
    buttonSecondary: 'bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200',
    buttonHover: 'hover:bg-teal-50 hover:text-teal-800',
    progressBar: 'bg-teal-600',
    dotIndicator: 'bg-amber-400',
    dotPing: 'bg-amber-300',
    sidebarEdge: 'border-l-[3px] border-l-amber-400/85',
    sidebarActiveBg: 'bg-teal-600 text-white shadow-sm ring-1 ring-teal-400/45 font-semibold',
    sidebarActiveSoftBg: 'bg-teal-800/50 text-white',
    sidebarActiveOpenBg: 'bg-teal-900/45 text-white',
    sidebarHoverBg: 'hover:bg-teal-800/40',
    sidebarSubBorder: 'border-teal-500/30',
    sidebarCardBg: 'bg-[#14373F] hover:bg-[#18434C] border-[#245661] hover:border-amber-300/45 text-slate-100',
    sidebarCardOpenBg: 'bg-[#163D46] border-amber-300/65 text-white',
    sidebarBadge: 'bg-amber-400/15 border-amber-300/40 text-amber-200',
    sidebarAccentText: 'text-amber-200/90',
    sidebarIconBox: 'bg-amber-400/15 border border-amber-300/35 text-amber-200',
    headerTopBorder: 'border-t-[3px] border-t-teal-600',
    pageHeaderBorder: 'border-b-2 border-b-teal-500/50',
  },

  // Carmim / Rose
  rose: {
    key: 'rose',
    label: 'Rosa / Carmim',
    primary: '#e11d48',
    ringColor: 'ring-rose-400',
    frameBg: 'bg-gradient-to-b from-rose-50/40 via-slate-50/20 to-white',
    frameBorder: 'border-rose-200/80',
    frameBorderTop: 'border-t-4 border-t-rose-600',
    cardBg: 'bg-gradient-to-br from-rose-50/30 via-white to-white',
    cardBorder: 'border-rose-200/80',
    cardHoverBorder: 'hover:border-rose-400',
    accentBar: 'bg-rose-600',
    textAccent: 'text-rose-700',
    textDark: 'text-rose-950',
    badgeBg: 'bg-rose-50',
    badgeText: 'text-rose-800',
    badgeBorder: 'border-rose-200',
    iconBox: 'bg-rose-50 border border-rose-200/90 text-rose-700',
    iconText: 'text-rose-700',
    buttonPrimary: 'bg-rose-600 hover:bg-rose-700 text-white',
    buttonSecondary: 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200',
    buttonHover: 'hover:bg-rose-50 hover:text-rose-800',
    progressBar: 'bg-rose-600',
    dotIndicator: 'bg-rose-600',
    dotPing: 'bg-rose-400',
    sidebarEdge: 'border-l-[3px] border-l-rose-500',
    sidebarActiveBg: 'bg-rose-600 text-white shadow-sm ring-1 ring-rose-400/50 font-semibold',
    sidebarActiveSoftBg: 'bg-rose-900/50 text-white',
    sidebarActiveOpenBg: 'bg-rose-950/55 text-white',
    sidebarHoverBg: 'hover:bg-rose-500/15',
    sidebarSubBorder: 'border-rose-400/35',
    sidebarCardBg: 'bg-rose-950/50 hover:bg-rose-900/45 border-rose-500/40 hover:border-rose-400/75 text-slate-100',
    sidebarCardOpenBg: 'bg-rose-950/80 border-rose-400 text-white',
    sidebarBadge: 'bg-rose-500/20 border-rose-400/45 text-rose-200',
    sidebarAccentText: 'text-rose-300',
    sidebarIconBox: 'bg-rose-500/20 border border-rose-400/40 text-rose-300',
    headerTopBorder: 'border-t-[3px] border-t-rose-600',
    pageHeaderBorder: 'border-b-2 border-b-rose-500/55',
  },

  // Índigo Clássico
  indigo: {
    key: 'indigo',
    label: 'Índigo Profundo',
    primary: '#4f46e5',
    ringColor: 'ring-indigo-400',
    frameBg: 'bg-gradient-to-b from-indigo-50/40 via-slate-50/20 to-white',
    frameBorder: 'border-indigo-200/80',
    frameBorderTop: 'border-t-4 border-t-indigo-600',
    cardBg: 'bg-gradient-to-br from-indigo-50/30 via-white to-white',
    cardBorder: 'border-indigo-200/80',
    cardHoverBorder: 'hover:border-indigo-400',
    accentBar: 'bg-indigo-600',
    textAccent: 'text-indigo-700',
    textDark: 'text-indigo-950',
    badgeBg: 'bg-indigo-50',
    badgeText: 'text-indigo-800',
    badgeBorder: 'border-indigo-200',
    iconBox: 'bg-indigo-50 border border-indigo-200/90 text-indigo-700',
    iconText: 'text-indigo-700',
    buttonPrimary: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    buttonSecondary: 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200',
    buttonHover: 'hover:bg-indigo-50 hover:text-indigo-800',
    progressBar: 'bg-indigo-600',
    dotIndicator: 'bg-indigo-600',
    dotPing: 'bg-indigo-400',
    sidebarEdge: 'border-l-[3px] border-l-indigo-500',
    sidebarActiveBg: 'bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-400/50 font-semibold',
    sidebarActiveSoftBg: 'bg-indigo-900/50 text-white',
    sidebarActiveOpenBg: 'bg-indigo-950/55 text-white',
    sidebarHoverBg: 'hover:bg-indigo-500/15',
    sidebarSubBorder: 'border-indigo-400/35',
    sidebarCardBg: 'bg-indigo-950/50 hover:bg-indigo-900/45 border-indigo-500/40 hover:border-indigo-400/75 text-slate-100',
    sidebarCardOpenBg: 'bg-indigo-950/80 border-indigo-400 text-white',
    sidebarBadge: 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200',
    sidebarAccentText: 'text-indigo-300',
    sidebarIconBox: 'bg-indigo-500/20 border border-indigo-400/40 text-indigo-300',
    headerTopBorder: 'border-t-[3px] border-t-indigo-600',
    pageHeaderBorder: 'border-b-2 border-b-indigo-500/55',
  },

  // Ciano Céu
  cyan: {
    key: 'cyan',
    label: 'Azul Celeste (Ciano)',
    primary: '#0891b2',
    ringColor: 'ring-cyan-400',
    frameBg: 'bg-gradient-to-b from-cyan-50/40 via-slate-50/20 to-white',
    frameBorder: 'border-cyan-200/80',
    frameBorderTop: 'border-t-4 border-t-cyan-600',
    cardBg: 'bg-gradient-to-br from-cyan-50/30 via-white to-white',
    cardBorder: 'border-cyan-200/80',
    cardHoverBorder: 'hover:border-cyan-400',
    accentBar: 'bg-cyan-600',
    textAccent: 'text-cyan-700',
    textDark: 'text-cyan-950',
    badgeBg: 'bg-cyan-50',
    badgeText: 'text-cyan-800',
    badgeBorder: 'border-cyan-200',
    iconBox: 'bg-cyan-50 border border-cyan-200/90 text-cyan-700',
    iconText: 'text-cyan-700',
    buttonPrimary: 'bg-cyan-600 hover:bg-cyan-700 text-white',
    buttonSecondary: 'bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200',
    buttonHover: 'hover:bg-cyan-50 hover:text-cyan-800',
    progressBar: 'bg-cyan-600',
    dotIndicator: 'bg-cyan-600',
    dotPing: 'bg-cyan-400',
    sidebarEdge: 'border-l-[3px] border-l-cyan-400',
    sidebarActiveBg: 'bg-cyan-600 text-white shadow-sm ring-1 ring-cyan-400/50 font-semibold',
    sidebarActiveSoftBg: 'bg-cyan-900/50 text-white',
    sidebarActiveOpenBg: 'bg-cyan-950/55 text-white',
    sidebarHoverBg: 'hover:bg-cyan-500/15',
    sidebarSubBorder: 'border-cyan-400/35',
    sidebarCardBg: 'bg-cyan-950/50 hover:bg-cyan-900/45 border-cyan-500/40 hover:border-cyan-400/75 text-slate-100',
    sidebarCardOpenBg: 'bg-cyan-950/80 border-cyan-400 text-white',
    sidebarBadge: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200',
    sidebarAccentText: 'text-cyan-300',
    sidebarIconBox: 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-300',
    headerTopBorder: 'border-t-[3px] border-t-cyan-600',
    pageHeaderBorder: 'border-b-2 border-b-cyan-500/55',
  },

  // Grafite / Ardósia Suave - Descansado e elegante para Unidades / Filiais
  slate: {
    key: 'slate',
    label: 'Grafite / Ardósia Suave',
    primary: '#475569',
    ringColor: 'ring-slate-400',
    frameBg: 'bg-gradient-to-b from-slate-100/70 via-slate-50/35 to-white',
    frameBorder: 'border-slate-300/80',
    frameBorderTop: 'border-t-[3px] border-t-slate-500',
    cardBg: 'bg-gradient-to-br from-slate-50/60 via-white to-white',
    cardBorder: 'border-slate-300/75',
    cardHoverBorder: 'hover:border-slate-400',
    accentBar: 'bg-slate-500',
    textAccent: 'text-slate-700',
    textDark: 'text-slate-900',
    badgeBg: 'bg-slate-100',
    badgeText: 'text-slate-700',
    badgeBorder: 'border-slate-300',
    iconBox: 'bg-slate-100 border border-slate-200 text-slate-700',
    iconText: 'text-slate-700',
    buttonPrimary: 'bg-slate-700 hover:bg-slate-800 text-white',
    buttonSecondary: 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300',
    buttonHover: 'hover:bg-slate-100 hover:text-slate-800',
    progressBar: 'bg-slate-600',
    dotIndicator: 'bg-slate-300',
    dotPing: 'bg-slate-200',
    sidebarEdge: 'border-l-[3px] border-l-slate-300/80',
    sidebarActiveBg: 'bg-slate-600/90 text-white shadow-sm ring-1 ring-slate-300/40 font-semibold',
    sidebarActiveSoftBg: 'bg-slate-700/55 text-white',
    sidebarActiveOpenBg: 'bg-slate-700/40 text-white',
    sidebarHoverBg: 'hover:bg-white/[0.07]',
    sidebarSubBorder: 'border-slate-400/30',
    sidebarCardBg: 'bg-white/[0.06] hover:bg-white/[0.10] border-slate-300/30 hover:border-slate-300/55 text-slate-100',
    sidebarCardOpenBg: 'bg-white/[0.12] border-slate-300/65 text-white',
    sidebarBadge: 'bg-slate-200/15 border-slate-300/35 text-slate-200',
    sidebarAccentText: 'text-slate-300',
    sidebarIconBox: 'bg-slate-200/15 border border-slate-300/30 text-slate-200',
    headerTopBorder: 'border-t-[3px] border-t-slate-500',
    pageHeaderBorder: 'border-b-2 border-b-slate-400/70',
  }
};

// Paleta de rotação suave e descansada para atribuição automática exclusiva para filiais
const BRANCH_PALETTE: UnitColorKey[] = ['slate', 'amber', 'indigo', 'cyan', 'purple', 'rose'];

/**
 * Obtém o tema de cor exclusivo de uma unidade.
 * @param unit Objeto Unit ou string com o unitId ou code
 */
export function getUnitColorTheme(unitOrId?: any): UnitColorTheme {
  if (!unitOrId) return UNIT_COLOR_THEMES.teal;

  // 1. Caso seja "all" (Todas as Unidades)
  if (typeof unitOrId === 'string' && unitOrId === 'all') {
    return UNIT_COLOR_THEMES.slate;
  }
  if (typeof unitOrId === 'object' && unitOrId.id === 'all') {
    return UNIT_COLOR_THEMES.slate;
  }

  // 2. Se a unidade possui cor explicitamente definida
  const explicitColor = typeof unitOrId === 'object' ? unitOrId.color : null;
  if (explicitColor && UNIT_COLOR_THEMES[explicitColor as UnitColorKey]) {
    return UNIT_COLOR_THEMES[explicitColor as UnitColorKey];
  }

  const id = typeof unitOrId === 'string' ? unitOrId : (unitOrId.id || unitOrId.code || '');
  const name = typeof unitOrId === 'object' ? (unitOrId.name || '') : '';
  const code = typeof unitOrId === 'object' ? (unitOrId.code || '') : '';
  const isMain = typeof unitOrId === 'object' ? Boolean(unitOrId.is_main) : false;

  const combined = `${id} ${name} ${code}`.toLowerCase();

  // 3. Se for Matriz / Sede / Principal -> Verde Petróleo Original da marca com toque dourado
  if (id === 'matriz' || isMain || combined.includes('matriz') || combined.includes('sede')) {
    return UNIT_COLOR_THEMES.teal;
  }

  // 4. Se for Unidade Pimentas -> Grafite / Ardósia Suave (descansado e distinto da Matriz)
  if (combined.includes('pimenta') || combined.includes('pimentas') || combined.includes('grs')) {
    return UNIT_COLOR_THEMES.slate;
  }

  // 5. Se for Bonsucesso (atribui Âmbar suave)
  if (combined.includes('bonsucesso')) {
    return UNIT_COLOR_THEMES.amber;
  }

  // 6. Se for São João / Cecap (atribui Índigo suave)
  if (combined.includes('joao') || combined.includes('cecap')) {
    return UNIT_COLOR_THEMES.indigo;
  }

  // 7. Hash determinístico consistente para qualquer outra unidade cadastrada
  let hash = 0;
  for (let i = 0; i < combined.length; i++) {
    hash = (hash << 5) - hash + combined.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % BRANCH_PALETTE.length;
  const selectedKey = BRANCH_PALETTE[index];

  return UNIT_COLOR_THEMES[selectedKey];
}
