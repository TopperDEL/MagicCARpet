import { drawCities } from './city-dialog.js';
import { buildJob } from './services.js';
import * as T from 'three';
import { seasonalNames } from './winter.js';
import { makePreviews } from './previews.js';
import { categories, packs, variants, wayEnabled, wayModes, wayToys } from './packs.js';
import { availableChoice, confirmations, tabEnabled } from './menu.js';
import { depthModes } from './occlusion.js';

const ink = '#203654',
  paper = '#fff9ec',
  gold = '#ffcf38',
  grey = '#ebf0f3',
  blue = '#dcecfb';
const tools = [
  ['road', 'Wege'],
  ...Object.entries(categories),
  ['move', 'Bearbeiten'],
  ['erase', 'Radierer'],
  ['undo', 'Zurück'],
];
const hints = {
  road: 'Straße ziehen · Am + verlängern · Mehr unter Wege',
  erase: 'Was soll weg?',
  edit: 'Tippe eine Straße an.',
};
const stationTips = {
  0: 'Die Feuerwehr rückt von selbst aus.',
  1: 'Die Streife folgt Notrufen und jagt Diebe auf Sicht.',
  2: 'Der Rettungswagen fährt zu Hilferufen.',
  3: 'Das Müllauto leert die Tonnen.',
  4: 'Das Postauto holt Briefe ab.',
  5: 'Der Linienbus holt Fahrgäste ab.',
  6: 'Der Abschlepper hilft bei Pannen.',
  9: 'Der Eiswagen fährt zu den Wartenden.',
  [buildJob]: 'Verbinde Lager und Bauplatz. Drei Lieferungen für den Wolkenkratzer.',
};
const icons = {
  settings:
    'M9.5 4 10 2h4l.5 2 2.5 1.4 2-.5 2 3.4-1.6 1.6v4.2l1.6 1.6-2 3.4-2-.5-2.5 1.4-.5 2h-4l-.5-2L7 18.6l-2 .5-2-3.4 1.6-1.6V9.9L3 8.3l2-3.4 2 .5ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  undo: 'M9 5 3 11l6 6M4 11h9q8 0 8 8',
  redo: 'M15 5l6 6-6 6m5-6h-9q-8 0-8 8',
  move: 'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',
  check: 'M5 12l5 5L20 6',
  close: 'M5 5l14 14M19 5 5 19',
  back: 'M14 5l-7 7 7 7',
  play: 'M6 4v16l14-8Z',
  pause: 'M5 4h5v16H5ZM14 4h5v16h-5Z',
};

// Layout in design pixels, with physical depth in local metres.
export function makeToolbar() {
  const mesh = new T.Group();
  const solids = new T.Group();
  const toys = new T.Group();
  const previews = makePreviews();
  let season;
  const shapes = new Map(),
    paints = new Map();
  const unit = 1 / 1200;
  function place(obj, x, y) {
    obj.position.x = (x - 900) * unit;
    obj.position.y = (420 - y) * unit;
  }
  function preview(variant, x, y, height, action) {
    const obj = previews.model(variant, height * unit, season);
    place(obj, x, y);
    obj.userData.action = action;
    toys.add(obj);
  }
  function slab(x, y, w, h, radius, color, z, depth, action = null) {
    const key = [w, h, radius, depth].join('/');
    if (!shapes.has(key)) {
      const shape = new T.Shape();
      const a = w / 2,
        b = h / 2,
        r = Math.min(radius, a, b);
      shape.moveTo(-a + r, -b);
      shape.lineTo(a - r, -b);
      shape.quadraticCurveTo(a, -b, a, -b + r);
      shape.lineTo(a, b - r);
      shape.quadraticCurveTo(a, b, a - r, b);
      shape.lineTo(-a + r, b);
      shape.quadraticCurveTo(-a, b, -a, b - r);
      shape.lineTo(-a, -b + r);
      shape.quadraticCurveTo(-a, -b, -a + r, -b);
      const geometry = new T.ExtrudeGeometry(shape, {
        depth: depth / unit,
        bevelEnabled: false,
        curveSegments: 5,
      });
      geometry.scale(unit, unit, unit);
      shapes.set(key, geometry);
    }
    function paint(side) {
      const id = color + side;
      if (!paints.has(id))
        paints.set(
          id,
          new T.MeshBasicMaterial({
            color: new T.Color(color).multiplyScalar(side ? 0.57 : 1),
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
          }),
        );
      return paints.get(id);
    }
    const obj = new T.Mesh(shapes.get(key), [paint(false), paint(true)]);
    place(obj, x + w / 2, y + h / 2);
    obj.position.z = z;
    obj.renderOrder = 90 + z;
    obj.userData.action = action;
    obj.userData.height = h * unit;
    solids.add(obj);
  }
  function labelSheet(top, height) {
    const canvas = document.createElement('canvas');
    canvas.width = 1800;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineCap = ctx.lineJoin = 'round';
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const labels = new T.Mesh(
      new T.PlaneGeometry(1.5, height * unit),
      new T.MeshBasicMaterial({
        map, transparent: true, toneMapped: false, depthTest: false, depthWrite: false,
      }),
    );
    place(labels, 900, top + height / 2);
    labels.position.z = 0.028;
    labels.renderOrder = 95;
    mesh.add(labels);
    function text(label, x, y, width, size = 40, color = ink) {
      ctx.fillStyle = color;
      ctx.font = '900 ' + size + 'px nunito, sans-serif';
      ctx.fillText(label, x, y - top, width);
    }
    function dispose() {
      labels.geometry.dispose();
      labels.material.dispose();
      map.dispose();
    }
    return { canvas, ctx, map, labels, text, dispose };
  }
  mesh.add(solids, toys);
  const sheet = labelSheet(0, 720);
  const { canvas, ctx, map, text } = sheet;
  mesh.visible = false;
  let previous, hover, banner, suggested;
  // Use the exact painted button, including filtered tabs and the shortened
  // road palette. The hand can transform the point without moving the slab.
  function target(action, lowerEdge = false) {
    if (!action) return;
    const button = solids.children.findLast(o => o.userData.action === action);
    if (!button) return;
    const point = button.position.clone().setZ(0.022);
    if (lowerEdge) point.y -= button.userData.height / 2 - 0.006;
    return point;
  }
  function hit(raycaster) {
    // The transparent label sheet must never block a gap between panels.
    const hit = raycaster.intersectObjects([solids, toys], true)[0];
    if (hit) return { action: hit.object.userData.action, distance: hit.distance };
  }
  function dispose() {
    for (const geometry of shapes.values()) geometry.dispose();
    for (const material of paints.values()) material.dispose();
    sheet.dispose();
    banner?.dispose();
    previews.dispose();
  }
  function box(x, y, w, h, color, radius = 30) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function icon(id, x, y, size, color = ink) {
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.lineWidth = 2.6;
    ctx.fillStyle = ctx.strokeStyle = color;
    const path = new Path2D(icons[id]);
    if (id === 'play' || id === 'pause') ctx.fill(path);
    else ctx.stroke(path);
    ctx.restore();
  }
  function panel(x, y, w, h, radius = 52) {
    slab(x, y, w, h, radius, ink, -0.022, 0.028);
    slab(x + 7, y + 7, w - 14, h - 14, radius - 7, paper, 0, 0.007);
  }
  function button(id, x, y, w, h, color, enabled = true, radius = 30) {
    ctx.globalAlpha = enabled ? 1 : 0.45;
    if (enabled && (hover.has(id) || id === suggested))
      slab(x, y, w, h, radius, hover.has(id) ? ink : '#09a478', 0.008, 0.012, id);
    slab(x + 7, y + 7, w - 14, h - 14, radius - 6, color, 0.01, 0.012, enabled ? id : null);
  }
  function label(id, value, x, y, w, color = grey, enabled = true) {
    button(id, x, y, w, 106, color, enabled);
    text(value, x + w / 2, y + 55, w - 42);
    ctx.globalAlpha = 1;
  }
  function check(x, y) {
    box(x - 25, y - 25, 50, 50, ink, 25);
    icon('check', x, y, 37, paper);
  }
  function symbol(id, x, y) {
    if (id === 'undo') return icon(id, x, y, 100);
    if (id === 'move') return icon(id, x, y, 119);
    ctx.save();
    ctx.translate(x, y);
    if (id === 'road') {
      ctx.scale(0.78, 0.78);
      const path = new Path2D('M-65 61C-32 -19 40 34 61 -60');
      ctx.lineCap = 'butt';
      for (const [width, color] of [
        [85, '#8fc35a'],
        [75, '#fff9ec'],
        [67, '#405270'],
        [6, paper],
      ]) {
        if (width === 6) ctx.setLineDash([23, 16]);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke(path);
      }
    } else {
      ctx.rotate(-0.74);
      box(-60, -26, 120, 63, '#287295', 10);
      box(-60, -26, 60, 63, '#c13244', 10);
      box(-60, -35, 120, 54, '#62c6e8', 10);
      box(-60, -35, 60, 54, '#ff6370', 10);
      box(-15, -35, 30, 72, paper, 2);
      box(-7, -35, 6, 72, ink, 2);
    }
    ctx.restore();
  }
  function bar(state) {
    const visible = tools.filter(([id]) => !packs[id] || packs[id].some(tab => tabEnabled(tab, state.disabledPacks)));
    const count = visible.length - 3, step = 1170 / count;
    visible.forEach(([id, name], i) => {
      const primary = i < count;
      const x = primary ? 21 + i * step : 1205 + (i - count) * 194;
      const w = primary ? step - 6 : 188;
      const active = state.tool === id || (id === 'road' && state.tool === 'edit');
      const finish = id === 'move' && active;
      button(finish ? 'finishMove' : id, x, 402, w, 270, active ? gold : primary ? grey : paper,
        id !== 'undo' || state.undo, 44);
      const cx = x + w / 2;
      if (variants[id]) preview(variants[id][availableChoice(id, state.choices[id], state.disabledPacks)], cx, 493, 155, id);
      else if (id === 'road' && active && wayToys[state.roadMode])
        preview(wayToys[state.roadMode], cx, 493, 155, id);
      else symbol(id, cx, primary ? 504 : 514);
      text(finish ? 'Fertig' : name, cx, 618, w - 28, primary ? 42 : 36);
      if (active) check(x + w - 30, 431);
      ctx.globalAlpha = 1;
    });
    box(1190, 420, 5, 226, '#d4dee8');
  }
  function picker({ tool, choices, disabledPacks }, tab) {
    const tabs = packs[tool] ?? [];
    const visible = tabs.filter(entry => tabEnabled(entry, disabledPacks));
    if (!visible.length) return;
    const current = visible.includes(tabs[tab]) ? tabs[tab] : visible[0];
    const tabWidth = Math.min(440, 1780 / visible.length);
    visible.forEach((entry, i) => {
      const x = 900 + (i - visible.length / 2) * tabWidth;
      label('tab:' + tabs.indexOf(entry), entry.title, x, 0, tabWidth, entry === current ? gold : blue);
    });
    const { toys: items, start } = current,
      slotWidth = Math.min(200, 1400 / items.length),
      width = items.length * slotWidth + 36;
    const left = 1070 - width / 2;
    panel(left, 98, width, 249);
    items.forEach((v, slot) => {
      const i = start + slot,
        x = left + 18 + slot * slotWidth,
        center = x + slotWidth / 2,
        active = i === choices[tool];
      button('model:' + i, x, 115, slotWidth, 201, active ? gold : grey);
      preview(v, center, 191, 118, 'model:' + i);
      const name = v[0] === 'winter' && season ? seasonalNames[season][v[1]] : v[2];
      text(name, center, 276, slotWidth - 26, 35);
      if (active) check(x + slotWidth - 30, 143);
    });
  }
  function street({ tool, selected, lanes, direction }) {
    const edit = tool === 'edit';
    const enabled = !edit || selected;
    const count = lanes + (lanes === 1 ? ' Spur' : ' Spuren') + (direction === 'both' ? ' je Richtung' : '');
    const directions = { both: '⇄ Gegenverkehr', forward: '→ Einbahn vorwärts', reverse: '← Einbahn zurück' };
    panel(360, 173, 1438, 166);
    label(edit ? 'road' : 'edit', edit ? 'Wege zeichnen' : 'Straße ändern', 380, 198, 407, blue);
    label('lanes', count, 792, 198, 491, grey, enabled);
    label('direction', directions[direction], 1288, 198, 489, grey, enabled);
  }
  function lines(hint, limit) {
    if (hint.length <= limit) return [hint];
    const mid = Math.floor(hint.length / 2);
    const before = hint.lastIndexOf(' ', mid),
      after = hint.indexOf(' ', mid);
    const at = after < 0 || (before >= 0 && mid - before < after - mid) ? before : after;
    return at < 0 ? [hint] : [hint.slice(0, at), hint.slice(at + 1)];
  }
  function message(hint, y, width) {
    const w = Math.min(width, hint.length * 24 + 105);
    const x = 915;
    slab(x - w / 2, y, w, 92, 40, ink, -0.01, 0.018);
    const [first, second] = lines(hint, 49);
    if (second) {
      text(first, x, y + 27, w - 50, 35, paper);
      text(second, x, y + 66, w - 50, 35, paper);
    } else text(hint, x, y + 48, w - 50, 43, paper);
  }

  // Keep the guidance above the tabs so all tools remain in their normal
  // locations. Allocate the extra texture only after accepting the offer.
  function lesson({ step, total, title, instruction, done }) {
    banner ??= labelSheet(-228, 228);
    banner.labels.visible = true;
    banner.ctx.clearRect(0, 0, 1800, 228);
    slab(60, -228, 1680, 205, 48, ink, -0.01, 0.018);
    slab(97, -183, 199, 115, 40, done ? '#7eefcf' : gold, 0.01, 0.012);
    banner.text(step + ' / ' + total, 196, -123, 166, 52);
    banner.text(title, 864, -174, 1060, 49, done ? '#7eefcf' : gold);
    const rows = lines(instruction, 47);
    rows.forEach((value, i) => banner.text(value, 864, rows.length > 1 ? -112 + i * 45 : -92, 1060, 40, paper));
    button('tutorial:stop', 1432, -192, 282, 133, done ? gold : blue);
    banner.text(done ? 'Weiterbauen' : 'Beenden', 1573, -123, 231, 43);
    banner.map.needsUpdate = true;
  }
  function build(state, menu, hint) {
    const { tool, paused, redo, locked, canMove, hasSave } = state;
    if (!locked && !hint && state.roadStarted) hint = 'Wähle den Endpunkt deiner Straße.';
    panel(8, 174, 151, 158, 74);
    button('settings', 15, 179, 137, 137, paper, true, 67);
    icon('settings', 84, 248, 80);
    if (locked) {
      if (hint) message(hint, 205, 1370);
      if (canMove) {
        panel(429, 389, 942, 324);
        label('restore', 'Laden', 454, 416, 434, grey, hasSave);
        label('relocate', 'Hierher', 912, 416, 434, gold);
        label('cities', 'Städte laden', 577, 578, 646, blue);
      }
      return;
    }
    panel(179, 174, 151, 158, 74);
    button('pause', 186, 179, 137, 137, paused ? gold : paper, true, 67);
    icon(paused ? 'play' : 'pause', 255, 248, 76);
    panel(0, 376, 1800, 330, 68);
    bar(state);
    const options = tool === 'edit' || menu.page === 'road';
    if (menu.page === 'models') {
      picker(state, menu.tab);
      return;
    }
    if (options) {
      street(state);
      if (tool === 'road') {
        const modes = Object.entries(wayModes).filter(([mode]) => wayEnabled(mode, state.disabledPacks));
        const width = (redo ? 1470 : 1780) / modes.length;
        modes.forEach(([mode, name], i) => {
          label('mode:' + mode, name, 10 + i * width, 33, width,
            mode === (state.roadMode ?? 'plain') ? gold : blue);
        });
      } else message(hint || (state.selected ? 'Ändere die markierte Straße.' : hints[tool]), 43, redo ? 1100 : 1410);
    } else {
      const selected = variants[tool]?.[availableChoice(tool, state.choices[tool], state.disabledPacks)];
      let tip = hints[tool] ?? 'Zum Drehen Pinch halten und die Hand vor oder zurück bewegen.';
      if (tool === 'move') tip = 'Bearbeiten · ' + (state.moveTip || 'Objekt oder Punkt mit Pinch verschieben.');
      if (tool === 'road') {
        if (state.roadMode === 'signal') tip = 'Tippe auf eine Kreuzung, um Ampeln ein- oder auszuschalten.';
        if (state.roadMode === 'bridge' || state.roadMode === 'tunnel')
          tip = wayModes[state.roadMode] + ' gerade ziehen · ab ' + state.minSpan;
        if (state.roadMode === 'rail') tip = state.railTip || 'Gleis ziehen · Weichen entstehen beim Verbinden.';
        if (state.roadMode === 'river') tip = state.lineStarted ? 'Tippe auf das Flussende.' :
          'Fluss in Fließrichtung ziehen · Am + verlängern';
        if (state.roadMode === 'lake') tip = state.shoreTip || 'Ufer zeichnen oder Punkte setzen und am Start schließen.';
      }
      if (selected) {
        const [type, variant] = selected;
        if (type === 'car') tip = 'Setz mich auf die Straße!';
        if (type === 'lightPost') tip = state.lightStarted
          ? 'Setze den zweiten Pfosten. Zurück bricht ab.'
          : 'Setze zwei Pfosten für die Lichterkette.';
        if (type === 'nightMarket') tip = 'Abendlicht findest du unter Zahnrad → Spielfläche.';
        if (type === 'parking' && variant === 0) tip = 'Setze das Parkhaus ans Ende einer Straße mit Gegenverkehr.';
        if (type === 'winter') tip = [
          state.disabledPacks?.includes('road-crew') ? 'Der Lift läuft das ganze Jahr.' :
            'Baue einen Betriebshof. Der Räumwagen bringt schnelle Runden.',
          'Die Hütte verändert sich mit den Jahreszeiten.',
          'Blumenwagen, Grillstation, Kürbisstand und Schneemann wechseln sich ab.',
          'Der Baum trägt Blüten, Äpfel, buntes Laub oder Festschmuck.',
        ][variant];
        if (type === 'music') tip = variant === 5 ? 'Der Glockenturm reagiert auf die Musikstraße.' :
          'Setze eine Klangplatte auf die Straße. Jedes Auto spielt sie.';
        if (type === 'car' && variant >= 26) tip = 'Die Klangplatten findest du unter Freizeit → Musikstraße.';
        if (type === 'balloon') tip = variant === 4 ? 'Die Windfahne beeinflusst die Flugbahn.' :
          'Setze einen Ballon und eine Landematte für die Post.';
        if (type === 'dig') tip = variant === 1 ? 'Tippe mit dem Pinsel auf das Sandfeld.' :
          variant <= 2 ? 'Grabe im Sandfeld nach Knochen für das Museum.' :
          state.disabledPacks?.includes('farm-animals') ? 'Deine Dinos laufen frei durch die Stadt.' :
            'Ein Zaun hält die Dinos im Gehege.';
        if (type === 'harbor') tip = [
          state.ferryPending ? 'Tippe auf das andere Ufer. Dann mit Wege → Straße am + anschließen.' :
            'Zeichne einen See oder Fluss. Tippe auf das erste Ufer.',
          state.lineStarted ? 'Wähle das Ziel im selben Gewässer.' : 'Tippe zwei Stellen im Fluss oder See an.',
          'Setze den Kran ans Ufer am Ende einer Frachtroute.',
          'Setze den Leuchtturm am Ufer auf.',
        ][variant];
        if (type === 'meadow') tip = 'Für eine Wiese tippen oder ziehen. Wege und Wasser bleiben oben.';
        if (type === 'terrain') tip = variant ? 'Tippe oder streiche über den Berg, um ihn abzusenken.' :
          'Male einen Berg. Mehrmals über dieselbe Stelle erhöht den Hang.';
        if (type === 'rail') tip = variant < 2 ? 'Setze den Zug aufs Gleis. Gleise zeichnest du unter Wege.' :
          variant === 2 ? 'Setze den Bahnhof ans Gleis. Hier steigen Fahrgäste ein und aus.' :
          'Verbinde zwei Güterbahnhöfe per Gleis. Güterzüge liefern die Fracht.';
        if (type === 'alpine') {
          if (variant <= 1) tip = 'Setze Gipfel und Heliport für die Bergrettung.';
          if (variant === 2) tip = 'Setze die Hütte ins Tal oder direkt auf deinen Berg.';
          if (variant === 3) tip = state.cableTip || 'Tippe zwei Masten an oder ziehe eine Seilbahn.';
        }
        if (type === 'animal') tip = 'Stelle eine Futterstelle in die Nähe. Lass den Weg dorthin frei.';
        if (type === 'feeder') tip = 'Stelle den Trog zu den Hoftieren. Nach dem Fressen steigen Herzen auf.';
        if (type === 'ride') tip = 'Stelle einen Stand und ein Festlicht daneben. Dann kommen Gäste.';
        if (type === 'stall') tip = 'Stelle den Stand neben ein Fahrgeschäft mit Festlicht.';
        if (type === 'fairLight') tip = 'Stelle das Festlicht zum Fahrgeschäft und zum Stand. Dann kommen Gäste.';
        if (type === 'fence') tip = 'Ziehe einen Zaun oder tippe zwei Pfosten an.';
        if (state.season && tool === 'tree') tip = state.season + ' · ' + tip;
        if (type === 'airfield') tip = state.runwayTip || 'Ziehe eine Landebahn.';
        if (type === 'bank') tip = 'Stelle die Bank an eine Straße. Manchmal flüchten von hier Bankräuber.';
        if (type === 'depot') {
          tip = (variant === buildJob ? '' : 'Baue am Straßenrand. ') + stationTips[variant];
          if (variant === 6 && !state.disabledPacks?.includes('winter'))
            tip = 'Am Straßenrand starten Abschlepper und je nach Saison Kehrmaschine oder Räumwagen.';
        }
      }
      if (state.tutorial?.action) tip = state.tutorial.done
        ? '„Weiterbauen“ beendet die Anleitung.'
        : 'Ziele mit dem Strahl auf die markierte Taste.';
      message(state.turning && tool !== 'move' ? 'Hand vor oder zurück zum Drehen · Loslassen zum Setzen' :
        state.joinTip || hint || tip, 205, 1100);
    }
    if (redo) {
      const y = options ? 5 : 174;
      panel(1490, y, 293, 158);
      button('redo', 1506, y + 18, 261, 110, blue);
      icon('redo', 1568, y + 73, 58);
      text('Vor', 1680, y + 75, 112);
    }
  }
  function offerTutorial() {
    panel(260, 16, 1280, 630, 67);
    // A tiny street made from the same toys the player will pick below.
    slab(595, 48, 610, 144, 72, blue, 0.008, 0.006);
    slab(601, 132, 598, 60, 30, '#83cb75', 0.009, 0.006);
    slab(621, 157, 558, 35, 18, '#405270', 0.010, 0.006);
    slab(1057, 64, 56, 56, 28, gold, 0.011, 0.006);
    preview(variants.tree[1], 698, 106, 104, null);
    preview(variants.house[0], 822, 102, 150, null);
    preview(variants.tree[0], 941, 119, 88, null);
    preview(variants.car[0], 1048, 151, 124, null);
    text('Wie möchtest du starten?', 900, 254, 1170, 61);
    text('Eine virtuelle Hand zeigt dir, wie du baust.', 900, 327, 1160, 44);
    text('Führe Daumen und Zeigefinger zusammen (Pinch)', 900, 395, 1160, 38, '#34597c');
    text('oder drücke den Auslöser am Controller.', 900, 440, 1160, 38, '#34597c');
    label('tutorial:skip', 'Selbst bauen', 314, 490, 530, blue);
    button('tutorial:start', 855, 490, 631, 106, gold);
    icon('play', 967, 543, 56);
    text('Tutorial starten', 1224, 545, 451, 44);
  }
  function dialog(state, menu, hint) {
    const { locked, height, size, smaller, bigger, widthCm, depth, roadsVisible, hasSave } = state;
    if (menu.page === 'cities') return drawCities({ panel, text, label, button, icon }, menu.library);
    if (menu.page === 'tutorial') return offerTutorial();
    if (menu.page === 'trial') {
      panel(289, 164, 1222, 340);
      text('Probefahrt   ·   ' + state.season + '   ·   Touren ' + state.trialTours, 900, 238, 1120, 46);
      label('pause', state.trialPaused ? 'Weiter' : 'Pause', 315, 313, 257, grey);
      label('evening', state.evening ? 'Tageslicht' : 'Abendlicht', 580, 313, 333, blue);
      label('close', 'Zurück zu meiner Stadt', 921, 313, 564, gold);
      return;
    }
    if (menu.page === 'place') {
      panel(289, 164, 1222, 340);
      text('Auf Boden oder Tisch zielen, dann pinchen.', 900, 238, 1120, 42);
      label('smaller', '−', 320, 313, 184, gold, smaller);
      text(size + ' %', 658, 366, 260, 46);
      label('bigger', '+', 810, 313, 184, gold, bigger);
      label('close', 'Abbrechen', 1010, 313, 468, blue);
      return;
    }
    const titles = {
      settings: 'Einstellungen',
      surface: 'Spielfläche',
      depth: 'Verdeckung',
      town: 'Meine Stadt',
      tours: 'Probefahrten',
      height: 'Höhe festlegen',
      confirm: 'Bist du sicher?',
    };
    panel(289, 4, 1222, 710);
    if (menu.page !== 'settings') {
      button('back', 321, 27, 119, 108, grey);
      icon('back', 381, 81, 61);
    } else icon('settings', 381, 81, 64);
    text(titles[menu.page], 900, 85, 805, 57);
    button('close', 1360, 27, 119, 108, grey);
    icon('close', 1420, 81, 52);
    function row(id, name, value, y, enabled = true) {
      button(id, 323, y, 1154, 92, grey, enabled);
      ctx.textAlign = 'left';
      text(name, 377, y + 48, 574);
      ctx.textAlign = 'right';
      text(value, 1420, y + 48, 452, 39, '#34597c');
      ctx.textAlign = 'center';
      ctx.globalAlpha = 1;
    }
    const altitude = height ? Math.round(height * 100) + ' cm' : 'Boden';
    switch (menu.page) {
      case 'settings':
        row('surface', 'Spielfläche', altitude + '   ›', 141, !locked);
        row('depth', 'Verdeckung', depth.label + '   ›', 233);
        row('town', 'Meine Stadt', '›', 325);
        row('tours', 'Probefahrten', '›', 417, !locked);
        ctx.textAlign = 'left';
        text('Bedienhand', 377, 557, 489);
        ctx.textAlign = 'center';
        for (const [side, name, x] of [['left', 'Links', 866], ['right', 'Rechts', 1172]]) {
          const active = menu.input.preferred === side;
          button('hand:' + side, x, 509, 305, 92, active ? gold : blue);
          text(name, x + (active ? 131 : 152), 557, 178);
          if (active) check(x + 252, 555);
        }
        label('tutorial:offer', 'Tutorial', 323, 601, 521, blue, !locked);
        label('exit', 'Beenden', 853, 601, 624);
        break;
      case 'surface': {
        label('floor', 'Boden', 323, 155, 564, height ? grey : gold);
        label('height', 'Höhe festlegen', 913, 155, 564, height ? gold : grey);
        label('asphalt', 'Straßenbelag ' + (roadsVisible ? 'an' : 'aus'), 323, 276, 564, roadsVisible ? blue : grey);
        label('evening', 'Abendlicht ' + (state.evening ? 'an' : 'aus'), 913, 276, 564, state.evening ? gold : grey);
        label('smaller', '−', 323, 399, 204, gold, smaller);
        text('Straßenbreite   ' + size + ' %', 900, 454, 645, 46);
        label('bigger', '+', 1273, 399, 204, gold, bigger);
        const level = height ? 'Höhe ' + altitude : 'Am Boden';
        const seasons = !state.disabledPacks?.includes('winter');
        label('seasons', 'Jahreszeiten ' + (seasons ? 'an' : 'aus'), 323, 520, 564, seasons ? gold : grey);
        label('sound', state.sound ? 'Ton an' : 'Ton aus', 913, 520, 564, state.sound ? gold : grey);
        const width = widthCm.toFixed(1).replace('.', ',') + ' cm';
        text('Straßenbreite ' + width + '   ·   ' + level + '   ·   Schattenrichtung ' + (state.light ?? 'Standard'),
          900, 666, 1100, 33);
        break;
      }
      case 'height':
        text('Halte Hand oder Controller auf die gewünschte Höhe.', 900, 266, 1090);
        text('Dann die Finger schließen oder den Auslöser drücken.', 900, 358, 1090);
        if (hint) text(hint, 900, 458, 1090, 36);
        label('close', 'Abbrechen', 580, 536, 640, blue);
        break;
      case 'depth':
        depthModes.forEach((mode, i) => {
          const x = 323 + (i % 2) * 590,
            y = 150 + Math.floor(i / 2) * 111;
          const active = depth.available && i === depth.mode;
          label('depth:' + i, mode, x, y, 564, active ? gold : grey, depth.available);
          if (active) check(x + 508, y + 53);
        });
        label(
          'info',
          menu.diagnostics ? 'Schließen' : 'Diagnose öffnen',
          323,
          394,
          menu.diagnostics ? 564 : 1154,
          blue,
        );
        if (menu.diagnostics) label('range', menu.range ? 'Verdeckung' : 'Entfernung', 913, 394, 564, blue);
        if (menu.diagnostics) {
          const [status, details] = depth.diagnostics;
          text(status, 900, 523, 1100, 37);
          text(details, 900, 567, 1100, 35);
          if (depth.debugInfo) {
            text(depth.debugInfo, 900, 611, 1100, 33);
            text(
              menu.range
                ? 'Gelb unter 1 m · Blau 1–2 m · Violett über 2 m'
                : 'Rot verdeckt · Grün sichtbar · Pink ohne Messwert',
              900,
              658,
              1100,
              33,
            );
          }
        } else text(hint || depth.label, 900, 579, 1100);
        break;
      case 'town':
        if (state.stats && !locked) text(state.stats, 900, 652, 1100, 37);
        label('nameCity', 'Speichern als …', 323, 140, 568, gold, !locked && state.occupied);
        label('cities', 'Städte laden', 909, 140, 568, blue);
        label('restore', 'Spielstart laden', 323, 255, 1154, grey, hasSave);
        label('sample', 'Beispielstadt öffnen', 323, 370, 1154, grey, !locked);
        label('empty', 'Stadt leeren', 323, 485, 1154, '#ffe0d3', !locked && state.occupied);
        break;
      case 'tours':
        text('Deine Stadt bleibt während der Probefahrt erhalten.', 900, 201, 1080, 39);
        label('tour', 'Stadtfest', 323, 273, 568, gold, !locked);
        label('harborTour', 'Hafeninsel', 909, 273, 568, blue, !locked);
        label('winterTour', 'Winterdorf', 323, 391, 568, blue, !locked);
        label('alpineTour', 'Alpenbahn', 909, 391, 568, blue, !locked);
        text('Wähle eine Stadt und platziere sie im Raum.', 900, 590, 1100, 38);
        break;
      case 'confirm': {
        const [question, answer] = confirmations[menu.pending];
        // A second pinch in the same place must never accept the prompt.
        const y = menu.pending === 'empty' || menu.pending === 'exit' ? 360 : 546;
        text(question, 900, 275, 1070, 45);
        label('back', 'Abbrechen', 323, y, 564, gold);
        label('confirm', answer, 913, y, 564, '#ffe0d3');
        break;
      }
    }
  }

  function paint(state, menu, hovered, hint) {
    const { choices, depth } = state;
    const guide = !menu.modal && !state.locked && state.tutorial;
    const key = [
      menu.page,
      menu.tab,
      guide?.step, guide?.total, guide?.title, guide?.instruction, guide?.action, guide?.done,
      menu.page === 'settings' && menu.input.preferred,
      menu.page === 'town' && state.stats,
      menu.page === 'cities' && menu.library.paintKey,
      state.season,
      state.trialTours,
      state.trialPaused,
      state.sound,
      menu.pending,
      menu.diagnostics,
      menu.range,
      state.locked,
      state.canMove,
      state.occupied,
      state.tool,
      state.disabledPacks,
      ...Object.values(choices),
      state.paused,
      state.hasSave,
      state.roadsVisible,
      state.undo,
      state.redo,
      state.lanes,
      state.direction,
      state.selected,
      state.roadStarted,
      state.roadMode,
      state.lightStarted,
      state.runwayTip,
      state.cableTip,
      state.lineStarted,
      state.ferryPending,
      state.railTip,
      state.shoreTip,
      state.moveTip,
      state.joinTip,
      state.turning,
      state.evening,
      state.size,
      state.widthCm,
      state.height,
      hint,
      ...hovered,
      menu.modal && depth.label,
      menu.page === 'surface' && state.light,
      menu.modal && depth.mode,
      menu.diagnostics && depth.diagnostics,
      menu.diagnostics && depth.debugInfo,
    ].join('|');
    if (key === previous) return;
    previous = key;
    season = state.seasonId;
    hover = hovered;
    suggested = guide?.action;
    solids.clear();
    toys.clear();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (guide) lesson(guide);
    else if (banner) banner.labels.visible = false;
    if (menu.modal) dialog(state, menu, hint);
    else build(state, menu, hint);
    map.needsUpdate = true;
    // Select events can arrive after repaint and before the next scene render.
    mesh.updateWorldMatrix(true, true);
  }
  return { mesh, paint, hit, target, dispose };
}
