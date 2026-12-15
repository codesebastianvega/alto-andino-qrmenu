import { getCategoryScheduleInfo } from './businessHours.js';

// Shared projection: public menu and manual orders use identical stock, location and promotional pricing rules.
export function buildMenuProducts({ rawProducts = [], locationPrices = [], locationStatus = [], activeLocationId, restaurantSettings, allCategories = [], rawModifierGroups = [], isStorePausedForPublic = false }) {
    const grouped = {};

    // 1. Create Maps for O(1) lookups of location overrides
    // This avoids using .find() or .filter() inside the product loop
    const statusMap = new Map();
    const stockStatusMap = new Map();
    const portionsMap = new Map();
    if (activeLocationId && activeLocationId !== 'all') {
      (locationStatus || []).forEach(ls => {
        if (ls.location_id === activeLocationId) {
          statusMap.set(ls.product_id, ls.is_active);
          if (ls.stock_status) stockStatusMap.set(ls.product_id, ls.stock_status);
          if (ls.available_portions !== undefined && ls.available_portions !== null) {
            portionsMap.set(ls.product_id, ls.available_portions);
          }
        }
      });
    }

    const priceMap = new Map();
    if (activeLocationId && activeLocationId !== 'all') {
      (locationPrices || []).forEach(lp => {
        if (lp.location_id === activeLocationId) {
          priceMap.set(lp.product_id, lp.price);
        }
      });
    }

    const hasLocProductConfig = statusMap.size > 0;

    // 2. Plato / Especial del Día universal & 100% dynamic rotation
    const dailySpecialConcept = (restaurantSettings?.brand_concepts || []).find(
      c => c && (c.id === 'bento_del_dia_config' || c.id === 'daily_special_config')
    );
    const isSpecialEnabled = dailySpecialConcept ? dailySpecialConcept.enabled !== false : false;
    const specialLabel = dailySpecialConcept?.label || 'Plato del Día';
    const customPrices = dailySpecialConcept?.custom_prices || {};
    const customIncludes = dailySpecialConcept?.custom_includes || {};
    const promoPrice = Number(dailySpecialConcept?.promo_price) || 0;

    // Dynamic lookup of soup/drink modifier groups for promo-day overrides (zero hardcoding)
    const findModGroupId = (regex, fallbackId) => {
      const found = (rawModifierGroups || []).find(g => regex.test(g.name || ''));
      return found?.id || fallbackId;
    };
    const soupIncludedModId = findModGroupId(/entrada incluida/i, 'b0000b20-0000-4000-a000-000000000002');
    const soupExtraModId = findModGroupId(/agregas sopa|sopa extra/i, 'b0000b30-0000-4000-a000-000000000001');
    const drinkIncludedModId = findModGroupId(/bebida de la casa incluida/i, 'b0000b20-0000-4000-a000-000000000001');
    const standardPrice = Number(dailySpecialConcept?.standard_price) || 0;
    const weeklyScheduleEnabled = dailySpecialConcept?.weekly_schedule_enabled === true;
    const specialSchedule = dailySpecialConcept?.schedule || {};
    const manualOverride = dailySpecialConcept?.manual_override_product_id;
    const now = new Date();
    const currentDayOfWeek = now.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat

    // The active special ID: manual override, or weekly schedule ONLY when weekly_schedule_enabled is true
    const activeSpecialId = isSpecialEnabled
      ? (manualOverride || (weeklyScheduleEnabled ? specialSchedule[currentDayOfWeek] : null) || null)
      : null;

    // Platos adicionales seleccionados para el almuerzo ("Más Opciones del Día")
    // Incluye platos pausados en carta regular si el admin los seleccionó explícitamente para hoy
    const activeSecondaryIds = (isSpecialEnabled ? (
      Array.isArray(dailySpecialConcept?.secondary_product_ids)
        ? dailySpecialConcept.secondary_product_ids
        : (weeklyScheduleEnabled ? (dailySpecialConcept?.secondary_schedule?.[currentDayOfWeek] || []) : [])
    ) : []).filter(secId => {
      const raw = (rawProducts || []).find(p => p.id === secId);
      return Boolean(raw && (raw.category_id !== null || raw.is_active !== false));
    });

    // Main daily special category (physical spotlight-split OR automatic virtual 'especiales-del-dia' when enabled)
    const specialCategory = (allCategories || []).find(c =>
      c.is_active !== false && (
        c.visibility_config?.section_type === 'spotlight-split' ||
        c.slug === 'boku-bentos' ||
        c.slug === 'especiales-del-dia' ||
        (c.visibility_config?.subcategories || []).some(s => /bento del d[ií]a|plato del d[ií]a/i.test(s))
      )
    );
    const specialCategorySlug = specialCategory?.slug || (isSpecialEnabled ? 'especiales-del-dia' : null);
    const specialCategoryId = specialCategory?.id || 'virtual-especiales-del-dia';
    const specialCategoryName = specialCategory?.name || specialLabel || 'Especiales del Día';

    (rawProducts || []).forEach(product => {
      // Check if this specific item is explicitly selected as today's daily special
      const isScheduledSpecial = Boolean(activeSpecialId && product.id === activeSpecialId);
      const isSecondarySpecial = Boolean(activeSecondaryIds.includes(product.id));
      const isSpecialToday = isScheduledSpecial || isSecondarySpecial;

      // Determine regular catalog visibility
      let isVisibleInRegularCatalog = product.is_active !== false && product.stock_status !== 'out';
      if (isVisibleInRegularCatalog && activeLocationId && activeLocationId !== 'all' && hasLocProductConfig) {
        const isActiveOverride = statusMap.get(product.id);
        if (isActiveOverride === false) isVisibleInRegularCatalog = false;
        const stockOverride = stockStatusMap.get(product.id);
        if (stockOverride === 'out') isVisibleInRegularCatalog = false;
      }

      // If not visible in regular catalog AND not selected as today's special, skip completely
      if (!isVisibleInRegularCatalog && !isSpecialToday) return;

      const catSlug = product.categories?.slug || 'otros';
      const cat = (allCategories || []).find(c => c.slug === catSlug || c.id === product.category_id);
      const catSchedule = getCategoryScheduleInfo(cat, now);

      // Price determination: base price from DB or location price
      let basePrice = Number(product.price) || 0;
      if (activeLocationId && activeLocationId !== 'all') {
        const locPrice = priceMap.get(product.id);
        if (locPrice !== undefined && locPrice !== null) {
          basePrice = Number(locPrice) || 0;
        }
      }

      // Precio y modificadores para la versión ESPECIAL DEL DÍA (solo se aplican en la sección de Especiales del Día)
      let specialFinalPrice = basePrice;
      let specialOriginalPrice = null;
      if (isScheduledSpecial) {
        const itemCustom = customPrices[product.id];
        const customPromo = itemCustom && Number(itemCustom.promo_price) > 0 ? Number(itemCustom.promo_price) : 0;
        specialFinalPrice = customPromo > 0 ? customPromo : (promoPrice > 0 ? promoPrice : basePrice);
        specialOriginalPrice = basePrice > specialFinalPrice ? basePrice : null;
      } else if (isSecondarySpecial) {
        const itemCustom = customPrices[product.id];
        if (itemCustom && Number(itemCustom.promo_price) > 0) {
          specialFinalPrice = Number(itemCustom.promo_price);
          specialOriginalPrice = basePrice > specialFinalPrice ? basePrice : null;
        }
      }

      // Stock portions
      let finalStockStatus = product.stock_status || 'in';
      let finalAvailablePortions = (product.available_portions !== null && product.available_portions !== undefined)
        ? Number(product.available_portions)
        : null;
      if (activeLocationId && activeLocationId !== 'all') {
        if (stockStatusMap.has(product.id)) finalStockStatus = stockStatusMap.get(product.id);
        if (portionsMap.has(product.id)) finalAvailablePortions = portionsMap.get(product.id);
      }

      const baseModifierGroups = Array.isArray(product.modifier_groups) ? [...product.modifier_groups] : [];
      let specialModifierGroups = [...baseModifierGroups];
      if (isSpecialToday && customIncludes[product.id]) {
        const inc = customIncludes[product.id];
        if (inc.soup_included && soupIncludedModId) {
          specialModifierGroups = specialModifierGroups.filter(id => id !== soupExtraModId);
          if (!specialModifierGroups.includes(soupIncludedModId)) specialModifierGroups.push(soupIncludedModId);
        } else if (inc.soup_extra && soupExtraModId) {
          specialModifierGroups = specialModifierGroups.filter(id => id !== soupIncludedModId);
          if (!specialModifierGroups.includes(soupExtraModId)) specialModifierGroups.push(soupExtraModId);
        }
        if (inc.drink_included && drinkIncludedModId) {
          if (!specialModifierGroups.includes(drinkIncludedModId)) specialModifierGroups.push(drinkIncludedModId);
        }
      }

      const isNativeSpecialCategory = Boolean(specialCategorySlug && catSlug === specialCategorySlug);
      const regularNormalizedProduct = {
        id: product.id,
        name: product.name,
        is_active: product.is_active ?? true,
        price: isNativeSpecialCategory && isSpecialToday ? specialFinalPrice : basePrice,
        original_price: isNativeSpecialCategory && isSpecialToday ? specialOriginalPrice : null,
        is_bento_del_dia: isNativeSpecialCategory && isScheduledSpecial,
        is_daily_special: isNativeSpecialCategory && isSpecialToday,
        daily_special_label: isNativeSpecialCategory
          ? (isScheduledSpecial ? specialLabel : (isSecondarySpecial ? 'Opción del Día' : null))
          : null,
        desc: product.description || '',
        description: product.description || '',
        tags: product.tags || [],
        stock_status: finalStockStatus,
        available_portions: finalAvailablePortions,
        out_reason: product.out_reason,
        image: product.image_url,
        image_url: product.image_url,
        recipe_id: product.recipe_id,
        variants: product.variants || [],
        modifierGroups: isNativeSpecialCategory && isSpecialToday ? specialModifierGroups : baseModifierGroups,
        configOptions: product.config_options || {},
        is_upsell: product.is_upsell || false,
        requires_kitchen: product.requires_kitchen ?? true,
        station: product.station || (product.requires_kitchen === false ? 'none' : 'kitchen'),
        subcategory: isNativeSpecialCategory && isSpecialToday
          ? (isScheduledSpecial ? specialLabel : 'Más Opciones del Día')
          : product.subcategory,
        categorySlug: catSlug,
        categoryId: product.category_id,
        categoryName: cat?.name || product.categories?.name,
        is_schedule_available: isStorePausedForPublic ? false : catSchedule.isAvailableNow,
        schedule_label: isStorePausedForPublic ? '🔒 Cocina en Pausa' : catSchedule.label,
        schedule_info: catSchedule,
        is_addon: product.is_addon,
        _supabase: product
      };

      if (product.is_addon !== true) {
        if (isVisibleInRegularCatalog) {
          if (!grouped[catSlug]) grouped[catSlug] = [];
          grouped[catSlug].push(regularNormalizedProduct);
        }

        // Si este plato fue prestado como almuerzo especial desde otra categoría (ej. BOKU Bowls),
        // en su categoría nativa queda intacto (subcategoría y precio normal) y aquí se proyecta en Especiales del Día:
        if (specialCategorySlug && catSlug !== specialCategorySlug && isSpecialToday) {
          if (!grouped[specialCategorySlug]) grouped[specialCategorySlug] = [];
          grouped[specialCategorySlug].push({
            ...regularNormalizedProduct,
            is_active: true,
            stock_status: 'in',
            price: specialFinalPrice,
            original_price: specialOriginalPrice,
            modifierGroups: specialModifierGroups,
            subcategory: isScheduledSpecial ? specialLabel : 'Más Opciones del Día',
            is_bento_del_dia: isScheduledSpecial,
            is_daily_special: true,
            daily_special_label: isScheduledSpecial ? specialLabel : 'Opción del Día',
            categorySlug: specialCategorySlug,
            categoryId: specialCategoryId,
            categoryName: specialCategoryName
          });
        }
      }
    });

    return grouped;

}

export function selectManualOrderCatalog({ grouped = {}, categories = [], locationCategories = [], locationId, restaurantSettings, day = new Date().getDay() }) {
  const hidden = new Set(locationCategories.filter(link => link.location_id === locationId && link.is_active === false).map(link => link.category_id));
  const visibleCategories = categories.filter(category => category.is_active !== false && !hidden.has(category.id));
  const categoryIds = new Set(visibleCategories.map(c => c.id));
  const byId = new Map();
  for (const product of Object.values(grouped).flat()) {
    const nativeId = product._supabase?.category_id || product.category_id || product.categoryId;
    if (!product.id || !categoryIds.has(nativeId) || product.is_active === false || product.stock_status === 'out' || product.is_addon) continue;
    const existing = byId.get(product.id);
    // Si ya tenemos la proyección del Especial del Día (con precio promo y modificadores de combo),
    // no permitir que la copia regular de su categoría nativa la sobrescriba con el precio sin descuento.
    if (existing && (existing.is_daily_special || existing.is_bento_del_dia) && !(product.is_daily_special || product.is_bento_del_dia)) {
      continue;
    }
    const nativeCategory = visibleCategories.find(category => category.id === nativeId);
    // A promoted dish may have a display alias in another category. Preserve its real category and configured options.
    byId.set(product.id, { ...product, categoryId: nativeId, categorySlug: nativeCategory.slug, categoryName: nativeCategory.name });
  }
  const products = [...byId.values()];
  const concept = restaurantSettings?.brand_concepts?.find(c => c && ['bento_del_dia_config','daily_special_config'].includes(c.id));
  const enabled = Boolean(concept && concept.enabled !== false);
  const configuredPrimary = enabled ? (concept.manual_override_product_id || concept.schedule?.[day] || null) : null;
  const configuredSecondary = enabled ? (Array.isArray(concept.secondary_product_ids) ? concept.secondary_product_ids : concept.secondary_schedule?.[day] || []) : [];
  const activeSpecialId = products.some(p => p.id === configuredPrimary) ? configuredPrimary : null;
  const activeSecondaryIds = products.filter(p => p.id !== activeSpecialId && configuredSecondary.includes(p.id)).map(p => p.id);
  const dailySpecialData = { activeSpecialId, activeSecondaryIds, soupName: concept?.soup_name?.trim() || '', drinkName: concept?.drink_name?.trim() || '', label: concept?.label?.trim() || 'Plato del Día' };
  return { products, categories: visibleCategories.filter(category => products.some(p => p.categoryId === category.id)), dailySpecialData };
}

export function filterManualOrderProducts(products, category, query, specials) {
  const secondary = specials.activeSecondaryIds || [];
  const score = p => p.id === specials.activeSpecialId ? 2 : secondary.includes(p.id) ? 1 : 0;
  const search = String(query || '').trim().toLocaleLowerCase();
  return products.filter(p => (category === 'all' || (category === 'daily_specials' ? score(p) > 0 : p.categoryId === category || p.categorySlug === category)) && (!search || [p.name,p.description,p.desc,p.subcategory].some(text => String(text || '').toLocaleLowerCase().includes(search)))).sort((a,b) => score(b)-score(a));
}
