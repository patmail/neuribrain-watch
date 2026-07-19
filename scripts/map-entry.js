import maplibregl from 'maplibre-gl';
import { feature, mesh } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';

function splitAntimeridian(multiline) {
  const lines = [];
  const keep = (line) => line.length > 1 && Math.max(...line.map((point) => point[0])) - Math.min(...line.map((point) => point[0])) < 300;
  for (const coordinates of multiline.coordinates) {
    let current = [coordinates[0]];
    for (let index = 1; index < coordinates.length; index += 1) {
      const point = coordinates[index], previous = coordinates[index - 1];
      if (Math.abs(point[0] - previous[0]) > 180) {
        if (keep(current)) lines.push(current);
        current = [point];
      } else current.push(point);
    }
    if (keep(current)) lines.push(current);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } };
}

const borders = splitAntimeridian(mesh(world, world.objects.countries));

globalThis.NeuribrainMap = {
  maplibregl,
  countries: feature(world, world.objects.countries),
  borders
};
