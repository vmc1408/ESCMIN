import React from 'react';
import { AlertCircle, Printer, ShieldAlert } from 'lucide-react';
import { cn, formatDateForDisplay } from '../lib/utils';
import { CertificateEligibilityResult, MIN_OVERRIDE_REASON_LENGTH } from '../lib/certificateRules';

interface CertificateDuplicateNoticeProps {
  existingCertificate: {
    issuance_date?: string | null;
    verification_code?: string | null;
  };
  onViewExisting?: () => void;
}

export function CertificateDuplicateNotice({
  existingCertificate,
  onViewExisting,
}: CertificateDuplicateNoticeProps) {
  return (
    <div className="bg-amber-50 border border-amber-300 p-3.5 rounded-lg flex items-start justify-between gap-3 text-[10.5px] font-medium leading-normal text-amber-900">
      <div className="flex items-start gap-2 min-w-0">
        <AlertCircle size={15} className="text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-0.5 min-w-0">
          <h5 className="font-bold text-xs uppercase text-amber-900">
            Documento já emitido
          </h5>
          <p>
            Este aluno já possui este mesmo documento registrado
            {existingCertificate.issuance_date
              ? ` em ${formatDateForDisplay(existingCertificate.issuance_date)}`
              : ''}
            {existingCertificate.verification_code
              ? ` (cód. ${existingCertificate.verification_code})`
              : ''}
            . Altere o tipo ou o curso para emitir outro documento diferente, ou reimprima o existente.
          </p>
        </div>
      </div>
      {onViewExisting && (
        <button
          type="button"
          onClick={onViewExisting}
          title="Abrir documento já emitido para visualização ou reimpressão"
          className="px-2.5 py-1.5 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[9.5px] font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
        >
          <Printer size={12} />
          Ver
        </button>
      )}
    </div>
  );
}

interface CertificateOverridePanelProps {
  eligibility: CertificateEligibilityResult;
  isAdmin: boolean;
  overrideEnabled: boolean;
  overrideReason: string;
  onToggleOverride: (checked: boolean) => void;
  onChangeReason: (value: string) => void;
  batchHint?: string;
}

export function CertificateOverridePanel({
  eligibility,
  isAdmin,
  overrideEnabled,
  overrideReason,
  onToggleOverride,
  onChangeReason,
  batchHint,
}: CertificateOverridePanelProps) {
  if (eligibility.eligible && !batchHint) return null;

  const isStatusBlock = eligibility.blockKind === 'status';
  const trimmedLength = overrideReason.trim().length;
  const isReasonValid = trimmedLength >= MIN_OVERRIDE_REASON_LENGTH;

  return (
    <div
      className={cn(
        'border p-3.5 rounded-lg space-y-2.5 text-[10.5px] font-medium leading-normal',
        batchHint && eligibility.eligible
          ? 'bg-slate-50 border-slate-200 text-slate-700'
          : isStatusBlock
            ? 'bg-rose-50 border-rose-300 text-rose-800'
            : 'bg-amber-50 border-amber-300 text-amber-800'
      )}
    >
      {!eligibility.eligible && (
        <div className="space-y-1.5">
          <h5
            className={cn(
              'font-bold text-xs uppercase flex items-center gap-1.5',
              isStatusBlock ? 'text-rose-800' : 'text-amber-900'
            )}
          >
            <AlertCircle size={14} className="shrink-0" />
            {isStatusBlock ? 'Impedimento Acadêmico' : 'Critérios de Diploma Pendentes'}
          </h5>

          <p>{eligibility.blockMessage}</p>

          {eligibility.blockKind === 'diploma' && (
            <div className="grid grid-cols-2 gap-2 text-[10px] pt-0.5">
              <div
                className={cn(
                  'bg-white/60 px-2.5 py-1.5 border border-amber-200 rounded',
                  eligibility.isSpecialClass ? 'col-span-2' : ''
                )}
              >
                <p className="font-bold uppercase text-[8px] text-amber-700">Tempo de Curso</p>
                <span className="font-extrabold text-[11px] tabular-nums">
                  {eligibility.yearsCompleted} / {eligibility.minYearsRequired}{' '}
                  {eligibility.minYearsRequired === 1 ? 'ano' : 'anos'}
                </span>
              </div>
              {!eligibility.isSpecialClass && (
                <div className="bg-white/60 px-2.5 py-1.5 border border-amber-200 rounded">
                  <p className="font-bold uppercase text-[8px] text-amber-700">Disciplinas Aprovadas</p>
                  <span className="font-extrabold text-[11px] tabular-nums">
                    {eligibility.completedDisciplines} / {eligibility.minDisciplinesRequired}
                  </span>
                </div>
              )}
            </div>
          )}

          {!isAdmin && (
            <p className="text-[9.5px] font-bold pt-0.5">
              A emissão está bloqueada até que o aluno cumpra os critérios exigidos.
            </p>
          )}
        </div>
      )}

      {batchHint && eligibility.eligible && (
        <p className="text-[10.5px] text-slate-600">{batchHint}</p>
      )}

      {isAdmin && (
        <div
          className={cn(
            'space-y-2',
            !eligibility.eligible &&
              (isStatusBlock
                ? 'pt-2.5 border-t border-rose-200/80'
                : 'pt-2.5 border-t border-amber-200/80')
          )}
        >
          <label className="flex items-start gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={overrideEnabled}
              onChange={(e) => onToggleOverride(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-400 text-slate-900 focus:ring-slate-500 cursor-pointer shrink-0"
            />
            <span className="space-y-0.5">
              <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-slate-900">
                <ShieldAlert size={12} className="text-amber-700 shrink-0" />
                Autorizar emissão excepcional (Admin)
              </span>
              <span className="block text-[9.5px] font-medium text-slate-600">
                Registra seu usuário, data e justificativa na auditoria (não aparece na folha impressa do aluno).
              </span>
            </span>
          </label>

          {overrideEnabled && (
            <div className="space-y-1 pl-5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[9px] font-bold uppercase tracking-wider text-slate-700">
                  Justificativa obrigatória *
                </label>
                <span
                  className={cn(
                    'text-[9px] font-semibold tabular-nums',
                    isReasonValid ? 'text-emerald-700' : 'text-rose-700'
                  )}
                >
                  {trimmedLength}/{MIN_OVERRIDE_REASON_LENGTH} mín.
                </span>
              </div>
              <textarea
                rows={2}
                required
                value={overrideReason}
                onChange={(e) => onChangeReason(e.target.value)}
                maxLength={400}
                placeholder="Ex.: Emissão emergencial durante implantação; histórico físico validado pela direção."
                className={cn(
                  'w-full px-2.5 py-1.5 bg-white border rounded-md text-[11px] font-medium text-slate-800 focus:outline-none resize-none',
                  isReasonValid
                    ? 'border-emerald-300 focus:border-emerald-500'
                    : 'border-rose-300 focus:border-rose-500'
                )}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
