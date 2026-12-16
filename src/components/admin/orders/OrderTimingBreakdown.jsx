import React, { useEffect, useState } from 'react';
import { formatOrderDuration, getOrderTiming, getStationTiming } from '../../../utils/orderTiming';

export function useOrderClock(status) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (status === 'delivered' || status === 'cancelled') return;
    const id = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(id);
  }, [status]);
  return now;
}

const SHORT_STAGE_LABELS = {
  wait: 'Espera',
  prep: 'Cocina',
  ready: 'Listo',
  delivery: 'Envío',
  table: 'Mesa',
};

const STAGE_THRESHOLDS_MIN = {
  wait: [5, 10],
  prep: [15, 22],
  ready: [5, 10],
  delivery: [20, 35],
  table: [45, 75],
};

function getTrafficLightStyle(stage) {
  if (stage.ms == null) {
    return {
      wrap: 'bg-stone-50 text-stone-400 border-stone-200/70',
      dot: 'bg-stone-300',
    };
  }
  const mins = stage.ms / 60000;
  const [warnMin, lateMin] = STAGE_THRESHOLDS_MIN[stage.key] || [10, 20];
  if (mins >= lateMin) {
    return {
      wrap: 'bg-rose-50 text-rose-800 border-rose-200',
      dot: 'bg-rose-500',
    };
  }
  if (mins >= warnMin) {
    return {
      wrap: 'bg-amber-50 text-amber-900 border-amber-200',
      dot: 'bg-amber-500',
    };
  }
  return {
    wrap: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  };
}

function formatCompactDuration(ms) {
  if (ms == null) return '—';
  const totalMins = Math.max(0, Math.round(ms / 60000));
  if (totalMins < 60) return `${totalMins}m`;
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return m > 0 ? `${h}h${m}m` : `${h}h`;
}

export default function OrderTimingBreakdown({ order, compact = false }) {
  const now = useOrderClock(order.status);
  const timing = getOrderTiming(order, now);

  if (compact) {
    return (
      <div aria-label="Tiempos por estación" className="grid grid-cols-4 gap-1">
        {timing.stages.map(stage => {
          const style = getTrafficLightStyle(stage);
          const shortName = SHORT_STAGE_LABELS[stage.key] || stage.label.split(' ')[0];
          return (
            <div
              key={stage.key}
              title={`${stage.label}: ${formatOrderDuration(stage.ms)}${stage.running ? ' (en curso)' : ''}`}
              className={`px-1.5 py-1 rounded-lg border text-center leading-tight transition-colors ${style.wrap}`}
            >
              <div className="flex items-center justify-center gap-1">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot} ${stage.running ? 'animate-pulse' : ''}`} />
                <span className="text-[9px] font-bold truncate">{shortName}</span>
              </div>
              <span className="block text-[10px] font-black tabular-nums mt-0.5">
                {formatCompactDuration(stage.ms)}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section aria-label="Tiempos del pedido" className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
      <h3 className="text-sm font-bold text-slate-800">Tiempos del pedido</h3>
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
        {timing.stages.map(stage => (
          <div key={stage.key} className={stage.running ? 'text-emerald-800' : 'text-slate-500'}>
            <span className="block text-[10px] font-semibold">
              {stage.label}{stage.running ? ' · ahora' : ''}
            </span>
            <span className="block font-bold text-sm">{formatOrderDuration(stage.ms)}</span>
          </div>
        ))}
      </div>
      {timing.plannedWaitMs != null && (
        <p className="text-[10px] text-sky-700">
          Espera programada: <b>{formatOrderDuration(timing.plannedWaitMs)}</b> · no cuenta como demora operativa.
        </p>
      )}
      {timing.untilReadyMs != null && (
        <p className="text-[10px] text-slate-500">
          {timing.untilReadyLabel}: <b>{formatOrderDuration(timing.untilReadyMs)}</b>
        </p>
      )}
      <p className="text-xs text-slate-600">
        Tiempo total desde recibido: <b>{formatOrderDuration(timing.totalMs)}</b>
      </p>
      {timing.plannedWaitMs != null && (
        <p className="text-xs text-slate-600">
          Tiempo operativo sin la reserva: <b>{formatOrderDuration(timing.operationalTotalMs)}</b>
        </p>
      )}
      {(order.kitchen_started_at || order.bar_started_at) && (
        <p className="text-xs text-slate-500">
          Último ciclo por estación — Cocina: {formatOrderDuration(getStationTiming(order, 'kitchen', now))} · Barra: {formatOrderDuration(getStationTiming(order, 'bar', now))}
        </p>
      )}
      <p className="text-[10px] text-slate-400">
        {timing.hasMissing ? 'Sin registro indica que falta una marca de esa etapa; no se estima con la hora del pago. ' : ''}
        Preparación excluye la espera de despacho y la entrega. En mesa mide hasta cerrar el pedido; no es tiempo de cocina.
      </p>
    </section>
  );
}
