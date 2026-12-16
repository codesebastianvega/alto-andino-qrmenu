import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Beaker, Shield, Star, Globe } from 'lucide-react';
import {
  Icons,
  ADMIN_ROLES,
  VENTAS_VIP_ITEMS,
  MENU_PRODUCCION_ITEMS,
  MARCA_LOCAL_ITEMS,
  CollapsibleNavGroup
} from './AdminNavConfig';

export default function AdminSidebar({
  isCollapsed,
  setIsCollapsed,
  logoUrl,
  user,
  currentPage,
  handleSelectPage,
  planLoading,
  can,
  newOrdersCount,
  preparingOrdersCount,
  missingAlerts,
  activeBrand,
  isTrialActive,
  activePlan,
  trialAlreadyUsed,
  startTrial,
  setShowPlanSelector
}) {
  const [openGroups, setOpenGroups] = useState(() => {
    try {
      const saved = window.localStorage.getItem('aa_sidebar_groups_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return { ventas_vip: true, menu_prod: false, marca_local: false };
  });

  const [moduleOverrides, setModuleOverrides] = useState(null);

  useEffect(() => {
    const handler = (e) => {
      if (e?.detail) setModuleOverrides(e.detail);
    };
    window.addEventListener('aluna:modules-updated', handler);
    return () => window.removeEventListener('aluna:modules-updated', handler);
  }, []);

  const brandModules = moduleOverrides || activeBrand?.config?.modules || {};
  const showSalonTables = brandModules.enable_salon_tables !== undefined
    ? Boolean(brandModules.enable_salon_tables)
    : activeBrand?.business_type !== 'dark_kitchen';
  const showCashShifts = brandModules.enable_cash_shifts !== undefined
    ? Boolean(brandModules.enable_cash_shifts)
    : true;

  const visibleMarcaLocalItems = useMemo(
    () => showSalonTables ? MARCA_LOCAL_ITEMS : MARCA_LOCAL_ITEMS.filter(item => item.id !== 'tables'),
    [showSalonTables]
  );

  const toggleGroup = (key) => {
    setOpenGroups(prev => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem('aa_sidebar_groups_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  return (
    <aside
      className={`hidden lg:flex fixed left-0 top-0 bottom-0 bg-[#0F170F] border-r border-white/5 flex-col z-50 transition-all duration-300 ${
        isCollapsed ? 'w-20' : 'w-[264px]'
      }`}
    >
      <div className="flex flex-col h-full">
        {isCollapsed && (
          <div className="flex items-center h-20 justify-center shrink-0">
            <div className="w-10 h-10 flex items-center justify-center shrink-0 drop-shadow-md">
              <img src={logoUrl} alt="Logo" className="w-full h-full object-contain filter brightness-0 invert" />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto custom-scrollbar pt-4 px-3.5 space-y-5">
          {ADMIN_ROLES.includes(user.role) && (
            <div className="space-y-2">
              {!isCollapsed && (
                <div className="flex items-center justify-between px-1 pb-0.5">
                  <span className="text-[10px] font-bold text-white/30 uppercase tracking-[0.2em]">Principal</span>
                  <div className="h-px flex-1 bg-white/[0.07] ml-3" />
                </div>
              )}

              {/* 1. Inteligencia (Misma geometría simétrica) */}
              <button
                type="button"
                onClick={() => handleSelectPage('analytics', 'Centro de Inteligencia', 'advanced_analytics')}
                title={isCollapsed ? 'Inteligencia' : undefined}
                className={`w-full group relative overflow-hidden transition-all duration-200 ${isCollapsed ? 'h-11' : 'h-[52px]'} rounded-xl border flex items-center cursor-pointer ${
                  currentPage === 'analytics'
                    ? 'bg-emerald-500/15 border-emerald-400/35 ring-1 ring-emerald-400/20 shadow-md shadow-emerald-950/30'
                    : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15'
                } ${!planLoading && !can('advanced_analytics') && !isCollapsed ? 'opacity-70 grayscale-[0.4]' : ''}`}
              >
                <div className={`flex items-center w-full ${isCollapsed ? 'justify-center' : 'px-3 gap-3'}`}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 relative ${
                    currentPage === 'analytics' ? 'bg-emerald-400/25 text-emerald-300' : 'bg-emerald-500/10 text-emerald-400/80 group-hover:text-emerald-300'
                  }`}>
                    <Icons.Strategy />
                    <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 border border-[#0F170F]"></span>
                    </span>
                  </div>
                  {!isCollapsed && (
                    <div className="text-left flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className={`text-[13px] font-bold leading-none truncate ${currentPage === 'analytics' ? 'text-white' : 'text-white/80 group-hover:text-white'}`}>
                          Inteligencia
                        </p>
                        {!planLoading && !can('advanced_analytics') && (
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="text-amber-500/70 shrink-0">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                          </svg>
                        )}
                      </div>
                      <p className="text-[10px] text-white/40 font-medium mt-1 truncate">Análisis & Métricas</p>
                    </div>
                  )}
                </div>
              </button>

              {/* 2. Finanzas (Misma geometría simétrica) */}
              <button
                type="button"
                onClick={() => handleSelectPage('finance', 'Finanzas & Contabilidad')}
                title={isCollapsed ? 'Finanzas' : undefined}
                className={`w-full group relative overflow-hidden transition-all duration-200 ${isCollapsed ? 'h-11' : 'h-[52px]'} rounded-xl border flex items-center cursor-pointer ${
                  currentPage === 'finance'
                    ? 'bg-teal-500/15 border-teal-400/35 ring-1 ring-teal-400/20 shadow-md shadow-teal-950/30'
                    : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15'
                }`}
              >
                <div className={`flex items-center w-full ${isCollapsed ? 'justify-center' : 'px-3 gap-3'}`}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    currentPage === 'finance' ? 'bg-teal-400/25 text-teal-300' : 'bg-teal-500/10 text-teal-400/80 group-hover:text-teal-300'
                  }`}>
                    <Icons.Finance />
                  </div>
                  {!isCollapsed && (
                    <div className="text-left flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className={`text-[13px] font-bold leading-none truncate ${currentPage === 'finance' ? 'text-white' : 'text-white/80 group-hover:text-white'}`}>
                          Finanzas
                        </p>
                        <span className="text-[9px] font-black tracking-wider uppercase px-1.5 py-0.5 rounded-md bg-teal-500/20 text-teal-300 border border-teal-500/30 shrink-0">
                          PRO
                        </span>
                      </div>
                      <p className="text-[10px] text-white/40 font-medium mt-1 truncate">Caja, P&L & Cartera</p>
                    </div>
                  )}
                </div>
              </button>

              {/* 3. Carta & Opciones (Acceso rápido simétrico siempre a 1 clic) */}
              <button
                type="button"
                onClick={() => handleSelectPage('live_menu', 'Carta & Opciones')}
                title={isCollapsed ? 'Carta & Opciones' : undefined}
                className={`w-full group relative overflow-hidden transition-all duration-200 ${isCollapsed ? 'h-11' : 'h-[52px]'} rounded-xl border flex items-center cursor-pointer ${
                  currentPage === 'live_menu'
                    ? 'bg-amber-500/15 border-amber-400/35 ring-1 ring-amber-400/20 shadow-md shadow-amber-950/30'
                    : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15'
                }`}
              >
                <div className={`flex items-center w-full ${isCollapsed ? 'justify-center' : 'px-3 gap-3'}`}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    currentPage === 'live_menu' ? 'bg-amber-400/25 text-amber-300' : 'bg-amber-500/10 text-amber-400/80 group-hover:text-amber-300'
                  }`}>
                    <Icons.LiveMenu />
                  </div>
                  {!isCollapsed && (
                    <div className="text-left flex-1 min-w-0">
                      <p className={`text-[13px] font-bold leading-none truncate ${currentPage === 'live_menu' ? 'text-white' : 'text-white/80 group-hover:text-white'}`}>
                        Carta & Opciones
                      </p>
                      <p className="text-[10px] text-white/40 font-medium mt-1 truncate">Control Rápido en Vivo</p>
                    </div>
                  )}
                </div>
              </button>
            </div>
          )}

          {/* 2. SECCION OPERACION (Misma geometría exacta: h-[52px], w-8 h-8, border-white/[0.08]) */}
          <div className="space-y-2">
            {!isCollapsed && (
              <div className="flex items-center justify-between px-1 pb-0.5">
                <span className="text-[10px] font-bold text-white/30 uppercase tracking-[0.2em]">Operación</span>
                <div className="h-px flex-1 bg-white/[0.07] ml-3" />
              </div>
            )}

            <div className="grid grid-cols-1 gap-2">
              {user.role !== 'kitchen' && (
                <button
                  type="button"
                  onClick={() => handleSelectPage('orders', 'Pedidos')}
                  title={isCollapsed ? 'Pedidos' : undefined}
                  className={`w-full group relative overflow-hidden transition-all duration-200 ${isCollapsed ? 'h-11' : 'h-[52px]'} rounded-xl border flex items-center cursor-pointer ${
                    currentPage === 'orders'
                      ? 'bg-blue-500/15 border-blue-400/35 ring-1 ring-blue-400/20 shadow-md shadow-blue-950/30'
                      : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15'
                  }`}
                >
                  <div className={`flex items-center w-full ${isCollapsed ? 'justify-center' : 'px-3 gap-3'}`}>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${currentPage === 'orders' ? 'bg-blue-400/25 text-blue-300' : 'bg-blue-500/10 text-blue-400/80 group-hover:text-blue-300'}`}>
                      <Icons.Orders />
                    </div>
                    {!isCollapsed && (
                      <div className="text-left flex-1 min-w-0">
                        <p className={`text-[13px] font-bold leading-none truncate ${currentPage === 'orders' ? 'text-white' : 'text-white/80 group-hover:text-white'}`}>Pedidos</p>
                        <p className="text-[10px] text-white/40 font-medium mt-1 truncate">Gestión en Vivo</p>
                      </div>
                    )}
                  </div>
                </button>
              )}

              {user.role !== 'waiter' && (
                <button
                  type="button"
                  onClick={() => handleSelectPage('kitchen', 'Cocina & Barra', 'kitchen_display')}
                  title={isCollapsed ? 'Cocina & Barra' : undefined}
                  className={`w-full group relative overflow-hidden transition-all duration-200 ${isCollapsed ? 'h-11' : 'h-[52px]'} rounded-xl border flex items-center cursor-pointer ${
                    currentPage === 'kitchen' || currentPage === 'bar'
                      ? 'bg-orange-500/15 border-orange-400/35 ring-1 ring-orange-400/20 shadow-md shadow-orange-950/30'
                      : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15'
                  } ${!planLoading && !can('kitchen_display') ? 'opacity-70 grayscale-[0.4]' : ''}`}
                >
                  <div className={`flex items-center w-full ${isCollapsed ? 'justify-center' : 'px-3 gap-3'}`}>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${currentPage === 'kitchen' || currentPage === 'bar' ? 'bg-orange-400/25 text-orange-300' : 'bg-orange-500/10 text-orange-400/80 group-hover:text-orange-300'}`}>
                      <div className="relative">
                        <Icons.Kitchen />
                        {!planLoading && can('kitchen_display') && (newOrdersCount + preparingOrdersCount) > 0 && <span className="absolute -top-1 -right-1 w-2 h-2 bg-orange-500 rounded-full animate-ping" />}
                      </div>
                    </div>
                    {!isCollapsed && (
                      <div className="text-left flex-1 flex justify-between items-center min-w-0 pr-0.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className={`text-[13px] font-bold leading-none truncate ${currentPage === 'kitchen' || currentPage === 'bar' ? 'text-white' : 'text-white/80 group-hover:text-white'}`}>Cocina & Barra</p>
                            {!planLoading && !can('kitchen_display') && (
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="text-amber-500 shrink-0">
                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                              </svg>
                            )}
                          </div>
                          <p className="text-[10px] text-white/40 font-medium mt-1 truncate">KDS Cocina · BDS Barra</p>
                        </div>
                        {!planLoading && can('kitchen_display') && (newOrdersCount > 0 || preparingOrdersCount > 0) && (
                          <div className="flex items-center gap-1 shrink-0">
                            {newOrdersCount > 0 && (
                              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="bg-blue-500 text-white text-[10px] font-black h-4 px-1.5 flex items-center justify-center rounded-sm shadow-sm">
                                {newOrdersCount}
                              </motion.span>
                            )}
                            {preparingOrdersCount > 0 && (
                              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="bg-orange-500 text-white text-[10px] font-black h-4 px-1.5 flex items-center justify-center rounded-sm shadow-sm">
                                {preparingOrdersCount}
                              </motion.span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              )}

              {user.role !== 'kitchen' && showSalonTables && (
                <button
                  type="button"
                  onClick={() => handleSelectPage('waiter', 'Salón & Mesas')}
                  title={isCollapsed ? 'Salón & Mesas' : undefined}
                  className={`w-full group relative overflow-hidden transition-all duration-200 ${isCollapsed ? 'h-11' : 'h-[52px]'} rounded-xl border flex items-center cursor-pointer ${
                    currentPage === 'waiter'
                      ? 'bg-emerald-500/15 border-emerald-400/35 ring-1 ring-emerald-400/20 shadow-md shadow-emerald-950/30'
                      : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15'
                  }`}
                >
                  <div className={`flex items-center w-full ${isCollapsed ? 'justify-center' : 'px-3 gap-3'}`}>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${currentPage === 'waiter' ? 'bg-emerald-400/25 text-emerald-300' : 'bg-emerald-500/10 text-emerald-400/80 group-hover:text-emerald-300'}`}>
                      <Icons.Waiter />
                    </div>
                    {!isCollapsed && (
                      <div className="text-left flex-1 min-w-0">
                        <p className={`text-[13px] font-bold leading-none truncate ${currentPage === 'waiter' ? 'text-white' : 'text-white/80 group-hover:text-white'}`}>Salón & Mesas</p>
                        <p className="text-[10px] text-white/40 font-medium mt-1 truncate">Mapa de Mesas / Mesero</p>
                      </div>
                    )}
                  </div>
                </button>
              )}

              {(ADMIN_ROLES.includes(user.role) || user.role === 'cashier') && showCashShifts && (
                <button
                  type="button"
                  onClick={() => handleSelectPage('operations', 'Turno & Caja')}
                  title={isCollapsed ? 'Turno & Caja' : undefined}
                  className={`w-full group relative overflow-hidden transition-all duration-200 ${isCollapsed ? 'h-11' : 'h-[52px]'} rounded-xl border flex items-center cursor-pointer ${
                    currentPage === 'operations'
                      ? 'bg-violet-500/15 border-violet-400/35 ring-1 ring-violet-400/20 shadow-md shadow-violet-950/30'
                      : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] hover:border-white/15'
                  }`}
                >
                  <div className={`flex items-center w-full ${isCollapsed ? 'justify-center' : 'px-3 gap-3'}`}>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${currentPage === 'operations' ? 'bg-violet-400/25 text-violet-300' : 'bg-violet-500/10 text-violet-400/80 group-hover:text-violet-300'}`}>
                      <Icons.Cash />
                    </div>
                    {!isCollapsed && (
                      <div className="text-left flex-1 min-w-0">
                        <p className={`text-[13px] font-bold leading-none truncate ${currentPage === 'operations' ? 'text-white' : 'text-white/80 group-hover:text-white'}`}>Turno & Caja</p>
                        <p className="text-[10px] text-white/40 font-medium mt-1 truncate">Resumen & Corte de Hoy</p>
                      </div>
                    )}
                  </div>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            {ADMIN_ROLES.includes(user.role) && (
              <CollapsibleNavGroup
                groupKey="ventas_vip"
                title="Ventas, VIP & Canales"
                items={VENTAS_VIP_ITEMS}
                current={currentPage}
                onSelect={handleSelectPage}
                collapsed={isCollapsed}
                userRole={user.role}
                planLoading={planLoading}
                can={can}
                missingAlerts={missingAlerts}
                isOpen={Boolean(openGroups.ventas_vip)}
                onToggle={toggleGroup}
              />
            )}

            {(ADMIN_ROLES.includes(user.role) || user.role === 'kitchen') && (
              <CollapsibleNavGroup
                groupKey="menu_prod"
                title="Menú & Producción"
                items={MENU_PRODUCCION_ITEMS}
                current={currentPage}
                onSelect={handleSelectPage}
                collapsed={isCollapsed}
                userRole={user.role}
                planLoading={planLoading}
                can={can}
                missingAlerts={missingAlerts}
                isOpen={Boolean(openGroups.menu_prod)}
                onToggle={toggleGroup}
              />
            )}

            {ADMIN_ROLES.includes(user.role) && (
              <CollapsibleNavGroup
                groupKey="marca_local"
                title="Marca, Difusión & Local"
                items={visibleMarcaLocalItems}
                current={currentPage}
                onSelect={handleSelectPage}
                collapsed={isCollapsed}
                userRole={user.role}
                planLoading={planLoading}
                can={can}
                missingAlerts={missingAlerts}
                isOpen={Boolean(openGroups.marca_local)}
                onToggle={toggleGroup}
              />
            )}
          </div>

          {/* SECCIÓN: CUENTA Y EXTRAS */}
          <div className="pt-2 pb-6">
            {!isCollapsed ? (
              <span className="text-[10px] font-bold uppercase tracking-widest text-white/20 mb-3 px-4 block">
                Cuenta & Extras
              </span>
            ) : (
              <div className="h-px bg-white/5 my-4 mx-4" />
            )}
            <div className="space-y-1.5 px-2">
              {ADMIN_ROLES.includes(user.role) && (
                <button
                  type="button"
                  onClick={() => handleSelectPage('aluna_lab', 'Aluna Lab')}
                  title={isCollapsed ? 'Aluna Lab' : undefined}
                  className={`group relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[12.5px] font-bold transition-all duration-200 border cursor-pointer ${
                    isCollapsed ? 'justify-center px-0' : ''
                  } ${
                    currentPage === 'aluna_lab'
                      ? 'border-violet-400/35 bg-violet-500/15 text-white ring-1 ring-violet-400/20'
                      : 'border-white/[0.08] bg-white/[0.03] text-white/70 hover:text-white hover:bg-white/[0.06] hover:border-white/15'
                  }`}
                >
                  <Beaker className={`shrink-0 w-4 h-4 ${currentPage === 'aluna_lab' ? 'text-violet-300' : 'text-emerald-400/80 group-hover:text-emerald-300'}`} />
                  {!isCollapsed && (
                    <span className="flex-1 flex items-center justify-between min-w-0">
                      <span className="truncate">Aluna Lab</span>
                      <span className="rounded-md bg-violet-500/20 border border-violet-400/30 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-violet-300 shrink-0">
                        Beta
                      </span>
                    </span>
                  )}
                </button>
              )}
              {user?.role === 'superadmin' && (
                <a
                  href="/superadmin"
                  className={`group relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-300 text-white/60 hover:text-white bg-white/5 hover:bg-white/10 border border-white/5 overflow-hidden ${isCollapsed ? 'justify-center px-0' : ''}`}
                >
                  <Shield className="shrink-0 w-[15px] h-[15px] text-white/40 group-hover:text-white transition-colors" />
                  {!isCollapsed && <span>Panel Superadmin</span>}
                </a>
              )}
              <button
                onClick={() => setShowPlanSelector(true)}
                className={`group relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-300 text-white/60 hover:text-amber-100 bg-white/5 hover:bg-white/10 border border-white/5 overflow-hidden ${isCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Star className="shrink-0 w-[15px] h-[15px] text-amber-500/50 group-hover:text-amber-400 transition-colors" />
                {!isCollapsed && <span>Mi Plan / Upgrade</span>}
              </button>
              <a
                href={activeBrand?.slug ? `/${activeBrand.slug}/` : '/'}
                className={`group relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-300 text-white/60 hover:text-white bg-white/5 hover:bg-white/10 border border-white/5 overflow-hidden ${isCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Globe className="shrink-0 w-[15px] h-[15px] text-white/40 group-hover:text-white transition-colors" />
                {!isCollapsed && <span>Ver Menú Público</span>}
              </a>
            </div>
          </div>
        </div>

        {/* Bottom: Plan / Trial / Collapse */}
        <div className="mt-auto border-t border-white/5 bg-black/10">
          {!planLoading && activeBrand && (() => {
            const daysLeft = activeBrand.trial_end_date ? Math.max(0, Math.ceil((new Date(activeBrand.trial_end_date) - new Date()) / (1000 * 60 * 60 * 24))) : 0;
            const isPaid = activeBrand?.payment_verified === true || activeBrand?.payment_verified === 'true';

            if (isPaid) {
              return isCollapsed ? (
                <div className="flex justify-center py-4 border-b border-white/5"><div className="w-2 h-2 rounded-full bg-emerald-500" title="Cuenta Activa" /></div>
              ) : (
                <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-[11px] font-bold text-emerald-500 uppercase tracking-wider">Cuenta Activa</span>
                </div>
              );
            }
            if (daysLeft > 0) {
              return isCollapsed ? (
                <div className="flex justify-center py-4 border-b border-white/5"><div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" title={`Prueba: ${daysLeft} días`} /></div>
              ) : (
                <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider">Prueba Activa: {daysLeft} días</span>
                </div>
              );
            }
            return isCollapsed ? (
              <div className="flex justify-center py-4 border-b border-white/5"><div className="w-2 h-2 rounded-full bg-red-500" title="Pago Pendiente" /></div>
            ) : (
              <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-red-500" />
                <span className="text-[11px] font-bold text-red-500 uppercase tracking-wider">Pago Pendiente</span>
              </div>
            );
          })()}

          {!planLoading && !isTrialActive && !activePlan && !isCollapsed && trialAlreadyUsed && (
            <button onClick={() => setShowPlanSelector(true)} className="w-full px-4 py-2.5 text-left group">
              <div className="rounded-xl bg-gradient-to-r from-emerald-500/20 to-blue-500/10 border border-emerald-500/30 px-3 py-2 flex items-center gap-2 hover:from-emerald-500/30 transition-all">
                <span className="text-base">⭐</span>
                <div>
                  <p className="text-[9px] font-black text-emerald-400 uppercase tracking-[0.18em]">Suscripción</p>
                  <p className="text-[11px] font-semibold text-white/80">Elegir o Activar Plan</p>
                </div>
              </div>
            </button>
          )}

          {!planLoading && !isTrialActive && !activePlan && !isCollapsed && !trialAlreadyUsed && (
            <button
              onClick={async () => {
                const { error } = await startTrial();
                if (error) alert('Error al iniciar prueba: ' + error.message);
              }}
              className="w-full px-4 py-2.5 text-left group"
            >
              <div className="rounded-xl bg-gradient-to-r from-brand-primary/20 to-brand-secondary/10 border border-brand-primary/20 px-3 py-2 flex items-center gap-2 hover:from-brand-primary/30 transition-all">
                <span className="text-base">🚀</span>
                <div>
                  <p className="text-[9px] font-black text-brand-primary uppercase tracking-[0.18em]">Acceso Total Gratis</p>
                  <p className="text-[11px] font-semibold text-white/70">Iniciar prueba 21 días</p>
                </div>
              </div>
            </button>
          )}

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="w-full h-12 flex items-center px-5 gap-3 text-white/30 hover:text-white/60 transition-colors border-t border-white/5"
          >
            <span className="shrink-0">
              {isCollapsed ? <Icons.ChevronRight /> : <Icons.ChevronLeft />}
            </span>
            {!isCollapsed && <span className="text-[11px] font-bold uppercase tracking-widest">Colapsar Sidebar</span>}
          </button>
        </div>
      </div>
    </aside>
  );
}
