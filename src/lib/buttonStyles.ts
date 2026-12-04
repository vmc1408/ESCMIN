/**
 * Padrão Unificado de Cores, Alinhamento e Estados dos Botões do Sistema
 * Garante consistência visual absoluta em todos os módulos (Novo, Procurar, Salvar, Alterar, Excluir, Cancelar, Documentos).
 */
const BTN_BASE =
  'inline-flex items-center justify-center gap-1.5 rounded-lg whitespace-nowrap leading-none select-none transition-all cursor-pointer active:scale-[0.98] disabled:cursor-not-allowed disabled:shadow-none';

export const SYS_BTN = {
  /** + Novo / Adicionar / Cadastrar / Novo Registro / Lançar */
  new: `${BTN_BASE} bg-blue-600 hover:bg-blue-700 text-white border border-blue-700/80 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:bg-slate-200 disabled:text-slate-400 disabled:border-slate-300 disabled:opacity-100`,

  /** Procurar / Buscar / Localizar / Importar */
  search: `${BTN_BASE} bg-slate-600 hover:bg-slate-700 text-white border border-slate-700/80 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500/40 disabled:bg-slate-200 disabled:text-slate-400 disabled:border-slate-300 disabled:opacity-100`,

  /** Salvar / Confirmar / Gravar / Aplicar / Fechar Lançamentos */
  save: `${BTN_BASE} bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700/40 disabled:bg-slate-200 disabled:text-slate-400 disabled:border-slate-300 disabled:opacity-100`,

  /** Alterar / Editar (botão sólido em barras de ação) */
  edit: `${BTN_BASE} bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700/80 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 disabled:bg-slate-200 disabled:text-slate-400 disabled:border-slate-300 disabled:opacity-100`,

  /** Editar (botão compacto/ícone em cabeçalhos de ficha e listas) */
  editSoft: `${BTN_BASE} bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 hover:border-indigo-600 shadow-2xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:opacity-100`,

  /** Excluir / Remover / Reabrir (em barras e formulários) */
  delete: `${BTN_BASE} bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 hover:border-rose-600 shadow-2xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:opacity-100`,

  /** Confirmação final de exclusão (em modais) */
  deleteConfirm: `${BTN_BASE} bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 shadow-xs disabled:opacity-50`,

  /** Cancelar / Desfazer / Descartar / Voltar / Fechar Ficha */
  cancel: `${BTN_BASE} bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-300 hover:border-slate-400 shadow-2xs disabled:opacity-45`,

  /** Recibo / Extrato / Listagem / Imprimir / PDF / Atualizar (documentos e consulta) */
  doc: `${BTN_BASE} bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border border-slate-300 hover:border-slate-400 shadow-2xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:opacity-100`,

  /** Ação principal de impressão quando isolada (ex: Imprimir Relatório / Abrir Impressora) */
  printPrimary: `${BTN_BASE} bg-slate-800 hover:bg-slate-900 text-white border border-slate-900 shadow-xs disabled:bg-slate-200 disabled:text-slate-400 disabled:border-slate-300 disabled:opacity-100`,
} as const;
