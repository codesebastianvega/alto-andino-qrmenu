import { AlertTriangle, CheckCircle2, EyeOff, TrendingUp, Plus, Utensils } from 'lucide-react';

export default function ProductsHeader({
  productsCount,
  maxProducts,
  isAtLimit,
  isTrialActive,
  isWithinProductLimit,
  planName,
  catalogKpis = {},
  kpiFilter = 'all',
  setKpiFilter,
  onOpenDailySpecial,
  onCreateProduct
}) {
  const {
    activeCount = 0,
    unavailableCount = 0,
    avgMargin = 0,
    needsReviewCount = 0,
    totalCount = productsCount,
  } = catalogKpis;

  const toggleKpi = (id) => {
    if (!setKpiFilter) return;
    setKpiFilter(prev => (prev === id ? 'all' : id));
  };

  return (
    <div className="space-y-4">
      {/* Cabecera Principal Aluna */}
      <div className="bg-white rounded-2xl border border-stone-200/90 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
              Catálogo
            </span>
            <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${
              isAtLimit
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-stone-100 text-stone-600 border-stone-200'
            }`}>
              Cupo: {productsCount} / {maxProducts ?? '∞'} platos
            </span>
          </div>
          <h1 className="text-xl font-black text-[#1C2B1E] tracking-tight mt-1.5 leading-none">
            Carta Principal
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Edita precios, márgenes, tarifas en plataformas y disponibilidad sin salir de la tabla.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onOpenDailySpecial}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-black rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 transition-colors cursor-pointer shrink-0"
            title="Configurar Almuerzos de Hoy y Menú del Día"
          >
            <Utensils size={14} className="text-amber-700" />
            <span>Almuerzos & Menú del Día</span>
          </button>

          <button
            type="button"
            onClick={onCreateProduct}
            disabled={isAtLimit}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black rounded-xl bg-[#1C2B1E] hover:bg-[#2a3f2d] text-white shadow-xs transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Plus size={15} />
            <span>{isAtLimit ? 'Límite alcanzado' : 'Nuevo Plato'}</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards Clicables (filtran la tabla al instante) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => toggleKpi('active')}
          className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
            kpiFilter === 'active'
              ? 'bg-emerald-50/80 border-emerald-500 ring-2 ring-emerald-500/20'
              : 'bg-white border-stone-200/90 hover:border-stone-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Activos en Carta</span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#1C2B1E] tabular-nums">{activeCount}</span>
            <span className="text-[11px] font-semibold text-stone-400">de {totalCount}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleKpi('unavailable')}
          className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
            kpiFilter === 'unavailable'
              ? 'bg-rose-50/80 border-rose-400 ring-2 ring-rose-400/20'
              : 'bg-white border-stone-200/90 hover:border-stone-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Agotados / Ocultos</span>
            <EyeOff size={16} className={unavailableCount > 0 ? 'text-rose-500' : 'text-stone-300'} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className={`text-2xl font-black tabular-nums ${unavailableCount > 0 ? 'text-rose-700' : 'text-stone-400'}`}>
              {unavailableCount}
            </span>
            <span className="text-[11px] font-semibold text-stone-400">
              {unavailableCount === 0 ? 'Todo disponible' : 'Clic para ver'}
            </span>
          </div>
        </button>

        <div className="rounded-2xl border border-stone-200/90 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Margen Promedio</span>
            <TrendingUp size={16} className={avgMargin >= 50 ? 'text-emerald-600' : 'text-amber-600'} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#1C2B1E] tabular-nums">{avgMargin}%</span>
            <span className="text-[11px] font-semibold text-stone-400">venta directa</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => toggleKpi('review')}
          className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
            kpiFilter === 'review'
              ? 'bg-amber-50/90 border-amber-500 ring-2 ring-amber-500/20'
              : 'bg-white border-stone-200/90 hover:border-stone-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Por Revisar</span>
            <AlertTriangle size={16} className={needsReviewCount > 0 ? 'text-amber-600' : 'text-stone-300'} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className={`text-2xl font-black tabular-nums ${needsReviewCount > 0 ? 'text-amber-800' : 'text-stone-400'}`}>
              {needsReviewCount}
            </span>
            <span className="text-[11px] font-semibold text-stone-400 truncate">
              Sin receta, costo o margen &lt;25%
            </span>
          </div>
        </button>
      </div>

      {/* Product Limit Banner */}
      {!isTrialActive && !isWithinProductLimit && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle size={20} className="text-amber-600 shrink-0" />
            <div>
              <h3 className="text-xs font-black text-amber-950">Límite de productos alcanzado</h3>
              <p className="text-xs text-amber-900/80 mt-0.5">
                Alcanzaste el cupo de tu plan <strong className="uppercase">{planName}</strong>. Mejora tu plan para agregar más platos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { page: 'settings' } }))}
            className="px-4 py-2 bg-[#1C2B1E] text-white text-xs font-black rounded-xl hover:bg-[#2a3f2d] shrink-0 cursor-pointer"
          >
            Ver Planes
          </button>
        </div>
      )}
    </div>
  );
}
