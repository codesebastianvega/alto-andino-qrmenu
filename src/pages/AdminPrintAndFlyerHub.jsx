import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Sparkles, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBrand } from '../context/BrandContext';

const AdminBokuFlyer = lazy(() => import('./AdminBokuFlyer'));
const AdminMenuPrint = lazy(() => import('./AdminMenuPrint'));

function SubLoader() {
  return (
    <div className="flex items-center justify-center min-h-[45vh] w-full">
      <div className="w-7 h-7 rounded-full border-2 border-emerald-500/20 border-t-emerald-600 animate-spin" />
    </div>
  );
}

export default function AdminPrintAndFlyerHub({ initialTab = 'boku_flyer' }) {
  const { activeBrand } = useAuth();
  const { brand: brandFromContext } = useBrand();
  const brandSlug = activeBrand?.slug || brandFromContext?.slug || '';
  const hasFlyer = brandSlug === 'boku-bento' || !brandSlug;

  const resolveInitial = (tab) => {
    if (!hasFlyer) return 'menu_print';
    return tab === 'menu_print' ? 'menu_print' : 'boku_flyer';
  };

  const [activeTab, setActiveTab] = useState(() => resolveInitial(initialTab));

  useEffect(() => {
    setActiveTab(resolveInitial(initialTab));
  }, [initialTab, hasFlyer]);

  return (
    <div className="w-full min-h-full">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-stone-200/80 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-stone-400 hidden sm:inline">
            Diseño & Difusión
          </span>
          <div className="inline-flex p-1 rounded-xl bg-stone-100 border border-stone-200/80">
            {hasFlyer && (
              <button
                type="button"
                onClick={() => setActiveTab('boku_flyer')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'boku_flyer'
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Flyer Diario
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('menu_print')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'menu_print'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir Carta
            </button>
          </div>
        </div>
        <span className="text-[11px] font-semibold text-stone-400 hidden md:inline">
          Material gráfico diario y carta física imprimible en un solo lugar
        </span>
      </div>

      <Suspense fallback={<SubLoader />}>
        {activeTab === 'boku_flyer' && hasFlyer ? <AdminBokuFlyer /> : <AdminMenuPrint />}
      </Suspense>
    </div>
  );
}
