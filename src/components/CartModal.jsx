import { checkDeliveryCoverage, deliveryCoverageLimitMeters, hasActiveDeliveryRules, quoteDeliveryFromPins } from '../utils/deliveryPricing';
import { useCustomerCredit } from '../hooks/useCustomerCredit';
import OrderFulfillmentPicker from './OrderFulfillmentPicker';
import { colombiaDateTime, scheduledOrderTimestamp, scheduledServiceError, scheduledServiceSlots } from '../utils/orderScheduling';
import React, { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { useParams } from "react-router-dom";
import { useCart, getItemUnit } from "@/context/CartContext";
import { useMenuData } from "@/context/MenuDataContext";
import { useAuth } from "@/context/AuthContext";
import Portal from "./Portal";
import { toast as toastFn } from "./Toast";
import { getProductImage } from "@/utils/images";
import { MILK_OPTIONS } from "@/config/milkOptions";
import { formatCOP } from "@/utils/money";
import AAImage from "@/components/ui/AAImage";
import AddressInputWithMap from "./delivery/AddressInputWithMap";
import { Icon } from "@iconify-icon/react";
import { QRCode } from "react-qr-code";
import { supabase } from "@/config/supabase";
import { translateGroup, normalizeWhatsAppNumber } from "@/utils/formatters";
import { resolveOrCreateCustomer } from "@/utils/customerSync";
import { useRestaurantSettings } from "@/hooks/useRestaurantSettings";
import { usePaymentMethods } from "@/hooks/usePaymentMethods";
import { useLocationPayments } from "@/hooks/useLocationPayments";
import { usePlan } from "@/hooks/usePlan";
import { trackAnalyticsEvent } from "@/utils/analytics";
import { isRestaurantOpen } from "@/utils/businessHours";
import { 
  hasValidPauseClaim, 
  getPendingPauseCoupon, 
  hasCrmRecoveryStamp, 
  hasDeviceUsedCoupon, 
  markCouponUsedOnDevice 
} from "@/utils/couponSecurity";
import {
  getConfiguredMealPlans,
  findSubscriberPlan,
  isPlanOwnedByAuthUser,
  verifyPlanPhoneOwnershipForAuthUser,
  saveActiveMemberSession,
  getActiveMemberSession,
  fetchPlanUsage,
  buildPlanPromoObject,
  getMealPlanProgramConfig,
  evaluateMealPlanCartDiscount,
  evaluateFiadoTopePricing,
  evaluateFiadoMarginFloorCart,
  PLAN_MODES
} from "@/utils/mealPlans";
import { safeStorage as localStorage, safeSessionStorage as sessionStorage } from "@/utils/safeStorage";
import { createClientOrderId, submitOrderResilient } from "@/services/orderSync";
import { getFulfillmentModes } from "@/constants/businessTypes";
import { sendTelegramOrderNotification } from "@/utils/telegramNotify";


const toast = {
  success: (msg, opts) => toastFn.success(msg, { duration: 3000, ...opts }),
  error: (msg, opts) => toastFn.error(msg, { duration: 4000, ...opts })
};

const getTable = () => {
  try {
    const sp = new URL(location.href).searchParams;
    const fromUrl = sp.get("mesa") || sp.get("t");
    if (fromUrl) return fromUrl;

    const sess = sessionStorage.getItem("aa_current_mesa");
    if (sess) return sess;

    for (const k of ["aa_table", "aa_table_num", "aa_t", "mesa", "table"]) {
      const v = localStorage.getItem(k);
      if (v) return v;
    }
    return "";
  } catch {
    return "";
  }
};

const getLocationId = (brandId) => {
  try {
    // 1. URL search params (most fresh)
    const params = new URLSearchParams(window.location.search);
    const urlLoc = params.get("loc");
    if (urlLoc) return urlLoc;

    // 2. Session storage (persisted for the visit)
    const sess = sessionStorage.getItem("aa_current_location_id");
    if (sess) return sess;
    
    return "";
  } catch {
    return "";
  }
};

const getTableCandidates = (rawTable) => {
  const original = String(rawTable || "").trim();
  if (!original) return [];

  const normalized = original.replace(/^mesa\s+/i, "").trim();
  return [...new Set([original, normalized].filter(Boolean))];
};

const findTableRecord = async ({ mesa, brandId, locationId }) => {
  const candidates = getTableCandidates(mesa);
  if (!candidates.length || !brandId) return null;

  for (const candidate of candidates) {
    let query = supabase
      .from('restaurant_tables')
      .select('id, location_id')
      .eq('table_number', candidate)
      .eq('brand_id', brandId);

    if (locationId) {
      query = query.eq('location_id', locationId);
    }

    const { data } = await query.maybeSingle();
    if (data) return data;
  }

  return null;
};

const renderOptionsPills = (opts) => {
  if (!opts) return null;
  const parts = [];
  if (Array.isArray(opts)) {
    parts.push(...opts);
  } else if (typeof opts === "object") {
    for (const [k, v] of Object.entries(opts)) {
      if (Array.isArray(v)) {
        if (v.length > 0) {
          parts.push(`${translateGroup(k)}: ${v.join(", ")}`);
        }
      } else if (v) {
        parts.push(`${translateGroup(k)}: ${v}`);
      }
    }
  }
  
  if (!parts.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {parts.map((p, i) => (
        <span
          key={i}
          className="inline-flex items-center rounded-md bg-stone-100 px-2 py-0.5 text-[11px] lg:text-xs font-semibold text-stone-600 ring-1 ring-inset ring-stone-200/80 shadow-sm"
        >
          {p}
        </span>
      ))}
    </div>
  );
};

export default function CartModal({ open, onClose }) {
  const cart = useCart?.() || {};
  const {
    items = [],
    total = 0,
    clearCart,
    increment,
    decrement,
    removeItem,
    updateItem,
    addItem,

    note,
    setNote,
    setItemNote: setItemNoteCtx,
    updateItemNote: updateItemNoteCtx,
  } = cart;

  const { brandSlug } = useParams();
  const { getAllProducts, hasFeature, activeBrandId, currentLocation: contextLocation, locations, businessHours, currentBusinessHours, storeStatusInfo, restaurantSettings: menuRestaurantSettings, freeDeliveryPromo, activePromotions, brand: menuBrand } = useMenuData();
  const { user: authUser } = useAuth();
  const { paymentMethods, loading: loadingPayments, refresh: refreshPayments } = usePaymentMethods(activeBrandId);
  const { isWithinOrderLimit } = usePlan(activeBrandId);
  
  // Localized Settings & Payments
  const [currentLocationId, setCurrentLocationId] = useState(null);
  const [localLocation, setLocalLocation] = useState(null);
  const currentLocation = localLocation || contextLocation;
  const { locationPayments, loading: loadingLocPayments, refresh: refreshLocationPayments } = useLocationPayments(currentLocation?.id);
  const checkoutPaymentsLoading = loadingPayments || (currentLocation?.independent_payments && loadingLocPayments);
  const mesa = getTable();

  // Resolve Location from Table
  useEffect(() => {
    const resolveLocation = async () => {
      if (!mesa || !activeBrandId) return;
      try {
        const tableData = await findTableRecord({
          mesa,
          brandId: activeBrandId,
          locationId: null
        });

        if (tableData?.location_id) {
          setCurrentLocationId(tableData.location_id);
          const loc = locations.find(l => l.id === tableData.location_id);
          if (loc) setLocalLocation(loc);
        }
      } catch (err) {
        console.error("Error resolving location:", err);
      }
    };
    resolveLocation();
  }, [mesa, activeBrandId, locations]);

  const activeMethods = useMemo(() => {
    if (currentLocation?.independent_payments) {
      // Return only methods that are active for this location
      // And merge with their localized config
      return locationPayments
        .filter(lp => lp.location_id === currentLocation.id && lp.is_active && lp.payment_method?.is_active)
        .map(lp => ({
          ...lp.payment_method,
          config: lp.config || lp.payment_method.config // Localized config takes priority
        }));
    }
    // Fallback to brand level active methods
    return paymentMethods.filter(m => m.is_active && m.brand_id === activeBrandId);
  }, [paymentMethods, locationPayments, currentLocation, activeBrandId]);

  const transferMethods = useMemo(() => activeMethods.filter(method =>
    ['transfer', 'digital_wallet', 'qr'].includes(method.type) && method.details?.account_number
  ), [activeMethods]);

  const basePaymentTypes = useMemo(() => {
    const types = [];
    const hasCash = activeMethods.some(m => m.type === 'cash' || /efectivo/i.test(m.name || ''));
    const hasTransfer = transferMethods.length > 0;
    const hasCard = activeMethods.some(m => m.type === 'card');

    if (hasCash) {
      types.push({ id: 'cash', label: 'Efectivo', sub: 'Al recibir', icon: 'heroicons:banknotes', color: 'emerald' });
    }
    if (hasTransfer) {
      types.push({ id: 'transfer', label: 'Nequi / Bre-B', sub: 'Transferencia', icon: 'heroicons:device-phone-mobile', color: 'blue' });
    }
    if (hasCard) {
      types.push({ id: 'card', label: 'Datáfono', sub: 'Tarjeta física', icon: 'heroicons:credit-card', color: 'indigo' });
    }

    return types;
  }, [activeMethods, transferMethods]);
  
  const allDBProducts = useMemo(() => getAllProducts(), [getAllProducts]);

  const [includeTip, setIncludeTip] = useState(() => {
    const flow = localStorage.getItem("aa_fulfillment_flow");
    return flow !== "delivery" && flow !== "takeaway";
  });

  const { settings: hookSettings } = useRestaurantSettings(activeBrandId);
  const settings = menuRestaurantSettings || hookSettings;
  const isTipEnabled = settings?.is_service_fee_enabled === true;
  const tipPercentage = settings?.service_fee_percentage || 0;

  const [confirmingClear, setConfirmingClear] = useState(false);
  const [lastSnapshot, setLastSnapshot] = useState(null);
  const confirmBtnRef = useRef(null);
  
  // Track open state of per-item note input
  const [openNoteIndex, setOpenNoteIndex] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fulfillment modes & Business Type
  const fulfillmentModes = useMemo(() => {
    return getFulfillmentModes(settings, currentLocation);
  }, [settings, currentLocation]);

  const isDarkKitchen = fulfillmentModes.operations_model === 'dark_kitchen' || 
    (fulfillmentModes.delivery && !fulfillmentModes.dine_in && !fulfillmentModes.takeaway);

  // Fulfillment states
  const initialMesa = getTable();
  const flowFromStorage = localStorage.getItem("aa_fulfillment_flow");
  const [fulfillmentType, setFulfillmentType] = useState(() => {
    if (initialMesa && fulfillmentModes.dine_in) return 'dine_in';
    if (flowFromStorage && ['dine_in', 'takeaway', 'delivery'].includes(flowFromStorage) && fulfillmentModes[flowFromStorage]) return flowFromStorage;
    if (fulfillmentModes.takeaway) return 'takeaway';
    if (fulfillmentModes.delivery) return 'delivery';
    return 'dine_in';
  });

  // Auto-disable voluntary tip for delivery / takeaway
  useEffect(() => {
    if (fulfillmentType === 'delivery' || fulfillmentType === 'takeaway') {
      setIncludeTip(false);
    } else if (fulfillmentType === 'dine_in') {
      setIncludeTip(true);
    }
  }, [fulfillmentType]);

  // Delivery Address states
  const [deliveryAddress, setDeliveryAddress] = useState(() => {
    return localStorage.getItem("aa_delivery_address") || "";
  });
  const [deliveryLocationInfo, setDeliveryLocationInfo] = useState(null);
  const [deliveryNotes, setDeliveryNotes] = useState(() => {
    return localStorage.getItem("aa_delivery_notes") || "";
  });

  useEffect(() => {
    if (deliveryAddress) localStorage.setItem("aa_delivery_address", deliveryAddress);
  }, [deliveryAddress]);

  useEffect(() => {
    if (deliveryNotes) localStorage.setItem("aa_delivery_notes", deliveryNotes);
  }, [deliveryNotes]);

  // Sync fulfillmentType to storage
  useEffect(() => {
    if (fulfillmentType) {
      localStorage.setItem("aa_fulfillment_flow", fulfillmentType);
    }
  }, [fulfillmentType]);

  const [scheduledTime, setScheduledTime] = useState("");
  const [isScheduled, setIsScheduled] = useState(false);
  const isPOSMode = sessionStorage.getItem("aa_pos_mode") === "true";
  const manualType = sessionStorage.getItem("aa_manual_type");

  const [paymentMethod, setPaymentMethod] = useState("");
  const [customerName, setCustomerName] = useState(() => {
    if (isPOSMode) return "Mostrador";
    return localStorage.getItem("aa_customer_name") || "";
  });
  const [customerPhone, setCustomerPhone] = useState(() => {
    if (isPOSMode) return "0000000";
    return localStorage.getItem("aa_customer_phone") || "";
  });
  const creditEnabled = useCustomerCredit(activeBrandId, customerPhone);
  const availablePaymentTypes = useMemo(() => creditEnabled
    ? [...basePaymentTypes, { id: 'fiado', label: 'Fiado', sub: 'Pago pendiente', icon: 'heroicons:clipboard-document-list', color: 'indigo' }]
    : basePaymentTypes, [basePaymentTypes, creditEnabled]);
  const [customerId, setCustomerId] = useState(null);
  const [showFulfillmentSelector, setShowFulfillmentSelector] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [lastOrderId, setLastOrderId] = useState("");
  const [isPaid, setIsPaid] = useState(false);
  const [whatsappLink, setWhatsappLink] = useState("");
  const [confirmedOrderSnapshot, setConfirmedOrderSnapshot] = useState(null);

  const isLeadRequired = !isPOSMode && (fulfillmentType === 'takeaway' || fulfillmentType === 'delivery' || fulfillmentType === 'scheduled');
  const isAddressRequired = !isPOSMode && fulfillmentType === 'delivery';

  // Coupon / Promo States
  const [appliedCoupon, setAppliedCoupon] = useState(() => {
    try {
      const saved = localStorage.getItem("aa_applied_coupon");
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      // Limpiar cupones obsoletos, no existentes o plantillas de prueba
      if (parsed?.code === 'DOMIGRATIS' || parsed?.code === 'BOKU10' || parsed?.is_default_template) {
        localStorage.removeItem("aa_applied_coupon");
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [couponInput, setCouponInput] = useState("");
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [isCouponAccordionOpen, setIsCouponAccordionOpen] = useState(false);
  const [skipPlanCreditForOrder, setSkipPlanCreditForOrder] = useState(false);
  const [vipMarginCostMap, setVipMarginCostMap] = useState({});

  // Listen to external coupon application (e.g. from banner)
  useEffect(() => {
    const handlePromoEvent = (e) => {
      if (e?.detail) {
        setSkipPlanCreditForOrder(false);
        setAppliedCoupon(prev => {
          if (
            prev?.id === e.detail.id &&
            prev?.code === e.detail.code &&
            prev?.discount_amount === e.detail.discount_amount &&
            prev?.plan_mode === e.detail.plan_mode &&
            prev?.fiado_limit === e.detail.fiado_limit &&
            prev?.pricing_strategy === e.detail.pricing_strategy &&
            prev?.min_profit_cop === e.detail.min_profit_cop &&
            prev?.vip_discount_pct === e.detail.vip_discount_pct &&
            prev?.min_margin_pct === e.detail.min_margin_pct &&
            prev?.wallet_discount_pct === e.detail.wallet_discount_pct &&
            prev?.value === e.detail.value
          ) {
            return prev;
          }
          return e.detail;
        });
      } else {
        setAppliedCoupon(prev => prev ? null : prev);
      }
    };
    window.addEventListener('aa_coupon_applied', handlePromoEvent);
    return () => window.removeEventListener('aa_coupon_applied', handlePromoEvent);
  }, []);

  // 1. Calculate discount for any promotion (con candado anti-trampa para Tiqueteras)
  const calculateDiscountForPromo = useCallback((promo, cartItems, cartTotal) => {
    if (!promo) return 0;

    // CANDADO SEGURIDAD GOOGLE + TIQUETERA / BILLETERA PREPAGA / FIADO VIP:
    if (promo.is_meal_plan) {
      if (!isPlanOwnedByAuthUser(promo, authUser?.email || '').allowed) {
        return 0;
      }
      if (promo.plan_mode === PLAN_MODES.FIADO_TOPE) {
        return evaluateFiadoTopePricing(promo, cartTotal).loyaltyDiscountAmount;
      }
      if (promo.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR) {
        return evaluateFiadoMarginFloorCart(promo, cartItems, vipMarginCostMap).totalDiscount;
      }
      return evaluateMealPlanCartDiscount(promo, cartItems, cartTotal).discountAmount;
    }
    
    // Check minimum order amount
    if (promo.min_order_amount && cartTotal < Number(promo.min_order_amount)) {
      return 0;
    }

    const promoType = promo.type;
    const promoValue = Number(promo.value) || 0;
    const promoTarget = promo.target || 'all';
    const targetIds = Array.isArray(promo.target_ids) ? promo.target_ids : [];

    let applicableBase = cartTotal;

    if (promoTarget === 'category' && targetIds.length > 0) {
      applicableBase = cartItems.reduce((acc, it) => {
        if (targetIds.includes(it.categoryId)) {
          return acc + ((Number(it.unitPrice) || Number(it.price) || 0) * (Number(it.qty) || 1));
        }
        return acc;
      }, 0);
    } else if (promoTarget === 'product' && targetIds.length > 0) {
      applicableBase = cartItems.reduce((acc, it) => {
        const pid = it.productId || it.id;
        if (targetIds.includes(pid)) {
          return acc + ((Number(it.unitPrice) || Number(it.price) || 0) * (Number(it.qty) || 1));
        }
        return acc;
      }, 0);
    }

    if (applicableBase <= 0) return 0;

    if (promoType === 'percentage_discount') {
      return Math.round(applicableBase * (promoValue / 100));
    } else if (promoType === 'fixed_discount') {
      return Math.min(applicableBase, promoValue);
    }
    return 0;
  }, [authUser?.email, vipMarginCostMap]);

  // 2. Identify automatic discount campaign (if any, where code is empty)
  const automaticDiscountPromo = useMemo(() => {
    return (activePromotions || []).find(p => 
      !p.code && 
      (p.type === 'percentage_discount' || p.type === 'fixed_discount') &&
      (!p.min_order_amount || total >= Number(p.min_order_amount))
    ) || null;
  }, [activePromotions, total]);

  // 3. Effective Promo: entered coupon takes precedence over automatic promo
  const mealPlanProgramConfig = useMemo(
    () => getMealPlanProgramConfig(settings),
    [settings]
  );

  const effectivePromo = appliedCoupon || automaticDiscountPromo;

  const mealPlanOwnership = useMemo(() => {
    if (!effectivePromo?.is_meal_plan) return { allowed: true, reason: 'ok' };
    return isPlanOwnedByAuthUser(effectivePromo, authUser?.email || '');
  }, [effectivePromo, authUser?.email]);

  const mealPlanGoogleLocked = Boolean(
    effectivePromo?.is_meal_plan && mealPlanOwnership.reason === 'google_required'
  );

  const mealPlanEmailMismatch = Boolean(
    effectivePromo?.is_meal_plan && mealPlanOwnership.reason === 'email_mismatch'
  );

  const mealPlanSecurityBlocked = mealPlanGoogleLocked || mealPlanEmailMismatch;

  const mealPlanBreakdown = useMemo(() => {
    if (!effectivePromo?.is_meal_plan || mealPlanSecurityBlocked) return null;
    if (
      effectivePromo.plan_mode === PLAN_MODES.FIADO_TOPE ||
      effectivePromo.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR
    ) {
      return null;
    }
    return evaluateMealPlanCartDiscount(effectivePromo, items, total);
  }, [effectivePromo, items, total, mealPlanSecurityBlocked]);

  const fiadoTopeEval = useMemo(() => {
    if (!effectivePromo?.is_meal_plan || mealPlanSecurityBlocked) return null;
    if (effectivePromo.plan_mode !== PLAN_MODES.FIADO_TOPE) return null;
    return evaluateFiadoTopePricing(effectivePromo, total);
  }, [effectivePromo, total, mealPlanSecurityBlocked]);

  useEffect(() => {
    let cancelled = false;
    if (
      !open ||
      !activeBrandId ||
      mealPlanSecurityBlocked ||
      effectivePromo?.plan_mode !== PLAN_MODES.FIADO_MARGIN_FLOOR ||
      !items?.length
    ) {
      return;
    }
    const ids = Array.from(new Set(items.map(it => it.productId || it.id).filter(Boolean)));
    if (ids.length === 0) return;
    supabase
      .from('products')
      .select('id, price, cost, name')
      .eq('brand_id', activeBrandId)
      .in('id', ids)
      .then(({ data, error }) => {
        if (!cancelled && !error && Array.isArray(data)) {
          const map = {};
          data.forEach(p => { map[p.id] = p; });
          setVipMarginCostMap(map);
        }
      });
    return () => { cancelled = true; };
  }, [open, activeBrandId, mealPlanSecurityBlocked, effectivePromo?.plan_mode, items]);

  const fiadoMarginEval = useMemo(() => {
    if (!effectivePromo?.is_meal_plan || mealPlanSecurityBlocked) return null;
    if (effectivePromo.plan_mode !== PLAN_MODES.FIADO_MARGIN_FLOOR) return null;
    return evaluateFiadoMarginFloorCart(effectivePromo, items, vipMarginCostMap);
  }, [effectivePromo, items, vipMarginCostMap, mealPlanSecurityBlocked]);

  // 4. Discount amount
  const discountAmount = useMemo(() => {
    return calculateDiscountForPromo(effectivePromo, items, total);
  }, [effectivePromo, calculateDiscountForPromo, items, total]);

  const availableCouponPromos = useMemo(() => {
    const pendingPauseCode = getPendingPauseCoupon(activeBrandId);
    return (activePromotions || []).filter(p => {
      if (!p.code || !p.is_active) return false;
      const codeUpper = p.code.trim().toUpperCase();
      if (hasDeviceUsedCoupon(codeUpper, activeBrandId)) return false;
      // Solo sugerir públicamente si tiene show_banner=true O si este dispositivo reclamó el cupón durante la pausa
      return Boolean(p.show_banner) || (pendingPauseCode && codeUpper === pendingPauseCode);
    });
  }, [activePromotions, activeBrandId]);

  const activeMemberPlanSession = useMemo(() => {
    if (!activeBrandId) return null;
    const configuredPlans = getConfiguredMealPlans(settings);
    return getActiveMemberSession(activeBrandId, configuredPlans, authUser?.email || '');
  }, [activeBrandId, settings, open, authUser?.email]);

  // Si el dispositivo tiene un Plan VIP activo (Tiquetera / Recarga / Fiado VIP) o guardó un cupón durante la pausa, sincronizar al abrir el carrito
  useEffect(() => {
    if (!open || !activeBrandId) return;

    if (activeMemberPlanSession) {
      if (!customerName && activeMemberPlanSession.customer_name) setCustomerName(activeMemberPlanSession.customer_name);
      if (!customerPhone && activeMemberPlanSession.customer_phone) setCustomerPhone(activeMemberPlanSession.customer_phone);
      if (!deliveryAddress && activeMemberPlanSession.default_address) setDeliveryAddress(activeMemberPlanSession.default_address);
      if (!deliveryNotes && (activeMemberPlanSession.default_time || activeMemberPlanSession.dietary_notes)) {
        const parts = [];
        if (activeMemberPlanSession.default_time) parts.push(`Hora programada: ${activeMemberPlanSession.default_time}`);
        if (activeMemberPlanSession.dietary_notes) parts.push(activeMemberPlanSession.dietary_notes);
        setDeliveryNotes(parts.join(' • '));
      }
      if (!skipPlanCreditForOrder && (!appliedCoupon || appliedCoupon.is_meal_plan)) {
        const planPromo = buildPlanPromoObject(activeMemberPlanSession, mealPlanProgramConfig);
        if (planPromo) {
          const isDifferent =
            !appliedCoupon ||
            appliedCoupon.id !== planPromo.id ||
            appliedCoupon.code !== planPromo.code ||
            appliedCoupon.plan_mode !== planPromo.plan_mode ||
            appliedCoupon.fiado_limit !== planPromo.fiado_limit ||
            appliedCoupon.pricing_strategy !== planPromo.pricing_strategy ||
            appliedCoupon.min_profit_cop !== planPromo.min_profit_cop ||
            appliedCoupon.vip_discount_pct !== planPromo.vip_discount_pct ||
            appliedCoupon.min_margin_pct !== planPromo.min_margin_pct ||
            appliedCoupon.wallet_discount_pct !== planPromo.wallet_discount_pct ||
            appliedCoupon.value !== planPromo.value;
          if (isDifferent) {
            setAppliedCoupon(planPromo);
            localStorage.setItem("aa_applied_coupon", JSON.stringify(planPromo));
          }
        }
      }
      return;
    }

    // Si ya no tiene plan activo pero quedó un cupón de plan viejo pegado en localStorage, limpiarlo
    if (appliedCoupon?.is_meal_plan) {
      setAppliedCoupon(null);
      localStorage.removeItem("aa_applied_coupon");
      return;
    }

    if (appliedCoupon) return;
    const pendingCode = getPendingPauseCoupon(activeBrandId);
    if (pendingCode && !hasDeviceUsedCoupon(pendingCode, activeBrandId)) {
      const matched = (activePromotions || []).find(p => p.code && p.code.trim().toUpperCase() === pendingCode);
      if (matched && (!matched.min_order_amount || total >= Number(matched.min_order_amount))) {
        setAppliedCoupon(matched);
        localStorage.setItem("aa_applied_coupon", JSON.stringify(matched));
      }
    }
  }, [open, activeBrandId, activeMemberPlanSession, skipPlanCreditForOrder, appliedCoupon, activePromotions, total]);

  // Order Totals
  const packagingFeeTotal = items.reduce((acc, it) => acc + ((Number(it.packaging_fee) || 0) * (Number(it.qty) || 1)), 0);
  const serviceFeeAmount = (isTipEnabled && includeTip) ? Math.round(Math.max(0, total - discountAmount) * (tipPercentage / 100)) : 0;
  const isMealPlanDeliveryCovered = Boolean(
    effectivePromo?.is_meal_plan && effectivePromo?.includes_delivery && discountAmount > 0
  );
  const isFreeDeliveryPromoActive = useMemo(() => {
    if (isMealPlanDeliveryCovered) {
      return true;
    }
    if (freeDeliveryPromo && (!freeDeliveryPromo.min_order_amount || total >= Number(freeDeliveryPromo.min_order_amount))) {
      return true;
    }
    if (effectivePromo && !effectivePromo.is_meal_plan && (effectivePromo.type === 'free_delivery' || effectivePromo.target === 'delivery')) {
      if (!effectivePromo.min_order_amount || total >= Number(effectivePromo.min_order_amount)) {
        return true;
      }
    }
    if (currentLocation?.free_delivery_threshold > 0 && total >= Number(currentLocation.free_delivery_threshold)) {
      return true;
    }
    return false;
  }, [isMealPlanDeliveryCovered, freeDeliveryPromo, effectivePromo, currentLocation, total]);

  const selectedDeliveryPin = deliveryLocationInfo?.locationId === currentLocation?.id && deliveryLocationInfo?.address === deliveryAddress
    ? deliveryLocationInfo.coords : null;
  const deliveryCoverage = checkDeliveryCoverage(currentLocation, selectedDeliveryPin);
  const deliveryLimitMeters = deliveryCoverageLimitMeters(currentLocation);
  const dynamicDelivery = hasActiveDeliveryRules(currentLocation);
  const dynamicDeliveryQuote = quoteDeliveryFromPins(currentLocation,
    deliveryLocationInfo?.locationId === currentLocation?.id && deliveryLocationInfo?.address === deliveryAddress && deliveryLocationInfo?.ready
      ? deliveryLocationInfo.coords : null, total);

  const deliveryFee = useMemo(() => {
    if (fulfillmentType !== 'delivery') return 0;
    if (dynamicDelivery && !dynamicDeliveryQuote.ready) return 0;
    // Si el cliente está añadiendo productos a un pedido en curso, el flete ya está cubierto
    if (typeof window !== 'undefined' && sessionStorage.getItem('aa_append_to_order_id')) {
      return 0;
    }
    // Solo cubrir el domicilio por Tiquetera si está redimiendo 1 almuerzo del plan (discountAmount > 0) y su plan incluye domicilio
    if (effectivePromo?.is_meal_plan && discountAmount > 0) {
      if (effectivePromo.includes_delivery) return 0;
      if (effectivePromo.delivery_fee_override !== undefined && effectivePromo.delivery_fee_override !== null) {
        return Number(effectivePromo.delivery_fee_override);
      }
    }
    // Si hay una campaña de Domicilio Gratis activa y cumple el monto mínimo
    if (freeDeliveryPromo && (!freeDeliveryPromo.min_order_amount || total >= Number(freeDeliveryPromo.min_order_amount))) {
      return 0;
    }
    // Si el cupón aplicado otorga envío gratis
    if (effectivePromo && (effectivePromo.type === 'free_delivery' || effectivePromo.target === 'delivery')) {
      if (!effectivePromo.min_order_amount || total >= Number(effectivePromo.min_order_amount)) {
        return 0;
      }
    }
    if (dynamicDelivery) return dynamicDeliveryQuote.fee;
    if (deliveryLocationInfo && typeof deliveryLocationInfo.fee === 'number') {
      return deliveryLocationInfo.fee;
    }
    return Number(currentLocation?.delivery_fee) || 0;
  }, [fulfillmentType, deliveryLocationInfo, currentLocation, freeDeliveryPromo, effectivePromo, total, dynamicDelivery, dynamicDeliveryQuote.ready, dynamicDeliveryQuote.fee]);

  const finalTotal = useMemo(() => {
    const delivery = fulfillmentType === 'delivery' ? deliveryFee : 0;
    const packaging = (fulfillmentType === 'takeaway' || fulfillmentType === 'delivery') ? packagingFeeTotal : 0;
    const subtotalAfterDiscount = Math.max(0, total - discountAmount);
    const fiadoSurcharge = fiadoTopeEval?.surchargeAmount || 0;
    return subtotalAfterDiscount + fiadoSurcharge + delivery + packaging + serviceFeeAmount;
  }, [fulfillmentType, total, discountAmount, fiadoTopeEval?.surchargeAmount, deliveryFee, packagingFeeTotal, serviceFeeAmount]);

  const handleApplyCoupon = async (codeToApply) => {
    const rawCode = (typeof codeToApply === 'string' ? codeToApply : couponInput).trim();
    if (!rawCode) {
      toast.error('Por favor escribe un código de cupón');
      return;
    }
    const cleanCode = rawCode.toUpperCase();
    setIsApplyingCoupon(true);

    try {
      // 0. Verificar primero si corresponde a un Plan Tiquetera BOKU Fit (por código o celular)
      const configuredPlans = getConfiguredMealPlans(settings);
      const matchedMealPlan = findSubscriberPlan(configuredPlans, {
        code: cleanCode,
        phone: cleanCode
      });

      if (matchedMealPlan) {
        const ownership = await verifyPlanPhoneOwnershipForAuthUser(
          supabase,
          activeBrandId,
          matchedMealPlan,
          authUser
        );
        if (!ownership.allowed) {
          if (ownership.reason === 'google_required') {
            toast.error('Por seguridad, inicia sesión con Google primero para aplicar tu Plan VIP.');
          } else {
            toast.error('Este Plan VIP pertenece a otra cuenta de Google.');
          }
          return;
        }
        const usageRes = await fetchPlanUsage(supabase, activeBrandId, matchedMealPlan);
        const mode = matchedMealPlan.plan_mode || PLAN_MODES.CREDITS;
        if (mode === PLAN_MODES.CREDITS && usageRes.remainingCredits <= 0) {
          toast.error(`Tu Plan Tiquetera (${matchedMealPlan.code}) ya agotó sus ${usageRes.totalCredits} créditos. ¡Contáctanos para renovarlo!`);
          return;
        }
        saveActiveMemberSession(activeBrandId, matchedMealPlan);
        const planPromo = buildPlanPromoObject(matchedMealPlan, mealPlanProgramConfig, usageRes);
        setAppliedCoupon(planPromo);
        localStorage.setItem("aa_applied_coupon", JSON.stringify(planPromo));
        if (matchedMealPlan.customer_name) setCustomerName(matchedMealPlan.customer_name);
        if (matchedMealPlan.customer_phone) setCustomerPhone(matchedMealPlan.customer_phone);
        if (matchedMealPlan.default_address) setDeliveryAddress(matchedMealPlan.default_address);
        setCouponInput("");
        setIsCouponAccordionOpen(false);
        toast.success(`🥗 ¡Tiquetera ${matchedMealPlan.code} aplicada! (${usageRes.remainingCredits} créditos disponibles)`);
        return;
      }

      // Candado 1: Verificar si este dispositivo ya usó este cupón
      if (hasDeviceUsedCoupon(cleanCode, activeBrandId)) {
        toast.error(`Ya utilizaste el cupón "${cleanCode}" en este dispositivo (máximo 1 uso por persona).`);
        return;
      }

      let promo = (activePromotions || []).find(p => 
        p.code && p.code.trim().toUpperCase() === cleanCode
      );

      if (!promo && activeBrandId) {
        const { data: dbPromo } = await supabase
          .from('promotions')
          .select('*')
          .eq('brand_id', activeBrandId)
          .ilike('code', cleanCode)
          .eq('is_active', true)
          .maybeSingle();

        if (dbPromo) {
          const now = new Date();
          const validDate = (!dbPromo.start_date || new Date(dbPromo.start_date) <= now) &&
                            (!dbPromo.end_date || new Date(dbPromo.end_date) >= now);
          const validLocation = !dbPromo.location_id || !currentLocation?.id || dbPromo.location_id === currentLocation.id;
          if (validDate && validLocation) {
            promo = dbPromo;
          }
        }
      }

      if (!promo) {
        toast.error(`El cupón "${cleanCode}" no es válido o ha expirado`);
        return;
      }

      // Candado 2: Si es un cupón exclusivo de Tienda en Pausa (ej. VOLVER10), verificar sello de huella del dispositivo
      if (promo.coupon_scope === 'pause_only' || cleanCode === 'VOLVER10') {
        if (!hasValidPauseClaim(cleanCode, activeBrandId)) {
          toast.error(`El cupón "${cleanCode}" solo se activa en dispositivos que visitaron el menú mientras la cocina estaba en pausa.`);
          return;
        }
      }

      // Candado 3: Si es un cupón exclusivo de Recuperación CRM (ej. DISCULPABOKU), verificar sello o pedido cancelado
      if (promo.coupon_scope === 'crm_recovery' || cleanCode === 'DISCULPABOKU') {
        const hasStamp = hasCrmRecoveryStamp(activeBrandId);
        let hasCancelledInDb = false;
        const phoneDigits = (customerPhone || '').replace(/\D/g, '').slice(-10);

        if (!hasStamp && phoneDigits.length >= 7 && activeBrandId) {
          const { data: cancelledOrders } = await supabase
            .from('orders')
            .select('id')
            .eq('brand_id', activeBrandId)
            .eq('status', 'cancelled')
            .ilike('customer_phone', `%${phoneDigits}%`)
            .limit(1);
          hasCancelledInDb = Boolean(cancelledOrders && cancelledOrders.length > 0);
        }

        if (!hasStamp && !hasCancelledInDb) {
          if (phoneDigits.length < 7) {
            toast.error('Ingresa primero tu número de celular arriba para validar tu cupón de compensación.');
          } else {
            toast.error(`El cupón "${cleanCode}" es exclusivo de compensación para clientes con pedidos cancelados.`);
          }
          return;
        }
      }

      // Candado 4: Si ya ingresó su teléfono, verificar en base de datos que ese teléfono no haya usado ya este cupón
      const phoneDigitsCheck = (customerPhone || '').replace(/\D/g, '').slice(-10);
      if (phoneDigitsCheck.length >= 7 && activeBrandId) {
        const { data: prevUsedOrders } = await supabase
          .from('orders')
          .select('id')
          .eq('brand_id', activeBrandId)
          .neq('status', 'cancelled')
          .ilike('customer_phone', `%${phoneDigitsCheck}%`)
          .ilike('discount_reason', `%${cleanCode}%`)
          .limit(1);

        if (prevUsedOrders && prevUsedOrders.length > 0) {
          toast.error(`Este número de teléfono ya redimió el cupón "${cleanCode}" en un pedido anterior.`);
          return;
        }
      }

      if (promo.min_order_amount && total < Number(promo.min_order_amount)) {
        toast.error(`Este cupón requiere un pedido mínimo de ${formatCOP(promo.min_order_amount)}`);
        return;
      }

      if (promo.target === 'category' || promo.target === 'product') {
        const targetIds = Array.isArray(promo.target_ids) ? promo.target_ids : [];
        const hasMatchingItem = items.some(it => {
          if (promo.target === 'category') return targetIds.includes(it.categoryId);
          return targetIds.includes(it.productId || it.id);
        });

        if (!hasMatchingItem) {
          toast.error('Este cupón aplica únicamente para platos o categorías específicas');
          return;
        }
      }

      setAppliedCoupon(promo);
      localStorage.setItem("aa_applied_coupon", JSON.stringify(promo));
      setCouponInput("");
      setIsCouponAccordionOpen(false);
      toast.success(`¡Cupón "${cleanCode}" aplicado con éxito! 🎉`);
    } catch (err) {
      console.error('Error aplicando cupón:', err);
      toast.error('Error al validar el cupón');
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    const wasMealPlan = Boolean(appliedCoupon?.is_meal_plan);
    setAppliedCoupon(null);
    localStorage.removeItem("aa_applied_coupon");
    if (wasMealPlan) {
      setSkipPlanCreditForOrder(true);
      toast.success("No se descontará crédito de tu tiquetera en este pedido.");
    } else {
      toast.success("Cupón removido");
    }
  };

  const handleRestoreMealPlanCredit = () => {
    if (!activeMemberPlanSession) return;
    const planPromo = buildPlanPromoObject(activeMemberPlanSession);
    if (planPromo) {
      setSkipPlanCreditForOrder(false);
      setAppliedCoupon(planPromo);
      localStorage.setItem("aa_applied_coupon", JSON.stringify(planPromo));
      toast.success(`🎟️ Tiquetera #${activeMemberPlanSession.code} reactivada para este pedido.`);
    }
  };

  // Customer Payment States (Delivery / Takeaway)
  const [customerPaymentType, setCustomerPaymentType] = useState(() => {
    return localStorage.getItem("aa_payment_type") || "cash";
  });
  const [cashTenderedType, setCashTenderedType] = useState("exact"); // 'exact' | '50000' | '100000' | 'custom'
  const [customCashAmount, setCustomCashAmount] = useState("");

  useEffect(() => {
    if (customerPaymentType) localStorage.setItem("aa_payment_type", customerPaymentType);
  }, [customerPaymentType]);

  // Auto-sync customerPaymentType with available active methods
  useEffect(() => {
    if (availablePaymentTypes && availablePaymentTypes.length > 0) {
      const isAvailable = availablePaymentTypes.some(t => t.id === customerPaymentType);
      if (!isAvailable) {
        setCustomerPaymentType(availablePaymentTypes[0].id);
      }
    }
  }, [availablePaymentTypes, customerPaymentType]);

  const effectiveCashAmount = useMemo(() => {
    if (cashTenderedType === 'exact') return finalTotal;
    if (cashTenderedType === 'custom') return Number(customCashAmount) || 0;
    return Number(cashTenderedType) || finalTotal;
  }, [cashTenderedType, customCashAmount, finalTotal]);

  const cashChange = useMemo(() => {
    if (customerPaymentType !== 'cash') return 0;
    return Math.max(0, effectiveCashAmount - finalTotal);
  }, [customerPaymentType, effectiveCashAmount, finalTotal]);

  const isCashAmountValid = useMemo(() => {
    if (customerPaymentType !== 'cash') return true;
    if (cashTenderedType === 'exact') return true;
    return effectiveCashAmount >= finalTotal;
  }, [customerPaymentType, cashTenderedType, effectiveCashAmount, finalTotal]);

  const productsMap = useMemo(() => {
    const map = new Map();
    (allDBProducts || []).forEach(p => {
      if (p.id) map.set(String(p.id), p);
    });
    return map;
  }, [allDBProducts]);

  const restrictedCartItems = useMemo(() => {
    if (isPOSMode) return [];
    return items.filter(it => {
      const prod = productsMap.get(String(it.productId || it.id));
      return prod?.is_schedule_available === false;
    });
  }, [items, productsMap, isPOSMode]);

  const hasRestrictedItems = restrictedCartItems.length > 0;

  const canScheduleWhileClosed = !isPOSMode && storeStatusInfo?.isScheduleClosed && (fulfillmentModes.scheduled || hasRestrictedItems);
  const requiresScheduledOrder = !isPOSMode && (hasRestrictedItems || canScheduleWhileClosed);
  const blockedByStore = !isPOSMode && storeStatusInfo && !storeStatusInfo.isOpen && !canScheduleWhileClosed;
  const schedulingProducts = useMemo(() => items.map(it => productsMap.get(String(it.productId || it.id))).filter(Boolean),[items,productsMap]);
  const preorderScheduleConfig = useMemo(() => {
    const quickSlots = scheduledServiceSlots({hours:businessHours,locationId:currentLocationId,products:schedulingProducts});
    return {quickSlots,minScheduleLabel:quickSlots[0]?.label || 'Elige un horario de atención'};
  },[businessHours,currentLocationId,schedulingProducts]);
  useEffect(() => {
    if (!requiresScheduledOrder) return;
    if (!isScheduled) setIsScheduled(true);
    if (!scheduledTime && preorderScheduleConfig.quickSlots.length) setScheduledTime(preorderScheduleConfig.quickSlots[0].value);
  },[requiresScheduledOrder,isScheduled,scheduledTime,preorderScheduleConfig]);
  const paymentMethodSummary = useMemo(() => {
    if (isPOSMode) {
      return isPaid ? (paymentMethod || 'Pagado en caja') : 'Pendiente en caja';
    }
    if (customerPaymentType === 'cash') {
      if (cashTenderedType === 'exact' || effectiveCashAmount === finalTotal) {
        return `Efectivo (Pago exacto: ${formatCOP(finalTotal)})`;
      }
      return `Efectivo (Paga con: ${formatCOP(effectiveCashAmount)} - Cambio: ${formatCOP(cashChange)})`;
    }
    if (customerPaymentType === 'transfer') {
      const primary = transferMethods[0];
      return primary ? `Transferencia ${primary.name} (${primary.details.account_number})` : 'Por acordar';
    }
    if (customerPaymentType === 'fiado') return 'fiado';
    if (customerPaymentType === 'card') {
      return 'Datáfono contra entrega';
    }
    return 'Por acordar';
  }, [isPOSMode, isPaid, paymentMethod, customerPaymentType, cashTenderedType, effectiveCashAmount, finalTotal, cashChange, transferMethods]);

  const isLeadValid = !isLeadRequired || (
    Boolean(customerName?.trim()) && 
    Boolean(customerPhone?.trim()) && 
    (!isAddressRequired || Boolean(deliveryAddress?.trim())) &&
    isCashAmountValid &&
    availablePaymentTypes.some(type => type.id === customerPaymentType) &&
    (!isAddressRequired || (deliveryCoverage.ready && (!dynamicDelivery || dynamicDeliveryQuote.ready)))
  );

  const checkoutBlockers = isLeadRequired ? [
    !customerName?.trim() && 'Escribe tu nombre.',
    !customerPhone?.trim() && 'Escribe tu celular o WhatsApp.',
    isAddressRequired && !deliveryAddress?.trim() && 'Escribe la dirección de entrega.',
    isAddressRequired && !deliveryCoverage.ready && deliveryCoverage.message,
    isAddressRequired && deliveryCoverage.ready && dynamicDelivery && !dynamicDeliveryQuote.ready && dynamicDeliveryQuote.message,
    !isCashAmountValid && 'El valor con el que pagas debe cubrir el total del pedido. Puedes elegir pago exacto.',
    !availablePaymentTypes.some(type => type.id === customerPaymentType) && (
      checkoutPaymentsLoading ? 'Estamos cargando los medios de pago.' :
      availablePaymentTypes.length ? 'Selecciona un medio de pago.' : 'No se pudieron obtener medios de pago disponibles para esta sede. Intenta volver a abrir el pedido.'
    ),
  ].filter(Boolean) : [];

  // Track cart_open in analytics
  useEffect(() => {
    if (open && activeBrandId) {
      try {
        trackAnalyticsEvent('cart_open', {
          brandId: activeBrandId,
          itemsCount: items?.length || 0,
          total: finalTotal || 0,
        });
      } catch {}
    }
  }, [open, activeBrandId]);

  // Si estamos en POS y es manual (Takeaway/Delivery), forzamos el tipo
  useEffect(() => {
    const flowFromStorage = localStorage.getItem("aa_fulfillment_flow");

    if (isPOSMode && manualType) {
      setFulfillmentType(manualType);
    } else if (flowFromStorage && ['takeaway', 'delivery'].includes(flowFromStorage) && fulfillmentModes[flowFromStorage]) {
      setFulfillmentType(flowFromStorage);

    } else if (initialMesa && fulfillmentModes.dine_in) {
      setFulfillmentType('dine_in');
    } else if (flowFromStorage && ['dine_in', 'takeaway', 'delivery'].includes(flowFromStorage) && fulfillmentModes[flowFromStorage]) {
      setFulfillmentType(flowFromStorage);
    } else if (fulfillmentModes.takeaway) {
      setFulfillmentType('takeaway');
    } else if (fulfillmentModes.delivery) {
      setFulfillmentType('delivery');
    }

    // Load customer from session if set by Admin (Waiter)
    const storedCustomer = sessionStorage.getItem("aa_current_customer");
    if (storedCustomer) {
      try {
        const c = JSON.parse(storedCustomer);
        setCustomerName(c.name || "");
        setCustomerPhone(c.phone || "");
        setCustomerId(c.id || null);
      } catch (e) {
        console.error("Error parsing stored customer:", e);
      }
    }
  }, [isPOSMode, manualType, initialMesa, open, isDarkKitchen, fulfillmentModes]);

  useEffect(() => {
    if (activeMethods.length > 0 && !paymentMethod) {
      setPaymentMethod(activeMethods[0].id);
    }
  }, [activeMethods, paymentMethod]);

  // --- UPSELLING LOGIC (CAMINO C: HÍBRIDO, EQUITATIVO Y BALANCEADO) ---
  const upsellProducts = useMemo(() => {
    if (!open || !items || items.length === 0) return [];
    
    const allProds = typeof getAllProducts === 'function' ? getAllProducts() : [];
    if (!allProds || allProds.length === 0) return [];

    const cartIds = new Set(items.map(it => it.productId || it.id));
    const cartProducts = allProds.filter(p => cartIds.has(p.id));

    const candidateIds = [];
    const addedCandidateIds = new Set();

    const addCandidate = (id) => {
      if (id && !cartIds.has(id) && !addedCandidateIds.has(id)) {
        const prod = allProds.find(p => p.id === id);
        if (prod && prod.is_active !== false) {
          candidateIds.push(id);
          addedCandidateIds.add(id);
          return true;
        }
      }
      return false;
    };

    // 1. Prioridad Máxima: Round-Robin equitativo entre todos los platos del carrito
    // En lugar de tomar 3 del primer plato y 0 del segundo, tomamos 1 de cada plato por ronda
    const dishPairingLists = cartProducts.map(prod => {
      const specificIds = prod.config_options?.upsell_product_ids || prod.config_options?.upsell_ids;
      return Array.isArray(specificIds) ? specificIds.filter(id => !cartIds.has(id)) : [];
    }).filter(list => list.length > 0);

    const maxRounds = 3;
    for (let round = 0; round < maxRounds && candidateIds.length < 5; round++) {
      dishPairingLists.forEach(list => {
        if (candidateIds.length < 5 && list[round]) {
          addCandidate(list[round]);
        }
      });
    }

    // 2. Balance de Categorías: Si aún no alcanzamos 4-5 opciones, complementar inteligentemente
    if (candidateIds.length < 4) {
      const candidateProds = candidateIds.map(id => allProds.find(p => p.id === id)).filter(Boolean);
      const hasDrinksInCart = cartProducts.some(p => p.categorySlug === 'bebidas' || p.category_id === 'c0000002-0000-4000-a000-000000000002');
      const hasColdDrinkSuggested = candidateProds.some(p => p.subcategory?.includes('Autor') || p.subcategory?.includes('Tés') || p.subcategory?.includes('Gaseosas'));
      const hasHotDrinkSuggested = candidateProds.some(p => p.subcategory?.includes('Cafetería'));
      const hasSnackSuggested = candidateProds.some(p => p.categorySlug === 'boku-snacks');

      // Siempre ofrecer al menos una bebida fría refrescante de autor si no está en el carrito
      if (!hasDrinksInCart && !hasColdDrinkSuggested) {
        addCandidate('b0000b01-0000-4000-a000-000000000005'); // Soda Té Pop Frutos Rojos
        addCandidate('b0000b01-0000-4000-a000-000000000001'); // Bruma Cold Brew
        addCandidate('b0000006-0000-4000-a000-000000000006'); // Mr Tea
      }

      // Si no hay snack/entrada sugerida y hay comida, ofrecer snack crocante o postre dulce
      if (!hasSnackSuggested) {
        addCandidate('b0000f40-0000-4000-a000-000000000001'); // Mousse de Chocolate & Aguacate
        addCandidate('b0000f30-0000-4000-a000-000000000001'); // Empanaditas BOKU x3
        addCandidate('b0000f40-0000-4000-a000-000000000002'); // Trufas Fit x3
        addCandidate('b0000f30-0000-4000-a000-000000000004'); // Hummus con Pita
      }

      // Si hay desayuno o mañana, y no hay café sugerido, sugerir café americano
      const hasBreakfast = cartProducts.some(p => p.categorySlug === 'boku-desayunos-brunch');
      if (hasBreakfast && !hasHotDrinkSuggested) {
        addCandidate('b0000b01-0000-4000-a000-000000000009'); // Café Americano Filtrado
      }
    }

    // 3. Respaldo general: Productos marcados con is_upsell = true
    if (candidateIds.length < 4) {
      allProds
        .filter(p => p.is_upsell === true && p.is_active !== false)
        .forEach(p => addCandidate(p.id));
    }

    // Retornamos hasta 4 o 5 opciones balanceadas para el slider horizontal
    return candidateIds
      .slice(0, 5)
      .map(id => allProds.find(p => p.id === id))
      .filter(Boolean);
  }, [items, open, getAllProducts]);

  const handleAddUpsell = (product) => {
    // Si el producto requiere seleccionar modificadores (ej. tipo de leche), abrimos el modal de personalización
    if (Array.isArray(product.modifier_groups) && product.modifier_groups.length > 0) {
      window.dispatchEvent(new CustomEvent("aa:quickview", { detail: { productId: product.id, ...product } }));
      return;
    }

    addItem({
      id: product.id,
      productId: product.id,
      name: product.name,
      price: product.price,
      image: product.image,
      image_url: product.image_url || product.image,
      packaging_fee: product.packaging_fee || 0,
      qty: 1,
      options: {}
    });
    toast.success(`${product.name} agregado al pedido.`);
  };
  // -------------------------

  const handleConfirmOrder = async (e) => {
    e.preventDefault();
    if (isSubmitting || !items.length) return;
    if (!isLeadValid) {
      toast.error(checkoutBlockers[0] || 'Revisa los datos de contacto y el medio de pago para continuar.');
      return;
    }

    // 0. Validate Business Hours (Skip for POS mode)
    if (!isPOSMode) {
      // Filter hours for current location or global (location_id is null)
      const relevantHours = businessHours.filter(h => 
        !h.location_id || (currentLocationId && h.location_id === currentLocationId)
      );
      
      const { isOpen, message } = isRestaurantOpen(relevantHours, menuBrand?.config);
      if ((!isOpen && (!isScheduled || storeStatusInfo?.isManualPause)) || (requiresScheduledOrder && !isScheduled)) {
        toast.error(message || "Lo sentimos, el restaurante está cerrado en este momento.");
        setIsSubmitting(false);
        return;
      }

      if (isScheduled) {
        const schedulingError = scheduledServiceError(scheduledTime,{hours:businessHours,locationId:currentLocationId,products:schedulingProducts});
        if (schedulingError) { toast.error(schedulingError); setShowFulfillmentSelector(true); return; }
      }
      // 0.05 Re-validate Coupon Security or Meal Plan Credits at Submit Time
      if (effectivePromo?.is_meal_plan && discountAmount > 0) {
        const configuredPlans = getConfiguredMealPlans(settings);
        const matchedMealPlan = findSubscriberPlan(configuredPlans, { code: effectivePromo.code }) || effectivePromo;
        const usageRes = await fetchPlanUsage(supabase, activeBrandId, matchedMealPlan);
        if (usageRes.remainingCredits <= 0) {
          toast.error(`Tu Plan Tiquetera (${effectivePromo.code}) ya no tiene créditos disponibles.`);
          setAppliedCoupon(null);
          localStorage.removeItem("aa_applied_coupon");
          setIsSubmitting(false);
          return;
        }
        if (usageRes.usedTodayCount >= 1) {
          toast.error(`Ya redimiste tu almuerzo del plan de hoy (máx. 1 crédito personal por día). Puedes pedir a precio normal.`);
          setAppliedCoupon(null);
          setSkipPlanCreditForOrder(true);
          localStorage.removeItem("aa_applied_coupon");
          setIsSubmitting(false);
          return;
        }
      } else if (effectivePromo?.code && !effectivePromo?.is_meal_plan) {
        const cleanCode = effectivePromo.code.trim().toUpperCase();
        if (hasDeviceUsedCoupon(cleanCode, activeBrandId)) {
          toast.error(`El cupón ${cleanCode} ya fue redimido desde este dispositivo.`);
          setAppliedCoupon(null);
          localStorage.removeItem("aa_applied_coupon");
          setIsSubmitting(false);
          return;
        }
        if (cleanCode === 'VOLVER10' || effectivePromo.coupon_scope === 'pause_only') {
          if (!hasValidPauseClaim(activeBrandId, cleanCode)) {
            toast.error("El cupón VOLVER10 es exclusivo para clientes que visitaron durante una pausa operativa.");
            setAppliedCoupon(null);
            localStorage.removeItem("aa_applied_coupon");
            setIsSubmitting(false);
            return;
          }
        }
        const cleanPhoneDigits = (customerPhone || '').replace(/\D/g, '').slice(-10);
        if (cleanPhoneDigits.length >= 7) {
          try {
            const { data: prevUsed } = await supabase
              .from('orders')
              .select('id, status')
              .eq('brand_id', activeBrandId)
              .ilike('customer_phone', `%${cleanPhoneDigits}`)
              .ilike('discount_reason', `%${cleanCode}%`)
              .neq('status', 'cancelled')
              .limit(1);
            if (prevUsed && prevUsed.length > 0) {
              toast.error(`El número ${cleanPhoneDigits} ya redimió el cupón ${cleanCode} anteriormente.`);
              setAppliedCoupon(null);
              localStorage.removeItem("aa_applied_coupon");
              setIsSubmitting(false);
              return;
            }
          } catch (err) {
            console.warn('Error checking coupon phone usage on submit:', err);
          }
        }
        if (cleanCode === 'DISCULPABOKU' || effectivePromo.coupon_scope === 'crm_recovery') {
          let isAuthorizedCrm = hasCrmRecoveryStamp(activeBrandId);
          if (!isAuthorizedCrm && cleanPhoneDigits.length >= 7) {
            try {
              const { data: cancelledOrders } = await supabase
                .from('orders')
                .select('id')
                .eq('brand_id', activeBrandId)
                .eq('status', 'cancelled')
                .ilike('customer_phone', `%${cleanPhoneDigits}`)
                .limit(1);
              if (cancelledOrders && cancelledOrders.length > 0) {
                isAuthorizedCrm = true;
              }
            } catch (err) {
              console.warn('Error checking CRM recovery on submit:', err);
            }
          }
          if (!isAuthorizedCrm) {
            toast.error("El cupón DISCULPABOKU es exclusivo para clientes con una orden previa cancelada.");
            setAppliedCoupon(null);
            localStorage.removeItem("aa_applied_coupon");
            setIsSubmitting(false);
            return;
          }
        }
      }
    }

    // 0.1 Validate Order Limit (Skip for POS mode)
    if (!isWithinOrderLimit && !isPOSMode) {
      toast.error("El restaurante ha alcanzado su límite de pedidos por este mes. Por favor, intenta de nuevo más tarde.");
      setIsSubmitting(false);
      return;
    }

    // 0.2 Validate Category Schedule (Skip for POS mode; allow if scheduled for a valid future time)
    if (!isPOSMode && hasRestrictedItems) {
      if (!isScheduled || !scheduledOrderTimestamp(scheduledTime)) {
        setShowFulfillmentSelector(true);
        setIsScheduled(true);
        if (!scheduledTime && preorderScheduleConfig.quickSlots.length > 0) {
          setScheduledTime(preorderScheduleConfig.quickSlots[0].value);
        }
        toast.error(`Elige la hora programada (${preorderScheduleConfig.minScheduleLabel || 'horario de salida'}) para confirmar tu pedido.`);
        setIsSubmitting(false);
        return;
      }

      // Check that the scheduled time respects available_from of restricted items
      const schedParts = scheduledTime.split('T');
      const schedTimeStr = schedParts[1] || '12:00';
      const [schedH, schedM] = schedTimeStr.split(':').map(Number);
      const schedTotalMins = (schedH || 0) * 60 + (schedM || 0);

      for (const it of restrictedCartItems) {
        const prod = productsMap.get(String(it.productId || it.id));
        const info = prod?.schedule_info;
        if (info?.available_from) {
          const [fromH, fromM] = String(info.available_from).split(':').map(Number);
          const fromTotalMins = (fromH || 0) * 60 + (fromM || 0);
          if (schedTotalMins < fromTotalMins) {
            toast.error(`${it.name} sale a partir de las ${info.from12 || info.available_from.slice(0, 5)}. Elige una hora desde las ${info.from12 || info.available_from.slice(0, 5)} en adelante.`);
            setIsSubmitting(false);
            return;
          }
        }
      }
    }

    if (isAddressRequired && !deliveryCoverage.ready) {
      toast.error(deliveryCoverage.message);
      return;
    }
    if (!isPOSMode && isLeadRequired && !availablePaymentTypes.some(type => type.id === customerPaymentType)) {
      toast.error('Por ahora no hay un medio de pago disponible para este pedido.');
      return;
    }
    if (fulfillmentType === 'delivery' && dynamicDelivery && !dynamicDeliveryQuote.ready) {
      toast.error(dynamicDeliveryQuote.message);
      return;
    }
    if (isScheduled && ((!fulfillmentModes.scheduled && !hasRestrictedItems) || !scheduledOrderTimestamp(scheduledTime) || new Date(scheduledOrderTimestamp(scheduledTime)).getTime() <= Date.now())) {
      toast.error('Elige una fecha y hora futura para tu pedido.');
      return;
    }
    if (!isPOSMode && !fulfillmentModes[fulfillmentType]) {
      toast.error('Selecciona una modalidad disponible.');
      return;
    }
    setIsSubmitting(true);
    try {
      // Refresh current catalog products list for station check and recovery
      const catalogProducts = getAllProducts() || allDBProducts || [];

      // Validate lead info for POS (Defaults are handled in state initialization)
      // Removed manual validation that required name/phone for POS takeaway/delivery

      const mesa = getTable();
      let tableId = null;
      let orderLocationId = (isAddressRequired ? currentLocation?.id : getLocationId(activeBrandId))
        || currentLocation?.id || locations?.find(l => l.is_main)?.id || locations?.[0]?.id || null;

      // Prioritize direct table ID from sessionStorage (set by AdminWaiter)
      const sessionTableId = sessionStorage.getItem("aa_current_table_id");
      
      if (sessionTableId && sessionTableId !== "null") {
        tableId = sessionTableId;
      }

      // If we have a table number but not an ID, or if we want to confirm location from table
      if (fulfillmentType === 'dine_in' && mesa) {
        const tableData = await findTableRecord({
          mesa,
          brandId: activeBrandId,
          locationId: orderLocationId
        });

        if (tableData) {
          tableId = tableData.id;
          if (tableData.location_id) orderLocationId = tableData.location_id;
        }
      }

      // Precalcular qué estaciones participan en este pedido (Cocina vs Barra)
      let hasBarItemsInOrder = false;
      let hasKitchenItemsInOrder = false;
      for (const it of items) {
        const dbProd = catalogProducts.find(p => p.id === (it.productId || it.id));
        const st = (dbProd?.station || '').toLowerCase();
        const isBar = st === 'bar' || (st !== 'kitchen' && st !== 'none' && /bebida|soda|cafe|café|jugo|cerveza|agua|hatsu|gaseosa|té|refajo|cold brew|chai|milo/i.test(dbProd?.name || it.name || ''));
        if (isBar) {
          hasBarItemsInOrder = true;
        } else if (st !== 'none' && (dbProd?.requires_kitchen ?? true)) {
          hasKitchenItemsInOrder = true;
        }
      }

      const initialKitchenStatus = hasKitchenItemsInOrder ? 'pending' : 'none';
      const initialBarStatus = hasBarItemsInOrder ? 'pending' : 'none';

      console.log("🔍 [Order Flow] tableId:", tableId, "activeBrandId:", activeBrandId, "locationId:", orderLocationId, "fulfillmentType:", fulfillmentType, "stations:", { hasKitchenItemsInOrder, hasBarItemsInOrder });

      // 2. Insert or Update Order (Uses component-level finalTotal accounting for discount & delivery)

      // Status logic: Dine-in and Takeaway go straight to kitchen ('new').
      // Delivery orders with payment method selected are immediately sent to kitchen ('new') with pending payment status.
      let orderStatus = (!isScheduled && !hasKitchenItemsInOrder && !hasBarItemsInOrder && fulfillmentType === 'dine_in') ? 'ready' : 'new';

      let orderData = null;

      // Offline mode never attempts to merge a table order: it creates an
      // independent idempotent order that will be reconciled on reconnect.
      const formattedAddress = deliveryAddress?.trim();
      const formattedNotes = deliveryNotes?.trim();
      const deliveryAuditNotes = [formattedNotes, fulfillmentType === 'delivery' && dynamicDelivery && dynamicDeliveryQuote.ready
        ? 'Domicilio calculado por distancia estimada del pin: ' + dynamicDeliveryQuote.distanceKm.toFixed(3) + ' km. Base: ' + dynamicDeliveryQuote.breakdown.baseFee + '; adicionales: ' + dynamicDeliveryQuote.breakdown.extraFee
          + (deliveryLocationInfo?.coords ? '. Ubicacion: https://www.google.com/maps?q=' + deliveryLocationInfo.coords.lat + ',' + deliveryLocationInfo.coords.lng : '')
        : ''].filter(Boolean).join(' | ');
      const fullCustomerName = (fulfillmentType === 'delivery' && formattedAddress)
        ? `${customerName.trim()} [Dir: ${formattedAddress}${formattedNotes ? ` - ${formattedNotes}` : ''}]`
        : customerName.trim();

      if (!navigator.onLine) {
        const clientOrderId = createClientOrderId();
        const offlineItems = items.map((item) => ({
          product_id: item.productId || item.id,
          brand_id: activeBrandId,
          quantity: item.qty || 1,
          unit_price: getItemUnit(item),
          modifiers: item.options || {},
          notes: item.note || '',
        }));
        const result = await submitOrderResilient({
          clientOrderId,
          order: {
            status: orderStatus, origin: fulfillmentType === 'dine_in' ? 'table' : 'takeaway',
            fulfillment_type: fulfillmentType, table_id: tableId, brand_id: activeBrandId,
            location_id: orderLocationId || null, total_amount: finalTotal, discount_amount: discountAmount || 0, discount_reason: effectivePromo ? `${effectivePromo.code || effectivePromo.name} (${effectivePromo.type === 'free_delivery' ? 'Domicilio Gratis' : effectivePromo.type === 'percentage_discount' ? `${effectivePromo.value}%` : formatCOP(effectivePromo.value)})` : null, service_fee: serviceFeeAmount,
            customer_name: fullCustomerName || customerName, customer_phone: customerPhone, customer_id: customerId,
            delivery_fee: fulfillmentType === 'delivery' ? deliveryFee : 0, delivery_distance_km: fulfillmentType === 'delivery' && dynamicDeliveryQuote.ready ? dynamicDeliveryQuote.distanceKm : null, delivery_address: fulfillmentType === 'delivery' ? formattedAddress : null, delivery_notes: fulfillmentType === 'delivery' ? deliveryAuditNotes : null,
            scheduled_time: isScheduled ? scheduledOrderTimestamp(scheduledTime) : null, payment_status: isPOSMode && isPaid ? 'paid' : 'pending',
            payment_method: isPOSMode ? (isPaid ? paymentMethod : null) : paymentMethodSummary,
          },
          items: offlineItems,
        });
        const pendingId = result.orderId || clientOrderId;
        localStorage.setItem("aa_last_order", JSON.stringify({ items, note, total, orderId: pendingId, pendingSync: true }));
        localStorage.setItem("aa_active_order", pendingId);
        setLastOrderId(pendingId);
        setShowSuccess(true);
        toast.success('Pedido guardado sin internet. Se enviara al volver la conexion.');
        return;
      }

      // Try to find an existing active order (para mesas o adición a pedido en curso)
      const appendOrderId = typeof window !== 'undefined' ? sessionStorage.getItem('aa_append_to_order_id') : null;
      let existingOrder = null;

      if (tableId) {
        const { data: tableOrder } = await supabase.from('orders')
          .select('*')
          .eq('table_id', tableId)
          .eq('brand_id', activeBrandId)
          .match(orderLocationId ? { location_id: orderLocationId } : {})
          .in('status', ['waiting_payment', 'new', 'preparing', 'ready'])
          .limit(1)
          .maybeSingle();
        if (tableOrder) existingOrder = tableOrder;
      } else if (appendOrderId) {
        const { data: activeOrder } = await supabase.from('orders')
          .select('*')
          .eq('id', appendOrderId)
          .eq('brand_id', activeBrandId)
          .in('status', ['waiting_payment', 'new', 'preparing'])
          .maybeSingle();
        if (activeOrder) existingOrder = activeOrder;
      }
      
      if (existingOrder) {
        // Al agregar a una orden existente, jamás duplicar cobro de domicilio
        const isDeliveryAlreadyCovered = Number(existingOrder.delivery_fee || 0) > 0;
        const subtotalAfterDiscount = Math.max(0, total - discountAmount);
        const packaging = (fulfillmentType === 'takeaway' || fulfillmentType === 'delivery') ? packagingFeeTotal : 0;
        const deliveryToAdd = isDeliveryAlreadyCovered ? 0 : (fulfillmentType === 'delivery' ? deliveryFee : 0);
        const additionTotal = subtotalAfterDiscount + deliveryToAdd + packaging + serviceFeeAmount;

        const updatePayload = {
          total_amount: Number(existingOrder.total_amount) + Number(additionTotal),
          discount_amount: Number(existingOrder.discount_amount || 0) + Number(discountAmount || 0),
          discount_reason: effectivePromo ? (existingOrder.discount_reason ? `${existingOrder.discount_reason}, ${effectivePromo.code || effectivePromo.name}` : (effectivePromo.code || effectivePromo.name)) : existingOrder.discount_reason,
          service_fee: Number(existingOrder.service_fee || 0) + Number(serviceFeeAmount),
          status: 'new',
          kitchen_status: hasKitchenItemsInOrder ? 'pending' : existingOrder.kitchen_status,
          bar_status: hasBarItemsInOrder ? 'pending' : existingOrder.bar_status,
          payment_status: isPOSMode && isPaid ? 'paid' : existingOrder.payment_status,
          payment_method: isPOSMode ? (isPaid ? paymentMethod : existingOrder.payment_method) : paymentMethodSummary
        };

        const { data: updatedOrder, error: updateError } = await supabase.from('orders')
          .update(updatePayload)
          .eq('id', existingOrder.id)
          .select()
          .single();
        
        if (updateError) throw updateError;
        orderData = updatedOrder;
        if (typeof window !== 'undefined') sessionStorage.removeItem('aa_append_to_order_id');
        console.log("✅ Pedido fusionado con orden existente sin duplicar domicilio:", orderData.id);
      }

      // If no existing order was found (or not applicable), create a new one
      if (!orderData) {
        const finalCustomerId = customerId || await resolveOrCreateCustomer({
          brandId: activeBrandId,
          phone: customerPhone,
          name: fullCustomerName || customerName,
          address: fulfillmentType === 'delivery' ? (deliveryAddress || '') : '',
          notes: fulfillmentType === 'delivery' ? (deliveryNotes || '') : ''
        });

        const { data: newOrder, error: orderError } = await supabase.from('orders')
          .insert([{
            status: orderStatus,
            kitchen_status: initialKitchenStatus,
            bar_status: initialBarStatus,
            origin: fulfillmentType === 'dine_in' ? 'table' : 'takeaway',
            fulfillment_type: fulfillmentType,
            table_id: tableId,
            brand_id: activeBrandId,
            location_id: orderLocationId || null,
            total_amount: finalTotal,
            discount_amount: discountAmount || 0,
            discount_reason: effectivePromo ? `${effectivePromo.code || effectivePromo.name} (${effectivePromo.type === 'free_delivery' ? 'Domicilio Gratis' : effectivePromo.type === 'percentage_discount' ? `${effectivePromo.value}%` : formatCOP(effectivePromo.value)})` : null,
            service_fee: serviceFeeAmount,
            customer_name: fullCustomerName || customerName,
            customer_phone: customerPhone,
            customer_id: finalCustomerId,
            scheduled_time: isScheduled ? scheduledOrderTimestamp(scheduledTime) : null,
            payment_status: isPOSMode && isPaid ? 'paid' : 'pending',
            payment_method: isPOSMode ? (isPaid ? paymentMethod : null) : paymentMethodSummary,
            delivery_address: fulfillmentType === 'delivery' ? (deliveryAddress || null) : null,
            delivery_notes: fulfillmentType === 'delivery' ? (deliveryAuditNotes || null) : null,
            delivery_distance_km: fulfillmentType === 'delivery' ? (deliveryLocationInfo?.distanceKm ?? null) : null,
            delivery_fee: fulfillmentType === 'delivery' ? (deliveryFee || 0) : 0
          }])
          .select()
          .single();
          
        if (orderError) throw orderError;
        orderData = newOrder;
        console.log("✅ Nueva orden creada:", orderData.id);
      }

      // Update table status to occupied if it's a dine-in order (always, even if merged)
      if (tableId && fulfillmentType === 'dine_in') {
        try {
          // Fetch current table status to avoid resetting the timer if already occupied
          const { data: currentTable, error: fetchErr } = await supabase
            .from('restaurant_tables')
            .select('physical_status, occupied_at')
            .eq('id', tableId)
            .maybeSingle();

          if (!fetchErr && currentTable) {
            const updatePayload = { physical_status: 'ocupada' };
            // Only update occupied_at if the table is not already marked occupied
            if (currentTable.physical_status !== 'ocupada' || !currentTable.occupied_at) {
              updatePayload.occupied_at = new Date().toISOString();
            }

            await supabase.from('restaurant_tables')
              .update(updatePayload)
              .eq('id', tableId);
            console.log("✅ Mesa marcada como ocupada:", tableId, updatePayload);
          }
        } catch (tabErr) {
          console.error("Error updating table status:", tabErr);
        }
      }

      // 3. Insert Order Items (Including requires_kitchen logic)
      // Extraemos si el item requiere cocina (por defecto true)
      const orderItemsToInsert = items.map(it => {
        // Encontrar el producto original para ver si requiere cocina
        const pid = it.productId || it.id;
        
        // UUID Validation & Recovery
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let validatedPid = pid;

        if (!uuidRegex.test(pid)) {
          console.warn(`Invalid UUID detected for item: ${it.name}. Attempting recovery...`);
          // Try to find the correct UUID by name from database items
          const dbMatch = catalogProducts.find(p => 
            p.name.toLowerCase() === it.name.toLowerCase() || 
            (it.name.includes("Cumbre") && p.name.includes("Cumbre"))
          );
          
          if (dbMatch && uuidRegex.test(dbMatch.id)) {
            validatedPid = dbMatch.id;
            console.log(`Recovered UUID for ${it.name}: ${validatedPid}`);
          } else {
            console.error(`Could not recover valid UUID for ${it.name}. Database submission may fail.`);
          }
        }

        const dbProd = catalogProducts.find(p => p.id === validatedPid);
        const requiresKitchen = dbProd ? (dbProd.requires_kitchen ?? true) : true;
        const itemName = it.name || it.title || dbProd?.name;
        
        return {
          order_id: orderData.id,
          product_id: validatedPid,
          brand_id: activeBrandId,
          quantity: it.qty || 1,
          unit_price: getItemUnit(it),
          modifiers: {
            ...(it.options || {}),
            ...(itemName ? { _item_name: itemName } : {})
          },
          notes: it.note || ''
        };
      });

      const { error: itemsError } = await supabase.from('order_items')
        .insert(orderItemsToInsert);

      if (itemsError) throw itemsError;

      // 4. Handle Success
      const snapshot = { items, note, total, orderId: orderData.id };
      localStorage.setItem("aa_last_order", JSON.stringify(snapshot));
      localStorage.setItem("aa_active_order", orderData.id);
      setLastOrderId(orderData.id);
      setConfirmedOrderSnapshot({
        items: items.map(it => ({
          ...it,
          unitPrice: getItemUnit(it)
        })),
        finalTotal,
        discountAmount,
        appliedCoupon: effectivePromo,
        fulfillmentType,
        paymentMethodSummary,
        formattedAddress,
        formattedNotes,
        deliveryFee,
        serviceFeeAmount,
        packagingFeeTotal,
        cashChange
      });

      // --- TELEGRAM AUTOMATED DISPATCH (Silent, Non-blocking) ---
      sendTelegramOrderNotification({
        order: orderData,
        items,
        brand: { id: activeBrandId, name: currentLocation?.business_name || settings?.business_name, slug: brandSlug },
        location: currentLocation,
        settings,
        paymentMethodSummary,
        finalTotal,
        fulfillmentType,
        mesa: mesa || null,
        orderNote: note || '',
        deliveryAddress: formattedAddress || '',
        deliveryNotes: formattedNotes || '',
        deliveryDistanceKm: deliveryLocationInfo?.distanceKm ?? null,
        deliveryFee: fulfillmentType === 'delivery' ? (deliveryFee || 0) : 0,
        packagingFeeTotal: (fulfillmentType === 'takeaway' || fulfillmentType === 'delivery') ? (packagingFeeTotal || 0) : 0,
        serviceFeeAmount: serviceFeeAmount || 0
      }).catch((tErr) => console.warn('Telegram notify error:', tErr));

      // --- WHATSAPP LINK GENERATION (Aluna Localization) ---
      // SKIP in POS mode to avoid interrupting staff workflow
      if (hasFeature('whatsapp_orders') && !isPOSMode) {
        const whatsappNumber = currentLocation?.whatsapp || settings?.whatsapp_number_orders || menuBrand?.whatsapp_number || menuBrand?.phone;
        
        if (whatsappNumber) {
          const cleanPhone = normalizeWhatsAppNumber(whatsappNumber);
          const deliveryInfo = fulfillmentType === 'delivery'
            ? `*Modalidad:* 🛵 Domicilio\n*Dirección de Entrega:* ${formattedAddress || 'No especificada'}${formattedNotes ? `\n*Detalles Entrega:* ${formattedNotes}` : ''}${deliveryLocationInfo?.distanceKm ? `\n*Distancia:* ${deliveryLocationInfo.distanceKm} km` : ''}${deliveryFee > 0 ? `\n*Costo domicilio:* ${formatCOP(deliveryFee)}` : ''}\n`
            : `*Modalidad:* ${fulfillmentType === 'dine_in' ? '🍽️ En Mesa' : fulfillmentType === 'takeaway' ? '🛍️ Para Llevar' : '📅 Programado'}\n*Mesa:* ${mesa || 'N/A'}\n`;

          const message = encodeURIComponent(
            `*NUEVO PEDIDO #${orderData.id.slice(-4).toUpperCase()}*\n\n` +
            `*Cliente:* ${customerName}\n` +
            `*Teléfono:* ${customerPhone}\n` +
            deliveryInfo +
            (isScheduled ? '*Programado para:* ' + scheduledTime.replace('T', ' ') + ' (Colombia)\n' : '') +
            `\n*Productos:*\n` +
            items.map(it => {
              let line = `• *${it.qty}x ${it.name}* (${formatCOP(getItemUnit(it) * it.qty)})`;
              if (it.options && Object.keys(it.options).length > 0) {
                const mods = Object.entries(it.options)
                  .map(([k, v]) => `   ↳ _${k}:_ ${Array.isArray(v) ? v.join(', ') : (typeof v === 'object' && v ? (v.name || JSON.stringify(v)) : v)}`)
                  .join('\n');
                line += `\n${mods}`;
              }
              if (it.note) {
                line += `\n   ↳ 📝 _Nota:_ ${it.note}`;
              }
              return line;
            }).join('\n\n') +
            `\n\n*Subtotal:* ${formatCOP(total)}\n` +
            (discountAmount > 0 ? `*Descuento (${effectivePromo?.code || 'Cupón'}):* -${formatCOP(discountAmount)}\n` : '') +
            (packagingFeeTotal > 0 ? `*Empaque:* ${formatCOP(packagingFeeTotal)}\n` : '') +
            (serviceFeeAmount > 0 ? `*Servicio voluntario:* ${formatCOP(serviceFeeAmount)}\n` : '') +
            `*Total:* ${formatCOP(finalTotal)}\n` +
            `*Método de pago:* ${paymentMethodSummary}\n\n` +
            `Ver pedido en: ${window.location.origin}/${brandSlug}/#order/${orderData.id}`
          );
          
          setWhatsappLink(`https://wa.me/${cleanPhone}?text=${message}`);
        }
      }
      // -----------------------------------------------
      // -----------------------------------------------

      if (typeof clearCart === 'function') {
        clearCart();
      }
      if (effectivePromo?.code && !effectivePromo?.is_meal_plan) {
        markCouponUsedOnDevice(effectivePromo.code, activeBrandId, customerPhone);
        setAppliedCoupon(null);
        localStorage.removeItem("aa_applied_coupon");
      } else if (effectivePromo?.is_meal_plan) {
        window.dispatchEvent(new CustomEvent('aa_meal_plan_updated'));
      }
      setShowSuccess(true);
      
      // Track Conversion
      trackAnalyticsEvent('order_completed', {
        orderId: orderData.id,
        brandId: activeBrandId,
        locationId: orderLocationId || null,
        tableId: tableId || mesa || null,
        total: finalTotal,
        fulfillmentType: fulfillmentType,
        paymentMethod: isPOSMode ? (paymentMethod || 'unspecified') : customerPaymentType
      });
      
    } catch (err) {
      console.error('Error enviando pedido:', err);
      toast.error("Hubo un error al enviar el pedido. Por favor intenta de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const setItemNote =
    setItemNoteCtx || updateItemNoteCtx || ((index, value) => updateItem?.(index, { note: value }));

  const resetStates = () => {
    setCustomerName(isPOSMode ? "Mostrador" : "");
    setCustomerPhone(isPOSMode ? "0000000" : "");
    setCustomerId(null);
    setScheduledTime("");
    setIsPaid(false);
    setPaymentMethod("cash");
    setCustomerPaymentType("cash");
    setCashTenderedType("exact");
    setCustomCashAmount("");
    setShowFulfillmentSelector(false);
    setWhatsappLink("");
    setConfirmedOrderSnapshot(null);
    sessionStorage.removeItem("aa_current_customer");
  };

  const handleDecrement = (item, idx) => {
    if (item.qty <= 1) removeItem?.(item);
    else decrement?.(idx);
  };

  const handleClearRequest = () => {
    try {
      setLastSnapshot(JSON.parse(JSON.stringify(items)));
    } catch {
      setLastSnapshot(items);
    }
    setConfirmingClear(true);
  };

  const clearCartNow = () => {
    clearCart?.();
    setAppliedCoupon(null);
    localStorage.removeItem("aa_applied_coupon");
    setConfirmingClear(false);
    toastFn("Carrito vaciado", {
      actionLabel: "Deshacer",
      duration: 5000,
      onAction: () => {
        if (lastSnapshot) {
          if (typeof cart.replaceWith === "function") {
            cart.replaceWith(lastSnapshot);
          } else {
            cart.clear?.();
            lastSnapshot.forEach((it) => addItem?.(it));
          }
        }
      },
    });
  };

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (confirmingClear) confirmBtnRef.current?.focus();
  }, [confirmingClear]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (confirmingClear) setConfirmingClear(false);
        else onClose?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, confirmingClear]);

  if (!open) return null;

  const getMilkLabel = (milkId) => {
    return MILK_OPTIONS.find((m) => m.id === milkId)?.label || milkId;
  };

  const selectedScheduleDisplay = (() => {
    if (scheduledTime) {
      const matched = (preorderScheduleConfig.quickSlots || []).find(s => s.value === scheduledTime);
      if (matched?.label) return matched.label;
      try {
        const dt = new Date(scheduledTime);
        if (!Number.isNaN(dt.getTime())) {
          return dt.toLocaleString('es-CO', {
            weekday: 'short',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          });
        }
      } catch {
        // fallback below
      }
    }
    return preorderScheduleConfig.minScheduleLabel || 'Elegir hora';
  })();

  const renderSummarySection = () => {
    if (items.length === 0) return null;
    return (
      <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-neutral-100/60 border-dashed">
        {/* Inline Schedule Picker (Step 1 when order requires scheduling) */}
        {requiresScheduledOrder && !showFulfillmentSelector && !initialMesa && !isPOSMode && (
          <div className="mb-3.5 bg-sky-50 border border-sky-200 rounded-2xl p-3.5 space-y-2.5 animate-in fade-in">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <span className="text-base shrink-0 mt-0.5">📅</span>
                <div className="min-w-0 text-xs leading-snug">
                  <p className="font-extrabold text-sky-950">
                    ¿A qué hora deseas recibirlo?
                  </p>
                  <p className="text-sky-800 font-medium mt-0.5">
                    {hasRestrictedItems
                      ? `Tu pedido incluye ${restrictedCartItems.map(i => i.name).join(', ')}. `
                      : 'Estamos fuera de horario. '}
                    Elige la hora de entrega ahora:
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-[10px] font-black bg-sky-200/80 text-sky-900 px-2 py-0.5 rounded-full">
                {selectedScheduleDisplay}
              </span>
            </div>

            {preorderScheduleConfig.quickSlots?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {preorderScheduleConfig.quickSlots.map(slot => {
                  const isSelected = scheduledTime === slot.value;
                  return (
                    <button
                      key={slot.value}
                      type="button"
                      onClick={() => {
                        setIsScheduled(true);
                        setScheduledTime(slot.value);
                      }}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer touch-manipulation active:scale-95 ${
                        isSelected
                          ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                          : 'bg-white text-sky-900 border-sky-200 hover:bg-sky-100/70'
                      }`}
                    >
                      🕒 {slot.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-sky-800/90">
                O elige otra fecha y hora (Colombia)
              </label>
              <input
                type="datetime-local"
                value={scheduledTime || ''}
                min={colombiaDateTime()}
                onChange={(e) => {
                  setIsScheduled(true);
                  setScheduledTime(e.target.value);
                }}
                className="w-full h-10 px-3 rounded-xl border border-sky-200 bg-white text-sm font-semibold text-neutral-900 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>
        )}

        {/* Coupon Code Section */}
        <div className="mb-3 pt-0.5">
          {appliedCoupon ? (
            <div className="flex items-center justify-between gap-2 p-2.5 bg-emerald-50 border border-emerald-200/90 rounded-xl shadow-2xs animate-in fade-in slide-in-from-top-1">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Icon icon="solar:ticket-sale-bold" className="text-base" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-black text-xs text-emerald-950 uppercase tracking-wider">
                      {appliedCoupon.is_meal_plan
                        ? appliedCoupon.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR || appliedCoupon.plan_mode === PLAN_MODES.FIADO_TOPE
                          ? `Fiado VIP #${appliedCoupon.code}`
                          : appliedCoupon.plan_mode === PLAN_MODES.PREPAID_WALLET
                          ? `Recarga VIP #${appliedCoupon.code}`
                          : `Tiquetera #${appliedCoupon.code}`
                        : (appliedCoupon.code || appliedCoupon.name)}
                    </span>
                    <span className="text-[10px] font-black bg-emerald-200/80 text-emerald-800 px-1.5 py-0.5 rounded">
                      {appliedCoupon.is_meal_plan
                        ? appliedCoupon.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR
                          ? 'Tarifa Preferencial'
                          : appliedCoupon.plan_mode === PLAN_MODES.FIADO_TOPE
                          ? 'Cuenta con Tope'
                          : appliedCoupon.plan_mode === PLAN_MODES.PREPAID_WALLET
                          ? 'Billetera Prepaga'
                          : '1 Crédito = 1 Almuerzo'
                        : appliedCoupon.type === 'percentage_discount'
                        ? `-${appliedCoupon.value}%`
                        : appliedCoupon.type === 'free_delivery'
                        ? 'Envío Gratis'
                        : `-${formatCOP(appliedCoupon.value)}`}
                    </span>
                  </div>
                  <p className="text-[10px] font-medium text-emerald-700 leading-tight mt-0.5">
                    {appliedCoupon.is_meal_plan
                      ? appliedCoupon.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR
                        ? `Ahorras ${formatCOP(discountAmount)}${appliedCoupon.includes_delivery ? ' + domicilio incluido' : ''}${fiadoMarginEval?.fiadoLimit > 0 ? ` · Cupo: ${formatCOP(fiadoMarginEval.remainingCredit)} / ${formatCOP(fiadoMarginEval.fiadoLimit)}` : ''}.`
                        : appliedCoupon.plan_mode === PLAN_MODES.FIADO_TOPE
                        ? `Cuenta fiada con tope (corte ${appliedCoupon.billing_cycle || 'quincenal'})${appliedCoupon.includes_delivery ? ' + domicilio incluido' : ''}.`
                        : appliedCoupon.plan_mode === PLAN_MODES.PREPAID_WALLET
                        ? `Se descuenta de tu saldo prepago${appliedCoupon.wallet_discount_pct > 0 ? ` con ${appliedCoupon.wallet_discount_pct}% OFF` : ''}.`
                        : discountAmount > 0
                        ? `Cubre 1 almuerzo base (-${formatCOP(discountAmount)})${appliedCoupon.includes_delivery ? ' + domicilio del plan' : ' • Domicilio aparte'}. Extras o 2° plato se cobran normal.`
                        : 'Agrega tu Bowl del Plan o Bento del Día para redimir 1 crédito.'
                      : appliedCoupon.type === 'free_delivery'
                      ? 'Domicilio 100% gratis'
                      : `Ahorras ${formatCOP(discountAmount)}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRemoveCoupon}
                className="text-[11px] font-bold text-red-600 hover:text-red-700 hover:bg-red-50 px-2 py-1.5 rounded-lg transition-colors shrink-0 cursor-pointer touch-manipulation"
                title={appliedCoupon.is_meal_plan ? "No usar crédito hoy (Pagar normal)" : "Quitar cupón"}
              >
                {appliedCoupon.is_meal_plan ? 'No usar hoy' : 'Quitar'}
              </button>
            </div>
          ) : skipPlanCreditForOrder && activeMemberPlanSession ? (
            <div className="flex items-center justify-between gap-2 p-2.5 bg-stone-100 border border-stone-200 rounded-xl shadow-2xs">
              <div className="min-w-0">
                <span className="block text-xs font-extrabold text-stone-800">
                  {activeMemberPlanSession.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR || activeMemberPlanSession.plan_mode === PLAN_MODES.FIADO_TOPE
                    ? `Plan Fiado VIP #${activeMemberPlanSession.code} pausado en este pedido`
                    : activeMemberPlanSession.plan_mode === PLAN_MODES.PREPAID_WALLET
                    ? `Recarga VIP #${activeMemberPlanSession.code} pausada en este pedido`
                    : `🎟️ Tiquetera #${activeMemberPlanSession.code} pausada en este pedido`}
                </span>
                <span className="block text-[10px] text-stone-500">
                  Pagarás este pedido a tarifa normal sin usar tu beneficio VIP.
                </span>
              </div>
              <button
                type="button"
                onClick={handleRestoreMealPlanCredit}
                className="px-2.5 py-1.5 rounded-lg bg-[#2f4131] text-white text-[11px] font-bold shrink-0 cursor-pointer touch-manipulation"
              >
                {activeMemberPlanSession.plan_mode === PLAN_MODES.CREDITS || !activeMemberPlanSession.plan_mode
                  ? 'Usar 1 Crédito'
                  : 'Activar Plan VIP'}
              </button>
            </div>
          ) : automaticDiscountPromo ? (
            <div className="flex items-center justify-between p-2.5 bg-blue-50 border border-blue-200/80 rounded-xl shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                <Icon icon="solar:sale-bold" className="text-blue-600 text-lg shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-blue-950">{automaticDiscountPromo.name}</span>
                  <p className="text-[10px] text-blue-700">Promo automática aplicada ({formatCOP(discountAmount)} de descuento)</p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              {!isCouponAccordionOpen ? (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setIsCouponAccordionOpen(true)}
                    className="w-full flex items-center justify-between py-2 px-2 text-xs font-bold text-[#2f4131] hover:text-emerald-800 hover:bg-emerald-50/50 rounded-lg transition-all group touch-manipulation"
                  >
                    <span className="flex items-center gap-1.5">
                      <Icon icon="solar:ticket-sale-bold" className="text-sm text-emerald-600 group-hover:scale-110 transition-transform" />
                      <span>¿Tienes un cupón de descuento?</span>
                    </span>
                    <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-0.5">
                      Ingresar <Icon icon="solar:alt-arrow-right-linear" className="text-xs" />
                    </span>
                  </button>
                  {availableCouponPromos.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 px-2">
                      {availableCouponPromos.slice(0, 2).map(p => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleApplyCoupon(p.code)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/70 text-[10px] font-bold text-emerald-800 transition-colors touch-manipulation"
                        >
                          <Icon icon="solar:ticket-sale-bold" className="text-xs text-emerald-600" />
                          <span>Usar <strong>{p.code}</strong></span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2 p-2.5 bg-neutral-50 border border-neutral-200/80 rounded-xl animate-in fade-in slide-in-from-top-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-black text-neutral-500 uppercase tracking-wider flex items-center gap-1">
                      <Icon icon="solar:ticket-sale-bold" className="text-emerald-600 text-xs" />
                      <span>Cupón de Descuento</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCouponAccordionOpen(false)}
                      className="text-[10px] font-semibold text-neutral-400 hover:text-neutral-600"
                    >
                      Cerrar
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        placeholder="Ej: PROMO15"
                        className="w-full h-9 pl-3 pr-2 text-xs font-mono font-bold tracking-wider bg-white rounded-lg border border-neutral-200 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 uppercase placeholder:normal-case placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-neutral-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyCoupon()}
                      disabled={isApplyingCoupon || !couponInput.trim()}
                      className="px-3 h-9 bg-[#2f4131] hover:bg-[#202c21] disabled:bg-neutral-200 text-white disabled:text-neutral-400 rounded-lg text-xs font-bold transition-all shrink-0 active:scale-95 flex items-center gap-1"
                    >
                      {isApplyingCoupon ? (
                        <Icon icon="line-md:loading-loop" className="text-sm" />
                      ) : (
                        'Aplicar'
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-between items-center mb-1">
          <span className="text-sm text-neutral-500 font-medium">Subtotal</span>
          <span className="text-sm font-semibold text-neutral-700">{formatCOP(total)}</span>
        </div>
        {mealPlanGoogleLocked && (
          <div className="mb-2.5 p-3 rounded-xl bg-amber-50 border border-amber-300/90 flex items-center justify-between gap-2.5">
            <div className="min-w-0 text-[11px] text-amber-950">
              <p className="font-black">🔐 Inicia sesión con Google para usar tu Plan VIP</p>
              <p className="text-amber-800 leading-snug mt-0.5">
                Por seguridad, tus créditos o saldo prepago solo se aplican con tu cuenta Google verificada.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await supabase.auth.signInWithOAuth({
                    provider: 'google',
                    options: { redirectTo: window.location.href }
                  });
                } catch {
                  toast.error('No se pudo abrir Google Login');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-black shrink-0 cursor-pointer"
            >
              Google
            </button>
          </div>
        )}

        {mealPlanEmailMismatch && (
          <div className="mb-2.5 p-3 rounded-xl bg-rose-50 border border-rose-300/90 flex items-center justify-between gap-2.5">
            <div className="min-w-0 text-[11px] text-rose-950">
              <p className="font-black">⛔ Este Plan VIP pertenece a otra cuenta de Google</p>
              <p className="text-rose-800 leading-snug mt-0.5">
                Inicia sesión con el correo del titular o quita el plan para continuar a tarifa normal.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRemoveCoupon}
              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-black shrink-0 cursor-pointer"
            >
              Quitar
            </button>
          </div>
        )}

        {fiadoMarginEval?.isOverLimit && (
          <div className="mb-2 p-2.5 rounded-xl border text-[11px] bg-rose-50 border-rose-300 text-rose-900">
            <p className="font-black text-rose-700">
              ⚠️ Este pedido supera tu tope de fiado por {formatCOP(fiadoMarginEval.excessOverLimit)}. Abona primero o paga hoy por otro medio.
            </p>
          </div>
        )}

        {fiadoTopeEval && (
          <div className={`mb-2 p-2.5 rounded-xl border text-[11px] space-y-1 ${
            fiadoTopeEval.isOverLimit
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : 'bg-amber-50/80 border-amber-200 text-amber-950'
          }`}>
            <div className="flex items-center justify-between font-black">
              <span>🤝 Cuenta Fiada VIP (#{effectivePromo.code})</span>
              <span className={fiadoTopeEval.effectiveRatePct <= 0 ? 'text-emerald-700' : 'text-amber-800'}>
                {fiadoTopeEval.tierLabel}
              </span>
            </div>
            {fiadoTopeEval.surchargeAmount > 0 && (
              <div className="flex items-center justify-between text-amber-900">
                <span>Recargo por fiado (+{fiadoTopeEval.effectiveRatePct}%)</span>
                <span className="font-bold">+{formatCOP(fiadoTopeEval.surchargeAmount)}</span>
              </div>
            )}
            {fiadoTopeEval.fiadoLimit > 0 && (
              <div className="flex items-center justify-between text-[10px] text-stone-600">
                <span>Cupo disponible: <strong>{formatCOP(fiadoTopeEval.remainingCredit)}</strong> / {formatCOP(fiadoTopeEval.fiadoLimit)}</span>
                <span>{fiadoTopeEval.orders30d} ped./30d</span>
              </div>
            )}
            {fiadoTopeEval.isOverLimit && (
              <p className="font-black text-rose-700 pt-0.5">
                ⚠️ Este pedido supera tu tope de fiado por {formatCOP(fiadoTopeEval.excessOverLimit)}. Abona primero o paga hoy por otro medio.
              </p>
            )}
          </div>
        )}

        {discountAmount > 0 && (
          <div className="mb-1.5 animate-in fade-in slide-in-from-right-2">
            <div className="flex justify-between items-center text-emerald-700">
              <div className="flex items-center gap-1.5 min-w-0">
                <Icon icon="solar:ticket-sale-bold" className="text-base text-emerald-600 shrink-0" />
                <span className="text-sm font-bold truncate">
                  {effectivePromo?.is_meal_plan
                    ? effectivePromo.plan_mode === PLAN_MODES.FIADO_MARGIN_FLOOR
                      ? `Tarifa Preferencial VIP (#${effectivePromo.code})`
                      : effectivePromo.plan_mode === PLAN_MODES.FIADO_TOPE
                      ? `Descuento Fidelidad VIP (#${effectivePromo.code})`
                      : effectivePromo.plan_mode === PLAN_MODES.PREPAID_WALLET || mealPlanBreakdown?.isWallet
                      ? `💳 Billetera VIP (#${effectivePromo.code})`
                      : `1 Crédito Tiquetera (#${effectivePromo.code})`
                    : `Descuento (${effectivePromo?.code || effectivePromo?.name})`}
                </span>
              </div>
              <span className="text-sm font-black text-emerald-700 shrink-0 ml-2">
                -{formatCOP(discountAmount)}
              </span>
            </div>

            {effectivePromo?.is_meal_plan && mealPlanBreakdown?.hasEligibleItem && (
              <div className={`mt-1.5 p-2.5 rounded-xl border text-[11px] space-y-1 ${
                mealPlanBreakdown.isWallet
                  ? 'bg-violet-50/80 border-violet-200/80'
                  : 'bg-emerald-50/80 border-emerald-200/80'
              }`}>
                {mealPlanBreakdown.isWallet ? (
                  <>
                    {mealPlanBreakdown.pctDiscount > 0 && (
                      <div className="flex items-center justify-between text-emerald-800 font-bold">
                        <span>🏷️ Descuento VIP (-{mealPlanBreakdown.walletDiscountPct}% en carta)</span>
                        <span>-{formatCOP(mealPlanBreakdown.pctDiscount)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-violet-900 font-bold">
                      <span>💳 Saldo prepago aplicado</span>
                      <span>-{formatCOP(mealPlanBreakdown.walletApplied)}</span>
                    </div>
                    <div className="flex items-center justify-between text-violet-700 text-[10px]">
                      <span>Saldo restante tras este pedido</span>
                      <span className="font-black">{formatCOP(mealPlanBreakdown.walletRemainingAfter)}</span>
                    </div>
                    <div className="pt-1 border-t border-violet-200/70 flex items-center justify-between font-black">
                      <span className={mealPlanBreakdown.isHybrid ? 'text-amber-900' : 'text-violet-900'}>
                        {mealPlanBreakdown.isHybrid
                          ? '💳 Pago Híbrido (saldo + excedente hoy)'
                          : '✨ 100% cubierto por tu Billetera VIP'}
                      </span>
                      <span className={mealPlanBreakdown.isHybrid ? 'text-amber-900' : 'text-violet-900'}>
                        {formatCOP(mealPlanBreakdown.outOfPocketSubtotal)}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-emerald-900 font-bold">
                      <span className="truncate pr-2">
                        🎟️ Cubre: {mealPlanBreakdown.qualifyingItemName}
                      </span>
                      <span className="shrink-0">-{formatCOP(mealPlanBreakdown.discountAmount)}</span>
                    </div>
                    {mealPlanBreakdown.itemUpgradeDiff > 0 && (
                      <div className="flex items-center justify-between text-amber-800">
                        <span>↗ Diferencia por plato superior</span>
                        <span className="font-bold">+{formatCOP(mealPlanBreakdown.itemUpgradeDiff)}</span>
                      </div>
                    )}
                    {mealPlanBreakdown.extrasAmount > 0 && (
                      <div className="flex items-center justify-between text-stone-600">
                        <span>✨ Extras / modificadores</span>
                        <span className="font-bold">+{formatCOP(mealPlanBreakdown.extrasAmount)}</span>
                      </div>
                    )}
                    {mealPlanBreakdown.otherItemsAmount > 0 && (
                      <div className="flex items-center justify-between text-stone-600">
                        <span>🍽️ Otros ítems del carrito</span>
                        <span className="font-bold">+{formatCOP(mealPlanBreakdown.otherItemsAmount)}</span>
                      </div>
                    )}
                    <div className="pt-1 border-t border-emerald-200/70 flex items-center justify-between font-black">
                      <span className={mealPlanBreakdown.isHybrid ? 'text-amber-900' : 'text-emerald-800'}>
                        {mealPlanBreakdown.isHybrid
                          ? '💳 Pago Híbrido (1 crédito + saldo hoy)'
                          : '✨ 100% cubierto por tu crédito de hoy'}
                      </span>
                      <span className={mealPlanBreakdown.isHybrid ? 'text-amber-900' : 'text-emerald-800'}>
                        {formatCOP(mealPlanBreakdown.outOfPocketSubtotal)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
        {packagingFeeTotal > 0 && (fulfillmentType === 'takeaway' || fulfillmentType === 'delivery') && (
          <div className="flex justify-between items-center mb-1 animate-in fade-in slide-in-from-right-2">
            <span className="text-sm text-neutral-500 font-medium">Empaque</span>
            <span className="text-sm font-semibold text-neutral-700">{formatCOP(packagingFeeTotal)}</span>
          </div>
        )}
        {fulfillmentType === 'delivery' && (
          <div className="flex justify-between items-center mb-1 animate-in fade-in slide-in-from-right-2">
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-neutral-500 font-medium">Costo de Domicilio</span>
              {deliveryFee === 0 && isFreeDeliveryPromoActive && (
                <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                  {isMealPlanDeliveryCovered ? 'Plan Todo Incluido' : freeDeliveryPromo?.name ? 'Promo' : 'Cupón'}
                </span>
              )}
            </div>
            <span className={`text-sm font-semibold ${deliveryFee > 0 ? 'text-emerald-700' : isFreeDeliveryPromoActive ? 'text-emerald-600 font-black' : 'text-neutral-600'}`}>
              {deliveryFee > 0 ? formatCOP(deliveryFee) : isMealPlanDeliveryCovered ? 'Incluido en tu Plan 🛵' : isFreeDeliveryPromoActive ? '¡GRATIS! 🎉' : dynamicDelivery ? (dynamicDeliveryQuote.ready ? 'Gratis por cercanía' : 'Confirma el pin') : '$ 0'}
            </span>
          </div>
        )}
        {isTipEnabled && (
          <div className="flex justify-between items-center mb-1">
            <label className="flex items-center gap-2 cursor-pointer group">
              <div className="relative flex items-center">
                <input
                  type="checkbox"
                  checked={includeTip}
                  onChange={(e) => setIncludeTip(e.target.checked)}
                  className="w-4 h-4 text-[#2f4131] bg-gray-100 border-gray-300 rounded focus:ring-[#2f4131] cursor-pointer"
                />
              </div>
              <span className="text-sm text-neutral-500 font-medium group-hover:text-neutral-700 transition-colors">
                Incluir servicio voluntario ({tipPercentage}%)
              </span>
            </label>
            <span className="text-sm font-semibold text-neutral-700">
              {includeTip ? formatCOP(serviceFeeAmount) : '-'}
            </span>
          </div>
        )}
        {!isTipEnabled && (
          <div className="flex justify-between items-center text-sm text-neutral-400">
            <span>Sin costo de servicio</span>
            <span>-</span>
          </div>
        )}
      </div>
    );
  };

  const renderMobileStickyBar = () => {
    if (items.length === 0) return null;

    if (blockedByStore) {
      return (
        <div
          className="px-4 pt-3 bg-amber-50 border-t border-amber-200"
          style={{ paddingBottom: "max(0.9rem, calc(env(safe-area-inset-bottom, 0px) + 0.65rem))" }}
        >
          <div className="flex items-center gap-2.5">
            <Icon icon="solar:clock-circle-bold" className="text-amber-600 text-xl shrink-0" />
            <div className="min-w-0 text-xs">
              <p className="font-black text-amber-950">
                {storeStatusInfo.isScheduleClosed ? '🌙 Fuera de Horario' : '🔒 Cocina en Pausa'}
              </p>
              <p className="text-amber-800 truncate">
                {storeStatusInfo.message || 'Tus platos quedan guardados para cuando abramos.'}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (!isWithinOrderLimit && !isPOSMode) {
      return (
        <div
          className="px-4 pt-3 bg-neutral-900 text-neutral-100"
          style={{ paddingBottom: "max(0.9rem, calc(env(safe-area-inset-bottom, 0px) + 0.65rem))" }}
        >
          <p className="text-xs font-semibold">
            El restaurante alcanzó su límite de pedidos este mes. Intenta más tarde.
          </p>
        </div>
      );
    }

    const isDirectConfirm = (initialMesa || isPOSMode) && !isDarkKitchen && (!hasRestrictedItems || isPOSMode);

    return (
      <div
        className="px-4 pt-2.5 bg-white flex items-center justify-between gap-3"
        style={{ paddingBottom: "max(0.85rem, calc(env(safe-area-inset-bottom, 0px) + 0.6rem))" }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Total</span>
            {discountAmount > 0 && (
              <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 rounded-full">
                -{formatCOP(discountAmount)}
              </span>
            )}
          </div>
          <p className="text-xl font-black tracking-tight text-[#2f4131] tabular-nums leading-tight">
            {formatCOP(finalTotal)}
          </p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (isDirectConfirm) {
              handleConfirmOrder(e);
            } else {
              setShowFulfillmentSelector(true);
            }
          }}
          disabled={!items.length || (isDirectConfirm && isSubmitting)}
          className="flex min-h-[48px] px-5 py-2 items-center justify-center gap-2 rounded-2xl bg-[#2f4131] active:bg-[#202c21] text-white shadow-lg shadow-[#2f4131]/20 transition-all active:scale-[0.98] cursor-pointer touch-manipulation select-none shrink-0 disabled:opacity-50"
        >
          {isDirectConfirm && isSubmitting ? (
            <Icon icon="line-md:loading-loop" className="text-lg pointer-events-none" />
          ) : (
            <div className="flex flex-col items-start text-left leading-tight pointer-events-none">
              <span className="text-sm font-black flex items-center gap-1.5">
                {isDirectConfirm
                  ? 'Confirmar Pedido'
                  : requiresScheduledOrder
                  ? 'Continuar'
                  : 'Elegir entrega'}
                <Icon icon="heroicons:arrow-right" className="text-base" />
              </span>
              {requiresScheduledOrder && !isDirectConfirm && (
                <span className="text-[10px] font-semibold text-white/80">
                  📅 {selectedScheduleDisplay}
                </span>
              )}
            </div>
          )}
        </button>
      </div>
    );
  };

  const renderCheckoutFooter = (idSuffix = "") => {
    if (items.length === 0) return null;
    const toggleId = `paid-toggle-${idSuffix}`;
    return (
      <div className="w-full bg-white border-t border-neutral-100 shadow-[0_-10px_40px_rgba(0,0,0,0.03)] transition-all">
        {renderSummarySection()}
        
        <div
          className={`px-4 pt-3 sm:px-6 sm:pt-4 ${idSuffix === 'desktop' ? 'pb-8 sm:pb-6' : 'pb-6'}`}
          style={idSuffix === 'mobile' ? { paddingBottom: "max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))" } : undefined}
        >
          <div className="flex items-center justify-between mb-4">
            <span className="text-base sm:text-lg font-bold text-neutral-900">Total</span>
            <span className="text-2xl sm:text-3xl font-black tracking-tight text-[#2f4131]">
              {formatCOP(finalTotal)}
            </span>
          </div>
          
          <div className="flex flex-col gap-2.5">
            {(blockedByStore) ? (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2">
                <Icon icon="solar:clock-circle-bold" className="text-amber-600 text-2xl flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-xs font-black text-amber-950 uppercase tracking-wide">
                    {storeStatusInfo.isScheduleClosed ? '🌙 Fuera de Horario de Atención' : '🔒 Cocina en Pausa Temporal'}
                  </p>
                  <p className="text-xs font-medium text-amber-800 mt-1 leading-snug">
                    {storeStatusInfo.message || 'En este momento no estamos recibiendo pedidos. Tus platos quedan guardados en el carrito para cuando abramos.'}
                  </p>
                </div>
              </div>
            ) : (!isWithinOrderLimit && !isPOSMode) ? (
              <div className="bg-neutral-900 rounded-2xl p-5 flex items-start gap-3.5 animate-in fade-in slide-in-from-bottom-2 shadow-xl shadow-neutral-900/10">
                <div className="text-neutral-400 mt-0.5 flex-shrink-0">
                  <Icon icon="heroicons:information-circle" className="text-2xl" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-neutral-100 leading-snug">
                    El restaurante ha alcanzado su límite de pedidos por este mes. Por favor, intenta de nuevo más tarde.
                  </p>
                </div>
              </div>
            ) : !showFulfillmentSelector && !initialMesa && !isPOSMode ? (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowFulfillmentSelector(true);
                  }}
                  disabled={!items.length || (blockedByStore)}
                  className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl text-base font-bold shadow-lg bg-[#2f4131] active:bg-[#202c21] text-white shadow-[#2f4131]/20 sm:hover:-translate-y-0.5 sm:hover:bg-[#202c21] transition-all active:scale-[0.98] cursor-pointer touch-manipulation select-none relative z-10 disabled:opacity-50 disabled:grayscale disabled:pointer-events-none"
                >
                  <Icon icon={hasRestrictedItems ? "heroicons:calendar" : (fulfillmentType === 'takeaway' ? "heroicons:shopping-bag" : isDarkKitchen ? "heroicons:truck" : "heroicons:sparkles")} className="text-xl pointer-events-none" />
                  <span className="pointer-events-none">
                    {(blockedByStore)
                      ? "Restaurante Cerrado"
                      : requiresScheduledOrder
                      ? `Programar pedido (${selectedScheduleDisplay})`
                      : (fulfillmentType === 'takeaway' 
                          ? "Elegir entrega y horario"
                          : (isDarkKitchen ? "Elegir entrega y horario" : "Confirmar Pedido"))}
                  </span>
                </button>
              </div>
            ) : !showFulfillmentSelector && (initialMesa || isPOSMode) && !isDarkKitchen && (!hasRestrictedItems || isPOSMode) ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleConfirmOrder(e);
                }}
                disabled={isSubmitting || !items.length}
                className={`flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl text-base font-bold shadow-lg transition-all active:scale-[0.98] cursor-pointer touch-manipulation select-none relative z-10 ${
                  isSubmitting
                  ? "bg-neutral-200 text-neutral-400 cursor-not-allowed shadow-none"
                  : "bg-[#2f4131] active:bg-[#202c21] text-white shadow-[#2f4131]/20 sm:hover:-translate-y-0.5 sm:hover:bg-[#202c21]"
                }`}
              >
                {isSubmitting ? (
                  <Icon icon="line-md:loading-loop" className="text-xl pointer-events-none" />
                ) : (
                  <>
                    <Icon icon="heroicons:sparkles" className="text-xl pointer-events-none" />
                    <span className="pointer-events-none">Confirmar Pedido</span>
                  </>
                )}
              </button>
            ) : (
              <div className="flex flex-col gap-3 animate-in slide-in-from-bottom-4 duration-300">
                <OrderFulfillmentPicker
                  modes={fulfillmentModes}
                  type={fulfillmentType}
                  onType={setFulfillmentType}
                  scheduled={isScheduled}
                  onScheduled={setIsScheduled}
                  time={scheduledTime}
                  onTime={setScheduledTime}
                  requiresScheduling={requiresScheduledOrder}
                  minScheduleLabel={preorderScheduleConfig.minScheduleLabel}
                  quickSlots={preorderScheduleConfig.quickSlots}
                  selectedScheduleLabel={selectedScheduleDisplay}
                />

                {/* Unified Customer Leads Section */}
                {isLeadRequired && (
                  <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 shadow-sm animate-in slide-in-from-top-2 space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-[10px] font-black text-amber-600 uppercase tracking-widest">
                        {fulfillmentType === 'delivery' ? 'Datos de Contacto y Entrega' : 'Datos de Contacto'}
                      </label>
                      <span className="text-[10px] font-bold text-amber-500 bg-white px-2 py-0.5 rounded-full border border-amber-100">REQUERIDO</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                       <div className="flex items-center gap-2 bg-white px-3 h-11 rounded-xl border border-amber-200 focus-within:ring-2 focus-within:ring-amber-200/50 transition-all">
                          <Icon icon="heroicons:user" className="text-amber-500 text-lg flex-shrink-0" />
                          <input 
                            type="text" 
                            placeholder="Nombre Completo"
                            value={customerName || ""}
                            onChange={e => {
                              setCustomerName(e.target.value);
                              localStorage.setItem("aa_customer_name", e.target.value);
                            }}
                            className="w-full bg-transparent border-none focus:ring-0 text-base sm:text-sm font-medium placeholder:text-amber-300"
                          />
                       </div>
                       <div className="flex items-center gap-2 bg-white px-3 h-11 rounded-xl border border-amber-200 focus-within:ring-2 focus-within:ring-amber-200/50 transition-all">
                          <Icon icon="heroicons:phone" className="text-amber-500 text-lg flex-shrink-0" />
                          <input 
                            type="tel" 
                            placeholder="Celular / WhatsApp (ej: 310 123 4567)"
                            value={customerPhone || ""}
                            onChange={e => {
                              setCustomerPhone(e.target.value);
                              localStorage.setItem("aa_customer_phone", e.target.value);
                            }}
                            className="w-full bg-transparent border-none focus:ring-0 text-base sm:text-sm font-medium placeholder:text-amber-300"
                          />
                       </div>
                       {fulfillmentType === 'delivery' && (
                         <>
                           <AddressInputWithMap
                             value={deliveryAddress || ""}
                             onChange={(newAddress) => {
                               setDeliveryAddress(newAddress);
                               localStorage.setItem("aa_delivery_address", newAddress);
                             }}
                             onLocationSelect={(info) => {
                               setDeliveryLocationInfo(info);
                             }}
                             currentLocation={currentLocation}
                             orderSubtotal={total}
                             freeDeliveryPromo={freeDeliveryPromo}
                           />
                           <div className="flex items-center gap-2 bg-white px-3 h-11 rounded-xl border border-amber-200 focus-within:ring-2 focus-within:ring-amber-200/50 transition-all">
                              <Icon icon="heroicons:chat-bubble-bottom-center-text" className="text-amber-500 text-lg flex-shrink-0" />
                              <input 
                                type="text" 
                                placeholder="Indicaciones (Apto, torre, conjunto, timbre)"
                                value={deliveryNotes || ""}
                                onChange={e => {
                                  setDeliveryNotes(e.target.value);
                                  localStorage.setItem("aa_delivery_notes", e.target.value);
                                }}
                                className="w-full bg-transparent border-none focus:ring-0 text-base sm:text-sm font-medium placeholder:text-amber-300"
                              />
                           </div>
                         </>
                       )}
                    </div>
                  </div>
                )}
                
                {/* Customer Payment Method Section */}
                {!isPOSMode && isLeadRequired && (
                  <div className="p-4 bg-white rounded-2xl border border-amber-200/90 shadow-sm space-y-3.5 animate-in slide-in-from-top-2">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-[10px] font-black text-amber-800 uppercase tracking-widest flex items-center gap-1.5">
                        <Icon icon="heroicons:credit-card" className="text-sm text-amber-600" />
                        Método de Pago
                      </label>
                      <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                        REQUERIDO
                      </span>
                    </div>

                    {availablePaymentTypes.length === 0 && (
                      <div role="status" className="space-y-2 text-sm text-neutral-600">
                        <p>{checkoutPaymentsLoading ? 'Cargando medios de pago…' : 'No hay medios de pago disponibles. Si hubo un problema de conexión, puedes reintentar sin perder tu pedido.'}</p>
                        <button type="button" disabled={checkoutPaymentsLoading} onClick={() => {
                          refreshPayments();
                          if (currentLocation?.independent_payments) refreshLocationPayments();
                        }} className="rounded-lg border border-amber-300 px-3 py-2 font-semibold text-amber-900 disabled:opacity-50">
                          Reintentar cargar medios de pago
                        </button>
                      </div>
                    )}
                    {/* Options grid */}
                    <div className={`grid gap-2 ${
                      availablePaymentTypes.length === 1 
                        ? 'grid-cols-1' 
                        : availablePaymentTypes.length === 2 
                          ? 'grid-cols-2' 
                          : 'grid-cols-3'
                    }`}>
                      {availablePaymentTypes.map(pt => {
                        const isSelected = customerPaymentType === pt.id;
                        const colorStyles = pt.color === 'emerald'
                          ? {
                              selected: 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm scale-[1.02]',
                              iconBg: 'bg-emerald-600 text-white'
                            }
                          : pt.color === 'blue'
                          ? {
                              selected: 'border-blue-600 bg-blue-50 text-blue-950 shadow-sm scale-[1.02]',
                              iconBg: 'bg-blue-600 text-white'
                            }
                          : {
                              selected: 'border-indigo-600 bg-indigo-50 text-indigo-950 shadow-sm scale-[1.02]',
                              iconBg: 'bg-indigo-600 text-white'
                            };

                        return (
                          <button
                            key={pt.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setCustomerPaymentType(pt.id)}
                            className={`flex flex-col items-center justify-center p-2 sm:p-2.5 rounded-xl border-2 transition-all gap-0.5 sm:gap-1 text-center min-w-0 ${
                              isSelected
                                ? colorStyles.selected
                                : 'border-neutral-200 bg-neutral-50/70 text-neutral-600 hover:border-neutral-300'
                            }`}
                          >
                            <div className={`p-1.5 rounded-lg ${isSelected ? colorStyles.iconBg : 'bg-neutral-200/80 text-neutral-600'}`}>
                              <Icon icon={pt.icon} className="text-lg" />
                            </div>
                            <span className="text-[10px] sm:text-[11px] font-black tracking-tight truncate max-w-full">{pt.label}</span>
                            <span className="text-[8px] sm:text-[9px] text-neutral-400 font-semibold leading-none">{pt.sub}</span>
                          </button>
                        );
                      })}
                    </div>

                    {customerPaymentType === 'fiado' && (
                      <p role="status" className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950">
                        Fiado autorizado para este celular. Tu pedido quedará pendiente de pago en tu cuenta.
                      </p>
                    )}
                    {/* Sub-panel: EFECTIVO */}
                    {customerPaymentType === 'cash' && (
                      <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-xl space-y-2.5 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black text-emerald-900">¿Con cuánto vas a pagar?</span>
                          <span className="text-[10px] text-emerald-700 font-medium">para alistar tu cambio</span>
                        </div>
                        
                        {/* Denomination quick pills */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCashTenderedType('exact')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all border ${
                              cashTenderedType === 'exact'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-100/50'
                            }`}
                          >
                            Exacto
                          </button>
                          <button
                            type="button"
                            onClick={() => setCashTenderedType('50000')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all border ${
                              cashTenderedType === '50000'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-100/50'
                            }`}
                          >
                            $50.000
                          </button>
                          <button
                            type="button"
                            onClick={() => setCashTenderedType('100000')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all border ${
                              cashTenderedType === '100000'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-100/50'
                            }`}
                          >
                            $100.000
                          </button>
                          <button
                            type="button"
                            onClick={() => setCashTenderedType('custom')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all border ${
                              cashTenderedType === 'custom'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-100/50'
                            }`}
                          >
                            Otro
                          </button>
                        </div>

                        {/* Custom Cash Input */}
                        {cashTenderedType === 'custom' && (
                          <div className="flex items-center gap-2 bg-white px-3 h-10 rounded-lg border border-emerald-300 focus-within:ring-2 focus-within:ring-emerald-400/30">
                            <span className="text-emerald-700 font-bold text-sm">$</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              placeholder={`Ingresa el monto (mínimo ${formatCOP(finalTotal)})`}
                              value={customCashAmount}
                              onChange={(e) => setCustomCashAmount(e.target.value)}
                              className="w-full bg-transparent border-none focus:ring-0 text-sm font-bold text-neutral-900 placeholder:text-neutral-300"
                            />
                          </div>
                        )}

                        {/* Dynamic Change indicator pill */}
                        {cashTenderedType === 'exact' ? (
                          <div className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5 pt-0.5">
                            <Icon icon="heroicons:check-circle" className="text-emerald-600 text-base" />
                            <span>Pagas el valor exacto: <strong>{formatCOP(finalTotal)}</strong> (no necesitas cambio).</span>
                          </div>
                        ) : effectiveCashAmount > finalTotal ? (
                          <div className="p-2.5 rounded-xl bg-white border border-emerald-200 text-[11px] font-bold text-emerald-900 flex items-center justify-between shadow-xs">
                            <span className="flex items-center gap-1.5 text-emerald-800">
                              <Icon icon="heroicons:sparkles" className="text-base text-emerald-600" />
                              Llevarte de cambio:
                            </span>
                            <span className="text-sm font-black text-emerald-700 tabular-nums">
                              {formatCOP(cashChange)}
                            </span>
                          </div>
                        ) : effectiveCashAmount === finalTotal ? (
                          <div className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5 pt-0.5">
                            <Icon icon="heroicons:check-circle" className="text-emerald-600 text-base" />
                            <span>Pagas el valor exacto: <strong>{formatCOP(finalTotal)}</strong>.</span>
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] font-bold text-red-700 flex items-center gap-1.5">
                            <Icon icon="heroicons:exclamation-triangle" className="text-base text-red-500 flex-shrink-0" />
                            <span>El monto (${formatCOP(effectiveCashAmount)}) debe ser mayor o igual al total ({formatCOP(finalTotal)}).</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Sub-panel: TRANSFERENCIA / NEQUI / BRE-B */}
                    {customerPaymentType === 'transfer' && (
                      <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-xl space-y-2.5 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between">
                          <p className="text-[11px] font-bold text-blue-900 flex items-center gap-1.5">
                            <Icon icon="heroicons:device-phone-mobile" className="text-base text-blue-600" />
                            Transferencia Nequi o Llave Bre-B
                          </p>
                        </div>

                        {/* List configured transfer accounts */}
                        {transferMethods.length > 0 ? (
                          <div className="space-y-2">
                            {transferMethods.map(m => (
                              <div key={m.id} className="p-2.5 bg-white rounded-lg border border-blue-200/80 shadow-2xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-slate-800">
                                    {m.details?.bank_name || m.name} ({m.details?.account_type || 'Billetera Digital'})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(m.details?.account_number);
                                      toast.success('Número de cuenta copiado');
                                    }}
                                    className="text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded border border-blue-200 transition-colors flex items-center gap-1 cursor-pointer touch-manipulation"
                                    title="Copiar número"
                                  >
                                    <Icon icon="heroicons:clipboard" className="text-xs" />
                                    <span>Copiar</span>
                                  </button>
                                </div>
                                <div className="flex items-baseline justify-between text-xs font-mono font-bold text-slate-900">
                                  <span className="text-sm tracking-wide text-blue-950 font-black">{m.details?.account_number}</span>
                                  {m.details?.holder_name && (
                                    <span className="text-[10px] font-sans font-medium text-slate-500">
                                      Titular: {m.details.holder_name}
                                    </span>
                                  )}
                                </div>
                                {m.details?.bre_b_key && (
                                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100">
                                    <span className="font-semibold text-emerald-700">⚡ Llave Bre-B:</span>
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-mono font-bold text-emerald-900 text-xs">{m.details.bre_b_key}</span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          navigator.clipboard.writeText(m.details.bre_b_key);
                                          toast.success('Llave Bre-B copiada');
                                        }}
                                        className="text-[10px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 cursor-pointer touch-manipulation"
                                      >
                                        Copiar
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-blue-800/90 leading-relaxed font-medium">
                            Transfiere a nuestra cuenta Nequi o Llave Bre-B. Al confirmar tu pedido te compartiremos los datos y número para reportar el comprobante de pago.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Sub-panel: DATÁFONO */}
                    {customerPaymentType === 'card' && (
                      <div className="p-3.5 bg-indigo-50/80 border border-indigo-200 rounded-xl space-y-1.5 animate-in fade-in duration-200">
                        <p className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5">
                          <Icon icon="heroicons:credit-card" className="text-base text-indigo-600" />
                          Cobro con Datáfono al entregar
                        </p>
                        <p className="text-[11px] text-indigo-800/90 leading-relaxed font-medium">
                          El domiciliario llevará un datáfono inalámbrico para cobrarte en físico con tu tarjeta débito o crédito (Visa, Mastercard, etc.).
                        </p>
                      </div>
                    )}
                  </div>
                )}
                
                {isPOSMode && (
                  <div className="flex flex-col gap-3 p-4 bg-neutral-50 rounded-2xl border border-neutral-200">
                    <div className="flex items-center justify-between">
                      <label htmlFor={toggleId} className={`text-xs font-black cursor-pointer transition-colors uppercase tracking-widest ${isPaid ? 'text-emerald-600' : 'text-neutral-500'}`}>
                        {isPaid ? "PAGO RECIBIDO" : "PENDIENTE DE PAGO"}
                      </label>
                      <div className="relative inline-flex items-center cursor-pointer">
                        <input 
                          id={toggleId}
                          type="checkbox"
                          checked={isPaid}
                          onChange={(e) => setIsPaid(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                      </div>
                    </div>

                    {isPaid && (
                      <div className="pt-3 border-t border-neutral-200 animate-in fade-in slide-in-from-top-2">
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest mb-2">Método de Pago</p>
                        <div className="grid grid-cols-2 gap-2">
                          {activeMethods.length > 0 ? (
                            activeMethods.map(method => (
                              <button
                                key={method.id}
                                type="button"
                                onClick={() => setPaymentMethod(method.id)}
                                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                                  paymentMethod === method.id 
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-sm' 
                                    : 'bg-white border-neutral-200 text-neutral-500 hover:border-neutral-300'
                                }`}
                              >
                                <Icon icon={method.icon || 'heroicons:banknotes'} className="text-sm" />
                                {method.name}
                              </button>
                            ))
                          ) : (
                            <div className="col-span-2 py-2 text-center text-[10px] text-neutral-400 bg-neutral-50 rounded-lg border border-dashed border-neutral-200 uppercase font-black">
                              Sin métodos de pago
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!isLeadValid && checkoutBlockers.length > 0 && (
                  <div role="status" aria-live="polite" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                    <p className="font-bold">Para confirmar tu pedido:</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {checkoutBlockers.map(message => <li key={message}>{message}</li>)}
                    </ul>
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFulfillmentSelector(false)}
                    className="w-12 h-14 flex items-center justify-center rounded-2xl bg-neutral-100 text-neutral-500 hover:bg-neutral-200 transition-colors"
                  >
                    <Icon icon="heroicons:arrow-left" className="text-xl" />
                  </button>
                  {!isWithinOrderLimit && !isPOSMode ? (
                    <div className="flex-1 bg-neutral-900 rounded-2xl p-4 flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2 shadow-lg shadow-neutral-900/5">
                      <Icon icon="heroicons:information-circle" className="text-neutral-400 text-xl flex-shrink-0" />
                      <span className="text-[11px] font-semibold text-neutral-100 leading-tight">
                        El restaurante ha alcanzado su límite de pedidos por este mes. Por favor, intenta de nuevo más tarde.
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleConfirmOrder(e);
                      }}
                      disabled={isSubmitting || !items.length}
                      className={`flex-1 h-14 rounded-2xl font-bold flex items-center justify-center gap-2 shadow-lg transition-all active:scale-95 cursor-pointer touch-manipulation select-none relative z-10 ${
                        isSubmitting
                        ? "bg-neutral-200 text-neutral-400 cursor-not-allowed shadow-none"
                        : "bg-[#2f4131] active:bg-[#202c21] text-white shadow-[#2f4131]/20 sm:hover:-translate-y-0.5 sm:hover:bg-[#202c21]"
                      }`}
                    >
                      {isSubmitting ? (
                        <Icon icon="line-md:loading-loop" className="text-xl pointer-events-none" />
                      ) : (
                        <>
                          <Icon icon={isScheduled ? "heroicons:calendar" : "heroicons:sparkles"} className="text-xl pointer-events-none" />
                          <span className="pointer-events-none">{isScheduled ? "Confirmar Pedido Programado" : "Confirmar Pedido"}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (

    <Portal>
      <>
        <div className="fixed inset-0 z-[500] flex items-end justify-center sm:items-center sm:p-4">
        {/* Overlay */}
        <div
          className="absolute inset-0 bg-neutral-900/60 backdrop-blur-sm transition-opacity"
          onClick={onClose}
          aria-hidden
        />

        {/* Modal Window */}
        <div
          className={`relative w-full h-full max-h-full ${
            items.length > 0
              ? 'sm:h-[88vh] sm:max-h-[860px] sm:min-h-[480px]'
              : 'sm:h-auto sm:max-h-[85vh]'
          } ${showSuccess ? 'sm:min-h-[600px]' : ''} rounded-none sm:rounded-[32px] bg-white shadow-2xl flex flex-col sm:max-w-2xl md:max-w-4xl lg:max-w-5xl transition-all overflow-hidden`}
          role="dialog"
          aria-modal="true"
        >

          {/* Header */}
          <div 
            className="flex-shrink-0 flex items-center justify-between px-4 pb-3 pt-4 sm:px-6 sm:pt-6 sm:pb-4 border-b border-neutral-100"
            style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 16px)" }}
          >
            <div className="flex items-center gap-3">
              <div className="bg-[#2f4131]/10 p-2 rounded-full hidden sm:flex items-center justify-center">
                <Icon icon="heroicons:shopping-cart" className="text-[24px] text-[#2f4131]" />
              </div>
              {showFulfillmentSelector && (
                <button
                  type="button"
                  onClick={() => setShowFulfillmentSelector(false)}
                  className="md:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-bold transition-colors shrink-0"
                >
                  <Icon icon="heroicons:arrow-left" className="text-base" />
                  <span>Volver</span>
                </button>
              )}
              <div>
                <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-neutral-900">
                  {showFulfillmentSelector ? "Entrega y Pago" : "Tu Pedido"}
                </h2>
                <p className="text-xs sm:text-sm text-neutral-500 font-medium sm:mt-0.5">
                  {showFulfillmentSelector ? "Completa tus datos de despacho" : `${items.length} ${items.length === 1 ? "artículo" : "artículos"}`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearRequest}
                  className="rounded-full p-2.5 text-neutral-400 hover:bg-red-50 hover:text-red-500 transition-colors hidden sm:flex"
                  aria-label="Vaciar carrito"
                  title="Vaciar carrito"
                >
                  <Icon icon="heroicons:trash" className="text-[20px]" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-neutral-100 p-2 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900 transition-colors"
                aria-label="Cerrar modal"
              >
                <Icon icon="heroicons:x-mark" className="text-[20px] sm:text-[24px]" />
              </button>
            </div>
          </div>

          {/* Body Container */}
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row relative">
            {/* Left Column (Items) */}
            <div className={`flex-1 min-h-0 overflow-y-auto bg-neutral-50/50 sm:bg-white relative flex flex-col custom-scrollbar ${showFulfillmentSelector ? 'hidden md:flex' : 'flex'}`}>
              
              {/* Fulfillment Type Selector (Only if not in POS mode or if allowed) */}
              {!isPOSMode && items.length > 0 && (
                <div className="px-4 pt-4 sm:px-6">

                  {/* Delivery Radius Information */}
                  {fulfillmentType === 'delivery' && Number.isFinite(deliveryLimitMeters) && (
                    <div className="mb-4 bg-[#cba258]/10 border border-[#cba258]/20 rounded-xl p-3 flex items-start gap-3">
                      <div className="bg-[#cba258] p-1.5 rounded-lg flex-shrink-0">
                        <Icon icon="heroicons:information-circle" className="text-white text-lg" />
                      </div>
                      <div>
                        <p className="text-[13px] text-[#8a6d3b] font-bold leading-snug">
                          Cobertura de Domicilios
                        </p>
                        <p className="text-xs text-[#8a6d3b]/80 font-medium mt-0.5">
                          Entregamos hasta <span className="font-bold text-[#8a6d3b]">{(deliveryLimitMeters / 1000).toLocaleString('es-CO')} km estimados</span> desde esta sede.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            {items.length ? (
              <div className="flex flex-col">
                {items.map((it, idx) => {
                  const unit = getItemUnit(it);
                  const qty = Number(it.qty || 1);
                  const lineTotal = unit * qty;
                  // Resolve image: try item first, then look up from DB products
                  const dbProduct = allDBProducts.find(p => p.id === (it.productId || it.id));
                  const targetProduct = productsMap.get(String(it.productId || it.id)) || dbProduct;
                  const isItemRestricted = !isPOSMode && targetProduct?.is_schedule_available === false;
                  const itemForImage = { ...it, image_url: it.image_url || it.image || dbProduct?.image_url };
                  const imageSrc = getProductImage(itemForImage);
                  return (
                    <div key={idx} className={`group relative border-b border-neutral-100/80 p-4 sm:px-6 sm:py-4 transition-colors ${isItemRestricted ? 'bg-amber-50/50 hover:bg-amber-50/70' : 'bg-white hover:bg-white/90'}`}>
                      <div className="flex items-start gap-4 sm:gap-5">
                        {imageSrc ? (
                          <AAImage
                            src={imageSrc}
                            alt=""
                            aria-hidden="true"
                            className={`h-16 w-16 sm:h-20 sm:w-20 flex-shrink-0 rounded-2xl object-cover shadow-sm bg-neutral-100 border border-neutral-200/50 ${isItemRestricted ? 'opacity-75 saturate-50' : ''}`}
                          />
                        ) : (
                          <div className="h-16 w-16 sm:h-20 sm:w-20 flex-shrink-0 rounded-2xl bg-neutral-100 border border-neutral-200/50 flex items-center justify-center">
                            <Icon icon="heroicons:photo" className="w-6 h-6 text-neutral-300" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 pr-2">
                              <h3 className="text-base sm:text-lg font-bold text-neutral-900 leading-tight">{it.name}</h3>
                              {it.variant && (
                                <p className="text-sm text-neutral-500 mt-0.5">{it.variant}</p>
                              )}
                              {isItemRestricted && (
                                <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 bg-sky-100/90 border border-sky-300 px-2.5 py-0.5 rounded-md">
                                  <Icon icon="heroicons:calendar" className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                  <span>📅 Pre-orden {targetProduct?.schedule_label ? `(${targetProduct.schedule_label})` : ''}</span>
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col items-end">
                              <p className="whitespace-nowrap font-extrabold text-[#2f4131] sm:text-lg">
                                {formatCOP(lineTotal)}
                              </p>
                              <button
                                type="button"
                                onClick={() => removeItem?.(it)}
                                className="mt-2 text-xs font-medium text-neutral-400 hover:text-red-500 transition-colors sm:opacity-0 sm:group-hover:opacity-100"
                              >
                                Eliminar
                              </button>
                            </div>
                          </div>

                          {/* Opciones extras (Modifiers) */}
                          <div className="mt-2">
                            {renderOptionsPills(it.options)}
                          </div>

                          {/* Controles de cantidad y Notas */}
                          <div className="mt-4 flex items-center justify-between">
                            <div className="inline-flex items-center rounded-lg bg-neutral-100 p-0.5 border border-neutral-200">
                              <button
                                type="button"
                                onClick={() => handleDecrement(it, idx)}
                                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md bg-white text-neutral-600 shadow-sm border border-neutral-200/50 hover:text-neutral-900 hover:bg-neutral-50 active:scale-95 transition-all focus:outline-none"
                              >-
                              </button>
                              <span className="w-10 text-center text-sm sm:text-base font-bold text-neutral-900 tabular-nums">
                                {it.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => increment?.(idx)}
                                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md bg-white text-neutral-600 shadow-sm border border-neutral-200/50 hover:text-neutral-900 hover:bg-neutral-50 active:scale-95 transition-all focus:outline-none"
                              >+
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => setOpenNoteIndex(openNoteIndex === idx ? null : idx)}
                              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                it.note || openNoteIndex === idx
                                  ? "text-[#cba258] bg-[#cba258]/10"
                                  : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                              }`}
                            >
                              <Icon icon="heroicons:pencil" className="h-3.5 w-3.5" />
                              {it.note ? "Editar nota" : "Añadir nota"}
                            </button>
                          </div>

                          {/* Nota Toggleable */}
                          {(openNoteIndex === idx || it.note) && (
                            <div className="mt-3 overflow-hidden rounded-xl bg-amber-50/80 p-2.5 ring-1 ring-amber-200/50">
                              <input
                                type="text"
                                value={it.note || ""}
                                onChange={(e) => setItemNote(idx, e.target.value)}
                                placeholder="Ejem: sin cebolla, sin pitillo..."
                                className="w-full bg-transparent p-1 text-sm text-neutral-800 placeholder:text-neutral-400 focus:outline-none font-medium"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full min-h-[400px] text-center px-6">
                <div className="rounded-full bg-neutral-50 p-6 mb-5 ring-1 ring-neutral-200/50">
                  <Icon icon="heroicons:shopping-bag" className="h-12 w-12 text-neutral-300" />
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">Tu carrito está vacío</h3>
                <p className="text-neutral-500 max-w-[260px] leading-relaxed">
                  ¿Aún no decides? Explora nuestro menú y encuentra algo delicioso.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-8 rounded-full bg-[#2f4131] px-8 py-3 text-sm font-bold text-white shadow-lg shadow-[#2f4131]/20 hover:bg-[#202c21] hover:-translate-y-0.5 transition-all"
                >
                  Ver el menú
                </button>
              </div>
            )}

            {/* Nota general */}
            {items.length > 0 && (
              <div className="p-4 sm:px-6 sm:py-4 pb-6 sm:pb-6 mt-auto border-t border-neutral-100 bg-white">
                <div className="rounded-2xl bg-neutral-50 p-4 ring-1 ring-neutral-200/60 focus-within:ring-[#2f4131]/30 focus-within:bg-white transition-all">
                  <div className="flex items-center gap-2 mb-2">
                    <Icon icon="heroicons:document-text" className="h-4 w-4 text-neutral-400" />
                    <label className="text-xs font-bold uppercase tracking-widest text-neutral-500">Instrucciones Especiales</label>
                  </div>
                  <textarea
                    value={note ?? ""}
                    onChange={(e) => setNote?.(e.target.value)}
                    placeholder="Ej: Tráiganlo cuando lleguemos todos, pago en efectivo..."
                    className="w-full bg-transparent text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none font-medium min-h-[50px] resize-none"
                    rows={2}
                  />
                </div>
              </div>
            )}

            {/* Upselling Banner Mobile (Inside scrollable left column) */}
            <div className="md:hidden mt-auto">
              {upsellProducts.length > 0 && !showFulfillmentSelector && (
                <div className="bg-amber-50/50 border-t border-amber-100/50 py-4 px-4 sm:px-6">
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="text-sm font-bold text-[#cba258] flex items-center gap-1.5">
                      <Icon icon="heroicons:sparkles" className="text-lg" />
                      ¿Acompañas tu pedido con esto?
                    </h4>
                  </div>
                  
                  <div className="flex overflow-x-auto gap-3 pb-2 snap-x snap-mandatory hide-scrollbar">
                    {upsellProducts.map(prod => {
                      const imgSrc = getProductImage(prod);
                      const fallbackEmoji = prod.subcategory?.includes('Smoothie') ? '🫐' : 
                                            prod.subcategory?.includes('Cafetería') ? '☕' : 
                                            prod.subcategory?.includes('Autor') ? '🧊' : 
                                            prod.categorySlug === 'boku-snacks' ? '🥟' : 
                                            (prod.categorySlug === 'boku-postres' || prod.subcategory?.includes('Postres') || prod.subcategory?.includes('Trufas')) ? '🍫' :
                                            prod.categorySlug === 'bebidas' ? '🥤' : '✨';
                      return (
                        <div key={prod.id} className="bg-white rounded-2xl p-2.5 shadow-sm border border-amber-100/60 flex flex-col items-center flex-shrink-0 w-36 snap-start">
                          <div className="w-full h-20 rounded-xl overflow-hidden mb-2 bg-neutral-100 border border-neutral-200/40 flex items-center justify-center shrink-0 relative">
                            {imgSrc ? (
                              <AAImage 
                                src={imgSrc} 
                                alt={prod.name}
                                className="w-full h-full object-cover" 
                              />
                            ) : (
                              <div className="w-full h-full bg-gradient-to-br from-amber-50 to-orange-50/70 flex flex-col items-center justify-center text-amber-700/70 p-1">
                                <span className="text-2xl mb-0.5">{fallbackEmoji}</span>
                                <span className="text-[9px] font-bold text-amber-800/60 uppercase tracking-wider text-center line-clamp-1">
                                  {prod.subcategory || 'BOKU'}
                                </span>
                              </div>
                            )}
                          </div>
                          <div className="text-center w-full mb-2">
                            <p className="text-[12px] font-bold text-neutral-900 line-clamp-1 leading-snug" title={prod.name}>{prod.name}</p>
                            <p className="text-[11px] font-extrabold text-[#2f4131] mt-0.5">{formatCOP(prod.price)}</p>
                          </div>
                          <button 
                            onClick={() => handleAddUpsell(prod)}
                            className="w-full h-7 rounded-xl bg-amber-100 text-[#cba258] flex items-center justify-center text-[11px] font-bold shrink-0 hover:bg-[#cba258] hover:text-white transition-all active:scale-95 gap-1"
                          >
                            <Icon icon="heroicons:plus" className="text-xs" /> Agregar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Step-1 Summary, VIP/Coupon & Schedule Picker (Inside unified scroll) */}
            {items.length > 0 && !showFulfillmentSelector && (
              <div className="md:hidden border-t border-neutral-100 bg-white pb-4">
                {renderSummarySection()}
              </div>
            )}
          </div>
          
          {/* Right Column (Upselling + Footer) - Visible only on Desktop */}
          {items.length > 0 && (
            <div className="hidden md:flex w-full md:w-[390px] lg:w-[440px] flex-shrink-0 flex-col bg-neutral-50 md:border-l border-neutral-200 z-10 relative h-full min-h-0 overflow-y-auto overscroll-contain custom-scrollbar">
              
              {/* Upselling Banner (Scrollable) */}
              {upsellProducts.length > 0 && !showFulfillmentSelector && (
                <div className="bg-amber-50/40 py-5 px-4 sm:px-6 flex-shrink-0">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="text-sm font-bold text-[#cba258] flex items-center gap-1.5 leading-tight">
                      <Icon icon="heroicons:sparkles" className="text-lg" />
                      ¿Acompañas tu pedido con esto?
                    </h4>
                  </div>
                  
                  <div className="grid grid-cols-1 gap-3">
                    {upsellProducts.map(prod => {
                      const imgSrc = getProductImage(prod);
                      const fallbackEmoji = prod.subcategory?.includes('Smoothie') ? '🫐' : 
                                            prod.subcategory?.includes('Cafetería') ? '☕' : 
                                            prod.subcategory?.includes('Autor') ? '🧊' : 
                                            prod.categorySlug === 'boku-snacks' ? '🥟' : 
                                            (prod.categorySlug === 'boku-postres' || prod.subcategory?.includes('Postres') || prod.subcategory?.includes('Trufas')) ? '🍫' :
                                            prod.categorySlug === 'bebidas' ? '🥤' : '✨';
                      return (
                        <div key={prod.id} className="bg-white rounded-2xl p-3 shadow-sm border border-amber-100/60 flex items-center gap-3 transition-colors hover:border-amber-200">
                          <div className="w-14 h-14 rounded-xl overflow-hidden bg-neutral-100 border border-neutral-200/40 shrink-0 flex items-center justify-center">
                            {imgSrc ? (
                              <AAImage 
                                src={imgSrc} 
                                alt={prod.name}
                                className="w-full h-full object-cover" 
                              />
                            ) : (
                              <div className="w-full h-full bg-gradient-to-br from-amber-50 to-orange-50/70 flex items-center justify-center text-xl">
                                {fallbackEmoji}
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-neutral-900 truncate" title={prod.name}>{prod.name}</p>
                            <p className="text-xs font-semibold text-[#2f4131]">{formatCOP(prod.price)}</p>
                          </div>
                          <button 
                            onClick={() => handleAddUpsell(prod)}
                            className="w-8 h-8 rounded-full bg-amber-100 text-[#cba258] flex items-center justify-center shrink-0 hover:bg-[#cba258] hover:text-white transition-colors active:scale-95"
                          >
                            <Icon icon="heroicons:plus" className="text-lg" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Footer con formulario y checkout (Scrollable) */}
              <div className="flex-1 min-h-0">
                {renderCheckoutFooter('desktop')}
              </div>
            </div>
          )}

            {/* Mobile Checkout Form (Full height view when in checkout step) */}
            {showFulfillmentSelector && (
              <div className="md:hidden flex-1 min-h-0 overflow-y-auto overscroll-contain bg-white">
                {renderCheckoutFooter('mobile')}
              </div>
            )}
          </div>

          {/* Mobile Compact Sticky Bar (Only when in items review step) */}
          {!showFulfillmentSelector && items.length > 0 && (
            <div className="md:hidden flex-shrink-0 bg-white border-t border-neutral-200/80 shadow-[0_-8px_24px_rgba(0,0,0,0.06)]">
              {renderMobileStickyBar()}
            </div>
          )}
          
          {/* Full-drawer Success View */}

          {showSuccess && (
            <div className="absolute inset-0 z-[200] bg-white flex flex-col items-center justify-start sm:justify-center p-4 sm:p-8 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] text-center animate-in fade-in zoom-in duration-300 rounded-t-[28px] sm:rounded-[32px] overflow-y-auto overflow-x-hidden min-h-[500px]">
                <div className="flex flex-col items-center justify-center py-4 sm:py-8 px-2 sm:px-6 text-center space-y-4 sm:space-y-6 animate-in fade-in zoom-in duration-300 w-full max-w-md mx-auto">
                    <div className="w-20 h-20 sm:w-24 sm:h-24 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-500 shadow-sm shadow-emerald-100/50">
                      <Icon icon="solar:check-circle-bold" className="text-5xl sm:text-6xl" />
                    </div>
                    
                    <div className="space-y-1.5 sm:space-y-2">
                      <h2 className="text-2xl sm:text-4xl font-black text-gray-900 leading-tight">
                        {isPOSMode ? "¡Pedido Confirmado!" : "¡Pedido Recibido!"}
                      </h2>
                      <p className="text-gray-500 font-medium text-base sm:text-lg">
                        Tu pedido <span className="text-gray-900 font-black text-lg sm:text-xl">#{lastOrderId ? lastOrderId.slice(-4).toUpperCase() : ""}</span> ha sido registrado.
                      </p>
                    </div>
                      
                    {/* Mesa o Cliente info */}
                    {(fulfillmentType === 'dine_in' && getTable()) && (
                      <div className="mt-2 sm:mt-4 inline-flex items-center gap-2 bg-gray-50 px-4 py-2 rounded-xl border border-gray-100">
                        <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">Mesa</span>
                        <span className="text-base sm:text-lg font-black text-brand-primary">{getTable()}</span>
                      </div>
                    )}

                    {/* Resumen Detallado de lo que pidió el cliente */}
                    {confirmedOrderSnapshot && confirmedOrderSnapshot.items?.length > 0 && (
                      <div className="w-full max-w-sm mx-auto bg-neutral-50/90 border border-neutral-200/90 rounded-2xl p-4 text-left shadow-sm space-y-3 mt-3 animate-in fade-in duration-300">
                        <div className="flex items-center justify-between border-b border-neutral-200/70 pb-2">
                          <div className="flex items-center gap-1.5">
                            <Icon icon="solar:bag-smile-bold" className="text-emerald-700 text-base" />
                            <span className="text-[11px] font-black uppercase tracking-wider text-neutral-600">Lo que pediste</span>
                          </div>
                          <span className="text-xs font-black text-neutral-900">{formatCOP(confirmedOrderSnapshot.finalTotal)}</span>
                        </div>
                        {confirmedOrderSnapshot.discountAmount > 0 && (
                          <div className="flex justify-between items-center text-xs text-emerald-700 font-bold bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200/70">
                            <span className="flex items-center gap-1">
                              <Icon icon="solar:ticket-sale-bold" />
                              <span>Descuento aplicado ({confirmedOrderSnapshot.appliedCoupon?.code || 'Cupón'}):</span>
                            </span>
                            <span>-{formatCOP(confirmedOrderSnapshot.discountAmount)}</span>
                          </div>
                        )}
                        <div className="divide-y divide-neutral-200/50 max-h-48 overflow-y-auto pr-1 space-y-2">
                          {confirmedOrderSnapshot.items.map((it, idx) => (
                            <div key={idx} className="pt-2 first:pt-0 flex justify-between items-start gap-2 text-xs">
                              <div className="min-w-0 flex-1">
                                <p className="font-bold text-neutral-900 leading-tight">
                                  <span className="text-emerald-700 font-black mr-1">{it.qty || 1}x</span>
                                  {it.name}
                                </p>
                                {it.options && Object.keys(it.options).length > 0 && (
                                  <p className="text-[10px] text-neutral-500 mt-0.5 leading-snug">
                                    {Object.entries(it.options)
                                      .map(([k, v]) => `${translateGroup(k)}: ${Array.isArray(v) ? v.join(', ') : v}`)
                                      .join(' • ')}
                                  </p>
                                )}
                                {it.note && (
                                  <p className="text-[10px] italic text-amber-700 mt-0.5">Nota: {it.note}</p>
                                )}
                              </div>
                              <span className="font-bold text-neutral-700 shrink-0 text-xs">
                                {formatCOP((it.unitPrice || 0) * (it.qty || 1))}
                              </span>
                            </div>
                          ))}
                        </div>
                        {confirmedOrderSnapshot.formattedAddress && (
                          <div className="pt-2 border-t border-neutral-200/70 text-[11px] text-neutral-600 flex items-start gap-1.5">
                            <Icon icon="solar:map-point-bold" className="text-emerald-600 shrink-0 text-sm mt-0.5" />
                            <span className="truncate">{confirmedOrderSnapshot.formattedAddress}</span>
                          </div>
                        )}
                        {confirmedOrderSnapshot.paymentMethodSummary && (
                          <div className="text-[10px] font-semibold text-neutral-400 flex items-center justify-between">
                            <span>Método: {confirmedOrderSnapshot.paymentMethodSummary}</span>
                            <span className="capitalize">{confirmedOrderSnapshot.fulfillmentType === 'delivery' ? '🛵 Domicilio' : confirmedOrderSnapshot.fulfillmentType === 'dine_in' ? '🍽️ En Mesa' : '🛍️ Para Llevar'}</span>
                          </div>
                        )}
                      </div>
                    )}
                    {isPOSMode && (
                      <div className="mt-4 sm:mt-8 p-4 sm:p-8 bg-white border border-gray-100 rounded-3xl sm:rounded-[3rem] shadow-2xl shadow-black/5 flex flex-col items-center gap-4 sm:gap-6 animate-in slide-in-from-bottom-6 delay-150 duration-700 w-full">
                        <div className="flex flex-col items-center gap-1">
                          <p className="text-[10px] sm:text-[11px] font-black text-gray-400 uppercase tracking-[0.25em]">QR Seguimiento Cliente</p>
                          <p className="text-xs sm:text-sm font-medium text-gray-400">Escanea para seguir el estado en tiempo real</p>
                        </div>
                        <div className="p-4 sm:p-8 bg-white rounded-2xl sm:rounded-[2.5rem] ring-8 sm:ring-[12px] ring-gray-50/50 flex items-center justify-center shadow-inner max-w-[200px] sm:max-w-none">
                          <div className="relative">
                            <QRCode 
                              value={`${window.location.origin}/${brandSlug}/#order/${lastOrderId}`}
                              size={180}
                              level="H"
                              style={{ height: "auto", maxWidth: "100%", width: "100%" }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {!isPOSMode && fulfillmentType !== 'dine_in' && !isPaid && (() => {
                      const proofPhone = normalizeWhatsAppNumber(currentLocation?.whatsapp || settings?.whatsapp_number_orders || menuBrand?.whatsapp_number || menuBrand?.phone || '');
                      const proofOrderCode = lastOrderId ? lastOrderId.slice(-4).toUpperCase() : '';
                      const proofMsg = encodeURIComponent('¡Hola! 👋 Envío el comprobante de pago de mi pedido #' + proofOrderCode + '. ✨');
                      const proofUrl = 'https://wa.me/' + proofPhone + '?text=' + proofMsg;

                      // Si es transferencia (Nequi / Bre-B / Daviplata / Banco), pedimos el comprobante por WhatsApp
                      if (customerPaymentType === 'transfer') {
                        const transferMethodsWithDetails = transferMethods;

                        return (
                          <div className="mt-4 sm:mt-6 w-full max-w-sm mx-auto space-y-3">
                            <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 sm:p-5 text-center space-y-3">
                              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-orange-100 rounded-full flex items-center justify-center mx-auto">
                                <Icon icon="solar:wallet-bold" className="text-xl sm:text-2xl text-orange-500" />
                              </div>
                              <div>
                                <p className="text-xs sm:text-sm font-bold text-gray-800 mb-0.5">Confirmación de Pago</p>
                                <p className="text-xs text-gray-500 leading-relaxed">
                                  Para iniciar la preparación, realiza la transferencia a la siguiente cuenta y envía tu comprobante por WhatsApp:
                                </p>
                              </div>

                              {/* Destination accounts */}
                              {transferMethodsWithDetails.length > 0 && (
                                <div className="space-y-2 text-left bg-white p-3 rounded-xl border border-orange-200/80 text-xs">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Cuentas para transferir:
                                  </p>
                                  {transferMethodsWithDetails.map(m => (
                                    <div key={m.id} className="p-2 bg-slate-50 rounded-lg border border-slate-200/60 space-y-1">
                                      <div className="flex items-center justify-between">
                                        <span className="font-bold text-slate-800">{m.details.bank_name || m.name}</span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard.writeText(m.details.account_number);
                                            toast.success('Número copiado');
                                          }}
                                          className="text-[10px] font-bold text-orange-700 bg-orange-100 hover:bg-orange-200 px-2 py-0.5 rounded transition-colors"
                                        >
                                          Copiar
                                        </button>
                                      </div>
                                      <p className="font-mono font-bold text-slate-900 text-xs">{m.details.account_number}</p>
                                      {m.details.holder_name && (
                                        <p className="text-[10px] text-slate-500">Titular: {m.details.holder_name}</p>
                                      )}
                                      {m.details.bre_b_key && (
                                        <p className="text-[11px] font-semibold text-emerald-700 pt-0.5">
                                          ⚡ Llave Bre-B: <span className="font-mono font-bold text-emerald-900">{m.details.bre_b_key}</span>
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              <a
                                href={proofUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full bg-[#25D366] text-white font-bold py-3 sm:py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 text-xs sm:text-sm shadow-[0_4px_14px_rgba(37,211,102,0.3)] hover:shadow-[0_6px_20px_rgba(37,211,102,0.4)] hover:-translate-y-0.5 transition-all"
                              >
                                <Icon icon="logos:whatsapp-icon" className="text-lg sm:text-xl" />
                                Enviar Comprobante
                              </a>
                            </div>
                          </div>
                        );
                      }

                      // Si es efectivo, recordamos tener listo el dinero y el cambio si aplica
                      if (customerPaymentType === 'cash') {
                        return (
                          <div className="mt-4 sm:mt-6 w-full max-w-sm mx-auto">
                            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 text-center">
                              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-2.5 sm:mb-3">
                                <Icon icon="solar:bill-list-bold" className="text-xl sm:text-2xl text-emerald-600" />
                              </div>
                              <p className="text-xs sm:text-sm font-black text-gray-800 mb-1">Pago en Efectivo al Recibir</p>
                              <p className="text-xs text-gray-500 leading-relaxed mb-2">
                                Ten listo tu dinero en efectivo al momento de recibir tu pedido.
                              </p>
                              {cashChange > 0 ? (
                                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold">
                                  <span>💵 Tu cambio a devolver:</span>
                                  <span className="font-black">{formatCOP(cashChange)}</span>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-emerald-100/60 text-emerald-700 text-[11px] font-semibold">
                                  <span>✅ Pago exacto al entregar</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }

                      if (customerPaymentType === 'fiado') {
                        return <p className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-center text-sm text-indigo-950">Pedido registrado como fiado. El pago sigue pendiente.</p>;
                      }
                      // Si es datáfono / tarjeta física contra entrega
                      if (customerPaymentType === 'card') {
                        return (
                          <div className="mt-4 sm:mt-6 w-full max-w-sm mx-auto">
                            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 sm:p-5 text-center">
                              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-2.5 sm:mb-3">
                                <Icon icon="solar:card-bold" className="text-xl sm:text-2xl text-indigo-600" />
                              </div>
                              <p className="text-xs sm:text-sm font-black text-gray-800 mb-1">Pago con Datáfono al Recibir</p>
                              <p className="text-xs text-gray-500 leading-relaxed">
                                El repartidor o personal llevará el datáfono para procesar tu pago con tarjeta física al momento de la entrega.
                              </p>
                            </div>
                          </div>
                        );
                      }

                      return null;
                    })()}
                </div>

                <div className="w-full max-w-md mx-auto space-y-2.5 sm:space-y-3 pb-2">
                  {isPOSMode ? (
                    <>
                      <button
                        onClick={() => {
                          clearCart();
                          resetStates();
                          sessionStorage.removeItem("aa_current_mesa");
                          sessionStorage.removeItem("aa_pos_mode");
                          sessionStorage.removeItem("aa_manual_type");
                          const targetUrl = `/${brandSlug}/?admin_page=waiter#admin`;
                          window.location.href = targetUrl;
                        }}
                        className="w-full bg-gray-900 text-white py-3.5 sm:py-5 min-h-[48px] rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-3 transition-all active:scale-95 shadow-xl shadow-black/10 hover:bg-black"
                      >
                        <Icon icon="solar:hamburger-menu-bold" className="text-lg sm:text-xl" />
                        Ir al Mapa de Mesas
                      </button>
                      
                      <button
                        onClick={() => {
                          clearCart();
                          resetStates();
                          setShowSuccess(false);
                          onClose();
                        }}
                        className="w-full bg-white text-gray-900 border-2 border-gray-100 py-3.5 sm:py-5 min-h-[48px] rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-3 transition-all active:scale-95 hover:bg-gray-50 hover:border-gray-200"
                      >
                        <Icon icon="solar:camera-add-bold" className="text-lg sm:text-xl" />
                        Tomar Nuevo Pedido
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          window.location.href = `#order/${lastOrderId}`;
                          setShowSuccess(false);
                        }}
                        className="w-full bg-brand-primary text-white py-3.5 sm:py-5 min-h-[48px] rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 sm:gap-3 transition-all active:scale-95 shadow-xl shadow-brand-primary/20"
                      >
                        Seguir Mi Pedido
                        <Icon icon="solar:arrow-right-line-duotone" className="text-lg sm:text-xl" />
                      </button>

                      {/* Customer Support WhatsApp button */}
                      {(!isPOSMode && (currentLocation?.whatsapp || settings?.whatsapp_number_orders || menuBrand?.whatsapp_number || menuBrand?.phone)) && (
                        <button
                          type="button"
                          onClick={() => {
                            const rawPhone = currentLocation?.whatsapp || settings?.whatsapp_number_orders || menuBrand?.whatsapp_number || menuBrand?.phone || '';
                            const cleanPhone = rawPhone.replace(/\D/g, '');
                            const orderNum = lastOrderId ? lastOrderId.slice(-4).toUpperCase() : '';
                            const text = encodeURIComponent(`Hola, acabo de hacer el pedido #${orderNum} en ${currentLocation?.business_name || settings?.business_name || 'su restaurante'} y tengo una consulta.`);
                            const targetPhone = cleanPhone.startsWith('57') ? cleanPhone : `57${cleanPhone}`;
                            window.open(`https://wa.me/${targetPhone}?text=${text}`, '_blank');
                          }}
                          className="w-full bg-emerald-50 text-emerald-800 border border-emerald-200/80 py-3 sm:py-4 min-h-[44px] rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-all active:scale-95 hover:bg-emerald-100/70"
                        >
                          <Icon icon="logos:whatsapp-icon" className="text-lg sm:text-xl" />
                          ¿Dudas sobre tu pedido? Escríbenos
                        </button>
                      )}
                      
                      <button
                        onClick={() => {
                          setShowSuccess(false);
                          onClose();
                        }}
                        className="w-full py-2.5 sm:py-4 text-xs sm:text-sm text-gray-400 font-bold hover:text-gray-600 transition-colors"
                      >
                        Cerrar Menú
                      </button>
                    </>
                  )}
                </div>
            </div>
          )}
        </div>
      </div>
      
      {/* Diálogo de Confirmación */}
      {confirmingClear && (
        <Portal>
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full max-w-sm rounded-[24px] bg-white p-6 shadow-2xl animate-in zoom-in-95 duration-200"
            >
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50 mb-4">
                <Icon icon="heroicons:trash" className="h-8 w-8 text-red-500" />
              </div>
              <h3 className="text-center text-lg font-bold text-neutral-900 mb-2">
                ¿Vaciar todo el carrito?
              </h3>
              <p className="text-center text-sm text-neutral-500 mb-6">
                Esta acción eliminará todos los productos de tu pedido actual.
              </p>
              
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  className="flex-1 rounded-xl bg-neutral-100 py-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  ref={confirmBtnRef}
                  onClick={clearCartNow}
                  className="flex-1 rounded-xl bg-red-500 py-3 text-sm font-semibold text-white shadow-sm hover:bg-red-600 transition-colors"
                >
                  Vaciar carrito
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
      </>
    </Portal>
  );
}
