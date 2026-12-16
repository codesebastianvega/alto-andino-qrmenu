import React, { useState, useMemo, useEffect } from 'react';
import { Icon } from '@iconify-icon/react';
import Portal from '../Portal';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../context/AuthContext';
import { translateGroup } from '../../utils/formatters';
import { toast } from '../Toast';

function stripEmoji(str = '') {
  return String(str || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeStr(str = '') {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function scaleTextMeasurements(text, mult) {
  if (!text || mult <= 1) return text;
  return text.replace(/(\b\d+(?:\.\d+)?)\s*(g|gr|gramos|ml|mililitros|oz|onzas)\b/gi, (match, numStr, unit) => {
    const originalNum = parseFloat(numStr);
    if (isNaN(originalNum)) return match;
    const scaled = Math.round(originalNum * mult * 10) / 10;
    return `${scaled}${unit} (${originalNum}${unit} × ${mult})`;
  });
}

/**
 * Adapta un paso genérico de receta a la comanda puntual (0ms, determinístico, multi-tenant):
 * 1) Si el paso describe múltiples bases (arroz / 50-50 / verdes / shari), muestra solo la base pedida.
 * 2) Si el paso tiene variantes "(A) ... (B) ... (C) ...", filtra y muestra solo la variante elegida (o A por defecto).
 * 3) Si el paso pide verificar adiciones, indica si hay adiciones o si no lleva ninguna.
 */
function adaptStepToOrder(st, activeOrderModifiers, comandaAdjustments, effectiveMult, orderNotes = '') {
  const rawDesc = String(st?.desc || st?.description || '').trim();
  const rawTitle = String(st?.title || '').trim();
  const scaledRaw = scaleTextMeasurements(rawDesc, effectiveMult);

  if (!activeOrderModifiers || (activeOrderModifiers.length === 0 && !orderNotes)) {
    return { text: scaledRaw, rawText: scaledRaw, adapted: false, badge: null };
  }

  const combinedMeta = normalizeStr(`${rawTitle} ${rawDesc}`);
  const allOrderText = normalizeStr(
    `${activeOrderModifiers.map(m => `${m.label} ${m.value}`).join(' ')} ${orderNotes}`
  );

  // 1. Paso de selección de base
  const isBaseStep =
    /(seleccion.*base|pesaje.*base|base elegida)/.test(combinedMeta) ||
    (/base/.test(combinedMeta) && /(50\s*\/\s*50|verdes|lechuga|shari)/.test(combinedMeta));

  if (isBaseStep) {
    const baseMod = activeOrderModifiers.find(m => /base/i.test(m.label) || /base/i.test(m.key));
    if (baseMod || comandaAdjustments.isGreensOnly || comandaAdjustments.isHalfHalf) {
      const baseLabel = baseMod?.value || (comandaAdjustments.isGreensOnly ? 'Solo Verdes / Lechuga' : 'Mix 50/50');
      let cleanText = '';
      if (comandaAdjustments.isGreensOnly) {
        cleanText = `Servir ${baseLabel} (~${80 * effectiveMult}g) en el bowl tarado en 0g. Omitir arroz.`;
      } else if (comandaAdjustments.isHalfHalf) {
        cleanText = `Servir ${baseLabel}: ${90 * effectiveMult}g de arroz + ${40 * effectiveMult}g de verdes en el bowl tarado en 0g.`;
      } else {
        cleanText = `Servir ${180 * effectiveMult}g de ${baseLabel} en el bowl tarado en 0g.`;
      }
      return { text: cleanText, rawText: scaledRaw, adapted: true, badge: baseLabel };
    }
  }

  // 2. Paso con variantes etiquetadas (A) ... (B) ... (C) ...
  const branchRegex = /\(\s*([A-D])\s*\)\s*([^:.\n]{2,45}):\s*([\s\S]*?)(?=(?:\(\s*[A-D]\s*\)|$))/g;
  const branches = [];
  let match;
  while ((match = branchRegex.exec(rawDesc)) !== null) {
    branches.push({
      letter: match[1].toUpperCase(),
      label: match[2].replace(/\([^)]*\)/g, '').trim(),
      body: match[3].trim(),
    });
  }

  if (branches.length >= 2) {
    // Buscar si la comanda eligió alguna variante específica (revisar B, C, D primero)
    let chosen = null;
    for (let i = 1; i < branches.length; i++) {
      const words = normalizeStr(branches[i].label)
        .split(/[^a-z0-9]+/)
        .filter(w => w.length >= 4 && !['salsa', 'pollo', 'carne', 'estilo', 'opcion'].includes(w));
      if (words.some(w => allOrderText.includes(w))) {
        chosen = branches[i];
        break;
      }
    }
    // Si no pidió ninguna variante especial, usar (A) estándar / original
    if (!chosen) {
      chosen = branches[0];
    }
    const cleanText = `${chosen.label}: ${scaleTextMeasurements(chosen.body, effectiveMult)}`;
    return { text: cleanText, rawText: scaledRaw, adapted: true, badge: chosen.label };
  }

  // 3. Paso de adiciones extras y cierre
  if (/(adiciones?\s+extras?|verificar.*adiciones)/.test(combinedMeta)) {
    const extraMods = activeOrderModifiers.filter(m =>
      /(adici[oó]n|extra|topping|upgrade)/i.test(`${m.label} ${m.key}`)
    );
    const cleanedClosing = scaledRaw.replace(/^verificar[^.]*\.\s*/i, '').trim();
    if (extraMods.length > 0) {
      const extrasStr = extraMods.map(m => m.value).join(', ');
      return {
        text: `Agregar adiciones pedidas: ${extrasStr}. ${cleanedClosing}`,
        rawText: scaledRaw,
        adapted: true,
        badge: 'Con adiciones',
      };
    }
    if (cleanedClosing) {
      return {
        text: `Sin adiciones extra. ${cleanedClosing}`,
        rawText: scaledRaw,
        adapted: true,
        badge: 'Sin adiciones',
      };
    }
  }

  return { text: scaledRaw, rawText: scaledRaw, adapted: false, badge: null };
}

export function KitchenRecipeViewerModal({
  recipe,
  orderItem = null,
  allRecipes = [],
  isOpen,
  onClose,
  onPrepareBatch,
  showEconomics = true,
  showModifiersTab = true
}) {
  const { activeBrand } = useAuth();
  const orderItemQty = Math.max(1, Number(orderItem?.quantity) || 1);

  const [multiplier, setMultiplier] = useState(orderItemQty);
  const [activeTab, setActiveTab] = useState('prep'); // 'prep' | 'modifiers' | 'economics'
  const [selectedSubrecipe, setSelectedSubrecipe] = useState(null);
  const [checkedSteps, setCheckedSteps] = useState({});
  const [linkedProduct, setLinkedProduct] = useState(null);
  const [modifierHierarchy, setModifierHierarchy] = useState([]);
  const [loadingModifiers, setLoadingModifiers] = useState(false);

  // Orden personalizable de montaje (Drag & Drop + flechas táctiles)
  const [isReordering, setIsReordering] = useState(false);
  const [customOrderIds, setCustomOrderIds] = useState([]);
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [expandedRawSteps, setExpandedRawSteps] = useState({});

  const currentRecipe = selectedSubrecipe || recipe;
  const isSubrecipe = Boolean(currentRecipe?.is_subrecipe);
  const rawIngredients = currentRecipe?.recipe_ingredients || [];

  // Sincronizar multiplicador automáticamente con la cantidad de la comanda al abrir
  useEffect(() => {
    if (isOpen) {
      setMultiplier(Math.max(1, Number(orderItem?.quantity) || 1));
      setActiveTab('prep');
      setCheckedSteps({});
      setIsReordering(false);
    }
  }, [isOpen, orderItem?.id, orderItem?.quantity, recipe?.id]);

  // Cargar orden de montaje guardado para esta receta (brands.config.recipe_ingredient_orders o localStorage)
  useEffect(() => {
    if (!currentRecipe?.id) {
      setCustomOrderIds([]);
      return;
    }
    const brandOrders = activeBrand?.config?.recipe_ingredient_orders || {};
    let saved = brandOrders[currentRecipe.id];
    if (!Array.isArray(saved) || saved.length === 0) {
      try {
        const local = JSON.parse(localStorage.getItem(`aluna_recipe_order_${currentRecipe.id}`) || '[]');
        if (Array.isArray(local) && local.length > 0) saved = local;
      } catch {
        // ignore
      }
    }
    setCustomOrderIds(Array.isArray(saved) ? saved : []);
  }, [currentRecipe?.id, activeBrand?.config?.recipe_ingredient_orders]);

  // Lista ordenada de ingredientes según el orden guardado por el chef
  const ingredients = useMemo(() => {
    if (!customOrderIds || customOrderIds.length === 0) return rawIngredients;
    const rank = new Map(customOrderIds.map((id, idx) => [id, idx]));
    return [...rawIngredients].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id) : 9999;
      const rb = rank.has(b.id) ? rank.get(b.id) : 9999;
      return ra - rb;
    });
  }, [rawIngredients, customOrderIds]);

  // Cargar producto vinculado (foto + modificadores si showModifiersTab)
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

        if (!prodData) {
          if (isMounted) {
            setLinkedProduct(null);
            setModifierHierarchy([]);
            setLoadingModifiers(false);
          }
          return;
        }

        if (!showModifiersTab || !Array.isArray(prodData.modifier_groups) || prodData.modifier_groups.length === 0) {
          if (isMounted) {
            setLinkedProduct(prodData);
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
                .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
              return { ...group, options: sortedOpts };
            });

          setLinkedProduct(prodData);
          setModifierHierarchy(hierarchy);
        }
      } catch (err) {
        console.error('Error loading linked product for recipe viewer:', err);
      } finally {
        if (isMounted) setLoadingModifiers(false);
      }
    }
    loadLinkedProduct();
    return () => { isMounted = false; };
  }, [isOpen, currentRecipe?.id, currentRecipe?.is_subrecipe, currentRecipe?.brand_id, showModifiersTab]);

  // Preferencias limpias de la comanda actual (determinístico, 0ms, sin IA)
  const activeOrderModifiers = useMemo(() => {
    if (!orderItem?.modifiers || typeof orderItem.modifiers !== 'object') return [];
    return Object.entries(orderItem.modifiers)
      .filter(([k, v]) => !String(k).startsWith('_') && v !== null && v !== undefined && String(v).trim() !== '')
      .map(([k, v]) => {
        const val = Array.isArray(v) ? v.join(', ') : (typeof v === 'object' ? (v.name || JSON.stringify(v)) : String(v));
        return {
          key: k,
          label: stripEmoji(translateGroup(k)),
          value: stripEmoji(val),
          rawLower: `${k} ${val}`.toLowerCase(),
        };
      });
  }, [orderItem?.modifiers]);

  // Análisis determinístico de ajustes de base / exclusiones ("50/50", "solo verdes", "sin X")
  const comandaAdjustments = useMemo(() => {
    const allText = `${activeOrderModifiers.map(m => `${m.label} ${m.value}`).join(' ')} ${orderItem?.notes || ''}`.toLowerCase();
    const isHalfHalf = /50\s*\/\s*50|mitad\s+y\s+mitad|mix\s*50/.test(allText);
    const isGreensOnly = !isHalfHalf && /(mix de verdes|lechuga|solo verdes|sin arroz)/.test(allText);

    // Extraer palabras después de "sin " en notas del cliente (ej: "sin cebolla", "sin maní")
    const excludedTerms = [];
    const sinMatches = allText.matchAll(/\bsin\s+([a-záéíóúñ]{3,})/gi);
    for (const m of sinMatches) {
      if (m[1] && !['sopa', 'cubiertos', 'servilletas'].includes(m[1])) {
        excludedTerms.push(m[1].toLowerCase());
      }
    }
    return { isHalfHalf, isGreensOnly, excludedTerms };
  }, [activeOrderModifiers, orderItem?.notes]);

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

  const moveIngredient = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= ingredients.length || fromIdx === toIdx) return;
    const nextList = [...ingredients];
    const [moved] = nextList.splice(fromIdx, 1);
    nextList.splice(toIdx, 0, moved);
    setCustomOrderIds(nextList.map(i => i.id));
  };

  const handleSaveOrder = async () => {
    if (!currentRecipe?.id) return;
    const orderedIds = ingredients.map(i => i.id).filter(Boolean);
    setSavingOrder(true);
    try {
      localStorage.setItem(`aluna_recipe_order_${currentRecipe.id}`, JSON.stringify(orderedIds));
      const brandId = currentRecipe.brand_id || activeBrand?.id;
      if (brandId) {
        const { data: brandRow } = await supabase
          .from('brands')
          .select('config')
          .eq('id', brandId)
          .single();
        const cfg = brandRow?.config || {};
        const nextMap = {
          ...(cfg.recipe_ingredient_orders || {}),
          [currentRecipe.id]: orderedIds,
        };
        await supabase
          .from('brands')
          .update({ config: { ...cfg, recipe_ingredient_orders: nextMap } })
          .eq('id', brandId);
      }
      toast.success('Orden de montaje guardado');
      setIsReordering(false);
    } catch (err) {
      console.error('Error guardando orden de montaje:', err);
      toast.error('Se guardó en este dispositivo, pero falló la sincronización.');
      setIsReordering(false);
    } finally {
      setSavingOrder(false);
    }
  };

  const toggleStep = (stepNum) => {
    setCheckedSteps(prev => ({ ...prev, [stepNum]: !prev[stepNum] }));
  };

  const handleClose = () => {
    setSelectedSubrecipe(null);
    setIsReordering(false);
    setExpandedRawSteps({});
    if (onClose) onClose();
  };

  if (!isOpen || !recipe || !currentRecipe) return null;

  const dishPhoto = currentRecipe.image_url || linkedProduct?.image_url || orderItem?.products?.image_url || null;
  const effectiveMult = isSubrecipe ? 1 : Math.max(1, Number(multiplier) || 1);
  const totalScaledCost = (currentRecipe.total_cost || 0) * effectiveMult;
  const targetPrice = (currentRecipe.target_price || linkedProduct?.price || 0) * effectiveMult;
  const grossMargin = targetPrice > 0 ? ((targetPrice - totalScaledCost) / targetPrice) * 100 : 0;
  const completedStepsCount = steps.filter((s, i) => checkedSteps[s.step || i + 1]).length;

  // Peso total armado (suma de ingredientes en g / gr / ml)
  const totalWeightPerPortion = ingredients.reduce((sum, ri) => {
    const ing = ri.ingredients || {};
    const nameLower = String(ing.name || '').toLowerCase();
    const unitLower = String(ri.unit || ing.unit || 'g').toLowerCase().trim();
    if (!['g', 'gr', 'gramos', 'ml'].includes(unitLower)) return sum;
    let qty = Number(ri.quantity) || 0;
    const isRiceBase = /arroz/.test(nameLower);
    const isExcluded = comandaAdjustments.excludedTerms.some(term => nameLower.includes(term));
    if (isExcluded) qty = 0;
    else if (isRiceBase && comandaAdjustments.isGreensOnly) qty = 0;
    else if (isRiceBase && comandaAdjustments.isHalfHalf) qty = qty * 0.5;
    return sum + qty;
  }, 0);

  return (
    <Portal>
      <div className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-xs flex items-center justify-center p-0 lg:p-6 overflow-hidden animate-in fade-in duration-150">
        {/* Responsive: Full-screen en celular/tablet (<lg), modal centrado en desktop (lg+) */}
        <div className="bg-stone-50 w-full h-full lg:max-w-5xl lg:h-[88vh] lg:max-h-[860px] rounded-none lg:rounded-3xl shadow-2xl flex flex-col overflow-hidden border-0 lg:border lg:border-stone-200">

          {/* ── CABECERA COMPACTA ALUNA (#1C2B1E) ── */}
          <div className="bg-[#1C2B1E] text-white px-4 py-3 sm:px-6 sm:py-3.5 shrink-0 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {selectedSubrecipe ? (
                <button
                  type="button"
                  onClick={() => setSelectedSubrecipe(null)}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 cursor-pointer"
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
                  </p>
                )}
              </div>
            </div>

            {/* Multiplicador inteligente con etiqueta, auto-cantidad e input libre */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {!isSubrecipe && (
                <div
                  className="flex items-center gap-2 bg-white/10 px-2.5 py-1 rounded-xl border border-white/15"
                  title="Escala los gramos y medidas según cuántas porciones vas a preparar juntas"
                >
                  <span className="text-[10px] font-bold text-white/75 uppercase tracking-wider hidden sm:inline">
                    Porciones:
                  </span>

                  {/* Si viene de comanda con 2+, acceso rápido 1× Individual vs N× Comanda */}
                  {orderItemQty > 1 && (
                    <div className="inline-flex items-center gap-1 border-r border-white/15 pr-2">
                      <button
                        type="button"
                        onClick={() => setMultiplier(1)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer ${
                          effectiveMult === 1 ? 'bg-emerald-400 text-[#1C2B1E]' : 'text-white/75 hover:bg-white/10'
                        }`}
                      >
                        1× Indiv.
                      </button>
                      <button
                        type="button"
                        onClick={() => setMultiplier(orderItemQty)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer ${
                          effectiveMult === orderItemQty ? 'bg-amber-400 text-zinc-950' : 'text-white/75 hover:bg-white/10'
                        }`}
                      >
                        {orderItemQty}× Pedido
                      </button>
                    </div>
                  )}

                  {/* Control numérico libre: - [ N ] + */}
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMultiplier(m => Math.max(1, (Number(m) || 1) - 1))}
                      className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white font-black text-xs flex items-center justify-center cursor-pointer"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min="1"
                      max="99"
                      value={multiplier}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setMultiplier(isNaN(val) ? '' : Math.max(1, Math.min(99, val)));
                      }}
                      onBlur={() => {
                        if (!multiplier || Number(multiplier) < 1) setMultiplier(1);
                      }}
                      className="w-10 text-center bg-white/15 text-white font-mono font-black text-xs py-1 rounded-md border border-white/20 focus:outline-none focus:border-emerald-400"
                      aria-label="Cantidad de porciones a preparar"
                    />
                    <button
                      type="button"
                      onClick={() => setMultiplier(m => Math.min(99, (Number(m) || 1) + 1))}
                      className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white font-black text-xs flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {isSubrecipe && onPrepareBatch && (
                <button
                  type="button"
                  onClick={() => onPrepareBatch(currentRecipe)}
                  className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black rounded-xl text-xs cursor-pointer"
                >
                  Preparar Bache
                </button>
              )}

              <button
                type="button"
                onClick={handleClose}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
                title="Cerrar"
              >
                <Icon icon="heroicons:x-mark" className="text-lg" />
              </button>
            </div>
          </div>

          {/* ── TABS (solo si estamos en Admin Recetas con Opciones o Costos) ── */}
          {((showModifiersTab && !isSubrecipe && modifierHierarchy.length > 0) || showEconomics) && (
            <div className="flex items-center justify-between border-b border-stone-200 bg-white px-4 sm:px-6 py-2 shrink-0 gap-2 overflow-x-auto">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('prep')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                    activeTab === 'prep' ? 'bg-[#1C2B1E] text-white' : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  Preparación & Gramera
                </button>

                {showModifiersTab && !isSubrecipe && modifierHierarchy.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('modifiers')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                      activeTab === 'modifiers' ? 'bg-[#1C2B1E] text-white' : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    Opciones del Plato ({modifierHierarchy.length})
                  </button>
                )}

                {showEconomics && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('economics')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                      activeTab === 'economics' ? 'bg-[#1C2B1E] text-white' : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    Costos & Margen
                  </button>
                )}
              </div>

              {activeTab === 'prep' && steps.length > 0 && completedStepsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedSteps({})}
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
              <div className="flex flex-col gap-3.5 md:h-full">
                {/* BANNER INTELIGENTE DE ESTA COMANDA (solo si se abrió desde un pedido real) */}
                {!isSubrecipe && (activeOrderModifiers.length > 0 || orderItem?.notes) && (
                  <div className="shrink-0 rounded-2xl bg-emerald-50/90 border border-emerald-200 px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 bg-emerald-200/70 px-2 py-0.5 rounded-md">
                      Para esta comanda ({orderItemQty}×)
                    </span>
                    {activeOrderModifiers.map(m => (
                      <span key={m.key} className="text-stone-700">
                        <span className="text-stone-500 font-medium">{m.label}:</span>{' '}
                        <strong className="text-[#1C2B1E] font-black">{m.value}</strong>
                      </span>
                    ))}
                    {orderItem?.notes && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-900 font-black border border-rose-200">
                        Nota: {orderItem.notes}
                      </span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 flex-1 min-h-0">
                  {/* IZQUIERDA (5 cols): Foto guía + Gramera & Pesos ordenable */}
                  <div className="md:col-span-5 flex flex-col gap-3 md:h-full md:overflow-y-auto md:pr-1 custom-scrollbar">
                    {dishPhoto && (
                      <div className="relative w-full h-40 rounded-2xl overflow-hidden border border-stone-200 bg-stone-100 shrink-0">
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
                      <div className="px-3.5 py-2.5 bg-stone-50 border-b border-stone-200/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-black uppercase tracking-wider text-stone-700">
                            Gramera ({ingredients.length})
                          </span>
                          {!isSubrecipe && effectiveMult > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black">
                              ×{effectiveMult}
                            </span>
                          )}
                        </div>

                        {ingredients.length > 1 && (
                          isReordering ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setIsReordering(false)}
                                className="text-[10px] font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={savingOrder}
                                onClick={handleSaveOrder}
                                className="px-2.5 py-1 rounded-lg bg-[#1C2B1E] hover:bg-[#2f4131] text-white text-[10px] font-black cursor-pointer disabled:opacity-50"
                              >
                                {savingOrder ? 'Guardando...' : 'Guardar orden'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setIsReordering(true)}
                              className="text-[10px] font-bold text-stone-500 hover:text-[#1C2B1E] inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-stone-200/60 cursor-pointer"
                              title="Arrastra los ingredientes para ordenarlos en el orden real de montaje"
                            >
                              <Icon icon="heroicons:bars-3" className="text-xs" />
                              <span>Ordenar</span>
                            </button>
                          )
                        )}
                      </div>

                      {isReordering && (
                        <div className="px-3.5 py-1.5 bg-amber-50 border-b border-amber-200 text-[10px] font-bold text-amber-900">
                          Arrastra cada fila (o usa ↑ ↓) en el orden exacto de montaje y pulsa <strong>Guardar orden</strong>.
                        </div>
                      )}

                      {/* Alerta de sustitución de base (si pidió Verdes o 50/50) */}
                      {!isSubrecipe && (comandaAdjustments.isGreensOnly || comandaAdjustments.isHalfHalf) && (
                        <div className="px-3.5 py-2 bg-emerald-50 border-b border-emerald-200 text-[11px] font-bold text-emerald-950">
                          {comandaAdjustments.isGreensOnly
                            ? `Base pedida: Solo Verdes / Lechuga (~${80 * effectiveMult}g) · Omitir arroz.`
                            : `Base 50/50: Mitad Arroz + Mitad Verdes (~${40 * effectiveMult}g verdes).`}
                        </div>
                      )}

                      {ingredients.length === 0 ? (
                        <p className="p-4 text-xs text-stone-400 italic text-center">
                          Sin ingredientes cargados en esta receta.
                        </p>
                      ) : (
                        <div className="divide-y divide-stone-100">
                          {ingredients.map((ri, index) => {
                            const ing = ri.ingredients || {};
                            const nameLower = String(ing.name || '').toLowerCase();
                            const baseQty = Number(ri.quantity) || 0;
                            const isRiceBase = /arroz/.test(nameLower);
                            const isExcluded = comandaAdjustments.excludedTerms.some(term => nameLower.includes(term));
                            const omittedByGreens = !isSubrecipe && isRiceBase && comandaAdjustments.isGreensOnly;
                            const halvedByMix = !isSubrecipe && isRiceBase && comandaAdjustments.isHalfHalf;

                            const adjustedBase = (isExcluded || omittedByGreens)
                              ? 0
                              : halvedByMix
                                ? baseQty * 0.5
                                : baseQty;
                            const scaledQty = Math.round(adjustedBase * effectiveMult * 10) / 10;

                            const isPrepSubrecipe = nameLower.includes('subreceta');
                            const matchingSubrecipe = isPrepSubrecipe
                              ? (
                                  (ing.subrecipe_id && allRecipes.find(r => r.id === ing.subrecipe_id)) ||
                                  allRecipes.find(r =>
                                    r.is_subrecipe &&
                                    (nameLower.includes(r.name.toLowerCase().split('(')[0].trim()) ||
                                      r.name.toLowerCase().includes(nameLower.replace(/\(subreceta\)/i, '').trim()))
                                  )
                                )
                              : null;

                            return (
                              <div
                                key={ri.id || index}
                                draggable={isReordering}
                                onDragStart={(e) => {
                                  if (!isReordering) return;
                                  setDraggedIdx(index);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', String(index));
                                }}
                                onDragOver={(e) => {
                                  if (!isReordering) return;
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'move';
                                  if (dragOverIdx !== index) setDragOverIdx(index);
                                }}
                                onDragLeave={() => {
                                  if (dragOverIdx === index) setDragOverIdx(null);
                                }}
                                onDrop={(e) => {
                                  if (!isReordering) return;
                                  e.preventDefault();
                                  const fromIdx = draggedIdx !== null
                                    ? draggedIdx
                                    : parseInt(e.dataTransfer.getData('text/plain'), 10);
                                  if (!isNaN(fromIdx) && fromIdx !== index) {
                                    moveIngredient(fromIdx, index);
                                  }
                                  setDraggedIdx(null);
                                  setDragOverIdx(null);
                                }}
                                onDragEnd={() => {
                                  setDraggedIdx(null);
                                  setDragOverIdx(null);
                                }}
                                className={`px-3.5 py-2 flex items-center justify-between gap-2 transition-colors ${
                                  isReordering ? 'select-none cursor-grab active:cursor-grabbing hover:bg-amber-50/50' : 'hover:bg-stone-50/70'
                                } ${draggedIdx === index ? 'opacity-40 bg-amber-50' : ''} ${
                                  dragOverIdx === index && draggedIdx !== null && draggedIdx !== index
                                    ? 'border-t-2 border-t-emerald-600 bg-emerald-50/40'
                                    : ''
                                } ${(isExcluded || omittedByGreens) ? 'bg-rose-50/40 opacity-65' : ''}`}
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  {isReordering && (
                                    <div className="flex items-center gap-1 shrink-0">
                                      <Icon icon="heroicons:bars-2" className="text-stone-400 text-sm" />
                                      <div className="flex flex-col">
                                        <button
                                          type="button"
                                          onMouseDown={(e) => e.stopPropagation()}
                                          onClick={(e) => { e.stopPropagation(); moveIngredient(index, index - 1); }}
                                          disabled={index === 0}
                                          className="text-[10px] leading-none text-stone-500 hover:text-stone-900 disabled:opacity-25 cursor-pointer"
                                        >
                                          ▲
                                        </button>
                                        <button
                                          type="button"
                                          onMouseDown={(e) => e.stopPropagation()}
                                          onClick={(e) => { e.stopPropagation(); moveIngredient(index, index + 1); }}
                                          disabled={index === ingredients.length - 1}
                                          className="text-[10px] leading-none text-stone-500 hover:text-stone-900 disabled:opacity-25 cursor-pointer"
                                        >
                                          ▼
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className={`text-xs font-bold leading-snug truncate ${
                                      (isExcluded || omittedByGreens) ? 'line-through text-rose-700' : 'text-stone-900'
                                    }`} title={ing.name}>
                                      {ing.name || 'Insumo'}
                                    </p>
                                    {omittedByGreens && (
                                      <span className="text-[10px] font-bold text-rose-600 block">Omitir · Pidió Verdes</span>
                                    )}
                                    {isExcluded && (
                                      <span className="text-[10px] font-bold text-rose-600 block">Omitir · Nota cliente</span>
                                    )}
                                    {halvedByMix && (
                                      <span className="text-[10px] font-bold text-emerald-700 block">Mitad (Base 50/50)</span>
                                    )}
                                    {matchingSubrecipe && !isReordering && (
                                      <button
                                        type="button"
                                        onClick={() => setSelectedSubrecipe(matchingSubrecipe)}
                                        className="text-[10px] font-black text-emerald-700 hover:underline cursor-pointer inline-flex items-center gap-0.5"
                                      >
                                        Ver sub-receta →
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <span className={`font-mono text-sm font-black tabular-nums shrink-0 px-2 py-0.5 rounded-lg ${
                                  (isExcluded || omittedByGreens)
                                    ? 'bg-rose-100 text-rose-700 line-through'
                                    : effectiveMult > 1 && !isSubrecipe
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

                      {/* Peso total armado (Control de calidad rápido en gramera) */}
                      {totalWeightPerPortion > 0 && (
                        <div className="px-3.5 py-2.5 bg-stone-50 border-t border-stone-200 flex items-center justify-between text-[11px]">
                          <span className="font-bold text-stone-500">Peso control armado</span>
                          <span className="font-mono font-black text-[#1C2B1E] tabular-nums">
                            ~{Math.round(totalWeightPerPortion)}g / porción
                            {effectiveMult > 1 && !isSubrecipe ? ` (${Math.round(totalWeightPerPortion * effectiveMult)}g total)` : ''}
                          </span>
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
                          {completedStepsCount > 0 ? `${completedStepsCount}/${steps.length} hechos` : 'Toca para tachar'}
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
                            const adapted = !isSubrecipe
                              ? adaptStepToOrder(st, activeOrderModifiers, comandaAdjustments, effectiveMult, orderItem?.notes || '')
                              : {
                                  text: scaleTextMeasurements(st.desc || st.description || '', effectiveMult),
                                  rawText: scaleTextMeasurements(st.desc || st.description || '', effectiveMult),
                                  adapted: false,
                                  badge: null,
                                };
                            const showRaw = Boolean(expandedRawSteps[stepNum]);
                            const bodyText = showRaw ? adapted.rawText : adapted.text;

                            return (
                              <div
                                key={stepNum}
                                onClick={() => toggleStep(stepNum)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    toggleStep(stepNum);
                                  }
                                }}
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
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    {st.title && st.title !== `Paso ${stepNum}` && (
                                      <p className={`text-xs font-black uppercase tracking-wide ${isDone ? 'line-through text-stone-400' : 'text-[#1C2B1E]'}`}>
                                        {st.title}
                                      </p>
                                    )}
                                    {adapted.adapted && (
                                      <div className="flex items-center gap-1.5">
                                        {adapted.badge && (
                                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-200">
                                            {adapted.badge}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedRawSteps(prev => ({ ...prev, [stepNum]: !prev[stepNum] }));
                                          }}
                                          className="text-[10px] font-bold text-stone-400 hover:text-stone-700 underline cursor-pointer"
                                        >
                                          {showRaw ? 'Ver resumido' : 'Ver completo'}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <p className={`text-xs sm:text-sm leading-relaxed mt-1 ${isDone ? 'line-through text-stone-400' : 'text-stone-800 font-medium'}`}>
                                    {bodyText}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 2: OPCIONES DEL PLATO (solo Admin Recetas) ── */}
            {activeTab === 'modifiers' && showModifiersTab && (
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
                    <span className="text-[10px] font-black uppercase text-stone-400 block">Costo Receta ({isSubrecipe ? 'Bache' : `${effectiveMult}×`})</span>
                    <span className="text-2xl font-black text-stone-900 tabular-nums mt-1 block">
                      ${Math.round(totalScaledCost).toLocaleString('es-CO')}
                    </span>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-stone-200">
                    <span className="text-[10px] font-black uppercase text-stone-400 block">Precio Venta ({isSubrecipe ? 'Ref.' : `${effectiveMult}×`})</span>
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
                      const qty = (Number(ri.quantity) || 0) * effectiveMult;
                      const lineCost = Number(ri.calculated_cost || 0) * effectiveMult;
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
