import React from 'react';
import { Icon } from '@iconify-icon/react';
import { Link as LinkIcon, Search, X } from 'lucide-react';
import { PrimaryButton } from '../ui';

export default function ModifierGroupsHeader({
  isAllLocations,
  hasMultipleLocations = false,
  activeTab,
  setActiveTab,
  mainCount = 0,
  subCount = 0,
  searchTerm = '',
  setSearchTerm,
  onOpenLinkModal,
  onOpenCreateGroup,
}) {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200/90 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 bg-emerald-50 border border-emerald-200/70 rounded-xl flex items-center justify-center text-[#1C2B1E] shrink-0">
            <Icon icon="heroicons:sparkles" className="text-xl" />
          </div>
          <div>
            <h2 className="text-xl font-black text-[#1C2B1E] tracking-tight leading-none">Extras y Opciones</h2>
            <p className="text-xs text-stone-500 mt-1">
              Configura bases, proteínas, toppings y sub-opciones que complementan tus platos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasMultipleLocations && !isAllLocations && (
            <button
              type="button"
              onClick={onOpenLinkModal}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-stone-100 text-stone-700 hover:bg-stone-200 rounded-xl text-xs font-bold transition-colors border border-stone-200 cursor-pointer"
            >
              <LinkIcon size={15} />
              Vincular del Catálogo
            </button>
          )}
          <PrimaryButton onClick={onOpenCreateGroup} className="py-2.5 px-4 text-xs cursor-pointer">
            <Icon icon="heroicons:plus-circle" className="text-base" />
            Crear Grupo
          </PrimaryButton>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-row overflow-x-auto no-scrollbar bg-stone-100 p-1 rounded-2xl w-full sm:w-fit border border-stone-200/70">
          <button
            type="button"
            onClick={() => setActiveTab('main')}
            className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'main'
                ? 'bg-white text-[#1C2B1E] shadow-2xs'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Icon icon="heroicons:list-bullet" className="text-sm" />
            <span>Modificadores Principales ({mainCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sub')}
            className={`whitespace-nowrap shrink-0 px-4 sm:px-5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'sub'
                ? 'bg-white text-[#1C2B1E] shadow-2xs'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Icon icon="heroicons:tag" className="text-sm" />
            <span>Sub-Modificadores ({subCount})</span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm && setSearchTerm(e.target.value)}
            placeholder="Buscar grupo u opción (ej: Arroz, Panko)..."
            className="w-full pl-9 pr-8 py-2 text-xs font-semibold rounded-xl border border-stone-200 bg-white focus:outline-none focus:border-[#1C2B1E]"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm && setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
