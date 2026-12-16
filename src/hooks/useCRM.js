import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../config/supabase';
import { useAuth } from '../context/AuthContext';
import {
  parseCustomerInfo,
  getDiscardedOrderIdsSet,
  backfillUnlinkedOrders,
  syncCollectionToFinancials,
  displayCustomerPhone,
  isAnonymousCustomerName,
  normalizePhone,
} from '../utils/customerSync';

export { parseCustomerInfo };

/**
 * useCRM Hook
 * Manages customer data derived from public.customers, public.orders, and public.leads.
 * Deduplicates customers by customer_id / phone number, calculates LTV, frequency,
 * detects cancellations/friction, and provides actionable recovery states.
 */
export function useCRM() {
  const { activeBrand } = useAuth();
  const brandId = activeBrand?.id;
  
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [dbCustomers, setDbCustomers] = useState([]);
  const [leads, setLeads] = useState([]);
  const [authProfiles, setAuthProfiles] = useState([]);

  const discardedSet = useMemo(
    () => getDiscardedOrderIdsSet(activeBrand, brandId),
    [activeBrand, brandId]
  );

  const fetchData = useCallback(async () => {
    if (!brandId) return;
    setLoading(true);

    try {
      const [ordersRes, custRes, leadsRes, profilesRes] = await Promise.all([
        supabase
          .from('orders')
          .select(`
            id, customer_id, customer_phone, customer_name, total_amount, created_at, status,
            payment_status, payment_method, paid_amount, delivery_fee, service_fee, discount_amount, discount_reason,
            cancellation_reason, cancelled_at, delivery_address, delivery_notes, origin, fulfillment_type,
            order_items (
              id, product_id, quantity, unit_price,
              products ( id, name, price, cost )
            )
          `)
          .eq('brand_id', brandId)
          .order('created_at', { ascending: false }),
        supabase
          .from('customers')
          .select('id, name, phone, email, notes, tags, created_at')
          .eq('brand_id', brandId),
        supabase
          .from('leads')
          .select('*')
          .eq('brand_id', brandId),
        supabase
          .from('profiles')
          .select('id, email, full_name, phone')
          .limit(500)
          .then(res => res)
          .catch(() => ({ data: [], error: null }))
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (leadsRes.error) throw leadsRes.error;

      const fetchedOrders = ordersRes.data || [];
      setOrders(fetchedOrders);
      setDbCustomers(custRes.data || []);
      setLeads(leadsRes.data || []);
      setAuthProfiles(Array.isArray(profilesRes?.data) ? profilesRes.data : []);

      // Trigger non-blocking relational backfill for historical orders without customer_id
      backfillUnlinkedOrders(brandId, fetchedOrders, discardedSet);
    } catch (error) {
      console.error('[useCRM] Error fetching CRM data:', error);
    } finally {
      setLoading(false);
    }
  }, [brandId, discardedSet]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const [stageOverrides, setStageOverrides] = useState(() => {
    if (!brandId) return {};
    try {
      const fromBrand = activeBrand?.config?.crm_stages;
      if (fromBrand && typeof fromBrand === 'object') return fromBrand;
      return JSON.parse(localStorage.getItem(`aa_crm_stages_${brandId}`) || '{}');
    } catch (e) {
      return {};
    }
  });

  const [archivedKeys, setArchivedKeys] = useState(() => {
    if (!brandId) return [];
    try {
      const fromBrand = activeBrand?.config?.crm_archived;
      if (Array.isArray(fromBrand)) return fromBrand;
      return JSON.parse(localStorage.getItem(`aa_crm_archived_${brandId}`) || '[]');
    } catch (e) {
      return [];
    }
  });

  const [crmProfiles, setCrmProfiles] = useState(() => {
    if (!brandId) return {};
    try {
      const fromBrand = activeBrand?.config?.crm_profiles;
      if (fromBrand && typeof fromBrand === 'object') return fromBrand;
      return JSON.parse(localStorage.getItem(`aa_crm_profiles_${brandId}`) || '{}');
    } catch (e) {
      return {};
    }
  });

  const persistCrmProfiles = useCallback((nextProfiles) => {
    if (!brandId) return;
    try {
      localStorage.setItem(`aa_crm_profiles_${brandId}`, JSON.stringify(nextProfiles));
    } catch {}
    supabase
      .from('brands')
      .select('config')
      .eq('id', brandId)
      .single()
      .then(({ data }) => {
        const currentConfig = data?.config || {};
        supabase
          .from('brands')
          .update({
            config: {
              ...currentConfig,
              crm_profiles: nextProfiles
            }
          })
          .eq('id', brandId)
          .then(() => {});
      })
      .catch(err => console.warn('Sync crm_profiles error:', err));
  }, [brandId]);

  const updateCustomerProfile = useCallback(async (customerKey, patch = {}, customerId = null) => {
    if (!customerKey) return;
    setCrmProfiles(prev => {
      const existing = prev[customerKey] || {};
      const next = {
        ...prev,
        [customerKey]: {
          ...existing,
          ...patch,
          updatedAt: new Date().toISOString()
        }
      };
      persistCrmProfiles(next);
      return next;
    });

    if (brandId) {
      const dbPatch = {};
      if (patch.notes !== undefined) dbPatch.notes = patch.notes;
      if (Array.isArray(patch.tags)) dbPatch.tags = patch.tags;
      if (patch.name !== undefined && String(patch.name).trim()) dbPatch.name = String(patch.name).trim();
      if (patch.phone !== undefined) dbPatch.phone = normalizePhone(patch.phone) || String(patch.phone || '').trim() || null;
      if (patch.email !== undefined) dbPatch.email = String(patch.email || '').trim() || null;

      if (Object.keys(dbPatch).length > 0) {
        if (customerId) {
          await supabase
            .from('customers')
            .update(dbPatch)
            .eq('id', customerId)
            .eq('brand_id', brandId);
        } else if (dbPatch.name) {
          await supabase
            .from('customers')
            .insert({
              brand_id: brandId,
              name: dbPatch.name,
              phone: dbPatch.phone || null,
              email: dbPatch.email || null,
              notes: dbPatch.notes || null,
              tags: dbPatch.tags || []
            });
        }
        if (patch.name !== undefined || patch.phone !== undefined || patch.email !== undefined) {
          fetchData();
        }
      }
    }
  }, [brandId, persistCrmProfiles, fetchData]);

  const logCustomerContact = useCallback((customerKey, contactType = 'general') => {
    if (!customerKey) return;
    setCrmProfiles(prev => {
      const existing = prev[customerKey] || {};
      const next = {
        ...prev,
        [customerKey]: {
          ...existing,
          lastContactedAt: new Date().toISOString(),
          lastContactType: contactType
        }
      };
      persistCrmProfiles(next);
      return next;
    });
  }, [persistCrmProfiles]);

  const createCustomer = useCallback(async ({
    name,
    phone = '',
    email = '',
    address = '',
    preferences = '',
    birthday = '',
    tags = [],
    notes = ''
  }) => {
    if (!brandId || !String(name || '').trim()) {
      return { success: false, error: 'El nombre del cliente es obligatorio.' };
    }
    try {
      const cleanName = String(name).trim();
      const cleanPhone = normalizePhone(phone) || String(phone || '').trim();

      const { data: inserted, error } = await supabase
        .from('customers')
        .insert({
          brand_id: brandId,
          name: cleanName,
          phone: cleanPhone || null,
          email: String(email || '').trim() || null,
          notes: String(notes || '').trim() || null,
          tags: Array.isArray(tags) ? tags : []
        })
        .select('id, name, phone')
        .single();

      if (error) throw error;

      const profileKey = cleanPhone && cleanPhone.length >= 7 ? cleanPhone : `cust_${inserted.id}`;
      setCrmProfiles(prev => {
        const next = {
          ...prev,
          [profileKey]: {
            ...(prev[profileKey] || {}),
            address: String(address || '').trim(),
            preferences: String(preferences || '').trim(),
            birthday: String(birthday || '').trim(),
            tags: Array.isArray(tags) ? tags : [],
            notes: String(notes || '').trim(),
            updatedAt: new Date().toISOString()
          }
        };
        persistCrmProfiles(next);
        return next;
      });

      await fetchData();
      return { success: true, customer: inserted };
    } catch (err) {
      console.error('[useCRM] createCustomer error:', err);
      return { success: false, error: err.message || 'No se pudo crear el cliente.' };
    }
  }, [brandId, persistCrmProfiles, fetchData]);

  const updateCustomerStage = useCallback((customerKey, newStage) => {
    setStageOverrides(prev => {
      const next = { ...prev, [customerKey]: newStage };
      if (brandId) {
        localStorage.setItem(`aa_crm_stages_${brandId}`, JSON.stringify(next));
        supabase.from('brands').select('config').eq('id', brandId).single().then(({ data }) => {
          const currentConfig = data?.config || {};
          supabase.from('brands').update({
            config: {
              ...currentConfig,
              crm_stages: next
            }
          }).eq('id', brandId).then(() => {});
        }).catch(err => console.warn('Sync crm_stages error:', err));
      }
      return next;
    });
  }, [brandId]);

  const toggleArchiveCustomer = useCallback((customerKey) => {
    setArchivedKeys(prev => {
      const isArchived = prev.includes(customerKey);
      const next = isArchived ? prev.filter(k => k !== customerKey) : [...prev, customerKey];
      if (brandId) {
        localStorage.setItem(`aa_crm_archived_${brandId}`, JSON.stringify(next));
        supabase.from('brands').select('config').eq('id', brandId).single().then(({ data }) => {
          const currentConfig = data?.config || {};
          supabase.from('brands').update({
            config: {
              ...currentConfig,
              crm_archived: next
            }
          }).eq('id', brandId).then(() => {});
        }).catch(err => console.warn('Sync crm_archived error:', err));
      }
      return next;
    });
  }, [brandId]);

  const settleCustomerOrder = useCallback(async (orderId, paymentMethod = 'efectivo', { isHistorical = false, customAmount, discountReason } = {}) => {
    try {
      const order = orders.find(o => o.id === orderId);
      const originalTotal = Number(order?.total_amount || 0);
      const prevPaid = Number(order?.paid_amount || 0);
      const remaining = Math.max(0, originalTotal - prevPaid);

      let finalTotal = originalTotal;
      let finalDiscount = Number(order?.discount_amount || 0);
      let finalReason = order?.discount_reason || null;
      let actualCollected = remaining;

      if (customAmount !== undefined && customAmount !== null && Number(customAmount) >= 0) {
        const agreed = Number(customAmount);
        actualCollected = agreed;
        if (agreed < originalTotal) {
          const diff = originalTotal - agreed;
          finalDiscount += diff;
          finalTotal = agreed;
          finalReason = discountReason || `Descuento Cortesía (-${diff.toLocaleString('es-CO')})`;
        }
      }

      const cleanNotes = (order?.delivery_notes || '').replace(/\[\s*🤝?\s*FIADO[^\]]*\]/gi, '').trim();
      const finalNotes = isHistorical ? `${cleanNotes} [Ajuste Histórico Regularizado]`.trim() : cleanNotes;
      const finalMethod = isHistorical ? `${paymentMethod} (Ajuste Histórico)` : paymentMethod;

      const { error } = await supabase
        .from('orders')
        .update({
          payment_status: 'paid',
          payment_method: finalMethod,
          total_amount: finalTotal,
          discount_amount: finalDiscount,
          discount_reason: finalReason,
          delivery_notes: finalNotes || null,
          paid_amount: finalTotal,
          updated_at: new Date().toISOString()
        })
        .eq('id', orderId);

      if (error) throw error;

      // Sync to Financial Ledger & Pocket Balance when it's a real collection today
      if (!isHistorical && actualCollected > 0) {
        const { cleanName } = parseCustomerInfo(order?.customer_name, order?.delivery_address, order?.delivery_notes);
        await syncCollectionToFinancials({
          brandId,
          customerName: cleanName || 'Cliente',
          amount: actualCollected,
          paymentMethod,
          isHistorical: false,
          notes: `Cobro desde CRM (#${String(orderId).slice(0, 4).toUpperCase()})`
        });
      }

      await fetchData();
      return { success: true };
    } catch (err) {
      console.error('Error settling customer order in CRM:', err);
      throw err;
    }
  }, [orders, brandId, fetchData]);

  // Adjust order total, discount, reason, and delivery fee directly from CRM
  const adjustCustomerOrder = useCallback(async (orderId, { fixedTotal, discountAmount, percentage, discountReason, deliveryFee }) => {
    try {
      const targetOrder = orders.find(o => o.id === orderId);
      if (!targetOrder) throw new Error('Pedido no encontrado');

      // Calculate items total
      const itemsTotal = (targetOrder.order_items || []).reduce(
        (sum, it) => sum + ((Number(it.quantity) || 1) * (Number(it.unit_price) || 0)), 
        0
      );

      // Current gross fallback if unit_price wasn't set on items
      const currentGross = itemsTotal > 0
        ? itemsTotal
        : (Number(targetOrder.total_amount || 0) + Number(targetOrder.discount_amount || 0) - Number(targetOrder.delivery_fee || 0));

      const newDeliveryFee = deliveryFee !== undefined ? Math.max(0, Number(deliveryFee)) : Number(targetOrder.delivery_fee || 0);
      const baseSubtotal = Math.max(0, currentGross + newDeliveryFee);

      let finalDiscount = 0;
      let finalReason = discountReason?.trim() || '';

      if (fixedTotal !== undefined && fixedTotal !== null && fixedTotal !== '') {
        const targetTotal = Math.max(0, Number(fixedTotal));
        finalDiscount = Math.max(0, baseSubtotal - targetTotal);
        if (!finalReason) {
          finalReason = `Total acordado: $${targetTotal.toLocaleString('es-CO')}`;
        }
      } else if (discountAmount !== undefined && discountAmount !== null && discountAmount !== '') {
        finalDiscount = Math.min(baseSubtotal, Math.max(0, Number(discountAmount)));
        if (!finalReason) {
          finalReason = `Cortesía -$${finalDiscount.toLocaleString('es-CO')}`;
        }
      } else if (percentage !== undefined && percentage !== null) {
        const pct = Number(percentage);
        finalDiscount = Math.round(baseSubtotal * (pct / 100));
        if (!finalReason) {
          finalReason = pct === 100 ? 'Amigo VIP (100%)' : `Descuento ${pct}%`;
        }
      } else {
        finalDiscount = Number(targetOrder.discount_amount || 0);
      }

      const finalTotal = Math.max(0, baseSubtotal - finalDiscount);

      const { error } = await supabase
        .from('orders')
        .update({
          delivery_fee: newDeliveryFee,
          discount_amount: finalDiscount,
          discount_reason: finalDiscount > 0 ? finalReason : null,
          total_amount: finalTotal,
          updated_at: new Date().toISOString()
        })
        .eq('id', orderId);

      if (error) throw error;

      await fetchData();

      return {
        success: true,
        finalTotal,
        finalDiscount,
        finalReason: finalDiscount > 0 ? finalReason : null,
        finalDeliveryFee: newDeliveryFee
      };
    } catch (err) {
      console.error('Error adjusting customer order in CRM:', err);
      throw err;
    }
  }, [orders, fetchData]);

  // Transform data into a customer-centric list
  const customers = useMemo(() => {
    const customerMap = {};
    const dbCustById = new Map();
    (dbCustomers || []).forEach(dc => {
      if (dc.id) dbCustById.set(dc.id, dc);
    });

    // Process orders to build customer profiles (excluding discarded, test cancelled & delivery platform accounts)
    orders.forEach(order => {
      if (discardedSet.has(order.id)) return;
      const cancelReasonLower = String(order.cancellation_reason || '').toLowerCase();
      if (order.status === 'cancelled' && /(prueba|test|descartad)/i.test(cancelReasonLower)) {
        return;
      }
      const payLower = String(order.payment_method || '').toLowerCase();
      const notesLower = String(order.delivery_notes || '').toLowerCase();
      if (payLower.startsWith('plataforma:') || notesLower.includes('[plat|')) {
        return;
      }

      const linkedCust = order.customer_id ? dbCustById.get(order.customer_id) : null;
      const rawPhone = order.customer_phone || linkedCust?.phone || '';
      const phone = displayCustomerPhone(rawPhone);
      const normPhone = normalizePhone(rawPhone);

      const { cleanName, address, notes } = parseCustomerInfo(
        order.customer_name || linkedCust?.name, 
        order.delivery_address, 
        order.delivery_notes || linkedCust?.notes
      );

      const normName = cleanName?.trim().toLowerCase();
      // Excluir cuentas de plataformas de domicilio (Rappi, Uber Eats, DiDi) del CRM de personas
      if (/^(rappi|uber\s*eats|didi\s*food|ifood|domicilios\.com)$/i.test(normName || '')) {
        return;
      }
      // Ignorar nombres genéricos de pruebas o placeholders si no hay teléfono
      if (!normPhone && isAnonymousCustomerName(cleanName)) {
        return;
      }

      // Clave única: teléfono normalizado si existe; o nombre normalizado si no tiene teléfono
      const customerKey = normPhone ? normPhone : `name:${normName}`;
      if (!customerKey) return;

      if (!customerMap[customerKey]) {
        customerMap[customerKey] = {
          key: customerKey,
          customerId: order.customer_id || linkedCust?.id || null,
          phone: phone,
          rawName: order.customer_name || linkedCust?.name || 'Sin nombre',
          name: cleanName,
          address,
          deliveryNotes: notes,
          ltv: 0,
          ordersCount: 0, // delivered orders count
          totalOwed: 0,   // cuentas por cobrar / saldo fiado
          pendingOrders: [],
          cancelledCount: 0,
          hasCancelled: false,
          lastCancellationReason: null,
          lastCancellationDate: null,
          lastVisit: order.created_at,
          firstVisit: order.created_at,
          lastOrder: order,
          avgTicket: 0,
          status: 'nuevo',
          orderHistory: [],
          source: 'order'
        };
      }

      if (!customerMap[customerKey].customerId && (order.customer_id || linkedCust?.id)) {
        customerMap[customerKey].customerId = order.customer_id || linkedCust?.id;
      }
      if (!customerMap[customerKey].phone && phone) {
        customerMap[customerKey].phone = phone;
      }
      if (isAnonymousCustomerName(customerMap[customerKey].name) && !isAnonymousCustomerName(cleanName)) {
        customerMap[customerKey].name = cleanName;
      }
      if (!customerMap[customerKey].address && address) {
        customerMap[customerKey].address = address;
      }
      if (!customerMap[customerKey].deliveryNotes && notes) {
        customerMap[customerKey].deliveryNotes = notes;
      }

      // Aggregate metrics for delivered orders
      if (order.status === 'delivered') {
        customerMap[customerKey].ltv += Number(order.total_amount || 0);
        customerMap[customerKey].ordersCount += 1;
      } else if (order.status === 'cancelled') {
        customerMap[customerKey].cancelledCount += 1;
        customerMap[customerKey].hasCancelled = true;
        if (!customerMap[customerKey].lastCancellationReason && order.cancellation_reason) {
          customerMap[customerKey].lastCancellationReason = order.cancellation_reason;
          customerMap[customerKey].lastCancellationDate = order.cancelled_at || order.created_at;
        }
      }

      // Check for unpaid fiado or pending balance (accounting for partial payments)
      const isUnpaid = order.status !== 'cancelled' && (
        order.payment_status === 'pending' || 
        order.payment_method === 'fiado' ||
        String(order.delivery_notes || '').toLowerCase().includes('fiado')
      );
      const remainingOrderDebt = Math.max(0, Number(order.total_amount || 0) - Number(order.paid_amount || 0));
      if (isUnpaid && remainingOrderDebt > 0) {
        customerMap[customerKey].totalOwed += remainingOrderDebt;
        customerMap[customerKey].pendingOrders.push(order);
      }

      // Track visit dates
      if (new Date(order.created_at) > new Date(customerMap[customerKey].lastVisit)) {
        customerMap[customerKey].lastVisit = order.created_at;
        customerMap[customerKey].lastOrder = order;
      }
      if (new Date(order.created_at) < new Date(customerMap[customerKey].firstVisit)) {
        customerMap[customerKey].firstVisit = order.created_at;
      }

      customerMap[customerKey].orderHistory.push(order);
    });

    // Also include registered customers in public.customers who haven't placed an order yet
    (dbCustomers || []).forEach(dc => {
      const phone = displayCustomerPhone(dc.phone);
      const normPhone = normalizePhone(dc.phone);
      const { cleanName, address, notes } = parseCustomerInfo(dc.name, '', dc.notes);
      if (/^(rappi|uber\s*eats|didi\s*food|ifood|domicilios\.com)$/i.test(String(cleanName || '').trim())) return;
      if (!normPhone && isAnonymousCustomerName(cleanName)) return;

      const customerKey = normPhone ? normPhone : `name:${cleanName.toLowerCase()}`;
      if (!customerMap[customerKey]) {
        customerMap[customerKey] = {
          key: customerKey,
          customerId: dc.id,
          phone,
          rawName: dc.name || 'Cliente',
          name: cleanName,
          address,
          deliveryNotes: notes,
          ltv: 0,
          ordersCount: 0,
          totalOwed: 0,
          pendingOrders: [],
          cancelledCount: 0,
          hasCancelled: false,
          lastCancellationReason: null,
          lastCancellationDate: null,
          lastVisit: dc.created_at || new Date().toISOString(),
          firstVisit: dc.created_at || new Date().toISOString(),
          lastOrder: null,
          avgTicket: 0,
          status: 'nuevo',
          orderHistory: [],
          source: 'directory'
        };
      } else if (!customerMap[customerKey].customerId) {
        customerMap[customerKey].customerId = dc.id;
      }
    });

    // Process leads (if they have a phone and aren't already in the list)
    leads.forEach(lead => {
      const phone = (lead.phone || lead.customer_phone)?.trim();
      if (!phone) return;

      if (!customerMap[phone]) {
        const { cleanName, address } = parseCustomerInfo(lead.name || lead.customer_name);
        customerMap[phone] = {
          key: phone.replace(/\D/g, ''),
          phone,
          rawName: lead.name || lead.customer_name || 'Prospecto',
          name: cleanName || 'Prospecto',
          address: address || lead.address || '',
          deliveryNotes: lead.notes || '',
          ltv: 0,
          ordersCount: 0,
          cancelledCount: 0,
          hasCancelled: false,
          lastCancellationReason: null,
          lastCancellationDate: null,
          lastVisit: lead.created_at,
          firstVisit: lead.created_at,
          lastOrder: null,
          avgTicket: 0,
          status: 'prospecto',
          orderHistory: [],
          source: 'lead',
          metadata: lead
        };
      }
    });

    // Calculate final metrics, friction detection, and segments
    const now = new Date();
    const processedCustomers = Object.values(customerMap).map(c => {
      const lastVisitDate = new Date(c.lastVisit);
      const daysSinceLastVisit = Math.max(0, Math.floor((now - lastVisitDate) / (1000 * 60 * 60 * 24)));
      c.daysSinceLastVisit = daysSinceLastVisit;
      
      c.avgTicket = c.ordersCount > 0 ? c.ltv / c.ordersCount : 0;

      // Extract favorite product OR last requested product (even from cancelled/pending orders)
      const productCounts = {};
      let anyProductRequested = null;

      c.orderHistory.forEach(order => {
        order.order_items?.forEach(item => {
          const name = item.products?.name;
          if (name) {
            if (!anyProductRequested) anyProductRequested = name;
            productCounts[name] = (productCounts[name] || 0) + (item.quantity || 1);
          }
        });
      });

      c.favoriteProduct = Object.entries(productCounts)
        .sort(([, a], [, b]) => b - a)[0]?.[0] || anyProductRequested || 'Sin preferencia';

      // Last order status
      const lastOrderStatus = c.lastOrder?.status || (c.orderHistory[0]?.status);
      c.lastOrderStatus = lastOrderStatus;

      // --- SEGMENTATION & CHURN / HEALTH LOGIC ---
      // 1. Friction / Cancelled Orders:
      // If customer has 0 delivered orders and at least 1 cancelled, or their latest order was cancelled
      if (c.hasCancelled && (c.ordersCount === 0 || lastOrderStatus === 'cancelled')) {
        c.segment = 'friccion';
        c.churnRisk = 95;
        c.healthStatus = 'friccion';
        c.healthLabel = '🚨 Pedido Cancelado';
        c.actionRecommendation = 'Recuperar con disculpa y cupón especial';
      } else if (c.source === 'lead' && c.ordersCount === 0 && !c.hasCancelled) {
        c.segment = 'prospecto';
        c.churnRisk = 45;
        c.healthStatus = 'prospecto';
        c.healthLabel = '✨ Prospecto';
        c.actionRecommendation = 'Enviar invitación con oferta de bienvenida';
      } else if (daysSinceLastVisit > 45) {
        c.segment = 'perdido';
        c.churnRisk = 90;
        c.healthStatus = 'riesgo';
        c.healthLabel = '❄️ Perdido (+45d)';
        c.actionRecommendation = 'Campaña de reactivación agresiva';
      } else if (daysSinceLastVisit > 21) {
        c.segment = 'dormido';
        c.churnRisk = 65;
        c.healthStatus = 'alerta';
        c.healthLabel = '💤 Inactivo (+21d)';
        c.actionRecommendation = 'Recordatorio amistoso con bento del día';
      } else if (c.ordersCount >= 3) {
        c.segment = 'vip';
        c.churnRisk = 10;
        c.healthStatus = 'saludable';
        c.healthLabel = '💎 Cliente VIP';
        c.actionRecommendation = 'Agradecimiento VIP / Beneficios exclusivos';
      } else if (c.ordersCount >= 2) {
        c.segment = 'frecuente';
        c.churnRisk = 20;
        c.healthStatus = 'saludable';
        c.healthLabel = '🟢 Frecuente';
        c.actionRecommendation = 'Mantener engagement semanal';
      } else if (c.ordersCount === 1) {
        c.segment = 'nuevo';
        c.churnRisk = 30;
        c.healthStatus = 'saludable';
        c.healthLabel = '🌱 Nuevo Comprador';
        c.actionRecommendation = 'Consultar satisfacción / Feedback';
      } else {
        c.segment = 'ocasional';
        c.churnRisk = 40;
        c.healthStatus = 'saludable';
        c.healthLabel = 'Comensal Ocasional';
        c.actionRecommendation = 'Promocionar platos del día';
      }

      return c;
    });

    // --- RFM SCORING (Quintiles) ---
    const sortedByRecency = [...processedCustomers].sort((a, b) => a.daysSinceLastVisit - b.daysSinceLastVisit);
    const sortedByFreq = [...processedCustomers].sort((a, b) => b.ordersCount - a.ordersCount);
    const sortedByMonetary = [...processedCustomers].sort((a, b) => b.ltv - a.ltv);

    const getScore = (index, total) => {
      if (total <= 1) return 5;
      const percentile = (index / total) * 100;
      if (percentile <= 20) return 5;
      if (percentile <= 40) return 4;
      if (percentile <= 60) return 3;
      if (percentile <= 80) return 2;
      return 1;
    };

    const totalCount = processedCustomers.length;
    
    processedCustomers.forEach(customer => {
      const rIndex = sortedByRecency.findIndex(c => c.phone === customer.phone);
      const fIndex = sortedByFreq.findIndex(c => c.phone === customer.phone);
      const mIndex = sortedByMonetary.findIndex(c => c.phone === customer.phone);

      customer.rfm = {
        r: getScore(rIndex, totalCount),
        f: getScore(fIndex, totalCount),
        m: getScore(mIndex, totalCount)
      };
      
      customer.rfmScore = Math.round((customer.rfm.r + customer.rfm.f + customer.rfm.m) / 3);
      
      // Top 20% by Monetary with at least 1 order are Whales
      customer.isWhale = customer.ordersCount > 0 && mIndex < Math.max(1, totalCount * 0.2);

      // Apply manual stage overrides if configured (la clasificación manual del usuario prevalece sobre cálculos automáticos)
      if (stageOverrides[customer.key]) {
        const manualStage = stageOverrides[customer.key];
        customer.segment = manualStage;
        customer.isManualStage = true;

        const stageLabels = {
          vip: '💎 VIP',
          frecuente: '🟢 Frecuente',
          nuevo: '🌱 Nuevo',
          dormido: '💤 Inactivo (+21d)',
          perdido: '❄️ Perdido (+45d)',
          ocasional: 'Comensal Ocasional',
          friccion: '🚨 Pedido Cancelado',
          prospecto: '✨ Prospecto'
        };
        customer.healthStatus = manualStage === 'friccion' ? 'friccion' : (manualStage === 'perdido' ? 'riesgo' : (manualStage === 'dormido' ? 'alerta' : 'saludable'));
        customer.healthLabel = stageLabels[manualStage] || manualStage;

        // Si el usuario decide reclasificarlo fuera de fricción, se respeta su decisión
        if (manualStage !== 'friccion') {
          customer.hasCancelled = false;
        }
      }
      customer.isArchived = archivedKeys.includes(customer.key);

      // ─── MEMORIA VIVA (crm_profiles) + RITMO REAL DE COMPRA + DEUDA FIADA ───
      const phoneKey = normalizePhone(customer.phone);
      const profile =
        crmProfiles[customer.key] ||
        (phoneKey ? crmProfiles[phoneKey] : null) ||
        (customer.customerId ? crmProfiles[`cust_${customer.customerId}`] : null) ||
        {};

      customer.crmProfile = profile;
      if (profile.name && String(profile.name).trim()) {
        customer.name = String(profile.name).trim();
      }
      if (profile.phone && String(profile.phone).trim()) {
        customer.phone = String(profile.phone).trim();
      }
      if (profile.email !== undefined && String(profile.email).trim()) {
        customer.email = String(profile.email).trim();
      }
      customer.tags = Array.isArray(profile.tags) && profile.tags.length > 0
        ? profile.tags
        : (Array.isArray(customer.tags) ? customer.tags : []);
      customer.preferences = profile.preferences || '';
      customer.birthday = profile.birthday || '';
      customer.crmNotes = profile.notes ?? customer.notes ?? '';

      // Libreta de múltiples direcciones guardadas (con pin en mapa)
      const savedAddresses = Array.isArray(profile.addresses) ? profile.addresses.filter(a => a && a.address) : [];
      customer.savedAddresses = savedAddresses;
      const defaultSavedAddr = savedAddresses.find(a => a.is_default) || savedAddresses[0] || null;
      if (defaultSavedAddr) {
        customer.address = defaultSavedAddr.address;
        if (defaultSavedAddr.notes) customer.deliveryNotes = defaultSavedAddr.notes;
        customer.addressCoords = defaultSavedAddr.coords || null;
      } else if (!customer.address && profile.address) {
        customer.address = profile.address;
      }

      // Estado real de cuenta / uso de la App Pública
      const normPhone10 = normalizePhone(customer.phone);
      const normEmail = String(customer.email || '').trim().toLowerCase();
      const matchedAuthProfile = (authProfiles || []).find(ap => {
        const apEmail = String(ap?.email || '').trim().toLowerCase();
        const apPhone = normalizePhone(ap?.phone || '');
        return (normEmail && apEmail && apEmail === normEmail) || (normPhone10 && apPhone && apPhone === normPhone10);
      });
      const MANUAL_ORIGINS = new Set(['pos', 'manual', 'waiter', 'admin', 'whatsapp', 'mesero', 'caja']);
      const allCustOrders = Array.isArray(customer.orderHistory) ? customer.orderHistory : [];
      const webOrdersCount = allCustOrders.filter(o => {
        const orig = String(o.origin || '').toLowerCase().trim();
        return orig && !MANUAL_ORIGINS.has(orig);
      }).length;
      const manualOrdersCount = allCustOrders.length - webOrdersCount;
      customer.webOrdersCount = webOrdersCount;
      customer.manualOrdersCount = manualOrdersCount;
      customer.hasAppAccount = Boolean(matchedAuthProfile || (normEmail && webOrdersCount > 0));
      customer.appAccountEmail = matchedAuthProfile?.email || customer.email || '';
      customer.appAccountStatus = customer.hasAppAccount
        ? 'registered'
        : webOrdersCount > 0
          ? 'web_user'
          : 'manual_only';

      // Último contacto WhatsApp
      customer.lastContactedAt = profile.lastContactedAt || null;
      customer.lastContactType = profile.lastContactType || null;
      customer.daysSinceLastContact = profile.lastContactedAt
        ? Math.max(0, Math.floor((Date.now() - new Date(profile.lastContactedAt).getTime()) / (1000 * 60 * 60 * 24)))
        : null;

      // Cumpleaños próximo (MM-DD o YYYY-MM-DD)
      let daysUntilBirthday = null;
      if (profile.birthday) {
        const parts = String(profile.birthday).trim().split('-');
        const m = parts.length === 3 ? Number(parts[1]) : parts.length === 2 ? Number(parts[0]) : 0;
        const d = parts.length === 3 ? Number(parts[2]) : parts.length === 2 ? Number(parts[1]) : 0;
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          const today = new Date();
          const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
          let nextBday = new Date(today.getFullYear(), m - 1, d);
          if (nextBday < startToday) {
            nextBday = new Date(today.getFullYear() + 1, m - 1, d);
          }
          daysUntilBirthday = Math.round((nextBday - startToday) / (1000 * 60 * 60 * 24));
        }
      }
      customer.daysUntilBirthday = daysUntilBirthday;

      // Ritmo real de compra (promedio de días entre pedidos no cancelados)
      const validOrders = (customer.orderHistory || [])
        .filter(o => o && o.status !== 'cancelled' && o.created_at)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

      if (validOrders.length >= 2) {
        const spanDays = (new Date(validOrders[validOrders.length - 1].created_at) - new Date(validOrders[0].created_at)) / (1000 * 60 * 60 * 24);
        customer.avgDaysBetweenOrders = Math.max(1, Math.round(spanDays / (validOrders.length - 1)));
      } else {
        customer.avgDaysBetweenOrders = null;
      }

      // Deuda fiada real pendiente
      customer.pendingDebt = (customer.orderHistory || []).reduce((sum, o) => {
        if (!o || o.status === 'cancelled') return sum;
        const isUnpaid =
          o.payment_status === 'pending' ||
          String(o.payment_method || '').toLowerCase().includes('fiado') ||
          String(o.delivery_notes || '').toLowerCase().includes('fiado');
        if (!isUnpaid) return sum;
        return sum + Math.max(0, Number(o.total_amount || 0) - Number(o.paid_amount || 0));
      }, 0);
    });

    // ─── MEDIANA DE RECOMPRA DEL NEGOCIO (CALIBRA EL SEMÁFORO SIN "21 DÍAS" QUEMADOS) ───
    const cadences = processedCustomers
      .filter(c => !c.isArchived && c.avgDaysBetweenOrders !== null)
      .map(c => c.avgDaysBetweenOrders)
      .sort((a, b) => a - b);
    const businessMedianCadence =
      cadences.length > 0 ? cadences[Math.floor(cadences.length / 2)] : 7;

    processedCustomers.forEach(customer => {
      customer.businessMedianCadence = businessMedianCadence;
      const d = customer.daysSinceLastVisit ?? 0;

      if (customer.hasCancelled && (customer.ordersCount === 0 || customer.lastOrderStatus === 'cancelled')) {
        customer.healthBucket = 'friction';
        customer.isCoolingDown = false;
      } else if (customer.ordersCount >= 2) {
        const r = customer.avgDaysBetweenOrders || businessMedianCadence;
        const coolingStart = Math.max(7, Math.round(r * 1.5));
        const riskStart = Math.max(18, Math.round(r * 2.5));
        if (d <= coolingStart) {
          customer.healthBucket = 'active';
          customer.isCoolingDown = false;
        } else if (d <= riskStart) {
          customer.healthBucket = 'cooling';
          customer.isCoolingDown = true;
        } else {
          customer.healthBucket = 'at_risk';
          customer.isCoolingDown = true;
        }
      } else if (customer.ordersCount === 1) {
        const windowEnd = Math.max(12, Math.round(businessMedianCadence * 2));
        if (d <= 3) {
          customer.healthBucket = 'active';
          customer.isCoolingDown = false;
        } else if (d <= windowEnd) {
          customer.healthBucket = 'second_order';
          customer.isCoolingDown = false;
        } else {
          customer.healthBucket = 'at_risk';
          customer.isCoolingDown = true;
        }
      } else {
        customer.healthBucket = 'contact';
        customer.isCoolingDown = false;
      }

      const recentlyContacted = customer.daysSinceLastContact !== null && customer.daysSinceLastContact < 7;
      customer.needsActionToday =
        !recentlyContacted &&
        Boolean(
          customer.healthBucket === 'friction' ||
          customer.healthBucket === 'cooling' ||
          customer.healthBucket === 'second_order' ||
          (customer.daysUntilBirthday !== null && customer.daysUntilBirthday <= 7)
        );
    });

    return processedCustomers;
  }, [orders, dbCustomers, leads, authProfiles, stageOverrides, archivedKeys, crmProfiles, discardedSet]);

  const activeCustomers = useMemo(() => {
    return customers.filter(c => !c.isArchived);
  }, [customers]);

  const archivedCustomers = useMemo(() => {
    return customers.filter(c => c.isArchived);
  }, [customers]);

  const stats = useMemo(() => {
    const totalCustomers = activeCustomers.length;
    const frictionCustomers = activeCustomers.filter(c => c.segment === 'friccion').length;
    const activeClients = activeCustomers.filter(c => ['vip', 'frecuente', 'nuevo'].includes(c.segment)).length;
    const dormantCustomers = activeCustomers.filter(c => c.segment === 'dormido').length;
    const lostCustomers = activeCustomers.filter(c => c.segment === 'perdido').length;
    const totalLTV = activeCustomers.reduce((sum, c) => sum + c.ltv, 0);
    const buyersCount = activeCustomers.filter(c => c.ordersCount >= 1).length;
    const firstTimeCount = activeCustomers.filter(c => c.ordersCount === 1).length;
    const repeatCustomersCount = activeCustomers.filter(c => c.ordersCount >= 2).length;
    const coolingCount = activeCustomers.filter(c => c.isCoolingDown).length;
    const repeatRatePct = buyersCount > 0 ? Math.round((repeatCustomersCount / buyersCount) * 100) : 0;
    const toReactivateCount = activeCustomers.filter(c => c.needsActionToday).length;
    const totalFiadoDebt = activeCustomers.reduce((sum, c) => sum + Number(c.pendingDebt || 0), 0);
    const fiadoCustomersCount = activeCustomers.filter(c => Number(c.pendingDebt || 0) > 0).length;

    // Concentración Top 5 clientes
    const sortedByLtv = [...activeCustomers].sort((a, b) => (b.ltv || 0) - (a.ltv || 0));
    const top5Revenue = sortedByLtv.slice(0, 5).reduce((s, c) => s + Number(c.ltv || 0), 0);
    const top5SharePct = totalLTV > 0 ? Math.round((top5Revenue / totalLTV) * 100) : 0;

    // Patrón real de días y hora pico de pedidos entregados (para saber cuándo escribir)
    const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const dayCounts = [0, 0, 0, 0, 0, 0, 0];
    const hourCounts = {};
    let realCancelledRevenue = 0;
    let realCancelledCount = 0;

    (orders || []).forEach(o => {
      if (discardedSet.has(o.id)) return;
      const cancelReasonLower = String(o.cancellation_reason || '').toLowerCase();
      if (o.status === 'cancelled') {
        if (!/(prueba|test|descartad)/i.test(cancelReasonLower)) {
          realCancelledCount += 1;
          realCancelledRevenue += Number(o.total_amount || 0);
        }
        return;
      }
      if (!o.created_at) return;
      const d = new Date(o.created_at);
      if (Number.isNaN(d.getTime())) return;
      dayCounts[d.getDay()] += 1;
      const hr = d.getHours();
      hourCounts[hr] = (hourCounts[hr] || 0) + 1;
    });

    const topDays = dayCounts
      .map((count, idx) => ({ day: dayNames[idx], count }))
      .filter(x => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 2)
      .map(x => x.day);

    const peakHourEntry = Object.entries(hourCounts).sort((a, b) => b[1] - a[1])[0];
    const peakHourNum = peakHourEntry ? Number(peakHourEntry[0]) : 12;
    const fmtHour = (h) => {
      const normalized = ((h % 24) + 24) % 24;
      const suffix = normalized >= 12 ? 'PM' : 'AM';
      const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
      return `${h12}:00 ${suffix}`;
    };

    return {
      totalCustomers,
      frictionCustomers,
      activeCustomers: activeClients,
      dormantCustomers,
      lostCustomers,
      totalLTV,
      avgLTV: totalCustomers > 0 ? totalLTV / totalCustomers : 0,
      buyersCount,
      firstTimeCount,
      repeatCustomersCount,
      coolingCount,
      repeatRatePct,
      businessMedianCadence: activeCustomers[0]?.businessMedianCadence || 7,
      toReactivateCount,
      totalFiadoDebt,
      fiadoCustomersCount,
      top5Revenue,
      top5SharePct,
      realCancelledCount,
      realCancelledRevenue,
      peakPattern: {
        topDaysLabel: topDays.length > 0 ? topDays.join(' y ') : 'Lun a Vie',
        peakHourLabel: fmtHour(peakHourNum),
        writeBeforeLabel: fmtHour(Math.max(8, peakHourNum - 1)),
      },
    };
  }, [activeCustomers, orders, discardedSet]);

  return {
    customers: activeCustomers,
    allCustomers: customers,
    archivedCustomers,
    stats,
    loading,
    refresh: fetchData,
    updateCustomerStage,
    toggleArchiveCustomer,
    settleCustomerOrder,
    adjustCustomerOrder,
    updateCustomerProfile,
    logCustomerContact,
    createCustomer
  };
}
