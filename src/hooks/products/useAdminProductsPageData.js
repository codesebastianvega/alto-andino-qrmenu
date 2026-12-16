import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLocation } from '../../context/LocationContext';
import { useAdminProducts } from '../useAdminProducts';
import { useCategories } from '../useCategories';
import { useMenuData } from '../../context/MenuDataContext';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../usePlan';
import { useAdminRecipes } from '../useAdminRecipes';
import { useAdminIngredients } from '../useAdminIngredients';
import { useAdminModifierGroups } from '../useAdminModifierGroups';
import { useAllergens } from '../useAllergens';
import { useLocationOverrides } from '../useLocationOverrides';
import { useRestaurantSettings } from '../useRestaurantSettings';
import { supabase } from '../../config/supabase';
import { toast } from '../../components/Toast';
import { getConfiguredPlatforms } from '../../utils/deliveryPlatforms';
import { Eye, EyeOff, Clock, AlertTriangle } from 'lucide-react';

export const STOCK_BADGE = {
  in:  { label: 'Disponible', variant: 'green' },
  low: { label: 'Stock bajo', variant: 'amber' },
  out: { label: 'Agotado',    variant: 'red'   },
};

const SYSTEM_CONCEPT_IDS = new Set([
  'operations_model',
  'telegram_dispatch',
  'bento_del_dia_config',
  'daily_special_config',
  'delivery_platforms_config',
  'vip_plans_config',
  'meal_plans_config',
]);

export const normalizeBrandConcepts = (concepts = []) => {
  if (!Array.isArray(concepts)) return [];
  return concepts
    .filter((concept) => {
      if (!concept) return false;
      if (typeof concept === 'string') return concept.trim().length > 0;
      if (typeof concept === 'object') {
        if (SYSTEM_CONCEPT_IDS.has(concept.id)) return false;
        if (concept.fulfillment_modes || concept.bot_token) return false;
        return Boolean(concept.name || concept.label);
      }
      return false;
    })
    .map((concept) => {
      if (typeof concept === 'string') {
        return { value: concept, label: concept };
      }
      const label = concept.name || concept.label;
      return { value: label, label };
    });
};

export function useAdminProductsPageData() {
  const { activeLocationId, isAllLocations, activeLocation } = useLocation();
  const { 
    products, 
    loading: loadingProd, 
    createProduct, 
    updateProduct, 
    deleteProduct, 
    toggleActive, 
    toggleStock, 
    reorderProducts,
    bulkUpdateCosts,
    refreshProducts: fetchProducts 
  } = useAdminProducts();
  const { 
    categories, 
    loading: loadingCats, 
    fetchCategories 
  } = useCategories();
  const { refetchMenuData, locations } = useMenuData();

  useEffect(() => {
    fetchCategories('all');
  }, [fetchCategories]);

  const [locationFilter, setLocationFilter] = useState(activeLocationId || 'all');

  useEffect(() => {
    setLocationFilter(activeLocationId || 'all');
  }, [activeLocationId]);

  const { activePlan } = useAuth();
  const { withinLimit, isWithinProductLimit, planName, isTrialActive } = usePlan();
  const { recipes, fetchRecipes } = useAdminRecipes();
  const { ingredients, fetchIngredients } = useAdminIngredients();
  const { modifierGroups, fetchModifierGroups } = useAdminModifierGroups(activeLocationId);
  const { allergens, loading: loadingAllergens } = useAllergens();

  useEffect(() => {
    fetchIngredients('all');
  }, [fetchIngredients]);

  const { saveProductOverrides } = useLocationOverrides();
  const [search, setSearch] = useState('');
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [catFilter, setCatFilter] = useState('all');
  const [attrFilter, setAttrFilter] = useState('all');
  const [marginFilter, setMarginFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [kpiFilter, setKpiFilter] = useState('all'); // 'all' | 'active' | 'unavailable' | 'review'
  const [showUnassigned, setShowUnassigned] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [viewingRecipe, setViewingRecipe] = useState(null);
  const hasActiveFilters = catFilter !== 'all' || attrFilter !== 'all' || marginFilter !== 'all' || kpiFilter !== 'all' || locationFilter !== 'all';

  const { settings } = useRestaurantSettings();
  const brandConceptOptions = normalizeBrandConcepts(settings?.brand_concepts || []);
  const activePlatforms = getConfiguredPlatforms(settings).filter(p => p && p.is_active !== false);

  const updateProductPlatformPrice = useCallback(async (product, platformId, newPriceRaw) => {
    if (!product?.id || !platformId) return false;
    const val = Math.max(0, Number(newPriceRaw) || 0);
    const prevCfg = product.config_options && typeof product.config_options === 'object' ? product.config_options : {};
    const prevMap = prevCfg.platform_prices && typeof prevCfg.platform_prices === 'object' ? { ...prevCfg.platform_prices } : {};
    if (val > 0) prevMap[platformId] = val;
    else delete prevMap[platformId];
    const nextCfg = { ...prevCfg, platform_prices: prevMap };
    const { error } = await supabase
      .from('products')
      .update({ config_options: nextCfg })
      .eq('id', product.id);
    if (!error) {
      fetchProducts(activeLocationId);
      if (refetchMenuData) refetchMenuData();
      return true;
    }
    return false;
  }, [fetchProducts, activeLocationId, refetchMenuData]);

  // Edición rápida de precio directo en línea (sin abrir el formulario completo)
  const updateProductDirectPrice = useCallback(async (product, newPriceRaw) => {
    if (!product?.id) return false;
    const val = Math.max(0, Math.round(Number(newPriceRaw) || 0));
    if (val === Number(product.price || 0)) return false;
    const { error } = await supabase
      .from('products')
      .update({ price: val, updated_at: new Date().toISOString() })
      .eq('id', product.id);
    if (!error) {
      toast.success(`Precio de ${product.name} actualizado a $${val.toLocaleString('es-CO')}`);
      fetchProducts(activeLocationId);
      if (refetchMenuData) refetchMenuData();
      return true;
    }
    toast.error('No se pudo actualizar el precio');
    return false;
  }, [fetchProducts, activeLocationId, refetchMenuData]);

  // Control unificado de 3 estados (Disponible / Agotado hoy / Oculto)
  const setProductUnifiedState = useCallback(async (product, nextState) => {
    if (!product?.id) return false;
    let payload = {};
    if (nextState === 'available') {
      payload = { is_active: true, stock_status: 'in' };
    } else if (nextState === 'low_stock') {
      payload = { is_active: true, stock_status: 'low' };
    } else if (nextState === 'out_of_stock') {
      payload = { is_active: true, stock_status: 'out' };
    } else if (nextState === 'hidden') {
      payload = { is_active: false };
    } else {
      return false;
    }
    const { error } = await supabase
      .from('products')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', product.id);
    if (!error) {
      const label =
        nextState === 'available' ? 'Disponible' :
        nextState === 'low_stock' ? 'Stock bajo' :
        nextState === 'out_of_stock' ? 'Agotado hoy' : 'Oculto';
      toast.success(`${product.name}: ${label}`);
      fetchProducts(activeLocationId);
      if (refetchMenuData) refetchMenuData();
      return true;
    }
    toast.error('No se pudo cambiar el estado');
    return false;
  }, [fetchProducts, activeLocationId, refetchMenuData]);

  // Vincular categoría a la sede activa en 1 clic (resuelve "Cat. no vinculada")
  const linkCategoryToLocation = useCallback(async (categoryId, locId) => {
    const targetLoc = locId && locId !== 'all' ? locId : activeLocationId;
    if (!categoryId || !targetLoc) return false;
    try {
      const { error } = await supabase
        .from('location_categories')
        .upsert(
          { location_id: targetLoc, category_id: categoryId, is_active: true },
          { onConflict: 'location_id,category_id' }
        );
      if (error) throw error;
      toast.success('Categoría activada en esta sede');
      await fetchCategories('all');
      fetchProducts(activeLocationId);
      if (refetchMenuData) refetchMenuData();
      return true;
    } catch (err) {
      console.error('Error vinculando categoría a sede:', err);
      toast.error('No se pudo activar la categoría en la sede');
      return false;
    }
  }, [activeLocationId, fetchCategories, fetchProducts, refetchMenuData]);

  // Duplicar plato (abre ProductForm precargado sin id)
  const handleDuplicate = useCallback((product) => {
    if (!product) return;
    const copy = {
      ...product,
      id: undefined,
      name: `${product.name} (Copia)`,
    };
    setEditingProduct(copy);
    setIsFormOpen(true);
    setConfirmDelete(null);
  }, []);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [isBulkEditorOpen, setIsBulkEditorOpen] = useState(false);
  const [isDailySpecialOpen, setIsDailySpecialOpen] = useState(false);

  // Reorder mode state
  const [reorderMode, setReorderMode] = useState(false);
  const [orderedList, setOrderedList] = useState([]);
  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);
  const dragItem = useRef(null);
  const dragOverItem = useRef(null);

  const maxProducts = activePlan?.max_products ?? null;

  useEffect(() => { 
    fetchRecipes(); 
    fetchModifierGroups();
  }, [fetchRecipes, fetchModifierGroups]);

  const enterReorderMode = useCallback((categoryIdOverride = null) => {
    const targetCat = categoryIdOverride || catFilter;
    if (!targetCat || targetCat === 'all') return;
    if (categoryIdOverride && categoryIdOverride !== catFilter) {
      setCatFilter(categoryIdOverride);
    }
    const sorted = products
      .filter(p => !p.is_addon && p.category_id === targetCat)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    setOrderedList(sorted);
    setReorderMode(true);
    setSearch('');
  }, [catFilter, products]);

  const exitReorderMode = () => {
    setReorderMode(false);
    setOrderedList([]);
    setDragIdx(null);
    setOverIdx(null);
  };

  const saveOrder = async () => {
    await reorderProducts(orderedList);
    exitReorderMode();
  };

  const handleDragStart = (idx) => {
    dragItem.current = idx;
    setDragIdx(idx);
  };
  const handleDragEnter = (idx) => {
    dragOverItem.current = idx;
    setOverIdx(idx);
  };
  const handleDragEnd = () => {
    if (dragItem.current === null || dragOverItem.current === null) {
      setDragIdx(null);
      setOverIdx(null);
      return;
    }
    const list = [...orderedList];
    const [dragged] = list.splice(dragItem.current, 1);
    list.splice(dragOverItem.current, 0, dragged);
    setOrderedList(list);
    dragItem.current = null;
    dragOverItem.current = null;
    setDragIdx(null);
    setOverIdx(null);
  };

  const getVisibilityStatus = useCallback((product) => {
    if (locationFilter === 'all') return { status: 'no_filter', label: '—', icon: null, color: '' };

    const locStatus = product.location_product_status?.find(s => s.location_id === locationFilter);
    if (!locStatus || locStatus.is_active === false) {
      return { status: 'not_linked', label: 'No vinculado', icon: EyeOff, color: 'text-red-500 bg-red-50 border-red-100' };
    }

    const cat = categories.find(c => c.id === product.category_id);
    if (!cat) {
      return { status: 'no_category', label: 'Sin categoría', icon: AlertTriangle, color: 'text-orange-500 bg-orange-50 border-orange-100' };
    }
    const catLinked = cat.location_categories?.some(lc => lc.location_id === locationFilter && lc.is_active !== false);
    if (!catLinked) {
      return { status: 'cat_not_linked', label: 'Cat. no vinculada', icon: AlertTriangle, color: 'text-orange-500 bg-orange-50 border-orange-100' };
    }

    const now = new Date();
    const currentDay = now.getDay();
    const config = cat.visibility_config || {};
    const allowedDays = config.days || [0, 1, 2, 3, 4, 5, 6];
    if (!allowedDays.includes(currentDay)) {
      return { status: 'day_blocked', label: 'Fuera de día', icon: Clock, color: 'text-blue-500 bg-blue-50 border-blue-100' };
    }
    if (cat.available_from || cat.available_to) {
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const parseTime = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
      const from = parseTime(cat.available_from);
      const to = parseTime(cat.available_to);
      if (from !== null && to !== null) {
        const inRange = from < to
          ? (currentMinutes >= from && currentMinutes <= to)
          : (currentMinutes >= from || currentMinutes <= to);
        if (!inRange) {
          return { status: 'time_blocked', label: 'Fuera de horario', icon: Clock, color: 'text-blue-500 bg-blue-50 border-blue-100' };
        }
      }
    }

    return { status: 'visible', label: 'Visible', icon: Eye, color: 'text-green-600 bg-green-50 border-green-100' };
  }, [locationFilter, categories]);

  const isAtLimit = !isTrialActive && !isWithinProductLimit;

  // Catálogo base válido (sin adiciones ni archivados, respetando filtro de sede SOLO si hay varias sedes)
  const hasMultipleLocations = Array.isArray(locations) && locations.length > 1;

  const baseCatalog = useMemo(() => {
    return products.filter(p => {
      if (p.is_addon) return false;
      if (!p.category_id && p.is_active === false) return false;

      // Solo filtrar por asignación de sede cuando la marca tiene múltiples sedes y el usuario filtró una sede
      if (hasMultipleLocations && locationFilter !== 'all') {
        const locStatus = p.location_product_status?.find(s => s.location_id === locationFilter);
        const isAssigned = locStatus && locStatus.is_active === true;
        return showUnassigned ? !isAssigned : isAssigned;
      }
      return true;
    });
  }, [products, hasMultipleLocations, locationFilter, showUnassigned]);

  // KPIs ejecutivos del catálogo
  const catalogKpis = useMemo(() => {
    let activeCount = 0;
    let unavailableCount = 0;
    let needsReviewCount = 0;
    let marginSum = 0;
    let marginCount = 0;

    for (const p of baseCatalog) {
      const isAvail = p.is_active !== false && p.stock_status !== 'out';
      if (isAvail) activeCount += 1;
      else unavailableCount += 1;

      const price = Number(p.price || 0);
      const cost = Number(p.cost || 0);
      const margin = price > 0 && cost > 0 ? ((price - cost) / price) * 100 : null;
      if (margin !== null) {
        marginSum += margin;
        marginCount += 1;
      }

      const lacksRecipe = !p.recipe_id;
      const lacksCost = cost <= 0;
      const lowMargin = margin !== null && margin < 25;
      if (lacksRecipe || lacksCost || lowMargin) {
        needsReviewCount += 1;
      }
    }

    return {
      totalCount: baseCatalog.length,
      activeCount,
      unavailableCount,
      needsReviewCount,
      avgMargin: marginCount > 0 ? Math.round(marginSum / marginCount) : 0,
    };
  }, [baseCatalog]);

  const filtered = baseCatalog.filter(p => {
    const matchSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      String(p.description || '').toLowerCase().includes(search.toLowerCase());
    const matchCat    = catFilter === 'all' || p.category_id === catFilter;

    let matchKpi = true;
    if (kpiFilter === 'active') {
      matchKpi = p.is_active !== false && p.stock_status !== 'out';
    } else if (kpiFilter === 'unavailable') {
      matchKpi = p.is_active === false || p.stock_status === 'out';
    } else if (kpiFilter === 'review') {
      const price = Number(p.price || 0);
      const cost = Number(p.cost || 0);
      const margin = price > 0 && cost > 0 ? ((price - cost) / price) * 100 : null;
      matchKpi = !p.recipe_id || cost <= 0 || (margin !== null && margin < 25);
    }

    let matchAttr = true;
    if (attrFilter === 'upsell') matchAttr = p.is_upsell;
    else if (attrFilter === 'kitchen') matchAttr = p.station === 'kitchen' || (!p.station && p.requires_kitchen !== false);
    else if (attrFilter === 'bar') matchAttr = p.station === 'bar';
    else if (attrFilter === 'no_kitchen') matchAttr = p.station === 'none' || p.requires_kitchen === false;
    else if (attrFilter === 'packaging') matchAttr = (p.packaging_fee || 0) > 0;

    let matchMargin = true;
    if (marginFilter !== 'all') {
      if (p.price > 0 && (p.cost || 0) > 0) {
        const margin = ((p.price - (p.cost || 0)) / p.price) * 100;
        if (marginFilter === 'high') matchMargin = margin >= 45;
        else if (marginFilter === 'med') matchMargin = margin >= 25 && margin < 45;
        else if (marginFilter === 'low') matchMargin = margin < 25;
      } else {
        matchMargin = false;
      }
    }

    const matchBrand = brandFilter === 'all' || p.brand_concept === brandFilter;

    return matchSearch && matchCat && matchKpi && matchAttr && matchMargin && matchBrand;
  }).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  const handleEdit   = (p) => { setEditingProduct(p); setIsFormOpen(true); setConfirmDelete(null); };
  const handleCreate = ()  => { setEditingProduct(null); setIsFormOpen(true); setConfirmDelete(null); };
  const handleDelete = async (id) => {
    await deleteProduct(id);
    setConfirmDelete(null);
  };
  const handleSave = async (data, overrides) => {
    const isRealEdit = Boolean(editingProduct?.id);
    const result = isRealEdit
      ? await updateProduct(editingProduct.id, data)
      : await createProduct(data);
    
    if (result) {
      const productId = editingProduct?.id || result.id;
      if (productId && overrides) {
        const structuredOverrides = {
          prices: overrides.map(o => {
            const parsed = typeof o.price === 'string' ? parseFloat(o.price) : o.price;
            return { 
              location_id: o.location_id, 
              price: (parsed === '' || parsed === null || isNaN(parsed)) ? null : parsed
            };
          }),
          status: overrides.map(o => ({
            location_id: o.location_id,
            is_active: o.is_active,
            stock_status: o.stock_status
          }))
        };
        await saveProductOverrides(productId, structuredOverrides);
      }
      setIsFormOpen(false);
      setEditingProduct(null);
      if (refetchMenuData) refetchMenuData();
    }
  };

  const isLoading = (loadingProd && products.length === 0) || (loadingCats && categories.length === 0);

  return {
    // Data & loading
    products,
    categories,
    recipes,
    ingredients,
    modifierGroups,
    allergens,
    locations,
    activeLocation,
    activeLocationId,
    isLoading,
    isAtLimit,
    maxProducts,
    planName,
    isTrialActive,

    // Filters
    search,
    setSearch,
    isFiltersOpen,
    setIsFiltersOpen,
    catFilter,
    setCatFilter,
    kpiFilter,
    setKpiFilter,
    catalogKpis,
    baseCatalog,
    attrFilter,
    setAttrFilter,
    marginFilter,
    setMarginFilter,
    brandFilter,
    setBrandFilter,
    locationFilter,
    setLocationFilter,
    showUnassigned,
    setShowUnassigned,
    hasActiveFilters,
    brandConceptOptions,
    activePlatforms,
    updateProductPlatformPrice,
    updateProductDirectPrice,
    setProductUnifiedState,
    linkCategoryToLocation,
    handleDuplicate,
    viewingRecipe,
    setViewingRecipe,
    filtered,

    // Reorder mode
    reorderMode,
    orderedList,
    dragIdx,
    overIdx,
    enterReorderMode,
    exitReorderMode,
    saveOrder,
    handleDragStart,
    handleDragEnter,
    handleDragEnd,

    // Modals & form state
    isFormOpen,
    setIsFormOpen,
    editingProduct,
    setEditingProduct,
    confirmDelete,
    setConfirmDelete,
    isBulkEditorOpen,
    setIsBulkEditorOpen,
    isDailySpecialOpen,
    setIsDailySpecialOpen,
    isLinkModalOpen,
    setIsLinkModalOpen,

    // Actions
    handleEdit,
    handleCreate,
    handleDelete,
    handleSave,
    toggleActive,
    toggleStock,
    bulkUpdateCosts,
    fetchProducts,
    refetchMenuData,
    getVisibilityStatus,
  };
}
