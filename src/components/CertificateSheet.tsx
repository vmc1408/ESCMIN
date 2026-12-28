import React from 'react';
import type { InstitutionSettings } from '../types';
import { parseSafeDateOrNull } from '../lib/utils';
import { resolveOfficialDioceseName, resolveOfficialInstitutionName } from '../lib/institutionIdentity';

export interface CertificateSheetProps {
  type: string;
  studentName: string;
  courseName: string;
  issuanceDate: string;
  institution?: Partial<InstitutionSettings> | null;
  scale?: number;
  isInteractive?: boolean;
  className?: string;
}

const CERTIFICATE_SIGNATORIES = {
  director: 'Diretor(a) Acadêmico(a)',
  secretary: 'Secretário(a) Acadêmico(a)',
  coordinator: 'Coordenador(a) do Curso',
  bishop: 'Bispo Diocesano',
} as const;

export const formatCertificateLongDate = (dateString: string): string => {
  if (!dateString) return '';
  const dateStr = dateString.split('T')[0];
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const year = parts[0];
    const monthIndex = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const months = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
    ];
    if (months[monthIndex]) {
      return `${day < 10 ? '0' + day : day} de ${months[monthIndex]} de ${year}`;
    }
  }

  try {
    const date = parseSafeDateOrNull(dateString);
    return date ? date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : dateString;
  } catch {
    return dateString;
  }
};

export const isDiplomaCertificateType = (type: string): boolean => {
  return type === 'honra' || type === 'diploma';
};

export const getCertificateTypeLabel = (type: string): string => {
  if (isDiplomaCertificateType(type)) return 'Diploma';
  if (type === 'participação') return 'Participação';
  return 'Conclusão';
};

export const getCertificateTitle = (type: string): string => {
  if (type === 'participação') return 'CERTIFICADO DE PARTICIPAÇÃO';
  if (isDiplomaCertificateType(type)) return 'DIPLOMA';
  return 'CERTIFICADO DE CONCLUSÃO';
};

export const getCertificateBorderClassName = (type: string): string => {
  if (type === 'participação') {
    return 'border-[4px] border-black p-8 flex-1 flex flex-col justify-between box-border relative m-1';
  }
  if (isDiplomaCertificateType(type)) {
    return 'border-[6px] border-black p-8 flex-1 flex flex-col justify-between box-border relative m-1';
  }
  return 'border-[5px] border-double border-black p-8 flex-1 flex flex-col justify-between box-border relative m-1';
};

export const renderCertificateDecorations = (type: string) => {
  if (type === 'participação') {
    return (
      <>
        <div className="absolute inset-1.5 border border-black/40 pointer-events-none" />
        <div className="absolute inset-3 border border-black/15 pointer-events-none" />
        <div className="absolute top-4 left-4 w-8 h-8 border-t-[2px] border-l-[2px] border-black pointer-events-none" />
        <div className="absolute top-4 right-4 w-8 h-8 border-t-[2px] border-r-[2px] border-black pointer-events-none" />
        <div className="absolute bottom-4 left-4 w-8 h-8 border-b-[2px] border-l-[2px] border-black pointer-events-none" />
        <div className="absolute bottom-4 right-4 w-8 h-8 border-b-[2px] border-r-[2px] border-black pointer-events-none" />
      </>
    );
  }

  if (isDiplomaCertificateType(type)) {
    return (
      <>
        <div className="absolute inset-1 border-[2px] border-white pointer-events-none" />
        <div className="absolute inset-1.5 border border-black pointer-events-none" />
        <div className="absolute inset-3.5 border border-black/30 pointer-events-none" />
        <div className="absolute top-4 left-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute top-4 right-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute bottom-4 left-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
        <div className="absolute bottom-4 right-4 w-2.5 h-2.5 bg-black pointer-events-none rotate-45" />
      </>
    );
  }

  return (
    <>
      <div className="absolute inset-1 border border-black/30 pointer-events-none" />
      <div className="absolute inset-2.5 border border-black/10 pointer-events-none" />
      <div className="absolute top-3 left-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute top-3 left-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
      <div className="absolute top-3 right-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute top-3 right-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 left-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 left-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 right-3 w-5 h-[1px] bg-black/80 pointer-events-none" />
      <div className="absolute bottom-3 right-3 w-[1px] h-5 bg-black/80 pointer-events-none" />
    </>
  );
};

export const renderCertificateInnerContent = (
  type: string,
  studentName: string,
  courseName: string,
  issuanceDate: string,
  institution?: Partial<InstitutionSettings> | null
) => {
  const institutionName = resolveOfficialInstitutionName(institution);
  const institutionLocation = institution?.city_uf || 'Guarulhos/SP';

  if (type === 'participação') {
    return (
      <>
        <div className="my-[1mm] space-y-[4mm] flex-1 flex flex-col justify-center items-center text-center">
          <div className="flex items-center justify-center gap-6">
            <div className="h-[2px] w-14 bg-black/80" />
            <h1 className="text-3xl font-bold text-black tracking-[0.18em] uppercase font-display">
              CERTIFICADO DE PARTICIPAÇÃO
            </h1>
            <div className="h-[2px] w-14 bg-black/80" />
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-serif text-slate-800 px-6 text-center">
            A Diretoria e Coordenação Acadêmica da <strong className="text-black font-semibold font-serif italic">{institutionName}</strong> confere o presente título acadêmico e formativo a:
          </p>

          <div className="py-1.5 w-full flex justify-center">
            <h2 className="text-3xl font-bold uppercase tracking-widest text-slate-950 font-serif inline-block px-12 bg-slate-50/10 text-center">
              {studentName}
            </h2>
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-serif text-slate-800 px-6 text-center">
            por ter participado ativamente das sessões formativas, colóquios, palestras e atividades práticas integradas no programa pastoral de estudos de <strong className="text-black font-semibold italic">{courseName}</strong>.
          </p>

          <p className="text-sm max-w-4xl mx-auto leading-relaxed font-serif text-slate-600 px-6 pt-0.5 text-center italic">
            Comprovando digna dedicação intelectual e acadêmica compatível com as diretrizes da Diocese.
          </p>

          <p className="text-xs text-slate-900 font-bold uppercase tracking-[0.22em] mt-3 font-sans max-w-md mx-auto border-t border-slate-200 pt-2 text-center">
            {institutionLocation}, {formatCertificateLongDate(issuanceDate)}
          </p>
        </div>

        <div className="flex items-end justify-between px-12 mb-1.5 font-serif mt-3 w-full">
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-44 border-b border-black/50" />
            <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.secretary}</p>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-44 border-b border-black/50" />
            <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.coordinator}</p>
          </div>
        </div>
      </>
    );
  }

  if (isDiplomaCertificateType(type)) {
    return (
      <>
        <div className="my-[1mm] space-y-[4mm] flex-1 flex flex-col justify-center items-center text-center">
          <div className="flex items-center justify-center gap-6">
            <div className="h-[2px] w-14 bg-black/60" />
            <h1 className="text-3xl font-bold text-black tracking-[0.2em] uppercase font-display">
              DIPLOMA
            </h1>
            <div className="h-[2px] w-14 bg-black/60" />
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-serif text-slate-800 px-6 text-center">
            A Diretoria e Coordenação Acadêmica da <strong className="text-black font-semibold font-serif italic">{institutionName}</strong>, no cumprimento de suas atribuições ministeriais e teológicas, concede o diploma de mérito ao estudante:
          </p>

          <div className="py-1.5 w-full flex justify-center">
            <h2 className="text-3xl font-bold uppercase tracking-widest text-slate-950 font-serif inline-block px-12 bg-slate-50/10 text-center">
              {studentName}
            </h2>
          </div>

          <p className="text-base max-w-4xl mx-auto leading-relaxed font-serif text-slate-800 px-6 text-center">
            por haver concluído brilhantemente os estudos teológicos do curso de <strong className="text-black font-semibold italic">{courseName}</strong>, demonstrando elevada idoneidade pastoral, dedicação acadêmica, senso crítico e testemunho cristão exemplar.
          </p>

          <p className="text-xs text-slate-600 font-bold uppercase tracking-[0.22em] mt-3 font-sans max-w-md mx-auto text-center border-t border-slate-100 pt-1.5">
            {institutionLocation}, {formatCertificateLongDate(issuanceDate)}
          </p>
        </div>

        <div className="flex items-end justify-between px-12 mb-1.5 font-serif mt-3 w-full">
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-44 border-b border-black/50" />
            <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.director}</p>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-44 border-b border-black/50" />
            <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.secretary}</p>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-44 border-b border-black/50" />
            <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.bishop}</p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="my-[1mm] space-y-[4mm] flex-1 flex flex-col justify-center items-center text-center font-serif text-slate-900">
        <div className="flex items-center justify-center gap-6">
          <div className="h-[2px] w-14 bg-black/70" />
          <h1 className="text-3xl font-bold text-black tracking-[0.18em] uppercase font-display">
            CERTIFICADO DE CONCLUSÃO
          </h1>
          <div className="h-[2px] w-14 bg-black/70" />
        </div>

        <p className="text-base max-w-4xl mx-auto leading-relaxed font-serif text-slate-800 px-6 text-center">
          A <strong className="text-black font-semibold font-serif italic">{institutionName}</strong> certifica que o(a) estudante:
        </p>

        <div className="py-1.5 w-full flex justify-center">
          <h2 className="text-3xl font-bold uppercase tracking-widest text-slate-950 font-serif inline-block px-12 bg-slate-50/10 text-center">
            {studentName}
          </h2>
        </div>

        <p className="text-base max-w-4xl mx-auto leading-relaxed font-serif text-slate-800 px-6 text-center">
          concluiu com êxito o Curso de <strong className="text-black font-semibold italic">{courseName}</strong>, tendo cumprido satisfatoriamente todas as exigências acadêmicas e formativas previstas no programa de estudos.
        </p>

        <p className="text-sm max-w-4xl mx-auto leading-relaxed font-serif text-slate-600 px-6 text-center">
          Conferimos o presente Certificado de Conclusão para que produza os efeitos educacionais e institucionais cabíveis.
        </p>

        <p className="text-xs text-slate-900 font-bold uppercase tracking-[0.22em] mt-3 font-sans max-w-md mx-auto border-t border-slate-100 pt-2 text-center">
          {institutionLocation}, {formatCertificateLongDate(issuanceDate)}
        </p>
      </div>

      <div className="flex items-end justify-between px-12 mb-1.5 font-serif mt-3 w-full">
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-44 border-b border-black/50" />
          <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.director}</p>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-44 border-b border-black/50" />
          <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.secretary}</p>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-44 border-b border-black/50" />
          <p className="text-[10.5px] font-medium italic text-slate-600 tracking-wide text-center leading-none">{CERTIFICATE_SIGNATORIES.bishop}</p>
        </div>
      </div>
    </>
  );
};

export const CertificateSheet: React.FC<CertificateSheetProps> = ({
  type,
  studentName,
  courseName,
  issuanceDate,
  institution,
  scale = 1.1338,
  isInteractive = false,
  className = '',
}) => {
  return (
    <div
      className={`certificate-sheet absolute left-0 top-0 bg-white text-black font-serif flex flex-col justify-between p-[10mm] text-center box-border ${
        isInteractive ? '' : 'select-none pointer-events-none'
      } ${className}`}
      style={{
        width: '990px',
        height: '700px',
        transform: `scale(${scale})`,
        transformOrigin: 'top left',
      }}
    >
      <div className={getCertificateBorderClassName(type)}>
        {renderCertificateDecorations(type)}

        <div className="flex items-center justify-center gap-6 mt-2 relative">
          {institution?.logo_url && (
            <img
              src={institution.logo_url}
              alt="Logo"
              className="h-24 w-24 object-contain"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="text-left space-y-0.5">
            <p className="text-[11px] font-sans font-extrabold uppercase tracking-[0.26em] text-slate-600 leading-tight">
              {resolveOfficialDioceseName(institution)}
            </p>
            <h2 className="text-2xl font-black uppercase tracking-[0.2em] text-black font-sans leading-tight">
              {resolveOfficialInstitutionName(institution).toUpperCase()}
            </h2>
            <p className="text-xs font-sans font-bold uppercase text-amber-600 tracking-[0.15em] mt-1">
              {institution?.subtitle || 'PASTORAL E REGISTRO ACADÊMICO'}
            </p>
          </div>
        </div>

        {renderCertificateInnerContent(
          type,
          studentName,
          courseName,
          issuanceDate,
          institution
        )}
      </div>
    </div>
  );
};
