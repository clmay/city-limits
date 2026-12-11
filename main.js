import * as maplibregl from './lib/maplibre-gl.mjs';

const EUGENE = [-123.0868, 44.0521];
const RADIUS_MILES = 100;
const CITY_COLOR = '#b3124f';

// BLM property-status codes, grouped for colour. Every other code is "other federal".
const LAND = [
  { label: 'U.S. Forest Service', color: '#3d8b4a', codes: { USFS: 'U.S. Forest Service' } },
  { label: 'Bureau of Land Management', color: '#d39a00', codes: { BLM: 'Bureau of Land Management' } },
  {
    label: 'Other federal', color: '#7a6a5c', codes: {
      NPS: 'National Park Service', FWS: 'U.S. Fish and Wildlife Service',
      COE: 'Army Corps of Engineers', BR: 'Bureau of Reclamation',
      BPA: 'Bonneville Power Administration', DOD: 'Department of Defense',
      DOE: 'Department of Energy', USDA: 'Department of Agriculture',
      GSA: 'General Services Administration', USCG: 'U.S. Coast Guard',
      FAA: 'Federal Aviation Administration', DHS: 'Department of Homeland Security',
    },
  },
  {
    label: 'State', color: '#2474b8', codes: {
      ST: 'State of Oregon or Washington', STF: 'State forest agency', STP: 'State parks agency',
      STL: 'State lands agency', STW: 'State wildlife agency',
    },
  },
  { label: 'City, county or other local', color: '#7b52b9', codes: { LG: 'Local government' } },
  { label: 'Tribal (Bureau of Indian Affairs)', color: '#d0602a', codes: { BIA: 'Tribal land (Bureau of Indian Affairs)' } },
  { label: 'Private (no shading)', color: '#8d949a', fill: 0, codes: { PV: 'Private' } },
];
const landName = Object.assign({}, ...LAND.map((g) => g.codes));
const byCode = (pick, fallback) => [
  'match', ['get', 's'],
  ...LAND.flatMap((g) => [Object.keys(g.codes), pick(g)]),
  fallback,
];

const $ = (id) => document.getElementById(id);
const asset = (path) => new URL('.', document.baseURI).href + path;

function fail(text) {
  $('message').textContent = text;
  $('message').hidden = false;
}

function circle([lng, lat], miles) {
  const rad = Math.PI / 180;
  const d = miles / 3958.7613;
  const p = lat * rad;
  return Array.from({ length: 181 }, (_, i) => {
    const b = i * 2 * rad;
    const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b));
    const l2 = lng * rad + Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(p),
      Math.cos(d) - Math.sin(p) * Math.sin(p2),
    );
    return [l2 / rad, p2 / rad];
  });
}

function buildStyle(cities) {
  const names = cities.features.map((f) => f.properties.name);
  // Our own labels cover these cities, so drop the basemap's copies.
  const covered = [...names, ...names.map((n) => n.replace(/^St\. /, 'Saint ').replace(/^Mount /, 'Mt. '))];

  const flavor = basemaps.namedFlavor('light');
  flavor.background = flavor.earth; // streets stop just past the ring; don't show a grey void there
  const base = basemaps.layers('base', flavor, { lang: 'en' });
  const locality = base.find((l) => l.id === 'places_locality');
  locality.filter = ['all', ['==', ['get', 'kind'], 'locality'], ['!', ['in', ['get', 'name'], ['literal', covered]]]];

  const before = (id, ...layers) => base.splice(base.findIndex((l) => l.id === id), 0, ...layers);

  // Ownership and city tint sit under water and streets, so streets stay readable.
  before('water',
    {
      id: 'land-fill', type: 'fill', source: 'land', 'source-layer': 'land',
      paint: { 'fill-color': byCode((g) => g.color, '#000'), 'fill-opacity': byCode((g) => g.fill ?? 0.3, 0), 'fill-antialias': false },
    },
    {
      id: 'city-fill', type: 'fill', source: 'cities',
      paint: { 'fill-color': CITY_COLOR, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.2, 13, 0.07, 16, 0.04] },
    });
  before('address_label',
    {
      id: 'land-line', type: 'line', source: 'land', 'source-layer': 'land', minzoom: 9,
      paint: {
        'line-color': byCode((g) => g.color, '#8d949a'),
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.3, 12, 0.9, 16, 2],
      },
    },
    {
      id: 'ring', type: 'line', source: 'ring',
      paint: { 'line-color': '#555', 'line-width': 1.5, 'line-dasharray': [4, 3] },
    },
    {
      id: 'city-casing', type: 'line', source: 'cities', layout: { 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1.5, 12, 5, 16, 8] },
    },
    {
      id: 'city-line', type: 'line', source: 'cities', layout: { 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#4a0420', CITY_COLOR],
        'line-width': ['interpolate', ['linear'], ['zoom'],
          7, ['case', ['boolean', ['feature-state', 'selected'], false], 1.1, 0.6],
          12, ['case', ['boolean', ['feature-state', 'selected'], false], 2.8, 2],
          16, ['case', ['boolean', ['feature-state', 'selected'], false], 5, 4]],
      },
    });
  base.push({
    id: 'city-label', type: 'symbol', source: 'city-points', maxzoom: 15,
    layout: {
      'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'],
      'text-size': ['interpolate', ['linear'], ['zoom'],
        6, ['interpolate', ['linear'], ['get', 'sqmi'], 1, 10, 50, 14],
        12, ['interpolate', ['linear'], ['get', 'sqmi'], 1, 14, 50, 20]],
      'symbol-sort-key': ['-', ['get', 'sqmi']], 'text-padding': 4, 'text-max-width': 7,
    },
    paint: { 'text-color': '#7d0c37', 'text-halo-color': '#fff', 'text-halo-width': 1.8 },
  });

  return {
    version: 8,
    glyphs: asset('assets/fonts/{fontstack}/{range}.pbf'),
    sprite: asset('assets/sprites/light'),
    sources: {
      base: {
        type: 'vector', url: `pmtiles://${asset('data/basemap.pmtiles')}`,
        attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>, <a href="https://protomaps.com">Protomaps</a>',
      },
      land: {
        type: 'vector', url: `pmtiles://${asset('data/land.pmtiles')}`,
        attribution: 'Land: <a href="https://gis.blm.gov/orarcgis/rest/services/Land_Status/BLM_OR_Ownership/MapServer">BLM</a>, Dec 2026',
      },
      cities: {
        type: 'geojson', data: cities, tolerance: 0.2,
        attribution: 'City limits: <a href="https://tigerweb.geo.census.gov/">U.S. Census Bureau</a>, Jan 2026',
      },
      'city-points': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: cities.features.map(({ id, properties: p }) => ({
            type: 'Feature', id, properties: { name: p.name, sqmi: p.sqmi },
            geometry: { type: 'Point', coordinates: p.pt },
          })),
        },
      },
      ring: {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: circle(EUGENE, RADIUS_MILES) } },
      },
    },
    layers: base,
  };
}

function start(cities) {
  const byId = new Map(cities.features.map((f) => [f.id, f.properties]));
  const ring = circle(EUGENE, RADIUS_MILES);
  const ringBounds = [[ring[135][0], ring[90][1]], [ring[45][0], ring[0][1]]];

  maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile);
  const map = new maplibregl.Map({
    container: 'map',
    style: buildStyle(cities),
    bounds: ringBounds,
    fitBoundsOptions: { padding: 12 },
    maxBounds: [[-128.5, 40.5], [-117.7, 47.5]],
    maxZoom: 18,
    hash: true,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true }, trackUserLocation: true,
  }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }), 'bottom-left');
  map.on('error', (e) => {
    console.error(e.error);
    if (e.sourceId === 'base' || e.sourceId === 'land') fail('Some map data didn’t load. Check your connection and reload.');
  });

  // ---------- selection and details ----------
  let selected = null;
  const select = (id) => {
    if (selected !== null) map.setFeatureState({ source: 'cities', id: selected }, { selected: false });
    selected = id;
    if (id !== null) map.setFeatureState({ source: 'cities', id }, { selected: true });
    $('city').value = id ?? '';
  };
  const show = (id, landText) => {
    const c = byId.get(id);
    $('info-title').textContent = c ? c.name : 'Outside listed city limits';
    $('info-city').textContent = c
      ? `${c.sqmi.toLocaleString('en-US')} sq mi` + (c.name === 'Eugene' ? '' : `, ${Math.round(c.mi)} mi from Eugene at its nearest edge`)
      : '';
    $('info-city').hidden = !c;
    $('info-land').textContent = landText;
    $('info-land').hidden = !landText;
    $('info').hidden = false;
  };

  map.on('click', (e) => {
    const hits = map.queryRenderedFeatures(e.point, { layers: ['city-fill', 'land-fill'] });
    const id = hits.find((f) => f.layer.id === 'city-fill')?.id ?? null;
    const code = hits.find((f) => f.layer.id === 'land-fill')?.properties.s;
    select(id);
    show(id, landOn ? `Land here: ${landName[code] ?? 'no ownership record'}` : '');
  });
  $('info-close').addEventListener('click', () => { select(null); $('info').hidden = true; });

  for (const [id, c] of byId) $('city').add(new Option(c.name, id));
  $('city').addEventListener('change', (e) => {
    if (!e.target.value) { select(null); $('info').hidden = true; return; }
    const id = Number(e.target.value);
    const [w, s, east, n] = byId.get(id).bbox;
    select(id);
    show(id, '');
    map.fitBounds([[w, s], [east, n]], {
      padding: { top: 70, bottom: Math.min(150, innerHeight / 4), left: 30, right: 60 }, maxZoom: 15,
    });
  });

  // ---------- land ownership ----------
  for (const g of LAND) {
    const li = document.createElement('li');
    const swatch = document.createElement('i');
    swatch.className = 'swatch';
    swatch.style.borderColor = g.color;
    swatch.style.background = g.fill === 0 ? '#fff' : `${g.color}4d`;
    li.className = 'land';
    li.append(swatch, g.label);
    $('key-list').append(li);
  }
  let landOn = true;
  // The basemap's own greens read as ownership colours, so show one or the other.
  const greens = ['landcover', 'landuse_park', 'landuse_urban_green'];
  const applyLand = () => {
    const vis = (layers, on) => layers.forEach((l) => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none'));
    vis(['land-fill', 'land-line'], landOn);
    vis(greens, !landOn);
    $('land-toggle').setAttribute('aria-pressed', landOn);
    document.querySelectorAll('.land').forEach((li) => { li.hidden = !landOn; });
    if (!landOn) $('info-land').hidden = true;
  };
  map.once('style.load', () => {
    applyLand();
    $('land-toggle').addEventListener('click', () => { landOn = !landOn; applyLand(); });
  });

  if (matchMedia('(min-width: 700px) and (min-height: 600px)').matches) $('key').open = true;
  return map;
}

try {
  const res = await fetch(asset('data/cities.geojson'));
  if (!res.ok) throw new Error(`cities.geojson: ${res.status}`);
  start(await res.json());
} catch (err) {
  console.error(err);
  fail('The map couldn’t start. It needs a browser with WebGL and a working connection.');
}
