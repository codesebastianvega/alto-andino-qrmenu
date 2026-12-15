import React from 'react';
import { useAdminPromotionsData } from '../hooks/promotions/useAdminPromotionsData';
import PromotionsHeader from '../components/admin/promotions/PromotionsHeader';
import PromotionsTemplatesBar from '../components/admin/promotions/PromotionsTemplatesBar';
import PromotionsList from '../components/admin/promotions/PromotionsList';
import PromotionFormModal from '../components/admin/promotions/PromotionFormModal';

export default function AdminPromotions() {
  const p = useAdminPromotionsData();

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-300">
      <PromotionsHeader
        activeCount={p.activeCount}
        promotions={p.promotions}
        onOpenCouponModal={() => {
          p.setEditingPromo(null);
          p.setFormData({
            ...p.initialFormState,
            name: 'Cupón Personalizado',
            type: 'percentage_discount',
            target: 'all',
            value: 10,
            code: 'BOKU10',
            min_order_amount: 20000,
            show_banner: false
          });
          p.setIsModalOpen(true);
        }}
        onOpenNewPromoModal={() => {
          p.setEditingPromo(null);
          p.setFormData(p.initialFormState);
          p.setIsModalOpen(true);
        }}
      />

      {/* Acceso directo al nuevo módulo dedicado de Planes VIP & Fiados */}
      <div className="rounded-2xl bg-gradient-to-r from-[#11241C] to-stone-900 p-4 sm:p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-emerald-500/20 shadow-xs">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
            🎟️ Espacio Dedicado
          </span>
          <h3 className="text-base font-black mt-0.5">Planes VIP, Tiqueteras & Fiados con CRM</h3>
          <p className="text-xs text-white/70 mt-0.5">
            Ahora tiene su propia sección en el menú lateral para gestionar créditos, cuentas fiadas y clientes frecuentes sin mezclar con campañas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { target: 'vip_plans' } }))}
          className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-black text-xs shrink-0 transition-all cursor-pointer"
        >
          Abrir Planes VIP & Fiados →
        </button>
      </div>

      {/* 1-Click Launch Templates (Rappi Ads Style) */}
      <PromotionsTemplatesBar onApplyTemplate={p.applyTemplate} />

      {/* Campaigns List */}
      <PromotionsList
        promotions={p.promotions}
        loading={p.loading}
        onRefresh={p.fetchPromotions}
        onToggleActive={p.handleToggleActive}
        onEditPromo={p.handleEditPromo}
        onDeletePromo={p.handleDeletePromo}
        getPromoStatus={p.getPromoStatus}
      />

      {/* Modal Creación / Edición */}
      <PromotionFormModal
        isOpen={p.isModalOpen}
        onClose={() => p.setIsModalOpen(false)}
        editingPromo={p.editingPromo}
        formData={p.formData}
        setFormData={p.setFormData}
        onSubmit={p.handleSavePromo}
        isSaving={p.isSaving}
      />
    </div>
  );
}
