import React, { useState, useMemo } from 'react';
import { formatCOP } from '../../../utils/money';
import AAImage from '../../ui/AAImage';
import { computePlatformEffectiveRate, getProductPlatformPrice } from '../../../utils/deliveryPlatforms';
import {
  ChevronDown, ChevronRight, GripVertical, Pencil, Copy, Trash2,
  BookOpen, AlertTriangle, RotateCcw
} from 'lucide-react';

function getUnifiedState(product) {
  if (product.is_active === false) return 'hidden';
  if (product.stock_status === 'out') return 'out_of_stock';
  return 'available';
}

const STATE_STYLES = {
  available: {
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    label: 'Disponible',
  },
  out_of_stock: {
    pill: 'bg-amber-50 text-amber-900 border-amber-300',
    dot: 'bg-amber-500',
    label: 'Agotado hoy',
  },
  hidden: {
    pill: 'bg-stone-100 text-stone-600 border-stone-300',
    dot: 'bg-stone-400',
    label: 'Oculto',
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

  // Agrupar productos filtrados por categoría respetando el orden real de categorías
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

  if (filtered.length === 0) {
    return (
      <div className="hidden md:flex flex-col items-center justify-center bg-white rounded-2xl border border-stone-200/90 py-16 px-6 text-center">
        <p className="text-sm font-black text-stone-700">No hay platos que coincidan con estos filtros</p>
        <p className="text-xs text-stone-400 mt-1">Prueba limpiando los filtros o seleccionando otra categoría.</p>
      </div>
    );
  }

  return (
    <div className="hidden md:block space-y-4">
      {groupedSections.map(section => {
        const isCollapsed = Boolean(collapsedCats[section.id]);
        const colCount = 5 + activePlatforms.length;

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
              <div className="overflow-x-auto">
                <table className="w-full table-fixed min-w-[960px] border-collapse">
                  <colgroup>
                    <col style={{ width: activePlatforms.length > 0 ? '30%' : '38%' }} />
                    <col style={{ width: activePlatforms.length > 0 ? '18%' : '22%' }} />
                    {activePlatforms.map(plat => (
                      <col key={plat.id} style={{ width: `${Math.max(14, Math.floor(20 / activePlatforms.length))}%` }} />
                    ))}
                    <col style={{ width: '14%' }} />
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '8%' }} />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-stone-200/80 bg-stone-50/50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                      <th className="text-left px-5 py-3">Plato</th>
                      <th className="text-left px-4 py-3">Precio & Ganancia</th>
                      {activePlatforms.map(plat => (
                        <th key={plat.id} className="text-left px-4 py-3 truncate">
                          {plat.emoji || '🛵'} {plat.name} ({computePlatformEffectiveRate(plat).effectiveRatePct}%)
                        </th>
                      ))}
                      <th className="text-left px-4 py-3">Disponibilidad</th>
                      <th className="text-left px-4 py-3">Receta</th>
                      <th className="text-right px-5 py-3">Acciones</th>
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

                      // Precio directo & ganancia en pesos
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
                      const marginTextColor = margin >= 50 ? 'text-emerald-700' : margin >= 30 ? 'text-amber-700' : 'text-rose-600';

                      // Visibilidad pública (solo mostramos alerta si hay problema real)
                      const vis = getVisibilityStatus ? getVisibilityStatus(product) : null;
                      const hasVisibilityIssue = vis && vis.status !== 'visible' && vis.status !== 'no_filter';

                      // Estación legible
                      const stationLabel = product.station === 'bar'
                        ? 'Barra'
                        : (product.station === 'none' || product.requires_kitchen === false)
                          ? 'Directa'
                          : 'Cocina';

                      return (
                        <tr
                          key={product.id}
                          className={`group transition-colors hover:bg-stone-50/70 ${
                            unifiedState === 'hidden' ? 'opacity-60 bg-stone-50/40' : ''
                          }`}
                        >
                          {/* 1. PLATO */}
                          <td className="px-5 py-3.5 align-middle">
                            <div
                              onClick={() => handleEdit(product)}
                              className="flex items-center gap-3.5 cursor-pointer min-w-0"
                            >
                              <div className="w-12 h-12 rounded-xl overflow-hidden border border-stone-200/80 bg-stone-100 shrink-0">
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
                                <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                                  {product.subcategory && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 truncate max-w-[140px]">
                                      {product.subcategory}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                                    {stationLabel}
                                  </span>
                                  {product.is_upsell && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                      Upsell
                                    </span>
                                  )}
                                  {(product.packaging_fee || 0) > 0 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700">
                                      Empaque +{formatCOP(product.packaging_fee)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 2. PRECIO & GANANCIA DIRECTA (editable en línea) */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5">
                                <div className="relative">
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
                                    title={isOverridden ? 'Precio personalizado por sede (edita dentro del plato)' : 'Haz clic para editar el precio directo'}
                                    className="w-24 pl-5 pr-2 py-1 rounded-lg border border-transparent hover:border-stone-300 focus:border-[#1C2B1E] focus:bg-white bg-stone-50/80 text-right text-sm font-black text-[#1C2B1E] tabular-nums focus:outline-none transition-colors"
                                  />
                                </div>
                                {hasMargin && (
                                  <span className={`text-xs font-black tabular-nums ${marginTextColor}`}>
                                    {margin.toFixed(0)}%
                                  </span>
                                )}
                              </div>

                              {/* Mini barra de margen + ganancia real en pesos */}
                              {hasMargin ? (
                                <div className="space-y-0.5">
                                  <div className="w-28 h-1.5 bg-stone-100 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${marginBarColor}`}
                                      style={{ width: `${Math.max(4, Math.min(100, margin))}%` }}
                                    />
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[10px] tabular-nums">
                                    <span className="font-black text-emerald-700">+{formatCOP(unitProfit)}</span>
                                    <span className="text-stone-300">·</span>
                                    <span className="text-stone-500">Costo {formatCOP(cost)}</span>
                                  </div>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700">
                                  <AlertTriangle size={11} />
                                  Sin costo asignado
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 3. PLATAFORMAS (Rappi / Apps) */}
                          {activePlatforms.map(plat => {
                            const info = getProductPlatformPrice(product, plat);
                            const hasCost = info.cost > 0;
                            const isBelowSuggested = info.publishedPrice < info.suggestedPrice - 500;
                            return (
                              <td key={plat.id} className="px-4 py-3 whitespace-nowrap">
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
                                        title={`Precio publicado en ${plat.name}. Sugerido para igualar tu ingreso directo: ${formatCOP(info.suggestedPrice)}`}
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

                          {/* 4. DISPONIBILIDAD UNIFICADA (Stock + Estado + Alerta Sede) */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="space-y-1">
                              <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs font-bold ${stateMeta.pill}`}>
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${stateMeta.dot}`} />
                                <select
                                  value={unifiedState}
                                  onChange={e => onSetUnifiedState && onSetUnifiedState(product, e.target.value)}
                                  className="bg-transparent focus:outline-none cursor-pointer text-xs font-black pr-1"
                                  aria-label={`Disponibilidad de ${product.name}`}
                                >
                                  <option value="available" className="text-stone-900">Disponible</option>
                                  <option value="out_of_stock" className="text-stone-900">Agotado hoy</option>
                                  <option value="hidden" className="text-stone-900">Oculto</option>
                                </select>
                              </div>

                              {hasVisibilityIssue && (
                                <div className="flex items-center gap-1 text-[10px] font-bold text-amber-700">
                                  <AlertTriangle size={11} className="shrink-0" />
                                  <span>{vis.label}</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 5. RECETA (accionable) */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            {recipe ? (
                              <button
                                type="button"
                                onClick={() => onViewRecipe && onViewRecipe(recipe)}
                                title={`Ver ficha técnica: ${recipe.name}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 text-[11px] font-black cursor-pointer transition-colors"
                              >
                                <BookOpen size={12} />
                                <span>Receta</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                                <AlertTriangle size={11} />
                                <span>Sin receta</span>
                              </span>
                            )}
                          </td>

                          {/* 6. ACCIONES */}
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleEdit(product)}
                                title="Editar plato completo"
                                className="p-2 rounded-lg text-stone-400 hover:text-[#1C2B1E] hover:bg-stone-100 transition-colors cursor-pointer"
                              >
                                <Pencil size={14} />
                              </button>
                              {onDuplicate && (
                                <button
                                  type="button"
                                  onClick={() => onDuplicate(product)}
                                  title="Duplicar plato"
                                  className="p-2 rounded-lg text-stone-400 hover:text-[#1C2B1E] hover:bg-stone-100 transition-colors cursor-pointer"
                                >
                                  <Copy size={14} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(product.id)}
                                title="Eliminar plato"
                                className="p-2 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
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
