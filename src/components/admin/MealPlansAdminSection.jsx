import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../config/supabase';
import { formatCOP } from '../../utils/money';
import { toast } from '../Toast';
import PlanTierDesignerModal from './PlanTierDesignerModal';
import VipAccountStatementModal from './VipAccountStatementModal';
import {
  MEAL_PLAN_TEMPLATES,
  DEFAULT_PROGRAM_CONFIG,
  PLAN_MODES,
  BILLING_CYCLES,
  getNextBillingDueDate,
  getPlanMode,
  normalizePhoneDigits,
  getConfiguredMealPlans,
  getMealPlanProgramConfig,
  fetchPlanUsage,
  getPlanSoupMode,
  evaluateFiadoTopePricing,
  computeVipMarginFloorItemPrice
} from '../../utils/mealPlans';
import {
  Ticket,
  Plus,
  Send,
  RefreshCw,
  Copy,
  Check,
  MapPin,
  Clock,
  Phone,
  Mail,
  Trash2,
  Edit3,
  Sparkles,
  MinusCircle,
  PlusCircle,
  RotateCcw,
  Settings,
  Users,
  Navigation,
  CheckCircle2,
  AlertCircle,
  Layers,
  Save,
  Receipt
} from 'lucide-react';

export default function MealPlansAdminSection({
  brandId,
  brandSlug = 'boku-bento',
  allProducts = [],
  categories = [],
  currentLocation = null,
  crmByPhone = {},
  modeFilter = 'all',
  prefillCustomer = null,
  onConsumePrefill = null,
  embeddedMode = false,
  externalActiveTab = null,
  createTrigger = 0
}) {
  const [activeTab, setActiveTab] = useState('subscribers'); // 'subscribers' | 'config'
  const [plans, setPlans] = useState([]);
  const [programConfig, setProgramConfig] = useState(DEFAULT_PROGRAM_CONFIG);
  const [usageMap, setUsageMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);

  // Modal Suscriptor
  const [showModal, setShowModal] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [statementPlan, setStatementPlan] = useState(null);
  const [simCategoryFilter, setSimCategoryFilter] = useState('top_expensive'); // 'top_expensive' | categoryId
  const [form, setForm] = useState({
    customer_name: '',
    customer_phone: '',
    customer_email: '',
    code: '',
    plan_mode: PLAN_MODES.CREDITS,
    template_id: 'semanal_full',
    total_credits: 5,
    bowl_value: 17000,
    wallet_initial_balance: 150000,
    wallet_discount_pct: 10,
    fiado_limit: 150000,
    billing_cycle: 'quincenal',
    base_surcharge_pct: 3,
    payment_due_days: 15,
    loyalty_enabled: true,
    loyalty_tier1_orders: 8,
    loyalty_tier2_orders: 15,
    loyalty_tier2_discount_pct: 5,
    pricing_strategy: 'cost_plus_fixed',
    min_profit_cop: 5000,
    vip_discount_pct: 30,
    min_margin_pct: 35,
    custom_price_overrides: {},
    includes_delivery: true,
    delivery_fee: 0,
    soup_preference: 'flexible',
    payment_status: 'paid',
    default_address: '',
    default_delivery_notes: '',
    default_coords: null,
    default_time: '2:30 PM',
    dietary_notes: ''
  });

  // Modal CRUD de Paquete / Nivel (Tier)
  const [showTierModal, setShowTierModal] = useState(false);
  const [editingTierId, setEditingTierId] = useState(null);
  const [tierForm, setTierForm] = useState({
    label: '',
    short_label: '',
    total_credits: 5,
    plan_price: 80000,
    bowl_value: 17000,
    validity_days: 15,
    includes_delivery: false,
    delivery_fee: 5000,
    badge: '',
    description: ''
  });

  const loadPlansAndUsage = useCallback(async () => {
    if (!brandId) return;
    setLoading(true);
    try {
      const { data: rsRows } = await supabase
        .from('restaurant_settings')
        .select('id, location_id, brand_concepts')
        .eq('brand_id', brandId);

      const brandRow = (rsRows || []).find(r => !r.location_id) || (rsRows || [])[0] || null;
      const configured = getConfiguredMealPlans(brandRow);
      const prog = getMealPlanProgramConfig(brandRow);
      setPlans(configured);
      setProgramConfig(prog);

      const map = {};
      await Promise.all(
        configured.map(async p => {
          const res = await fetchPlanUsage(supabase, brandId, p);
          map[p.id || p.code] = res;
        })
      );
      setUsageMap(map);
    } catch (err) {
      console.error('Error cargando tiqueteras:', err);
    } finally {
      setLoading(false);
    }
  }, [brandId]);

  useEffect(() => {
    loadPlansAndUsage();
  }, [loadPlansAndUsage]);

  const persistMealPlansConcept = async (nextPlans, nextProgram = programConfig) => {
    if (!brandId) return false;
    setSaving(true);
    try {
      const { data: rsRows, error: fetchErr } = await supabase
        .from('restaurant_settings')
        .select('id, brand_concepts')
        .eq('brand_id', brandId);

      if (fetchErr) throw fetchErr;

      const conceptPayload = {
        id: 'meal_plans_config',
        exclude_default_erika: true,
        updated_at: new Date().toISOString(),
        program: nextProgram,
        plans: nextPlans
      };

      await Promise.all(
        (rsRows || []).map(row => {
          const existingConcepts = Array.isArray(row.brand_concepts) ? row.brand_concepts : [];
          const nextConcepts = [
            ...existingConcepts.filter(c => c && c.id !== 'meal_plans_config'),
            conceptPayload
          ];
          return supabase
            .from('restaurant_settings')
            .update({ brand_concepts: nextConcepts })
            .eq('id', row.id);
        })
      );

      setPlans(nextPlans);
      setProgramConfig(nextProgram);
      return true;
    } catch (err) {
      console.error('Error guardando planes tiquetera:', err);
      toast.error('No se pudo guardar el cambio en la base de datos.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const activeTiers = useMemo(
    () => (Array.isArray(programConfig?.tiers) && programConfig.tiers.length > 0 ? programConfig.tiers : MEAL_PLAN_TEMPLATES),
    [programConfig?.tiers]
  );

  const handleQuickTemplateChange = async (plan, newTemplateId) => {
    const tpl = activeTiers.find(t => t.id === newTemplateId);
    if (!tpl) return;

    const updated = plans.map(p => {
      if ((p.id || p.code) !== (plan.id || plan.code)) return p;
      return {
        ...p,
        template_id: tpl.id,
        plan_label: tpl.label,
        total_credits: tpl.total_credits,
        bowl_value: tpl.bowl_value,
        includes_delivery: tpl.includes_delivery,
        delivery_fee: tpl.delivery_fee
      };
    });

    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(`✅ Plan de ${plan.customer_name} cambiado a: ${tpl.short_label || tpl.label}`);
      loadPlansAndUsage();
    }
  };

  const handleTogglePaymentStatus = async (plan) => {
    const nextStatus = plan.payment_status === 'paid' ? 'pending' : 'paid';
    const updated = plans.map(p => {
      if ((p.id || p.code) !== (plan.id || plan.code)) return p;
      return { ...p, payment_status: nextStatus };
    });
    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(
        nextStatus === 'paid'
          ? `✅ Pago de ${plan.customer_name} marcado como Pagado`
          : `⏳ Plan de ${plan.customer_name} marcado con Pago Pendiente`
      );
    }
  };

  const handleAdjustUsedCredit = async (plan, delta) => {
    const updated = plans.map(p => {
      if ((p.id || p.code) !== (plan.id || plan.code)) return p;
      const currentAdj = Number(p.manual_used_adjustment) || 0;
      return {
        ...p,
        manual_used_adjustment: currentAdj + delta
      };
    });

    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(
        delta > 0
          ? `Se descontó 1 crédito manual a ${plan.customer_name}`
          : `Se devolvió 1 crédito disponible a ${plan.customer_name}`
      );
      loadPlansAndUsage();
    }
  };

  const handleRenewPlan = async (plan) => {
    const updated = plans.map(p => {
      if ((p.id || p.code) !== (plan.id || plan.code)) return p;
      return {
        ...p,
        manual_used_adjustment: 0,
        cycle_start_at: new Date().toISOString()
      };
    });

    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(`🔄 ¡Tiquetera de ${plan.customer_name} renovada con ${plan.total_credits} créditos completos!`);
      loadPlansAndUsage();
    }
  };

  const handleDeletePlan = async (plan) => {
    const updated = plans.filter(p => (p.id || p.code) !== (plan.id || plan.code));
    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(`Tiquetera de ${plan.customer_name} eliminada`);
    }
  };

  const handleTogglePausePlan = async (plan) => {
    const nextStatus = plan.status === 'paused' ? 'active' : 'paused';
    const updated = plans.map(p => {
      if ((p.id || p.code) !== (plan.id || plan.code)) return p;
      return {
        ...p,
        status: nextStatus,
        paused_at: nextStatus === 'paused' ? new Date().toISOString() : null
      };
    });
    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(
        nextStatus === 'paused'
          ? `⏸️ Plan de ${plan.customer_name} pausado (conserva sus créditos)`
          : `▶️ Plan de ${plan.customer_name} reactivado`
      );
    }
  };

  const handleQuickSoupChange = async (plan, nextSoupPref) => {
    const nextNotes =
      nextSoupPref === 'sin_sopa'
        ? 'Sin sopa • 1 Base + 1 Proteína + 5 Verduras/Toppings + Semillas + Salsa'
        : 'Con Sopa del Día o Fruta • 1 Base + 1 Proteína + 5 Toppings + Semillas + Salsa';

    const updated = plans.map(p => {
      if ((p.id || p.code) !== (plan.id || plan.code)) return p;
      return {
        ...p,
        soup_preference: nextSoupPref,
        dietary_notes: nextNotes
      };
    });

    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(
        nextSoupPref === 'sin_sopa'
          ? `🥗 ${plan.customer_name} configurado en modalidad Sin Sopa (Bowl Fit)`
          : `🥣 ${plan.customer_name} configurado Con Sopa / Fruta Incluida`
      );
    }
  };

  const handleTopupWallet = async (plan) => {
    const raw = window.prompt(`¿Cuánto deseas recargar al saldo de ${plan.customer_name}? (COP)`, '100000');
    const amount = Number(String(raw || '').replace(/\D/g, ''));
    if (!amount || amount <= 0) return;
    const updated = plans.map(p => {
      if ((p.id || p.code) !== (plan.id || plan.code)) return p;
      return {
        ...p,
        wallet_topups_total: (Number(p.wallet_topups_total) || 0) + amount
      };
    });
    const ok = await persistMealPlansConcept(updated, programConfig);
    if (ok) {
      toast.success(`💳 +${formatCOP(amount)} recargados al saldo de ${plan.customer_name}`);
      loadPlansAndUsage();
    }
  };

  const openCreateModal = useCallback((prefill = null) => {
    const firstTier = activeTiers[1] || activeTiers[0] || MEAL_PLAN_TEMPLATES[0];
    const cleanName = prefill?.name || '';
    const suffix = String(programConfig?.code_suffix || 'VIP').toUpperCase();
    const autoCode = cleanName
      ? `${cleanName.trim().split(/\s+/)[0].replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10)}-${suffix}`
      : '';
    setEditingPlanId(null);
    setForm({
      customer_name: cleanName,
      customer_phone: prefill?.phone || '',
      customer_email: prefill?.email || '',
      code: autoCode,
      plan_mode: PLAN_MODES.CREDITS,
      template_id: firstTier.id,
      total_credits: firstTier.total_credits,
      bowl_value: firstTier.bowl_value || programConfig.default_unit_value || 17000,
      wallet_initial_balance: 150000,
      wallet_discount_pct: 10,
      fiado_limit: 150000,
      billing_cycle: 'quincenal',
      base_surcharge_pct: 3,
      payment_due_days: 15,
      loyalty_enabled: true,
      loyalty_tier1_orders: 8,
      loyalty_tier2_orders: 15,
      loyalty_tier2_discount_pct: 5,
      pricing_strategy: 'cost_plus_fixed',
      min_profit_cop: 5000,
      vip_discount_pct: 30,
      min_margin_pct: 35,
      custom_price_overrides: {},
      includes_delivery: Boolean(firstTier.includes_delivery),
      delivery_fee: Number(firstTier.delivery_fee) || 0,
      soup_preference: programConfig.default_soup_preference || 'flexible',
      payment_status: 'paid',
      default_address: prefill?.address || '',
      default_delivery_notes: prefill?.delivery_notes || '',
      default_coords: null,
      default_time: '12:30 PM',
      dietary_notes: prefill?.dietary_notes || programConfig.default_dietary_rules || ''
    });
    setShowModal(true);
  }, [activeTiers, programConfig]);

  useEffect(() => {
    if (!prefillCustomer || loading) return;
    setActiveTab('subscribers');
    const prefillPhone = normalizePhoneDigits(prefillCustomer.phone || '');
    const existing = plans.find(p =>
      (prefillCustomer.planId && (p.id === prefillCustomer.planId || p.code === prefillCustomer.planId)) ||
      (prefillPhone && normalizePhoneDigits(p.customer_phone) === prefillPhone)
    );
    if (existing) {
      openEditModal(existing);
    } else {
      openCreateModal(prefillCustomer);
    }
    if (typeof onConsumePrefill === 'function') {
      onConsumePrefill();
    }
  }, [prefillCustomer, loading, plans, openCreateModal, onConsumePrefill]);

  useEffect(() => {
    if (externalActiveTab === 'subscribers' || externalActiveTab === 'config') {
      setActiveTab(externalActiveTab);
    }
  }, [externalActiveTab]);

  useEffect(() => {
    if (createTrigger > 0) {
      setActiveTab('subscribers');
      openCreateModal(null);
    }
  }, [createTrigger, openCreateModal]);

  const openEditModal = (plan) => {
    setEditingPlanId(plan.id || plan.code);
    const detectedSoup = getPlanSoupMode(plan, programConfig);
    setForm({
      customer_name: plan.customer_name || '',
      customer_phone: plan.customer_phone || '',
      customer_email: plan.customer_email || '',
      code: plan.code || '',
      plan_mode: getPlanMode(plan),
      template_id: plan.template_id || activeTiers[0]?.id || 'semanal_full',
      total_credits: Number(plan.total_credits) || 5,
      bowl_value: Number(plan.bowl_value) || 17000,
      wallet_initial_balance: Number(plan.wallet_initial_balance) || 150000,
      wallet_discount_pct: Number(plan.wallet_discount_pct ?? 10),
      fiado_limit: Number(plan.fiado_limit ?? 150000),
      billing_cycle: plan.billing_cycle || 'quincenal',
      base_surcharge_pct: Number(plan.base_surcharge_pct ?? 3),
      payment_due_days: Number(plan.payment_due_days ?? 15),
      loyalty_enabled: plan.loyalty_enabled !== false,
      loyalty_tier1_orders: Number(plan.loyalty_tier1_orders ?? 8),
      loyalty_tier2_orders: Number(plan.loyalty_tier2_orders ?? 15),
      loyalty_tier2_discount_pct: Number(plan.loyalty_tier2_discount_pct ?? 5),
      pricing_strategy: plan.pricing_strategy || 'cost_plus_fixed',
      min_profit_cop: Number(plan.min_profit_cop ?? 5000),
      vip_discount_pct: Number(plan.vip_discount_pct ?? 30),
      min_margin_pct: Number(plan.min_margin_pct ?? 35),
      custom_price_overrides: plan.custom_price_overrides && typeof plan.custom_price_overrides === 'object'
        ? { ...plan.custom_price_overrides }
        : {},
      includes_delivery: Boolean(plan.includes_delivery),
      delivery_fee: Number(plan.delivery_fee) || 0,
      soup_preference: detectedSoup,
      payment_status: plan.payment_status || 'paid',
      default_address: plan.default_address || '',
      default_delivery_notes: plan.default_delivery_notes || '',
      default_coords: plan.default_coords || null,
      default_time: plan.default_time || '2:30 PM',
      dietary_notes: plan.dietary_notes || ''
    });
    setShowModal(true);
  };

  const handleFormTemplateSelect = (templateId) => {
    const tpl = activeTiers.find(t => t.id === templateId);
    if (!tpl) return;
    setForm(prev => ({
      ...prev,
      template_id: tpl.id,
      total_credits: tpl.total_credits,
      bowl_value: tpl.bowl_value,
      includes_delivery: tpl.includes_delivery,
      delivery_fee: tpl.delivery_fee
    }));
  };

  const handleSaveForm = async (e) => {
    e.preventDefault();
    if (!form.customer_name.trim() || !form.customer_phone.trim()) {
      toast.error('Ingresa el nombre y celular del suscriptor');
      return;
    }

    const suffix = (programConfig.code_suffix || 'VIP').trim().toUpperCase();
    const generatedCode =
      (form.code || '').trim().toUpperCase() ||
      `${form.customer_name.trim().split(' ')[0].toUpperCase()}-${suffix}`;

    const tpl = activeTiers.find(t => t.id === form.template_id);
    const soupPref = form.soup_preference || 'flexible';
    const autoNotes =
      soupPref === 'sin_sopa'
        ? 'Sin sopa • 1 Base + 1 Proteína + 5 Verduras/Toppings + Semillas + Salsa'
        : 'Con Sopa del Día o Fruta • 1 Base + 1 Proteína + 5 Toppings + Semillas + Salsa';

    const existingPlan = editingPlanId
      ? plans.find(p => (p.id || p.code) === editingPlanId)
      : null;
    const isWalletMode = form.plan_mode === PLAN_MODES.PREPAID_WALLET;
    const isFiadoTopeMode = form.plan_mode === PLAN_MODES.FIADO_TOPE;
    const isFiadoMarginMode = form.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR;
    const isNonCreditMode = isWalletMode || isFiadoTopeMode || isFiadoMarginMode;

    const marginLabel =
      form.pricing_strategy === 'cost_plus_margin_pct'
        ? `Fiado VIP (Margen mín. ${Number(form.min_margin_pct) || 35}%)`
        : form.pricing_strategy === 'discount_with_floor'
          ? `Fiado VIP (-${Number(form.vip_discount_pct) || 30}% · mín. +${formatCOP(form.min_profit_cop || 0)})`
          : `Fiado VIP (Costo + ${formatCOP(form.min_profit_cop || 0)})`;

    const newPlanObj = {
      id: editingPlanId || `plan-${Date.now()}`,
      code: generatedCode,
      customer_name: form.customer_name.trim(),
      customer_phone: form.customer_phone.trim(),
      customer_email: form.customer_email.trim(),
      plan_mode: form.plan_mode || PLAN_MODES.CREDITS,
      template_id: isNonCreditMode ? '' : form.template_id,
      plan_label: isWalletMode
        ? `Recarga Prepaga VIP (-${Number(form.wallet_discount_pct) || 0}%)`
        : isFiadoTopeMode
          ? `Fiado con Tope (${formatCOP(form.fiado_limit || 0)})`
          : isFiadoMarginMode
            ? marginLabel
            : (tpl?.label || programConfig.program_title || 'Plan Tiquetera'),
      total_credits: isNonCreditMode ? 0 : (Number(form.total_credits) || 5),
      manual_used_adjustment: existingPlan ? Number(existingPlan.manual_used_adjustment) || 0 : 0,
      bowl_value: isNonCreditMode ? 0 : (Number(form.bowl_value) || 17000),
      wallet_initial_balance: isWalletMode ? Math.max(0, Number(form.wallet_initial_balance) || 0) : 0,
      wallet_topups_total: isWalletMode ? (Number(existingPlan?.wallet_topups_total) || 0) : 0,
      wallet_discount_pct: isWalletMode ? Math.max(0, Math.min(80, Number(form.wallet_discount_pct) || 0)) : 0,
      fiado_limit: isFiadoTopeMode || isFiadoMarginMode ? Math.max(0, Number(form.fiado_limit) || 0) : 0,
      billing_cycle: isFiadoTopeMode || isFiadoMarginMode ? (form.billing_cycle || 'quincenal') : 'libre',
      base_surcharge_pct: isFiadoTopeMode ? Math.max(0, Number(form.base_surcharge_pct ?? 3)) : 0,
      payment_due_days: isFiadoTopeMode || isFiadoMarginMode ? Math.max(1, Number(form.payment_due_days ?? 15)) : 15,
      loyalty_enabled: isFiadoTopeMode ? Boolean(form.loyalty_enabled) : false,
      loyalty_tier1_orders: isFiadoTopeMode ? Math.max(1, Number(form.loyalty_tier1_orders ?? 8)) : 8,
      loyalty_tier2_orders: isFiadoTopeMode ? Math.max(2, Number(form.loyalty_tier2_orders ?? 15)) : 15,
      loyalty_tier2_discount_pct: isFiadoTopeMode ? Math.max(0, Number(form.loyalty_tier2_discount_pct ?? 5)) : 5,
      pricing_strategy: isFiadoMarginMode ? (form.pricing_strategy || 'cost_plus_fixed') : 'cost_plus_fixed',
      min_profit_cop: isFiadoMarginMode ? Math.max(0, Number(form.min_profit_cop ?? 5000)) : 0,
      vip_discount_pct: isFiadoMarginMode ? Math.max(0, Math.min(80, Number(form.vip_discount_pct ?? 30))) : 0,
      min_margin_pct: isFiadoMarginMode ? Math.max(5, Math.min(85, Number(form.min_margin_pct ?? 35))) : 35,
      custom_price_overrides: isFiadoMarginMode ? (form.custom_price_overrides || {}) : {},
      includes_delivery: Boolean(form.includes_delivery),
      delivery_fee: form.includes_delivery ? 0 : (Number(form.delivery_fee) || 5000),
      soup_preference: soupPref,
      payment_status: form.payment_status || 'paid',
      default_address: form.default_address.trim(),
      default_delivery_notes: form.default_delivery_notes.trim(),
      default_coords: form.default_coords || null,
      default_time: form.default_time.trim(),
      dietary_notes: form.dietary_notes.trim() || autoNotes,
      status: existingPlan?.status || 'active',
      cycle_start_at: editingPlanId
        ? existingPlan?.cycle_start_at || new Date().toISOString()
        : new Date().toISOString(),
      created_at: existingPlan?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    const newPhoneDigits = String(newPlanObj.customer_phone || '').replace(/\D/g, '').slice(-10);
    const newEmailLower = String(newPlanObj.customer_email || '').trim().toLowerCase();

    // Si este plan queda activo, pausar automáticamente cualquier otro plan activo anterior del mismo cliente (evita conflictos Tiquetera vs Fiado VIP)
    const isSameCustomer = (p) => {
      if ((p.id || p.code) === (newPlanObj.id || newPlanObj.code)) return false;
      const pPhone = String(p.customer_phone || '').replace(/\D/g, '').slice(-10);
      const pEmail = String(p.customer_email || '').trim().toLowerCase();
      return (newPhoneDigits.length >= 10 && pPhone === newPhoneDigits) || (newEmailLower && pEmail === newEmailLower);
    };

    const basePlans = editingPlanId
      ? plans.map(p => ((p.id || p.code) === editingPlanId ? newPlanObj : p))
      : [newPlanObj, ...plans];

    const nextPlans = newPlanObj.status !== 'paused'
      ? basePlans.map(p =>
          isSameCustomer(p) && p.status !== 'paused' && p.status !== 'cancelled'
            ? { ...p, status: 'paused', paused_at: new Date().toISOString() }
            : p
        )
      : basePlans;

    const ok = await persistMealPlansConcept(nextPlans, programConfig);
    if (ok) {
      toast.success(
        editingPlanId
          ? `✅ Tiquetera de ${newPlanObj.customer_name} actualizada`
          : `🎉 Tiquetera de ${newPlanObj.customer_name} (${newPlanObj.code}) creada`
      );
      setShowModal(false);
      loadPlansAndUsage();
    }
  };

  // --- CRUD de Configuración del Programa & Paquetes (Tiers) ---
  const handleSaveProgramSettings = async (e) => {
    e?.preventDefault();
    const ok = await persistMealPlansConcept(plans, programConfig);
    if (ok) {
      toast.success('✅ Configuración del programa y paquetes guardada para tu negocio');
    }
  };

  const openCreateTierModal = () => {
    setEditingTierId(null);
    setTierForm({
      label: '',
      short_label: '',
      total_credits: 10,
      plan_price: 155000,
      bowl_value: 17000,
      validity_days: 20,
      includes_delivery: false,
      delivery_fee: 5000,
      coverage_type: 'categories', // 'categories' | 'diy'
      eligible_category_ids: [],
      linked_product_id: programConfig.linked_product_id || '',
      included_toppings_count: programConfig.included_toppings_count ?? 5,
      badge: '',
      description: ''
    });
    setShowTierModal(true);
  };

  const openEditTierModal = (tier) => {
    setEditingTierId(tier.id);
    setTierForm({
      ...tier,
      label: tier.label || '',
      short_label: tier.short_label || '',
      total_credits: Number(tier.total_credits) || 5,
      plan_price: Number(tier.plan_price) || 80000,
      bowl_value: Number(tier.bowl_value) || 17000,
      validity_days: Number(tier.validity_days) || 15,
      includes_delivery: Boolean(tier.includes_delivery),
      delivery_fee: Number(tier.delivery_fee) || 0,
      owner_delivery_cost: Number(tier.owner_delivery_cost || 0),
      allow_split_payment: Boolean(tier.allow_split_payment),
      split_surcharge_pct: Number(tier.split_surcharge_pct ?? 5),
      allow_upgrade_outside: tier.allow_upgrade_outside !== false,
      eligible_product_ids: Array.isArray(tier.eligible_product_ids) ? tier.eligible_product_ids : [],
      eligible_category_ids: Array.isArray(tier.eligible_category_ids) ? tier.eligible_category_ids : [],
      badge: tier.badge || '',
      description: tier.description || ''
    });
    setShowTierModal(true);
  };

  const handleSaveDesignerTier = async (newTier) => {
    const nextTiers = editingTierId
      ? activeTiers.map(t => (t.id === editingTierId ? newTier : t))
      : [...activeTiers, newTier];

    const nextProg = { ...programConfig, tiers: nextTiers };
    const ok = await persistMealPlansConcept(plans, nextProg);
    if (ok) {
      toast.success(editingTierId ? '✅ Paquete actualizado' : '🎉 Nuevo paquete agregado al catálogo');
      setShowTierModal(false);
    }
  };

  const handleSaveTier = async (e) => {
    e.preventDefault();
    if (!tierForm.label.trim()) {
      toast.error('Escribe el nombre del plan');
      return;
    }
    const newTier = {
      id: editingTierId || `tier-${Date.now()}`,
      label: tierForm.label.trim(),
      short_label: tierForm.short_label.trim() || tierForm.label.trim().slice(0, 22),
      total_credits: Number(tierForm.total_credits) || 5,
      plan_price: Number(tierForm.plan_price) || 0,
      bowl_value: Number(tierForm.bowl_value) || 0,
      validity_days: Number(tierForm.validity_days) || 15,
      includes_delivery: Boolean(tierForm.includes_delivery),
      delivery_fee: tierForm.includes_delivery ? 0 : (Number(tierForm.delivery_fee) || 0),
      coverage_type: tierForm.coverage_type || 'categories',
      eligible_category_ids: tierForm.coverage_type === 'diy' ? [] : (tierForm.eligible_category_ids || []),
      linked_product_id: tierForm.coverage_type === 'diy' ? (tierForm.linked_product_id || '') : '',
      included_toppings_count: tierForm.coverage_type === 'diy' ? (Number(tierForm.included_toppings_count) || 5) : 0,
      badge:
        tierForm.badge.trim() ||
        `${tierForm.total_credits} ${programConfig.credit_unit_plural || 'Créditos'}`,
      description: tierForm.description.trim()
    };

    const nextTiers = editingTierId
      ? activeTiers.map(t => (t.id === editingTierId ? newTier : t))
      : [...activeTiers, newTier];

    const nextProg = { ...programConfig, tiers: nextTiers };
    const ok = await persistMealPlansConcept(plans, nextProg);
    if (ok) {
      toast.success(editingTierId ? '✅ Paquete actualizado' : '🎉 Nuevo paquete agregado al catálogo');
      setShowTierModal(false);
    }
  };

  const handleDeleteTier = async (tierId) => {
    const nextTiers = activeTiers.filter(t => t.id !== tierId);
    const nextProg = { ...programConfig, tiers: nextTiers };
    const ok = await persistMealPlansConcept(plans, nextProg);
    if (ok) {
      toast.success('Paquete eliminado');
    }
  };

  const buildVipUrl = (plan) => {
    const origin = window.location.origin || 'https://aluna-qrmenu.vercel.app';
    return `${origin}/${brandSlug}/?vip=${encodeURIComponent(plan.code)}`;
  };

  const handleCopyVipLink = (plan) => {
    const url = buildVipUrl(plan);
    navigator.clipboard?.writeText(url);
    setCopiedCode(plan.code);
    toast.success(`Link VIP de ${plan.customer_name} copiado`);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  // Métricas Resumen
  const totalRemainingCredits = useMemo(() => {
    return plans.reduce((acc, p) => {
      const u = usageMap[p.id || p.code];
      return acc + (u ? u.remainingCredits : Number(p.total_credits) || 0);
    }, 0);
  }, [plans, usageMap]);

  const gpsVerifiedCount = useMemo(() => {
    return plans.filter(p => p.default_coords?.lat && p.default_coords?.lng).length;
  }, [plans]);

  const filteredPlans = useMemo(() => {
    if (!modeFilter || modeFilter === 'all') return plans;
    return plans.filter(p => getPlanMode(p) === modeFilter);
  }, [plans, modeFilter]);

  return (
    <div className={embeddedMode ? 'rounded-3xl bg-white border border-stone-200/90 shadow-xs overflow-hidden' : 'mb-8 rounded-3xl bg-white border border-stone-200/90 shadow-sm overflow-hidden'}>
      {/* Cabecera Multi-Tenant con Selector de Pestañas (solo en modo standalone, oculta en AdminVIPPlans para evitar doble cabecera) */}
      {!embeddedMode && (
      <div className="bg-gradient-to-r from-[#11241C] via-[#183328] to-stone-900 p-5 sm:p-6 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-400/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0 shadow-inner">
              <Ticket className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-400 text-stone-950 text-[10px] font-black uppercase tracking-wider">
                  SaaS Add-on • Tiqueteras
                </span>
                <span className="text-xs text-emerald-200/90 font-semibold">
                  Base cubierta: {formatCOP(programConfig.default_unit_value || 17000)} / {programConfig.credit_unit_singular || 'Almuerzo'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black mt-1 tracking-tight">
                {programConfig.program_title || 'Planes & Tiqueteras Digitales'}
              </h2>
              <p className="text-xs text-white/70 mt-0.5 max-w-2xl">
                {programConfig.program_subtitle}
              </p>
            </div>
          </div>

          {/* Botones de Acción & Pestañas */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex p-1 rounded-xl bg-black/30 border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('subscribers')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'subscribers'
                    ? 'bg-white text-stone-950 shadow-xs'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Suscriptores ({plans.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('config')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'config'
                    ? 'bg-white text-stone-950 shadow-xs'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Configurar Planes y Precios ({activeTiers.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-black text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Nuevo Suscriptor</span>
            </button>
          </div>
        </div>

        {/* Franja de KPIs Operativos */}
        <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-white/10">
          <div className="bg-white/5 rounded-xl px-3.5 py-2.5 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80 block">
              Suscriptores Activos
            </span>
            <span className="text-lg sm:text-xl font-black text-white">
              {plans.length} <span className="text-xs font-semibold text-white/60">clientes</span>
            </span>
          </div>
          <div className="bg-white/5 rounded-xl px-3.5 py-2.5 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80 block">
              {programConfig.credit_unit_plural || 'Almuerzos'} por Entregar
            </span>
            <span className="text-lg sm:text-xl font-black text-emerald-300">
              {totalRemainingCredits} <span className="text-xs font-semibold text-white/60">disponibles</span>
            </span>
          </div>
          <div className="bg-white/5 rounded-xl px-3.5 py-2.5 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80 block">
              Pin GPS para Domiciliario
            </span>
            <span className="text-lg sm:text-xl font-black text-white">
              {gpsVerifiedCount}/{plans.length} <span className="text-xs font-semibold text-white/60">ubicados en mapa</span>
            </span>
          </div>
        </div>
      </div>
      )}

      {/* PESTAÑA 1: TARJETAS CRM DE SUSCRIPTORES (CON JERARQUÍA VISUAL Y PIN GPS) */}
      {activeTab === 'subscribers' ? (
        <div className="p-5 sm:p-6 space-y-4 bg-stone-50/60">
          {filteredPlans.length === 0 ? (
            <div className="text-center py-10 text-stone-500 text-sm">
              {plans.length === 0 ? (
                <>No tienes suscriptores activos todavía. Crea el primero con el botón <strong>+ Nuevo Suscriptor</strong>.</>
              ) : (
                <>No hay miembros en esta modalidad todavía. Cambia el filtro o crea un nuevo plan.</>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {filteredPlans.map(plan => {
                const planMode = getPlanMode(plan);
                const phone10 = normalizePhoneDigits(plan.customer_phone);
                const crmMatch = phone10 ? crmByPhone[phone10] : null;
                const modeBadge =
                  planMode === PLAN_MODES.PREPAID_WALLET
                    ? { label: `💳 Recarga (-${Number(plan.wallet_discount_pct) || 0}%)`, cls: 'bg-violet-50 text-violet-800 border-violet-200' }
                    : planMode === PLAN_MODES.FIADO_MARGIN_FLOOR
                      ? { label: '💚 Fiado VIP Margen', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
                      : planMode === PLAN_MODES.FIADO_TOPE
                        ? { label: '🤝 Fiado con Tope', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
                        : { label: '🎟️ Créditos', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
                const u = usageMap[plan.id || plan.code] || {
                  totalCredits: Number(plan.total_credits) || 5,
                  usedCredits: Number(plan.manual_used_adjustment) || 0,
                  remainingCredits: Math.max(
                    0,
                    (Number(plan.total_credits) || 5) - (Number(plan.manual_used_adjustment) || 0)
                  ),
                  ordersHistory: []
                };
                const vipUrl = buildVipUrl(plan);
                const cleanPhone = String(plan.customer_phone || '').replace(/\D/g, '');
                const waPhone = cleanPhone.startsWith('57') ? cleanPhone : `57${cleanPhone}`;
                const waMessage = `¡Hola ${plan.customer_name}! 🥗✨ Ya quedó activa tu *Tiquetera Digital* con *${u.remainingCredits} ${programConfig.credit_unit_plural?.toLowerCase() || 'almuerzos'} disponibles*.\n\n📲 *Tu Link VIP directo (tócalo para armar tu pedido cada día, marcar tu casa en el mapa e instalar la App):*\n${vipUrl}\n\n🔑 *Tu Código VIP:* ${plan.code}\n📍 *Entrega:* ${plan.default_address || 'Domicilio'} (${plan.default_time || '2:30 PM'})`;

                const initials = String(plan.customer_name || 'VIP')
                  .split(' ')
                  .map(w => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();

                const pctRemaining = Math.min(
                  100,
                  Math.max(0, Math.round((u.remainingCredits / Math.max(1, u.totalCredits)) * 100))
                );
                const hasGpsPin = Boolean(plan.default_coords?.lat && plan.default_coords?.lng);
                const currentTier = activeTiers.find(t => t.id === plan.template_id);
                const isPaid = plan.payment_status !== 'pending';
                const isPaused = plan.status === 'paused';
                const hasGoogleLinked = Boolean(plan.customer_email && String(plan.customer_email).includes('@'));

                return (
                  <div
                    key={plan.id || plan.code}
                    className={`rounded-2xl bg-white border p-4 transition-colors grid grid-cols-1 lg:grid-cols-12 gap-4 items-center ${
                      isPaused ? 'border-amber-200 bg-amber-50/20 opacity-85' : 'border-stone-200/80 hover:border-stone-300'
                    }`}
                  >
                    {/* ZONA 1 (5 cols): Identidad limpia + Estado Google/GPS + CRM en 1 línea */}
                    <div className="lg:col-span-5 flex items-start gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                        isPaused ? 'bg-amber-200 text-amber-900' : 'bg-stone-900 text-white'
                      }`}>
                        {initials}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm font-black text-stone-900 truncate">
                            {plan.customer_name}
                          </h3>
                          <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 font-mono text-[11px] font-bold">
                            {plan.code}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${modeBadge.cls}`}>
                            {modeBadge.label}
                          </span>
                          {isPaused && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-900">
                              ⏸️ Pausado
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleTogglePaymentStatus(plan)}
                            title="Clic para cambiar estado de pago"
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                              isPaid
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                            }`}
                          >
                            {isPaid ? '✓ Pagado' : '⏳ Pendiente'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-stone-500">
                          <span className="font-mono">{plan.customer_phone}</span>
                          <span
                            title={hasGoogleLinked ? `Cuenta Google: ${plan.customer_email}` : 'El cliente aún no vincula su cuenta Google'}
                            className={`text-[10px] font-bold ${hasGoogleLinked ? 'text-emerald-700' : 'text-stone-400'}`}
                          >
                            • {hasGoogleLinked ? '🟢 Google activo' : '⚪ Sin activar'}
                          </span>
                          <span className={`text-[10px] font-bold ${hasGpsPin ? 'text-emerald-700' : 'text-stone-400'}`}>
                            • {hasGpsPin ? `📍 ${plan.default_address || 'GPS confirmado'}` : (plan.default_address || 'Sin dirección')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-stone-500">
                          <span className="font-semibold text-stone-700">
                            {currentTier?.short_label || plan.plan_label || 'Plan VIP'}
                          </span>
                          <span>•</span>
                          <span>
                            {plan.includes_delivery ? 'Envío $0' : `Envío ${formatCOP(plan.delivery_fee || 0)}`}
                          </span>
                          {crmMatch && (
                            <>
                              <span>•</span>
                              <span>{crmMatch.ordersCount || 0} pedidos</span>
                              {Number(crmMatch.totalOwed) > 0 && (
                                <span className="font-black text-rose-600">
                                  · Debe {formatCOP(crmMatch.totalOwed)}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* ZONA 2 (4 cols): Barra limpia de Créditos, Saldo Prepago, Fiado Tope o Fiado Margen */}
                    {planMode === PLAN_MODES.FIADO_MARGIN_FLOOR ? (() => {
                      const currentDebt = Math.max(
                        Number(crmMatch?.totalOwed || 0),
                        Number(u.fiadoCurrentDebt || 0)
                      );
                      const limit = Math.max(0, Number(plan.fiado_limit) || 0);
                      const remCredit = limit > 0 ? Math.max(0, limit - currentDebt) : null;
                      const isOver = limit > 0 && currentDebt > limit;
                      const billing = getNextBillingDueDate(plan);
                      const ruleText =
                        plan.pricing_strategy === 'cost_plus_margin_pct'
                          ? `Margen mín. ${Number(plan.min_margin_pct || 35)}%`
                          : plan.pricing_strategy === 'discount_with_floor'
                            ? `-${Number(plan.vip_discount_pct || 30)}% (mín. +${formatCOP(plan.min_profit_cop || 0)})`
                            : `Costo + ${formatCOP(plan.min_profit_cop || 0)}/plato`;
                      return (
                        <div className={`lg:col-span-4 rounded-xl px-3.5 py-2.5 border space-y-1 ${
                          isOver ? 'bg-rose-50/70 border-rose-200' : 'bg-emerald-50/60 border-emerald-200/80'
                        }`}>
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="font-bold text-emerald-900">Deuda Fiada VIP</span>
                            <span className={`font-black tabular-nums ${currentDebt > 0 ? 'text-rose-600' : 'text-emerald-800'}`}>
                              {formatCOP(currentDebt)}
                              {limit > 0 && (
                                <span className="font-medium text-stone-400 text-[10px]"> / {formatCOP(limit)}</span>
                              )}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-bold">
                            <span className="text-emerald-800">🛡️ {ruleText}</span>
                            <span className="text-stone-500">📅 Corte: {billing.formattedDate}</span>
                          </div>
                          {limit > 0 && (
                            <div className={`text-[10px] font-bold ${isOver ? 'text-rose-700' : 'text-emerald-700'}`}>
                              {isOver
                                ? `⚠️ Sobrepasa el tope por ${formatCOP(currentDebt - limit)}`
                                : `Cupo disponible: ${formatCOP(remCredit)}`}
                            </div>
                          )}
                        </div>
                      );
                    })() : planMode === PLAN_MODES.FIADO_TOPE ? (() => {
                      const currentDebt = Math.max(
                        Number(crmMatch?.totalOwed || 0),
                        Number(u.fiadoCurrentDebt || 0)
                      );
                      const fiadoEval = evaluateFiadoTopePricing(plan, 20000, {
                        currentDebt,
                        orders30d: Number(u.fiadoOrdersLast30d || 0),
                        hasOverdue: Boolean(u.fiadoHasOverdue)
                      });
                      const billing = getNextBillingDueDate(plan);
                      const limit = Math.max(1, fiadoEval.fiadoLimit || 1);
                      const pctUsed = fiadoEval.fiadoLimit > 0
                        ? Math.min(100, Math.round((currentDebt / limit) * 100))
                        : 0;
                      return (
                        <div className={`lg:col-span-4 rounded-xl px-3.5 py-2.5 border space-y-1.5 ${
                          fiadoEval.hasOverdue || pctUsed >= 100
                            ? 'bg-rose-50/70 border-rose-200'
                            : 'bg-amber-50/50 border-amber-200/80'
                        }`}>
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="font-bold text-amber-900">Cupo Fiado</span>
                            <span className="font-black text-stone-900 tabular-nums">
                              {formatCOP(currentDebt)}{' '}
                              <span className="font-medium text-stone-400 text-[10px]">
                                / {fiadoEval.fiadoLimit > 0 ? formatCOP(fiadoEval.fiadoLimit) : 'Sin tope'}
                              </span>
                            </span>
                          </div>
                          {fiadoEval.fiadoLimit > 0 && (
                            <div className="w-full h-1.5 rounded-full bg-amber-200/70 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  pctUsed >= 100 ? 'bg-rose-600' : pctUsed >= 75 ? 'bg-amber-500' : 'bg-emerald-600'
                                }`}
                                style={{ width: `${pctUsed}%` }}
                              />
                            </div>
                          )}
                          <div className="flex items-center justify-between text-[10px] font-bold">
                            <span className={fiadoEval.tierStatus === 'overdue' ? 'text-rose-700' : fiadoEval.effectiveRatePct <= 0 ? 'text-emerald-700' : 'text-amber-800'}>
                              {fiadoEval.tierLabel}
                            </span>
                            <span className="text-stone-500">📅 Corte: {billing.formattedDate}</span>
                          </div>
                        </div>
                      );
                    })() : planMode === PLAN_MODES.PREPAID_WALLET ? (() => {
                      const totalLoaded = Math.max(1, Number(u.walletTotalLoaded) || Number(plan.wallet_initial_balance) || 1);
                      const remainingBal = Math.max(0, Number(u.walletRemaining ?? totalLoaded));
                      const pctBal = Math.min(100, Math.max(0, Math.round((remainingBal / totalLoaded) * 100)));
                      return (
                        <div className="lg:col-span-4 flex items-center gap-3 bg-violet-50/60 rounded-xl px-3.5 py-2.5 border border-violet-200/80">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline justify-between text-xs">
                              <span className="font-bold text-violet-700">Saldo Prepago</span>
                              <span className="font-black text-stone-900 tabular-nums">
                                {formatCOP(remainingBal)} <span className="font-medium text-stone-400 text-[10px]">/ {formatCOP(totalLoaded)}</span>
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-violet-200/80 mt-1.5 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-violet-600 transition-all duration-300"
                                style={{ width: `${pctBal}%` }}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleTopupWallet(plan)}
                            title="Sumar nueva recarga de saldo"
                            className="px-2.5 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-[11px] font-black shrink-0 cursor-pointer transition-colors"
                          >
                            + Recargar
                          </button>
                        </div>
                      );
                    })() : (
                      <div className="lg:col-span-4 flex items-center gap-3 bg-stone-50 rounded-xl px-3.5 py-2.5 border border-stone-200/70">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="font-bold text-stone-500">Créditos</span>
                            <span className="font-black text-stone-900 tabular-nums">
                              {u.remainingCredits} <span className="font-medium text-stone-400">/ {u.totalCredits}</span>
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-stone-200 mt-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                pctRemaining > 30 ? 'bg-emerald-600' : pctRemaining > 0 ? 'bg-amber-500' : 'bg-rose-500'
                              }`}
                              style={{ width: `${pctRemaining}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 pl-2 border-l border-stone-200 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAdjustUsedCredit(plan, 1)}
                            title="Descontar 1 crédito"
                            className="p-1.5 rounded-lg hover:bg-stone-200/70 text-stone-500 hover:text-stone-900 transition-colors cursor-pointer"
                          >
                            <MinusCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdjustUsedCredit(plan, -1)}
                            title="Sumar 1 crédito"
                            className="p-1.5 rounded-lg hover:bg-emerald-100 text-emerald-700 transition-colors cursor-pointer"
                          >
                            <PlusCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRenewPlan(plan)}
                            title="Renovar ciclo"
                            className="p-1.5 rounded-lg hover:bg-stone-200/70 text-stone-500 hover:text-stone-900 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* ZONA 3 (3 cols): Acciones limpias */}
                    <div className="lg:col-span-3 flex items-center justify-end gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setStatementPlan(plan)}
                        title="Ver Estado de Cuenta, Rentabilidad Real y Registrar Abonos"
                        className="px-2.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Cuenta</span>
                      </button>

                      <a
                        href={`https://wa.me/${waPhone}?text=${encodeURIComponent(waMessage)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1 transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Link</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => handleCopyVipLink(plan)}
                        className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 transition-colors cursor-pointer"
                        title="Copiar Link VIP"
                      >
                        {copiedCode === plan.code ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>

                      {hasGpsPin && (
                        <a
                          href={`https://www.google.com/maps?q=${plan.default_coords.lat},${plan.default_coords.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 transition-colors"
                          title="Ver ubicación en Google Maps"
                        >
                          <Navigation className="w-4 h-4" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleTogglePausePlan(plan)}
                        className={`px-2.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          isPaused
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                            : 'bg-stone-100 hover:bg-stone-200 text-stone-600'
                        }`}
                        title={isPaused ? 'Reactivar plan pausado' : 'Pausar plan temporalmente (conserva créditos)'}
                      >
                        {isPaused ? '▶' : '⏸'}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(plan)}
                        className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 transition-colors cursor-pointer"
                        title="Editar plan y logística"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeletePlan(plan)}
                        className="p-2 rounded-xl hover:bg-rose-50 text-stone-400 hover:text-rose-600 transition-colors cursor-pointer"
                        title="Eliminar plan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* PESTAÑA 2: CONFIGURADOR MULTI-NEGOCIO DEL ADD-ON Y CRUD DE PLANES/PRECIOS */
        <div className="p-5 sm:p-6 space-y-6 bg-stone-50/50">
          {/* Bloque 1: SOLO Identidad Pública del Club (sin precios ni reglas que contradigan los planes) */}
          <form onSubmit={handleSaveProgramSettings} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4 shadow-2xs max-w-5xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-stone-900 flex items-center gap-2">
                  <Settings className="w-4 h-4 text-emerald-600" />
                  1. Identidad Pública del Club
                </h3>
                <p className="text-xs text-stone-500">
                  Solo el nombre y texto de presentación en tu menú. Las reglas de precio, categorías, envío y DIY se definen dentro de cada plan abajo.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar Nombre'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                  Nombre del Club / Programa
                </label>
                <input
                  type="text"
                  value={programConfig.program_title || ''}
                  onChange={e => setProgramConfig(prev => ({ ...prev, program_title: e.target.value }))}
                  placeholder="Ej: Club BOKU · Planes de Almuerzo"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                  Sufijo de Códigos VIP
                </label>
                <input
                  type="text"
                  value={programConfig.code_suffix || ''}
                  onChange={e => setProgramConfig(prev => ({ ...prev, code_suffix: e.target.value.toUpperCase() }))}
                  placeholder="Ej: BOKU"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono font-bold uppercase"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                  Descripción en el Menú Público
                </label>
                <input
                  type="text"
                  value={programConfig.program_subtitle || ''}
                  onChange={e => setProgramConfig(prev => ({ ...prev, program_subtitle: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>
          </form>

          {/* Bloque 2: CRUD de Planes / Paquetes del Negocio */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-stone-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-600" />
                  2. Catálogo de Planes y Precios de tu Negocio ({activeTiers.length})
                </h3>
                <p className="text-xs text-stone-500">
                  Crea, edita o elimina los paquetes (Semanal, Quincenal, Mensual) que tu restaurante ofrece a sus clientes.
                </p>
              </div>

              <button
                type="button"
                onClick={openCreateTierModal}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>+ Crear Nuevo Paquete / Plan</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {activeTiers.map(tier => (
                <div
                  key={tier.id}
                  className="rounded-2xl border border-stone-200 p-4 flex flex-col justify-between gap-3 hover:border-emerald-400 transition-all bg-stone-50/40"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          tier.includes_delivery
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {tier.includes_delivery ? '🛵 Todo Incluido' : '🥗 Solo Platos'}
                      </span>
                      <span className="text-xs font-bold text-stone-500">
                        {tier.total_credits} créditos
                      </span>
                    </div>

                    <h4 className="text-sm font-black text-stone-900 leading-snug">
                      {tier.label}
                    </h4>
                    <p className="text-lg font-black text-emerald-700">
                      {formatCOP(tier.plan_price)}
                      <span className="text-[11px] font-semibold text-stone-400 ml-1">
                        ({formatCOP(Math.round(tier.plan_price / Math.max(1, tier.total_credits)))}/día)
                      </span>
                    </p>
                    <p className="text-[11px] text-stone-500 line-clamp-2">
                      {tier.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200/70">
                    <button
                      type="button"
                      onClick={() => openEditTierModal(tier)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Editar Precio / Plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTier(tier.id)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                      title="Eliminar paquete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL CREAR / EDITAR SUSCRIPTOR (CON MAPA INTERACTIVO Y PIN EXACTO) */}
      {showModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-emerald-600" />
                  {editingPlanId ? 'Editar Miembro VIP' : 'Nuevo Miembro VIP'}
                </h3>
                <p className="text-xs text-stone-500">
                  Asigna un paquete del catálogo a este cliente. Las reglas de créditos, tope y envío se heredan del paquete.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-500 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-4">
              {/* Datos del Suscriptor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Nombre del Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.customer_name}
                    onChange={e => setForm(prev => ({ ...prev, customer_name: e.target.value }))}
                    placeholder="Ej: Erika"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    WhatsApp / Celular *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.customer_phone}
                    onChange={e => setForm(prev => ({ ...prev, customer_phone: e.target.value }))}
                    placeholder="Ej: 3125535583"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Código VIP
                  </label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={e => setForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    placeholder="Ej: ERIKA-BOKU"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Correo Google (Opcional)
                  </label>
                  <input
                    type="email"
                    value={form.customer_email}
                    onChange={e => setForm(prev => ({ ...prev, customer_email: e.target.value }))}
                    placeholder="cliente@gmail.com"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              {/* Selector de Modalidad del Miembro: Tiquetera vs Recarga Prepaga VIP */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-3">
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-600 mb-1.5">
                    Modalidad del Plan *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, plan_mode: PLAN_MODES.CREDITS }))}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        (form.plan_mode || PLAN_MODES.CREDITS) === PLAN_MODES.CREDITS
                          ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <span className="text-xs font-black block">🎟️ Tiquetera</span>
                      <span className={`text-[10px] block mt-0.5 ${(form.plan_mode || PLAN_MODES.CREDITS) === PLAN_MODES.CREDITS ? 'text-white/70' : 'text-stone-400'}`}>
                        5, 10, 20 o 30 comidas
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, plan_mode: PLAN_MODES.PREPAID_WALLET }))}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        form.plan_mode === PLAN_MODES.PREPAID_WALLET
                          ? 'bg-violet-700 text-white border-violet-700 shadow-xs'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <span className="text-xs font-black block">💳 Recarga VIP</span>
                      <span className={`text-[10px] block mt-0.5 ${form.plan_mode === PLAN_MODES.PREPAID_WALLET ? 'text-violet-100' : 'text-stone-400'}`}>
                        Saldo + % OFF en carta
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, plan_mode: PLAN_MODES.FIADO_TOPE }))}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        form.plan_mode === PLAN_MODES.FIADO_TOPE
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <span className="text-xs font-black block">🤝 Fiado con Tope</span>
                      <span className={`text-[10px] block mt-0.5 ${form.plan_mode === PLAN_MODES.FIADO_TOPE ? 'text-amber-100' : 'text-stone-400'}`}>
                        Cupo + recargo / fidelidad
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, plan_mode: PLAN_MODES.FIADO_MARGIN_FLOOR }))}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        form.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <span className="text-xs font-black block">💚 Fiado VIP Margen</span>
                      <span className={`text-[10px] block mt-0.5 ${form.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR ? 'text-emerald-100' : 'text-stone-400'}`}>
                        Tarifa protegida sobre costo
                      </span>
                    </button>
                  </div>
                </div>

                {form.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR ? (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Regla de Precio para esta Persona
                        </label>
                        <select
                          value={form.pricing_strategy || 'cost_plus_fixed'}
                          onChange={e => setForm(prev => ({ ...prev, pricing_strategy: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                        >
                          <option value="cost_plus_fixed">Costo Receta + Ganancia Fija ($)</option>
                          <option value="discount_with_floor">Descuento % con Piso de Ganancia ($)</option>
                          <option value="cost_plus_margin_pct">Margen Mínimo Garantizado (%)</option>
                        </select>
                      </div>

                      {form.pricing_strategy === 'cost_plus_margin_pct' ? (
                        <div>
                          <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                            Margen Mínimo (%)
                          </label>
                          <input
                            type="number"
                            min="5"
                            max="80"
                            value={form.min_margin_pct === 0 ? '' : form.min_margin_pct}
                            onChange={e => setForm(prev => ({ ...prev, min_margin_pct: Number(e.target.value) || 0 }))}
                            placeholder="35"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-emerald-700"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                            Ganancia Mínima por Plato ($)
                          </label>
                          <input
                            type="number"
                            step="500"
                            min="0"
                            value={form.min_profit_cop === 0 ? '' : form.min_profit_cop}
                            onChange={e => setForm(prev => ({ ...prev, min_profit_cop: Number(e.target.value) || 0 }))}
                            placeholder="Ej: 4000, 5000 u 8000"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-emerald-700"
                          />
                        </div>
                      )}
                    </div>

                    {/* Helper claro de la regla de precio seleccionada */}
                    <div className="rounded-xl bg-white border border-stone-200 px-3 py-2 text-[11px] text-stone-600 leading-relaxed">
                      {form.pricing_strategy === 'discount_with_floor' ? (
                        <>
                          <strong className="text-stone-900">💡 Cómo funciona:</strong> Aplica un{' '}
                          <strong>{Number(form.vip_discount_pct) || 30}% OFF</strong> sobre el precio normal de carta,
                          pero Aluna <strong>nunca deja que ganes menos de {formatCOP(form.min_profit_cop || 0)}</strong> por plato. Si el descuento baja tu ganancia por debajo de ese piso, el precio sube automáticamente para protegerte.
                        </>
                      ) : form.pricing_strategy === 'cost_plus_margin_pct' ? (
                        <>
                          <strong className="text-stone-900">💡 Cómo funciona:</strong> Calcula el precio VIP a partir del costo de receta garantizando que siempre te quede al menos un{' '}
                          <strong>{Number(form.min_margin_pct) || 35}% de margen libre</strong> sobre el precio final (ej: si cuesta $6.500 y pides 35% de margen, se cobra $10.000).
                        </>
                      ) : (
                        <>
                          <strong className="text-stone-900">💡 Cómo funciona:</strong> Cobras exactamente el{' '}
                          <strong>costo de receta + {formatCOP(form.min_profit_cop || 0)}</strong> de ganancia fija por plato (redondeado a $500). Ideal para familia, amigos cercanos o clientes diarios. Si algún plato queda muy barato, puedes ajustarlo manualmente abajo.
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {form.pricing_strategy === 'discount_with_floor' && (
                        <div>
                          <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                            Descuento Objetivo (%)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="75"
                            value={form.vip_discount_pct === 0 ? '' : form.vip_discount_pct}
                            onChange={e => setForm(prev => ({ ...prev, vip_discount_pct: Number(e.target.value) || 0 }))}
                            placeholder="30"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-bold"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Tope Deuda Opcional ($)
                        </label>
                        <input
                          type="number"
                          step="10000"
                          min="0"
                          value={form.fiado_limit === 0 ? '' : form.fiado_limit}
                          onChange={e => setForm(prev => ({ ...prev, fiado_limit: Number(e.target.value) || 0 }))}
                          placeholder="0 = sin tope"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Periodicidad de Pago
                        </label>
                        <select
                          value={form.billing_cycle || 'quincenal'}
                          onChange={e => setForm(prev => ({ ...prev, billing_cycle: e.target.value }))}
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                        >
                          {BILLING_CYCLES.map(bc => (
                            <option key={bc.id} value={bc.id}>{bc.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Domicilio
                        </label>
                        <select
                          value={form.includes_delivery ? 'yes' : 'no'}
                          onChange={e => setForm(prev => ({ ...prev, includes_delivery: e.target.value === 'yes' }))}
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                        >
                          <option value="yes">Gratis ($0)</option>
                          <option value="no">Aparte</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                        Estado del Pago de la Recarga
                      </label>
                      <select
                        value={form.payment_status}
                        onChange={e => setForm(prev => ({ ...prev, payment_status: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                      >
                        <option value="paid">✅ Pagado Completo</option>
                        <option value="pending">⏳ Pendiente / Abono 50%</option>
                      </select>
                    </div>

                    {/* Simulador en vivo con tus platos reales (Solo Admin — del más caro al más barato o por categoría) */}
                    {(() => {
                      const validDishes = (allProducts || [])
                        .filter(p => p && !p.is_addon && p.is_active !== false && Number(p.cost || 0) > 0 && Number(p.price || 0) > 0);
                      if (validDishes.length === 0) return null;

                      const filtered = simCategoryFilter === 'top_expensive'
                        ? [...validDishes].sort((a, b) => Number(b.price) - Number(a.price)).slice(0, 6)
                        : validDishes
                            .filter(p => (p.category_id || p.categoryId) === simCategoryFilter)
                            .sort((a, b) => Number(b.price) - Number(a.price))
                            .slice(0, 6);

                      return (
                        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase text-emerald-900">
                              🛡️ Simulador real (El cliente NUNCA ve costos ni ganancias)
                            </span>
                            <select
                              value={simCategoryFilter}
                              onChange={e => setSimCategoryFilter(e.target.value)}
                              className="px-2 py-1 rounded-lg border border-emerald-300 bg-white text-[10px] font-bold text-stone-700 cursor-pointer"
                            >
                              <option value="top_expensive">Top 6 (Más caro → Más barato)</option>
                              {(categories || [])
                                .filter(c => c && c.id && c.id !== 'especiales-del-dia')
                                .map(c => (
                                  <option key={c.id} value={c.id}>
                                    Categoría: {c.name}
                                  </option>
                                ))}
                            </select>
                          </div>

                          <div className="divide-y divide-emerald-100 bg-white rounded-lg border border-emerald-100 text-[11px]">
                            {filtered.length === 0 ? (
                              <div className="px-3 py-2 text-stone-400 text-center">
                                Sin platos con costo registrado en esta categoría.
                              </div>
                            ) : (
                              filtered.map(d => {
                                const calc = computeVipMarginFloorItemPrice(d, form);
                                const hasOverride = Boolean(form.custom_price_overrides?.[d.id]);
                                return (
                                  <div key={d.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                                    <span className="font-bold text-stone-800 truncate">{d.name}</span>
                                    <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                                      <span className="text-[10px] text-stone-400 hidden sm:inline">Costo {formatCOP(calc.cost)}</span>
                                      <span className="text-stone-400 line-through text-[10px]">{formatCOP(calc.regularPrice)}</span>
                                      <div className="inline-flex items-center gap-1">
                                        <input
                                          type="number"
                                          step="500"
                                          min="0"
                                          value={hasOverride ? form.custom_price_overrides[d.id] : calc.vipPrice}
                                          onChange={e => {
                                            const val = Number(e.target.value) || 0;
                                            setForm(prev => ({
                                              ...prev,
                                              custom_price_overrides: {
                                                ...(prev.custom_price_overrides || {}),
                                                [d.id]: val
                                              }
                                            }));
                                          }}
                                          title="Puedes fijar un precio VIP manual exacto para este plato"
                                          className={`w-20 px-1.5 py-0.5 rounded-md border text-right font-black text-[11px] ${
                                            hasOverride
                                              ? 'border-amber-400 bg-amber-50 text-amber-950'
                                              : 'border-stone-200 bg-stone-50 text-stone-900 hover:border-stone-400'
                                          }`}
                                        />
                                        {hasOverride && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setForm(prev => {
                                                const next = { ...(prev.custom_price_overrides || {}) };
                                                delete next[d.id];
                                                return { ...prev, custom_price_overrides: next };
                                              });
                                            }}
                                            title="Volver al precio calculado automáticamente"
                                            className="text-[10px] font-black text-amber-700 hover:text-stone-900 cursor-pointer"
                                          >
                                            ↺
                                          </button>
                                        )}
                                      </div>
                                      <span className={`px-1.5 py-0.5 rounded font-black text-[10px] ${
                                        calc.netProfit <= 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-800'
                                      }`}>
                                        {calc.netProfit >= 0 ? '+' : ''}{formatCOP(calc.netProfit)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : form.plan_mode === PLAN_MODES.FIADO_TOPE ? (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Tope Máximo Deuda ($)
                        </label>
                        <input
                          type="number"
                          step="10000"
                          min="0"
                          value={form.fiado_limit === 0 ? '' : form.fiado_limit}
                          onChange={e => setForm(prev => ({ ...prev, fiado_limit: Number(e.target.value) || 0 }))}
                          placeholder="150000"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-amber-800"
                        />
                        <span className="text-[10px] text-stone-400 block mt-0.5">0 = sin tope.</span>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Recargo Base Fiado (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="30"
                          step="0.5"
                          value={form.base_surcharge_pct === 0 ? '' : form.base_surcharge_pct}
                          onChange={e => setForm(prev => ({ ...prev, base_surcharge_pct: Number(e.target.value) || 0 }))}
                          placeholder="3"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-stone-900"
                        />
                        <span className="text-[10px] text-stone-400 block mt-0.5">Ej: 3% por fiar.</span>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Plazo Pago (Días)
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="60"
                          value={form.payment_due_days === 0 ? '' : form.payment_due_days}
                          onChange={e => setForm(prev => ({ ...prev, payment_due_days: Number(e.target.value) || 15 }))}
                          placeholder="15"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-bold"
                        />
                        <span className="text-[10px] text-stone-400 block mt-0.5">Marca mora tras plazo.</span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                        Periodicidad de Pago / Fecha de Corte
                      </label>
                      <select
                        value={form.billing_cycle || 'quincenal'}
                        onChange={e => setForm(prev => ({ ...prev, billing_cycle: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                      >
                        {BILLING_CYCLES.map(bc => (
                          <option key={bc.id} value={bc.id}>{bc.label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-black text-amber-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(form.loyalty_enabled)}
                          onChange={e => setForm(prev => ({ ...prev, loyalty_enabled: e.target.checked }))}
                          className="w-4 h-4 accent-amber-600 cursor-pointer"
                        />
                        <span>🏆 Premiar frecuencia y pago puntual (bajar recargo automáticamente)</span>
                      </label>

                      {form.loyalty_enabled && (
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div>
                            <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                              Pedidos/30d → 0%
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={form.loyalty_tier1_orders}
                              onChange={e => setForm(prev => ({ ...prev, loyalty_tier1_orders: Number(e.target.value) || 8 }))}
                              className="w-full px-2 py-1.5 rounded-lg border border-amber-300 bg-white font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                              Pedidos/30d → OFF
                            </label>
                            <input
                              type="number"
                              min="2"
                              value={form.loyalty_tier2_orders}
                              onChange={e => setForm(prev => ({ ...prev, loyalty_tier2_orders: Number(e.target.value) || 15 }))}
                              className="w-full px-2 py-1.5 rounded-lg border border-amber-300 bg-white font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                              Descuento Nivel 2 (%)
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="30"
                              value={form.loyalty_tier2_discount_pct}
                              onChange={e => setForm(prev => ({ ...prev, loyalty_tier2_discount_pct: Number(e.target.value) || 5 }))}
                              className="w-full px-2 py-1.5 rounded-lg border border-amber-300 bg-white font-bold"
                            />
                          </div>
                        </div>
                      )}
                      <p className="text-[10px] text-amber-900/80 leading-snug">
                        Solo aplica con sesión iniciada en Google. Si el cliente tiene saldo vencido (&gt;{form.payment_due_days || 15}d), vuelve a tarifa base (+{form.base_surcharge_pct || 0}%).
                      </p>
                    </div>
                  </div>
                ) : form.plan_mode === PLAN_MODES.PREPAID_WALLET ? (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Saldo Recargado ($)
                        </label>
                        <input
                          type="number"
                          step="10000"
                          min="10000"
                          value={form.wallet_initial_balance === 0 ? '' : form.wallet_initial_balance}
                          onChange={e => setForm(prev => ({ ...prev, wallet_initial_balance: Number(e.target.value) || 0 }))}
                          placeholder="150000"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-violet-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Descuento en Carta (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="60"
                          value={form.wallet_discount_pct === 0 ? '' : form.wallet_discount_pct}
                          onChange={e => setForm(prev => ({ ...prev, wallet_discount_pct: Number(e.target.value) || 0 }))}
                          placeholder="10"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm font-black text-emerald-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                          Domicilio
                        </label>
                        <select
                          value={form.includes_delivery ? 'yes' : 'no'}
                          onChange={e => setForm(prev => ({ ...prev, includes_delivery: e.target.value === 'yes' }))}
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                        >
                          <option value="yes">Gratis ($0)</option>
                          <option value="no">Aparte</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                        Estado del Pago de la Recarga
                      </label>
                      <select
                        value={form.payment_status}
                        onChange={e => setForm(prev => ({ ...prev, payment_status: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                      >
                        <option value="paid">✅ Pagado Completo</option>
                        <option value="pending">⏳ Pendiente / Abono 50%</option>
                      </select>
                    </div>

                    <div className="rounded-xl bg-violet-50 border border-violet-200 p-3 text-[11px] text-violet-950 space-y-1">
                      <p className="font-bold">
                        💵 Recibes <strong>{formatCOP(form.wallet_initial_balance || 0)}</strong> de golpe hoy.
                      </p>
                      <p className="text-violet-800">
                        El cliente pide <strong>cualquier producto de tu carta</strong> con{' '}
                        <strong>{Number(form.wallet_discount_pct) || 0}% OFF</strong>
                        {form.includes_delivery ? ' + envíos gratis' : ''} (su saldo rinde como{' '}
                        <strong>
                          {formatCOP(
                            Math.round(
                              (Number(form.wallet_initial_balance) || 0) /
                                Math.max(0.2, 1 - (Number(form.wallet_discount_pct) || 0) / 100)
                            )
                          )}
                        </strong>{' '}
                        en comida) y solo puede usarlo iniciando sesión con Google.
                      </p>
                    </div>
                  </div>
                ) : (() => {
                  const selectedTier = activeTiers.find(t => t.id === form.template_id) || activeTiers[0] || null;
                  const eligibleCatNames = (categories || [])
                    .filter(c => (selectedTier?.eligible_category_ids || programConfig?.eligible_category_ids || []).includes(c.id))
                    .map(c => c.name);
                  const coveredVal = Number(selectedTier?.bowl_value ?? form.bowl_value ?? programConfig?.default_unit_value ?? 0);
                  const creditsVal = Number(selectedTier?.total_credits ?? form.total_credits ?? 5);
                  const deliveryIncluded = selectedTier ? Boolean(selectedTier.includes_delivery) : Boolean(form.includes_delivery);
                  const deliveryFeeVal = deliveryIncluded ? 0 : Number(selectedTier?.delivery_fee ?? form.delivery_fee ?? 0);

                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-black uppercase text-stone-600 mb-1">
                            Paquete del Catálogo *
                          </label>
                          <select
                            value={form.template_id}
                            onChange={e => handleFormTemplateSelect(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-black bg-white text-stone-900"
                          >
                            {activeTiers.map(tpl => (
                              <option key={tpl.id} value={tpl.id}>
                                {tpl.label} — {formatCOP(tpl.plan_price)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-black uppercase text-stone-600 mb-1">
                            Estado del Pago del Paquete
                          </label>
                          <select
                            value={form.payment_status}
                            onChange={e => setForm(prev => ({ ...prev, payment_status: e.target.value }))}
                            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-bold bg-white text-stone-900"
                          >
                            <option value="paid">✅ Pagado Completo</option>
                            <option value="pending">⏳ Pendiente / Abono 50%</option>
                          </select>
                        </div>
                      </div>

                      <div className="rounded-xl bg-white border border-stone-200/90 p-3 space-y-2 text-xs">
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-lg bg-stone-50 p-2">
                            <span className="text-[10px] font-bold uppercase text-stone-400 block">Créditos</span>
                            <span className="text-sm font-black text-stone-900">{creditsVal}</span>
                          </div>
                          <div className="rounded-lg bg-stone-50 p-2">
                            <span className="text-[10px] font-bold uppercase text-stone-400 block">Cubre hasta</span>
                            <span className="text-sm font-black text-emerald-700">{formatCOP(coveredVal)}</span>
                          </div>
                          <div className="rounded-lg bg-stone-50 p-2">
                            <span className="text-[10px] font-bold uppercase text-stone-400 block">Domicilio</span>
                            <span className="text-sm font-black text-stone-900">
                              {deliveryIncluded ? 'Incluido ($0)' : formatCOP(deliveryFeeVal)}
                            </span>
                          </div>
                        </div>

                        <p className="text-[11px] text-stone-600 leading-relaxed">
                          Cada crédito descuenta hasta <strong>{formatCOP(coveredVal)}</strong> en 1 plato de:{' '}
                          <strong>
                            {eligibleCatNames.length > 0
                              ? eligibleCatNames.join(', ')
                              : 'Platos principales de la carta'}
                          </strong>
                          . Si el cliente elige un plato más caro o extras, paga solo la diferencia.
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Entrega habitual (Opcional — SIN GPS obligatorio del admin) */}
              <div className="p-4 rounded-2xl bg-stone-50/70 border border-stone-200/80 space-y-3">
                <div>
                  <label className="text-[11px] font-black uppercase text-stone-700 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                    Datos de Entrega Habitual (Opcional)
                  </label>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Solo de referencia. Cuando el cliente pida desde su celular con su Link VIP, él mismo confirmará su ubicación exacta.
                  </p>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                    Dirección o Barrio Habitual
                  </label>
                  <input
                    type="text"
                    value={form.default_address}
                    onChange={e => setForm(prev => ({ ...prev, default_address: e.target.value }))}
                    placeholder="Ej: Cra 10 # 5-20, Barrio San Pablo"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Referencia (Apto / Portón)
                    </label>
                    <input
                      type="text"
                      value={form.default_delivery_notes}
                      onChange={e => setForm(prev => ({ ...prev, default_delivery_notes: e.target.value }))}
                      placeholder="Ej: Casa portón blanco, timbre 2"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Hora Habitual (Opcional)
                    </label>
                    <input
                      type="text"
                      value={form.default_time}
                      onChange={e => setForm(prev => ({ ...prev, default_time: e.target.value }))}
                      placeholder="Ej: 12:30 PM"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs shadow-sm cursor-pointer transition-colors"
                >
                  {saving ? 'Guardando...' : editingPlanId ? 'Guardar Cambios' : 'Crear Miembro VIP'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DISEÑADOR FINANCIERO DE PAQUETES (2 COLUMNAS + COSTOS REALES DE RECETA) */}
      <PlanTierDesignerModal
        isOpen={showTierModal}
        onClose={() => setShowTierModal(false)}
        editingTierId={editingTierId}
        initialTier={tierForm}
        allProducts={allProducts}
        categories={categories}
        saving={saving}
        onSave={handleSaveDesignerTier}
      />

      {false && showTierModal && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-base font-black text-stone-900">
                {editingTierId ? 'Editar Paquete / Plan' : 'Nuevo Paquete / Plan'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTierModal(false)}
                className="text-stone-400 hover:text-stone-700 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTier} className="space-y-3">
              <div>
                <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                  Nombre Completo del Plan *
                </label>
                <input
                  type="text"
                  required
                  value={tierForm.label}
                  onChange={e => setTierForm(prev => ({ ...prev, label: e.target.value }))}
                  placeholder="Ej: Plan Semanal Todo Incluido (5 Bowls + Domicilio)"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Nombre Corto
                  </label>
                  <input
                    type="text"
                    value={tierForm.short_label}
                    onChange={e => setTierForm(prev => ({ ...prev, short_label: e.target.value }))}
                    placeholder="Ej: Semanal Todo Incluido (5)"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Cantidad de Créditos (Días)
                  </label>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    {[5, 10, 20, 30].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTierForm(prev => ({
                          ...prev,
                          total_credits: preset,
                          validity_days: preset === 5 ? 10 : preset === 10 ? 20 : preset === 20 ? 35 : 45
                        }))}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black border cursor-pointer transition-colors ${
                          Number(tierForm.total_credits) === preset
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                        }`}
                      >
                        {preset}d
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min="1"
                    value={tierForm.total_credits}
                    onChange={e => setTierForm(prev => ({ ...prev, total_credits: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Precio Total del Plan ($)
                  </label>
                  <input
                    type="number"
                    value={tierForm.plan_price}
                    onChange={e => setTierForm(prev => ({ ...prev, plan_price: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    Valor Cubierto/Plato ($)
                  </label>
                  <input
                    type="number"
                    value={tierForm.bowl_value}
                    onChange={e => setTierForm(prev => ({ ...prev, bowl_value: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                  />
                </div>
              </div>

              {/* Regla de Cobertura PROPIA de este Plan (Categorías o Armador DIY) */}
              <div className="p-3 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
                <label className="block text-[11px] font-black uppercase text-stone-600">
                  ¿Qué cubre cada crédito de ESTE plan?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTierForm(prev => ({ ...prev, coverage_type: 'categories' }))}
                    className={`px-3 py-2 rounded-xl text-xs font-black border text-left cursor-pointer transition-colors ${
                      (tierForm.coverage_type || 'categories') === 'categories'
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    🍽️ Categorías de la Carta
                  </button>
                  <button
                    type="button"
                    onClick={() => setTierForm(prev => ({ ...prev, coverage_type: 'diy' }))}
                    className={`px-3 py-2 rounded-xl text-xs font-black border text-left cursor-pointer transition-colors ${
                      tierForm.coverage_type === 'diy'
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    ✨ Arma tu Plato (DIY Libre)
                  </button>
                </div>

                {tierForm.coverage_type === 'diy' ? (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">
                        Plato DIY Vinculado
                      </label>
                      <select
                        value={tierForm.linked_product_id || ''}
                        onChange={e => setTierForm(prev => ({ ...prev, linked_product_id: e.target.value }))}
                        className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                      >
                        {(allProducts || []).map(prod => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} ({formatCOP(prod.price)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">
                        Toppings Gratis
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="12"
                        value={tierForm.included_toppings_count ?? 5}
                        onChange={e => setTierForm(prev => ({ ...prev, included_toppings_count: Number(e.target.value) }))}
                        className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(categories || [])
                      .filter(c => c && c.id && c.id !== 'especiales-del-dia')
                      .map(cat => {
                        const selectedIds = Array.isArray(tierForm.eligible_category_ids)
                          ? tierForm.eligible_category_ids
                          : [];
                        const isSelected = selectedIds.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              const next = isSelected
                                ? selectedIds.filter(id => id !== cat.id)
                                : [...selectedIds, cat.id];
                              setTierForm(prev => ({ ...prev, eligible_category_ids: next }));
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
                            }`}
                          >
                            {isSelected ? '✓ ' : ''}{cat.name}
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Simulador y Validación Matemática en Vivo */}
              {(() => {
                const creds = Math.max(1, Number(tierForm.total_credits) || 1);
                const price = Number(tierForm.plan_price) || 0;
                const covered = Number(tierForm.bowl_value) || 0;
                const unitCost = Math.round(price / creds);
                const deliveryValue = tierForm.includes_delivery ? 5000 : 0;
                const regularPerCredit = covered + deliveryValue;
                const regularTotal = creds * regularPerCredit;
                const clientSavings = regularTotal - price;
                const isBadMath = price > regularTotal && price > 0;

                return (
                  <div
                    className={`rounded-xl border px-3 py-2.5 text-[11px] space-y-1 ${
                      isBadMath
                        ? 'bg-rose-50 border-rose-300 text-rose-900'
                        : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        Cliente paga: <strong>{formatCOP(unitCost)}/crédito</strong>
                      </span>
                      <span className="font-semibold">
                        Valor real: <strong>{formatCOP(regularPerCredit)}/crédito</strong>
                      </span>
                    </div>
                    {isBadMath ? (
                      <p className="font-black text-rose-700">
                        ⚠️ Las cuentas no dan: estás cobrando {formatCOP(price - regularTotal)} MÁS caro que pedir suelto. Baja el precio del plan, sube el valor cubierto o incluye domicilio.
                      </p>
                    ) : clientSavings > 0 ? (
                      <p className="font-black text-emerald-700">
                        💚 Cuadra perfecto: el cliente ahorra {formatCOP(clientSavings)} en total ({formatCOP(regularPerCredit - unitCost)}/día) vs. pedir diario.
                      </p>
                    ) : (
                      <p className="font-semibold text-stone-600">
                        Sin ahorro frente a carta regular (mismo precio que pedir suelto).
                      </p>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                    ¿Incluye Domicilio?
                  </label>
                  <select
                    value={tierForm.includes_delivery ? 'yes' : 'no'}
                    onChange={e =>
                      setTierForm(prev => ({
                        ...prev,
                        includes_delivery: e.target.value === 'yes',
                        delivery_fee: e.target.value === 'yes' ? 0 : 5000
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-bold"
                  >
                    <option value="yes">Sí (Todo Incluido)</option>
                    <option value="no">No (Envío aparte)</option>
                  </select>
                </div>
                {!tierForm.includes_delivery && (
                  <div>
                    <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                      Tarifa Envío por Entrega ($)
                    </label>
                    <input
                      type="number"
                      value={tierForm.delivery_fee}
                      onChange={e => setTierForm(prev => ({ ...prev, delivery_fee: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-bold"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">
                  Descripción Corta
                </label>
                <input
                  type="text"
                  value={tierForm.description}
                  onChange={e => setTierForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Ej: Incluye 5 Bowls armados a tu gusto + 5 domicilios"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowTierModal(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 text-stone-700 font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs cursor-pointer"
                >
                  Guardar Paquete
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL SOLO ADMIN: ESTADO DE CUENTA VIP CON RENTABILIDAD REAL Y ABONOS */}
      <VipAccountStatementModal
        open={Boolean(statementPlan)}
        onClose={() => setStatementPlan(null)}
        plan={statementPlan}
        brandId={brandId}
        allProducts={allProducts}
        onPaymentRecorded={loadPlansAndUsage}
      />
    </div>
  );
}
