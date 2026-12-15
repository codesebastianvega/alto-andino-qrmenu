import React from 'react';
import { Plus, Edit2, Trash2, Calculator, ArrowRight } from 'lucide-react';

export default function FinancePocketsGrid({
  accounts = [],
  cashOnHand = 0,
  platformPockets = [],
  onOpenPlatforms = null,
  onNewPocket,
  onEditPocket,
  onDeletePocket,
  onCountCash,
}) {
  const totalPlatformsGross = (platformPockets || []).reduce(
    (s, p) => s + (Number(p.pendingGrossTotal) || 0),
    0
  );
  const totalPlatformsPending = (platformPockets || []).reduce(
    (s, p) => s + (Number(p.pendingNetTotal) || 0),
    0
  );
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-black uppercase text-gray-800 tracking-wider">
            Balances por Bolsillo & Cuentas
          </h2>
          <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
            {accounts.length} cuentas
          </span>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <span className="text-xs text-gray-500 font-medium hidden sm:inline">
            Suma real disponible: $ {cashOnHand.toLocaleString('es-CO')}
          </span>
          {onCountCash && (
            <button
              onClick={onCountCash}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-xs transition-colors cursor-pointer"
              title="Contar billetes y monedas de Colombia para cuadre o arqueo"
            >
              <Calculator size={14} /> Contar Efectivo (Billetes/Monedas)
            </button>
          )}
          <button
            onClick={onNewPocket}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white font-black text-xs shadow-xs transition-colors cursor-pointer"
          >
            <Plus size={14} /> Nuevo Bolsillo
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {accounts.map(acc => {
          const isCash = acc.type === 'cash';
          const isNequi = acc.name.toLowerCase().includes('nequi');
          const isDaviplata = acc.name.toLowerCase().includes('daviplata');

          let cardBg = 'bg-white';
          let badgeBg = 'bg-gray-100 text-gray-700';

          if (isCash) {
            cardBg = 'bg-emerald-50/50 border-emerald-200/80';
            badgeBg = 'bg-emerald-100 text-emerald-800 border border-emerald-300';
          } else if (isNequi) {
            cardBg = 'bg-purple-50/50 border-purple-200/80';
            badgeBg = 'bg-purple-100 text-purple-800 border border-purple-300';
          } else if (isDaviplata) {
            cardBg = 'bg-rose-50/50 border-rose-200/80';
            badgeBg = 'bg-rose-100 text-rose-800 border border-rose-300';
          }

          return (
            <div key={acc.id} className={`p-5 rounded-3xl border shadow-xs flex flex-col justify-between ${cardBg}`}>
              <div className="flex items-center justify-between mb-3">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${badgeBg}`}>
                  {acc.type === 'cash' ? 'Efectivo' : acc.type === 'bank' ? 'Banco / Datáfono' : 'Billetera Digital'}
                </span>

                <div className="flex items-center gap-1">
                  {isCash && onCountCash && (
                    <button
                      onClick={() => onCountCash(acc)}
                      title="Contar billetes y monedas de este bolsillo"
                      className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                      <Calculator size={13} />
                      <span>Contar Caja</span>
                    </button>
                  )}
                  <button
                    onClick={() => onEditPocket(acc)}
                    title="Editar cuenta"
                    className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white/80 transition-colors cursor-pointer"
                  >
                    <Edit2 size={13} />
                  </button>
                  {accounts.length > 1 && (
                    <button
                      onClick={() => {
                        if (window.confirm(`¿Deseas eliminar el bolsillo "${acc.name}"?`)) {
                          onDeletePocket(acc.id);
                        }
                      }}
                      title="Eliminar bolsillo"
                      className="p-1 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <h3 className="text-xs font-black text-gray-800">{acc.name}</h3>
                <div className="text-xl font-black text-gray-900 mt-1">
                  $ {Number(acc.balance || 0).toLocaleString('es-CO')}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bolsillos en Tránsito: Plataformas de Domicilio (se genera 1 card automática por plataforma activa) */}
      {Array.isArray(platformPockets) && platformPockets.length > 0 && (
        <div className="pt-2 space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-black uppercase text-orange-800 tracking-wider">
                🛵 Bolsillos en Tránsito · Plataformas (Por Cobrar)
              </h3>
              <span className="text-[10px] font-bold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">
                No líquido hasta consignación
              </span>
            </div>
            <span className="text-xs font-black text-orange-700 tabular-nums">
              Bruto: $ {totalPlatformsGross.toLocaleString('es-CO')} · Posible neto: ~$ {totalPlatformsPending.toLocaleString('es-CO')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {platformPockets.map(plat => (
              <div
                key={plat.id}
                className="p-5 rounded-3xl border border-orange-200/90 bg-orange-50/40 shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-orange-100 text-orange-900 border border-orange-200">
                    {plat.emoji} En Tránsito
                  </span>
                  {onOpenPlatforms && (
                    <button
                      type="button"
                      onClick={onOpenPlatforms}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white text-[10px] font-black transition-colors cursor-pointer"
                    >
                      <span>Conciliar</span>
                      <ArrowRight size={11} />
                    </button>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-black text-gray-800">
                    {plat.name} <span className="font-semibold text-gray-400">→ {plat.defaultAccountName}</span>
                  </h4>
                  <div className="flex items-baseline justify-between gap-2 mt-1 tabular-nums">
                    <span className="text-xl font-black text-gray-900">
                      $ {Number(plat.pendingGrossTotal || 0).toLocaleString('es-CO')}
                    </span>
                    <span className="text-xs font-black text-emerald-700">
                      ~$ {Number(plat.pendingNetTotal || 0).toLocaleString('es-CO')} est.
                    </span>
                  </div>
                  <p className="text-[10px] font-semibold text-gray-500 mt-0.5">
                    {plat.pendingBatchesCount > 0
                      ? `Facturado bruto (${plat.pendingBatchesCount} lote(s)) · Pago est: ${plat.nextPayoutLabel}`
                      : 'Al día (Sin lotes pendientes)'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
