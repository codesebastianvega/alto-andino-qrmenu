import React from 'react';
import { Draggable } from '@hello-pangea/dnd';
import { Icon } from '@iconify-icon/react';
import { OrderTimer } from './OrderTimer';
import OrderTimingBreakdown from './OrderTimingBreakdown';
import { getOrderSchedule } from '../../../utils/orderTiming';
import { parsePaymentMethod, getGoogleMapsUrl, resolveOrderItemName } from '../../../utils/formatters';
import { parsePlatformOrderTag } from '../../../utils/deliveryPlatforms';

export const getFulfillmentLabel = (type) => {
  switch (type) {
    case 'dine_in': return { text: 'EN MESA', icon: 'heroicons:hand-raised', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'takeaway': return { text: 'PARA LLEVAR', icon: 'heroicons:shopping-bag', color: 'bg-sky-50 text-sky-800 border-sky-200' };
    case 'delivery': return { text: 'DOMICILIO', icon: 'heroicons:truck', color: 'bg-purple-50 text-purple-800 border-purple-200' };
    default: return { text: type, icon: 'heroicons:question-mark-circle', color: 'bg-stone-100 text-stone-700 border-stone-200' };
  }
};

export const OrderKanbanCard = ({
  order,
  index,
  isMerging,
  mergeSourceOrder,
  handleMergeOrders,
  onSelectOrder,
  onOpenAddition,
  restaurantSettings
}) => {
  const fl = getFulfillmentLabel(order.fulfillment_type);
  const schedule = getOrderSchedule(order, Date.now(), restaurantSettings?.target_prep_time_mins || 15);
  const platTag = parsePlatformOrderTag(order);
  const remainingBalance = Math.max(0, Number(order?.total_amount || 0) - Number(order?.paid_amount || 0));

  const items = order?.order_items || [];
  const totalUnits = items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
  const hasMultiQtyItem = items.some(it => (Number(it.quantity) || 1) > 1);
  const multiQtyHelper = hasMultiQtyItem
    ? items
        .filter(it => (Number(it.quantity) || 1) > 1)
        .map(it => `${it.quantity}× ${resolveOrderItemName(it)}`)
        .slice(0, 2)
        .join(' · ')
    : null;

  return (
    <Draggable key={order.id} draggableId={order.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          onClick={() => {
            if (isMerging) {
              handleMergeOrders(mergeSourceOrder, order);
            } else {
              onSelectOrder(order);
            }
          }}
          className={`bg-white p-3.5 rounded-2xl shadow-xs border transition-all cursor-pointer group relative overflow-hidden flex flex-col gap-2.5 ${
            snapshot.isDragging ? 'shadow-2xl ring-4 ring-emerald-500/20 scale-102 rotate-1 z-50' : 'active:scale-[0.98]'
          } ${
            order?.fulfillment_type === 'dine_in'
              ? 'border-emerald-200/80 hover:border-emerald-400'
              : 'border-stone-200/90 hover:border-emerald-400'
          } ${
            snapshot.isCombiningWith ? 'bg-emerald-50 border-emerald-500 border-2' : ''
          }`}
        >
          {/* 1. CABECERA: Cliente + #ID + Canal + Reloj vivo */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-black text-stone-500 font-mono bg-stone-100 px-1.5 py-0.5 rounded-md">
                  #{order?.id?.slice(-4).toUpperCase()}
                </span>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 border ${fl.color}`}>
                  <Icon icon={fl.icon} className="text-[11px]" />
                  {fl.text}
                </span>
                {platTag?.platformName && (
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200">
                    🛵 {platTag.platformName}
                  </span>
                )}
              </div>

              <h4 className={`text-base font-black leading-tight truncate mt-1 group-hover:text-emerald-800 transition-colors ${
                order?.fulfillment_type === 'dine_in' ? 'text-emerald-900' : 'text-[#1C2B1E]'
              }`}>
                {order?.fulfillment_type === 'dine_in'
                  ? (order?.restaurant_tables?.table_number ? `Mesa ${order.restaurant_tables.table_number}` : 'Mesa ?')
                  : (order?.customer_name || 'Sin nombre')}
              </h4>
              {order?.fulfillment_type === 'dine_in' && order?.customer_name && (
                <span className="text-[10px] text-stone-400 font-semibold truncate block">{order.customer_name}</span>
              )}
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <OrderTimer order={order} />
              {order.status === 'on_the_way' && (
                <span className="text-[8px] font-black bg-indigo-500 text-white px-2 py-0.5 rounded-full uppercase tracking-tight animate-pulse">
                  EN CAMINO
                </span>
              )}
            </div>
          </div>

          {/* Alerta de Pedido Programado si aplica */}
          {schedule && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] text-sky-900">
              <span className="font-black">
                📅 Programado: {new Date(schedule.at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} · {schedule.label}
              </span>
              {['new', 'waiting_payment'].includes(order.status) && (
                <span className="block text-[9px] text-sky-700 mt-0.5">
                  Preparar desde {new Date(schedule.preparationAt).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}.
                </span>
              )}
            </div>
          )}

          {/* 2. PROTAGONISTA: PLATOS DEL PEDIDO (con alerta contundente si hay 2x+ unidades) */}
          <div className="rounded-xl bg-stone-50/90 border border-stone-200/70 p-2.5 space-y-1.5">
            {hasMultiQtyItem ? (
              <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-amber-100/90 border border-amber-300 text-[10px] font-black text-amber-950">
                <span className="truncate">⚠️ OJO · Recuerda: {multiQtyHelper}</span>
                <span className="shrink-0 px-1.5 py-0.2 rounded bg-amber-900 text-white text-[9px]">
                  {totalUnits} uds
                </span>
              </div>
            ) : totalUnits > 1 ? (
              <div className="flex items-center justify-between text-[10px] font-bold text-stone-500 px-0.5">
                <span>Pedido ({totalUnits} unidades)</span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              {items.slice(0, 3).map(item => {
                const qty = Number(item.quantity) || 1;
                const isMulti = qty > 1;
                return (
                  <div key={item.id} className="flex items-center gap-2 text-xs">
                    <span
                      className={`shrink-0 flex items-center justify-center rounded-lg font-black tabular-nums ${
                        isMulti
                          ? 'min-w-[30px] h-7 px-1.5 bg-[#1C2B1E] text-amber-300 ring-2 ring-amber-400/70 text-xs shadow-2xs'
                          : 'w-6 h-6 bg-emerald-100/80 text-emerald-800 text-[11px]'
                      }`}
                    >
                      {qty}×
                    </span>
                    <span className={`truncate ${isMulti ? 'font-black text-[#1C2B1E]' : 'font-bold text-stone-800'}`}>
                      {resolveOrderItemName(item)}
                    </span>
                  </div>
                );
              })}
              {items.length > 3 && (
                <div className="text-[10px] text-stone-500 font-bold pl-8">
                  +{items.length - 3} producto(s) más...
                </div>
              )}
            </div>

            {(order.bar_status === 'ready' || order.kitchen_status === 'ready') && (
              <div className="flex flex-wrap gap-1 pt-1 border-t border-stone-200/70">
                {order.kitchen_status === 'ready' && (
                  <span className="text-[9px] font-black text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                    🍳 Cocina lista
                  </span>
                )}
                {order.bar_status === 'ready' && (
                  <span className="text-[9px] font-black text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-full">
                    🍸 Bebidas listas
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 3. DIRECCIÓN DE ENTREGA (si existe) */}
          {order.delivery_address && (
            <div
              className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-rose-50/70 border border-rose-100 rounded-xl text-[11px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                <Icon icon="heroicons:map-pin" className="text-rose-500 text-xs shrink-0" />
                <span className="truncate font-semibold text-stone-800" title={order.delivery_address}>
                  {order.delivery_address}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {order.customer_phone && (
                  <a
                    href={`tel:${order.customer_phone.replace(/\D/g, '')}`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white hover:bg-emerald-100 text-emerald-700 font-bold border border-emerald-200 text-[10px] transition-colors cursor-pointer"
                    title="Llamar al cliente"
                  >
                    <Icon icon="heroicons:phone" className="text-xs text-emerald-600" />
                    <span>Llamar</span>
                  </a>
                )}
                <a
                  href={getGoogleMapsUrl(order.delivery_address)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white hover:bg-rose-100 text-rose-700 font-bold border border-rose-200 text-[10px] transition-colors cursor-pointer"
                  title="Abrir dirección en Google Maps"
                >
                  <Icon icon="solar:map-point-bold" className="text-xs text-rose-600" />
                  <span>Maps</span>
                </a>
              </div>
            </div>
          )}

          {/* 4. SEMÁFORO DE TIEMPOS POR ESTACIÓN (4 micro-chips en 1 fila) */}
          <OrderTimingBreakdown order={order} compact />

          {/* 5. PIE DE TARJETA: Pago limpio + Total + Botón Adición */}
          {(() => {
            const pm = parsePaymentMethod(order.payment_method, order.payment_status);
            const isPaid = order.payment_status === 'paid';
            const isUrgentUnpaid =
              !isPaid &&
              order?.status !== 'cancelled' &&
              ((restaurantSettings?.payment_requirement_stage === 'pre_preparation' && order?.status === 'new') ||
                (restaurantSettings?.payment_requirement_stage === 'pre_delivery' && order?.status === 'ready'));
            return (
              <div className="pt-2 border-t border-stone-100 space-y-2">
                <div
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-black ${
                    isUrgentUnpaid ? 'bg-rose-50 border-rose-300 text-rose-800 animate-pulse' : `${pm.bg} ${pm.text} ${pm.border}`
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    <Icon icon={pm.icon} className="text-sm shrink-0" />
                    <span className="truncate" title={pm.fullText || pm.label}>{pm.label}</span>
                  </div>
                  {isPaid ? (
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md bg-emerald-600 text-white shrink-0">
                      ✓ Pagado
                    </span>
                  ) : platTag?.platformName ? (
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-800 border border-orange-200 shrink-0">
                      En tránsito
                    </span>
                  ) : (
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 shrink-0 tabular-nums">
                      {order?.paid_amount > 0 ? `Falta $${remainingBalance.toLocaleString()}` : `Cobrar $${remainingBalance.toLocaleString()}`}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-[#1C2B1E] tabular-nums">
                    ${Number(order?.total_amount || 0).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenAddition(order);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-amber-100 text-stone-800 hover:text-amber-950 text-[11px] font-bold border border-stone-200 transition-colors cursor-pointer"
                    title="Agregar producto o adición a este pedido"
                  >
                    <Icon icon="solar:cart-plus-bold" className="text-xs text-amber-700" />
                    <span>+ Adición</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </Draggable>
  );
};

export default OrderKanbanCard;
