import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../config/supabase';
import { useAuth } from '../context/AuthContext';
import { useBrand } from '../context/BrandContext';
import { formatCOP } from '../utils/money';
import { toast } from '../components/Toast';
import {
  WEEKDAYS_ES,
  PLATFORM_PRESETS,
  computePlatformEffectiveRate,
  computeSuggestedPlatformPrice,
  getPlatformScheduleSummary,
  getCurrentPlatformBatchWindow,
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

  const [platforms, setPlatforms] = useState([]);
  const [financialAccounts, setFinancialAccounts] = useState(DEFAULT_ACCOUNTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => createEmptyForm(PLATFORM_PRESETS[0]));

  const fetchAll = useCallback(async () => {
    if (!brandId) return;
    setLoading(true);
    try {
      const [loadedPlatforms, rsRes] = await Promise.all([
        loadDeliveryPlatforms(supabase, brandId),
        supabase
          .from('restaurant_settings')
          .select('brand_concepts')
          .eq('brand_id', brandId)
          .limit(1),
      ]);

      setPlatforms(loadedPlatforms);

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

        <div className="flex items-center gap-2 shrink-0">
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

      {/* Franja de 3 KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-2xl bg-white border border-stone-200/90 p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
            Plataformas Activas
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-stone-900 tabular-nums">
              {activePlatforms.length}
            </span>
            <span className="text-xs font-semibold text-stone-500">
              {platforms.length} configurada(s)
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
            Tasa Efectiva Promedio
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-orange-600 tabular-nums">
              {avgEffectiveRate}%
            </span>
            <span className="text-xs font-semibold text-stone-500">
              Comisión + IVA + Ret. + Ads
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
            Lote Semanal en Curso
          </span>
          {primaryBatchWindow ? (
            <div className="mt-1">
              <p className="text-sm font-black text-stone-900 truncate">
                {primaryBatchWindow.platform.emoji} {primaryBatchWindow.window.rangeLabel}
              </p>
              <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                Pago estimado: {primaryBatchWindow.window.payoutLabel}
              </p>
            </div>
          ) : (
            <p className="text-xs text-stone-400 mt-1.5">Agrega tu primera plataforma para ver cortes</p>
          )}
        </div>
      </div>

      {/* Contenido Principal: Estado vacío con presets 1-clic o Lista de Plataformas */}
      {loading ? (
        <div className="rounded-3xl bg-white border border-stone-200 p-12 text-center text-xs text-stone-400">
          Cargando configuración de plataformas...
        </div>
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
            const example = computeSuggestedPlatformPrice(26000, rate.effectiveRatePct, plat.round_step);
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
                        Modo {rate.mode === 'simple' ? 'Simple (Tasa directa)' : 'Detallado (Desglose completo)'}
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

                {/* Tasa efectiva + Desglose */}
                <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-3.5 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                      <Percent className="w-3.5 h-3.5 text-orange-600" />
                      Tasa Efectiva Total
                    </span>
                    <span className="text-2xl font-black text-stone-950 tabular-nums">
                      {rate.effectiveRatePct}%
                    </span>
                  </div>

                  {rate.breakdown ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                      <div className="rounded-lg bg-white border border-stone-200/70 px-2.5 py-1.5">
                        <span className="text-[9px] font-bold uppercase text-stone-400 block">Comisión Base</span>
                        <span className="font-black text-stone-800 tabular-nums">{rate.breakdown.baseCommissionPct}%</span>
                      </div>
                      <div className="rounded-lg bg-white border border-stone-200/70 px-2.5 py-1.5">
                        <span className="text-[9px] font-bold uppercase text-stone-400 block">IVA ({rate.breakdown.ivaOnCommissionPct}%)</span>
                        <span className="font-black text-stone-800 tabular-nums">+{rate.breakdown.ivaEffectivePct}%</span>
                      </div>
                      <div className="rounded-lg bg-white border border-stone-200/70 px-2.5 py-1.5">
                        <span className="text-[9px] font-bold uppercase text-stone-400 block">Retenciones</span>
                        <span className="font-black text-stone-800 tabular-nums">+{rate.breakdown.withholdingPct}%</span>
                      </div>
                      <div className="rounded-lg bg-white border border-stone-200/70 px-2.5 py-1.5">
                        <span className="text-[9px] font-bold uppercase text-stone-400 block">Ads / Indirectos</span>
                        <span className="font-black text-stone-800 tabular-nums">+{rate.breakdown.adsIndirectPct}%</span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-stone-500">
                      Tasa única directa configurada manualmente.
                    </p>
                  )}
                </div>

                {/* Ejemplo práctico de precio sugerido */}
                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-emerald-950 font-semibold">
                    Ejemplo plato <strong>$26.000</strong> directo → publicar en{' '}
                    <strong className="text-emerald-800">{formatCOP(example.suggestedPrice)}</strong>
                  </span>
                  <span className="text-[11px] font-black text-emerald-700 tabular-nums">
                    Recibes {formatCOP(example.netReceived)} netos
                  </span>
                </div>

                {/* Reglas de corte, pago y bolsillo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                  <div className="flex items-start gap-2 text-stone-600">
                    <Calendar className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-stone-800">
                        Corte: {sched.cutoffText} · Paga: {sched.payoutText}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Lote actual: {batch.rangeLabel} → Pago {batch.payoutLabel}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-stone-600">
                    <Landmark className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-stone-800">Bolsillo Destino</p>
                      <p className="text-[11px] text-stone-500">
                        {plat.default_account_name || 'Nequi / Bre-B'} · Redondeo {formatCOP(plat.round_step || 500)}
                      </p>
                    </div>
                  </div>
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
    </div>
  );
}
