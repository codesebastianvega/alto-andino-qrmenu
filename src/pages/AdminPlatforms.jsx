import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../config/supabase';
import { useAuth } from '../context/AuthContext';
import { useBrand } from '../context/BrandContext';
import { formatCOP } from '../utils/money';
import { toast } from '../components/Toast';
import { syncCollectionToFinancials } from '../utils/customerSync';
import {
  WEEKDAYS_ES,
  PLATFORM_PRESETS,
  computePlatformEffectiveRate,
  computeSuggestedPlatformPrice,
  simulatePlatformCampaignDish,
  getPlatformScheduleSummary,
  getCurrentPlatformBatchWindow,
  buildPlatformOrderTag,
  parsePlatformOrderTag,
  groupPlatformOrdersIntoBatches,
  computePlatformStats,
  recordPlatformDifferenceExpense,
  loadDeliveryPlatforms,
  saveDeliveryPlatforms,
} from '../utils/deliveryPlatforms';
import {
  Plus,
  Edit3,
  Trash2,
  Calendar,
  Percent,
  Landmark,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  X,
  ArrowRight,
  Sparkles,
  Target,
  Settings,
  AlertTriangle,
  Package,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

const DEFAULT_ACCOUNTS = [
  'Nequi / Bre-B',
  'Bancolombia / Banco',
  'Daviplata',
  'Gaveta Física (Efectivo)',
];

function createEmptyForm(preset = PLATFORM_PRESETS[0]) {
  return {
    slug: preset.slug || 'custom',
    name: preset.name || '',
    emoji: preset.emoji || '🛵',
    color: preset.color || '#FF441F',
    is_active: true,
    rate_mode: preset.rate_mode || 'detailed',
    simple_rate_pct: preset.simple_rate_pct ?? 35,
    base_commission_pct: preset.base_commission_pct ?? 23,
    iva_on_commission_pct: preset.iva_on_commission_pct ?? 19,
    withholding_pct: preset.withholding_pct ?? 3.5,
    ads_indirect_pct: preset.ads_indirect_pct ?? 4.0,
    round_step: preset.round_step ?? 500,
    cutoff_start_day: preset.cutoff_start_day ?? 1,
    cutoff_end_day: preset.cutoff_end_day ?? 0,
    payout_day: preset.payout_day ?? 3,
    payout_lag_days: preset.payout_lag_days ?? 3,
    default_account_name: preset.default_account_name || 'Nequi / Bre-B',
  };
}

export default function AdminPlatforms() {
  const { activeBrand, profile } = useAuth();
  const { brand: brandFromContext } = useBrand();
  const effectiveBrand = activeBrand || brandFromContext;
  const brandId = effectiveBrand?.id || profile?.brand_id || localStorage.getItem('aa_active_brand_id');

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const init = sessionStorage.getItem('aa_platforms_initial_tab');
      if (init) {
        sessionStorage.removeItem('aa_platforms_initial_tab');
        if (['platforms', 'simulator', 'batches'].includes(init)) return init;
      }
    } catch {}
    return 'platforms';
  }); // 'platforms' | 'simulator' | 'batches'
  const [platforms, setPlatforms] = useState([]);
  const [financialAccounts, setFinancialAccounts] = useState(DEFAULT_ACCOUNTS);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [platformOrders, setPlatformOrders] = useState([]);
  const [legacyRappiOrders, setLegacyRappiOrders] = useState([]);
  const [expandedBatchId, setExpandedBatchId] = useState('__auto__');
  const [selectedBatchIds, setSelectedBatchIds] = useState([]);
  const [migratingLegacy, setMigratingLegacy] = useState(false);
  const [reconcilingBatch, setReconcilingBatch] = useState(null);
  const [reconcileAmount, setReconcileAmount] = useState('');
  const [reconcileAccount, setReconcileAccount] = useState('Nequi / Bre-B');
  const [reconcileNotes, setReconcileNotes] = useState('');
  const [submittingReconcile, setSubmittingReconcile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Estado Simulador de Campañas
  const [simPlatformId, setSimPlatformId] = useState('');
  const [simDiscountPct, setSimDiscountPct] = useState(35);
  const [simSharePct, setSimSharePct] = useState(100);
  const [simCategoryId, setSimCategoryId] = useState('all');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => createEmptyForm(PLATFORM_PRESETS[0]));

  const fetchAll = useCallback(async () => {
    if (!brandId) return;
    setLoading(true);
    try {
      const [loadedPlatforms, rsRes, prodRes, catRes, platOrdRes, legacyRes] = await Promise.all([
        loadDeliveryPlatforms(supabase, brandId),
        supabase
          .from('restaurant_settings')
          .select('brand_concepts')
          .eq('brand_id', brandId)
          .limit(1),
        supabase
          .from('products')
          .select('id, name, price, cost, category_id, is_active, is_addon, config_options')
          .eq('brand_id', brandId)
          .order('price', { ascending: false }),
        supabase
          .from('categories')
          .select('id, name')
          .eq('brand_id', brandId)
          .order('sort_order', { ascending: true }),
        supabase
          .from('orders')
          .select('id, created_at, status, customer_name, total_amount, paid_amount, discount_amount, discount_reason, payment_status, payment_method, delivery_notes, order_items ( id, quantity, unit_price, products ( name ) )')
          .eq('brand_id', brandId)
          .neq('status', 'cancelled')
          .or('payment_method.ilike.plataforma:%,discount_reason.ilike.%[PLAT|%')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('orders')
          .select('id, created_at, status, customer_name, total_amount, paid_amount, discount_amount, discount_reason, payment_status, payment_method, delivery_notes')
          .eq('brand_id', brandId)
          .neq('status', 'cancelled')
          .eq('payment_status', 'pending')
          .ilike('customer_name', '%rappi%')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      setPlatforms(loadedPlatforms);
      if (loadedPlatforms.length > 0) {
        setSimPlatformId(prev => prev || loadedPlatforms[0].id);
      }
      if (!prodRes.error && Array.isArray(prodRes.data)) {
        setProducts(prodRes.data.filter(p => !p.is_addon && p.is_active !== false));
      }
      if (!catRes.error && Array.isArray(catRes.data)) {
        setCategories(catRes.data);
      }
      if (!platOrdRes.error && Array.isArray(platOrdRes.data)) {
        setPlatformOrders(platOrdRes.data);
      }
      if (!legacyRes.error && Array.isArray(legacyRes.data)) {
        setLegacyRappiOrders(legacyRes.data.filter(o => !parsePlatformOrderTag(o)));
      }

      const concepts = rsRes?.data?.[0]?.brand_concepts;
      if (Array.isArray(concepts)) {
        const fin = concepts.find(c => c && c.id === 'financials_config')?.data;
        if (Array.isArray(fin?.accounts) && fin.accounts.length > 0) {
          setFinancialAccounts(fin.accounts.map(a => a.name).filter(Boolean));
        }
      }
    } catch (err) {
      console.error('Error cargando plataformas:', err);
      toast.error('No se pudieron cargar las plataformas.');
    } finally {
      setLoading(false);
    }
  }, [brandId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const openCreateModal = (preset = PLATFORM_PRESETS[0]) => {
    setEditingId(null);
    setForm({
      ...createEmptyForm(preset),
      default_account_name: financialAccounts[0] || preset.default_account_name || 'Nequi / Bre-B',
    });
    setShowModal(true);
  };

  const openEditModal = (plat) => {
    setEditingId(plat.id);
    setForm({
      ...createEmptyForm(PLATFORM_PRESETS[3]),
      ...plat,
    });
    setShowModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Escribe el nombre de la plataforma (ej. Rappi).');
      return;
    }

    setSaving(true);
    try {
      const rateCalc = computePlatformEffectiveRate(form);
      const slugBase =
        form.slug && form.slug !== 'custom'
          ? form.slug
          : form.name
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '');

      const nextObj = {
        id: editingId || `plat_${slugBase}_${Date.now()}`,
        slug: slugBase || `plat_${Date.now()}`,
        name: form.name.trim(),
        emoji: form.emoji || '🛵',
        color: form.color || '#FF441F',
        is_active: form.is_active !== false,
        rate_mode: form.rate_mode === 'simple' ? 'simple' : 'detailed',
        simple_rate_pct: Number(form.simple_rate_pct) || 0,
        base_commission_pct: Number(form.base_commission_pct) || 0,
        iva_on_commission_pct: Number(form.iva_on_commission_pct) || 0,
        withholding_pct: Number(form.withholding_pct) || 0,
        ads_indirect_pct: Number(form.ads_indirect_pct) || 0,
        effective_rate_pct: rateCalc.effectiveRatePct,
        round_step: Number(form.round_step) || 500,
        cutoff_start_day: Number(form.cutoff_start_day ?? 1),
        cutoff_end_day: Number(form.cutoff_end_day ?? 0),
        payout_day: Number(form.payout_day ?? 3),
        payout_lag_days: Math.max(0, Number(form.payout_lag_days ?? 3)),
        default_account_name: form.default_account_name || financialAccounts[0] || 'Nequi / Bre-B',
        updated_at: new Date().toISOString(),
      };

      const nextList = editingId
        ? platforms.map(p => (p.id === editingId ? nextObj : p))
        : [...platforms, nextObj];

      await saveDeliveryPlatforms(supabase, brandId, nextList);
      setPlatforms(nextList);
      setShowModal(false);
      toast.success(
        editingId
          ? `✅ ${nextObj.name} actualizada (${rateCalc.effectiveRatePct}% tasa efectiva)`
          : `🛵 ${nextObj.name} agregada (${rateCalc.effectiveRatePct}% tasa efectiva)`
      );
    } catch (err) {
      console.error('Error guardando plataforma:', err);
      toast.error('No se pudo guardar la plataforma.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (plat) => {
    const nextList = platforms.map(p =>
      p.id === plat.id ? { ...p, is_active: p.is_active === false } : p
    );
    try {
      await saveDeliveryPlatforms(supabase, brandId, nextList);
      setPlatforms(nextList);
      toast.success(
        plat.is_active === false ? `▶️ ${plat.name} activada` : `⏸️ ${plat.name} pausada`
      );
    } catch {
      toast.error('No se pudo actualizar el estado.');
    }
  };

  const handleDelete = async (plat) => {
    if (!window.confirm(`¿Eliminar la plataforma "${plat.name}" de tu configuración?`)) return;
    const nextList = platforms.filter(p => p.id !== plat.id);
    try {
      await saveDeliveryPlatforms(supabase, brandId, nextList);
      setPlatforms(nextList);
      toast.success(`Plataforma ${plat.name} eliminada`);
    } catch {
      toast.error('No se pudo eliminar la plataforma.');
    }
  };

  const activePlatforms = useMemo(
    () => platforms.filter(p => p.is_active !== false),
    [platforms]
  );

  const avgEffectiveRate = useMemo(() => {
    if (activePlatforms.length === 0) return 0;
    const sum = activePlatforms.reduce(
      (acc, p) => acc + computePlatformEffectiveRate(p).effectiveRatePct,
      0
    );
    return Number((sum / activePlatforms.length).toFixed(2));
  }, [activePlatforms]);

  const primaryBatchWindow = useMemo(() => {
    if (activePlatforms.length === 0) return null;
    return {
      platform: activePlatforms[0],
      window: getCurrentPlatformBatchWindow(activePlatforms[0]),
    };
  }, [activePlatforms]);

  const handleUpdateProductPlatformPrice = async (product, platformId, newPriceRaw) => {
    if (!product?.id || !platformId) return;
    const val = Math.max(0, Number(newPriceRaw) || 0);
    const prevCfg = product.config_options && typeof product.config_options === 'object' ? product.config_options : {};
    const prevMap = prevCfg.platform_prices && typeof prevCfg.platform_prices === 'object' ? { ...prevCfg.platform_prices } : {};
    if (val > 0) {
      prevMap[platformId] = val;
    } else {
      delete prevMap[platformId];
    }
    const nextCfg = { ...prevCfg, platform_prices: prevMap };

    setProducts(prev => prev.map(p => (p.id === product.id ? { ...p, config_options: nextCfg } : p)));
    const { error } = await supabase
      .from('products')
      .update({ config_options: nextCfg })
      .eq('id', product.id);
    if (error) {
      toast.error('No se pudo guardar el precio publicado en plataforma.');
    }
  };

  const simPlatform = useMemo(
    () => platforms.find(p => p.id === simPlatformId) || activePlatforms[0] || platforms[0] || null,
    [platforms, activePlatforms, simPlatformId]
  );

  const simRows = useMemo(() => {
    if (!simPlatform) return [];
    const catById = {};
    categories.forEach(c => {
      if (c?.id) catById[c.id] = c.name;
    });
    return products
      .filter(p => simCategoryId === 'all' || p.category_id === simCategoryId)
      .map(p => ({
        product: p,
        categoryName: catById[p.category_id] || 'Sin categoría',
        sim: simulatePlatformCampaignDish(p, simPlatform, simDiscountPct, simSharePct),
      }));
  }, [products, categories, simPlatform, simDiscountPct, simSharePct, simCategoryId]);

  const simCounts = useMemo(() => {
    let profitable = 0;
    let acquisition = 0;
    let loss = 0;
    let noCost = 0;
    simRows.forEach(r => {
      if (r.sim.status === 'profitable') profitable += 1;
      else if (r.sim.status === 'acquisition') acquisition += 1;
      else if (r.sim.status === 'loss') loss += 1;
      else noCost += 1;
    });
    return { profitable, acquisition, loss, noCost };
  }, [simRows]);

  const weeklyBatches = useMemo(
    () => groupPlatformOrdersIntoBatches(platformOrders, platforms),
    [platformOrders, platforms]
  );

  const globalPlatformMetrics = useMemo(() => {
    const pendingBatches = weeklyBatches.filter(b => b.status !== 'reconciled');
    const pendingGrossTotal = pendingBatches.reduce((s, b) => s + (Number(b.grossTotal) || 0), 0);
    const pendingNetTotal = pendingBatches.reduce((s, b) => s + (Number(b.estimatedNetTotal) || 0), 0);
    const currentWeekNet = weeklyBatches
      .filter(b => b.isCurrentWeek)
      .reduce((s, b) => s + (Number(b.estimatedNetTotal) || 0), 0);
    const currentWeekOrders = weeklyBatches
      .filter(b => b.isCurrentWeek)
      .reduce((s, b) => s + (b.orders?.length || 0), 0);
    const historicalGross = weeklyBatches.reduce((s, b) => s + (Number(b.grossTotal) || 0), 0);
    const historicalNet = weeklyBatches.reduce(
      (s, b) => s + (b.status === 'reconciled' ? Number(b.actualReceivedTotal || 0) : Number(b.estimatedNetTotal || 0)),
      0
    );
    const historicalComm = weeklyBatches.reduce((s, b) => s + (Number(b.commissionTotal) || 0), 0);
    return {
      pendingGrossTotal,
      pendingNetTotal,
      pendingBatchesCount: pendingBatches.length,
      currentWeekNet,
      currentWeekOrders,
      historicalGross,
      historicalNet,
      historicalComm,
    };
  }, [weeklyBatches]);

  const openReconcileModal = (batchOrList) => {
    const list = Array.isArray(batchOrList) ? batchOrList : [batchOrList];
    const validList = list.filter(b => b && b.status !== 'reconciled');
    if (validList.length === 0) return;

    const combined =
      validList.length === 1
        ? validList[0]
        : {
            id: `multi_${Date.now()}`,
            platform: validList[0].platform,
            window: {
              rangeLabel: `${validList.length} semanas acumuladas`,
              payoutLabel: validList[0].window.payoutLabel,
            },
            orders: validList.flatMap(b => b.orders || []),
            grossTotal: validList.reduce((s, b) => s + (Number(b.grossTotal) || 0), 0),
            commissionTotal: validList.reduce((s, b) => s + (Number(b.commissionTotal) || 0), 0),
            estimatedNetTotal: validList.reduce((s, b) => s + (Number(b.estimatedNetTotal) || 0), 0),
          };

    setReconcilingBatch(combined);
    setReconcileAmount(String(Math.round(combined.estimatedNetTotal || 0)));
    setReconcileAccount(combined.platform?.default_account_name || financialAccounts[0] || 'Nequi / Bre-B');
    setReconcileNotes('');
  };

  const toggleSelectBatch = (batchId) => {
    setSelectedBatchIds(prev =>
      prev.includes(batchId) ? prev.filter(id => id !== batchId) : [...prev, batchId]
    );
  };

  const handleConfirmReconcile = async (e) => {
    e.preventDefault();
    if (!reconcilingBatch || !brandId) return;
    const actualReceived = Math.max(0, Number(String(reconcileAmount || '').replace(/\D/g, '')));
    if (actualReceived <= 0) {
      toast.error('Ingresa el valor real consignado por la plataforma.');
      return;
    }

    setSubmittingReconcile(true);
    try {
      const pendingOrders = (reconcilingBatch.orders || []).filter(o => o.payment_status !== 'paid');
      const todayIso = new Date().toISOString().slice(0, 10);
      const totalGrossPending = pendingOrders.reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
      let remainingReal = actualReceived;
      const platSlug = reconcilingBatch.platform?.slug || 'rappi';

      await Promise.all(
        pendingOrders.map((ord, idx) => {
          const ordGross = Number(ord.total_amount) || 0;
          const isLast = idx === pendingOrders.length - 1;
          const allocatedReal = isLast
            ? Math.max(0, remainingReal)
            : Math.round((ordGross / Math.max(1, totalGrossPending)) * actualReceived);
          remainingReal = Math.max(0, remainingReal - allocatedReal);

          const prevNotes = String(ord.delivery_notes || '').trim();
          const auditTag = `[CONCILIADO:${todayIso}|real:${allocatedReal}|cuenta:${reconcileAccount}]`;
          const nextNotes = prevNotes ? `${prevNotes}\n${auditTag}` : auditTag;
          return supabase
            .from('orders')
            .update({
              payment_status: 'paid',
              paid_amount: allocatedReal,
              payment_method: `plataforma:${platSlug}|cuenta:${reconcileAccount}`,
              delivery_notes: nextNotes,
            })
            .eq('id', ord.id);
        })
      );

      await syncCollectionToFinancials({
        brandId,
        customerName: reconcilingBatch.platform?.name || 'Plataforma',
        amount: actualReceived,
        paymentMethod: reconcileAccount,
        notes: `Lote ${reconcilingBatch.window.rangeLabel}${reconcileNotes.trim() ? ` · ${reconcileNotes.trim()}` : ''}`,
      });

      const diff = actualReceived - Math.round(reconcilingBatch.estimatedNetTotal || 0);
      if (diff < 0) {
        await recordPlatformDifferenceExpense(supabase, brandId, {
          platformName: reconcilingBatch.platform?.name || 'Plataforma',
          rangeLabel: reconcilingBatch.window.rangeLabel,
          diffAbs: Math.abs(diff),
          notes: reconcileNotes.trim(),
        });
      }

      toast.success(
        diff < 0
          ? `✅ Lote conciliado: +${formatCOP(actualReceived)} ingresaron a ${reconcileAccount} y ${formatCOP(Math.abs(diff))} quedaron como gasto de plataforma.`
          : `✅ Lote conciliado: +${formatCOP(actualReceived)} ingresaron a ${reconcileAccount}.`
      );
      setReconcilingBatch(null);
      setSelectedBatchIds([]);
      await fetchAll();
    } catch (err) {
      console.error('Error conciliando lote:', err);
      toast.error('No se pudo conciliar el lote.');
    } finally {
      setSubmittingReconcile(false);
    }
  };

  const legacyRappiDebtTotal = useMemo(
    () => legacyRappiOrders.reduce((s, o) => s + Math.max(0, (Number(o.total_amount) || 0) - (Number(o.paid_amount) || 0)), 0),
    [legacyRappiOrders]
  );

  const handleMigrateLegacyRappi = async (action = 'migrate') => {
    if (legacyRappiOrders.length === 0) return;
    const msg =
      action === 'migrate'
        ? `¿Migrar ${legacyRappiOrders.length} pedido(s) históricos de "Rappi" (${formatCOP(legacyRappiDebtTotal)}) a Lotes Semanales de Plataformas?`
        : `¿Marcar ${legacyRappiOrders.length} pedido(s) antiguos de "Rappi" (${formatCOP(legacyRappiDebtTotal)}) como ya cerrados/pagados históricamente (sin afectar tus bolsillos actuales)?`;
    if (!window.confirm(msg)) return;

    setMigratingLegacy(true);
    try {
      const rappiPlat = platforms.find(p => p.slug === 'rappi') || platforms[0] || PLATFORM_PRESETS[0];
      const ratePct = computePlatformEffectiveRate(rappiPlat).effectiveRatePct;

      await Promise.all(
        legacyRappiOrders.map(ord => {
          const total = Number(ord.total_amount) || 0;
          if (action === 'close_historical') {
            return supabase
              .from('orders')
              .update({
                payment_status: 'paid',
                paid_amount: total,
              })
              .eq('id', ord.id);
          }

          const commAmt = Math.round(total * (ratePct / 100));
          const netPayout = Math.max(0, total - commAmt);
          const tag = buildPlatformOrderTag({
            platformSlug: rappiPlat.slug || 'rappi',
            platformId: rappiPlat.id || '',
            gross: total,
            discount: Number(ord.discount_amount) || 0,
            ratePct,
            commission: commAmt,
            netPayout,
          });
          return supabase
            .from('orders')
            .update({
              payment_method: `plataforma:${rappiPlat.slug || 'rappi'}`,
              discount_reason: tag,
            })
            .eq('id', ord.id);
        })
      );

      toast.success(
        action === 'migrate'
          ? `✅ ${legacyRappiOrders.length} pedido(s) de Rappi migrados a Lotes Semanales.`
          : `✅ Saldo histórico de Rappi marcado como cerrado.`
      );
      await fetchAll();
    } catch (err) {
      console.error('Error migrando saldo histórico de Rappi:', err);
      toast.error('No se pudo completar la migración.');
    } finally {
      setMigratingLegacy(false);
    }
  };

  const formRatePreview = useMemo(() => computePlatformEffectiveRate(form), [form]);
  const formPriceExample = useMemo(
    () => computeSuggestedPlatformPrice(26000, formRatePreview.effectiveRatePct, form.round_step),
    [formRatePreview.effectiveRatePct, form.round_step]
  );

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Cabecera limpia */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight">
            Plataformas de Domicilio
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
            Configura comisiones reales (Rappi, Uber Eats, DiDi), precios sugeridos y reglas de corte semanal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex p-1 rounded-xl bg-stone-200/75 border border-stone-200">
            <button
              type="button"
              onClick={() => setActiveTab('platforms')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'platforms'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Plataformas ({platforms.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'simulator'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Target className="w-3.5 h-3.5 text-orange-600" />
              <span>Simulador</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('batches')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'batches'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-emerald-600" />
              <span>Lotes ({weeklyBatches.length})</span>
              {legacyRappiOrders.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[9px] font-black">
                  {legacyRappiOrders.length}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={fetchAll}
            title="Recargar"
            className="p-2.5 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-stone-600 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => openCreateModal(PLATFORM_PRESETS[0])}
            className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar Plataforma</span>
          </button>
        </div>
      </div>

      {/* Franja de 4 KPIs de Dinero Vivo (Bruto Facturado vs Posible Neto Estimado) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className={`rounded-2xl bg-white border p-4 ${
          globalPlatformMetrics.pendingGrossTotal > 0 ? 'border-orange-200' : 'border-stone-200/90'
        }`}>
          <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
            Facturado Pendiente (Bruto)
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-stone-900 tabular-nums">
              {formatCOP(globalPlatformMetrics.pendingGrossTotal)}
            </span>
            <span className="text-xs font-semibold text-stone-500">
              {globalPlatformMetrics.pendingBatchesCount} lote(s)
            </span>
          </div>
          <p className="text-[10px] text-stone-400 mt-0.5">
            Valor total de pedidos aún sin conciliar
          </p>
        </div>

        <div className={`rounded-2xl bg-white border p-4 ${
          globalPlatformMetrics.pendingNetTotal > 0 ? 'border-emerald-200 bg-emerald-50/30' : 'border-stone-200/90'
        }`}>
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
            Posible Ingreso Neto (Est.)
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-emerald-700 tabular-nums">
              ~{formatCOP(globalPlatformMetrics.pendingNetTotal)}
            </span>
            <span className="text-[11px] font-bold text-orange-700">
              Tras tasa est.
            </span>
          </div>
          <p className="text-[10px] text-stone-500 mt-0.5">
            Se ajusta al peso real cuando te consignen
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
            Lote Semana en Curso
          </span>
          {primaryBatchWindow ? (
            <div className="mt-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-black text-stone-900 tabular-nums">
                  {formatCOP(globalPlatformMetrics.currentWeekNet)}
                </span>
                <span className="text-[11px] font-semibold text-stone-500">
                  {globalPlatformMetrics.currentWeekOrders} ped.
                </span>
              </div>
              <p className="text-[10px] font-semibold text-emerald-700 mt-0.5 truncate">
                {primaryBatchWindow.window.rangeLabel} · Pago {primaryBatchWindow.window.payoutLabel}
              </p>
            </div>
          ) : (
            <p className="text-xs text-stone-400 mt-1.5">Agrega tu primera plataforma para ver cortes</p>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
            Histórico en Apps
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-stone-900 tabular-nums">
              {formatCOP(globalPlatformMetrics.historicalGross)}
            </span>
            <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
              ~{formatCOP(globalPlatformMetrics.historicalNet)} neto
            </span>
          </div>
          <p className="text-[10px] font-semibold text-rose-600 mt-0.5 tabular-nums">
            Comisiones est.: -{formatCOP(globalPlatformMetrics.historicalComm)}
          </p>
        </div>
      </div>

      {/* Contenido Principal según pestaña */}
      {loading ? (
        <div className="rounded-3xl bg-white border border-stone-200 p-12 text-center text-xs text-stone-400">
          Cargando configuración de plataformas...
        </div>
      ) : activeTab === 'batches' ? (
        <div className="space-y-4">
          {/* Alerta de migración de saldo histórico de "Rappi" en fiado manual */}
          {legacyRappiOrders.length > 0 && (
            <div className="rounded-3xl bg-amber-50 border border-amber-300 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-950 text-[10px] font-black uppercase">
                  <AlertTriangle className="w-3 h-3" />
                  Migración de Fiado Histórico
                </span>
                <h3 className="text-sm font-black text-amber-950">
                  Encontramos {legacyRappiOrders.length} pedido(s) antiguos de &quot;Rappi&quot; en Fiado manual por {formatCOP(legacyRappiDebtTotal)}
                </h3>
                <p className="text-xs text-amber-900/85">
                  Puedes migrarlos a Lotes Semanales (aplicando tu tasa configurada de Rappi) o marcarlos como ya cerrados históricamente sin tocar tus saldos actuales.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={migratingLegacy}
                  onClick={() => handleMigrateLegacyRappi('migrate')}
                  className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer transition-colors disabled:opacity-50"
                >
                  🔄 Migrar a Lotes
                </button>
                <button
                  type="button"
                  disabled={migratingLegacy}
                  onClick={() => handleMigrateLegacyRappi('close_historical')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 font-black text-xs cursor-pointer transition-colors disabled:opacity-50"
                >
                  ✓ Cerrar Histórico
                </button>
              </div>
            </div>
          )}

          {weeklyBatches.length === 0 ? (
            <div className="rounded-3xl bg-white border border-stone-200 p-10 text-center space-y-2">
              <Package className="w-8 h-8 text-stone-300 mx-auto" />
              <p className="text-sm font-black text-stone-800">
                Aún no hay pedidos registrados en Lotes Semanales
              </p>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                Cuando registres un pedido desde <strong>Toma de Pedidos / Pedidos → Nuevo Pedido → 🛵 Plataforma</strong>, aparecerá aquí agrupado automáticamente por su semana de corte (Lun–Dom).
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Barra de conciliación agrupada (por si te consignan 2+ semanas juntas en 1 sola transferencia) */}
              {(() => {
                const pendingList = weeklyBatches.filter(b => b.status !== 'reconciled');
                if (pendingList.length < 2) return null;
                const chosen =
                  selectedBatchIds.length > 0
                    ? pendingList.filter(b => selectedBatchIds.includes(b.id))
                    : pendingList;
                const chosenNet = chosen.reduce((s, b) => s + (Number(b.estimatedNetTotal) || 0), 0);
                const chosenOrders = chosen.reduce((s, b) => s + (b.orders?.length || 0), 0);
                return (
                  <div className="rounded-2xl bg-stone-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs">
                      <span className="font-black text-emerald-300">
                        {selectedBatchIds.length > 0
                          ? `${chosen.length} semana(s) seleccionadas (${chosenOrders} ped.)`
                          : `Tienes ${pendingList.length} semanas pendientes (${chosenOrders} ped.)`}
                      </span>
                      <span className="text-white/70 ml-2">
                        · Si te consignaron todo junto en 1 transferencia, concilia el total de una vez:
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openReconcileModal(chosen)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs cursor-pointer transition-colors shrink-0"
                    >
                      🏦 Conciliar {selectedBatchIds.length > 0 ? 'Seleccionados' : 'Todo Pendiente'} ({formatCOP(chosenNet)})
                    </button>
                  </div>
                );
              })()}

              {weeklyBatches.map((batch, bIdx) => {
                const isExpanded =
                  expandedBatchId === '__auto__'
                    ? bIdx === 0
                    : expandedBatchId === batch.id;
                const isChecked = selectedBatchIds.includes(batch.id);
                const statusMeta =
                  batch.status === 'reconciled'
                    ? { label: '🟢 Conciliado', cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' }
                    : batch.status === 'in_progress'
                      ? { label: '🟡 En curso (Semana actual)', cls: 'bg-amber-50 border-amber-200 text-amber-900' }
                      : { label: '🟠 Pendiente de pago (Desfase)', cls: 'bg-orange-50 border-orange-200 text-orange-900' };

                return (
                  <div
                    key={batch.id}
                    className={`rounded-3xl bg-white border overflow-hidden shadow-2xs transition-colors ${
                      isChecked ? 'border-emerald-400 ring-1 ring-emerald-200' : 'border-stone-200'
                    }`}
                  >
                    <div
                      onClick={() => setExpandedBatchId(isExpanded ? null : batch.id)}
                      className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 cursor-pointer hover:bg-stone-50/70 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {batch.status !== 'reconciled' && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={e => e.stopPropagation()}
                            onChange={() => toggleSelectBatch(batch.id)}
                            title="Seleccionar semana para conciliar en grupo"
                            className="mt-2.5 w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                          />
                        )}
                        <div className="w-10 h-10 rounded-2xl bg-stone-100 flex items-center justify-center text-lg shrink-0">
                          {batch.platform.emoji || '🛵'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-black text-stone-900">
                              Lote Semanal {batch.platform.name} · {batch.window.rangeLabel}
                            </h3>
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${statusMeta.cls}`}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <p className="text-xs text-stone-500 mt-0.5">
                            Agrupa <strong>{batch.orders.length} pedido(s)</strong> de esta semana · Pago esperado:{' '}
                            <strong className="text-stone-700">{batch.window.payoutLabel}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 sm:gap-5 tabular-nums">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-stone-400 block">Venta Bruta</span>
                          <span className="text-sm font-black text-stone-800">{formatCOP(batch.grossTotal)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-stone-400 block">Comisión Est.</span>
                          <span className="text-sm font-black text-rose-600">-{formatCOP(batch.commissionTotal)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-stone-400 block">
                            {batch.status === 'reconciled' ? 'Recibido Real' : 'Neto Esperado'}
                          </span>
                          {batch.status === 'reconciled' ? (
                            <div>
                              <span className="text-base font-black text-emerald-700">
                                {formatCOP(batch.actualReceivedTotal)}
                              </span>
                              <span className="block text-[10px] font-bold text-stone-500">
                                {batch.reconciledAccount ? `→ ${batch.reconciledAccount}` : 'Consignado'}
                                {batch.reconciledDiff !== 0 && (
                                  <span className={batch.reconciledDiff < 0 ? ' text-rose-600' : ' text-emerald-600'}>
                                    {' '}({batch.reconciledDiff > 0 ? '+' : ''}{formatCOP(batch.reconciledDiff)} vs est.)
                                  </span>
                                )}
                              </span>
                            </div>
                          ) : (
                            <span className="text-base font-black text-emerald-700">
                              {formatCOP(batch.estimatedNetTotal)}
                            </span>
                          )}
                        </div>
                        {batch.status !== 'reconciled' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openReconcileModal(batch);
                            }}
                            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer transition-colors shadow-xs"
                          >
                            🏦 Conciliar Semana
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedBatchId(isExpanded ? null : batch.id);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{isExpanded ? 'Ocultar' : `Ver pedidos (${batch.orders.length})`}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-stone-100 bg-stone-50/50 overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-stone-200 text-[10px] font-black uppercase text-stone-500">
                              <th className="py-2.5 px-4">Fecha</th>
                              <th className="py-2.5 px-3"># App / Platos</th>
                              <th className="py-2.5 px-3 text-right">Bruto</th>
                              <th className="py-2.5 px-3 text-right">Comisión</th>
                              <th className="py-2.5 px-3 text-right">Neto Est.</th>
                              <th className="py-2.5 px-4 text-right">Estado</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100">
                            {batch.orders.map(ord => {
                              const d = new Date(ord.created_at);
                              const items = Array.isArray(ord.order_items) ? ord.order_items : [];
                              const itemsStr = items.map(it => `${it.quantity || 1}× ${it.products?.name || 'Plato'}`).join(', ');
                              return (
                                <tr key={ord.id} className="bg-white/70">
                                  <td className="py-2 px-4 whitespace-nowrap text-stone-600 font-semibold">
                                    {d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} ·{' '}
                                    {d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true })}
                                  </td>
                                  <td className="py-2 px-3">
                                    {ord.platformMeta?.externalOrderId && (
                                      <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-900 font-mono text-[10px] font-bold mr-1.5">
                                        #{ord.platformMeta.externalOrderId}
                                      </span>
                                    )}
                                    <span className="text-stone-800 font-medium">{itemsStr || ord.customer_name}</span>
                                  </td>
                                  <td className="py-2 px-3 text-right tabular-nums text-stone-700 font-bold">
                                    {formatCOP(ord.platformMeta?.gross || ord.total_amount)}
                                  </td>
                                  <td className="py-2 px-3 text-right tabular-nums text-rose-600">
                                    -{formatCOP(ord.platformMeta?.commission || 0)}
                                  </td>
                                  <td className="py-2 px-3 text-right tabular-nums font-black text-emerald-700">
                                    {formatCOP(ord.platformMeta?.netPayout || 0)}
                                  </td>
                                  <td className="py-2 px-4 text-right whitespace-nowrap">
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      ord.payment_status === 'paid'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-amber-50 text-amber-800'
                                    }`}>
                                      {ord.payment_status === 'paid' ? '✓ Conciliado' : 'Pendiente'}
                                    </span>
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
          )}
        </div>
      ) : activeTab === 'simulator' ? (
        !simPlatform ? (
          <div className="rounded-3xl bg-white border border-stone-200 p-10 text-center space-y-3">
            <p className="text-sm font-bold text-stone-700">
              Primero configura al menos una plataforma (ej. Rappi) para simular campañas.
            </p>
            <button
              type="button"
              onClick={() => openCreateModal(PLATFORM_PRESETS[0])}
              className="px-4 py-2.5 rounded-xl bg-stone-900 text-white font-black text-xs cursor-pointer"
            >
              + Configurar Rappi ahora
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Controles del Simulador Anti-Pérdida */}
            <div className="rounded-3xl bg-white border border-stone-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-black text-stone-900 flex items-center gap-2">
                    <Target className="w-4 h-4 text-orange-600" />
                    Simulador Anti-Pérdida de Campañas y Descuentos
                  </h2>
                  <p className="text-xs text-stone-500">
                    Verifica qué platos puedes meter en promos (ej. 35% OFF en Rappi) sin quedar en rojo.
                  </p>
                </div>

                {/* Semáforo resumen */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
                    🟢 {simCounts.profitable} Rentables
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                    🟡 {simCounts.acquisition} Adquisición
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                    🔴 {simCounts.loss} En Pérdida
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Plataforma
                  </label>
                  <select
                    value={simPlatform.id}
                    onChange={e => setSimPlatformId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-black text-stone-900"
                  >
                    {platforms.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.emoji} {p.name} ({computePlatformEffectiveRate(p).effectiveRatePct}%)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Descuento Campaña (%)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      max="80"
                      value={simDiscountPct === 0 ? '' : simDiscountPct}
                      onChange={e => setSimDiscountPct(Math.max(0, Math.min(80, Number(e.target.value) || 0)))}
                      placeholder="0"
                      className="w-20 px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-orange-600 text-center"
                    />
                    <div className="flex flex-wrap gap-1">
                      {[0, 20, 30, 35].map(pct => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setSimDiscountPct(pct)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer transition-colors ${
                            simDiscountPct === pct
                              ? 'bg-stone-900 text-white'
                              : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    ¿Quién asume el descuento?
                  </label>
                  <select
                    value={simSharePct}
                    onChange={e => setSimSharePct(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold text-stone-900"
                  >
                    <option value={100}>100% Restaurante (Todo yo)</option>
                    <option value={70}>70% Restaurante / 30% App</option>
                    <option value={50}>50% / 50% (Co-financiada)</option>
                    <option value={0}>0% (Asume 100% la App)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Filtrar Categoría
                  </label>
                  <select
                    value={simCategoryId}
                    onChange={e => setSimCategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold text-stone-900"
                  >
                    <option value="all">Todas las categorías ({products.length})</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Tabla del Simulador */}
            <div className="rounded-3xl bg-white border border-stone-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[10px] font-black uppercase tracking-wider text-stone-500">
                      <th className="py-3 px-4">Plato</th>
                      <th className="py-3 px-3 text-right">Directo</th>
                      <th className="py-3 px-3 text-right">Precio {simPlatform.name}</th>
                      <th className="py-3 px-3 text-right">Con -{simDiscountPct}%</th>
                      <th className="py-3 px-3 text-right">Comisión ({computePlatformEffectiveRate(simPlatform).effectiveRatePct}%)</th>
                      <th className="py-3 px-3 text-right">Neto Recibes</th>
                      <th className="py-3 px-3 text-right">Costo</th>
                      <th className="py-3 px-3 text-right">Ganancia Real</th>
                      <th className="py-3 px-4 text-right">Decisión / Tope Seguro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {simRows.map(({ product, categoryName, sim }) => (
                      <tr
                        key={product.id}
                        className={`transition-colors ${
                          sim.status === 'loss' ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-stone-50/70'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <span className="font-bold text-stone-900 block">{product.name}</span>
                          <span className="text-[10px] text-stone-400">{categoryName}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-stone-500">
                          {formatCOP(sim.directPrice)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1 justify-end">
                            <input
                              type="number"
                              step="500"
                              min="0"
                              defaultValue={sim.publishedPrice}
                              key={`${product.id}-${simPlatform.id}-${sim.publishedPrice}`}
                              onBlur={e => {
                                const v = Number(e.target.value) || 0;
                                if (v !== sim.publishedPrice) {
                                  handleUpdateProductPlatformPrice(product, simPlatform.id, v);
                                }
                              }}
                              title="Precio publicado en la app (editable — Enter o clic afuera para guardar)"
                              className={`w-24 px-2 py-1 rounded-lg border text-right font-black text-xs tabular-nums ${
                                sim.isCustomOverride
                                  ? 'border-amber-400 bg-amber-50 text-amber-950'
                                  : 'border-stone-200 bg-stone-50 text-stone-900'
                              }`}
                            />
                            {sim.isCustomOverride && (
                              <button
                                type="button"
                                onClick={() => handleUpdateProductPlatformPrice(product, simPlatform.id, 0)}
                                title={`Volver al sugerido (${formatCOP(sim.suggestedPrice)})`}
                                className="text-[11px] font-black text-amber-700 hover:text-stone-900 cursor-pointer"
                              >
                                ↺
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-stone-800">
                          {formatCOP(sim.clientPays)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-stone-500">
                          -{formatCOP(sim.commissionAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-black text-stone-900">
                          {formatCOP(sim.netReceived)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-stone-600">
                          {sim.cost > 0 ? formatCOP(sim.cost) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {sim.status === 'no_cost' ? (
                            <span className="text-stone-400 text-[11px]">Sin costo</span>
                          ) : (
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md font-black ${
                                sim.status === 'loss'
                                  ? 'bg-rose-100 text-rose-700'
                                  : sim.status === 'acquisition'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {sim.netProfit >= 0 ? '+' : ''}{formatCOP(sim.netProfit)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {sim.status === 'no_cost' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-stone-400">
                              <AlertTriangle className="w-3 h-3" /> Falta costo receta
                            </span>
                          ) : sim.status === 'loss' ? (
                            <div className="text-right">
                              <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white font-black text-[10px]">
                                🔴 PÉRDIDA
                              </span>
                              <span className="block text-[10px] font-bold text-rose-700 mt-0.5">
                                Máx. seguro: {sim.maxSafeDiscountPct}% OFF
                              </span>
                            </div>
                          ) : sim.status === 'acquisition' ? (
                            <div className="text-right">
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 font-black text-[10px]">
                                🟡 Adquisición
                              </span>
                              <span className="block text-[10px] text-stone-500 mt-0.5">
                                Máx. seguro: {sim.maxSafeDiscountPct}% OFF
                              </span>
                            </div>
                          ) : (
                            <div className="text-right">
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-black text-[10px]">
                                🟢 Rentable
                              </span>
                              <span className="block text-[10px] text-stone-400 mt-0.5">
                                Aguanta hasta {sim.maxSafeDiscountPct}% OFF
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      ) : platforms.length === 0 ? (
        <div className="rounded-3xl bg-white border border-stone-200 p-6 sm:p-8 space-y-5">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-800 text-[10px] font-black uppercase tracking-wider">
              <Sparkles className="w-3 h-3" />
              Inicio Rápido
            </span>
            <h2 className="text-lg font-black text-stone-900 mt-2">
              Activa tus plataformas de domicilio en 1 clic
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              Elige una plantilla pre-configurada (puedes ajustar cada porcentaje, IVA, retenciones y días de pago a tu contrato real).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {PLATFORM_PRESETS.map(preset => {
              const rate = computePlatformEffectiveRate(preset);
              const sched = getPlatformScheduleSummary(preset);
              return (
                <button
                  key={preset.slug}
                  type="button"
                  onClick={() => openCreateModal(preset)}
                  className="text-left rounded-2xl border border-stone-200 hover:border-stone-900 bg-stone-50/60 hover:bg-white p-4 transition-all cursor-pointer group flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-2xl">{preset.emoji}</span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-stone-200 text-xs font-black text-stone-900 tabular-nums">
                        {rate.effectiveRatePct}%
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-stone-900 mt-2">{preset.name}</h3>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      Corte {sched.cutoffText} · Paga {sched.payoutText}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-700 group-hover:translate-x-0.5 transition-transform">
                    Configurar <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {platforms.map(plat => {
            const rate = computePlatformEffectiveRate(plat);
            const sched = getPlatformScheduleSummary(plat);
            const batch = getCurrentPlatformBatchWindow(plat);
            const stats = computePlatformStats(plat, weeklyBatches);
            const isPaused = plat.is_active === false;

            return (
              <div
                key={plat.id}
                className={`rounded-3xl bg-white border p-5 space-y-4 transition-all ${
                  isPaused ? 'border-stone-200 opacity-75' : 'border-stone-200/90 hover:border-stone-300 shadow-2xs'
                }`}
              >
                {/* Header tarjeta */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center text-xl shrink-0 border"
                      style={{
                        backgroundColor: `${plat.color || '#FF441F'}15`,
                        borderColor: `${plat.color || '#FF441F'}40`,
                      }}
                    >
                      {plat.emoji || '🛵'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-black text-stone-900 truncate">{plat.name}</h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            isPaused
                              ? 'bg-stone-100 text-stone-500'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {isPaused ? 'Pausada' : 'Activa'}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Tasa efectiva <strong className="text-stone-800">{rate.effectiveRatePct}%</strong> · Bolsillo:{' '}
                        <strong className="text-stone-700">{plat.default_account_name || 'Nequi / Bre-B'}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(plat)}
                      title={isPaused ? 'Activar plataforma' : 'Pausar plataforma'}
                      className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer"
                    >
                      {isPaused ? <PlayCircle className="w-4 h-4 text-emerald-600" /> : <PauseCircle className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(plat)}
                      title="Editar tasas y corte"
                      className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(plat)}
                      title="Eliminar plataforma"
                      className="p-2 rounded-xl hover:bg-rose-50 text-stone-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Franja de Dinero Vivo (4 métricas reales: Bruto vs Posible Neto) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className={`rounded-2xl p-3 border ${
                    stats.pendingGrossTotal > 0 ? 'bg-orange-50/70 border-orange-200' : 'bg-stone-50 border-stone-200/80'
                  }`}>
                    <span className="text-[9px] font-black uppercase text-stone-500 block">Por Cobrar (Bruto)</span>
                    <span className="text-base font-black text-stone-900 tabular-nums block mt-0.5">
                      {formatCOP(stats.pendingGrossTotal)}
                    </span>
                    <span className="text-[10px] text-stone-500">
                      {stats.pendingBatchesCount} lote(s) pend.
                    </span>
                  </div>

                  <div className="rounded-2xl p-3 border bg-emerald-50/60 border-emerald-200/80">
                    <span className="text-[9px] font-black uppercase text-emerald-800 block">Posible Neto Est.</span>
                    <span className="text-base font-black text-emerald-800 tabular-nums block mt-0.5">
                      ~{formatCOP(stats.pendingNetTotal)}
                    </span>
                    <span className="text-[10px] text-emerald-900/70">
                      Estimado tras tasa
                    </span>
                  </div>

                  <div className="rounded-2xl p-3 border bg-stone-50 border-stone-200/80">
                    <span className="text-[9px] font-black uppercase text-stone-500 block">Lote Actual</span>
                    <span className="text-base font-black text-stone-900 tabular-nums block mt-0.5">
                      {formatCOP(stats.currentWeekGross)}
                    </span>
                    <span className="text-[10px] text-stone-500">
                      {stats.currentWeekOrders} pedido(s)
                    </span>
                  </div>

                  <div className="rounded-2xl p-3 border bg-rose-50/50 border-rose-200/70">
                    <span className="text-[9px] font-black uppercase text-rose-700 block">Comisiones Est.</span>
                    <span className="text-base font-black text-rose-700 tabular-nums block mt-0.5">
                      -{formatCOP(stats.historicalCommissionTotal)}
                    </span>
                    <span className="text-[10px] text-rose-700/70">
                      {stats.historicalOrdersCount} ped. hist.
                    </span>
                  </div>
                </div>

                {/* Desglose compacto de tasa + Corte + Acción directa */}
                <div className="rounded-2xl bg-stone-50/80 border border-stone-200/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="space-y-0.5 text-stone-600">
                    <p>
                      <strong className="text-stone-800">{rate.effectiveRatePct}%</strong>{' '}
                      {rate.breakdown
                        ? `(Base ${rate.breakdown.baseCommissionPct}% + IVA ${rate.breakdown.ivaEffectivePct}% + Ret. ${rate.breakdown.withholdingPct}% + Ads ${rate.breakdown.adsIndirectPct}%)`
                        : '(Modo Simple)'}
                    </p>
                    <p className="text-[10px] text-stone-500">
                      📅 Corte: {sched.cutoffText} · Paga: {sched.payoutText} · Próximo pago: <strong>{stats.nextPayoutLabel}</strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('batches')}
                    className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                  >
                    <span>Ver Lotes / Conciliar</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Crear / Editar Plataforma */}
      {showModal && (
        <div
          className="fixed inset-0 z-[210] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5"
          onClick={() => setShowModal(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-stone-200"
          >
            <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-base font-black text-stone-900">
                  {editingId ? `Editar ${form.name}` : 'Configurar Nueva Plataforma'}
                </h3>
                <p className="text-xs text-stone-500">
                  Define la tasa efectiva real y el calendario de cortes y pagos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-5">
              {/* Presets rápidos al crear */}
              {!editingId && (
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-stone-400 mb-1.5">
                    Plantilla Rápida
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PLATFORM_PRESETS.map(pr => (
                      <button
                        key={pr.slug}
                        type="button"
                        onClick={() =>
                          setForm(prev => ({
                            ...createEmptyForm(pr),
                            default_account_name: prev.default_account_name,
                          }))
                        }
                        className={`px-3 py-2 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          form.slug === pr.slug
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        <span>{pr.emoji}</span>
                        <span>{pr.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Nombre, Emoji, Color */}
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Nombre de la Plataforma *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Ej: Rappi"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Icono
                  </label>
                  <input
                    type="text"
                    value={form.emoji}
                    onChange={e => setForm(prev => ({ ...prev, emoji: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm text-center"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Color
                  </label>
                  <input
                    type="color"
                    value={form.color}
                    onChange={e => setForm(prev => ({ ...prev, color: e.target.value }))}
                    className="w-full h-[42px] rounded-xl border border-stone-300 p-1 cursor-pointer"
                  />
                </div>
              </div>

              {/* Bloque de Tasas: Switch Simple vs Detallado */}
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-stone-800">
                      Cálculo de Tasa / Comisión Real
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      Elige Modo Simple (1 solo número) o Detallado (desglose real).
                    </p>
                  </div>

                  <div className="inline-flex p-0.5 rounded-xl bg-stone-200/80 text-xs font-black">
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, rate_mode: 'simple' }))}
                      className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                        form.rate_mode === 'simple'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600'
                      }`}
                    >
                      Simple
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, rate_mode: 'detailed' }))}
                      className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                        form.rate_mode !== 'simple'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600'
                      }`}
                    >
                      Detallado
                    </button>
                  </div>
                </div>

                {form.rate_mode === 'simple' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                        Tasa Efectiva Total (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="80"
                        value={form.simple_rate_pct === 0 ? '' : form.simple_rate_pct}
                        onChange={e => setForm(prev => ({ ...prev, simple_rate_pct: Number(e.target.value) || 0 }))}
                        placeholder="35"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-base font-black text-orange-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                        Redondeo Precio Sugerido
                      </label>
                      <select
                        value={form.round_step}
                        onChange={e => setForm(prev => ({ ...prev, round_step: Number(e.target.value) || 500 }))}
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                      >
                        <option value={100}>Múltiplos de $100</option>
                        <option value={500}>Múltiplos de $500 (Recomendado)</option>
                        <option value={1000}>Múltiplos de $1.000</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Comisión Base (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="60"
                          value={form.base_commission_pct === 0 ? '' : form.base_commission_pct}
                          onChange={e => setForm(prev => ({ ...prev, base_commission_pct: Number(e.target.value) || 0 }))}
                          placeholder="23"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-stone-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          IVA s/Comisión (%)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="30"
                          value={form.iva_on_commission_pct === 0 ? '' : form.iva_on_commission_pct}
                          onChange={e => setForm(prev => ({ ...prev, iva_on_commission_pct: Number(e.target.value) || 0 }))}
                          placeholder="19"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-stone-900"
                        />
                        <span className="text-[10px] text-stone-400 block mt-0.5">
                          = +{formRatePreview.breakdown?.ivaEffectivePct || 0}% real
                        </span>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Retenciones (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="20"
                          value={form.withholding_pct === 0 ? '' : form.withholding_pct}
                          onChange={e => setForm(prev => ({ ...prev, withholding_pct: Number(e.target.value) || 0 }))}
                          placeholder="3.5"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-stone-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Ads / Indirectos (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="30"
                          value={form.ads_indirect_pct === 0 ? '' : form.ads_indirect_pct}
                          onChange={e => setForm(prev => ({ ...prev, ads_indirect_pct: Number(e.target.value) || 0 }))}
                          placeholder="4.0"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-stone-900"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-500">
                        Redondeo de precios sugeridos en carta:
                      </span>
                      <select
                        value={form.round_step}
                        onChange={e => setForm(prev => ({ ...prev, round_step: Number(e.target.value) || 500 }))}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-bold"
                      >
                        <option value={100}>$100</option>
                        <option value={500}>$500</option>
                        <option value={1000}>$1.000</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Resumen en vivo de tasa efectiva + ejemplo */}
                <div className="rounded-xl bg-stone-900 text-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-white/60 block">
                      Tasa Efectiva Dinámica
                    </span>
                    <span className="text-xl font-black text-amber-300 tabular-nums">
                      {formRatePreview.effectiveRatePct}%
                    </span>
                  </div>
                  <div className="text-left sm:text-right text-xs">
                    <p className="text-white/80">
                      Plato <strong>$26.000</strong> directo → publicar en{' '}
                      <strong className="text-emerald-300">{formatCOP(formPriceExample.suggestedPrice)}</strong>
                    </p>
                    <p className="text-[11px] text-white/60">
                      Comisión {formatCOP(formPriceExample.commissionAmount)} · Recibes{' '}
                      <strong>{formatCOP(formPriceExample.netReceived)}</strong> netos
                    </p>
                  </div>
                </div>
              </div>

              {/* Regla de Corte Semanal y Pago */}
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                  Calendario de Corte Semanal y Pago
                </h4>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Inicio Corte
                    </label>
                    <select
                      value={form.cutoff_start_day}
                      onChange={e => setForm(prev => ({ ...prev, cutoff_start_day: Number(e.target.value) }))}
                      className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                    >
                      {WEEKDAYS_ES.map(d => (
                        <option key={d.id} value={d.id}>{d.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Fin Corte
                    </label>
                    <select
                      value={form.cutoff_end_day}
                      onChange={e => setForm(prev => ({ ...prev, cutoff_end_day: Number(e.target.value) }))}
                      className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                    >
                      {WEEKDAYS_ES.map(d => (
                        <option key={d.id} value={d.id}>{d.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Día de Pago
                    </label>
                    <select
                      value={form.payout_day}
                      onChange={e => setForm(prev => ({ ...prev, payout_day: Number(e.target.value) }))}
                      className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                    >
                      {WEEKDAYS_ES.map(d => (
                        <option key={d.id} value={d.id}>{d.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Desfase (Días)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={form.payout_lag_days}
                      onChange={e => setForm(prev => ({ ...prev, payout_lag_days: Number(e.target.value) || 0 }))}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-black"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Bolsillo Bancario Destino por Defecto (Finanzas)
                  </label>
                  <select
                    value={form.default_account_name}
                    onChange={e => setForm(prev => ({ ...prev, default_account_name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                  >
                    {Array.from(new Set([...financialAccounts, ...DEFAULT_ACCOUNTS])).map(acc => (
                      <option key={acc} value={acc}>{acc}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Footer Modal */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saving ? 'Guardando...' : editingId ? 'Guardar Cambios' : 'Guardar Plataforma'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Conciliación del Miércoles (Lote Esperado vs Consignación Real) */}
      {reconcilingBatch && (() => {
        const expected = Math.round(reconcilingBatch.estimatedNetTotal || 0);
        const actual = Math.max(0, Number(String(reconcileAmount || '').replace(/\D/g, '')));
        const diff = actual - expected;
        return (
          <div
            className="fixed inset-0 z-[220] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
            onClick={() => setReconcilingBatch(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-stone-200"
            >
              <div className="px-5 py-4 bg-stone-950 text-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                    🏦 Conciliación de Lote Semanal
                  </span>
                  <h3 className="text-base font-black mt-0.5">
                    {reconcilingBatch.platform?.emoji} {reconcilingBatch.platform?.name} · {reconcilingBatch.window.rangeLabel}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReconcilingBatch(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmReconcile} className="p-5 space-y-4">
                <div className="grid grid-cols-3 gap-2.5 rounded-2xl bg-stone-50 border border-stone-200 p-3 text-center tabular-nums">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-stone-400 block">Venta Bruta</span>
                    <span className="text-sm font-black text-stone-800">{formatCOP(reconcilingBatch.grossTotal)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-stone-400 block">Comisión Est.</span>
                    <span className="text-sm font-black text-rose-600">-{formatCOP(reconcilingBatch.commissionTotal)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-emerald-700 block">Neto Esperado</span>
                    <span className="text-sm font-black text-emerald-700">{formatCOP(expected)}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Valor Real Consignado por {reconcilingBatch.platform?.name} ($)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={reconcileAmount}
                    onChange={e => setReconcileAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-lg font-black text-stone-900 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Bolsillo Destino en Finanzas (donde cayó la plata)
                  </label>
                  <select
                    value={reconcileAccount}
                    onChange={e => setReconcileAccount(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs font-bold text-stone-900"
                  >
                    {Array.from(new Set([...financialAccounts, ...DEFAULT_ACCOUNTS])).map(acc => (
                      <option key={acc} value={acc}>{acc}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Nota / Soporte (Opcional)
                  </label>
                  <input
                    type="text"
                    value={reconcileNotes}
                    onChange={e => setReconcileNotes(e.target.value)}
                    placeholder="Ej: Pago miércoles · Descuento pauta Ads"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold"
                  />
                </div>

                {/* Resumen de diferencia Real vs Estimado */}
                <div className={`rounded-2xl p-3 border text-xs ${
                  diff === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : diff < 0
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-sky-50 border-sky-200 text-sky-900'
                }`}>
                  {diff === 0 ? (
                    <p className="font-bold">✅ Cuadra exacto al peso. Ingresan {formatCOP(actual)} a {reconcileAccount}.</p>
                  ) : diff < 0 ? (
                    <p className="leading-snug">
                      ⚠️ <strong>Diferencia de -{formatCOP(Math.abs(diff))}</strong> (Ads / multas / ajustes). Ingresarán{' '}
                      <strong>{formatCOP(actual)}</strong> reales a <strong>{reconcileAccount}</strong> y{' '}
                      <strong>{formatCOP(Math.abs(diff))}</strong> se registrarán automáticamente como{' '}
                      <strong>Gasto de Plataforma / Marketing</strong> en tu P&amp;L.
                    </p>
                  ) : (
                    <p className="font-bold">
                      💚 Recibiste +{formatCOP(diff)} extra sobre lo estimado. Ingresan {formatCOP(actual)} a {reconcileAccount}.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => setReconcilingBatch(null)}
                    className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReconcile}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    {submittingReconcile ? 'Conciliando...' : '✓ Confirmar Consignación y Cuadrar Finanzas'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
