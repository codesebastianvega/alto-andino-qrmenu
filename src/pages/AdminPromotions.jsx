import React from 'react';
import { useAdminPromotionsData, toLocalDateTimeInput } from '../hooks/promotions/useAdminPromotionsData';
import PromotionsHeader from '../components/admin/promotions/PromotionsHeader';
import PromotionsTemplatesBar from '../components/admin/promotions/PromotionsTemplatesBar';
import PromotionsList from '../components/admin/promotions/PromotionsList';
import PromotionFormModal from '../components/admin/promotions/PromotionFormModal';

export default function AdminPromotions() {
  const p = useAdminPromotionsData();
  const defaultBrandCode = `${String(p.activeBrand?.name || 'BIENVENIDO')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 8)
    .toUpperCase() || 'BIENVENIDO'}10`;

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 pb-24 space-y-5 animate-in fade-in duration-300">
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
            target_ids: [],
            value: 10,
            code: defaultBrandCode,
            min_order_amount: 20000,
            start_date: toLocalDateTimeInput(new Date()),
            end_date: toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
            show_banner: false
          });
          p.setIsModalOpen(true);
        }}
        onOpenNewPromoModal={() => {
          p.setEditingPromo(null);
          p.setFormData({
            ...p.initialFormState,
            start_date: toLocalDateTimeInput(new Date()),
            end_date: toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
          });
          p.setIsModalOpen(true);
        }}
      />

      {/* Acceso compacto a Planes VIP & Fiados */}
      <div className="rounded-xl bg-stone-100/90 border border-stone-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-stone-600 font-medium">
          ¿Buscas tiqueteras, recargas o clientes con fiado VIP? Gestiona eso aparte para no mezclarlo con campañas temporales.
        </span>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('aluna:navigate', { detail: { page: 'vip_plans' } }))}
          className="font-black text-[#1C2B1E] hover:underline cursor-pointer shrink-0"
        >
          Ir a Planes VIP & Fiados →
        </button>
      </div>

      {/* 1-Click Launch Templates */}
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
        allCategories={p.allCategories}
        allProducts={p.allProducts}
      />
    </div>
  );
}
