import React, { useState, useMemo } from 'react';
import { formatCOP } from '../../../utils/money';
import AAImage from '../../ui/AAImage';
import { computePlatformEffectiveRate, getProductPlatformPrice } from '../../../utils/deliveryPlatforms';
import {
  ChevronDown, ChevronRight, GripVertical, Pencil, Copy, Trash2,
  BookOpen, AlertTriangle, RotateCcw, Link2, Eye
} from 'lucide-react';

function getUnifiedState(product) {
  if (product.is_active === false) return 'hidden';
  if (product.stock_status === 'out') return 'out_of_stock';
  if (product.stock_status === 'low') return 'low_stock';
  return 'available';
}

const STATE_STYLES = {
  available: {
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  low_stock: {
    pill: 'bg-orange-50 text-orange-800 border-orange-200',
    dot: 'bg-orange-500',
  },
  out_of_stock: {
    pill: 'bg-amber-50 text-amber-900 border-amber-300',
    dot: 'bg-amber-500',
  },
  hidden: {
    pill: 'bg-stone-100 text-stone-600 border-stone-300',
    dot: 'bg-stone-400',
  },
};

export default function ProductsTable({
  filtered = [],
  categories = [],
  recipes = [],
  activePlatforms = [],
  onUpdatePlatformPrice = null,
  onUpdateDirectPrice = null,
  onSetUnifiedState = null,
  onLinkCategoryToLocation = null,
  onEnterReorderMode = null,
  onViewRecipe = null,
  onDuplicate = null,
  locationFilter,
  confirmDelete,
  setConfirmDelete,
  handleDelete,
  handleEdit,
  getVisibilityStatus,
}) {
  const [collapsedCats, setCollapsedCats] = useState({});
  const [linkingCatId, setLinkingCatId] = useState(null);

  const groupedSections = useMemo(() => {
    const catOrder = new Map(categories.map((c, idx) => [c.id, { cat: c, idx }]));
    const groupsMap = new Map();

    for (const prod of filtered) {
      const cid = prod.category_id || '__uncategorized__';
      if (!groupsMap.has(cid)) {
        const meta = catOrder.get(cid);
        groupsMap.set(cid, {
          id: cid,
          name: meta?.cat?.name || prod.category?.name || prod.categories?.name || 'Sin categoría',
          order: meta ? meta.idx : 9999,
          items: [],
        });
      }
      groupsMap.get(cid).items.push(prod);
    }

    return Array.from(groupsMap.values())
      .sort((a, b) => a.order - b.order)
      .map(group => {
        let activeCount = 0;
        let outCount = 0;
        let marginSum = 0;
        let marginCount = 0;
        for (const p of group.items) {
          const st = getUnifiedState(p);
          if (st === 'available') activeCount += 1;
          else if (st === 'out_of_stock') outCount += 1;
          const price = Number(p.price || 0);
          const cost = Number(p.cost || 0);
          if (price > 0 && cost > 0) {
            marginSum += ((price - cost) / price) * 100;
            marginCount += 1;
          }
        }
        return {
          ...group,
          activeCount,
          outCount,
          avgMargin: marginCount > 0 ? Math.round(marginSum / marginCount) : null,
        };
      });
  }, [filtered, categories]);

  const toggleCollapse = (catId) => {
    setCollapsedCats(prev => ({ ...prev, [catId]: !prev[catId] }));
  };

  const handleLinkCategory = async (catId) => {
    if (!onLinkCategoryToLocation || !catId) return;
    setLinkingCatId(catId);
    try {
      await onLinkCategoryToLocation(catId, locationFilter);
    } finally {
      setLinkingCatId(null);
    }
  };

  if (filtered.length === 0) {
    return (
      <div className="hidden md:flex flex-col items-center justify-center bg-white rounded-2xl border border-stone-200/90 py-16 px-6 text-center">
        <p className="text-sm font-black text-stone-700">No hay platos que coincidan con estos filtros</p>
        <p className="text-xs text-stone-400 mt-1">Prueba limpiando los filtros o seleccionando otra categoría.</p>
      </div>
    );
  }

  const hasPlatforms = activePlatforms.length > 0;
  const platColPct = hasPlatforms ? Math.max(12, Math.floor(14 / activePlatforms.length)) : 0;

  return (
    <div className="hidden md:block space-y-4">
      {groupedSections.map(section => {
        const isCollapsed = Boolean(collapsedCats[section.id]);
        const colCount = 7 + activePlatforms.length;

        return (
          <div
            key={section.id}
            className="bg-white rounded-2xl border border-stone-200/90 shadow-2xs overflow-hidden"
          >
            {/* Cabecera ejecutiva de categoría */}
            <div className="px-4 py-3 bg-stone-50/90 border-b border-stone-200/80 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => toggleCollapse(section.id)}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
              >
                <span className="w-6 h-6 rounded-lg bg-white border border-stone-200 flex items-center justify-center text-stone-500 group-hover:text-[#1C2B1E] shrink-0">
                  {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </span>
                <h3 className="text-xs font-black uppercase tracking-wider text-[#1C2B1E] truncate">
                  {section.name}
                </h3>
                <span className="text-[11px] font-bold text-stone-500">
                  {section.items.length} {section.items.length === 1 ? 'plato' : 'platos'}
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-md">
                  {section.activeCount} activos
                </span>
                {section.outCount > 0 && (
                  <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                    {section.outCount} agotados
                  </span>
                )}
                {section.avgMargin !== null && (
                  <span className={`text-[11px] font-black px-2 py-0.5 rounded-md border tabular-nums ${
                    section.avgMargin >= 50
                      ? 'bg-white text-emerald-800 border-stone-200'
                      : section.avgMargin >= 30
                        ? 'bg-white text-amber-800 border-stone-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}>
                    Margen cat. {section.avgMargin}%
                  </span>
                )}
              </button>

              {section.id !== '__uncategorized__' && section.items.length > 1 && onEnterReorderMode && (
                <button
                  type="button"
                  onClick={() => onEnterReorderMode(section.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-stone-100 border border-stone-200 text-[11px] font-bold text-stone-600 hover:text-[#1C2B1E] transition-colors cursor-pointer shrink-0"
                  title={`Cambiar el orden de los platos dentro de ${section.name}`}
                >
                  <GripVertical size={13} />
                  <span>Ordenar</span>
                </button>
              )}
            </div>

            {!isCollapsed && (
              <div className="overflow-x-auto w-full">
                <table className="w-full table-fixed border-collapse">
                  <colgroup>
                    <col style={{ width: hasPlatforms ? '23%' : '30%' }} />
                    <col style={{ width: hasPlatforms ? '10%' : '12%' }} />
                    <col style={{ width: hasPlatforms ? '12%' : '14%' }} />
                    <col style={{ width: hasPlatforms ? '13%' : '15%' }} />
                    {activePlatforms.map(plat => (
                      <col key={plat.id} style={{ width: `${Math.max(12, Math.floor(15 / activePlatforms.length))}%` }} />
                    ))}
                    <col style={{ width: '13%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '7%' }} />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-stone-200/80 bg-stone-50/50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                      <th className="text-left px-4 py-2.5">Plato</th>
                      <th className="text-left px-2.5 py-2.5">Estación / Act.</th>
                      <th className="text-left px-2.5 py-2.5">Precio & Costo</th>
                      <th className="text-left px-2.5 py-2.5">Ganancia Directa</th>
                      {activePlatforms.map(plat => (
                        <th key={plat.id} className="text-left px-2.5 py-2.5 truncate">
                          {plat.emoji || '🛵'} {plat.name} ({computePlatformEffectiveRate(plat).effectiveRatePct}%)
                        </th>
                      ))}
                      <th className="text-left px-2.5 py-2.5">Disponibilidad</th>
                      <th className="text-left px-2.5 py-2.5">Receta</th>
                      <th className="text-right px-3 py-2.5">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {section.items.map(product => {
                      const unifiedState = getUnifiedState(product);
                      const stateMeta = STATE_STYLES[unifiedState];
                      const recipe = recipes.find(r => r.id === product.recipe_id);
                      const isDelConf = confirmDelete === product.id;

                      if (isDelConf) {
                        return (
                          <tr key={product.id}>
                            <td colSpan={colCount} className="px-5 py-3.5 bg-rose-50">
                              <div className="flex items-center justify-between gap-3">
                                <p className="text-xs font-bold text-rose-800">
                                  ¿Eliminar <strong>"{product.name}"</strong>? Esta acción no se puede deshacer.
                                </p>
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(product.id)}
                                    className="px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-black hover:bg-rose-700 cursor-pointer"
                                  >
                                    Sí, eliminar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDelete(null)}
                                    className="px-3 py-1.5 bg-white border border-stone-200 text-stone-700 rounded-lg text-xs font-bold hover:bg-stone-50 cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      const locPrice = locationFilter !== 'all'
                        ? product.location_product_prices?.find(lp => lp.location_id === locationFilter)?.price
                        : null;
                      const displayPrice = locPrice !== null && locPrice !== undefined ? Number(locPrice) : Number(product.price || 0);
                      const isOverridden = locPrice !== null && locPrice !== undefined;
                      const cost = Number(product.cost || 0);
                      const hasMargin = cost > 0 && displayPrice > 0;
                      const unitProfit = hasMargin ? displayPrice - cost : 0;
                      const margin = hasMargin ? (unitProfit / displayPrice) * 100 : 0;
                      const marginBarColor = margin >= 50 ? 'bg-emerald-500' : margin >= 30 ? 'bg-amber-500' : 'bg-rose-500';
                      const marginBadgeCls = margin >= 50
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : margin >= 30
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200';

                      const vis = getVisibilityStatus ? getVisibilityStatus(product) : null;
                      const hasVisibilityIssue = vis && vis.status !== 'visible' && vis.status !== 'no_filter';

                      const stationLabel = product.station === 'bar'
                        ? 'Barra'
                        : (product.station === 'none' || product.requires_kitchen === false)
                          ? 'Directa'
                          : 'Cocina';
                      const modGroupCount = Array.isArray(product.modifier_groups) ? product.modifier_groups.length : 0;

                      return (
                        <tr
                          key={product.id}
                          className={`group transition-colors hover:bg-stone-50/70 ${
                            unifiedState === 'hidden' ? 'opacity-60 bg-stone-50/40' : ''
                          }`}
                        >
                          {/* 1. PLATO */}
                          <td className="px-4 py-3 align-middle">
                            <div
                              onClick={() => handleEdit(product)}
                              className="flex items-center gap-3 cursor-pointer min-w-0"
                            >
                              <div className="w-11 h-11 rounded-xl overflow-hidden border border-stone-200/80 bg-stone-100 shrink-0">
                                <AAImage src={product.image_url} alt={product.name} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-black text-[#1C2B1E] leading-snug group-hover:text-emerald-800 transition-colors truncate">
                                  {product.name}
                                </p>
                                {product.description && (
                                  <p className="text-[11px] text-stone-400 truncate mt-0.5">
                                    {product.description}
                                  </p>
                                )}
                                {(product.subcategory || product.is_upsell) && (
                                  <div className="flex items-center gap-1.5 mt-1">
                                    {product.subcategory && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 truncate max-w-[140px]">
                                        {product.subcategory}
                                      </span>
                                    )}
                                    {product.is_upsell && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                        Upsell
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 2. ESTACIÓN & ACTUALIZADO */}
                          <td className="px-2.5 py-3 align-middle">
                            <div className="space-y-1">
                              <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-md bg-stone-100 text-stone-700">
                                {stationLabel}
                              </span>
                              <div className="text-[10px] text-stone-400 font-medium tabular-nums">
                                {product.updated_at
                                  ? new Date(product.updated_at).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' })
                                  : '—'}
                              </div>
                              {(product.packaging_fee || 0) > 0 && (
                                <span className="inline-block text-[10px] font-bold text-purple-700">
                                  Empaque +{formatCOP(product.packaging_fee)}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 3. PRECIO & COSTO */}
                          <td className="px-3 py-3 align-middle whitespace-nowrap">
                            <div className="space-y-1">
                              <div className="relative inline-block">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-stone-400">$</span>
                                <input
                                  type="number"
                                  step="500"
                                  min="0"
                                  defaultValue={displayPrice}
                                  key={`${product.id}-price-${displayPrice}`}
                                  disabled={isOverridden}
                                  onBlur={e => {
                                    const v = Number(e.target.value) || 0;
                                    if (!isOverridden && v !== displayPrice && onUpdateDirectPrice) {
                                      onUpdateDirectPrice(product, v);
                                    }
                                  }}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') e.currentTarget.blur();
                                  }}
                                  title={isOverridden ? 'Precio por sede (edita dentro del plato)' : 'Clic para editar precio directo'}
                                  className="w-24 pl-5 pr-2 py-1 rounded-lg border border-stone-200/80 hover:border-stone-300 focus:border-[#1C2B1E] focus:bg-white bg-stone-50/70 text-right text-xs font-black text-[#1C2B1E] tabular-nums focus:outline-none transition-colors"
                                />
                              </div>
                              <div className="text-[10px] text-stone-500 tabular-nums">
                                {cost > 0 ? (
                                  <>Costo <strong className="text-stone-700">{formatCOP(cost)}</strong></>
                                ) : (
                                  <span className="text-amber-700 font-bold">Sin costo</span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 4. GANANCIA DIRECTA */}
                          <td className="px-3 py-3 align-middle whitespace-nowrap">
                            {hasMargin ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm font-black text-emerald-700 tabular-nums">
                                    +{formatCOP(unitProfit)}
                                  </span>
                                  <span className={`text-[10px] font-black px-1.5 py-0.5 rounded border tabular-nums ${marginBadgeCls}`}>
                                    {margin.toFixed(0)}%
                                  </span>
                                </div>
                                <div className="w-28 h-1.5 bg-stone-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${marginBarColor}`}
                                    style={{ width: `${Math.max(4, Math.min(100, margin))}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                                <AlertTriangle size={12} />
                                Falta costo
                              </span>
                            )}
                          </td>

                          {/* 5. PLATAFORMAS (Rappi / Apps) */}
                          {activePlatforms.map(plat => {
                            const info = getProductPlatformPrice(product, plat);
                            const hasCost = info.cost > 0;
                            const isBelowSuggested = info.publishedPrice < info.suggestedPrice - 500;
                            return (
                              <td key={plat.id} className="px-3 py-3 align-middle whitespace-nowrap">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-1">
                                    <div className="relative">
                                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400">$</span>
                                      <input
                                        type="number"
                                        step="500"
                                        min="0"
                                        defaultValue={info.publishedPrice}
                                        key={`${product.id}-${plat.id}-${info.publishedPrice}`}
                                        onBlur={e => {
                                          const v = Number(e.target.value) || 0;
                                          if (v !== info.publishedPrice && onUpdatePlatformPrice) {
                                            onUpdatePlatformPrice(product, plat.id, v);
                                          }
                                        }}
                                        onKeyDown={e => {
                                          if (e.key === 'Enter') e.currentTarget.blur();
                                        }}
                                        title={`Precio en ${plat.name}. Sugerido: ${formatCOP(info.suggestedPrice)}`}
                                        className={`w-24 pl-5 pr-2 py-1 rounded-lg border text-right text-xs font-black tabular-nums focus:outline-none ${
                                          info.isCustomOverride
                                            ? 'border-amber-300 bg-amber-50/70 text-amber-950 focus:border-amber-500'
                                            : 'border-stone-200 bg-stone-50 text-stone-900 hover:border-stone-300 focus:border-[#1C2B1E] focus:bg-white'
                                        }`}
                                      />
                                    </div>
                                    {info.isCustomOverride && onUpdatePlatformPrice && (
                                      <button
                                        type="button"
                                        onClick={() => onUpdatePlatformPrice(product, plat.id, 0)}
                                        title={`Volver al sugerido (${formatCOP(info.suggestedPrice)})`}
                                        className="p-1 text-amber-700 hover:text-[#1C2B1E] cursor-pointer"
                                      >
                                        <RotateCcw size={12} />
                                      </button>
                                    )}
                                  </div>

                                  <div className="text-[10px] text-stone-500 tabular-nums">
                                    Neto <strong className="text-stone-800">{formatCOP(info.netReceived)}</strong>
                                    {hasCost && (
                                      <span className={`ml-1 font-black ${info.netProfit <= 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                                        ({info.netProfit >= 0 ? '+' : ''}{formatCOP(info.netProfit)})
                                      </span>
                                    )}
                                  </div>

                                  {isBelowSuggested && onUpdatePlatformPrice && (
                                    <button
                                      type="button"
                                      onClick={() => onUpdatePlatformPrice(product, plat.id, info.suggestedPrice)}
                                      className="text-[10px] font-black text-amber-800 hover:text-amber-950 underline cursor-pointer block"
                                    >
                                      Usar sugerido ({formatCOP(info.suggestedPrice)})
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}

                          {/* 6. DISPONIBILIDAD & VINCULACIÓN DE SEDE */}
                          <td className="px-3 py-3 align-middle">
                            <div className="space-y-1">
                              <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs font-bold ${stateMeta.pill}`}>
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${stateMeta.dot}`} />
                                <select
                                  value={unifiedState}
                                  onChange={e => onSetUnifiedState && onSetUnifiedState(product, e.target.value)}
                                  className="bg-transparent focus:outline-none cursor-pointer text-[11px] font-black pr-0.5"
                                  aria-label={`Disponibilidad de ${product.name}`}
                                >
                                  <option value="available" className="text-stone-900">Disponible</option>
                                  <option value="low_stock" className="text-stone-900">Stock bajo</option>
                                  <option value="out_of_stock" className="text-stone-900">Agotado hoy</option>
                                  <option value="hidden" className="text-stone-900">Oculto</option>
                                </select>
                              </div>

                              {vis && vis.status === 'visible' && unifiedState !== 'hidden' && (
                                <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-700" title="Visible en el menú público de esta sede">
                                  <Eye size={11} className="shrink-0" />
                                  <span>Visible en App</span>
                                </div>
                              )}

                              {hasVisibilityIssue && (
                                vis.status === 'cat_not_linked' && product.category_id && onLinkCategoryToLocation ? (
                                  <button
                                    type="button"
                                    disabled={linkingCatId === product.category_id}
                                    onClick={() => handleLinkCategory(product.category_id)}
                                    title={`La categoría "${section.name}" no está activada en esta sede. Haz clic para activarla en 1 segundo.`}
                                    className="inline-flex items-center gap-1 text-[10px] font-black text-amber-800 hover:text-emerald-800 underline cursor-pointer disabled:opacity-50"
                                  >
                                    <Link2 size={11} className="shrink-0" />
                                    <span>{linkingCatId === product.category_id ? 'Activando...' : 'Activar cat. en sede'}</span>
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1 text-[10px] font-bold text-amber-700" title="Estado en menú público">
                                    <AlertTriangle size={11} className="shrink-0" />
                                    <span className="truncate">{vis.label}</span>
                                  </div>
                                )
                              )}
                            </div>
                          </td>

                          {/* 7. RECETA */}
                          <td className="px-3 py-3 align-middle whitespace-nowrap">
                            {recipe ? (
                              <button
                                type="button"
                                onClick={() => onViewRecipe && onViewRecipe(recipe)}
                                title={`Ver ficha técnica: ${recipe.name}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 text-[11px] font-black cursor-pointer transition-colors"
                              >
                                <BookOpen size={12} />
                                <span>Receta</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                <AlertTriangle size={11} />
                                <span>Falta</span>
                              </span>
                            )}
                          </td>

                          {/* 8. ACCIONES */}
                          <td className="px-4 py-3 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                onClick={() => handleEdit(product)}
                                title="Editar plato completo"
                                className="p-1.5 rounded-lg text-stone-400 hover:text-[#1C2B1E] hover:bg-stone-100 transition-colors cursor-pointer"
                              >
                                <Pencil size={14} />
                              </button>
                              {onDuplicate && (
                                <button
                                  type="button"
                                  onClick={() => onDuplicate(product)}
                                  title="Duplicar plato"
                                  className="p-1.5 rounded-lg text-stone-400 hover:text-[#1C2B1E] hover:bg-stone-100 transition-colors cursor-pointer"
                                >
                                  <Copy size={14} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(product.id)}
                                title="Eliminar plato"
                                className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
