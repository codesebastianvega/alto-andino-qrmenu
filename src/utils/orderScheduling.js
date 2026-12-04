export function colombiaDateTime(now = Date.now()) {
  return new Date(now - 5 * 3600000).toISOString().slice(0, 16);
}

export function scheduledOrderTimestamp(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value || '')) return null;
  const date = new Date(`${value}:00-05:00`);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

// Evaluate the requested service time in Colombia, independently of browser timezone.
export function scheduledServiceError(value, { hours = [], locationId, products = [], now = Date.now() } = {}) {
  const timestamp = scheduledOrderTimestamp(value);
  if (!timestamp || Date.parse(timestamp) <= now) return 'Elige una fecha y hora futura para tu pedido.';
  const local = new Date(Date.parse(timestamp) - 5 * 3600000);
  const day = local.getUTCDay(), minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const minutes = text => { const [h,m] = String(text).split(':').map(Number); return h * 60 + m; };
  const effectiveHours = hours.filter(h => !h.location_id || h.location_id === locationId);
  const dayHours = d => effectiveHours.find(h => h.day_of_week === d && h.location_id === locationId) || effectiveHours.find(h => h.day_of_week === d && !h.location_id);
  if (effectiveHours.length) {
    const today = dayHours(day), previous = dayHours((day+6)%7);
    const inShift = (row, carry = false) => {
      if (!row || row.is_closed) return false;
      const from = minutes(row.open_time || '00:00'), to = minutes(row.close_time || '23:59');
      return carry ? to < from && minute < to : to < from ? minute >= from : minute >= from && minute < to;
    };
    if (!inShift(today) && !inShift(previous,true)) return 'Elige una hora dentro del horario de atención de la sede.';
  }
  for (const product of products) {
    const info = product?.schedule_info;
    if (!info) continue;
    const from = info.available_from ? minutes(info.available_from) : null;
    const to = info.available_to ? minutes(info.available_to) : null;
    const validDay = !info.allowedDays?.length || info.allowedDays.includes(day);
    const validTime = from !== null && to !== null ? (from < to ? minute >= from && minute <= to : minute >= from || minute <= to) : (from === null || minute >= from) && (to === null || minute <= to);
    if (!validDay || !validTime) return `${product.name || 'Un plato'} no está disponible en esa fecha y hora. Elige otro horario.`;
  }
  return '';
}

export function scheduledServiceSlots(options = {}) {
  const now = options.now ?? Date.now(), slots = [];
  const start = Math.ceil((now + 15 * 60000) / (30 * 60000)) * 30 * 60000;
  for (let t = start; t < start + 8 * 86400000 && slots.length < 5; t += 30 * 60000) {
    const value = colombiaDateTime(t);
    if (!scheduledServiceError(value,{...options,now})) slots.push({ value, label: new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',weekday:'short',hour:'numeric',minute:'2-digit'}).format(t) });
  }
  return slots;
}
