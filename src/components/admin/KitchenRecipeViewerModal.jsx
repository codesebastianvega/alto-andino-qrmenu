import React, { useState, useMemo, useEffect } from 'react';
import { Icon } from '@iconify-icon/react';
import Portal from '../Portal';
import { supabase } from '../../config/supabase';

export function KitchenRecipeViewerModal({
  recipe,
  allRecipes = [],
  isOpen,
  onClose,
  onPrepareBatch,
  showEconomics = true
}) {
  const [multiplier, setMultiplier] = useState(1);
  const [activeTab, setActiveTab] = useState('prep'); // 'prep' | 'modifiers' | 'economics'
  const [selectedSubrecipe, setSelectedSubrecipe] = useState(null);
  const [checkedSteps, setCheckedSteps] = useState({});
  const [linkedProduct, setLinkedProduct] = useState(null);
  const [modifierHierarchy, setModifierHierarchy] = useState([]);
  const [loadingModifiers, setLoadingModifiers] = useState(false);

  const currentRecipe = selectedSubrecipe || recipe;
  const isSubrecipe = Boolean(currentRecipe?.is_subrecipe);
  const ingredients = currentRecipe?.recipe_ingredients || [];

  // Cargar producto vinculado (foto + modificadores)
  useEffect(() => {
    let isMounted = true;
    async function loadLinkedProduct() {
      if (!isOpen || !currentRecipe?.id || currentRecipe?.is_subrecipe) {
        if (isMounted) {
          setLinkedProduct(null);
          setModifierHierarchy([]);
        }
        return;
      }
      setLoadingModifiers(true);
      try {
        const { data: prodData } = await supabase
          .from('products')
          .select('id, name, price, image_url, modifier_groups')
          .eq('recipe_id', currentRecipe.id)
          .maybeSingle();

        if (!prodData || !Array.isArray(prodData.modifier_groups) || prodData.modifier_groups.length === 0) {
          if (isMounted) {
            setLinkedProduct(prodData || null);
            setModifierHierarchy([]);
            setLoadingModifiers(false);
          }
          return;
        }

        const { data: allGroups } = await supabase
          .from('modifier_groups')
          .select('*, modifier_options!modifier_options_group_id_fkey(*)')
          .eq('brand_id', currentRecipe.brand_id);

        if (isMounted && allGroups) {
          const groupMap = new Map(allGroups.map(g => [g.id, g]));
          const hierarchy = prodData.modifier_groups
            .map(gid => groupMap.get(gid))
            .filter(Boolean)
            .map(group => {
              const sortedOpts = [...(group.modifier_options || [])]
                .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
                .map(opt => {
                  const nestedGroup = opt.nested_group_id ? groupMap.get(opt.nested_group_id) : null;
                  const nestedOptions = nestedGroup
                    ? [...(nestedGroup.modifier_options || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
                    : [];
                  return {
                    ...opt,
                    nestedGroup: nestedGroup ? { ...nestedGroup, options: nestedOptions } : null
                  };
                });
              return { ...group, options: sortedOpts };
            });

          setLinkedProduct(prodData);
          setModifierHierarchy(hierarchy);
        }
      } catch (err) {
        console.error('Error loading modifiers for recipe viewer:', err);
      } finally {
        if (isMounted) setLoadingModifiers(false);
      }
    }
    loadLinkedProduct();
    return () => { isMounted = false; };
  }, [isOpen, currentRecipe?.id, currentRecipe?.is_subrecipe, currentRecipe?.brand_id]);

  // Reset tab if economics is hidden
  useEffect(() => {
    if (!showEconomics && activeTab === 'economics') {
      setActiveTab('prep');
    }
  }, [showEconomics, activeTab]);

  // Pasos de preparación
  const steps = useMemo(() => {
    if (!currentRecipe) return [];
    if (Array.isArray(currentRecipe.step_by_step) && currentRecipe.step_by_step.length > 0) {
      return currentRecipe.step_by_step;
    }
    if (currentRecipe.instructions) {
      return currentRecipe.instructions
        .split('\n')
        .filter(Boolean)
        .map((text, idx) => ({
          step: idx + 1,
          title: `Paso ${idx + 1}`,
          desc: text,
          station: 'Cocina'
        }));
    }
    return [];
  }, [currentRecipe]);

  const toggleStep = (stepNum) => {
    setCheckedSteps(prev => ({ ...prev, [stepNum]: !prev[stepNum] }));
  };

  const resetSteps = () => setCheckedSteps({});

  const handleClose = () => {
    setSelectedSubrecipe(null);
    setMultiplier(1);
    setActiveTab('prep');
    if (onClose) onClose();
  };

  const scaleTextMeasurements = (text, mult) => {
    if (!text || mult <= 1) return text;
    return text.replace(/(\b\d+(?:\.\d+)?)\s*(g|gr|gramos|ml|mililitros|oz|onzas)\b/gi, (match, numStr, unit) => {
      const originalNum = parseFloat(numStr);
      if (isNaN(originalNum)) return match;
      const scaled = Math.round(originalNum * mult * 10) / 10;
      return `${scaled}${unit} (${originalNum}${unit} × ${mult})`;
    });
  };

  if (!isOpen || !recipe || !currentRecipe) return null;

  const dishPhoto = currentRecipe.image_url || linkedProduct?.image_url || null;
  const totalScaledCost = (currentRecipe.total_cost || 0) * (isSubrecipe ? 1 : multiplier);
  const targetPrice = (currentRecipe.target_price || linkedProduct?.price || 0) * (isSubrecipe ? 1 : multiplier);
  const grossMargin = targetPrice > 0 ? ((targetPrice - totalScaledCost) / targetPrice) * 100 : 0;
  const completedStepsCount = steps.filter((s, i) => checkedSteps[s.step || i + 1]).length;

  return (
    <Portal>
      <div className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-xs flex items-center justify-center p-0 lg:p-6 overflow-hidden animate-in fade-in duration-150">
        {/* Responsive: Full-screen en celular/tablet (<lg), modal centrado y limpio en monitores grandes (lg+) */}
        <div className="bg-stone-50 w-full h-full lg:max-w-5xl lg:h-[88vh] lg:max-h-[860px] rounded-none lg:rounded-3xl shadow-2xl flex flex-col overflow-hidden border-0 lg:border lg:border-stone-200">

          {/* ── CABECERA COMPACTA ALUNA (#1C2B1E) ── */}
          <div className="bg-[#1C2B1E] text-white px-4 py-3 sm:px-6 sm:py-3.5 shrink-0 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {selectedSubrecipe ? (
                <button
                  type="button"
                  onClick={() => setSelectedSubrecipe(null)}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer"
                  title="Volver al plato principal"
                >
                  <Icon icon="heroicons:arrow-left" className="text-base" />
                </button>
              ) : (
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                  <Icon icon={isSubrecipe ? 'heroicons:beaker' : 'heroicons:book-open'} className="text-base" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-black tracking-tight text-white truncate">
                    {currentRecipe.name}
                  </h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    isSubrecipe
                      ? 'bg-amber-400/20 text-amber-200 border border-amber-400/30'
                      : 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/30'
                  }`}>
                    {isSubrecipe ? 'Sub-receta' : 'Ensamble'}
                  </span>
                  {currentRecipe.prep_time_minutes && (
                    <span className="text-[11px] text-white/70 font-mono font-bold">
                      {currentRecipe.prep_time_minutes} min
                    </span>
                  )}
                </div>
                {isSubrecipe && (
                  <p className="text-[11px] text-white/70 mt-0.5">
                    Rendimiento: <strong className="text-white">{currentRecipe.batch_yield || 0} {currentRecipe.batch_unit || 'g'}</strong>
                    {' · '}Vida útil: <strong className="text-white">{currentRecipe.shelf_life_days || 1}d</strong>
                    {currentRecipe.storage_location ? ` · ${currentRecipe.storage_location}` : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Multiplicador inline en la cabecera (ahorra toda una fila vertical) */}
              {!isSubrecipe && (
                <div className="inline-flex items-center gap-0.5 bg-white/10 p-0.5 rounded-xl border border-white/15">
                  {[1, 2, 3, 4, 6].map(num => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setMultiplier(num)}
                      className={`px-2 py-1 rounded-lg font-mono font-black text-xs transition-all cursor-pointer ${
                        multiplier === num
                          ? 'bg-emerald-400 text-[#1C2B1E]'
                          : 'text-white/75 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {num}×
                    </button>
                  ))}
                </div>
              )}

              {isSubrecipe && onPrepareBatch && (
                <button
                  type="button"
                  onClick={() => onPrepareBatch(currentRecipe)}
                  className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black rounded-xl text-xs cursor-pointer transition-colors"
                >
                  Preparar Bache
                </button>
              )}

              <button
                type="button"
                onClick={handleClose}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
                title="Cerrar"
              >
                <Icon icon="heroicons:x-mark" className="text-lg" />
              </button>
            </div>
          </div>

          {/* ── TABS LIMPIOS (solo aparecen si hay Opciones o Costos activos) ── */}
          {((!isSubrecipe && modifierHierarchy.length > 0) || showEconomics) && (
            <div className="flex items-center justify-between border-b border-stone-200 bg-white px-4 sm:px-6 py-2 shrink-0 gap-2 overflow-x-auto">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('prep')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    activeTab === 'prep'
                      ? 'bg-[#1C2B1E] text-white'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  Preparación & Gramera
                </button>

                {!isSubrecipe && modifierHierarchy.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('modifiers')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      activeTab === 'modifiers'
                        ? 'bg-[#1C2B1E] text-white'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    Opciones del Plato ({modifierHierarchy.length})
                  </button>
                )}

                {showEconomics && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('economics')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      activeTab === 'economics'
                        ? 'bg-[#1C2B1E] text-white'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    Costos & Margen
                  </button>
                )}
              </div>

              {activeTab === 'prep' && steps.length > 0 && completedStepsCount > 0 && (
                <button
                  type="button"
                  onClick={resetSteps}
                  className="text-[11px] font-bold text-stone-400 hover:text-stone-700 cursor-pointer shrink-0"
                >
                  Reiniciar checklist ({completedStepsCount}/{steps.length})
                </button>
              )}
            </div>
          )}

          {/* ── CONTENIDO PRINCIPAL ── */}
          <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden p-4 sm:p-5">
            {activeTab === 'prep' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:h-full">
                {/* IZQUIERDA (5 cols): Foto guía + Gramera & Pesos compacta */}
                <div className="md:col-span-5 flex flex-col gap-3 md:h-full md:overflow-y-auto md:pr-1 custom-scrollbar">
                  {dishPhoto && (
                    <div className="relative w-full h-40 sm:h-44 rounded-2xl overflow-hidden border border-stone-200 bg-stone-100 shrink-0">
                      <img
                        src={dishPhoto}
                        alt={currentRecipe.name}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-2 left-2.5 text-[10px] font-black uppercase tracking-wider text-white bg-black/55 px-2.5 py-1 rounded-lg backdrop-blur-xs">
                        Guía de emplatado
                      </span>
                    </div>
                  )}

                  <div className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden">
                    <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200/80 flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-stone-700">
                        Gramera & Pesos ({ingredients.length})
                      </span>
                      {!isSubrecipe && multiplier > 1 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black">
                          Escalado ×{multiplier}
                        </span>
                      )}
                    </div>

                    {ingredients.length === 0 ? (
                      <p className="p-4 text-xs text-stone-400 italic text-center">
                        Sin ingredientes cargados en esta receta.
                      </p>
                    ) : (
                      <div className="divide-y divide-stone-100">
                        {ingredients.map((ri, index) => {
                          const baseQty = Number(ri.quantity) || 0;
                          const scaledQty = Math.round(baseQty * (isSubrecipe ? 1 : multiplier) * 10) / 10;
                          const ing = ri.ingredients || {};
                          const isPrepSubrecipe = ing.name?.toLowerCase().includes('subreceta');
                          const matchingSubrecipe = isPrepSubrecipe
                            ? (
                                (ing.subrecipe_id && allRecipes.find(r => r.id === ing.subrecipe_id)) ||
                                allRecipes.find(r =>
                                  r.is_subrecipe &&
                                  (ing.name?.toLowerCase().includes(r.name.toLowerCase().split('(')[0].trim()) ||
                                    r.name.toLowerCase().includes(ing.name.toLowerCase().replace(/\(subreceta\)/i, '').trim()))
                                )
                              )
                            : null;

                          return (
                            <div
                              key={ri.id || index}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-stone-50/70"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-stone-900 leading-snug truncate" title={ing.name}>
                                  {ing.name || 'Insumo'}
                                </p>
                                {matchingSubrecipe && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedSubrecipe(matchingSubrecipe)}
                                    className="text-[10px] font-black text-emerald-700 hover:underline cursor-pointer mt-0.5 inline-flex items-center gap-0.5"
                                  >
                                    Ver sub-receta →
                                  </button>
                                )}
                              </div>
                              <span className={`font-mono text-sm font-black tabular-nums shrink-0 px-2 py-0.5 rounded-lg ${
                                multiplier > 1 && !isSubrecipe
                                  ? 'bg-amber-50 text-amber-950 border border-amber-200'
                                  : 'bg-stone-100 text-[#1C2B1E]'
                              }`}>
                                {scaledQty} {ri.unit || ing.unit || 'g'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* DERECHA (7 cols): Paso a Paso táctil visible al mismo tiempo */}
                <div className="md:col-span-7 flex flex-col md:h-full md:overflow-y-auto md:pr-1 custom-scrollbar">
                  <div className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden flex-1">
                    <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200/80 flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-stone-700">
                        Paso a Paso de Armado ({steps.length})
                      </span>
                      <span className="text-[11px] font-bold text-stone-400">
                        Toca cada paso para tacharlo
                      </span>
                    </div>

                    {steps.length === 0 ? (
                      <div className="p-8 text-center text-xs text-stone-400">
                        No hay pasos escritos para esta receta todavía.
                      </div>
                    ) : (
                      <div className="divide-y divide-stone-100">
                        {steps.map((st, idx) => {
                          const stepNum = st.step || idx + 1;
                          const isDone = Boolean(checkedSteps[stepNum]);
                          const bodyText = scaleTextMeasurements(st.desc || st.description || '', isSubrecipe ? 1 : multiplier);
                          return (
                            <button
                              key={stepNum}
                              type="button"
                              onClick={() => toggleStep(stepNum)}
                              className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                                isDone ? 'bg-emerald-50/50 opacity-65' : 'hover:bg-stone-50'
                              }`}
                            >
                              <span className={`w-7 h-7 rounded-xl font-mono text-xs font-black flex items-center justify-center shrink-0 mt-0.5 border ${
                                isDone
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-stone-100 text-[#1C2B1E] border-stone-200'
                              }`}>
                                {isDone ? '✓' : stepNum}
                              </span>
                              <div className="flex-1 min-w-0">
                                {st.title && st.title !== `Paso ${stepNum}` && (
                                  <p className={`text-xs font-black uppercase tracking-wide ${isDone ? 'line-through text-stone-400' : 'text-[#1C2B1E]'}`}>
                                    {st.title}
                                  </p>
                                )}
                                <p className={`text-xs sm:text-sm leading-relaxed mt-0.5 ${isDone ? 'line-through text-stone-400' : 'text-stone-700 font-medium'}`}>
                                  {bodyText}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 2: OPCIONES DEL PLATO ── */}
            {activeTab === 'modifiers' && (
              <div className="h-full overflow-y-auto custom-scrollbar">
                {loadingModifiers ? (
                  <p className="py-12 text-center text-xs text-stone-400">Cargando opciones...</p>
                ) : modifierHierarchy.length === 0 ? (
                  <p className="py-12 text-center text-xs text-stone-400">Este plato no tiene grupos de opciones vinculados.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {modifierHierarchy.map(group => (
                      <div key={group.id} className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden">
                        <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200/80 flex items-center justify-between">
                          <span className="text-xs font-black uppercase text-[#1C2B1E]">{group.name}</span>
                          <span className="text-[10px] font-bold text-stone-500">
                            {group.min_selections > 0 ? `Obligatorio (${group.min_selections})` : 'Opcional'} · Máx {group.max_selections}
                          </span>
                        </div>
                        <div className="divide-y divide-stone-100">
                          {(group.options || []).map(opt => (
                            <div key={opt.id} className="px-4 py-2 flex items-center justify-between text-xs">
                              <span className={`font-semibold ${opt.is_active === false ? 'line-through text-stone-400' : 'text-stone-800'}`}>
                                {opt.name}
                              </span>
                              <span className="font-mono font-bold text-stone-500">
                                {Number(opt.price || opt.extra_price || 0) > 0
                                  ? `+$${Number(opt.price || opt.extra_price).toLocaleString('es-CO')}`
                                  : 'Incluido'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 3: COSTOS & MARGEN (solo Admin Recetas) ── */}
            {activeTab === 'economics' && showEconomics && (
              <div className="h-full overflow-y-auto custom-scrollbar space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white p-4 rounded-2xl border border-stone-200">
                    <span className="text-[10px] font-black uppercase text-stone-400 block">Costo Receta ({isSubrecipe ? 'Bache' : `${multiplier}×`})</span>
                    <span className="text-2xl font-black text-stone-900 tabular-nums mt-1 block">
                      ${Math.round(totalScaledCost).toLocaleString('es-CO')}
                    </span>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-stone-200">
                    <span className="text-[10px] font-black uppercase text-stone-400 block">Precio Venta ({isSubrecipe ? 'Ref.' : `${multiplier}×`})</span>
                    <span className="text-2xl font-black text-[#1C2B1E] tabular-nums mt-1 block">
                      ${Math.round(targetPrice).toLocaleString('es-CO')}
                    </span>
                  </div>
                  <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200">
                    <span className="text-[10px] font-black uppercase text-emerald-800 block">Margen Bruto</span>
                    <span className={`text-2xl font-black tabular-nums mt-1 block ${grossMargin >= 50 ? 'text-emerald-800' : 'text-amber-800'}`}>
                      {grossMargin.toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 text-[11px] font-black uppercase text-stone-600">
                    Desglose de Costo por Insumo
                  </div>
                  <div className="divide-y divide-stone-100">
                    {ingredients.map((ri, idx) => {
                      const ing = ri.ingredients || {};
                      const qty = (Number(ri.quantity) || 0) * (isSubrecipe ? 1 : multiplier);
                      const lineCost = Number(ri.calculated_cost || 0) * (isSubrecipe ? 1 : multiplier);
                      return (
                        <div key={ri.id || idx} className="px-4 py-2 flex items-center justify-between text-xs">
                          <span className="font-semibold text-stone-800">{ing.name || 'Insumo'}</span>
                          <div className="flex items-center gap-4 tabular-nums">
                            <span className="text-stone-400 font-mono">{Math.round(qty * 10) / 10} {ri.unit || ing.unit || 'g'}</span>
                            <span className="font-black text-stone-900 w-20 text-right">${Math.round(lineCost).toLocaleString('es-CO')}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}

export default KitchenRecipeViewerModal;
