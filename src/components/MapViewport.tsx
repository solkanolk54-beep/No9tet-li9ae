import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Building2, Crosshair, Globe, MapPin, Navigation, X } from 'lucide-react';
import type { EventItem, YouthHouse } from '../shared/types';
import { CATEGORY_MAP, formatArabicDateTime } from '../utils/categories';
import { buildGoogleMapsUrl, formatDistanceAr, roundCoord } from '../utils/geo';

interface MapViewportProps {
  center: { latitude: number; longitude: number };
  zoomRequest?: { latitude: number; longitude: number; zoom: number; seq: number } | null;
  fitAlgeriaSeq?: number;
  events: EventItem[];
  youthHouses: YouthHouse[];
  showYouthHouses: boolean;
  selectedEventId: string | null;
  selectedYouthHouseId: string | null;
  isPickingLocation: boolean;
  pickedCoords: { latitude: number; longitude: number } | null;
  onToggleYouthHouses: () => void;
  onFitAlgeria: () => void;
  onStartPickMode: () => void;
  onCancelPickMode: () => void;
  onPickedCoordsChange: (coords: { latitude: number; longitude: number }) => void;
  onConfirmPickedLocation: () => void;
  onSelectEvent: (event: EventItem) => void;
  onSelectYouthHouse: (house: YouthHouse) => void;
  onCreateAtYouthHouse: (house: YouthHouse) => void;
  onOpenEventPage: (slug: string) => void;
  onCenterToMyLocation: () => void;
}

function createCategoryMarkerIcon(color: string, isSelected: boolean): L.DivIcon {
  const size = isSelected ? 34 : 28;
  const ring = isSelected ? 'box-shadow: 0 0 0 4px rgba(194,65,12,0.28);' : '';
  return L.divIcon({
    className: 'nuqtat-pin-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 4],
    html: `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
      <svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,0.22));${ring}border-radius:9999px;">
        <path d="M16 2C10.48 2 6 6.48 6 12C6 19.25 14.55 27.6 15.46 28.47C15.76 28.76 16.24 28.76 16.54 28.47C17.45 27.6 26 19.25 26 12C26 6.48 21.52 2 16 2Z" fill="${color}" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="16" cy="12" r="4" fill="#FFFFFF"/>
      </svg>
    </div>`,
  });
}

function createYouthHouseMarkerIcon(isSelected: boolean): L.DivIcon {
  const size = isSelected ? 32 : 26;
  const ring = isSelected ? 'box-shadow: 0 0 0 4px rgba(30,58,138,0.28);' : '';
  return L.divIcon({
    className: 'nuqtat-pin-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:#1E3A8A;border:2px solid #FFFFFF;border-radius:8px;filter:drop-shadow(0 2px 5px rgba(0,0,0,0.25));${ring}">
      <svg width="${Math.round(size * 0.56)}" height="${Math.round(size * 0.56)}" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 10L12 3L21 10V20A1 1 0 0 1 20 21H4A1 1 0 0 1 3 20Z"/>
        <path d="M9 21V13H15V21"/>
      </svg>
    </div>`,
  });
}

function createPreviewPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'nuqtat-pin-wrapper',
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    html: `<div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;cursor:grab;">
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" style="filter:drop-shadow(0 6px 10px rgba(24,24,27,0.32));">
        <path d="M20 3C13.37 3 8 8.37 8 15C8 23.62 18.2 33.76 19.32 34.84C19.7 35.2 20.3 35.2 20.68 34.84C21.8 33.76 32 23.62 32 15C32 8.37 26.63 3 20 3Z" fill="#18181B" stroke="#FAF8F5" stroke-width="2.5"/>
        <circle cx="20" cy="15" r="5.5" fill="#EA580C"/>
      </svg>
    </div>`,
  });
}

export const MapViewport: React.FC<MapViewportProps> = ({
  center,
  zoomRequest,
  fitAlgeriaSeq,
  events,
  youthHouses,
  showYouthHouses,
  selectedEventId,
  selectedYouthHouseId,
  isPickingLocation,
  pickedCoords,
  onToggleYouthHouses,
  onFitAlgeria,
  onStartPickMode,
  onCancelPickMode,
  onPickedCoordsChange,
  onConfirmPickedLocation,
  onSelectEvent,
  onSelectYouthHouse,
  onCreateAtYouthHouse,
  onOpenEventPage,
  onCenterToMyLocation,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const eventLayerRef = useRef<L.LayerGroup | null>(null);
  const youthHouseLayerRef = useRef<L.LayerGroup | null>(null);
  const previewMarkerRef = useRef<L.Marker | null>(null);

  const isPickingRef = useRef(isPickingLocation);
  isPickingRef.current = isPickingLocation;

  const callbacksRef = useRef({
    onPickedCoordsChange,
    onSelectEvent,
    onSelectYouthHouse,
    onCreateAtYouthHouse,
    onOpenEventPage,
  });
  callbacksRef.current = {
    onPickedCoordsChange,
    onSelectEvent,
    onSelectYouthHouse,
    onCreateAtYouthHouse,
    onOpenEventPage,
  };

  // Mount Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.latitude, center.longitude],
      zoom: 12,
      zoomControl: false,
    });

    L.control.zoom({ position: 'topleft' }).addTo(map);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    youthHouseLayerRef.current = L.layerGroup().addTo(map);
    eventLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!isPickingRef.current) return;
      const lat = roundCoord(e.latlng.lat);
      const lng = roundCoord(e.latlng.lng);
      callbacksRef.current.onPickedCoordsChange({ latitude: lat, longitude: lng });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      eventLayerRef.current = null;
      youthHouseLayerRef.current = null;
      previewMarkerRef.current = null;
    };
  }, []);

  // Keep map center synced when user centers to geolocation
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.panTo([center.latitude, center.longitude], { animate: true });
  }, [center.latitude, center.longitude]);

  // Explicit zoom requests (e.g. jumping to a wilaya's Youth House)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !zoomRequest) return;
    map.setView([zoomRequest.latitude, zoomRequest.longitude], zoomRequest.zoom, { animate: true });
  }, [zoomRequest]);

  // Fit bounds across all 69 wilayas of Algeria
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitAlgeriaSeq) return;
    map.fitBounds(
      [
        [19.4, -8.3],
        [37.2, 9.8],
      ],
      { padding: [24, 24] }
    );
  }, [fitAlgeriaSeq]);

  // Render Youth House markers across Algeria
  useEffect(() => {
    const layer = youthHouseLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!showYouthHouses) return;

    for (const house of youthHouses) {
      const isSelected = house.id === selectedYouthHouseId;
      const marker = L.marker([house.latitude, house.longitude], {
        icon: createYouthHouseMarkerIcon(isSelected),
      });

      const popupRoot = document.createElement('div');
      popupRoot.className = 'min-w-[220px] space-y-1.5';

      const kickerEl = document.createElement('p');
      kickerEl.className = 'text-[11px] font-semibold text-[#1E3A8A]';
      kickerEl.textContent = `ولاية ${house.wilayaCode} · ${house.wilayaName}`;
      popupRoot.appendChild(kickerEl);

      const titleEl = document.createElement('h4');
      titleEl.className = 'text-sm font-bold text-[#18181B]';
      titleEl.textContent = house.name;
      popupRoot.appendChild(titleEl);

      const addrEl = document.createElement('p');
      addrEl.className = 'text-xs text-[#52525B]';
      addrEl.textContent = house.address;
      popupRoot.appendChild(addrEl);

      const actEl = document.createElement('p');
      actEl.className = 'text-[11px] text-[#71717A]';
      actEl.textContent = house.activities.join(' · ');
      popupRoot.appendChild(actEl);

      const actionsRow = document.createElement('div');
      actionsRow.className = 'mt-2 flex items-center gap-2';

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className =
        'flex-1 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF]';
      createBtn.textContent = 'أنشئ لقاءً هنا';
      createBtn.addEventListener('click', (evt) => {
        evt.stopPropagation();
        callbacksRef.current.onCreateAtYouthHouse(house);
      });
      actionsRow.appendChild(createBtn);

      const mapsLink = document.createElement('a');
      mapsLink.href = buildGoogleMapsUrl(house.latitude, house.longitude);
      mapsLink.target = '_blank';
      mapsLink.rel = 'noopener noreferrer';
      mapsLink.className =
        'rounded-lg border border-[#E4DFD5] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F1EDE6]';
      mapsLink.textContent = 'خرائط';
      actionsRow.appendChild(mapsLink);

      popupRoot.appendChild(actionsRow);

      marker.bindPopup(popupRoot);
      marker.on('click', (evt) => {
        L.DomEvent.stopPropagation(evt);
        callbacksRef.current.onSelectYouthHouse(house);
      });

      marker.addTo(layer);
    }
  }, [youthHouses, showYouthHouses, selectedYouthHouseId]);

  // Render event markers
  useEffect(() => {
    const layer = eventLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const ev of events) {
      const cat = CATEGORY_MAP[ev.category];
      const isSelected = ev.id === selectedEventId;
      const marker = L.marker([ev.latitude, ev.longitude], {
        icon: createCategoryMarkerIcon(cat?.pinColor || '#C2410C', isSelected),
      });

      const popupRoot = document.createElement('div');
      popupRoot.className = 'min-w-[200px] space-y-1.5';

      const titleEl = document.createElement('h4');
      titleEl.className = 'text-sm font-bold text-[#18181B]';
      titleEl.textContent = ev.title;
      popupRoot.appendChild(titleEl);

      const metaEl = document.createElement('p');
      metaEl.className = 'text-xs text-[#52525B]';
      const distText = ev.distanceKm !== undefined ? ` · ${formatDistanceAr(ev.distanceKm)}` : '';
      const capText = ev.maxAttendees ? `${ev.goingCount}/${ev.maxAttendees}` : `${ev.goingCount} مشارك`;
      metaEl.textContent = `${cat?.label || ''} · ${capText}${distText}`;
      popupRoot.appendChild(metaEl);

      const timeEl = document.createElement('p');
      timeEl.className = 'text-xs text-[#71717A]';
      timeEl.textContent = formatArabicDateTime(ev.startsAt);
      popupRoot.appendChild(timeEl);

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className =
        'mt-2 w-full rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#9A3412]';
      openBtn.textContent = 'عرض التفاصيل والانضمام';
      openBtn.addEventListener('click', (evt) => {
        evt.stopPropagation();
        callbacksRef.current.onOpenEventPage(ev.slug);
      });
      popupRoot.appendChild(openBtn);

      marker.bindPopup(popupRoot);
      marker.on('click', (evt) => {
        L.DomEvent.stopPropagation(evt);
        callbacksRef.current.onSelectEvent(ev);
      });

      marker.addTo(layer);
    }
  }, [events, selectedEventId]);

  // Render draggable preview pin when in pick mode or when coords are picked
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!isPickingLocation) {
      if (previewMarkerRef.current) {
        previewMarkerRef.current.remove();
        previewMarkerRef.current = null;
      }
      return;
    }

    const targetCoords = pickedCoords || center;
    if (!previewMarkerRef.current) {
      const marker = L.marker([targetCoords.latitude, targetCoords.longitude], {
        draggable: true,
        icon: createPreviewPinIcon(),
        zIndexOffset: 1000,
      }).addTo(map);

      marker.on('click', (evt) => {
        L.DomEvent.stopPropagation(evt);
      });

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        callbacksRef.current.onPickedCoordsChange({
          latitude: roundCoord(pos.lat),
          longitude: roundCoord(pos.lng),
        });
      });

      previewMarkerRef.current = marker;
    } else {
      previewMarkerRef.current.setLatLng([targetCoords.latitude, targetCoords.longitude]);
    }
  }, [isPickingLocation, pickedCoords, center]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-[#E4DFD5] bg-[#F3EFE8]">
      <div
        ref={containerRef}
        data-testid="leaflet-map"
        className={`h-full w-full ${isPickingLocation ? 'cursor-crosshair' : ''}`}
        aria-label="خريطة نقاط اللقاء التفاعلية"
      />

      {/* Top-right floating map controls */}
      <div className="pointer-events-none absolute top-3 right-3 z-[500] flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={isPickingLocation ? onCancelPickMode : onStartPickMode}
          className={`pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-md transition-colors whitespace-nowrap ${
            isPickingLocation
              ? 'bg-[#18181B] text-white hover:bg-[#27272A]'
              : 'border border-[#E4DFD5] bg-white/95 text-[#18181B] backdrop-blur-md hover:bg-[#FAF8F5]'
          }`}
        >
          {isPickingLocation ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              <span>إلغاء تحديد الموقع</span>
            </>
          ) : (
            <>
              <Crosshair className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
              <span>تحديد موقع على الخريطة</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleYouthHouses}
          aria-pressed={showYouthHouses}
          className={`pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold shadow-md transition-colors whitespace-nowrap ${
            showYouthHouses
              ? 'bg-[#1E3A8A] text-white hover:bg-[#1E40AF]'
              : 'border border-[#E4DFD5] bg-white/95 text-[#18181B] backdrop-blur-md hover:bg-[#FAF8F5]'
          }`}
        >
          <Building2 className="h-4 w-4" aria-hidden="true" />
          <span>دور الشباب ({youthHouses.length})</span>
        </button>

        <button
          type="button"
          onClick={onFitAlgeria}
          aria-label="عرض كامل القطر الجزائري"
          className="pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E4DFD5] bg-white/95 px-3 py-2 text-xs font-medium text-[#18181B] shadow-md backdrop-blur-md hover:bg-[#FAF8F5] whitespace-nowrap"
        >
          <Globe className="h-4 w-4 text-[#1E3A8A]" aria-hidden="true" />
          <span className="hidden sm:inline">كل الجزائر</span>
        </button>

        <button
          type="button"
          onClick={onCenterToMyLocation}
          aria-label="الانتقال إلى موقعي الحالي"
          className="pointer-events-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E4DFD5] bg-white/95 px-3 text-xs font-medium text-[#18181B] shadow-md backdrop-blur-md hover:bg-[#FAF8F5]"
        >
          <Navigation className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
        </button>
      </div>

      {/* Bottom floating coordinate confirmation bar during pick mode */}
      {isPickingLocation && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[500] flex justify-center">
          <div className="pointer-events-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4DFD5] bg-white/95 p-3.5 shadow-lg backdrop-blur-md">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[#18181B]">
                انقر على الخريطة أو اسحب الدبوس الأسود لتحديد المكان بدقة
              </p>
              <p className="flex items-center gap-1.5 text-xs text-[#52525B]">
                <MapPin className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
                <span className="font-mono tabular-nums" dir="ltr" data-testid="picked-coords-readout">
                  {(pickedCoords?.latitude ?? center.latitude).toFixed(6)},{' '}
                  {(pickedCoords?.longitude ?? center.longitude).toFixed(6)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onConfirmPickedLocation}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412] whitespace-nowrap"
            >
              إنشاء نقطة هنا
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
