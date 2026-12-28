import React, { useEffect, useRef, useState } from 'react';
import { Class, Student } from '../types';
import { DEFAULT_LOGO } from '../lib/default-logo';
import { formatContributionMonth } from '../lib/contributionRules';
import { resolveOfficialInstitutionName } from '../lib/institutionIdentity';
import {
  classifyReceiptItems,
  formatReceiptPaymentMethod,
  isReceiptItemWaived,
  ReceiptItemInput,
  resolveReceiptDioceseLine,
  sanitizeEnrollmentReceiptMessage
} from '../lib/receiptPdf';
import {
  cn,
  formatCurrency,
  formatDateForDisplay,
  formatRegistrationNumber,
  formatStudentDisplayName,
  safeFormat
} from '../lib/utils';

interface ReceiptDocumentSheetProps {
  student: Student;
  studentClass?: Class | null;
  institution?: any;
  items: ReceiptItemInput[];
  copies?: 1 | 2;
  includeMessage?: boolean;
  receiptNumber?: string;
  forPrint?: boolean;
}

/**
 * Folha A4 Retrato (210mm x 297mm) idêntica ao padrão PDF institucional.
 * Usada como fonte única tanto na pré-visualização em modal quanto na impressão nativa (#printable-receipt-portal).
 */
export const ReceiptDocumentSheet: React.FC<ReceiptDocumentSheetProps> = ({
  student,
  studentClass,
  institution,
  items,
  copies = 2,
  includeMessage = true,
  receiptNumber,
  forPrint = false
}) => {
  const sortedItems = [...items].sort((a, b) => {
    if (Number(a.reference_year) !== Number(b.reference_year)) {
      return Number(a.reference_year) - Number(b.reference_year);
    }
    return Number(a.reference_month) - Number(b.reference_month);
  });

  const meta = classifyReceiptItems(sortedItems);
  const instName = resolveOfficialInstitutionName(institution).toUpperCase();
  const instSubtitle = (institution?.subtitle || '').toUpperCase();
  const dioceseLine = resolveReceiptDioceseLine(institution);
  const instLogo = institution?.logo_url || DEFAULT_LOGO;
  const contactParts = [
    institution?.phone ? `TEL: ${institution.phone}` : '',
    institution?.email ? `EMAIL: ${institution.email.toLowerCase()}` : ''
  ].filter(Boolean);

  const turmaLabel = studentClass
    ? `${studentClass.code ? `${studentClass.code} - ` : ''}${studentClass.name}`
    : student.course || '---';

  const studentLabel = `${formatRegistrationNumber(student.registration_number, '---')} - ${formatStudentDisplayName(student, true).toUpperCase()}`;
  const totalAmount = sortedItems.reduce((acc, item) => {
    return acc + (isReceiptItemWaived(item) ? 0 : Number(item.amount) || 0);
  }, 0);

  const rawNonWaivedObs = sortedItems
    .filter(i => !isReceiptItemWaived(i))
    .map(i => i.observations)
    .filter(Boolean)
    .join(' • ');

  const instMsg =
    meta.kind === 'enrollment'
      ? sanitizeEnrollmentReceiptMessage(institution?.enrollment_receipt_message || institution?.receipt_message)
      : institution?.receipt_message || '';

  const finalMessage = includeMessage
    ? [rawNonWaivedObs, instMsg].filter(Boolean).join(' • ')
    : rawNonWaivedObs;

  const isCompactMulti = sortedItems.length > 4;
  const vias = copies === 1 ? ['VIA ÚNICA'] : ['VIA - ESCOLA', 'VIA - ALUNO'];
  const footerInfo = [instName, institution?.address].filter(Boolean).join(' • ');
  const issueDateText = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(new Date());

  const formatItemDate = (item: ReceiptItemInput) =>
    item.payment_date
      ? item.payment_date.includes('-')
        ? formatDateForDisplay(item.payment_date)
        : safeFormat(item.payment_date, 'dd/MM/yyyy')
      : '---';

  const renderViaBlock = (viaLabel: string) => (
    <div
      className={cn(
        'w-full flex flex-col justify-between bg-white text-slate-900 box-border',
        'h-[130mm]'
      )}
    >
      {/* Topo e Corpo */}
      <div className="space-y-[2.5mm]">
        {/* Cabeçalho Institucional */}
        <div className="flex items-center gap-[4.5mm] pb-[2.2mm] border-b-[1.5px] border-slate-900">
          <div className="w-[17mm] h-[17mm] shrink-0 flex items-center justify-center">
            <img
              src={instLogo}
              alt="Brasão Institucional"
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
              onError={(e) => {
                if ((e.currentTarget as HTMLImageElement).src !== DEFAULT_LOGO) {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_LOGO;
                }
              }}
            />
          </div>
          <div className="flex-1 min-w-0 leading-tight">
            <p className="text-[7.5pt] font-bold tracking-[0.14em] text-slate-600 uppercase">
              {dioceseLine}
            </p>
            <h4 className="text-[12.5pt] font-black text-slate-950 uppercase tracking-tight leading-[1.12] mt-[0.5mm]">
              {instName}
            </h4>
            {instSubtitle && (
              <p className="text-[8.5pt] font-bold text-slate-600 uppercase tracking-wide mt-[0.5mm]">
                {instSubtitle}
              </p>
            )}
            {contactParts.length > 0 && (
              <p className="text-[7pt] font-medium text-slate-500 mt-[0.8mm]">
                {contactParts.join('  |  ')}
              </p>
            )}
          </div>
        </div>

        {/* Linha de Título + Rótulo Horizontal da Via */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-[0.5mm]">
          <div className="text-left">
            {receiptNumber && meta.kind === 'enrollment' && (
              <span className="text-[7.5pt] font-bold text-slate-500 uppercase tracking-wider">
                Nº {receiptNumber}
              </span>
            )}
          </div>
          <h2 className="text-[10pt] font-black text-slate-950 uppercase tracking-[0.08em] text-center">
            {meta.title}
          </h2>
          <div className="text-right">
            <span className="inline-block px-[2.2mm] py-[0.5mm] border border-slate-300 bg-slate-50 rounded text-[7.5pt] font-extrabold text-slate-800 uppercase tracking-wider">
              {viaLabel}
            </span>
          </div>
        </div>

        {/* Bloco Aluno e Turma */}
        <div className="bg-slate-50 border border-slate-200 rounded px-[3.5mm] py-[2.2mm] grid grid-cols-12 gap-[3mm]">
          <div className="col-span-7 min-w-0">
            <p className="text-[6.5pt] font-bold text-slate-500 uppercase tracking-wider leading-none mb-[1mm]">
              MATRÍCULA / ALUNO(A)
            </p>
            <p className="text-[8.5pt] font-black text-slate-950 truncate leading-tight">
              {studentLabel}
            </p>
          </div>
          <div className="col-span-5 min-w-0">
            <p className="text-[6.5pt] font-bold text-slate-500 uppercase tracking-wider leading-none mb-[1mm]">
              TURMA / CURSO
            </p>
            <p className="text-[8.5pt] font-black text-slate-950 truncate leading-tight">
              {turmaLabel}
            </p>
          </div>
        </div>

        {/* Tabela Única Limpa (Mês/Ano | Valor | Data Pagto. | Meio) ou Grid Compacto para muitos meses */}
        {!isCompactMulti ? (
          <div className="border border-slate-300 rounded overflow-hidden">
            <table className="w-full border-collapse text-center">
              <thead className="bg-slate-100 border-b border-slate-300">
                <tr>
                  <th className="py-[1.6mm] px-[2mm] text-[7.5pt] font-bold text-slate-700">
                    Mês / Ano Referência
                  </th>
                  <th className="py-[1.6mm] px-[2mm] text-[7.5pt] font-bold text-slate-700 border-l border-slate-300">
                    Valor
                  </th>
                  <th className="py-[1.6mm] px-[2mm] text-[7.5pt] font-bold text-slate-700 border-l border-slate-300">
                    Data Pagto.
                  </th>
                  <th className="py-[1.6mm] px-[2mm] text-[7.5pt] font-bold text-slate-700 border-l border-slate-300">
                    Meio de Pagamento / Origem
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedItems.map((item, idx) => {
                  const waived = isReceiptItemWaived(item);
                  const dateText = formatItemDate(item);
                  return (
                    <tr
                      key={item.id || `${item.reference_year}-${item.reference_month}-${idx}`}
                      className="border-t border-slate-200 first:border-t-0"
                    >
                      <td className={cn('px-[2mm] text-[8pt] font-bold text-slate-900', sortedItems.length <= 2 ? 'py-[2.2mm]' : 'py-[1.2mm]')}>
                        {formatContributionMonth(Number(item.reference_month), false)} / {item.reference_year}
                      </td>
                      <td className={cn('px-[2mm] text-[8pt] font-bold text-slate-900 border-l border-slate-200', sortedItems.length <= 2 ? 'py-[2.2mm]' : 'py-[1.2mm]')}>
                        {waived ? 'R$ 0,00' : formatCurrency(Number(item.amount) || 0)}
                      </td>
                      <td className={cn('px-[2mm] text-[8pt] font-bold text-slate-900 border-l border-slate-200', sortedItems.length <= 2 ? 'py-[2.2mm]' : 'py-[1.2mm]')}>
                        {dateText}
                      </td>
                      <td className={cn('px-[2mm] text-[7.5pt] font-medium text-slate-700 border-l border-slate-200', sortedItems.length <= 2 ? 'py-[2.2mm]' : 'py-[1.2mm]')}>
                        {formatReceiptPaymentMethod(item)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="border border-slate-300 rounded overflow-hidden">
            <table className="w-full border-collapse text-center">
              <thead className="bg-slate-100 border-b border-slate-300">
                <tr>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700">Mês/Ano</th>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700 border-l border-slate-300">Valor</th>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700 border-l border-slate-300">Data Pagto.</th>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700 border-l border-slate-300">Meio</th>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700 border-l-2 border-slate-300">Mês/Ano</th>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700 border-l border-slate-300">Valor</th>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700 border-l border-slate-300">Data Pagto.</th>
                  <th className="py-[1.2mm] px-[1mm] text-[6.4pt] font-bold text-slate-700 border-l border-slate-300">Meio</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: Math.ceil(sortedItems.length / 2) }).map((_, rowIdx) => {
                  const left = sortedItems[rowIdx * 2];
                  const right = sortedItems[rowIdx * 2 + 1];
                  const dense = sortedItems.length > 8;
                  const cellPad = dense ? 'py-[0.65mm] px-[1mm]' : 'py-[1mm] px-[1mm]';
                  const renderHalfCells = (it?: ReceiptItemInput, isRight = false) => {
                    if (!it) {
                      return (
                        <>
                          <td className={cn(cellPad, 'text-[6.3pt]', isRight && 'border-l-2 border-slate-300')}></td>
                          <td className={cn(cellPad, 'text-[6.3pt] border-l border-slate-200')}></td>
                          <td className={cn(cellPad, 'text-[6.3pt] border-l border-slate-200')}></td>
                          <td className={cn(cellPad, 'text-[6.3pt] border-l border-slate-200')}></td>
                        </>
                      );
                    }
                    const waived = isReceiptItemWaived(it);
                    const dateText = formatItemDate(it);
                    return (
                      <>
                        <td className={cn(cellPad, 'text-[6.4pt] font-bold text-slate-900 whitespace-nowrap', isRight && 'border-l-2 border-slate-300')}>
                          {formatContributionMonth(Number(it.reference_month), true)} / {it.reference_year}
                        </td>
                        <td className={cn(cellPad, 'text-[6.4pt] font-bold text-slate-900 whitespace-nowrap border-l border-slate-200')}>
                          {waived ? 'R$ 0,00' : formatCurrency(Number(it.amount) || 0)}
                        </td>
                        <td className={cn(cellPad, 'text-[6.2pt] font-semibold text-slate-700 whitespace-nowrap border-l border-slate-200')}>
                          {dateText}
                        </td>
                        <td className={cn(cellPad, 'text-[6.2pt] font-medium text-slate-700 border-l border-slate-200')}>
                          {waived ? 'Abono' : it.pix_id ? 'PIX' : it.payment_method || 'Dinheiro'}
                        </td>
                      </>
                    );
                  };
                  return (
                    <tr key={rowIdx} className="border-t border-slate-200 first:border-t-0">
                      {renderHalfCells(left, false)}
                      {renderHalfCells(right, true)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Linha de Resumo e Total */}
        <div className="flex items-center justify-between pt-[1mm]">
          <span className="text-[7.5pt] font-semibold text-slate-600">
            {sortedItems.length === 1
              ? '1 lançamento discriminado'
              : `${sortedItems.length} lançamentos discriminados`}
          </span>
          <span className="text-[8.5pt] font-bold text-slate-950">
            {meta.totalLabel} =&gt; {formatCurrency(totalAmount)}
          </span>
        </div>

        {/* Mensagem / Aviso */}
        {(includeMessage || finalMessage) && (
          <div className="border border-slate-300 rounded px-[3mm] py-[2mm] min-h-[13mm] flex flex-col justify-center bg-white">
            {finalMessage ? (
              <p className="text-[7.5pt] text-slate-600 leading-snug">{finalMessage}</p>
            ) : (
              <p className="text-[8pt] italic text-slate-400 text-center">&quot; PAZ E BEM &quot;</p>
            )}
          </div>
        )}
      </div>

      {/* Assinaturas e Rodapé Limpo (Sem Registro no Sistema / Dia e Hora) */}
      <div className="pt-[3mm] space-y-[2mm]">
        <div className="grid grid-cols-2 gap-[18mm] px-[8mm]">
          <div className="text-center">
            <div className="border-t border-slate-400 pt-[1mm]" />
            <p className="text-[6.8pt] font-bold text-slate-600 uppercase tracking-wider">
              ASSINATURA DO ALUNO
            </p>
          </div>
          <div className="text-center">
            <div className="border-t border-slate-400 pt-[1mm]" />
            <p className="text-[6.8pt] font-bold text-slate-600 uppercase tracking-wider">
              CARIMBO E ASSINATURA ESCOLA
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200/80 pt-[1.2mm] text-[6pt] text-slate-500 uppercase tracking-wide">
          <p className="truncate">{footerInfo}</p>
          <p className="shrink-0 font-bold text-slate-700">EMISSÃO: {issueDateText}</p>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        'unified-receipt-sheet bg-white text-slate-900 font-sans box-border flex flex-col',
        forPrint ? 'w-full h-[277mm]' : 'w-[210mm] min-h-[297mm] p-[10mm] shadow-md border border-slate-200 mx-auto'
      )}
    >
      {vias.map((viaLabel, idx) => (
        <React.Fragment key={viaLabel}>
          {idx === 1 && (
            <div className="h-[17mm] w-full flex items-center justify-center relative shrink-0">
              <div className="w-full border-t-[1.5px] border-dashed border-slate-400" />
              <span className="absolute bg-white px-[3mm] text-[7pt] font-bold text-slate-500 uppercase tracking-widest">
                ✂ CORTE AQUI
              </span>
            </div>
          )}
          {renderViaBlock(viaLabel)}
        </React.Fragment>
      ))}
    </div>
  );
};

interface ReceiptA4PreviewProps extends Omit<ReceiptDocumentSheetProps, 'forPrint'> {}

/**
 * Container responsivo que exibe a folha A4 exata (210mm x 297mm) em escala proporcional 1:1 dentro de modais.
 */
export const ReceiptA4Preview: React.FC<ReceiptA4PreviewProps> = (props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  // 210mm em 96dpi ≈ 793.7px; 297mm ≈ 1122.5px
  const SHEET_WIDTH_PX = 794;
  const SHEET_HEIGHT_PX = props.copies === 1 ? 560 : 1123;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const available = el.clientWidth;
      if (available > 0) {
        setScale(Math.min(1, available / SHEET_WIDTH_PX));
      }
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="w-full flex justify-center overflow-hidden">
      <div
        style={{
          width: `${SHEET_WIDTH_PX * scale}px`,
          height: `${SHEET_HEIGHT_PX * scale}px`
        }}
        className="relative shrink-0"
      >
        <div
          style={{
            width: `${SHEET_WIDTH_PX}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left'
          }}
        >
          <ReceiptDocumentSheet {...props} forPrint={false} />
        </div>
      </div>
    </div>
  );
};
