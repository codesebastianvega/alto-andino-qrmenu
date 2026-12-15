import React, { useMemo, useState } from 'react';
import { Clock, CheckCircle2, AlertCircle, Download, Search } from 'lucide-react';
import { GlassCard, DiffBadge } from './AnalyticsCommon';
import OperationsIntelligence from '../OperationsIntelligence';

function formatRealPaymentMethod(order) {
  const raw = String(order?.payment_method || '').trim();
  const lower = raw.toLowerCase();
  const notesLower = String(order?.delivery_notes || '').toLowerCase();

  if (lower.startsWith('plataforma:') || notesLower.includes('[plat|')) {
    const slug = raw.split(':')[1]?.split('|')[0]?.trim() || 'App';
    return { label: `🛵 ${slug.charAt(0).toUpperCase() + slug.slice(1)}`, cls: 'bg-orange-50 text-orange-800 border-orange-200' };
  }
  if (lower.includes('fiado') || (order?.payment_status === 'pending' && notesLower.includes('fiado'))) {
    return { label: '🤝 Fiado', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (lower.includes('nequi')) {
    return { label: 'Nequi', cls: 'bg-purple-50 text-purple-800 border-purple-200' };
  }
  if (lower.includes('daviplata')) {
    return { label: 'Daviplata', cls: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
  if (lower === 'cash' || lower.includes('efectivo') || lower.includes('gaveta')) {
    return { label: 'Efectivo', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  }
  if (lower.includes('split') || lower.includes('mixto') || lower.includes('+')) {
    return { label: 'Pago Mixto', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
  }
  if (!raw) {
    return { label: order?.payment_status === 'paid' ? 'Pagado' : 'Por cobrar', cls: 'bg-stone-100 text-stone-600 border-stone-200' };
  }
  return { label: raw.slice(0, 18), cls: 'bg-stone-100 text-stone-700 border-stone-200' };
}

function formatRealChannel(order) {
  const rawPay = String(order?.payment_method || '').toLowerCase();
  const notesLower = String(order?.delivery_notes || '').toLowerCase();
  if (rawPay.startsWith('plataforma:') || notesLower.includes('[plat|')) {
    return { id: 'platform', label: '🛵 Plataforma', cls: 'bg-orange-50 text-orange-800 border-orange-200' };
  }
  if (order?.fulfillment_type === 'dine_in') {
    return {
      id: 'dine_in',
      label: `Mesa ${order?.restaurant_tables?.table_number || '—'}`,
      cls: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  }
  if (order?.fulfillment_type === 'pickup' || order?.fulfillment_type === 'takeaway') {
    return { id: 'pickup', label: 'Recoger', cls: 'bg-stone-100 text-stone-700 border-stone-200' };
  }
  return { id: 'delivery', label: 'Domicilio', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
}

const STATUS_LABELS = {
  delivered: { label: 'Entregado', dot: 'bg-emerald-500' },
  ready: { label: 'Listo', dot: 'bg-sky-500' },
  preparing: { label: 'Preparando', dot: 'bg-amber-500' },
  pending: { label: 'Pendiente', dot: 'bg-amber-400' },
  cancelled: { label: 'Cancelado', dot: 'bg-rose-500' },
};

export default function AnalyticsOperationsTab({
  data,
  formatCurrency,
  biStats,
  stats,
  bottleneckStats = [],
  dateRange,
  handleSmartExport
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'delivered' | 'pending' | 'cancelled'
  const [channelFilter, setChannelFilter] = useState('all'); // 'all' | 'delivery' | 'pickup' | 'dine_in' | 'platform'

  const orders = data?.orders || [];

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter(o => {
      if (statusFilter === 'delivered' && o.status !== 'delivered') return false;
      if (statusFilter === 'cancelled' && o.status !== 'cancelled') return false;
      if (statusFilter === 'pending' && (o.status === 'delivered' || o.status === 'cancelled')) return false;

      const ch = formatRealChannel(o);
      if (channelFilter !== 'all' && ch.id !== channelFilter) return false;

      if (!q) return true;
      return `${o.id || ''} ${o.customer_name || ''} ${o.customer_phone || ''} ${o.payment_method || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [orders, search, statusFilter, channelFilter]);

  return (
    <div className="space-y-5 animate-fadeUp">
      {/* Tactical Dashboard: Operations Intelligence */}
      <OperationsIntelligence data={data} formatCurrency={formatCurrency} />

      {/* Operation Health Header */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassCard className="p-5">
          <div className="flex justify-between items-start mb-3">
            <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
              <Clock className="w-4.5 h-4.5" />
            </div>
            <DiffBadge value={biStats.diffs?.avgTime} />
          </div>
          <p className="text-[10px] font-black text-stone-400 uppercase tracking-wider">Tiempo Prom. de Entrega</p>
          <div className="flex items-baseline gap-1.5 mt-1">
            <h3 className="text-2xl font-black text-stone-900 tabular-nums">{Math.round(stats.avgTime || 0)}</h3>
            <span className="text-xs font-bold text-stone-400">minutos</span>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex justify-between items-start mb-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4.5 h-4.5" />
            </div>
            <DiffBadge value={biStats.diffs?.orders} />
          </div>
          <p className="text-[10px] font-black text-stone-400 uppercase tracking-wider">Órdenes Finalizadas</p>
          <h3 className="text-2xl font-black text-stone-900 mt-1 tabular-nums">{stats.orderCount || 0}</h3>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex justify-between items-start mb-3">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertCircle className="w-4.5 h-4.5" />
            </div>
          </div>
          <p className="text-[10px] font-black text-stone-400 uppercase tracking-wider">Cuellos de Botella</p>
          <div className="mt-1.5 space-y-1">
            {bottleneckStats.length > 0 ? bottleneckStats.map((p, i) => (
              <div key={i} className="flex justify-between items-center bg-rose-50/70 px-2.5 py-1 rounded-lg">
                <span className="text-[11px] font-bold text-stone-700 truncate max-w-[160px]">{p.name}</span>
                <span className="text-[11px] font-black text-rose-700 tabular-nums">{p.avg}m</span>
              </div>
            )) : <p className="text-xs text-stone-400">Sin demoras críticas detectadas</p>}
          </div>
        </GlassCard>
      </div>

      {/* Log Operativo Maestro con filtros reales */}
      <GlassCard className="overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-black text-stone-900 text-sm">Log Operativo de Pedidos</h3>
            <p className="text-[11px] text-stone-500">
              Mostrando <strong>{filteredOrders.length}</strong> de {orders.length} pedidos ({dateRange})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar cliente, #ID o pago..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
              />
            </div>

            <select
              value={channelFilter}
              onChange={e => setChannelFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700"
            >
              <option value="all">Todos los canales</option>
              <option value="delivery">Domicilio</option>
              <option value="pickup">Recoger</option>
              <option value="dine_in">Mesa</option>
              <option value="platform">🛵 Plataforma</option>
            </select>

            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700"
            >
              <option value="all">Todos los estados</option>
              <option value="delivered">Entregados</option>
              <option value="pending">En curso</option>
              <option value="cancelled">Cancelados</option>
            </select>

            <button
              type="button"
              onClick={handleSmartExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-black transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Exportar
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-stone-50 text-[10px] font-black text-stone-500 uppercase tracking-wider border-b border-stone-200">
                <th className="px-5 py-3">ID / Fecha</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Canal</th>
                <th className="px-4 py-3 text-center">Tiempo Prep.</th>
                <th className="px-4 py-3">Método de Pago</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-5 py-3 text-right">Monto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-stone-700">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-5 py-10 text-center text-stone-400 text-xs">
                    No hay pedidos que coincidan con este filtro.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => {
                  const prepTime = o.delivered_at && o.created_at
                    ? Math.max(0, Math.round((new Date(o.delivered_at) - new Date(o.created_at)) / 60000))
                    : null;
                  const pay = formatRealPaymentMethod(o);
                  const ch = formatRealChannel(o);
                  const st = STATUS_LABELS[o.status] || { label: o.status || '—', dot: 'bg-stone-400' };

                  return (
                    <tr key={o.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="px-5 py-3 whitespace-nowrap">
                        <span className="font-mono font-black text-stone-900 text-[11px] block">
                          #{String(o.id || '').slice(0, 8)}
                        </span>
                        <span className="text-[10px] text-stone-400 font-mono">
                          {new Date(o.created_at).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-[180px] truncate font-bold text-stone-800">
                        {o.customer_name || 'Cliente'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${ch.cls}`}>
                          {ch.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {prepTime !== null ? (
                          <div className="inline-flex flex-col items-center">
                            <span className={`text-[11px] font-black tabular-nums ${prepTime > 25 ? 'text-rose-600' : 'text-emerald-700'}`}>
                              {prepTime}m
                            </span>
                            <div className="w-12 h-1 bg-stone-100 rounded-full mt-0.5 overflow-hidden">
                              <div
                                className={`h-full ${prepTime > 25 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                                style={{ width: `${Math.min(100, (prepTime / 45) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-stone-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${pay.cls}`}>
                          {pay.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-stone-600">
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-black text-stone-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(o.total_amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
