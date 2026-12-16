import React, { useState, useMemo, useEffect } from 'react';
import { 
  Wallet, TrendingUp, Users, ArrowDownRight, ArrowRightLeft, Plus, 
  FileText, RefreshCw, Calendar, Landmark, BarChart3, SlidersHorizontal
} from 'lucide-react';
import { supabase } from '../config/supabase';
import {
  loadDeliveryPlatforms,
  groupPlatformOrdersIntoBatches,
  computePlatformStats,
} from '../utils/deliveryPlatforms';
import { getConfiguredMealPlans } from '../utils/mealPlans';
import { useFinance } from '../hooks/useFinance';
import OpeningBalanceModal from '../components/admin/finance/OpeningBalanceModal';
import RecordExpenseModal from '../components/admin/finance/RecordExpenseModal';
import TransferFundsModal from '../components/admin/finance/TransferFundsModal';
import SettleReceivableModal from '../components/admin/finance/SettleReceivableModal';
import EditReceivableModal from '../components/admin/finance/EditReceivableModal';
import EditExpenseModal from '../components/admin/finance/EditExpenseModal';
import { useAuth } from '../context/AuthContext';
import { toast } from '../components/Toast';
import AccountModal from '../components/admin/finance/AccountModal';
import FinancePocketsGrid from '../components/admin/finance/FinancePocketsGrid';
import CashCountModal from '../components/admin/finance/CashCountModal';
import FinanceIncomeTab from '../components/admin/finance/FinanceIncomeTab';
import FinanceLoansTab from '../components/admin/finance/FinanceLoansTab';
import FinanceDebtKpi from '../components/admin/finance/FinanceDebtKpi';
import { useLocation } from '../context/LocationContext';
import {
  FinanceReceivablesTab,
  FinanceExpensesTab,
  FinanceProfitLossTab,
  FinanceLedgerTab,
} from '../components/admin/finance/FinanceTabs';

export default function AdminFinance() {
  const {
    loading,
    accounts,
    activeReceivables,
    discardedReceivables,
    expenses,
    ledger,
    orders,
    discardedOrderIds,
    metrics,
    loans,
    debtSummary,
    financingLoading,
    financingError,
    recordLoan,
    repayLoan,
    refreshLoans,
    setInitialBalance,
    recordExpense,
    updateExpense,
    deleteExpense,
    transferBetweenAccounts,
    settleReceivable,
    discardReceivable,
    restoreReceivable,
    createAccount,
    editAccount,
    deleteAccount,
    applyCashCountAdjustment,
    refreshAll
  } = useFinance();
  const { activeBrand } = useAuth();
  const { locations, activeLocationId } = useLocation();
  const brandId = activeBrand?.id || localStorage.getItem('aa_active_brand_id');

  const [activePillar, setActivePillar] = useState('pockets'); // 'pockets' | 'operations' | 'receivables' | 'loans'
  const [opsSubTab, setOpsSubTab] = useState('income'); // 'income' | 'expenses' | 'pnl' | 'ledger'
  const [receivableView, setReceivableView] = useState('active'); // 'active' | 'discarded'
  const [showOpeningModal, setShowOpeningModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [accountToEdit, setAccountToEdit] = useState(null);
  const [showCashCountModal, setShowCashCountModal] = useState(false);
  const [cashCountTargetAccount, setCashCountTargetAccount] = useState(null);
  const [selectedReceivable, setSelectedReceivable] = useState(null);
  const [selectedEditReceivable, setSelectedEditReceivable] = useState(null);
  const [selectedEditExpense, setSelectedEditExpense] = useState(null);
  const [deliveryPlatforms, setDeliveryPlatforms] = useState([]);
  const [vipPlans, setVipPlans] = useState([]);

  useEffect(() => {
    let cancelled = false;
    if (!brandId) return;
    loadDeliveryPlatforms(supabase, brandId)
      .then(list => {
        if (!cancelled) setDeliveryPlatforms(list.filter(p => p && p.is_active !== false));
      })
      .catch(() => {});

    supabase
      .from('restaurant_settings')
      .select('brand_concepts')
      .eq('brand_id', brandId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data) {
          setVipPlans(getConfiguredMealPlans(data));
        }
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [brandId, orders?.length]);

  const platformPockets = useMemo(() => {
    if (!deliveryPlatforms.length) return [];
    const validOrders = (orders || []).filter(o => o && o.status !== 'cancelled');
    const batches = groupPlatformOrdersIntoBatches(validOrders, deliveryPlatforms);
    return deliveryPlatforms.map(plat => {
      const st = computePlatformStats(plat, batches);
      return {
        id: plat.id,
        name: plat.name,
        emoji: plat.emoji || '🛵',
        color: plat.color || '#FF441F',
        pendingGrossTotal: st.pendingGrossTotal,
        pendingNetTotal: st.pendingNetTotal,
        pendingBatchesCount: st.pendingBatchesCount,
        nextPayoutLabel: st.nextPayoutLabel,
        defaultAccountName: plat.default_account_name || 'Bolsillo destino',
      };
    });
  }, [deliveryPlatforms, orders]);

  const [periodFilter, setPeriodFilter] = useState('month'); // 'today' | '7days' | '15days' | 'month' | 'custom'
  const [customStartDate, setCustomStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  });
  const [customEndDate, setCustomEndDate] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });

  const dateRange = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    let start;
    let label = 'Este Mes';

    if (periodFilter === 'today') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      label = 'Hoy';
    } else if (periodFilter === '7days') {
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      label = 'Últimos 7 Días';
    } else if (periodFilter === '15days') {
      start = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      label = 'Últimos 15 Días';
    } else if (periodFilter === '20days') {
      start = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      label = 'Últimos 20 Días';
    } else if (periodFilter === '30days') {
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      label = 'Últimos 30 Días';
    } else if (periodFilter === 'custom') {
      start = customStartDate ? new Date(customStartDate + 'T00:00:00') : new Date(0);
      const customEnd = customEndDate ? new Date(customEndDate + 'T23:59:59') : end;
      return { start, end: customEnd, label: `${customStartDate || ''} a ${customEndDate || ''}` };
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      label = 'Este Mes';
    }

    return { start, end, label };
  }, [periodFilter, customStartDate, customEndDate]);

  const periodFilteredData = useMemo(() => {
    const { start, end } = dateRange;

    // Filter expenses
    const filteredExpenses = (expenses || []).filter(e => {
      const d = new Date(e.date || e.created_at);
      return d >= start && d <= end;
    });
    const totalExpenses = filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const interestExpenses = filteredExpenses.filter(e => e.financial_interest).reduce((s, e) => s + Number(e.amount || 0), 0);

    // Filter active & non-cancelled orders for revenue
    const filteredOrders = (orders || []).filter(o => {
      const d = new Date(o.created_at);
      return d >= start && d <= end;
    });
    const validOrders = filteredOrders.filter(o => o.status !== 'cancelled');
    const grossSales = validOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const collectedSales = validOrders.reduce((s, o) => s + Number(o.paid_amount || 0), 0);
    const netProfit = collectedSales - totalExpenses;

    // Filter ledger entries
    const filteredLedger = (ledger || []).filter(l => {
      const d = new Date(l.timestamp);
      return d >= start && d <= end;
    });

    return {
      filteredExpenses,
      totalExpenses,
      interestExpenses,
      filteredOrders,
      validOrders,
      deliveredOrders: validOrders,
      grossSales,
      collectedSales,
      netProfit,
      filteredLedger
    };
  }, [expenses, orders, ledger, dateRange]);

  const totalPlatformsGross = useMemo(
    () => platformPockets.reduce((s, p) => s + (Number(p.pendingGrossTotal) || 0), 0),
    [platformPockets]
  );
  const totalPlatformsEstNet = useMemo(
    () => platformPockets.reduce((s, p) => s + (Number(p.pendingNetTotal) || 0), 0),
    [platformPockets]
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-24 space-y-4">
        <RefreshCw className="w-10 h-10 text-emerald-600 animate-spin" />
        <p className="text-sm font-bold text-gray-500 uppercase tracking-widest">Cargando Centro Financiero...</p>
      </div>
    );
  }

  const handleSaveReceivable = async (updatedData) => {
    try {
      const response = await fetch('/api/save-finances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandId,
          action: 'update_order',
          orderId: updatedData.orderId,
          updates: {
            customer_name: updatedData.customerName,
            customer_phone: updatedData.customerPhone,
            delivery_address: updatedData.address,
            total_amount: updatedData.totalAmount,
            delivery_notes: updatedData.notes ? `[🤝 FIADO - Cuenta por cobrar: ${updatedData.customerName}] ${updatedData.notes}` : `[🤝 FIADO - Cuenta por cobrar: ${updatedData.customerName}]`
          }
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Error al actualizar');
      toast.success('Cliente y fiado actualizados con éxito');
      await refreshAll();
    } catch (err) {
      toast.error('Error al actualizar fiado: ' + err.message);
    }
  };

  const handleSaveAccount = async (accountData) => {
    if (accountData.id) {
      await editAccount(accountData);
    } else {
      await createAccount(accountData);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5 pb-20">
      {/* ─── CABECERA UNIFICADA + SELECTOR DE PERÍODO + ACCIONES CLAVE ──────── */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight">
            Finanzas &amp; Contabilidad
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
            Patrimonio real, bolsillos, flujo del período ({dateRange.label}), cartera y préstamos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de Período compacto */}
          <div className="inline-flex items-center p-1 rounded-xl bg-stone-200/70 border border-stone-200 text-xs font-black">
            {[
              { id: 'today', label: 'Hoy' },
              { id: '7days', label: '7D' },
              { id: '15days', label: '15D' },
              { id: '20days', label: '20D' },
              { id: '30days', label: '30D' },
              { id: 'month', label: 'Mes' },
              { id: 'custom', label: 'Rango' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                  periodFilter === tab.id
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowTransferModal(true)}
            className="px-3 py-2 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-stone-500" />
            <span>Transferir</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExpenseModal(true)}
            className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar Gasto</span>
          </button>

          <button
            type="button"
            onClick={refreshAll}
            title="Refrescar datos financieros"
            className="p-2 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-stone-600 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Rango personalizado si está activo */}
      {periodFilter === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 bg-white px-4 py-2.5 rounded-2xl border border-stone-200 w-fit">
          <Calendar className="w-4 h-4 text-stone-400" />
          <span className="text-xs font-bold text-stone-600">Desde:</span>
          <input
            type="date"
            value={customStartDate}
            onChange={(e) => setCustomStartDate(e.target.value)}
            className="px-2.5 py-1 rounded-lg bg-stone-50 border border-stone-200 text-xs font-bold text-stone-800"
          />
          <span className="text-xs font-bold text-stone-400">hasta</span>
          <input
            type="date"
            value={customEndDate}
            onChange={(e) => setCustomEndDate(e.target.value)}
            className="px-2.5 py-1 rounded-lg bg-stone-50 border border-stone-200 text-xs font-bold text-stone-800"
          />
        </div>
      )}

      {/* Banner discreto si aún no se inicializó saldo */}
      {!metrics.isInitialized && (
        <div className="px-5 py-4 rounded-2xl bg-stone-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-400/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-black text-white">Inicia tu contabilidad sin partir de $0</p>
              <p className="text-[11px] text-white/70">
                Carga tus saldos iniciales en Efectivo, Nequi, Daviplata y cartera previa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowOpeningModal(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-black text-xs shrink-0 cursor-pointer"
          >
            Configurar Saldo Inicial
          </button>
        </div>
      )}

      {/* ─── NAVEGACIÓN DE 4 PILARES PRINCIPALES (SIN MURO APILADO) ──────────── */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-stone-200">
        <button
          type="button"
          onClick={() => setActivePillar('pockets')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
            activePillar === 'pockets'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Wallet className="w-4 h-4" />
          <span>Caja &amp; Bolsillos</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePillar('operations')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
            activePillar === 'operations'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Ventas, Gastos y Ganancias</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePillar('receivables')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
            activePillar === 'receivables'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Cartera por Cobrar</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
            activePillar === 'receivables' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
          }`}>
            {activeReceivables.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActivePillar('loans')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
            activePillar === 'loans'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Landmark className="w-4 h-4" />
          <span>Préstamos &amp; Aportes</span>
          {Number(debtSummary?.activeLoansCount || 0) > 0 && (
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
              activePillar === 'loans' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'
            }`}>
              {debtSummary.activeLoansCount}
            </span>
          )}
        </button>
      </div>

      {financingLoading && activePillar !== 'loans' && (
        <p role="status" className="text-xs text-stone-500">Actualizando préstamos y saldos de bolsillos…</p>
      )}
      {financingError && activePillar !== 'loans' && (
        <div role="alert" className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
          No se pudieron actualizar los préstamos. Los saldos pueden estar incompletos.{' '}
          <button type="button" onClick={refreshLoans} className="font-bold underline cursor-pointer">Reintentar</button>
        </div>
      )}

      {/* ─── PILAR 1: CAJA & BOLSILLOS (Patrimonio vs Flujo + Bolsillos + Movimientos) ──────── */}
      {activePillar === 'pockets' && (
        <div className="space-y-5">
          {/* Bloque A: ¿Qué tiene el negocio hoy? vs ¿Cómo te fue en el período? */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Patrimonio Acumulado (7 cols) */}
            <div className="lg:col-span-7 rounded-3xl bg-white border border-stone-200/90 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-black text-stone-900 block">
                    ¿Qué tiene el negocio hoy? (Saldos acumulados)
                  </span>
                  <span className="text-[11px] text-stone-500">
                    Tu plata real disponible hoy, lo que te deben en apps/fiados y tus deudas activas.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOpeningModal(true)}
                  className="text-[11px] font-bold text-stone-500 hover:text-stone-900 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Saldo Inicial
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3">
                  <span className="text-[9px] font-black uppercase text-emerald-800 block">Plata Disponible</span>
                  <span className="text-lg font-black text-emerald-700 tabular-nums block mt-0.5">
                    {metrics.cashOnHand < 0 ? '-' : ''}$ {Math.abs(metrics.cashOnHand).toLocaleString('es-CO')}
                  </span>
                  <span className="text-[10px] text-emerald-900/70">{accounts.length} bolsillo(s) hoy</span>
                </div>

                <div className="rounded-2xl bg-orange-50/60 border border-orange-200/80 p-3">
                  <span className="text-[9px] font-black uppercase text-orange-800 block">Por Cobrar Apps</span>
                  <span className="text-lg font-black text-orange-700 tabular-nums block mt-0.5">
                    $ {totalPlatformsGross.toLocaleString('es-CO')}
                  </span>
                  <span className="text-[10px] text-orange-900/70">
                    ~${totalPlatformsEstNet.toLocaleString('es-CO')} neto est.
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setActivePillar('receivables')}
                  className="text-left rounded-2xl bg-amber-50/60 border border-amber-200/80 p-3 hover:border-amber-400 transition-colors cursor-pointer"
                >
                  <span className="text-[9px] font-black uppercase text-amber-800 block">Fiados en la Calle</span>
                  <span className="text-lg font-black text-amber-700 tabular-nums block mt-0.5">
                    $ {metrics.totalReceivables.toLocaleString('es-CO')}
                  </span>
                  <span className="text-[10px] text-amber-900/70">{metrics.receivablesCount} cuenta(s) →</span>
                </button>

                <div className="rounded-2xl overflow-hidden">
                  <FinanceDebtKpi
                    summary={debtSummary}
                    loading={financingLoading}
                    error={financingError}
                    onRefresh={refreshLoans}
                    onViewLoans={() => setActivePillar('loans')}
                  />
                </div>
              </div>
            </div>

            {/* Flujo del Período (5 cols) */}
            <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/90 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-black text-stone-900 block">
                    ¿Cómo te fue en {dateRange.label}?
                  </span>
                  <span className="text-[11px] text-stone-500">
                    Dinero cobrado menos gastos registrados en este período.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => { setActivePillar('operations'); setOpsSubTab('pnl'); }}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer shrink-0"
                >
                  Ver Ganancias →
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-3">
                  <span className="text-[9px] font-black uppercase text-stone-500 block">Entró Cobrado</span>
                  <span className="text-base font-black text-stone-900 tabular-nums block mt-0.5">
                    $ {periodFilteredData.collectedSales.toLocaleString('es-CO')}
                  </span>
                  <span className="text-[10px] text-stone-400">Ventas pagadas</span>
                </div>

                <div className="rounded-2xl bg-rose-50/50 border border-rose-200/70 p-3">
                  <span className="text-[9px] font-black uppercase text-rose-700 block">Gastos</span>
                  <span className="text-base font-black text-rose-700 tabular-nums block mt-0.5">
                    $ {periodFilteredData.totalExpenses.toLocaleString('es-CO')}
                  </span>
                  <span className="text-[10px] text-rose-700/70">{periodFilteredData.filteredExpenses.length} egresos</span>
                </div>

                <div className={`rounded-2xl border p-3 ${
                  periodFilteredData.netProfit >= 0
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : 'bg-rose-50 border-rose-200'
                }`}>
                  <span className="text-[9px] font-black uppercase text-stone-600 block">Balance</span>
                  <span className={`text-base font-black tabular-nums block mt-0.5 ${
                    periodFilteredData.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
                  }`}>
                    {periodFilteredData.netProfit < 0 ? '-' : ''}$ {Math.abs(periodFilteredData.netProfit).toLocaleString('es-CO')}
                  </span>
                  <span className="text-[10px] text-stone-500">
                    {periodFilteredData.netProfit >= 0 ? 'Superávit' : 'Déficit'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bolsillos Líquidos + Bolsillos en Tránsito de Plataformas */}
          <FinancePocketsGrid
            accounts={accounts}
            cashOnHand={metrics.cashOnHand}
            platformPockets={platformPockets}
            onOpenPlatforms={() => {
              window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { pageId: 'platforms', tab: 'batches' } }));
            }}
            onNewPocket={() => { setAccountToEdit(null); setShowAccountModal(true); }}
            onEditPocket={(acc) => { setAccountToEdit(acc); setShowAccountModal(true); }}
            onDeletePocket={(id) => {
              if (financingError || financingLoading) { toast.error('Espera a que se carguen los préstamos antes de eliminar un bolsillo.'); return; }
              if (loans.some(l => l.account_id === id || l.payments.some(p => p.account_id === id))) {
                toast.error('Este bolsillo tiene préstamos o abonos registrados. Conserva el bolsillo para mantener su historial.'); return;
              }
              deleteAccount(id);
            }}
            onCountCash={(acc) => {
              const cashAcc = acc && acc.type === 'cash'
                ? acc
                : (accounts.find(a => a.type === 'cash') || accounts[0]);
              setCashCountTargetAccount(cashAcc || null);
              setShowCashCountModal(true);
            }}
          />

          {/* Bloque Inferior: Últimos Movimientos de Caja + Resumen Patrimonial & Distribución */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Últimos 7 Movimientos del Libro Mayor (7 cols) */}
            <div className="lg:col-span-7 rounded-3xl bg-white border border-stone-200/90 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-stone-900">Últimos Movimientos de Caja</h3>
                  <p className="text-[11px] text-stone-500">
                    Entradas, recaudos, transferencias y gastos recientes en tus bolsillos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setActivePillar('operations'); setOpsSubTab('ledger'); }}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer shrink-0"
                >
                  Ver todo el historial ({ledger.length}) →
                </button>
              </div>

              {(ledger || []).length === 0 ? (
                <p className="text-xs text-stone-400 py-6 text-center">
                  Aún no hay movimientos registrados en tus bolsillos.
                </p>
              ) : (
                <div className="divide-y divide-stone-100">
                  {(ledger || []).slice(0, 7).map((entry, idx) => {
                    const isCredit = entry.type === 'credit';
                    const dt = entry.timestamp ? new Date(entry.timestamp) : null;
                    return (
                      <div key={entry.id || idx} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-stone-800 truncate">
                            {entry.concept || entry.category || 'Movimiento'}
                          </p>
                          <p className="text-[10px] text-stone-400">
                            {entry.accountName || 'Cuenta'} · {entry.category || 'General'}
                            {dt ? ` · ${dt.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} ${dt.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true })}` : ''}
                          </p>
                        </div>
                        <span className={`font-black tabular-nums shrink-0 ${isCredit ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {isCredit ? '+' : '-'}$ {Math.abs(Number(entry.amount || 0)).toLocaleString('es-CO')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Distribución de tu Plata (Líquido + Apps + Fiados) + Patrimonio Neto Real (5 cols) */}
            <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/90 p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div>
                  <h3 className="text-xs font-black text-stone-900">¿Dónde está tu plata hoy?</h3>
                  <p className="text-[11px] text-stone-500">
                    Distribución real entre bolsillos líquidos, plataformas en tránsito y fiados.
                  </p>
                </div>

                {(() => {
                  const items = [
                    ...accounts.map(acc => ({
                      id: acc.id,
                      label: acc.name,
                      amount: Math.max(0, Number(acc.balance || 0)),
                      barCls:
                        acc.type === 'cash'
                          ? 'bg-emerald-500'
                          : acc.name.toLowerCase().includes('daviplata')
                            ? 'bg-rose-500'
                            : 'bg-violet-500',
                    })),
                    {
                      id: '__platforms_transit__',
                      label: '🛵 Plataformas (En Tránsito)',
                      amount: Math.max(0, Number(totalPlatformsEstNet || 0)),
                      barCls: 'bg-orange-500',
                    },
                    {
                      id: '__fiados__',
                      label: '🤝 Fiados en la Calle (Cartera)',
                      amount: Math.max(0, Number(metrics.totalReceivables || 0)),
                      barCls: 'bg-amber-500',
                    },
                  ];
                  const grandAssetTotal = items.reduce((s, it) => s + it.amount, 0);

                  return (
                    <div className="space-y-2.5">
                      {items.map(it => {
                        const pct = grandAssetTotal > 0 ? Math.round((it.amount / grandAssetTotal) * 100) : 0;
                        return (
                          <div key={it.id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-stone-700 truncate">{it.label}</span>
                              <span className="font-black text-stone-900 tabular-nums">
                                $ {it.amount.toLocaleString('es-CO')}{' '}
                                <span className="text-[10px] font-semibold text-stone-400">({pct}%)</span>
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-stone-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${it.barCls}`}
                                style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {(() => {
                const netWorth =
                  Number(metrics.cashOnHand || 0) +
                  Number(totalPlatformsEstNet || 0) +
                  Number(metrics.totalReceivables || 0) -
                  Number(debtSummary?.total || 0);
                return (
                  <div className="rounded-2xl bg-stone-900 text-white p-4 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-white/60 block">
                      Patrimonio Operativo Neto Estimado
                    </span>
                    <p className="text-xl font-black text-emerald-300 tabular-nums">
                      {netWorth < 0 ? '-' : ''}$ {Math.abs(netWorth).toLocaleString('es-CO')}
                    </p>
                    <p className="text-[10px] text-white/65 leading-snug">
                      Plata disponible + Apps por cobrar + Fiados − Deudas de préstamos.
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ─── PILAR 2: VENTAS, GASTOS Y GANANCIAS (4 Cards KPI clicables) ────── */}
      {activePillar === 'operations' && (() => {
        const pendingSales = Math.max(0, periodFilteredData.grossSales - periodFilteredData.collectedSales);
        const netRes = periodFilteredData.netProfit;
        const opsCards = [
          {
            id: 'income',
            title: 'Ingresos y Ventas',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
            value: `$ ${periodFilteredData.grossSales.toLocaleString('es-CO')}`,
            valueCls: 'text-stone-900',
            sub: `Cobrado: $${periodFilteredData.collectedSales.toLocaleString('es-CO')} · Pend: $${pendingSales.toLocaleString('es-CO')}`,
            helper: 'Todo lo que vendiste en el período y cuánto ya entró.',
          },
          {
            id: 'expenses',
            title: 'Gastos y Egresos',
            icon: <ArrowDownRight className="w-4 h-4 text-rose-600" />,
            value: `-$ ${periodFilteredData.totalExpenses.toLocaleString('es-CO')}`,
            valueCls: 'text-rose-700',
            sub: `${periodFilteredData.filteredExpenses.length} egreso(s) asentados`,
            helper: 'Compras, nómina, servicios y gastos de plataformas.',
          },
          {
            id: 'pnl',
            title: 'Ganancias y Pérdidas',
            icon: <BarChart3 className="w-4 h-4 text-teal-600" />,
            value: `${netRes < 0 ? '-' : ''}$ ${Math.abs(netRes).toLocaleString('es-CO')}`,
            valueCls: netRes >= 0 ? 'text-emerald-700' : 'text-rose-700',
            sub: netRes >= 0 ? 'Superávit de caja en el período' : 'Déficit de caja en el período',
            helper: 'Resumen ejecutivo: dinero cobrado menos gastos.',
          },
          {
            id: 'ledger',
            title: 'Historial de Movimientos',
            icon: <FileText className="w-4 h-4 text-stone-500" />,
            value: `${periodFilteredData.filteredLedger.length} eventos`,
            valueCls: 'text-stone-900',
            sub: `Libro mayor · ${dateRange.label}`,
            helper: 'Bitácora exacta de cada peso que entró o salió.',
          },
        ];

        return (
          <div className="space-y-5">
            {/* 4 Cards KPI Clicables */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {opsCards.map(card => {
                const isActive = opsSubTab === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setOpsSubTab(card.id)}
                    className={`text-left rounded-3xl p-4 border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      isActive
                        ? 'bg-white border-stone-900 ring-2 ring-stone-900/10 shadow-sm'
                        : 'bg-white/80 border-stone-200/90 hover:border-stone-400 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-stone-600 inline-flex items-center gap-1.5">
                        {card.icon}
                        {card.title}
                      </span>
                      {isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-stone-900 text-white text-[9px] font-black uppercase">
                          Viendo
                        </span>
                      )}
                    </div>

                    <div>
                      <p className={`text-xl font-black tabular-nums ${card.valueCls}`}>
                        {card.value}
                      </p>
                      <p className="text-[11px] font-bold text-stone-600 mt-0.5 truncate">
                        {card.sub}
                      </p>
                    </div>

                    <p className="text-[10px] text-stone-400 leading-snug border-t border-stone-100 pt-2">
                      {card.helper}
                    </p>
                  </button>
                );
              })}
            </div>

            {opsSubTab === 'income' && (
              <FinanceIncomeTab
                orders={periodFilteredData.validOrders.filter(o => !discardedOrderIds.has(o.id))}
                periodLabel={dateRange.label}
                deliveryPlatforms={deliveryPlatforms}
              />
            )}

            {opsSubTab === 'expenses' && (
              <FinanceExpensesTab
                expenses={periodFilteredData.filteredExpenses || expenses}
                accounts={accounts}
                onOpenExpenseModal={() => setShowExpenseModal(true)}
                onEditExpense={expense => {
                  if (expense.source === 'financing') { toast.error('Este movimiento pertenece al historial de préstamos y abonos. Consúltalo en Préstamos & Aportes.'); return; }
                  setSelectedEditExpense(expense);
                }}
                periodLabel={dateRange.label}
              />
            )}

            {opsSubTab === 'pnl' && (
              <FinanceProfitLossTab
                metrics={{
                  ...metrics,
                  grossSalesMonth: periodFilteredData.grossSales,
                  collectedSalesMonth: periodFilteredData.collectedSales,
                  totalExpensesMonth: periodFilteredData.totalExpenses,
                  interestExpensesMonth: periodFilteredData.interestExpenses,
                  netProfitMonth: periodFilteredData.netProfit
                }}
                expenses={periodFilteredData.filteredExpenses || []}
                periodLabel={dateRange.label}
              />
            )}

            {opsSubTab === 'ledger' && (
              <FinanceLedgerTab
                ledger={periodFilteredData.filteredLedger}
                accounts={accounts}
              />
            )}
          </div>
        );
      })()}

      {/* ─── PILAR 3: CARTERA POR COBRAR ─────────────────────────────────────── */}
      {activePillar === 'receivables' && (
        <FinanceReceivablesTab
          receivableView={receivableView}
          setReceivableView={setReceivableView}
          activeReceivables={activeReceivables}
          discardedReceivables={discardedReceivables}
          agingBreakdown={metrics.agingBreakdown}
          vipPlans={vipPlans}
          totalPlatformsGross={totalPlatformsGross}
          totalPlatformsEstNet={totalPlatformsEstNet}
          onOpenPlatforms={() => {
            window.dispatchEvent(
              new CustomEvent('aluna:navigate', { detail: { page: 'platforms', tab: 'batches' } })
            );
          }}
          onSelectReceivable={setSelectedReceivable}
          onDiscardReceivable={discardReceivable}
          onRestoreReceivable={restoreReceivable}
          onEditReceivable={setSelectedEditReceivable}
        />
      )}

      {/* ─── PILAR 4: PRÉSTAMOS & APORTES ────────────────────────────────────── */}
      {activePillar === 'loans' && (
        <FinanceLoansTab
          loans={loans}
          accounts={accounts}
          locations={locations || []}
          activeLocationId={activeLocationId}
          loading={financingLoading}
          error={financingError}
          onRefresh={refreshLoans}
          onRecord={recordLoan}
          onRepay={repayLoan}
        />
      )}

      {/* ─── MODALES ────────────────────────────────────────────────────────── */}
      <OpeningBalanceModal
        isOpen={showOpeningModal}
        onClose={() => setShowOpeningModal(false)}
        accounts={accounts}
        onSave={setInitialBalance}
      />

      <RecordExpenseModal
        isOpen={showExpenseModal}
        onClose={() => setShowExpenseModal(false)}
        accounts={accounts}
        onSave={recordExpense}
        onInventoryUpdated={refreshAll}
      />

      <TransferFundsModal
        isOpen={showTransferModal}
        onClose={() => setShowTransferModal(false)}
        accounts={accounts}
        onSave={transferBetweenAccounts}
      />

      <AccountModal
        isOpen={showAccountModal}
        onClose={() => { setShowAccountModal(false); setAccountToEdit(null); }}
        onSave={handleSaveAccount}
        accountToEdit={accountToEdit}
      />

      <CashCountModal
        isOpen={showCashCountModal}
        onClose={() => { setShowCashCountModal(false); setCashCountTargetAccount(null); }}
        accountName={cashCountTargetAccount?.name || 'Gaveta Física (Efectivo)'}
        currentBalance={Number(cashCountTargetAccount?.balance || 0)}
        onApply={async (countedTotal, _pieces, note) => {
          await applyCashCountAdjustment({
            accountId: cashCountTargetAccount?.id || accounts[0]?.id,
            countedTotal,
            currentBalance: Number(cashCountTargetAccount?.balance || 0),
            note,
          });
        }}
      />


      {selectedEditExpense && (
        <EditExpenseModal
          isOpen={Boolean(selectedEditExpense)}
          onClose={() => setSelectedEditExpense(null)}
          expense={selectedEditExpense}
          accounts={accounts}
          onSave={updateExpense}
          onDelete={deleteExpense}
        />
      )}

      {selectedEditReceivable && (
        <EditReceivableModal
          isOpen={Boolean(selectedEditReceivable)}
          onClose={() => setSelectedEditReceivable(null)}
          receivable={selectedEditReceivable}
          onSave={handleSaveReceivable}
        />
      )}

      {selectedReceivable && (
        <SettleReceivableModal
          isOpen={Boolean(selectedReceivable)}
          onClose={() => setSelectedReceivable(null)}
          receivable={selectedReceivable}
          accounts={accounts}
          onSave={settleReceivable}
        />
      )}
    </div>
  );
}
