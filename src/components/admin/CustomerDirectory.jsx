import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ChevronRight,
  ChevronDown,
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
  Sparkles,
  Flame,
  TrendingUp,
  AlertTriangle,
  ArrowUpDown,
  Loader2,
} from 'lucide-react';
import { useCRM } from '../../hooks/useCRM';
import { useAuth } from '../../context/AuthContext';
import { useGemini } from '../../hooks/useGemini';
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

function getPublicMenuUrl(activeBrand) {
  if (activeBrand?.custom_domain) {
    const clean = String(activeBrand.custom_domain).replace(/^https?:\/\//i, '').replace(/\/$/, '');
    return `https://${clean}`;
  }
  const slug = activeBrand?.slug || '';
  const origin =
    typeof window !== 'undefined' && !/localhost|127\.0\.0\.1/i.test(window.location.hostname)
      ? window.location.origin
      : 'https://aluna-qrmenu.vercel.app';
  return slug ? `${origin}/${slug}` : origin;
}

function getBucketMeta(customer) {
  const b = customer.healthBucket;
  if (b === 'friction') {
    return {
      label: 'Cancelado',
      dot: 'bg-rose-500',
      pill: 'bg-rose-50 text-rose-800 border-rose-200',
      avatar: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (b === 'active') {
    return {
      label: customer.ordersCount >= 2 ? 'Activo al día' : 'Reciente',
      dot: 'bg-emerald-500',
      pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      avatar: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (b === 'second_order') {
    return {
      label: 'Ventana 2da compra',
      dot: 'bg-sky-500',
      pill: 'bg-sky-50 text-sky-800 border-sky-200',
      avatar: 'bg-sky-50 text-sky-800 border-sky-200',
    };
  }
  if (b === 'cooling') {
    return {
      label: 'Enfriándose',
      dot: 'bg-amber-500',
      pill: 'bg-amber-50 text-amber-900 border-amber-200',
      avatar: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (b === 'at_risk') {
    return {
      label: 'En riesgo',
      dot: 'bg-orange-500',
      pill: 'bg-orange-50 text-orange-800 border-orange-200',
      avatar: 'bg-orange-50 text-orange-800 border-orange-200',
    };
  }
  return {
    label: 'Contacto',
    dot: 'bg-stone-400',
    pill: 'bg-stone-100 text-stone-600 border-stone-200',
    avatar: 'bg-stone-100 text-stone-700 border-stone-200',
  };
}

function getVipShortLabel(plan) {
  if (!plan) return null;
  const mode = getPlanMode(plan);
  if (mode === PLAN_MODES.FIADO_MARGIN_FLOOR) return '💚 Fiado VIP';
  if (mode === PLAN_MODES.FIADO_TOPE) return '🤝 Fiado Tope';
  if (mode === PLAN_MODES.PREPAID_WALLET) return '💳 Prepago';
  return '🎟️ Tiquetera';
}

const INLINE_STAGES = [
  { id: 'vip', label: '⭐ VIP' },
  { id: 'frecuente', label: '🟢 Frecuente' },
  { id: 'nuevo', label: '🌱 Nuevo' },
  { id: 'dormido', label: '🟡 Enfriándose' },
  { id: 'perdido', label: '🔴 En riesgo' },
];

const AI_TONES = [
  { id: 'friendly', label: 'Cercano' },
  { id: 'reactivate', label: 'Invitar a volver' },
  { id: 'vip_offer', label: 'Ofrecer Plan VIP' },
  { id: 'fiado_soft', label: 'Cobro amable' },
];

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
  const { generateText, loading: aiLoading } = useGemini();
  const brandId = activeBrand?.id;
  const brandName = activeBrand?.name || 'Nuestro Restaurante';

  // 3 vistas principales: Panorama | Directorio | Oportunidades
  const [activeView, setActiveView] = useState(isStandalonePage ? 'overview' : 'directory');
  const [dirTab, setDirTab] = useState('all'); // 'all' | 'active' | 'second_order' | 'cooling' | 'at_risk' | 'fiado' | 'vip_candidates' | 'archived'
  const [sortBy, setSortBy] = useState('ltv_desc'); // 'ltv_desc' | 'orders_desc' | 'recent' | 'oldest' | 'debt_desc' | 'name_asc'
  const [searchTerm, setSearchTerm] = useState('');
  const [openStageKey, setOpenStageKey] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [vipPlans, setVipPlans] = useState([]);

  // Inbox de Oportunidades (Sin scroll encerrado + IA)
  const [inboxFilter, setInboxFilter] = useState('pending'); // 'pending' | 'all'
  const [selectedOppKey, setSelectedOppKey] = useState(null);
  const [draftMessage, setDraftMessage] = useState('');
  const [aiTone, setAiTone] = useState('friendly');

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

  const publicMenuUrl = useMemo(() => getPublicMenuUrl(activeBrand), [activeBrand]);

  // Guion base limpio con URL pública real (siempre editable y mejorable con IA)
  const buildScript = (customer, type = 'general') => {
    const firstName = customer.name?.split(' ')[0] || 'Hola';
    const dish =
      customer.favoriteProduct && customer.favoriteProduct !== 'Sin preferencia'
        ? ` tu ${customer.favoriteProduct}`
        : ' tus platos favoritos';

    if (type === 'birthday') {
      return `¡Feliz cumpleaños ${firstName}! 🎂 Todo el equipo de ${brandName} te desea un día increíble. Queremos celebrarlo contigo con un detalle especial en tu próximo pedido: ${publicMenuUrl}?src=cumpleanos`;
    }
    if (type === 'recovery') {
      return `Hola ${firstName}, te saludamos de ${brandName}. Queremos pedirte disculpas por el inconveniente con tu pedido anterior. Nos encantaría compensarte en tu próxima orden de${dish}: ${publicMenuUrl}?src=recuperacion`;
    }
    if (type === 'reactivate') {
      return `Hola ${firstName}! Hace ${customer.daysSinceLastVisit || ''} días no te preparamos${dish} en ${brandName} 😋. Hoy tenemos platos frescos listos para salir si te provoca pedir: ${publicMenuUrl}?src=reactivacion`;
    }
    if (type === 'vip_invite') {
      return `Hola ${firstName}! ⭐ Vemos que ya llevas ${customer.ordersCount} pedidos con nosotros y te encanta${dish}. Con nuestra Tiquetera Semanal te salen más económicos todos los días. Mira las opciones y únete directo aquí: ${publicMenuUrl}?open=planes&src=crm_vip`;
    }
    if (type === 'second_order') {
      return `Hola ${firstName}! Gracias por probar${dish} hace ${customer.daysSinceLastVisit} días en ${brandName}. Hoy tenemos el menú del día recién salido por si te provoca repetir: ${publicMenuUrl}?src=segundacompra`;
    }
    if (type === 'fiado') {
      return `Hola ${firstName}! Te compartimos tu resumen de cuenta en ${brandName}: tienes un saldo pendiente de ${formatCurrency(customer.pendingDebt || 0)}. ¡Muchas gracias por tu apoyo! 🤝`;
    }
    return `Hola ${firstName}! Te saludamos de ${brandName}. Te compartimos nuestra carta de hoy por si te provoca pedir: ${publicMenuUrl}?src=crm`;
  };

  // Oportunidades priorizadas según el semáforo de ritmo real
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
          tag: c.daysUntilBirthday === 0 ? '🎂 Cumple hoy' : `🎂 En ${c.daysUntilBirthday}d`,
          pill: 'bg-amber-50 text-amber-900 border-amber-200',
          summary: `Cumpleaños próximo · Favorito: ${c.favoriteProduct || '—'}`,
          contactedToday,
          contactedRecently,
        });
      } else if (c.healthBucket === 'friction') {
        list.push({
          id: `${c.key}__recovery`,
          customer: c,
          priority: 2,
          type: 'recovery',
          tag: '🚨 Cancelado',
          pill: 'bg-rose-50 text-rose-800 border-rose-200',
          summary: c.lastCancellationReason ? `Motivo: ${c.lastCancellationReason}` : 'Pedido cancelado sin seguimiento',
          contactedToday,
          contactedRecently,
        });
      } else if (c.healthBucket === 'cooling') {
        list.push({
          id: `${c.key}__reactivate`,
          customer: c,
          priority: 3,
          type: 'reactivate',
          tag: c.avgDaysBetweenOrders ? `🟡 Pide c/${c.avgDaysBetweenOrders}d` : `🟡 Hace ${c.daysSinceLastVisit}d`,
          pill: 'bg-amber-50 text-amber-900 border-amber-200',
          summary: `Enfriándose · lleva ${c.daysSinceLastVisit}d sin pedir (${c.ordersCount} pedidos)`,
          contactedToday,
          contactedRecently,
        });
      } else if (c.healthBucket === 'second_order') {
        list.push({
          id: `${c.key}__second_order`,
          customer: c,
          priority: 4,
          type: 'second_order',
          tag: `🔵 2da compra (${c.daysSinceLastVisit}d)`,
          pill: 'bg-sky-50 text-sky-800 border-sky-200',
          summary: `Ventana ideal para repetir · probó ${c.favoriteProduct || 'tu carta'}`,
          contactedToday,
          contactedRecently,
        });
      } else if (!c.vipPlan && c.ordersCount >= 3) {
        list.push({
          id: `${c.key}__vip_invite`,
          customer: c,
          priority: 5,
          type: 'vip_invite',
          tag: `⭐ Candidato VIP`,
          pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          summary: `${c.ordersCount} pedidos (${formatCurrency(c.ltv)}) sin tiquetera`,
          contactedToday,
          contactedRecently,
        });
      } else if (c.healthBucket === 'at_risk') {
        list.push({
          id: `${c.key}__at_risk`,
          customer: c,
          priority: 6,
          type: 'reactivate',
          tag: `🔴 Hace ${c.daysSinceLastVisit}d`,
          pill: 'bg-orange-50 text-orange-800 border-orange-200',
          summary: `En riesgo · ${c.ordersCount} pedidos · favorito: ${c.favoriteProduct || '—'}`,
          contactedToday,
          contactedRecently,
        });
      } else if (c.pendingDebt > 0 && c.daysSinceLastVisit >= 7) {
        list.push({
          id: `${c.key}__fiado`,
          customer: c,
          priority: 7,
          type: 'fiado',
          tag: `🤝 Fiado ${formatCurrency(c.pendingDebt)}`,
          pill: 'bg-amber-50 text-amber-900 border-amber-200',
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

  useEffect(() => {
    if (activeOpp) {
      setDraftMessage(buildScript(activeOpp.customer, activeOpp.type));
    } else {
      setDraftMessage('');
    }
  }, [activeOpp?.id, publicMenuUrl, brandName]);

  // Redacción inteligente con IA (Aluna / Gemini)
  const handleGenerateAiMessage = async () => {
    if (!activeOpp || !brandId) return;
    const c = activeOpp.customer;
    const vipJoinUrl = `${publicMenuUrl}?open=planes&src=crm_vip`;
    const toneInstruction =
      aiTone === 'vip_offer'
        ? `Invítalo a unirse a nuestra Tiquetera / Planes VIP para ahorrar en sus almuerzos. NO lo invites a "ver el menú" (él ya conoce nuestra carta); dale el link DIRECTO para ver los planes y unirse: ${vipJoinUrl}`
        : aiTone === 'fiado_soft'
        ? `Recuérdale muy amablemente su saldo fiado de ${formatCurrency(c.pendingDebt || 0)} sin sonar cobrador. No incluyas link del menú.`
        : aiTone === 'reactivate'
        ? `Motívalo a volver a pedir hoy mencionando su plato favorito con antojo genuino e incluye el link directo de la carta: ${publicMenuUrl}?src=crm_ai`
        : `Tono cálido, cercano y humano de restaurante artesanal en Colombia. Incluye el link si aporta valor: ${publicMenuUrl}?src=crm_ai`;

    const prompt = `Redacta UN solo mensaje corto de WhatsApp (máximo 3-4 líneas, sin asunto ni comillas, listo para copiar y pegar) de parte del restaurante "${brandName}" para el cliente "${c.name}".
Contexto real del cliente:
- Pedidos completados: ${c.ordersCount} (total gastado: ${formatCurrency(c.ltv)})
- Plato favorito: ${c.favoriteProduct || 'No registrado'}
- Último pedido hace: ${c.daysSinceLastVisit ?? 0} días
- Ritmo habitual: ${c.avgDaysBetweenOrders ? `pide cada ${c.avgDaysBetweenOrders} días` : 'aún sin ritmo definido'}
- Situación actual: ${activeOpp.summary}
- Preferencias / alergias: ${c.preferences || 'Ninguna registrada'}
- Notas internas: ${c.crmNotes || 'Ninguna'}
- Deuda fiada pendiente: ${c.pendingDebt > 0 ? formatCurrency(c.pendingDebt) : 'Ninguna'}
- Link directo para unirse a Tiquetera / Planes VIP: ${vipJoinUrl}
- Link del menú general: ${publicMenuUrl}?src=crm_ai

Objetivo y tono: ${toneInstruction}
Reglas:
- Español natural colombiano, cercano, breve y profesional (máximo 2 emojis).
- Si el motivo de cancelación parece texto basura o sin sentido (ej. "Oooo"), ignóralo y habla en general del pedido anterior.
- Si es invitación a Plan VIP / Tiquetera, usa SIEMPRE el link directo de planes (${vipJoinUrl}) y NO lo mandes a "ver el menú".
- Devuelve ÚNICAMENTE el texto del mensaje final.`;

    const aiText = await generateText({
      brandId,
      prompt,
      actionType: 'crm_whatsapp_message',
    });

    if (aiText && aiText.trim()) {
      setDraftMessage(aiText.trim().replace(/^["«]|["»]$/g, ''));
      toast.success('✨ Mensaje redactado con IA');
    } else {
      toast.error('No se pudo conectar con la IA en este momento. Puedes editar el mensaje manualmente.');
    }
  };

  // Conteos reales por semáforo de ritmo
  const counts = useMemo(() => {
    const active = enrichedActive.filter(c => c.healthBucket === 'active').length;
    const secondOrder = enrichedActive.filter(c => c.healthBucket === 'second_order').length;
    const cooling = enrichedActive.filter(c => c.healthBucket === 'cooling').length;
    const atRisk = enrichedActive.filter(c => c.healthBucket === 'at_risk' || c.healthBucket === 'friction').length;
    const fiado = enrichedActive.filter(c => c.pendingDebt > 0).length;
    const vipCandidates = enrichedActive.filter(c => !c.vipPlan && c.ordersCount >= 3).length;
    return {
      total: enrichedActive.length,
      active,
      secondOrder,
      cooling,
      atRisk,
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

  // Filtrado + Ordenamiento real del Directorio
  const directoryList = useMemo(() => {
    const base = dirTab === 'archived' ? enrichedArchived : enrichedActive;
    const q = searchTerm.trim().toLowerCase();
    const filtered = base.filter(c => {
      if (dirTab === 'active' && c.healthBucket !== 'active') return false;
      if (dirTab === 'second_order' && c.healthBucket !== 'second_order') return false;
      if (dirTab === 'cooling' && c.healthBucket !== 'cooling') return false;
      if (dirTab === 'at_risk' && c.healthBucket !== 'at_risk' && c.healthBucket !== 'friction') return false;
      if (dirTab === 'fiado' && !(c.pendingDebt > 0)) return false;
      if (dirTab === 'vip_candidates' && (Boolean(c.vipPlan) || c.ordersCount < 3)) return false;
      if (!q) return true;
      return `${c.name || ''} ${c.phone || ''} ${c.address || ''} ${c.favoriteProduct || ''} ${(c.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'orders_desc') return (b.ordersCount || 0) - (a.ordersCount || 0);
      if (sortBy === 'recent') return new Date(b.lastVisit || 0) - new Date(a.lastVisit || 0);
      if (sortBy === 'oldest') return (b.daysSinceLastVisit || 0) - (a.daysSinceLastVisit || 0);
      if (sortBy === 'debt_desc') return (b.pendingDebt || 0) - (a.pendingDebt || 0);
      if (sortBy === 'name_asc') return String(a.name || '').localeCompare(String(b.name || ''), 'es');
      return (b.ltv || 0) - (a.ltv || 0);
    });
  }, [enrichedActive, enrichedArchived, dirTab, searchTerm, sortBy]);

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
        <Users className="w-8 h-8 text-emerald-600/40 mx-auto" />
        <p className="text-xs font-bold text-stone-400">Cargando clientes de {brandName}...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-16">
      {/* ─── CABECERA ALUNA ─── */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-[#1C2B1E] tracking-tight">
              Clientes (CRM)
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
              Ritmo negocio: c/{stats.businessMedianCadence || 7}d
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Retención real de {brandName}, clasificación directa y mensajes asistidos con IA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200/80">
            {[
              { id: 'overview', label: 'Panorama' },
              { id: 'directory', label: 'Directorio', count: counts.total },
              { id: 'opportunities', label: 'Oportunidades', count: pendingOppCount, highlight: pendingOppCount > 0 },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  activeView === tab.id
                    ? 'bg-[#1C2B1E] text-white shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.2 rounded-full tabular-nums ${
                      tab.highlight && activeView !== tab.id
                        ? 'bg-emerald-600 text-white'
                        : activeView === tab.id
                        ? 'bg-white/20 text-white'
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
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-2xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Nuevo cliente
          </button>
        </div>
      </header>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* VISTA 1: PANORAMA ALUNA (JERARQUÍA + AYUDAS VISUALES EQUILIBRADAS)      */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {activeView === 'overview' && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 px-4 py-2.5 text-xs text-[#1C2B1E]">
            💡 <strong>Cómo lee Aluna tus clientes:</strong> No usamos una regla genérica de 21 días. Medimos el ritmo real de tu restaurante (hoy cada <strong>~{stats.businessMedianCadence || 7} días</strong>) y el ritmo propio de cada cliente para avisarte justo cuando se empieza a enfriar o cuando está en su ventana de 2da compra.
          </div>

          {/* Hero de Retención + 4 Tarjetas de Semáforo con Color Semántico */}
          <section className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 block">
                  Salud de Retención
                </span>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-4xl sm:text-5xl font-black text-[#1C2B1E] tracking-tight tabular-nums">
                    {stats.repeatRatePct || 0}%
                  </span>
                  <span className="text-xs font-semibold text-stone-500">
                    de recompra ({stats.repeatCustomersCount || 0} de {stats.buyersCount || 0} clientes volvieron a pedir)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-5 sm:divide-x sm:divide-stone-200/80">
                <div>
                  <span className="text-[11px] font-bold text-stone-400 block">Clientes humanos</span>
                  <span className="text-lg font-black text-stone-900 tabular-nums">{counts.total}</span>
                </div>
                <div className="sm:pl-5">
                  <span className="text-[11px] font-bold text-stone-400 block">Ventas directas</span>
                  <span className="text-lg font-black text-emerald-700 tabular-nums">
                    {formatCurrency(stats.totalLTV)}
                  </span>
                </div>
                <div className="sm:pl-5">
                  <span className="text-[11px] font-bold text-stone-400 block">Cartera fiada</span>
                  <span className={`text-lg font-black tabular-nums ${stats.totalFiadoDebt > 0 ? 'text-rose-600' : 'text-stone-900'}`}>
                    {formatCurrency(stats.totalFiadoDebt)}
                  </span>
                </div>
              </div>
            </div>

            {/* Barra proporcional */}
            <div className="h-3 w-full rounded-full bg-stone-100 overflow-hidden flex gap-0.5">
              {[
                { id: 'active', val: counts.active, cls: 'bg-emerald-500' },
                { id: 'second_order', val: counts.secondOrder, cls: 'bg-sky-500' },
                { id: 'cooling', val: counts.cooling, cls: 'bg-amber-400' },
                { id: 'at_risk', val: counts.atRisk, cls: 'bg-rose-500' },
              ].map(seg => {
                const pct = counts.total > 0 ? (seg.val / counts.total) * 100 : 0;
                if (pct <= 0) return null;
                return <div key={seg.id} style={{ width: `${pct}%` }} className={`h-full ${seg.cls}`} />;
              })}
            </div>

            {/* 4 Mini-tarjetas visuales clickeables con ícono y apoyo visual */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  id: 'active',
                  icon: Flame,
                  label: 'Activos al día',
                  count: counts.active,
                  hint: 'Dentro de su ritmo normal',
                  cardCls: 'bg-emerald-50/50 border-emerald-200/80 hover:border-emerald-400',
                  iconCls: 'bg-emerald-100 text-emerald-700',
                  valCls: 'text-emerald-900',
                },
                {
                  id: 'second_order',
                  icon: TrendingUp,
                  label: 'Ventana 2da compra',
                  count: counts.secondOrder,
                  hint: '4–12d tras 1er pedido',
                  cardCls: 'bg-sky-50/50 border-sky-200/80 hover:border-sky-400',
                  iconCls: 'bg-sky-100 text-sky-700',
                  valCls: 'text-sky-900',
                },
                {
                  id: 'cooling',
                  icon: Clock,
                  label: 'Enfriándose',
                  count: counts.cooling,
                  hint: 'Superaron 1.5× su ritmo',
                  cardCls: 'bg-amber-50/60 border-amber-200/80 hover:border-amber-400',
                  iconCls: 'bg-amber-100 text-amber-800',
                  valCls: 'text-amber-950',
                },
                {
                  id: 'at_risk',
                  icon: AlertTriangle,
                  label: 'En riesgo / Dormidos',
                  count: counts.atRisk,
                  hint: 'Superaron 2.5× su ritmo',
                  cardCls: 'bg-rose-50/50 border-rose-200/80 hover:border-rose-400',
                  iconCls: 'bg-rose-100 text-rose-700',
                  valCls: 'text-rose-900',
                },
              ].map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goToDirectoryFilter(item.id)}
                  className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${item.cardCls}`}
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.iconCls}`}>
                    <item.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-wider text-stone-500 block truncate">
                      {item.label}
                    </span>
                    <span className={`text-xl font-black tabular-nums block leading-tight mt-0.5 ${item.valCls}`}>
                      {item.count}
                    </span>
                    <span className="text-[10px] text-stone-500 block truncate mt-0.5">{item.hint}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 2 Columnas: Top 5 Clientes Humanos | Qué hacer hoy */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white rounded-3xl border border-stone-200/90 p-6 flex flex-col justify-between space-y-5">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-[#1C2B1E]">Top 5 Clientes</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Tus 5 mejores personas representan el <strong className="text-stone-900">{stats.top5SharePct || 0}%</strong> de tus ventas directas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => goToDirectoryFilter('all')}
                  className="text-xs font-black text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  Ver todos →
                </button>
              </div>

              {top5Customers.length === 0 ? (
                <p className="text-xs text-stone-400 py-8 text-center">
                  Aún no hay suficientes pedidos directos para calcular tu Top 5.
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
                            <span className="font-mono text-[11px] font-bold text-stone-400 w-4">{idx + 1}.</span>
                            <span className="font-bold text-stone-900 group-hover:text-emerald-800 truncate">
                              {c.name}
                            </span>
                            {vipLabel ? (
                              <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded-md">
                                {vipLabel}
                              </span>
                            ) : c.ordersCount >= 3 ? (
                              <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded-md">
                                Candidato VIP
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-3 shrink-0 tabular-nums">
                            <span className="text-[11px] text-stone-400">{c.ordersCount} ped.</span>
                            <span className="font-black text-[#1C2B1E]">{formatCurrency(c.ltv)}</span>
                          </div>
                        </div>
                        <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#2f4131] group-hover:bg-emerald-600 transition-colors"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-white rounded-3xl border border-stone-200/90 p-6 flex flex-col justify-between space-y-6">
              <div>
                <h2 className="text-sm font-black text-[#1C2B1E]">Plan de Acción de Hoy</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Decisiones concretas basadas en tus horarios pico y comportamiento real.
                </p>

                <div className="mt-4 divide-y divide-stone-100">
                  <div className="py-3.5 first:pt-0 flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-black text-emerald-700 uppercase tracking-wider block">
                        ⏰ Mejor momento para escribir
                      </span>
                      <p className="text-sm font-black text-stone-900 mt-0.5">
                        {stats.peakPattern?.topDaysLabel} alrededor de las {stats.peakPattern?.writeBeforeLabel}
                      </p>
                      <p className="text-xs text-stone-500">
                        Tus pedidos se concentran cerca de las {stats.peakPattern?.peakHourLabel}.
                      </p>
                    </div>
                  </div>

                  <div className="py-3.5 flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-black text-amber-700 uppercase tracking-wider block">
                        ⭐ Candidatos a Plan VIP / Tiquetera
                      </span>
                      <p className="text-sm font-black text-stone-900 mt-0.5">
                        {counts.vipCandidates} cliente{counts.vipCandidates === 1 ? '' : 's'} frecuentes sin plan
                      </p>
                      <p className="text-xs text-stone-500">
                        Llevan 3+ pedidos sueltos y puedes fidelizarlos con Plan Semanal.
                      </p>
                    </div>
                    {counts.vipCandidates > 0 && (
                      <button
                        type="button"
                        onClick={() => goToDirectoryFilter('vip_candidates')}
                        className="text-xs font-black text-emerald-700 hover:underline shrink-0 mt-1 cursor-pointer"
                      >
                        Ver →
                      </button>
                    )}
                  </div>

                  <div className="py-3.5 last:pb-0 flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-black text-stone-500 uppercase tracking-wider block">
                        ✨ Mensajes asistidos con IA
                      </span>
                      <p className="text-sm font-black text-stone-900 mt-0.5">
                        {pendingOppCount} oportunidad{pendingOppCount === 1 ? '' : 'es'} lista{pendingOppCount === 1 ? '' : 's'} en bandeja
                      </p>
                      <p className="text-xs text-stone-500">
                        Sin pruebas ni plataformas; puedes ajustar o regenerar cada texto con IA en 1 clic.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveView('opportunities')}
                className="w-full py-3 px-4 rounded-2xl bg-[#1C2B1E] hover:bg-[#2f4131] text-white text-xs font-black flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-2xs"
              >
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>Abrir Bandeja de Oportunidades ({pendingOppCount})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </section>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* VISTA 2: DIRECTORIO CON ORDENAMIENTO Y CLASIFICACIÓN INLINE             */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {activeView === 'directory' && (
        <section className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden">
          {/* Pestañas de filtro + Buscador + Ordenar por */}
          <div className="px-5 pt-3.5 pb-3 border-b border-stone-200/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all', label: 'Todos', count: counts.total },
                  { id: 'active', label: 'Activos', count: counts.active },
                  { id: 'second_order', label: '2da compra', count: counts.secondOrder },
                  { id: 'cooling', label: 'Enfriándose', count: counts.cooling },
                  { id: 'at_risk', label: 'En riesgo', count: counts.atRisk },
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
                      className={`pb-2 text-xs font-black border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                        active
                          ? 'border-[#1C2B1E] text-[#1C2B1E]'
                          : 'border-transparent text-stone-400 hover:text-stone-700'
                      }`}
                    >
                      <span>{t.label}</span>
                      <span className={`text-[10px] tabular-nums ${active ? 'text-emerald-700' : 'text-stone-400'}`}>
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Buscar por nombre, teléfono, plato o etiqueta..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700 focus:outline-none cursor-pointer"
                >
                  <option value="ltv_desc">Orden: Mayor facturación</option>
                  <option value="orders_desc">Orden: Más pedidos</option>
                  <option value="recent">Orden: Última visita (reciente)</option>
                  <option value="oldest">Orden: Más días sin pedir</option>
                  <option value="debt_desc">Orden: Mayor deuda fiada</option>
                  <option value="name_asc">Orden: Nombre (A–Z)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Tabla limpia Aluna con clasificación directa en columna Etapa */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-stone-50/80 border-b border-stone-200/80 text-[10px] font-black uppercase tracking-wider text-stone-500">
                  <th className="px-5 py-3">Cliente</th>
                  <th className="px-4 py-3">Etapa (clic para catalogar)</th>
                  <th className="px-4 py-3">Actividad & Favorito</th>
                  <th className="px-4 py-3 text-right">Facturación</th>
                  <th className="px-5 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {directoryList.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-6 py-14 text-center text-stone-400 text-xs">
                      No hay clientes en esta vista.
                    </td>
                  </tr>
                ) : (
                  directoryList.map((c, rowIdx) => {
                    const meta = getBucketMeta(c);
                    const vipLabel = getVipShortLabel(c.vipPlan);
                    const initials = String(c.name || '?')
                      .split(/\s+/)
                      .slice(0, 2)
                      .map(w => w[0])
                      .join('')
                      .toUpperCase();
                    const isStageOpen = openStageKey === c.key;
                    const openUpwards = directoryList.length > 3 && rowIdx >= directoryList.length - 2;

                    return (
                      <tr
                        key={c.key}
                        onClick={() => setSelectedCustomer(c)}
                        className="hover:bg-emerald-50/25 transition-colors cursor-pointer group"
                      >
                        {/* Col 1: Cliente */}
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-9 h-9 rounded-xl border font-black text-xs flex items-center justify-center shrink-0 ${meta.avatar}`}>
                              {initials || 'CL'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-stone-900 truncate max-w-[200px]">
                                  {c.name}
                                </span>
                                {vipLabel && (
                                  <span className="text-[10px] font-black px-1.5 py-0.2 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                                    {vipLabel}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-stone-400 truncate max-w-[240px]">
                                {c.phone || 'Sin teléfono'}
                                {c.address ? ` · ${c.address}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Col 2: Etapa catalogable directo desde la tabla */}
                        <td
                          className="px-4 py-3 whitespace-nowrap relative"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setOpenStageKey(isStageOpen ? null : c.key)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${meta.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                            <span>{meta.label}</span>
                            <ChevronDown className="w-3 h-3 opacity-60" />
                          </button>

                          {c.daysSinceLastContact !== null && (
                            <span className="block text-[10px] text-emerald-700 font-semibold mt-0.5 pl-1">
                              ✓ Contactado {c.daysSinceLastContact === 0 ? 'hoy' : `hace ${c.daysSinceLastContact}d`}
                            </span>
                          )}

                          {isStageOpen && (
                            <div
                              className={`absolute left-4 z-40 w-44 flex flex-col rounded-2xl bg-white border border-stone-200 shadow-xl p-1.5 gap-0.5 ${
                                openUpwards ? 'bottom-11' : 'top-11'
                              }`}
                            >
                              {INLINE_STAGES.map(st => (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    updateCustomerStage(c.key, st.id);
                                    setOpenStageKey(null);
                                    toast.success(`${c.name} clasificado como ${st.label}`);
                                  }}
                                  className="block w-full text-left px-2.5 py-1.5 rounded-xl text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer"
                                >
                                  {st.label}
                                </button>
                              ))}
                              <div className="border-t border-stone-100 my-1" />
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenStageKey(null);
                                  toggleArchiveCustomer(c.key);
                                  toast.success(`${c.name} archivado`);
                                }}
                                className="block w-full text-left px-2.5 py-1.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                🗑️ Archivar / Prueba
                              </button>
                            </div>
                          )}
                        </td>

                        {/* Col 3: Actividad & Favorito */}
                        <td className="px-4 py-3">
                          <p className="font-bold text-stone-800 tabular-nums">
                            {c.ordersCount} {c.ordersCount === 1 ? 'pedido' : 'pedidos'}
                            {c.ordersCount > 0 ? ` · hace ${c.daysSinceLastVisit}d` : ''}
                            {c.avgDaysBetweenOrders ? (
                              <span className="text-stone-400 font-normal"> (c/{c.avgDaysBetweenOrders}d)</span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-stone-500 truncate max-w-[230px]">
                            {c.favoriteProduct && c.favoriteProduct !== 'Sin preferencia'
                              ? c.favoriteProduct
                              : c.preferences || 'Sin plato frecuente'}
                          </p>
                        </td>

                        {/* Col 4: Facturación */}
                        <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                          <span className="font-black text-[#1C2B1E] block">
                            {formatCurrency(c.ltv)}
                          </span>
                          {c.pendingDebt > 0 && (
                            <span className="text-[11px] font-black text-rose-600 block">
                              Debe {formatCurrency(c.pendingDebt)}
                            </span>
                          )}
                        </td>

                        {/* Col 5: Acciones */}
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {dirTab === 'archived' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleArchiveCustomer(c.key);
                                }}
                                className="px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-700 font-bold text-xs cursor-pointer"
                              >
                                Restaurar
                              </button>
                            ) : (
                              <>
                                {c.phone && (
                                  <button
                                    type="button"
                                    onClick={(e) => openWhatsApp(c, null, c.isCoolingDown ? 'reactivate' : 'general', e)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition-colors cursor-pointer"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" /> WA
                                  </button>
                                )}
                                <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-emerald-700 transition-colors" />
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
      {/* VISTA 3: OPORTUNIDADES (ALTURA COMPLETA SIN SCROLL INTERNO + IA ALUNA)  */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {activeView === 'opportunities' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 px-4 py-2.5 text-xs text-[#1C2B1E] flex flex-wrap items-center justify-between gap-2">
            <span>
              💡 <strong>Bandeja de Ventas con IA:</strong> Elige un cliente a la izquierda, toca <strong>✨ Redactar con IA</strong> para generar un mensaje natural con todo su historial y envíalo en 1 clic.
            </span>
            <div className="inline-flex bg-white p-0.5 rounded-xl border border-emerald-200/80 text-[11px] font-black">
              <button
                type="button"
                onClick={() => setInboxFilter('pending')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  inboxFilter === 'pending' ? 'bg-[#1C2B1E] text-white' : 'text-stone-500'
                }`}
              >
                Pendientes ({pendingOppCount})
              </button>
              <button
                type="button"
                onClick={() => setInboxFilter('all')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  inboxFilter === 'all' ? 'bg-[#1C2B1E] text-white' : 'text-stone-500'
                }`}
              >
                Todos ({opportunities.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Izquierda: Lista natural sin caja de scroll atrapada */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/90 overflow-hidden divide-y divide-stone-100">
              {visibleOpportunities.length === 0 ? (
                <div className="p-12 text-center space-y-1">
                  <p className="text-sm font-black text-stone-800">Bandeja al día 🎉</p>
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
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        selected
                          ? 'bg-emerald-50/70 border-l-4 border-l-emerald-600'
                          : 'hover:bg-stone-50 border-l-4 border-l-transparent'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-stone-900 truncate">
                            {opp.customer.name}
                          </span>
                          {opp.contactedToday && (
                            <span className="text-[10px] font-black text-emerald-700">✓ Hoy</span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500 truncate mt-0.5">
                          {opp.summary}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${opp.pill}`}>
                        {opp.tag}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Derecha: Composer Sticky con IA integrada */}
            <div className="lg:col-span-7 lg:sticky lg:top-4 bg-white rounded-3xl border border-stone-200/90 p-6 space-y-5">
              {!activeOpp ? (
                <div className="py-16 text-center space-y-2">
                  <MessageSquare className="w-8 h-8 text-stone-300 mx-auto" />
                  <p className="text-sm font-bold text-stone-700">Selecciona un cliente de la lista</p>
                  <p className="text-xs text-stone-400">
                    Aquí verás su contexto y podrás redactar o mejorar el mensaje con IA.
                  </p>
                </div>
              ) : (
                <>
                  {/* Cabecera del cliente seleccionado */}
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-stone-100">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-black text-[#1C2B1E]">{activeOpp.customer.name}</h3>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${activeOpp.pill}`}>
                          {activeOpp.tag}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 mt-1">
                        {activeOpp.customer.phone} · {activeOpp.customer.ordersCount} pedidos · Total{' '}
                        <strong className="text-stone-900">{formatCurrency(activeOpp.customer.ltv)}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(activeOpp.customer)}
                        className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-800 cursor-pointer"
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
                        className="p-2 rounded-xl bg-stone-50 border border-stone-200 text-stone-400 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Contexto del cliente en 3 fichas compactas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="bg-stone-50 rounded-2xl border border-stone-200/70 px-3.5 py-2.5">
                      <span className="text-[10px] font-black uppercase text-stone-400 block">Plato favorito</span>
                      <span className="font-bold text-stone-900 truncate block mt-0.5">
                        {activeOpp.customer.favoriteProduct || 'Sin registro'}
                      </span>
                    </div>
                    <div className="bg-stone-50 rounded-2xl border border-stone-200/70 px-3.5 py-2.5">
                      <span className="text-[10px] font-black uppercase text-stone-400 block">Ritmo real</span>
                      <span className="font-bold text-stone-900 block mt-0.5">
                        {activeOpp.customer.avgDaysBetweenOrders
                          ? `Cada ~${activeOpp.customer.avgDaysBetweenOrders}d (hace ${activeOpp.customer.daysSinceLastVisit}d)`
                          : `Último hace ${activeOpp.customer.daysSinceLastVisit}d`}
                      </span>
                    </div>
                    <div className="bg-stone-50 rounded-2xl border border-stone-200/70 px-3.5 py-2.5">
                      <span className="text-[10px] font-black uppercase text-stone-400 block">Preferencias</span>
                      <span className="font-bold text-stone-900 truncate block mt-0.5">
                        {activeOpp.customer.preferences || 'Sin notas'}
                      </span>
                    </div>
                  </div>

                  {/* Barra de IA (Tono + Botón Redactar con IA) */}
                  <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 mr-1">
                        Tono IA:
                      </span>
                      {AI_TONES.map(t => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setAiTone(t.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                            aiTone === t.id
                              ? 'bg-[#1C2B1E] text-white'
                              : 'bg-white text-stone-600 border border-emerald-200/80 hover:bg-emerald-50'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={handleGenerateAiMessage}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-2xs transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {aiLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Pensando...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" /> Redactar con IA
                        </>
                      )}
                    </button>
                  </div>

                  {/* Composer Editable */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-black uppercase tracking-wider text-stone-500">
                        Mensaje para WhatsApp (editable)
                      </label>
                      {activeOpp.contactedToday && (
                        <span className="text-[11px] font-black text-emerald-700">
                          ✓ Ya le escribiste hoy
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={5}
                      value={draftMessage}
                      onChange={e => setDraftMessage(e.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50/40 focus:bg-white p-4 text-sm text-stone-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
                    />
                  </div>

                  {/* Acciones al pie */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => handleCopyDraft(activeOpp.customer, draftMessage, activeOpp.type)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-800 cursor-pointer"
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
          </div>
        </div>
      )}

      {/* ─── MODAL: NUEVO CLIENTE ─── */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-stone-200">
            <div className="px-6 py-4 bg-[#1C2B1E] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 block">
                  Clientes (CRM)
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
                  className="flex-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {savingNew ? 'Guardando...' : '✓ Guardar cliente'}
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
