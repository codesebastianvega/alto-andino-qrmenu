import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Flame, Wine } from 'lucide-react';

const AdminKitchen = lazy(() => import('./AdminKitchen'));
const AdminBar = lazy(() => import('./AdminBar'));

function SubLoader() {
  return (
    <div className="flex items-center justify-center min-h-[45vh] w-full">
      <div className="w-7 h-7 rounded-full border-2 border-emerald-500/20 border-t-emerald-600 animate-spin" />
    </div>
  );
}

export default function AdminKitchenBarHub({ initialTab = 'kitchen' }) {
  const [activeTab, setActiveTab] = useState(initialTab === 'bar' ? 'bar' : 'kitchen');

  useEffect(() => {
    if (initialTab === 'bar' || initialTab === 'kitchen') {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  return (
    <div className="w-full min-h-full">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-stone-200/80 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-stone-400 hidden sm:inline">
            Producción en Vivo
          </span>
          <div className="inline-flex p-1 rounded-xl bg-stone-100 border border-stone-200/80">
            <button
              type="button"
              onClick={() => setActiveTab('kitchen')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'kitchen'
                  ? 'bg-orange-600 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              Cocina (KDS)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bar')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'bar'
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Wine className="w-3.5 h-3.5" />
              Barra (BDS)
            </button>
          </div>
        </div>
        <span className="text-[11px] font-semibold text-stone-400 hidden md:inline">
          Cambia entre pantallas de Cocina y Barra sin salir de Operación
        </span>
      </div>

      <Suspense fallback={<SubLoader />}>
        {activeTab === 'kitchen' ? <AdminKitchen /> : <AdminBar />}
      </Suspense>
    </div>
  );
}
