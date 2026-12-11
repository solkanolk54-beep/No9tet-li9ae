import type { VenueItem, VenueType } from '../shared/types';
import { haversineDistanceKm } from '../utils/geo';
import { ALGERIA_YOUTH_HOUSES } from './youthHouses';

export const MILA_DEFAULT_CENTER = {
  latitude: 36.4503,
  longitude: 6.2644,
};

export const MILA_VENUES: VenueItem[] = [
  {
    id: 'ven_mila_yh_43',
    name: 'دار الشباب علي بن نوار — ميلة',
    city: 'ميلة',
    venueType: 'youth_center',
    addressLabel: 'حي المستقبل — وسط مدينة ميلة',
    latitude: 36.4503,
    longitude: 6.2644,
    quietLevel: 4,
    wilayaCode: '43',
  },
  {
    id: 'ven_mila_cafe_sour',
    name: 'مقهى السور الهادئ',
    city: 'ميلة',
    venueType: 'cafe',
    addressLabel: 'قرب السور البيزنطي — وسط ميلة',
    latitude: 36.4491,
    longitude: 6.2618,
    quietLevel: 5,
    wilayaCode: '43',
  },
  {
    id: 'ven_mila_culture_mili',
    name: 'دار الثقافة مبارك الميلي',
    city: 'ميلة',
    venueType: 'cultural_hall',
    addressLabel: 'طريق قسنطينة — ميلة',
    latitude: 36.4535,
    longitude: 6.2692,
    quietLevel: 4,
    wilayaCode: '43',
  },
  {
    id: 'ven_mila_open_beniharoun',
    name: 'ممشى وحديقة بني هارون',
    city: 'ميلة',
    venueType: 'open_space',
    addressLabel: 'المخرج الشمالي نحو سد بني هارون — ميلة',
    latitude: 36.4628,
    longitude: 6.2785,
    quietLevel: 4,
    wilayaCode: '43',
  },
  {
    id: 'ven_mila_library',
    name: 'المكتبة الرئيسية للمطالعة العمومية — ميلة',
    city: 'ميلة',
    venueType: 'cultural_hall',
    addressLabel: 'حي 11 ديسمبر 1960 — ميلة',
    latitude: 36.4472,
    longitude: 6.2564,
    quietLevel: 5,
    wilayaCode: '43',
  },
  {
    id: 'ven_mila_cafe_qoba',
    name: 'فضاء القبة للقراءة والقهوة',
    city: 'ميلة',
    venueType: 'cafe',
    addressLabel: 'ميلة القديمة — قرب المسجد العتيق',
    latitude: 36.4519,
    longitude: 6.2591,
    quietLevel: 5,
    wilayaCode: '43',
  },
];

export const ALL_VENUES: VenueItem[] = [
  ...MILA_VENUES,
  ...ALGERIA_YOUTH_HOUSES.filter((h) => h.wilayaCode !== '43').map((house) => ({
    id: `ven_${house.id}`,
    name: house.name,
    city: house.wilayaName,
    venueType: 'youth_center' as VenueType,
    addressLabel: house.address,
    latitude: house.latitude,
    longitude: house.longitude,
    quietLevel: 4,
    wilayaCode: house.wilayaCode,
  })),
];

export function filterVenues(params: {
  city?: string;
  venueType?: VenueType | 'all';
  query?: string;
  centerLat?: number;
  centerLng?: number;
  limit?: number;
}): VenueItem[] {
  const cleanCity = params.city?.trim().toLowerCase() || '';
  const cleanQuery = params.query?.trim().toLowerCase() || '';

  let list = ALL_VENUES.map((v) =>
    params.centerLat !== undefined && params.centerLng !== undefined
      ? {
          ...v,
          distanceKm: haversineDistanceKm(params.centerLat, params.centerLng, v.latitude, v.longitude),
        }
      : v
  );

  if (cleanCity && cleanCity !== 'all') {
    list = list.filter((v) => v.city.toLowerCase().includes(cleanCity));
  }
  if (params.venueType && params.venueType !== 'all') {
    list = list.filter((v) => v.venueType === params.venueType);
  }
  if (cleanQuery) {
    list = list.filter(
      (v) =>
        v.name.toLowerCase().includes(cleanQuery) ||
        v.city.toLowerCase().includes(cleanQuery) ||
        v.addressLabel.toLowerCase().includes(cleanQuery)
    );
  }

  if (params.centerLat !== undefined && params.centerLng !== undefined) {
    list.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  }

  return params.limit ? list.slice(0, params.limit) : list;
}

export function partitionVenuesByCity(
  venues: VenueItem[],
  targetCity = 'ميلة'
): {
  cityLabel: string;
  localVenues: VenueItem[];
  otherVenues: VenueItem[];
} {
  const cleanTarget = targetCity.trim() || 'ميلة';
  const normalizedTarget = cleanTarget.toLowerCase();

  const localVenues: VenueItem[] = [];
  const otherVenues: VenueItem[] = [];

  for (const venue of venues) {
    const venueCity = venue.city.trim().toLowerCase();
    if (venueCity === normalizedTarget || venueCity.includes(normalizedTarget)) {
      localVenues.push(venue);
    } else {
      otherVenues.push(venue);
    }
  }

  otherVenues.sort((a, b) =>
    (a.wilayaCode || '99').localeCompare(b.wilayaCode || '99', 'en')
  );

  return {
    cityLabel: cleanTarget,
    localVenues,
    otherVenues,
  };
}

