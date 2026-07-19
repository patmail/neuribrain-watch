const locations = [
  ['Paris', 'Ile-de-France', 'France', 'FR', 48.8566, 2.3522],
  ['Lyon', 'Auvergne-Rhone-Alpes', 'France', 'FR', 45.764, 4.8357],
  ['Madrid', 'Communaute de Madrid', 'Espagne', 'ES', 40.4168, -3.7038],
  ['Lisbonne', 'Lisbonne', 'Portugal', 'PT', 38.7223, -9.1393],
  ['Londres', 'Angleterre', 'Royaume-Uni', 'GB', 51.5072, -0.1276],
  ['Dublin', 'Leinster', 'Irlande', 'IE', 53.3498, -6.2603],
  ['Bruxelles', 'Bruxelles-Capitale', 'Belgique', 'BE', 50.8503, 4.3517],
  ['Stockholm', 'Stockholm', 'Suede', 'SE', 59.3293, 18.0686],
  ['Oslo', 'Oslo', 'Norvege', 'NO', 59.9139, 10.7522],
  ['Helsinki', 'Uusimaa', 'Finlande', 'FI', 60.1699, 24.9384],
  ['New York', 'New York', 'Etats-Unis', 'US', 40.7128, -74.006],
  ['San Francisco', 'Californie', 'Etats-Unis', 'US', 37.7749, -122.4194],
  ['Chicago', 'Illinois', 'Etats-Unis', 'US', 41.8781, -87.6298],
  ['Dallas', 'Texas', 'Etats-Unis', 'US', 32.7767, -96.797],
  ['Miami', 'Floride', 'Etats-Unis', 'US', 25.7617, -80.1918],
  ['Seattle', 'Washington', 'Etats-Unis', 'US', 47.6062, -122.3321],
  ['Mexico', 'Ciudad de Mexico', 'Mexique', 'MX', 19.4326, -99.1332],
  ['Vancouver', 'Colombie-Britannique', 'Canada', 'CA', 49.2827, -123.1207],
  ['Amsterdam', 'Hollande-Septentrionale', 'Pays-Bas', 'NL', 52.3676, 4.9041],
  ['Francfort', 'Hesse', 'Allemagne', 'DE', 50.1109, 8.6821],
  ['Milan', 'Lombardie', 'Italie', 'IT', 45.4642, 9.19],
  ['Vienne', 'Vienne', 'Autriche', 'AT', 48.2082, 16.3738],
  ['Prague', 'Prague', 'Tchequie', 'CZ', 50.0755, 14.4378],
  ['Istanbul', 'Marmara', 'Turquie', 'TR', 41.0082, 28.9784],
  ['Singapour', 'Singapour', 'Singapour', 'SG', 1.3521, 103.8198],
  ['Tokyo', 'Tokyo', 'Japon', 'JP', 35.6762, 139.6503],
  ['Seoul', 'Seoul', 'Coree du Sud', 'KR', 37.5665, 126.978],
  ['Mumbai', 'Maharashtra', 'Inde', 'IN', 19.076, 72.8777],
  ['Bangalore', 'Karnataka', 'Inde', 'IN', 12.9716, 77.5946],
  ['Dubai', 'Dubai', 'Emirats arabes unis', 'AE', 25.2048, 55.2708],
  ['Zurich', 'Zurich', 'Suisse', 'CH', 47.3769, 8.5417],
  ['Bangkok', 'Bangkok', 'Thailande', 'TH', 13.7563, 100.5018],
  ['Jakarta', 'Jakarta', 'Indonesie', 'ID', -6.2088, 106.8456],
  ['Sydney', 'Nouvelle-Galles du Sud', 'Australie', 'AU', -33.8688, 151.2093],
  ['Melbourne', 'Victoria', 'Australie', 'AU', -37.8136, 144.9631],
  ['Auckland', 'Auckland', 'Nouvelle-Zelande', 'NZ', -36.8509, 174.7645],
  ['Sao Paulo', 'Sao Paulo', 'Bresil', 'BR', -23.5505, -46.6333],
  ['Buenos Aires', 'Buenos Aires', 'Argentine', 'AR', -34.6037, -58.3816],
  ['Santiago', 'Region metropolitaine', 'Chili', 'CL', -33.4489, -70.6693],
  ['Bogota', 'Bogota', 'Colombie', 'CO', 4.711, -74.0721],
  ['Toronto', 'Ontario', 'Canada', 'CA', 43.6532, -79.3832],
  ['Varsovie', 'Mazovie', 'Pologne', 'PL', 52.2297, 21.0122],
  ['Casablanca', 'Casablanca-Settat', 'Maroc', 'MA', 33.5731, -7.5898],
  ['Lagos', 'Lagos', 'Nigeria', 'NG', 6.5244, 3.3792],
  ['Nairobi', 'Nairobi', 'Kenya', 'KE', -1.2921, 36.8219],
  ['Le Cap', 'Cap-Occidental', 'Afrique du Sud', 'ZA', -33.9249, 18.4241],
  ['Johannesburg', 'Gauteng', 'Afrique du Sud', 'ZA', -26.2041, 28.0473]
];

export function demoLocation(ip) {
  if (String(ip) === '203.0.113.251') return { city: 'Zurich', region: 'Zurich', countryName: 'Suisse', countryCode: 'CH', latitude: 47.3769, longitude: 8.5417, demo: true };
  let seed = 2166136261;
  for (const char of String(ip)) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  const [city, region, countryName, countryCode, latitude, longitude] = locations[seed % locations.length];
  const latitudeJitter = (((seed >>> 8) % 1000) / 1000 - 0.5) * 7;
  const longitudeJitter = (((seed >>> 18) % 1000) / 1000 - 0.5) * 10;
  return { city, region, countryName, countryCode, latitude: latitude + latitudeJitter, longitude: longitude + longitudeJitter, demo: true };
}

export function demoSystemStatus() {
  return {
    uptime: 8_424_000,
    load: [0.18, 0.21, 0.19],
    memory: { total: 8_589_934_592, available: 5_905_580_032, free: 5_368_709_120 },
    disk: { total: 107_374_182_400, free: 74_088_857_600 },
    services: [
      { name: 'Neuribrain Watch', status: 'active' },
      { name: 'Collecteur Nginx', status: 'active' },
      { name: 'Moteur IA', status: 'active' }
    ],
    demo: true
  };
}
