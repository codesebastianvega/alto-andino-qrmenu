import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify-icon/react';
import { useGooglePlaces } from '@/hooks/useGooglePlaces';
import { calculateDynamicDeliveryFee } from '@/utils/geoDistance';
import { checkDeliveryCoverage, deliveryCoverageLimitMeters, estimateDistanceMeters, hasActiveDeliveryRules, quoteDeliveryFromPins, validCoordinates } from '@/utils/deliveryPricing';
import { formatCOP } from '@/utils/money';
import CustomerRouteMap from '@/components/maps/CustomerRouteMap';

export default function AddressInputWithMap({ value, onChange, onLocationSelect, currentLocation, orderSubtotal = 0, freeDeliveryPromo = null, initialCoords = null, placeholder = 'Dirección de entrega' }) {
  const inputRef = useRef(null);
  const callbackRef = useRef(onLocationSelect);
  callbackRef.current = onLocationSelect;
  const requestRef = useRef(0);
  const [userCoords, setUserCoords] = useState(() => validCoordinates(initialCoords) ? initialCoords : null);
  const [gpsVerified, setGpsVerified] = useState(() => validCoordinates(initialCoords));
  const [selection, setSelection] = useState(() => validCoordinates(initialCoords) ? { coords: initialCoords, address: value } : null);
  const [detectedAddressHint, setDetectedAddressHint] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState(null);
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [openPinModal, setOpenPinModal] = useState(false);
  const { isLoaded: isGoogleLoaded, attachAutocomplete } = useGooglePlaces();
  const activeRules = hasActiveDeliveryRules(currentLocation);
  const origin = { lat: currentLocation?.latitude, lng: currentLocation?.longitude };
  const hasOrigin = validCoordinates(origin);

  // Only consider coordinates confirmed when GPS (or Google Places) was actually captured
  const confirmedCoords = useMemo(() => {
    if (!gpsVerified || !selection?.coords || !validCoordinates(selection.coords)) return null;
    return selection.coords;
  }, [gpsVerified, selection?.coords?.lat, selection?.coords?.lng]);

  const distanceM = estimateDistanceMeters(origin, confirmedCoords);
  const distanceKm = distanceM == null ? null : distanceM / 1000;

  useEffect(() => {
    if (validCoordinates(initialCoords)) {
      setUserCoords(initialCoords);
      setGpsVerified(true);
      setSelection({ coords: initialCoords, address: value });
    }
  }, [initialCoords?.lat, initialCoords?.lng]);

  useEffect(() => { requestRef.current += 1; }, [currentLocation?.id]);
  useEffect(() => () => { requestRef.current += 1; }, []);

  const details = useMemo(() => {
    if (!confirmedCoords) {
      return {
        status: 'needs_gps',
        ready: false,
        isCovered: false,
        fee: null,
        message: 'Primero activa tu GPS para validar tu ubicación y calcular el domicilio exacto.'
      };
    }
    const coverage = checkDeliveryCoverage(currentLocation, confirmedCoords);
    if (!coverage.ready) return coverage;
    const result = activeRules ? quoteDeliveryFromPins(currentLocation, confirmedCoords, orderSubtotal)
      : { ...calculateDynamicDeliveryFee({ distanceKm, maxRadiusKm: deliveryCoverageLimitMeters(currentLocation) / 1000, baseDistanceKm: currentLocation.base_delivery_distance_km ?? 3, baseFee: currentLocation.delivery_fee ?? 0, extraKmFee: currentLocation.extra_km_fee ?? 1000, freeDeliveryThreshold: currentLocation.free_delivery_threshold ?? 0, orderSubtotal }), ready: true };
    if (result.ready && result.isCovered && freeDeliveryPromo && (!freeDeliveryPromo.min_order_amount || orderSubtotal >= Number(freeDeliveryPromo.min_order_amount))) {
      return { ...result, fee: 0, isFree: true, isPromoFree: true, message: `Domicilio gratis por ${freeDeliveryPromo.name}` };
    }
    return result;
  }, [activeRules, currentLocation, confirmedCoords?.lat, confirmedCoords?.lng, distanceM, orderSubtotal, freeDeliveryPromo]);

  useEffect(() => {
    callbackRef.current?.({
      address: value,
      locationId: currentLocation?.id,
      coords: confirmedCoords,
      distanceKm,
      ready: details.ready,
      isCovered: details.isCovered,
      fee: details.fee,
      feeDetails: details,
      googleMapsUrl: confirmedCoords ? `https://www.google.com/maps?q=${confirmedCoords.lat},${confirmedCoords.lng}` : null
    });
  }, [value, currentLocation?.id, confirmedCoords?.lat, confirmedCoords?.lng, distanceKm, details]);

  const syncPin = async (lat, lng, replaceAddress = false, fromGps = false) => {
    const coords = { lat: Number(lat), lng: Number(lng) };
    if (!validCoordinates(coords)) return;
    setUserCoords(coords);
    if (fromGps) setGpsVerified(true);
    setSelection({ coords, address: value });
    setGeoError(null);
    const request = ++requestRef.current;
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, { headers: { 'Accept-Language': 'es' } });
      const data = res.ok ? await res.json() : null;
      if (request !== requestRef.current) return;
      const address = data?.display_name?.split(',').slice(0, 4).join(', ') || `Ubicación GPS (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`;
      setDetectedAddressHint(address);
      if (replaceAddress || !value?.trim()) {
        setSelection({ coords, address });
        onChange(address);
      }
    } catch {
      if (request !== requestRef.current) return;
      const fallback = `Ubicación GPS (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`;
      setDetectedAddressHint(fallback);
      if (replaceAddress || !value?.trim()) {
        setSelection({ coords, address: fallback });
        onChange(fallback);
      }
    }
  };

  useEffect(() => {
    if (!isGoogleLoaded || !inputRef.current) return;
    attachAutocomplete(inputRef.current, place => {
      const coords = { lat: place.lat, lng: place.lng };
      if (!validCoordinates(coords)) return;
      requestRef.current += 1;
      setUserCoords(coords);
      setGpsVerified(true);
      setSelection({ coords, address: place.address });
      setDetectedAddressHint(place.address);
      onChange(place.address);
    });
  }, [isGoogleLoaded, attachAutocomplete]);

  const useGPS = () => {
    if (!navigator.geolocation) {
      setGeoError('Tu navegador no soporta GPS. Ábrelo desde tu celular con la ubicación activada para pedir a domicilio.');
      return;
    }
    setIsLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      async pos => {
        await syncPin(pos.coords.latitude, pos.coords.longitude, !value?.trim(), true);
        setIsLocating(false);
        setShowMiniMap(true);
      },
      (err) => {
        const msg = err?.code === 1
          ? 'Permiso de ubicación denegado. Activa el GPS y permite la ubicación en tu navegador para poder validar tu domicilio.'
          : 'No pudimos obtener tu señal GPS. Verifica que la ubicación del teléfono esté encendida e intenta de nuevo.';
        setGeoError(msg);
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const sedeCoords = hasOrigin ? [Number(origin.lat), Number(origin.lng)] : null;
  const mapCoords = userCoords ? [Number(userCoords.lat), Number(userCoords.lng)] : null;

  return <div className="flex flex-col gap-2">
    {/* Paso 1: Activar GPS obligatorio antes de validar */}
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        disabled={isLocating}
        onClick={useGPS}
        className={`flex-1 min-w-[180px] px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
          gpsVerified
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
        }`}
      >
        <Icon icon="solar:gps-bold" className="text-base shrink-0" />
        <span>{isLocating ? 'Obteniendo tu GPS…' : gpsVerified ? 'Actualizar mi GPS' : '1. Activar mi GPS (Obligatorio)'}</span>
      </button>

      {gpsVerified && (
        <button
          type="button"
          onClick={() => { setShowMiniMap(true); setOpenPinModal(true); }}
          className="px-3.5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer active:scale-[0.98]"
        >
          Ajustar pin en mapa
        </button>
      )}
    </div>

    <input
      ref={inputRef}
      type="text"
      aria-label="Dirección de entrega"
      value={value}
      onChange={e => {
        const nextVal = e.target.value;
        requestRef.current += 1;
        // Preserve verified GPS pin when user refines their written address (e.g. adding conjunto/barrio)
        if (gpsVerified && userCoords) {
          setSelection({ coords: userCoords, address: nextVal });
        } else {
          setSelection(null);
        }
        onChange(nextVal);
      }}
      placeholder={gpsVerified ? placeholder : 'Dirección (ej: Cra 32 # 7-01, Conjunto Armonía)'}
      className="w-full p-3 text-xs sm:text-sm font-semibold text-neutral-800 bg-white border border-stone-300 rounded-xl"
    />

    {detectedAddressHint && detectedAddressHint !== value && (
      <p className="text-[11px] text-neutral-500 leading-tight px-1">
        📍 Referencia GPS: {detectedAddressHint}
      </p>
    )}

    {geoError && <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">{geoError}</p>}

    {confirmedCoords && (
      <p className="text-xs font-semibold text-emerald-800">
        ✓ Ubicación GPS confirmada{distanceKm == null ? '' : ` · Distancia estimada: ${distanceKm.toFixed(2)} km`}
      </p>
    )}

    <div role="status" className={`rounded-xl border p-3 text-xs ${details.ready ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
      <p className="font-bold">{details.ready ? `Domicilio: ${details.fee === 0 ? 'Gratis' : formatCOP(details.fee)}` : 'Domicilio por validar'}</p>
      <p className="mt-1">{details.message}{details.ready ? ' Distancia aproximada desde tu GPS.' : ''}</p>
    </div>

    {gpsVerified && mapCoords && showMiniMap && <>
      <button type="button" onClick={() => setShowMiniMap(false)} className="self-start text-xs text-neutral-600">Ocultar mapa</button>
      <CustomerRouteMap
        sedeCoords={sedeCoords}
        customerCoords={mapCoords}
        isCovered={details.isCovered}
        radiusKm={Number.isFinite(deliveryCoverageLimitMeters(currentLocation)) ? deliveryCoverageLimitMeters(currentLocation) / 1250 : 0}
        distanceKm={distanceKm == null ? null : Number(distanceKm.toFixed(2))}
        externalModalOpen={openPinModal}
        onExternalModalClose={() => setOpenPinModal(false)}
        onCoordsChange={coords => syncPin(coords.lat, coords.lng, false, true)}
        onConfirmPoint={coords => syncPin(coords.lat, coords.lng, false, true)}
      />
    </>}
  </div>;
}
