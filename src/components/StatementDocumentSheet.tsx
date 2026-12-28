import React, { useEffect, useRef, useState } from 'react';
import { Class, Contribution, Student } from '../types';
import { DEFAULT_LOGO } from '../lib/default-logo';
import { FooterWhatsAppIcon } from './print/StandardPrintLayout';
import { isReceiptItemWaived, resolveReceiptDioceseLine } from '../lib/receiptPdf';
import { resolveOfficialInstitutionName } from '../lib/institutionIdentity';
import {
  cn,
  formatCurrency,
  formatRegistrationNumber,
  formatStudentDisplayName,
  getInactiveStudentTag,
  isInstitutionPhoneWhatsapp,
  isStudentActive,
  safeFormat
} from '../lib/utils';

const STATEMENT_MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export interface StatementDocumentSheetProps {
  student: Student;
  studentClass?: Class | null;
  institution?: any;
  year: number;
  contributions: Contribution[];
  expectedMonths: number[];
  facultativeMonths?: number[];
  forPrint?: boolean;
}

/**
 * Folha A4 Retrato (210mm x 297mm) para o Extrato Anual de Contribuições.
 * Usada como fonte única tanto na pré-visualização em modal quanto na impressão nativa (#printable-statement-portal).
 */
export const StatementDocumentSheet: React.FC<StatementDocumentSheetProps> = ({
  student,
  studentClass,
  institution,
  year,
  contributions,
  expectedMonths,
  facultativeMonths = [],
  forPrint = false
}) => {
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
    : student.course || 'Não informada';

  const unpaidExpected = expectedMonths.filter(m => !contributions.some(c => c.reference_month === m));
  const situationText = !isStudentActive(student)
    ? `Histórico (${getInactiveStudentTag(student) || 'Inativo'})`
    : unpaidExpected.length === 0
      ? 'Regularizado'
      : 'Em Aberto';

  const totalAmount = contributions.reduce((acc, c) => {
    return acc + (isReceiptItemWaived(c) ? 0 : Number(c.amount) || 0);
  }, 0);

  const issueDateText = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(new Date());

  const showEnrollmentRow = expectedMonths.includes(0) || contributions.some(c => c.reference_month === 0);
  const enrollmentContrib = contributions.find(c => c.reference_month === 0);
  const enrollmentExpected = expectedMonths.includes(0);
  const enrollmentWaived = isReceiptItemWaived(enrollmentContrib);

  return (
    <div
      className={cn(
        'unified-statement-sheet bg-white text-slate-900 font-sans box-border flex flex-col justify-between',
        forPrint
          ? 'w-full min-h-[275mm]'
          : 'w-[210mm] min-h-[297mm] px-[15mm] pt-[12mm] pb-[10mm] shadow-md border border-slate-200 mx-auto'
      )}
    >
      <div>
        {/* Cabeçalho Institucional Padronizado */}
        <div className="flex items-center gap-[4.5mm] pb-[3mm] mb-[4.5mm] border-b-[1.5px] border-slate-900">
          <div className="w-[19mm] h-[19mm] shrink-0 flex items-center justify-center">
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
            <p className="text-[8pt] font-bold tracking-[0.14em] text-slate-600 uppercase">
              {dioceseLine}
            </p>
            <h1 className="text-[14pt] font-black text-slate-950 uppercase tracking-tight leading-[1.12] mt-[0.5mm]">
              {instName}
            </h1>
            {instSubtitle && (
              <p className="text-[9pt] font-bold text-slate-600 uppercase tracking-wide mt-[0.5mm]">
                {instSubtitle}
              </p>
            )}
            {contactParts.length > 0 && (
              <p className="text-[7.2pt] font-medium text-slate-500 mt-[0.8mm]">
                {contactParts.join('  |  ')}
              </p>
            )}
          </div>
        </div>

        {/* Título do Extrato */}
        <h2 className="text-[11.5pt] font-black text-center text-slate-950 uppercase tracking-[0.08em] mb-[3.5mm]">
          EXTRATO ANUAL DE CONTRIBUIÇÕES - {year}
        </h2>

        {/* Bloco Dados do Aluno + Período */}
        <div className="bg-slate-50 border border-slate-200 rounded px-[4mm] py-[3mm] mb-[4.5mm] grid grid-cols-12 gap-[4mm]">
          <div className="col-span-7 min-w-0 space-y-[0.8mm]">
            <p className="text-[7pt] font-bold text-slate-500 uppercase tracking-wider leading-none">
              DADOS DO ALUNO
            </p>
            <p className="text-[9.5pt] font-black text-slate-950 uppercase truncate leading-tight">
              {formatStudentDisplayName(student, true)}
            </p>
            <p className="text-[8pt] text-slate-600 font-medium leading-tight">
              Matrícula: <span className="font-bold text-slate-800">{formatRegistrationNumber(student.registration_number, 'Não Informada')}</span>
            </p>
            <p className="text-[8pt] text-slate-600 font-medium truncate leading-tight">
              Turma: <span className="font-bold text-slate-800">{turmaLabel}</span>
            </p>
          </div>
          <div className="col-span-5 min-w-0 text-right space-y-[0.8mm]">
            <p className="text-[7pt] font-bold text-slate-500 uppercase tracking-wider leading-none">
              PERÍODO DE REFERÊNCIA
            </p>
            <p className="text-[9.5pt] font-black text-slate-950 leading-tight">
              Janeiro a Dezembro de {year}
            </p>
            <p className="text-[8pt] text-slate-600 font-medium leading-tight">
              Situação:{' '}
              <span
                className={cn(
                  'font-bold',
                  !isStudentActive(student)
                    ? 'text-slate-700'
                    : unpaidExpected.length === 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                )}
              >
                {situationText}
              </span>
            </p>
          </div>
        </div>

        {/* Tabela Completa de Meses */}
        <div className="border border-slate-300 rounded overflow-hidden">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#00174b] text-white">
                <th className="py-[2.2mm] px-[3mm] text-left text-[7.8pt] font-bold uppercase tracking-wider">
                  Mês de Referência
                </th>
                <th className="py-[2.2mm] px-[3mm] text-right text-[7.8pt] font-bold uppercase tracking-wider border-l border-white/15">
                  Valor Recebido
                </th>
                <th className="py-[2.2mm] px-[3mm] text-center text-[7.8pt] font-bold uppercase tracking-wider border-l border-white/15">
                  Data do Pagamento
                </th>
                <th className="py-[2.2mm] px-[3mm] text-center text-[7.8pt] font-bold uppercase tracking-wider border-l border-white/15">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {showEnrollmentRow && (
                <tr className="bg-blue-50/40">
                  <td className="py-[1.9mm] px-[3mm] text-[8.2pt] font-black text-blue-950 uppercase">
                    Taxa de Matrícula (Início de Curso)
                  </td>
                  <td className="py-[1.9mm] px-[3mm] text-[8.2pt] font-bold text-slate-900 text-right border-l border-slate-200">
                    {enrollmentContrib
                      ? enrollmentWaived
                        ? 'R$ 0,00'
                        : formatCurrency(enrollmentContrib.amount)
                      : '---'}
                  </td>
                  <td className="py-[1.9mm] px-[3mm] text-[8.2pt] font-medium text-slate-600 text-center border-l border-slate-200">
                    {enrollmentContrib ? safeFormat(enrollmentContrib.payment_date, 'dd/MM/yyyy') : '---'}
                  </td>
                  <td className="py-[1.9mm] px-[3mm] text-[7.5pt] font-black uppercase text-center border-l border-slate-200">
                    {enrollmentContrib ? (
                      enrollmentWaived ? (
                        <span className="text-[#00174b]">ABONADA</span>
                      ) : (
                        <span className="text-emerald-700">PAGO / LIQUIDADO</span>
                      )
                    ) : enrollmentExpected ? (
                      <span className="text-rose-600">PENDENTE</span>
                    ) : (
                      <span className="text-slate-400 italic font-medium">DISPENSADO</span>
                    )}
                  </td>
                </tr>
              )}

              {STATEMENT_MONTHS.map((month, idx) => {
                const monthNum = idx + 1;
                const contrib = contributions.find(c => c.reference_month === monthNum);
                const isExpected = expectedMonths.includes(monthNum);
                const isWaived = isReceiptItemWaived(contrib);
                const isFacultative = facultativeMonths.includes(monthNum);

                return (
                  <tr key={month} className="even:bg-slate-50/60">
                    <td className="py-[1.8mm] px-[3mm] text-[8.2pt] font-bold text-slate-800 uppercase">
                      {month} {isFacultative && !contrib ? <span className="text-[7pt] font-medium text-slate-500 normal-case">(Facultativo)</span> : ''}
                    </td>
                    <td className="py-[1.8mm] px-[3mm] text-[8.2pt] font-bold text-slate-900 text-right border-l border-slate-200">
                      {contrib ? (isWaived ? 'R$ 0,00' : formatCurrency(contrib.amount)) : '---'}
                    </td>
                    <td className="py-[1.8mm] px-[3mm] text-[8.2pt] font-medium text-slate-600 text-center border-l border-slate-200">
                      {contrib ? safeFormat(contrib.payment_date, 'dd/MM/yyyy') : '---'}
                    </td>
                    <td className="py-[1.8mm] px-[3mm] text-[7.5pt] font-black uppercase text-center border-l border-slate-200">
                      {contrib ? (
                        isWaived ? (
                          <span className="text-[#00174b]">ABONADO</span>
                        ) : (
                          <span className="text-emerald-700">PAGO / LIQUIDADO</span>
                        )
                      ) : isExpected ? (
                        <span className="text-rose-600">PENDENTE</span>
                      ) : isFacultative ? (
                        <span className="text-amber-700">FACULTATIVO</span>
                      ) : (
                        <span className="text-slate-400 italic font-medium">DISPENSADO</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t-[1.5px] border-slate-900 font-black">
                <td className="py-[2.5mm] px-[3mm] text-[8.5pt] text-slate-950 uppercase">
                  Total Geral do Período
                </td>
                <td className="py-[2.5mm] px-[3mm] text-[10pt] text-slate-950 text-right border-l border-slate-300">
                  {formatCurrency(totalAmount)}
                </td>
                <td colSpan={2} className="border-l border-slate-300"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Rodapé Institucional */}
      <div className="mt-[6mm] border-t border-slate-300 pt-[3mm] flex justify-between items-start gap-[6mm] text-[7pt] text-slate-600">
        <div className="flex-1 space-y-[0.8mm]">
          {institution?.address && (
            <p className="font-semibold text-slate-800 leading-tight">{institution.address}</p>
          )}
          {(institution?.cep || institution?.city_uf) && (
            <p className="leading-tight">
              {institution?.cep ? `CEP: ${institution.cep}` : ''}
              {institution?.cep && institution?.city_uf ? ' - ' : ''}
              {institution?.city_uf || ''}
            </p>
          )}
          {institution?.phone && (
            <p className="leading-tight font-semibold text-slate-700 inline-flex items-center gap-1">
              <span>Telefone: {institution.phone}</span>
              {isInstitutionPhoneWhatsapp(institution) && (
                <FooterWhatsAppIcon className="w-[9.5px] h-[9.5px]" />
              )}
            </p>
          )}
        </div>
        <div className="text-right max-w-[85mm] space-y-[0.8mm] leading-tight">
          {institution?.secretary && (
            <>
              <p className="font-bold text-slate-800 uppercase">ATENDIMENTO SECRETARIA:</p>
              <p className="whitespace-pre-line lowercase">{institution.secretary}</p>
            </>
          )}
          {institution?.email && (
            <p className="lowercase font-medium text-slate-700">{institution.email.toLowerCase()}</p>
          )}
          <p className="font-bold text-slate-800 uppercase pt-[0.8mm]">Emissão: {issueDateText}</p>
        </div>
      </div>
    </div>
  );
};

interface StatementA4PreviewProps extends Omit<StatementDocumentSheetProps, 'forPrint'> {}

/**
 * Container responsivo que exibe a folha A4 do extrato em escala proporcional 1:1 dentro de modais.
 */
export const StatementA4Preview: React.FC<StatementA4PreviewProps> = (props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  const SHEET_WIDTH_PX = 794;
  const SHEET_HEIGHT_PX = 1123;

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
          <StatementDocumentSheet {...props} forPrint={false} />
        </div>
      </div>
    </div>
  );
};
