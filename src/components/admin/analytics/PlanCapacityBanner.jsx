import React from 'react';
import { Crown } from 'lucide-react';

export default function PlanCapacityBanner({ planDetails, activeBrand }) {
  const {
    loading: planLoading,
    ordersThisMonth = 0,
    productsCount = 0,
    planName,
    maxOrders,
    maxProducts,
    isTrialActive,
    trialDaysLeft,
  } = planDetails || {};

  const aiLimit = activeBrand?.ai_generation_limit || 0;
  const aiUsed = activeBrand?.ai_generations_used || 0;
  const hasAiAddon = activeBrand?.has_ai_addon || false;

  if (planLoading) return null;

  const fmtQuota = (used, max) => {
    if (max === null || max === undefined || max === -1) return `${used} / Ilimitado`;
    return `${used} / ${max}`;
  };

  return (
    <div className="rounded-2xl bg-white border border-stone-200/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2">
        <Crown className="w-4 h-4 text-emerald-600 shrink-0" />
        <span className="font-black text-stone-900">
          Plan {planName || 'Activo'}
        </span>
        {isTrialActive && trialDaysLeft != null && (
          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-black">
            Prueba · {trialDaysLeft}d restantes
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-600">
        <span>
          Pedidos mes: <strong className="text-stone-900 tabular-nums">{fmtQuota(ordersThisMonth, maxOrders)}</strong>
        </span>
        <span className="text-stone-300">·</span>
        <span>
          Platos: <strong className="text-stone-900 tabular-nums">{fmtQuota(productsCount, maxProducts)}</strong>
        </span>
        {hasAiAddon && (
          <>
            <span className="text-stone-300">·</span>
            <span>
              IA: <strong className="text-stone-900 tabular-nums">{fmtQuota(aiUsed, aiLimit)}</strong>
            </span>
          </>
        )}
      </div>
    </div>
  );
}
