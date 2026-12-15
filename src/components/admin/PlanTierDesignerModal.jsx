import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  Sparkles,
  Check,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  TrendingUp,
  Wallet,
  ShieldCheck
} from 'lucide-react';
import { formatCOP } from '../../utils/money';

const round500 = (val) => Math.round(Number(val || 0) / 500) * 500;

export default function PlanTierDesignerModal({
  isOpen,
  onClose,
  editingTierId,
  initialTier,
  allProducts = [],
  categories = [],
  saving = false,
  onSave
}) {
  const activeProducts = useMemo(
    () =>
      (allProducts || [])
        .map(p => ({
          ...p,
          category_id: p.category_id || p.categoryId || p._supabase?.category_id || null,
          cost: Number(p.cost ?? p._supabase?.cost ?? 0),
          price: Number(p.price ?? p._supabase?.price ?? 0),
          config_options: p.config_options || p.configOptions || p._supabase?.config_options || {}
        }))
        .filter(p => p && !p.is_addon && p.is_active !== false && p.category_id),
    [allProducts]
  );

  const groupedCategories = useMemo(() => {
    const validCats = (categories || []).filter(c => c && c.id && c.id !== 'especiales-del-dia' && c.slug !== 'especiales-del-dia');
    const matchedIds = new Set();
    const groups = validCats
      .map(cat => {
        const prods = activeProducts
          .filter(p => p.category_id === cat.id || (cat.slug && p.category_id === cat.slug))
          .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
        prods.forEach(p => matchedIds.add(p.id));
        return { ...cat, products: prods };
      })
      .filter(cat => cat.products.length > 0);

    const unmatched = activeProducts.filter(p => !matchedIds.has(p.id));
    if (unmatched.length > 0) {
      groups.push({ id: '__otros__', name: 'Otros platos activos', products: unmatched });
    }
    return groups;
  }, [categories, activeProducts]);

  const [form, setForm] = useState({
    label: '',
    short_label: '',
    total_credits: 10,
    validity_days: 20,
    plan_price: 150000,
    bowl_value: 17000,
    includes_delivery: false,
    delivery_fee: 5000,
    owner_delivery_cost: 0,
    allow_split_payment: false,
    split_surcharge_pct: 5,
    allow_upgrade_outside: true,
    eligible_product_ids: [],
    description: ''
  });

  const [expandedCatIds, setExpandedCatIds] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    const t = initialTier || {};
    let resolvedProdIds = Array.isArray(t.eligible_product_ids) ? [...t.eligible_product_ids] : [];
    // Retrocompatibilidad: si el plan viejo tenía eligible_category_ids o linked_product_id, expandir a sus productos
    if (resolvedProdIds.length === 0 && Array.isArray(t.eligible_category_ids) && t.eligible_category_ids.length > 0) {
      resolvedProdIds = activeProducts
        .filter(p => t.eligible_category_ids.includes(p.category_id))
        .map(p => p.id);
    }
    if (resolvedProdIds.length === 0 && t.coverage_type === 'diy' && t.linked_product_id) {
      resolvedProdIds = [t.linked_product_id];
    }

    setForm({
      label: t.label || '',
      short_label: t.short_label || '',
      total_credits: Number(t.total_credits) || 10,
      validity_days: Number(t.validity_days) || 20,
      plan_price: Number(t.plan_price) || 150000,
      bowl_value: Number(t.bowl_value) || 17000,
      includes_delivery: Boolean(t.includes_delivery),
      delivery_fee: Number(t.delivery_fee ?? 5000),
      owner_delivery_cost: Number(t.owner_delivery_cost ?? 0),
      allow_split_payment: Boolean(t.allow_split_payment),
      split_surcharge_pct: Number(t.split_surcharge_pct ?? 5),
      allow_upgrade_outside: t.allow_upgrade_outside !== false,
      eligible_product_ids: resolvedProdIds,
      description: t.description || ''
    });

    // Abrir por defecto la primera categoría o las que ya tengan productos seleccionados
    const initialExpanded = {};
    groupedCategories.forEach((cat, idx) => {
      const hasSelected = cat.products.some(p => resolvedProdIds.includes(p.id));
      if (hasSelected || idx === 0) initialExpanded[cat.id] = true;
    });
    setExpandedCatIds(initialExpanded);
  }, [isOpen, initialTier, activeProducts, groupedCategories]);

  const selectedProducts = useMemo(() => {
    const idSet = new Set(form.eligible_product_ids || []);
    return activeProducts.filter(p => idSet.has(p.id));
  }, [activeProducts, form.eligible_product_ids]);

  // Cálculos financieros en tiempo real
  const finance = useMemo(() => {
    const credits = Math.max(1, Number(form.total_credits) || 1);
    const planPrice = Math.max(0, Number(form.plan_price) || 0);
    const pricePerCredit = Math.round(planPrice / credits);

    const hasSelected = selectedProducts.length > 0;
    const avgRegularPrice = hasSelected
      ? Math.round(selectedProducts.reduce((s, p) => s + (Number(p.price) || 0), 0) / selectedProducts.length)
      : Number(form.bowl_value) || 0;
    const maxRegularPrice = hasSelected
      ? Math.max(...selectedProducts.map(p => Number(p.price) || 0))
      : Number(form.bowl_value) || 0;

    // Valor cubierto real por crédito (si seleccionó platos, el tope es el precio del plato más alto incluido; si no, bowl_value)
    const coveredValue = hasSelected ? maxRegularPrice : (Number(form.bowl_value) || 0);

    const clientDeliveryValuePerDay = form.includes_delivery ? (Number(form.delivery_fee) || 5000) : 0;
    const ownerDeliveryCostPerDay = form.includes_delivery ? Math.max(0, Number(form.owner_delivery_cost) || 0) : 0;

    const regularDishesTotal = credits * avgRegularPrice;
    const regularDeliveryTotal = credits * clientDeliveryValuePerDay;
    const regularTotalValue = regularDishesTotal + regularDeliveryTotal;
    const clientSavings = regularTotalValue - planPrice;
    const discountPct = regularTotalValue > 0 ? ((regularTotalValue - planPrice) / regularTotalValue) * 100 : 0;
    const isOverpriced = planPrice > credits * (maxRegularPrice + clientDeliveryValuePerDay) && planPrice > 0;

    // Análisis por plato con costo real de receta
    const dishAnalysis = selectedProducts
      .map(p => {
        const cost = Number(p.cost) || 0;
        const netRevenuePerCredit = pricePerCredit - ownerDeliveryCostPerDay;
        const netProfit = netRevenuePerCredit - cost;
        const marginPct = pricePerCredit > 0 ? (netProfit / pricePerCredit) * 100 : 0;
        return {
          id: p.id,
          name: p.name,
          price: Number(p.price) || 0,
          cost,
          isDiy: Boolean(p.config_options?.is_diy),
          netProfit,
          marginPct
        };
      })
      .sort((a, b) => a.netProfit - b.netProfit); // Peor margen primero para visibilidad inmediata

    const avgDishCost = dishAnalysis.length > 0
      ? Math.round(dishAnalysis.reduce((s, d) => s + d.cost, 0) / dishAnalysis.length)
      : 0;
    const worstDish = dishAnalysis[0] || null;
    const worstDishCost = worstDish ? worstDish.cost : 0;

    const totalOwnerDeliveryCost = credits * ownerDeliveryCostPerDay;
    const worstCaseTotalProfit = planPrice - (credits * worstDishCost) - totalOwnerDeliveryCost;
    const avgCaseTotalProfit = planPrice - (credits * avgDishCost) - totalOwnerDeliveryCost;
    const worstMarginPct = planPrice > 0 ? (worstCaseTotalProfit / planPrice) * 100 : 0;
    const avgMarginPct = planPrice > 0 ? (avgCaseTotalProfit / planPrice) * 100 : 0;

    // Pago en 2 contados (con menor descuento / recargo configurable)
    const splitSurcharge = Math.max(0, Number(form.split_surcharge_pct) || 0);
    const splitTotalPrice = round500(planPrice * (1 + splitSurcharge / 100));
    const splitInstallment = Math.ceil(splitTotalPrice / 2);
    const splitClientSavings = regularTotalValue - splitTotalPrice;

    return {
      credits,
      planPrice,
      pricePerCredit,
      avgRegularPrice,
      maxRegularPrice,
      coveredValue,
      regularDishesTotal,
      regularDeliveryTotal,
      clientDeliveryValuePerDay,
      ownerDeliveryCostPerDay,
      regularTotalValue,
      clientSavings,
      discountPct,
      isOverpriced,
      dishAnalysis,
      worstDish,
      worstDishCost,
      avgDishCost,
      totalOwnerDeliveryCost,
      worstCaseTotalProfit,
      avgCaseTotalProfit,
      worstMarginPct,
      avgMarginPct,
      splitTotalPrice,
      splitInstallment,
      splitClientSavings
    };
  }, [form, selectedProducts]);

  if (!isOpen) return null;

  const toggleProduct = (productId) => {
    setForm(prev => {
      const exists = prev.eligible_product_ids.includes(productId);
      const nextIds = exists
        ? prev.eligible_product_ids.filter(id => id !== productId)
        : [...prev.eligible_product_ids, productId];
      const nextProds = activeProducts.filter(p => nextIds.includes(p.id));
      const nextMaxPrice = nextProds.length > 0
        ? Math.max(...nextProds.map(p => Number(p.price) || 0))
        : prev.bowl_value;
      return {
        ...prev,
        eligible_product_ids: nextIds,
        bowl_value: nextMaxPrice
      };
    });
  };

  const toggleCategoryAll = (cat) => {
    const catProdIds = cat.products.map(p => p.id);
    const allSelected = catProdIds.every(id => form.eligible_product_ids.includes(id));
    setForm(prev => {
      const nextIds = allSelected
        ? prev.eligible_product_ids.filter(id => !catProdIds.includes(id))
        : Array.from(new Set([...prev.eligible_product_ids, ...catProdIds]));
      const nextProds = activeProducts.filter(p => nextIds.includes(p.id));
      const nextMaxPrice = nextProds.length > 0
        ? Math.max(...nextProds.map(p => Number(p.price) || 0))
        : prev.bowl_value;
      return {
        ...prev,
        eligible_product_ids: nextIds,
        bowl_value: nextMaxPrice
      };
    });
  };

  const handlePricePerCreditChange = (val) => {
    const perCredit = Math.max(0, Number(val) || 0);
    setForm(prev => ({
      ...prev,
      plan_price: perCredit * Math.max(1, Number(prev.total_credits) || 1)
    }));
  };

  const applyQuickDiscount = (pct) => {
    const basePerDay = finance.avgRegularPrice + (form.includes_delivery ? (Number(form.delivery_fee) || 5000) : 0);
    if (basePerDay <= 0) return;
    const discountedPerDay = round500(basePerDay * (1 - pct / 100));
    setForm(prev => ({
      ...prev,
      plan_price: discountedPerDay * Math.max(1, Number(prev.total_credits) || 1)
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.label.trim()) return;
    const hasDiy = selectedProducts.some(p => p.config_options?.is_diy);
    const firstDiy = selectedProducts.find(p => p.config_options?.is_diy);
    const selectedCatIds = Array.from(new Set(selectedProducts.map(p => p.category_id).filter(Boolean)));

    onSave({
      id: editingTierId || `tier-${Date.now()}`,
      label: form.label.trim(),
      short_label: form.short_label.trim() || form.label.trim().slice(0, 24),
      total_credits: finance.credits,
      plan_price: finance.planPrice,
      bowl_value: finance.coveredValue,
      validity_days: Math.max(1, Number(form.validity_days) || 15),
      includes_delivery: Boolean(form.includes_delivery),
      delivery_fee: form.includes_delivery ? 0 : (Number(form.delivery_fee) || 0),
      owner_delivery_cost: form.includes_delivery ? Math.max(0, Number(form.owner_delivery_cost) || 0) : 0,
      allow_split_payment: Boolean(form.allow_split_payment),
      split_surcharge_pct: Number(form.split_surcharge_pct) || 5,
      split_total_price: form.allow_split_payment ? finance.splitTotalPrice : finance.planPrice,
      allow_upgrade_outside: Boolean(form.allow_upgrade_outside),
      eligible_product_ids: form.eligible_product_ids,
      eligible_category_ids: selectedCatIds,
      coverage_type: hasDiy && selectedProducts.length === 1 ? 'diy' : 'categories',
      linked_product_id: firstDiy?.id || '',
      badge: `${finance.credits} créditos (${formatCOP(finance.pricePerCredit)}/día)`,
      description:
        form.description.trim() ||
        (selectedProducts.length > 0
          ? `Incluye ${selectedProducts.length} plato(s) seleccionables${form.includes_delivery ? ' + domicilio incluido' : ''}`
          : `${finance.credits} almuerzos prepago`)
    });
  };

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5">
      <div className="bg-white rounded-3xl max-w-5xl w-full shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[93vh]">
        {/* Header del Diseñador */}
        <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50/70 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                Diseñador Financiero de Planes
              </span>
              <span className="text-xs text-stone-400 font-semibold">
                Conectado a tus costos reales de receta
              </span>
            </div>
            <h3 className="text-lg font-black text-stone-900 mt-0.5">
              {editingTierId ? 'Editar Paquete / Suscripción' : 'Crear Nuevo Paquete / Suscripción'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white border border-stone-200 text-stone-500 hover:text-stone-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cuerpo 2 Columnas */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-stone-200">
          {/* COLUMNA IZQUIERDA (7 cols): Constructor */}
          <div className="lg:col-span-7 p-5 sm:p-6 space-y-5">
            {/* 1. Identidad y Duración */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Nombre del Plan *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.label}
                    onChange={e => setForm(prev => ({ ...prev, label: e.target.value }))}
                    placeholder="Ej: Plan 10 Bentos Económicos"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Vigencia (Días)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.validity_days}
                    onChange={e => setForm(prev => ({ ...prev, validity_days: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-2xl p-3">
                <div>
                  <span className="text-[11px] font-black uppercase text-stone-600 block">
                    Cantidad de Créditos (Comidas)
                  </span>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    {[5, 10, 20, 30].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          const perDay = finance.pricePerCredit || finance.avgRegularPrice || 15000;
                          setForm(prev => ({
                            ...prev,
                            total_credits: preset,
                            validity_days: preset === 5 ? 10 : preset === 10 ? 20 : preset === 20 ? 35 : 45,
                            plan_price: perDay * preset
                          }));
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black border cursor-pointer transition-colors ${
                          Number(form.total_credits) === preset
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {preset} días
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={form.total_credits}
                  onChange={e => {
                    const nextCredits = Math.max(1, Number(e.target.value) || 1);
                    setForm(prev => ({
                      ...prev,
                      total_credits: nextCredits,
                      plan_price: (finance.pricePerCredit || 15000) * nextCredits
                    }));
                  }}
                  className="w-20 px-3 py-2 rounded-xl border border-stone-300 bg-white text-center text-sm font-black"
                />
              </div>
            </div>

            {/* 2. Selector Unificado de Platos (Categorías + Platos individuales + múltiples DIY) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-[11px] font-black uppercase text-stone-700 block">
                    Platos Incluidos en este Plan ({selectedProducts.length} seleccionados)
                  </label>
                  <p className="text-[11px] text-stone-500">
                    Marca una categoría entera o elige platos exactos (incluidos tus armadores DIY). Desmarca los platos caros que no te convengan.
                  </p>
                </div>
                {selectedProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, eligible_product_ids: [] }))}
                    className="text-[11px] font-bold text-stone-400 hover:text-stone-800 underline cursor-pointer shrink-0"
                  >
                    Limpiar
                  </button>
                )}
              </div>

              <div className="border border-stone-200 rounded-2xl divide-y divide-stone-100 max-h-60 overflow-y-auto bg-white">
                {groupedCategories.map(cat => {
                  const catProdIds = cat.products.map(p => p.id);
                  const selectedInCat = catProdIds.filter(id => form.eligible_product_ids.includes(id)).length;
                  const allSelected = selectedInCat === catProdIds.length && catProdIds.length > 0;
                  const isExpanded = Boolean(expandedCatIds[cat.id]);

                  return (
                    <div key={cat.id} className="text-xs">
                      <div className="flex items-center justify-between px-3 py-2.5 bg-stone-50/70 hover:bg-stone-100/70 transition-colors">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => setExpandedCatIds(prev => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                            className="p-0.5 text-stone-400 hover:text-stone-800 cursor-pointer"
                          >
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleCategoryAll(cat)}
                            className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors ${
                              allSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : selectedInCat > 0
                                  ? 'bg-emerald-100 border-emerald-500 text-emerald-700'
                                  : 'bg-white border-stone-300'
                            }`}
                          >
                            {(allSelected || selectedInCat > 0) && <Check className="w-3 h-3" />}
                          </button>
                          <span
                            onClick={() => setExpandedCatIds(prev => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                            className="font-black text-stone-800 truncate cursor-pointer"
                          >
                            {cat.name}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-stone-400 shrink-0">
                          {selectedInCat}/{cat.products.length}
                        </span>
                      </div>

                      {isExpanded && (
                        <div className="divide-y divide-stone-100 bg-white">
                          {cat.products.map(prod => {
                            const checked = form.eligible_product_ids.includes(prod.id);
                            const isDiy = Boolean(prod.config_options?.is_diy);
                            return (
                              <label
                                key={prod.id}
                                className={`flex items-center justify-between gap-2 px-3 py-2 pl-9 cursor-pointer transition-colors ${
                                  checked ? 'bg-emerald-50/50' : 'hover:bg-stone-50'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleProduct(prod.id)}
                                    className="w-3.5 h-3.5 accent-emerald-600 rounded cursor-pointer shrink-0"
                                  />
                                  <span className="font-semibold text-stone-800 truncate">{prod.name}</span>
                                  {isDiy && (
                                    <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[9px] font-black shrink-0">
                                      ✨ DIY
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0 tabular-nums text-[11px]">
                                  <span className="text-stone-400">
                                    Costo: <strong className="text-stone-600">{formatCOP(prod.cost || 0)}</strong>
                                  </span>
                                  <span className="font-black text-stone-900">
                                    {formatCOP(prod.price || 0)}
                                  </span>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Fijación de Precio Sincronizada + Domicilio + 2 Contados */}
            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase text-stone-700">
                  Precio del Plan (Pago Único)
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-bold text-stone-400 mr-1">Descuento rápido:</span>
                  {[5, 10, 15, 20].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyQuickDiscount(pct)}
                      className="px-2 py-0.5 rounded-md bg-white border border-stone-200 hover:border-emerald-500 hover:text-emerald-700 text-[10px] font-black text-stone-600 cursor-pointer"
                    >
                      -{pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Precio / Comida ($)
                  </label>
                  <input
                    type="number"
                    step="500"
                    value={finance.pricePerCredit === 0 ? '' : finance.pricePerCredit}
                    onChange={e => handlePricePerCreditChange(e.target.value)}
                    placeholder="13000"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-emerald-800"
                  />
                  <span className="text-[10px] text-stone-400 block mt-0.5">Lo que paga el cliente por día.</span>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Total Pago Único ($)
                  </label>
                  <input
                    type="number"
                    step="1000"
                    value={form.plan_price === 0 ? '' : form.plan_price}
                    onChange={e => setForm(prev => ({ ...prev, plan_price: Number(e.target.value) || 0 }))}
                    placeholder="130000"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-stone-900"
                  />
                  <span className="text-[10px] text-stone-400 block mt-0.5">Total prepagado hoy.</span>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Valor Cubierto / Crédito
                  </label>
                  <input
                    type="number"
                    value={finance.coveredValue === 0 ? '' : finance.coveredValue}
                    disabled={selectedProducts.length > 0}
                    onChange={e => setForm(prev => ({ ...prev, bowl_value: Number(e.target.value) || 0 }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm font-bold ${
                      selectedProducts.length > 0
                        ? 'bg-stone-100 border-stone-200 text-stone-500 cursor-not-allowed'
                        : 'bg-white border-stone-300 text-stone-900'
                    }`}
                  />
                  <span className="text-[10px] text-stone-400 block mt-0.5">
                    {selectedProducts.length > 0 ? 'Auto según plato más alto marcado.' : 'Tope que descuenta 1 crédito.'}
                  </span>
                </div>
              </div>

              {/* Domicilio + Costo real del domiciliario */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-200/70">
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Domicilio para el Cliente
                  </label>
                  <select
                    value={form.includes_delivery ? 'yes' : 'no'}
                    onChange={e => setForm(prev => ({ ...prev, includes_delivery: e.target.value === 'yes' }))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                  >
                    <option value="no">Aparte (el cliente paga su envío)</option>
                    <option value="yes">Incluido ($0 para el cliente)</option>
                  </select>
                  <span className="text-[10px] text-stone-400 block mt-0.5">
                    {form.includes_delivery
                      ? 'El cliente no paga domicilio; se suma a su ahorro.'
                      : 'No afecta tu margen; el envío se cobra aparte.'}
                  </span>
                </div>
                {form.includes_delivery ? (
                  <div>
                    <label className="block text-[10px] font-black uppercase text-amber-700 mb-1">
                      Tu costo real de envío / entrega ($)
                    </label>
                    <input
                      type="number"
                      step="500"
                      value={form.owner_delivery_cost === 0 ? '' : form.owner_delivery_cost}
                      onChange={e => setForm(prev => ({ ...prev, owner_delivery_cost: Number(e.target.value) || 0 }))}
                      placeholder="0 (ej. 4000 si pagas domiciliario)"
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold"
                    />
                    <span className="text-[10px] text-amber-700/80 block mt-0.5">
                      Se resta de tu ganancia neta para no inflar el margen.
                    </span>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Tarifa Envío Referencial ($)
                    </label>
                    <input
                      type="number"
                      step="500"
                      value={form.delivery_fee === 0 ? '' : form.delivery_fee}
                      onChange={e => setForm(prev => ({ ...prev, delivery_fee: Number(e.target.value) || 0 }))}
                      placeholder="5000"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                    />
                    <span className="text-[10px] text-stone-400 block mt-0.5">
                      Lo que normalmente cuesta el envío aparte.
                    </span>
                  </div>
                )}
              </div>

              {/* Opción Pago en 2 Contados + Upgrade */}
              <div className="pt-2 border-t border-stone-200/70 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-stone-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.allow_split_payment}
                      onChange={e => setForm(prev => ({ ...prev, allow_split_payment: e.target.checked }))}
                      className="w-4 h-4 accent-emerald-600 cursor-pointer"
                    />
                    <span>Permitir pago en 2 contados (50% hoy + 50% a mitad)</span>
                  </label>
                  {form.allow_split_payment && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-stone-500 font-semibold">Recargo 2 cuotas:</span>
                      <input
                        type="number"
                        min="0"
                        max="25"
                        value={form.split_surcharge_pct}
                        onChange={e => setForm(prev => ({ ...prev, split_surcharge_pct: Number(e.target.value) || 0 }))}
                        className="w-14 px-2 py-1 rounded-lg border border-stone-300 bg-white text-center font-black"
                      />
                      <span className="font-bold text-stone-600">%</span>
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-stone-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.allow_upgrade_outside}
                    onChange={e => setForm(prev => ({ ...prev, allow_upgrade_outside: e.target.checked }))}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                  <span>Permitir pedir platos más caros pagando solo la diferencia (Pago Híbrido)</span>
                </label>
              </div>
            </div>
          </div>

          {/* COLUMNA DERECHA (5 cols): Simulador Financiero en Vivo */}
          <div className="lg:col-span-5 p-5 sm:p-6 bg-stone-50/80 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              {/* 1. Caja que recibes de golpe */}
              <div className="rounded-2xl bg-stone-900 text-white p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5" />
                    Caja que recibes de golpe hoy
                  </span>
                  <span className="text-[10px] font-bold text-white/60">
                    {finance.credits} créditos
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-white tabular-nums">
                    {formatCOP(finance.planPrice)}
                  </span>
                  <span className="text-xs font-bold text-emerald-300">
                    {formatCOP(finance.pricePerCredit)} / comida
                  </span>
                </div>

                {form.allow_split_payment && (
                  <div className="pt-2 border-t border-white/10 text-[11px] flex items-center justify-between text-white/80">
                    <span>En 2 contados (+{form.split_surcharge_pct}%):</span>
                    <span className="font-black text-amber-300">
                      2 × {formatCOP(finance.splitInstallment)} ({formatCOP(finance.splitTotalPrice)})
                    </span>
                  </div>
                )}
              </div>

              {/* 2. Lado del Cliente (Descuento cedido = Ahorro del cliente) */}
              <div
                className={`rounded-2xl border p-3.5 space-y-1.5 ${
                  finance.isOverpriced
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-white border-stone-200 text-stone-900'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-black uppercase tracking-wider text-stone-500">
                    Lo que dejas de recibir (= Ahorro del cliente)
                  </span>
                  <span className={`px-2 py-0.5 rounded-full font-black text-[10px] ${
                    form.includes_delivery ? 'bg-sky-100 text-sky-800' : 'bg-stone-100 text-stone-600'
                  }`}>
                    {form.includes_delivery ? '🛵 Con Domicilio' : '📦 Solo Platos'}
                  </span>
                </div>

                {finance.isOverpriced ? (
                  <div className="flex items-start gap-2 text-xs font-bold text-rose-700 pt-1">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Las cuentas no dan: el cliente pagaría {formatCOP(Math.abs(finance.clientSavings))} MÁS caro que pedir suelto. Baja el precio o incluye domicilio.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1 pt-1 text-xs">
                    <div className="flex items-center justify-between text-stone-500">
                      <span>Platos en carta ({finance.credits}× {formatCOP(finance.avgRegularPrice)})</span>
                      <span className="font-bold text-stone-700 tabular-nums">{formatCOP(finance.regularDishesTotal)}</span>
                    </div>
                    {form.includes_delivery && (
                      <div className="flex items-center justify-between text-sky-700">
                        <span>+ Envíos gratis incluidos ({finance.credits}× {formatCOP(finance.clientDeliveryValuePerDay)})</span>
                        <span className="font-bold tabular-nums">+{formatCOP(finance.regularDeliveryTotal)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1.5 border-t border-stone-100">
                      <span className="font-bold text-stone-700">
                        Total regular: {formatCOP(finance.regularTotalValue)}
                      </span>
                      <span className="text-sm font-black text-emerald-700 tabular-nums">
                        Ahorra {formatCOP(Math.max(0, finance.clientSavings))}
                        {finance.discountPct > 0 ? ` (-${finance.discountPct.toFixed(0)}%)` : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Rentabilidad Real del Restaurante */}
              <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                    Tu Rentabilidad Real (Con Recetas)
                  </span>
                </div>

                {selectedProducts.length === 0 ? (
                  <p className="text-xs text-stone-400 italic py-2">
                    Marca al menos 1 plato a la izquierda para calcular tu costo real y tu ganancia garantizada.
                  </p>
                ) : (
                  <>
                    <div className="rounded-xl bg-stone-50 border border-stone-200/80 px-3 py-2 text-[11px] space-y-1 tabular-nums">
                      <div className="flex items-center justify-between text-stone-600">
                        <span>Ingreso del plan</span>
                        <span className="font-bold text-stone-900">+{formatCOP(finance.planPrice)}</span>
                      </div>
                      <div className="flex items-center justify-between text-stone-600">
                        <span>Insumos ({finance.credits}× peor caso: {finance.worstDish?.name})</span>
                        <span className="font-bold text-rose-600">-{formatCOP(finance.credits * finance.worstDishCost)}</span>
                      </div>
                      {form.includes_delivery && (
                        <div className="flex items-center justify-between text-amber-800">
                          <span>Costo tus envíos ({finance.credits}× {formatCOP(finance.ownerDeliveryCostPerDay)})</span>
                          <span className="font-bold">-{formatCOP(finance.totalOwnerDeliveryCost)}</span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className={`rounded-xl p-2.5 border ${
                        finance.worstCaseTotalProfit <= 0
                          ? 'bg-rose-50 border-rose-300'
                          : finance.worstMarginPct < 35
                            ? 'bg-amber-50 border-amber-200'
                            : 'bg-emerald-50/70 border-emerald-200'
                      }`}>
                        <span className="text-[10px] font-bold uppercase text-stone-500 block">
                          Peor Caso Garantizado
                        </span>
                        <span className={`text-base font-black block mt-0.5 tabular-nums ${
                          finance.worstCaseTotalProfit <= 0 ? 'text-rose-700' : 'text-emerald-800'
                        }`}>
                          {formatCOP(finance.worstCaseTotalProfit)}
                        </span>
                        <span className="text-[10px] font-bold text-stone-600">
                          {finance.worstMarginPct.toFixed(1)}% margen neto
                        </span>
                      </div>

                      <div className="rounded-xl p-2.5 bg-stone-50 border border-stone-200">
                        <span className="text-[10px] font-bold uppercase text-stone-500 block">
                          Escenario Promedio
                        </span>
                        <span className="text-base font-black text-stone-900 block mt-0.5 tabular-nums">
                          {formatCOP(finance.avgCaseTotalProfit)}
                        </span>
                        <span className="text-[10px] font-bold text-stone-500">
                          {finance.avgMarginPct.toFixed(1)}% margen neto
                        </span>
                      </div>
                    </div>

                    {/* Mini-tabla Semáforo por Plato */}
                    <div className="space-y-1.5 pt-1">
                      <span className="text-[10px] font-black uppercase text-stone-400 block">
                        Rentabilidad por plato incluido ({finance.dishAnalysis.length})
                      </span>
                      <div className="max-h-44 overflow-y-auto divide-y divide-stone-100 border border-stone-100 rounded-xl">
                        {finance.dishAnalysis.map(d => {
                          const dot = d.netProfit <= 0 || d.marginPct < 25
                            ? 'bg-rose-500'
                            : d.marginPct < 45
                              ? 'bg-amber-400'
                              : 'bg-emerald-500';
                          return (
                            <div key={d.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] bg-white">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
                                <span className="font-bold text-stone-800 truncate">{d.name}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                <span className="text-stone-400">-{formatCOP(d.cost)}</span>
                                <span className={`font-black ${d.netProfit <= 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                                  {d.netProfit >= 0 ? '+' : ''}{formatCOP(d.netProfit)}
                                </span>
                                <span className="text-[10px] font-bold text-stone-500 w-9 text-right">
                                  {d.marginPct.toFixed(0)}%
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Footer Acciones */}
            <div className="pt-4 border-t border-stone-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-white border border-stone-200 text-stone-700 font-bold text-xs cursor-pointer hover:bg-stone-100"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !form.label.trim()}
                className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{saving ? 'Guardando...' : editingTierId ? 'Guardar Cambios del Plan' : 'Publicar Paquete'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
