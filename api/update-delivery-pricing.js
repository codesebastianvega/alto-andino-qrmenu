import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://gqjfjtzsdpslwffbqqyw.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY);
    const locationId = '48be7326-6355-481b-b334-b7edc4b82e6f';

    const radiusKm = Number(req.query?.radius_km ?? 6);
    const baseFee = Number(req.query?.base_fee ?? 5000);
    const baseDistanceKm = Number(req.query?.base_distance_km ?? 2);
    const extraKmFee = Number(req.query?.extra_km_fee ?? 2000);
    const freeDistanceM = Number(req.query?.free_distance_m ?? 0);

    const payload = {
      delivery_radius_km: radiusKm,
      delivery_fee: baseFee,
      base_delivery_distance_km: baseDistanceKm,
      extra_km_fee: extraKmFee,
      delivery_pricing_rules: {
        version: 2,
        enabled: true,
        freeDistanceM,
        baseDistanceM: Math.round(baseDistanceKm * 1000),
        baseFee,
        extraKmFee,
        extraKmMode: 'started',
        maxDistanceM: Math.round(radiusKm * 1000)
      },
      updated_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from('locations')
      .update(payload)
      .eq('id', locationId)
      .select('id, name, delivery_radius_km, delivery_fee, base_delivery_distance_km, extra_km_fee, delivery_pricing_rules')
      .single();

    if (error) throw error;

    return res.status(200).json({
      success: true,
      hasServiceKey: Boolean(SUPABASE_SERVICE_KEY),
      location: data,
      message: `Cobertura ampliada a ${radiusKm} km con tarifa progresiva: $${baseFee.toLocaleString('es-CO')} hasta ${baseDistanceKm} km + $${extraKmFee.toLocaleString('es-CO')}/km adicional.`
    });
  } catch (err) {
    console.error('Error updating delivery pricing:', err);
    return res.status(500).json({ error: err.message });
  }
}
