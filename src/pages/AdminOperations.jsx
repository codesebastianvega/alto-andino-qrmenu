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
import TableMap from '../components/admin/TableMap';
import KitchenStats from '../components/admin/KitchenStats';
import ActiveStaff from '../components/admin/ActiveStaff';
import OpenShiftModal from '../components/admin/OpenShiftModal';
import CloseShiftModal from '../components/admin/CloseShiftModal';
import ManualOrderModal from '../components/admin/ManualOrderModal';

export default function AdminOperations() {
  const { activeBrand, profile } = useAuth();
  const { activeLocationId, isAllLocations, activeLocation } = useLocation();
  const brandId = activeBrand?.id || profile?.brand_id || localStorage.getItem('aa_active_brand_id');

  const {
    orders,
    metrics,
    tablesWithStatus,
    areas,
    liveEvents,
    loading,
    refresh,
    updateTablePhysicalStatus,
    activeShift,
    openCashShift,
    closeCashShift,
    settings
  } = useOperations();

  const [staffList, setStaffList] = useState([]);
  const [isOpenShiftModalOpen, setIsOpenShiftModalOpen] = useState(false);
  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);
  const [isManualOrderModalOpen, setIsManualOrderModalOpen] = useState(false);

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
            Operación en Vivo · {currentLocationName}
          </span>
          <h1 className="text-xl font-black text-[#1C2B1E] tracking-tight mt-1.5 leading-none">
            Turno & Caja
          </h1>
          <p className="text-stone-500 text-xs mt-1">
            Control de gaveta, arqueo del turno, cobro de cartera del día y pulso operativo.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsManualOrderModalOpen(true)}
            className="px-4 py-2.5 bg-[#1C2B1E] hover:bg-[#2a3f2d] text-white rounded-xl transition-colors shadow-xs flex items-center gap-2 font-black text-xs cursor-pointer"
          >
            <Icon icon="solar:user-plus-bold" className="text-base text-emerald-300" />
            <span>+ Nuevo Pedido / Fiado</span>
          </button>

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
          {/* ── Caja del Turno ──────────────────────────────────────────── */}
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

          {/* ── Mapa de Mesas (solo si la marca tiene mesas configuradas) ── */}
          {tablesWithStatus.length > 0 && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-2xs p-5">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-8 h-8 rounded-xl bg-stone-100 flex items-center justify-center text-[#1C2B1E]">
                  <Icon icon="solar:chair-2-bold" width="18" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-[#1C2B1E] tracking-tight">Mapa de Mesas</h2>
                  <p className="text-[11px] text-stone-400 font-medium">Estado físico del salón en tiempo real</p>
                </div>
                <div className="ml-auto flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">En vivo</span>
                </div>
              </div>
              <TableMap
                tablesWithStatus={tablesWithStatus}
                areas={areas}
                loading={loading}
                onUpdateTableStatus={updateTablePhysicalStatus}
              />
            </div>
          )}

          {/* ── Inteligencia de Cocina + Feed ────────────────────────── */}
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

      <ManualOrderModal
        isOpen={isManualOrderModalOpen}
        onClose={() => setIsManualOrderModalOpen(false)}
        onOrderCreated={refresh}
        brandId={brandId}
        locationId={activeLocationId}
        restaurantSettings={settings}
      />
    </div>
  );
}
