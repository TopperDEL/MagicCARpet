import { Raycaster, Vector3 } from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { availableChoice, BuildMenu } from '../src/menu.js';
import { makeToolbar } from '../src/toolbar.js';
import { defaultChoices, packs, variants } from '../src/packs.js';
import { demo } from '../src/map.js';

const categoryX = { car: 311, service: 506, house: 701, tree: 896, play: 1091 };

function setup() {
  const calls = [];
  const state = {
    tool: 'road',
    choices: defaultChoices(),
    hasSave: true,
    occupied: true,
    size: 35,
    widthCm: 9.5,
    height: 0,
    smaller: true,
    bigger: true,
    lanes: 1,
    direction: 'both',
    selected: false,
    undo: false,
    redo: false,
    locked: false,
    canMove: false,
    depth: { available: false, label: 'Ohne Tiefe', diagnostics: ['Kein Zugriff', 'Test'] },
  };
  const api = {
    state: () => state,
    setTool(id) {
      state.tool = id;
      calls.push(id);
    },
    choose(i) {
      state.choices[state.tool] = i;
    },
    previewSample(testPacks) {
      state.demo = testPacks;
      calls.push(testPacks ? 'tour' : 'preview');
    },
    placeSample() {
      return state.demo ? 'trial' : true;
    },
    pauseTrial() {
      calls.push('pauseTrial');
    },
    scaleSample(step) {
      calls.push(step);
    },
    reset(id) {
      calls.push(id);
    },
    cancel() {
      calls.push('cancel');
    },
    roadMode(mode) {
      state.roadMode = mode;
    },
    lanes() {
      calls.push('lanes');
    },
    direction() {
      calls.push('direction');
    },
    undo() {
      calls.push('undo');
    },
    redo() {
      calls.push('redo');
    },
  };
  const room = Object.assign(state, {
    relocate() {
      calls.push('relocate');
    },
    restore() {
      calls.push('restore');
    },
    setHeight(y) {
      state.height = y;
    },
  });
  const menu = new BuildMenu(api, room, state.depth, () => calls.push('exit'));
  menu.sync();
  return { menu, state, calls };
}

test('direct model selection folds the tray and remembers a different toy in each category', () => {
  const { menu, state } = setup();
  for (const [tool, tabs] of Object.entries(packs)) {
    const models = tabs[0].toys;
    menu.choose(tool);
    assert.equal(menu.page, 'models');
    assert.equal(menu.modal, false);
    menu.choose('model:' + (models.length - 1));
    assert.equal(menu.page, 'build');
  }
  menu.choose('car');
  assert.deepEqual(state.choices, { car: 2, service: 3, house: 6, tree: 5, play: 7 });
  menu.choose('car');
  assert.equal(menu.page, 'build');
});

test('street options, diagnostics keep a pending stroke and selected section', () => {
  const { menu, calls } = setup();
  menu.choose('road');
  assert.equal(menu.page, 'road');
  menu.choose('lanes');
  menu.choose('direction');
  for (const action of ['settings', 'depth', 'info', 'back', 'close']) menu.choose(action);
  assert.deepEqual(calls, ['lanes', 'direction']);
  menu.choose('edit');
  menu.choose('settings');
  menu.choose('close');
  menu.choose('direction');
  menu.choose('road');
  assert.deepEqual(calls.slice(-3), ['edit', 'direction', 'road']);
});

test('replacing a town needs a separate confirmation, closing or backing out disarms it', () => {
  const { menu, calls } = setup();
  for (const action of ['empty', 'restore', 'sample', 'exit']) {
    menu.choose('settings');
    if (action !== 'exit') menu.choose('town');
    const page = menu.page;
    menu.choose(action);
    assert.equal(menu.modal, true);
    assert.equal(menu.page, 'confirm');
    menu.choose('back');
    assert.equal(menu.page, page);
    menu.choose(action);
    menu.choose('close');
    menu.choose('confirm');
  }
  assert.deepEqual(calls, []);
  menu.choose('settings');
  menu.choose('town');
  menu.choose('empty');
  menu.choose('confirm');
  assert.deepEqual(calls, ['empty']);
  assert.equal(menu.modal, false);
});

test('tracking loss cancels edits and recovery cancels a stale relocation prompt', () => {
  const { menu, state, calls } = setup();
  menu.choose('empty');
  state.locked = state.canMove = true;
  menu.sync();
  menu.choose('confirm');
  menu.choose('erase');
  menu.choose('relocate');
  state.locked = state.canMove = false;
  menu.sync();
  menu.choose('confirm');
  assert.deepEqual(calls, []);
  state.locked = state.canMove = true;
  menu.sync();
  menu.choose('relocate');
  menu.choose('confirm');
  assert.deepEqual(calls, ['cancel', 'relocate']);
});

// Cast rays against the actual raised buttons and models.
function canvasUI(t) {
  const labels = [];
  const noop = () => {};
  const ctx = {
    clearRect() {
      labels.length = 0;
    },
    fillText(value) {
      labels.push(value);
    },
    beginPath: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setLineDash: noop,
  };
  const canvas = { getContext: () => ctx };
  globalThis.document = { createElement: () => canvas };
  globalThis.Path2D = class {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.Path2D;
  });
  const { menu, state } = setup();
  const toolbar = makeToolbar();
  t.after(toolbar.dispose);
  const draw = () => toolbar.paint(state, menu, new Set(), '');
  const hit = (x, y) => {
    toolbar.mesh.updateMatrixWorld(true);
    const origin = new Vector3((x - 900) / 1200, (420 - y) / 1200, 1);
    return toolbar.hit(new Raycaster(origin, new Vector3(0, 0, -1)))?.action;
  };
  const tap = (x, y) => {
    const action = hit(x, y);
    assert.ok(action, 'Expected a button at ' + [x, y]);
    menu.choose(action);
    draw();
  };
  draw();
  return { hit, tap, draw, state, labels, menu, toolbar };
}

test('the default bar hides technical controls, consumes disabled areas and passes through clear space', (t) => {
  const { hit, tap, state, labels } = canvasUI(t);
  assert.deepEqual(labels, [
    'Wege', 'Verkehr', 'Dienste', 'Stadt', 'Natur', 'Freizeit', 'Bearbeiten', 'Radierer', 'Zurück',
    'Straße ziehen · Am + verlängern · Mehr unter Wege',
  ]);
  for (const [tool, x] of Object.entries(categoryX)) assert.equal(hit(x, 493), tool);
  assert.equal(hit(1504, 528), 'erase');
  assert.equal(hit(12, 12), undefined);
  assert.equal(hit(1650, 528), null);
  assert.equal(hit(102, 248), 'settings');
  tap(categoryX.car, 525);
  assert.equal(hit(1070, 180), 'model:1');
  tap(1070, 180);
  assert.equal(state.choices.car, 1);
  assert.equal(hit(1070, 180), undefined);
  tap(categoryX.house, 525);
  assert.equal(hit(1670, 181), 'model:6');
});

test('the meadow brush is in the first Nature tray and shows the current season', t => {
  const { tap, state, labels, draw } = canvasUI(t);
  state.season = 'Herbst';
  tap(categoryX.tree, 525);
  assert.ok(labels.includes('Wiese'));
  tap(1570, 190);
  assert.deepEqual(variants.tree[state.choices.tree], ['meadow', 0, 'Wiese']);
  assert.match(labels.join(' '), /Herbst .*Wiese/);
  state.season = 'Winter';
  draw();
  assert.match(labels.join(' '), /Winter .*Wiese/);
});

test('move mode is explicit, stays active on undo, and ends with Fertig or another tool', t => {
  const { hit, tap, draw, state, labels, menu } = canvasUI(t);
  assert.equal(state.tool, 'road');
  assert.equal(hit(1299, 514), 'move');
  tap(1299, 514);
  assert.equal(state.tool, 'move');
  assert.ok(labels.includes('Fertig'));
  assert.match(labels.join(' '), /Bearbeiten .*Pinch/);
  assert.equal(hit(1299, 514), 'finishMove');
  menu.choose('move'); // duplicated select before repaint
  assert.equal(state.tool, 'move');
  state.undo = true;
  state.moveTip = 'Drehknopf ziehen.';
  draw();
  assert.match(labels.join(' '), /Drehknopf ziehen/);
  tap(1687, 514);
  assert.equal(state.tool, 'move');
  tap(1299, 514);
  assert.equal(state.tool, 'road');
  tap(categoryX.house, 514);
  assert.equal(menu.page, 'models');
  tap(1299, 514);
  assert.equal(menu.page, 'build');
  assert.equal(state.tool, 'move');
  tap(categoryX.car, 514);
  assert.equal(state.tool, 'car');
  menu.choose('finishMove');
  assert.equal(state.tool, 'car');
  state.locked = true;
  menu.sync();
  menu.choose('move');
  assert.equal(state.tool, 'car');
});

test('settings select the active hand immediately, including while a room is locked', t => {
  const { hit, tap, draw, state, labels, menu } = canvasUI(t);
  menu.choose('hand:left');
  assert.equal(menu.input.preferred, 'right');
  state.locked = true;
  menu.sync();
  draw();
  tap(83, 248);
  assert.ok(labels.includes('Bedienhand'));
  assert.equal(hit(1019, 555), 'hand:left');
  assert.equal(hit(1325, 555), 'hand:right');
  tap(1019, 555);
  assert.equal(menu.input.preferred, 'left');
  assert.equal(menu.page, 'settings');
  tap(1325, 555);
  assert.equal(menu.input.preferred, 'right');
  assert.equal(hit(900, 643), 'exit');
});

test('floor and live diagnostics are reachable only inside settings, even without depth access', (t) => {
  const { hit, tap, state, labels, menu } = canvasUI(t);
  state.height = 0.7;
  tap(83, 248);
  assert.ok(menu.modal);
  assert.ok(labels.includes('Verdeckung'));
  assert.ok(labels.includes('Bedienhand'));
  tap(732, 181);
  tap(577, 190);
  assert.equal(state.height, 0);
  tap(380, 80);
  tap(700, 297);
  assert.equal(hit(586, 197), null);
  tap(910, 430);
  assert.ok(labels.includes('Kein Zugriff'));
  tap(1410, 76);
  assert.ok(!menu.modal);
  assert.ok(!labels.includes('Boden'));
});

test('picking a road section enables lane changes and locked tracking leaves recovery accessible', (t) => {
  const { hit, tap, draw, state } = canvasUI(t);
  tap(137, 507);
  tap(544, 246);
  assert.equal(hit(935, 242), null);
  state.selected = true;
  draw();
  assert.equal(hit(935, 242), 'lanes');
  state.locked = state.canMove = true;
  draw();
  assert.equal(hit(560, 465), 'restore');
  assert.equal(hit(1083, 465), 'relocate');
  assert.equal(hit(935, 242), undefined);
});

test('a repeated pinch at the same position cannot confirm a reset or relocation', (t) => {
  const { hit, tap, draw, state, menu } = canvasUI(t);
  for (const [action, y] of [
    ['restore', 308],
    ['sample', 423],
    ['empty', 561],
  ]) {
    menu.choose('settings');
    menu.choose('town');
    draw();
    tap(1100, y);
    menu.choose(action);
    assert.notEqual(hit(1100, y), 'confirm');
    menu.choose('back');
    assert.equal(menu.page, 'town');
    menu.close();
  }
  state.locked = state.canMove = true;
  draw();
  tap(1100, 472);
  assert.notEqual(hit(1100, 472), 'confirm');
  assert.equal(hit(1100, 600), 'confirm');
});

test('sample preview allows resizing and cancellation without replacing the saved town', () => {
  const { menu, calls, state } = setup();
  menu.choose('sample');
  menu.choose('confirm');
  assert.equal(menu.page, 'place');
  menu.choose('smaller');
  menu.choose('bigger');
  menu.choose('close');
  assert.deepEqual(calls, ['preview', -1, 1, 'cancel']);
  menu.choose('sample');
  menu.choose('confirm');
  state.locked = true;
  menu.sync();
  assert.equal(menu.page, 'build');
  assert.deepEqual(calls.slice(-2), ['preview', 'cancel']);
});

test('each pack tab can be hit and remembers the selection when reopened', (t) => {
  const { tap, hit, state, labels, menu } = canvasUI(t);
  for (const [tool, tabs] of Object.entries(packs)) {
    const x = categoryX[tool];
    const width = Math.min(440, 1780 / tabs.length);
    for (const [i, tab] of tabs.entries()) {
      tap(x, 525);
      assert.ok(labels.includes(tab.title));
      tap(900 + (i + 0.5 - tabs.length / 2) * width, 54);
      const step = Math.min(200, 1400 / tab.toys.length);
      const left = 1070 - step * tab.toys.length / 2;
      for (const [j, toy] of tab.toys.entries()) {
        assert.ok(labels.includes(toy[2]));
        assert.equal(hit(left + (0.5 + j) * step, 190), 'model:' + (tab.start + j));
      }
      tap(left + step / 2, 190);
      assert.equal(state.choices[tool], tab.start);
      tap(x, 525);
      assert.equal(menu.tab, i);
      tap(x, 525);
    }
  }
});

test('service choices explain which vehicles arrive automatically and leisure keeps its own help', t => {
  const { tap, state, labels, draw } = canvasUI(t);
  tap(categoryX.service, 525);
  assert.ok(labels.includes('Feuerwache') && !labels.includes('Feuerwehr'));
  assert.ok(labels.includes('Bank'));
  tap(1370, 190);
  assert.deepEqual(variants.service[state.choices.service], ['bank', 0, 'Bank']);
  assert.match(labels.join(' '), /Bankräuber/);
  tap(categoryX.service, 525);
  tap(770, 190);
  assert.deepEqual(variants.service[state.choices.service], ['depot', 0, 'Feuerwache']);
  assert.match(labels.join(' '), /Feuerwehr rückt von selbst aus/);
  tap(categoryX.service, 525);
  tap(900, 54); // Eisrunde
  assert.ok(labels.includes('Eistheke') && !labels.includes('Eiswagen'));
  tap(1070, 190);
  assert.deepEqual(variants.service[state.choices.service], ['depot', 9, 'Eistheke']);
  assert.ok(labels.some(label => /Eiswagen/.test(label)));
  state.choices.service = packs.service[3].start;
  draw();
  assert.ok(labels.some(label => /Räumwagen/.test(label)));
  state.disabledPacks = ['winter'];
  draw();
  assert.ok(labels.some(label => /Abschlepper/.test(label)));
  assert.ok(!labels.some(label => /Räumwagen/.test(label)));
  tap(categoryX.play, 525);
  tap(1600, 54); // Musikautos
  tap(770, 190);
  assert.deepEqual(variants.play[state.choices.play], ['car', 26, 'Glocke']);
  assert.ok(labels.some(label => label.includes('Freizeit → Musikstraße')));
});

test('a late selection from a hidden tab cannot change the active toy', () => {
  const { menu, state } = setup();
  menu.choose('car');
  menu.choose('tab:1');
  menu.choose('model:2');
  assert.equal(state.choices.car, 0);
  assert.equal(menu.page, 'models');
  menu.choose('model:8');
  assert.equal(state.choices.car, 8);
});

const packIds = [...new Set(Object.values(packs).flat().map(tab => tab.id))]
  .filter(id => id !== 'base');

test('solo mode leaves the base tools, opens each pack and preserves the global model indices', () => {
  const { state, menu } = setup();
  for (const id of packIds) {
    state.disabledPacks = packIds.filter(other => other !== id);
    for (const [tool, tabs] of Object.entries(packs)) {
      for (const tab of tabs) {
        const enabled = ['base', id].includes(tab.id);
        for (let i = tab.start; i < tab.start + tab.toys.length; i++) {
          assert.equal(availableChoice(tool, i, state.disabledPacks) === i, enabled);
        }
      }
    }
    assert.ok(menu.openPack(id));
    const active = packs[state.tool][menu.tab];
    assert.equal(active.id, id);
    const last = active.start + active.toys.length - 1;
    menu.choose('model:' + last);
    assert.equal(state.choices[state.tool], last);
    assert.equal(menu.page, 'build');
    assert.ok(menu.openPack(id));
    assert.equal(state.choices[state.tool], last);
    for (const other of state.disabledPacks) assert.equal(menu.openPack(other), false);
  }
});

test('with no add-ons the bar has no blank slots or hidden category hit targets, and water remains available', t => {
  const { tap, hit, state, labels, draw, menu } = canvasUI(t);
  state.disabledPacks = [...packIds, 'base', 'water'];
  draw();
  assert.deepEqual(labels.slice(0, 7), ['Wege', 'Verkehr', 'Stadt', 'Natur', 'Bearbeiten', 'Radierer', 'Zurück']);
  assert.ok(!labels.includes('Dienste') && !labels.includes('Freizeit'));
  for (const [i, tool] of ['road', 'car', 'house', 'tree'].entries()) {
    assert.equal(hit(21 + (i + 0.5) * 292.5, 525), tool);
  }
  assert.equal(hit(1504, 528), 'erase');
  menu.choose('service');
  menu.choose('play');
  assert.equal(state.tool, 'road');
  tap(1042, 525);
  assert.ok(labels.includes('Bäume & Wiese') && !labels.includes('Gewässer'));
  assert.equal(hit(900, 54), 'tab:0');
  tap(192, 525);
  assert.equal(menu.page, 'road');
  assert.ok(!labels.includes('Gleis'));
  menu.choose('mode:rail'); // delayed pinch after disabling the pack
  assert.equal(menu.page, 'road');
  assert.equal(hit(1345, 84), 'mode:river');
  assert.equal(hit(1642, 84), 'mode:lake');
  tap(1345, 84);
  assert.equal(state.roadMode, 'river');
  state.disabledPacks = [];
  draw();
  assert.equal(hit(categoryX.service, 525), 'service');
  assert.equal(hit(categoryX.play, 525), 'play');
});

test('switches repaint open trays and ignore stale pinches on a previously visible tab or model', t => {
  const { hit, state, labels, draw, menu } = canvasUI(t);
  menu.choose('car');
  draw();
  assert.ok(labels.includes('Stadtflitzer'));
  state.disabledPacks = ['city-cars'];
  draw(); // all other state, including the selected model, stays unchanged
  assert.ok(!labels.includes('Stadtflitzer'));
  assert.equal(hit(545, 54), 'tab:2');
  menu.choose('tab:1');
  assert.equal(menu.tab, 0);
  menu.choose('tab:2');
  const train = packs.car[2].start;
  state.disabledPacks.push('railway');
  menu.choose('model:' + train);
  assert.equal(state.choices.car, 0);
  assert.equal(menu.page, 'models');
  menu.sync();
  draw();
  assert.equal(menu.tab, 0);
  assert.ok(labels.includes('Flitzer') && !labels.includes('Personenzug'));
  assert.equal(hit(1070, 190), 'model:1');
  menu.choose('model:' + train);
  assert.equal(state.choices.car, 0);
});

test('a remaining service replaces a disabled first choice and losing the whole section returns to road', t => {
  const { tap, state, labels, draw, menu } = canvasUI(t);
  state.disabledPacks = ['city-services', 'construction'];
  draw();
  tap(categoryX.service, 525);
  assert.ok(labels.includes('Eistheke'));
  assert.ok(!labels.includes('Alltag') && !labels.includes('Notruf'));
  assert.equal(menu.tab, 2);
  assert.equal(state.choices.service, packs.service[2].start);
  state.disabledPacks.push('ice-cream');
  menu.sync();
  draw();
  assert.equal(menu.tab, 3);
  assert.ok(labels.includes('Betriebshof'));
  assert.equal(state.choices.service, packs.service[3].start);
  state.disabledPacks.push('road-crew');
  menu.sync();
  draw();
  assert.equal(state.tool, 'road');
  assert.equal(menu.page, 'build');
  assert.ok(!labels.includes('Dienste'));
});

test('opening a multi-tab pack remembers its instrument car, but cannot interrupt a dialog or a lost anchor', t => {
  const { tap, menu, labels, draw, state, hit } = canvasUI(t);
  state.disabledPacks = packIds.filter(id => id !== 'music-road');
  assert.ok(menu.openPack('music-road'));
  draw();
  const firstTab = labels.indexOf('Zurück') + 1;
  assert.deepEqual(labels.slice(firstTab, firstTab + 2), ['Musikstraße', 'Musikautos']);
  assert.equal(hit(680, 54), 'tab:3');
  assert.equal(hit(1120, 54), 'tab:4');
  tap(1120, 54);
  tap(770, 190);
  menu.choose('road');
  assert.ok(menu.openPack('music-road'));
  assert.equal(menu.tab, 4);
  assert.deepEqual(variants.play[state.choices.play], ['car', 26, 'Glocke']);
  menu.choose('settings');
  assert.equal(menu.openPack('music-road'), false);
  assert.equal(menu.page, 'settings');
  menu.close();
  state.locked = true;
  assert.equal(menu.openPack('music-road'), false);
  assert.equal(menu.page, 'build');
});

test('farm and fairground toys explain the optional goals in their own tabs', t => {
  const { state, menu, labels, draw } = canvasUI(t);
  for (const [id, tool, name, hint] of [
    ['farm-animals', 'tree', 'Futterstelle', /Herzen/],
    ['fairground', 'play', 'Festlicht', /Gäste/],
  ]) {
    assert.ok(menu.openPack(id));
    const tab = packs[tool][menu.tab];
    const index = tab.start + tab.toys.findIndex(toy => toy[2] === name);
    menu.choose('model:' + index);
    draw();
    assert.equal(variants[tool][state.choices[tool]][2], name);
    assert.match(labels.join(' '), hint);
  }
});

test('solo hints for winter and dinosaurs never require a hidden tool', t => {
  const { state, menu, labels, draw } = canvasUI(t);
  state.disabledPacks = ['road-crew', 'farm-animals'];
  menu.openPack('winter');
  menu.close();
  draw();
  assert.match(labels.join(' '), /Lift/);
  assert.doesNotMatch(labels.join(' '), /Geräumter/);
  menu.openPack('dinosaurs');
  menu.choose('model:' + (packs.play[menu.tab].start + 3));
  draw();
  assert.match(labels.join(' '), /Dinos/);
  assert.doesNotMatch(labels.join(' '), /Zaun/);
});

test('the open pack tour stays modal and always goes back without replacing the town', () => {
  const { menu, state, calls } = setup();
  for (const end of ['close', 'tracking']) {
    menu.choose('settings');
    menu.choose('tours');
    menu.choose('tour');
    assert.equal(menu.page, 'place');
    menu.place();
    assert.equal(menu.page, 'trial');
    assert.equal(menu.modal, true);
    menu.choose('empty');
    menu.choose('confirm');
    menu.choose('pause');
    if (end === 'close') menu.choose('close');
    else {
      state.locked = true;
      menu.sync();
    }
    assert.equal(menu.page, 'build');
  }
  assert.deepEqual(calls, ['tour', 'pauseTrial', 'cancel', 'tour', 'pauseTrial', 'cancel']);
});

// Exercise the real CityStore, menu controller and raised buttons together.
// Only browser storage, the live XR poses and scene replacement are simulated.
function cityUI(t) {
  const ui = canvasUI(t);
  const { menu, tap } = ui;
  const store = menu.library.store;
  const records = new Map(), anchors = new Map(), opened = [];
  store.storage = {
    get length() { return records.size; },
    key: i => [...records.keys()][i],
    setItem: (key, value) => records.set(key, value),
    getItem: key => records.get(key) ?? null,
    removeItem: key => records.delete(key),
  };
  const town = { ...demo(), height: 0.72, handleId: 'desk' };
  const world = { position: { y: 0 } };
  Object.assign(menu.api, {
    snapshot: () => structuredClone(town),
    notify() {},
    previewCity() {},
    moveSample() {},
  });
  Object.assign(menu.room, {
    cities: {
      clear() {},
      setEntries() {},
      here: id => anchors.has(id),
      located: id => anchors.get(id),
    },
    world,
    beginPlacement(y) { world.position.y = y; },
    cancelPlacement() { world.position.y = town.height; },
    openCity(layout, match) { opened.push({ layout, match }); },
  });
  function townMenu() {
    tap(83, 248);
    tap(900, 406);
    assert.equal(menu.page, 'town');
  }
  return { ...ui, townMenu, town, store, anchors, opened };
}

test('XR keyboard saves a named city and a repeated save pinch cannot overwrite it', t => {
  const { tap, hit, menu, labels, townMenu, store, town } = cityUI(t);
  townMenu();
  tap(600, 193);
  assert.equal(hit(1444, 614), null);
  tap(260, 374);  // A
  tap(1476, 261); // ü
  tap(292, 614);  // digits
  tap(361, 261);  // 2
  assert.ok(labels.includes('Aü2▏'));
  tap(1444, 614);
  assert.equal(menu.page, 'build');
  const [entry] = store.list();
  assert.equal(entry.name, 'Aü2');
  town.height = 0.93;
  townMenu();
  tap(600, 193);
  tap(1444, 614);
  assert.notEqual(hit(1444, 614), 'replaceCity');
  assert.equal(store.read(entry.id).height, 0.72);
  tap(560, 435);
  assert.equal(menu.library.view, 'name');
  tap(1444, 614);
  tap(1224, 435);
  assert.equal(store.list().length, 1);
  assert.equal(store.read(entry.id).height, 0.93);
});

test('named cities repaint when room matches change and filter across pages', t => {
  const { townMenu, store, town, anchors, hit, tap, labels, draw, opened } = cityUI(t);
  for (let i = 0; i < 5; i++) store.save('Ort ' + i, { ...town, handleId: 'room-' + i });
  const entries = store.list();
  const local = entries[4];
  townMenu();
  tap(1193, 193);
  assert.equal(hit(600, 195), 'city:' + entries[0].id);
  tap(1452, 630);
  assert.equal(hit(600, 195), 'city:' + local.id);
  assert.ok(!labels.includes('Hier erkannt'));
  const pose = { x: 1, z: 2 };
  anchors.set(local.handleId, pose);
  draw();
  assert.ok(labels.includes('Hier erkannt'));
  tap(540, 630);
  assert.ok(labels.includes('Alle Städte'));
  assert.equal(hit(600, 195), 'city:' + local.id);
  assert.equal(hit(600, 302), null);
  assert.equal(hit(1452, 630), null);
  anchors.clear();
  draw();
  assert.equal(hit(600, 195), null);
  tap(540, 630);
  assert.equal(hit(600, 195), 'city:' + entries[0].id);
  tap(600, 195);
  assert.equal(hit(578, 615), null);
  anchors.set(entries[0].handleId, pose);
  draw();
  assert.equal(hit(578, 615), 'original');
  tap(578, 615);
  assert.deepEqual(opened, [{ layout: store.read(entries[0].id), match: pose }]);
});

test('when tracking is lost, city placement remains available without changing the saved anchor', t => {
  const { townMenu, store, town, state, menu, draw, hit, tap, opened } = cityUI(t);
  const entry = store.save('Ferien', town);
  state.locked = state.canMove = true;
  menu.sync();
  draw();
  townMenu();
  assert.equal(hit(600, 193), null);
  tap(1193, 193);
  tap(600, 195);
  assert.equal(hit(578, 615), null);
  tap(1224, 615);
  assert.ok(menu.placing);
  tap(1182, 372);
  assert.equal(menu.room.world.position.y, 0.72);
  tap(591, 372);
  assert.ok(!menu.placing);
  assert.equal(opened.length, 0);
  tap(1224, 615);
  menu.place({ x: 2, z: 3 });
  assert.equal(menu.page, 'build');
  assert.deepEqual(opened, [{ layout: { ...town, handleId: null, height: 0 }, match: null }]);
  assert.deepEqual(store.read(entry.id), town);
});

test('removing a named copy needs a second target and protects newer versions and sibling saves', t => {
  const { townMenu, hit, tap, store, town, menu, opened } = cityUI(t);
  const a = store.save('Birkenweg', town);
  store.save('Eichenweg', town);
  townMenu();
  tap(1193, 193);
  const first = store.list()[0];
  const sibling = store.list()[1];
  tap(600, 195);
  tap(900, 478);
  assert.notEqual(hit(900, 478), 'confirmRemove');
  tap(562, 615);
  assert.equal(store.list().length, 2);
  tap(900, 478);
  store.save(first.name, town, first);
  tap(1224, 615);
  assert.match(menu.library.error, /geändert/);
  assert.deepEqual(store.read(a.id), town);
  assert.equal(store.list().length, 2);
  menu.close();
  menu.choose('settings');
  menu.choose('town');
  menu.choose('cities');
  for (const action of ['city:' + first.id, 'removeCity', 'confirmRemove']) menu.choose(action);
  assert.deepEqual(store.list(), [sibling]);
  assert.deepEqual(store.read(sibling.id), town);
  assert.equal(opened.length, 0);
});

test('the previous unsaved layout can be reopened in-session without replacing the named snapshot', t => {
  const { townMenu, menu, tap, store, town, opened } = cityUI(t);
  const entry = store.save('Ferien', { ...town, height: 0.1 });
  townMenu();
  tap(1193, 193);
  tap(600, 195);
  tap(1224, 615);
  menu.place({ x: 1, z: 2 });
  town.height = 0.1;
  menu.choose('settings');
  menu.choose('town');
  menu.choose('cities');
  const previous = menu.library.rows().rows[0];
  assert.ok(previous.temporary);
  menu.choose('city:' + previous.id);
  menu.choose('removeCity');
  assert.equal(menu.library.view, 'detail');
  menu.choose('elsewhere');
  menu.choose('switchHeight');
  menu.place({ x: 2, z: 4 });
  assert.equal(opened[1].layout.height, 0.72);
  assert.equal(store.read(entry.id).height, 0.1);
  assert.equal(store.list().length, 1);
});

test('evening lights have a dedicated button in the surface dialog and trial', t => {
  const { tap, hit, menu, labels, draw, state } = canvasUI(t);
  menu.api.toggleEvening = () => { state.evening = !state.evening; };
  tap(83, 248);
  tap(732, 181);
  assert.equal(hit(1160, 330), 'evening');
  tap(1160, 330);
  assert.ok(labels.includes('Abendlicht an'));
  tap(1160, 330);
  assert.ok(labels.includes('Abendlicht aus'));
  menu.close();
  menu.choose('settings');
  menu.choose('tours');
  menu.choose('tour');
  menu.place();
  draw();
  assert.equal(hit(741, 370), 'evening');
  tap(741, 370);
  assert.ok(labels.includes('Tageslicht'));
  assert.equal(menu.page, 'trial');
});

test('Wege opens in one tap and switches between every path tool with undo and redo visible', t => {
  const { tap, hit, state, menu, draw, labels } = canvasUI(t);
  state.undo = state.redo = true;
  draw();
  tap(categoryX.house, 525);
  for (const [i, mode] of ['plain', 'bridge', 'tunnel', 'signal', 'rail', 'river', 'lake'].entries()) {
    const x = 115 + i * 210;
    tap(137, 507);
    assert.equal(state.tool, 'road');
    assert.ok(labels.includes('Straße ändern'));
    assert.equal(hit(1640, 76), 'redo');
    assert.equal(hit(x, 84), 'mode:' + mode);
    tap(x, 84);
    assert.equal(state.roadMode, mode);
    assert.equal(menu.page, 'build');
    assert.equal(hit(x, 84), undefined);
    assert.ok(labels.includes('Wege'));
  }
  assert.match(labels.join(' '), /Ufer zeichnen/);
  state.shoreTip = 'Tippe zum Schließen auf den Startpunkt.';
  draw();
  assert.ok(labels.includes(state.shoreTip));
});

test('railway tray offers trains and stations and points to the common track tool', t => {
  const { tap, labels, menu, draw, state } = canvasUI(t);
  assert.ok(menu.openPack('railway'));
  draw();
  assert.deepEqual(labels.slice(-4), ['Personenzug', 'Güterzug', 'Bahnhof', 'Güterbahnhof']);
  tap(770, 190);
  assert.match(labels.join(' '), /Gleise zeichnest du unter Wege/);
  tap(137, 507);
  tap(1155, 84);
  assert.equal(state.roadMode, 'rail');
  state.railTip = 'Wähle das Gleisende.';
  draw();
  assert.ok(labels.includes(state.railTip));
  for (const [x, hint] of [[1170, /Fahrgäste/], [1370, /Fracht/]]) {
    tap(categoryX.car, 525);
    tap(x, 190);
    assert.match(labels.join(' '), hint);
  }
});

test('the harbor tour opens a separate preview without confirming a replacement', () => {
  const { menu, state, calls } = setup();
  menu.choose('settings');
  menu.choose('tours');
  menu.choose('harborTour');
  assert.equal(state.demo, 'harbor');
  assert.equal(menu.page, 'place');
  menu.place();
  assert.equal(menu.page, 'trial');
  menu.choose('close');
  assert.deepEqual(calls, ['tour', 'cancel']);
});

test('the first event after painting hits the remote stand before a render frame', t => {
  const { toolbar, menu, draw } = canvasUI(t);
  toolbar.mesh.position.set(3, 1, -2);
  menu.choose('house');
  draw();
  const cast = p => toolbar.hit(new Raycaster(p, new Vector3(0, 0, -1)))?.action;
  const gear = new Vector3((84 - 900) / 1200, (420 - 248) / 1200, 1);
  assert.equal(cast(gear), undefined);
  assert.equal(cast(gear.add(toolbar.mesh.position)), 'settings');
});

test('all four previews have their own page separate from saves and destructive town actions', t => {
  const { tap, menu, hit, labels } = canvasUI(t);
  const names = [];
  menu.api.previewSample = variant => names.push(variant);
  for (const [x, y, action] of [[600, 326, 'tour'], [1190, 326, 'harborTour'],
    [600, 444, 'winterTour'], [1190, 444, 'alpineTour']]) {
    tap(83, 248);
    assert.equal(hit(900, 463), 'tours');
    tap(900, 463);
    assert.equal(menu.page, 'tours');
    assert.ok(!labels.includes('Stadt leeren'));
    assert.equal(hit(x, y), action);
    tap(x, y);
    assert.equal(menu.page, 'place');
    tap(1200, 364);
  }
  assert.deepEqual(names, [true, 'harbor', 'winter', 'alpine']);
});

test('the hint changes as a connector appears, snaps or a pinch begins without changing tools', t => {
  const { state, labels, draw } = canvasUI(t);
  for (const text of ['Ziele auf das Plus, bis es gelb wird.', 'Anschluss gefunden · Hier verbinden']) {
    state.joinTip = text;
    draw();
    assert.equal(labels.at(-1), text);
  }
  state.joinTip = null;
  state.tool = 'house';
  state.choices.house = 0;
  draw();
  assert.match(labels.join(' '), /Pinch halten/);
  state.turning = true;
  draw();
  assert.match(labels.join(' '), /Loslassen zum Setzen/);
  state.turning = false;
  draw();
  assert.doesNotMatch(labels.join(' '), /Loslassen/);
});

test('the seasons tab updates the same four slots as the town changes', t => {
  const { menu, state, draw, labels } = canvasUI(t);
  menu.openPack('winter');
  for (const [seasonId, season, figure, tree] of [
    ['autumn', 'Herbst', 'Kürbisstand', 'Herbstbaum'],
    ['winter', 'Winter', 'Schneemann', 'Festbaum'],
    ['spring', 'Frühling', 'Blumenwagen', 'Blütenbaum'],
    ['summer', 'Sommer', 'Grillstation', 'Apfelbaum'],
  ]) {
    Object.assign(state, { seasonId, season });
    draw();
    for (const name of ['Jahreszeiten', seasonId === 'winter' ? 'Rodelberg' : 'Sommerrodelbahn', figure, tree])
      assert.ok(labels.includes(name), name);
    assert.deepEqual(variants.tree[state.choices.tree].slice(0, 2), ['winter', 0]);
  }
});

test('the surface switch toggles the existing seasons pack without changing any other pack', t => {
  const { tap, hit, menu, labels, state, draw } = canvasUI(t);
  state.disabledPacks = ['parking'];
  menu.api.setPacks = ids => { state.disabledPacks = ids; };
  tap(83, 248);
  tap(732, 181);
  assert.equal(hit(560, 575), 'seasons');
  assert.equal(hit(1160, 575), 'sound');
  assert.ok(labels.includes('Jahreszeiten an'));
  tap(560, 575);
  assert.deepEqual(state.disabledPacks, ['parking', 'winter']);
  assert.ok(labels.includes('Jahreszeiten aus'));
  assert.equal(menu.page, 'surface');
  tap(560, 575);
  assert.deepEqual(state.disabledPacks, ['parking']);
  state.disabledPacks = ['winter'];
  draw();
  assert.ok(labels.includes('Jahreszeiten aus'));
  menu.close();
  menu.choose('seasons');
  assert.deepEqual(state.disabledPacks, ['winter']);
});
