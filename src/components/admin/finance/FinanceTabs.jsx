import React, { useMemo, useState } from 'react';
import { Plus, RefreshCw, Trash2, Pencil, Search } from 'lucide-react';

export function FinanceReceivablesTab({
  receivableView,
  setReceivableView,
  activeReceivables = [],
  discardedReceivables = [],
  agingBreakdown = { current: 0, warning: 0, danger: 0 },
  onSelectReceivable,
  onDiscardReceivable,
  onRestoreReceivable,
  onEditReceivable,
}) {
  const currentReceivablesList = receivableView === 'active' ? activeReceivables : discardedReceivables;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-gray-200 shadow-xs">
        <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setReceivableView('active')}
            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
              receivableView === 'active'
                ? 'bg-white text-gray-900 shadow-xs'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            Cartera Activa ({activeReceivables.length})
          </button>
          <button
            type="button"
            onClick={() => setReceivableView('discarded')}
            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
              receivableView === 'discarded'
                ? 'bg-white text-gray-900 shadow-xs'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            Pruebas Descartadas ({discardedReceivables.length})
          </button>
        </div>

        <span className="text-[11px] text-gray-500">
          {receivableView === 'active'
            ? 'Deudas activas que suman a tu cartera real.'
            : 'Pedidos de prueba excluidos de la cartera y de los totales.'}
        </span>
      </div>

      {receivableView === 'active' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
            <span className="text-[10px] font-black text-emerald-800 uppercase block">🟢 Al Día (0 a 7 días)</span>
            <span className="text-lg font-black text-emerald-900">$ {agingBreakdown.current.toLocaleString('es-CO')}</span>
          </div>
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
            <span className="text-[10px] font-black text-amber-800 uppercase block">🟡 Advertencia (8 a 14 días)</span>
            <span className="text-lg font-black text-amber-900">$ {agingBreakdown.warning.toLocaleString('es-CO')}</span>
          </div>
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200">
            <span className="text-[10px] font-black text-rose-800 uppercase block">🔴 En Riesgo (+15 días)</span>
            <span className="text-lg font-black text-rose-900">$ {agingBreakdown.danger.toLocaleString('es-CO')}</span>
          </div>
        </div>
      )}

      <div className="bg-white rounded-3xl border border-gray-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-gray-500 text-[10px] font-black uppercase tracking-wider">
                <th className="px-5 py-3.5">Cliente</th>
                <th className="px-5 py-3.5">Teléfono / WhatsApp</th>
                <th className="px-5 py-3.5">Antigüedad</th>
                <th className="px-5 py-3.5">Total Deuda</th>
                <th className="px-5 py-3.5">Saldo Pendiente</th>
                <th className="px-5 py-3.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {currentReceivablesList.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-gray-400 text-xs">
                    {receivableView === 'active'
                      ? 'No hay cartera activa pendiente 🎉'
                      : 'No tienes pedidos de prueba descartados.'}
                  </td>
                </tr>
              ) : (
                currentReceivablesList.map(rec => (
                  <tr key={rec.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="px-5 py-3.5">
                      <span className="font-bold text-gray-900 text-xs block">{rec.customerName}</span>
                      {rec.notes && <span className="text-[10px] text-gray-400 truncate block">{rec.notes}</span>}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-gray-600">
                      {rec.customerPhone || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        rec.agingCategory === 'danger'
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : rec.agingCategory === 'warning'
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      }`}>
                        {rec.ageDays} días
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-gray-500">
                      $ {Number(rec.totalAmount).toLocaleString('es-CO')}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="font-black text-xs text-rose-600">
                        $ {Number(rec.balanceDue).toLocaleString('es-CO')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {receivableView === 'active' ? (
                          <>
                            <button
                              onClick={() => onSelectReceivable(rec)}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-2xs transition-colors"
                            >
                              Cobrar
                            </button>
                            {onEditReceivable && (
                              <button
                                onClick={() => onEditReceivable(rec)}
                                title="Editar cliente, teléfono, dirección o monto"
                                className="p-1.5 rounded-xl text-gray-400 hover:text-blue-600 hover:bg-blue-50 border border-transparent hover:border-blue-200 transition-colors"
                              >
                                <Pencil size={15} />
                              </button>
                            )}
                            <button
                              onClick={() => {
                                if (window.confirm(`¿Descartar el pedido de "${rec.customerName}" como prueba?\n\nDejará de sumar a las cuentas por cobrar y no afectará tus métricas de caja.`)) {
                                  onDiscardReceivable(rec.id);
                                }
                              }}
                              title="Descartar pedido de prueba"
                              className="p-1.5 rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors"
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => onRestoreReceivable(rec.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs border border-gray-200 transition-colors"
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
