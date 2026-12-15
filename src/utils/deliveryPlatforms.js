export const WEEKDAYS_ES = [
  { id: 1, label: 'Lunes', short: 'Lun' },
  { id: 2, label: 'Martes', short: 'Mar' },
  { id: 3, label: 'Miércoles', short: 'Mié' },
  { id: 4, label: 'Jueves', short: 'Jue' },
  { id: 5, label: 'Viernes', short: 'Vie' },
  { id: 6, label: 'Sábado', short: 'Sáb' },
  { id: 0, label: 'Domingo', short: 'Dom' },
];

export const PLATFORM_PRESETS = [
  {
    slug: 'rappi',
    name: 'Rappi',
    emoji: '🧡',
    color: '#FF441F',
    rate_mode: 'detailed',
    simple_rate_pct: 35,
    base_commission_pct: 23,
    iva_on_commission_pct: 19,
    withholding_pct: 3.5,
    ads_indirect_pct: 4.0,
    round_step: 500,
    cutoff_start_day: 1, // Lunes
    cutoff_end_day: 0,   // Domingo
    payout_day: 3,       // Miércoles
    payout_lag_days: 3,
    default_account_name: 'Nequi / Bre-B',
  },
  {
    slug: 'uber_eats',
    name: 'Uber Eats',
    emoji: '💚',
    color: '#06C167',
    rate_mode: 'detailed',
    simple_rate_pct: 33,
    base_commission_pct: 25,
    iva_on_commission_pct: 19,
    withholding_pct: 1.5,
    ads_indirect_pct: 2.0,
    round_step: 500,
    cutoff_start_day: 1,
    cutoff_end_day: 0,
    payout_day: 2,
    payout_lag_days: 2,
    default_account_name: 'Nequi / Bre-B',
  },
  {
    slug: 'didi_food',
    name: 'DiDi Food',
    emoji: '🟠',
    color: '#FF7A00',
    rate_mode: 'detailed',
    simple_rate_pct: 30,
    base_commission_pct: 22,
    iva_on_commission_pct: 19,
    withholding_pct: 1.5,
    ads_indirect_pct: 2.0,
    round_step: 500,
    cutoff_start_day: 1,
    cutoff_end_day: 0,
    payout_day: 2,
    payout_lag_days: 2,
    default_account_name: 'Nequi / Bre-B',
  },
  {
    slug: 'custom',
    name: 'Otra Plataforma',
    emoji: '🛵',
    color: '#1C1917',
    rate_mode: 'simple',
    simple_rate_pct: 25,
    base_commission_pct: 20,
    iva_on_commission_pct: 19,
    withholding_pct: 0,
    ads_indirect_pct: 0,
    round_step: 500,
    cutoff_start_day: 1,
    cutoff_end_day: 0,
    payout_day: 3,
    payout_lag_days: 3,
    default_account_name: 'Nequi / Bre-B',
  },
];

export function computePlatformEffectiveRate(platform = {}) {
  const mode = platform?.rate_mode === 'simple' ? 'simple' : 'detailed';
  if (mode === 'simple') {
    const simplePct = Math.max(0, Math.min(85, Number(platform?.simple_rate_pct) || 0));
    return {
      mode: 'simple',
      effectiveRatePct: Number(simplePct.toFixed(2)),
      breakdown: null,
    };
  }

  const baseCommissionPct = Math.max(0, Number(platform?.base_commission_pct) || 0);
  const ivaOnCommissionPct = Math.max(0, Number(platform?.iva_on_commission_pct) || 0);
  const ivaEffectivePct = Number((baseCommissionPct * (ivaOnCommissionPct / 100)).toFixed(2));
  const withholdingPct = Math.max(0, Number(platform?.withholding_pct) || 0);
  const adsIndirectPct = Math.max(0, Number(platform?.ads_indirect_pct) || 0);

  const total = Math.max(
    0,
    Math.min(85, baseCommissionPct + ivaEffectivePct + withholdingPct + adsIndirectPct)
  );

  return {
    mode: 'detailed',
    effectiveRatePct: Number(total.toFixed(2)),
    breakdown: {
      baseCommissionPct,
      ivaOnCommissionPct,
      ivaEffectivePct,
      withholdingPct,
      adsIndirectPct,
    },
  };
}

export function computeSuggestedPlatformPrice(directPrice = 0, effectiveRatePct = 0, roundStep = 500) {
  const safeDirect = Math.max(0, Number(directPrice) || 0);
  const safeRate = Math.max(0, Math.min(85, Number(effectiveRatePct) || 0));
  const step = Math.max(100, Number(roundStep) || 500);

  if (safeDirect <= 0) {
    return {
      directPrice: 0,
      suggestedPrice: 0,
      commissionAmount: 0,
      netReceived: 0,
      markupPct: 0,
    };
  }

  const rawSuggested = safeDirect / Math.max(0.15, 1 - safeRate / 100);
  const suggestedPrice = Math.ceil(rawSuggested / step) * step;
  const commissionAmount = Math.round(suggestedPrice * (safeRate / 100));
  const netReceived = Math.max(0, suggestedPrice - commissionAmount);
  const markupPct = Number((((suggestedPrice - safeDirect) / safeDirect) * 100).toFixed(1));

  return {
    directPrice: safeDirect,
    suggestedPrice,
    commissionAmount,
    netReceived,
    markupPct,
  };
}

export function getProductPlatformPrice(product = {}, platform = {}) {
  const directPrice = Math.max(0, Number(product?.price) || 0);
  const cost = Math.max(0, Number(product?.cost) || 0);
  const { effectiveRatePct } = computePlatformEffectiveRate(platform);
  const suggested = computeSuggestedPlatformPrice(directPrice, effectiveRatePct, platform?.round_step || 500);

  const customMap = product?.config_options?.platform_prices || {};
  const overrideRaw = platform?.id ? Number(customMap[platform.id] || 0) : 0;
  const isCustomOverride = overrideRaw > 0;
  const publishedPrice = isCustomOverride ? overrideRaw : suggested.suggestedPrice;

  const commissionAmount = Math.round(publishedPrice * (effectiveRatePct / 100));
  const netReceived = Math.max(0, publishedPrice - commissionAmount);
  const netProfit = netReceived - cost;
  const netMarginPct = netReceived > 0 ? Number(((netProfit / netReceived) * 100).toFixed(1)) : 0;

  return {
    directPrice,
    cost,
    effectiveRatePct,
    suggestedPrice: suggested.suggestedPrice,
    publishedPrice,
    isCustomOverride,
    commissionAmount,
    netReceived,
    netProfit,
    netMarginPct,
  };
}

export function simulatePlatformCampaignDish(
  product = {},
  platform = {},
  campaignDiscountPct = 0,
  restaurantSharePct = 100
) {
  const base = getProductPlatformPrice(product, platform);
  const discPct = Math.max(0, Math.min(90, Number(campaignDiscountPct) || 0));
  const sharePct = Math.max(0, Math.min(100, Number(restaurantSharePct ?? 100)));
  const rateFrac = base.effectiveRatePct / 100;
  const shareFrac = sharePct / 100;

  const clientPays = Math.round(base.publishedPrice * (1 - discPct / 100));
  const totalDiscount = Math.max(0, base.publishedPrice - clientPays);
  const restaurantDiscountCost = Math.round(totalDiscount * shareFrac);
  const grossForRestaurant = Math.max(0, base.publishedPrice - restaurantDiscountCost);
  const commissionAmount = Math.round(clientPays * rateFrac);
  const netReceived = Math.max(0, grossForRestaurant - commissionAmount);
  const netProfit = netReceived - base.cost;

  // Máximo % de descuento seguro para no quedar en pérdida (netProfit >= 0)
  let maxSafeDiscountPct = 0;
  if (base.publishedPrice > 0 && base.cost > 0) {
    const baseNet = base.publishedPrice * (1 - rateFrac);
    const denom = base.publishedPrice * (shareFrac - rateFrac);
    if (baseNet < base.cost) {
      maxSafeDiscountPct = 0;
    } else if (denom <= 0) {
      maxSafeDiscountPct = 80;
    } else {
      const rawMax = ((baseNet - base.cost) / denom) * 100;
      maxSafeDiscountPct = Math.max(0, Math.min(80, Math.floor(rawMax)));
    }
  }

  let status = 'profitable'; // 'profitable' | 'acquisition' | 'loss' | 'no_cost'
  if (base.cost <= 0) {
    status = 'no_cost';
  } else if (netProfit < 0) {
    status = 'loss';
  } else if (netProfit < 3500) {
    status = 'acquisition';
  }

  return {
    ...base,
    campaignDiscountPct: discPct,
    restaurantSharePct: sharePct,
    clientPays,
    totalDiscount,
    restaurantDiscountCost,
    commissionAmount,
    netReceived,
    netProfit,
    maxSafeDiscountPct,
    status,
  };
}

export function getWeekdayLabel(dayId) {
  return WEEKDAYS_ES.find(d => d.id === Number(dayId))?.label || 'Lunes';
}

export function getPlatformScheduleSummary(platform = {}) {
  const startLabel = getWeekdayLabel(platform.cutoff_start_day ?? 1);
  const endLabel = getWeekdayLabel(platform.cutoff_end_day ?? 0);
  const payoutLabel = getWeekdayLabel(platform.payout_day ?? 3);
  const lag = Math.max(0, Number(platform.payout_lag_days ?? 3));
  return {
    cutoffText: `${startLabel} a ${endLabel}`,
    payoutText: `${payoutLabel}${lag > 0 ? ` (+${lag}d)` : ''}`,
  };
}

export function getCurrentPlatformBatchWindow(platform = {}, refDate = new Date()) {
  const now = new Date(refDate);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startDay = Number(platform.cutoff_start_day ?? 1); // 1 = Lunes
  const lagDays = Math.max(0, Number(platform.payout_lag_days ?? 3));

  const diffFromStart = (today.getDay() - startDay + 7) % 7;
  const batchStart = new Date(today);
  batchStart.setDate(today.getDate() - diffFromStart);

  const batchEnd = new Date(batchStart);
  batchEnd.setDate(batchStart.getDate() + 6);

  const payoutDate = new Date(batchEnd);
  payoutDate.setDate(batchEnd.getDate() + lagDays);

  const fmt = (d) =>
    d.toLocaleDateString('es-CO', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });

  const isoKey = `${batchStart.getFullYear()}-${String(batchStart.getMonth() + 1).padStart(2, '0')}-${String(batchStart.getDate()).padStart(2, '0')}`;

  return {
    batchKey: isoKey,
    batchStart,
    batchEnd,
    payoutDate,
    rangeLabel: `${fmt(batchStart)} – ${fmt(batchEnd)}`,
    payoutLabel: fmt(payoutDate),
  };
}

export function buildPlatformOrderTag({
  platformSlug = 'rappi',
  platformId = '',
  gross = 0,
  discount = 0,
  ratePct = 0,
  commission = 0,
  netPayout = 0,
  externalOrderId = '',
}) {
  const cleanSlug = String(platformSlug || 'rappi').replace(/[^a-z0-9_-]/gi, '').toLowerCase();
  const cleanExt = String(externalOrderId || '').replace(/[\[\]|]/g, '').trim();
  const parts = [
    `slug:${cleanSlug}`,
    platformId ? `pid:${String(platformId).replace(/[\[\]|]/g, '')}` : '',
    `gross:${Math.round(Number(gross) || 0)}`,
    `disc:${Math.round(Number(discount) || 0)}`,
    `rate:${Number(ratePct || 0).toFixed(2)}`,
    `comm:${Math.round(Number(commission) || 0)}`,
    `net:${Math.round(Number(netPayout) || 0)}`,
    cleanExt ? `ext:${cleanExt}` : '',
  ].filter(Boolean);
  return `[PLAT|${parts.join('|')}]`;
}

export function parseReconcileTag(order = {}) {
  const notes = String(order?.delivery_notes || '');
  const match = notes.match(/\[CONCILIADO:([^\]]+)\]/i);
  if (!match) return null;
  const raw = match[1];
  const parts = raw.split('|');
  const date = parts[0] || '';
  const kv = {};
  parts.slice(1).forEach(p => {
    const idx = p.indexOf(':');
    if (idx > 0) kv[p.slice(0, idx).trim().toLowerCase()] = p.slice(idx + 1).trim();
  });
  return {
    date,
    realAmount: Number(kv.real || 0),
    accountName: kv.cuenta || '',
  };
}

export function parsePlatformOrderTag(order = {}) {
  const sources = [
    String(order?.discount_reason || ''),
    String(order?.delivery_notes || ''),
  ].join(' ');
  const rec = parseReconcileTag(order);
  const match = sources.match(/\[PLAT\|([^\]]+)\]/i);
  if (match) {
    const kv = {};
    match[1].split('|').forEach(pair => {
      const idx = pair.indexOf(':');
      if (idx > 0) {
        kv[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
      }
    });
    return {
      isTaggedPlatformOrder: true,
      platformSlug: kv.slug || 'rappi',
      platformId: kv.pid || '',
      gross: Number(kv.gross) || Number(order.total_amount) || 0,
      discount: Number(kv.disc) || Number(order.discount_amount) || 0,
      ratePct: Number(kv.rate) || 0,
      commission: Number(kv.comm) || 0,
      netPayout: Number(kv.net) || 0,
      externalOrderId: kv.ext || '',
      reconciledReal: rec?.realAmount || 0,
      reconciledAccount: rec?.accountName || '',
      reconciledDate: rec?.date || '',
    };
  }

  const pm = String(order?.payment_method || '').toLowerCase();
  if (pm.startsWith('plataforma:')) {
    const slugPart = pm.split('|')[0];
    const slug = slugPart.split(':')[1] || 'rappi';
    const gross = Number(order.total_amount) || 0;
    return {
      isTaggedPlatformOrder: true,
      platformSlug: slug,
      platformId: '',
      gross,
      discount: Number(order.discount_amount) || 0,
      ratePct: 0,
      commission: 0,
      netPayout: gross,
      externalOrderId: '',
      reconciledReal: rec?.realAmount || 0,
      reconciledAccount: rec?.accountName || '',
      reconciledDate: rec?.date || '',
    };
  }

  return null;
}

export function groupPlatformOrdersIntoBatches(orders = [], platforms = [], now = new Date()) {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const batchesMap = new Map();

  (orders || []).forEach(ord => {
    const parsed = parsePlatformOrderTag(ord);
    if (!parsed) return;

    const platform =
      platforms.find(p => p.id === parsed.platformId) ||
      platforms.find(p => p.slug === parsed.platformSlug) ||
      platforms[0] ||
      {
        id: parsed.platformId || parsed.platformSlug,
        slug: parsed.platformSlug,
        name: parsed.platformSlug.toUpperCase(),
        emoji: '🛵',
        cutoff_start_day: 1,
        cutoff_end_day: 0,
        payout_day: 3,
        payout_lag_days: 3,
      };

    const rateInfo = computePlatformEffectiveRate(platform);
    const effectiveRate = parsed.ratePct > 0 ? parsed.ratePct : rateInfo.effectiveRatePct;
    const gross = parsed.gross || Number(ord.total_amount) || 0;
    const commission = parsed.commission > 0 ? parsed.commission : Math.round(gross * (effectiveRate / 100));
    const netPayout = parsed.netPayout > 0 ? parsed.netPayout : Math.max(0, gross - commission);

    const win = getCurrentPlatformBatchWindow(platform, new Date(ord.created_at));
    const mapKey = `${platform.slug}__${win.batchKey}`;

    if (!batchesMap.has(mapKey)) {
      const endMs = win.batchEnd.getTime() + 24 * 60 * 60 * 1000 - 1;
      batchesMap.set(mapKey, {
        id: mapKey,
        batchKey: win.batchKey,
        platform,
        window: win,
        orders: [],
        grossTotal: 0,
        discountTotal: 0,
        commissionTotal: 0,
        estimatedNetTotal: 0,
        actualReceivedTotal: 0,
        reconciledAccount: '',
        paidOrdersCount: 0,
        pendingOrdersCount: 0,
        isCurrentWeek: todayStart >= win.batchStart.getTime() && todayStart <= endMs,
      });
    }

    const batch = batchesMap.get(mapKey);
    const isPaid = ord.payment_status === 'paid';
    const orderRealReceived = isPaid
      ? (parsed.reconciledReal > 0 && batch.orders.length === 0
          ? parsed.reconciledReal
          : Number(ord.paid_amount) > 0 && Number(ord.paid_amount) < gross
            ? Number(ord.paid_amount)
            : parsed.reconciledReal > 0
              ? parsed.reconciledReal
              : netPayout)
      : 0;
    batch.orders.push({
      ...ord,
      platformMeta: { ...parsed, effectiveRate, gross, commission, netPayout, orderRealReceived },
    });
    batch.grossTotal += gross;
    batch.discountTotal += parsed.discount || 0;
    batch.commissionTotal += commission;
    batch.estimatedNetTotal += netPayout;
    if (isPaid) {
      batch.paidOrdersCount += 1;
      if (parsed.reconciledAccount && !batch.reconciledAccount) {
        batch.reconciledAccount = parsed.reconciledAccount;
      }
    } else {
      batch.pendingOrdersCount += 1;
    }
  });

  return Array.from(batchesMap.values())
    .map(b => {
      const isRec = b.pendingOrdersCount === 0 && b.orders.length > 0;
      let actualReceivedTotal = 0;
      if (isRec) {
        // Si los pedidos ya guardan paid_amount distribuido (< gross) o un tag [CONCILIADO|real:X] único
        const uniqueRealTags = Array.from(
          new Set(b.orders.map(o => o.platformMeta?.reconciledReal || 0).filter(v => v > 0))
        );
        const sumPaid = b.orders.reduce((s, o) => s + (Number(o.paid_amount) || 0), 0);
        if (uniqueRealTags.length === 1 && sumPaid >= b.grossTotal) {
          actualReceivedTotal = uniqueRealTags[0];
        } else if (sumPaid > 0 && sumPaid <= b.grossTotal) {
          actualReceivedTotal = sumPaid;
        } else if (uniqueRealTags.length > 0) {
          actualReceivedTotal = uniqueRealTags[0];
        } else {
          actualReceivedTotal = b.estimatedNetTotal;
        }
      }
      return {
        ...b,
        actualReceivedTotal,
        reconciledDiff: isRec ? actualReceivedTotal - b.estimatedNetTotal : 0,
        status: isRec
          ? 'reconciled'
          : b.isCurrentWeek
            ? 'in_progress'
            : 'pending_payout',
      };
    })
    .sort((a, b) => b.window.batchStart.getTime() - a.window.batchStart.getTime());
}

export function computePlatformStats(platform, batches = []) {
  const platBatches = (batches || []).filter(
    b => b.platform?.id === platform?.id || b.platform?.slug === platform?.slug
  );
  const pendingBatches = platBatches.filter(b => b.status !== 'reconciled');
  const currentWeekBatch = platBatches.find(b => b.isCurrentWeek) || null;

  const pendingGrossTotal = pendingBatches.reduce((s, b) => s + (Number(b.grossTotal) || 0), 0);
  const pendingNetTotal = pendingBatches.reduce((s, b) => s + (Number(b.estimatedNetTotal) || 0), 0);
  const historicalGrossTotal = platBatches.reduce((s, b) => s + (Number(b.grossTotal) || 0), 0);
  const historicalNetTotal = platBatches.reduce((s, b) => s + (Number(b.estimatedNetTotal) || 0), 0);
  const historicalCommissionTotal = platBatches.reduce((s, b) => s + (Number(b.commissionTotal) || 0), 0);
  const historicalOrdersCount = platBatches.reduce((s, b) => s + (b.orders?.length || 0), 0);

  const earliestPending =
    pendingBatches.length > 0
      ? [...pendingBatches].sort((a, b) => a.window.payoutDate.getTime() - b.window.payoutDate.getTime())[0]
      : null;

  return {
    pendingGrossTotal,
    pendingNetTotal,
    pendingBatchesCount: pendingBatches.length,
    currentWeekNet: currentWeekBatch ? currentWeekBatch.estimatedNetTotal : 0,
    currentWeekGross: currentWeekBatch ? currentWeekBatch.grossTotal : 0,
    currentWeekOrders: currentWeekBatch ? currentWeekBatch.orders.length : 0,
    historicalGrossTotal,
    historicalNetTotal,
    historicalCommissionTotal,
    historicalOrdersCount,
    nextPayoutLabel: earliestPending?.window?.payoutLabel || getCurrentPlatformBatchWindow(platform).payoutLabel,
  };
}

export async function recordPlatformDifferenceExpense(supabase, brandId, { platformName, rangeLabel, diffAbs, notes = '' }) {
  if (!supabase || !brandId || diffAbs <= 0) return;
  try {
    const { data: setRows } = await supabase
      .from('restaurant_settings')
      .select('id, brand_concepts')
      .eq('brand_id', brandId);
    const primaryRow = Array.isArray(setRows) && setRows.length > 0 ? setRows[0] : null;
    const concepts = Array.isArray(primaryRow?.brand_concepts) ? primaryRow.brand_concepts : [];
    const existingFin = concepts.find(c => c && c.id === 'financials_config')?.data;
    if (!existingFin) return;

    const newExpense = {
      id: `exp_plat_${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      created_at: new Date().toISOString(),
      category: 'Plataformas / Marketing',
      description: `Ajuste / Ads ${platformName} (${rangeLabel})${notes ? ` · ${notes}` : ''}`,
      amount: Math.round(diffAbs),
      paymentMethod: platformName,
      isPlatformAdjustment: true,
    };

    const updatedFin = {
      ...existingFin,
      expenses: [newExpense, ...(Array.isArray(existingFin.expenses) ? existingFin.expenses : [])],
    };

    if (typeof window !== 'undefined') {
      localStorage.setItem(`aa_financials_${brandId}`, JSON.stringify(updatedFin));
      window.dispatchEvent(new CustomEvent('aa_financials_updated', { detail: updatedFin }));
    }

    await Promise.all(
      (setRows || []).map(row => {
        const nextConcepts = [
          ...(Array.isArray(row.brand_concepts) ? row.brand_concepts.filter(c => c && c.id !== 'financials_config') : []),
          { id: 'financials_config', updated_at: new Date().toISOString(), data: updatedFin },
        ];
        return supabase
          .from('restaurant_settings')
          .update({ brand_concepts: nextConcepts, updated_at: new Date().toISOString() })
          .eq('id', row.id);
      })
    );
  } catch (err) {
    console.warn('[deliveryPlatforms] recordPlatformDifferenceExpense warning:', err);
  }
}

export function getConfiguredPlatforms(restaurantSettings) {
  const concepts = Array.isArray(restaurantSettings?.brand_concepts)
    ? restaurantSettings.brand_concepts
    : [];
  const found = concepts.find(c => c && c.id === 'delivery_platforms_config');
  return Array.isArray(found?.platforms) ? found.platforms : [];
}

export async function loadDeliveryPlatforms(supabase, brandId) {
  if (!supabase || !brandId) return [];
  const { data: rsRows, error } = await supabase
    .from('restaurant_settings')
    .select('id, location_id, brand_concepts')
    .eq('brand_id', brandId);
  if (error) throw error;
  const brandRow = (rsRows || []).find(r => !r.location_id) || (rsRows || [])[0] || null;
  return getConfiguredPlatforms(brandRow);
}

export async function saveDeliveryPlatforms(supabase, brandId, nextPlatforms = []) {
  if (!supabase || !brandId) return false;
  const { data: rsRows, error: fetchErr } = await supabase
    .from('restaurant_settings')
    .select('id, brand_concepts')
    .eq('brand_id', brandId);
  if (fetchErr) throw fetchErr;

  const conceptPayload = {
    id: 'delivery_platforms_config',
    updated_at: new Date().toISOString(),
    platforms: nextPlatforms,
  };

  await Promise.all(
    (rsRows || []).map(row => {
      const existing = Array.isArray(row.brand_concepts) ? row.brand_concepts : [];
      const nextConcepts = [
        ...existing.filter(c => c && c.id !== 'delivery_platforms_config'),
        conceptPayload,
      ];
      return supabase
        .from('restaurant_settings')
        .update({ brand_concepts: nextConcepts })
        .eq('id', row.id);
    })
  );

  return true;
}
