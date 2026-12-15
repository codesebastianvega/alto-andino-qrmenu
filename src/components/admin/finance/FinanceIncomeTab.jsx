import React, { useMemo, useState } from 'react';
import { summarizeIncome } from '../../../utils/financeIncome';
import { resolveOrderItemName } from '../../../utils/formatters';
import { Search, ShoppingBag, Receipt } from 'lucide-react';

const money = value => `$ ${Math.round(Number(value || 0)).toLocaleString('es-CO')}`;

export default function FinanceIncomeTab({ orders = [], periodLabel = 'Este Mes' }) {
  const data = useMemo(() => summarizeIncome(orders), [orders]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'paid' | 'pending'

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data.rows || []).filter(o => {
      if (statusFilter === 'paid' && o.due > 0) return false;
      if (statusFilter === 'pending' && o.due <= 0) return false;
      if (!q) return true;
      const hay = `${o.id} ${o.customer_name || ''} ${o.payment_method || ''} ${(o.order_items || [])
        .map(resolveOrderItemName)
        .join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data.rows, search, statusFilter]);

  const paidCount = useMemo(() => (data.rows || []).filter(o => o.due <= 0).length, [data.rows]);
  const pendingCount = useMemo(() => (data.rows || []).filter(o => o.due > 0).length, [data.rows]);
  const topProductAmount = data.products?.[0]?.amount || 1;

  return (
    <div className="space-y-4">
      {/* Helper claro */}
      <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        <span>
          💡 <strong>Ingresos y Ventas ({periodLabel}):</strong> Aquí ves qué platos te están trayendo la plata y el detalle pedido por pedido (sin cancelados ni pruebas).
        </span>
        <span className="font-bold text-stone-700 tabular-nums">
          {orders.length} pedidos · {data.units} unidades vendidas
        </span>
      </div>

      {/* Layout 2 columnas: 5 cols Top Platos + 7 cols Detalle de Pedidos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Columna Izquierda (5 cols): Top Platos Vendidos con barras proporcionales */}
        <section className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-emerald-600" />
                Top Platos Vendidos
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
            <div className="p-4 space-y-3 max-h-[520px] overflow-y-auto">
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
                      <span className="text-[10px] font-bold text-stone-400 tabular-nums shrink-0 w-20 text-right">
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

        {/* Columna Derecha (7 cols): Detalle de Pedidos con buscador y filtros */}
        <section className="lg:col-span-7 rounded-3xl bg-white border border-stone-200/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-stone-500" />
                Detalle de Pedidos ({filteredRows.length})
              </h3>
              <div className="inline-flex p-0.5 rounded-xl bg-stone-100 border border-stone-200 text-[11px] font-black">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    statusFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Todos ({data.rows.length})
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
                    statusFilter === 'pending' ? 'bg-white text-amber-800 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Pendientes ({pendingCount})
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Buscar pedido, cliente o producto"
                placeholder="Buscar por cliente, plato, # pedido o método..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-stone-50 z-10 border-b border-stone-200 text-[10px] font-black uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="py-2.5 px-4">Fecha</th>
                  <th className="py-2.5 px-3">Cliente y Platos</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Cobrado</th>
                  <th className="py-2.5 px-4 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-stone-400">
                      No hay pedidos que coincidan con este filtro.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(o => {
                    const d = new Date(o.created_at);
                    const pmClean = String(o.payment_method || '').split('|')[0];
                    return (
                      <tr key={o.id} className="hover:bg-stone-50/70 transition-colors align-top">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className="font-bold text-stone-800 block">
                            {d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                          </span>
                          <span className="text-[10px] text-stone-400">
                            {d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true })} · #{o.id.slice(0, 4).toUpperCase()}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 min-w-[200px]">
                          <p className="font-bold text-stone-900">{o.customer_name || 'Cliente mostrador'}</p>
                          <p className="text-[11px] text-stone-500 line-clamp-2 mt-0.5">
                            {(o.order_items || []).map(i => `${i.quantity}× ${resolveOrderItemName(i)}`).join(', ') || 'Sin ítems'}
                          </p>
                          {pmClean && (
                            <span className="inline-block mt-1 px-1.5 py-0.2 rounded bg-stone-100 text-stone-500 text-[9px] font-bold uppercase">
                              {pmClean}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-stone-800 whitespace-nowrap">
                          {money(o.total)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-black text-emerald-700 whitespace-nowrap">
                          {money(o.paid)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {o.due > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-black text-[10px] tabular-nums">
                              Pend. {money(o.due)}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                              ✓ Pagado
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
