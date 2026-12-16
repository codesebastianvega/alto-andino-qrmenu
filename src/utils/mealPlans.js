import { safeStorage as localStorage } from './safeStorage';
import { getDeviceFingerprint } from './couponSecurity';
import { customerOrderBalance } from './customerAccount';
import { getDiscardedOrderIdsSet } from './customerSync';

export const MEAL_PLAN_TEMPLATES = [
  {
    id: 'semanal_bowls',
    plan_type: 'semanal',
    label: 'Plan Semanal Fit (5 Bowls)',
    short_label: 'Semanal (5 Bowls)',
    total_credits: 5,
    plan_price: 80000,
    bowl_value: 17000,
    unit_price_display: 16000,
    validity_days: 10,
    includes_delivery: false,
    delivery_fee: 5000,
    badge: '5 Bowls ($16.000 c/u) + envío aparte',
    description: 'Base + 1 Proteína + 5 Toppings + Semillas + Salsa'
  },
  {
    id: 'semanal_full',
    plan_type: 'semanal_full',
    label: 'Plan Semanal Todo Incluido (5 Bowls + Domicilio)',
    short_label: 'Semanal Todo Incluido (5)',
    total_credits: 5,
    plan_price: 105000,
    bowl_value: 17000,
    unit_price_display: 21000,
    validity_days: 10,
    includes_delivery: true,
    delivery_fee: 0,
    badge: '5 Bowls + Domicilio incluido ($21.000/día)',
    description: 'Incluye los 5 Bowls armados a tu gusto + los 5 domicilios'
  },
  {
    id: 'quincenal_bowls',
    plan_type: 'quincenal',
    label: 'Plan Quincenal Fit (10 Bowls)',
    short_label: 'Quincenal (10 Bowls)',
    total_credits: 10,
    plan_price: 155000,
    bowl_value: 17000,
    unit_price_display: 15500,
    validity_days: 20,
    includes_delivery: false,
    delivery_fee: 5000,
    badge: '10 Bowls ($15.500 c/u) + envío aparte',
    description: 'Base + 1 Proteína + 5 Toppings + Semillas + Salsa'
  },
  {
    id: 'quincenal_full',
    plan_type: 'quincenal_full',
    label: 'Plan Quincenal Todo Incluido (10 Bowls + Domicilio)',
    short_label: 'Quincenal Todo Incluido (10)',
    total_credits: 10,
    plan_price: 205000,
    bowl_value: 17000,
    unit_price_display: 20500,
    validity_days: 20,
    includes_delivery: true,
    delivery_fee: 0,
    badge: '10 Bowls + Domicilio incluido ($20.500/día)',
    description: 'Incluye los 10 Bowls armados a tu gusto + los 10 domicilios'
  },
  {
    id: 'mensual_bowls',
    plan_type: 'mensual',
    label: 'Plan Mensual Fit (20 Bowls)',
    short_label: 'Mensual (20 Bowls)',
    total_credits: 20,
    plan_price: 300000,
    bowl_value: 17000,
    unit_price_display: 15000,
    validity_days: 35,
    includes_delivery: false,
    delivery_fee: 5000,
    badge: '20 Bowls ($15.000 c/u) + envío aparte',
    description: 'Base + 1 Proteína + 5 Toppings + Semillas + Salsa'
  },
  {
    id: 'mensual_full',
    plan_type: 'mensual_full',
    label: 'Plan Mensual Todo Incluido (20 Bowls + Domicilio)',
    short_label: 'Mensual Todo Incluido (20)',
    total_credits: 20,
    plan_price: 395000,
    bowl_value: 17000,
    unit_price_display: 19750,
    validity_days: 35,
    includes_delivery: true,
    delivery_fee: 0,
    badge: '20 Bowls + Domicilio incluido (Ahorras $65.000)',
    description: 'Incluye los 20 Bowls armados a tu gusto + los 20 domicilios'
  },
  {
    id: 'mensual30_bowls',
    plan_type: 'mensual_30',
    label: 'Plan Full Mes (30 Almuerzos)',
    short_label: 'Full Mes (30)',
    total_credits: 30,
    plan_price: 435000,
    bowl_value: 17000,
    unit_price_display: 14500,
    validity_days: 45,
    includes_delivery: false,
    delivery_fee: 5000,
    badge: '30 Almuerzos ($14.500 c/u) + envío aparte',
    description: '30 créditos flexibles válidos por 45 días'
  },
  {
    id: 'mensual30_full',
    plan_type: 'mensual_30_full',
    label: 'Plan Full Mes Todo Incluido (30 + Domicilio)',
    short_label: 'Full Mes Todo Incluido (30)',
    total_credits: 30,
    plan_price: 570000,
    bowl_value: 17000,
    unit_price_display: 19000,
    validity_days: 45,
    includes_delivery: true,
    delivery_fee: 0,
    badge: '30 Almuerzos + Domicilio incluido ($19.000/día)',
    description: 'Incluye 30 almuerzos + 30 domicilios cubiertos'
  }
];

export const DEFAULT_PROGRAM_CONFIG = {
  is_enabled: true,
  program_title: 'Planes & Tiqueteras Digitales',
  program_subtitle: 'Pide tu almuerzo o arma tu Bowl todos los días con tu tiquetera activa.',
  public_badge: 'Tiquetera Digital',
  credit_unit_singular: 'Almuerzo',
  credit_unit_plural: 'Almuerzos',
  code_suffix: 'BOKU',
  linked_product_id: 'b0000d14-0000-4000-a000-000000000000',
  soup_group_id: 'b0000b20-0000-4000-a000-000000000002',
  allow_daily_bento: true,
  default_soup_preference: 'flexible', // 'flexible' | 'con_sopa' | 'sin_sopa'
  custom_product_title: '🥗 Arma tu Bowl de Hoy (Tiquetera)',
  default_unit_value: 17000,
  default_delivery_fee: 5000,
  default_dietary_rules: 'Incluye Base + Proteína + 5 Toppings/Verduras + Semillas + Salsa (Opción Con Sopa o Sin Sopa)',
  included_toppings_count: 5,
  included_crunches_count: 2,
  included_sauces_count: 1,
  eligible_category_ids: [],
  eligible_product_ids: [],
  allow_hybrid_upgrade: true,
  tiers: MEAL_PLAN_TEMPLATES
};

export const DEFAULT_ERIKA_PLAN = {
  id: 'plan-erika-pasoancho',
  code: 'ERIKA-BOKU',
  customer_name: 'Erika',
  customer_phone: '3125535583',
  customer_email: '',
  template_id: 'semanal_full',
  plan_label: 'Plan Semanal Todo Incluido (5 Bowls + Domicilio)',
  total_credits: 5,
  manual_used_adjustment: 0,
  bowl_value: 17000,
  includes_delivery: true,
  delivery_fee: 0,
  soup_preference: 'sin_sopa',
  default_address: 'Paso Ancho, Zipaquirá',
  default_delivery_notes: 'Entrega fija 2:30 PM',
  default_coords: { lat: 5.0189, lng: -73.9942 },
  default_time: '2:30 PM',
  payment_status: 'paid',
  dietary_notes: 'Sin sopa • Proteína + 5 Verduras/Toppings + 1 Base Carbohidrato + Semillas + Salsa',
  status: 'active',
  cycle_start_at: '2026-11-01T00:00:00.000Z',
  created_at: '2026-11-02T20:20:00.000Z'
};

export function normalizePhoneDigits(phone = '') {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

export function getMealPlanProgramConfig(restaurantSettings) {
  const concepts = Array.isArray(restaurantSettings?.brand_concepts)
    ? restaurantSettings.brand_concepts
    : [];
  const configConcept = concepts.find(c => c && c.id === 'meal_plans_config');
  
  // Si la marca NO tiene configurados planes de comida, el programa está deshabilitado
  if (!configConcept) {
    return {
      ...DEFAULT_PROGRAM_CONFIG,
      is_enabled: false
    };
  }

  const savedProgram = configConcept?.program || {};

  return {
    ...DEFAULT_PROGRAM_CONFIG,
    ...savedProgram,
    is_enabled: savedProgram.is_enabled !== false,
    tiers:
      Array.isArray(savedProgram.tiers) && savedProgram.tiers.length > 0
        ? savedProgram.tiers
        : MEAL_PLAN_TEMPLATES
  };
}

export const PLAN_MODES = {
  CREDITS: 'credits',
  PREPAID_WALLET: 'prepaid_wallet',
  FIADO_TOPE: 'fiado_tope',
  FIADO_MARGIN_FLOOR: 'fiado_margin_floor',
};

export const BILLING_CYCLES = [
  { id: 'semanal', label: 'Semanal (Corte Viernes)', shortLabel: 'Semanal' },
  { id: 'quincenal', label: 'Quincenal (15 y 30)', shortLabel: 'Quincenal' },
  { id: 'mensual', label: 'Mensual (Fin de mes)', shortLabel: 'Mensual' },
  { id: 'libre', label: 'Libre (Sin corte fijo)', shortLabel: 'Libre' },
];

export function getNextBillingDueDate(planOrCycle, referenceDate = new Date()) {
  const rawCycle =
    typeof planOrCycle === 'string'
      ? planOrCycle
      : (planOrCycle?.billing_cycle || 'quincenal');
  const cycle = ['semanal', 'quincenal', 'mensual', 'libre'].includes(rawCycle)
    ? rawCycle
    : 'quincenal';

  const meta = BILLING_CYCLES.find(c => c.id === cycle) || BILLING_CYCLES[1];
  if (cycle === 'libre') {
    return {
      cycle,
      cycleLabel: meta.label,
      shortLabel: meta.shortLabel,
      dueDate: null,
      formattedDate: 'Sin corte fijo',
      daysUntilDue: null,
    };
  }

  const now = new Date(referenceDate);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let target = new Date(startOfToday);

  if (cycle === 'semanal') {
    // Próximo viernes (5 = Viernes; si hoy es viernes, 0 días = Hoy)
    const dayOfWeek = startOfToday.getDay();
    const diff = (5 - dayOfWeek + 7) % 7;
    target.setDate(startOfToday.getDate() + diff);
  } else if (cycle === 'quincenal') {
    const dayOfMonth = startOfToday.getDate();
    const lastDay = new Date(startOfToday.getFullYear(), startOfToday.getMonth() + 1, 0).getDate();
    if (dayOfMonth <= 15) {
      target = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 15);
    } else {
      target = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), Math.min(30, lastDay));
    }
  } else if (cycle === 'mensual') {
    target = new Date(startOfToday.getFullYear(), startOfToday.getMonth() + 1, 0);
  }

  const daysUntilDue = Math.max(
    0,
    Math.round((target.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000))
  );

  const dateText = target.toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
  });
  const formattedDate = daysUntilDue === 0 ? `Hoy (${dateText})` : dateText;

  return {
    cycle,
    cycleLabel: meta.label,
    shortLabel: meta.shortLabel,
    dueDate: target,
    formattedDate,
    daysUntilDue,
  };
}

export function getPlanMode(plan = null) {
  const mode = String(plan?.plan_mode || '').trim();
  if (
    mode === PLAN_MODES.PREPAID_WALLET ||
    mode === PLAN_MODES.FIADO_TOPE ||
    mode === PLAN_MODES.FIADO_MARGIN_FLOOR ||
    mode === PLAN_MODES.CREDITS
  ) {
    return mode;
  }
  return PLAN_MODES.CREDITS;
}

export function getConfiguredMealPlans(restaurantSettings) {
  const concepts = Array.isArray(restaurantSettings?.brand_concepts)
    ? restaurantSettings.brand_concepts
    : [];
  const configConcept = concepts.find(c => c && c.id === 'meal_plans_config');
  if (!configConcept) {
    return [];
  }
  return Array.isArray(configConcept?.plans) ? configConcept.plans : [];
}

export function findSubscriberPlan(plans = [], { code = '', phone = '', email = '' } = {}) {
  // Ordenar por fecha de actualización/creación más reciente primero para que un plan nuevo/editado siempre prevalezca sobre uno viejo
  const activePlans = (plans || [])
    .filter(p => p && p.status !== 'paused' && p.status !== 'cancelled')
    .sort((a, b) => {
      const ta = new Date(a.updated_at || a.created_at || 0).getTime();
      const tb = new Date(b.updated_at || b.created_at || 0).getTime();
      return tb - ta;
    });
  const cleanCode = String(code || '').trim().toUpperCase();
  const cleanPhone = normalizePhoneDigits(phone);
  const cleanEmail = String(email || '').trim().toLowerCase();

  return (
    activePlans.find(p => {
      const pCode = String(p.code || '').trim().toUpperCase();
      const pPhone = normalizePhoneDigits(p.customer_phone);
      const pEmail = String(p.customer_email || '').trim().toLowerCase();

      if (cleanCode && pCode && cleanCode === pCode) return true;
      const inputAsPhone = normalizePhoneDigits(code);
      if (inputAsPhone.length >= 10 && pPhone && inputAsPhone === pPhone) return true;
      if (cleanPhone.length >= 10 && pPhone && cleanPhone === pPhone) return true;
      if (cleanEmail && pEmail && cleanEmail === pEmail) return true;
      return false;
    }) || null
  );
}

const SESSION_KEY_PREFIX = 'aa_active_meal_plan_';

export function saveActiveMemberSession(brandId, plan) {
  if (!brandId || !plan) return;
  try {
    const payload = {
      planCode: plan.code,
      customerPhone: plan.customer_phone,
      customerName: plan.customer_name,
      customerEmail: plan.customer_email || '',
      deviceFp: getDeviceFingerprint(),
      savedAt: new Date().toISOString()
    };
    localStorage.setItem(`${SESSION_KEY_PREFIX}${brandId}`, JSON.stringify(payload));

    if (plan.customer_name) {
      localStorage.setItem('aa_customer_name', plan.customer_name);
    }
    if (plan.customer_phone) {
      localStorage.setItem('aa_customer_phone', plan.customer_phone);
    }
    if (plan.default_address) {
      localStorage.setItem('aa_delivery_address', plan.default_address);
    }
    if (plan.default_coords?.lat && plan.default_coords?.lng) {
      localStorage.setItem('aa_delivery_coords', JSON.stringify(plan.default_coords));
    }

    const notesParts = [];
    if (plan.default_delivery_notes) notesParts.push(plan.default_delivery_notes);
    if (plan.default_time) notesParts.push(`Hora: ${plan.default_time}`);
    if (plan.default_coords?.lat && plan.default_coords?.lng) {
      notesParts.push(`GPS: https://www.google.com/maps?q=${plan.default_coords.lat},${plan.default_coords.lng}`);
    }
    if (notesParts.length > 0) {
      localStorage.setItem('aa_delivery_notes', notesParts.join(' • '));
    }
  } catch (e) {
    console.warn('No se pudo guardar la sesión de tiquetera:', e);
  }
}

export function isPlanOwnedByAuthUser(plan, authUserEmail = '') {
  if (!plan) return { allowed: false, reason: 'no_plan' };
  const cleanAuthEmail = String(authUserEmail || '').trim().toLowerCase();
  const planEmail = String(plan.customer_email || '').trim().toLowerCase();

  if (plan.require_google_auth !== false && !cleanAuthEmail) {
    return { allowed: false, reason: 'google_required' };
  }
  if (planEmail) {
    if (!cleanAuthEmail) return { allowed: false, reason: 'google_required' };
    if (cleanAuthEmail !== planEmail) return { allowed: false, reason: 'email_mismatch' };
  }
  return { allowed: true, reason: 'ok' };
}

export async function verifyPlanPhoneOwnershipForAuthUser(supabaseClient, brandId, plan, authUser) {
  const ownership = isPlanOwnedByAuthUser(plan, authUser?.email || '');
  if (!ownership.allowed) return ownership;

  // Si el plan ya tenía correo asignado y coincidió arriba, aprobado
  const planEmail = String(plan?.customer_email || '').trim().toLowerCase();
  const cleanAuthEmail = String(authUser?.email || '').trim().toLowerCase();
  if (planEmail && planEmail === cleanAuthEmail) {
    return { allowed: true, reason: 'ok' };
  }

  // Si el plan NO tiene correo guardado y no exige Google, permitir
  if (!cleanAuthEmail && plan?.require_google_auth === false) {
    return { allowed: true, reason: 'ok' };
  }

  // Plan sin customer_email + usuario con Google: verificar en public.customers que ese celular no pertenezca a otro correo
  const planPhone = normalizePhoneDigits(plan?.customer_phone || '');
  if (supabaseClient && brandId && planPhone.length >= 10 && cleanAuthEmail) {
    try {
      const { data: rows } = await supabaseClient
        .from('customers')
        .select('email, phone')
        .eq('brand_id', brandId)
        .ilike('phone', `%${planPhone}`)
        .limit(5);

      const otherEmailOwner = (rows || []).find(r => {
        const rowEmail = String(r?.email || '').trim().toLowerCase();
        return rowEmail && rowEmail !== cleanAuthEmail;
      });
      if (otherEmailOwner) {
        return { allowed: false, reason: 'email_mismatch' };
      }

      // También verificar si el correo de Google ya está vinculado a otro teléfono distinto en esta marca
      const { data: myRows } = await supabaseClient
        .from('customers')
        .select('phone')
        .eq('brand_id', brandId)
        .ilike('email', cleanAuthEmail)
        .limit(5);

      const myPhones = (myRows || []).map(r => normalizePhoneDigits(r?.phone)).filter(p => p.length >= 10);
      if (myPhones.length > 0 && !myPhones.includes(planPhone)) {
        return { allowed: false, reason: 'email_mismatch' };
      }
    } catch {
      // Si falla la consulta, no romper si ya pasó la validación básica
    }
  }

  return { allowed: true, reason: 'ok' };
}

export async function resolveMemberPlanForGoogleUser(supabaseClient, brandId, configuredPlans = [], authUser = null) {
  const cleanEmail = String(authUser?.email || '').trim().toLowerCase();
  if (!cleanEmail || !brandId || !Array.isArray(configuredPlans) || configuredPlans.length === 0) {
    return null;
  }

  // 1. Coincidencia directa por customer_email del plan
  const byEmail = findSubscriberPlan(configuredPlans, { email: cleanEmail });
  if (byEmail) return byEmail;

  // 2. Teléfono guardado en user_metadata del usuario Google
  const metaPhone = normalizePhoneDigits(authUser?.user_metadata?.phone || authUser?.phone || '');
  if (metaPhone.length >= 10) {
    const byMetaPhone = findSubscriberPlan(configuredPlans, { phone: metaPhone });
    if (byMetaPhone && isPlanOwnedByAuthUser(byMetaPhone, cleanEmail).allowed) {
      return byMetaPhone;
    }
  }

  // 3. Cruce seguro: buscar el teléfono del usuario en public.customers por su correo Google verificado
  if (supabaseClient) {
    try {
      const { data: customerRows } = await supabaseClient
        .from('customers')
        .select('phone, email')
        .eq('brand_id', brandId)
        .ilike('email', cleanEmail)
        .limit(5);

      for (const row of (customerRows || [])) {
        const cPhone = normalizePhoneDigits(row?.phone);
        if (cPhone.length >= 10) {
          const byCustomerPhone = findSubscriberPlan(configuredPlans, { phone: cPhone });
          if (byCustomerPhone && isPlanOwnedByAuthUser(byCustomerPhone, cleanEmail).allowed) {
            return byCustomerPhone;
          }
        }
      }
    } catch {
      // ignore network error
    }
  }

  return null;
}

export function getActiveMemberSession(brandId, configuredPlans = [], authUserEmail = '') {
  if (!brandId) return null;
  try {
    if (authUserEmail) {
      const byEmail = findSubscriberPlan(configuredPlans, { email: authUserEmail });
      if (byEmail) return byEmail;
    }

    const raw = localStorage.getItem(`${SESSION_KEY_PREFIX}${brandId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed) return null;

    // Primero buscar el plan activo más reciente por correo o teléfono (evita quedar pegado a un planCode viejo en localStorage)
    const byIdentity = findSubscriberPlan(configuredPlans, {
      phone: parsed.customerPhone,
      email: parsed.customerEmail
    });
    const matched = byIdentity || findSubscriberPlan(configuredPlans, {
      code: parsed.planCode
    });
    if (!matched) return null;

    // Candado antifraude: si el plan requiere Google o tiene otro correo asignado, no devolverlo sin sesión Google válida
    const ownership = isPlanOwnedByAuthUser(matched, authUserEmail);
    if (!ownership.allowed) return null;

    return matched;
  } catch {
    return null;
  }
}

export function clearActiveMemberSession(brandId) {
  if (!brandId) return;
  try {
    localStorage.removeItem(`${SESSION_KEY_PREFIX}${brandId}`);
  } catch {}
}

export async function fetchPlanUsage(supabase, brandId, plan) {
  const planMode = getPlanMode(plan);
  const totalCredits = Number(plan?.total_credits) || 5;
  const manualAdj = Number(plan?.manual_used_adjustment) || 0;
  const walletTotalLoaded = Math.max(
    0,
    (Number(plan?.wallet_initial_balance) || 0) + (Number(plan?.wallet_topups_total) || 0)
  );
  const walletManualSpent = Math.max(0, Number(plan?.wallet_manual_spent_adjustment) || 0);

  if (!supabase || !brandId || !plan?.code) {
    const used = Math.max(0, manualAdj);
    return {
      planMode,
      totalCredits,
      usedCredits: used,
      remainingCredits: Math.max(0, totalCredits - used),
      walletTotalLoaded,
      walletSpent: walletManualSpent,
      walletRemaining: Math.max(0, walletTotalLoaded - walletManualSpent),
      ordersHistory: []
    };
  }

  try {
    const codeUpper = String(plan.code).trim().toUpperCase();
    let query = supabase
      .from('orders')
      .select('id, created_at, status, total_amount, discount_amount, discount_reason, customer_name')
      .eq('brand_id', brandId)
      .neq('status', 'cancelled')
      .ilike('discount_reason', `%${codeUpper}%`)
      .order('created_at', { ascending: false });

    if (plan.cycle_start_at) {
      query = query.gte('created_at', plan.cycle_start_at);
    }

    const { data, error } = await query;
    const validOrders = !error && Array.isArray(data) ? data : [];
    const usedCredits = Math.max(0, validOrders.length + manualAdj);
    const remainingCredits = Math.max(0, totalCredits - usedCredits);

    // Cargar pedidos descartados / de prueba de la marca para usar la MISMA fuente de verdad que Mi Cuenta y Finanzas
    let discardedIds = getDiscardedOrderIdsSet(null, brandId);
    try {
      const { data: brandCfgRow } = await supabase
        .from('brands')
        .select('config')
        .eq('id', brandId)
        .maybeSingle();
      if (brandCfgRow) {
        discardedIds = getDiscardedOrderIdsSet({ id: brandId, config: brandCfgRow.config }, brandId);
      }
    } catch {
      // fallback to cached set
    }

    // Métricas de Fiado con Tope / Fiado VIP Margen (deuda actual, pedidos últimos 30 días, mora, historial público SIN costos)
    let fiadoCurrentDebt = 0;
    let fiadoOrdersLast30d = 0;
    let fiadoHasOverdue = false;
    let fiadoMonthSavings = 0;
    let fiadoOrdersHistory = [];
    const phone10 = normalizePhoneDigits(plan.customer_phone);
    if (planMode === PLAN_MODES.FIADO_TOPE || planMode === PLAN_MODES.FIADO_MARGIN_FLOOR) {
      let fiadoOrders = [];
      if (phone10.length >= 10) {
        const { data: phoneOrders } = await supabase
          .from('orders')
          .select('id, brand_id, created_at, status, total_amount, paid_amount, discount_amount, discount_reason, payment_status, payment_method, delivery_notes, order_items ( id, quantity, unit_price, product_id, products ( name, price ) )')
          .eq('brand_id', brandId)
          .neq('status', 'cancelled')
          .ilike('customer_phone', `%${phone10}%`)
          .order('created_at', { ascending: false })
          .limit(60);
        if (Array.isArray(phoneOrders)) {
          fiadoOrders = phoneOrders.filter(o => !discardedIds.has(o.id));
        }
      }
      const nowMs = Date.now();
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      const dueDaysMs = (Number(plan.payment_due_days) || 15) * 24 * 60 * 60 * 1000;
      const nowDate = new Date();
      const currMonth = nowDate.getMonth();
      const currYear = nowDate.getFullYear();

      fiadoOrders.forEach(ord => {
        const ordDate = new Date(ord.created_at);
        const createdMs = ordDate.getTime();
        if (nowMs - createdMs <= thirtyDaysMs) {
          fiadoOrdersLast30d += 1;
        }
        // Única fuente de verdad compartida con ProfilePage: customerOrderBalance excluye pagados, cancelados y descartados
        const rem = customerOrderBalance({ ...ord, brand_id: ord.brand_id || brandId }, brandId, discardedIds);
        if (rem > 0) {
          fiadoCurrentDebt += rem;
          if (nowMs - createdMs > dueDaysMs) {
            fiadoHasOverdue = true;
          }
        }
        // Ahorro acumulado este mes (precio carta vs lo que pagó — sin tocar costos)
        if (ordDate.getMonth() === currMonth && ordDate.getFullYear() === currYear) {
          const items = Array.isArray(ord.order_items) ? ord.order_items : [];
          const regularItemsSum = items.reduce((s, it) => {
            const regUnit = Number(it.products?.price ?? it.unit_price ?? 0);
            return s + regUnit * Math.max(1, Number(it.quantity) || 1);
          }, 0);
          const charged = Number(ord.total_amount) || 0;
          const explicitDisc = Number(ord.discount_amount) || 0;
          const inferredDisc = regularItemsSum > charged ? regularItemsSum - charged : 0;
          fiadoMonthSavings += Math.max(explicitDisc, inferredDisc);
        }
      });

      fiadoOrdersHistory = fiadoOrders;
    }

    // Consumo de billetera prepaga: lee [WALLET:monto] si existe, o fallback a discount_amount
    const walletOrdersSpent = validOrders.reduce((sum, ord) => {
      const reason = String(ord.discount_reason || '');
      const match = reason.match(/\[WALLET:(\d+)\]/i);
      if (match) return sum + Number(match[1] || 0);
      return sum + (Number(ord.discount_amount) || 0);
    }, 0);
    const walletSpent = Math.max(0, walletOrdersSpent + walletManualSpent);
    const walletRemaining = Math.max(0, walletTotalLoaded - walletSpent);

    const todayBogota = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    const usedTodayCount = validOrders.filter(ord => {
      if (!ord?.created_at) return false;
      const ordDate = new Date(ord.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
      return ordDate === todayBogota;
    }).length;

    return {
      planMode,
      totalCredits,
      usedCredits,
      remainingCredits,
      usedTodayCount,
      walletTotalLoaded,
      walletSpent,
      walletRemaining,
      fiadoCurrentDebt,
      fiadoOrdersLast30d,
      fiadoHasOverdue,
      fiadoMonthSavings,
      fiadoOrdersHistory,
      ordersHistory: validOrders
    };
  } catch (err) {
    console.warn('Error consultando uso de tiquetera:', err);
    const used = Math.max(0, manualAdj);
    return {
      planMode,
      totalCredits,
      usedCredits: used,
      remainingCredits: Math.max(0, totalCredits - used),
      usedTodayCount: 0,
      walletTotalLoaded,
      walletSpent: walletManualSpent,
      walletRemaining: Math.max(0, walletTotalLoaded - walletManualSpent),
      ordersHistory: []
    };
  }
}

export function buildPlanPromoObject(plan, programConfig = null, usage = null) {
  if (!plan) return null;
  const tiers = Array.isArray(programConfig?.tiers) ? programConfig.tiers : [];
  const matchedTier = tiers.find(t => t.id === plan.template_id) || null;
  const bowlValue = Number(matchedTier?.bowl_value) || Number(plan.bowl_value) || Number(programConfig?.default_unit_value) || 0;
  const maxCovered = Number(matchedTier?.bowl_value) || Number(plan.max_covered_unit_value) || bowlValue;
  const planMode = getPlanMode(plan);

  const walletTotalLoaded = Math.max(
    0,
    (Number(plan.wallet_initial_balance) || 0) + (Number(plan.wallet_topups_total) || 0)
  );
  const walletRemaining =
    usage && usage.walletRemaining !== undefined
      ? Math.max(0, Number(usage.walletRemaining) || 0)
      : Math.max(0, walletTotalLoaded - (Number(plan.wallet_manual_spent_adjustment) || 0));

  // Reglas propias del paquete (única fuente de verdad); fallback a plan/programa solo para legacy
  const eligibleCategoryIds =
    Array.isArray(matchedTier?.eligible_category_ids) && matchedTier.eligible_category_ids.length > 0
      ? matchedTier.eligible_category_ids
      : Array.isArray(plan.eligible_category_ids) && plan.eligible_category_ids.length > 0
        ? plan.eligible_category_ids
        : (Array.isArray(programConfig?.eligible_category_ids) ? programConfig.eligible_category_ids : []);
  const eligibleProductIds =
    Array.isArray(matchedTier?.eligible_product_ids) && matchedTier.eligible_product_ids.length > 0
      ? matchedTier.eligible_product_ids
      : Array.isArray(plan.eligible_product_ids) && plan.eligible_product_ids.length > 0
        ? plan.eligible_product_ids
        : (Array.isArray(programConfig?.eligible_product_ids) ? programConfig.eligible_product_ids : []);

  return {
    id: `meal-plan-${plan.id || plan.code}`,
    code: String(plan.code || 'PLAN-VIP').trim().toUpperCase(),
    name:
      planMode === PLAN_MODES.PREPAID_WALLET
        ? `💳 Billetera VIP (${plan.customer_name})`
        : `🎟️ ${matchedTier?.label || plan.plan_label || 'Plan VIP'} (${plan.customer_name})`,
    type: 'fixed_discount',
    value: bowlValue,
    max_covered_unit_value: maxCovered,
    target: 'meal_plan_lunch',
    is_active: true,
    is_meal_plan: true,
    plan_mode: planMode,
    plan_id: plan.id,
    customer_name: plan.customer_name,
    customer_phone: plan.customer_phone,
    customer_email: plan.customer_email || '',
    default_address: plan.default_address || '',
    default_coords: plan.default_coords || null,
    default_time: plan.default_time || '',
    includes_delivery:
      planMode === PLAN_MODES.PREPAID_WALLET
        ? Boolean(plan.includes_delivery)
        : (matchedTier ? Boolean(matchedTier.includes_delivery) : Boolean(plan.includes_delivery)),
    delivery_fee_override:
      (planMode === PLAN_MODES.PREPAID_WALLET
        ? plan.includes_delivery
        : (matchedTier ? matchedTier.includes_delivery : plan.includes_delivery))
        ? 0
        : (Number(matchedTier?.delivery_fee ?? plan.delivery_fee) || 0),
    eligible_category_ids: eligibleCategoryIds,
    eligible_product_ids: eligibleProductIds,
    allow_hybrid_upgrade: true,
    wallet_discount_pct: Number(plan.wallet_discount_pct) || 0,
    wallet_remaining_balance: walletRemaining,
    fiado_limit: Number(plan.fiado_limit) || 0,
    billing_cycle: plan.billing_cycle || 'quincenal',
    base_surcharge_pct: Number(plan.base_surcharge_pct ?? 3),
    payment_due_days: Number(plan.payment_due_days ?? 15),
    loyalty_enabled: plan.loyalty_enabled !== false,
    loyalty_tier1_orders: Number(plan.loyalty_tier1_orders ?? 8),
    loyalty_tier2_orders: Number(plan.loyalty_tier2_orders ?? 15),
    loyalty_tier2_discount_pct: Number(plan.loyalty_tier2_discount_pct ?? 5),
    fiado_current_debt: Number(usage?.fiadoCurrentDebt ?? 0),
    fiado_orders_30d: Number(usage?.fiadoOrdersLast30d ?? 0),
    fiado_has_overdue: Boolean(usage?.fiadoHasOverdue),
    pricing_strategy: plan.pricing_strategy || 'cost_plus_fixed',
    min_profit_cop: Number(plan.min_profit_cop ?? 5000),
    vip_discount_pct: Number(plan.vip_discount_pct ?? 30),
    min_margin_pct: Number(plan.min_margin_pct ?? 35),
    custom_price_overrides: plan.custom_price_overrides || {},
    require_google_auth: true
  };
}

export function evaluateFiadoTopePricing(planOrPromo, cartTotal = 0, liveMetrics = null) {
  const safeTotal = Math.max(0, Number(cartTotal) || 0);
  const fiadoLimit = Math.max(0, Number(planOrPromo?.fiado_limit) || 0);
  const baseSurchargePct = Number(planOrPromo?.base_surcharge_pct ?? 3);
  const loyaltyEnabled = planOrPromo?.loyalty_enabled !== false;
  const tier1Orders = Math.max(1, Number(planOrPromo?.loyalty_tier1_orders ?? 8));
  const tier2Orders = Math.max(tier1Orders + 1, Number(planOrPromo?.loyalty_tier2_orders ?? 15));
  const tier2DiscountPct = Math.max(0, Number(planOrPromo?.loyalty_tier2_discount_pct ?? 5));

  const currentDebt = Math.max(
    0,
    Number(liveMetrics?.currentDebt ?? planOrPromo?.fiado_current_debt ?? 0)
  );
  const orders30d = Math.max(
    0,
    Number(liveMetrics?.orders30d ?? planOrPromo?.fiado_orders_30d ?? 0)
  );
  const hasOverdue = Boolean(liveMetrics?.hasOverdue ?? planOrPromo?.fiado_has_overdue);

  let effectiveRatePct = baseSurchargePct;
  let tierLabel = baseSurchargePct > 0 ? `Recargo Fiado (+${baseSurchargePct}%)` : 'Tarifa Carta (0%)';
  let tierStatus = 'base'; // 'base' | 'overdue' | 'tier1_zero' | 'tier2_discount'

  if (hasOverdue) {
    effectiveRatePct = baseSurchargePct;
    tierLabel = `Saldo vencido · Tarifa base (+${baseSurchargePct}%)`;
    tierStatus = 'overdue';
  } else if (loyaltyEnabled && orders30d >= tier2Orders && tier2DiscountPct > 0) {
    effectiveRatePct = -tier2DiscountPct;
    tierLabel = `Nivel VIP Puntual (-${tier2DiscountPct}% OFF)`;
    tierStatus = 'tier2_discount';
  } else if (loyaltyEnabled && orders30d >= tier1Orders) {
    effectiveRatePct = 0;
    tierLabel = 'Nivel Frecuente Puntual (0% recargo)';
    tierStatus = 'tier1_zero';
  }

  const adjustmentAmount = Math.round(safeTotal * (effectiveRatePct / 100)); // >0 surcharge, <0 discount
  const surchargeAmount = Math.max(0, adjustmentAmount);
  const loyaltyDiscountAmount = Math.max(0, -adjustmentAmount);
  const finalOrderTotal = Math.max(0, safeTotal + adjustmentAmount);
  const remainingCredit = fiadoLimit > 0 ? Math.max(0, fiadoLimit - currentDebt) : Infinity;
  const projectedDebt = currentDebt + finalOrderTotal;
  const isOverLimit = fiadoLimit > 0 && projectedDebt > fiadoLimit;
  const excessOverLimit = isOverLimit ? projectedDebt - fiadoLimit : 0;

  return {
    fiadoLimit,
    currentDebt,
    remainingCredit,
    projectedDebt,
    isOverLimit,
    excessOverLimit,
    orders30d,
    hasOverdue,
    effectiveRatePct,
    tierLabel,
    tierStatus,
    surchargeAmount,
    loyaltyDiscountAmount,
    finalOrderTotal,
    nextTierOrdersNeeded:
      hasOverdue || !loyaltyEnabled
        ? 0
        : orders30d < tier1Orders
          ? tier1Orders - orders30d
          : orders30d < tier2Orders
            ? tier2Orders - orders30d
            : 0
  };
}

const roundTo500 = (n) => Math.round(Number(n || 0) / 500) * 500;

export function computeVipMarginFloorItemPrice(product, plan) {
  const regularPrice = Math.max(0, Number(product?.price ?? product?.unitPrice ?? 0));
  const cost = Math.max(0, Number(product?.cost ?? product?._supabase?.cost ?? 0));
  const pid = product?.id || product?.productId || null;
  const overrideRaw = pid && plan?.custom_price_overrides ? Number(plan.custom_price_overrides[pid]) : 0;

  if (overrideRaw > 0) {
    const vipPrice = Math.min(regularPrice > 0 ? regularPrice : overrideRaw, overrideRaw);
    const savings = Math.max(0, regularPrice - vipPrice);
    const netProfit = vipPrice - cost;
    const marginPct = vipPrice > 0 ? (netProfit / vipPrice) * 100 : 0;
    return {
      regularPrice,
      cost,
      vipPrice,
      savings,
      netProfit,
      marginPct,
      usedFallback: false,
      isManualOverride: true
    };
  }

  // Resguardo de seguridad: si el plato no tiene costo registrado, nunca se regala (usa precio de carta)
  if (cost <= 0 || regularPrice <= 0) {
    return {
      regularPrice,
      cost,
      vipPrice: regularPrice,
      savings: 0,
      netProfit: Math.max(0, regularPrice - cost),
      marginPct: regularPrice > 0 && cost > 0 ? ((regularPrice - cost) / regularPrice) * 100 : 0,
      usedFallback: true
    };
  }

  const strategy = plan?.pricing_strategy || 'cost_plus_fixed';
  const minProfitCop = Math.max(0, Number(plan?.min_profit_cop ?? 5000));
  const vipDiscountPct = Math.max(0, Math.min(80, Number(plan?.vip_discount_pct ?? 30)));
  const minMarginPct = Math.max(5, Math.min(85, Number(plan?.min_margin_pct ?? 35)));

  let computed = regularPrice;
  if (strategy === 'cost_plus_fixed') {
    computed = roundTo500(cost + minProfitCop);
  } else if (strategy === 'discount_with_floor') {
    const discounted = roundTo500(regularPrice * (1 - vipDiscountPct / 100));
    const floorPrice = roundTo500(cost + minProfitCop);
    computed = Math.max(discounted, floorPrice);
  } else if (strategy === 'cost_plus_margin_pct') {
    computed = roundTo500(cost / (1 - minMarginPct / 100));
  }

  // Nunca cobrar más caro que la carta regular
  const vipPrice = Math.min(regularPrice, Math.max(cost, computed));
  const savings = Math.max(0, regularPrice - vipPrice);
  const netProfit = vipPrice - cost;
  const marginPct = vipPrice > 0 ? (netProfit / vipPrice) * 100 : 0;

  return {
    regularPrice,
    cost,
    vipPrice,
    savings,
    netProfit,
    marginPct,
    usedFallback: false
  };
}

export function evaluateFiadoMarginFloorCart(planOrPromo, cartItems = [], productsById = {}, liveMetrics = null) {
  let regularTotal = 0;
  let vipTotal = 0;
  let totalRealCost = 0;
  const itemDetails = [];

  (cartItems || []).forEach(item => {
    const qty = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
    const pid = item.productId || item.id;
    const catalogProd = pid ? productsById[pid] : null;
    const baseRegular = Number(item.unitPrice ?? item.price ?? catalogProd?.price ?? 0);
    const extraMods = Number(item.extra_modifiers_price ?? 0);
    const baseDishPrice = Math.max(0, baseRegular - extraMods);
    const dishCost = Number(catalogProd?.cost ?? item.cost ?? 0);

    const calc = computeVipMarginFloorItemPrice(
      { id: pid, price: baseDishPrice, cost: dishCost },
      planOrPromo
    );

    const finalUnitVip = calc.vipPrice + extraMods;
    regularTotal += baseRegular * qty;
    vipTotal += finalUnitVip * qty;
    totalRealCost += calc.cost * qty;

    itemDetails.push({
      id: pid,
      name: item.name || catalogProd?.name || 'Producto',
      qty,
      regularUnit: baseRegular,
      vipUnit: finalUnitVip,
      costUnit: calc.cost,
      savingsLine: (baseRegular - finalUnitVip) * qty,
      netProfitLine: (finalUnitVip - calc.cost) * qty
    });
  });

  const totalDiscount = Math.max(0, regularTotal - vipTotal);
  const totalNetProfit = vipTotal - totalRealCost;
  const fiadoLimit = Math.max(0, Number(planOrPromo?.fiado_limit) || 0);
  const currentDebt = Math.max(0, Number(liveMetrics?.currentDebt ?? planOrPromo?.fiado_current_debt ?? 0));
  const remainingCredit = fiadoLimit > 0 ? Math.max(0, fiadoLimit - currentDebt) : Infinity;
  const projectedDebt = currentDebt + vipTotal;
  const isOverLimit = fiadoLimit > 0 && projectedDebt > fiadoLimit;
  const excessOverLimit = isOverLimit ? projectedDebt - fiadoLimit : 0;

  return {
    regularTotal,
    vipTotal,
    totalDiscount,
    totalRealCost,
    totalNetProfit,
    fiadoLimit,
    currentDebt,
    remainingCredit,
    projectedDebt,
    isOverLimit,
    excessOverLimit,
    itemDetails
  };
}

export function isCartItemEligibleForCredit(item, promo = null) {
  if (!item) return false;
  if (item.is_plan_bowl || item.is_bento_del_dia || item.is_daily_special) return true;

  const pid = String(item.productId || item.id || '');
  const cid = String(item.categoryId || item.category_id || '');
  const catIds = Array.isArray(promo?.eligible_category_ids) ? promo.eligible_category_ids : [];
  const prodIds = Array.isArray(promo?.eligible_product_ids) ? promo.eligible_product_ids : [];

  if (catIds.length > 0 || prodIds.length > 0) {
    if (prodIds.includes(pid)) return true;
    if (cid && catIds.includes(cid)) return true;
    return false;
  }

  return (
    pid === 'b0000d14-0000-4000-a000-000000000000' ||
    pid === 'b0000b12-0000-4000-a000-000000000002' ||
    /bowl|bento|arroz|mazorcada|poke/i.test(String(item.name || ''))
  );
}

export function evaluateMealPlanCartDiscount(promo, cartItems = [], cartTotal = 0) {
  const empty = {
    discountAmount: 0,
    coveredValue: Number(promo?.max_covered_unit_value) || Number(promo?.value) || 0,
    qualifyingItemName: '',
    itemBasePrice: 0,
    itemUpgradeDiff: 0,
    extrasAmount: 0,
    otherItemsAmount: Number(cartTotal) || 0,
    outOfPocketSubtotal: Number(cartTotal) || 0,
    isHybrid: false,
    hasEligibleItem: false
  };

  if (!promo?.is_meal_plan || !Array.isArray(cartItems) || cartItems.length === 0) {
    return empty;
  }

  // MODO BILLETERA / RECARGA PREPAGA VIP (aplica a TODA la carta con % descuento + saldo)
  if (promo.plan_mode === PLAN_MODES.PREPAID_WALLET) {
    const safeCartTotal = Math.max(0, Number(cartTotal) || 0);
    const walletDiscountPct = Math.max(0, Math.min(80, Number(promo.wallet_discount_pct) || 0));
    const pctDiscount = Math.round(safeCartTotal * (walletDiscountPct / 100));
    const afterPctTotal = Math.max(0, safeCartTotal - pctDiscount);
    const walletRemainingBefore = Math.max(0, Number(promo.wallet_remaining_balance) || 0);
    const walletApplied = Math.min(afterPctTotal, walletRemainingBefore);
    const totalDeduction = pctDiscount + walletApplied;
    const outOfPocketSubtotal = Math.max(0, safeCartTotal - totalDeduction);

    return {
      ...empty,
      isWallet: true,
      walletDiscountPct,
      pctDiscount,
      walletRemainingBefore,
      walletApplied,
      walletRemainingAfter: Math.max(0, walletRemainingBefore - walletApplied),
      discountAmount: totalDeduction,
      outOfPocketSubtotal,
      isHybrid: walletApplied > 0 && outOfPocketSubtotal > 0,
      hasEligibleItem: safeCartTotal > 0
    };
  }

  const eligibleItems = cartItems.filter(it => isCartItemEligibleForCredit(it, promo));
  if (eligibleItems.length === 0) {
    return empty;
  }

  // Elegir el plato elegible de mayor valor base para maximizar el beneficio del crédito
  const qualifyingItem = eligibleItems.reduce((best, curr) => {
    const bestBase = Number(best.base_plan_price) || Math.max(0, (Number(best.unitPrice) || Number(best.price) || 0) - (Number(best.extra_modifiers_price) || 0));
    const currBase = Number(curr.base_plan_price) || Math.max(0, (Number(curr.unitPrice) || Number(curr.price) || 0) - (Number(curr.extra_modifiers_price) || 0));
    return currBase > bestBase ? curr : best;
  }, eligibleItems[0]);

  const fullUnitPrice = Number(qualifyingItem.unitPrice) || Number(qualifyingItem.price) || 0;
  const extraModsPrice = Number(qualifyingItem.extra_modifiers_price) || 0;
  const itemBasePrice = Number(qualifyingItem.base_plan_price) || Math.max(0, fullUnitPrice - extraModsPrice);
  const coveredValue = Number(promo.max_covered_unit_value) || Number(promo.value) || 0;
  const discountAmount = Math.max(0, Math.min(itemBasePrice, coveredValue));
  const itemUpgradeDiff = Math.max(0, itemBasePrice - discountAmount);
  const extrasAmount = Math.max(0, fullUnitPrice - itemBasePrice);
  const safeCartTotal = Number(cartTotal) || 0;
  const otherItemsAmount = Math.max(0, safeCartTotal - fullUnitPrice);
  const outOfPocketSubtotal = Math.max(0, safeCartTotal - discountAmount);

  return {
    discountAmount,
    coveredValue,
    qualifyingItemName: qualifyingItem.name || 'Plato del Plan',
    itemBasePrice,
    itemUpgradeDiff,
    extrasAmount,
    otherItemsAmount,
    outOfPocketSubtotal,
    isHybrid: discountAmount > 0 && outOfPocketSubtotal > 0,
    hasEligibleItem: true
  };
}

export function computePlanSavingsSummary(plan, usage = null, tiers = []) {
  if (!plan) {
    return {
      costPerCredit: 0,
      coveredValue: 0,
      savingsPerCredit: 0,
      cycleRedeemedValue: 0,
      cycleNetSavings: 0,
      projectedTotalSavings: 0
    };
  }

  const tier = (tiers || []).find(t => t.id === plan.template_id) || null;
  const totalCredits = Math.max(1, Number(plan.total_credits) || Number(tier?.total_credits) || 5);
  const coveredValue = Number(plan.max_covered_unit_value) || Number(plan.bowl_value) || Number(tier?.bowl_value) || 0;
  const planPrice = Number(plan.plan_price) || Number(tier?.plan_price) || 0;
  const deliveryValuePerCredit = plan.includes_delivery ? (Number(tier?.delivery_fee) || 5000) : 0;
  const costPerCredit = planPrice > 0 ? Math.round(planPrice / totalCredits) : 0;
  const regularValuePerCredit = coveredValue + deliveryValuePerCredit;
  const savingsPerCredit = costPerCredit > 0 ? Math.max(0, regularValuePerCredit - costPerCredit) : 0;

  const ordersHistory = Array.isArray(usage?.ordersHistory) ? usage.ordersHistory : [];
  const usedCredits = Number(usage?.usedCredits) || ordersHistory.length || 0;
  const cycleRedeemedValue = ordersHistory.reduce((sum, ord) => sum + (Number(ord.discount_amount) || coveredValue), 0);
  const cycleNetSavings = costPerCredit > 0
    ? Math.max(0, (cycleRedeemedValue + (ordersHistory.length * deliveryValuePerCredit)) - (ordersHistory.length * costPerCredit))
    : Math.max(0, usedCredits * savingsPerCredit);

  return {
    costPerCredit,
    coveredValue,
    savingsPerCredit,
    cycleRedeemedValue,
    cycleNetSavings,
    projectedTotalSavings: savingsPerCredit * totalCredits
  };
}

export function getPlanSoupMode(plan = null, programConfig = null) {
  if (plan?.soup_preference) return plan.soup_preference; // 'con_sopa' | 'sin_sopa' | 'flexible'
  return programConfig?.default_soup_preference || 'flexible';
}

export function getPlanDisplaySummary(plan = null, programConfig = null, wantsSoupToday = true) {
  const soupMode = getPlanSoupMode(plan, programConfig);
  const customNotes = String(plan?.dietary_notes || '').trim();
  const isLegacyHardcodedNote =
    customNotes.startsWith('Sin sopa • Proteína + 5 Verduras') && soupMode !== 'sin_sopa';

  if (customNotes && !isLegacyHardcodedNote) {
    return customNotes;
  }

  const toppingsInc = Number(programConfig?.included_toppings_count) || 5;
  if (soupMode === 'sin_sopa') {
    return `Sin sopa • 1 Base + 1 Proteína + ${toppingsInc} Verduras/Toppings + Semillas + Salsa`;
  }
  if (soupMode === 'con_sopa') {
    return `Con Sopa del Día o Fruta • 1 Base + 1 Proteína + ${toppingsInc} Toppings + Semillas + Salsa`;
  }
  return wantsSoupToday
    ? `Incluye Sopa del Día o Fruta + Bowl completo (${toppingsInc} Toppings)`
    : `Modalidad Bowl Fit (Sin sopa) • 1 Base + 1 Proteína + ${toppingsInc} Toppings`;
}

export function buildPlanDIYBowlProduct(
  allProducts = [],
  plan = null,
  programConfig = null,
  wantsSoupOverride = null,
  wantsDrinkOverride = null
) {
  const prog = programConfig || DEFAULT_PROGRAM_CONFIG;
  const linkedId = plan?.linked_product_id || prog?.linked_product_id || 'b0000d14-0000-4000-a000-000000000000';
  const soupGroupId = prog?.soup_group_id || 'b0000b20-0000-4000-a000-000000000002';
  const drinkGroupId = prog?.drink_group_id || 'b0000b20-0000-4000-a000-000000000001';

  const baseBowl =
    (allProducts || []).find(p => p.id === linkedId) ||
    (allProducts || []).find(p => p.config_options?.is_diy || p.configOptions?.is_diy || /arma tu propio.*bowl/i.test(p.name || '')) ||
    (allProducts || [])[0];

  const bowlPrice = Number(plan?.bowl_value) || Number(prog?.default_unit_value) || 17000;

  if (!baseBowl) {
    return null;
  }

  const soupMode = getPlanSoupMode(plan, prog);
  const includeSoupStep =
    wantsSoupOverride !== null ? Boolean(wantsSoupOverride) : soupMode !== 'sin_sopa';
  const includeDrinkStep =
    wantsDrinkOverride !== null ? Boolean(wantsDrinkOverride) : true;

  const toppingsInc = Number(prog?.included_toppings_count) || 5;
  const crunchesInc = Number(prog?.included_crunches_count) || 2;
  const saucesInc = Number(prog?.included_sauces_count) || 1;

  const existingGroups = Array.isArray(baseBowl.modifierGroups || baseBowl.modifier_groups)
    ? [...(baseBowl.modifierGroups || baseBowl.modifier_groups)]
    : [
        'b0000d14-0000-4000-a000-000000000001',
        'b0000d14-0000-4000-a000-000000000003',
        'b0000d14-0000-4000-a000-000000000004',
        'b0000d14-0000-4000-a000-000000000006',
        'b0000d14-0000-4000-a000-000000000005'
      ];

  const filteredGroups = existingGroups.filter(gId => gId !== soupGroupId && gId !== drinkGroupId);
  const prependedGroups = [];
  if (includeSoupStep) prependedGroups.push(soupGroupId);
  if (includeDrinkStep) prependedGroups.push(drinkGroupId);

  const finalModifierGroups = [...prependedGroups, ...filteredGroups];

  const modConfig = {
    ...(baseBowl.config_options?.modifier_config || {}),
    'b0000d14-0000-4000-a000-000000000001': { min: 1, max: 2, included: 1 },
    'b0000d14-0000-4000-a000-000000000003': { min: 1, max: 3, included: 1 },
    'b0000d14-0000-4000-a000-000000000004': { min: 1, max: 8, included: toppingsInc },
    'b0000d14-0000-4000-a000-000000000006': { min: 0, max: 4, included: crunchesInc },
    'b0000d14-0000-4000-a000-000000000005': { min: 0, max: 3, included: saucesInc }
  };

  if (includeSoupStep) {
    modConfig[soupGroupId] = { min: 1, max: 1, included: 1 };
  } else {
    delete modConfig[soupGroupId];
  }

  if (includeDrinkStep) {
    modConfig[drinkGroupId] = { min: 1, max: 1, included: 1 };
  } else {
    delete modConfig[drinkGroupId];
  }

  return {
    ...baseBowl,
    id: baseBowl.id,
    productId: baseBowl.id,
    modifierGroups: finalModifierGroups,
    modifier_groups: finalModifierGroups,
    name: includeSoupStep
      ? '🍲 Almuerzo Bowl + Sopa (Mi Tiquetera)'
      : (prog?.custom_product_title || '🥗 Bowl BOKU Fit (Mi Tiquetera)'),
    title: includeSoupStep
      ? '🍲 Arma tu Almuerzo de Hoy (Con Sopa/Fruta)'
      : (prog?.custom_product_title || '🥗 Arma tu Bowl BOKU Fit de Hoy'),
    description: getPlanDisplaySummary(plan, prog, includeSoupStep),
    price: bowlPrice,
    base_plan_price: bowlPrice,
    is_plan_bowl: true,
    plan_code: plan?.code || 'PLAN-BOKU',
    config_options: {
      ...(baseBowl.config_options || {}),
      is_diy: Boolean(baseBowl.config_options?.is_diy ?? true),
      creator_type: baseBowl.config_options?.creator_type || 'bowl',
      modifier_config: modConfig
    }
  };
}
