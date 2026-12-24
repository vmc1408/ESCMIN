import React from 'react';
import { Database } from 'lucide-react';
import { BackupSection } from '../components/BackupSection';
import { PageHeader } from '../components/PageHeader';

export function BackupPage() {
  return (
    <div className="w-full flex flex-col lg:h-[calc(100vh-6rem)] lg:overflow-hidden pb-4 lg:pb-0">
      <div className="shrink-0">
        <PageHeader
          title="Backup & Restauração"
          description="Cópias de Segurança, Restauração Seletiva e Sincronização de Dados"
          icon={Database}
        />
      </div>

      <div className="flex-1 min-h-0 flex flex-col">
        <BackupSection />
      </div>
    </div>
  );
}
