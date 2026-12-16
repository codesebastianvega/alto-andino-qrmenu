import React, { useState } from 'react';
import { Icon } from '@iconify-icon/react';
import { supabase } from '../../../config/supabase';
import { toast } from '../../Toast';
import { printThermalDocument } from '../../../utils/thermalPrint';
import {
  parsePaymentMethod,
  getGoogleMapsUrl,
  getWazeUrl,
  translateGroup,
  resolveOrderItemName
} from '../../../utils/formatters';
import { parsePlatformOrderTag } from '../../../utils/deliveryPlatforms';
import { getFulfillmentLabel } from './OrderKanbanCard';
import OrderTimingBreakdown from './OrderTimingBreakdown';
import { syncCollectionToFinancials } from '../../../utils/customerSync';

export const OrderDetailModal = (props) => {
  if (!props.selectedOrder) return null;
  return <OrderDetailModalInner {...props} />;
};

function OrderDetailModalInner({
  selectedOrder,
  onClose,
  restaurantSettings,
  activeBrand,
  waiters = [],
  assignWaiter,
  updateOrderStatus,
  applyDiscount,
  updateDeliveryFee,
  cancelOrder,
  isCancelling,
  setIsCancelling,
  cancellationReason,
  setCancellationReason,
  updatingStatus,
  setIsPOSModalOpen,
  setIsMerging,
  setMergeSourceOrder,
  setAdditionOrder,
  setSelectedOrder,
  fetchOrders,
  shareToWhatsApp
}) {
  const fulfillmentInfo = getFulfillmentLabel(selectedOrder.fulfillment_type);
  const platTag = parsePlatformOrderTag(selectedOrder);
  const shortOrderId = String(selectedOrder.id || '').slice(-4).toUpperCase();
  const brandLabel = activeBrand?.name || 'Nuestro Restaurante';

  // Estados para descuento personalizado y detalle de tiempos
  const [customDiscountMode, setCustomDiscountMode] = useState('fixedTotal'); // 'fixedTotal' | 'amount'
  const [customFixedTotal, setCustomFixedTotal] = useState('');
  const [customAmountVal, setCustomAmountVal] = useState('');
  const [customReasonVal, setCustomReasonVal] = useState('');
  const [showDiscountPanel, setShowDiscountPanel] = useState(false);
  const [showFullTiming, setShowFullTiming] = useState(false);

  const items = selectedOrder.order_items || [];
  const totalUnits = items.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
  const hasMultiQtyItem = items.some(it => (Number(it.quantity) || 1) > 1);
  const itemsSubtotal = items.reduce((sum, it) => sum + ((Number(it.quantity) || 1) * (Number(it.unit_price) || 0)), 0);
  const remainingBalance = Math.max(0, Number(selectedOrder.total_amount || 0) - Number(selectedOrder.paid_amount || 0));
  const pm = parsePaymentMethod(selectedOrder.payment_method, selectedOrder.payment_status);

  return (
    <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center p-0 md:p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="relative z-10 bg-stone-50 w-full max-w-5xl h-[94vh] md:h-[88vh] max-h-[900px] rounded-t-[2rem] md:rounded-[2rem] shadow-2xl overflow-hidden flex flex-col mt-auto md:mt-0 border border-stone-200 animate-in slide-in-from-bottom-4 md:zoom-in-95 duration-200">

        {/* ─── HEADER ALUNA ─── */}
        <div className="shrink-0 px-5 py-4 md:px-7 border-b border-stone-200 bg-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 bg-[#1C2B1E] text-white rounded-2xl flex items-center justify-center shrink-0">
              <Icon icon="heroicons:clipboard-document-list" className="text-xl" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg md:text-xl font-black text-[#1C2B1E] tracking-tight leading-none">
                  Pedido #{shortOrderId}
                </h2>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${fulfillmentInfo.color}`}>
                  {selectedOrder.fulfillment_type === 'dine_in'
                    ? `MESA ${selectedOrder.restaurant_tables?.table_number || '?'}`
                    : fulfillmentInfo.text}
                </span>
                {platTag?.platformName && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200 uppercase">
                    🛵 {platTag.platformName}
                  </span>
                )}
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                  selectedOrder.payment_status === 'paid'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}>
                  {selectedOrder.payment_status === 'paid' ? '✓ Pagado' : `Por cobrar $${remainingBalance.toLocaleString()}`}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-stone-400 mt-1 flex-wrap">
                <span>
                  Recibido {new Date(selectedOrder.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                {selectedOrder.scheduled_time && (
                  <span className="text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md font-bold text-[10px]">
                    📅 Programado: {new Date(selectedOrder.scheduled_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="h-9 w-9 bg-stone-100 hover:bg-stone-200 text-stone-500 hover:text-stone-900 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            title="Cerrar"
          >
            <Icon icon="heroicons:x-mark" className="text-xl" />
          </button>
        </div>

        {/* ─── BODY 2 COLUMNAS EQUILIBRADAS ─── */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 custom-scrollbar">
          {/* Franja compacta de semáforo de tiempos (expandible si se necesita detalle) */}
          <div className="mb-4 bg-white rounded-2xl border border-stone-200/90 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                ⏱ Tiempos por estación
              </span>
              <button
                type="button"
                onClick={() => setShowFullTiming(v => !v)}
                className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                {showFullTiming ? 'Ocultar detalle' : 'Ver detalle de tiempos'}
              </button>
            </div>
            {showFullTiming ? (
              <OrderTimingBreakdown order={selectedOrder} />
            ) : (
              <OrderTimingBreakdown order={selectedOrder} compact />
            )}
          </div>

          {/* Alertas de Estado (Finalizado / Cancelado) */}
          {selectedOrder.status === 'delivered' && (
            <div className="mb-4 flex items-center gap-2.5 px-4 py-2.5 rounded-2xl font-bold text-xs bg-emerald-50 text-emerald-800 border border-emerald-200">
              <Icon icon="heroicons:check-circle" className="text-lg text-emerald-600 shrink-0" />
              <span>
                Pedido finalizado a las {new Date(selectedOrder.delivered_at || selectedOrder.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          )}
          {selectedOrder.status === 'cancelled' && (
            <div className="mb-4 flex flex-col gap-1 px-4 py-2.5 rounded-2xl font-bold text-xs bg-rose-50 text-rose-800 border border-rose-200">
              <div className="flex items-center gap-2 font-black uppercase text-xs text-rose-700">
                <Icon icon="heroicons:x-circle" className="text-lg text-rose-600 shrink-0" />
                Pedido Cancelado
              </div>
              {selectedOrder.cancellation_reason && (
                <p className="text-xs font-medium text-rose-700 pl-6">Motivo: {selectedOrder.cancellation_reason}</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* ── COLUMNA IZQUIERDA (7 cols): PLATOS, MODIFICADORES LEGIBLES Y TOTALES ── */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white rounded-2xl p-5 border border-stone-200/90 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                  <h3 className="font-black text-[#1C2B1E] uppercase tracking-wider text-xs flex items-center gap-2">
                    <Icon icon="heroicons:shopping-bag" className="text-base text-emerald-700" />
                    <span>Detalle del Pedido</span>
                  </h3>
                  <span className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                    hasMultiQtyItem ? 'bg-amber-100 text-amber-950 border border-amber-300' : 'bg-stone-100 text-stone-600'
                  }`}>
                    {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'}
                  </span>
                </div>

                {/* Lista limpia de platos */}
                <div className="divide-y divide-stone-100">
                  {items.map(item => {
                    const qty = Number(item.quantity) || 1;
                    const isMulti = qty > 1;
                    const cleanModifiers = item.modifiers && typeof item.modifiers === 'object'
                      ? Object.entries(item.modifiers).filter(
                          ([k, v]) => !String(k).startsWith('_') && v !== null && v !== undefined && String(v).trim() !== ''
                        )
                      : [];

                    return (
                      <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-3">
                        <span
                          className={`shrink-0 flex items-center justify-center rounded-xl font-black tabular-nums ${
                            isMulti
                              ? 'min-w-[36px] h-9 px-2 bg-[#1C2B1E] text-amber-300 ring-2 ring-amber-400/70 text-sm'
                              : 'w-8 h-8 bg-stone-100 text-[#1C2B1E] border border-stone-200 text-xs'
                          }`}
                        >
                          {qty}×
                        </span>

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-stone-900 text-sm leading-snug">
                              {resolveOrderItemName(item)}
                            </span>
                            {item.is_paid && (
                              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                                ✓ Pagado
                              </span>
                            )}
                          </div>

                          {/* Modificadores legibles (sin claves internas _item_name) */}
                          {cleanModifiers.length > 0 && (
                            <ul className="space-y-1 pl-0.5">
                              {cleanModifiers.map(([k, v]) => (
                                <li key={k} className="text-xs text-stone-600 leading-snug flex items-baseline gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/70 shrink-0 mt-1" />
                                  <span>
                                    <strong className="text-stone-700 font-bold">{translateGroup(k)}:</strong>{' '}
                                    {Array.isArray(v) ? v.join(', ') : String(v)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}

                          {item.notes && (
                            <div className="text-xs text-amber-900 bg-amber-50 px-2.5 py-1.5 rounded-xl border border-amber-200 font-medium">
                              📝 "{item.notes}"
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <span className="font-black text-sm text-stone-900 block">
                            ${(qty * (Number(item.unit_price) || 0)).toLocaleString()}
                          </span>
                          {isMulti && (
                            <span className="text-[10px] text-stone-400 font-semibold">
                              ${Number(item.unit_price || 0).toLocaleString()} c/u
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Botón Agregar Producto / Adición */}
                {selectedOrder.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => setAdditionOrder(selectedOrder)}
                    className="w-full py-2 px-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 hover:bg-amber-50 hover:border-amber-300 text-stone-700 hover:text-amber-950 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Icon icon="solar:cart-plus-bold" className="text-sm text-amber-700" />
                    <span>+ Agregar producto o adición</span>
                  </button>
                )}

                {/* Desglose de Totales */}
                <div className="pt-3.5 border-t border-stone-200 space-y-2 text-xs">
                  <div className="flex justify-between items-center text-stone-600">
                    <span>Subtotal productos</span>
                    <span className="font-bold tabular-nums">${itemsSubtotal.toLocaleString()}</span>
                  </div>

                  {selectedOrder.service_fee > 0 && (
                    <div className="flex justify-between items-center text-emerald-700">
                      <span>Servicio voluntario</span>
                      <span className="font-bold tabular-nums">${Number(selectedOrder.service_fee).toLocaleString()}</span>
                    </div>
                  )}

                  {(selectedOrder.fulfillment_type === 'delivery' || Number(selectedOrder.delivery_fee || 0) > 0) && (
                    <div className="flex justify-between items-center bg-amber-50/70 px-3 py-2 rounded-xl border border-amber-200/70">
                      <span className="font-bold text-amber-950">🛵 Domicilio</span>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-amber-950 tabular-nums">
                          ${(Number(selectedOrder.delivery_fee) || 0).toLocaleString()}
                        </span>
                        {updateDeliveryFee && selectedOrder.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              const fee = Number(selectedOrder.delivery_fee || 0);
                              updateDeliveryFee(selectedOrder.id, fee > 0 ? 0 : 4000);
                            }}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-lg border bg-white hover:bg-amber-100 text-amber-900 border-amber-300 cursor-pointer"
                          >
                            {Number(selectedOrder.delivery_fee || 0) > 0 ? 'Exonerar ($0)' : 'Cobrar $4.000'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {Number(selectedOrder.discount_amount || 0) > 0 && (
                    <div className="flex justify-between items-center text-rose-600 font-bold">
                      <span>Descuento {selectedOrder.discount_reason ? `(${selectedOrder.discount_reason})` : ''}</span>
                      <span className="tabular-nums">-${Number(selectedOrder.discount_amount).toLocaleString()}</span>
                    </div>
                  )}

                  <div className="flex justify-between items-baseline pt-2.5 border-t border-stone-200">
                    <span className="text-xs font-black uppercase tracking-wider text-stone-600">Total del Pedido</span>
                    <span className="text-2xl font-black text-[#1C2B1E] tabular-nums">
                      ${Number(selectedOrder.total_amount || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Cortesía / Descuento / Total Acordado (colapsable para no saturar) */}
              {selectedOrder.status !== 'cancelled' && (
                <div className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowDiscountPanel(v => !v)}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-stone-700 hover:bg-stone-50 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Icon icon="heroicons:sparkles" className="text-emerald-700 text-base" />
                      <span>Cortesía, Descuento o Fijar Total Acordado</span>
                    </span>
                    <Icon
                      icon={showDiscountPanel ? 'heroicons:chevron-up' : 'heroicons:chevron-down'}
                      className="text-stone-400"
                    />
                  </button>

                  {showDiscountPanel && (
                    <div className="px-4 pb-4 pt-2 border-t border-stone-100 space-y-3 bg-stone-50/50">
                      <div className="grid grid-cols-4 gap-2">
                        {[10, 20, 50, 100].map(pct => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => applyDiscount(selectedOrder.id, pct)}
                            disabled={updatingStatus === selectedOrder.id}
                            className="py-1.5 bg-white hover:bg-[#1C2B1E] hover:text-white text-stone-800 rounded-xl text-xs font-black border border-stone-200 transition-colors cursor-pointer"
                          >
                            -{pct}%
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-1 bg-stone-200/70 p-1 rounded-xl text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setCustomDiscountMode('fixedTotal')}
                          className={`py-1.5 rounded-lg cursor-pointer ${customDiscountMode === 'fixedTotal' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'}`}
                        >
                          Fijar Total a Pagar
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomDiscountMode('amount')}
                          className={`py-1.5 rounded-lg cursor-pointer ${customDiscountMode === 'amount' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'}`}
                        >
                          Descuento en $
                        </button>
                      </div>

                      {customDiscountMode === 'fixedTotal' ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="number"
                            placeholder="Total acordado ($ COP)"
                            value={customFixedTotal}
                            onChange={(e) => setCustomFixedTotal(e.target.value)}
                            className="flex-1 px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-900"
                          />
                          <button
                            type="button"
                            disabled={!customFixedTotal || Number(customFixedTotal) < 0 || updatingStatus === selectedOrder.id}
                            onClick={async () => {
                              await applyDiscount(selectedOrder.id, {
                                fixedTotal: Number(customFixedTotal),
                                reason: customReasonVal.trim() || `Total acordado: $${Number(customFixedTotal).toLocaleString('es-CO')}`
                              });
                              setCustomFixedTotal('');
                              setShowDiscountPanel(false);
                            }}
                            className="px-4 py-2 bg-[#1C2B1E] hover:bg-[#2f4131] disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer"
                          >
                            Aplicar
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="number"
                              placeholder="Descuento ($ COP)"
                              value={customAmountVal}
                              onChange={(e) => setCustomAmountVal(e.target.value)}
                              className="flex-1 px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-900"
                            />
                            <input
                              type="text"
                              placeholder="Motivo (opcional)"
                              value={customReasonVal}
                              onChange={(e) => setCustomReasonVal(e.target.value)}
                              className="flex-1 px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-800"
                            />
                            <button
                              type="button"
                              disabled={!customAmountVal || Number(customAmountVal) <= 0 || updatingStatus === selectedOrder.id}
                              onClick={async () => {
                                await applyDiscount(selectedOrder.id, {
                                  amount: Number(customAmountVal),
                                  reason: customReasonVal.trim() || `Cortesía -$${Number(customAmountVal).toLocaleString('es-CO')}`
                                });
                                setCustomAmountVal('');
                                setCustomReasonVal('');
                                setShowDiscountPanel(false);
                              }}
                              className="px-4 py-2 bg-[#1C2B1E] hover:bg-[#2f4131] disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer"
                            >
                              Aplicar
                            </button>
                          </div>
                        </div>
                      )}

                      {Number(selectedOrder.discount_amount || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => applyDiscount(selectedOrder.id, { amount: 0, reason: '' })}
                          className="text-[11px] text-rose-600 hover:underline font-bold cursor-pointer"
                        >
                          ✕ Quitar descuento aplicado
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ── COLUMNA DERECHA (5 cols): CLIENTE & ENTREGA + COBRO ── */}
            <div className="lg:col-span-5 space-y-4">
              {/* Tarjeta unificada: Cliente + Entrega */}
              <div className="bg-white p-4 rounded-2xl border border-stone-200/90 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Cliente</span>
                    <p className="font-black text-stone-900 text-base leading-snug truncate">
                      {selectedOrder.customer_name || 'Sin nombre'}
                    </p>
                    {selectedOrder.customer_phone && (
                      <p className="text-xs font-mono font-bold text-stone-500 mt-0.5">{selectedOrder.customer_phone}</p>
                    )}
                  </div>
                  {selectedOrder.customer_phone && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={`https://wa.me/${selectedOrder.customer_phone.replace(/\D/g, '').startsWith('57') ? selectedOrder.customer_phone.replace(/\D/g, '') : `57${selectedOrder.customer_phone.replace(/\D/g, '')}`}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                        title="Abrir WhatsApp"
                      >
                        <Icon icon="logos:whatsapp-icon" className="text-base" />
                      </a>
                      <a
                        href={`tel:${selectedOrder.customer_phone.replace(/\D/g, '')}`}
                        className="p-2 rounded-xl bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200"
                        title="Llamar"
                      >
                        <Icon icon="heroicons:phone" className="text-base" />
                      </a>
                    </div>
                  )}
                </div>

                {selectedOrder.customer_phone && (
                  <button
                    type="button"
                    onClick={() => shareToWhatsApp(selectedOrder, 'status')}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Icon icon="logos:whatsapp-icon" className="text-sm" />
                    <span>Avisar estado actual por WhatsApp</span>
                  </button>
                )}

                {/* Dirección & Logística (solo si es domicilio o tiene dirección) */}
                {(selectedOrder.delivery_address || selectedOrder.fulfillment_type === 'delivery') && (
                  <div className="pt-3 border-t border-stone-100 space-y-2.5">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 flex items-center gap-1">
                        <Icon icon="heroicons:map-pin" className="text-rose-500 text-xs" />
                        Dirección de entrega
                      </span>
                      <p className="text-xs font-bold text-stone-900 mt-0.5 break-words">
                        {selectedOrder.delivery_address || 'Sin dirección registrada'}
                      </p>
                      {selectedOrder.delivery_notes && (
                        <p className="text-[11px] text-amber-900 bg-amber-50 px-2.5 py-1.5 rounded-xl border border-amber-200 mt-1.5">
                          📝 {selectedOrder.delivery_notes}
                        </p>
                      )}
                    </div>

                    {selectedOrder.delivery_address && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-1.5">
                          <a
                            href={getGoogleMapsUrl(selectedOrder.delivery_address)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 text-xs font-bold"
                          >
                            <Icon icon="logos:google-maps" className="text-sm" />
                            <span>Maps</span>
                          </a>
                          <a
                            href={getWazeUrl(selectedOrder.delivery_address)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 text-xs font-bold"
                          >
                            <Icon icon="solar:routing-2-bold" className="text-sm text-sky-600" />
                            <span>Waze</span>
                          </a>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          {selectedOrder.customer_phone && (
                            <button
                              type="button"
                              onClick={() => {
                                const cleanP = selectedOrder.customer_phone.replace(/\D/g, '');
                                const phone = cleanP.startsWith('57') ? cleanP : `57${cleanP}`;
                                const msg = `🛵 ¡Hola ${selectedOrder.customer_name || ''}! Ya estamos afuera de tu dirección (*${selectedOrder.delivery_address || ''}*) con tu pedido #${shortOrderId} de ${brandLabel}. ¿Podrías salir a recibirlo? ¡Gracias! 🙌`;
                                window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
                              }}
                              className="py-2 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold cursor-pointer"
                            >
                              🔔 ¡Ya llegué!
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const driverUrl = `${window.location.origin}/domi/${selectedOrder.id}`;
                              const msg = `🛵 *DOMICILIO ASIGNADO - ${brandLabel}*\n📦 *Pedido #${shortOrderId}*\n👤 *Cliente:* ${selectedOrder.customer_name || 'Sin nombre'}\n📞 *Teléfono:* ${selectedOrder.customer_phone || ''}\n📍 *Dirección:* ${selectedOrder.delivery_address || ''}\n${selectedOrder.delivery_notes ? `📝 *Nota:* ${selectedOrder.delivery_notes}\n` : ''}💰 *Cobro:* ${selectedOrder.payment_status === 'paid' ? 'YA PAGADO' : `$${remainingBalance.toLocaleString()} (${pm.label})`}\n\n📲 *App de entrega:*\n${driverUrl}`;
                              if (navigator.clipboard) navigator.clipboard.writeText(driverUrl);
                              toast.success('Enlace copiado · Abriendo WhatsApp...');
                              window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
                            }}
                            className={`py-2 px-2.5 rounded-xl bg-[#1C2B1E] hover:bg-[#2f4131] text-white text-[11px] font-bold cursor-pointer ${selectedOrder.customer_phone ? '' : 'col-span-2'}`}
                          >
                            🛵 Enviar a Domi
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Mesero Asignado: SOLO visible en pedidos EN MESA */}
                {selectedOrder.fulfillment_type === 'dine_in' && (
                  <div className="pt-3 border-t border-stone-100 space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
                      Mesero asignado
                    </label>
                    <select
                      value={selectedOrder.waiter_id || ''}
                      onChange={(e) => assignWaiter(selectedOrder.id, e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-800 bg-stone-50 cursor-pointer"
                    >
                      <option value="">No asignado</option>
                      {waiters.map(w => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Tarjeta: Estado de Pago y Cobro Rápido */}
              <div className="bg-white p-4 rounded-2xl border border-stone-200/90 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                    Estado de Pago
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black border ${pm.bg} ${pm.text} ${pm.border}`}>
                    <Icon icon={pm.icon} className="text-xs" />
                    {pm.label}
                  </span>
                </div>

                {pm.detail && pm.type === 'cash' && (pm.tendered || pm.change) && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs font-bold text-emerald-900">
                    {pm.tendered && <span>Recibe: {pm.tendered}</span>}
                    {pm.change && <span className="font-black">Vueltas: {pm.change}</span>}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-center bg-stone-50 p-2.5 rounded-xl border border-stone-200/70 tabular-nums">
                  <div>
                    <span className="text-[9px] font-bold uppercase text-stone-400 block">Total</span>
                    <span className="text-xs font-black text-stone-900">${Number(selectedOrder.total_amount || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold uppercase text-stone-400 block">Pagado</span>
                    <span className="text-xs font-black text-emerald-700">${Number(selectedOrder.paid_amount || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold uppercase text-stone-400 block">Pendiente</span>
                    <span className={`text-xs font-black ${remainingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                      ${remainingBalance.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Acciones rápidas de cobro 1-clic (solo si falta pagar) */}
                {selectedOrder.payment_status !== 'paid' && selectedOrder.status !== 'cancelled' && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const total = Number(selectedOrder.total_amount || 0);
                          const { error } = await supabase
                            .from('orders')
                            .update({
                              payment_status: 'paid',
                              payment_method: 'efectivo',
                              paid_amount: total,
                              updated_at: new Date().toISOString()
                            })
                            .eq('id', selectedOrder.id);
                          if (error) {
                            toast.error('Error al marcar pagado: ' + error.message);
                            return;
                          }
                          toast.success('🎉 Pagado en Efectivo');
                          setSelectedOrder(prev => ({ ...prev, payment_status: 'paid', payment_method: 'efectivo', paid_amount: total }));
                          fetchOrders();
                          const targetBrandId = selectedOrder.brand_id || activeBrand?.id;
                          if (targetBrandId && total > 0) {
                            syncCollectionToFinancials({
                              brandId: targetBrandId,
                              customerName: selectedOrder.customer_name || 'Cliente',
                              amount: total,
                              paymentMethod: 'efectivo',
                              isHistorical: false,
                              notes: `Pago en Efectivo pedido #${shortOrderId}`
                            });
                          }
                        }}
                        className="py-2 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span>💵 Pagó Efectivo</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const total = Number(selectedOrder.total_amount || 0);
                          const { error } = await supabase
                            .from('orders')
                            .update({
                              payment_status: 'paid',
                              payment_method: 'nequi',
                              paid_amount: total,
                              updated_at: new Date().toISOString()
                            })
                            .eq('id', selectedOrder.id);
                          if (error) {
                            toast.error('Error al marcar pagado: ' + error.message);
                            return;
                          }
                          toast.success('🎉 Pagado por Nequi');
                          setSelectedOrder(prev => ({ ...prev, payment_status: 'paid', payment_method: 'nequi', paid_amount: total }));
                          fetchOrders();
                          const targetBrandId = selectedOrder.brand_id || activeBrand?.id;
                          if (targetBrandId && total > 0) {
                            syncCollectionToFinancials({
                              brandId: targetBrandId,
                              customerName: selectedOrder.customer_name || 'Cliente',
                              amount: total,
                              paymentMethod: 'nequi',
                              isHistorical: false,
                              notes: `Pago Nequi pedido #${shortOrderId}`
                            });
                          }
                        }}
                        className="py-2 px-2.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span>📲 Pagó Nequi</span>
                      </button>
                    </div>

                    {selectedOrder.payment_method !== 'fiado' && !String(selectedOrder.delivery_notes || '').toLowerCase().includes('fiado') ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const debtor = window.prompt('Nombre de la persona a quien se fía:', selectedOrder.customer_name || 'Cliente');
                          if (debtor === null) return;
                          const cleanName = debtor.trim() || selectedOrder.customer_name || 'Cliente';
                          const currentNotes = selectedOrder.delivery_notes || '';
                          const updatedNotes = currentNotes
                            ? `${currentNotes} | [🤝 FIADO - Cuenta por cobrar: ${cleanName}]`
                            : `[🤝 FIADO - Cuenta por cobrar: ${cleanName}]`;
                          const { error } = await supabase
                            .from('orders')
                            .update({
                              payment_method: 'fiado',
                              payment_status: 'pending',
                              customer_name: cleanName,
                              delivery_notes: updatedNotes,
                              updated_at: new Date().toISOString()
                            })
                            .eq('id', selectedOrder.id);
                          if (error) {
                            toast.error('Error al asignar fiado: ' + error.message);
                            return;
                          }
                          toast.success(`🤝 Asignado como fiado a ${cleanName}`);
                          setSelectedOrder(prev => ({
                            ...prev,
                            payment_method: 'fiado',
                            payment_status: 'pending',
                            customer_name: cleanName,
                            delivery_notes: updatedNotes
                          }));
                          fetchOrders();
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-stone-50 hover:bg-amber-50 text-stone-700 hover:text-amber-950 border border-stone-200 hover:border-amber-300 text-xs font-bold cursor-pointer transition-colors"
                      >
                        🤝 Pasar a Fiado (Cuenta por Cobrar)
                      </button>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-bold flex items-center justify-between">
                        <span>🤝 En cartera de Fiados</span>
                        <span className="text-[10px] uppercase font-black">Por cobrar</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Historial de Abonos si existen */}
                {selectedOrder.order_payments?.length > 0 && (
                  <div className="pt-2.5 border-t border-stone-100 space-y-1.5">
                    <span className="text-[10px] font-black uppercase text-stone-400 block">Abonos registrados</span>
                    {selectedOrder.order_payments
                      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                      .map(pay => (
                        <div key={pay.id} className="flex justify-between items-center bg-stone-50 px-2.5 py-1.5 rounded-lg text-xs">
                          <span className="font-bold text-stone-700">{pay.payment_method_name || 'Pago'}</span>
                          <span className="font-black text-emerald-700 tabular-nums">${Number(pay.amount || 0).toLocaleString()}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ─── FOOTER FIJO ─── */}
        <div className="shrink-0 border-t border-stone-200 bg-white px-5 py-3.5 md:px-7 flex flex-col gap-2.5">
          {/* Fila 1: Herramientas secundarias */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => shareToWhatsApp(selectedOrder, 'summary')}
                className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Icon icon="logos:whatsapp-icon" className="text-sm" />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMerging(true);
                  setMergeSourceOrder(selectedOrder);
                  setSelectedOrder(null);
                  toast('Ahora selecciona el pedido destino', { icon: '🎯' });
                }}
                className="px-3 py-1.5 bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-emerald-800 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Icon icon="heroicons:arrows-right-left" className="text-sm" />
                <span>Consolidar</span>
              </button>

              {restaurantSettings?.kitchen_print_enabled && (
                <button
                  type="button"
                  onClick={() => printThermalDocument({ order: selectedOrder, type: 'kitchen', width: restaurantSettings?.thermal_paper_width || '80', businessName: activeBrand?.name, business: activeBrand })}
                  className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-amber-50 text-stone-700 hover:text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon icon="solar:printer-bold" className="text-sm" />
                  <span>Comanda</span>
                </button>
              )}

              {restaurantSettings?.receipt_print_enabled !== false && (
                <button
                  type="button"
                  onClick={() => printThermalDocument({ order: selectedOrder, type: 'receipt', width: restaurantSettings?.thermal_paper_width || '80', businessName: activeBrand?.name, business: activeBrand })}
                  className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon icon="solar:bill-check-bold" className="text-sm" />
                  <span>Recibo</span>
                </button>
              )}
            </div>

            {/* Cancelar */}
            <div>
              {!isCancelling ? (
                <button
                  type="button"
                  onClick={() => setIsCancelling(true)}
                  className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 border border-rose-200 cursor-pointer"
                >
                  <Icon icon="heroicons:trash" className="text-sm" />
                  <span>Cancelar</span>
                </button>
              ) : (
                <div className="flex gap-1.5 items-center bg-rose-50 p-1 rounded-xl border border-rose-200">
                  <input
                    type="text"
                    placeholder="Motivo de cancelación..."
                    value={cancellationReason}
                    onChange={(e) => setCancellationReason(e.target.value)}
                    className="bg-white border border-rose-200 text-xs font-medium px-2.5 py-1 rounded-lg w-44"
                  />
                  <button
                    type="button"
                    onClick={() => cancelOrder(selectedOrder.id)}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-black cursor-pointer"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCancelling(false)}
                    className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                  >
                    <Icon icon="heroicons:x-mark" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Fila 2: Acciones principales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {selectedOrder.payment_status !== 'paid' && selectedOrder.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setIsPOSModalOpen(true)}
                disabled={updatingStatus === selectedOrder.id}
                className="py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors border-2 border-[#1C2B1E] bg-white hover:bg-stone-50 text-[#1C2B1E] cursor-pointer disabled:opacity-50"
              >
                <Icon icon="heroicons:banknotes" className="text-lg" />
                <span>Cobrar / Pago Dividido (${remainingBalance.toLocaleString()})</span>
              </button>
            )}

            {selectedOrder.status === 'new' && (
              <button
                type="button"
                onClick={() => updateOrderStatus(selectedOrder.id, 'preparing')}
                disabled={
                  updatingStatus === selectedOrder.id ||
                  (restaurantSettings?.payment_requirement_stage === 'pre_preparation' && selectedOrder.payment_status !== 'paid')
                }
                className={`py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                  restaurantSettings?.payment_requirement_stage === 'pre_preparation' && selectedOrder.payment_status !== 'paid'
                    ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                    : 'bg-[#1C2B1E] hover:bg-[#2f4131] text-white'
                } ${selectedOrder.payment_status === 'paid' ? 'sm:col-span-2' : ''}`}
              >
                <Icon icon="solar:fire-bold" className="text-lg" />
                <span>
                  {restaurantSettings?.payment_requirement_stage === 'pre_preparation' && selectedOrder.payment_status !== 'paid'
                    ? 'Pago requerido para cocina'
                    : 'Enviar a Cocina'}
                </span>
              </button>
            )}

            {selectedOrder.status === 'preparing' && (
              <button
                type="button"
                onClick={() => updateOrderStatus(selectedOrder.id, 'ready')}
                disabled={updatingStatus === selectedOrder.id}
                className={`py-2.5 px-4 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                  selectedOrder.payment_status === 'paid' ? 'sm:col-span-2' : ''
                }`}
              >
                <Icon icon="solar:check-circle-bold" className="text-lg" />
                <span>Listo para Entrega</span>
              </button>
            )}

            {selectedOrder.status === 'ready' && (
              <button
                type="button"
                onClick={() => updateOrderStatus(selectedOrder.id, selectedOrder.fulfillment_type === 'dine_in' ? 'on_table' : 'on_the_way')}
                disabled={updatingStatus === selectedOrder.id}
                className={`py-2.5 px-4 bg-[#1C2B1E] hover:bg-[#2f4131] text-white rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                  selectedOrder.payment_status === 'paid' ? 'sm:col-span-2' : ''
                }`}
              >
                <Icon icon={selectedOrder.fulfillment_type === 'dine_in' ? 'solar:shop-2-bold' : 'solar:delivery-bold'} className="text-lg" />
                <span>
                  {selectedOrder.fulfillment_type === 'dine_in'
                    ? 'Servir en Mesa'
                    : selectedOrder.fulfillment_type === 'delivery'
                      ? 'Enviar Domicilio'
                      : 'Listo para Recoger'}
                </span>
              </button>
            )}

            {(selectedOrder.status === 'on_table' || selectedOrder.status === 'on_the_way') && (
              <button
                type="button"
                onClick={() => updateOrderStatus(selectedOrder.id, 'delivered')}
                disabled={
                  updatingStatus === selectedOrder.id ||
                  (restaurantSettings?.payment_requirement_stage === 'pre_delivery' && selectedOrder.payment_status !== 'paid')
                }
                className={`py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                  restaurantSettings?.payment_requirement_stage === 'pre_delivery' && selectedOrder.payment_status !== 'paid'
                    ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                } ${selectedOrder.payment_status === 'paid' ? 'sm:col-span-2' : ''}`}
              >
                <Icon icon="solar:check-read-bold" className="text-lg" />
                <span>
                  {restaurantSettings?.payment_requirement_stage === 'pre_delivery' && selectedOrder.payment_status !== 'paid'
                    ? 'Pago requerido para finalizar'
                    : selectedOrder.status === 'on_the_way' ? 'Pedido Entregado' : 'Finalizar Pedido'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default OrderDetailModal;
