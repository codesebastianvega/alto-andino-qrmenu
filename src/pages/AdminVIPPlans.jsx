import React, { useMemo, useState } from 'react';
import {
  Ticket,
  Users,
  Search,
  Crown,
  Sparkles,
  UserPlus,
  RefreshCw,
  Clock,
  Phone,
  CheckCircle2,
  AlertCircle,
  Settings,
  Plus
} from 'lucide-react';
import MealPlansAdminSection from '../components/admin/MealPlansAdminSection';
import { useAdminPromotionsData } from '../hooks/promotions/useAdminPromotionsData';
import { useCRM } from '../hooks/useCRM';
import { useMenuData } from '../context/MenuDataContext';
import { formatCOP } from '../utils/money';
import {
  PLAN_MODES,
  getConfiguredMealPlans,
  getPlanMode,
  normalizePhoneDigits
} from '../utils/mealPlans';

export default function AdminVIPPlans() {
  const promoData = useAdminPromotionsData();
  const { restaurantSettings } = useMenuData();
  const { customers, loading: crmLoading, refresh: refreshCRM } = useCRM();

  const [sectionTab, setSectionTab] = useState('plans'); // 'plans' | 'crm' | 'config'
  const [modeFilter, setModeFilter] = useState('all'); // 'all' | 'credits' | 'fiado_tope' | 'fiado_margin_floor'
  const [crmFilter, setCrmFilter] = useState('all'); // 'all' | 'debt' | 'vip'
  const [crmSearch, setCrmSearch] = useState('');
  const [prefillCustomer, setPrefillCustomer] = useState(null);
  const [createTrigger, setCreateTrigger] = useState(0);

  const configuredPlans = useMemo(
    () => getConfiguredMealPlans(restaurantSettings),
    [restaurantSettings]
  );

  const planByPhone = useMemo(() => {
    const map = {};
    configuredPlans.forEach(plan => {
      const p10 = normalizePhoneDigits(plan.customer_phone);
      if (p10) map[p10] = plan;
    });
    return map;
  }, [configuredPlans]);

  const crmByPhone = useMemo(() => {
    const map = {};
    (customers || []).forEach(c => {
      const p10 = normalizePhoneDigits(c.phone || c.key);
      if (p10) map[p10] = c;
    });
    return map;
  }, [customers]);

  const kpis = useMemo(() => {
    const totalPlans = configuredPlans.length;
    const creditsCount = configuredPlans.filter(p => getPlanMode(p) === PLAN_MODES.CREDITS).length;
    const fiadoTopeCount = configuredPlans.filter(p => getPlanMode(p) === PLAN_MODES.FIADO_TOPE).length;
    const fiadoMarginCount = configuredPlans.filter(p => getPlanMode(p) === PLAN_MODES.FIADO_MARGIN_FLOOR).length;

    const debtors = (customers || []).filter(c => Number(c.totalOwed) > 0);
    const totalOwed = debtors.reduce((sum, c) => sum + (Number(c.totalOwed) || 0), 0);

    return {
      totalPlans,
      creditsCount,
      fiadoTopeCount,
      fiadoMarginCount,
      debtorsCount: debtors.length,
      totalOwed,
      totalCustomers: (customers || []).length
    };
  }, [configuredPlans, customers]);

  const filteredCrmCustomers = useMemo(() => {
    const q = crmSearch.trim().toLowerCase();
    return (customers || [])
      .filter(c => {
        if (crmFilter === 'debt' && !(Number(c.totalOwed) > 0)) return false;
        if (crmFilter === 'vip') {
          const p10 = normalizePhoneDigits(c.phone || c.key);
          const hasPlan = Boolean(p10 && planByPhone[p10]);
          if (!hasPlan && c.segment !== 'vip' && c.ordersCount < 3) return false;
        }
        if (!q) return true;
        return (
          String(c.name || '').toLowerCase().includes(q) ||
          String(c.phone || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (Number(b.totalOwed) || 0) - (Number(a.totalOwed) || 0) || (b.ordersCount || 0) - (a.ordersCount || 0));
  }, [customers, crmFilter, crmSearch, planByPhone]);

  const handleAssignVipFromCRM = (customer) => {
    setPrefillCustomer({
      name: customer.name || '',
      phone: customer.phone || '',
      email: customer.email || ''
    });
    setSectionTab('plans');
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-300">
      {/* Cabecera dedicada */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black uppercase tracking-wider">
              <Crown className="w-3.5 h-3.5" />
              Módulo Dedicado
            </span>
            <span className="text-xs font-semibold text-stone-400">
              Tiqueteras · Fiados Inteligentes · CRM Integrado
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight mt-1">
            Planes VIP & Fiados
          </h1>
          <p className="text-sm text-stone-500 mt-0.5">
            Administra tiqueteras por créditos, cuentas fiadas con tope y clientes VIP con margen mínimo protegido.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-2xl bg-stone-100 border border-stone-200">
            <button
              type="button"
              onClick={() => setSectionTab('plans')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                sectionTab === 'plans'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              Suscriptores ({kpis.totalPlans})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('crm')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                sectionTab === 'crm'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              CRM & Cartera ({kpis.debtorsCount})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('config')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                sectionTab === 'config'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              Configurar
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setSectionTab('plans');
              setCreateTrigger(c => c + 1);
            }}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo Miembro VIP
          </button>
          <button
            type="button"
            onClick={refreshCRM}
            disabled={crmLoading}
            title="Actualizar CRM y saldos"
            className="p-2.5 rounded-xl bg-white border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition-all cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${crmLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPIs integrados (Planes + CRM/Cartera) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-stone-200/90 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
            Miembros VIP Activos
          </span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-stone-900">{kpis.totalPlans}</span>
            <span className="text-xs font-semibold text-emerald-700">
              {kpis.creditsCount} créditos · {kpis.fiadoTopeCount + kpis.fiadoMarginCount} fiado
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
            Cartera Fiada en CRM
          </span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className={`text-2xl font-black ${kpis.totalOwed > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              {formatCOP(kpis.totalOwed)}
            </span>
            <span className="text-xs font-semibold text-stone-500">
              {kpis.debtorsCount} cuenta(s)
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/90 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
            Clientes en Directorio CRM
          </span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-stone-900">{kpis.totalCustomers}</span>
            <span className="text-xs font-semibold text-stone-500">vinculables a VIP</span>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200/80 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
            Integración CRM Activa
          </span>
          <p className="text-xs font-semibold text-emerald-900 mt-1 leading-snug">
            Cada miembro VIP muestra en vivo sus pedidos totales, LTV y saldo fiado actual.
          </p>
        </div>
      </div>

      {sectionTab === 'plans' || sectionTab === 'config' ? (
        <div className="space-y-4">
          {sectionTab === 'plans' && (
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all', label: `Todos (${kpis.totalPlans})` },
                { id: PLAN_MODES.CREDITS, label: `🎟️ Tiqueteras (${kpis.creditsCount})` },
                { id: PLAN_MODES.FIADO_TOPE, label: `🤝 Fiado con Tope (${kpis.fiadoTopeCount})` },
                { id: PLAN_MODES.FIADO_MARGIN_FLOOR, label: `💚 Fiado VIP Margen (${kpis.fiadoMarginCount})` }
              ].map(pill => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setModeFilter(pill.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer border ${
                    modeFilter === pill.id
                      ? 'bg-stone-900 text-white border-stone-900 shadow-2xs'
                      : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          <MealPlansAdminSection
            brandId={promoData.activeBrandId}
            brandSlug={promoData.activeBrand?.slug || promoData.brandFromContext?.slug || 'boku-bento'}
            allProducts={promoData.allProducts}
            currentLocation={promoData.locations?.find(l => l.is_main) || promoData.locations?.[0] || null}
            crmByPhone={crmByPhone}
            modeFilter={modeFilter}
            prefillCustomer={prefillCustomer}
            onConsumePrefill={() => setPrefillCustomer(null)}
            embeddedMode={true}
            externalActiveTab={sectionTab === 'config' ? 'config' : 'subscribers'}
            createTrigger={createTrigger}
          />
        </div>
      ) : (
        /* TAB 2: DIRECTORIO CRM & CARTERA FIADA INTEGRADO */
        <div className="rounded-3xl bg-white border border-stone-200/90 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-50/70">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={crmSearch}
                onChange={e => setCrmSearch(e.target.value)}
                placeholder="Buscar cliente por nombre o teléfono..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'debt', label: `Con Deuda Fiada (${kpis.debtorsCount})` },
                { id: 'vip', label: 'Frecuentes / VIP' }
              ].map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCrmFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                    crmFilter === f.id
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-stone-100">
            {crmLoading ? (
              <div className="p-10 text-center text-sm text-stone-400">Cargando clientes del CRM...</div>
            ) : filteredCrmCustomers.length === 0 ? (
              <div className="p-10 text-center text-sm text-stone-500">
                No se encontraron clientes con ese filtro.
              </div>
            ) : (
              filteredCrmCustomers.slice(0, 60).map(customer => {
                const p10 = normalizePhoneDigits(customer.phone || customer.key);
                const linkedPlan = p10 ? planByPhone[p10] : null;
                const owed = Number(customer.totalOwed) || 0;

                return (
                  <div
                    key={customer.key || customer.phone || customer.name}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-stone-900 text-sm truncate">
                          {customer.name || 'Cliente'}
                        </span>
                        {linkedPlan ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                            <CheckCircle2 className="w-3 h-3" />
                            Plan VIP: {linkedPlan.code}
                          </span>
                        ) : null}
                        {owed > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black">
                            <AlertCircle className="w-3 h-3" />
                            Fiado pendiente: {formatCOP(owed)}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        {customer.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-stone-400" />
                            {customer.phone}
                          </span>
                        )}
                        <span className="font-semibold text-stone-700">
                          {customer.ordersCount || 0} pedido(s)
                        </span>
                        <span>LTV: {formatCOP(customer.ltv || 0)}</span>
                        {customer.daysSinceLastVisit !== undefined && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-stone-400" />
                            Hace {customer.daysSinceLastVisit} día(s)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!linkedPlan ? (
                        <button
                          type="button"
                          onClick={() => handleAssignVipFromCRM(customer)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-black transition-all cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Crear Plan VIP
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSectionTab('plans')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black transition-all cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Ver Plan
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
