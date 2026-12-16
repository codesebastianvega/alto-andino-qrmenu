import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../config/supabase';
import { useAuth } from '../context/AuthContext';
import { useBrand } from '../context/BrandContext';
import { useLocations } from '../context/LocationContext';
import { useStaff } from '../hooks/useStaff';
import { toast as toastFn } from '../components/Toast';
import { Badge, Modal, ModalHeader } from '../components/admin/ui';
import ManualOrderModal from '../components/admin/ManualOrderModal';
import {
  Loader2, UtensilsCrossed, Plus, Users, LayoutGrid, Timer, Coffee,
  ArrowRight, ShoppingBag, Bike, ExternalLink, Sparkles, CheckCircle2, Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { safeSessionStorage as sessionStorage } from '../utils/safeStorage';
import { formatCOP } from '../utils/money';

const toast = {
  success: (msg, opts) => toastFn.success(msg, { duration: 2500, ...opts }),
  error: (msg, opts) => toastFn.error(msg, { duration: 4000, ...opts }),
};

const ORDER_STATUS_META = {
  new: { label: 'Nuevo', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  preparing: { label: 'En Cocina', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  ready: { label: 'Listo', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  waiting_payment: { label: 'Por Cobrar', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export default function AdminWaiter() {
  const { profile, activeBrand } = useAuth();
  const { brand: brandFromContext } = useBrand();
  const { activeLocationId, isAllLocations, switchLocation } = useLocations();
  const { staffList } = useStaff();
  const brandId = activeBrand?.id || brandFromContext?.id || profile?.brand_id || localStorage.getItem('aa_active_brand_id');

  const [tables, setTables] = useState([]);
  const [areas, setAreas] = useState([]);
  const [selectedAreaId, setSelectedAreaId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [activeOrders, setActiveOrders] = useState([]);
  const [tableToConfirm, setTableToConfirm] = useState(null);
  const [dirtyTableToClean, setDirtyTableToClean] = useState(null);
  const [cleaningTable, setCleaningTable] = useState(false);

  // Modal POS unificado dentro del Admin (con CRM, direcciones en mapa, VIP/Fiado)
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualFulfillmentType, setManualFulfillmentType] = useState('delivery');

  const activeStaff = useMemo(
    () => staffList.filter(s => s.role === 'waiter' || s.role === 'admin'),
    [staffList]
  );

  useEffect(() => {
    if (!brandId) return;
    if (!isAllLocations && !activeLocationId) return;

    fetchTables();
    fetchAreas();
    fetchActiveOrders();

    const orderFilter = `brand_id=eq.${brandId}`;
    const channelSuffix = `${brandId}-${activeLocationId || 'all'}`;

    const tablesChannel = supabase
      .channel(`tables-${channelSuffix}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'restaurant_tables',
        filter: orderFilter
      }, (payload) => {
        if (!isAllLocations && activeLocationId && payload.new && payload.new.location_id !== activeLocationId) return;
        fetchTables();
      })
      .subscribe();

    const ordersChannel = supabase
      .channel(`orders-${channelSuffix}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'orders',
        filter: orderFilter
      }, (payload) => {
        if (!isAllLocations && activeLocationId && payload.new && payload.new.location_id !== activeLocationId) return;
        fetchActiveOrders();
      })
      .subscribe();

    const areasChannel = supabase
      .channel(`areas-${channelSuffix}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'table_areas',
        filter: orderFilter
      }, (payload) => {
        if (!isAllLocations && activeLocationId && payload.new && payload.new.location_id !== activeLocationId) return;
        fetchAreas();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(tablesChannel);
      supabase.removeChannel(ordersChannel);
      supabase.removeChannel(areasChannel);
    };
  }, [brandId, activeLocationId, isAllLocations]);

  const fetchTables = async () => {
    try {
      let query = supabase
        .from('restaurant_tables')
        .select('*, locations(name)')
        .eq('brand_id', brandId);

      if (!isAllLocations && activeLocationId) {
        query = query.or(`location_id.eq.${activeLocationId},location_id.is.null`);
      }

      const { data, error } = await query.order('table_number');
      if (error) throw error;
      setTables(data || []);
    } catch (err) {
      console.error(err);
      toast.error('Error al cargar mesas');
    } finally {
      setLoading(false);
    }
  };

  const fetchAreas = async () => {
    try {
      let query = supabase
        .from('table_areas')
        .select('*, locations(name)')
        .eq('brand_id', brandId);

      if (!isAllLocations && activeLocationId) {
        query = query.or(`location_id.eq.${activeLocationId},location_id.is.null`);
      }

      const { data, error } = await query.order('sort_order', { ascending: true });
      if (error) throw error;
      setAreas(data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchActiveOrders = async () => {
    try {
      let query = supabase
        .from('orders')
        .select('id, status, table_id, created_at, customer_name, fulfillment_type, total_amount, is_paid')
        .eq('brand_id', brandId)
        .in('status', ['new', 'preparing', 'ready', 'waiting_payment'])
        .order('created_at', { ascending: false });

      if (!isAllLocations && activeLocationId) {
        query = query.or(`location_id.eq.${activeLocationId},location_id.is.null`);
      }

      const { data, error } = await query;
      if (error) throw error;
      setActiveOrders(data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenManualOrder = (type = 'delivery') => {
    setManualFulfillmentType(type);
    setManualModalOpen(true);
  };

  const handleVisualMenuOrder = (type = 'takeaway') => {
    // Limpiar AMBOS datos de mesa para no contaminar pedidos externos
    sessionStorage.removeItem('aa_current_mesa');
    sessionStorage.removeItem('aa_current_table_id');
    if (activeLocationId && !isAllLocations) {
      switchLocation(activeLocationId);
    }
    sessionStorage.setItem('aa_manual_type', type);
    sessionStorage.setItem('aa_pos_mode', 'true');
    window.location.hash = '#menu';
  };

  const handleSelectTable = (table) => {
    if (table.physical_status === 'sucia') {
      setDirtyTableToClean(table);
      return;
    }

    const isOccupied =
      activeOrders.some(o => o.table_id === table.id) ||
      table.physical_status === 'ocupada' ||
      table.physical_status === 'needs_billing';

    if (isOccupied) {
      setTableToConfirm(table);
      return;
    }
    proceedWithTable(table);
  };

  const handleMarkTableClean = async () => {
    if (!dirtyTableToClean?.id) return;
    setCleaningTable(true);
    try {
      const { error } = await supabase
        .from('restaurant_tables')
        .update({ physical_status: 'libre' })
        .eq('id', dirtyTableToClean.id);
      if (error) throw error;
      toast.success(`Mesa ${dirtyTableToClean.table_number} marcada como limpia`);
      setDirtyTableToClean(null);
      fetchTables();
    } catch (err) {
      console.error(err);
      toast.error('No se pudo actualizar la mesa');
    } finally {
      setCleaningTable(false);
    }
  };

  const proceedWithTable = (table) => {
    sessionStorage.setItem('aa_current_mesa', table.table_number);
    sessionStorage.setItem('aa_current_table_id', table.id);
    if (table.location_id) switchLocation(table.location_id);
    sessionStorage.setItem('aa_pos_mode', 'true');
    sessionStorage.removeItem('aa_manual_type');
    window.location.hash = '#menu';
  };

  const goToOrdersBoard = () => {
    window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { page: 'orders' } }));
  };

  const getTableStatus = (tableId, physicalStatus) => {
    if (physicalStatus === 'sucia') {
      return { label: 'Sucia', variant: 'amber', dot: 'bg-orange-500' };
    }

    const order = activeOrders.find(o => o.table_id === tableId);
    if (order && order.status === 'waiting_payment') {
      return { label: 'Por Cobrar', variant: 'red', dot: 'bg-red-500' };
    }
    if (physicalStatus === 'needs_billing') {
      return { label: 'Pide Cuenta', variant: 'red', dot: 'bg-red-500' };
    }
    if (order) {
      const statusMap = {
        new: { label: 'Nuevo', variant: 'blue', dot: 'bg-blue-500' },
        preparing: { label: 'En Cocina', variant: 'amber', dot: 'bg-amber-500' },
        ready: { label: 'Listo', variant: 'indigo', dot: 'bg-indigo-500' },
      };
      return statusMap[order.status] || { label: 'Ocupada', variant: 'amber', dot: 'bg-amber-500' };
    }
    if (physicalStatus === 'ocupada') {
      return { label: 'Ocupada', variant: 'amber', dot: 'bg-amber-500' };
    }

    return { label: 'Disponible', variant: 'green', dot: 'bg-emerald-500' };
  };

  const getTimeElapsed = (createdAt) => {
    if (!createdAt) return '';
    const diff = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
    return diff >= 60 ? `${Math.floor(diff / 60)}h ${diff % 60}m` : `${diff} min`;
  };

  // Conteos reales combinando estado físico + órdenes activas
  const tableCounts = useMemo(() => {
    let free = 0;
    let occupied = 0;
    let dirty = 0;
    const activeTableIds = new Set(activeOrders.filter(o => o.table_id).map(o => o.table_id));
    for (const t of tables) {
      if (t.physical_status === 'sucia') dirty += 1;
      else if (activeTableIds.has(t.id) || t.physical_status === 'ocupada' || t.physical_status === 'needs_billing') occupied += 1;
      else free += 1;
    }
    return { free, occupied, dirty };
  }, [tables, activeOrders]);

  const externalOrders = useMemo(
    () => activeOrders.filter(o => !o.table_id),
    [activeOrders]
  );
  const takeawayCount = externalOrders.filter(o => o.fulfillment_type === 'takeaway' || o.fulfillment_type === 'pickup').length;
  const deliveryCount = externalOrders.filter(o => o.fulfillment_type === 'delivery').length;
  const hasSalonTables = tables.length > 0;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-[70vh] gap-3">
        <Loader2 className="w-7 h-7 text-[#1C2B1E] animate-spin" />
        <p className="text-xs font-bold text-stone-400">Cargando toma de pedidos...</p>
      </div>
    );
  }

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 pb-24 space-y-5">
      {/* CABECERA ALUNA UNIFICADA */}
      <div className="bg-white rounded-2xl border border-stone-200/90 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
            {hasSalonTables ? 'Salón & Toma Rápida' : 'Toma Rápida POS'}
          </span>
          <h2 className="text-xl font-black text-[#1C2B1E] tracking-tight mt-1.5 leading-none">
            Toma de Pedidos
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            {hasSalonTables
              ? 'Selecciona una mesa para comandar o toma un domicilio / para llevar con CRM integrado.'
              : 'Registra pedidos de domicilio, WhatsApp o para llevar con CRM, direcciones y planes VIP integrados.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => handleOpenManualOrder('delivery')}
            className="bg-[#1C2B1E] hover:bg-[#2a3f2d] text-white px-4 py-2.5 rounded-xl font-black text-xs inline-flex items-center gap-2 shadow-xs cursor-pointer transition-colors"
          >
            <Bike size={15} />
            <span>Nuevo Domicilio</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenManualOrder('takeaway')}
            className="bg-white hover:bg-stone-50 text-[#1C2B1E] border border-stone-200 px-4 py-2.5 rounded-xl font-black text-xs inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <ShoppingBag size={15} />
            <span>Para Llevar</span>
          </button>
          <button
            type="button"
            onClick={() => handleVisualMenuOrder('delivery')}
            className="text-stone-500 hover:text-[#1C2B1E] hover:bg-stone-100 px-3 py-2.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Abrir el menú público visual en modo mesero"
          >
            <ExternalLink size={14} />
            <span className="hidden sm:inline">Menú visual</span>
          </button>
        </div>
      </div>

      {/* MODO ADAPTATIVO: CON MESAS vs DARK KITCHEN / SOLO DOMICILIO */}
      {hasSalonTables ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* IZQUIERDA (8 cols): MAPA DE MESAS */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <LayoutGrid size={16} className="text-[#1C2B1E]" />
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-700">Mapa del Salón</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {tableCounts.free} libres
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                  {tableCounts.occupied} ocupadas
                </span>
                {tableCounts.dirty > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-orange-50 text-orange-800 border border-orange-200">
                    {tableCounts.dirty} por limpiar
                  </span>
                )}
              </div>

              {areas.length > 0 && (
                <div className="flex items-center gap-1 p-1 bg-white border border-stone-200 rounded-xl overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedAreaId('all')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                      selectedAreaId === 'all' ? 'bg-[#1C2B1E] text-white' : 'text-stone-500 hover:bg-stone-100'
                    }`}
                  >
                    Todas
                  </button>
                  {areas.map(area => (
                    <button
                      type="button"
                      key={area.id}
                      onClick={() => setSelectedAreaId(area.id)}
                      className={`px-3 py-1 rounded-lg text-[11px] font-black whitespace-nowrap cursor-pointer ${
                        selectedAreaId === area.id ? 'bg-[#1C2B1E] text-white' : 'text-stone-500 hover:bg-stone-100'
                      }`}
                    >
                      {area.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {tables
                .filter(t => selectedAreaId === 'all' || t.area_id === selectedAreaId)
                .map((table) => {
                  const statusParam = getTableStatus(table.id, table.physical_status);
                  const order = activeOrders.find(o => o.table_id === table.id);

                  return (
                    <button
                      type="button"
                      key={table.id}
                      onClick={() => handleSelectTable(table)}
                      className={`group bg-white border rounded-2xl p-4 text-left transition-all hover:border-[#1C2B1E] hover:shadow-sm cursor-pointer ${
                        table.physical_status === 'sucia'
                          ? 'border-orange-200 bg-orange-50/20'
                          : (table.physical_status === 'ocupada' || table.physical_status === 'needs_billing' || order)
                            ? 'border-amber-200 bg-amber-50/15'
                            : 'border-stone-200'
                      }`}
                    >
                      <div className="flex justify-between items-start mb-2.5">
                        <Badge variant={statusParam.variant}>{statusParam.label}</Badge>
                        {order && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-stone-600 bg-stone-100 px-1.5 py-0.5 rounded-md">
                            <Timer size={11} className="text-amber-600" />
                            {getTimeElapsed(order.created_at)}
                          </span>
                        )}
                      </div>

                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">Mesa</span>
                      <div className="text-2xl font-black text-[#1C2B1E] tabular-nums leading-tight">
                        {table.table_number < 10 ? `0${table.table_number}` : table.table_number}
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2">
                        {table.physical_status === 'sucia' ? (
                          <span className="text-[11px] font-bold text-orange-700">Tocar para limpiar</span>
                        ) : order ? (
                          <span className="text-[11px] font-bold text-stone-800 truncate">
                            {order.customer_name || 'En servicio'}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-stone-400">Lista para pedir</span>
                        )}
                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          order ? 'bg-amber-100 text-amber-700' : 'bg-stone-100 text-stone-500 group-hover:bg-[#1C2B1E] group-hover:text-white'
                        }`}>
                          {order ? <Coffee size={14} /> : <Plus size={14} />}
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* DERECHA (4 cols): COLA EN VIVO DE DOMICILIOS Y PARA LLEVAR */}
          <div className="lg:col-span-4 space-y-4">
            <ExternalOrdersQueue
              orders={externalOrders}
              deliveryCount={deliveryCount}
              takeawayCount={takeawayCount}
              staffCount={activeStaff.length}
              getTimeElapsed={getTimeElapsed}
              onGoToOrders={goToOrdersBoard}
            />
          </div>
        </div>
      ) : (
        /* MODO SIN MESAS (DARK KITCHEN / SOLO DOMICILIO Y RECOGER) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* IZQUIERDA (5 cols): ACCESOS DIRECTOS DE TOMA RÁPIDA */}
          <div className="lg:col-span-5 space-y-3.5">
            <button
              type="button"
              onClick={() => handleOpenManualOrder('delivery')}
              className="w-full bg-[#1C2B1E] hover:bg-[#2a3f2d] text-white rounded-2xl p-5 flex items-center gap-4 text-left shadow-sm cursor-pointer transition-colors group"
            >
              <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Bike size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-black leading-tight">Tomar Pedido a Domicilio</h3>
                <p className="text-xs text-white/70 mt-0.5">
                  Busca el cliente en CRM, elige su dirección guardada, aplica plan VIP o tarifa y envía a cocina.
                </p>
              </div>
              <ArrowRight size={18} className="text-white/50 group-hover:text-white shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => handleOpenManualOrder('takeaway')}
              className="w-full bg-white hover:bg-stone-50 text-[#1C2B1E] border border-stone-200 rounded-2xl p-5 flex items-center gap-4 text-left shadow-2xs cursor-pointer transition-colors group"
            >
              <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                <ShoppingBag size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-black leading-tight">Pedido Para Llevar / Recoger</h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Sin costo de domicilio, listo para entrega en mostrador o puerta.
                </p>
              </div>
              <ArrowRight size={18} className="text-stone-400 group-hover:text-[#1C2B1E] shrink-0" />
            </button>

            <div className="bg-stone-100/80 border border-stone-200/80 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-stone-600">
                <Users size={15} className="text-stone-400 shrink-0" />
                <span>Equipo activo en turno: <strong className="text-stone-900">{activeStaff.length}</strong></span>
              </div>
              <button
                type="button"
                onClick={goToOrdersBoard}
                className="text-xs font-black text-[#1C2B1E] hover:underline cursor-pointer shrink-0"
              >
                Ir a Pedidos →
              </button>
            </div>
          </div>

          {/* DERECHA (7 cols): COLA EN VIVO DE PEDIDOS EN CURSO */}
          <div className="lg:col-span-7">
            <ExternalOrdersQueue
              orders={externalOrders}
              deliveryCount={deliveryCount}
              takeawayCount={takeawayCount}
              staffCount={activeStaff.length}
              getTimeElapsed={getTimeElapsed}
              onGoToOrders={goToOrdersBoard}
              hideStaffRow
            />
          </div>
        </div>
      )}

      {/* MODAL POS COMPLETO INTEGRADO */}
      <ManualOrderModal
        isOpen={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        onOrderCreated={() => {
          fetchActiveOrders();
        }}
        brandId={brandId}
        locationId={!isAllLocations ? activeLocationId : undefined}
        initialFulfillmentType={manualFulfillmentType}
      />

      {/* MODAL: MESA OCUPA / AGREGAR ADICIÓN */}
      <AnimatePresence>
        {tableToConfirm && (
          <Modal onClose={() => setTableToConfirm(null)}>
            <ModalHeader
              title="Cuenta en Curso"
              subtitle={`Mesa ${tableToConfirm.table_number} activa`}
              onClose={() => setTableToConfirm(null)}
            />
            <div className="p-5 space-y-5">
              <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200 flex items-start gap-3">
                <Coffee size={20} className="text-amber-700 shrink-0 mt-0.5" />
                <p className="text-sm text-amber-950 font-medium leading-relaxed">
                  Esta mesa ya tiene productos en curso. ¿Deseas abrirla para <strong>agregar una adición</strong>?
                </p>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setTableToConfirm(null)}
                  className="flex-1 py-2.5 bg-stone-100 text-stone-700 rounded-xl text-xs font-black hover:bg-stone-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const t = tableToConfirm;
                    setTableToConfirm(null);
                    proceedWithTable(t);
                  }}
                  className="flex-1 py-2.5 bg-[#1C2B1E] text-white rounded-xl text-xs font-black hover:bg-[#2a3f2d] cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <span>Abrir mesa</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </Modal>
        )}
      </AnimatePresence>

      {/* MODAL: MESA SUCIA -> MARCAR LIMPIA EN 1 CLIC */}
      <AnimatePresence>
        {dirtyTableToClean && (
          <Modal onClose={() => setDirtyTableToClean(null)}>
            <ModalHeader
              title={`Mesa ${dirtyTableToClean.table_number} por limpiar`}
              subtitle="Estado físico actual: Sucia"
              onClose={() => setDirtyTableToClean(null)}
            />
            <div className="p-5 space-y-5">
              <div className="bg-orange-50 rounded-2xl p-4 border border-orange-200 flex items-start gap-3">
                <Sparkles size={20} className="text-orange-700 shrink-0 mt-0.5" />
                <p className="text-sm text-orange-950 font-medium leading-relaxed">
                  ¿Ya se limpió la mesa? Márcala como <strong>Disponible</strong> aquí mismo para tomar un nuevo pedido.
                </p>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setDirtyTableToClean(null)}
                  className="flex-1 py-2.5 bg-stone-100 text-stone-700 rounded-xl text-xs font-black hover:bg-stone-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={cleaningTable}
                  onClick={handleMarkTableClean}
                  className="flex-1 py-2.5 bg-emerald-700 text-white rounded-xl text-xs font-black hover:bg-emerald-800 cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 size={15} />
                  <span>{cleaningTable ? 'Actualizando...' : 'Marcar como Limpia'}</span>
                </button>
              </div>
            </div>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}

function ExternalOrdersQueue({
  orders,
  deliveryCount,
  takeawayCount,
  staffCount,
  getTimeElapsed,
  onGoToOrders,
  hideStaffRow = false,
}) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-2xs">
      <div className="px-4 py-3 bg-stone-50 border-b border-stone-200/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock size={15} className="text-[#1C2B1E]" />
          <h3 className="text-xs font-black uppercase tracking-wider text-stone-700">
            Pedidos en Curso ({orders.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={onGoToOrders}
          className="text-[11px] font-black text-emerald-800 hover:underline cursor-pointer"
        >
          Ver tablero →
        </button>
      </div>

      {/* Resumen numérico rápido */}
      <div className="grid grid-cols-2 gap-2.5 p-3.5 border-b border-stone-100">
        <div className="px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200/70 flex items-center justify-between">
          <span className="text-[11px] font-bold text-stone-500">Domicilios</span>
          <span className="text-base font-black text-[#1C2B1E] tabular-nums">{deliveryCount}</span>
        </div>
        <div className="px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200/70 flex items-center justify-between">
          <span className="text-[11px] font-bold text-stone-500">Para Llevar</span>
          <span className="text-base font-black text-[#1C2B1E] tabular-nums">{takeawayCount}</span>
        </div>
      </div>

      {/* Lista viva clicable */}
      {orders.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <UtensilsCrossed size={24} className="mx-auto text-stone-300 mb-2" />
          <p className="text-xs font-bold text-stone-500">No hay domicilios ni para llevar activos</p>
          <p className="text-[11px] text-stone-400 mt-0.5">Los pedidos que tomes aparecerán aquí en vivo.</p>
        </div>
      ) : (
        <div className="divide-y divide-stone-100 max-h-[420px] overflow-y-auto custom-scrollbar">
          {orders.map(order => {
            const st = ORDER_STATUS_META[order.status] || { label: order.status, cls: 'bg-stone-100 text-stone-700 border-stone-200' };
            const shortId = String(order.id || '').slice(-4).toUpperCase();
            const isDelivery = order.fulfillment_type === 'delivery';
            return (
              <button
                key={order.id}
                type="button"
                onClick={onGoToOrders}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-stone-50 transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-mono font-black text-stone-400">#{shortId}</span>
                    <span className="text-xs font-black text-stone-900 truncate">
                      {order.customer_name || 'Cliente'}
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-stone-500">
                    <span>{isDelivery ? 'Domicilio' : 'Para Llevar'}</span>
                    <span>·</span>
                    <span className="font-mono">{getTimeElapsed(order.created_at)}</span>
                    {!order.is_paid && (
                      <>
                        <span>·</span>
                        <span className="text-rose-600 font-bold">Por cobrar</span>
                      </>
                    )}
                  </div>
                </div>
                <span className="font-mono text-xs font-black text-[#1C2B1E] tabular-nums shrink-0">
                  {formatCOP(order.total_amount || 0)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!hideStaffRow && (
        <div className="px-4 py-2.5 bg-stone-50 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
          <span className="inline-flex items-center gap-1.5">
            <Users size={13} className="text-stone-400" />
            Equipo activo
          </span>
          <span className="font-black text-stone-800">{staffCount}</span>
        </div>
      )}
    </div>
  );
}
