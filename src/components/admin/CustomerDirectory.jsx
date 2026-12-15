import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ChevronRight,
  Plus,
  X,
  Check,
  Copy,
  Send,
  Trash2,
  ArrowRight,
  Clock,
  Users,
  MessageSquare,
} from 'lucide-react';
import { useCRM } from '../../hooks/useCRM';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../config/supabase';
import {
  getConfiguredMealPlans,
  normalizePhoneDigits,
  getPlanMode,
  PLAN_MODES,
} from '../../utils/mealPlans';
import { toast } from '../Toast';
import CustomerProfileModal from './CustomerProfileModal';

const formatCurrency = (val) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(val || 0));

function getStageMeta(customer) {
  if (customer.segment === 'friccion' || customer.hasCancelled) {
    return { label: 'Cancelado', dot: 'bg-rose-500', text: 'text-rose-700' };
  }
  if (customer.isCoolingDown || customer.segment === 'dormido' || customer.segment === 'perdido') {
    return { label: 'Enfriándose', dot: 'bg-amber-400', text: 'text-amber-800' };
  }
  if (customer.ordersCount >= 2) {
    return { label: 'Recurrente', dot: 'bg-emerald-500', text: 'text-emerald-800' };
  }
  if (customer.ordersCount === 1) {
    return { label: '1ra compra', dot: 'bg-sky-500', text: 'text-sky-800' };
  }
  return { label: 'Contacto', dot: 'bg-stone-300', text: 'text-stone-500' };
}

function getVipShortLabel(plan) {
  if (!plan) return null;
  const mode = getPlanMode(plan);
  if (mode === PLAN_MODES.FIADO_MARGIN_FLOOR) return 'Fiado VIP';
  if (mode === PLAN_MODES.FIADO_TOPE) return 'Fiado Tope';
  if (mode === PLAN_MODES.PREPAID_WALLET) return 'Prepago';
  return 'Tiquetera';
}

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
    createCustomer,
  } = useCRM();

  const { activeBrand } = useAuth();
  const brandId = activeBrand?.id;
  const brandName = activeBrand?.name || 'Nuestro Restaurante';

  // 3 vistas editoriales con propósito único: Panorama | Directorio | Oportunidades
  const [activeView, setActiveView] = useState(isStandalonePage ? 'overview' : 'directory');
  const [dirTab, setDirTab] = useState('all'); // 'all' | 'recurring' | 'first_time' | 'cooling' | 'fiado' | 'vip_candidates' | 'archived'
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [vipPlans, setVipPlans] = useState([]);

  // Inbox de Oportunidades (Maestro-Detalle)
  const [inboxFilter, setInboxFilter] = useState('pending'); // 'pending' | 'all'
  const [selectedOppKey, setSelectedOppKey] = useState(null);
  const [draftMessage, setDraftMessage] = useState('');

  // Modal Nuevo Cliente
  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm] = useState({
    name: '',
    phone: '',
    address: '',
    preferences: '',
    birthday: '',
    notes: '',
  });
  const [savingNew, setSavingNew] = useState(false);
  const [newError, setNewError] = useState('');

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
    return () => {
      cancelled = true;
    };
  }, [brandId]);

  // Enriquecer clientes con Plan VIP (fuente única de verdad)
  const enrichList = useMemo(() => {
    return (list) =>
      (list || []).map(c => {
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
        return { ...c, vipPlan };
      });
  }, [vipPlans]);

  const enrichedActive = useMemo(() => enrichList(customers), [enrichList, customers]);
  const enrichedArchived = useMemo(() => enrichList(archivedCustomers), [enrichList, archivedCustomers]);

  // Generador de guion exacto multi-tenant
  const buildScript = (customer, type = 'general') => {
    const firstName = customer.name?.split(' ')[0] || 'Hola';
    const baseUrl = `${window.location.origin}/${activeBrand?.slug || ''}`;
    const dish =
      customer.favoriteProduct && customer.favoriteProduct !== 'Sin preferencia'
        ? ` tu ${customer.favoriteProduct}`
        : ' tus platos favoritos';

    if (type === 'birthday') {
      return `¡Feliz cumpleaños ${firstName}! 🎂 Todo el equipo de ${brandName} te desea un día increíble. Queremos celebrarlo contigo con un detalle especial en tu próximo pedido: ${baseUrl}?src=cumpleanos`;
    }
    if (type === 'recovery') {
      const reason = customer.lastCancellationReason ? ` ("${customer.lastCancellationReason}")` : '';
      return `Hola ${firstName}, te saludamos de ${brandName}. Queremos pedirte disculpas por el inconveniente con tu pedido${reason}. Nos encantaría compensarte en tu próxima orden de${dish}: ${baseUrl}?src=recuperacion`;
    }
    if (type === 'reactivate') {
      return `Hola ${firstName}! Hace ${customer.daysSinceLastVisit || ''} días no te preparamos${dish} en ${brandName}. Hoy tenemos platos frescos listos para salir si te provoca pedir: ${baseUrl}?src=reactivacion`;
    }
    if (type === 'vip_invite') {
      return `Hola ${firstName}! Vemos que ya llevas ${customer.ordersCount} pedidos con nosotros y te encanta${dish}. Con nuestra Tiquetera Semanal te salen más económicos todos los días. ¿Te cuento cómo funciona?`;
    }
    if (type === 'second_order') {
      return `Hola ${firstName}! Gracias por probar${dish} hace ${customer.daysSinceLastVisit} días en ${brandName}. Hoy tenemos el menú del día recién salido por si quieres repetir: ${baseUrl}?src=segundacompra`;
    }
    if (type === 'fiado') {
      return `Hola ${firstName}! Te compartimos tu resumen de cuenta en ${brandName}: tienes un saldo pendiente de ${formatCurrency(customer.pendingDebt || 0)}. ¡Muchas gracias por tu apoyo!`;
    }
    return `Hola ${firstName}! Te saludamos de ${brandName}. Te compartimos nuestra carta de hoy por si te provoca pedir: ${baseUrl}?src=crm`;
  };

  // Oportunidades priorizadas para la Bandeja (Inbox)
  const opportunities = useMemo(() => {
    const list = [];
    enrichedActive.forEach(c => {
      if (!c.phone) return;
      const contactedToday = c.daysSinceLastContact === 0;
      const contactedRecently = c.daysSinceLastContact !== null && c.daysSinceLastContact < 7;

      if (c.daysUntilBirthday !== null && c.daysUntilBirthday <= 7) {
        list.push({
          id: `${c.key}__birthday`,
          customer: c,
          priority: 1,
          type: 'birthday',
          tag: c.daysUntilBirthday === 0 ? 'Cumple hoy' : `Cumple en ${c.daysUntilBirthday}d`,
          dot: 'bg-amber-400',
          summary: `Cumpleaños próximo · Favorito: ${c.favoriteProduct || '—'}`,
          contactedToday,
          contactedRecently,
        });
      } else if (c.hasCancelled || c.segment === 'friccion') {
        list.push({
          id: `${c.key}__recovery`,
          customer: c,
          priority: 2,
          type: 'recovery',
          tag: 'Cancelación',
          dot: 'bg-rose-500',
          summary: c.lastCancellationReason ? `Motivo: ${c.lastCancellationReason}` : 'Pedido cancelado sin seguimiento',
          contactedToday,
          contactedRecently,
        });
      } else if (c.isCoolingDown) {
        list.push({
          id: `${c.key}__reactivate`,
          customer: c,
          priority: 3,
          type: 'reactivate',
          tag: c.avgDaysBetweenOrders ? `Pide c/${c.avgDaysBetweenOrders}d` : `Hace ${c.daysSinceLastVisit}d`,
          dot: 'bg-amber-500',
          summary: `Lleva ${c.daysSinceLastVisit}d sin pedir (${c.ordersCount} pedidos)`,
          contactedToday,
          contactedRecently,
        });
      } else if (!c.vipPlan && c.ordersCount >= 3) {
        list.push({
          id: `${c.key}__vip_invite`,
          customer: c,
          priority: 4,
          type: 'vip_invite',
          tag: 'Candidato VIP',
          dot: 'bg-emerald-500',
          summary: `${c.ordersCount} pedidos (${formatCurrency(c.ltv)}) sin tiquetera`,
          contactedToday,
          contactedRecently,
        });
      } else if (c.ordersCount === 1 && c.daysSinceLastVisit >= 4 && c.daysSinceLastVisit <= 18) {
        list.push({
          id: `${c.key}__second_order`,
          customer: c,
          priority: 5,
          type: 'second_order',
          tag: '1ra compra',
          dot: 'bg-sky-500',
          summary: `Pidió hace ${c.daysSinceLastVisit}d · momento ideal para 2da compra`,
          contactedToday,
          contactedRecently,
        });
      } else if (c.pendingDebt > 0 && c.daysSinceLastVisit >= 7) {
        list.push({
          id: `${c.key}__fiado`,
          customer: c,
          priority: 6,
          type: 'fiado',
          tag: `Fiado ${formatCurrency(c.pendingDebt)}`,
          dot: 'bg-stone-700',
          summary: `Saldo pendiente hace ${c.daysSinceLastVisit} días`,
          contactedToday,
          contactedRecently,
        });
      }
    });

    return list.sort((a, b) => {
      if (a.contactedRecently !== b.contactedRecently) return a.contactedRecently ? 1 : -1;
      return a.priority - b.priority || (b.customer.ltv || 0) - (a.customer.ltv || 0);
    });
  }, [enrichedActive]);

  const pendingOppCount = useMemo(
    () => opportunities.filter(o => !o.contactedRecently).length,
    [opportunities]
  );

  const visibleOpportunities = useMemo(
    () => (inboxFilter === 'pending' ? opportunities.filter(o => !o.contactedRecently) : opportunities),
    [opportunities, inboxFilter]
  );

  const activeOpp = useMemo(() => {
    if (visibleOpportunities.length === 0) return null;
    return visibleOpportunities.find(o => o.id === selectedOppKey) || visibleOpportunities[0];
  }, [visibleOpportunities, selectedOppKey]);

  // Sincronizar el borrador editable cuando cambia la oportunidad seleccionada
  useEffect(() => {
    if (activeOpp) {
      setDraftMessage(buildScript(activeOpp.customer, activeOpp.type));
    } else {
      setDraftMessage('');
    }
  }, [activeOpp?.id, activeBrand?.slug, brandName]);

  // Conteos limpios para Panorama y Directorio
  const counts = useMemo(() => {
    const recurring = enrichedActive.filter(c => c.ordersCount >= 2 && !c.isCoolingDown).length;
    const firstTime = enrichedActive.filter(c => c.ordersCount === 1 && !c.isCoolingDown).length;
    const cooling = enrichedActive.filter(c => c.isCoolingDown).length;
    const other = Math.max(0, enrichedActive.length - recurring - firstTime - cooling);
    const fiado = enrichedActive.filter(c => c.pendingDebt > 0).length;
    const vipCandidates = enrichedActive.filter(c => !c.vipPlan && c.ordersCount >= 3).length;
    return {
      total: enrichedActive.length,
      recurring,
      firstTime,
      cooling,
      other,
      fiado,
      vipCandidates,
      archived: enrichedArchived.length,
    };
  }, [enrichedActive, enrichedArchived]);

  const top5Customers = useMemo(() => {
    return [...enrichedActive]
      .filter(c => c.ltv > 0)
      .sort((a, b) => b.ltv - a.ltv)
      .slice(0, 5);
  }, [enrichedActive]);

  const maxTopLtv = top5Customers[0]?.ltv || 1;

  // Filtrado del Directorio
  const directoryList = useMemo(() => {
    const base = dirTab === 'archived' ? enrichedArchived : enrichedActive;
    const q = searchTerm.trim().toLowerCase();
    return base
      .filter(c => {
        if (dirTab === 'recurring' && c.ordersCount < 2) return false;
        if (dirTab === 'first_time' && c.ordersCount !== 1) return false;
        if (dirTab === 'cooling' && !c.isCoolingDown) return false;
        if (dirTab === 'fiado' && !(c.pendingDebt > 0)) return false;
        if (dirTab === 'vip_candidates' && (Boolean(c.vipPlan) || c.ordersCount < 3)) return false;
        if (!q) return true;
        return `${c.name || ''} ${c.phone || ''} ${c.address || ''} ${c.favoriteProduct || ''} ${(c.tags || []).join(' ')}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (dirTab === 'fiado') return (b.pendingDebt || 0) - (a.pendingDebt || 0);
        return (b.ltv || 0) - (a.ltv || 0) || new Date(b.lastVisit) - new Date(a.lastVisit);
      });
  }, [enrichedActive, enrichedArchived, dirTab, searchTerm]);

  const openWhatsApp = (customer, text, contactType = 'general', e = null) => {
    if (e) e.stopPropagation();
    const digits = String(customer.phone || '').replace(/\D/g, '');
    if (digits.length < 7) {
      toast.error('Este cliente no tiene número de WhatsApp registrado.');
      return;
    }
    const finalMsg = text || buildScript(customer, contactType);
    if (logCustomerContact) logCustomerContact(customer.key, contactType);
    const full = digits.length === 10 ? `57${digits}` : digits;
    window.open(`https://wa.me/${full}?text=${encodeURIComponent(finalMsg)}`, '_blank');
  };

  const handleCopyDraft = (customer, text, contactType) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      toast.success('Mensaje copiado al portapapeles');
    }
    if (logCustomerContact) logCustomerContact(customer.key, contactType);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!newForm.name.trim()) {
      setNewError('Escribe el nombre del cliente.');
      return;
    }
    setSavingNew(true);
    setNewError('');
    const res = await createCustomer(newForm);
    setSavingNew(false);
    if (!res?.success) {
      setNewError(res?.error || 'No se pudo guardar.');
      return;
    }
    toast.success(`Cliente "${newForm.name.trim()}" creado`);
    setShowNewModal(false);
    setNewForm({ name: '', phone: '', address: '', preferences: '', birthday: '', notes: '' });
  };

  const navigateToPromotions = () => {
    window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { page: 'promotions' } }));
  };

  const goToDirectoryFilter = (tabId) => {
    setDirTab(tabId);
    setActiveView('directory');
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-stone-200/80 p-16 text-center space-y-3 animate-pulse">
        <Users className="w-8 h-8 text-stone-300 mx-auto" />
        <p className="text-xs font-semibold text-stone-400">Cargando clientes...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16">
      {/* ─── CABECERA MINIMALISTA (1 SOLA FILA LIMPIA) ─── */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-stone-900 tracking-tight">Clientes</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Retención, historial y mensajes listos para vender por WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented Control Editorial */}
          <div className="inline-flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200/70">
            {[
              { id: 'overview', label: 'Panorama' },
              { id: 'directory', label: 'Directorio', count: counts.total },
              { id: 'opportunities', label: 'Oportunidades', count: pendingOppCount, highlight: pendingOppCount > 0 },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeView === tab.id
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-500 hover:text-stone-900'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums ${
                      tab.highlight
                        ? 'bg-emerald-600 text-white'
                        : activeView === tab.id
                        ? 'bg-stone-100 text-stone-700'
                        : 'text-stone-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Nuevo cliente
          </button>
        </div>
      </header>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* VISTA 1: PANORAMA (JERARQUÍA LIMPIA, CERO SOPA DE CAJAS)                */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {activeView === 'overview' && (
        <div className="space-y-5">
          {/* Hero de Retención (1 sola tarjeta limpia con barra segmentada proporcional) */}
          <section className="bg-white rounded-3xl border border-stone-200/80 p-6 sm:p-8 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
                  Tasa de Recompra
                </span>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-4xl sm:text-5xl font-black text-stone-900 tracking-tight tabular-nums">
                    {stats.repeatRatePct || 0}%
                  </span>
                  <span className="text-xs font-medium text-stone-500">
                    {stats.repeatCustomersCount || 0} de {stats.buyersCount || 0} compradores volvieron a pedir
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-6 sm:divide-x sm:divide-stone-200/80">
                <div className="sm:pl-0">
                  <span className="text-[11px] font-medium text-stone-400 block">Clientes activos</span>
                  <span className="text-lg font-black text-stone-900 tabular-nums">{counts.total}</span>
                </div>
                <div className="sm:pl-6">
                  <span className="text-[11px] font-medium text-stone-400 block">Ventas acumuladas</span>
                  <span className="text-lg font-black text-stone-900 tabular-nums">
                    {formatCurrency(stats.totalLTV)}
                  </span>
                </div>
                <div className="sm:pl-6">
                  <span className="text-[11px] font-medium text-stone-400 block">Cartera fiada</span>
                  <span className={`text-lg font-black tabular-nums ${stats.totalFiadoDebt > 0 ? 'text-rose-600' : 'text-stone-900'}`}>
                    {formatCurrency(stats.totalFiadoDebt)}
                  </span>
                </div>
              </div>
            </div>

            {/* Barra Horizontal Segmentada Proporcional */}
            <div className="space-y-3">
              <div className="h-3 w-full rounded-full bg-stone-100 overflow-hidden flex gap-0.5">
                {[
                  { id: 'recurring', val: counts.recurring, cls: 'bg-emerald-500' },
                  { id: 'first_time', val: counts.firstTime, cls: 'bg-sky-500' },
                  { id: 'cooling', val: counts.cooling, cls: 'bg-amber-400' },
                  { id: 'other', val: counts.other, cls: 'bg-stone-300' },
                ].map(seg => {
                  const pct = counts.total > 0 ? (seg.val / counts.total) * 100 : 0;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={seg.id}
                      style={{ width: `${pct}%` }}
                      className={`h-full transition-all ${seg.cls}`}
                    />
                  );
                })}
              </div>

              {/* Leyenda limpia y clickeable */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {[
                    { id: 'recurring', label: 'Recurrentes', count: counts.recurring, dot: 'bg-emerald-500' },
                    { id: 'first_time', label: '1ra compra', count: counts.firstTime, dot: 'bg-sky-500' },
                    { id: 'cooling', label: 'Enfriándose', count: counts.cooling, dot: 'bg-amber-400' },
                    { id: 'fiado', label: 'Con fiado', count: counts.fiado, dot: 'bg-rose-500' },
                  ].map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => goToDirectoryFilter(item.id)}
                      className="inline-flex items-center gap-2 text-xs text-stone-600 hover:text-stone-900 transition-colors cursor-pointer group"
                    >
                      <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                      <span className="font-medium group-hover:underline">{item.label}</span>
                      <span className="font-black text-stone-900 tabular-nums">{item.count}</span>
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-stone-400">
                  Haz clic en cualquier grupo para filtrarlo en el directorio
                </span>
              </div>
            </div>
          </section>

          {/* 2 Columnas equilibradas (50/50): Top 5 Clientes | Plan de Acción de Hoy */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Izquierda: Top 5 Clientes */}
            <section className="bg-white rounded-3xl border border-stone-200/80 p-6 flex flex-col justify-between space-y-5">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-stone-900">Top 5 Clientes</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Representan el <strong className="text-stone-800">{stats.top5SharePct || 0}%</strong> de tus ventas acumuladas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => goToDirectoryFilter('all')}
                  className="text-xs font-bold text-stone-500 hover:text-stone-900 cursor-pointer"
                >
                  Ver todos →
                </button>
              </div>

              {top5Customers.length === 0 ? (
                <p className="text-xs text-stone-400 py-8 text-center">
                  Aún no hay suficientes pedidos entregados para calcular tu Top 5.
                </p>
              ) : (
                <div className="space-y-4">
                  {top5Customers.map((c, idx) => {
                    const barPct = Math.max(8, Math.round((c.ltv / maxTopLtv) * 100));
                    const vipLabel = getVipShortLabel(c.vipPlan);
                    return (
                      <div
                        key={c.key}
                        onClick={() => setSelectedCustomer(c)}
                        className="group cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[11px] text-stone-400 w-4">{idx + 1}.</span>
                            <span className="font-bold text-stone-900 group-hover:underline truncate">
                              {c.name}
                            </span>
                            {vipLabel ? (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded">
                                {vipLabel}
                              </span>
                            ) : c.ordersCount >= 3 ? (
                              <span className="text-[10px] font-medium text-stone-400">
                                Sin plan VIP
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-3 shrink-0 tabular-nums">
                            <span className="text-[11px] text-stone-400">{c.ordersCount} ped.</span>
                            <span className="font-black text-stone-900">{formatCurrency(c.ltv)}</span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-stone-800 group-hover:bg-emerald-600 transition-colors"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Derecha: Plan de Acción de Hoy */}
            <section className="bg-white rounded-3xl border border-stone-200/80 p-6 flex flex-col justify-between space-y-6">
              <div>
                <h2 className="text-sm font-black text-stone-900">Qué hacer hoy</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Resumen automático calculado con el comportamiento real de tus pedidos.
                </p>

                <div className="mt-5 divide-y divide-stone-100">
                  <div className="py-3.5 first:pt-0 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                        Mejor momento para escribir
                      </span>
                      <p className="text-sm font-bold text-stone-900">
                        {stats.peakPattern?.topDaysLabel} alrededor de las {stats.peakPattern?.writeBeforeLabel}
                      </p>
                      <p className="text-xs text-stone-500">
                        Tu pico de pedidos ocurre cerca de las {stats.peakPattern?.peakHourLabel}.
                      </p>
                    </div>
                    <Clock className="w-4 h-4 text-stone-400 shrink-0 mt-1" />
                  </div>

                  <div className="py-3.5 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                        Candidatos a Tiquetera / VIP
                      </span>
                      <p className="text-sm font-bold text-stone-900">
                        {counts.vipCandidates} cliente{counts.vipCandidates === 1 ? '' : 's'} frecuentes sin plan
                      </p>
                      <p className="text-xs text-stone-500">
                        Ya llevan 3 o más pedidos sueltos y son ideales para ofrecerles Plan Semanal.
                      </p>
                    </div>
                    {counts.vipCandidates > 0 && (
                      <button
                        type="button"
                        onClick={() => goToDirectoryFilter('vip_candidates')}
                        className="text-xs font-bold text-stone-700 hover:text-stone-900 shrink-0 mt-1 cursor-pointer"
                      >
                        Ver →
                      </button>
                    )}
                  </div>

                  <div className="py-3.5 last:pb-0 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                        Seguimiento por WhatsApp
                      </span>
                      <p className="text-sm font-bold text-stone-900">
                        {pendingOppCount} mensaje{pendingOppCount === 1 ? '' : 's'} listo{pendingOppCount === 1 ? '' : 's'} para enviar
                      </p>
                      <p className="text-xs text-stone-500">
                        Sin pedidos de prueba; priorizados por cumpleaños, enfriamiento y 1ra compra.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveView('opportunities')}
                className="w-full py-3 px-4 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Abrir bandeja de Oportunidades ({pendingOppCount})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </section>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* VISTA 2: DIRECTORIO EDITORIAL (ESTILO STRIPE CUSTOMERS — 5 COLUMNAS)    */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {activeView === 'directory' && (
        <section className="bg-white rounded-3xl border border-stone-200/80 overflow-hidden">
          {/* Barra superior sobria: pestañas subrayadas + buscador */}
          <div className="px-5 pt-3 border-b border-stone-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'Todos', count: counts.total },
                { id: 'recurring', label: 'Recurrentes', count: counts.recurring },
                { id: 'first_time', label: '1ra compra', count: counts.firstTime },
                { id: 'cooling', label: 'Enfriándose', count: counts.cooling },
                { id: 'fiado', label: 'Con fiado', count: counts.fiado },
                ...(counts.vipCandidates > 0 ? [{ id: 'vip_candidates', label: 'Candidatos VIP', count: counts.vipCandidates }] : []),
                ...(counts.archived > 0 ? [{ id: 'archived', label: 'Archivados', count: counts.archived }] : []),
              ].map(t => {
                const active = dirTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDirTab(t.id)}
                    className={`pb-3 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'border-stone-900 text-stone-900'
                        : 'border-transparent text-stone-400 hover:text-stone-700'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className={`text-[10px] tabular-nums ${active ? 'text-stone-700' : 'text-stone-400'}`}>
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64 pb-3 lg:pb-2">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar nombre, teléfono o plato..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-medium text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-stone-400"
              />
            </div>
          </div>

          {/* Tabla sobria de 5 columnas */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-100 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  <th className="px-6 py-3.5">Cliente</th>
                  <th className="px-4 py-3.5">Etapa</th>
                  <th className="px-4 py-3.5">Actividad & Favorito</th>
                  <th className="px-4 py-3.5 text-right">Facturación</th>
                  <th className="px-6 py-3.5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {directoryList.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-6 py-16 text-center text-stone-400 text-xs">
                      No hay clientes en esta vista.
                    </td>
                  </tr>
                ) : (
                  directoryList.map(c => {
                    const stage = getStageMeta(c);
                    const vipLabel = getVipShortLabel(c.vipPlan);
                    const initials = String(c.name || '?')
                      .split(/\s+/)
                      .slice(0, 2)
                      .map(w => w[0])
                      .join('')
                      .toUpperCase();

                    return (
                      <tr
                        key={c.key}
                        onClick={() => setSelectedCustomer(c)}
                        className="hover:bg-stone-50/70 transition-colors cursor-pointer group"
                      >
                        {/* Col 1: Cliente */}
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-stone-100 text-stone-700 font-bold text-xs flex items-center justify-center shrink-0">
                              {initials || 'CL'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-stone-900 truncate max-w-[200px]">
                                  {c.name}
                                </span>
                                {vipLabel && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 shrink-0">
                                    {vipLabel}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-stone-400 truncate max-w-[240px] mt-0.5">
                                {c.phone || 'Sin teléfono'}
                                {c.address ? ` · ${c.address}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Col 2: Etapa */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 font-semibold ${stage.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${stage.dot}`} />
                            {stage.label}
                          </span>
                          {c.daysSinceLastContact !== null && (
                            <span className="block text-[10px] text-stone-400 mt-0.5">
                              Contactado {c.daysSinceLastContact === 0 ? 'hoy' : `hace ${c.daysSinceLastContact}d`}
                            </span>
                          )}
                        </td>

                        {/* Col 3: Actividad & Favorito */}
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-stone-800 tabular-nums">
                            {c.ordersCount} {c.ordersCount === 1 ? 'pedido' : 'pedidos'}
                            {c.ordersCount > 0 ? ` · hace ${c.daysSinceLastVisit}d` : ''}
                            {c.avgDaysBetweenOrders ? (
                              <span className="text-stone-400 font-normal"> (c/{c.avgDaysBetweenOrders}d)</span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-stone-400 truncate max-w-[220px] mt-0.5">
                            {c.favoriteProduct && c.favoriteProduct !== 'Sin preferencia'
                              ? c.favoriteProduct
                              : c.preferences || 'Sin plato frecuente'}
                          </p>
                        </td>

                        {/* Col 4: Facturación / Fiado */}
                        <td className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                          <span className="font-black text-stone-900 block">
                            {formatCurrency(c.ltv)}
                          </span>
                          {c.pendingDebt > 0 && (
                            <span className="text-[11px] font-bold text-rose-600 block mt-0.5">
                              Debe {formatCurrency(c.pendingDebt)}
                            </span>
                          )}
                        </td>

                        {/* Col 5: Acción */}
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {dirTab === 'archived' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleArchiveCustomer(c.key);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 font-semibold text-xs cursor-pointer"
                              >
                                Restaurar
                              </button>
                            ) : (
                              <>
                                {c.phone && (
                                  <button
                                    type="button"
                                    onClick={(e) => openWhatsApp(c, null, c.isCoolingDown ? 'reactivate' : 'general', e)}
                                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:border-emerald-300 hover:text-emerald-700 text-stone-600 font-semibold text-xs transition-colors cursor-pointer"
                                  >
                                    WhatsApp
                                  </button>
                                )}
                                <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-600 transition-colors" />
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* VISTA 3: OPORTUNIDADES (BANDEJA MAESTRO-DETALLE ESTILO LINEAR INBOX)    */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {activeView === 'opportunities' && (
        <section className="bg-white rounded-3xl border border-stone-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
          {/* Panel Izquierdo: Lista compacta */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-stone-200/80 flex flex-col">
            <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
              <span className="text-xs font-black text-stone-900">
                Bandeja de hoy ({visibleOpportunities.length})
              </span>
              <div className="inline-flex bg-stone-100 p-0.5 rounded-lg text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setInboxFilter('pending')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    inboxFilter === 'pending' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Pendientes ({pendingOppCount})
                </button>
                <button
                  type="button"
                  onClick={() => setInboxFilter('all')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    inboxFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Todos ({opportunities.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[520px] divide-y divide-stone-100">
              {visibleOpportunities.length === 0 ? (
                <div className="p-10 text-center space-y-1">
                  <p className="text-sm font-bold text-stone-800">Bandeja al día</p>
                  <p className="text-xs text-stone-400">
                    No tienes clientes pendientes por contactar hoy.
                  </p>
                </div>
              ) : (
                visibleOpportunities.map(opp => {
                  const selected = activeOpp?.id === opp.id;
                  return (
                    <button
                      key={opp.id}
                      type="button"
                      onClick={() => setSelectedOppKey(opp.id)}
                      className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        selected
                          ? 'bg-stone-50 border-l-2 border-l-stone-900'
                          : 'hover:bg-stone-50/60 border-l-2 border-l-transparent'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${opp.dot}`} />
                          <span className="text-xs font-bold text-stone-900 truncate">
                            {opp.customer.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 truncate mt-0.5 pl-3.5">
                          {opp.summary}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="text-[10px] font-bold text-stone-500 block">{opp.tag}</span>
                        {opp.contactedToday && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 mt-0.5">
                            <Check className="w-3 h-3" /> Hoy
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Panel Derecho: Composer Editable Listo para Enviar */}
          <div className="lg:col-span-7 p-6 flex flex-col justify-between bg-stone-50/40">
            {!activeOpp ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2">
                <MessageSquare className="w-8 h-8 text-stone-300" />
                <p className="text-sm font-bold text-stone-700">Selecciona un cliente</p>
                <p className="text-xs text-stone-400 max-w-xs">
                  Aquí verás su contexto y el mensaje sugerido listo para ajustar y enviar por WhatsApp.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-5">
                  {/* Cabecera del cliente seleccionado */}
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-stone-200/80">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-stone-900">{activeOpp.customer.name}</h3>
                        <span className="text-[11px] font-bold text-stone-500 bg-white border border-stone-200 px-2 py-0.5 rounded-md">
                          {activeOpp.tag}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 mt-1">
                        {activeOpp.customer.phone} · {activeOpp.customer.ordersCount} pedidos · Total{' '}
                        <strong className="text-stone-800">{formatCurrency(activeOpp.customer.ltv)}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(activeOpp.customer)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer"
                      >
                        Ver ficha
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`¿Archivar a "${activeOpp.customer.name}" (prueba o caso cerrado)?`)) {
                            toggleArchiveCustomer(activeOpp.customer.key);
                          }
                        }}
                        title="Archivar (prueba o caso cerrado)"
                        className="p-2 rounded-xl bg-white border border-stone-200 text-stone-400 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Contexto rápido en 1 línea */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div className="bg-white rounded-2xl border border-stone-200/70 px-3.5 py-2.5">
                      <span className="text-[10px] font-bold uppercase text-stone-400 block">Plato favorito</span>
                      <span className="font-bold text-stone-800 truncate block mt-0.5">
                        {activeOpp.customer.favoriteProduct || 'Sin registro'}
                      </span>
                    </div>
                    <div className="bg-white rounded-2xl border border-stone-200/70 px-3.5 py-2.5">
                      <span className="text-[10px] font-bold uppercase text-stone-400 block">Ritmo</span>
                      <span className="font-bold text-stone-800 block mt-0.5">
                        {activeOpp.customer.avgDaysBetweenOrders
                          ? `Cada ~${activeOpp.customer.avgDaysBetweenOrders} días`
                          : `Último hace ${activeOpp.customer.daysSinceLastVisit}d`}
                      </span>
                    </div>
                    <div className="bg-white rounded-2xl border border-stone-200/70 px-3.5 py-2.5 col-span-2 sm:col-span-1">
                      <span className="text-[10px] font-bold uppercase text-stone-400 block">Preferencias</span>
                      <span className="font-bold text-stone-800 truncate block mt-0.5">
                        {activeOpp.customer.preferences || 'Sin notas'}
                      </span>
                    </div>
                  </div>

                  {/* Composer Editable */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                        Mensaje sugerido (editable antes de enviar)
                      </label>
                      {activeOpp.contactedToday && (
                        <span className="text-[11px] font-bold text-emerald-700">
                          ✓ Ya le escribiste hoy
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={5}
                      value={draftMessage}
                      onChange={e => setDraftMessage(e.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-stone-900/10 focus:border-stone-400 resize-none"
                    />
                  </div>
                </div>

                {/* Acciones al pie */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-5 mt-5 border-t border-stone-200/80">
                  <button
                    type="button"
                    onClick={() => handleCopyDraft(activeOpp.customer, draftMessage, activeOpp.type)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copiar texto
                  </button>

                  <button
                    type="button"
                    onClick={() => openWhatsApp(activeOpp.customer, draftMessage, activeOpp.type)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-2xs transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Enviar por WhatsApp
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* ─── MODAL: NUEVO CLIENTE ─── */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-stone-200">
            <div className="px-6 py-4 bg-stone-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-stone-400 block">
                  Clientes
                </span>
                <h3 className="text-base font-black">Nuevo cliente</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-6 space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={newForm.name}
                  onChange={e => setNewForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Ej: Laura Gómez"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">WhatsApp</label>
                  <input
                    type="tel"
                    value={newForm.phone}
                    onChange={e => setNewForm(f => ({ ...f, phone: e.target.value }))}
                    placeholder="312..."
                    className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Cumpleaños</label>
                  <input
                    type="date"
                    value={newForm.birthday}
                    onChange={e => setNewForm(f => ({ ...f, birthday: e.target.value }))}
                    className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Dirección habitual</label>
                <input
                  type="text"
                  value={newForm.address}
                  onChange={e => setNewForm(f => ({ ...f, address: e.target.value }))}
                  placeholder="Ej: Cra 7 #3-15 Oficina 201"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Preferencias / Alergias</label>
                <input
                  type="text"
                  value={newForm.preferences}
                  onChange={e => setNewForm(f => ({ ...f, preferences: e.target.value }))}
                  placeholder="Ej: Sin cebolla, salsa aparte"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Notas internas</label>
                <input
                  type="text"
                  value={newForm.notes}
                  onChange={e => setNewForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Ej: Preguntó por planes semanales"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-900 focus:outline-none"
                />
              </div>
              {newError && (
                <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                  {newError}
                </p>
              )}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="flex-1 px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingNew ? 'Guardando...' : 'Guardar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── FICHA COMPLETA DEL CLIENTE ─── */}
      <CustomerProfileModal
        isOpen={Boolean(selectedCustomer)}
        customer={selectedCustomer}
        onClose={() => setSelectedCustomer(null)}
        brandName={brandName}
        onNavigateToPromotions={navigateToPromotions}
        onUpdateProfile={async (custKey, patch, custId) => {
          await updateCustomerProfile(custKey, patch, custId);
          setSelectedCustomer(prev =>
            prev
              ? {
                  ...prev,
                  tags: patch.tags ?? prev.tags,
                  preferences: patch.preferences ?? prev.preferences,
                  birthday: patch.birthday ?? prev.birthday,
                  crmNotes: patch.notes ?? prev.crmNotes,
                }
              : null
          );
        }}
        onLogContact={(custKey, cType) => {
          logCustomerContact(custKey, cType);
          setSelectedCustomer(prev =>
            prev
              ? {
                  ...prev,
                  lastContactedAt: new Date().toISOString(),
                  lastContactType: cType,
                  daysSinceLastContact: 0,
                }
              : null
          );
        }}
        onSettleOrder={async (orderId, method, options = {}) => {
          await settleCustomerOrder(orderId, method, options);
          await refresh();
          setSelectedCustomer(prev => {
            if (!prev) return null;
            const updatedPending = (prev.pendingOrders || []).filter(o => o.id !== orderId);
            const settledAmt = prev.pendingOrders?.find(o => o.id === orderId)?.total_amount || 0;
            return {
              ...prev,
              pendingOrders: updatedPending,
              totalOwed: Math.max(0, (prev.totalOwed || 0) - Number(settledAmt)),
              orderHistory: (prev.orderHistory || []).map(o =>
                o.id === orderId
                  ? {
                      ...o,
                      payment_status: 'paid',
                      payment_method: options.isHistorical ? `${method} (Ajuste Histórico)` : method,
                    }
                  : o
              ),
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
                delivery_fee: res.finalDeliveryFee,
              };
            };
            const updatedHistory = (prev.orderHistory || []).map(updateOrder);
            const updatedPending = (prev.pendingOrders || []).map(updateOrder);
            const newTotalOwed = updatedPending.reduce(
              (sum, o) => sum + Math.max(0, Number(o.total_amount || 0) - Number(o.paid_amount || 0)),
              0
            );
            return {
              ...prev,
              orderHistory: updatedHistory,
              pendingOrders: updatedPending,
              totalOwed: newTotalOwed,
            };
          });
          return res;
        }}
        onUpdateStage={(custKey, newStg) => {
          updateCustomerStage(custKey, newStg);
          setSelectedCustomer(prev => (prev ? { ...prev, segment: newStg } : null));
        }}
        onArchiveCustomer={(custKey) => {
          toggleArchiveCustomer(custKey);
          setSelectedCustomer(null);
        }}
      />
    </div>
  );
}
