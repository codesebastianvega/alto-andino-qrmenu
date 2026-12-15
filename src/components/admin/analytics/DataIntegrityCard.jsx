import React from 'react';
import { Database, Users } from 'lucide-react';

export default function DataIntegrityCard({ integrityStats, allProducts = [], onOpenBulkEditor }) {
  const missingCosts = Number(integrityStats?.missingCosts || 0);
  const identifiedPct = Number(integrityStats?.identifiedPct || 0);
  const missingCostsPct = allProducts?.length > 0 ? (missingCosts / allProducts.length) * 100 : 0;

  // Si todo está sano, no ocupar espacio innecesario arriba de los KPIs
  if (missingCosts === 0 && identifiedPct >= 80) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {missingCosts > 0 && (
        <div className="flex-1 min-w-[280px] rounded-2xl bg-amber-50/90 border border-amber-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div className="flex items-center gap-2 min-w-0">
            <Database className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{missingCosts} plato{missingCosts === 1 ? '' : 's'} sin costo</strong> ({Math.round(missingCostsPct)}% de la carta). Sin costo, la rentabilidad real es incompleta.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenBulkEditor}
            className="px-3 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px] transition-colors cursor-pointer shrink-0"
          >
            Asignar costos
          </button>
        </div>
      )}

      {identifiedPct < 80 && (
        <div className="rounded-2xl bg-stone-50 border border-stone-200/90 px-4 py-2.5 flex items-center gap-2 text-xs text-stone-700">
          <Users className="w-4 h-4 text-stone-500 shrink-0" />
          <span>
            Identidad de clientes: <strong>{Math.round(identifiedPct)}%</strong> de los pedidos tienen teléfono/nombre registrado.
          </span>
        </div>
      )}
    </div>
  );
}
