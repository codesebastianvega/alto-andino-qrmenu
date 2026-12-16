import { Search, SlidersHorizontal, DollarSign, Link as LinkIcon, X } from 'lucide-react';

export const DragHandle = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/>
    <circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/>
    <circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/>
  </svg>
);

export default function ProductsFilterToolbar({
  search,
  setSearch,
  catFilter,
  setCatFilter,
  kpiFilter,
  setKpiFilter,
  categories = [],
  baseCatalog = [],
  brandConceptOptions = [],
  brandFilter,
  setBrandFilter,
  locationFilter,
  setLocationFilter,
  locations = [],
  setShowUnassigned,
  attrFilter,
  setAttrFilter,
  marginFilter,
  setMarginFilter,
  onOpenBulkEditor,
  onOpenLinkModal
}) {
  const hasMultipleLocations = Array.isArray(locations) && locations.length > 1;
  const hasActiveFilters =
    Boolean(search) ||
    catFilter !== 'all' ||
    kpiFilter !== 'all' ||
    attrFilter !== 'all' ||
    marginFilter !== 'all' ||
    brandFilter !== 'all';

  const clearAllFilters = () => {
    setSearch('');
    setCatFilter('all');
    if (setKpiFilter) setKpiFilter('all');
    setAttrFilter('all');
    setMarginFilter('all');
    setBrandFilter('all');
  };

  // Conteo de platos por categoría
  const countByCat = new Map();
  for (const item of baseCatalog) {
    const cid = item.category_id || '__none__';
    countByCat.set(cid, (countByCat.get(cid) || 0) + 1);
  }

  return (
    <div className="bg-white rounded-2xl border border-stone-200/90 p-4 space-y-3.5 shadow-2xs">
      {/* Fila 1: Buscador + Filtros con texto claro + Herramientas */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar plato por nombre o descripción..."
            className="w-full pl-9 pr-8 py-2 text-xs font-semibold rounded-xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1C2B1E]/15 focus:border-[#1C2B1E]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-stone-500">
            <SlidersHorizontal size={13} className="text-stone-400 hidden sm:inline" />
            <select
              value={attrFilter}
              onChange={e => setAttrFilter(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-700 focus:outline-none focus:border-[#1C2B1E] cursor-pointer"
              aria-label="Filtrar por estación o atributo"
            >
              <option value="all">Estación: Todas</option>
              <option value="kitchen">Cocina (KDS)</option>
              <option value="bar">Barra (BDS)</option>
              <option value="no_kitchen">Salida directa</option>
              <option value="upsell">Solo Upsell</option>
              <option value="packaging">Con empaque</option>
            </select>
          </div>

          <select
            value={marginFilter}
            onChange={e => setMarginFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-700 focus:outline-none focus:border-[#1C2B1E] cursor-pointer"
            aria-label="Filtrar por margen"
          >
            <option value="all">Margen: Todos</option>
            <option value="high">Margen alto (≥ 45%)</option>
            <option value="med">Margen medio (25% – 44%)</option>
            <option value="low">Margen bajo (&lt; 25%)</option>
          </select>

          {brandConceptOptions.length > 0 && (
            <select
              value={brandFilter}
              onChange={e => setBrandFilter(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-700 focus:outline-none focus:border-[#1C2B1E] cursor-pointer"
            >
              <option value="all">Concepto: Todos</option>
              {brandConceptOptions.map(c => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          )}

          {hasMultipleLocations && (
            <select
              value={locationFilter}
              onChange={e => {
                setLocationFilter(e.target.value);
                setShowUnassigned(false);
              }}
              className="px-2.5 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-700 focus:outline-none focus:border-[#1C2B1E] cursor-pointer"
            >
              <option value="all">Sede: Catálogo Maestro</option>
              {locations.map(loc => (
                <option key={loc.id} value={loc.id}>Sede: {loc.name}</option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onOpenBulkEditor}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700 text-xs font-bold transition-colors cursor-pointer"
            title="Editar costos unitarios rápidamente en una sola tabla"
          >
            <DollarSign size={13} className="text-emerald-700" />
            <span>Costos rápidos</span>
          </button>

          {hasMultipleLocations && locationFilter !== 'all' && (
            <button
              type="button"
              onClick={onOpenLinkModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700 text-xs font-bold transition-colors cursor-pointer"
              title="Vincular o desvincular platos del catálogo maestro en esta sede"
            >
              <LinkIcon size={13} />
              <span>Vincular a sede</span>
            </button>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[11px] font-bold text-rose-600 hover:text-rose-800 px-2 py-1.5 cursor-pointer"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Fila 2: Pills horizontales de Categorías */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-stone-100">
        <button
          type="button"
          onClick={() => setCatFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
            catFilter === 'all'
              ? 'bg-[#1C2B1E] text-white'
              : 'bg-stone-100/80 text-stone-600 hover:bg-stone-200/70'
          }`}
        >
          Todas ({baseCatalog.length})
        </button>
        {categories.map(cat => {
          const count = countByCat.get(cat.id) || 0;
          if (count === 0 && catFilter !== cat.id) return null;
          const active = catFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCatFilter(active ? 'all' : cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1C2B1E] text-white'
                  : 'bg-stone-100/80 text-stone-600 hover:bg-stone-200/70'
              }`}
            >
              {cat.name} <span className={`ml-0.5 ${active ? 'text-white/70' : 'text-stone-400'}`}>({count})</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
