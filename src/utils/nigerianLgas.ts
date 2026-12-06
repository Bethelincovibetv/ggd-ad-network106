import { NIGERIAN_STATES, NIGERIAN_STATE_DETAILS } from './nigerianStates';

export const COUNTRY_OPTIONS: readonly string[] = [
  'Nigeria',
  'Ghana',
  'United Kingdom',
  'United States',
  'Canada',
  'South Africa',
  'Kenya',
  'United Arab Emirates',
  'Germany',
  'France',
  'Other',
];

export const NIGERIAN_LGAS_BY_STATE: Record<string, readonly string[]> = {
  Abia: [
    'Aba North', 'Aba South', 'Arochukwu', 'Bende', 'Ikwuano', 'Isiala Ngwa North',
    'Isiala Ngwa South', 'Isuikwuato', 'Obi Ngwa', 'Ohafia', 'Osisioma Ngwa',
    'Ugwunagbo', 'Ukwa East', 'Ukwa West', 'Umuahia North', 'Umuahia South', 'Umu Nneochi',
  ],
  Adamawa: [
    'Demsa', 'Fufore', 'Ganye', 'Girei', 'Gombi', 'Guyuk', 'Hong', 'Jada', 'Lamurde',
    'Madagali', 'Maiha', 'Mayo-Belwa', 'Michika', 'Mubi North', 'Mubi South', 'Numan',
    'Shelleng', 'Song', 'Toungo', 'Yola North', 'Yola South',
  ],
  'Akwa Ibom': [
    'Abak', 'Eastern Obolo', 'Eket', 'Esit Eket', 'Essien Udim', 'Etim Ekpo', 'Etinan',
    'Ibeno', 'Ibesikpo Asutan', 'Ibiono-Ibom', 'Ika', 'Ikono', 'Ikot Abasi', 'Ikot Ekpene',
    'Ini', 'Itu', 'Mbo', 'Mkpat-Enin', 'Nsit-Atai', 'Nsit-Ibom', 'Nsit-Ubium',
    'Obot Akara', 'Okobo', 'Onna', 'Oron', 'Oruk Anam', 'Udung-Uko', 'Ukanafun',
    'Uruan', 'Urue-Offong/Oruko', 'Uyo',
  ],
  Anambra: [
    'Aguata', 'Anambra East', 'Anambra West', 'Anaocha', 'Awka North', 'Awka South',
    'Ayamelum', 'Dunukofia', 'Ekwusigo', 'Idemili North', 'Idemili South', 'Ihiala',
    'Njikoka', 'Nnewi North', 'Nnewi South', 'Ogbaru', 'Onitsha North', 'Onitsha South',
    'Orumba North', 'Orumba South', 'Oyi',
  ],
  Bauchi: [
    'Alkaleri', 'Bauchi', 'Bogoro', 'Damban', 'Darazo', 'Dass', 'Gamawa', 'Ganjuwa',
    'Giade', 'Itas/Gadau', 'Jama\'are', 'Katagum', 'Kirfi', 'Misau', 'Ningi', 'Shira',
    'Tafawa Balewa', 'Toro', 'Warji', 'Zaki',
  ],
  Bayelsa: [
    'Brass', 'Ekeremor', 'Kolokuma/Opokuma', 'Nembe', 'Ogbia', 'Sagbama',
    'Southern Ijaw', 'Yenagoa',
  ],
  Benue: [
    'Ado', 'Agatu', 'Apa', 'Buruku', 'Gboko', 'Guma', 'Gwer East', 'Gwer West',
    'Katsina-Ala', 'Konshisha', 'Kwande', 'Logo', 'Makurdi', 'Obi', 'Ogbadibo',
    'Ohimini', 'Oju', 'Okpokwu', 'Otukpo', 'Tarka', 'Ukum', 'Ushongo', 'Vandeikya',
  ],
  Borno: [
    'Abadam', 'Askira/Uba', 'Bama', 'Bayo', 'Biu', 'Chibok', 'Damboa', 'Dikwa',
    'Gubio', 'Guzamala', 'Gwoza', 'Hawul', 'Jere', 'Kaga', 'Kala/Balge', 'Konduga',
    'Kukawa', 'Kwaya Kusar', 'Mafa', 'Magumeri', 'Maiduguri', 'Marte', 'Mobbar',
    'Monguno', 'Ngala', 'Nganzai', 'Shani',
  ],
  'Cross River': [
    'Abi', 'Akamkpa', 'Akpabuyo', 'Bakassi', 'Bekwarra', 'Biase', 'Boki',
    'Calabar Municipal', 'Calabar South', 'Etung', 'Ikom', 'Obanliku', 'Obubra',
    'Obudu', 'Odukpani', 'Ogoja', 'Yakuur', 'Yala',
  ],
  Delta: [
    'Aniocha North', 'Aniocha South', 'Bomadi', 'Burutu', 'Ethiope East', 'Ethiope West',
    'Ika North East', 'Ika South', 'Isoko North', 'Isoko South', 'Ndokwa East',
    'Ndokwa West', 'Okpe', 'Oshimili North', 'Oshimili South', 'Patani', 'Sapele',
    'Udu', 'Ughelli North', 'Ughelli South', 'Ukwuani', 'Uvwie', 'Warri North',
    'Warri South', 'Warri South West',
  ],
  Ebonyi: [
    'Abakaliki', 'Afikpo North', 'Afikpo South', 'Ebonyi', 'Ezza North', 'Ezza South',
    'Ikwo', 'Ishielu', 'Ivo', 'Izzi', 'Ohaozara', 'Ohaukwu', 'Onicha',
  ],
  Edo: [
    'Akoko-Edo', 'Egor', 'Esan Central', 'Esan North-East', 'Esan South-East',
    'Esan West', 'Etsako Central', 'Etsako East', 'Etsako West', 'Igueben',
    'Ikpoba-Okha', 'Oredo', 'Orhionmwon', 'Ovia North-East', 'Ovia South-West',
    'Owan East', 'Owan West', 'Uhunmwonde',
  ],
  Ekiti: [
    'Ado Ekiti', 'Efon', 'Ekiti East', 'Ekiti South-West', 'Ekiti West', 'Emure',
    'Gbonyin', 'Ido-Osi', 'Ijero', 'Ikere', 'Ikole', 'Ilejemeje', 'Irepodun/Ifelodun',
    'Ise/Orun', 'Moba', 'Oye',
  ],
  Enugu: [
    'Aninri', 'Awgu', 'Enugu East', 'Enugu North', 'Enugu South', 'Ezeagu', 'Igbo Etiti',
    'Igbo Eze North', 'Igbo Eze South', 'Isi Uzo', 'Nkanu East', 'Nkanu West',
    'Nsukka', 'Oji River', 'Udenu', 'Udi', 'Uzo-Uwani',
  ],
  'FCT Abuja': [
    'Abaji', 'Bwari', 'Gwagwalada', 'Kuje', 'Kwali', 'Municipal Area Council (AMAC)',
  ],
  Gombe: [
    'Akko', 'Balanga', 'Billiri', 'Dukku', 'Funakaye', 'Gombe', 'Kaltungo',
    'Kwami', 'Nafada', 'Shongom', 'Yamaltu/Deba',
  ],
  Imo: [
    'Aboh Mbaise', 'Ahiazu Mbaise', 'Ehime Mbano', 'Ezinihitte', 'Ideato North',
    'Ideato South', 'Ihitte/Uboma', 'Ikeduru', 'Isiala Mbano', 'Isu', 'Mbaitoli',
    'Ngor Okpala', 'Njaba', 'Nkwerre', 'Nwangele', 'Obowo', 'Oguta', 'Ohaji/Egbema',
    'Okigwe', 'Onuimo', 'Orlu', 'Orsu', 'Oru East', 'Oru West', 'Owerri Municipal',
    'Owerri North', 'Owerri West',
  ],
  Jigawa: [
    'Auyo', 'Babura', 'Biriniwa', 'Birnin Kudu', 'Buji', 'Dutse', 'Gagarawa',
    'Garki', 'Gumel', 'Guri', 'Gwaram', 'Gwiwa', 'Hadejia', 'Jahun', 'Kafin Hausa',
    'Kaugama', 'Kazaure', 'Kiri Kasama', 'Kiyawa', 'Maigatari', 'Malam Madori',
    'Miga', 'Ringim', 'Roni', 'Sule Tankarkar', 'Taura', 'Yankwashi',
  ],
  Kaduna: [
    'Birnin Gwari', 'Chikun', 'Giwa', 'Igabi', 'Ikara', 'Jaba', 'Jema\'a', 'Kachia',
    'Kaduna North', 'Kaduna South', 'Kagarko', 'Kajuru', 'Kaura', 'Kauru', 'Kubau',
    'Kudan', 'Lere', 'Makarfi', 'Sabon Gari', 'Sanga', 'Soba', 'Zangon Kataf', 'Zaria',
  ],
  Kano: [
    'Ajingi', 'Albasu', 'Bagwai', 'Bebeji', 'Bichi', 'Bunkure', 'Dala', 'Dambatta',
    'Dawakin Kudu', 'Dawakin Tofa', 'Doguwa', 'Fagge', 'Gabasawa', 'Garko',
    'Garun Mallam', 'Gaya', 'Gezawa', 'Gwale', 'Gwarzo', 'Kabo', 'Kano Municipal',
    'Karaye', 'Kibiya', 'Kiru', 'Kumbotso', 'Kunchi', 'Kura', 'Madobi', 'Makoda',
    'Minjibir', 'Nasarawa', 'Rano', 'Rimin Gado', 'Rogo', 'Shanono', 'Sumaila',
    'Takai', 'Tarauni', 'Tofa', 'Tsanyawa', 'Tudun Wada', 'Ungogo', 'Warawa', 'Wudil',
  ],
  Katsina: [
    'Bakori', 'Batagarawa', 'Batsari', 'Baure', 'Bindawa', 'Charanchi', 'Dandume',
    'Danja', 'Dan Musa', 'Daura', 'Dutsi', 'Dutsin-Ma', 'Faskari', 'Funtua',
    'Ingawa', 'Jibia', 'Kafur', 'Kaita', 'Kankara', 'Kankia', 'Katsina', 'Kurfi',
    'Kusada', 'Mai\'Adua', 'Malumfashi', 'Mani', 'Mashi', 'Matazu', 'Musawa',
    'Rimi', 'Sabuwa', 'Safana', 'Sandamu', 'Zango',
  ],
  Kebbi: [
    'Aleiro', 'Arewa Dandi', 'Argungu', 'Augie', 'Bagudo', 'Birnin Kebbi', 'Bunza',
    'Dandi', 'Fakai', 'Gwandu', 'Jega', 'Kalgo', 'Koko/Besse', 'Maiyama', 'Ngaski',
    'Sakaba', 'Shanga', 'Suru', 'Wasagu/Danko', 'Yauri', 'Zuru',
  ],
  Kogi: [
    'Adavi', 'Ajaokuta', 'Ankpa', 'Bassa', 'Dekina', 'Ibaji', 'Idah', 'Igalamela-Odolu',
    'Ijumu', 'Kabba/Bunu', 'Kogi', 'Lokoja', 'Mopa-Muro', 'Ofu', 'Ogori/Magongo',
    'Okehi', 'Okene', 'Olamaboro', 'Omala', 'Yagba East', 'Yagba West',
  ],
  Kwara: [
    'Asa', 'Baruten', 'Edu', 'Ekiti', 'Ifelodun', 'Ilorin East', 'Ilorin South',
    'Ilorin West', 'Irepodun', 'Isin', 'Kaiama', 'Moro', 'Offa', 'Oke Ero',
    'Oyun', 'Pategi',
  ],
  Lagos: [
    'Agege', 'Ajeromi-Ifelodun', 'Alimosho', 'Amuwo-Odofin', 'Apapa', 'Badagry',
    'Epe', 'Eti-Osa', 'Ibeju-Lekki', 'Ifako-Ijaiye', 'Ikeja', 'Ikorodu', 'Kosofe',
    'Lagos Island', 'Lagos Mainland', 'Mushin', 'Ojo', 'Oshodi-Isolo', 'Shomolu', 'Surulere',
  ],
  Nasarawa: [
    'Akwanga', 'Awe', 'Doma', 'Karu', 'Keana', 'Keffi', 'Kokona', 'Lafia',
    'Nasarawa', 'Nasarawa Eggon', 'Obi', 'Toto', 'Wamba',
  ],
  Niger: [
    'Agaie', 'Agwara', 'Bida', 'Borgu', 'Bosso', 'Chanchaga', 'Edati', 'Gbako',
    'Gurara', 'Katcha', 'Kontagora', 'Lapai', 'Lavun', 'Magama', 'Mariga',
    'Mashegu', 'Mokwa', 'Moya', 'Paikoro', 'Rafi', 'Rijau', 'Shiroro', 'Suleja',
    'Tafa', 'Wushishi',
  ],
  Ogun: [
    'Abeokuta North', 'Abeokuta South', 'Ado-Odo/Ota', 'Egbado North', 'Egbado South',
    'Ewekoro', 'Ifo', 'Ijebu East', 'Ijebu North', 'Ijebu North East', 'Ijebu Ode',
    'Ikenne', 'Imeko Afon', 'Ipokia', 'Obafemi Owode', 'Odeda', 'Odogbolu',
    'Ogun Waterside', 'Remo North', 'Shagamu',
  ],
  Ondo: [
    'Akoko North-East', 'Akoko North-West', 'Akoko South-East', 'Akoko South-West',
    'Akure North', 'Akure South', 'Ese Odo', 'Idanre', 'Ifedore', 'Ilaje',
    'Ile Oluji/Okeigbo', 'Irele', 'Odigbo', 'Okitipupa', 'Ondo East', 'Ondo West',
    'Ose', 'Owo',
  ],
  Osun: [
    'Aiyedaade', 'Aiyedire', 'Atakunmosa East', 'Atakunmosa West', 'Boluwaduro',
    'Boripe', 'Ede North', 'Ede South', 'Egbedore', 'Ejigbo', 'Ife Central',
    'Ife East', 'Ife North', 'Ife South', 'Ifedayo', 'Ifelodun', 'Ila', 'Ilesa East',
    'Ilesa West', 'Irepodun', 'Irewole', 'Isokan', 'Iwo', 'Obokun', 'Odo Otin',
    'Ola Oluwa', 'Olorunda', 'Oriade', 'Orolu', 'Osogbo',
  ],
  Oyo: [
    'Afijio', 'Akinyele', 'Atiba', 'Atisbo', 'Egbeda', 'Ibadan North',
    'Ibadan North-East', 'Ibadan North-West', 'Ibadan South-East', 'Ibadan South-West',
    'Ibarapa Central', 'Ibarapa East', 'Ibarapa North', 'Ido', 'Irepo', 'Iseyin',
    'Itesiwaju', 'Iwajowa', 'Kajola', 'Lagelu', 'Ogbomosho North', 'Ogbomosho South',
    'Ogo Oluwa', 'Olorunsogo', 'Oluyole', 'Ona Ara', 'Orelope', 'Ori Ire',
    'Oyo East', 'Oyo West', 'Saki East', 'Saki West', 'Surulere',
  ],
  Plateau: [
    'Barkin Ladi', 'Bassa', 'Bokkos', 'Jos East', 'Jos North', 'Jos South',
    'Kanam', 'Kanke', 'Langtang North', 'Langtang South', 'Mangu', 'Mikang',
    'Pankshin', 'Qua\'an Pan', 'Riyom', 'Shendam', 'Wase',
  ],
  Rivers: [
    'Abua/Odual', 'Ahoada East', 'Ahoada West', 'Akuku-Toru', 'Andoni', 'Asari-Toru',
    'Bonny', 'Degema', 'Eleme', 'Emuoha', 'Etche', 'Gokana', 'Ikwerre', 'Khana',
    'Obio/Akpor', 'Ogba/Egbema/Ndoni', 'Ogu/Bolo', 'Okrika', 'Omuma', 'Opobo/Nkoro',
    'Oyigbo', 'Port Harcourt', 'Tai',
  ],
  Sokoto: [
    'Binji', 'Bodinga', 'Dange Shuni', 'Gada', 'Goronyo', 'Gudu', 'Gwadabawa',
    'Illela', 'Isa', 'Kebbe', 'Kware', 'Rabah', 'Sabon Birni', 'Shagari',
    'Silame', 'Sokoto North', 'Sokoto South', 'Tambuwal', 'Tangaza', 'Tureta',
    'Wamako', 'Wurno', 'Yabo',
  ],
  Taraba: [
    'Ardo Kola', 'Bali', 'Donga', 'Gashaka', 'Gassol', 'Ibi', 'Jalingo',
    'Karim Lamido', 'Kumi', 'Lau', 'Sardauna', 'Takum', 'Ussa', 'Wukari', 'Yorro', 'Zing',
  ],
  Yobe: [
    'Bade', 'Bursari', 'Damaturu', 'Fika', 'Fune', 'Geidam', 'Gujba', 'Gulani',
    'Jakusko', 'Karasuwa', 'Machina', 'Nangere', 'Nguru', 'Potiskum', 'Tarmuwa',
    'Yunusari', 'Yusufari',
  ],
  Zamfara: [
    'Anka', 'Bakura', 'Birnin Magaji/Kiyaw', 'Bukkuyum', 'Bungudu', 'Gummi',
    'Gusau', 'Kaura Namoda', 'Maradun', 'Maru', 'Shinkafi', 'Talata Mafara',
    'Chafe (Tsafe)', 'Zurmi',
  ],
};

export type ReverseGeocodePrecision =
  | 'street_address'
  | 'area_only'
  | 'approximate_state_only'
  | 'manual';

export interface ParsedReverseGeocodeResult {
  country: string;
  state: string;
  lga: string;
  city: string;
  street_address: string;
  latitude: number | null;
  longitude: number | null;
  precision: ReverseGeocodePrecision;
  display_label: string;
}

function cleanAdminSuffix(value: string): string {
  return value
    .replace(/\b(state|local government area|local government|l\.?g\.?a\.?|municipal area council)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeNigerianState(rawState?: string | null): string {
  const input = String(rawState || '').trim();
  if (!input) return '';
  const lower = input.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  if (
    lower.includes('federal capital territory') ||
    lower === 'fct' ||
    lower.includes('fct abuja') ||
    lower.includes('abuja')
  ) {
    return 'FCT Abuja';
  }

  if (lower.includes('akwa') && lower.includes('ibom')) return 'Akwa Ibom';
  if (lower.includes('cross') && lower.includes('river')) return 'Cross River';

  const stripped = cleanAdminSuffix(input).toLowerCase();
  for (const state of NIGERIAN_STATES) {
    if (state === 'FCT Abuja') continue;
    if (state.toLowerCase() === lower || state.toLowerCase() === stripped) {
      return state;
    }
  }

  for (const state of NIGERIAN_STATES) {
    if (state === 'FCT Abuja') continue;
    const stateLower = state.toLowerCase();
    if (stripped.includes(stateLower) || lower.includes(stateLower)) {
      return state;
    }
  }

  for (const [stateName, details] of Object.entries(NIGERIAN_STATE_DETAILS)) {
    if (lower.includes(details.capital.toLowerCase())) {
      return stateName;
    }
  }

  return '';
}

export function getLgasForState(stateName?: string | null): readonly string[] {
  const normalized = normalizeNigerianState(stateName) || String(stateName || '').trim();
  return NIGERIAN_LGAS_BY_STATE[normalized] || [];
}

function simplifyLgaToken(raw: string): string {
  return cleanAdminSuffix(raw)
    .toLowerCase()
    .replace(/[-_/']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeNigerianLga(stateName: string, rawLga?: string | null): string {
  const cleanedRaw = String(rawLga || '').trim();
  if (!cleanedRaw) return '';

  const lgas = getLgasForState(stateName);
  if (lgas.length === 0) return cleanAdminSuffix(cleanedRaw) || cleanedRaw;

  const rawLower = cleanedRaw.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (
    stateName === 'FCT Abuja' &&
    (rawLower.includes('abuja municipal') ||
      rawLower === 'municipal area council' ||
      rawLower.includes('amac'))
  ) {
    return 'Municipal Area Council (AMAC)';
  }

  const target = simplifyLgaToken(cleanedRaw);
  if (!target) return '';

  for (const candidate of lgas) {
    if (simplifyLgaToken(candidate) === target) {
      return candidate;
    }
  }

  for (const candidate of lgas) {
    const simpleCand = simplifyLgaToken(candidate);
    if (target.includes(simpleCand) || simpleCand.includes(target)) {
      return candidate;
    }
  }

  if (stateName === 'Lagos' && (target.includes('lekki') || target.includes('victoria island') || target.includes('ikoyi'))) {
    return target.includes('ibeju') ? 'Ibeju-Lekki' : 'Eti-Osa';
  }

  if (stateName === 'Imo' && target === 'owerri') {
    return 'Owerri Municipal';
  }

  return cleanAdminSuffix(cleanedRaw) || cleanedRaw;
}

export function normalizeCountryName(rawCountry?: string | null, countryCode?: string | null): string {
  const code = String(countryCode || '').trim().toLowerCase();
  if (code === 'ng') return 'Nigeria';
  if (code === 'gh') return 'Ghana';
  if (code === 'gb' || code === 'uk') return 'United Kingdom';
  if (code === 'us') return 'United States';
  if (code === 'ca') return 'Canada';
  if (code === 'za') return 'South Africa';
  if (code === 'ke') return 'Kenya';
  if (code === 'ae') return 'United Arab Emirates';
  if (code === 'de') return 'Germany';
  if (code === 'fr') return 'France';

  const raw = String(rawCountry || '').trim();
  if (!raw) return 'Nigeria';
  const match = COUNTRY_OPTIONS.find((c) => c.toLowerCase() === raw.toLowerCase());
  return match || raw;
}

export function parseReverseGeocodeResult(
  payload: any,
  coords?: { latitude?: number | null; longitude?: number | null }
): ParsedReverseGeocodeResult {
  const addr = (payload && typeof payload === 'object' ? payload.address : null) || {};

  const country = normalizeCountryName(addr.country, addr.country_code);
  const rawState = String(
    addr.state ||
      addr.region ||
      addr.province ||
      (country === 'Nigeria' && (addr.city || addr.county || addr.town)) ||
      ''
  ).trim();

  const state =
    country === 'Nigeria'
      ? normalizeNigerianState(rawState) || normalizeNigerianState(payload?.display_name) || ''
      : rawState;

  const rawLga = String(
    addr.county ||
      addr.state_district ||
      addr.city_district ||
      addr.borough ||
      addr.municipality ||
      ''
  ).trim();

  const city = String(
    addr.suburb ||
      addr.city ||
      addr.town ||
      addr.village ||
      addr.neighbourhood ||
      addr.quarter ||
      addr.hamlet ||
      ''
  ).trim();

  const lga =
    country === 'Nigeria' && state
      ? normalizeNigerianLga(state, rawLga || city)
      : cleanAdminSuffix(rawLga) || rawLga;

  const houseNumber = String(addr.house_number || '').trim();
  const road = String(addr.road || addr.pedestrian || addr.residential || addr.footway || '').trim();
  const streetAddress = [houseNumber, road].filter(Boolean).join(' ').trim();

  let precision: ReverseGeocodePrecision = 'approximate_state_only';
  if (streetAddress) {
    precision = 'street_address';
  } else if (city || lga || state) {
    precision = 'area_only';
  }

  const latVal =
    typeof coords?.latitude === 'number' && Number.isFinite(coords.latitude)
      ? Number(coords.latitude.toFixed(6))
      : payload?.lat != null && Number.isFinite(Number(payload.lat))
      ? Number(Number(payload.lat).toFixed(6))
      : null;

  const lngVal =
    typeof coords?.longitude === 'number' && Number.isFinite(coords.longitude)
      ? Number(coords.longitude.toFixed(6))
      : payload?.lon != null && Number.isFinite(Number(payload.lon))
      ? Number(Number(payload.lon).toFixed(6))
      : null;

  const displayLabel = [streetAddress, city, lga, state, country]
    .filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx)
    .join(', ');

  return {
    country,
    state,
    lga,
    city,
    street_address: streetAddress,
    latitude: latVal,
    longitude: lngVal,
    precision,
    display_label: displayLabel || String(payload?.display_name || '').trim(),
  };
}
