import { services, buildJob } from './services.js';

const base = {
  car: [
    ['car', 0, 'Flitzer'],
    ['car', 1, 'Sportler'],
    ['car', 4, 'Mini'],
  ],
  house: [
    ['house', 0, 'Rot'],
    ['house', 1, 'Blau'],
    ['house', 2, 'Gelb'],
    ['house', 3, 'Grün'],
    ['shop', 0, 'Eisdiele'],
    ['barn', 0, 'Hof'],
    ['windmill', 0, 'Mühle'],
  ],
  tree: [
    ['tree', 0, 'Eiche'],
    ['tree', 1, 'Tanne'],
    ['tree', 2, 'Linde'],
    ['tree', 3, 'Ahorn'],
    ['tree', 4, 'Fichte'],
    ['meadow', 0, 'Wiese'],
  ],
};

// Saved towns identify toys by type and variant. Never repurpose those pairs.
// Each tab is one short row of physical buttons, including in the open playtest.
function pack(id, title, type, names, first = 0) {
  return { id, title, toys: names.map((name, i) => [type, first + i, name]) };
}

// A station supplies its own vehicles. Only the buildings are placeable.
function stations(id, title, first, count = 1) {
  const names = services.slice(first, first + count).map(([, station]) => station);
  return pack(id, title, 'depot', names, first);
}

export const categories = {
  car: 'Verkehr', service: 'Dienste', house: 'Stadt', tree: 'Natur', play: 'Freizeit',
};

// These drawing tools keep their original type/variant for previews and saves.
export const wayToys = {
  rail: ['rail', 4, 'Gleis'],
  river: ['water', 0, 'Fluss'],
  lake: ['water', 1, 'See'],
};

export const wayModes = {
  plain: 'Straße', bridge: 'Brücke', tunnel: 'Tunnel', signal: 'Ampel',
  rail: wayToys.rail[2], river: wayToys.river[2], lake: wayToys.lake[2],
};

export function wayEnabled(mode, disabledPacks) {
  return Object.hasOwn(wayModes, mode) && (mode !== 'rail' || !disabledPacks?.includes('railway'));
}

const emergency = stations('city-services', 'Notruf', 0, 3);
emergency.toys.push(['bank', 0, 'Bank']);

const farm = pack('farm-animals', 'Hoftiere', 'animal', ['Kuh', 'Pferd', 'Schaf', 'Schwein', 'Hund', 'Kaninchen']);
farm.toys.push(['fence', 0, 'Zaun'], ['feeder', 0, 'Futterstelle']);

export const packs = {
  car: [
    { id: 'base', title: 'Garage', toys: base.car },
    pack('city-cars', 'Stadtflitzer', 'car', ['Retro', 'Cabrio', 'Kombi', 'Taxi', 'Lieferwagen', 'Pick-up'], 5),
    { id: 'railway', title: 'Eisenbahn', toys: [
      ['rail', 0, 'Personenzug'], ['rail', 1, 'Güterzug'],
      ['rail', 2, 'Bahnhof'], ['rail', 5, 'Güterbahnhof'],
    ] },
    pack('parking', 'Parkhaus', 'parking', ['Parkhaus', 'Ladesäule', 'Parkuhr']),
    pack('harbor', 'Hafen', 'harbor', ['Autofähre', 'Frachter', 'Hafenkran', 'Leuchtturm']),
    {
      id: 'aviation', title: 'Fliegerei',
      toys: [
        ['airfield', 0, 'Landebahn'],
        ['airport', 0, 'Tower'], ['airport', 1, 'Hangar'],
        ['airport', 2, 'Terminal'], ['airport', 3, 'Windsack'],
      ],
    },
  ],
  service: [
    emergency,
    stations('city-services', 'Alltag', 3, 3),
    stations('ice-cream', 'Eisrunde', 9),
    stations('road-crew', 'Straßenpflege', 6),
    {
      id: 'construction', title: 'Baustelle',
      toys: [
        ['depot', buildJob, 'Bauplatz'],
        ['construction', 0, 'Drehkran'], ['construction', 1, 'Bauwagen'],
      ],
    },
  ],
  house: [
    { id: 'base', title: 'Dorf', toys: base.house },
    pack('neighbourhood', 'Lieblingshäuser', 'neighbourhood', ['Bäckerei', 'Kino', 'Buchladen', 'Stadthaus', 'Villa']),
    pack('park', 'Stadtpark', 'park', ['Ententeich', 'Brunnen', 'Parkbank', 'Picknick', 'Schaukel', 'Rutsche', 'Kletterburg']),
    {
      id: 'night-market', title: 'Nachtmarkt',
      toys: [
        ['nightMarket', 0, 'Lampions'], ['nightMarket', 1, 'Laterne'],
        ['nightMarket', 2, 'Imbiss'], ['nightMarket', 3, 'Blumenmarkt'],
        ['nightMarket', 4, 'Leuchtreklame'], ['lightPost', 0, 'Lichterkette'],
      ],
    },
  ],
  tree: [
    { id: 'base', title: 'Bäume & Wiese', toys: base.tree },
    farm,
    pack('woodland', 'Waldgeflüster', 'woodland', [
      'Fuchs', 'Reh', 'Igel', 'Eichhörnchen', 'Eule', 'Specht', 'Pilze', 'Baumstumpf',
    ]),
    { id: 'mountain-rescue', title: 'Bergrettung', toys: [
      ['alpine', 0, 'Heliport'], ['alpine', 1, 'Gipfel'], ['alpine', 2, 'Berghütte'], ['alpine', 3, 'Seilbahn'],
      ['terrain', 0, 'Anheben'], ['terrain', 1, 'Absenken'],
    ] },
    pack('winter', 'Jahreszeiten', 'winter', ['Rodelbahn', 'Hütte', 'Jahreszeitenplatz', 'Jahresbaum']),
  ],
  play: [
    {
      id: 'fairground', title: 'Jahrmarkt',
      toys: [
        ['ride', 0, 'Riesenrad'], ['ride', 1, 'Karussell'], ['ride', 2, 'Tassenfahrt'],
        ['stall', 0, 'Popcorn'], ['stall', 1, 'Ballons'], ['stall', 2, 'Zuckerwatte'], ['stall', 3, 'Ringwerfen'],
        ['fairLight', 0, 'Festlicht'],
      ],
    },
    pack('dinosaurs', 'Dinos', 'dig', ['Sandfeld', 'Pinsel', 'Museum', 'Triceratops', 'Stegosaurus', 'T-Rex']),
    pack('balloon-post', 'Ballonpost', 'balloon', ['Postballon', 'Karoballon', 'Honigbiene', 'Landematte', 'Windfahne']),
    pack('music-road', 'Musikstraße', 'music', ['Do', 'Re', 'Mi', 'Sol', 'La', 'Glockenturm', 'Trommel']),
    pack('music-road', 'Musikautos', 'car', ['Glocke', 'Xylofon', 'Orgel', 'Trommel'], 26),
  ],
};

export const variants = {};
for (const [tool, tabs] of Object.entries(packs)) {
  const toys = (variants[tool] = []);
  for (const tab of tabs) {
    tab.start = toys.length;
    toys.push(...tab.toys);
  }
}

export function defaultChoices() {
  return Object.fromEntries(Object.keys(packs).map(tool => [tool, 0]));
}
