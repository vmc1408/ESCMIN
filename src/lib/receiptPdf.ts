import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Class, Contribution, Student } from '../types';
import { formatContributionMonth } from './contributionRules';
import { resolveOfficialInstitutionName } from './institutionIdentity';
import {
  formatCurrency,
  formatDateForDisplay,
  formatRegistrationNumber,
  formatStudentDisplayName,
  safeFormat
} from './utils';

export type ReceiptKind = 'enrollment' | 'monthly' | 'mixed';

export interface ReceiptItemInput {
  id?: string;
  reference_month: number;
  reference_year: number;
  amount: number;
  payment_date?: string | null;
  payment_method?: string | null;
  origin?: string | null;
  origin_bank?: string | null;
  pix_id?: string | null;
  observations?: string | null;
  is_waived?: boolean;
  status?: string | null;
}

export interface ReceiptClassification {
  kind: ReceiptKind;
  title: string;
  modalTitle: string;
  badgeLabel: string;
  totalLabel: string;
  messageLabel: string;
  isMulti: boolean;
}

export function isReceiptItemWaived(item: ReceiptItemInput | any): boolean {
  if (!item) return false;
  return Boolean(
    item.is_waived === true ||
    item.payment_method === 'Abono' ||
    item.status === 'abonado' ||
    (typeof item.observations === 'string' && item.observations.startsWith('[ABONO]'))
  );
}

export function classifyReceiptItems(items: ReceiptItemInput[]): ReceiptClassification {
  const safeItems = items || [];
  const hasEnrollment = safeItems.some(i => Number(i.reference_month) === 0);
  const hasMonthly = safeItems.some(i => Number(i.reference_month) > 0);
  const isMulti = safeItems.length > 1;

  if (hasEnrollment && hasMonthly) {
    return {
      kind: 'mixed',
      title: 'RECIBO DE MATRÍCULA E CONTRIBUIÇÃO MENSAL',
      modalTitle: 'Recibo de Matrícula e Contribuição Mensal',
      badgeLabel: 'Matrícula e Mensalidades',
      totalLabel: 'TOTAL DAS CONTRIBUIÇÕES',
      messageLabel: 'MENSAGEM / AVISO DE RECIBO',
      isMulti
    };
  }

  if (hasEnrollment) {
    return {
      kind: 'enrollment',
      title: 'RECIBO DE MATRÍCULA',
      modalTitle: 'Recibo de Matrícula',
      badgeLabel: 'Taxa de Matrícula',
      totalLabel: 'TOTAL DA MATRÍCULA',
      messageLabel: 'MENSAGEM / AVISO DE MATRÍCULA',
      isMulti
    };
  }

  return {
    kind: 'monthly',
    title: isMulti ? 'RECIBO DE CONTRIBUIÇÃO MENSAL (MÚLTIPLO)' : 'RECIBO DE CONTRIBUIÇÃO MENSAL',
    modalTitle: 'Recibo de Contribuição Mensal',
    badgeLabel: isMulti ? 'Contribuições Mensais' : 'Contribuição Mensal',
    totalLabel: 'TOTAL DAS CONTRIBUIÇÕES',
    messageLabel: 'MENSAGEM / AVISO DE RECIBO',
    isMulti
  };
}

export function sanitizeEnrollmentReceiptMessage(rawMessage?: string | null): string {
  const fallback =
    'Valor recebido com gratidão para o apoio à missão educativa da escola e desenvolvimento dos alunos.';
  const base = (rawMessage || fallback).trim();
  return base
    .replace(/para a formação teológica e espiritual\.?/gi, '')
    .replace(/Deus lhe recompense pela generosidade e confiança\.?/gi, '')
    .replace(/Contribuição recebida/gi, 'Valor recebido')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveReceiptDioceseLine(institution?: any): string {
  const cityUf = String(institution?.city_uf || '').trim();
  if (cityUf) {
    const city = cityUf.split('/')[0].trim().toUpperCase();
    if (city) return `DIOCESE DE ${city}`;
  }
  return 'DIOCESE DE GUARULHOS';
}

export function formatReceiptPaymentMethod(item: ReceiptItemInput): string {
  if (isReceiptItemWaived(item)) {
    return 'Abono (Isenção Concedida)';
  }
  const baseMethod = item.pix_id ? 'PIX (Importado)' : (item.payment_method || 'Dinheiro');
  const originTag = item.origin || item.origin_bank;
  return originTag ? `${baseMethod} (${originTag})` : baseMethod;
}

export function resolveReceiptSummaryDate(items: ReceiptItemInput[]): string {
  const dated = items
    .map(i => i.payment_date)
    .filter((d): d is string => Boolean(d));
  if (dated.length === 0) return '---';
  const uniqueFormatted = Array.from(
    new Set(dated.map(d => (d.includes('-') ? formatDateForDisplay(d) : safeFormat(d, 'dd/MM/yyyy'))))
  ).filter(Boolean);
  if (uniqueFormatted.length === 1) return uniqueFormatted[0];
  return uniqueFormatted.slice(0, 3).join(', ') + (uniqueFormatted.length > 3 ? '...' : '');
}

export interface DownloadReceiptPdfParams {
  student: Student;
  studentClass?: Class | null;
  institution?: any;
  items: ReceiptItemInput[] | Contribution[];
  copies?: 1 | 2;
  includeMessage?: boolean;
  receiptNumber?: string;
}

export function downloadContributionReceiptPdf({
  student,
  studentClass,
  institution,
  items,
  copies = 2,
  includeMessage = true,
  receiptNumber
}: DownloadReceiptPdfParams): void {
  const sortedItems = [...items].sort((a, b) => {
    if (Number(a.reference_year) !== Number(b.reference_year)) {
      return Number(a.reference_year) - Number(b.reference_year);
    }
    return Number(a.reference_month) - Number(b.reference_month);
  });

  if (sortedItems.length === 0) return;

  const meta = classifyReceiptItems(sortedItems);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.width;
  const margin = 15;
  const centerX = pageWidth / 2;

  const instName = resolveOfficialInstitutionName(institution).toUpperCase();
  const instSubtitle = (institution?.subtitle || '').toUpperCase();
  const dioceseLine = resolveReceiptDioceseLine(institution);
  const contactInfo = [
    institution?.phone ? `TEL: ${institution.phone}` : '',
    institution?.email ? `EMAIL: ${institution.email.toLowerCase()}` : ''
  ]
    .filter(Boolean)
    .join('  |  ');

  const turmaLabel = studentClass
    ? `${studentClass.code ? `${studentClass.code} - ` : ''}${studentClass.name}`
    : student.course || '---';

  const drawSection = (startY: number, viaLabel: string) => {
    let logoWidth = 0;
    if (institution?.logo_url) {
      try {
        doc.addImage(institution.logo_url, 'auto', margin, startY, 17, 17);
        logoWidth = 21;
      } catch {
        // Ignore broken image formats safely
      }
    }

    const textStartX = margin + logoWidth;

    doc.setTextColor(71, 85, 105);
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.text(dioceseLine, textStartX, startY + 3.5);

    doc.setTextColor(0, 0, 0);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(instName, textStartX, startY + 9);

    if (instSubtitle) {
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(instSubtitle, textStartX, startY + 13);
    }

    if (contactInfo) {
      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(contactInfo, textStartX, startY + (instSubtitle ? 17 : 13.5));
    }

    // Divider
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.line(margin, startY + 19.5, pageWidth - margin, startY + 19.5);

    // Title & Via Label (horizontal)
    if (receiptNumber && meta.kind === 'enrollment') {
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text(`Nº ${receiptNumber}`, margin, startY + 25.5);
    }

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text(meta.title, centerX, startY + 25.5, { align: 'center' });

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(viaLabel, pageWidth - margin, startY + 25.5, { align: 'right' });

    // Student & Class Bar
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.rect(margin, startY + 28, pageWidth - margin * 2, 11.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('MATRÍCULA / ALUNO(A)', margin + 3, startY + 32.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const studentText = `${formatRegistrationNumber(student.registration_number, '---')} - ${formatStudentDisplayName(student, true).toUpperCase()}`;
    doc.text(studentText, margin + 3, startY + 37, { maxWidth: 110 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('TURMA / CURSO', pageWidth - margin - 58, startY + 32.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(turmaLabel, pageWidth - margin - 58, startY + 37, { maxWidth: 55 });

    // Items Table
    const formatItemDate = (item: ReceiptItemInput) =>
      item.payment_date
        ? item.payment_date.includes('-')
          ? formatDateForDisplay(item.payment_date)
          : safeFormat(item.payment_date, 'dd/MM/yyyy')
        : '---';

    const isCompactMulti = sortedItems.length > 4;
    if (!isCompactMulti) {
      const bodyRows = sortedItems.map(item => {
        const waived = isReceiptItemWaived(item);
        const periodLabel = `${formatContributionMonth(Number(item.reference_month), false)} / ${item.reference_year}`;
        const amountLabel = waived ? 'R$ 0,00' : formatCurrency(Number(item.amount) || 0);
        const dateLabel = formatItemDate(item);
        const methodLabel = formatReceiptPaymentMethod(item);
        return [periodLabel, amountLabel, dateLabel, methodLabel];
      });

      autoTable(doc, {
        startY: startY + 42,
        head: [['Mês / Ano Referência', 'Valor', 'Data Pagto.', 'Meio de Pagamento / Origem']],
        body: bodyRows,
        theme: 'grid',
        styles: {
          fontSize: sortedItems.length <= 2 ? 8 : 7,
          cellPadding: sortedItems.length <= 2 ? 2.6 : 1.6,
          halign: 'center',
          textColor: [15, 23, 42]
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [30, 41, 59],
          fontStyle: 'bold'
        },
        margin: { left: margin, right: margin }
      });
    } else {
      const tableRows: any[][] = [];
      for (let i = 0; i < sortedItems.length; i += 2) {
        const row: string[] = [];
        for (let j = 0; j < 2; j++) {
          const item = sortedItems[i + j];
          if (item) {
            const waived = isReceiptItemWaived(item);
            row.push(`${formatContributionMonth(Number(item.reference_month), true)} / ${item.reference_year}`);
            row.push(waived ? 'R$ 0,00' : formatCurrency(Number(item.amount) || 0));
            row.push(formatItemDate(item));
            row.push(waived ? 'Abono' : item.pix_id ? 'PIX' : item.payment_method || 'Dinheiro');
          } else {
            row.push('', '', '', '');
          }
        }
        tableRows.push(row);
      }

      autoTable(doc, {
        startY: startY + 42,
        head: [['Mês/Ano', 'Valor', 'Data Pagto.', 'Meio', 'Mês/Ano', 'Valor', 'Data Pagto.', 'Meio']],
        body: tableRows,
        theme: 'grid',
        styles: {
          fontSize: 5.8,
          cellPadding: 1.0,
          halign: 'center',
          overflow: 'ellipsize',
          textColor: [15, 23, 42]
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [30, 41, 59],
          fontStyle: 'bold'
        },
        columnStyles: {
          0: { cellWidth: 22 },
          1: { cellWidth: 20 },
          2: { cellWidth: 22 },
          3: { cellWidth: 26 },
          4: { cellWidth: 22 },
          5: { cellWidth: 20 },
          6: { cellWidth: 22 },
          7: { cellWidth: 26 }
        },
        margin: { left: margin, right: margin }
      });
    }

    const afterTableY = (doc as any).lastAutoTable.finalY + 4;
    const totalAmount = sortedItems.reduce((acc, item) => {
      return acc + (isReceiptItemWaived(item) ? 0 : Number(item.amount) || 0);
    }, 0);

    const countLabel =
      sortedItems.length === 1
        ? '1 lançamento discriminado'
        : `${sortedItems.length} lançamentos discriminados`;
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(countLabel, margin, afterTableY + 4);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${meta.totalLabel} => ${formatCurrency(totalAmount)}`, pageWidth - margin, afterTableY + 4, {
      align: 'right'
    });

    // Observations / Message box
    const boxY = afterTableY + 8;
    const rawNonWaivedObs = sortedItems
      .filter(i => !isReceiptItemWaived(i))
      .map(i => i.observations)
      .filter(Boolean)
      .join(' • ');

    const instMsg =
      meta.kind === 'enrollment'
        ? sanitizeEnrollmentReceiptMessage(institution?.enrollment_receipt_message || institution?.receipt_message)
        : institution?.receipt_message || '';

    const finalMsg = includeMessage
      ? [rawNonWaivedObs, instMsg].filter(Boolean).join(' • ')
      : rawNonWaivedObs;

    if (includeMessage || finalMsg) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(margin, boxY, pageWidth - margin * 2, 16);

      if (finalMsg) {
        doc.setFontSize(7);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        const lines = doc.splitTextToSize(finalMsg, pageWidth - margin * 2 - 8);
        doc.text(lines.slice(0, 3), margin + 4, boxY + 5.5);
      } else {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text('" PAZ E BEM "', centerX, boxY + 9.5, { align: 'center' });
      }
    }

    // Signatures anchored consistently inside each half-sheet
    const sigY = startY + 115;
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.line(margin + 10, sigY, margin + 72, sigY);
    doc.line(pageWidth - margin - 72, sigY, pageWidth - margin - 10, sigY);

    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text('ASSINATURA DO ALUNO', margin + 41, sigY + 3.5, { align: 'center' });
    doc.text('CARIMBO E ASSINATURA ESCOLA', pageWidth - margin - 41, sigY + 3.5, { align: 'center' });

    // Rodapé institucional (à esquerda) + Data de emissão sem horário (à direita)
    const footerInfo = [instName, institution?.address].filter(Boolean).join(' • ');
    const issueDateText = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date());
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, sigY + 5.5, pageWidth - margin, sigY + 5.5);
    doc.setFontSize(5.8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(footerInfo, margin, sigY + 8.8, { maxWidth: pageWidth - margin * 2 - 38 });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text(`EMISSÃO: ${issueDateText}`, pageWidth - margin, sigY + 8.8, { align: 'right' });
  };

  if (copies === 1) {
    drawSection(10, 'VIA ÚNICA');
  } else {
    drawSection(10, 'VIA - ESCOLA');
    doc.setLineWidth(0.35);
    doc.setDrawColor(148, 163, 184);
    (doc as any).setLineDash([2, 2]);
    doc.line(0, 148.5, pageWidth, 148.5);
    (doc as any).setLineDash([]);
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.setFillColor(255, 255, 255);
    doc.rect(centerX - 14, 146.3, 28, 4.4, 'F');
    doc.text('CORTE AQUI', centerX, 149.2, { align: 'center' });
    drawSection(157, 'VIA - ALUNO');
  }

  const safeName = student.name.replace(/\s+/g, '_');
  const fileName =
    meta.kind === 'enrollment'
      ? `Recibo_Matricula_${safeName}_${sortedItems[0].reference_year}.pdf`
      : meta.isMulti
        ? `Recibo_Mensal_Multiplo_${safeName}.pdf`
        : `Recibo_Mensal_${safeName}_${sortedItems[0].reference_month}.pdf`;

  doc.save(fileName);
}
