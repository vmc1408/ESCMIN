export type AccountNature =
  | 'Ativo'
  | 'Passivo'
  | 'Receita'
  | 'Despesa'
  | 'Transferencia'
  | 'Resultado';

export type ChartAccountType = 'S' | 'A'; // Sintética ou Analítica

export interface ChartOfAccount {
  id: string;
  code: string; // Ex: '3.1.02.001.0001'
  reduced_code?: number | null; // Ex: 357
  name: string;
  level: number; // 1 a 5
  account_type: ChartAccountType;
  nature: AccountNature;
  dre_group?: string; // '1', '2', '10', '20', '50', '51', '52', '60', '70', '71', '99'
  parent_code?: string | null;
  is_school_default?: boolean;
  active: boolean;
  unit_id?: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export type FinancialAccountCategory =
  | 'caixa'
  | 'fundo_fixo'
  | 'banco_cc'
  | 'poupanca'
  | 'aplicacao'
  | 'capitalizacao'
  | 'pix_cartao';

export type TreasuryOrigin = 'CAX' | 'BNC';

export interface FinancialAccount {
  id: string;
  code: string; // Ex: '1', '25', '835'
  name: string; // Ex: 'CAIXA GERAL', 'BCO ITAU C/C'
  account_category: FinancialAccountCategory;
  origin: TreasuryOrigin;
  chart_account_reduced_code?: number | null;
  bank_name?: string;
  agency?: string;
  account_number?: string;
  initial_balance: number;
  initial_date?: string; // YYYY-MM-DD
  active: boolean;
  is_default_cash?: boolean;
  is_default_bank?: boolean;
  unit_id?: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface StandardEntry {
  id: string;
  code: string;
  name: string;
  history_template: string;
  direction: 'entrada' | 'saida' | 'ambos';
  default_origin?: 'CAX' | 'BNC' | 'AMBOS';
  chart_account_id?: string | null;
  chart_reduced_code?: number | null;
  default_doc_type?: string;
  active: boolean;
  unit_id?: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface TransactionEntryPart {
  id: string;
  chart_account_id?: string | null;
  chart_reduced_code?: number | null;
  chart_account_name: string;
  doc_type?: string;
  document_number?: string;
  amount: number;
  standard_entry_id?: string | null;
  history_code?: string;
  history_template?: string;
  complementary_history?: string;
  counterpart_bank?: string;
  unit_id?: string;
}

export interface TransactionAttachment {
  id: string;
  name: string;
  mime_type?: string;
  size?: number;
  data_url: string;
  uploaded_at: string;
}

export type TransactionSourceType =
  | 'manual'
  | 'contribution'
  | 'pix'
  | 'receipt'
  | 'payable'
  | 'transfer';

export interface FinancialTransaction {
  id: string;
  launch_number: string;
  receipt_number?: string;
  origin: TreasuryOrigin;
  financial_account_id: string;
  financial_account_name?: string;
  transaction_date: string; // YYYY-MM-DD
  direction: 'entrada' | 'saida';
  total_amount: number;
  doc_type?: string; // CF, NF, REC, PIX, DOC, CHQ, BOLETO, OUTROS
  document_number?: string;
  nominal_check?: string;
  standard_entry_id?: string | null;
  chart_account_id?: string | null;
  chart_reduced_code?: number | null;
  chart_account_name?: string;
  counterpart_bank?: string;
  history_template?: string;
  complementary_history?: string;
  is_multipartida: boolean;
  entries: TransactionEntryPart[];
  attachments: TransactionAttachment[];
  transfer_pair_id?: string | null;
  source_type?: TransactionSourceType;
  source_id?: string | null;
  status: 'confirmado' | 'pendente' | 'cancelado';
  unit_id?: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface AccountPayableReceivable {
  id: string;
  title: string;
  payee_or_payer: string;
  direction: 'pagar' | 'receber';
  due_date: string; // YYYY-MM-DD
  payment_date?: string | null;
  amount: number;
  status: 'pendente' | 'pago' | 'cancelado';
  doc_type?: string;
  document_number?: string;
  chart_account_id?: string | null;
  chart_reduced_code?: number | null;
  chart_account_name?: string;
  financial_account_id?: string | null;
  linked_transaction_id?: string | null;
  observations?: string;
  unit_id?: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface ReportSignatory {
  role: string;
  name: string;
}

export type BoletimAccountSelectionMode = 'todas' | 'especifica' | 'intervalo' | 'multi';
export type BoletimFinancialSelectionMode = 'todos' | 'especifico' | 'multi';
export type BoletimReportModel = 'modelo1' | 'modelo2';

export interface BoletimFilterOptions {
  // 1. Geral
  visionUnitId?: string; // Unidade/Polo selecionada ('matriz', id da unidade, ou 'all')
  startDate: string;
  endDate: string;
  origin: 'TODOS' | 'CAX' | 'BNC';
  model?: BoletimReportModel; // 'modelo1' | 'modelo2'

  // 2. Opções de impressão / relatório
  groupByAccount: boolean; // Agrupar por conta/banco
  groupByUnit?: boolean; // Agrupar por unidades/polos
  pageBreakByUnitOrCostCenter?: boolean; // Quebra de página por centro de custo ou unidade/polo
  pageBreakScope?: 'unidade' | 'centro_custo'; // Escopo da quebra de página
  cumulativeCash?: boolean; // Acumulativo caixa (Integração)
  includeFutureEntries?: boolean; // Mostrar lançamentos futuros / pendentes
  detailedResults?: boolean; // Detalhar resultados
  showCostCenter: boolean; // Mostrar centro de custo
  showSeparatorLine: boolean; // Desenhar linha de separação
  hideInactiveAccounts: boolean; // Não mostrar bancos/contas inativas
  includeSignatures: boolean; // Apresentar campos para assinatura no relatório
  signatories: ReportSignatory[];

  // 3. Tipo de seleção de conta(s) (Plano de Contas / Histórico Padrão)
  chartSelectionMode?: BoletimAccountSelectionMode;
  chartSpecificCode?: number | null;
  chartSpecificHistory?: string;
  reducedCodeFrom?: number | null;
  reducedCodeTo?: number | null;
  chartFromHistory?: string;
  chartToHistory?: string;
  chartMultiCodes?: number[];

  // 4. Tipos de seleção de contas financeiras (Caixa / Banco)
  filterByFinancialAccount?: boolean;
  financialAccountType?: 'CAX' | 'BNC';
  financialSelectionMode?: BoletimFinancialSelectionMode;
  financialAccountId?: string; // 'all' or id
  financialAccountCode?: string; // Código digitado do banco/caixa
  financialAccountIds?: string[]; // Multi-seleção de contas financeiras
}

export type PrestacaoSortOption = 'codigo' | 'descricao' | 'valor';

export interface PrestacaoContasFilterOptions {
  // 1. Geral
  visionUnitId?: string;
  startDate: string;
  endDate: string;
  origin: 'TODOS' | 'CAX' | 'BNC';
  model: 'modelo1' | 'modelo2';
  sortBy?: PrestacaoSortOption;

  // 2. Opções de impressão
  groupByAccount?: boolean;
  groupByUnit?: boolean;
  pageBreakByUnitOrCostCenter?: boolean;
  pageBreakScope?: 'unidade' | 'centro_custo';
  includePreviousBalance: boolean;
  hideBalancesForMural?: boolean;
  includeFutureEntries?: boolean;
  detailedResults?: boolean;
  showSeparatorLine?: boolean;
  hideInactiveAccounts?: boolean;
  consolidate?: boolean;
  includeSignatures: boolean;
  signatories: ReportSignatory[];

  // 3. Tipo de seleção de conta(s) (Plano de Contas / Histórico Padrão)
  chartSelectionMode?: BoletimAccountSelectionMode;
  chartSpecificCode?: number | null;
  chartSpecificHistory?: string;
  reducedCodeFrom?: number | null;
  reducedCodeTo?: number | null;
  chartFromHistory?: string;
  chartToHistory?: string;
  chartMultiCodes?: number[];

  // 4. Tipos de seleção de contas financeiras (Caixa / Banco)
  filterByFinancialAccount?: boolean;
  financialAccountType?: 'CAX' | 'BNC';
  financialSelectionMode?: BoletimFinancialSelectionMode;
  financialAccountId?: string;
  financialAccountCode?: string;
  financialAccountIds?: string[];
}
