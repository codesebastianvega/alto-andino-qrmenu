import React, { useMemo, useState } from 'react';
import {
  Plus, RefreshCw, Trash2, Pencil, Search,
  ChevronDown, ChevronUp, MessageCircle, ArrowRight, Users, List
} from 'lucide-react';
import {
  normalizePhoneDigits,
  getNextBillingDueDate,
  getPlanMode,
  PLAN_MODES,
} from '../../../utils/mealPlans';

function getVipModeBadge(plan) {
  if (!plan) return null;
  const mode = getPlanMode(plan);
  if (mode === PLAN_MODES.FIADO_MARGIN_FLOOR) {
    return {
      label: '💚 Fiado VIP Margen',
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (mode === PLAN_MODES.FIADO_TOPE) {
    return {
      label: '🤝 Fiado con Tope',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (mode === PLAN_MODES.PREPAID_WALLET) {
    return {
      label: '💳 Billetera Prepago',
      cls: 'bg-blue-50 text-blue-800 border-blue-200',
    };
  }
  return {
    label: '🎟️ Tiquetera VIP',
    cls: 'bg-stone-100 text-stone-700 border-stone-200',
  };
}

function buildWhatsAppReminderUrl(group) {
  const digits = normalizePhoneDigits(group.customerPhone);
  if (digits.length < 7) return null;
  const fullPhone = digits.length === 10 ? `57${digits}` : digits;
  const countLabel = group.items.length === 1 ? '1 pedido pendiente' : `${group.items.length} pedidos pendientes`;
  const msg = `Hola ${group.customerName}! 😊 Te comparto tu resumen de cuenta al día de hoy: tienes ${countLabel} por un total de $${Number(group.totalBalanceDue || 0).toLocaleString('es-CO')}. ¡Cualquier duda me cuentas, gracias!`;
  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`;
}

export function FinanceReceivablesTab({
  receivableView,
  setReceivableView,
  activeReceivables = [],
  discardedReceivables = [],
  agingBreakdown = { current: 0, warning: 0, danger: 0 },
  vipPlans = [],
  totalPlatformsGross = 0,
  totalPlatformsEstNet = 0,
  onOpenPlatforms,
  onSelectReceivable,
  onDiscardReceivable,
  onRestoreReceivable,
  onEditReceivable,
}) {
  const [displayMode, setDisplayMode] = useState('grouped'); // 'grouped' | 'orders'
  const [agingFilter, setAgingFilter] = useState('all'); // 'all' | 'current' | 'warning' | 'danger'
  const [search, setSearch] = useState('');
  const [expandedGroups, setExpandedGroups] = useState(() => new Set());

  const toggleGroup = (key) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Match rápido de cliente a plan VIP configurado
  const findMatchingVipPlan = useMemo(() => {
    const activeVip = (vipPlans || []).filter(p => p && p.status !== 'cancelled');
    return (customerPhone, customerName) => {
      const p10 = normalizePhoneDigits(customerPhone);
      const cleanName = String(customerName || '').trim().toLowerCase();
      return (
        activeVip.find(p => {
          const vp10 = normalizePhoneDigits(p.customer_phone);
          if (p10.length >= 7 && vp10.length >= 7 && p10 === vp10) return true;
          const vName = String(p.customer_name || '').trim().toLowerCase();
          if (cleanName && vName && (vName === cleanName || cleanName.includes(vName) || vName.includes(cleanName))) {
            return true;
          }
          return false;
        }) || null
      );
    };
  }, [vipPlans]);

  // Totales globales de cartera activa
  const totalActiveBalance = useMemo(
    () => (activeReceivables || []).reduce((s, r) => s + Number(r.balanceDue || 0), 0),
    [activeReceivables]
  );

  // Agrupación de TODOS los activos (para conteo de clientes reales en el KPI)
  const allCustomerGroups = useMemo(() => {
    const map = new Map();
    (activeReceivables || []).forEach(rec => {
      const p10 = normalizePhoneDigits(rec.customerPhone);
      const nameKey = String(rec.customerName || 'Sin nombre').trim().toLowerCase();
      const key = p10.length >= 7 ? `phone:${p10}` : `name:${nameKey}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          customerName: rec.customerName || 'Cliente sin nombre',
          customerPhone: rec.customerPhone || '',
          items: [],
          totalAmount: 0,
          totalBalanceDue: 0,
          maxAgeDays: 0,
          worstAging: 'current',
        });
      }
      const g = map.get(key);
      g.items.push(rec);
      g.totalAmount += Number(rec.totalAmount || 0);
      g.totalBalanceDue += Number(rec.balanceDue || 0);
      const age = Number(rec.ageDays || 0);
      if (age >= g.maxAgeDays) {
        g.maxAgeDays = age;
        g.worstAging = rec.agingCategory || (age >= 15 ? 'danger' : age >= 8 ? 'warning' : 'current');
      }
      if (!g.customerPhone && rec.customerPhone) g.customerPhone = rec.customerPhone;
    });

    return Array.from(map.values())
      .map(g => {
        const vipPlan = findMatchingVipPlan(g.customerPhone, g.customerName);
        const billing = vipPlan ? getNextBillingDueDate(vipPlan) : null;
        return {
          ...g,
          items: [...g.items].sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          ),
          vipPlan,
          billing,
        };
      })
      .sort((a, b) => b.totalBalanceDue - a.totalBalanceDue);
  }, [activeReceivables, findMatchingVipPlan]);

  // Filtrado por antigüedad y búsqueda
  const filteredActiveOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (activeReceivables || []).filter(rec => {
      if (agingFilter !== 'all' && rec.agingCategory !== agingFilter) return false;
      if (!q) return true;
      return `${rec.customerName || ''} ${rec.customerPhone || ''} ${rec.notes || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeReceivables, agingFilter, search]);

  const filteredCustomerGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCustomerGroups.filter(g => {
      if (agingFilter !== 'all') {
        const hasMatch = g.items.some(i => i.agingCategory === agingFilter);
        if (!hasMatch) return false;
      }
      if (!q) return true;
      return `${g.customerName || ''} ${g.customerPhone || ''} ${g.vipPlan?.code || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [allCustomerGroups, agingFilter, search]);

  const filteredDiscarded = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (discardedReceivables || []).filter(rec => {
      if (!q) return true;
      return `${rec.customerName || ''} ${rec.customerPhone || ''} ${rec.notes || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [discardedReceivables, search]);

  // Conteos por semáforo
  const agingCounts = useMemo(() => {
    const counts = { current: 0, warning: 0, danger: 0 };
    (activeReceivables || []).forEach(r => {
      if (r.agingCategory === 'danger') counts.danger += 1;
      else if (r.agingCategory === 'warning') counts.warning += 1;
      else counts.current += 1;
    });
    return counts;
  }, [activeReceivables]);

  const agingBadgeCls = (cat) =>
    cat === 'danger'
      ? 'bg-rose-50 text-rose-800 border-rose-200'
      : cat === 'warning'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-800 border-emerald-200';

  return (
    <div className="space-y-4">
      {/* ─── 4 KPI CARDS CLICKEABLES (FILTRO POR ANTIGÜEDAD) ─── */}
      {receivableView === 'active' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              id: 'all',
              emoji: '💰',
              label: 'Total Cartera Fiado',
              value: totalActiveBalance,
              sub: `${allCustomerGroups.length} cliente${allCustomerGroups.length === 1 ? '' : 's'} · ${activeReceivables.length} pedido${activeReceivables.length === 1 ? '' : 's'}`,
              activeRing: 'border-stone-900 bg-white ring-2 ring-stone-900/10',
              idleCls: 'border-stone-200/90 bg-white hover:border-stone-300',
              valCls: 'text-stone-900',
            },
            {
              id: 'current',
              emoji: '🟢',
              label: 'Al Día (0–7 días)',
              value: agingBreakdown.current,
              sub: `${agingCounts.current} pedido${agingCounts.current === 1 ? '' : 's'} recientes`,
              activeRing: 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/15',
              idleCls: 'border-stone-200/90 bg-white hover:border-emerald-300',
              valCls: 'text-emerald-700',
            },
            {
              id: 'warning',
              emoji: '🟡',
              label: 'Por Vencer (8–14 días)',
              value: agingBreakdown.warning,
              sub: `${agingCounts.warning} pedido${agingCounts.warning === 1 ? '' : 's'} para recordar`,
              activeRing: 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-500/15',
              idleCls: 'border-stone-200/90 bg-white hover:border-amber-300',
              valCls: 'text-amber-700',
            },
            {
              id: 'danger',
              emoji: '🔴',
              label: 'En Riesgo (+15 días)',
              value: agingBreakdown.danger,
              sub: `${agingCounts.danger} pedido${agingCounts.danger === 1 ? '' : 's'} vencidos`,
              activeRing: 'border-rose-500 bg-rose-50/50 ring-2 ring-rose-500/15',
              idleCls: 'border-stone-200/90 bg-white hover:border-rose-300',
              valCls: 'text-rose-700',
            },
          ].map(card => {
            const active = agingFilter === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setAgingFilter(card.id)}
                className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                  active ? card.activeRing : card.idleCls
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-stone-500">
                    {card.emoji} {card.label}
                  </span>
                  {active && (
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-stone-900 text-white">
                      Activo
                    </span>
                  )}
                </div>
                <div className={`text-xl font-black mt-1.5 tabular-nums ${card.valCls}`}>
                  $ {Number(card.value || 0).toLocaleString('es-CO')}
                </div>
                <div className="text-[11px] text-stone-500 mt-1">{card.sub}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* ─── BANNER PUENTE DE PLATAFORMAS (SOLO SI HAY SALDO EN TRÁNSITO) ─── */}
      {receivableView === 'active' && totalPlatformsGross > 0 && (
        <div className="rounded-2xl bg-orange-50/80 border border-orange-200/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-orange-950">
            <span className="font-black">🛵 Plataformas en tránsito:</span> Además de estos fiados, las apps de domicilio tienen{' '}
            <strong>$ {totalPlatformsGross.toLocaleString('es-CO')}</strong> facturados{' '}
            <span className="text-orange-700">(~$ {totalPlatformsEstNet.toLocaleString('es-CO')} neto estimado)</span> pendientes por consignar.
          </div>
          {onOpenPlatforms && (
            <button
              type="button"
              onClick={onOpenPlatforms}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-black transition-colors cursor-pointer"
            >
              Ir a Conciliar <ArrowRight size={13} />
            </button>
          )}
        </div>
      )}

      {/* ─── HELPER + CONTROLES DE VISTA Y BÚSQUEDA ─── */}
      <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        <span>
          💡 <strong>Cartera por Cobrar:</strong> Agrupamos todos los pedidos fiados de cada persona en una sola cuenta para que puedas hacer un abono único (se aplica automáticamente a los pedidos más antiguos primero) o enviarle su resumen por WhatsApp.
        </span>
      </div>

      <div className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden">
        <div className="p-4 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3">
          {/* Switch de modo */}
          <div className="inline-flex flex-wrap items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200/80">
            <button
              type="button"
              onClick={() => { setReceivableView('active'); setDisplayMode('grouped'); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                receivableView === 'active' && displayMode === 'grouped'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <Users size={13} /> Por Cliente ({allCustomerGroups.length})
            </button>
            <button
              type="button"
              onClick={() => { setReceivableView('active'); setDisplayMode('orders'); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                receivableView === 'active' && displayMode === 'orders'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <List size={13} /> Por Pedido ({activeReceivables.length})
            </button>
            <button
              type="button"
              onClick={() => setReceivableView('discarded')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                receivableView === 'discarded'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              Pruebas Descartadas ({discardedReceivables.length})
            </button>
          </div>

          {/* Buscador */}
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar cliente o teléfono..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
            />
          </div>
        </div>

        {/* ─── VISTA 1: POR CLIENTE (AGRUPADO) ─── */}
        {receivableView === 'active' && displayMode === 'grouped' && (
          <div className="divide-y divide-stone-100">
            {filteredCustomerGroups.length === 0 ? (
              <div className="px-6 py-12 text-center text-stone-400 text-xs">
                {activeReceivables.length === 0
                  ? 'No tienes cartera pendiente por cobrar 🎉'
                  : 'Ningún cliente coincide con este filtro.'}
              </div>
            ) : (
              filteredCustomerGroups.map(group => {
                const isExpanded = expandedGroups.has(group.key);
                const vipBadge = getVipModeBadge(group.vipPlan);
                const waUrl = buildWhatsAppReminderUrl(group);
                const creditLimit = Number(group.vipPlan?.credit_limit || 0);
                const usagePct = creditLimit > 0 ? Math.min(100, Math.round((group.totalBalanceDue / creditLimit) * 100)) : 0;
                const initials = String(group.customerName || '?')
                  .split(/\s+/)
                  .slice(0, 2)
                  .map(w => w[0])
                  .join('')
                  .toUpperCase();

                return (
                  <div key={group.key} className="transition-colors">
                    <div className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-stone-50/70">
                      {/* Izquierda: Identidad + VIP + Corte */}
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-stone-900 text-white font-black text-xs flex items-center justify-center shrink-0">
                          {initials || 'CL'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-stone-900 text-sm truncate">
                              {group.customerName}
                            </span>
                            {vipBadge && (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${vipBadge.cls}`}>
                                {vipBadge.label}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${agingBadgeCls(group.worstAging)}`}>
                              Máx {group.maxAgeDays}d
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-stone-500">
                            <span className="font-mono">{group.customerPhone || 'Sin teléfono'}</span>
                            <span>·</span>
                            <span>
                              {group.items.length} pedido{group.items.length === 1 ? '' : 's'} pendiente{group.items.length === 1 ? '' : 's'}
                            </span>
                            {group.billing && (
                              <>
                                <span>·</span>
                                <span className="font-bold text-stone-700">
                                  📅 Corte: {group.billing.formattedDate}
                                </span>
                              </>
                            )}
                          </div>

                          {/* Barra de cupo si tiene límite configurado */}
                          {creditLimit > 0 && (
                            <div className="mt-2 max-w-xs">
                              <div className="flex items-center justify-between text-[10px] font-bold text-stone-500 mb-0.5">
                                <span>Cupo usado: {usagePct}%</span>
                                <span>Tope $ {creditLimit.toLocaleString('es-CO')}</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    usagePct >= 90 ? 'bg-rose-500' : usagePct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${usagePct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Derecha: Deuda Total + Acciones */}
                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                        <div className="text-left lg:text-right mr-1">
                          <span className="text-[10px] font-bold text-stone-400 uppercase block">
                            Debe en total
                          </span>
                          <span className="text-lg font-black text-rose-600 tabular-nums">
                            $ {group.totalBalanceDue.toLocaleString('es-CO')}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectReceivable({
                                id: group.key,
                                isCustomerGroup: true,
                                customerName: group.customerName,
                                customerPhone: group.customerPhone,
                                balanceDue: group.totalBalanceDue,
                                totalAmount: group.totalAmount,
                                ageDays: group.maxAgeDays,
                                items: group.items,
                              })
                            }
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-2xs transition-colors cursor-pointer"
                          >
                            💵 Cobrar / Abonar
                          </button>

                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Enviar recordatorio de saldo por WhatsApp"
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition-colors"
                            >
                              <MessageCircle size={14} /> WhatsApp
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleGroup(group.key)}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs transition-colors cursor-pointer"
                          >
                            Pedidos ({group.items.length})
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Detalle expandible de pedidos individuales del cliente */}
                    {isExpanded && (
                      <div className="bg-stone-50/70 border-t border-stone-100 px-4 sm:px-6 py-3">
                        <div className="overflow-x-auto rounded-2xl border border-stone-200/80 bg-white">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 text-[10px] font-black uppercase tracking-wider">
                                <th className="px-4 py-2.5">Fecha</th>
                                <th className="px-4 py-2.5">Detalle / Nota</th>
                                <th className="px-4 py-2.5">Antigüedad</th>
                                <th className="px-4 py-2.5 text-right">Total</th>
                                <th className="px-4 py-2.5 text-right">Saldo</th>
                                <th className="px-4 py-2.5 text-right">Acciones</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100">
                              {group.items.map(rec => (
                                <tr key={rec.id} className="hover:bg-stone-50/60">
                                  <td className="px-4 py-2.5 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                                    {rec.createdAt
                                      ? new Date(rec.createdAt).toLocaleDateString('es-CO', {
                                          day: '2-digit',
                                          month: 'short',
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })
                                      : '—'}
                                  </td>
                                  <td className="px-4 py-2.5 text-stone-700 max-w-xs truncate">
                                    {rec.notes || 'Pedido fiado'}
                                  </td>
                                  <td className="px-4 py-2.5 whitespace-nowrap">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${agingBadgeCls(rec.agingCategory)}`}>
                                      {rec.ageDays}d
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5 text-right text-stone-500 tabular-nums whitespace-nowrap">
                                    $ {Number(rec.totalAmount || 0).toLocaleString('es-CO')}
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-black text-rose-600 tabular-nums whitespace-nowrap">
                                    $ {Number(rec.balanceDue || 0).toLocaleString('es-CO')}
                                  </td>
                                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => onSelectReceivable(rec)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                                      >
                                        Cobrar
                                      </button>
                                      {onEditReceivable && (
                                        <button
                                          type="button"
                                          onClick={() => onEditReceivable(rec)}
                                          title="Editar pedido"
                                          className="p-1.5 rounded-lg text-stone-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                                        >
                                          <Pencil size={13} />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (
                                            window.confirm(
                                              `¿Descartar este pedido de "${rec.customerName}" como prueba?\n\nDejará de sumar a las cuentas por cobrar.`
                                            )
                                          ) {
                                            onDiscardReceivable(rec.id);
                                          }
                                        }}
                                        title="Descartar prueba"
                                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ─── VISTA 2: POR PEDIDO (INDIVIDUAL) O PRUEBAS DESCARTADAS ─── */}
        {(receivableView === 'discarded' || displayMode === 'orders') && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 text-[10px] font-black uppercase tracking-wider">
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Teléfono</th>
                  <th className="px-4 py-3">Antigüedad</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Saldo Pendiente</th>
                  <th className="px-5 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(receivableView === 'active' ? filteredActiveOrders : filteredDiscarded).length === 0 ? (
                  <tr>
                    <td colSpan="7" className="px-5 py-12 text-center text-stone-400 text-xs">
                      {receivableView === 'active'
                        ? 'No hay pedidos fiados con este filtro 🎉'
                        : 'No tienes pedidos de prueba descartados.'}
                    </td>
                  </tr>
                ) : (
                  (receivableView === 'active' ? filteredActiveOrders : filteredDiscarded).map(rec => (
                    <tr key={rec.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="px-5 py-3 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                        {rec.createdAt
                          ? new Date(rec.createdAt).toLocaleDateString('es-CO', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-bold text-stone-900 block">{rec.customerName}</span>
                        {rec.notes && <span className="text-[10px] text-stone-400 truncate block max-w-xs">{rec.notes}</span>}
                      </td>
                      <td className="px-4 py-3 font-mono text-stone-600 whitespace-nowrap">
                        {rec.customerPhone || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${agingBadgeCls(rec.agingCategory)}`}>
                          {rec.ageDays} días
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-stone-500 tabular-nums whitespace-nowrap">
                        $ {Number(rec.totalAmount || 0).toLocaleString('es-CO')}
                      </td>
                      <td className="px-4 py-3 text-right font-black text-rose-600 tabular-nums whitespace-nowrap">
                        $ {Number(rec.balanceDue || 0).toLocaleString('es-CO')}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {receivableView === 'active' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onSelectReceivable(rec)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                              >
                                Cobrar
                              </button>
                              {onEditReceivable && (
                                <button
                                  type="button"
                                  onClick={() => onEditReceivable(rec)}
                                  title="Editar cliente, teléfono, dirección o monto"
                                  className="p-1.5 rounded-xl text-stone-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                >
                                  <Pencil size={14} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `¿Descartar el pedido de "${rec.customerName}" como prueba?\n\nDejará de sumar a las cuentas por cobrar y no afectará tus métricas de caja.`
                                    )
                                  ) {
                                    onDiscardReceivable(rec.id);
                                  }
                                }}
                                title="Descartar pedido de prueba"
                                className="p-1.5 rounded-xl text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onRestoreReceivable(rec.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs border border-stone-200 transition-colors cursor-pointer"
                            >
                              <RefreshCw size={13} /> Restaurar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function FinanceExpensesTab({
  expenses = [],
  accounts = [],
  onOpenExpenseModal,
  onEditExpense,
  periodLabel = 'este período',
}) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedAccount, setSelectedAccount] = useState('all');

  const categoryBreakdown = useMemo(() => {
    const map = new Map();
    let grand = 0;
    (expenses || []).forEach(e => {
      const cat = e.category || 'Otros';
      const amt = Number(e.amount || 0);
      grand += amt;
      map.set(cat, (map.get(cat) || 0) + amt);
    });
    const list = Array.from(map.entries())
      .map(([name, total]) => ({
        name,
        total,
        pct: grand > 0 ? Math.round((total / grand) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
    return { list, grand };
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (expenses || []).filter(exp => {
      if (selectedCategory !== 'all' && (exp.category || 'Otros') !== selectedCategory) return false;
      if (selectedAccount !== 'all' && (exp.accountName || exp.paymentMethod || '') !== selectedAccount) return false;
      if (!q) return true;
      return `${exp.description || ''} ${exp.category || ''} ${exp.beneficiary || ''} ${exp.accountName || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [expenses, search, selectedCategory, selectedAccount]);

  const accountNames = useMemo(() => {
    const set = new Set((accounts || []).map(a => a.name).filter(Boolean));
    (expenses || []).forEach(e => {
      if (e.accountName) set.add(e.accountName);
    });
    return Array.from(set);
  }, [accounts, expenses]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        <span>
          💡 <strong>Gastos y Egresos ({periodLabel}):</strong> Controla en qué se va tu plata. Toca una categoría para filtrar; los ajustes de RappiAds/Apps aparecen marcados aparte.
        </span>
        <button
          type="button"
          onClick={onOpenExpenseModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer transition-colors"
        >
          <Plus size={14} /> Registrar Gasto
        </button>
      </div>

      {/* Desglose clickable por categoría */}
      {categoryBreakdown.list.length > 0 && (
        <div className="rounded-3xl bg-white border border-stone-200/90 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400">
              Distribución de Gastos por Categoría (clic para filtrar)
            </span>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                Ver todas las categorías
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {categoryBreakdown.list.slice(0, 8).map(cat => {
              const isSelected = selectedCategory === cat.name;
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => setSelectedCategory(isSelected ? 'all' : cat.name)}
                  className={`text-left rounded-2xl border p-3 transition-all cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
                      : 'bg-stone-50/70 border-stone-200/80 hover:border-stone-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className={`font-bold truncate ${isSelected ? 'text-white' : 'text-stone-700'}`}>{cat.name}</span>
                    <span className={`text-[10px] font-black ${isSelected ? 'text-emerald-300' : 'text-stone-400'}`}>{cat.pct}%</span>
                  </div>
                  <p className={`text-sm font-black tabular-nums ${isSelected ? 'text-white' : 'text-rose-700'}`}>
                    -$ {cat.total.toLocaleString('es-CO')}
                  </p>
                  <div className={`w-full h-1 rounded-full overflow-hidden ${isSelected ? 'bg-white/20' : 'bg-stone-200'}`}>
                    <div
                      className={`h-full rounded-full ${isSelected ? 'bg-emerald-400' : 'bg-rose-500'}`}
                      style={{ width: `${Math.max(4, cat.pct)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Tabla estilo Aluna con buscador y filtro de bolsillo */}
      <div className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden">
        <div className="p-4 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar gasto, proveedor o categoría..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
            />
          </div>
          <select
            value={selectedAccount}
            onChange={e => setSelectedAccount(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700"
          >
            <option value="all">Todos los bolsillos ({filteredExpenses.length})</option>
            {accountNames.map(name => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 text-[10px] font-black uppercase tracking-wider">
                <th className="px-5 py-3">Fecha</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3">Descripción</th>
                <th className="px-4 py-3">Bolsillo Origen</th>
                <th className="px-4 py-3 text-right">Monto</th>
                <th className="px-5 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-5 py-10 text-center text-stone-400 text-xs">
                    No hay gastos registrados en {periodLabel} con este filtro.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(exp => (
                  <tr key={exp.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="px-5 py-3 text-stone-600 whitespace-nowrap font-semibold">
                      {new Date(exp.date || exp.created_at).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                        exp.isPlatformAdjustment
                          ? 'bg-orange-50 text-orange-800 border border-orange-200'
                          : 'bg-stone-100 text-stone-700'
                      }`}>
                        {exp.category || 'Otros'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-stone-900 block">{exp.description}</span>
                      {exp.beneficiary && <span className="text-[10px] text-stone-400">Beneficiario: {exp.beneficiary}</span>}
                    </td>
                    <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                      {exp.isPlatformAdjustment ? `🛵 ${exp.paymentMethod || 'Plataforma'} (Descontado)` : (exp.accountName || '—')}
                    </td>
                    <td className="px-4 py-3 text-right font-black text-rose-600 tabular-nums whitespace-nowrap">
                      -$ {Number(exp.amount || 0).toLocaleString('es-CO')}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={exp.source === 'financing'}
                        onClick={() => onEditExpense && onEditExpense(exp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Pencil size={12} />
                        {exp.source === 'financing' ? 'Préstamos' : 'Editar'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function FinanceProfitLossTab({ metrics, expenses = [], periodLabel = 'Este Mes' }) {
  const gross = Number(metrics.grossSalesMonth || 0);
  const collected = Number(metrics.collectedSalesMonth || 0);
  const pendingFromSales = Math.max(0, gross - collected);
  const totalExp = Number(metrics.totalExpensesMonth || 0);
  const interestExp = Number(metrics.interestExpensesMonth || 0);
  const platformExp = (expenses || [])
    .filter(e => e.isPlatformAdjustment)
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const operationalExp = Math.max(0, totalExp - interestExp - platformExp);
  const netResult = Number(metrics.netProfitMonth || 0);
  const collectionPct = gross > 0 ? Math.round((collected / gross) * 100) : 0;

  const topExpenseCats = useMemo(() => {
    const map = new Map();
    (expenses || []).forEach(e => {
      const cat = e.category || 'Otros';
      map.set(cat, (map.get(cat) || 0) + Number(e.amount || 0));
    });
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);
  }, [expenses]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-2.5 text-xs text-stone-600">
        💡 <strong>Ganancias y Pérdidas ({periodLabel}):</strong> Foto real de si el negocio dejó plata o puso plata en este período. Excluye capital de préstamos y aportes de socios.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Izquierda (7 cols): Cascada clara paso a paso */}
        <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-3xl border border-stone-200/90 space-y-2.5">
          <h3 className="text-sm font-black text-stone-900 mb-2">
            Cascada de Resultados · {periodLabel}
          </h3>

          <div className="flex items-center justify-between p-3.5 bg-stone-50 rounded-2xl text-xs">
            <span className="font-bold text-stone-700">(+) Ventas totales facturadas</span>
            <span className="text-sm font-black text-stone-900 tabular-nums">$ {gross.toLocaleString('es-CO')}</span>
          </div>

          {pendingFromSales > 0 && (
            <div className="flex items-center justify-between p-3 bg-amber-50/60 rounded-2xl border border-amber-200/70 text-xs">
              <span className="font-semibold text-amber-900">(-) Pendiente por cobrar de estas ventas (fiados/apps)</span>
              <span className="font-black text-amber-800 tabular-nums">-$ {pendingFromSales.toLocaleString('es-CO')}</span>
            </div>
          )}

          <div className="flex items-center justify-between p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200 text-xs">
            <span className="font-black text-emerald-950">(=) Dinero real cobrado en el período</span>
            <span className="text-sm font-black text-emerald-700 tabular-nums">$ {collected.toLocaleString('es-CO')}</span>
          </div>

          <div className="flex items-center justify-between p-3.5 bg-rose-50/50 rounded-2xl border border-rose-200/70 text-xs">
            <span className="font-bold text-rose-900">(-) Gastos operativos (insumos, nómina, servicios)</span>
            <span className="text-sm font-black text-rose-600 tabular-nums">-$ {operationalExp.toLocaleString('es-CO')}</span>
          </div>

          {platformExp > 0 && (
            <div className="flex items-center justify-between p-3.5 bg-orange-50/70 rounded-2xl border border-orange-200 text-xs">
              <span className="font-bold text-orange-950">(-) Ajustes / Ads descontados por Plataformas</span>
              <span className="text-sm font-black text-orange-700 tabular-nums">-$ {platformExp.toLocaleString('es-CO')}</span>
            </div>
          )}

          {interestExp > 0 && (
            <div className="flex items-center justify-between p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs">
              <span className="font-bold text-amber-900">(-) Intereses pagados de préstamos</span>
              <span className="text-sm font-black text-amber-900 tabular-nums">-$ {interestExp.toLocaleString('es-CO')}</span>
            </div>
          )}

          <div className="p-4 bg-stone-900 text-white rounded-2xl flex items-center justify-between gap-3 mt-2">
            <div>
              <span className="text-[10px] font-black uppercase text-emerald-400 block tracking-wider">
                Resultado Real del Período
              </span>
              <span className="text-[11px] text-white/70">
                {netResult >= 0
                  ? 'Entró más dinero cobrado del que gastaste.'
                  : `Salieron $${Math.abs(netResult).toLocaleString('es-CO')} más de lo cobrado${pendingFromSales > 0 ? ` (aún tienes $${pendingFromSales.toLocaleString('es-CO')} por cobrar)` : ''}.`}
              </span>
            </div>
            <span className={`text-xl font-black tabular-nums shrink-0 ${netResult >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {netResult < 0 ? '-' : ''}$ {Math.abs(netResult).toLocaleString('es-CO')}
            </span>
          </div>
        </div>

        {/* Derecha (5 cols): Termómetro de Salud del Período */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white p-5 rounded-3xl border border-stone-200/90 space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-stone-500">
              Termómetro de Salud · {periodLabel}
            </h4>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-stone-700">Efectividad de recaudo</span>
                <span className="font-black text-emerald-700 tabular-nums">{collectionPct}% cobrado</span>
              </div>
              <div className="w-full h-2 rounded-full bg-amber-100 overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${collectionPct}%` }} />
              </div>
              <p className="text-[10px] text-stone-400">
                {100 - collectionPct}% de las ventas del período siguen en cartera/fiado.
              </p>
            </div>

            {netResult < 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                <p className="font-black">🎯 Para quedar en $0 este período:</p>
                <p className="text-[11px] mt-0.5">
                  Te faltan <strong>$ {Math.abs(netResult).toLocaleString('es-CO')}</strong> en recaudos (cobrando cartera pendiente o con nuevas ventas pagadas).
                </p>
              </div>
            )}

            {topExpenseCats.length > 0 && (
              <div className="pt-2 border-t border-stone-100 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
                  Top 3 gastos que más pesaron
                </span>
                {topExpenseCats.map((c, idx) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-700 truncate">
                      {idx + 1}. {c.name}
                    </span>
                    <span className="font-black text-rose-600 tabular-nums">
                      -$ {c.total.toLocaleString('es-CO')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function FinanceLedgerTab({ ledger = [], accounts = [] }) {
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'credit' | 'debit'

  const accountNames = useMemo(() => {
    const set = new Set((accounts || []).map(a => a.name).filter(Boolean));
    (ledger || []).forEach(l => {
      if (l.accountName) set.add(l.accountName);
    });
    return Array.from(set);
  }, [accounts, ledger]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (ledger || []).filter(entry => {
      if (accountFilter !== 'all' && entry.accountName !== accountFilter) return false;
      if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
      if (!q) return true;
      return `${entry.concept || ''} ${entry.category || ''} ${entry.accountName || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [ledger, search, accountFilter, typeFilter]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        <span>
          💡 <strong>Historial de Movimientos (Libro Mayor):</strong> Registro cronológico de cada peso que entró o salió de tus bolsillos (ventas, abonos, conciliaciones de Rappi, transferencias y gastos).
        </span>
        <span className="font-mono text-[11px] font-bold text-stone-500">{filtered.length} de {ledger.length} eventos</span>
      </div>

      <div className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden">
        <div className="p-4 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por cliente, Rappi, gasto..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={accountFilter}
              onChange={e => setAccountFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700"
            >
              <option value="all">Todos los bolsillos</option>
              {accountNames.map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>

            <div className="inline-flex p-0.5 rounded-xl bg-stone-100 border border-stone-200 text-[11px] font-black">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'credit', label: '+ Entradas' },
                { id: 'debit', label: '- Salidas' },
              ].map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTypeFilter(t.id)}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    typeFilter === t.id ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 text-[10px] font-black uppercase tracking-wider">
                <th className="px-5 py-3">Fecha y Hora</th>
                <th className="px-4 py-3">Bolsillo</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3">Concepto</th>
                <th className="px-4 py-3 text-right">Monto</th>
                <th className="px-5 py-3 text-right">Saldo Después</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-5 py-10 text-center text-stone-400 text-xs">
                    No hay movimientos registrados con este filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((entry, idx) => (
                  <tr key={entry.id || idx} className="hover:bg-stone-50/70 transition-colors">
                    <td className="px-5 py-3 text-stone-500 text-[11px] whitespace-nowrap font-mono">
                      {new Date(entry.timestamp).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="px-4 py-3 font-bold text-stone-800 whitespace-nowrap">
                      {entry.accountName}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-stone-100 text-stone-700">
                        {entry.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-stone-700 max-w-sm truncate">
                      {entry.concept}
                    </td>
                    <td className={`px-4 py-3 text-right font-black tabular-nums whitespace-nowrap ${entry.type === 'credit' ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {entry.type === 'credit' ? '+' : '-'}$ {Math.abs(Number(entry.amount || 0)).toLocaleString('es-CO')}
                    </td>
                    <td className="px-5 py-3 text-right text-stone-900 font-bold tabular-nums whitespace-nowrap">
                      {entry.balanceAfter == null ? '—' : `$ ${Number(entry.balanceAfter).toLocaleString('es-CO')}`}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
