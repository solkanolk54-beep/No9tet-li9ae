import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Building2,
  Calendar,
  Clock,
  Crosshair,
  ExternalLink,
  Globe,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  Plus,
  RefreshCw,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { MeetupFormat, MeetupItem, VenueType, YouthHouse } from '../shared/types';
import {
  formatArabicDateTime,
  formatDurationAr,
  MEETUP_FORMAT_MAP,
  VIBE_MAP,
} from '../utils/categories';
import {
  buildGoogleMapsUrl,
  formatDistanceAr,
  haversineDistanceKm,
  roundCoord,
} from '../utils/geo';
import { clusterPointsByZoom, shouldShowSearchAreaButton } from '../utils/mapCluster';

type MapTheme = 'modern' | 'dark' | 'classic';

interface MapViewportProps {
  center: { latitude: number; longitude: number };
  radiusKm?: number;
  showRadiusCircle?: boolean;
  zoomRequest?: { latitude: number; longitude: number; zoom: number; seq: number } | null;
  fitAlgeriaSeq?: number;
  events: MeetupItem[];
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
  onSelectEvent: (event: MeetupItem | null) => void;
  onSelectYouthHouse: (house: YouthHouse | null) => void;
  onCreateAtYouthHouse: (house: YouthHouse) => void;
  onOpenEventPage: (slug: string) => void;
  onCenterToMyLocation: () => void;
  onSearchArea?: (coords: { latitude: number; longitude: number }) => void;
}

const iconCache = new Map<string, L.DivIcon>();

function getFormatSymbolSvg(formatType: MeetupFormat, venueType: VenueType): string {
  switch (formatType) {
    case 'coffee_focus':
    case 'evening_coffee':
      return `<path d="M11.5 10H18.5V13.2C18.5 14.9 17.1 16 15 16C12.9 16 11.5 14.9 11.5 13.2V10Z" fill="#FFFFFF"/><path d="M18.5 10.8H19.8C20.5 10.8 21 11.3 21 12C21 12.7 20.5 13.2 19.8 13.2H18.5" stroke="#FFFFFF" stroke-width="1.5"/>`;
    case 'tech_talk':
      return `<path d="M13.8 10L11 12.6L13.8 15.2M18.2 10L21 12.6L18.2 15.2M16.8 9.5L15.2 15.8" stroke="#FFFFFF" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'build_dev':
      return `<rect x="11.5" y="9.5" width="4" height="4" rx="0.8" fill="#FFFFFF"/><rect x="16.5" y="9.5" width="4" height="4" rx="0.8" fill="#FBBF24"/><rect x="14" y="13.8" width="4" height="3.2" rx="0.8" fill="#FFFFFF"/>`;
    case 'idea_to_step':
      return `<path d="M16 8.5L17.4 11.5L20.6 12L18.2 14.2L18.8 17.3L16 15.7L13.2 17.3L13.8 14.2L11.4 12L14.6 11.5Z" fill="#FFFFFF"/>`;
    case 'memory_place':
      return `<path d="M11 10.5L16 7.5L21 10.5M12.5 11.5V15.5M16 11.5V15.5M19.5 11.5V15.5M11 16H21" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round"/>`;
    case 'sports_activity':
      return `<path d="M10.5 13H13L14.6 9.5L17 15.5L18.8 12H21.5" stroke="#FFFFFF" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
    default:
      if (venueType === 'youth_center') {
        return `<path d="M12 10.5L16 7.5L20 10.5V15.5H12V10.5Z" fill="#FFFFFF"/>`;
      }
      return `<circle cx="16" cy="12" r="4" fill="#FFFFFF"/>`;
  }
}

function createMeetupPinIcon(
  formatType: MeetupFormat,
  venueType: VenueType,
  isSelected: boolean
): L.DivIcon {
  const formatMeta = MEETUP_FORMAT_MAP[formatType] || MEETUP_FORMAT_MAP.coffee_focus;
  const key = `mtp:${formatType}:${venueType}:${isSelected ? '1' : '0'}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const size = isSelected ? 38 : 32;
  const ring = isSelected ? 'box-shadow: 0 0 0 5px rgba(251,191,36,0.45);' : '';
  const icon = L.divIcon({
    className: 'nuqtat-pin-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 4],
    html: `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
      <svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" style="filter:drop-shadow(0 3px 6px rgba(2,44,34,0.28));${ring}border-radius:9999px;">
        <path d="M16 2C10.48 2 6 6.48 6 12C6 19.25 14.55 27.6 15.46 28.47C15.76 28.76 16.24 28.76 16.54 28.47C17.45 27.6 26 19.25 26 12C26 6.48 21.52 2 16 2Z" fill="${formatMeta.pinColor}" stroke="#FFFFFF" stroke-width="2"/>
        ${getFormatSymbolSvg(formatType, venueType)}
      </svg>
    </div>`,
  });
  iconCache.set(key, icon);
  return icon;
}

function createYouthHouseMarkerIcon(isSelected: boolean): L.DivIcon {
  const key = `yh:${isSelected ? '1' : '0'}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const size = isSelected ? 34 : 28;
  const ring = isSelected ? 'box-shadow: 0 0 0 5px rgba(251,191,36,0.45);' : '';
  const icon = L.divIcon({
    className: 'nuqtat-pin-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:#022C22;border:2px solid #FBBF24;border-radius:9px;filter:drop-shadow(0 3px 6px rgba(2,44,34,0.26));${ring}">
      <svg width="${Math.round(size * 0.56)}" height="${Math.round(size * 0.56)}" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 10L12 3L21 10V20A1 1 0 0 1 20 21H4A1 1 0 0 1 3 20Z"/>
        <path d="M9 21V13H15V21"/>
      </svg>
    </div>`,
  });
  iconCache.set(key, icon);
  return icon;
}

function createClusterMarkerIcon(count: number): L.DivIcon {
  const key = `cluster:${count}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const size = count >= 15 ? 42 : count >= 6 ? 38 : 34;
  const icon = L.divIcon({
    className: 'nuqtat-pin-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="nuqtat-cluster-badge" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;border-radius:9999px;background:linear-gradient(135deg,#022C22,#064E3B);border:2.5px solid #FBBF24;color:#FFFFFF;font-family:var(--font-mono);font-size:12px;font-weight:700;box-shadow:0 6px 14px rgba(2,44,34,0.36);cursor:pointer;">${count}</div>`,
  });
  iconCache.set(key, icon);
  return icon;
}

function createPreviewPinIcon(): L.DivIcon {
  const cached = iconCache.get('preview');
  if (cached) return cached;

  const icon = L.divIcon({
    className: 'nuqtat-pin-wrapper',
    iconSize: [42, 42],
    iconAnchor: [21, 42],
    html: `<div style="width:42px;height:42px;display:flex;align-items:center;justify-content:center;cursor:grab;">
      <svg width="42" height="42" viewBox="0 0 40 40" fill="none" style="filter:drop-shadow(0 6px 10px rgba(2,44,34,0.34));">
        <path d="M20 3C13.37 3 8 8.37 8 15C8 23.62 18.2 33.76 19.32 34.84C19.7 35.2 20.3 35.2 20.68 34.84C21.8 33.76 32 23.62 32 15C32 8.37 26.63 3 20 3Z" fill="#022C22" stroke="#F5F5F4" stroke-width="2.5"/>
        <circle cx="20" cy="15" r="5.5" fill="#FBBF24"/>
      </svg>
    </div>`,
  });
  iconCache.set('preview', icon);
  return icon;
}

const MapViewportInner: React.FC<MapViewportProps> = ({
  center,
  radiusKm = 50,
  showRadiusCircle = true,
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
  onSearchArea,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const eventLayerRef = useRef<L.LayerGroup | null>(null);
  const youthHouseLayerRef = useRef<L.LayerGroup | null>(null);
  const previewMarkerRef = useRef<L.Marker | null>(null);

  const eventMarkersRef = useRef<
    Map<
      string,
      { marker: L.Marker; selected: boolean; formatType: MeetupFormat; venueType: VenueType }
    >
  >(new Map());
  const youthMarkersRef = useRef<Map<string, { marker: L.Marker; selected: boolean; count?: number }>>(
    new Map()
  );

  const [mapZoom, setMapZoom] = useState(13);
  const [viewportCenter, setViewportCenter] = useState(center);
  const [mapTheme, setMapTheme] = useState<MapTheme>('modern');
  const [isExpanded, setIsExpanded] = useState(false);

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

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const canvasRenderer = L.canvas({ padding: 0.4 });
    canvasRendererRef.current = canvasRenderer;

    const map = L.map(containerRef.current, {
      center: [center.latitude, center.longitude],
      zoom: 13,
      zoomControl: false,
      preferCanvas: true,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
      wheelDebounceTime: 25,
      wheelPxPerZoomLevel: 80,
      inertiaDeceleration: 2800,
    });

    L.control.zoom({ position: 'topleft' }).addTo(map);
    L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      updateWhenIdle: false,
      updateWhenZooming: false,
      keepBuffer: 4,
    }).addTo(map);

    youthHouseLayerRef.current = L.layerGroup().addTo(map);
    eventLayerRef.current = L.layerGroup().addTo(map);

    let rafId = 0;
    const syncViewportState = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const z = map.getZoom();
        const c = map.getCenter();
        setMapZoom(z);
        setViewportCenter({
          latitude: roundCoord(c.lat),
          longitude: roundCoord(c.lng),
        });
      });
    };

    map.on('zoomend moveend', syncViewportState);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!isPickingRef.current) {
        callbacksRef.current.onSelectEvent(null);
        callbacksRef.current.onSelectYouthHouse(null);
        return;
      }
      const lat = roundCoord(e.latlng.lat);
      const lng = roundCoord(e.latlng.lng);
      callbacksRef.current.onPickedCoordsChange({ latitude: lat, longitude: lng });
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        map.invalidateSize({ animate: false });
      });
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      eventMarkersRef.current.clear();
      youthMarkersRef.current.clear();
      radiusCircleRef.current = null;
      map.remove();
      mapRef.current = null;
      eventLayerRef.current = null;
      youthHouseLayerRef.current = null;
      previewMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded]);

  const prevCenterRef = useRef(center);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const prev = prevCenterRef.current;
    if (
      Math.abs(prev.latitude - center.latitude) < 0.0001 &&
      Math.abs(prev.longitude - center.longitude) < 0.0001
    ) {
      return;
    }
    prevCenterRef.current = center;
    map.flyTo([center.latitude, center.longitude], Math.max(map.getZoom(), 12), {
      duration: 0.6,
      easeLinearity: 0.25,
    });
  }, [center.latitude, center.longitude]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !zoomRequest) return;
    map.flyTo([zoomRequest.latitude, zoomRequest.longitude], zoomRequest.zoom, {
      duration: 0.65,
      easeLinearity: 0.25,
    });
  }, [zoomRequest]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitAlgeriaSeq) return;
    map.flyToBounds(
      [
        [19.4, -8.3],
        [37.2, 9.8],
      ],
      { padding: [26, 26], duration: 0.7 }
    );
  }, [fitAlgeriaSeq]);

  useEffect(() => {
    const map = mapRef.current;
    const renderer = canvasRendererRef.current;
    if (!map || !renderer) return;

    if (!showRadiusCircle) {
      if (radiusCircleRef.current) {
        radiusCircleRef.current.remove();
        radiusCircleRef.current = null;
      }
      return;
    }

    if (!radiusCircleRef.current) {
      radiusCircleRef.current = L.circle([center.latitude, center.longitude], {
        radius: radiusKm * 1000,
        renderer,
        color: '#064E3B',
        weight: 1.5,
        opacity: 0.35,
        dashArray: '6 6',
        fillColor: '#064E3B',
        fillOpacity: 0.04,
        interactive: false,
      }).addTo(map);
    } else {
      radiusCircleRef.current.setLatLng([center.latitude, center.longitude]);
      radiusCircleRef.current.setRadius(radiusKm * 1000);
    }
  }, [center.latitude, center.longitude, radiusKm, showRadiusCircle]);

  const youthClusterNodes = useMemo(
    () => (showYouthHouses ? clusterPointsByZoom(youthHouses, mapZoom, { minClusterZoom: 9, gridPx: 44 }) : []),
    [showYouthHouses, youthHouses, mapZoom]
  );

  useEffect(() => {
    const layer = youthHouseLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    const registry = youthMarkersRef.current;
    const nextKeys = new Set<string>();

    for (const node of youthClusterNodes) {
      if (node.type === 'cluster') {
        const key = node.id;
        nextKeys.add(key);
        const existing = registry.get(key);
        if (!existing || existing.count !== node.count) {
          if (existing) existing.marker.remove();
          const marker = L.marker([node.latitude, node.longitude], {
            icon: createClusterMarkerIcon(node.count),
            title: `تجمع ${node.count} دار شباب — انقر للتقريب`,
          });
          marker.on('click', (evt) => {
            L.DomEvent.stopPropagation(evt);
            map.flyToBounds(node.bounds, { padding: [48, 48], maxZoom: 11, duration: 0.55 });
          });
          marker.addTo(layer);
          registry.set(key, { marker, selected: false, count: node.count });
        }
      } else {
        const house = node.item;
        const key = house.id;
        nextKeys.add(key);
        const isSelected = house.id === selectedYouthHouseId;
        const existing = registry.get(key);

        if (!existing) {
          const marker = L.marker([house.latitude, house.longitude], {
            icon: createYouthHouseMarkerIcon(isSelected),
            title: `${house.name} (${house.wilayaName})`,
          });
          marker.on('click', (evt) => {
            L.DomEvent.stopPropagation(evt);
            callbacksRef.current.onSelectYouthHouse(house);
          });
          marker.addTo(layer);
          registry.set(key, { marker, selected: isSelected });
        } else if (existing.selected !== isSelected) {
          existing.marker.setIcon(createYouthHouseMarkerIcon(isSelected));
          existing.selected = isSelected;
        }
      }
    }

    for (const [key, entry] of registry.entries()) {
      if (!nextKeys.has(key)) {
        entry.marker.remove();
        registry.delete(key);
      }
    }
  }, [youthClusterNodes, selectedYouthHouseId]);

  useEffect(() => {
    const layer = eventLayerRef.current;
    if (!layer) return;

    const registry = eventMarkersRef.current;
    const nextKeys = new Set<string>();

    for (const ev of events) {
      nextKeys.add(ev.id);
      const fType: MeetupFormat = ev.formatType || 'coffee_focus';
      const vType: VenueType = ev.venueType || 'cafe';
      const isSelected = ev.id === selectedEventId;
      const existing = registry.get(ev.id);

      if (!existing) {
        const marker = L.marker([ev.latitude, ev.longitude], {
          icon: createMeetupPinIcon(fType, vType, isSelected),
          title: ev.singleTopic,
          zIndexOffset: 250,
        });
        marker.on('click', (evt) => {
          L.DomEvent.stopPropagation(evt);
          callbacksRef.current.onSelectEvent(ev);
        });
        marker.addTo(layer);
        registry.set(ev.id, {
          marker,
          selected: isSelected,
          formatType: fType,
          venueType: vType,
        });
      } else {
        existing.marker.setLatLng([ev.latitude, ev.longitude]);
        if (
          existing.selected !== isSelected ||
          existing.formatType !== fType ||
          existing.venueType !== vType
        ) {
          existing.marker.setIcon(createMeetupPinIcon(fType, vType, isSelected));
          existing.selected = isSelected;
          existing.formatType = fType;
          existing.venueType = vType;
        }
      }
    }

    for (const [key, entry] of registry.entries()) {
      if (!nextKeys.has(key)) {
        entry.marker.remove();
        registry.delete(key);
      }
    }
  }, [events, selectedEventId]);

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

  const cycleTheme = useCallback(() => {
    setMapTheme((prev) => (prev === 'modern' ? 'dark' : prev === 'dark' ? 'classic' : 'modern'));
  }, []);

  const showSearchHere =
    Boolean(onSearchArea) &&
    !isPickingLocation &&
    mapZoom >= 8 &&
    shouldShowSearchAreaButton(viewportCenter, center, 3);

  const selectedHouse = useMemo(
    () => (selectedYouthHouseId ? youthHouses.find((h) => h.id === selectedYouthHouseId) || null : null),
    [youthHouses, selectedYouthHouseId]
  );

  const selectedEvent = useMemo(
    () => (selectedEventId ? events.find((e) => e.id === selectedEventId) || null : null),
    [events, selectedEventId]
  );

  const selectedEventDistanceKm = useMemo(() => {
    if (!selectedEvent) return undefined;
    return (
      selectedEvent.distanceKm ??
      haversineDistanceKm(
        center.latitude,
        center.longitude,
        selectedEvent.latitude,
        selectedEvent.longitude
      )
    );
  }, [selectedEvent, center.latitude, center.longitude]);

  const selectedHouseDistanceKm = useMemo(() => {
    if (!selectedHouse) return undefined;
    return (
      selectedHouse.distanceKm ??
      haversineDistanceKm(
        center.latitude,
        center.longitude,
        selectedHouse.latitude,
        selectedHouse.longitude
      )
    );
  }, [selectedHouse, center.latitude, center.longitude]);

  const themeClass =
    mapTheme === 'dark'
      ? 'map-theme-dark'
      : mapTheme === 'classic'
      ? 'map-theme-classic'
      : 'map-theme-modern';

  return (
    <div
      className={`${themeClass} ${
        isPickingLocation ? 'map-picking-cursor' : ''
      } overflow-hidden border border-[#E7E5E4] bg-[#ECEBE7] transition-all duration-200 ${
        isExpanded
          ? 'fixed inset-0 z-[950] h-screen w-screen rounded-none'
          : 'relative h-full w-full rounded-2xl'
      }`}
    >
      <div
        ref={containerRef}
        data-testid="leaflet-map"
        className="h-full w-full"
        aria-label="خريطة نقاط اللقاء التفاعلية"
      />

      {/* Top-right floating primary actions */}
      <div className="pointer-events-none absolute top-3 right-3 z-[500] flex max-w-[calc(100%-76px)] flex-wrap items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={isPickingLocation ? onCancelPickMode : onStartPickMode}
          className={`pointer-events-auto inline-flex min-h-[40px] sm:min-h-[42px] items-center gap-1.5 sm:gap-2 rounded-xl px-3 sm:px-3.5 py-1.5 text-xs font-semibold shadow-md transition-all active:scale-[0.98] whitespace-nowrap ${
            isPickingLocation
              ? 'bg-[#022C22] text-white hover:bg-[#064E3B]'
              : 'border border-[#E7E5E4] bg-white/95 text-[#022C22] backdrop-blur-md hover:bg-[#F5F5F4]'
          }`}
        >
          {isPickingLocation ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              <span>إلغاء تحديد الموقع</span>
            </>
          ) : (
            <>
              <Crosshair className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
              <span className="sm:hidden">تحديد موقع</span>
              <span className="hidden sm:inline">تحديد موقع على الخريطة</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleYouthHouses}
          aria-pressed={showYouthHouses}
          className={`pointer-events-auto inline-flex min-h-[40px] sm:min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-semibold shadow-md transition-all active:scale-[0.98] whitespace-nowrap ${
            showYouthHouses
              ? 'bg-[#064E3B] text-white hover:bg-[#022C22]'
              : 'border border-[#E7E5E4] bg-white/95 text-[#022C22] backdrop-blur-md hover:bg-[#F5F5F4]'
          }`}
        >
          <Building2 className="h-4 w-4" aria-hidden="true" />
          <span>دور الشباب ({youthHouses.length})</span>
        </button>

        <button
          type="button"
          onClick={onFitAlgeria}
          aria-label="عرض كامل القطر الجزائري"
          className="pointer-events-auto inline-flex min-h-[40px] sm:min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E7E5E4] bg-white/95 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#022C22] shadow-md backdrop-blur-md transition-all hover:bg-[#F5F5F4] active:scale-[0.98] whitespace-nowrap"
        >
          <Globe className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
          <span className="hidden sm:inline">كل الجزائر</span>
        </button>
      </div>

      {/* Top-left utility dock below zoom controls */}
      <div className="pointer-events-none absolute top-[100px] left-3 z-[500] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={onCenterToMyLocation}
          aria-label="الانتقال إلى موقعي الحالي"
          title="الانتقال إلى موقعي الحالي"
          className="pointer-events-auto inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[#E7E5E4] bg-white/95 text-[#022C22] shadow-md backdrop-blur-md transition-all hover:bg-[#F5F5F4] active:scale-[0.96]"
        >
          <Navigation className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={cycleTheme}
          aria-label="تبديل نمط الخريطة"
          title={`نمط الخريطة: ${mapTheme === 'modern' ? 'عصري' : mapTheme === 'dark' ? 'ليلي' : 'قياسي'}`}
          className="pointer-events-auto inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[#E7E5E4] bg-white/95 text-[#022C22] shadow-md backdrop-blur-md transition-all hover:bg-[#F5F5F4] active:scale-[0.96]"
        >
          {mapTheme === 'dark' ? (
            <Moon className="h-4 w-4 text-[#064E3B]" aria-hidden="true" />
          ) : (
            <Sun className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-label={isExpanded ? 'تصغير الخريطة' : 'تكبير الخريطة لملء الشاشة'}
          title={isExpanded ? 'تصغير الخريطة' : 'تكبير الخريطة لملء الشاشة'}
          className="pointer-events-auto inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[#E7E5E4] bg-white/95 text-[#022C22] shadow-md backdrop-blur-md transition-all hover:bg-[#F5F5F4] active:scale-[0.96]"
        >
          {isExpanded ? (
            <Minimize2 className="h-4 w-4 text-[#022C22]" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-4 w-4 text-[#022C22]" aria-hidden="true" />
          )}
        </button>
      </div>

      {showSearchHere && (
        <div className="pointer-events-none absolute top-16 inset-x-3 z-[490] flex justify-center sm:top-[62px]">
          <button
            type="button"
            onClick={() => onSearchArea?.(viewportCenter)}
            className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E7E5E4] bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-[#022C22] shadow-lg backdrop-blur-md transition-all hover:bg-[#F5F5F4] active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
            <span>ابحث في هذه المنطقة</span>
          </button>
        </div>
      )}

      {isPickingLocation && (
        <div className="pointer-events-none absolute inset-x-3 bottom-6 z-[500] flex justify-center">
          <div className="pointer-events-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E5E4] bg-white/95 p-3.5 shadow-xl backdrop-blur-md">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[#022C22]">
                انقر على الخريطة أو اسحب الدبوس لتحديد مكان اللقاء بدقة
              </p>
              <p className="flex items-center gap-1.5 text-xs text-[#57534E]">
                <MapPin className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
                <span className="font-mono tabular-nums" dir="ltr" data-testid="picked-coords-readout">
                  {(pickedCoords?.latitude ?? center.latitude).toFixed(6)},{' '}
                  {(pickedCoords?.longitude ?? center.longitude).toFixed(6)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onConfirmPickedLocation}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#022C22] whitespace-nowrap"
            >
              إنشاء لقاء هنا
            </button>
          </div>
        </div>
      )}

      {/* Single Floating Quick Preview Card */}
      {!isPickingLocation && (selectedEvent || selectedHouse) && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[495] flex justify-center">
          {selectedEvent ? (
            <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-[#E7E5E4] bg-white/95 p-3.5 shadow-xl backdrop-blur-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#064E3B]">
                    {MEETUP_FORMAT_MAP[selectedEvent.formatType]?.label} ·{' '}
                    {VIBE_MAP[selectedEvent.vibeTag]?.label}
                    {selectedEventDistanceKm !== undefined &&
                      ` · على بُعد ${formatDistanceAr(selectedEventDistanceKm)}`}
                  </p>
                  <h3 className="mt-0.5 truncate text-sm font-bold text-[#022C22]">
                    <button
                      type="button"
                      onClick={() => onOpenEventPage(selectedEvent.slug)}
                      className="max-w-full truncate text-right hover:text-[#064E3B] hover:underline"
                    >
                      {selectedEvent.singleTopic}
                    </button>
                  </h3>
                  <p className="mt-1 truncate text-xs text-[#57534E]">{selectedEvent.venueName}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#57534E]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#78716C]" aria-hidden="true" />
                      <span>{formatArabicDateTime(selectedEvent.startsAt)}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#78716C]" aria-hidden="true" />
                      <span>{formatDurationAr(selectedEvent.durationMinutes)}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums font-medium text-[#022C22]">
                      <Users className="h-3.5 w-3.5 text-[#064E3B]" aria-hidden="true" />
                      {selectedEvent.spotsLeft > 0
                        ? `باقي ${selectedEvent.spotsLeft} أماكن`
                        : 'مكتمل'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectEvent(null)}
                  aria-label="إغلاق المعاينة"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#78716C] hover:bg-[#F5F5F4] hover:text-[#022C22]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenEventPage(selectedEvent.slug)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#064E3B] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#022C22]"
                >
                  عرض التفاصيل وتأكيد الحضور
                </button>
                <a
                  href={buildGoogleMapsUrl(selectedEvent.latitude, selectedEvent.longitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[#E7E5E4] px-3 text-xs font-medium text-[#022C22] hover:bg-[#F5F5F4]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>خرائط</span>
                </a>
              </div>
            </div>
          ) : selectedHouse ? (
            <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-[#E7E5E4] bg-white/95 p-3.5 shadow-xl backdrop-blur-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#064E3B]">
                    ولاية {selectedHouse.wilayaCode} · {selectedHouse.wilayaName}
                    {selectedHouseDistanceKm !== undefined &&
                      ` · على بُعد ${formatDistanceAr(selectedHouseDistanceKm)}`}
                  </p>
                  <h3 className="mt-0.5 truncate text-sm font-bold text-[#022C22]">
                    {selectedHouse.name}
                  </h3>
                  <p className="mt-1 truncate text-xs text-[#57534E]">{selectedHouse.address}</p>
                  {selectedHouse.activities.length > 0 && (
                    <p className="mt-1 line-clamp-1 text-[11px] text-[#78716C]">
                      الأنشطة: {selectedHouse.activities.slice(0, 3).join(' · ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectYouthHouse(null)}
                  aria-label="إغلاق المعاينة"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#78716C] hover:bg-[#F5F5F4] hover:text-[#022C22]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCreateAtYouthHouse(selectedHouse)}
                  className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#022C22]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>أنشئ لقاءً هنا</span>
                </button>
                <a
                  href={buildGoogleMapsUrl(selectedHouse.latitude, selectedHouse.longitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[#E7E5E4] px-3 text-xs font-medium text-[#022C22] hover:bg-[#F5F5F4]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>خرائط</span>
                </a>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};

export const MapViewport = memo(MapViewportInner);
