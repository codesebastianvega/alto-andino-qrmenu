import { useAdminProductsPageData } from '../hooks/products/useAdminProductsPageData';
import ProductsHeader from '../components/admin/products/ProductsHeader';
import ProductsFilterToolbar from '../components/admin/products/ProductsFilterToolbar';
import ProductsTable from '../components/admin/products/ProductsTable';
import ProductsMobileCards from '../components/admin/products/ProductsMobileCards';
import ProductsReorderView from '../components/admin/products/ProductsReorderView';
import ProductForm from '../components/admin/ProductForm';
import BulkCostEditor from '../components/admin/BulkCostEditor';
import { LinkCatalogModal } from '../components/admin/LinkCatalogModal';
import DailySpecialModal from '../components/admin/DailySpecialModal';
import { KitchenRecipeViewerModal } from '../components/admin/KitchenRecipeViewerModal';

export default function AdminProducts() {
  const p = useAdminProductsPageData();

  if (p.isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-stone-400 text-xs font-bold">
        Cargando carta principal...
      </div>
    );
  }

  /* ─── Reorder mode UI ─── */
  if (p.reorderMode) {
    return (
      <ProductsReorderView
        categories={p.categories}
        catFilter={p.catFilter}
        orderedList={p.orderedList}
        dragIdx={p.dragIdx}
        overIdx={p.overIdx}
        handleDragStart={p.handleDragStart}
        handleDragEnter={p.handleDragEnter}
        handleDragEnd={p.handleDragEnd}
        exitReorderMode={p.exitReorderMode}
        saveOrder={p.saveOrder}
      />
    );
  }

  /* ─── Normal mode UI ─── */
  return (
    <div className="w-full min-w-0 max-w-full overflow-x-hidden px-4 sm:px-6 lg:px-8 py-5 pb-24 space-y-4">
      <ProductsHeader
        productsCount={p.baseCatalog.length}
        maxProducts={p.maxProducts}
        isAtLimit={p.isAtLimit}
        isTrialActive={p.isTrialActive}
        isWithinProductLimit={!p.isAtLimit}
        planName={p.planName}
        catalogKpis={p.catalogKpis}
        kpiFilter={p.kpiFilter}
        setKpiFilter={p.setKpiFilter}
        onOpenDailySpecial={() => p.setIsDailySpecialOpen(true)}
        onCreateProduct={p.handleCreate}
      />

      <ProductsFilterToolbar
        search={p.search}
        setSearch={p.setSearch}
        catFilter={p.catFilter}
        setCatFilter={p.setCatFilter}
        kpiFilter={p.kpiFilter}
        setKpiFilter={p.setKpiFilter}
        categories={p.categories}
        baseCatalog={p.baseCatalog}
        brandConceptOptions={p.brandConceptOptions}
        brandFilter={p.brandFilter}
        setBrandFilter={p.setBrandFilter}
        locationFilter={p.locationFilter}
        setLocationFilter={p.setLocationFilter}
        locations={p.locations}
        setShowUnassigned={p.setShowUnassigned}
        attrFilter={p.attrFilter}
        setAttrFilter={p.setAttrFilter}
        marginFilter={p.marginFilter}
        setMarginFilter={p.setMarginFilter}
        onOpenBulkEditor={() => p.setIsBulkEditorOpen(true)}
        onOpenLinkModal={() => p.setIsLinkModalOpen(true)}
      />

      <ProductsTable
        filtered={p.filtered}
        categories={p.categories}
        recipes={p.recipes}
        activePlatforms={p.activePlatforms}
        onUpdatePlatformPrice={p.updateProductPlatformPrice}
        onUpdateDirectPrice={p.updateProductDirectPrice}
        onSetUnifiedState={p.setProductUnifiedState}
        onLinkCategoryToLocation={p.linkCategoryToLocation}
        onEnterReorderMode={p.enterReorderMode}
        onViewRecipe={(rec) => p.setViewingRecipe(rec)}
        onDuplicate={p.handleDuplicate}
        locationFilter={p.locationFilter}
        confirmDelete={p.confirmDelete}
        setConfirmDelete={p.setConfirmDelete}
        handleDelete={p.handleDelete}
        handleEdit={p.handleEdit}
        getVisibilityStatus={p.getVisibilityStatus}
      />

      <ProductsMobileCards
        filtered={p.filtered}
        confirmDelete={p.confirmDelete}
        setConfirmDelete={p.setConfirmDelete}
        handleDelete={p.handleDelete}
        handleEdit={p.handleEdit}
        toggleStock={p.toggleStock}
        toggleActive={p.toggleActive}
      />

      {p.isFormOpen && (
        <ProductForm
          product={p.editingProduct}
          categories={p.categories}
          recipes={p.recipes}
          ingredients={p.ingredients}
          modifierGroups={p.modifierGroups}
          allergens={p.allergens}
          onSave={p.handleSave}
          onCancel={() => { p.setIsFormOpen(false); p.setEditingProduct(null); }}
        />
      )}

      {p.isBulkEditorOpen && (
        <BulkCostEditor
          products={p.baseCatalog}
          onSave={async (updates) => {
            const ok = await p.bulkUpdateCosts(updates);
            if (ok) p.setIsBulkEditorOpen(false);
          }}
          onCancel={() => p.setIsBulkEditorOpen(false)}
        />
      )}

      <LinkCatalogModal
        isOpen={p.isLinkModalOpen}
        onClose={() => {
          p.setIsLinkModalOpen(false);
          p.fetchProducts(p.activeLocationId);
          if (p.refetchMenuData) p.refetchMenuData();
        }}
        type="product"
        locationId={p.activeLocationId}
        locationName={p.activeLocation?.name || 'Sede'}
      />

      <DailySpecialModal
        isOpen={p.isDailySpecialOpen}
        onClose={() => p.setIsDailySpecialOpen(false)}
        onSaved={p.refetchMenuData}
      />

      <KitchenRecipeViewerModal
        recipe={p.viewingRecipe}
        allRecipes={p.recipes}
        isOpen={Boolean(p.viewingRecipe)}
        onClose={() => p.setViewingRecipe(null)}
        showEconomics={true}
        showModifiersTab={true}
      />
    </div>
  );
}
