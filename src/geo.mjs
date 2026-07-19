import fs from 'node:fs';
import { open, validate } from 'maxmind';

function localName(names) {
  return names?.fr || names?.en || '';
}

export async function createGeoLocator(databasePath) {
  if (!fs.existsSync(databasePath)) return { available: false, lookup: () => null };
  const reader = await open(databasePath);
  return {
    available: true,
    lookup(ip) {
      if (!validate(ip)) return null;
      const record = reader.get(ip);
      if (!record) return null;
      const subdivision = record.subdivisions?.[0];
      return {
        city: localName(record.city?.names),
        region: localName(subdivision?.names),
        countryCode: record.country?.iso_code || '',
        countryName: localName(record.country?.names),
        latitude: Number.isFinite(record.location?.latitude) ? record.location.latitude : null,
        longitude: Number.isFinite(record.location?.longitude) ? record.location.longitude : null,
        source: 'DB-IP Lite'
      };
    }
  };
}
