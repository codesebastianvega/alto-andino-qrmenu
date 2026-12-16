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
  const [isDark, setIsDark] = useState(() => {
    try { return localStorage.getItem('aluna_kds_dark') === 'true'; } catch { return false; }
  });

  useEffect(() => {
    if (initialTab === 'bar' || initialTab === 'kitchen') {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    const onThemeChange = (e) => {
      if (typeof e.detail?.isDark === 'boolean') setIsDark(e.detail.isDark);
    };
    window.addEventListener('aluna:kds-theme', onThemeChange);
    return () => window.removeEventListener('aluna:kds-theme', onThemeChange);
  }, []);

  return (
    <div className="w-full min-h-full">
      <div className={`sticky top-0 z-20 backdrop-blur-md border-b px-4 sm:px-6 py-2 flex items-center justify-between gap-3 transition-colors ${
        isDark
          ? 'bg-[#0d1320]/95 border-gray-800 text-gray-100'
          : 'bg-white/95 border-stone-200/80 text-stone-900'
      }`}>
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-black uppercase tracking-wider hidden sm:inline ${isDark ? 'text-gray-500' : 'text-stone-400'}`}>
            Producción en Vivo
          </span>
          <div className={`inline-flex p-0.5 rounded-xl border ${
            isDark ? 'bg-gray-900 border-gray-800' : 'bg-stone-100 border-stone-200/80'
          }`}>
            <button
              type="button"
              onClick={() => setActiveTab('kitchen')}
              className={`px-3 py-1 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'kitchen'
                  ? 'bg-orange-600 text-white shadow-xs'
                  : isDark ? 'text-gray-400 hover:text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              Cocina (KDS)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bar')}
              className={`px-3 py-1 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'bar'
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : isDark ? 'text-gray-400 hover:text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Wine className="w-3.5 h-3.5" />
              Barra (BDS)
            </button>
          </div>
        </div>
      </div>

      <Suspense fallback={<SubLoader />}>
        {activeTab === 'kitchen' ? <AdminKitchen /> : <AdminBar />}
      </Suspense>
    </div>
  );
}
