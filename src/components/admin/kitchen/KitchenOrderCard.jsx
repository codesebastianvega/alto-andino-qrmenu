import { Icon } from '@iconify-icon/react';
import TicketTimer from './TicketTimer';
import { printThermalDocument } from '../../../utils/thermalPrint';
import { resolveOrderItemName, translateGroup } from '../../../utils/formatters';
import { parsePlatformOrderTag } from '../../../utils/deliveryPlatforms';
import { isBarItem, isKitchenItem } from '../../../utils/kdsHelpers';

// Elimina emojis y ruido visual de los textos de modificadores para lectura rápida en cocina
function stripKdsEmoji(str = '') {
  return String(str || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function KitchenOrderCard({
  order,
  isDark,
  stationFilter,
  restaurantSettings,
  activeBrand,
  updatingStatus,
  onOpenDishRecipe,
  onMarkAsPreparing,
  onMarkAsReady
}) {
  const itemsToShow = order.order_items?.filter(it => {
    if (stationFilter === 'kitchen') return isKitchenItem(it);
    if (stationFilter === 'bar') return isBarItem(it);
    return true;
  }) || [];

  const otherItemsCount = (order.order_items || []).length - itemsToShow.length;
  if (itemsToShow.length === 0) return null;

  const isPreparing = order.status === 'preparing';
  const platTag = parsePlatformOrderTag(order);
  const shortOrderId = String(order.id || '').slice(-4).toUpperCase();
  const totalUnits = itemsToShow.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
  const hasMultiQty = itemsToShow.some(it => (Number(it.quantity) || 1) > 1);

  // Detectar platos repetidos en el mismo pedido (ej. 2 Pollito Crazy con distinta preferencia)
  const seenProductCount = {};

  return (
    <div
      className={`flex flex-col rounded-2xl border transition-all overflow-hidden ${
        isDark
          ? `bg-[#14171a] ${isPreparing ? 'border-emerald-500/70 shadow-lg shadow-black/40' : 'border-zinc-800'}`
          : `bg-white ${isPreparing ? 'border-emerald-500 shadow-md ring-1 ring-emerald-500/15' : 'border-stone-200 shadow-xs'}`
      }`}
    >
      {/* Franja superior de estado */}
      <div className={`h-1.5 w-full ${isPreparing ? 'bg-emerald-500' : isDark ? 'bg-sky-500' : 'bg-[#1C2B1E]'}`} />

      {/* Cabecera de Comanda */}
      <div className={`px-3.5 py-3 border-b ${
        isDark ? 'border-zinc-800 bg-[#181c20]' : 'border-stone-100 bg-stone-50/70'
      }`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className={`font-mono text-xs font-black px-1.5 py-0.5 rounded-md ${
              isDark ? 'bg-zinc-800 text-zinc-100' : 'bg-[#1C2B1E] text-white'
            }`}>
              #{shortOrderId}
            </span>

            {order.fulfillment_type === 'dine_in' ? (
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wide border ${
                isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}>
                Mesa {order.restaurant_tables?.table_number || '?'}
              </span>
            ) : order.fulfillment_type === 'takeaway' ? (
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wide border ${
                isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-800 border-sky-200'
              }`}>
                Llevar
              </span>
            ) : (
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wide border ${
                isDark ? 'bg-purple-500/15 text-purple-300 border-purple-500/30' : 'bg-purple-50 text-purple-800 border-purple-200'
              }`}>
                Domicilio
              </span>
            )}

            {platTag?.platformName && (
              <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md uppercase border ${
                isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-50 text-orange-700 border-orange-200'
              }`}>
                {platTag.platformName}
              </span>
            )}
          </div>

          <TicketTimer
            order={order}
            createdAt={order.created_at}
            scheduledTime={order.scheduled_time}
            isDark={isDark}
            targetMins={restaurantSettings?.target_prep_time_mins || 15}
          />
        </div>

        <div className="flex items-center justify-between gap-2 mt-1.5">
          {order.customer_name ? (
            <p className={`text-xs font-bold truncate ${isDark ? 'text-zinc-200' : 'text-stone-800'}`}>
              {order.customer_name}
            </p>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-1 shrink-0">
            {stationFilter === 'kitchen' && otherItemsCount > 0 && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                isDark ? 'text-cyan-300 bg-cyan-950/60 border-cyan-800/60' : 'text-cyan-800 bg-cyan-50 border-cyan-200'
              }`}>
                +{otherItemsCount} bar
              </span>
            )}
            {stationFilter === 'kitchen' && order.bar_status === 'ready' && (
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                isDark ? 'bg-teal-500/20 text-teal-300 border border-teal-500/40' : 'bg-teal-50 text-teal-800 border border-teal-200'
              }`}>
                Bebidas listas
              </span>
            )}
            {stationFilter === 'bar' && otherItemsCount > 0 && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                isDark ? 'text-orange-300 bg-orange-950/60 border-orange-800/60' : 'text-orange-800 bg-orange-50 border-orange-200'
              }`}>
                +{otherItemsCount} cocina
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Lista de Platos (1 debajo del otro, foto guía arriba en la 1ra aparición, sin amarillo ni emojis) */}
      <div className={`p-3.5 space-y-3 flex-1 min-h-[140px] max-h-[54vh] overflow-y-auto ${
        isDark ? 'bg-[#14171a]' : 'bg-white'
      }`}>
        {(hasMultiQty || totalUnits > 1) && (
          <div className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-between gap-2 ${
            hasMultiQty
              ? isDark
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-amber-50 border-amber-300 text-amber-950'
              : isDark
                ? 'bg-zinc-900 border-zinc-800 text-zinc-300'
                : 'bg-stone-50 border-stone-200 text-stone-700'
          }`}>
            <span>{hasMultiQty ? 'ATENCIÓN · Revisa cantidades' : 'Total en este pedido'}</span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black tabular-nums ${
              hasMultiQty
                ? 'bg-amber-500 text-zinc-950'
                : isDark ? 'bg-zinc-800 text-zinc-100' : 'bg-[#1C2B1E] text-white'
            }`}>
              {totalUnits} platos
            </span>
          </div>
        )}

        <div className={`divide-y ${isDark ? 'divide-zinc-800' : 'divide-stone-200/80'}`}>
          {itemsToShow.map((item, idx) => {
            const qty = Number(item.quantity) || 1;
            const isMulti = qty > 1;
            const dishName = resolveOrderItemName(item);
            const productKey = item.product_id || dishName.toLowerCase();
            seenProductCount[productKey] = (seenProductCount[productKey] || 0) + 1;
            const occurrenceNum = seenProductCount[productKey];
            const isVariantRepeat = occurrenceNum > 1;
            const photoUrl = !isVariantRepeat ? item.products?.image_url : null;

            const cleanModifiers = item.modifiers && typeof item.modifiers === 'object'
              ? Object.entries(item.modifiers).filter(
                  ([group, choice]) =>
                    !String(group).startsWith('_') &&
                    choice !== null &&
                    choice !== undefined &&
                    String(choice).trim() !== ''
                )
              : [];

            return (
              <div key={item.id || idx} className="py-3 first:pt-0 last:pb-0 space-y-2">
                {/* Foto guía ENCIMA del plato (alta para apreciar el emplatado; solo en 1ª aparición) */}
                {photoUrl && (
                  <div
                    onClick={() => onOpenDishRecipe(item)}
                    className={`relative w-full h-36 sm:h-40 rounded-xl overflow-hidden border cursor-pointer group ${
                      isDark ? 'border-zinc-800 bg-zinc-900' : 'border-stone-200 bg-stone-100'
                    }`}
                    title="Toca para ver ficha técnica y gramajes"
                  >
                    <img
                      src={photoUrl}
                      alt={dishName}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/15" />
                    <span className={`absolute top-2.5 left-2.5 rounded-xl font-mono font-black flex items-center justify-center shadow-lg tabular-nums leading-none ${
                      isMulti
                        ? 'min-w-[54px] h-12 px-3 bg-amber-400 text-zinc-950 text-2xl ring-2 ring-white'
                        : 'min-w-[44px] h-10 px-2.5 bg-[#1C2B1E]/90 text-white text-lg ring-1 ring-white/40 backdrop-blur-xs'
                    }`}>
                      {qty}×
                    </span>
                    <span className="absolute bottom-2 right-2.5 text-[11px] font-bold text-white bg-black/55 px-2.5 py-1 rounded-lg backdrop-blur-xs">
                      Ver receta
                    </span>
                  </div>
                )}

                {/* Fila principal del plato: Cantidad contundente + Nombre */}
                <div className="flex items-start gap-2.5">
                  {!photoUrl && (
                    <span className={`rounded-xl font-mono font-black flex items-center justify-center shrink-0 tabular-nums leading-none ${
                      isMulti
                        ? 'min-w-[48px] h-11 px-2.5 bg-amber-400 text-zinc-950 ring-2 ring-amber-300 text-xl shadow-sm'
                        : isDark
                          ? 'min-w-[40px] h-9 px-2 bg-zinc-800 text-white text-base border border-zinc-700'
                          : 'min-w-[40px] h-9 px-2 bg-[#1C2B1E] text-white text-base'
                    }`}>
                      {qty}×
                    </span>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDishRecipe(item)}
                        className={`text-left text-sm font-black uppercase leading-snug tracking-tight cursor-pointer hover:underline flex items-center gap-1.5 min-w-0 ${
                          isDark ? 'text-white hover:text-emerald-400' : 'text-[#1C2B1E] hover:text-emerald-700'
                        }`}
                        title="Toca para ver ficha técnica y gramajes"
                      >
                        {isVariantRepeat && (
                          <span className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 ${
                            isDark ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40' : 'bg-sky-50 text-sky-800 border border-sky-200'
                          }`}>
                            Variante {occurrenceNum}
                          </span>
                        )}
                        <span className="truncate">{dishName}</span>
                        <Icon icon="heroicons:information-circle" className="text-xs opacity-50 shrink-0" />
                      </button>

                      {stationFilter === 'all' && (
                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 border ${
                          isBarItem(item)
                            ? isDark ? 'text-cyan-300 bg-cyan-950 border-cyan-800' : 'text-cyan-800 bg-cyan-50 border-cyan-200'
                            : isDark ? 'text-orange-300 bg-orange-950 border-orange-800' : 'text-orange-800 bg-orange-50 border-orange-200'
                        }`}>
                          {isBarItem(item) ? 'Bar' : 'Cocina'}
                        </span>
                      )}
                    </div>

                    {/* Modificadores limpios: tipografía clara sin cajas amarillas ni emojis */}
                    {cleanModifiers.length > 0 && (
                      <ul className={`mt-1.5 space-y-1 pl-2.5 border-l-2 ${
                        isDark ? 'border-zinc-700' : 'border-stone-200'
                      }`}>
                        {cleanModifiers.map(([group, choice]) => {
                          const rawChoice = Array.isArray(choice)
                            ? choice.join(', ')
                            : typeof choice === 'object' && choice
                              ? (choice.name || JSON.stringify(choice))
                              : String(choice);
                          const cleanGroup = stripKdsEmoji(translateGroup(group));
                          const cleanVal = stripKdsEmoji(rawChoice);
                          return (
                            <li key={group} className="text-xs leading-snug">
                              <span className={isDark ? 'text-zinc-400 font-medium' : 'text-stone-500 font-medium'}>
                                {cleanGroup}:{' '}
                              </span>
                              <span className={isDark ? 'text-zinc-100 font-bold' : 'text-stone-900 font-bold'}>
                                {cleanVal}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {/* Nota especial del cliente (resaltada solo cuando existe) */}
                    {item.notes && (
                      <div className={`mt-2 text-xs rounded-lg px-2.5 py-1.5 border font-bold ${
                        isDark
                          ? 'text-rose-200 bg-rose-950/50 border-rose-800/70'
                          : 'text-rose-900 bg-rose-50 border-rose-200'
                      }`}>
                        Nota: {item.notes}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {order.notes && (
          <div className={`text-xs rounded-xl p-2.5 border ${
            isDark
              ? 'text-sky-200 bg-sky-950/40 border-sky-800/60'
              : 'text-stone-800 bg-stone-50 border-stone-200'
          }`}>
            <span className="font-black">Nota general:</span> {order.notes}
          </div>
        )}
      </div>

      {/* Pie de Comanda */}
      <div className={`p-3 border-t flex items-center gap-2 ${
        isDark ? 'border-zinc-800 bg-[#181c20]' : 'border-stone-100 bg-stone-50/80'
      }`}>
        {restaurantSettings?.kitchen_print_enabled && (
          <button
            onClick={() => printThermalDocument({ order, type: 'kitchen', width: restaurantSettings?.thermal_paper_width || '80', businessName: activeBrand?.name, business: activeBrand })}
            title="Imprimir comanda térmica"
            className={`h-10 px-3 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              isDark
                ? 'border-zinc-700 hover:bg-zinc-800 bg-zinc-900 text-zinc-300'
                : 'border-stone-200 hover:bg-white bg-white text-stone-600'
            }`}
          >
            <Icon icon="solar:printer-2-linear" className="text-base" />
          </button>
        )}

        {order.status === 'new' ? (
          <button
            onClick={() => onMarkAsPreparing(order.id)}
            disabled={updatingStatus === order.id}
            className={`flex-1 h-10 rounded-xl text-white text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              isDark ? 'bg-sky-600 hover:bg-sky-500' : 'bg-[#1C2B1E] hover:bg-[#2f4131]'
            }`}
          >
            {updatingStatus === order.id ? <Icon icon="line-md:loading-loop" /> : 'Iniciar Preparación'}
          </button>
        ) : (
          <button
            onClick={() => onMarkAsReady(order.id)}
            disabled={updatingStatus === order.id}
            className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {updatingStatus === order.id ? <Icon icon="line-md:loading-loop" /> : 'Marcar Listo ✓'}
          </button>
        )}
      </div>
    </div>
  );
}
