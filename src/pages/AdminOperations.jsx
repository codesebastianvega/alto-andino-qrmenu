import React, { useState, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { useOperations } from '../hooks/useOperations';
import { useAuth } from '../context/AuthContext';
import { useLocation } from '../context/LocationContext';
import { supabase } from '../config/supabase';
import { toast } from '../components/Toast';
import { printThermalShiftReport } from '../utils/thermalPrint';
import { syncCollectionToFinancials, parseCustomerInfo } from '../utils/customerSync';

import ShiftCashSummary from '../components/admin/ShiftCashSummary';
import KitchenStats from '../components/admin/KitchenStats';
import ActiveStaff from '../components/admin/ActiveStaff';
import OpenShiftModal from '../components/admin/OpenShiftModal';
import CloseShiftModal from '../components/admin/CloseShiftModal';

export default function AdminOperations() {
  const { activeBrand, profile } = useAuth();
  const { activeLocationId, isAllLocations, activeLocation } = useLocation();
  const brandId = activeBrand?.id || profile?.brand_id || localStorage.getItem('aa_active_brand_id');

  const {
    orders,
    metrics,
    liveEvents,
    loading,
    refresh,
    activeShift,
    openCashShift,
    closeCashShift,
    settings
  } = useOperations();

  const [staffList, setStaffList] = useState([]);
  const [isOpenShiftModalOpen, setIsOpenShiftModalOpen] = useState(false);
  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);

  // Cobro y abonos de fiados directamente desde el arqueo de caja (con soporte para abonos parciales y descuentos/cortesías)
  const handleSettleFiado = async (orderId, paymentMethod = 'efectivo', { amount = null, discount = 0, discountReason = '' } = {}) => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order) throw new Error('Pedido no encontrado');

      const originalTotal = Number(order.total_amount || 0);
      const prevPaid = Number(order.paid_amount || 0);
      const discountVal = Math.max(0, Number(discount || 0));

      // Si hay descuento, el nuevo total del pedido se reduce
      const newTotal = Math.max(0, originalTotal - discountVal);
      const remainingBeforePayment = Math.max(0, newTotal - prevPaid);

      // Si amount viene nulo o no definido, se cobra el saldo restante completo
      const paymentAmount = amount !== null ? Math.min(Number(amount), remainingBeforePayment) : remainingBeforePayment;
      const newPaidTotal = prevPaid + paymentAmount;
      const isFullyPaid = newPaidTotal >= newTotal;

      let cleanNotes = order.delivery_notes || '';
      if (isFullyPaid) {
        cleanNotes = cleanNotes.replace(/\[\s*🤝?\s*FIADO[^\]]*\]/gi, '').trim();
      } else {
        const abonoStamp = `[Abono $${paymentAmount.toLocaleString('es-CO')} vía ${paymentMethod} (${new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })})]`;
        cleanNotes = `${cleanNotes} ${abonoStamp}`.trim();
      }

      if (discountVal > 0 && discountReason) {
        const discountStamp = `[Descuento $${discountVal.toLocaleString('es-CO')} (${discountReason})]`;
        cleanNotes = `${cleanNotes} ${discountStamp}`.trim();
      }

      const updatePayload = {
        payment_status: isFullyPaid ? 'paid' : 'pending',
        payment_method: paymentMethod,
        paid_amount: newPaidTotal,
        discount_amount: (Number(order.discount_amount || 0) + discountVal) || 0,
        total_amount: newTotal,
        delivery_notes: cleanNotes || null,
        updated_at: new Date().toISOString()
      };

      const { error } = await supabase
        .from('orders')
        .update(updatePayload)
        .eq('id', orderId);

      if (error) throw error;

      // Sincronizar recaudo con el Libro Mayor y Bolsillo en Finanzas & Contabilidad
      if (paymentAmount > 0) {
        const { cleanName } = parseCustomerInfo(order.customer_name, order.delivery_address, order.delivery_notes);
        await syncCollectionToFinancials({
          brandId,
          customerName: cleanName || 'Cliente',
          amount: paymentAmount,
          paymentMethod,
          isHistorical: false,
          notes: `Cobro en Turno & Caja (#${String(orderId).slice(-4).toUpperCase()})`
        });
      }

      if (isFullyPaid) {
        toast.success(`🎉 Fiado pagado completamente ($${paymentAmount.toLocaleString('es-CO')} vía ${paymentMethod.toUpperCase()})`);
      } else {
        toast.success(`💰 Abono de $${paymentAmount.toLocaleString('es-CO')} registrado. Saldo pendiente: $${(newTotal - newPaidTotal).toLocaleString('es-CO')}`);
      }

      await refresh();
    } catch (err) {
      console.error(err);
      toast.error('Error al registrar pago: ' + err.message);
    }
  };

  // Cargar lista de staff activo para asignar cajeros/responsables
  useEffect(() => {
    async function loadStaff() {
      if (!brandId) return;
      try {
        let query = supabase
          .from('staff')
          .select('id, name, role, location_id')
          .eq('brand_id', brandId)
          .eq('is_active', true);

        if (!isAllLocations && activeLocationId) {
          query = query.eq('location_id', activeLocationId);
        }

        const { data, error } = await query;
        if (error) throw error;
        setStaffList(data || []);
      } catch (err) {
        console.error('Error cargando staff:', err);
      }
    }
    loadStaff();
  }, [activeBrand?.id, activeLocationId, isAllLocations]);

  const handleDismissOpenShift = () => {
    setIsOpenShiftModalOpen(false);
  };

  const handlePrintReportX = () => {
    if (!activeShift) return;
    try {
      printThermalShiftReport({
        shift: activeShift,
        metrics,
        type: 'X',
        width: settings?.thermal_paper_width || '80',
        businessName: activeBrand?.name || 'Aluna',
        business: activeBrand
      });
      toast.success('Reporte X enviado a impresión térmica');
    } catch (err) {
      console.error(err);
      toast.error('Error al generar Reporte X');
    }
  };

  const currentLocationName = activeLocation?.name || (isAllLocations ? 'Todas las Sedes' : 'Sede Principal');

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 pb-24 min-h-screen space-y-6">
      {/* ── Header Aluna Unificado ──────────────────────────────────────────── */}
      <header className="bg-white rounded-2xl border border-stone-200/90 px-5 py-4 flex items-center justify-between flex-wrap gap-4 shadow-2xs">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
            Resumen de Hoy · {currentLocationName}
          </span>
          <h1 className="text-xl font-black text-[#1C2B1E] tracking-tight mt-1.5 leading-none">
            Turno & Caja
          </h1>
          <p className="text-stone-500 text-xs mt-1">
            Solo lo que pasó hoy: caja del turno, cobros pendientes del día y tiempos de cocina.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl hover:bg-stone-50 text-stone-700 transition-colors flex items-center gap-1.5 font-bold text-xs disabled:opacity-50 cursor-pointer"
          >
            <Icon icon="solar:restart-bold" className={`text-base ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </header>

      {loading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#1C2B1E]" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* ── Caja del Turno de Hoy ──────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-stone-200/90 shadow-2xs p-5">
            <ShiftCashSummary
              metrics={metrics}
              orders={orders}
              activeShift={activeShift}
              business={activeBrand}
              settings={settings}
              onOpenShift={() => setIsOpenShiftModalOpen(true)}
              onCloseShift={() => setIsCloseShiftModalOpen(true)}
              onPrintReportX={handlePrintReportX}
              onSettleFiado={handleSettleFiado}
            />
          </div>

          {/* ── Inteligencia de Cocina + Feed de Hoy ───────────────────── */}
          <KitchenStats orders={orders} liveEvents={liveEvents} loading={loading} />

          {/* ── Equipo en Turno ──────────────────────────────────────── */}
          <div className="h-full">
            <ActiveStaff orders={orders} />
          </div>
        </div>
      )}

      {/* ── Modales de Turno ──────────────────────────────────────────────── */}
      <OpenShiftModal
        isOpen={isOpenShiftModalOpen}
        onClose={handleDismissOpenShift}
        onOpenShift={openCashShift}
        staffList={staffList}
        currentLocationName={currentLocationName}
      />

      <CloseShiftModal
        isOpen={isCloseShiftModalOpen}
        onClose={() => setIsCloseShiftModalOpen(false)}
        shift={activeShift}
        metrics={metrics}
        onConfirmClose={closeCashShift}
        business={activeBrand}
        restaurantSettings={settings}
      />
    </div>
  );
}
