import React from 'react';
import { Zap, TrendingUp, Database, Users, Flame } from 'lucide-react';
import { TabButton } from './AnalyticsCommon';

export default function AnalyticsHeader({
  dateRange,
  setDateRange,
  activeTab,
  setActiveTab
}) {
  return (
    <div className="space-y-4">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight">
            Inteligencia & Analítica
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Ventas, rentabilidad por plato, tiempos de operación, clientes y tráfico del menú.
          </p>
        </div>

        <div className="inline-flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200/80 self-start sm:self-auto">
          {[
            { id: 'today', label: 'Hoy' },
            { id: '7d', label: '7D' },
            { id: '30d', label: '30D' },
            { id: 'all', label: 'Total' }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDateRange(t.id)}
              className={`px-3.5 py-1.5 rounded-lg font-black text-xs transition-all cursor-pointer ${
                dateRange === t.id
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className="flex flex-row overflow-x-auto no-scrollbar flex-nowrap gap-2 pb-3 border-b border-stone-200/80">
        <TabButton active={activeTab === 'resumen'} onClick={() => setActiveTab('resumen')} icon={Zap} label="Resumen" />
        <TabButton active={activeTab === 'analitica'} onClick={() => setActiveTab('analitica')} icon={TrendingUp} label="Rentabilidad & BCG" />
        <TabButton active={activeTab === 'operaciones'} onClick={() => setActiveTab('operaciones')} icon={Database} label="Pedidos (Log)" />
        <TabButton active={activeTab === 'crm'} onClick={() => setActiveTab('crm')} icon={Users} label="Clientes (CRM)" />
        <TabButton active={activeTab === 'heatmaps'} onClick={() => setActiveTab('heatmaps')} icon={Flame} label="Tráfico & QRs" />
      </div>
    </div>
  );
}
