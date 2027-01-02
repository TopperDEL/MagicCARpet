// One entry per expansion, in the order of the build menu. A single
// expansion can own multiple tabs, e.g. Notruf and Alltag.
export const packGuide = {
  'city-cars': {
    title: 'Stadtflitzer',
    content: 'Retro-Kleinwagen, Cabrio, Kombi, Taxi, Lieferwagen und Pick-up.',
    how: 'Zeichne eine Straße mit Abzweig. Setze ein Taxi und einen Lieferwagen darauf. Beide fahren selbstständig und wählen an der Kreuzung ihren Weg.',
  },
  railway: {
    title: 'Eisenbahn',
    content: 'Personenzug, Güterzug, Bahnhof und Güterbahnhof mit Kran. Weichen und Schranken entstehen automatisch.',
    how: 'Zeichne unter Wege → Gleis eine Strecke. Setze beide Züge darauf. Beim Wenden wechselt die Lok ans andere Zugende. Güterzüge liefern Fracht zwischen zwei Güterbahnhöfen.',
  },
  parking: {
    title: 'Parkhaus',
    content: 'Parkhaus mit Schranke, Drehaufzug und zwei Etagen. Ladesäule und Parkuhr schmücken die Zufahrt.',
    how: 'Baue das Parkhaus an ein freies Straßenende mit Gegenverkehr. Setze ein Auto auf die Straße. Der Aufzug bringt es zum Stellplatz und später wieder hinunter.',
  },
  harbor: {
    title: 'Hafen',
    content: 'Autofähre mit Fährhäusern, Frachter, Hafenkran und Leuchtturm. Ein Kran am Ziel verlädt Container.',
    how: 'Zeichne einen See oder Fluss. Wähle die Autofähre und tippe nacheinander beide Ufer an. Schließe die Anleger unter Wege → Straße am freien Plus an.',
  },
  aviation: {
    title: 'Fliegerei',
    content: 'Landebahn, Doppeldecker, Jet, Tower, Hangar, Terminal und Windsack.',
    how: 'Ziehe eine kurze und eine lange Landebahn. Die Anzeige zeigt, ab wann Jets starten können. Flugzeuge wechseln die Bahn oder fliegen aus dem Raum und zurück.',
  },
  'city-services': {
    title: 'Stadtdienst',
    content: 'Sechs Stationen für Notruf und Alltag, dazu eine Bank. Ab und zu schleichen Diebe durch die Stadt.',
    how: 'Baue ein Wohnhaus und ein zweites Haus oder einen Laden. Stelle Bank und Polizeiwache an die Straße. Bei Sichtkontakt jagt die Streife Diebe zu Fuß oder mit Blaulicht.',
  },
  'ice-cream': {
    title: 'Eisrunde',
    content: 'Jede Eistheke am Straßenrand bekommt einen eigenen Eiswagen.',
    how: 'Baue eine Eistheke. Eine Eistüte in einer Sprechblase zeigt dir, wo jemand wartet. Der Eiswagen fährt dorthin und verteilt Eis.',
  },
  'road-crew': {
    title: 'Straßenpflege',
    content: 'Betriebshof mit Abschlepper, Kehrmaschine und Räumwagen.',
    how: 'Baue den Betriebshof an eine Straße. Der Abschlepper hilft bei Pannen. Mit „Jahreszeiten“ fährt im Herbst die Kehrmaschine und im Winter der Räumwagen.',
  },
  construction: {
    title: 'Baustelle',
    goal: 'Baue einen Wolkenkratzer',
    content: 'Bauplatz, Rohstofflager, Kipper, Drehkran und Bauwagen. Jede Lieferung lässt den Turm wachsen.',
    how: 'Verbinde das Lager am gelben Pfeil und den Bauplatz mit einer Straße. Auch Güterzüge und Frachter liefern. Drei Ladungen genügen.',
  },
  neighbourhood: {
    title: 'Lieblingshäuser',
    content: 'Bäckerei, Kino, Buchladen, Stadthaus mit Balkonen und Villa mit Pool.',
    how: 'Baue eine Ladenzeile an einer Kurve. Die Eingänge zeigen zur nahen Straße. Halte den Pinch und bewege die Hand vor oder zurück, um ein Haus selbst auszurichten.',
  },
  park: {
    title: 'Stadtpark',
    content: 'Ententeich, Brunnen, Parkbank, Picknickdecke, Schaukel, Rutsche und Kletterburg.',
    how: 'Stelle eine Schaukel zwischen die Rutsche und die Kletterburg. Die Sitze schwingen von selbst. Pausiere das Spiel, um die Bewegung anzuhalten.',
  },
  'night-market': {
    title: 'Nachtmarkt',
    content: 'Lampions, Laterne, Imbiss, Blumenmarkt, Leuchtreklame und Lichterkette.',
    how: 'Wähle die Lichterkette und setze zwei Pfosten vor die Stände. Schalte unter Zahnrad → Spielfläche das Abendlicht ein. Auf dem Boden erscheint der Lichtschein.',
  },
  'farm-animals': {
    title: 'Hoftiere',
    goal: 'Füttere deine Tiere',
    content: 'Kuh, Pferd, Schaf, Schwein, Hund und Kaninchen, eine Futterstelle und ein Zaun zum Zeichnen.',
    how: 'Ziehe einen Zaun um eine Wiese. Setze ein Pferd und eine Futterstelle ins Gehege. Ist der Weg frei, läuft es zum Trog und ein Herz steigt auf.',
  },
  woodland: {
    title: 'Waldgeflüster',
    content: 'Fuchs, Reh, Igel, Eichhörnchen, Eule, Specht, Pilze und Baumstumpf.',
    how: 'Setze ein Reh und ein Eichhörnchen auf eine Lichtung. Das Reh läuft, das Eichhörnchen hüpft. Stelle einen Specht dazu und beobachte, wie er am Stamm pickt.',
  },
  'mountain-rescue': {
    title: 'Bergrettung',
    content: 'Gipfel, Heliport mit Hubschrauber, Berghütte, Seilbahn und zwei Pinsel zum Anheben und Absenken des Geländes.',
    how: 'Setze einen Gipfel. Baue im Tal den Heliport. Der Hubschrauber holt die Person vom Berg. Ziehe die Seilbahn zur Hütte und verlängere sie am Endmast.',
  },
  winter: {
    title: 'Jahreszeiten',
    content: 'Alle 45 Spielsekunden wechselt die Jahreszeit. Schalte das Pack unter Zahnrad → Spielfläche aus, dann bleibt es Sommer.',
    how: 'Setze Hütte, Schneemann und Festbaum und schau, wie sie sich verändern. Die Rodelbahn läuft das ganze Jahr. Jede Schneeladung des Räumwagens bringt eine schnelle Runde.',
  },
  fairground: {
    title: 'Jahrmarkt',
    goal: 'Locke Gäste an',
    content: 'Riesenrad, Karussell, Tassenfahrt, Festlicht und vier Stände für Popcorn, Ballons, Zuckerwatte und Ringwerfen.',
    how: 'Stelle einen Popcornstand und ein Festlicht neben das Riesenrad. Dann kommen Gäste und jubeln. Das klappt mit jedem Fahrgeschäft und jedem Stand.',
  },
  dinosaurs: {
    title: 'Dinos',
    content: 'Sandfeld, Pinsel, Fossilien und Museum. Triceratops, Stegosaurus und T-Rex laufen frei umher.',
    how: 'Setze ein Sandfeld und ein Museum. Tippe mit dem Pinsel dreimal auf das Sandfeld. Mit jedem Fund wächst im Museum das T-Rex-Skelett.',
  },
  'balloon-post': {
    title: 'Ballonpost',
    content: 'Postballon, Karoballon, Honigbiene, Landematte und Windfahne.',
    how: 'Setze einen Ballon und zwei Landematten. Er fliegt sie abwechselnd an und wirft Päckchen am Fallschirm ab. Eine Windfahne verändert die Flugbahn.',
  },
  'music-road': {
    title: 'Musikstraße',
    content: 'Fünf Töne, Trommelfeld, Glockenturm und vier Musikautos mit Glocke, Xylofon, Orgel oder Trommel.',
    how: 'Lege Do, Re und Mi auf die Straße und stelle den Glockenturm daneben. Jedes Auto spielt die Töne. Die Glocke schwingt mit. Vergleiche die Klänge der Musikautos.',
  },
};
