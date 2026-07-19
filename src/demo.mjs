const locations = [
  ['Paris', 'Ile-de-France', 'France', 'FR', 48.8566, 2.3522],
  ['Lyon', 'Auvergne-Rhone-Alpes', 'France', 'FR', 45.764, 4.8357],
  ['New York', 'New York', 'Etats-Unis', 'US', 40.7128, -74.006],
  ['San Francisco', 'Californie', 'Etats-Unis', 'US', 37.7749, -122.4194],
  ['Amsterdam', 'Hollande-Septentrionale', 'Pays-Bas', 'NL', 52.3676, 4.9041],
  ['Francfort', 'Hesse', 'Allemagne', 'DE', 50.1109, 8.6821],
  ['Singapour', 'Singapour', 'Singapour', 'SG', 1.3521, 103.8198],
  ['Tokyo', 'Tokyo', 'Japon', 'JP', 35.6762, 139.6503],
  ['Sydney', 'Nouvelle-Galles du Sud', 'Australie', 'AU', -33.8688, 151.2093],
  ['Sao Paulo', 'Sao Paulo', 'Bresil', 'BR', -23.5505, -46.6333],
  ['Toronto', 'Ontario', 'Canada', 'CA', 43.6532, -79.3832],
  ['Varsovie', 'Mazovie', 'Pologne', 'PL', 52.2297, 21.0122]
];

export function demoLocation(ip) {
  const seed = [...String(ip)].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const [city, region, countryName, countryCode, latitude, longitude] = locations[seed % locations.length];
  return { city, region, countryName, countryCode, latitude, longitude, demo: true };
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
