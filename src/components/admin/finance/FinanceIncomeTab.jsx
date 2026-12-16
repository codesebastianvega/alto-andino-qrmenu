import React, { useMemo, useState } from 'react';
import { summarizeIncome } from '../../../utils/financeIncome';
import { resolveOrderItemName } from '../../../utils/formatters';
import {
  parsePlatformOrderTag,
  parseReconcileTag,
  computePlatformEffectiveRate,
} from '../../../utils/deliveryPlatforms';
import { Search, ShoppingBag, Receipt, AlertTriangle, Clock } from 'lucide-react';

const money = value => `$ ${Math.round(Number(value || 0)).toLocaleString('es-CO')}`;

export default function FinanceIncomeTab({
  orders = [],
  periodLabel = 'Este Mes',
  deliveryPlatforms = [],
}) {
  const data = useMemo(() => summarizeIncome(orders), [orders]);
  const [viewMode, setViewMode] = useState('ledger'); // 'ledger' | 'top_dishes'
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'paid' | 'pending'
  const [channelFilter, setChannelFilter] = useState('all'); // 'all' | 'direct' | 'platform'

  const platformById = useMemo(() => {
    const map = {};
    (deliveryPlatforms || []).forEach(p => {
      if (p?.id) map[p.id] = p;
      if (p?.name) map[p.name.toLowerCase()] = p;
    });
    return map;
  }, [deliveryPlatforms]);

  // Enriquecer cada pedido con Carta, Ahorro/Descuento, Comisión Plataforma, Costo Receta y Ganancia Insumos
  const enrichedRows = useMemo(() => {
    return (data.rows || []).map(o => {
      const platTag = parsePlatformOrderTag(o);
      const reconcileTag = parseReconcileTag(o);
      const isPlatform = Boolean(platTag?.platformName || platTag?.platformId);

      let regularSum = 0;
      let costSum = 0;
      let missingCostCount = 0;

      (o.order_items || []).forEach(it => {
        const qty = Number(it.quantity) || 1;
        const regUnit = Number(it.products?.price ?? it.unit_price ?? 0);
        const costUnit = Number(it.products?.cost ?? 0);
        if (costUnit <= 0) missingCostCount += 1;
        regularSum += regUnit * qty;
        costSum += costUnit * qty;
      });

      const deliveryFee = Number(o.delivery_fee) || 0;
      const totalAmount = Number(o.total_amount) || 0;
      const foodGross = Math.max(0, totalAmount - deliveryFee);

      // Si es plataforma (ej. Rappi), descontar comisión real (conciliada) o estimada para no inflar la ganancia
      let platformCommission = 0;
      let netFoodRevenue = foodGross;
      if (isPlatform) {
        if (reconcileTag && Number.isFinite(Number(reconcileTag.realNet))) {
          netFoodRevenue = Math.max(0, Number(reconcileTag.realNet));
          platformCommission = Math.max(0, totalAmount - netFoodRevenue);
        } else if (Number.isFinite(Number(platTag?.estimatedNet)) && Number(platTag.estimatedNet) > 0) {
          netFoodRevenue = Math.max(0, Number(platTag.estimatedNet));
          platformCommission = Math.max(0, totalAmount - netFoodRevenue);
        } else {
          const matchedPlat =
            platformById[platTag?.platformId] ||
            platformById[String(platTag?.platformName || '').toLowerCase()];
          const rate = matchedPlat ? computePlatformEffectiveRate(matchedPlat).effectiveRatePct : 0;
          platformCommission = Math.round(totalAmount * (rate / 100));
          netFoodRevenue = Math.max(0, totalAmount - platformCommission);
        }
      }

      const regularDisplay = regularSum > 0 ? regularSum : foodGross;
      const regularWithDel = regularSum > 0 ? regularSum + deliveryFee : totalAmount;
      const clientSavings = isPlatform
        ? 0
        : Math.max(Number(o.discount_amount) || 0, Math.max(0, regularWithDel - totalAmount));

      const netProfit = netFoodRevenue - costSum;

      // Canal legible
      const originRaw = String(o.origin || '').toLowerCase().trim();
      const channelType = isPlatform
        ? 'platform'
        : originRaw && !['pos', 'manual', 'waiter', 'admin', 'whatsapp', 'mesero', 'caja'].includes(originRaw)
          ? 'web'
          : 'manual';
      const channelLabel = isPlatform
        ? platTag?.platformName || 'Plataforma'
        : channelType === 'web'
          ? 'App Web'
          : 'WhatsApp / POS';

      return {
        ...o,
        _isPlatform: isPlatform,
        _isReconciled: Boolean(reconcileTag),
        _channelType: channelType,
        _channelLabel: channelLabel,
        _regularSum: regularDisplay,
        _clientSavings: clientSavings,
        _platformCommission: platformCommission,
        _netFoodRevenue: netFoodRevenue,
        _costSum: costSum,
        _missingCostCount: missingCostCount,
        _netProfit: netProfit,
      };
    });
  }, [data.rows, platformById]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRows.filter(o => {
      if (statusFilter === 'paid' && o.due > 0) return false;
      if (statusFilter === 'pending' && o.due <= 0) return false;
      if (channelFilter === 'platform' && !o._isPlatform) return false;
      if (channelFilter === 'direct' && o._isPlatform) return false;
      if (!q) return true;
      const hay = `${o.id} ${o.customer_name || ''} ${o.payment_method || ''} ${o._channelLabel} ${(o.order_items || [])
        .map(resolveOrderItemName)
        .join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedRows, search, statusFilter, channelFilter]);

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (acc, o) => ({
        regular: acc.regular + o._regularSum,
        savings: acc.savings + o._clientSavings,
        commission: acc.commission + o._platformCommission,
        netRevenue: acc.netRevenue + o._netFoodRevenue,
        cost: acc.cost + o._costSum,
        profit: acc.profit + o._netProfit,
        due: acc.due + (o.due || 0),
      }),
      { regular: 0, savings: 0, commission: 0, netRevenue: 0, cost: 0, profit: 0, due: 0 }
    );
  }, [filteredRows]);

  const paidCount = useMemo(() => enrichedRows.filter(o => o.due <= 0).length, [enrichedRows]);
  const pendingCount = useMemo(() => enrichedRows.filter(o => o.due > 0).length, [enrichedRows]);
  const platformCount = useMemo(() => enrichedRows.filter(o => o._isPlatform).length, [enrichedRows]);
  const topProductAmount = data.products?.[0]?.amount || 1;
  const totalMarginPct = totals.netRevenue > 0 ? Math.round((totals.profit / totals.netRevenue) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Barra superior: helper de fórmulas + switch de vista */}
      <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600">
        <div className="space-y-0.5">
          <p>
            💡 <strong>Detalle de Ventas y Rentabilidad ({periodLabel}):</strong>{' '}
            <strong>Ganancia insumos</strong> = Cobrado (neto plataforma) − Costo de receta (antes de arriendo/nómina).
          </p>
          <p className="text-[11px] text-stone-500 tabular-nums">
            {filteredRows.length} pedidos en vista · {data.units} unidades vendidas · Margen bruto promedio:{' '}
            <strong className={totalMarginPct >= 35 ? 'text-emerald-700' : 'text-amber-700'}>{totalMarginPct}%</strong>
          </p>
        </div>

        <div className="inline-flex p-0.5 rounded-xl bg-white border border-stone-200 text-[11px] font-black shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('ledger')}
            className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              viewMode === 'ledger' ? 'bg-[#1C2B1E] text-white shadow-2xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Detalle de Ventas ({enrichedRows.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('top_dishes')}
            className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              viewMode === 'top_dishes' ? 'bg-[#1C2B1E] text-white shadow-2xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Top Platos ({data.products.length})</span>
          </button>
        </div>
      </div>

      {viewMode === 'ledger' ? (
        <section className="rounded-3xl bg-white border border-stone-200/90 overflow-hidden">
          {/* Controles: buscador + filtros de canal y estado */}
          <div className="px-5 py-4 border-b border-stone-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar por cliente, plato, #pedido, canal o método..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-medium text-stone-800 outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {platformCount > 0 && (
                <div className="inline-flex p-0.5 rounded-xl bg-stone-100 border border-stone-200 text-[11px] font-bold">
                  {[
                    { id: 'all', label: 'Todos los canales' },
                    { id: 'direct', label: `Directo (${enrichedRows.length - platformCount})` },
                    { id: 'platform', label: `Plataformas (${platformCount})` },
                  ].map(ch => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setChannelFilter(ch.id)}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                        channelFilter === ch.id ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex p-0.5 rounded-xl bg-stone-100 border border-stone-200 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    statusFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Todos ({enrichedRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('paid')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    statusFilter === 'paid' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Pagados ({paidCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('pending')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    statusFilter === 'pending' ? 'bg-white text-rose-700 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Pendientes ({pendingCount})
                </button>
              </div>
            </div>
          </div>

          {/* Tabla Full-Width de Rentabilidad por Pedido */}
          {!filteredRows.length ? (
            <div className="p-10 text-center text-xs text-stone-400">
              No hay pedidos que coincidan con los filtros en este período.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-[10px] font-black uppercase tracking-wider text-stone-500">
                    <th className="py-2.5 px-3">Fecha y Hora</th>
                    <th className="py-2.5 px-3">Cliente / Canal</th>
                    <th className="py-2.5 px-3">Qué Pidió</th>
                    <th className="py-2.5 px-3 text-right">Carta</th>
                    <th className="py-2.5 px-3 text-right">Desc. / Comis.</th>
                    <th className="py-2.5 px-3 text-right">Cobrado</th>
                    <th className="py-2.5 px-3 text-right">Costo Receta</th>
                    <th className="py-2.5 px-3 text-right">Ganancia Insumos</th>
                    <th className="py-2.5 px-3 text-right">Estado / Pago</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredRows.map(o => {
                    const d = new Date(o.created_at);
                    const dateStr = d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
                    const timeStr = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true });
                    const discPct = o._regularSum > 0 && o._clientSavings > 0
                      ? Math.round((o._clientSavings / o._regularSum) * 100)
                      : 0;

                    return (
                      <tr key={o.id} className="hover:bg-stone-50/80 transition-colors">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-bold text-stone-800 block">{dateStr}</span>
                          <span className="text-[10px] text-stone-400 inline-flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" /> {timeStr}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 max-w-[170px]">
                          <span className="font-bold text-stone-900 block truncate">
                            {o.customer_name || 'Cliente'}
                          </span>
                          <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                            o._isPlatform
                              ? 'bg-orange-50 text-orange-700 border border-orange-200'
                              : o._channelType === 'web'
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : 'bg-stone-100 text-stone-600'
                          }`}>
                            {o._isPlatform ? `🛵 ${o._channelLabel}` : o._channelLabel}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 max-w-[230px]">
                          {(o.order_items || []).length > 0 ? (
                            <div className="space-y-0.5">
                              {(o.order_items || []).slice(0, 3).map((it, idx) => (
                                <div key={it.id || idx} className="text-stone-700 font-medium truncate">
                                  <span className="font-black text-stone-900">{it.quantity || 1}×</span>{' '}
                                  {resolveOrderItemName(it)}
                                </div>
                              ))}
                              {(o.order_items || []).length > 3 && (
                                <span className="text-[10px] text-stone-400 font-bold">
                                  +{o.order_items.length - 3} plato(s) más
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-stone-400 italic">Sin detalle</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right tabular-nums text-stone-400 line-through whitespace-nowrap">
                          {money(o._regularSum)}
                        </td>

                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          {o._isPlatform && o._platformCommission > 0 ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="font-bold text-rose-600">-{money(o._platformCommission)}</span>
                              <span className="text-[9px] text-rose-500 font-semibold">
                                {o._isReconciled ? 'Comis. real' : 'Comis. est.'}
                              </span>
                            </div>
                          ) : o._clientSavings > 0 ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="font-bold text-amber-700">-{money(o._clientSavings)}</span>
                              {discPct > 0 && (
                                <span className="text-[9px] text-amber-600 font-semibold">-{discPct}% desc.</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-stone-300">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right tabular-nums font-black text-stone-900 whitespace-nowrap">
                          {money(o._netFoodRevenue)}
                          {Number(o.delivery_fee) > 0 && !o._isPlatform && (
                            <span className="block text-[9px] font-normal text-stone-400">
                              +{money(o.delivery_fee)} env.
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right tabular-nums text-stone-600 whitespace-nowrap">
                          {money(o._costSum)}
                          {o._missingCostCount > 0 && (
                            <span
                              title="Uno o más platos no tienen costo de receta registrado"
                              className="inline-flex items-center text-amber-600 ml-1"
                            >
                              <AlertTriangle className="w-3 h-3" />
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md font-black ${
                              o._netProfit >= 0
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {o._netProfit >= 0 ? '+' : ''}{money(o._netProfit)}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {o.due > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-black text-[10px]">
                              {o._isPlatform ? `Tránsito ${money(o.due)}` : `Debe ${money(o.due)}`}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                              ✓ {String(o.payment_method || 'Pagado').slice(0, 14)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-stone-50 border-t-2 border-stone-200 text-xs font-black text-stone-900 tabular-nums">
                    <td colSpan={3} className="py-3 px-3 uppercase text-[10px] tracking-wider text-stone-500">
                      Totales ({filteredRows.length} pedidos)
                    </td>
                    <td className="py-3 px-3 text-right text-stone-400 line-through font-bold">
                      {money(totals.regular)}
                    </td>
                    <td className="py-3 px-3 text-right text-amber-700">
                      -{money(totals.savings + totals.commission)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {money(totals.netRevenue)}
                    </td>
                    <td className="py-3 px-3 text-right text-stone-600 font-bold">
                      {money(totals.cost)}
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-800">
                      {totals.profit >= 0 ? '+' : ''}{money(totals.profit)}
                      <span className="block text-[9px] font-bold text-emerald-700/80">
                        Margen {totalMarginPct}%
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right text-rose-700">
                      {totals.due > 0 ? `Pend. ${money(totals.due)}` : '✓ Al día'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      ) : (
        /* Vista Top Platos Vendidos */
        <section className="rounded-3xl bg-white border border-stone-200/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-emerald-600" />
                Top Platos Vendidos ({periodLabel})
              </h3>
              <p className="text-[11px] text-stone-500">
                Participación sobre el total de productos vendidos ({money(data.itemTotal)}).
              </p>
            </div>
          </div>

          {!data.products.length ? (
            <div className="p-8 text-center text-xs text-stone-400">
              No hay productos vendidos en este período.
            </div>
          ) : (
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.products.map((p, idx) => {
                const sharePct = data.itemTotal > 0 ? Math.round((p.amount / data.itemTotal) * 100) : 0;
                const barWidth = Math.max(4, Math.round((p.amount / Math.max(1, topProductAmount)) * 100));
                return (
                  <div key={p.key} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-bold text-stone-800 truncate">
                        <span className="text-[10px] font-black text-stone-400 mr-1.5">#{idx + 1}</span>
                        {p.name}
                      </span>
                      <span className="font-black text-stone-900 tabular-nums shrink-0">
                        {money(p.amount)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-stone-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-stone-400 tabular-nums shrink-0 w-24 text-right">
                        {p.quantity} ud(s) · {sharePct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="px-5 py-3 bg-stone-50/80 border-t border-stone-100 text-[11px] text-stone-500 flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>Ajustes (envíos / descuentos): <strong className="text-stone-700">{money(data.adjustments)}</strong></span>
            <span>Total pedidos: <strong className="text-stone-900">{money(data.sold)}</strong></span>
          </div>
        </section>
      )}
    </div>
  );
}
