import maplibregl from 'maplibre-gl';
import { feature, mesh } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';

function clipVertical(ring, boundary, keepGreater) {
  const output = [];
  const inside = (point) => keepGreater ? point[0] >= boundary : point[0] <= boundary;
  const intersect = (from, to) => {
    const ratio = (boundary - from[0]) / (to[0] - from[0]);
    return [boundary, from[1] + (to[1] - from[1]) * ratio];
  };
  for (let index = 0; index < ring.length; index += 1) {
    const current = ring[index], previous = ring[(index + ring.length - 1) % ring.length];
    const currentInside = inside(current), previousInside = inside(previous);
    if (currentInside !== previousInside) output.push(intersect(previous, current));
    if (currentInside) output.push(current);
  }
  if (output.length > 2) output.push([...output[0]]);
  return output;
}

function unwrapRing(ring) {
  const output = [[...ring[0]]];
  for (let index = 1; index < ring.length; index += 1) {
    let longitude = ring[index][0];
    const previous = output[index - 1][0];
    while (longitude - previous > 180) longitude -= 360;
    while (longitude - previous < -180) longitude += 360;
    output.push([longitude, ring[index][1]]);
  }
  return output;
}

function splitWorldSeam(featureCollection) {
  const features = [];
  for (const sourceFeature of featureCollection.features) {
    const polygons = sourceFeature.geometry.type === 'Polygon' ? [sourceFeature.geometry.coordinates] : sourceFeature.geometry.coordinates;
    const cleanPolygons = [];
    for (const polygon of polygons) {
      const outer = polygon[0];
      const longitudes = outer.map((point) => point[0]);
      if (Math.max(...longitudes) - Math.min(...longitudes) <= 180) {
        cleanPolygons.push(polygon);
        continue;
      }
      const unwrapped = unwrapRing(outer);
      for (const shift of [-360, 0, 360]) {
        const shifted = unwrapped.map(([longitude, latitude]) => [longitude + shift, latitude]);
        const clipped = clipVertical(clipVertical(shifted, -179.999, true), 179.999, false);
        if (clipped.length > 3) cleanPolygons.push([clipped]);
      }
    }
    if (cleanPolygons.length) features.push({ ...sourceFeature, geometry: { type: 'MultiPolygon', coordinates: cleanPolygons } });
  }
  return { type: 'FeatureCollection', features };
}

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
  countries: splitWorldSeam(feature(world, world.objects.countries)),
  borders
};
