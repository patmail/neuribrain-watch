import L from 'leaflet';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-110m.json';

globalThis.NeuribrainMap = {
  L,
  countries: feature(world, world.objects.countries)
};
