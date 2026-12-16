import React from 'react';
import { Icon } from '@iconify-icon/react';
import soundService from '../../../utils/soundService';
import { toast } from '../../Toast';

export const OrdersSearchBar = ({
  searchQuery,
  setSearchQuery,
  channelFilter = 'all',
  setChannelFilter,
  filteredOrdersCount,
  isSoundLoopActive,
  setIsSoundLoopActive,
  incomingOrdersQueue,
  isAlertModalOpen,
  setIsAlertModalOpen,
  dateRange,
  setDateRange,
  setIsManualOrderModalOpen,
  onOpenManualOrder,
  fetchOrders,
  loading
}) => {
  return (
    <div className="space-y-2.5 mb-3.5">
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2.5">
      {/* Quick Order Search Input */}
      <div className="relative flex-1 max-w-md">
        <Icon 
          icon="solar:magnifer-linear" 
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-base" 
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar por #ID (ej: c955), mesa, cliente o teléfono..."
          className="w-full pl-10 pr-9 py-2.5 text-xs font-semibold rounded-2xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#2f4131]/20 focus:border-[#2f4131] shadow-sm transition-all"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-sm"
          >
            <Icon icon="heroicons:x-mark" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2.5 justify-end shrink-0 flex-wrap">
        {/* Botón Silenciar Alarma Continua si está sonando */}
        {isSoundLoopActive ? (
          <button
            type="button"
            onClick={() => {
              soundService.stopNewOrderLoop();
              setIsSoundLoopActive(false);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-yellow-400 hover:bg-yellow-500 text-slate-900 rounded-2xl text-xs font-black shadow-md animate-pulse border border-yellow-500 transition-all shrink-0 cursor-pointer"
            title="Silenciar sonido de la alarma continua"
          >
            <Icon icon="heroicons:speaker-wave" className="text-base animate-bounce" />
            <span className="hidden sm:inline">Silenciar Alarma</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              soundService.setSoundEnabled(true);
              soundService.unlockAudio();
              soundService.playNewOrder();
              if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
                Notification.requestPermission().catch(() => {});
              }
              toast('🔊 Alarma de pedidos activa y probada', { icon: '🔔' });
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 rounded-2xl text-xs font-bold border border-gray-200 hover:border-emerald-300 shadow-2xs transition-all shrink-0 cursor-pointer"
            title="Probar y desbloquear el sonido de alarma de nuevos pedidos en este navegador"
          >
            <Icon icon="heroicons:speaker-wave" className="text-base text-emerald-600" />
            <span className="hidden sm:inline">Probar Alarma</span>
          </button>
        )}

        {/* Botón Acceso Rápido a Pedidos Nuevos Pendientes */}
        {incomingOrdersQueue.length > 0 && !isAlertModalOpen && (
          <button
            type="button"
            onClick={() => setIsAlertModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-xs font-black shadow-md animate-bounce border border-red-700 transition-all shrink-0 cursor-pointer"
            title="Abrir ventana para revisar y aceptar pedidos entrantes"
          >
            <Icon icon="heroicons:bell-alert" className="text-base" />
            <span>{incomingOrdersQueue.length} Nuevo{incomingOrdersQueue.length > 1 ? 's' : ''} por atender</span>
          </button>
        )}

        {(searchQuery || channelFilter !== 'all') && (
          <span className="text-[11px] font-bold text-gray-500 bg-gray-100 px-3 py-1.5 rounded-xl border border-gray-200">
            {filteredOrdersCount} resultado{filteredOrdersCount !== 1 ? 's' : ''}
          </span>
        )}

        {/* Time Range Selector */}
        <div className="flex bg-white border border-gray-100 p-1 rounded-2xl shadow-sm overflow-hidden">
          {[
            { id: 'today', label: 'Hoy' },
            { id: '7d', label: '7 Días' },
            { id: '30d', label: '30 Días' },
            { id: 'all', label: 'Total' }
          ].map((range) => (
            <button
              key={range.id}
              onClick={() => setDateRange(range.id)}
              className={`px-3 md:px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                dateRange === range.id 
                  ? 'bg-[#2f4131] text-white shadow-md shadow-[#2f4131]/20' 
                  : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'
              }`}
            >
              {range.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => (onOpenManualOrder ? onOpenManualOrder('delivery') : setIsManualOrderModalOpen(true))}
          className="flex items-center gap-1.5 px-3.5 py-2.5 bg-[#1C2B1E] hover:bg-[#2a3f2d] text-white rounded-xl text-xs font-black shadow-xs transition-colors shrink-0 cursor-pointer"
          title="Tomar un pedido manual a domicilio (WhatsApp / Teléfono)"
        >
          <Icon icon="solar:bicycling-bold" className="text-base text-emerald-300" />
          <span>Nuevo Domicilio</span>
        </button>

        <button
          type="button"
          onClick={() => (onOpenManualOrder ? onOpenManualOrder('takeaway') : setIsManualOrderModalOpen(true))}
          className="flex items-center gap-1.5 px-3.5 py-2.5 bg-white hover:bg-stone-50 text-[#1C2B1E] border border-stone-200 rounded-xl text-xs font-black transition-colors shrink-0 cursor-pointer"
          title="Tomar un pedido rápido para recoger / llevar"
        >
          <Icon icon="solar:bag-4-bold" className="text-base text-stone-500" />
          <span>Para Llevar</span>
        </button>

        <button 
          onClick={fetchOrders} 
          className="p-2.5 md:p-3 bg-white border border-gray-200 rounded-2xl hover:bg-gray-50 text-gray-600 transition-colors shadow-sm flex items-center gap-2 font-bold text-xs md:text-sm"
        >
          <Icon icon="heroicons:arrow-path" className={`text-lg md:text-xl ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Actualizar</span>
        </button>
      </div>
      </div>

      {/* Filtro rápido por canal */}
      {setChannelFilter && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'web', label: '📱 App Web' },
            { id: 'whatsapp', label: '💬 WhatsApp / POS' },
            { id: 'platform', label: '🛵 Plataformas' },
            { id: 'fiado', label: '🤝 Por Cobrar' },
          ].map(ch => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannelFilter(ch.id)}
              className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition-all whitespace-nowrap cursor-pointer ${
                channelFilter === ch.id
                  ? 'bg-[#1C2B1E] text-white border-[#1C2B1E]'
                  : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default OrdersSearchBar;
