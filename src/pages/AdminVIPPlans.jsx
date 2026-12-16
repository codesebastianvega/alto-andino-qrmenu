import React, { useMemo, useState, useEffect } from 'react';
import { supabase } from '../config/supabase';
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
  const { restaurantSettings, allCategories = [] } = useMenuData();
  const { customers, loading: crmLoading, refresh: refreshCRM } = useCRM();

  const [sectionTab, setSectionTab] = useState('plans'); // 'plans' | 'crm' | 'config'
  const [modeFilter, setModeFilter] = useState('all'); // 'all' | 'credits' | 'fiado_tope' | 'fiado_margin_floor'
  const [crmFilter, setCrmFilter] = useState('all'); // 'all' | 'debt' | 'vip'
  const [crmSearch, setCrmSearch] = useState('');
  const [prefillCustomer, setPrefillCustomer] = useState(null);
  const [createTrigger, setCreateTrigger] = useState(0);
  const [adminProducts, setAdminProducts] = useState([]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('aluna_vip_prefill');
      if (raw) {
        sessionStorage.removeItem('aluna_vip_prefill');
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.name || parsed.phone || parsed.planId)) {
          setPrefillCustomer(parsed);
          setSectionTab('plans');
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const bid = promoData.activeBrandId;
    if (!bid) return;
    let cancelled = false;
    supabase
      .from('products')
      .select('id, name, price, cost, category_id, is_active, is_addon, config_options')
      .eq('brand_id', bid)
      .order('name', { ascending: true })
      .then(({ data, error }) => {
        if (!cancelled && !error && Array.isArray(data)) {
          setAdminProducts(data);
        }
      });
    return () => { cancelled = true; };
  }, [promoData.activeBrandId]);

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
    const walletCount = configuredPlans.filter(p => getPlanMode(p) === PLAN_MODES.PREPAID_WALLET).length;
    const fiadoTopeCount = configuredPlans.filter(p => getPlanMode(p) === PLAN_MODES.FIADO_TOPE).length;
    const fiadoMarginCount = configuredPlans.filter(p => getPlanMode(p) === PLAN_MODES.FIADO_MARGIN_FLOOR).length;

    const debtors = (customers || []).filter(c => Number(c.totalOwed) > 0);
    const totalOwed = debtors.reduce((sum, c) => sum + (Number(c.totalOwed) || 0), 0);

    return {
      totalPlans,
      creditsCount,
      walletCount,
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
    <div className="p-4 sm:p-6 lg:px-8 max-w-[1360px] mx-auto space-y-5 animate-in fade-in duration-200">
      {/* Cabecera limpia y compacta */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-2xl font-black text-stone-900 tracking-tight">
            Planes VIP & Fiados
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
            Tiqueteras por créditos, cuentas fiadas y directorio CRM en un solo lugar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-stone-100 border border-stone-200/80">
            <button
              type="button"
              onClick={() => setSectionTab('plans')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                sectionTab === 'plans'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              Suscriptores
              <span className="ml-0.5 text-[11px] font-black text-stone-400">{kpis.totalPlans}</span>
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('crm')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                sectionTab === 'crm'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              CRM & Cartera
              {kpis.debtorsCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black">
                  {kpis.debtorsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('config')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                sectionTab === 'config'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900'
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
            className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo Miembro
          </button>

          <button
            type="button"
            onClick={refreshCRM}
            disabled={crmLoading}
            title="Actualizar datos"
            className="p-2 rounded-xl bg-white border border-stone-200 text-stone-500 hover:text-stone-900 hover:bg-stone-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${crmLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 3 Métricas limpias (sin texto de relleno) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white border border-stone-200/80 px-4 py-3.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
              Miembros VIP
            </span>
            <span className="text-2xl font-black text-stone-900 mt-0.5 block">{kpis.totalPlans}</span>
          </div>
          <div className="text-right text-[11px] font-semibold text-stone-500 space-y-0.5">
            <div>{kpis.creditsCount} tiquetera · {kpis.walletCount} recarga</div>
            <div>{kpis.fiadoTopeCount + kpis.fiadoMarginCount} en fiado</div>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/80 px-4 py-3.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
              Cartera Fiada Pendiente
            </span>
            <span className={`text-2xl font-black mt-0.5 block ${kpis.totalOwed > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              {formatCOP(kpis.totalOwed)}
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-stone-100 text-stone-600 text-xs font-bold">
            {kpis.debtorsCount} cuenta(s)
          </span>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200/80 px-4 py-3.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
              Clientes en CRM
            </span>
            <span className="text-2xl font-black text-stone-900 mt-0.5 block">{kpis.totalCustomers}</span>
          </div>
          <button
            type="button"
            onClick={() => setSectionTab('crm')}
            className="text-xs font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            Ver directorio →
          </button>
        </div>
      </div>

      {sectionTab === 'plans' || sectionTab === 'config' ? (
        <div className="space-y-4">
          {sectionTab === 'plans' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: `Todos (${kpis.totalPlans})` },
                { id: PLAN_MODES.PREPAID_WALLET, label: `💳 Recarga Prepaga (${kpis.walletCount})` },
                { id: PLAN_MODES.CREDITS, label: `🎟️ Tiqueteras (${kpis.creditsCount})` },
                { id: PLAN_MODES.FIADO_TOPE, label: `🤝 Fiado con Tope (${kpis.fiadoTopeCount})` },
                { id: PLAN_MODES.FIADO_MARGIN_FLOOR, label: `💚 Fiado VIP Margen (${kpis.fiadoMarginCount})` }
              ].map(pill => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setModeFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                    modeFilter === pill.id
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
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
            allProducts={adminProducts.length > 0 ? adminProducts : promoData.allProducts}
            categories={promoData.allCategories?.length ? promoData.allCategories : allCategories}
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
        /* TAB 2: TABLA LIMPIA DE CRM & CARTERA FIADA */
        <div className="rounded-2xl bg-white border border-stone-200/80 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={crmSearch}
                onChange={e => setCrmSearch(e.target.value)}
                placeholder="Buscar por nombre o teléfono..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs sm:text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/10"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'debt', label: `Con Deuda (${kpis.debtorsCount})` },
                { id: 'vip', label: 'Frecuentes / VIP' }
              ].map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCrmFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                    crmFilter === f.id
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {crmLoading ? (
            <div className="p-10 text-center text-sm text-stone-400">Cargando clientes del CRM...</div>
          ) : filteredCrmCustomers.length === 0 ? (
            <div className="p-10 text-center text-sm text-stone-500">
              No se encontraron clientes con ese filtro.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200/80 bg-stone-50/80 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    <th className="py-3 px-4">Cliente</th>
                    <th className="py-3 px-4">Actividad</th>
                    <th className="py-3 px-4 text-right">LTV</th>
                    <th className="py-3 px-4 text-right">Saldo Fiado</th>
                    <th className="py-3 px-4">Plan VIP</th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-sm">
                  {filteredCrmCustomers.slice(0, 60).map(customer => {
                    const p10 = normalizePhoneDigits(customer.phone || customer.key);
                    const linkedPlan = p10 ? planByPhone[p10] : null;
                    const owed = Number(customer.totalOwed) || 0;

                    return (
                      <tr key={customer.key || customer.phone || customer.name} className="hover:bg-stone-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-stone-900 truncate max-w-[200px]">
                            {customer.name || 'Cliente'}
                          </div>
                          <div className="text-xs text-stone-400 font-mono">
                            {customer.phone || 'Sin teléfono'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-stone-600">
                          <div className="font-bold text-stone-800">{customer.ordersCount || 0} pedido(s)</div>
                          {customer.daysSinceLastVisit !== undefined && (
                            <div className="text-stone-400">Hace {customer.daysSinceLastVisit} día(s)</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-bold text-stone-700 tabular-nums">
                          {formatCOP(customer.ltv || 0)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {owed > 0 ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 text-xs font-black">
                              {formatCOP(owed)}
                            </span>
                          ) : (
                            <span className="text-xs text-stone-300">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {linkedPlan ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              {linkedPlan.code}
                            </span>
                          ) : (
                            <span className="text-xs text-stone-400">Sin plan</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {!linkedPlan ? (
                            <button
                              type="button"
                              onClick={() => handleAssignVipFromCRM(customer)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              Crear VIP
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSectionTab('plans')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition-colors cursor-pointer"
                            >
                              Ver plan
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
