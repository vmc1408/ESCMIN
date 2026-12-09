import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, CheckCircle2, Copy, FileText, FileDown } from 'lucide-react';
import { formatCurrency, cn, getTodayLocalYYYYMMDD } from '../lib/utils';
import { SYS_BTN } from '../lib/buttonStyles';
import { Student, Class } from '../types';
import { getInstitutionSettings } from '../lib/database';
import { ReceiptA4Preview, ReceiptDocumentSheet } from './ReceiptDocumentSheet';
import { downloadContributionReceiptPdf, ReceiptItemInput } from '../lib/receiptPdf';

interface EnrollmentReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student | null;
  classItem?: Class | null;
  institution?: any;
  feeAmount: number;
  feeStatus: 'paid' | 'pending' | 'exempt';
  paymentMethod?: string;
  paymentDate?: string;
  observations?: string;
  unitName?: string;
  isNew?: boolean;
}

export const EnrollmentReceiptModal: React.FC<EnrollmentReceiptModalProps> = ({
  isOpen,
  onClose,
  student,
  classItem,
  institution,
  feeAmount,
  feeStatus,
  paymentMethod = 'Dinheiro',
  paymentDate,
  observations,
  isNew = false
}) => {
  const [copies, setCopies] = useState<1 | 2>(2);
  const [instSettings, setInstSettings] = useState<any>(institution || null);
  const [includeMessage, setIncludeMessage] = useState<boolean>(true);
  const [isPrintingDirect, setIsPrintingDirect] = useState<boolean>(false);

  useEffect(() => {
    if (institution) {
      setInstSettings(institution);
      if (institution.show_enrollment_receipt_message !== undefined) {
        setIncludeMessage(institution.show_enrollment_receipt_message !== false);
      }
    } else {
      getInstitutionSettings()
        .then((data) => {
          if (data) {
            setInstSettings(data);
            if (data.show_enrollment_receipt_message !== undefined) {
              setIncludeMessage(data.show_enrollment_receipt_message !== false);
            }
          }
        })
        .catch((err) => console.warn('Não foi possível carregar configurações da instituição:', err));
    }
  }, [institution]);

  useEffect(() => {
    if (!isPrintingDirect) return;

    document.documentElement.classList.add('printing-receipt-portal');
    document.body.classList.add('printing-receipt-portal');

    let cancelled = false;
    let printTimer: number | undefined;
    const rafId = window.requestAnimationFrame(() => {
      printTimer = window.setTimeout(() => {
        if (!cancelled) {
          window.print();
        }
      }, 120);
    });

    const handleAfterPrint = () => {
      document.documentElement.classList.remove('printing-receipt-portal');
      document.body.classList.remove('printing-receipt-portal');
      if (!cancelled) {
        setIsPrintingDirect(false);
      }
    };

    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (printTimer !== undefined) window.clearTimeout(printTimer);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.documentElement.classList.remove('printing-receipt-portal');
      document.body.classList.remove('printing-receipt-portal');
    };
  }, [isPrintingDirect]);

  if (!isOpen || !student) return null;

  const currentYear = Number(classItem?.start_year) || new Date().getFullYear();
  const rawReg = (student.registration_number || student.id.slice(0, 6)).replace(/\//g, '');
  const receiptNumber = `MAT-${rawReg}-${currentYear}`;
  const effectivePaymentDate = paymentDate || getTodayLocalYYYYMMDD();

  const receiptItems: ReceiptItemInput[] = [
    {
      id: `mat-${student.id}-${currentYear}`,
      reference_month: 0,
      reference_year: currentYear,
      amount: feeStatus === 'exempt' ? 0 : feeAmount,
      payment_date: effectivePaymentDate,
      payment_method: feeStatus === 'exempt' ? 'Abono' : paymentMethod,
      is_waived: feeStatus === 'exempt',
      observations: observations || null
    }
  ];

  return (
    <>
      <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200 print:hidden">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full my-auto overflow-hidden flex flex-col max-h-[96vh]">
          {isNew && (
            <div className="bg-emerald-50 border-b border-emerald-200 text-emerald-900 px-4 py-2 text-xs font-bold uppercase tracking-wider flex items-center justify-between shrink-0">
              <span className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-700" />
                Aluno Inscrito e Taxa de Matrícula Registrada com Sucesso!
              </span>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded font-bold">
                Novo Aluno
              </span>
            </div>
          )}

          {/* Cabeçalho */}
          <div className="px-6 py-4 bg-white border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Printer size={20} />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                    Recibo de Matrícula
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    Nº {receiptNumber}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  {student.name} • {formatCurrency(feeStatus === 'exempt' ? 0 : feeAmount)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
              title="Fechar janela"
            >
              <X size={20} />
            </button>
          </div>

          {/* Escolha de Vias e Mensagem */}
          <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-100 shrink-0 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCopies(1)}
                title="Gerar recibo em 1 via única ocupando meia folha A4"
                className={cn(
                  'flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer',
                  copies === 1
                    ? 'border-blue-600 bg-blue-50/40 ring-2 ring-blue-500/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-white bg-white/70'
                )}
              >
                <div className={cn('p-2 rounded-lg transition-colors shrink-0', copies === 1 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>
                  <FileText size={16} />
                </div>
                <div className="space-y-0.5">
                  <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    1 Via <span className="text-[9px] font-bold bg-slate-100 text-slate-600 py-0.5 px-1.5 rounded">Meia Página A4</span>
                  </h4>
                  <p className="text-[10px] text-slate-500 leading-normal font-medium">
                    Via única na metade superior da folha A4 retrato.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCopies(2)}
                title="Gerar recibo em 2 vias (Escola e Aluno) na mesma folha A4"
                className={cn(
                  'flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer',
                  copies === 2
                    ? 'border-blue-600 bg-blue-50/40 ring-2 ring-blue-500/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-white bg-white/70'
                )}
              >
                <div className={cn('p-2 rounded-lg transition-colors shrink-0', copies === 2 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>
                  <Copy size={16} />
                </div>
                <div className="space-y-0.5">
                  <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    2 Vias <span className="text-[9px] font-bold bg-blue-50 text-blue-600 py-0.5 px-1.5 rounded">Página Inteira A4</span>
                  </h4>
                  <p className="text-[10px] text-slate-500 leading-normal font-medium">
                    Via Escola e Via Aluno com linha de corte centralizada.
                  </p>
                </div>
              </button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200/80">
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={includeMessage}
                  onChange={(e) => setIncludeMessage(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                />
                <span>Incluir mensagem / aviso de matrícula no recibo</span>
              </label>
              <span className="text-[10px] text-slate-400 font-medium hidden sm:inline">
                Configurável em Configurações &gt; Geral
              </span>
            </div>
          </div>

          {/* Prévia 1:1 da Folha A4 */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-100/70">
            <ReceiptA4Preview
              student={student}
              studentClass={classItem}
              institution={instSettings}
              items={receiptItems}
              copies={copies}
              includeMessage={includeMessage}
              receiptNumber={receiptNumber}
            />
          </div>

          {/* Barra Inferior */}
          <div className="p-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              title="Cancelar emissão e fechar recibo"
              className={cn(SYS_BTN.cancel, 'px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider')}
            >
              Fechar
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  downloadContributionReceiptPdf({
                    student,
                    studentClass: classItem,
                    institution: instSettings,
                    items: receiptItems,
                    copies,
                    includeMessage,
                    receiptNumber
                  })
                }
                title="Baixar Recibo de Matrícula em PDF"
                className={cn(SYS_BTN.doc, 'px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2')}
              >
                <FileDown size={16} />
                <span>Baixar PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPrintingDirect(true)}
                disabled={isPrintingDirect}
                title={`Enviar recibo em ${copies} ${copies === 1 ? 'via' : 'vias'} para impressão`}
                className={cn(SYS_BTN.printPrimary, 'px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2')}
              >
                <Printer size={16} />
                <span>{isPrintingDirect ? 'Preparando...' : `Imprimir (${copies} ${copies === 1 ? 'Via' : 'Vias'})`}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Portal Exclusivo de Impressão A4 Nativa */}
      {isPrintingDirect &&
        createPortal(
          <div
            id="printable-receipt-portal"
            className="hidden print:flex flex-col bg-white text-black font-sans box-border"
          >
            <style
              dangerouslySetInnerHTML={{
                __html: `
                  @media print {
                    @page {
                      size: A4 portrait;
                      margin: 0;
                    }
                  }
                `
              }}
            />
            <ReceiptDocumentSheet
              student={student}
              studentClass={classItem}
              institution={instSettings}
              items={receiptItems}
              copies={copies}
              includeMessage={includeMessage}
              receiptNumber={receiptNumber}
              forPrint
            />
          </div>,
          document.body
        )}
    </>
  );
};
