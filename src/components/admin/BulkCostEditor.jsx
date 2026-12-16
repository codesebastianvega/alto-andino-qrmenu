import { useState, useEffect, useMemo } from 'react';
import { formatCOP } from '../../utils/money';
import { Save, X, Search, DollarSign, BookOpen } from 'lucide-react';
import Portal from '../Portal';

export default function BulkCostEditor({ products = [], onSave, onCancel }) {
  const [localProducts, setLocalProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setLocalProducts(
      products.map(p => ({
        id: p.id,
        name: p.name,
        price: Number(p.price || 0),
        cost: Number(p.cost || 0),
        originalCost: Number(p.cost || 0),
        hasRecipe: Boolean(p.recipe_id),
      }))
    );
  }, [products]);

  const handleCostChange = (id, value) => {
    const numValue = Math.max(0, parseFloat(value) || 0);
    setLocalProducts(prev => prev.map(p => (p.id === id ? { ...p, cost: numValue } : p)));
  };

  const changedCount = useMemo(
    () => localProducts.filter(p => p.cost !== p.originalCost).length,
    [localProducts]
  );

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return localProducts;
    return localProducts.filter(p => p.name.toLowerCase().includes(q));
  }, [localProducts, search]);

  const handleBatchSave = async () => {
    setIsSaving(true);
    try {
      const updates = localProducts
        .filter(p => p.cost !== p.originalCost)
        .map(p => ({
          id: p.id,
          cost: p.cost,
          margin: p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0,
        }));
      if (updates.length === 0) {
        onCancel();
        return;
      }
      await onSave(updates);
    } catch (error) {
      console.error('Error saving bulk costs:', error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Portal>
      <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
        <div className="bg-white w-full max-w-4xl max-h-[88vh] rounded-3xl border border-stone-200 shadow-2xl flex flex-col overflow-hidden">
          {/* Header Aluna */}
          <div className="bg-[#1C2B1E] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                <DollarSign size={18} />
              </div>
              <div>
                <h2 className="text-base font-black tracking-tight leading-none">Editor Rápido de Costos</h2>
                <p className="text-[11px] text-white/70 mt-1">
                  Ajusta el costo estimado de tus platos sin receta y revisa su margen real al instante.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {/* Buscador */}
          <div className="px-5 py-3 bg-stone-50 border-b border-stone-200/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Filtrar plato..."
                className="w-full pl-8 pr-3 py-1.5 text-xs font-semibold rounded-xl border border-stone-200 bg-white focus:outline-none focus:border-[#1C2B1E]"
              />
            </div>
            <span className="text-[11px] font-bold text-stone-500">
              {changedCount > 0 ? `${changedCount} cambio${changedCount > 1 ? 's' : ''} por guardar` : `${localProducts.length} platos`}
            </span>
          </div>

          {/* Tabla limpia */}
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 bg-stone-50 border-b border-stone-200 text-[10px] font-black uppercase tracking-wider text-stone-400 z-10">
                <tr>
                  <th className="text-left px-5 py-2.5">Plato</th>
                  <th className="text-right px-4 py-2.5">Precio Carta</th>
                  <th className="text-right px-4 py-2.5">Costo (COP)</th>
                  <th className="text-right px-5 py-2.5">Ganancia & Margen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visibleProducts.map(item => {
                  const hasValid = item.price > 0 && item.cost > 0;
                  const profit = item.price - item.cost;
                  const margin = hasValid ? (profit / item.price) * 100 : 0;
                  const isEdited = item.cost !== item.originalCost;
                  const marginCls = !hasValid
                    ? 'text-stone-400'
                    : margin >= 50
                      ? 'text-emerald-700'
                      : margin >= 30
                        ? 'text-amber-700'
                        : 'text-rose-600';

                  return (
                    <tr key={item.id} className={`hover:bg-stone-50/70 ${isEdited ? 'bg-emerald-50/30' : ''}`}>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-stone-900">{item.name}</span>
                          {item.hasRecipe && (
                            <span
                              title="Este plato tiene receta vinculada; si recalculas la receta, actualizará este costo."
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                            >
                              <BookOpen size={10} />
                              Receta
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs font-bold text-stone-600 tabular-nums">
                        {formatCOP(item.price)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center relative">
                          <span className="absolute left-2.5 text-[11px] font-bold text-stone-400">$</span>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={item.cost || ''}
                            onChange={e => handleCostChange(item.id, e.target.value)}
                            placeholder="0"
                            className={`w-28 pl-6 pr-2.5 py-1.5 rounded-lg border text-right text-xs font-black tabular-nums focus:outline-none ${
                              isEdited
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                                : 'border-stone-200 bg-white text-stone-900 focus:border-[#1C2B1E]'
                            }`}
                          />
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums">
                        {hasValid ? (
                          <div className="inline-flex items-center gap-2">
                            <span className={`text-xs font-black ${profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                              {profit >= 0 ? '+' : ''}{formatCOP(profit)}
                            </span>
                            <span className={`text-[11px] font-black px-2 py-0.5 rounded-md bg-stone-100 ${marginCls}`}>
                              {margin.toFixed(0)}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-stone-400">Sin costo</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 bg-stone-50 border-t border-stone-200 flex items-center justify-between gap-3 shrink-0">
            <span className="text-[11px] text-stone-500">
              Solo se actualizarán los platos que modifiques.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-xl bg-white border border-stone-200 text-stone-700 text-xs font-bold hover:bg-stone-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleBatchSave}
                disabled={isSaving || changedCount === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C2B1E] hover:bg-[#2a3f2d] text-white text-xs font-black cursor-pointer disabled:opacity-40"
              >
                <Save size={14} />
                <span>{isSaving ? 'Guardando...' : `Guardar${changedCount > 0 ? ` (${changedCount})` : ''}`}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
