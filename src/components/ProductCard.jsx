import React from "react";
import { formatCOP } from "@/utils/money";
import { slugify } from "@/utils/stock";
import { getProductImage } from "@/utils/images";
import { StatusChip } from "./Buttons";
import { toast } from "./Toast";
import AAImage, { globalLoadedImageCache } from "@/components/ui/AAImage";
import { useMenuData } from "@/context/MenuDataContext";

// Comentario guia encima de donde uses <img> o <AAImage>:
{/* Las imagenes de producto se configuran en src/utils/images.js.
    Coloca las fotos en /public/img/products y mapea claves en IMAGE_MAP. */}

const ProductCard = React.memo(({ item, onAdd, onQuickView, variant = "standard", isHero = false, allergens = [], priority = false }) => {
  if (!item) return null;

  const productId = item.id || slugify(item.name);
  const { modifierGroups: allModifierGroups } = useMenuData();

  // Chips dinámicos basados EXCLUSIVAMENTE en los modificadores reales asignados al producto (0% texto quemado)
  const dynamicIncludedChips = React.useMemo(() => {
    const ids = Array.isArray(item.modifierGroups) ? item.modifierGroups : [];
    if (ids.length === 0 || !Array.isArray(allModifierGroups)) return [];
    const groups = ids
      .map(gid => allModifierGroups.find(g => g.id === gid))
      .filter(Boolean);
    const chips = [];
    if (groups.some(g => /entrada incluida/i.test(g.name || ''))) {
      chips.push({ icon: '🥣', label: 'Entrada / Sopa incluida' });
    }
    if (groups.some(g => /bebida.*incluida/i.test(g.name || ''))) {
      chips.push({ icon: '🥤', label: 'Bebida de la casa incluida' });
    }
    if (groups.some(g => /agregas sopa|sopa extra/i.test(g.name || ''))) {
      chips.push({ icon: '🥣', label: 'Sopa opcional (+$3.000)' });
    }
    return chips;
  }, [item.modifierGroups, allModifierGroups]);
  
  // Find emojis for the tags the product has
  const productAllergens = React.useMemo(() => (item.tags || []).map(tagName => {
    return allergens.find(a => a.name === tagName && a.type !== 'diet');
  }).filter(Boolean), [item.tags, allergens]);

  const productDiets = React.useMemo(() => (item.tags || []).map(tagName => {
    return allergens.find(a => a.name === tagName && a.type === 'diet');
  }).filter(Boolean), [item.tags, allergens]);
  
  // Use stock_status from database (Supabase)
  const isOutOfStock = item.stock_status === 'out';
  const availablePortions = item.available_portions !== null && item.available_portions !== undefined ? Number(item.available_portions) : null;
  const isLastPortion = !isOutOfStock && availablePortions === 1;
  const isLowPortions = !isOutOfStock && availablePortions !== null && availablePortions > 1 && availablePortions <= 3;
  const isScheduleRestricted = item.is_schedule_available === false;
  const scheduleNotice = item.schedule_label || "Fuera de horario";
  const isOut = isOutOfStock;
  
  const product = React.useMemo(() => ({
    ...item,
    productId,
    id: isOutOfStock ? undefined : productId,
    title: item.name,
    name: item.name,
    subtitle: item.desc || item.description,
    description: item.description || item.desc,
    price: item.price,
    image: item.image || item.image_url,
    image_url: item.image_url || item.image,
    is_schedule_available: !isScheduleRestricted,
    schedule_label: scheduleNotice,
  }), [item, productId, isOutOfStock, isScheduleRestricted, scheduleNotice]);

  const imageSrc = getProductImage(product);
  const [imgLoaded, setImgLoaded] = React.useState(() => {
    return Boolean(imageSrc && globalLoadedImageCache.has(imageSrc));
  });
  React.useEffect(() => {
    if (imageSrc && globalLoadedImageCache.has(imageSrc)) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [imageSrc]);

  const handleQuickView = React.useCallback(() => onQuickView?.(product), [onQuickView, product]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleQuickView();
    }
  };

  const handleAdd = (e) => {
    e.stopPropagation();
    if (isOutOfStock) {
      toast("Producto agotado");
      return;
    }

    const hasModifiers = product.modifierGroups && product.modifierGroups.length > 0;
    if (hasModifiers) {
      handleQuickView();
      return;
    }

    if (isScheduleRestricted) {
      toast(`📅 Pre-orden agregada (${scheduleNotice})`);
    }
    onAdd?.({ productId, name: item.name, price: item.price, qty: 1, packaging_fee: item.packaging_fee, image_url: item.image_url || item.image });
  };

  // VARIANTES DE DISEÑO
  const isCompact = variant === "compact";
  const isMinimal = variant === "minimal";
  const isCompactGrid = variant === "compact-grid";
  const isWide = variant === "wide";
  const isHeroSpotlight = variant === "hero-spotlight";

  if (isHeroSpotlight) {
    return (
      <article
        className={`group relative flex flex-col h-full rounded-2xl bg-white p-3.5 sm:p-4 border ${
          isOutOfStock 
            ? "opacity-75 grayscale bg-neutral-100/70 border-neutral-300" 
            : isScheduleRestricted 
            ? "border-amber-300/80 opacity-80 saturate-[0.88] bg-neutral-50/60" 
            : "border-amber-300/80 hover:border-amber-400 shadow-sm hover:shadow-md"
        } transition-all duration-300 cursor-pointer overflow-hidden`}
        onClick={handleQuickView}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="button"
      >
        {/* Bento del Día Top Badge */}
        {item.is_bento_del_dia && (
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-900 bg-amber-100/90 px-2.5 py-1 rounded-full border border-amber-300/80 shadow-2xs">
              <span className="inline-block animate-pulse">🔥</span> {item.daily_special_label || "Plato del Día"}
            </span>
            {item.original_price && item.original_price > item.price && (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Ahorras {formatCOP(item.original_price - item.price)}
              </span>
            )}
          </div>
        )}

        {/* Big Hero Image */}
        {imageSrc && (
          <div className="relative w-full aspect-[16/10] sm:aspect-[4/3] rounded-xl overflow-hidden bg-neutral-100 mb-3 shrink-0">
            {!imgLoaded && (
              <div className="absolute inset-0 bg-neutral-100 flex items-center justify-center pointer-events-none">
                <span className="text-[11px] font-bold text-neutral-300 tracking-wider">BOKU BENTO</span>
              </div>
            )}
            <AAImage
              src={imageSrc}
              alt={item.name || "Producto"}
              priority={true}
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgLoaded(false)}
              className={`h-full w-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out ${
                isOutOfStock ? "grayscale contrast-90 brightness-95" : ""
              } opacity-100`}
              width={600}
              height={450}
            />
            {isOutOfStock && (
              <div className="absolute inset-0 bg-neutral-900/35 backdrop-grayscale flex items-center justify-center z-10 pointer-events-none">
                <span className="bg-neutral-900/85 backdrop-blur-md text-white font-extrabold text-[11px] px-3 py-1 rounded-full uppercase tracking-wider shadow-sm flex items-center gap-1.5">
                  <span>🚫</span>
                  <span>Agotado por hoy</span>
                </span>
              </div>
            )}
            {/* Allergens / Diets badge */}
            {(productAllergens.length > 0 || productDiets.length > 0) && (
              <div className="absolute top-2.5 right-2.5 flex gap-1 items-center z-10 pointer-events-none">
                {productDiets.map((diet) => (
                  <span key={diet.id} title={diet.name} className="bg-black/50 backdrop-blur-md rounded-full px-1.5 py-0.5 border border-white/20 text-white text-[11px] leading-none">
                    {diet.emoji}
                  </span>
                ))}
                {productAllergens.map((alg) => (
                  <span key={alg.id} title={alg.name} className="bg-red-950/70 backdrop-blur-md rounded-full px-1.5 py-0.5 border border-red-400/30 text-white text-[11px] leading-none">
                    {alg.emoji}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Content */}
        <div className="flex flex-col flex-1">
          <h3 className="font-extrabold text-neutral-900 text-base sm:text-lg leading-snug tracking-tight group-hover:text-amber-800 transition-colors">
            {item.name}
          </h3>

          {item.desc && (
            <p className="mt-2 text-xs sm:text-[13px] leading-relaxed text-neutral-700">
              {item.desc}
            </p>
          )}

          {/* Chips dinámicos: solo muestra lo que el plato realmente tiene configurado en sus modificadores */}
          {dynamicIncludedChips.length > 0 && (
            <div className="mt-3 pt-3 border-t border-amber-200/60 flex flex-wrap gap-1.5">
              {dynamicIncludedChips.map((chip, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50/80 border border-amber-200/60 text-xs font-bold text-amber-950"
                >
                  <span>{chip.icon}</span>
                  <span>{chip.label}</span>
                </div>
              ))}
            </div>
          )}

          {/* Badges de Dietas y Alérgenos */}
          {(productDiets.length > 0 || productAllergens.length > 0) && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {productDiets.map((diet) => (
                <span key={diet.id} className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  <span>{diet.emoji}</span>
                  <span>{diet.name}</span>
                </span>
              ))}
              {productAllergens.map((alg) => (
                <span key={alg.id} className="inline-flex items-center gap-1 text-[10px] font-bold text-red-800 bg-red-50 px-2 py-0.5 rounded-md border border-red-200">
                  <span>{alg.emoji}</span>
                  <span>Contiene {alg.name}</span>
                </span>
              ))}
            </div>
          )}

          {/* Micro-banner ecológico */}
          <div className="mt-3 text-[10px] text-neutral-400 flex items-center gap-1.5">
            <span className="text-emerald-600 font-bold">✓</span>
            <span>Empaque kraft térmico biodegradable incluido</span>
          </div>

          {isOutOfStock ? (
            <div className="mt-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-rose-800 bg-rose-50 px-3 py-1 rounded-lg border border-rose-200 shadow-2xs">
                🚫 Agotado por hoy
              </span>
            </div>
          ) : isLastPortion ? (
            <div className="mt-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-900 bg-amber-100 px-3 py-1 rounded-lg border border-amber-300 animate-pulse shadow-2xs">
                🔥 ¡Última porción disponible!
              </span>
            </div>
          ) : isLowPortions ? (
            <div className="mt-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 px-3 py-1 rounded-lg border border-amber-200">
                ⚡ Solo quedan {availablePortions} porciones
              </span>
            </div>
          ) : null}

          {/* Price & CTA Button */}
          <div className="mt-auto pt-3.5 flex items-center justify-between gap-3 border-t border-neutral-100">
            <div className="flex flex-col">
              {item.original_price && item.original_price > item.price && (
                <span className="text-xs text-neutral-400 line-through font-bold leading-none mb-0.5">
                  {formatCOP(item.original_price)}
                </span>
              )}
              <div className="text-lg sm:text-xl font-black text-neutral-900 tracking-tight">
                {typeof item.price === "number" ? formatCOP(item.price) : item.price}
              </div>
            </div>

            {isScheduleRestricted ? (
              <button
                type="button"
                onClick={handleAdd}
                disabled={isOutOfStock}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs transition-all cursor-pointer active:scale-95 shadow-2xs touch-manipulation shrink-0"
                title={scheduleNotice}
              >
                <span>📅</span>
                <span className="text-xs">Programar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAdd}
                disabled={isOutOfStock}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-xl bg-brand-primary hover:brightness-105 active:scale-95 text-white font-bold text-xs shadow-xs transition-all cursor-pointer touch-manipulation shrink-0"
              >
                <span>Pedir</span>
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  if (isWide) {
    return (
      <article
        className={`group relative flex flex-col sm:flex-row w-full rounded-2xl bg-white p-3 sm:p-4 border ${
          isOutOfStock
            ? "opacity-75 grayscale bg-neutral-100/70 border-neutral-300"
            : isScheduleRestricted
            ? "border-amber-300/80 opacity-80 saturate-[0.88] bg-neutral-50/60"
            : "border-neutral-200/90 hover:border-amber-300/90 shadow-2xs hover:shadow-md"
        } transition-all duration-300 cursor-pointer overflow-hidden gap-3.5 sm:gap-4 items-center`}
        onClick={handleQuickView}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="button"
      >
        {/* Left: Image (stacked on mobile, side-by-side on sm+) */}
        {imageSrc ? (
          <div className="relative w-full sm:w-44 md:w-48 aspect-[16/10] sm:aspect-square rounded-xl overflow-hidden bg-neutral-100 shrink-0">
            {!imgLoaded && (
              <div className="absolute inset-0 bg-neutral-100 flex items-center justify-center pointer-events-none">
                <span className="text-[10px] font-bold text-neutral-300 tracking-wider">BOKU</span>
              </div>
            )}
            <AAImage
              src={imageSrc}
              alt={item.name || "Producto"}
              priority={priority}
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgLoaded(false)}
              className={`h-full w-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out ${
                isOutOfStock ? "grayscale contrast-90 brightness-95" : ""
              } opacity-100`}
              width={300}
              height={300}
            />
            {isOutOfStock && (
              <div className="absolute inset-0 bg-neutral-900/35 backdrop-grayscale flex items-center justify-center z-10 pointer-events-none">
                <span className="bg-neutral-900/85 backdrop-blur-md text-white font-extrabold text-[10px] px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow-sm flex items-center gap-1">
                  <span>🚫</span>
                  <span>Agotado</span>
                </span>
              </div>
            )}
            {/* Allergens / Diets badge overlay */}
            {(productAllergens.length > 0 || productDiets.length > 0) && (
              <div className="absolute top-2 right-2 flex gap-1 items-center z-10 pointer-events-none">
                {productDiets.map((diet) => (
                  <span key={diet.id} title={diet.name} className="bg-black/50 backdrop-blur-md rounded-full px-1.5 py-0.5 border border-white/20 text-white text-[10px] leading-none">
                    {diet.emoji}
                  </span>
                ))}
                {productAllergens.map((alg) => (
                  <span key={alg.id} title={alg.name} className="bg-red-950/70 backdrop-blur-md rounded-full px-1.5 py-0.5 border border-red-400/30 text-white text-[10px] leading-none">
                    {alg.emoji}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="relative w-full sm:w-44 md:w-48 aspect-[16/10] sm:aspect-square rounded-xl overflow-hidden bg-neutral-100 shrink-0 flex items-center justify-center">
            <span className="text-[10px] font-bold text-neutral-300 tracking-wider">BOKU</span>
          </div>
        )}

        {/* Right: Content */}
        <div className="flex flex-col flex-1 min-w-0 justify-between self-stretch py-0.5 w-full">
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {item.is_bento_del_dia && (
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-900 bg-amber-100/90 px-2 py-0.5 rounded-full border border-amber-300 shadow-2xs">
                  <span>🔥</span> {item.daily_special_label || "Opción del Día"}
                </span>
              )}
              {item.original_price && item.original_price > item.price && (
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  Ahorras {formatCOP(item.original_price - item.price)}
                </span>
              )}
            </div>

            <h3 className="font-extrabold text-neutral-900 text-base sm:text-lg leading-snug tracking-tight group-hover:text-amber-800 transition-colors mt-1 line-clamp-1">
              {item.name}
            </h3>

            {item.desc && (
              <p className="mt-1 text-xs sm:text-[13px] leading-relaxed text-neutral-600 line-clamp-2">
                {item.desc}
              </p>
            )}

            {/* Daily special combo badge */}
            {item.is_bento_del_dia && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-amber-950 bg-amber-50/90 border border-amber-200/80 px-2.5 py-1 rounded-lg">
                <span>🥣</span>
                <span className="truncate">Combo: Crema / Fruta (16 oz) + Bebida de la Casa</span>
              </div>
            )}

            {/* Diets & allergens badges */}
            {(productDiets.length > 0 || productAllergens.length > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {productDiets.map((diet) => (
                  <span key={diet.id} className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    <span>{diet.emoji}</span>
                    <span>{diet.name}</span>
                  </span>
                ))}
                {productAllergens.map((alg) => (
                  <span key={alg.id} className="inline-flex items-center gap-1 text-[9px] font-bold text-red-800 bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                    <span>{alg.emoji}</span>
                    <span>Contiene {alg.name}</span>
                  </span>
                ))}
              </div>
            )}

            {isOutOfStock ? (
              <div className="mt-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-rose-800 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                  🚫 Agotado
                </span>
              </div>
            ) : isLastPortion ? (
              <div className="mt-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-900 bg-amber-100 px-2 py-0.5 rounded border border-amber-300 animate-pulse">
                  🔥 ¡Última porción!
                </span>
              </div>
            ) : isLowPortions ? (
              <div className="mt-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  ⚡ Quedan {availablePortions} porciones
                </span>
              </div>
            ) : null}
          </div>

          {/* Price & CTA Button */}
          <div className="mt-3 pt-2.5 flex items-center justify-between gap-3 border-t border-neutral-100">
            <div className="flex flex-col">
              {item.original_price && item.original_price > item.price && (
                <span className="text-[11px] text-neutral-400 line-through font-bold leading-none mb-0.5">
                  {formatCOP(item.original_price)}
                </span>
              )}
              <div className="text-base sm:text-lg font-black text-neutral-900 tracking-tight">
                {typeof item.price === "number" ? formatCOP(item.price) : item.price}
              </div>
            </div>

            {isScheduleRestricted ? (
              <button
                type="button"
                onClick={handleAdd}
                disabled={isOutOfStock}
                className="flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs transition-all cursor-pointer active:scale-95 shadow-2xs touch-manipulation shrink-0"
                title={scheduleNotice}
              >
                <span>📅</span>
                <span>Programar</span>
              </button>
            ) : (
              <button
                type="button"
                aria-label={`Agregar ${item.name || "producto"}`}
                onClick={handleAdd}
                disabled={isOutOfStock}
                className="flex items-center justify-center rounded-full bg-brand-primary text-white font-bold shadow-md shadow-brand-primary/25 transition-all duration-200 active:scale-90 hover:scale-105 h-10 w-10 text-xl touch-manipulation shrink-0"
              >
                <span style={{ transform: "translateY(-1px)" }}>+</span>
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  if (isMinimal) {
    return (
      <article
        className={`group relative flex items-center justify-between p-3 transition-all duration-300 ${
          isOutOfStock 
            ? "opacity-75 grayscale bg-neutral-100/75 border border-neutral-200" 
            : isScheduleRestricted 
            ? "opacity-80 bg-neutral-50/60" 
            : "hover:bg-neutral-50"
        } rounded-xl bg-white border-b border-neutral-100 last:border-0`}
        onClick={handleQuickView}
      >
        <div className="flex flex-col flex-1 pr-4">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="text-sm font-bold text-neutral-900 leading-tight">{item.name}</h3>
            {isOutOfStock ? (
              <span className="text-[10px] font-black uppercase text-rose-800 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                🚫 Agotado
              </span>
            ) : isLastPortion ? (
              <span className="text-[10px] font-black uppercase text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300 animate-pulse">
                🔥 ¡Última porción!
              </span>
            ) : isLowPortions ? (
              <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                ⚡ Quedan {availablePortions}
              </span>
            ) : isScheduleRestricted ? (
              <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                🕒 {scheduleNotice}
              </span>
            ) : null}
          </div>
          {item.desc && <p className="text-[11px] text-neutral-500 line-clamp-1 mt-0.5">{item.desc}</p>}
        </div>
        <div className="flex items-center gap-3">
          <div className="flex flex-col items-end">
            {item.original_price && item.original_price > item.price && (
              <span className="text-[10px] text-neutral-400 line-through font-semibold leading-none">
                {formatCOP(item.original_price)}
              </span>
            )}
            <span className="text-[13px] font-extrabold text-neutral-900 pr-1">
              {typeof item.price === "number" ? formatCOP(item.price) : item.price}
            </span>
          </div>
          {isScheduleRestricted ? (
            <button
              type="button"
              onClick={handleAdd}
              disabled={isOutOfStock}
              className="px-3 py-2 min-h-[38px] flex items-center gap-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold shadow-2xs touch-manipulation shrink-0 cursor-pointer active:scale-95"
              title={scheduleNotice}
            >
              <span>📅</span>
              <span>Programar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              disabled={isOutOfStock}
              className="h-9 w-9 flex items-center justify-center rounded-full bg-brand-primary text-white font-bold shadow-sm transition-all active:scale-95 disabled:opacity-40 touch-manipulation shrink-0 cursor-pointer"
            >
              <span style={{ transform: "translateY(-1px)" }}>+</span>
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <article
      className={`group relative flex h-full w-full overflow-hidden transition-all duration-300 ${
        isOutOfStock 
          ? "opacity-75 grayscale bg-neutral-100/75 border-neutral-300" 
          : isScheduleRestricted 
          ? "opacity-80 saturate-[0.88] bg-neutral-50/50 hover:shadow-md" 
          : "hover:shadow-xl hover:-translate-y-1"
      } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 rounded-2xl bg-white text-neutral-900 border border-black/5 ${
        isCompact ? "p-1.5 flex-row" : "p-1 md:p-2.5 flex-col"
      } ${
        isCompactGrid ? "p-1 flex-col" : ""
      } ${
        isHero ? "lg:flex-row" : ""
      }`}
      onClick={handleQuickView}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="button"
    >
      {imageSrc ? (
        <div className={`relative overflow-hidden bg-neutral-100 ${
          isCompact ? "h-20 w-20 rounded-xl flex-shrink-0" 
          : isHero ? "w-full aspect-[4/3] lg:w-1/2 lg:aspect-auto lg:h-full lg:self-stretch rounded-xl shrink-0" 
          : "w-full aspect-[4/3] rounded-xl shrink-0"
        }`}>
          {!imgLoaded && (
            <div className="absolute inset-0 bg-neutral-100 flex items-center justify-center pointer-events-none">
              <span className="text-[10px] font-bold text-neutral-300 tracking-wider">BOKU</span>
            </div>
          )}
          <AAImage
            src={imageSrc}
            alt={item.name || "Producto"}
            priority={priority || isHero}
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgLoaded(false)}
            className={`h-full w-full object-cover transition-opacity duration-500 ease-out ${
              isHero ? "lg:absolute lg:inset-0" : ""
            } ${isOutOfStock ? "grayscale contrast-90 brightness-95" : ""} opacity-100`}
            width={isCompact ? 80 : isHero ? 600 : 400}
            height={isCompact ? 80 : isHero ? 600 : 400}
          />
          {isOutOfStock && (
            <div className="absolute inset-0 bg-neutral-900/35 backdrop-grayscale flex items-center justify-center z-10 pointer-events-none">
              <span className="bg-neutral-900/85 backdrop-blur-md text-white font-extrabold text-[10px] sm:text-[11px] px-2.5 py-1 rounded-full uppercase tracking-wider shadow-sm flex items-center gap-1">
                <span>🚫</span>
                <span>Agotado</span>
              </span>
            </div>
          )}
        </div>
      ) : (
        !isCompact && (
          <div className={`relative flex items-center justify-center bg-gradient-to-br from-neutral-50 to-neutral-100 ${
            isHero ? "w-full aspect-[4/3] lg:w-1/2 lg:aspect-auto lg:h-full lg:self-stretch rounded-xl shrink-0" 
            : "w-full aspect-[4/3] rounded-xl shrink-0"
          }`}>
            <div className="text-center text-neutral-300">
              <svg className="w-10 h-10 mx-auto mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1">
                <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0 0 22.5 18.75V5.25A2.25 2.25 0 0 0 20.25 3H3.75A2.25 2.25 0 0 0 1.5 5.25v13.5A2.25 2.25 0 0 0 3.75 21Z" />
              </svg>
              <span className="text-[10px] font-medium uppercase tracking-wider">Sin foto</span>
            </div>
          </div>
        )
      )}

      <div className={`flex flex-1 flex-col justify-between ${isCompact ? "ml-3 py-1" : "px-2 pb-2 pt-3 md:px-3 md:pb-3 md:pt-4"}`}>
        <div className="flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <h3 className={`font-bold text-neutral-900 line-clamp-2 tracking-tight ${isCompact || isCompactGrid ? "text-[13px] md:text-sm" : "text-[15px] md:text-base leading-[1.15]"}`}>
              {item.name}
            </h3>
          </div>

          {item.is_bento_del_dia && (
            <div className="mt-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-full border border-amber-300 shadow-2xs">
                🔥 {item.daily_special_label || "Plato del Día"}
              </span>
            </div>
          )}

          {item.desc && !isCompact && (
            <p className="mt-1.5 text-[12px] sm:text-[13px] leading-[1.35] text-[#717171] line-clamp-2">
              {item.desc}
            </p>
          )}

          {/* Badges de Dietas y Alérgenos SOLO en card grande (isHero) */}
          {isHero && (productDiets.length > 0 || productAllergens.length > 0) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1">
              {productDiets.map((diet) => (
                <span key={diet.id} className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  <span>{diet.emoji}</span>
                  <span>{diet.name}</span>
                </span>
              ))}
              {productAllergens.map((alg) => (
                <span key={alg.id} className="inline-flex items-center gap-1 text-[9px] font-bold text-red-800 bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                  <span>{alg.emoji}</span>
                  <span>{alg.name}</span>
                </span>
              ))}
            </div>
          )}

          {isOutOfStock ? (
            <div className="mt-2.5">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-rose-800 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                🚫 Agotado por hoy
              </span>
            </div>
          ) : isLastPortion ? (
            <div className="mt-2">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md border border-amber-300 animate-pulse shadow-2xs">
                🔥 ¡Última porción disponible!
              </span>
            </div>
          ) : isLowPortions ? (
            <div className="mt-2">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                ⚡ Solo quedan {availablePortions} porciones
              </span>
            </div>
          ) : isScheduleRestricted ? (
            <div className="mt-2">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 shadow-2xs">
                <span>🕒</span>
                <span className="truncate">{scheduleNotice}</span>
              </span>
            </div>
          ) : null}
        </div>

        {/* CONTENEDOR DE PRECIO Y BOTON (apila limpio en 2x2 cuando está en modo Programar para evitar solapamientos) */}
        <div className={`mt-auto pt-3 ${isScheduleRestricted ? 'flex flex-col items-stretch gap-2' : 'flex items-center justify-between gap-2'}`}>
          <div className="flex flex-col min-w-0">
            {item.original_price && item.original_price > item.price && (
              <span className="text-[11px] md:text-xs text-neutral-400 line-through font-bold leading-none mb-0.5">
                {formatCOP(item.original_price)}
              </span>
            )}
            <div className={`font-extrabold tracking-tight text-neutral-900 tabular-nums ${isCompact || isCompactGrid ? "text-[14px] md:text-sm" : "text-[16px] md:text-lg"}`}>
              {typeof item.price === "number" ? formatCOP(item.price) : item.price}
            </div>
          </div>
          
          {isScheduleRestricted ? (
            <button
              type="button"
              aria-label={`Programar ${item.name}`}
              onClick={handleAdd}
              disabled={isOutOfStock}
              className="w-full min-h-[38px] flex items-center justify-center rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold transition-all px-3 py-2 text-xs gap-1.5 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-40 touch-manipulation"
              title={scheduleNotice}
            >
              <span className="text-xs leading-none">📅</span>
              <span className="text-[11px] font-black">Programar</span>
            </button>
          ) : (
            <button
              type="button"
              aria-label={`Agregar ${item.name || "producto"}`}
              onClick={handleAdd}
              disabled={isOutOfStock}
              className={`flex items-center justify-center rounded-full bg-brand-primary text-white font-bold shadow-md shadow-brand-primary/25 transition-all duration-200 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 hover:scale-105 touch-manipulation shrink-0 cursor-pointer ${
                isCompact || isCompactGrid ? "h-9 w-9 text-[19px]" : "h-10 w-10 text-[22px] leading-none"
              }`}
            >
              <span style={{ transform: "translateY(-1px)" }}>+</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
});

export default ProductCard;
