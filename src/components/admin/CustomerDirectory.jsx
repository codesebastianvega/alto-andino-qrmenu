import React, { useState, useMemo, useEffect } from 'react';
import { useCRM } from '../../hooks/useCRM';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../config/supabase';
import {
  getConfiguredMealPlans,
  normalizePhoneDigits,
  getPlanMode,
  PLAN_MODES,
} from '../../utils/mealPlans';
import { 
  Users, Search, Filter, MessageSquare, Phone, 
  ChevronRight, Calendar, DollarSign, TrendingUp,
  Star, Clock, Zap, Ghost, MinusCircle, ExternalLink,
  ArrowUpRight, AlertCircle, ShoppingBag, MapPin,
  AlertTriangle, Tag, Sparkles, Trash2, Check, Plus, X, Repeat, Target
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import CustomerProfileModal from './CustomerProfileModal';

const SEGMENT_CONFIG = {
  friccion: { 
    label: 'Cancelados / Fricción', 
    color: 'text-rose-700', 
    bg: 'bg-rose-50', 
    border: 'border-rose-200', 
    badgeBg: 'bg-rose-100 text-rose-800 border-rose-300',
    icon: AlertTriangle 
  },
  vip: { 
    label: 'VIP', 
    color: 'text-amber-800', 
    bg: 'bg-amber-50', 
    border: 'border-amber-200', 
    badgeBg: 'bg-amber-100 text-amber-900 border-amber-300',
    icon: Star 
  },
  frecuente: { 
    label: 'Frecuente', 
    color: 'text-emerald-700', 
    bg: 'bg-emerald-50', 
    border: 'border-emerald-200', 
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    icon: TrendingUp 
  },
  nuevo: { 
    label: 'Nuevo', 
    color: 'text-blue-700', 
    bg: 'bg-blue-50', 
    border: 'border-blue-200', 
    badgeBg: 'bg-blue-100 text-blue-800 border-blue-300',
    icon: Zap 
  },
  dormido: { 
    label: 'Inactivo (+21d)', 
    color: 'text-orange-700', 
    bg: 'bg-orange-50', 
    border: 'border-orange-200', 
    badgeBg: 'bg-orange-100 text-orange-800 border-orange-300',
    icon: Clock 
  },
  perdido: { 
    label: 'Perdido (+45d)', 
    color: 'text-gray-700', 
    bg: 'bg-gray-100', 
    border: 'border-gray-300', 
    badgeBg: 'bg-gray-200 text-gray-800 border-gray-300',
    icon: Ghost 
  },
  prospecto: { 
    label: 'Prospecto', 
    color: 'text-indigo-700', 
    bg: 'bg-indigo-50', 
    border: 'border-indigo-200', 
    badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    icon: Users 
  },
  ocasional: { 
    label: 'Ocasional', 
    color: 'text-gray-700', 
    bg: 'bg-gray-50', 
    border: 'border-gray-200', 
    badgeBg: 'bg-gray-100 text-gray-700 border-gray-200',
    icon: MinusCircle 
  },
};

export default function CustomerDirectory({ isStandalonePage = false }) {
  const { 
    customers, 
    archivedCustomers = [],
    stats, 
    loading, 
    refresh,
    updateCustomerStage,
    toggleArchiveCustomer,
    settleCustomerOrder,
    adjustCustomerOrder,
    updateCustomerProfile,
    logCustomerContact,
    createCustomer
  } = useCRM();
  const { activeBrand } = useAuth();
  const [crmTab, setCrmTab] = useState('directory'); // 'directory' | 'radar'
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSegment, setFilterSegment] = useState('all');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [viewMode, setViewMode] = useState('active'); // 'active' | 'archived'
  const [openStageMenuKey, setOpenStageMenuKey] = useState(null);
  const [vipPlans, setVipPlans] = useState([]);
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [newCustForm, setNewCustForm] = useState({
    name: '',
    phone: '',
    address: '',
    preferences: '',
    birthday: '',
    notes: '',
    tags: [],
  });
  const [savingNewCust, setSavingNewCust] = useState(false);
  const [newCustError, setNewCustError] = useState('');

  const brandId = activeBrand?.id;
  const brandName = activeBrand?.name || 'Boku Bento';

  useEffect(() => {
    let cancelled = false;
    if (!brandId) return;
    supabase
      .from('restaurant_settings')
      .select('brand_concepts')
      .eq('brand_id', brandId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data) {
          setVipPlans(getConfiguredMealPlans(data).filter(p => p && p.status !== 'cancelled'));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [brandId]);

  const rawSourceList = viewMode === 'archived' ? archivedCustomers : customers;

  // Enriquecer cada cliente con su Plan VIP activo y saldo fiado real (fuente única de verdad)
  const sourceList = useMemo(() => {
    return (rawSourceList || []).map(c => {
      const p10 = normalizePhoneDigits(c.phone);
      const cleanName = String(c.name || '').trim().toLowerCase();
      const vipPlan =
        vipPlans.find(p => {
          const vp10 = normalizePhoneDigits(p.customer_phone);
          if (p10.length >= 7 && vp10.length >= 7 && p10 === vp10) return true;
          const vName = String(p.customer_name || '').trim().toLowerCase();
          if (cleanName && vName && (vName === cleanName || cleanName.includes(vName) || vName.includes(cleanName))) {
            return true;
          }
          return false;
        }) || null;

      const pendingDebt = (c.orderHistory || []).reduce((sum, o) => {
        if (!o || o.status === 'cancelled') return sum;
        const isUnpaid =
          o.payment_status === 'pending' ||
          String(o.payment_method || '').toLowerCase().includes('fiado') ||
          String(o.delivery_notes || '').toLowerCase().includes('fiado');
        if (!isUnpaid) return sum;
        const rem = Math.max(0, Number(o.total_amount || 0) - Number(o.paid_amount || 0));
        return sum + rem;
      }, 0);

      return { ...c, vipPlan, pendingDebt };
    });
  }, [rawSourceList, vipPlans]);

  const fiadoCustomersCount = useMemo(
    () => sourceList.filter(c => c.pendingDebt > 0).length,
    [sourceList]
  );
  const vipFreqCount = useMemo(
    () => sourceList.filter(c => c.vipPlan || c.isWhale || c.segment === 'vip' || c.segment === 'frecuente' || c.ordersCount >= 2).length,
    [sourceList]
  );
  const riskCount = useMemo(
    () => sourceList.filter(c => c.segment === 'dormido' || c.segment === 'perdido').length,
    [sourceList]
  );

  const filteredCustomers = useMemo(() => {
    return sourceList.filter(c => {
      const term = searchTerm.toLowerCase();
      const matchesSearch = 
        (c.name?.toLowerCase() || '').includes(term) || 
        (c.address?.toLowerCase() || '').includes(term) ||
        (c.favoriteProduct?.toLowerCase() || '').includes(term) ||
        (c.phone || '').includes(searchTerm);
      
      let matchesFilter = true;
      if (filterSegment === 'friccion') {
        matchesFilter = c.segment === 'friccion';
      } else if (filterSegment === 'first_time') {
        matchesFilter = c.ordersCount === 1;
      } else if (filterSegment === 'vip_freq') {
        matchesFilter = Boolean(c.vipPlan || c.isWhale || c.segment === 'vip' || c.segment === 'frecuente' || c.ordersCount >= 2);
      } else if (filterSegment === 'vip_candidates') {
        matchesFilter = !c.vipPlan && c.ordersCount >= 3;
      } else if (filterSegment === 'fiado') {
        matchesFilter = c.pendingDebt > 0;
      } else if (filterSegment === 'dormido') {
        matchesFilter = Boolean(c.isCoolingDown || c.segment === 'dormido' || c.segment === 'perdido');
      } else if (filterSegment !== 'all') {
        matchesFilter = c.segment === filterSegment;
      }
      
      return matchesSearch && matchesFilter;
    }).sort((a, b) => {
      if (filterSegment === 'fiado') {
        return (b.pendingDebt || 0) - (a.pendingDebt || 0);
      }
      if (filterSegment === 'all' || filterSegment === 'friccion') {
        if (a.hasCancelled && !b.hasCancelled) return -1;
        if (!a.hasCancelled && b.hasCancelled) return 1;
      }
      return new Date(b.lastVisit) - new Date(a.lastVisit);
    });
  }, [sourceList, searchTerm, filterSegment]);

  const formatCurrency = (val) => new Intl.NumberFormat('es-CO', { 
    style: 'currency', 
    currency: 'COP', 
    maximumFractionDigits: 0 
  }).format(val);

  const buildWhatsAppMessage = (customer, forcedType = null) => {
    const firstName = customer.name?.split(' ')[0] || 'Hola';
    const baseMenuUrl = `${window.location.origin}/${activeBrand?.slug || ''}`;
    const dish = customer.favoriteProduct && customer.favoriteProduct !== 'Sin preferencia'
      ? ` tu ${customer.favoriteProduct}`
      : ' tus platos favoritos';

    let message = '';
    let contactType = forcedType || 'general';

    if (forcedType === 'birthday' || (!forcedType && customer.daysUntilBirthday !== null && customer.daysUntilBirthday <= 7)) {
      contactType = 'birthday';
      message = `¡Feliz cumpleaños ${firstName}! 🎂🎉 Todo el equipo de ${brandName} te desea un día increíble. Queremos celebrarlo contigo con un detalle especial en tu próximo pedido: ${baseMenuUrl}?src=cumpleanos 🍱✨`;
    } else if (forcedType === 'vip_invite') {
      contactType = 'vip_invite';
      message = `Hola ${firstName}! ⭐ Vemos que ya llevas ${customer.ordersCount} pedidos con nosotros en ${brandName} y te encanta${dish}. Con nuestra Tiquetera Semanal te salen más económicos todos los días (y puedes ahorrar hasta 15%). ¿Te cuento cómo funciona? 🍱`;
    } else if (forcedType === 'second_order') {
      contactType = 'second_order';
      message = `Hola ${firstName}! 👋 Gracias por probar${dish} hace ${customer.daysSinceLastVisit} días en ${brandName}. Hoy tenemos platos frescos listos para salir si te provoca repetir o probar el especial del día: ${baseMenuUrl}?src=segundacompra 🍱`;
    } else if (forcedType === 'fiado') {
      contactType = 'fiado';
      message = `Hola ${firstName}! 👋 Te saludamos de ${brandName}. Te compartimos tu resumen de cuenta al día de hoy: tienes un saldo pendiente de ${formatCurrency(customer.pendingDebt || 0)}. ¡Muchas gracias por tu apoyo! 🍱🤝`;
    } else if (forcedType === 'recovery' || customer.hasCancelled || customer.segment === 'friccion') {
      contactType = 'recovery';
      const reasonDetail = customer.lastCancellationReason 
        ? ` por el inconveniente con tu pedido ("${customer.lastCancellationReason}")` 
        : ' por la cancelación de tu pedido';
      message = `Hola ${firstName}! 👋 Te saludamos del equipo de ${brandName}. Queremos pedirte una sincera disculpa${reasonDetail}. Para compensarte y que disfrutes${dish}, te dejamos un detalle especial en tu próximo pedido desde nuestra carta: ${baseMenuUrl}?src=recuperacion 🍱✨`;
    } else if (forcedType === 'reactivate' || customer.isCoolingDown) {
      contactType = 'reactivate';
      message = `Hola ${firstName}! 👋 Hace ${customer.daysSinceLastVisit || ''} días no te preparamos${dish} en ${brandName} y ya te extrañamos 😋. Mira lo que tenemos hoy en nuestra carta: ${baseMenuUrl}?src=reactivacion 🍱`;
    } else if (customer.isWhale || customer.segment === 'vip') {
      contactType = 'vip';
      message = `Hola ${firstName}! ⭐ Como uno de nuestros clientes más especiales en ${brandName}, queríamos saludarte y agradecerte por tu preferencia constante. ¡Esperamos verte pronto! ${baseMenuUrl}?src=vip 🍱`;
    } else {
      message = `Hola ${firstName}! 👋 Te saludamos de ${brandName}. Mira lo que tenemos hoy en nuestra carta: ${baseMenuUrl}?src=crm 🍱`;
    }
    return { message, contactType };
  };

  const sendDirectWhatsApp = (customer, e, forcedType = null) => {
    if (e) e.stopPropagation();
    const phone = (customer.phone || '').replace(/\D/g, '');
    if (!phone) {
      alert('Este cliente no tiene número de teléfono registrado.');
      return;
    }
    const { message, contactType } = buildWhatsAppMessage(customer, forcedType);
    if (logCustomerContact) logCustomerContact(customer.key, contactType);
    const url = `https://wa.me/57${phone.slice(-10)}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const copyWhatsAppScript = (customer, forcedType = null) => {
    const { message, contactType } = buildWhatsAppMessage(customer, forcedType);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(message);
    }
    if (logCustomerContact) logCustomerContact(customer.key, contactType);
  };

  // Candidatos a Plan VIP (3+ pedidos reales y todavía sin tiquetera/fiado VIP)
  const vipCandidatesCount = useMemo(
    () => sourceList.filter(c => !c.vipPlan && c.ordersCount >= 3).length,
    [sourceList]
  );
  const activeVipPlansCount = useMemo(
    () => sourceList.filter(c => Boolean(c.vipPlan)).length,
    [sourceList]
  );

  // Lista priorizada del Radar Diario ("A quién escribirle hoy" con palabras listas)
  const radarItems = useMemo(() => {
    const items = [];
    sourceList.forEach(c => {
      if (!c.phone) return;
      const contactedToday = c.daysSinceLastContact === 0;
      const contactedRecently = c.daysSinceLastContact !== null && c.daysSinceLastContact < 7;

      if (c.daysUntilBirthday !== null && c.daysUntilBirthday <= 7) {
        items.push({
          customer: c,
          priority: 1,
          type: 'birthday',
          badge: c.daysUntilBirthday === 0 ? '🎂 Cumple HOY' : `🎂 Cumple en ${c.daysUntilBirthday}d`,
          badgeCls: 'bg-amber-50 text-amber-900 border-amber-200',
          reason: `Fidelización · Favorito: ${c.favoriteProduct || 'Sin registro'}`,
          preview: buildWhatsAppMessage(c, 'birthday').message,
          cta: '🎂 Felicitar',
          contactedToday,
          contactedRecently,
        });
      } else if (c.hasCancelled || c.segment === 'friccion') {
        items.push({
          customer: c,
          priority: 2,
          type: 'recovery',
          badge: '🚨 Cancelación real',
          badgeCls: 'bg-rose-50 text-rose-800 border-rose-200',
          reason: c.lastCancellationReason ? `Motivo: ${c.lastCancellationReason}` : 'Requiere disculpa y recuperación',
          preview: buildWhatsAppMessage(c, 'recovery').message,
          cta: '📲 Disculpa',
          contactedToday,
          contactedRecently,
        });
      } else if (c.isCoolingDown) {
        items.push({
          customer: c,
          priority: 3,
          type: 'reactivate',
          badge: c.avgDaysBetweenOrders
            ? `🧊 Enfriándose (pide c/${c.avgDaysBetweenOrders}d)`
            : `🕒 Inactivo (${c.daysSinceLastVisit}d)`,
          badgeCls: 'bg-orange-50 text-orange-800 border-orange-200',
          reason: `Lleva ${c.daysSinceLastVisit} días sin pedir · ${c.ordersCount} pedidos · Favorito: ${c.favoriteProduct || '—'}`,
          preview: buildWhatsAppMessage(c, 'reactivate').message,
          cta: '📲 Reactivar',
          contactedToday,
          contactedRecently,
        });
      } else if (!c.vipPlan && c.ordersCount >= 3) {
        items.push({
          customer: c,
          priority: 4,
          type: 'vip_invite',
          badge: `⭐ Candidato Plan VIP (${c.ordersCount} ped.)`,
          badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          reason: `Ya gastó ${formatCurrency(c.ltv)} sin tiquetera · Favorito: ${c.favoriteProduct || '—'}`,
          preview: buildWhatsAppMessage(c, 'vip_invite').message,
          cta: '🎟️ Ofrecer VIP',
          contactedToday,
          contactedRecently,
        });
      } else if (c.ordersCount === 1 && c.daysSinceLastVisit >= 4 && c.daysSinceLastVisit <= 18) {
        items.push({
          customer: c,
          priority: 5,
          type: 'second_order',
          badge: `🌱 1ra Compra (${c.daysSinceLastVisit}d)`,
          badgeCls: 'bg-blue-50 text-blue-800 border-blue-200',
          reason: `Momento ideal para convertir a 2da compra · Probó: ${c.favoriteProduct || '—'}`,
          preview: buildWhatsAppMessage(c, 'second_order').message,
          cta: '🌱 Invitar 2da compra',
          contactedToday,
          contactedRecently,
        });
      } else if (c.pendingDebt > 0 && c.daysSinceLastVisit >= 7) {
        items.push({
          customer: c,
          priority: 6,
          type: 'fiado',
          badge: `🤝 Fiado ${formatCurrency(c.pendingDebt)}`,
          badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
          reason: `Saldo pendiente hace ${c.daysSinceLastVisit} días`,
          preview: buildWhatsAppMessage(c, 'fiado').message,
          cta: '📲 Recordar saldo',
          contactedToday,
          contactedRecently,
        });
      }
    });

    return items.sort((a, b) => {
      if (a.contactedRecently !== b.contactedRecently) return a.contactedRecently ? 1 : -1;
      return a.priority - b.priority || (b.customer.ltv || 0) - (a.customer.ltv || 0);
    });
  }, [sourceList, activeBrand?.slug, brandName]);

  const handleCreateCustomerSubmit = async (e) => {
    e.preventDefault();
    if (!newCustForm.name.trim()) {
      setNewCustError('Escribe el nombre del cliente.');
      return;
    }
    setSavingNewCust(true);
    setNewCustError('');
    const res = await createCustomer(newCustForm);
    setSavingNewCust(false);
    if (!res?.success) {
      setNewCustError(res?.error || 'Error creando cliente');
      return;
    }
    setShowNewCustomerModal(false);
    setNewCustForm({ name: '', phone: '', address: '', preferences: '', birthday: '', notes: '', tags: [] });
  };

  const navigateToPromotions = () => {
    window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { page: 'promotions' } }));
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 animate-pulse bg-white rounded-2xl border border-gray-100">
        <Users className="w-12 h-12 text-gray-400 mb-4 animate-bounce" />
        <p className="text-gray-600 font-bold uppercase text-xs tracking-widest">Cargando base de datos de clientes...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-16">
      {/* Cabecera CRM Global estilo Aluna */}
      {isStandalonePage && (
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight">
              Clientes (CRM)
            </h1>
            <p className="text-xs text-stone-500 mt-0.5">
              Base unificada de clientes, ritmo de recompra, memoria de preferencias y radar diario de ventas por WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200/80">
              <button
                type="button"
                onClick={() => setCrmTab('directory')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  crmTab === 'directory' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500 hover:text-stone-900'
                }`}
              >
                👥 Directorio ({stats.totalCustomers})
              </button>
              <button
                type="button"
                onClick={() => setCrmTab('radar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  crmTab === 'radar' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500 hover:text-stone-900'
                }`}
              >
                🎯 Radar de Hoy
                {stats.toReactivateCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px]">
                    {stats.toReactivateCount}
                  </span>
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowNewCustomerModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-black shadow-2xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Nuevo Cliente
            </button>
          </div>
        </header>
      )}

      {/* 4 KPI Cards Clickeables estilo Aluna */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => { setCrmTab('directory'); setFilterSegment('all'); }}
          className={`text-left bg-white border rounded-2xl p-4 transition-all cursor-pointer ${
            crmTab === 'directory' && filterSegment === 'all'
              ? 'border-stone-900 ring-2 ring-stone-900/10'
              : 'border-stone-200/90 hover:border-stone-300'
          }`}
        >
          <span className="text-[11px] font-black uppercase tracking-wider text-stone-500 block">
            👥 Total Clientes
          </span>
          <span className="text-2xl font-black text-stone-900 mt-1 block tabular-nums">
            {stats.totalCustomers}
          </span>
          <span className="text-[11px] text-stone-500 mt-0.5 block">
            Ventas acumuladas: {formatCurrency(stats.totalLTV)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => { setCrmTab('directory'); setFilterSegment('vip_freq'); }}
          className={`text-left bg-white border rounded-2xl p-4 transition-all cursor-pointer ${
            crmTab === 'directory' && filterSegment === 'vip_freq'
              ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/15'
              : 'border-stone-200/90 hover:border-emerald-300'
          }`}
        >
          <span className="text-[11px] font-black uppercase tracking-wider text-stone-500 block">
            🔁 Tasa de Recompra
          </span>
          <span className="text-2xl font-black text-emerald-700 mt-1 block tabular-nums">
            {stats.repeatRatePct || 0}%
          </span>
          <span className="text-[11px] text-stone-500 mt-0.5 block">
            {stats.repeatCustomersCount || 0} de {stats.buyersCount || 0} compradores repiten
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCrmTab('radar')}
          className={`text-left bg-white border rounded-2xl p-4 transition-all cursor-pointer ${
            crmTab === 'radar'
              ? 'border-orange-500 bg-orange-50/40 ring-2 ring-orange-500/15'
              : 'border-stone-200/90 hover:border-orange-300'
          }`}
        >
          <span className="text-[11px] font-black uppercase tracking-wider text-stone-500 block">
            🎯 Para Reactivar Hoy
          </span>
          <span className={`text-2xl font-black mt-1 block tabular-nums ${stats.toReactivateCount > 0 ? 'text-orange-600' : 'text-emerald-700'}`}>
            {stats.toReactivateCount || 0}
          </span>
          <span className="text-[11px] text-stone-500 mt-0.5 block">
            Enfriándose, cumpleaños o cancelados sin contactar
          </span>
        </button>

        <button
          type="button"
          onClick={() => { setCrmTab('directory'); setFilterSegment('fiado'); }}
          className={`text-left bg-white border rounded-2xl p-4 transition-all cursor-pointer ${
            crmTab === 'directory' && filterSegment === 'fiado'
              ? 'border-amber-500 bg-amber-50/40 ring-2 ring-amber-500/15'
              : 'border-stone-200/90 hover:border-amber-300'
          }`}
        >
          <span className="text-[11px] font-black uppercase tracking-wider text-stone-500 block">
            🤝 Cartera Fiado
          </span>
          <span className={`text-2xl font-black mt-1 block tabular-nums ${stats.totalFiadoDebt > 0 ? 'text-rose-600' : 'text-stone-900'}`}>
            {formatCurrency(stats.totalFiadoDebt || 0)}
          </span>
          <span className="text-[11px] text-stone-500 mt-0.5 block">
            {stats.fiadoCustomersCount || 0} cliente{stats.fiadoCustomersCount === 1 ? '' : 's'} con saldo pendiente
          </span>
        </button>
      </div>

      {/* ─── PANEL EJECUTIVO DE DECISIONES (EMBUDO DE RETENCIÓN + INSIGHTS AUTOMÁTICOS) ─── */}
      {isStandalonePage && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Izquierda: Embudo de Retención Clickeable */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200/90 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-900">
                  Embudo de Retención de Clientes
                </h3>
                <p className="text-[11px] text-stone-500">
                  Toca una etapa para filtrar tu base y actuar sobre ese grupo.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-black tabular-nums">
                {stats.repeatRatePct || 0}% recompra
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                {
                  id: 'first_time',
                  emoji: '🌱',
                  label: '1ra Compra',
                  count: stats.firstTimeCount || 0,
                  hint: 'Convertir a 2da',
                  cls: 'bg-blue-50/70 border-blue-200 text-blue-950 hover:border-blue-400',
                },
                {
                  id: 'vip_freq',
                  emoji: '🔥',
                  label: 'Recurrentes (2+)',
                  count: stats.repeatCustomersCount || 0,
                  hint: 'Sostienen ventas',
                  cls: 'bg-emerald-50/70 border-emerald-200 text-emerald-950 hover:border-emerald-400',
                },
                {
                  id: 'vip_candidates',
                  emoji: '⭐',
                  label: 'Candidatos VIP',
                  count: vipCandidatesCount,
                  hint: '3+ ped. sin plan',
                  cls: 'bg-amber-50/70 border-amber-200 text-amber-950 hover:border-amber-400',
                },
                {
                  id: 'dormido',
                  emoji: '🧊',
                  label: 'Enfriándose',
                  count: stats.coolingCount || 0,
                  hint: 'Superaron su ritmo',
                  cls: 'bg-orange-50/70 border-orange-200 text-orange-950 hover:border-orange-400',
                },
              ].map(stage => (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => { setCrmTab('directory'); setFilterSegment(stage.id); }}
                  className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${stage.cls}`}
                >
                  <span className="text-[10px] font-black uppercase block truncate">
                    {stage.emoji} {stage.label}
                  </span>
                  <span className="text-xl font-black mt-1 block tabular-nums">{stage.count}</span>
                  <span className="text-[10px] opacity-75 block truncate">{stage.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Derecha: Resumen Analítico para Tomar Decisiones */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/90 p-5 space-y-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-stone-900">
              🧠 Diagnóstico Automático (Qué hacer hoy)
            </h3>
            <div className="space-y-2 text-xs text-stone-700">
              <div className="rounded-xl bg-stone-50 border border-stone-200/70 px-3 py-2">
                <strong className="text-stone-900">⏰ Mejor momento para escribir:</strong> Tus clientes piden más los{' '}
                <strong>{stats.peakPattern?.topDaysLabel}</strong> cerca de las{' '}
                <strong>{stats.peakPattern?.peakHourLabel}</strong>. Manda tus mensajes alrededor de las{' '}
                <strong className="text-emerald-700">{stats.peakPattern?.writeBeforeLabel}</strong>.
              </div>
              <div className="rounded-xl bg-stone-50 border border-stone-200/70 px-3 py-2">
                <strong className="text-stone-900">📊 Concentración Top 5:</strong> Tus 5 mejores clientes generan el{' '}
                <strong>{stats.top5SharePct || 0}%</strong> de tus ventas ({formatCurrency(stats.top5Revenue || 0)}).
                {activeVipPlansCount > 0 ? ` Tienes ${activeVipPlansCount} con Plan VIP activo.` : ''}
              </div>
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 flex items-center justify-between gap-2">
                <span>
                  <strong className="text-emerald-950">🎯 Oportunidades listas:</strong>{' '}
                  {radarItems.filter(r => !r.contactedRecently).length} clientes con mensaje redactado listo para enviar hoy.
                </span>
                {crmTab !== 'radar' && (
                  <button
                    type="button"
                    onClick={() => setCrmTab('radar')}
                    className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[11px] shrink-0 cursor-pointer"
                  >
                    Abrir Radar →
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── VISTA 2: RADAR DIARIO ("A QUIÉN ESCRIBIRLE HOY") ─── */}
      {crmTab === 'radar' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-2.5 text-xs text-stone-600">
            💡 <strong>Oportunidades de Hoy (Palabras listas para vender):</strong> Ya filtramos automáticamente los pedidos de prueba. Aquí ves solo clientes reales priorizados con el mensaje exacto sugerido para copiar o enviar por WhatsApp en 1 clic. Si un caso es viejo o duplicado, usa <strong>Archivar</strong> para sacarlo de la lista.
          </div>

          <div className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden divide-y divide-stone-100">
            {radarItems.length === 0 ? (
              <div className="px-6 py-14 text-center text-stone-400 text-xs">
                ¡Todo al día! No tienes oportunidades pendientes por contactar hoy 🎉
              </div>
            ) : (
              radarItems.map(item => (
                <div
                  key={`${item.customer.key}_${item.type}`}
                  className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                    item.contactedRecently ? 'bg-stone-50/60 opacity-75' : 'hover:bg-stone-50/70'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1 cursor-pointer" onClick={() => setSelectedCustomer(item.customer)}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-stone-900 text-sm">{item.customer.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${item.badgeCls}`}>
                        {item.badge}
                      </span>
                      {item.contactedToday && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
                          ✓ Contactado hoy
                        </span>
                      )}
                      {!item.contactedToday && item.contactedRecently && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-600">
                          Contactado hace {item.customer.daysSinceLastContact}d
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500">{item.reason}</p>
                    {/* Vista previa del mensaje exacto sugerido */}
                    <p className="text-[11px] text-stone-600 bg-stone-50 border border-stone-200/70 rounded-xl px-3 py-1.5 line-clamp-2 italic">
                      “{item.preview}”
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => sendDirectWhatsApp(item.customer, e, item.type)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                        item.contactedRecently
                          ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                      }`}
                    >
                      {item.contactedToday ? 'Reenviar WA' : item.cta}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyWhatsAppScript(item.customer, item.type)}
                      title="Copiar mensaje sugerido"
                      className="px-2.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                    >
                      📋 Copiar
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(item.customer)}
                      className="px-2.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                    >
                      Ficha
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Archivar a "${item.customer.name}" (prueba o caso cerrado)?\n\nSaldrá del CRM activo y del Radar.`)) {
                          toggleArchiveCustomer(item.customer.key);
                        }
                      }}
                      title="Archivar (es prueba o caso cerrado)"
                      className="p-2 rounded-xl text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {crmTab === 'directory' && (
      <>

      {/* Toolbar & Filtros */}
      <div className="flex flex-col md:flex-row gap-3 items-center justify-between bg-white p-4 rounded-2xl border border-gray-200/90 shadow-xs">
        {/* Búsqueda */}
        <div className="relative w-full md:w-80 group">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-emerald-600 transition-colors" />
          <input 
            type="text"
            placeholder="Buscar por nombre, teléfono, plato o dirección..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 pl-10 pr-4 text-gray-900 text-xs font-medium placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:bg-white transition-all"
          />
        </div>

        {/* Tabs de Filtro simplificados y accionables */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 custom-scrollbar w-full md:w-auto">
          <button 
            type="button"
            onClick={() => setFilterSegment('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap cursor-pointer ${
              filterSegment === 'all' 
                ? 'bg-stone-900 text-white shadow-2xs' 
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Todos ({sourceList.length})
          </button>

          <button 
            type="button"
            onClick={() => setFilterSegment('vip_freq')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap cursor-pointer ${
              filterSegment === 'vip_freq' 
                ? 'bg-emerald-600 text-white shadow-2xs' 
                : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
            }`}
          >
            <Star className="w-3.5 h-3.5 fill-current" />
            VIP & Frecuentes ({vipFreqCount})
          </button>

          <button 
            type="button"
            onClick={() => setFilterSegment('fiado')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap cursor-pointer ${
              filterSegment === 'fiado' 
                ? 'bg-amber-600 text-white shadow-2xs' 
                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            🤝 Con Fiado ({fiadoCustomersCount})
          </button>

          <button 
            type="button"
            onClick={() => setFilterSegment('dormido')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap cursor-pointer ${
              filterSegment === 'dormido' 
                ? 'bg-orange-600 text-white shadow-2xs' 
                : 'bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            En Riesgo +21d ({riskCount})
          </button>

          {stats.frictionCustomers > 0 && (
            <button 
              type="button"
              onClick={() => setFilterSegment('friccion')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap cursor-pointer ${
                filterSegment === 'friccion' 
                  ? 'bg-rose-600 text-white shadow-2xs' 
                  : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Cancelados ({stats.frictionCustomers})
            </button>
          )}

          {archivedCustomers.length > 0 && (
            <button 
              type="button"
              onClick={() => {
                setViewMode(viewMode === 'archived' ? 'active' : 'archived');
                setFilterSegment('all');
              }}
              className={`ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'archived' 
                  ? 'bg-rose-900 text-white shadow-xs' 
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{viewMode === 'archived' ? '← Volver a Clientes Activos' : `Archivados / Pruebas (${archivedCustomers.length})`}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabla Principal de Clientes */}
      <div className="bg-white border border-gray-200/90 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-gray-500 text-[10px] font-black uppercase tracking-wider">
                <th className="px-5 py-3.5">Cliente & Ubicación</th>
                <th className="px-5 py-3.5">Historial & Gustos</th>
                <th className="px-5 py-3.5">Estado & Salud</th>
                <th className="px-5 py-3.5 text-center">Pedidos</th>
                <th className="px-5 py-3.5">Ventas Totales (LTV)</th>
                <th className="px-5 py-3.5">Última Visita</th>
                <th className="px-5 py-3.5 text-right">Acción Rápida</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredCustomers.map((customer) => {
                const seg = SEGMENT_CONFIG[customer.segment] || SEGMENT_CONFIG.ocasional;
                const isFriction = customer.segment === 'friccion';
                
                return (
                  <tr 
                    key={customer.phone || customer.key || customer.name}
                    className={`group hover:bg-gray-50/80 transition-all cursor-pointer ${
                      isFriction ? 'bg-rose-50/30' : ''
                    }`}
                    onClick={() => setSelectedCustomer(customer)}
                  >
                    {/* Cliente & Ubicación */}
                    <td className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        <div className="relative shrink-0">
                          <div className={`w-10 h-10 rounded-2xl ${seg.bg} flex items-center justify-center border ${seg.border} shadow-2xs`}>
                            <span className={`text-sm font-black ${seg.color}`}>
                              {customer.name?.charAt(0).toUpperCase() || '?'}
                            </span>
                          </div>
                          {customer.isWhale && (
                            <div className="absolute -top-1 -right-1 bg-amber-400 text-black rounded-full p-0.5 border border-white shadow-xs" title="Cliente Whale (Top 20% ventas)">
                              <Star className="w-2.5 h-2.5 fill-current" />
                            </div>
                          )}
                          {isFriction && (
                            <div className="absolute -top-1 -right-1 bg-rose-600 text-white rounded-full p-0.5 border border-white shadow-xs" title="Tiene pedidos cancelados">
                              <AlertTriangle className="w-2.5 h-2.5" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-stone-900 font-bold text-sm tracking-tight truncate max-w-[200px]">
                              {customer.name}
                            </p>
                            {customer.vipPlan && (() => {
                              const vm = getPlanMode(customer.vipPlan);
                              const lbl =
                                vm === PLAN_MODES.FIADO_MARGIN_FLOOR
                                  ? '💚 Fiado VIP'
                                  : vm === PLAN_MODES.FIADO_TOPE
                                  ? '🤝 Fiado Tope'
                                  : vm === PLAN_MODES.PREPAID_WALLET
                                  ? '💳 Prepago'
                                  : '🎟️ Tiquetera';
                              return (
                                <span className="text-[9px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded-full font-black whitespace-nowrap">
                                  {lbl}
                                </span>
                              );
                            })()}
                            {customer.pendingDebt > 0 && (
                              <span className="text-[9px] bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded-full font-black tabular-nums whitespace-nowrap">
                                Debe {formatCurrency(customer.pendingDebt)}
                              </span>
                            )}
                            {!customer.vipPlan && customer.isWhale && (
                              <span className="text-[9px] bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.2 rounded-full font-black uppercase">
                                VIP
                              </span>
                            )}
                          </div>
                          
                          {/* Dirección / Ubicación si existe */}
                          {customer.address ? (
                            <div className="flex items-center gap-1 mt-0.5 text-gray-500 text-xs truncate max-w-[250px]" title={customer.address + (customer.deliveryNotes ? ` (${customer.deliveryNotes})` : '')}>
                              <MapPin className="w-3 h-3 text-gray-400 shrink-0" />
                              <span className="truncate">{customer.address}</span>
                              {customer.deliveryNotes && (
                                <span className="text-[10px] text-gray-400 truncate">· {customer.deliveryNotes}</span>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 mt-0.5 text-gray-400 text-xs">
                              <Phone className="w-3 h-3 text-gray-400 shrink-0" />
                              <span className="font-mono text-[11px]">{customer.phone || 'Sin teléfono'}</span>
                            </div>
                          )}

                          {/* Memoria viva: ritmo, etiquetas, preferencias, cumpleaños y último contacto */}
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            {customer.avgDaysBetweenOrders && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-stone-100 text-stone-600">
                                Pide c/{customer.avgDaysBetweenOrders}d
                              </span>
                            )}
                            {customer.daysUntilBirthday !== null && customer.daysUntilBirthday <= 7 && (
                              <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                🎂 {customer.daysUntilBirthday === 0 ? 'Cumple hoy' : `Cumple en ${customer.daysUntilBirthday}d`}
                              </span>
                            )}
                            {(customer.tags || []).slice(0, 2).map(t => (
                              <span key={t} className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-stone-900/5 text-stone-700">
                                #{t}
                              </span>
                            ))}
                            {customer.preferences && (
                              <span className="text-[10px] text-emerald-800 font-semibold truncate max-w-[180px]" title={customer.preferences}>
                                🍽️ {customer.preferences}
                              </span>
                            )}
                            {customer.daysSinceLastContact !== null && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700">
                                ✓ Contactado {customer.daysSinceLastContact === 0 ? 'hoy' : `hace ${customer.daysSinceLastContact}d`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Historial & Gustos (Reemplaza RFM incomprensible) */}
                    <td className="px-5 py-4">
                      <div className="flex flex-col gap-1 max-w-[200px]">
                        {/* Conteo de entregados vs cancelados */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {customer.cancelledCount > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-black">
                              {customer.ordersCount} entregado{customer.ordersCount !== 1 ? 's' : ''} · {customer.cancelledCount} cancelado{customer.cancelledCount !== 1 ? 's' : ''}
                            </span>
                          ) : customer.ordersCount > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              {customer.ordersCount} entregado{customer.ordersCount !== 1 ? 's' : ''}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 text-[10px] font-medium">
                              Sin compras aún
                            </span>
                          )}
                        </div>

                        {/* Plato de preferencia o interés */}
                        {customer.favoriteProduct && customer.favoriteProduct !== 'Sin preferencia' && (
                          <div className="flex items-center gap-1 text-gray-700 text-xs font-semibold truncate" title={`Plato de interés: ${customer.favoriteProduct}`}>
                            <ShoppingBag className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span className="truncate">{customer.favoriteProduct}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Estado & Salud (con selector interactivo directo en tabla) */}
                    <td className="px-5 py-4">
                      <div className="flex flex-col items-start gap-1 relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setOpenStageMenuKey(openStageMenuKey === customer.key ? null : customer.key)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black border transition-all cursor-pointer shadow-2xs hover:scale-105 active:scale-95 ${
                            isFriction ? 'bg-rose-100 text-rose-800 border-rose-300' : seg.badgeBg
                          }`}
                          title="Clic para cambiar estado en el CRM"
                        >
                          {isFriction ? <AlertTriangle className="w-3 h-3 text-rose-600" /> : <seg.icon className="w-3 h-3" />}
                          <span>{isFriction ? 'Cancelado' : seg.label}</span>
                          <ChevronRight className={`w-3 h-3 transition-transform ${openStageMenuKey === customer.key ? 'rotate-90' : ''}`} />
                        </button>

                        {customer.lastCancellationReason && isFriction && (
                          <span className="text-[10px] text-rose-700 font-medium italic truncate max-w-[180px]" title={`Motivo: ${customer.lastCancellationReason}`}>
                            "{customer.lastCancellationReason}"
                          </span>
                        )}

                        {openStageMenuKey === customer.key && (
                          <div className="absolute left-0 top-full mt-1.5 w-48 bg-white rounded-2xl border border-gray-200 shadow-xl p-1.5 z-50 space-y-0.5">
                            <p className="text-[9px] font-black text-gray-400 uppercase tracking-wider px-2 py-1">Cambiar Estado:</p>
                            {Object.entries(SEGMENT_CONFIG).map(([stgKey, cfg]) => {
                              const IconComponent = cfg.icon;
                              return (
                                <button
                                  key={stgKey}
                                  type="button"
                                  onClick={() => {
                                    updateCustomerStage(customer.key, stgKey);
                                    setOpenStageMenuKey(null);
                                  }}
                                  className={`w-full px-2 py-1.5 rounded-xl text-xs font-bold flex items-center justify-between text-left transition-colors cursor-pointer ${
                                    stgKey === customer.segment ? 'bg-gray-100 text-gray-900' : 'hover:bg-gray-50 text-gray-700'
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5">
                                    <IconComponent className="w-3 h-3" />
                                    <span>{cfg.label}</span>
                                  </span>
                                  {stgKey === customer.segment && <Check className="w-3 h-3 text-emerald-600" />}
                                </button>
                              );
                            })}
                            <div className="pt-1 border-t border-gray-100">
                              <button
                                type="button"
                                onClick={() => {
                                  toggleArchiveCustomer(customer.key);
                                  setOpenStageMenuKey(null);
                                }}
                                className="w-full px-2 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 text-rose-600 hover:bg-rose-50 text-left transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{customer.isArchived ? 'Restaurar al CRM' : 'Descartar / Archivar'}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Pedidos Completados */}
                    <td className="px-5 py-4 text-center">
                      <span className={`font-black text-sm ${customer.ordersCount > 0 ? 'text-gray-900' : 'text-gray-400'}`}>
                        {customer.ordersCount}
                      </span>
                    </td>

                    {/* LTV Total */}
                    <td className="px-5 py-4">
                      <p className="text-gray-900 font-black text-sm">{formatCurrency(customer.ltv)}</p>
                      {customer.ordersCount > 1 && (
                        <p className="text-[10px] text-gray-400 font-medium">Prom: {formatCurrency(customer.avgTicket)}</p>
                      )}
                    </td>

                    {/* Última Visita */}
                    <td className="px-5 py-4">
                      <div className="flex flex-col">
                        <span className="text-gray-800 text-xs font-semibold">
                          {new Date(customer.lastVisit).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                        </span>
                        <span className="text-[10px] text-gray-400 font-medium">
                          {customer.daysSinceLastVisit === 0 ? 'Hoy' : `Hace ${customer.daysSinceLastVisit} días`}
                        </span>
                      </div>
                    </td>

                    {/* Acción Rápida (WhatsApp / Recuperar) */}
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {viewMode === 'archived' ? (
                          <button
                            type="button"
                            onClick={() => toggleArchiveCustomer(customer.key)}
                            className="px-3 py-1.5 rounded-xl bg-gray-900 text-white text-xs font-bold hover:bg-gray-800 transition-all cursor-pointer"
                          >
                            Restaurar
                          </button>
                        ) : (
                          <>
                            {isFriction ? (
                              <button 
                                onClick={(e) => sendDirectWhatsApp(customer, e)}
                                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition-all hover:scale-105"
                                title="Enviar disculpa y cupón de compensación por WhatsApp"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                Recuperar
                              </button>
                            ) : (
                              <button 
                                onClick={(e) => sendDirectWhatsApp(customer, e)}
                                className="p-2 rounded-xl bg-gray-100 hover:bg-emerald-50 text-gray-600 hover:text-emerald-700 border border-gray-200 transition-all"
                                title="Escribir por WhatsApp"
                              >
                                <MessageSquare className="w-4 h-4" />
                              </button>
                            )}
                            <button 
                              type="button"
                              onClick={() => toggleArchiveCustomer(customer.key)}
                              className="p-2 rounded-xl bg-gray-50 hover:bg-rose-50 text-gray-400 hover:text-rose-600 transition-all"
                              title="Descartar / Archivar cliente de prueba"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <button 
                              onClick={() => setSelectedCustomer(customer)}
                              className="p-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-all"
                              title="Ver detalle del cliente"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              
              {filteredCustomers.length === 0 && (
                <tr>
                  <td colSpan="7" className="px-6 py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Users className="w-8 h-8 text-gray-300" />
                      <p className="text-gray-500 font-bold text-xs uppercase tracking-wider">No se encontraron clientes con este filtro</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Modal: Crear Nuevo Cliente Manual */}
      {showNewCustomerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-stone-200">
            <div className="px-6 py-4 bg-stone-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 block">
                  Clientes (CRM)
                </span>
                <h3 className="text-base font-black">Nuevo Cliente</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewCustomerModal(false)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomerSubmit} className="p-5 space-y-3">
              <div>
                <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={newCustForm.name}
                  onChange={e => setNewCustForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Ej: Laura Gómez"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">WhatsApp / Teléfono</label>
                  <input
                    type="tel"
                    value={newCustForm.phone}
                    onChange={e => setNewCustForm(f => ({ ...f, phone: e.target.value }))}
                    placeholder="312..."
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">Cumpleaños (opcional)</label>
                  <input
                    type="date"
                    value={newCustForm.birthday}
                    onChange={e => setNewCustForm(f => ({ ...f, birthday: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">Dirección habitual</label>
                <input
                  type="text"
                  value={newCustForm.address}
                  onChange={e => setNewCustForm(f => ({ ...f, address: e.target.value }))}
                  placeholder="Ej: Cra 7 #3-15 Oficina 201"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">Preferencias / Alergias</label>
                <input
                  type="text"
                  value={newCustForm.preferences}
                  onChange={e => setNewCustForm(f => ({ ...f, preferences: e.target.value }))}
                  placeholder="Ej: Sin cebolla, salsa aparte"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-stone-500 mb-1">Notas internas</label>
                <input
                  type="text"
                  value={newCustForm.notes}
                  onChange={e => setNewCustForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Ej: Preguntó por planes de almuerzo"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              {newCustError && (
                <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                  {newCustError}
                </p>
              )}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewCustomerModal(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingNewCust}
                  className="flex-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {savingNewCust ? 'Guardando...' : '✓ Guardar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Profile Modal */}
      <CustomerProfileModal 
        isOpen={!!selectedCustomer}
        customer={selectedCustomer}
        onClose={() => setSelectedCustomer(null)}
        brandName={brandName}
        onNavigateToPromotions={navigateToPromotions}
        onUpdateProfile={async (custKey, patch, custId) => {
          await updateCustomerProfile(custKey, patch, custId);
          setSelectedCustomer(prev => prev ? {
            ...prev,
            tags: patch.tags ?? prev.tags,
            preferences: patch.preferences ?? prev.preferences,
            birthday: patch.birthday ?? prev.birthday,
            crmNotes: patch.notes ?? prev.crmNotes,
          } : null);
        }}
        onLogContact={(custKey, cType) => {
          logCustomerContact(custKey, cType);
          setSelectedCustomer(prev => prev ? {
            ...prev,
            lastContactedAt: new Date().toISOString(),
            lastContactType: cType,
            daysSinceLastContact: 0,
          } : null);
        }}
        onSettleOrder={async (orderId, method, options = {}) => {
          await settleCustomerOrder(orderId, method, options);
          await refresh();
          // Also update selectedCustomer in state so modal refreshes immediately
          setSelectedCustomer(prev => {
            if (!prev) return null;
            const updatedPending = (prev.pendingOrders || []).filter(o => o.id !== orderId);
            const settledAmt = prev.pendingOrders?.find(o => o.id === orderId)?.total_amount || 0;
            return {
              ...prev,
              pendingOrders: updatedPending,
              totalOwed: Math.max(0, (prev.totalOwed || 0) - Number(settledAmt)),
              orderHistory: (prev.orderHistory || []).map(o => o.id === orderId ? { ...o, payment_status: 'paid', payment_method: options.isHistorical ? `${method} (Ajuste Histórico)` : method } : o)
            };
          });
        }}
        onAdjustOrder={async (orderId, adjustment) => {
          const res = await adjustCustomerOrder(orderId, adjustment);
          await refresh();
          setSelectedCustomer(prev => {
            if (!prev) return null;
            const updateOrder = (o) => {
              if (o.id !== orderId) return o;
              return {
                ...o,
                total_amount: res.finalTotal,
                discount_amount: res.finalDiscount,
                discount_reason: res.finalReason,
                delivery_fee: res.finalDeliveryFee
              };
            };
            const updatedHistory = (prev.orderHistory || []).map(updateOrder);
            const updatedPending = (prev.pendingOrders || []).map(updateOrder);
            const newTotalOwed = updatedPending.reduce((sum, o) => {
              const debt = Math.max(0, Number(o.total_amount || 0) - Number(o.paid_amount || 0));
              return sum + debt;
            }, 0);
            return {
              ...prev,
              orderHistory: updatedHistory,
              pendingOrders: updatedPending,
              totalOwed: newTotalOwed
            };
          });
          return res;
        }}
        onUpdateStage={(custKey, newStg) => {
          updateCustomerStage(custKey, newStg);
          setSelectedCustomer(prev => prev ? { ...prev, segment: newStg } : null);
        }}
        onArchiveCustomer={(custKey) => {
          toggleArchiveCustomer(custKey);
          setSelectedCustomer(null);
        }}
      />
    </div>
  );
}
