import React from 'react';
import { Database, ExternalLink, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SYS_BTN } from '../lib/buttonStyles';
import { cn } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';

interface TreasurySchemaBannerProps {
  missingTables: string[];
  onRecheck?: () => void;
  isChecking?: boolean;
}

export function TreasurySchemaBanner({
  missingTables,
  onRecheck,
  isChecking = false
}: TreasurySchemaBannerProps) {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  if (!missingTables || missingTables.length === 0) return null;

  return (
    <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0 mt-0.5">
          <Database size={18} />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-amber-900">
            Tabelas da Tesouraria / Contabilidade pendentes no Supabase
          </h3>
          <p className="text-xs text-amber-800 leading-relaxed">
            As seguintes tabelas ainda não foram criadas ou carregadas no cache da API do Supabase:{' '}
            <span className="font-mono font-bold">{missingTables.join(', ')}</span>. Execute o{' '}
            <strong>Script de Correção</strong> (ou <strong>Script Mestre</strong>) em{' '}
            <strong>Configurações → Base de Dados &amp; SQL</strong> no SQL Editor do Supabase e clique em{' '}
            <strong>Verificar Novamente</strong>.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {onRecheck && (
          <button
            type="button"
            onClick={onRecheck}
            disabled={isChecking}
            className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.doc)}
          >
            <RefreshCw size={14} className={cn(isChecking && 'animate-spin')} />
            <span>Verificar Novamente</span>
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => navigate('/settings?tab=database&script=fix')}
            className={cn('px-3 py-1.5 text-xs font-bold', SYS_BTN.new)}
          >
            <ExternalLink size={14} />
            <span>Abrir Script SQL</span>
          </button>
        )}
      </div>
    </div>
  );
}
