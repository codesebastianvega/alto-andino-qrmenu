import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../config/supabase';
import { formatCOP } from '../../utils/money';
import { toast } from '../Toast';
import { syncCollectionToFinancials } from '../../utils/customerSync';
import {
  PLAN_MODES,
  getPlanMode,
  normalizePhoneDigits,
  getNextBillingDueDate,
} from '../../utils/mealPlans';
import {
  X,
  Calendar,
  TrendingUp,
  Wallet,
  Receipt,
  CheckCircle2,
  Clock,
  DollarSign,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

export default function VipAccountStatementModal({
  open,
  onClose,
  plan,
  brandId,
  allProducts = [],
  onPaymentRecorded = null,
}) {
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState([]);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'pending' | 'month'

  // Inline Abono / Saldar Deuda
  const [showPayBox, setShowPayBox] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Nequi / Bre-B');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const productsById = useMemo(() => {
    const map = {};
    (allProducts || []).forEach(p => {
      if (p?.id) map[p.id] = p;
    });
    return map;
  }, [allProducts]);

  const loadStatement = useCallback(async () => {
    if (!open || !brandId || !plan) return;
    setLoading(true);
    try {
      const phone10 = normalizePhoneDigits(plan.customer_phone);
      const codeUpper = String(plan.code || '').trim().toUpperCase();

      const queries = [];
      if (phone10.length >= 10) {
        queries.push(
          supabase
            .from('orders')
            .select(`
              id, created_at, status, total_amount, paid_amount, discount_amount, discount_reason,
              payment_status, payment_method, delivery_fee, delivery_notes,
              order_items (
                id, product_id, quantity, unit_price,
                products ( id, name, price, cost )
              )
            `)
            .eq('brand_id', brandId)
            .neq('status', 'cancelled')
            .ilike('customer_phone', `%${phone10}%`)
            .order('created_at', { ascending: false })
            .limit(120)
        );
      }
      if (codeUpper) {
        queries.push(
          supabase
            .from('orders')
            .select(`
              id, created_at, status, total_amount, paid_amount, discount_amount, discount_reason,
              payment_status, payment_method, delivery_fee, delivery_notes,
              order_items (
                id, product_id, quantity, unit_price,
                products ( id, name, price, cost )
              )
            `)
            .eq('brand_id', brandId)
            .neq('status', 'cancelled')
            .ilike('discount_reason', `%${codeUpper}%`)
            .order('created_at', { ascending: false })
            .limit(120)
        );
      }

      const results = await Promise.all(queries);
      const mergedMap = new Map();
      results.forEach(res => {
        if (!res.error && Array.isArray(res.data)) {
          res.data.forEach(o => {
            if (!mergedMap.has(o.id)) mergedMap.set(o.id, o);
          });
        }
      });

      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      setOrders(merged);
    } catch (err) {
      console.error('Error cargando estado de cuenta VIP:', err);
      toast.error('No se pudo cargar el historial del cliente.');
    } finally {
      setLoading(false);
    }
  }, [open, brandId, plan]);

  useEffect(() => {
    if (open) {
      setShowPayBox(false);
      setPayNotes('');
      loadStatement();
    }
  }, [open, loadStatement]);

  const enrichedOrders = useMemo(() => {
    return (orders || []).map(ord => {
      const items = Array.isArray(ord.order_items) ? ord.order_items : [];
      let regularSum = 0;
      let costSum = 0;
      let missingCostCount = 0;

      const parsedItems = items.map(it => {
        const qty = Math.max(1, Number(it.quantity) || 1);
        const prod = it.products || (it.product_id ? productsById[it.product_id] : null);
        const regUnit = Number(prod?.price ?? it.unit_price ?? 0);
        const costUnit = Number(prod?.cost ?? productsById[it.product_id]?.cost ?? 0);
        if (costUnit <= 0) missingCostCount += 1;
        regularSum += regUnit * qty;
        costSum += costUnit * qty;
        return {
          id: it.id,
          name: prod?.name || 'Producto',
          qty,
          regUnit,
          chargedUnit: Number(it.unit_price) || regUnit,
          costUnit,
        };
      });

      const deliveryFee = Number(ord.delivery_fee) || 0;
      const chargedTotal = Number(ord.total_amount) || 0;
      const paidAmount = Number(ord.paid_amount) || 0;
      const isFiadoFlag =
        ord.payment_status === 'pending' ||
        String(ord.payment_method || '').toLowerCase().includes('fiado') ||
        String(ord.delivery_notes || '').toLowerCase().includes('fiado');
      const pendingDebt = isFiadoFlag ? Math.max(0, chargedTotal - paidAmount) : 0;

      // Ingreso neto de comida (sin contar tarifa de domicilio que se paga al domiciliario)
      const foodRevenue = Math.max(0, chargedTotal - deliveryFee);
      const netProfit = foodRevenue - costSum;
      const regularWithDelivery = regularSum > 0 ? regularSum + deliveryFee : chargedTotal;
      const clientSavings = Math.max(
        Number(ord.discount_amount) || 0,
        Math.max(0, regularWithDelivery - chargedTotal)
      );

      return {
        ...ord,
        parsedItems,
        regularSum: regularSum > 0 ? regularSum : foodRevenue,
        foodRevenue,
        costSum,
        missingCostCount,
        netProfit,
        clientSavings,
        pendingDebt,
        isPending: pendingDebt > 0,
      };
    });
  }, [orders, productsById]);

  const metrics = useMemo(() => {
    const now = new Date();
    const m = now.getMonth();
    const y = now.getFullYear();

    let totalDebt = 0;
    let monthBilled = 0;
    let monthCost = 0;
    let monthNetProfit = 0;
    let monthSavings = 0;
    let monthCount = 0;
    let totalBilled = 0;
    let totalNetProfit = 0;

    enrichedOrders.forEach(o => {
      totalDebt += o.pendingDebt;
      totalBilled += o.foodRevenue;
      totalNetProfit += o.netProfit;

      const d = new Date(o.created_at);
      if (d.getMonth() === m && d.getFullYear() === y) {
        monthCount += 1;
        monthBilled += o.foodRevenue;
        monthCost += o.costSum;
        monthNetProfit += o.netProfit;
        monthSavings += o.clientSavings;
      }
    });

    const fiadoLimit = Math.max(0, Number(plan?.fiado_limit) || 0);
    const remainingCredit = fiadoLimit > 0 ? Math.max(0, fiadoLimit - totalDebt) : null;
    const overLimitBy = fiadoLimit > 0 && totalDebt > fiadoLimit ? totalDebt - fiadoLimit : 0;

    return {
      totalDebt,
      fiadoLimit,
      remainingCredit,
      overLimitBy,
      monthBilled,
      monthCost,
      monthNetProfit,
      monthSavings,
      monthCount,
      totalBilled,
      totalNetProfit,
      totalCount: enrichedOrders.length,
      monthMarginPct: monthBilled > 0 ? Math.round((monthNetProfit / monthBilled) * 100) : 0,
      marginPct: totalBilled > 0 ? Math.round((totalNetProfit / totalBilled) * 100) : 0,
    };
  }, [enrichedOrders, plan]);

  const filteredOrders = useMemo(() => {
    if (filterMode === 'pending') return enrichedOrders.filter(o => o.isPending);
    if (filterMode === 'month') {
      const now = new Date();
      return enrichedOrders.filter(o => {
        const d = new Date(o.created_at);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      });
    }
    return enrichedOrders;
  }, [enrichedOrders, filterMode]);

  const tableTotals = useMemo(() => {
    return filteredOrders.reduce(
      (acc, o) => ({
        regular: acc.regular + (o.regularSum || 0),
        savings: acc.savings + (o.clientSavings || 0),
        charged: acc.charged + (o.foodRevenue || 0),
        cost: acc.cost + (o.costSum || 0),
        profit: acc.profit + (o.netProfit || 0),
        debt: acc.debt + (o.pendingDebt || 0),
      }),
      { regular: 0, savings: 0, charged: 0, cost: 0, profit: 0, debt: 0 }
    );
  }, [filteredOrders]);

  const billingInfo = useMemo(() => getNextBillingDueDate(plan), [plan]);
  const planMode = getPlanMode(plan);

  const handleOpenPayBox = () => {
    setPayAmount(String(metrics.totalDebt || 0));
    setShowPayBox(true);
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    const amount = Math.max(0, Number(String(payAmount || '').replace(/\D/g, '')));
    if (amount <= 0) {
      toast.error('Ingresa un monto válido para abonar.');
      return;
    }

    setSubmittingPay(true);
    try {
      // Aplicar abono FIFO (pedidos fiados más antiguos primero)
      const unpaidOrders = [...enrichedOrders]
        .filter(o => o.pendingDebt > 0)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

      let remainingToApply = amount;
      const updates = [];

      for (const ord of unpaidOrders) {
        if (remainingToApply <= 0) break;
        const applyHere = Math.min(remainingToApply, ord.pendingDebt);
        const nextPaid = (Number(ord.paid_amount) || 0) + applyHere;
        const fullyPaid = nextPaid >= (Number(ord.total_amount) || 0);

        updates.push(
          supabase
            .from('orders')
            .update({
              paid_amount: nextPaid,
              payment_status: fullyPaid ? 'paid' : 'pending',
            })
            .eq('id', ord.id)
        );

        remainingToApply -= applyHere;
      }

      await Promise.all(updates);

      await syncCollectionToFinancials({
        brandId,
        customerName: plan.customer_name || 'Cliente VIP',
        amount,
        paymentMethod: payMethod,
        notes: payNotes.trim() || `Abono cuenta VIP ${plan.code || ''}`.trim(),
      });

      toast.success(`✅ Abono de ${formatCOP(amount)} registrado y sincronizado con Finanzas.`);
      setShowPayBox(false);
      setPayNotes('');
      await loadStatement();
      if (typeof onPaymentRecorded === 'function') {
        onPaymentRecorded();
      }
    } catch (err) {
      console.error('Error registrando abono VIP:', err);
      toast.error('No se pudo registrar el abono.');
    } finally {
      setSubmittingPay(false);
    }
  };

  if (!open || !plan) return null;

  return (
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-white rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-stone-200"
      >
        {/* Cabecera Admin */}
        <div className="px-5 py-4 bg-stone-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                🔒 Solo Admin · Estado de Cuenta & Rentabilidad
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/10 font-mono text-[11px] font-bold text-white/90">
                {plan.code}
              </span>
              {(planMode === PLAN_MODES.FIADO_TOPE || planMode === PLAN_MODES.FIADO_MARGIN_FLOOR) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-200 text-[10px] font-bold">
                  <Calendar className="w-3 h-3" />
                  Corte {billingInfo.shortLabel}: {billingInfo.formattedDate}
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-black mt-1 truncate">
              {plan.customer_name}{' '}
              <span className="text-xs font-mono font-normal text-white/60">
                · {plan.customer_phone || 'Sin teléfono'}
              </span>
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadStatement}
              title="Recargar historial"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cuerpo Scrolleable */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-stone-50/70">
          {/* 4 KPIs Financieros Reales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* KPI 1: Deuda Actual */}
            <div className={`rounded-2xl p-4 border bg-white ${
              metrics.totalDebt > 0 ? 'border-rose-200' : 'border-stone-200'
            }`}>
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-400">
                <span>Deuda Fiada Actual</span>
                <Wallet className={`w-3.5 h-3.5 ${metrics.totalDebt > 0 ? 'text-rose-500' : 'text-emerald-600'}`} />
              </div>
              <p className={`text-xl font-black mt-1 tabular-nums ${
                metrics.totalDebt > 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}>
                {formatCOP(metrics.totalDebt)}
              </p>
              <div className="mt-1.5">
                {metrics.totalDebt > 0 ? (
                  <button
                    type="button"
                    onClick={handleOpenPayBox}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <DollarSign className="w-3 h-3" />
                    Registrar Abono / Saldar
                  </button>
                ) : (
                  <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Al día (Sin deuda)
                  </span>
                )}
              </div>
            </div>

            {/* KPI 2: Cupo Restante + Corte */}
            <div className="rounded-2xl p-4 border border-stone-200 bg-white">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-400">
                <span>Cupo & Próximo Corte</span>
                <Calendar className="w-3.5 h-3.5 text-amber-600" />
              </div>
              {metrics.fiadoLimit > 0 ? (
                <>
                  <p className={`text-xl font-black mt-1 tabular-nums ${
                    metrics.overLimitBy > 0 ? 'text-rose-600' : 'text-stone-900'
                  }`}>
                    {metrics.overLimitBy > 0
                      ? `-${formatCOP(metrics.overLimitBy)}`
                      : formatCOP(metrics.remainingCredit)}
                  </p>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    {metrics.overLimitBy > 0
                      ? `Sobrepasa el tope de ${formatCOP(metrics.fiadoLimit)}`
                      : `Disponible de ${formatCOP(metrics.fiadoLimit)}`}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xl font-black mt-1 text-stone-900">Sin tope</p>
                  <p className="text-[11px] text-stone-500 mt-0.5">Cupo abierto de confianza</p>
                </>
              )}
              <p className="text-[10px] font-bold text-amber-800 mt-1">
                📅 {billingInfo.shortLabel} · Corte: {billingInfo.formattedDate}
              </p>
            </div>

            {/* KPI 3: Facturado este mes + Ahorro cliente */}
            <div className="rounded-2xl p-4 border border-stone-200 bg-white">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-400">
                <span>Consumo este Mes</span>
                <Receipt className="w-3.5 h-3.5 text-stone-500" />
              </div>
              <p className="text-xl font-black mt-1 text-stone-900 tabular-nums">
                {formatCOP(metrics.monthBilled)}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {metrics.monthCount} pedido(s) este mes
              </p>
              {metrics.monthSavings > 0 && (
                <p className="text-[10px] font-bold text-emerald-700 mt-1">
                  🎁 Cliente ahorró {formatCOP(metrics.monthSavings)} este mes
                </p>
              )}
            </div>

            {/* KPI 4: Ganancia sobre Insumos (Este mes + Histórico claro) */}
            <div className="rounded-2xl p-4 border border-emerald-200 bg-emerald-50/70">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-800">
                <span>Ganancia Insumos (Mes)</span>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
              </div>
              <p className={`text-xl font-black mt-1 tabular-nums ${
                metrics.monthNetProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
              }`}>
                {metrics.monthNetProfit >= 0 ? '+' : ''}{formatCOP(metrics.monthNetProfit)}
              </p>
              <p className="text-[11px] text-emerald-900/85 mt-0.5">
                Margen {metrics.monthMarginPct}% este mes · Histórica ({metrics.totalCount} ped.):{' '}
                <strong>{metrics.totalNetProfit >= 0 ? '+' : ''}{formatCOP(metrics.totalNetProfit)}</strong>
              </p>
              <p className="text-[10px] text-emerald-800/75 mt-1">
                Cobrado − costo de receta (antes de arriendo/nómina)
              </p>
            </div>
          </div>

          {/* Panel inline de Registrar Abono */}
          {showPayBox && (
            <form
              onSubmit={handleRecordPayment}
              className="rounded-2xl bg-emerald-50 border border-emerald-300 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-950 flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4 text-emerald-700" />
                  Registrar Abono / Pago de {plan.customer_name}
                </h4>
                <button
                  type="button"
                  onClick={() => setShowPayBox(false)}
                  className="text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-emerald-900 mb-1">
                    Monto Recibido ($)
                  </label>
                  <input
                    type="number"
                    min="1000"
                    step="500"
                    required
                    value={payAmount}
                    onChange={e => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-sm font-black text-stone-900"
                  />
                  <div className="flex gap-1.5 mt-1">
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(Math.round(metrics.totalDebt / 2)))}
                      className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800 cursor-pointer"
                    >
                      50% ({formatCOP(Math.round(metrics.totalDebt / 2))})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(metrics.totalDebt))}
                      className="px-2 py-0.5 rounded bg-emerald-700 text-[10px] font-bold text-white cursor-pointer"
                    >
                      Saldar Todo
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-emerald-900 mb-1">
                    ¿A qué bolsillo entra el dinero?
                  </label>
                  <select
                    value={payMethod}
                    onChange={e => setPayMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-bold text-stone-900"
                  >
                    <option value="Nequi / Bre-B">📱 Nequi / Bre-B</option>
                    <option value="Efectivo">💵 Efectivo (Gaveta)</option>
                    <option value="Daviplata">📲 Daviplata</option>
                    <option value="Transferencia">🏦 Transferencia / Banco</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-emerald-900 mb-1">
                    Nota (Opcional)
                  </label>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={e => setPayNotes(e.target.value)}
                    placeholder="Ej: Pago quincena 15 Dic"
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-semibold text-stone-800"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs cursor-pointer transition-colors disabled:opacity-50"
                >
                  {submittingPay ? 'Guardando...' : '✓ Confirmar Abono y Sincronizar con Finanzas'}
                </button>
              </div>
            </form>
          )}

          {/* Filtros de tabla */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-stone-600">
              Detalle de Pedidos ({filteredOrders.length})
            </h4>
            <div className="inline-flex p-0.5 rounded-xl bg-stone-200/70 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-all ${
                  filterMode === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                }`}
              >
                Todos ({enrichedOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('pending')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-all ${
                  filterMode === 'pending' ? 'bg-white text-rose-700 shadow-2xs' : 'text-stone-600'
                }`}
              >
                Pendientes ({enrichedOrders.filter(o => o.isPending).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('month')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-all ${
                  filterMode === 'month' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                }`}
              >
                Este Mes ({metrics.monthCount})
              </button>
            </div>
          </div>

          {/* Ayuda de lectura de columnas */}
          <div className="rounded-xl bg-white border border-stone-200/80 px-3 py-2 text-[11px] text-stone-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-stone-900">💡 Cómo leer esta tabla:</strong>{' '}
              <strong>Ahorro cliente</strong> = Carta − Cobrado ·{' '}
              <strong>Ganancia insumos</strong> = Cobrado − Costo de receta (lo que queda libre después de ingredientes, antes de gastos fijos).
            </span>
          </div>

          {/* Tabla Cronológica con Rentabilidad Real */}
          <div className="rounded-2xl bg-white border border-stone-200 overflow-hidden">
            {loading ? (
              <div className="py-12 text-center text-xs text-stone-400">
                Cargando historial y costos reales...
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-stone-400">
                No hay pedidos registrados en este filtro para {plan.customer_name}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[10px] font-black uppercase tracking-wider text-stone-500">
                      <th className="py-2.5 px-3">Fecha y Hora</th>
                      <th className="py-2.5 px-3">Qué Pidió</th>
                      <th className="py-2.5 px-3 text-right">Carta</th>
                      <th className="py-2.5 px-3 text-right">Ahorro Cliente</th>
                      <th className="py-2.5 px-3 text-right">Cobrado</th>
                      <th className="py-2.5 px-3 text-right">Costo Receta</th>
                      <th className="py-2.5 px-3 text-right" title="Cobrado menos costo de ingredientes (receta)">Ganancia Insumos</th>
                      <th className="py-2.5 px-3 text-right">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredOrders.map(ord => {
                      const d = new Date(ord.created_at);
                      const dateStr = d.toLocaleDateString('es-CO', {
                        day: 'numeric',
                        month: 'short',
                      });
                      const timeStr = d.toLocaleTimeString('es-CO', {
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                      });
                      const discountPct =
                        ord.regularSum > 0 && ord.clientSavings > 0
                          ? Math.round((ord.clientSavings / ord.regularSum) * 100)
                          : 0;
                      return (
                        <tr key={ord.id} className="hover:bg-stone-50/80 transition-colors">
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="font-bold text-stone-800 block">{dateStr}</span>
                            <span className="text-[10px] text-stone-400 inline-flex items-center gap-0.5">
                              <Clock className="w-2.5 h-2.5" /> {timeStr}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 max-w-[240px]">
                            {ord.parsedItems.length > 0 ? (
                              <div className="space-y-0.5">
                                {ord.parsedItems.map(it => (
                                  <div key={it.id} className="text-stone-700 font-medium truncate">
                                    <span className="font-black text-stone-900">{it.qty}×</span> {it.name}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-stone-400 italic">Pedido sin ítems detallados</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-stone-400 line-through">
                            {formatCOP(ord.regularSum)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            {ord.clientSavings > 0 ? (
                              <div className="inline-flex flex-col items-end">
                                <span className="font-bold text-amber-700">
                                  -{formatCOP(ord.clientSavings)}
                                </span>
                                {discountPct > 0 && (
                                  <span className="text-[10px] text-amber-600/80 font-semibold">
                                    -{discountPct}% desc.
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-stone-300">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-black text-stone-900">
                            {formatCOP(ord.foodRevenue)}
                            {ord.delivery_fee > 0 && (
                              <span className="block text-[10px] font-normal text-stone-400">
                                +{formatCOP(ord.delivery_fee)} env.
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-stone-600">
                            {formatCOP(ord.costSum)}
                            {ord.missingCostCount > 0 && (
                              <span
                                title="Uno o más platos de este pedido no tienen costo de receta registrado"
                                className="inline-flex items-center text-amber-600 ml-1"
                              >
                                <AlertTriangle className="w-3 h-3" />
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md font-black ${
                                ord.netProfit > 0
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {ord.netProfit >= 0 ? '+' : ''}{formatCOP(ord.netProfit)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {ord.isPending ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-black text-[10px]">
                                Debe {formatCOP(ord.pendingDebt)}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                                ✓ Pagado
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-stone-50 border-t-2 border-stone-200 text-xs font-black text-stone-900">
                      <td colSpan={2} className="py-2.5 px-3 uppercase text-[10px] tracking-wider text-stone-500">
                        Totales ({filteredOrders.length} pedidos)
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-stone-400 line-through font-bold">
                        {formatCOP(tableTotals.regular)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">
                        -{formatCOP(tableTotals.savings)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCOP(tableTotals.charged)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-stone-600 font-bold">
                        {formatCOP(tableTotals.cost)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-800">
                        {tableTotals.profit >= 0 ? '+' : ''}{formatCOP(tableTotals.profit)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-rose-700">
                        {tableTotals.debt > 0 ? `Debe ${formatCOP(tableTotals.debt)}` : '✓ Al día'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
