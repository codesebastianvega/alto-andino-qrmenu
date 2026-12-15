import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  X,
  HandCoins,
  Search,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Landmark,
  ShoppingBag,
  AlertTriangle,
  CheckCircle2,
  Briefcase,
} from 'lucide-react';
import { EXPENSE_CATEGORIES } from '../../../constants/expenseCategories';
import { colombiaToday, groupLoansByLender } from '../../../utils/financeLoans';

const money = amount => `$ ${Number(amount || 0).toLocaleString('es-CO')}`;
const inputClass =
  'w-full rounded-xl border border-stone-200 bg-stone-50 focus:bg-white px-3.5 py-2.5 text-sm font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-400 transition-colors';

const dateLabel = value =>
  value
    ? new Date(`${value}T12:00:00-05:00`).toLocaleDateString('es-CO', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Sin fecha acordada';

function Field({ label, hint, children }) {
  return (
    <label className="block space-y-1">
      <span className="block text-[11px] font-black uppercase tracking-wider text-stone-600">
        {label}
      </span>
      {children}
      {hint && <span className="block text-[11px] font-normal text-stone-400">{hint}</span>}
    </label>
  );
}

function ReceiptLink({ url }) {
  if (!/^https?:\/\//i.test(url || '')) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-xs font-bold text-stone-700 hover:text-stone-900 underline decoration-stone-300"
    >
      <ExternalLink size={12} /> Ver comprobante
    </a>
  );
}

export default function FinanceLoansTab({
  loans = [],
  accounts = [],
  locations = [],
  activeLocationId,
  loading,
  error,
  onRefresh,
  onRecord,
  onRepay,
}) {
  const [subTab, setSubTab] = useState('active'); // 'active' | 'contributions' | 'settled'
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedPayments, setExpandedPayments] = useState(() => new Set());
  const [form, setForm] = useState(null);

  const togglePayments = loanId => {
    setExpandedPayments(prev => {
      const next = new Set(prev);
      if (next.has(loanId)) next.delete(loanId);
      else next.add(loanId);
      return next;
    });
  };

  // Clasificación contable real
  const categorized = useMemo(() => {
    const activeLoans = [];
    const overdueLoans = [];
    const contributions = [];
    const settledLoans = [];

    (loans || []).forEach(loan => {
      if (loan.kind === 'contribution') {
        contributions.push(loan);
      } else if (Number(loan.balanceDue || 0) <= 0) {
        settledLoans.push(loan);
      } else {
        activeLoans.push(loan);
        if (loan.status === 'Vencido') overdueLoans.push(loan);
      }
    });

    const totalPrincipalDue = activeLoans.reduce((s, l) => s + Number(l.principalDue || 0), 0);
    const totalInterestDue = activeLoans.reduce((s, l) => s + Number(l.interestDue || 0), 0);
    const totalDebt = totalPrincipalDue + totalInterestDue;
    const overdueDebt = overdueLoans.reduce((s, l) => s + Number(l.balanceDue || 0), 0);
    const contributionsTotal = contributions.reduce((s, l) => s + Number(l.amount || 0), 0);
    const settledTotal = settledLoans.reduce(
      (s, l) => s + Number(l.principalPaid || l.amount || 0) + Number(l.interestPaid || 0),
      0
    );

    return {
      activeLoans,
      overdueLoans,
      contributions,
      settledLoans,
      totalPrincipalDue,
      totalInterestDue,
      totalDebt,
      overdueDebt,
      contributionsTotal,
      settledTotal,
    };
  }, [loans]);

  // Todos los acreedores/socios para el selector del modal
  const allLenders = useMemo(() => groupLoansByLender(loans), [loans]);

  // Lista visible según pestaña, filtro vencidos y buscador
  const visibleFilteredLoans = useMemo(() => {
    let base = categorized.activeLoans;
    if (subTab === 'active' && onlyOverdue) base = categorized.overdueLoans;
    else if (subTab === 'contributions') base = categorized.contributions;
    else if (subTab === 'settled') base = categorized.settledLoans;

    const q = search.trim().toLowerCase();
    const filtered = !q
      ? base
      : base.filter(l =>
          `${l.lender || ''} ${l.description || ''} ${l.account_name || ''} ${l.expense_category || ''}`
            .toLowerCase()
            .includes(q)
        );

    return [...filtered].sort((a, b) =>
      String(b.received_on || '').localeCompare(String(a.received_on || ''))
    );
  }, [categorized, subTab, onlyOverdue, search]);

  const visibleLenders = useMemo(
    () => groupLoansByLender(visibleFilteredLoans),
    [visibleFilteredLoans]
  );

  const statusPill = status => {
    if (status === 'Vencido') return 'bg-rose-50 text-rose-800 border-rose-200';
    if (status === 'Saldado') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    if (status === 'Aporte') return 'bg-blue-50 text-blue-800 border-blue-200';
    return 'bg-amber-50 text-amber-800 border-amber-200';
  };

  return (
    <section className="space-y-4">
      {loading && (
        <div role="status" className="rounded-2xl bg-stone-50 border border-stone-200 px-4 py-3 text-xs font-bold text-stone-600">
          Cargando préstamos, aportes y abonos…
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 flex items-center justify-between gap-2">
          <span>No se pudo actualizar la información: {error}</span>
          <button type="button" onClick={onRefresh} className="font-black underline cursor-pointer">
            Reintentar
          </button>
        </div>
      )}

      {/* ─── 4 KPI CARDS CLICKEABLES ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            id: 'active',
            active: subTab === 'active' && !onlyOverdue,
            emoji: '💸',
            label: 'Total por Devolver',
            value: categorized.totalDebt,
            sub: `Capital ${money(categorized.totalPrincipalDue)} · Int. ${money(categorized.totalInterestDue)}`,
            activeRing: 'border-stone-900 bg-white ring-2 ring-stone-900/10',
            idleCls: 'border-stone-200/90 bg-white hover:border-stone-300',
            valCls: categorized.totalDebt > 0 ? 'text-stone-900' : 'text-emerald-700',
            onClick: () => {
              setSubTab('active');
              setOnlyOverdue(false);
            },
          },
          {
            id: 'overdue',
            active: subTab === 'active' && onlyOverdue,
            emoji: '⚠️',
            label: 'Préstamos Vencidos',
            value: categorized.overdueDebt,
            sub: `${categorized.overdueLoans.length} préstamo${categorized.overdueLoans.length === 1 ? '' : 's'} con fecha vencida`,
            activeRing: 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-500/15',
            idleCls: 'border-stone-200/90 bg-white hover:border-rose-300',
            valCls: categorized.overdueDebt > 0 ? 'text-rose-700' : 'text-stone-400',
            onClick: () => {
              setSubTab('active');
              setOnlyOverdue(true);
            },
          },
          {
            id: 'contributions',
            active: subTab === 'contributions',
            emoji: '💼',
            label: 'Aportes de Socios',
            value: categorized.contributionsTotal,
            sub: `${categorized.contributions.length} inyecci${categorized.contributions.length === 1 ? 'ón' : 'ones'} sin devolución`,
            activeRing: 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/15',
            idleCls: 'border-stone-200/90 bg-white hover:border-blue-300',
            valCls: 'text-blue-700',
            onClick: () => {
              setSubTab('contributions');
              setOnlyOverdue(false);
            },
          },
          {
            id: 'settled',
            active: subTab === 'settled',
            emoji: '✅',
            label: 'Préstamos Liquidados',
            value: categorized.settledTotal,
            sub: `${categorized.settledLoans.length} préstamo${categorized.settledLoans.length === 1 ? '' : 's'} ya pagado${categorized.settledLoans.length === 1 ? '' : 's'}`,
            activeRing: 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/15',
            idleCls: 'border-stone-200/90 bg-white hover:border-emerald-300',
            valCls: 'text-emerald-700',
            onClick: () => {
              setSubTab('settled');
              setOnlyOverdue(false);
            },
          },
        ].map(card => (
          <button
            key={card.id}
            type="button"
            onClick={card.onClick}
            className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
              card.active ? card.activeRing : card.idleCls
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-stone-500">
                {card.emoji} {card.label}
              </span>
              {card.active && (
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-stone-900 text-white">
                  Activo
                </span>
              )}
            </div>
            <div className={`text-xl font-black mt-1.5 tabular-nums ${card.valCls}`}>
              {money(card.value)}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 truncate">{card.sub}</div>
          </button>
        ))}
      </div>

      {/* ─── HELPER EN ESPAÑOL CLARO ─── */}
      <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600">
        <span>
          💡 <strong>Préstamos y Aportes:</strong> Aquí controlas la plata que te prestaron o que los socios inyectaron al negocio. El capital recibido o devuelto <strong>no</strong> cuenta como venta ni como gasto (solo los intereses pagados afectan tus ganancias).
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => setForm({ type: 'new', kind: 'contribution', id: crypto.randomUUID() })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 font-black text-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Briefcase size={13} /> + Aporte de Socio
          </button>
          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => setForm({ type: 'new', kind: 'loan', id: crypto.randomUUID() })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-black text-xs shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Plus size={14} /> Registrar Préstamo
          </button>
        </div>
      </div>

      {/* ─── CONTENEDOR PRINCIPAL: SUB-PESTAÑAS + BUSCADOR + LISTA ─── */}
      <div className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden">
        <div className="p-4 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200/80">
            {[
              { id: 'active', label: `Préstamos por Devolver (${categorized.activeLoans.length})` },
              { id: 'contributions', label: `Aportes de Socios (${categorized.contributions.length})` },
              { id: 'settled', label: `Liquidados (${categorized.settledLoans.length})` },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSubTab(tab.id);
                  setOnlyOverdue(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  subTab === tab.id
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-500 hover:text-stone-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm justify-end">
            {subTab === 'active' && onlyOverdue && (
              <button
                type="button"
                onClick={() => setOnlyOverdue(false)}
                className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black cursor-pointer whitespace-nowrap"
              >
                Solo vencidos ×
              </button>
            )}
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar persona, motivo o bolsillo..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white text-xs font-semibold text-stone-800 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Estado vacío */}
        {!loading && !error && visibleFilteredLoans.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
              <HandCoins size={22} />
            </div>
            <p className="text-sm font-black text-stone-800">
              {subTab === 'active'
                ? onlyOverdue
                  ? 'No tienes préstamos vencidos 🎉'
                  : 'No tienes préstamos pendientes por devolver 🎉'
                : subTab === 'contributions'
                ? 'Aún no has registrado aportes de socios'
                : 'No hay préstamos liquidados todavía'}
            </p>
            <p className="text-xs text-stone-500 max-w-md mx-auto">
              {subTab === 'contributions'
                ? 'Usa "+ Aporte de Socio" cuando tú o un socio inyecten capital al negocio sin obligación de devolverlo.'
                : 'Cuando alguien preste dinero al negocio o pague una compra por ti, regístralo aquí para llevar el control exacto.'}
            </p>
          </div>
        ) : subTab === 'settled' ? (
          /* ─── TABLA COMPACTA ALUNA PARA HISTORIAL DE LIQUIDADOS ─── */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 text-[10px] font-black uppercase tracking-wider">
                  <th className="px-5 py-3">Acreedor</th>
                  <th className="px-4 py-3">Recibido</th>
                  <th className="px-4 py-3">Destino / Motivo</th>
                  <th className="px-4 py-3 text-right">Capital</th>
                  <th className="px-4 py-3 text-right">Intereses</th>
                  <th className="px-4 py-3 text-right">Total Devuelto</th>
                  <th className="px-5 py-3 text-right">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visibleFilteredLoans.map(loan => {
                  const isExpanded = expandedPayments.has(loan.id);
                  const totalReturned = Number(loan.principalPaid || loan.amount || 0) + Number(loan.interestPaid || 0);
                  const lastPaidDate = loan.payments?.[0]?.paid_on;

                  return (
                    <React.Fragment key={loan.id}>
                      <tr className="hover:bg-stone-50/70 transition-colors">
                        <td className="px-5 py-3 whitespace-nowrap">
                          <span className="font-black text-stone-900 block">{loan.lender}</span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                            ✓ Saldado{lastPaidDate ? ` · ${dateLabel(lastPaidDate)}` : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                          {dateLabel(loan.received_on)}
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <span className="font-bold text-stone-800 block truncate">
                            {loan.description || (loan.destination === 'pocket' ? `Entró a ${loan.account_name}` : `Compra directa (${loan.expense_category})`)}
                          </span>
                          <span className="text-[10px] text-stone-400 block truncate">
                            {loan.destination === 'pocket'
                              ? `🏦 ${loan.account_name || 'Bolsillo'}`
                              : `🛒 ${loan.expense_category || 'Compra directa'}`}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-stone-700 tabular-nums whitespace-nowrap">
                          {money(loan.amount)}
                        </td>
                        <td className="px-4 py-3 text-right text-stone-500 tabular-nums whitespace-nowrap">
                          {money(loan.interestPaid || 0)}
                        </td>
                        <td className="px-4 py-3 text-right font-black text-emerald-700 tabular-nums whitespace-nowrap">
                          {money(totalReturned)}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => togglePayments(loan.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] cursor-pointer"
                          >
                            Abonos ({loan.payments.length})
                            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-stone-50/70">
                          <td colSpan="7" className="px-5 py-3">
                            <div className="space-y-2 max-w-2xl">
                              <div className="flex items-center justify-between text-[11px] text-stone-500">
                                <span className="font-black uppercase tracking-wider text-stone-400">
                                  Abonos registrados ({loan.payments.length})
                                </span>
                                <ReceiptLink url={loan.receipt_url} />
                              </div>
                              {loan.payments.length === 0 ? (
                                <p className="text-xs text-stone-400">Sin abonos detallados.</p>
                              ) : (
                                loan.payments.map(p => (
                                  <div
                                    key={p.id}
                                    className="rounded-xl bg-white border border-stone-200/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                                  >
                                    <div>
                                      <span className="font-bold text-stone-800">{dateLabel(p.paid_on)}</span>
                                      <span className="text-stone-500"> · Desde {p.account_name}</span>
                                      <span className="text-stone-400">
                                        {' '}
                                        (Cap: {money(p.principal)} · Int: {money(p.interest)})
                                      </span>
                                      {p.notes && <span className="text-stone-600"> — {p.notes}</span>}
                                    </div>
                                    <div className="flex items-center gap-2.5">
                                      <ReceiptLink url={p.receipt_url} />
                                      <span className="font-black text-emerald-700 tabular-nums">
                                        {money(Number(p.principal) + Number(p.interest))}
                                      </span>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {visibleLenders.map(person => {
              const initials = String(person.name || '?')
                .split(/\s+/)
                .slice(0, 2)
                .map(w => w[0])
                .join('')
                .toUpperCase();
              const personTotalAmount = person.loans.reduce((s, l) => s + Number(l.amount || 0), 0);

              return (
                <div key={person.key} className="p-4 sm:p-5 space-y-3">
                  {/* Encabezado del acreedor / socio */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-stone-900 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {initials || 'AC'}
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-stone-900">{person.name}</h4>
                        <p className="text-[11px] text-stone-500">
                          {person.loans.length} registro{person.loans.length === 1 ? '' : 's'}
                          {subTab === 'contributions' ? (
                            <> · Total aportado: <strong className="text-stone-800">{money(personTotalAmount)}</strong></>
                          ) : (
                            <> · Saldo pendiente: <strong className="text-stone-900">{money(person.balanceDue)}</strong></>
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={loading || Boolean(error)}
                      onClick={() =>
                        setForm({
                          type: 'new',
                          kind: subTab === 'contributions' ? 'contribution' : 'loan',
                          id: crypto.randomUUID(),
                          lender: person.name,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Plus size={13} /> Nuevo de {person.name}
                    </button>
                  </div>

                  {/* Tarjetas individuales del acreedor */}
                  <div className="grid grid-cols-1 gap-3 pl-0 sm:pl-13">
                    {person.loans.map(loan => {
                      const isLoan = loan.kind === 'loan';
                      const totalAgreed = Number(loan.amount || 0) + Number(loan.interest_agreed || 0);
                      const totalPaid = Number(loan.principalPaid || 0) + Number(loan.interestPaid || 0);
                      const progressPct =
                        isLoan && totalAgreed > 0 ? Math.min(100, Math.round((totalPaid / totalAgreed) * 100)) : 0;
                      const isExpanded = expandedPayments.has(loan.id);
                      const locationName =
                        locations.find(l => l.id === loan.location_id)?.name || 'Toda la marca';

                      return (
                        <article
                          key={loan.id}
                          className="rounded-2xl border border-stone-200/90 bg-stone-50/40 p-4 space-y-3"
                        >
                          {/* Fila superior */}
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black text-stone-900 text-sm">
                                  {isLoan ? 'Préstamo' : 'Aporte de Socio'} · {money(loan.amount)}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${statusPill(
                                    loan.status
                                  )}`}
                                >
                                  {loan.status}
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-stone-200 text-stone-600">
                                  {loan.destination === 'pocket' ? (
                                    <>
                                      <Landmark size={11} /> Entró a {loan.account_name || 'bolsillo'}
                                    </>
                                  ) : (
                                    <>
                                      <ShoppingBag size={11} /> Compra directa · {loan.expense_category || 'Gasto'}
                                    </>
                                  )}
                                </span>
                              </div>
                              <p className="text-[11px] text-stone-500">
                                Recibido el <strong>{dateLabel(loan.received_on)}</strong> · {locationName}
                                {isLoan && loan.due_on && (
                                  <>
                                    {' '}
                                    · Vence: <strong className={loan.status === 'Vencido' ? 'text-rose-700' : 'text-stone-700'}>{dateLabel(loan.due_on)}</strong>
                                  </>
                                )}
                              </p>
                            </div>

                            {/* Botón de abono si está activo */}
                            <div className="flex items-center gap-2">
                              <ReceiptLink url={loan.receipt_url} />
                              {isLoan && Number(loan.balanceDue || 0) > 0 && (
                                <button
                                  type="button"
                                  disabled={loading || Boolean(error)}
                                  onClick={() =>
                                    setForm({ type: 'repay', id: crypto.randomUUID(), loan })
                                  }
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  💵 Registrar Abono
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Descripción / Motivo */}
                          {loan.description && (
                            <p className="text-xs text-stone-700 bg-white rounded-xl border border-stone-200/70 px-3 py-2">
                              {loan.description}
                            </p>
                          )}

                          {/* Cifras y barra de progreso (solo préstamos) */}
                          {isLoan && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <div className="rounded-xl bg-white border border-stone-200/70 px-3 py-2">
                                  <span className="text-[10px] font-bold uppercase text-stone-400 block">
                                    Recibido
                                  </span>
                                  <span className="text-xs font-black text-stone-900 tabular-nums">
                                    {money(loan.amount)}
                                  </span>
                                </div>
                                <div className="rounded-xl bg-white border border-stone-200/70 px-3 py-2">
                                  <span className="text-[10px] font-bold uppercase text-stone-400 block">
                                    Capital Devuelto
                                  </span>
                                  <span className="text-xs font-black text-emerald-700 tabular-nums">
                                    {money(loan.principalPaid)}
                                  </span>
                                </div>
                                <div className="rounded-xl bg-white border border-stone-200/70 px-3 py-2">
                                  <span className="text-[10px] font-bold uppercase text-stone-400 block">
                                    Intereses (Pag. / Acord.)
                                  </span>
                                  <span className="text-xs font-black text-stone-700 tabular-nums">
                                    {money(loan.interestPaid)} / {money(loan.interest_agreed)}
                                  </span>
                                </div>
                                <div className="rounded-xl bg-white border border-stone-200/70 px-3 py-2">
                                  <span className="text-[10px] font-bold uppercase text-stone-400 block">
                                    Saldo Pendiente
                                  </span>
                                  <span
                                    className={`text-xs font-black tabular-nums ${
                                      loan.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-700'
                                    }`}
                                  >
                                    {money(loan.balanceDue)}
                                  </span>
                                </div>
                              </div>

                              <div>
                                <div className="flex items-center justify-between text-[10px] font-bold text-stone-500 mb-1">
                                  <span>Progreso de devolución</span>
                                  <span>{progressPct}% pagado</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-stone-200/80 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      progressPct >= 100 ? 'bg-emerald-500' : 'bg-stone-900'
                                    }`}
                                    style={{ width: `${progressPct}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Historial de abonos (acordeón Aluna, sin <details> nativo) */}
                          {isLoan && (
                            <div className="pt-2 border-t border-stone-200/70">
                              <button
                                type="button"
                                onClick={() => togglePayments(loan.id)}
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900 cursor-pointer"
                              >
                                Historial de abonos ({loan.payments.length})
                                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </button>

                              {isExpanded && (
                                <div className="mt-2.5 space-y-2">
                                  {loan.payments.length === 0 ? (
                                    <p className="text-xs text-stone-400">
                                      Aún no se han registrado abonos a este préstamo.
                                    </p>
                                  ) : (
                                    loan.payments.map(p => (
                                      <div
                                        key={p.id}
                                        className="rounded-xl bg-white border border-stone-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                                      >
                                        <div>
                                          <p className="font-bold text-stone-900">
                                            {dateLabel(p.paid_on)} · Desde {p.account_name}
                                          </p>
                                          <p className="text-[11px] text-stone-500">
                                            Capital: {money(p.principal)} · Intereses: {money(p.interest)}
                                            {p.notes ? ` · ${p.notes}` : ''}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-3">
                                          <ReceiptLink url={p.receipt_url} />
                                          <span className="font-black text-emerald-700 tabular-nums">
                                            {money(Number(p.principal) + Number(p.interest))}
                                          </span>
                                        </div>
                                      </div>
                                    ))
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {form && (
        <LoanForm
          key={form.id}
          form={form}
          lenders={allLenders}
          accounts={accounts}
          locations={locations}
          activeLocationId={activeLocationId}
          onClose={() => setForm(null)}
          onRecord={onRecord}
          onRepay={onRepay}
        />
      )}
    </section>
  );
}

function LoanForm({
  form,
  lenders,
  accounts,
  locations,
  activeLocationId,
  onClose,
  onRecord,
  onRepay,
}) {
  const repayment = form.type === 'repay';
  const [selectedLender, setSelectedLender] = useState(
    form.lender ? form.lender.toLocaleLowerCase('es') : ''
  );
  const [data, setData] = useState({
    kind: form.kind || 'loan',
    lender: form.lender || '',
    amount: '',
    interest_agreed: '0',
    destination: 'pocket',
    account_id: accounts[0]?.id || '',
    location_id: locations.some(l => l.id === activeLocationId) ? activeLocationId : '',
    received_on: colombiaToday(),
    due_on: '',
    description: '',
    expense_category: 'Insumos y Materia Prima',
    receipt_url: '',
    principal: '',
    interest: '0',
    paid_on: colombiaToday(),
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const panel = useRef(null);
  const savingRef = useRef(false);
  savingRef.current = saving;

  useEffect(() => {
    const handleKey = event => {
      if (event.key === 'Escape' && !savingRef.current) {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        const controls = [
          ...(panel.current?.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]'
          ) || []),
        ];
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const update = (name, value) => setData(d => ({ ...d, [name]: value }));
  const account = accounts.find(a => a.id === data.account_id);

  const submit = async e => {
    e.preventDefault();
    if (saving) return;
    setError('');
    if ((repayment || data.destination === 'pocket') && !account) {
      setError('Selecciona el bolsillo del movimiento.');
      return;
    }
    if (!repayment && !data.lender.trim()) {
      setError('Escribe el nombre de la persona o entidad.');
      return;
    }
    if (
      repayment &&
      (Number(data.principal) > form.loan.principalDue ||
        Number(data.interest) > form.loan.interestDue ||
        Number(data.principal) + Number(data.interest) <= 0)
    ) {
      setError('Revisa el abono: no puede superar el capital ni los intereses pendientes.');
      return;
    }
    if (
      repayment &&
      Number(data.principal) + Number(data.interest) > Number(account?.balance || 0)
    ) {
      setError(
        'El bolsillo seleccionado no tiene saldo suficiente. Registra primero el ingreso real o selecciona otro bolsillo.'
      );
      return;
    }

    setSaving(true);
    try {
      if (repayment) {
        await onRepay(form.loan.id, form.id, {
          principal: Number(data.principal || 0),
          interest: Number(data.interest || 0),
          account_id: data.account_id,
          paid_on: data.paid_on,
          notes: data.notes.trim(),
          receipt_url: data.receipt_url,
        });
      } else {
        await onRecord(form.id, {
          kind: data.kind,
          lender: data.lender.trim(),
          amount: Number(data.amount),
          interest_agreed: data.kind === 'loan' ? Number(data.interest_agreed || 0) : 0,
          destination: data.destination,
          account_id: data.destination === 'pocket' ? data.account_id : null,
          location_id: data.location_id || null,
          received_on: data.received_on,
          due_on: data.kind === 'loan' ? data.due_on : '',
          description: data.description.trim(),
          expense_category: data.expense_category.trim(),
          receipt_url: data.receipt_url,
        });
      }
      onClose();
    } catch (err) {
      setError(err.message || 'No se pudo guardar. Puedes reintentar sin duplicar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  const totalRepayTyped = Number(data.principal || 0) + Number(data.interest || 0);

  return (
    <div
      className="fixed inset-0 z-[600] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loan-form-title"
    >
      <div
        ref={panel}
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white shadow-2xl border border-stone-200 overflow-hidden"
      >
        {/* Cabecera estilo Aluna */}
        <div className="px-6 py-5 bg-stone-900 text-white flex items-start justify-between gap-3">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 block">
              {repayment
                ? 'Devolución de Préstamo'
                : data.kind === 'contribution'
                ? 'Capital de Socios'
                : 'Financiación del Negocio'}
            </span>
            <h3 id="loan-form-title" className="text-lg font-black mt-0.5">
              {repayment
                ? `Abonar a ${form.loan.lender}`
                : data.kind === 'contribution'
                ? 'Registrar Aporte de Socio'
                : 'Registrar Préstamo'}
            </h3>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={saving}
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="p-6 space-y-4">
          {repayment ? (
            <>
              {/* Resumen deuda actual + botón rápido Saldar Todo */}
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-black uppercase text-stone-400 block">
                    Pendiente por devolver
                  </span>
                  <div className="text-sm font-black text-stone-900">
                    Capital: {money(form.loan.principalDue)} · Intereses: {money(form.loan.interestDue)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    update('principal', String(form.loan.principalDue));
                    update('interest', String(form.loan.interestDue));
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black transition-colors cursor-pointer"
                >
                  <CheckCircle2 size={13} className="inline mr-1" /> Saldar todo ({money(form.loan.balanceDue)})
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Abono a capital (COP)">
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="1"
                    max={form.loan.principalDue}
                    value={data.principal}
                    onChange={e => update('principal', e.target.value)}
                    placeholder="0"
                  />
                </Field>
                <Field label="Pago de intereses (COP)">
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="1"
                    max={form.loan.interestDue}
                    value={data.interest}
                    onChange={e => update('interest', e.target.value)}
                    placeholder="0"
                  />
                </Field>
              </div>

              <Field
                label="Bolsillo de donde sale el abono"
                hint={
                  account
                    ? `Saldo disponible en ${account.name}: ${money(account.balance)}${
                        totalRepayTyped > Number(account.balance || 0)
                          ? ' — ⚠️ Saldo insuficiente'
                          : ''
                      }`
                    : ''
                }
              >
                <select
                  aria-label="Bolsillo de donde sale el abono"
                  className={inputClass}
                  required
                  value={data.account_id}
                  onChange={e => update('account_id', e.target.value)}
                >
                  <option value="">Selecciona un bolsillo</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name} — Saldo: {money(a.balance)}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Fecha del abono">
                <input
                  className={inputClass}
                  type="date"
                  required
                  min={form.loan.received_on}
                  max={colombiaToday()}
                  value={data.paid_on}
                  onChange={e => update('paid_on', e.target.value)}
                />
              </Field>
            </>
          ) : (
            <>
              {/* PASO 1: Préstamo vs Aporte (Tarjetas visuales) */}
              <div>
                <span className="block text-[11px] font-black uppercase tracking-wider text-stone-600 mb-1.5">
                  1. ¿Qué tipo de entrada es?
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      id: 'loan',
                      title: '🤝 Préstamo',
                      desc: 'Debemos devolverlo (con o sin intereses)',
                    },
                    {
                      id: 'contribution',
                      title: '💼 Aporte de Socio',
                      desc: 'Capital inyectado sin devolución',
                    },
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => update('kind', opt.id)}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        data.kind === opt.id
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <span className="block text-xs font-black">{opt.title}</span>
                      <span
                        className={`block text-[11px] mt-0.5 ${
                          data.kind === opt.id ? 'text-stone-300' : 'text-stone-500'
                        }`}
                      >
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* PASO 2: Cómo entró el dinero (Tarjetas visuales) */}
              <div>
                <span className="block text-[11px] font-black uppercase tracking-wider text-stone-600 mb-1.5">
                  2. ¿Cómo llegó el dinero al negocio?
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      id: 'pocket',
                      title: '🏦 Entró a un bolsillo',
                      desc: 'Suma el saldo a Efectivo, Nequi o Daviplata',
                    },
                    {
                      id: 'direct_purchase',
                      title: '🛒 Pagó una compra directa',
                      desc: 'La persona pagó un gasto sin entrar a caja',
                    },
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => update('destination', opt.id)}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        data.destination === opt.id
                          ? 'bg-emerald-50 text-emerald-950 border-emerald-400 ring-2 ring-emerald-500/15'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <span className="block text-xs font-black">{opt.title}</span>
                      <span className="block text-[11px] text-stone-500 mt-0.5">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Persona / Acreedor */}
              {lenders.length > 0 && (
                <Field label="Persona o entidad guardada">
                  <select
                    className={inputClass}
                    value={selectedLender}
                    onChange={e => {
                      const person = lenders.find(p => p.key === e.target.value);
                      setSelectedLender(e.target.value);
                      update('lender', person?.name || '');
                    }}
                  >
                    <option value="">+ Registrar una persona o entidad nueva</option>
                    {lenders.map(p => (
                      <option key={p.key} value={p.key}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}

              {!selectedLender ? (
                <Field label="Persona o entidad que puso el dinero">
                  <input
                    autoFocus
                    className={inputClass}
                    required
                    maxLength="160"
                    value={data.lender}
                    onChange={e => update('lender', e.target.value)}
                    placeholder="Ej: Mamá, Socio Juan, Banco..."
                  />
                </Field>
              ) : (
                <p className="rounded-xl bg-stone-50 border border-stone-200 px-3.5 py-2.5 text-xs text-stone-700">
                  Se guardará en la ficha de <strong>{data.lender}</strong>.
                </p>
              )}

              {/* Monto + Fecha */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Monto recibido (COP)">
                  <input
                    className={inputClass}
                    required
                    type="number"
                    min="1"
                    max="1000000000000"
                    step="1"
                    value={data.amount}
                    onChange={e => update('amount', e.target.value)}
                    placeholder="Ej: 500000"
                  />
                </Field>
                <Field label="Fecha de recepción">
                  <input
                    className={inputClass}
                    type="date"
                    required
                    max={colombiaToday()}
                    value={data.received_on}
                    onChange={e => update('received_on', e.target.value)}
                  />
                </Field>
              </div>

              {/* Destino específico */}
              {data.destination === 'pocket' ? (
                <Field
                  label="Bolsillo que recibió el dinero"
                  hint={account ? `Saldo actual: ${money(account.balance)}` : ''}
                >
                  <select
                    aria-label="Bolsillo que recibió el dinero"
                    className={inputClass}
                    required
                    value={data.account_id}
                    onChange={e => update('account_id', e.target.value)}
                  >
                    <option value="">Selecciona un bolsillo</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} — Saldo: {money(a.balance)}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      Se registrará el gasto y el préstamo automáticamente <strong>sin sumar ni descontar dinero de tus bolsillos</strong>. No registres esta misma compra de nuevo en Gastos.
                    </span>
                  </div>
                  <Field label="Categoría de la compra">
                    <select
                      className={inputClass}
                      required
                      value={data.expense_category}
                      onChange={e => update('expense_category', e.target.value)}
                    >
                      {EXPENSE_CATEGORIES.map(category => (
                        <option key={category.id} value={category.label}>
                          {category.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}

              {/* Intereses + Vencimiento (solo si es préstamo) */}
              {data.kind === 'loan' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Intereses totales acordados (COP)"
                    hint="0 si no tiene intereses (monto fijo total, no %)."
                  >
                    <input
                      className={inputClass}
                      type="number"
                      min="0"
                      max="1000000000000"
                      step="1"
                      value={data.interest_agreed}
                      onChange={e => update('interest_agreed', e.target.value)}
                    />
                  </Field>
                  <Field label="Fecha prevista de devolución (opcional)">
                    <input
                      className={inputClass}
                      type="date"
                      min={data.received_on}
                      value={data.due_on}
                      onChange={e => update('due_on', e.target.value)}
                    />
                  </Field>
                </div>
              )}

              {locations.length > 1 && (
                <Field label="Sede que recibió la financiación">
                  <select
                    className={inputClass}
                    value={data.location_id}
                    onChange={e => update('location_id', e.target.value)}
                  >
                    <option value="">Toda la marca</option>
                    {locations.map(l => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </>
          )}

          {/* Motivo / Notas + Comprobante */}
          <Field label={repayment ? 'Nota del abono (opcional)' : 'Motivo o descripción'}>
            <textarea
              className={inputClass}
              required={!repayment}
              maxLength="2000"
              rows="2"
              placeholder={
                repayment
                  ? 'Ej: Transferencia por Nequi'
                  : 'Ej: Compra de licuadora industrial / Capital de arranque'
              }
              value={repayment ? data.notes : data.description}
              onChange={e => update(repayment ? 'notes' : 'description', e.target.value)}
            />
          </Field>

          <Field label="Enlace al comprobante (opcional)">
            <input
              className={inputClass}
              type="url"
              placeholder="https://…"
              value={data.receipt_url}
              onChange={e => update('receipt_url', e.target.value)}
            />
          </Field>

          {error && (
            <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-800">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-2 border-t border-stone-100">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-black text-stone-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving
                ? 'Guardando…'
                : repayment
                ? '✓ Confirmar Abono'
                : data.kind === 'contribution'
                ? '✓ Guardar Aporte'
                : '✓ Guardar Préstamo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
