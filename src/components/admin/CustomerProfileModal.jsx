import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, Phone, ShoppingBag, Calendar, DollarSign, 
  TrendingUp, Star, MessageSquare, ExternalLink,
  ChevronRight, Clock, MapPin, Hash, Users, Zap, Ghost, MinusCircle,
  AlertTriangle, Tag, CheckCircle2, Trash2, Check, CreditCard, Wallet, Banknote, HandCoins, Smartphone,
  Crown, ArrowRight, Pencil, Plus, Mail, Home, Briefcase
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Portal from '../Portal';
import CustomerRouteMap from '../maps/CustomerRouteMap';
import { supabase } from '../../config/supabase';
import { usePaymentMethods } from '../../hooks/usePaymentMethods';
import { useAuth } from '../../context/AuthContext';
import { useMenuData } from '../../context/MenuDataContext';
import {
  PLAN_MODES,
  BILLING_CYCLES,
  getConfiguredMealPlans,
  getPlanMode,
  normalizePhoneDigits
} from '../../utils/mealPlans';

const SEGMENT_CONFIG = {
  vip: { 
    label: 'VIP', 
    color: 'text-emerald-800', 
    bg: 'bg-emerald-50', 
    border: 'border-emerald-200', 
    badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: Star 
  },
  frecuente: { 
    label: 'Frecuente', 
    color: 'text-emerald-700', 
    bg: 'bg-emerald-50', 
    border: 'border-emerald-200', 
    badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: TrendingUp 
  },
  nuevo: { 
    label: 'Nuevo', 
    color: 'text-sky-700', 
    bg: 'bg-sky-50', 
    border: 'border-sky-200', 
    badgeBg: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: Zap 
  },
  dormido: { 
    label: 'Enfriándose', 
    color: 'text-amber-800', 
    bg: 'bg-amber-50', 
    border: 'border-amber-200', 
    badgeBg: 'bg-amber-50 text-amber-900 border-amber-200',
    icon: Clock 
  },
  perdido: { 
    label: 'En riesgo', 
    color: 'text-orange-700', 
    bg: 'bg-orange-50', 
    border: 'border-orange-200', 
    badgeBg: 'bg-orange-50 text-orange-800 border-orange-200',
    icon: Ghost 
  },
  friccion: { 
    label: 'Cancelado', 
    color: 'text-rose-700', 
    bg: 'bg-rose-50', 
    border: 'border-rose-200', 
    badgeBg: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: AlertTriangle 
  },
};

export default function CustomerProfileModal(props) {
  if (!props.isOpen || !props.customer) return null;
  return <CustomerProfileModalInner {...props} />;
}

function CustomerProfileModalInner({ 
  customer, 
  isOpen, 
  onClose, 
  brandName = 'Nuestro Restaurante', 
  onNavigateToPromotions,
  onSettleOrder,
  onAdjustOrder,
  onUpdateStage,
  onArchiveCustomer,
  onUpdateProfile,
  onLogContact
}) {
  const { paymentMethods: brandMethods } = usePaymentMethods();
  const { activeBrand } = useAuth();
  const { restaurantSettings, currentLocation } = useMenuData();

  // CRUD de datos básicos del cliente (Nombre, Celular, Email)
  const [editingBasic, setEditingBasic] = useState(false);
  const [basicName, setBasicName] = useState(() => customer.name || '');
  const [basicPhone, setBasicPhone] = useState(() => customer.phone || '');
  const [basicEmail, setBasicEmail] = useState(() => customer.email || customer.appAccountEmail || '');
  const [savingBasic, setSavingBasic] = useState(false);

  // Libreta de Múltiples Direcciones con Mapa
  const [addresses, setAddresses] = useState(() => {
    if (Array.isArray(customer.savedAddresses) && customer.savedAddresses.length > 0) {
      return customer.savedAddresses;
    }
    if (customer.address) {
      return [{
        id: 'addr-initial',
        label: 'Principal',
        address: customer.address,
        notes: customer.deliveryNotes || '',
        coords: customer.addressCoords || null,
        is_default: true
      }];
    }
    return [];
  });
  const [editingAddressId, setEditingAddressId] = useState(null); // 'new' | address.id | null
  const [addrLabel, setAddrLabel] = useState('Casa');
  const [addrText, setAddrText] = useState('');
  const [addrNotes, setAddrNotes] = useState('');
  const [addrCoords, setAddrCoords] = useState(null);
  const [showAddrMap, setShowAddrMap] = useState(false);
  const [savingAddr, setSavingAddr] = useState(false);

  const sedeCoords = useMemo(() => {
    const lat = Number(currentLocation?.latitude);
    const lng = Number(currentLocation?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      return [lat, lng];
    }
    return [5.0221, -74.0048]; // fallback Zipaquirá centro si la sede aún no tiene pin
  }, [currentLocation?.latitude, currentLocation?.longitude]);

  const handleSaveBasicInfo = async (e) => {
    e?.preventDefault?.();
    if (!basicName.trim() || !onUpdateProfile) return;
    setSavingBasic(true);
    try {
      await onUpdateProfile(
        customer.key,
        {
          name: basicName.trim(),
          phone: basicPhone.trim(),
          email: basicEmail.trim(),
        },
        customer.customerId || null
      );
      setEditingBasic(false);
    } finally {
      setSavingBasic(false);
    }
  };

  const openNewAddressForm = () => {
    setEditingAddressId('new');
    setAddrLabel(addresses.length === 0 ? 'Casa' : 'Trabajo');
    setAddrText('');
    setAddrNotes('');
    setAddrCoords(null);
    setShowAddrMap(false);
  };

  const openEditAddressForm = (addr) => {
    setEditingAddressId(addr.id);
    setAddrLabel(addr.label || 'Casa');
    setAddrText(addr.address || '');
    setAddrNotes(addr.notes || '');
    setAddrCoords(addr.coords || null);
    setShowAddrMap(false);
  };

  const persistAddresses = async (nextList) => {
    setAddresses(nextList);
    if (!onUpdateProfile) return;
    setSavingAddr(true);
    try {
      const def = nextList.find(a => a.is_default) || nextList[0] || null;
      await onUpdateProfile(
        customer.key,
        {
          addresses: nextList,
          address: def?.address || '',
        },
        customer.customerId || null
      );
    } finally {
      setSavingAddr(false);
    }
  };

  const handleSaveAddress = async () => {
    if (!addrText.trim()) return;
    const isNew = editingAddressId === 'new';
    const entry = {
      id: isNew ? `addr-${Date.now()}` : editingAddressId,
      label: addrLabel.trim() || 'Dirección',
      address: addrText.trim(),
      notes: addrNotes.trim(),
      coords: addrCoords && Number.isFinite(Number(addrCoords.lat)) && Number.isFinite(Number(addrCoords.lng))
        ? { lat: Number(addrCoords.lat), lng: Number(addrCoords.lng) }
        : null,
      is_default: isNew ? addresses.length === 0 : Boolean(addresses.find(a => a.id === editingAddressId)?.is_default)
    };
    const nextList = isNew
      ? [...addresses, entry]
      : addresses.map(a => (a.id === editingAddressId ? entry : a));
    await persistAddresses(nextList);
    setEditingAddressId(null);
    setShowAddrMap(false);
  };

  const handleSetDefaultAddress = async (addrId) => {
    const nextList = addresses.map(a => ({ ...a, is_default: a.id === addrId }));
    await persistAddresses(nextList);
  };

  const handleDeleteAddress = async (addrId) => {
    if (!window.confirm('¿Eliminar esta dirección guardada?')) return;
    let nextList = addresses.filter(a => a.id !== addrId);
    if (nextList.length > 0 && !nextList.some(a => a.is_default)) {
      nextList = nextList.map((a, idx) => ({ ...a, is_default: idx === 0 }));
    }
    await persistAddresses(nextList);
    if (editingAddressId === addrId) setEditingAddressId(null);
  };

  // Plan Comercial VIP en vivo para este cliente
  const [livePlans, setLivePlans] = useState(() => getConfiguredMealPlans(restaurantSettings));
  const [togglingPlan, setTogglingPlan] = useState(false);

  useEffect(() => {
    const bid = activeBrand?.id;
    if (!bid) return;
    let cancelled = false;
    supabase
      .from('restaurant_settings')
      .select('id, location_id, brand_concepts')
      .eq('brand_id', bid)
      .then(({ data }) => {
        if (cancelled || !Array.isArray(data)) return;
        const brandRow = data.find(r => !r.location_id) || data[0] || null;
        setLivePlans(getConfiguredMealPlans(brandRow));
      });
    return () => { cancelled = true; };
  }, [activeBrand?.id, customer.key]);

  const customerVipPlan = useMemo(() => {
    const phone10 = normalizePhoneDigits(customer.phone || customer.key);
    if (!phone10) return null;
    return (livePlans || []).find(p => normalizePhoneDigits(p.customer_phone) === phone10) || null;
  }, [livePlans, customer.phone, customer.key]);

  const handleOpenVipPlans = (existingPlan = null) => {
    try {
      sessionStorage.setItem('aluna_vip_prefill', JSON.stringify({
        name: customer.name || '',
        phone: customer.phone || '',
        email: customer.email || '',
        address: customer.address || '',
        delivery_notes: customer.deliveryNotes || '',
        dietary_notes: memPreferences || customer.preferences || '',
        planId: existingPlan ? (existingPlan.id || existingPlan.code) : null,
      }));
    } catch {
      // ignore storage errors
    }
    onClose();
    window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { page: 'vip_plans' } }));
  };

  const handleToggleVipPlanStatus = async (plan) => {
    if (!activeBrand?.id || !plan) return;
    const isPaused = plan.status === 'paused';
    const nextStatus = isPaused ? 'active' : 'paused';
    const confirmMsg = isPaused
      ? `¿Reactivar el plan VIP de ${customer.name}?`
      : `¿Pasar a ${customer.name} a Cliente Normal (pausar su plan VIP)? Sus precios volverán a ser los normales hasta que lo reactives.`;
    if (!window.confirm(confirmMsg)) return;

    setTogglingPlan(true);
    try {
      const { data: rsRows, error } = await supabase
        .from('restaurant_settings')
        .select('id, brand_concepts')
        .eq('brand_id', activeBrand.id);
      if (error) throw error;

      const updatedPlans = (livePlans || []).map(p =>
        (p.id || p.code) === (plan.id || plan.code)
          ? { ...p, status: nextStatus, updated_at: new Date().toISOString() }
          : p
      );

      await Promise.all(
        (rsRows || []).map(row => {
          const existingConcepts = Array.isArray(row.brand_concepts) ? row.brand_concepts : [];
          const mealConcept = existingConcepts.find(c => c && c.id === 'meal_plans_config') || { id: 'meal_plans_config' };
          const nextConcepts = [
            ...existingConcepts.filter(c => c && c.id !== 'meal_plans_config'),
            { ...mealConcept, plans: updatedPlans, updated_at: new Date().toISOString() }
          ];
          return supabase
            .from('restaurant_settings')
            .update({ brand_concepts: nextConcepts })
            .eq('id', row.id);
        })
      );

      setLivePlans(updatedPlans);
    } catch (err) {
      alert('No se pudo actualizar el estado del plan: ' + (err.message || 'Error'));
    } finally {
      setTogglingPlan(false);
    }
  };

  // Estado local editable para Memoria del Cliente (100% libre, cero etiquetas quemadas)
  const [memTags, setMemTags] = useState(() => Array.isArray(customer.tags) ? customer.tags : []);
  const [tagDraft, setTagDraft] = useState('');
  const [memPreferences, setMemPreferences] = useState(() => customer.preferences || '');
  const [memBirthday, setMemBirthday] = useState(() => customer.birthday || '');
  const [memNotes, setMemNotes] = useState(() => customer.crmNotes || '');
  const [savingMem, setSavingMem] = useState(false);
  const [memSavedMsg, setMemSavedMsg] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all' | 'unpaid' | 'paid' | 'cancelled'
  const [historyLimit, setHistoryLimit] = useState(15);

  const addCustomTag = () => {
    const clean = tagDraft.trim();
    if (!clean) return;
    setMemTags(prev => (prev.includes(clean) ? prev : [...prev, clean]));
    setTagDraft('');
  };

  const removeCustomTag = (tag) => {
    setMemTags(prev => prev.filter(t => t !== tag));
  };

  const handleSaveMemory = async () => {
    if (!onUpdateProfile) return;
    setSavingMem(true);
    try {
      await onUpdateProfile(
        customer.key,
        {
          tags: memTags,
          preferences: memPreferences.trim(),
          birthday: memBirthday,
          notes: memNotes.trim(),
        },
        customer.customerId || null
      );
      setMemSavedMsg(true);
      setTimeout(() => setMemSavedMsg(false), 2500);
    } finally {
      setSavingMem(false);
    }
  };

  const availablePaymentMethods = useMemo(() => {
    const mapStyle = (name = '', type = '') => {
      const lower = (name + ' ' + type).toLowerCase();
      let icon = Wallet;
      let color = 'text-emerald-700 bg-emerald-50 border-emerald-200';
      if (lower.includes('nequi') || lower.includes('bre-b') || lower.includes('breb')) {
        icon = Smartphone;
        color = 'text-purple-700 bg-purple-50 border-purple-200';
      } else if (lower.includes('daviplata')) {
        icon = Smartphone;
        color = 'text-rose-700 bg-rose-50 border-rose-200';
      } else if (lower.includes('tarjeta') || lower.includes('card') || lower.includes('datafono') || lower.includes('bold')) {
        icon = CreditCard;
        color = 'text-blue-700 bg-blue-50 border-blue-200';
      } else if (lower.includes('bancolombia')) {
        icon = CreditCard;
        color = 'text-amber-800 bg-amber-50 border-amber-200';
      }
      return { icon, color };
    };

    const financeAccounts = activeBrand?.config?.financials?.accounts || [];
    if (financeAccounts.length > 0) {
      return financeAccounts.map(acc => {
        const { icon, color } = mapStyle(acc.name, acc.type);
        return {
          id: acc.name,
          label: acc.name,
          icon,
          color
        };
      });
    }

    if (brandMethods && brandMethods.length > 0) {
      return brandMethods
        .filter(m => m.is_active !== false)
        .map(m => {
          const { icon, color } = mapStyle(m.name, m.type);
          return {
            id: m.name || m.type || 'efectivo',
            label: m.name,
            icon,
            color
          };
        });
    }
    // Canales reales por defecto para Boku Bento (SIN Bancolombia)
    return [
      { id: 'efectivo', label: 'Efectivo (Gaveta física)', icon: Wallet, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
      { id: 'nequi', label: 'Nequi / Bre-B', icon: Smartphone, color: 'text-purple-700 bg-purple-50 border-purple-200' }
    ];
  }, [brandMethods, activeBrand]);

  const [settlingOrder, setSettlingOrder] = useState(null); // specific order object or 'all'
  const [settleCustomAmount, setSettleCustomAmount] = useState('');
  const [settleMode, setSettleMode] = useState('historical'); // 'historical' | 'today'
  const [selectedPayMethod, setSelectedPayMethod] = useState('efectivo');
  const [isSubmittingSettle, setIsSubmittingSettle] = useState(false);
  const [showStageSelector, setShowStageSelector] = useState(false);

  // Estados para modal de ajuste de pedido / cortesía / exoneración de domicilio
  const [adjustingOrder, setAdjustingOrder] = useState(null);
  const [adjustFixedTotal, setAdjustFixedTotal] = useState('');
  const [adjustDiscountAmount, setAdjustDiscountAmount] = useState('');
  const [adjustDeliveryFee, setAdjustDeliveryFee] = useState(0);
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustMode, setAdjustMode] = useState('fixedTotal'); // 'fixedTotal' | 'amount'
  const [isSubmittingAdjust, setIsSubmittingAdjust] = useState(false);

  const currentSegment = customer.segment || 'ocasional';
  const seg = SEGMENT_CONFIG[currentSegment] || SEGMENT_CONFIG.ocasional;
  const isFriction = currentSegment === 'friccion';
  const totalOwed = Number(customer.totalOwed || 0);
  
  const formatCurrency = (val) => new Intl.NumberFormat('es-CO', { 
    style: 'currency', 
    currency: 'COP', 
    maximumFractionDigits: 0 
  }).format(val || 0);

  const formatDate = (date) => new Date(date).toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const handleOpenAdjust = (order) => {
    setAdjustingOrder(order);
    const orderItemsTotal = (order.order_items || []).reduce(
      (sum, it) => sum + ((Number(it.quantity) || 1) * (Number(it.unit_price) || 0)), 
      0
    );
    const gross = orderItemsTotal > 0 
      ? orderItemsTotal 
      : (Number(order.total_amount || 0) + Number(order.discount_amount || 0) - Number(order.delivery_fee || 0));

    const currentFee = Number(order.delivery_fee || 0);
    setAdjustDeliveryFee(currentFee);
    setAdjustFixedTotal(String(order.total_amount || ''));
    setAdjustDiscountAmount(String(order.discount_amount || ''));
    setAdjustReason(order.discount_reason || '');
    setAdjustMode('fixedTotal');
  };

  const adjustItemsTotal = useMemo(() => {
    if (!adjustingOrder) return 0;
    const itemsSum = (adjustingOrder.order_items || []).reduce(
      (sum, it) => sum + ((Number(it.quantity) || 1) * (Number(it.unit_price) || 0)), 
      0
    );
    if (itemsSum > 0) return itemsSum;
    return Math.max(0, Number(adjustingOrder.total_amount || 0) + Number(adjustingOrder.discount_amount || 0) - Number(adjustingOrder.delivery_fee || 0));
  }, [adjustingOrder]);

  const adjustBaseWithDelivery = useMemo(() => {
    return Math.max(0, adjustItemsTotal + Number(adjustDeliveryFee || 0));
  }, [adjustItemsTotal, adjustDeliveryFee]);

  const liveCalculatedTotal = useMemo(() => {
    if (adjustMode === 'fixedTotal') {
      if (!adjustFixedTotal || isNaN(Number(adjustFixedTotal))) return adjustBaseWithDelivery;
      return Math.max(0, Number(adjustFixedTotal));
    } else {
      const disc = Number(adjustDiscountAmount || 0);
      return Math.max(0, adjustBaseWithDelivery - disc);
    }
  }, [adjustMode, adjustFixedTotal, adjustDiscountAmount, adjustBaseWithDelivery]);

  const liveCalculatedDiscount = useMemo(() => {
    return Math.max(0, adjustBaseWithDelivery - liveCalculatedTotal);
  }, [adjustBaseWithDelivery, liveCalculatedTotal]);

  const handleSaveAdjustment = async () => {
    if (!adjustingOrder || !onAdjustOrder) return;
    try {
      setIsSubmittingAdjust(true);
      await onAdjustOrder(adjustingOrder.id, {
        fixedTotal: liveCalculatedTotal,
        discountAmount: liveCalculatedDiscount,
        discountReason: adjustReason.trim() || `Cortesía acordada ($${liveCalculatedTotal.toLocaleString('es-CO')})`,
        deliveryFee: adjustDeliveryFee
      });
      setAdjustingOrder(null);
    } catch (err) {
      alert('Error al guardar ajuste: ' + (err.message || 'Error desconocido'));
    } finally {
      setIsSubmittingAdjust(false);
    }
  };

  const sendWhatsApp = (type) => {
    const phone = (customer.phone || '').replace(/\D/g, '');
    if (!phone) {
      alert('Este cliente no tiene número de teléfono registrado.');
      return;
    }
    const firstName = customer.name?.split(' ')[0] || 'Hola';
    const baseMenuUrl = `${window.location.origin}/${activeBrand?.slug || ''}`;
    let message = "";

    if (type === 'recovery' || isFriction) {
      const dish = customer.favoriteProduct && customer.favoriteProduct !== 'Sin preferencia'
        ? ` tu ${customer.favoriteProduct}` 
        : ' tu pedido';
      const reasonDetail = customer.lastCancellationReason 
        ? ` por el inconveniente con tu pedido ("${customer.lastCancellationReason}")` 
        : ' por la cancelación de tu pedido';

      message = `Hola ${firstName}! 👋 Te saludamos del equipo de ${brandName}.

Queremos pedirte una sincera disculpa${reasonDetail}. Para nosotros tu experiencia es lo más importante y lamentamos mucho no haberte podido atender como mereces.

Para compensarte y que no te quedes con las ganas de disfrutar${dish}, te dejamos un detalle especial en tu próximo pedido desde nuestro menú:
${baseMenuUrl}?src=recuperacion

¡Esperamos tener la oportunidad de atenderte pronto! 🍱✨`;
    } else if (type === 'birthday') {
      message = `¡Feliz cumpleaños ${firstName}! 🎂🎉 Todo el equipo de ${brandName} te desea un día increíble. Queremos celebrarlo contigo con un detalle especial en tu próximo pedido: ${baseMenuUrl}?src=cumpleanos 🍱✨`;
    } else if (type === 'reactivate') {
      const dish = customer.favoriteProduct && customer.favoriteProduct !== 'Sin preferencia'
        ? ` tu ${customer.favoriteProduct}`
        : ' tus platos favoritos';
      message = `Hola ${firstName}! 👋 Hace ${customer.daysSinceLastVisit || ''} días no sabemos de ti en ${brandName} y ya extrañamos prepararte${dish} 😋. Mira lo que tenemos hoy en nuestra carta: ${baseMenuUrl}?src=reactivacion 🍱`;
    } else if (type === 'feedback') {
      message = `Hola ${firstName}! 👋 Te escribimos de parte de ${brandName}. ¿Qué tal estuvo tu experiencia con nosotros hoy? ¡Nos encantaría saber tu opinión para seguir mejorando! 🍱`;
    } else if (type === 'vip') {
      message = `Hola ${firstName}! ⭐ Como uno de nuestros clientes más especiales en ${brandName}, queríamos dejarte un saludo y un beneficio exclusivo para tu próximo pedido: ${baseMenuUrl}?src=vip 🍱✨`;
    }

    if (onLogContact) onLogContact(customer.key, type || 'general');
    const url = `https://wa.me/57${phone.slice(-10)}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const sendFiadoReminder = (specificOrder = null) => {
    const phone = (customer.phone || '').replace(/\D/g, '');
    if (!phone) {
      alert('Este cliente no tiene número de teléfono registrado.');
      return;
    }
    const firstName = customer.name?.split(' ')[0] || 'Hola';
    const amountStr = formatCurrency(specificOrder ? specificOrder.total_amount : totalOwed);
    const orderInfo = specificOrder 
      ? ` de tu pedido #${specificOrder.id?.slice(-4).toUpperCase()}` 
      : (customer.pendingOrders?.length > 1 ? ` de ${customer.pendingOrders.length} pedidos pendientes` : '');

    const digitalChannels = availablePaymentMethods
      .filter(m => !m.label.toLowerCase().includes('efectivo'))
      .map(m => `• ${m.label}`)
      .join('\n');

    const paymentText = digitalChannels 
      ? `\n\nPuedes cancelar tu saldo en efectivo o transferirnos por:\n${digitalChannels}`
      : '\n\nPuedes cancelar tu saldo en efectivo o transferencia Nequi.';

    const message = `Hola ${firstName}! 👋 Te saludamos con mucho cariño del equipo de ${brandName}.

Te recordamos cordialmente tu saldo pendiente de ${amountStr}${orderInfo}.${paymentText}

¡Muchísimas gracias por tu confianza y apoyo de siempre! 🍱🤝`;

    if (onLogContact) onLogContact(customer.key, 'fiado');
    const url = `https://wa.me/57${phone.slice(-10)}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const handleSettleConfirm = async () => {
    if (!onSettleOrder) return;
    setIsSubmittingSettle(true);
    try {
      if (settlingOrder === 'all') {
        const ordersToSettle = customer.pendingOrders || [];
        for (const ord of ordersToSettle) {
          await onSettleOrder(ord.id, selectedPayMethod, { isHistorical: settleMode === 'historical' });
        }
      } else if (settlingOrder?.id) {
        const customAmt = settleCustomAmount !== '' ? Number(settleCustomAmount) : undefined;
        await onSettleOrder(settlingOrder.id, selectedPayMethod, { 
          isHistorical: settleMode === 'historical',
          customAmount: customAmt
        });
      }
      setSettlingOrder(null);
    } catch (err) {
      console.error('Error al registrar pago:', err);
    } finally {
      setIsSubmittingSettle(false);
    }
  };

  return (
    <Portal>
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-end overflow-hidden m-0">
          {/* Backdrop */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
          />

          {/* Sheet Drawer (ancho generoso max-w-3xl) */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="relative w-full max-w-3xl h-full bg-white border-l border-stone-200 shadow-2xl flex flex-col z-10"
          >
            {/* Header */}
            <div className="p-6 border-b border-gray-200 bg-gray-50/50 flex items-start justify-between">
              <div className="flex items-start gap-4">
                <div className="relative">
                  <div className={`w-14 h-14 rounded-2xl ${seg.bg} flex items-center justify-center border ${seg.border} shadow-2xs`}>
                    <span className={`text-xl font-black ${seg.color}`}>
                      {customer.name?.charAt(0).toUpperCase() || '?'}
                    </span>
                  </div>
                  {customer.isWhale && (
                    <div className="absolute -top-1 -right-1 bg-amber-400 text-black rounded-full p-1 border-2 border-white shadow-xs" title="Cliente Whale / Alto Valor">
                      <Star className="w-3 h-3 fill-current" />
                    </div>
                  )}
                  {isFriction && (
                    <div className="absolute -top-1 -right-1 bg-rose-600 text-white rounded-full p-1 border-2 border-white shadow-xs" title="Fricción / Cancelación">
                      <AlertTriangle className="w-3 h-3" />
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <h2 className="text-xl font-black text-[#1C2B1E] tracking-tight">
                      {basicName || customer.name}
                    </h2>
                    {customer.isWhale && (
                      <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full text-[10px] font-black">
                        Top Cliente
                      </span>
                    )}
                    {customer.appAccountStatus === 'registered' ? (
                      <span
                        className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full text-[10px] font-bold"
                        title={customer.appAccountEmail ? `Cuenta registrada: ${customer.appAccountEmail}` : 'Usuario con cuenta activa en la app'}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Cuenta App activa
                      </span>
                    ) : customer.appAccountStatus === 'web_guest' ? (
                      <span
                        className="inline-flex items-center gap-1 bg-sky-50 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-full text-[10px] font-bold"
                        title={`${customer.webOrdersCount || 0} pedido(s) desde la web pública sin cuenta registrada`}
                      >
                        📱 Pide por Web (sin cuenta)
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 bg-stone-100 text-stone-600 border border-stone-200 px-2 py-0.5 rounded-full text-[10px] font-bold"
                        title="No ha pedido ni iniciado sesión en la app pública"
                      >
                        💬 Solo WhatsApp / Manual
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 items-center">
                    {/* Selector interactivo de etapa de ciclo de vida */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowStageSelector(!showStageSelector)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${seg.badgeBg} hover:opacity-90 transition-all cursor-pointer shadow-2xs`}
                        title="Clic para cambiar etapa del cliente"
                      >
                        <seg.icon className="w-3 h-3" />
                        <span>{seg.label}</span>
                        <ChevronRight className={`w-3 h-3 transition-transform ${showStageSelector ? 'rotate-90' : ''}`} />
                      </button>

                      {showStageSelector && (
                        <div className="absolute top-full left-0 mt-1.5 w-52 bg-white rounded-2xl border border-gray-200 shadow-xl p-1.5 z-50 space-y-1">
                          <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider px-2 py-1">Cambiar Etapa:</p>
                          {Object.entries(SEGMENT_CONFIG).map(([key, cfg]) => {
                            const IconComponent = cfg.icon;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => {
                                  if (onUpdateStage) onUpdateStage(customer.key, key);
                                  customer.segment = key;
                                  setShowStageSelector(false);
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center justify-between text-left transition-colors cursor-pointer ${
                                  key === currentSegment ? 'bg-gray-100 text-gray-900' : 'hover:bg-gray-50 text-gray-700'
                                }`}
                              >
                                <span className="flex items-center gap-2">
                                  <IconComponent className="w-3.5 h-3.5" />
                                  <span>{cfg.label}</span>
                                </span>
                                {key === currentSegment && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {(basicPhone || customer.phone) ? (
                      <a 
                        href={`tel:${basicPhone || customer.phone}`}
                        className="inline-flex items-center gap-1 text-gray-600 hover:text-emerald-700 bg-white px-2.5 py-0.5 rounded-full border border-gray-200 text-xs font-mono font-medium transition-colors"
                      >
                        <Phone className="w-3 h-3 text-gray-400" />
                        <span>{basicPhone || customer.phone}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-gray-400 bg-gray-100 px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                        Sin WhatsApp registrado
                      </span>
                    )}

                    {(basicEmail || customer.email) && (
                      <span className="inline-flex items-center gap-1 text-gray-600 bg-white px-2.5 py-0.5 rounded-full border border-gray-200 text-[11px] font-medium">
                        <Mail className="w-3 h-3 text-gray-400" />
                        <span>{basicEmail || customer.email}</span>
                      </span>
                    )}

                    {/* Botón Editar Datos (CRUD) */}
                    {onUpdateProfile && (
                      <button
                        type="button"
                        onClick={() => setEditingBasic(v => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold transition-colors cursor-pointer ${
                          editingBasic
                            ? 'bg-[#1C2B1E] text-white border-[#1C2B1E]'
                            : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                        title="Editar nombre, celular o correo del cliente"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{editingBasic ? 'Cerrando edición' : 'Editar datos'}</span>
                      </button>
                    )}

                    {/* Botón de archivar cliente de prueba */}
                    {onArchiveCustomer && (
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`¿Deseas archivar a ${customer.name}? No aparecerá en el directorio activo del CRM.`)) {
                            onArchiveCustomer(customer.key);
                            onClose();
                          }
                        }}
                        className="p-1 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Archivar este cliente de prueba"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Dirección de entrega limpia */}
                  {customer.address && (
                    <div className="flex items-center gap-1.5 mt-2 text-xs text-gray-600">
                      <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="font-semibold text-gray-800">{customer.address}</span>
                      {customer.deliveryNotes && (
                        <span className="text-gray-500">({customer.deliveryNotes})</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <button 
                onClick={onClose}
                className="p-2 rounded-xl bg-gray-100 text-gray-500 hover:text-gray-900 hover:bg-gray-200 transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar bg-stone-50/40">

              {/* ── EDITOR CRUD DE DATOS BÁSICOS (NOMBRE, CELULAR, CORREO) ── */}
              {editingBasic && (
                <form
                  onSubmit={handleSaveBasicInfo}
                  className="p-4 rounded-2xl bg-white border-2 border-[#1C2B1E]/20 shadow-xs space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#1C2B1E]">
                      ✏️ Editar datos del cliente
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setBasicName(customer.name || '');
                        setBasicPhone(customer.phone || '');
                        setBasicEmail(customer.email || customer.appAccountEmail || '');
                        setEditingBasic(false);
                      }}
                      className="text-xs font-bold text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-400 mb-1">Nombre *</label>
                      <input
                        type="text"
                        required
                        value={basicName}
                        onChange={e => setBasicName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-400 mb-1">Celular / WhatsApp</label>
                      <input
                        type="tel"
                        value={basicPhone}
                        onChange={e => setBasicPhone(e.target.value)}
                        placeholder="3001234567"
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs font-mono font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-stone-400 mb-1">Correo / Google</label>
                      <input
                        type="email"
                        value={basicEmail}
                        onChange={e => setBasicEmail(e.target.value)}
                        placeholder="cliente@gmail.com"
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingBasic || !basicName.trim()}
                      className="px-4 py-2 rounded-xl bg-[#1C2B1E] hover:bg-[#2f4131] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingBasic ? 'Guardando...' : 'Guardar datos'}
                    </button>
                  </div>
                </form>
              )}

              {/* ── PLAN COMERCIAL / MODALIDAD VIP DEL CLIENTE ── */}
              {(() => {
                const mode = customerVipPlan ? getPlanMode(customerVipPlan) : null;
                const isPaused = customerVipPlan?.status === 'paused';
                const cycleMeta = customerVipPlan?.billing_cycle
                  ? BILLING_CYCLES.find(c => c.id === customerVipPlan.billing_cycle)
                  : null;

                let modeBadge = 'Cliente Normal (sin plan VIP)';
                let modeDetail = 'Paga precio regular de carta. Puedes asignarle Fiado VIP, Tiquetera o Prepago.';
                let badgeTone = 'bg-stone-100 text-stone-700 border-stone-200';

                if (customerVipPlan && isPaused) {
                  modeBadge = 'Cliente Normal · Plan pausado';
                  modeDetail = `Tenía ${customerVipPlan.plan_label || 'Plan VIP'} (${customerVipPlan.code || 'VIP'}). Reactívalo cuando quieras.`;
                  badgeTone = 'bg-amber-50 text-amber-800 border-amber-200';
                } else if (customerVipPlan) {
                  if (mode === PLAN_MODES.FIADO_MARGIN_FLOOR) {
                    modeBadge = '💚 Fiado VIP Margen';
                    modeDetail = `${customerVipPlan.plan_label || 'Tarifa VIP'}${cycleMeta ? ` · Corte ${cycleMeta.shortLabel}` : ''}${Number(customerVipPlan.fiado_limit) > 0 ? ` · Tope $${Number(customerVipPlan.fiado_limit).toLocaleString('es-CO')}` : ''}`;
                    badgeTone = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                  } else if (mode === PLAN_MODES.FIADO_TOPE) {
                    modeBadge = '🤝 Fiado con Tope';
                    modeDetail = `Tope $${Number(customerVipPlan.fiado_limit || 0).toLocaleString('es-CO')}${cycleMeta ? ` · Corte ${cycleMeta.shortLabel}` : ''}`;
                    badgeTone = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                  } else if (mode === PLAN_MODES.PREPAID_WALLET) {
                    modeBadge = '💳 Billetera Prepago';
                    modeDetail = `${customerVipPlan.plan_label || 'Recarga VIP'} · -${Number(customerVipPlan.wallet_discount_pct || 0)}% en carta`;
                    badgeTone = 'bg-sky-50 text-sky-800 border-sky-200';
                  } else {
                    modeBadge = '🎟️ Tiquetera de Créditos';
                    modeDetail = `${customerVipPlan.plan_label || 'Plan Tiquetera'} · ${Number(customerVipPlan.total_credits || 0)} créditos`;
                    badgeTone = 'bg-[#1C2B1E] text-white border-[#1C2B1E]';
                  }
                }

                return (
                  <div className="p-4 rounded-2xl bg-white border border-stone-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                          Plan comercial
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeTone}`}>
                          {modeBadge}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 mt-1 truncate" title={modeDetail}>
                        {modeDetail}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {customerVipPlan && (
                        <button
                          type="button"
                          disabled={togglingPlan}
                          onClick={() => handleToggleVipPlanStatus(customerVipPlan)}
                          className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {togglingPlan ? 'Guardando...' : isPaused ? 'Reactivar plan' : 'Pasar a Normal'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenVipPlans(customerVipPlan)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1C2B1E] hover:bg-[#2f4131] text-white text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <Crown className="w-3.5 h-3.5 text-emerald-300" />
                        <span>{customerVipPlan ? 'Cambiar / Editar plan' : 'Asignar plan VIP'}</span>
                        <ArrowRight className="w-3 h-3 opacity-80" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* ── LIBRETA DE DIRECCIONES DE ENTREGA (MÚLTIPLES + MAPA) ── */}
              <div className="p-4 rounded-2xl bg-white border border-stone-200/90 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-stone-900 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Direcciones de Entrega ({addresses.length})</span>
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      Guarda Casa, Trabajo u Oficina con su pin exacto en el mapa para usarlas en 1 clic al tomar pedidos.
                    </p>
                  </div>
                  {editingAddressId === null && (
                    <button
                      type="button"
                      onClick={openNewAddressForm}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar dirección</span>
                    </button>
                  )}
                </div>

                {addresses.length === 0 && editingAddressId === null ? (
                  <p className="text-xs text-stone-400 italic py-1">
                    Este cliente aún no tiene direcciones guardadas.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {addresses.map(addr => (
                      <div
                        key={addr.id}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          addr.is_default ? 'bg-emerald-50/40 border-emerald-200/80' : 'bg-stone-50/60 border-stone-200/80'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-stone-200 text-[10px] font-black text-stone-800">
                              {addr.label === 'Trabajo' || addr.label === 'Oficina' ? (
                                <Briefcase className="w-2.5 h-2.5 text-stone-500" />
                              ) : (
                                <Home className="w-2.5 h-2.5 text-stone-500" />
                              )}
                              {addr.label || 'Dirección'}
                            </span>
                            {addr.is_default && (
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                Principal
                              </span>
                            )}
                            {addr.coords?.lat && (
                              <span className="px-1.5 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                📍 Con pin en mapa
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-stone-900 mt-1">{addr.address}</p>
                          {addr.notes && (
                            <p className="text-[11px] text-stone-500">{addr.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!addr.is_default && (
                            <button
                              type="button"
                              disabled={savingAddr}
                              onClick={() => handleSetDefaultAddress(addr.id)}
                              className="px-2 py-1 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-[10px] font-bold text-stone-700 cursor-pointer"
                            >
                              Hacer principal
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditAddressForm(addr)}
                            className="px-2 py-1 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-[10px] font-bold text-stone-700 cursor-pointer"
                          >
                            Editar / Mapa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(addr.id)}
                            className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Eliminar dirección"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {editingAddressId !== null && (
                  <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase text-stone-700">
                        {editingAddressId === 'new' ? 'Nueva dirección' : 'Editar dirección'}
                      </span>
                      <button
                        type="button"
                        onClick={() => { setEditingAddressId(null); setShowAddrMap(false); }}
                        className="text-[11px] font-bold text-stone-400 hover:text-stone-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {['Casa', 'Trabajo', 'Oficina', 'Otro'].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAddrLabel(preset)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            addrLabel === preset
                              ? 'bg-[#1C2B1E] text-white border-[#1C2B1E]'
                              : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                      <input
                        type="text"
                        value={addrLabel}
                        onChange={e => setAddrLabel(e.target.value)}
                        placeholder="Etiqueta..."
                        className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-[11px] font-bold text-stone-800 w-28"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={addrText}
                        onChange={e => setAddrText(e.target.value)}
                        placeholder="Dirección exacta (ej: Calle 4 # 12-30, Barrio...)"
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-900"
                      />
                      <input
                        type="text"
                        value={addrNotes}
                        onChange={e => setAddrNotes(e.target.value)}
                        placeholder="Referencia / Apto / Portería (opcional)"
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs text-stone-800"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!addrCoords) {
                            setAddrCoords({ lat: sedeCoords[0], lng: sedeCoords[1] });
                          }
                          setShowAddrMap(v => !v);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-bold cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>
                          {showAddrMap
                            ? 'Ocultar mapa'
                            : addrCoords?.lat
                              ? `Pin guardado (${Number(addrCoords.lat).toFixed(4)}, ${Number(addrCoords.lng).toFixed(4)}) · Mover`
                              : 'Ubicar pin en el mapa'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!addrText.trim() || savingAddr}
                        onClick={handleSaveAddress}
                        className="px-4 py-1.5 rounded-xl bg-[#1C2B1E] hover:bg-[#2f4131] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {savingAddr ? 'Guardando...' : 'Guardar dirección'}
                      </button>
                    </div>

                    {showAddrMap && (
                      <div className="rounded-xl overflow-hidden border border-stone-200 bg-white p-2 space-y-1.5">
                        <p className="text-[10px] font-bold text-stone-500">
                          Arrastra el pin verde o haz clic en el mapa para marcar la ubicación exacta del cliente (no usa tu GPS).
                        </p>
                        <CustomerRouteMap
                          sedeCoords={sedeCoords}
                          customerCoords={
                            addrCoords?.lat && addrCoords?.lng
                              ? [Number(addrCoords.lat), Number(addrCoords.lng)]
                              : sedeCoords
                          }
                          isCovered={true}
                          radiusKm={Number(currentLocation?.delivery_radius_km) || 5}
                          onCoordsChange={(newCoords) => {
                            if (newCoords?.lat && newCoords?.lng) {
                              setAddrCoords({ lat: Number(newCoords.lat), lng: Number(newCoords.lng) });
                            }
                          }}
                          onConfirmPoint={(newCoords) => {
                            if (newCoords?.lat && newCoords?.lng) {
                              setAddrCoords({ lat: Number(newCoords.lat), lng: Number(newCoords.lng) });
                            }
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ── MEMORIA VIVA DEL CLIENTE (ETIQUETAS, PREFERENCIAS, CUMPLEAÑOS, CONTACTO) ── */}
              <div className="p-4 rounded-2xl bg-white border border-stone-200/90 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-stone-900">
                      🧠 Memoria del Cliente
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      {customer.avgDaysBetweenOrders
                        ? `Ritmo real: suele pedir cada ~${customer.avgDaysBetweenOrders} días · último pedido hace ${customer.daysSinceLastVisit}d`
                        : `Último pedido hace ${customer.daysSinceLastVisit ?? 0} días`}
                      {customer.daysSinceLastContact !== null && (
                        <> · <strong className="text-emerald-700">Contactado hace {customer.daysSinceLastContact === 0 ? 'hoy' : `${customer.daysSinceLastContact}d`}</strong></>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {customer.daysUntilBirthday !== null && customer.daysUntilBirthday <= 7 && (
                      <button
                        type="button"
                        onClick={() => sendWhatsApp('birthday')}
                        className="px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-black cursor-pointer"
                      >
                        🎂 Felicitar ({customer.daysUntilBirthday === 0 ? 'Hoy' : `en ${customer.daysUntilBirthday}d`})
                      </button>
                    )}
                  </div>
                </div>

                {/* Etiquetas propias (sin lista hardcodeada) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {memTags.map(tag => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#1C2B1E] text-white"
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() => removeCustomTag(tag)}
                        className="opacity-70 hover:opacity-100 cursor-pointer"
                        title="Quitar etiqueta"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={e => setTagDraft(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomTag();
                        }
                      }}
                      placeholder="+ Nueva etiqueta (Enter)"
                      className="px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 focus:bg-white text-[11px] font-semibold text-stone-700 w-40 focus:outline-none focus:border-emerald-500"
                    />
                    {tagDraft.trim() && (
                      <button
                        type="button"
                        onClick={addCustomTag}
                        className="px-2 py-1 rounded-lg bg-stone-200 hover:bg-stone-300 text-[11px] font-black text-stone-800 cursor-pointer"
                      >
                        Agregar
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Preferencias / Alergias
                    </label>
                    <input
                      type="text"
                      value={memPreferences}
                      onChange={e => setMemPreferences(e.target.value)}
                      placeholder="Ej: Sin cebolla, salsa teriyaki aparte..."
                      className="w-full px-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">
                      Cumpleaños (opcional)
                    </label>
                    <input
                      type="date"
                      value={memBirthday}
                      onChange={e => setMemBirthday(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={memNotes}
                    onChange={e => setMemNotes(e.target.value)}
                    placeholder="Notas internas (ej: paga los viernes, trabaja en oficina del centro...)"
                    className="flex-1 px-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
                  />
                  {onUpdateProfile && (
                    <button
                      type="button"
                      disabled={savingMem}
                      onClick={handleSaveMemory}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {savingMem ? 'Guardando...' : memSavedMsg ? '✓ Guardado' : 'Guardar Ficha'}
                    </button>
                  )}
                </div>
              </div>
              
              {/* ── CARD DE CARTERA / CUENTAS POR COBRAR (FIADOS) ── */}
              {totalOwed > 0 && (
                <div className="p-5 rounded-3xl bg-gradient-to-br from-amber-500/15 via-white to-amber-500/5 border-2 border-amber-300 space-y-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-xl shadow-xs shrink-0">
                        <HandCoins className="w-6 h-6" />
                      </div>
                      <div>
                        <span className="text-[10px] font-black uppercase tracking-widest text-amber-900 block">
                          Cuentas por Cobrar (Fiado Activo)
                        </span>
                        <div className="flex items-baseline gap-2">
                          <p className="text-2xl font-black text-amber-950">
                            {formatCurrency(totalOwed)}
                          </p>
                          <span className="text-xs font-bold text-amber-800">
                            ({customer.pendingOrders?.length || 1} {customer.pendingOrders?.length === 1 ? 'pedido' : 'pedidos'})
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-amber-900/90 font-medium">
                    Alimentos entregados pendientes de pago. Registrar el cobro sumará la plata al bolsillo exacto (gaveta o banco) y liberará su saldo de cartera.
                  </p>

                  <div className="flex flex-col sm:flex-row items-stretch gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSettlingOrder('all')}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                    >
                      <DollarSign className="w-4 h-4" />
                      <span>Registrar Pago ({formatCurrency(totalOwed)})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => sendFiadoReminder(null)}
                      className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Recordar por WhatsApp</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Alerta de Pedido Cancelado (Fricción) */}
              {isFriction && (
                <div className="p-5 rounded-2xl bg-rose-50 border border-rose-200 space-y-3 shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-rose-900">
                        Atención Prioritaria: Este cliente tuvo una cancelación
                      </p>
                      {customer.lastCancellationReason ? (
                        <p className="text-xs text-rose-800 font-semibold mt-0.5">
                          Motivo registrado: <span className="italic">"{customer.lastCancellationReason}"</span>
                        </p>
                      ) : (
                        <p className="text-xs text-rose-700 mt-0.5">
                          El pedido no pudo completarse. Contactar al cliente evita que ordene en la competencia.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                    <button 
                      onClick={() => sendWhatsApp('recovery')}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-xs transition-all"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Enviar Disculpa & Cupón por WhatsApp
                    </button>
                    {onNavigateToPromotions && (
                      <button 
                        onClick={onNavigateToPromotions}
                        className="px-3 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-rose-700 border border-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                      >
                        <Tag className="w-3.5 h-3.5" />
                        Crear Cupón
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Botones Rápidos de Contacto */}
              {!isFriction && totalOwed === 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button 
                    onClick={() => sendWhatsApp('feedback')}
                    className="flex items-center gap-3 p-4 rounded-2xl bg-white border border-gray-200 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all text-left shadow-xs group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 shrink-0">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-black text-gray-900 uppercase tracking-wider">Consultar Feedback</p>
                      <p className="text-[11px] text-gray-500">¿Qué tal estuvo su comida?</p>
                    </div>
                  </button>

                  <button 
                    onClick={() => sendWhatsApp('vip')}
                    className="flex items-center gap-3 p-4 rounded-2xl bg-white border border-gray-200 hover:border-amber-300 hover:bg-amber-50/30 transition-all text-left shadow-xs group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100 shrink-0">
                      <Star className="w-5 h-5 fill-current" />
                    </div>
                    <div>
                      <p className="text-xs font-black text-gray-900 uppercase tracking-wider">Saludo VIP</p>
                      <p className="text-[11px] text-gray-500">Enviar agradecimiento</p>
                    </div>
                  </button>
                </div>
              )}

              {/* Métricas Clave + Rentabilidad Real del Cliente */}
              {(() => {
                const validOrders = (customer.orderHistory || []).filter(o => o.status !== 'cancelled');
                const custProfitSummary = validOrders.reduce(
                  (acc, o) => {
                    const deliveryFee = Number(o.delivery_fee) || 0;
                    const charged = Number(o.total_amount) || 0;
                    const foodRev = Math.max(0, charged - deliveryFee);
                    let regSum = 0;
                    let costSum = 0;
                    (o.order_items || []).forEach(it => {
                      const qty = Number(it.quantity) || 1;
                      const regU = Number(it.products?.price ?? it.unit_price ?? 0);
                      const costU = Number(it.products?.cost ?? 0);
                      regSum += regU * qty;
                      costSum += costU * qty;
                    });
                    const regularWithDel = regSum > 0 ? regSum + deliveryFee : charged;
                    const savings = Math.max(Number(o.discount_amount) || 0, Math.max(0, regularWithDel - charged));
                    return {
                      foodRev: acc.foodRev + foodRev,
                      cost: acc.cost + costSum,
                      profit: acc.profit + (foodRev - costSum),
                      savings: acc.savings + savings,
                    };
                  },
                  { foodRev: 0, cost: 0, profit: 0, savings: 0 }
                );
                const marginPct = custProfitSummary.foodRev > 0
                  ? Math.round((custProfitSummary.profit / custProfitSummary.foodRev) * 100)
                  : 0;

                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs">
                      <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">Ventas Totales</p>
                      <p className="text-lg font-black text-stone-900 mt-1 tabular-nums">{formatCurrency(customer.ltv)}</p>
                      {custProfitSummary.savings > 0 && (
                        <p className="text-[10px] font-bold text-amber-700 mt-0.5 tabular-nums">
                          Ahorró {formatCurrency(custProfitSummary.savings)}
                        </p>
                      )}
                    </div>
                    <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 shadow-xs">
                      <p className="text-[10px] font-black text-emerald-800 uppercase tracking-wider">Ganancia Insumos</p>
                      <p className={`text-lg font-black mt-1 tabular-nums ${custProfitSummary.profit >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}>
                        {custProfitSummary.profit >= 0 ? '+' : ''}{formatCurrency(custProfitSummary.profit)}
                      </p>
                      <p className="text-[10px] font-bold text-emerald-700/80 mt-0.5">
                        Margen {marginPct}% (Cobrado − Receta)
                      </p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs">
                      <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">Entregados</p>
                      <p className="text-lg font-black text-stone-900 mt-1 tabular-nums">{customer.ordersCount}</p>
                      {customer.cancelledCount > 0 && (
                        <p className="text-[10px] font-bold text-rose-600 mt-0.5">
                          {customer.cancelledCount} cancelado(s)
                        </p>
                      )}
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs">
                      <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">Ticket Prom.</p>
                      <p className="text-lg font-black text-stone-900 mt-1 tabular-nums">{formatCurrency(customer.avgTicket)}</p>
                    </div>
                  </div>
                );
              })()}

              {/* Preferencia de Plato */}
              <div className="bg-white p-5 rounded-2xl border border-gray-200/90 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
                      <ShoppingBag className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Plato de Preferencia / Interés</p>
                      <p className="text-sm font-black text-gray-900 mt-0.5">
                        {customer.favoriteProduct && customer.favoriteProduct !== 'Sin preferencia'
                          ? customer.favoriteProduct
                          : 'Aún sin historial de platos'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-gray-500 bg-gray-50 px-2.5 py-1 rounded-lg border border-gray-100">
                    {customer.daysSinceLastVisit === 0 ? 'Visto hoy' : `Hace ${customer.daysSinceLastVisit}d`}
                  </span>
                </div>
              </div>

              {/* Historial de Pedidos — Tabla de Rentabilidad Estilo Aluna con Filtros */}
              {(() => {
                const allOrders = customer.orderHistory || [];
                const isOrderUnpaid = (o) =>
                  o.status !== 'cancelled' &&
                  (o.payment_status === 'pending' ||
                    String(o.payment_method || '').toLowerCase().includes('fiado') ||
                    String(o.delivery_notes || '').toLowerCase().includes('fiado'));

                const enrichOrder = (o) => {
                  const isOrdCancelled = o.status === 'cancelled';
                  const deliveryFee = Number(o.delivery_fee) || 0;
                  const charged = Number(o.total_amount) || 0;
                  const foodRev = isOrdCancelled ? 0 : Math.max(0, charged - deliveryFee);
                  let regSum = 0;
                  let costSum = 0;
                  (o.order_items || []).forEach(it => {
                    const qty = Number(it.quantity) || 1;
                    const regU = Number(it.products?.price ?? it.unit_price ?? 0);
                    const costU = Number(it.products?.cost ?? 0);
                    regSum += regU * qty;
                    costSum += costU * qty;
                  });
                  const regularSum = regSum > 0 ? regSum : foodRev;
                  const regularWithDel = regSum > 0 ? regSum + deliveryFee : charged;
                  const savings = isOrdCancelled
                    ? 0
                    : Math.max(Number(o.discount_amount) || 0, Math.max(0, regularWithDel - charged));
                  const netProfit = isOrdCancelled ? 0 : foodRev - costSum;
                  return { ...o, _regularSum: regularSum, _foodRev: foodRev, _savings: savings, _costSum: costSum, _netProfit: netProfit };
                };

                const unpaidCount = allOrders.filter(isOrderUnpaid).length;
                const cancelledCount = allOrders.filter(o => o.status === 'cancelled').length;
                const paidCount = allOrders.length - unpaidCount - cancelledCount;

                const filteredOrders = allOrders
                  .filter(o => {
                    if (historyFilter === 'unpaid') return isOrderUnpaid(o);
                    if (historyFilter === 'cancelled') return o.status === 'cancelled';
                    if (historyFilter === 'paid') return o.status !== 'cancelled' && !isOrderUnpaid(o);
                    return true;
                  })
                  .map(enrichOrder);

                const histTotals = filteredOrders.reduce(
                  (acc, o) => {
                    if (o.status === 'cancelled') return acc;
                    return {
                      regular: acc.regular + o._regularSum,
                      savings: acc.savings + o._savings,
                      charged: acc.charged + o._foodRev,
                      cost: acc.cost + o._costSum,
                      profit: acc.profit + o._netProfit,
                    };
                  },
                  { regular: 0, savings: 0, charged: 0, cost: 0, profit: 0 }
                );

                const visibleOrders = filteredOrders.slice(0, historyLimit);
                const remainingCount = Math.max(0, filteredOrders.length - visibleOrders.length);

                return (
                  <div className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden">
                    {/* Header + Filtros rápidos */}
                    <div className="px-4 py-3 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#1C2B1E]" />
                        <h3 className="text-xs font-black text-[#1C2B1E] uppercase tracking-wider">
                          Historial & Rentabilidad ({allOrders.length})
                        </h3>
                      </div>

                      <div className="inline-flex items-center gap-1 bg-stone-100 p-0.5 rounded-xl text-[11px] font-bold">
                        {[
                          { id: 'all', label: `Todos (${allOrders.length})` },
                          ...(unpaidCount > 0 ? [{ id: 'unpaid', label: `Fiado (${unpaidCount})` }] : []),
                          { id: 'paid', label: `Pagados (${paidCount})` },
                          ...(cancelledCount > 0 ? [{ id: 'cancelled', label: `Cancelados (${cancelledCount})` }] : []),
                        ].map(tab => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setHistoryFilter(tab.id);
                              setHistoryLimit(15);
                            }}
                            className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                              historyFilter === tab.id
                                ? 'bg-white text-stone-900 shadow-2xs'
                                : 'text-stone-500 hover:text-stone-800'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="px-4 py-1.5 bg-stone-50/70 border-b border-stone-100 text-[10px] text-stone-500">
                      💡 <strong>Ahorro</strong> = Carta − Cobrado · <strong>Ganancia</strong> = Cobrado − Costo de receta (antes de gastos fijos).
                    </div>

                    {/* Tabla de rentabilidad por pedido */}
                    {visibleOrders.length === 0 ? (
                      <div className="px-4 py-10 text-center text-xs text-stone-400">
                        No hay pedidos en esta categoría.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-stone-50/80 border-b border-stone-100 text-[10px] font-black uppercase tracking-wider text-stone-400">
                              <th className="px-3 py-2.5">Fecha</th>
                              <th className="px-2.5 py-2.5">Platos</th>
                              <th className="px-2 py-2.5 text-right">Carta</th>
                              <th className="px-2 py-2.5 text-right">Ahorro</th>
                              <th className="px-2 py-2.5 text-right">Cobrado</th>
                              <th className="px-2 py-2.5 text-right">Receta</th>
                              <th className="px-2 py-2.5 text-right">Ganancia</th>
                              <th className="px-3 py-2.5 text-right">Estado / Acción</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100">
                            {visibleOrders.map((order, idx) => {
                              const isOrdCancelled = order.status === 'cancelled';
                              const isUnpaid = isOrderUnpaid(order);
                              const balance = Math.max(0, Number(order.total_amount || 0) - Number(order.paid_amount || 0));
                              const itemsSummary = (order.order_items || [])
                                .map(it => `${it.quantity}× ${it.products?.name || 'Plato'}`)
                                .join(', ');
                              const discPct = order._regularSum > 0 && order._savings > 0
                                ? Math.round((order._savings / order._regularSum) * 100)
                                : 0;

                              return (
                                <tr
                                  key={order.id || idx}
                                  className={`transition-colors ${
                                    isUnpaid
                                      ? 'bg-amber-50/35 hover:bg-amber-50/60'
                                      : isOrdCancelled
                                      ? 'bg-rose-50/25 hover:bg-rose-50/40'
                                      : 'hover:bg-stone-50/70'
                                  }`}
                                >
                                  <td className="px-3 py-2.5 whitespace-nowrap">
                                    <span className="font-mono font-black text-stone-900 text-[11px] block">
                                      #{order.id?.slice(-4).toUpperCase() || '---'}
                                    </span>
                                    <span className="text-[10px] text-stone-400 block">
                                      {new Date(order.created_at).toLocaleDateString('es-CO', {
                                        day: '2-digit',
                                        month: 'short',
                                      })}
                                    </span>
                                  </td>

                                  <td className="px-2.5 py-2.5 max-w-[170px]">
                                    <span className="font-semibold text-stone-800 block truncate" title={itemsSummary}>
                                      {itemsSummary || 'Sin detalle'}
                                    </span>
                                    {isOrdCancelled && order.cancellation_reason && (
                                      <span className="text-[10px] text-rose-600 font-semibold block truncate">
                                        {order.cancellation_reason}
                                      </span>
                                    )}
                                  </td>

                                  <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums text-stone-400 line-through text-[11px]">
                                    {isOrdCancelled ? '—' : formatCurrency(order._regularSum)}
                                  </td>

                                  <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums text-[11px]">
                                    {!isOrdCancelled && order._savings > 0 ? (
                                      <span className="font-bold text-amber-700" title={discPct ? `-${discPct}% descuento` : ''}>
                                        -{formatCurrency(order._savings)}
                                      </span>
                                    ) : (
                                      <span className="text-stone-300">—</span>
                                    )}
                                  </td>

                                  <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                                    <span className={`font-black ${isUnpaid ? 'text-rose-600' : 'text-stone-900'}`}>
                                      {formatCurrency(order._foodRev || order.total_amount)}
                                    </span>
                                  </td>

                                  <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums text-stone-500 text-[11px]">
                                    {isOrdCancelled ? '—' : formatCurrency(order._costSum)}
                                  </td>

                                  <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                                    {isOrdCancelled ? (
                                      <span className="text-stone-300">—</span>
                                    ) : (
                                      <span className={`inline-block px-1.5 py-0.5 rounded-md font-black text-[11px] ${
                                        order._netProfit >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
                                      }`}>
                                        {order._netProfit >= 0 ? '+' : ''}{formatCurrency(order._netProfit)}
                                      </span>
                                    )}
                                  </td>

                                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      {isOrdCancelled ? (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200">
                                          Cancelado
                                        </span>
                                      ) : isUnpaid ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSettlingOrder(order);
                                              setSettleCustomAmount(String(balance));
                                            }}
                                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] cursor-pointer"
                                          >
                                            Cobrar
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleOpenAdjust(order)}
                                            title="Ajustar total o aplicar cortesía"
                                            className="px-1.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[10px] cursor-pointer"
                                          >
                                            Ajustar
                                          </button>
                                        </>
                                      ) : (
                                        <>
                                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-800">
                                            ✓ {String(order.payment_method || 'Pagado').slice(0, 8)}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => handleOpenAdjust(order)}
                                            title="Ajustar total o aplicar cortesía"
                                            className="px-1.5 py-0.5 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-[10px] cursor-pointer"
                                          >
                                            Ajustar
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="bg-stone-50 border-t-2 border-stone-200 text-[11px] font-black text-stone-900 tabular-nums">
                              <td colSpan={2} className="px-3 py-2.5 uppercase text-[10px] tracking-wider text-stone-500">
                                Totales ({filteredOrders.filter(o => o.status !== 'cancelled').length} ped.)
                              </td>
                              <td className="px-2 py-2.5 text-right text-stone-400 line-through font-bold">
                                {formatCurrency(histTotals.regular)}
                              </td>
                              <td className="px-2 py-2.5 text-right text-amber-700">
                                -{formatCurrency(histTotals.savings)}
                              </td>
                              <td className="px-2 py-2.5 text-right">
                                {formatCurrency(histTotals.charged)}
                              </td>
                              <td className="px-2 py-2.5 text-right text-stone-600 font-bold">
                                {formatCurrency(histTotals.cost)}
                              </td>
                              <td className="px-2 py-2.5 text-right text-emerald-800">
                                {histTotals.profit >= 0 ? '+' : ''}{formatCurrency(histTotals.profit)}
                              </td>
                              <td className="px-3 py-2.5 text-right text-stone-400 font-bold">
                                {histTotals.charged > 0 ? `${Math.round((histTotals.profit / histTotals.charged) * 100)}%` : '—'}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}

                    {remainingCount > 0 && (
                      <div className="px-4 py-2.5 bg-stone-50/70 border-t border-stone-100 text-center">
                        <button
                          type="button"
                          onClick={() => setHistoryLimit(l => l + 25)}
                          className="text-xs font-black text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          Mostrar más pedidos (quedan {remainingCount}) ↓
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

            </div>

            {/* Modal de confirmación de pago / Selección de bolsillo */}
            {settlingOrder && (
              <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                <div className="bg-white rounded-3xl p-6 max-w-sm w-full border border-gray-200 shadow-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-lg">
                        💰
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-gray-900 uppercase tracking-tight">
                          Registrar Cobro / Ajustar
                        </h4>
                        <p className="text-xs font-bold text-emerald-700">
                          Total actual: {formatCurrency(settlingOrder === 'all' ? totalOwed : settlingOrder.total_amount)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSettlingOrder(null)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Selector de Modo: Regularización Histórica vs Cobro Hoy */}
                  {(() => {
                    const orderDate = settlingOrder?.created_at ? new Date(settlingOrder.created_at) : null;
                    const isPast = orderDate && orderDate.toDateString() !== new Date().toDateString();

                    return (
                      <div className="p-3 bg-amber-50/80 border border-amber-200/80 rounded-2xl text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-black text-amber-950 uppercase tracking-wider text-[10px]">
                            {isPast ? `📅 Pedido de fecha anterior (${formatDate(orderDate)})` : '⚡ Pedido de Hoy'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSettleMode('historical')}
                            className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                              settleMode === 'historical'
                                ? 'bg-amber-600 text-white border-amber-600 shadow-2xs font-black'
                                : 'bg-white text-gray-700 border-gray-200 font-bold hover:bg-gray-50'
                            }`}
                          >
                            <span className="text-[11px] block">📜 Ajuste Histórico</span>
                            <span className="text-[9px] block opacity-90 font-medium">No altera caja hoy</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSettleMode('today')}
                            className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                              settleMode === 'today'
                                ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs font-black'
                                : 'bg-white text-gray-700 border-gray-200 font-bold hover:bg-gray-50'
                            }`}
                          >
                            <span className="text-[11px] block">💵 Cobrado HOY</span>
                            <span className="text-[9px] block opacity-90 font-medium">Suma a gaveta de hoy</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Monto editable y cálculo automático de descuento */}
                  {settlingOrder !== 'all' && (
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-500 block mb-1">
                        ¿Cuánto paga el cliente? ($ COP)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-black text-sm">$</span>
                        <input
                          type="number"
                          value={settleCustomAmount}
                          onChange={(e) => setSettleCustomAmount(e.target.value)}
                          placeholder="Monto a pagar"
                          className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-base font-black text-emerald-700 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      {settleCustomAmount !== '' && Number(settleCustomAmount) < Number(settlingOrder?.total_amount || 0) && (
                        <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-0.5">
                          <div className="flex items-center justify-between text-amber-900 font-bold">
                            <span>Descuento de Cortesía:</span>
                            <span className="text-rose-600 font-black">
                              -${(Number(settlingOrder.total_amount || 0) - Number(settleCustomAmount)).toLocaleString('es-CO')}
                            </span>
                          </div>
                          <p className="text-[10px] text-amber-800">
                            La diferencia se aplicará como descuento automático y el pedido quedará 100% saldado.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-2">
                      ¿A qué bolsillo {settleMode === 'historical' ? 'entró en su momento' : 'ingresa hoy'}?
                    </label>
                    <div className="space-y-1.5">
                      {availablePaymentMethods.map(m => {
                        const IconC = m.icon;
                        const isSel = selectedPayMethod === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedPayMethod(m.id)}
                            className={`w-full p-2.5 rounded-xl border text-left text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                              isSel ? 'border-gray-900 bg-gray-900 text-white shadow-xs' : 'border-gray-200 bg-white hover:bg-gray-50 text-gray-800'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <IconC className="w-4 h-4 shrink-0" />
                              <span>{m.label}</span>
                            </span>
                            {isSel && <Check className="w-4 h-4 text-emerald-400" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setSettlingOrder(null)}
                      className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50"
                      disabled={isSubmittingSettle}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleSettleConfirm}
                      disabled={isSubmittingSettle}
                      className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1 shadow-xs cursor-pointer"
                    >
                      {isSubmittingSettle ? 'Guardando...' : 'Confirmar Cobro'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Modal de Ajuste de Total / Descuento / Domicilio ANTES de cobrar */}
            {adjustingOrder && (
              <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                <div className="bg-white rounded-3xl p-6 max-w-md w-full border border-gray-200 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center font-bold text-lg">
                        ✏️
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-gray-900 uppercase tracking-tight">
                          Ajustar Pedido #{adjustingOrder.id?.slice(-4).toUpperCase()}
                        </h4>
                        <p className="text-xs text-gray-500 font-medium">
                          Modifica el total acordado, exonera domicilio o aplica descuento con motivo.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAdjustingOrder(null)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Resumen de items del pedido */}
                  <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200/80 text-xs space-y-1">
                    <div className="flex justify-between text-gray-600 font-medium">
                      <span>Consumo de productos:</span>
                      <span className="font-bold text-gray-900">{formatCurrency(adjustItemsTotal)}</span>
                    </div>
                    <div className="flex justify-between text-gray-600 font-medium">
                      <span>Tarifa de domicilio:</span>
                      <span className={`font-bold ${adjustDeliveryFee > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
                        {adjustDeliveryFee > 0 ? formatCurrency(adjustDeliveryFee) : 'Exonerado ($0)'}
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-gray-200 flex justify-between font-black text-gray-900">
                      <span>Base total comanda:</span>
                      <span>{formatCurrency(adjustBaseWithDelivery)}</span>
                    </div>
                  </div>

                  {/* Control de Domicilio */}
                  <div className="flex items-center justify-between p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80">
                    <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                      🛵 Domicilio:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAdjustDeliveryFee(0)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                          adjustDeliveryFee === 0 
                            ? 'bg-emerald-600 text-white shadow-xs' 
                            : 'bg-white border border-amber-200 text-amber-800 hover:bg-amber-100'
                        }`}
                      >
                        Exonerar ($0)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustDeliveryFee(4000)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                          adjustDeliveryFee > 0 
                            ? 'bg-amber-700 text-white shadow-xs' 
                            : 'bg-white border border-amber-200 text-amber-800 hover:bg-amber-100'
                        }`}
                      >
                        Cobrar $4.000
                      </button>
                    </div>
                  </div>

                  {/* Selector de Modo: Fijar Total vs Descuento */}
                  <div className="grid grid-cols-2 gap-1.5 bg-gray-100 p-1 rounded-2xl text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustMode('fixedTotal');
                        setAdjustFixedTotal(String(liveCalculatedTotal));
                      }}
                      className={`py-2 rounded-xl transition-all cursor-pointer ${adjustMode === 'fixedTotal' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-800'}`}
                    >
                      🎯 Fijar Total a Pagar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustMode('amount');
                        setAdjustDiscountAmount(String(liveCalculatedDiscount));
                      }}
                      className={`py-2 rounded-xl transition-all cursor-pointer ${adjustMode === 'amount' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-800'}`}
                    >
                      🏷️ Descuento en $ COP
                    </button>
                  </div>

                  {/* Input según modo seleccionado */}
                  {adjustMode === 'fixedTotal' ? (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-700 block">
                        ¿Cuánto va a pagar el cliente en total? ($ COP)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-black text-gray-400 text-sm">$</span>
                        <input
                          type="number"
                          value={adjustFixedTotal}
                          onChange={(e) => setAdjustFixedTotal(e.target.value)}
                          placeholder="Ej: 50000"
                          className="w-full pl-8 pr-4 py-2.5 rounded-2xl border-2 border-emerald-500/50 focus:border-emerald-500 text-base font-black text-emerald-800 focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-700 block">
                        Monto a descontar del total ($ COP)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-black text-gray-400 text-sm">-$</span>
                        <input
                          type="number"
                          value={adjustDiscountAmount}
                          onChange={(e) => setAdjustDiscountAmount(e.target.value)}
                          placeholder="Ej: 10000"
                          className="w-full pl-8 pr-4 py-2.5 rounded-2xl border-2 border-emerald-500/50 focus:border-emerald-500 text-base font-black text-emerald-800 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Botones de Cortesía Rápida */}
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block">
                      O aplicar porcentaje de cortesía:
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[10, 20, 50, 100].map(pct => {
                        const val = Math.round(adjustBaseWithDelivery * (pct / 100));
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => {
                              if (adjustMode === 'fixedTotal') {
                                setAdjustFixedTotal(String(Math.max(0, adjustBaseWithDelivery - val)));
                              } else {
                                setAdjustDiscountAmount(String(val));
                              }
                              if (pct === 100) setAdjustReason('Invitación de la casa (100% cortesía)');
                              else setAdjustReason(`Cortesía ${pct}%`);
                            }}
                            className="py-1.5 bg-gray-100 hover:bg-emerald-100 text-gray-800 hover:text-emerald-900 rounded-xl text-xs font-black transition-all cursor-pointer"
                          >
                            {pct}%
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Motivo del Ajuste */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 block">
                      Motivo del Descuento / Nota (Para no olvidarlo):
                    </label>
                    <input
                      type="text"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="Ej: Cortesía acordada / Precio convenido"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold text-gray-800 focus:outline-none focus:border-indigo-500"
                    />
                    <div className="flex flex-wrap gap-1 pt-1">
                      {[
                        `Cortesía acordada con ${customer.name?.trim().split(/\s+/)[0] || 'cliente'}`,
                        'Cortesía cliente VIP',
                        'Compensación por demora',
                        'Precio cerrado por WhatsApp'
                      ].map((preset, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setAdjustReason(preset)}
                          className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Resumen en tiempo real */}
                  <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-1.5">
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>Base productos + Domicilio:</span>
                      <span>{formatCurrency(adjustBaseWithDelivery)}</span>
                    </div>
                    {liveCalculatedDiscount > 0 && (
                      <div className="flex justify-between text-xs text-emerald-400 font-bold">
                        <span>Descuento de Cortesía:</span>
                        <span>-{formatCurrency(liveCalculatedDiscount)}</span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-800 flex justify-between items-baseline">
                      <span className="text-xs font-black text-slate-300">NUEVO TOTAL EN CARTERA:</span>
                      <span className="text-xl font-black text-emerald-400">{formatCurrency(liveCalculatedTotal)}</span>
                    </div>
                  </div>

                  {/* Botones de Guardar / Cancelar */}
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setAdjustingOrder(null)}
                      className="px-4 py-3 rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-black transition-all cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isSubmittingAdjust}
                      onClick={handleSaveAdjustment}
                      className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isSubmittingAdjust ? 'Guardando ajuste...' : '✓ Guardar Ajuste en Pedido y CRM YA'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="p-4 border-t border-gray-200 bg-white flex items-center justify-end">
              <button 
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    </Portal>
  );
}
