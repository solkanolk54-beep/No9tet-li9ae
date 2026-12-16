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

export interface WilayaHub {
  wilayaCode: string;
  city: string;
  label: string;
  latitude: number;
  longitude: number;
}

export const WILAYA_HUBS: WilayaHub[] = [
  { wilayaCode: '43', city: 'ميلة', label: 'ميلة', latitude: 36.4503, longitude: 6.2644 },
  { wilayaCode: '16', city: 'الجزائر', label: 'الجزائر العاصمة', latitude: 36.7689, longitude: 3.0532 },
  { wilayaCode: '31', city: 'وهران', label: 'وهران', latitude: 35.6971, longitude: -0.6308 },
  { wilayaCode: '23', city: 'عنابة', label: 'عنابة', latitude: 36.9, longitude: 7.7667 },
  { wilayaCode: '25', city: 'قسنطينة', label: 'قسنطينة', latitude: 36.365, longitude: 6.6147 },
  { wilayaCode: '07', city: 'بسكرة', label: 'بسكرة', latitude: 34.8504, longitude: 5.7281 },
  { wilayaCode: '30', city: 'ورقلة', label: 'ورقلة', latitude: 31.9493, longitude: 5.325 },
  { wilayaCode: '11', city: 'تمنراست', label: 'تامنراست', latitude: 22.785, longitude: 5.5228 },
];

export function normalizeCityName(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return '';
  if (clean === 'mila' || clean === 'ميلة') return 'ميلة';
  if (clean === 'algiers' || clean === 'alger' || clean === 'الجزائر العاصمة' || clean === 'الجزائر') {
    return 'الجزائر';
  }
  if (clean === 'oran' || clean === 'وهران') return 'وهران';
  if (clean === 'annaba' || clean === 'عنابة') return 'عنابة';
  if (clean === 'constantine' || clean === 'قسنطينة') return 'قسنطينة';
  if (clean === 'biskra' || clean === 'بسكرة') return 'بسكرة';
  if (clean === 'ouargla' || clean === 'ورقلة') return 'ورقلة';
  if (clean === 'tamanrasset' || clean === 'تامنراست' || clean === 'تمنراست') {
    return 'تمنراست';
  }
  return raw.trim();
}

export function getCityDisplayLabel(city: string): string {
  const normalized = normalizeCityName(city);
  const hub = WILAYA_HUBS.find((h) => h.city === normalized);
  return hub ? hub.label : city;
}

export function resolveWilayaCenter(cityOrCode: string): {
  city: string;
  label: string;
  latitude: number;
  longitude: number;
} | null {
  const normalized = normalizeCityName(cityOrCode);
  const hub = WILAYA_HUBS.find(
    (h) => h.city === normalized || h.wilayaCode === cityOrCode.trim()
  );
  if (hub) {
    return {
      city: hub.city,
      label: hub.label,
      latitude: hub.latitude,
      longitude: hub.longitude,
    };
  }
  const house = ALGERIA_YOUTH_HOUSES.find(
    (h) => h.wilayaName === normalized || h.wilayaCode === cityOrCode.trim()
  );
  if (house) {
    return {
      city: house.wilayaName,
      label: house.wilayaName,
      latitude: house.latitude,
      longitude: house.longitude,
    };
  }
  return null;
}

export const FEATURED_WILAYA_VENUES: VenueItem[] = [
  // الجزائر العاصمة (16)
  {
    id: 'ven_algiers_cafe_didouche',
    name: 'مقهى الأقواس الهادئ — ديدوش مراد',
    city: 'الجزائر',
    venueType: 'cafe',
    addressLabel: 'شارع ديدوش مراد — الجزائر الوسطى',
    latitude: 36.7712,
    longitude: 3.0564,
    quietLevel: 5,
    wilayaCode: '16',
  },
  {
    id: 'ven_algiers_open_sablettes',
    name: 'منتزه الصابلات — فضاء المشي والتركيز',
    city: 'الجزائر',
    venueType: 'open_space',
    addressLabel: 'واجهة البحر الصابلات — حسين داي، الجزائر',
    latitude: 36.7475,
    longitude: 3.0894,
    quietLevel: 4,
    wilayaCode: '16',
  },
  {
    id: 'ven_algiers_culture_hamma',
    name: 'المكتبة الوطنية الحامة — الجزائر',
    city: 'الجزائر',
    venueType: 'cultural_hall',
    addressLabel: 'حي الحامة — بلوزداد، الجزائر العاصمة',
    latitude: 36.7486,
    longitude: 3.0732,
    quietLevel: 5,
    wilayaCode: '16',
  },

  // وهران (31)
  {
    id: 'ven_oran_cafe_houari',
    name: 'مقهى سيدي الهواري للقراءة',
    city: 'وهران',
    venueType: 'cafe',
    addressLabel: 'حي سيدي الهواري — وهران',
    latitude: 35.7024,
    longitude: -0.6442,
    quietLevel: 5,
    wilayaCode: '31',
  },
  {
    id: 'ven_oran_open_front_mer',
    name: 'ممشى الواجهة البحرية — وهران',
    city: 'وهران',
    venueType: 'open_space',
    addressLabel: 'جبهة البحر — وسط وهران',
    latitude: 35.7052,
    longitude: -0.6358,
    quietLevel: 4,
    wilayaCode: '31',
  },
  {
    id: 'ven_oran_culture_cercle',
    name: 'دار الثقافة زدور إبراهيم بلقاسم — وهران',
    city: 'وهران',
    venueType: 'cultural_hall',
    addressLabel: 'شارع العقيد لطفي — وهران',
    latitude: 35.6938,
    longitude: -0.6235,
    quietLevel: 4,
    wilayaCode: '31',
  },

  // عنابة (23)
  {
    id: 'ven_annaba_cafe_cours',
    name: 'مقهى ساحة الثورة الهادئ — عنابة',
    city: 'عنابة',
    venueType: 'cafe',
    addressLabel: 'كور دو لا ريفولوسيون — وسط عنابة',
    latitude: 36.9022,
    longitude: 7.7618,
    quietLevel: 5,
    wilayaCode: '23',
  },
  {
    id: 'ven_annaba_culture_hippone',
    name: 'المسرح الجهوي عز الدين مجوبي — عنابة',
    city: 'عنابة',
    venueType: 'cultural_hall',
    addressLabel: 'ساحة الثورة — عنابة',
    latitude: 36.8992,
    longitude: 7.7634,
    quietLevel: 4,
    wilayaCode: '23',
  },
  {
    id: 'ven_annaba_open_chapuis',
    name: 'كورنيش شابوي الهادئ — عنابة',
    city: 'عنابة',
    venueType: 'open_space',
    addressLabel: 'طريق الكورنيش — عنابة',
    latitude: 36.9154,
    longitude: 7.7689,
    quietLevel: 4,
    wilayaCode: '23',
  },

  // قسنطينة (25)
  {
    id: 'ven_constantine_culture_haddad',
    name: 'دار الثقافة مالك حداد — قسنطينة',
    city: 'قسنطينة',
    venueType: 'cultural_hall',
    addressLabel: 'شارع الزيغود يوسف — وسط قسنطينة',
    latitude: 36.3638,
    longitude: 6.6094,
    quietLevel: 5,
    wilayaCode: '25',
  },
  {
    id: 'ven_constantine_cafe_bridges',
    name: 'مقهى الجسور الهادئ — ساحة 1 نوفمبر',
    city: 'قسنطينة',
    venueType: 'cafe',
    addressLabel: 'وسط مدينة قسنطينة',
    latitude: 36.3679,
    longitude: 6.6122,
    quietLevel: 5,
    wilayaCode: '25',
  },
  {
    id: 'ven_constantine_open_bardo',
    name: 'الحديقة الحضرية باردو — قسنطينة',
    city: 'قسنطينة',
    venueType: 'open_space',
    addressLabel: 'منطقة باردو — قسنطينة',
    latitude: 36.3612,
    longitude: 6.6186,
    quietLevel: 4,
    wilayaCode: '25',
  },

  // بسكرة (07)
  {
    id: 'ven_biskra_cafe_ziban',
    name: 'مقهى واحة الزيبان للتركيز — بسكرة',
    city: 'بسكرة',
    venueType: 'cafe',
    addressLabel: 'شارع الجمهورية — وسط بسكرة',
    latitude: 34.8478,
    longitude: 5.7245,
    quietLevel: 5,
    wilayaCode: '07',
  },
  {
    id: 'ven_biskra_open_lando',
    name: 'الحديقة العمومية لاندو — بسكرة',
    city: 'بسكرة',
    venueType: 'open_space',
    addressLabel: 'وسط مدينة بسكرة',
    latitude: 34.8531,
    longitude: 5.7318,
    quietLevel: 4,
    wilayaCode: '07',
  },
  {
    id: 'ven_biskra_culture_dar',
    name: 'دار الثقافة أحمد رضا حوحو — بسكرة',
    city: 'بسكرة',
    venueType: 'cultural_hall',
    addressLabel: 'طريق باتنة — بسكرة',
    latitude: 34.8562,
    longitude: 5.7364,
    quietLevel: 4,
    wilayaCode: '07',
  },

  // ورقلة (30)
  {
    id: 'ven_ouargla_cafe_palms',
    name: 'فضاء النخيل للقراءة والقهوة — ورقلة',
    city: 'ورقلة',
    venueType: 'cafe',
    addressLabel: 'حي النصر — ورقلة',
    latitude: 31.9518,
    longitude: 5.3212,
    quietLevel: 5,
    wilayaCode: '30',
  },
  {
    id: 'ven_ouargla_culture_dar',
    name: 'دار الثقافة مفدي زكرياء — ورقلة',
    city: 'ورقلة',
    venueType: 'cultural_hall',
    addressLabel: 'وسط مدينة ورقلة',
    latitude: 31.9468,
    longitude: 5.3292,
    quietLevel: 4,
    wilayaCode: '30',
  },
  {
    id: 'ven_ouargla_open_oasis',
    name: 'حديقة الواحة ومسار المشي — ورقلة',
    city: 'ورقلة',
    venueType: 'open_space',
    addressLabel: 'طريق سيدي خويلد — ورقلة',
    latitude: 31.9554,
    longitude: 5.3341,
    quietLevel: 4,
    wilayaCode: '30',
  },

  // تامنراست (11)
  {
    id: 'ven_tamanrasset_cafe_assekrem',
    name: 'مقهى أسكرام الهادئ — تامنراست',
    city: 'تمنراست',
    venueType: 'cafe',
    addressLabel: 'وسط مدينة تامنراست',
    latitude: 22.7876,
    longitude: 5.5258,
    quietLevel: 5,
    wilayaCode: '11',
  },
  {
    id: 'ven_tamanrasset_culture_ahaggar',
    name: 'دار الثقافة والديوان الثقافي للهقار — تامنراست',
    city: 'تمنراست',
    venueType: 'cultural_hall',
    addressLabel: 'شارع أول نوفمبر — تامنراست',
    latitude: 22.7828,
    longitude: 5.5194,
    quietLevel: 4,
    wilayaCode: '11',
  },
  {
    id: 'ven_tamanrasset_open_tahaggart',
    name: 'فضاء المشي تاهاقت — تامنراست',
    city: 'تمنراست',
    venueType: 'open_space',
    addressLabel: 'المدخل الشرقي لمدينة تامنراست',
    latitude: 22.7912,
    longitude: 5.5342,
    quietLevel: 4,
    wilayaCode: '11',
  },
];

export const ALL_VENUES: VenueItem[] = [
  ...MILA_VENUES,
  ...FEATURED_WILAYA_VENUES,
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
  const cleanCity = normalizeCityName(params.city || '').toLowerCase();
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
    const normalizedQuery = normalizeCityName(cleanQuery).toLowerCase();
    list = list.filter(
      (v) =>
        v.name.toLowerCase().includes(cleanQuery) ||
        v.city.toLowerCase().includes(cleanQuery) ||
        v.city.toLowerCase().includes(normalizedQuery) ||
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
  const canonicalTarget = normalizeCityName(targetCity) || 'ميلة';
  const normalizedTarget = canonicalTarget.toLowerCase();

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
    cityLabel: getCityDisplayLabel(canonicalTarget),
    localVenues,
    otherVenues,
  };
}

