import React, { useState, useMemo, useEffect } from 'react';
import { supabase } from '../../config/supabase';
import { Icon } from '@iconify-icon/react';
import { toast } from '../Toast';
import { useAuth } from '../../context/AuthContext';
import { printThermalDocument } from '../../utils/thermalPrint';
import { syncCollectionToFinancials } from '../../utils/customerSync';

function getMethodBucket(method = {}) {
  const s = `${method.name || ''} ${method.type || ''}`.toLowerCase();
  if (/efectivo|cash|gaveta/.test(s)) return 'cash';
  if (/dat[aá]fono|tarjeta|bold|\bpos\b|\bcard\b/.test(s)) return 'card';
  if (/daviplata/.test(s)) return 'daviplata';
  if (/nequi|bre-b|breb/.test(s)) return 'nequi';
  if (/bancolombia|transferencia|banco/.test(s)) return 'bank';
  return `other_${(method.name || method.id || '').toLowerCase().trim()}`;
}

function getMethodDisplay(method = {}) {
  const bucket = getMethodBucket(method);
  if (bucket === 'cash') return { label: 'Efectivo', icon: 'heroicons:banknotes', isCash: true };
  if (bucket === 'nequi') return { label: 'Nequi / Bre-B', icon: 'heroicons:device-phone-mobile', isCash: false };
  if (bucket === 'daviplata') return { label: 'Daviplata', icon: 'heroicons:device-phone-mobile', isCash: false };
  if (bucket === 'card') return { label: method.name || 'Datáfono / Tarjeta', icon: 'heroicons:credit-card', isCash: false };
  if (bucket === 'bank') return { label: method.name || 'Transferencia', icon: 'heroicons:building-library', isCash: false };
  return { label: method.name || 'Otro', icon: 'heroicons:wallet', isCash: method.type === 'cash' };
}

export default function PaymentPOSModal({
  order,
  onClose,
  onSuccess,
  paymentMethods = [],
  restaurantSettings
}) {
  const { activeBrand } = useAuth();
  const shortOrderId = String(order?.id || '').slice(-4).toUpperCase();

  // Deduplicar métodos de pago reales (evita Efectivo + Gaveta Física o Nequi + Nequi)
  const cleanMethods = useMemo(() => {
    const seen = new Set();
    const list = [];
    (paymentMethods || []).forEach(m => {
      if (!m) return;
      const bucket = getMethodBucket(m);
      if (seen.has(bucket)) return;
      seen.add(bucket);
      const disp = getMethodDisplay(m);
      list.push({
        id: m.id,
        rawName: m.name,
        label: disp.label,
        icon: disp.icon,
        isCash: disp.isCash,
        bucket,
      });
    });

    if (list.length === 0) {
      return [
        { id: null, rawName: 'Efectivo', label: 'Efectivo', icon: 'heroicons:banknotes', isCash: true, bucket: 'cash' },
        { id: null, rawName: 'Nequi / Bre-B', label: 'Nequi / Bre-B', icon: 'heroicons:device-phone-mobile', isCash: false, bucket: 'nequi' },
      ];
    }
    return list;
  }, [paymentMethods]);

  const [waiveServiceFee, setWaiveServiceFee] = useState(false);
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState(() => cleanMethods.find(m => m.isCash) || cleanMethods[0]);
  const [chargeAmount, setChargeAmount] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [splitPayments, setSplitPayments] = useState([]); // [{ methodId, name, label, amount, received, change, isCash }]
  const [isProcessing, setIsProcessing] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [wasAutoFinalized, setWasAutoFinalized] = useState(false);
  const [finalChange, setFinalChange] = useState(0);

  // Desglose exacto incluyendo SIEMPRE domicilio, servicio, descuentos y abonos previos
  const itemsSubtotal = useMemo(
    () => (order?.order_items || []).reduce((sum, it) => sum + ((Number(it.quantity) || 1) * (Number(it.unit_price) || 0)), 0),
    [order]
  );
  const deliveryFee = Number(order?.delivery_fee || 0);
  const serviceFee = waiveServiceFee ? 0 : Number(order?.service_fee || 0);
  const discountAmount = Number(order?.discount_amount || 0);
  const previouslyPaid = Number(order?.paid_amount || 0);

  const effectiveTotal = useMemo(() => {
    const base = Number(order?.total_amount || 0);
    return Math.max(0, waiveServiceFee ? base - Number(order?.service_fee || 0) : base);
  }, [order, waiveServiceFee]);

  const remainingBalance = useMemo(
    () => Math.max(0, effectiveTotal - previouslyPaid),
    [effectiveTotal, previouslyPaid]
  );

  // Inicializar monto a cobrar con el saldo real completo (incluyendo domicilio)
  useEffect(() => {
    setChargeAmount(String(remainingBalance));
  }, [remainingBalance]);

  useEffect(() => {
    if (!selectedMethod && cleanMethods.length > 0) {
      setSelectedMethod(cleanMethods[0]);
    }
  }, [cleanMethods, selectedMethod]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (showSuccess) {
          onSuccess?.({ autoFinalized: wasAutoFinalized });
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onSuccess, showSuccess, wasAutoFinalized]);

  const splitSum = useMemo(
    () => splitPayments.reduce((s, p) => s + Number(p.amount || 0), 0),
    [splitPayments]
  );
  const splitRemaining = Math.max(0, remainingBalance - splitSum);

  const numericCharge = Math.max(0, Number(String(chargeAmount || '').replace(/\D/g, '')) || 0);
  const numericReceived = Math.max(0, Number(String(cashReceived || '').replace(/\D/g, '')) || 0);
  const cashChange = selectedMethod?.isCash && numericReceived > numericCharge
    ? numericReceived - numericCharge
    : 0;

  const handleAddSplitLine = () => {
    if (!selectedMethod) return;
    const amt = Math.min(numericCharge || splitRemaining, splitRemaining);
    if (amt <= 0) {
      toast.error('Ingresa un monto válido para agregar.');
      return;
    }
    const rec = selectedMethod.isCash && numericReceived >= amt ? numericReceived : amt;
    const chg = selectedMethod.isCash ? Math.max(0, rec - amt) : 0;

    setSplitPayments(prev => [
      ...prev,
      {
        methodId: selectedMethod.id,
        name: selectedMethod.rawName || selectedMethod.label,
        label: selectedMethod.label,
        amount: amt,
        received: rec,
        change: chg,
        isCash: selectedMethod.isCash,
      },
    ]);
    const nextRem = Math.max(0, splitRemaining - amt);
    setChargeAmount(String(nextRem));
    setCashReceived('');
  };

  const handleConfirmPayment = async () => {
    let tendersToSave = [];

    if (isSplitMode) {
      if (splitPayments.length === 0) {
        toast.error('Agrega al menos un pago en modo dividido.');
        return;
      }
      tendersToSave = splitPayments;
    } else {
      if (!selectedMethod) {
        toast.error('Selecciona un método de pago.');
        return;
      }
      const amt = Math.min(numericCharge, remainingBalance);
      if (amt <= 0) {
        toast.error('Ingresa un monto válido para cobrar.');
        return;
      }
      const rec = selectedMethod.isCash && numericReceived >= amt ? numericReceived : amt;
      const chg = selectedMethod.isCash ? Math.max(0, rec - amt) : 0;
      tendersToSave = [{
        methodId: selectedMethod.id,
        name: selectedMethod.rawName || selectedMethod.label,
        label: selectedMethod.label,
        amount: amt,
        received: rec,
        change: chg,
        isCash: selectedMethod.isCash,
      }];
    }

    const totalPayingNow = tendersToSave.reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalChangeNow = tendersToSave.reduce((s, t) => s + Number(t.change || 0), 0);
    const nextPaidTotal = previouslyPaid + totalPayingNow;
    const isNowFullyPaid = nextPaidTotal >= effectiveTotal - 1;

    setIsProcessing(true);
    try {
      // 1. Insertar registros en order_payments
      const inserts = tendersToSave.map(t => ({
        order_id: order.id,
        brand_id: order.brand_id || activeBrand?.id,
        amount: t.amount,
        received_amount: t.received,
        change_amount: t.change,
        payment_method_id: t.methodId || null,
        payment_method_name: t.name,
      }));
      const { error: payErr } = await supabase.from('order_payments').insert(inserts);
      if (payErr) throw payErr;

      // 2. Actualizar estado del pedido (total si se exoneró servicio, paid_amount, payment_status y payment_method)
      const methodSummary =
        tendersToSave.length === 1
          ? tendersToSave[0].label
          : `Dividido (${tendersToSave.map(t => `${t.label}: $${t.amount.toLocaleString('es-CO')}`).join(' + ')})`;

      const orderUpdate = {
        paid_amount: nextPaidTotal,
        payment_method: methodSummary,
        payment_status: isNowFullyPaid ? 'paid' : 'pending',
        updated_at: new Date().toISOString(),
      };
      if (waiveServiceFee && Number(order.service_fee || 0) > 0) {
        orderUpdate.service_fee = 0;
        orderUpdate.total_amount = effectiveTotal;
      }

      let autoFinalized = false;
      if (isNowFullyPaid) {
        if (order.status === 'waiting_payment') {
          orderUpdate.status = 'new';
        } else if (order.status === 'on_table' || order.status === 'on_the_way') {
          orderUpdate.status = 'delivered';
          orderUpdate.delivered_at = new Date().toISOString();
          autoFinalized = true;
        }
      }

      const { error: ordErr } = await supabase
        .from('orders')
        .update(orderUpdate)
        .eq('id', order.id);
      if (ordErr) throw ordErr;

      // 3. Sincronizar recaudo con Finanzas (bolsillo exacto)
      const targetBrandId = order.brand_id || activeBrand?.id;
      if (targetBrandId && totalPayingNow > 0) {
        if (tendersToSave.length === 1) {
          await syncCollectionToFinancials({
            brandId: targetBrandId,
            customerName: order.customer_name || 'Cliente',
            amount: totalPayingNow,
            paymentMethod: tendersToSave[0].name,
            isHistorical: false,
            notes: `Cobro pedido #${shortOrderId}`,
          });
        } else {
          await syncCollectionToFinancials({
            brandId: targetBrandId,
            customerName: order.customer_name || 'Cliente',
            amount: totalPayingNow,
            paymentMethod: 'Pago Dividido',
            splitPayments: tendersToSave.map(t => ({ method: t.name, amount: t.amount })),
            isHistorical: false,
            notes: `Cobro dividido pedido #${shortOrderId}`,
          });
        }
      }

      setFinalChange(totalChangeNow);
      setWasAutoFinalized(autoFinalized);
      setShowSuccess(true);
    } catch (err) {
      console.error('Error registrando cobro:', err);
      toast.error('No se pudo registrar el cobro: ' + (err.message || 'Error'));
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={() => {
          if (showSuccess) onSuccess?.({ autoFinalized: wasAutoFinalized });
          onClose();
        }}
      />

      <div className="relative z-10 w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden animate-in zoom-in-95 duration-200">
        {showSuccess ? (
          <div className="p-7 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center">
              <Icon icon="heroicons:check-circle-solid" className="text-4xl" />
            </div>
            <div>
              <h3 className="text-xl font-black text-[#1C2B1E]">¡Cobro registrado!</h3>
              <p className="text-xs text-stone-500 mt-1">
                Pedido #{shortOrderId} · Sincronizado automáticamente con Finanzas.
              </p>
            </div>

            {finalChange > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-[10px] font-black uppercase text-amber-800 block">Vueltas a entregar</span>
                <span className="text-2xl font-black text-amber-950 tabular-nums">
                  ${finalChange.toLocaleString('es-CO')}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {restaurantSettings?.receipt_print_enabled !== false && (
                <button
                  type="button"
                  onClick={() =>
                    printThermalDocument({
                      order,
                      type: 'receipt',
                      width: restaurantSettings?.thermal_paper_width || '80',
                      businessName: activeBrand?.name,
                      business: activeBrand,
                    })
                  }
                  className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon icon="solar:bill-check-bold" className="text-base" />
                  <span>Imprimir Recibo</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSuccess?.({ autoFinalized: wasAutoFinalized });
                  onClose();
                }}
                className="px-6 py-2.5 rounded-xl bg-[#1C2B1E] hover:bg-[#2f4131] text-white text-xs font-black cursor-pointer"
              >
                Listo
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Header Aluna */}
            <div className="px-6 py-4 border-b border-stone-200 bg-stone-50/70 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-black text-[#1C2B1E]">
                    Registrar Cobro · Pedido #{shortOrderId}
                  </h2>
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  {order?.customer_name || 'Cliente'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white hover:bg-stone-100 text-stone-500 border border-stone-200 cursor-pointer"
              >
                <Icon icon="heroicons:x-mark" className="text-lg" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto custom-scrollbar">
              {/* Desglose real de la cuenta (SIEMPRE incluye domicilio) */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/90 space-y-1.5 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal productos</span>
                  <span className="font-bold tabular-nums">${itemsSubtotal.toLocaleString('es-CO')}</span>
                </div>
                {deliveryFee > 0 && (
                  <div className="flex justify-between text-stone-700">
                    <span>🛵 Domicilio</span>
                    <span className="font-bold tabular-nums">+${deliveryFee.toLocaleString('es-CO')}</span>
                  </div>
                )}
                {Number(order?.service_fee || 0) > 0 && (
                  <div className="flex justify-between items-center text-emerald-700">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!waiveServiceFee}
                        onChange={(e) => setWaiveServiceFee(!e.target.checked)}
                        className="accent-emerald-600"
                      />
                      <span>Servicio voluntario</span>
                    </label>
                    <span className={`font-bold tabular-nums ${waiveServiceFee ? 'line-through text-stone-400' : ''}`}>
                      +${Number(order.service_fee).toLocaleString('es-CO')}
                    </span>
                  </div>
                )}
                {discountAmount > 0 && (
                  <div className="flex justify-between text-rose-600 font-bold">
                    <span>Descuento</span>
                    <span className="tabular-nums">-${discountAmount.toLocaleString('es-CO')}</span>
                  </div>
                )}
                {previouslyPaid > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Ya abonado</span>
                    <span className="tabular-nums">-${previouslyPaid.toLocaleString('es-CO')}</span>
                  </div>
                )}
                <div className="pt-2 mt-1 border-t border-stone-200 flex justify-between items-baseline">
                  <span className="text-xs font-black uppercase tracking-wider text-stone-600">Saldo a cobrar</span>
                  <span className="text-2xl font-black text-[#1C2B1E] tabular-nums">
                    ${remainingBalance.toLocaleString('es-CO')}
                  </span>
                </div>
              </div>

              {/* Switch Simple vs Dividido */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 border border-stone-200 text-xs font-black">
                <button
                  type="button"
                  onClick={() => {
                    setIsSplitMode(false);
                    setSplitPayments([]);
                    setChargeAmount(String(remainingBalance));
                  }}
                  className={`py-2 rounded-lg transition-all cursor-pointer ${
                    !isSplitMode ? 'bg-white text-[#1C2B1E] shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Pago Simple (1 método)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSplitMode(true);
                    setChargeAmount(String(remainingBalance));
                  }}
                  className={`py-2 rounded-lg transition-all cursor-pointer ${
                    isSplitMode ? 'bg-white text-[#1C2B1E] shadow-2xs' : 'text-stone-500'
                  }`}
                >
                  Pago Dividido (2+ métodos)
                </button>
              </div>

              {/* Selector limpio de Método / Bolsillo (sin duplicados) */}
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
                  ¿A qué bolsillo / método entra el pago?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {cleanMethods.map(m => {
                    const active = selectedMethod?.bucket === m.bucket;
                    return (
                      <button
                        key={m.bucket}
                        type="button"
                        onClick={() => setSelectedMethod(m)}
                        className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1C2B1E] text-white border-[#1C2B1E] shadow-sm'
                            : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                        }`}
                      >
                        <Icon icon={m.icon} className={`text-lg shrink-0 ${active ? 'text-emerald-300' : 'text-stone-400'}`} />
                        <span className="text-xs font-black truncate">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Monto a cobrar + Efectivo recibido / Vueltas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-stone-500 block mb-1">
                    {isSplitMode ? 'Monto para este método ($)' : 'Monto a cobrar ($)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={chargeAmount}
                    onChange={(e) => setChargeAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-base font-black text-[#1C2B1E] tabular-nums focus:outline-none focus:border-emerald-600"
                  />
                  {!isSplitMode && numericCharge < remainingBalance && numericCharge > 0 && (
                    <span className="text-[10px] font-bold text-amber-700 block mt-1">
                      Quedará un abono parcial · Restarán ${(remainingBalance - numericCharge).toLocaleString('es-CO')}
                    </span>
                  )}
                </div>

                {selectedMethod?.isCash && (
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-500 block mb-1">
                      ¿Con cuánto paga? (opcional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      placeholder={`Ej: ${remainingBalance.toLocaleString('es-CO')}`}
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-base font-black text-emerald-800 tabular-nums focus:outline-none focus:border-emerald-600"
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {[numericCharge || remainingBalance, 50000, 100000]
                        .filter((v, idx, arr) => v > 0 && arr.indexOf(v) === idx)
                        .map(preset => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setCashReceived(String(preset))}
                            className="px-2 py-0.5 rounded-md bg-stone-100 hover:bg-stone-200 text-[10px] font-bold text-stone-700 cursor-pointer tabular-nums"
                          >
                            {preset === (numericCharge || remainingBalance) ? 'Exacto' : `$${(preset / 1000).toFixed(0)}k`}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>

              {selectedMethod?.isCash && cashChange > 0 && (
                <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900">Vueltas a entregar al cliente</span>
                  <span className="text-lg font-black text-amber-950 tabular-nums">
                    ${cashChange.toLocaleString('es-CO')}
                  </span>
                </div>
              )}

              {/* Lista de pagos en Modo Dividido */}
              {isSplitMode && (
                <div className="space-y-2.5 pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    disabled={splitRemaining <= 0 || numericCharge <= 0}
                    onClick={handleAddSplitLine}
                    className="w-full py-2 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-40 text-stone-800 text-xs font-black cursor-pointer"
                  >
                    + Agregar ${Math.min(numericCharge || splitRemaining, splitRemaining).toLocaleString('es-CO')} en {selectedMethod?.label}
                  </button>

                  {splitPayments.length > 0 && (
                    <div className="space-y-1.5">
                      {splitPayments.map((sp, idx) => (
                        <div key={idx} className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
                          <span className="font-bold text-emerald-950">{sp.label}</span>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-emerald-800 tabular-nums">
                              ${sp.amount.toLocaleString('es-CO')}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = splitPayments.filter((_, i) => i !== idx);
                                setSplitPayments(next);
                                const nextRem = Math.max(0, remainingBalance - next.reduce((s, p) => s + p.amount, 0));
                                setChargeAmount(String(nextRem));
                              }}
                              className="text-stone-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Icon icon="heroicons:x-mark" />
                            </button>
                          </div>
                        </div>
                      ))}
                      <div className="flex justify-between text-xs font-black px-1 pt-1">
                        <span className="text-stone-500">Falta por cubrir:</span>
                        <span className={splitRemaining > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                          ${splitRemaining.toLocaleString('es-CO')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-stone-200 bg-stone-50/70 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  isProcessing ||
                  (isSplitMode ? splitPayments.length === 0 : numericCharge <= 0)
                }
                onClick={handleConfirmPayment}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Icon icon="heroicons:check-circle" className="text-lg" />
                <span>
                  {isProcessing
                    ? 'Registrando...'
                    : isSplitMode
                      ? `Confirmar Cobro ($${splitSum.toLocaleString('es-CO')})`
                      : `Confirmar Cobro ($${Math.min(numericCharge, remainingBalance).toLocaleString('es-CO')})`}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
