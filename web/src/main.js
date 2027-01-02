import { connections, layoutError, roadEdit } from './connections.js';
import { addMeadow, hitMeadow, meadowGuide } from './meadow.js';
import { SUMMER_TIME, WINTER_TOUR_START, seasonNames } from './seasons.js';
import { moveMode } from './move-mode.js';
import { joinGuide } from './join-guide.js';
import { pickToy, rotatable, turnGuide } from './placement.js';
import { site } from './site.js';
import { packIds, syncPackTraffic, visibleTown } from './pack-filter.js';
import { availableChoice } from './menu.js';
import {
  heightAt, addTerrain, addSummit, hitTerrain, terrainGuide,
} from './terrain.js';
import { planParking, addParking, parkingAt } from './parking.js';
import { hitNote, planNote } from './music.js';
import { score } from './instruments.js';
import { alpineTown } from './alpine-town.js';
import { winterTown } from './winter-town.js';
import { brushDig } from './dig.js';
import { harborTown } from './harbor-town.js';
import { hitFerry } from './ferry.js';
import { FerryTool, removeFerry } from './ferry-tool.js';
import { ferryGuide } from './ferry-guide.js';
import { addFreighter, cargoPath, hitFreighter, waterside } from './freight.js';
import {
  addRail, railSegments, removeRail, validRails,
  MIN_TRACK, RAIL_WIDTH, addTrain, planTrain, removeTrain, railPath,
} from './rail.js';
import { addWater, hitWater, riverPath } from './water.js';
import { Shoreline, waterGuide } from './water-tools.js';
import { addCablePath, cableConflict, MIN_CABLE, snapCable, cablePath, removeCablePost } from './cable.js';
import { isAnimal } from './wildlife.js';
import { addFence, hitFence, snapFence } from './fences.js';
import { toggleSignal, pruneSignals } from './signals.js';
import { gradeAt } from './structures.js';
import { MIN_RUNWAY, MAX_RUNWAY, JET_RUNWAY, runwayFrom } from './runway.js';
import { playableTown } from './city-store.js';
import { addGarland, fitsGarland, removeToy } from './garlands.js';
import { showcase } from './showcase.js';
import { GETAWAY } from './getaway.js';
import { Services, access, buildJob } from './services.js';
import { supplyLocation } from './logistics.js';
import { usageLabel } from './usage.js';
import * as T from 'three';
import {
  profile,
  point,
  project,
  roadWidth,
  sectionOf,
  changeSection,
  onRoad,
  blank,
  demo,
  clamp,
  validPoint,
  distance,
  occupied,
  MIN_STRUCTURE,
  structureConflict,
  nearest,
  snap,
  prune,
  roadStroke,
} from './map.js';
import {
  MIN_SIZE,
  MAX_SIZE,
  DEFAULT_SIZE,
  sizeOf,
  metres,
  scaleControls,
  resized,
  applyScale,
  sampleOffset,
} from './scale.js';
import { Traffic } from './traffic.js';
import { makeModel, parts } from './models.js';
import { landscape, batch } from './land.js';
import { setupXR } from './xr.js';
import { resetDepthUnpack } from './occlusion.js';
import { defaultChoices, variants, wayEnabled, wayToys } from './packs.js';
import { welcome, unsupported, $ } from './ui.js';

welcome();
if (!navigator.xr || !window.isSecureContext) unsupported();
else
  navigator.xr.isSessionSupported('immersive-ar').then((supported) => {
    if (supported) start();
    else unsupported();
  }, unsupported);

function start() {
  const canvas = $('game'),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.1, 360);
  // Keep the room pose independent of the model scale and its pivot.
  const root = new T.Group(),
    world = new T.Group();
  scene.add(root);
  root.add(world);
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    const msg = document.createElement('p');
    msg.textContent =
      'Little Lanes braucht WebGL 2. Bitte öffne das Spiel in einem Browser mit aktivierter Grafikbeschleunigung.';
    $('status').textContent = msg.textContent;
    return;
  }
  const sun = new T.DirectionalLight(0xffefd7, 2.24);
  sun.position.set(-72, 104, 49);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.021;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 2;
  world.add(sun, sun.target, new T.HemisphereLight(0xfffaff, 0xd1d3da, 1.94));

  const storage = site.autosave;
  let town = blank(),
    paused = false,
    tool = 'road',
    roadMode = 'plain',
    models = defaultChoices(),
    audio,
    timer;
  let roadsVisible = true,
    saved = null,
    handleId = null,
    height = 0;
  const history = [],
    future = [];
  function notify(msg, ms = 2300) {
    clearTimeout(timer);
    $('toast').textContent = msg;
    $('toast').hidden = !msg;
    if (msg) timer = setTimeout(() => notify(''), ms);
  }
  function readSave() {
    try {
      const data = JSON.parse(localStorage.getItem(storage));
      if (data?.nodes && data?.items && data?.edges && data?.cars) return playableTown(data);
    } catch {
      notify('Der Browser blockiert das Speichern.');
    }
    return null;
  }
  function snapshot() {
    return { ...town, handleId, height };
  }
  function save(data = snapshot()) {
    // Write the anchor handle and the layout atomically. Never save XR poses,
    // passthrough imagery, room meshes, or access tokens on a server.
    try {
      localStorage.setItem(storage, JSON.stringify(data));
      return true;
    } catch {
      notify('Speichern im Browser nicht möglich');
      return false;
    }
  }
  let sound = true;
  const playNote = score();
  const play = (pad, car) => { if (sound) playNote(audio, pad, car); };
  function tone(hz = 480) {
    if (!sound || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const osc = audio.createOscillator(),
      gain = audio.createGain(),
      t = audio.currentTime;
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(hz * 1.58, t + 0.09);
    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.145);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }
  const routes = new Services({ saveConstruction: save });
  let disabledPacks = [], visible = town;
  const enabled = id => !disabledPacks.includes(id);
  const current = () => tool === 'road' ? wayToys[roadMode] : variants[tool]?.[models[tool]];
  let traffic, land, drag, roadStart, stats, statsRevision;
  let drawing = profile(),
    selected = null;
  function selection() {
    return selected && town.edges.find((e) => e.a === selected.a && e.b === selected.b);
  }
  function markSelection() {
    const edge = selection();
    if (!edge) selected = null;
    land.highlight(edge ? sectionOf(town, edge) : null);
  }
  function configure(property) {
    const edge = selection();
    if (tool === 'edit' && !edge) return notify('Wähle zuerst einen Straßenabschnitt.');
    if (tool !== 'edit' && tool !== 'road') return;
    const before = edge ? profile(edge) : drawing;
    const choices = property === 'lanes' ? [1, 2, 3] : ['both', 'forward', 'reverse'];
    const first = choices.indexOf(before[property]);
    for (let i = 1; i < choices.length; i++) {
      const after = { ...before, [property]: choices[(first + i) % choices.length] };
      if (!edge) {
        drawing = after;
        tone(395);
        return;
      }
      const next = structuredClone(town);
      if (!changeSection(next, next.edges[town.edges.indexOf(edge)], after)) continue;
      for (const item of next.items) {
        if (item.type === 'parking' && item.variant === 0)
          Object.assign(item, parkingAt(next, item.node));
      }
      if (layoutError(next)) continue;
      edit(next);
      if (i > 1) notify('Zu wenig Platz für die breitere Straße. Nächste passende Einstellung aktiv.');
      return;
    }
    notify('Prüfe, ob die Straße an eine Rampe, ein Parkhaus oder einen Anleger anschließt.');
  }
  const trace = new T.Group(),
    pathMesh = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ color: 0x314866, transparent: true, opacity: 0.65, depthWrite: false }),
    );
  pathMesh.rotation.x = -Math.PI / 2;
  const ring = new T.Mesh(
    new T.RingGeometry(0.24, 0.34, 32),
    new T.MeshBasicMaterial({ color: 0xffe536, depthTest: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 8;
  ring.visible = false;
  world.add(trace, ring);
  const surface = waterGuide(world), shore = new Shoreline();
  const waterKind = () => current()?.[0] === 'water' ? (current()[1] ? 'lake' : 'river') : null;
  const mountainBrush = terrainGuide(world), grassBrush = meadowGuide(world);
  const paintingGrass = () => current()?.[0] === 'meadow';
  const sculpting = () => current()?.[0] === 'terrain';
  const trackTool = () => current()?.[0] === 'rail' && current()[1] === 4;
  const trainTool = () => current()?.[0] === 'rail' && current()[1] < 2;
  const shipTool = () => current()?.[0] === 'harbor' && current()[1] < 2;
  const lineTool = () => trackTool() || shipTool() || waterKind();
  const ferryTool = () => shipTool() && current()[1] === 0;
  let lineStart;
  const joins = joinGuide(world), turning = turnGuide(world);
  const ferry = new FerryTool(), docks = ferryGuide(world, batch, parts, joins);
  const joinKind = () => trackTool() ? 'rail' : waterKind() === 'river' ? 'river' :
    tool === 'road' && !waterKind() && roadMode !== 'signal' ? 'road' : null;
  let targets, joinTip;
  function showConnections(p, samples = []) {
    const kind = joinKind();
    joinTip = null;
    if (!p || !kind || sample) return joins.hide();
    if (targets?.town !== town || targets.kind !== kind || targets.mode !== roadMode || targets.drawing !== drawing)
      targets = { town, kind, mode: roadMode, drawing, ...connections(town, kind, roadMode, drawing) };
    const { nearby, active, start } = targets.markers(p, samples);
    joins.show(kind, nearby, active, start);
    if (active) {
      ring.visible = false;
      joinTip = samples.length ? 'Anschluss gefunden · Hier verbinden' :
        'Hier ansetzen · Antippen oder weiterziehen';
    } else if (nearby.length) joinTip = 'Ziele auf das Plus, bis es gelb wird.';
  }
  function lineOrigin(p) {
    const kind = joinKind();
    return kind ? connections(town, kind).target(p) ?? p : p;
  }
  function handle(p) {
    ring.visible = !!p;
    if (p) ring.position.set(p.x, (p.y ?? heightAt(visible, p)) + 0.056, p.z);
  }
  const guides = [];
  function preview(points, width = roadWidth(drawing) - 0.26) {
    trace.clear();
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const m = guides[i] ?? (guides[i] = pathMesh.clone());
      const dy = (b.y ?? 0) - (a.y ?? 0);
      m.position.set((a.x + b.x) / 2, ((a.y ?? 0) + (b.y ?? 0)) / 2 + 0.035, (a.z + b.z) / 2);
      m.rotation.y = Math.atan2(a.z - b.z, b.x - a.x);
      m.rotation.order = 'YZX';
      m.rotation.z = Math.atan2(dy, distance(a, b));
      m.scale.set(Math.hypot(distance(a, b), dy) + 0.16, width, 1);
      trace.add(m);
    }
    handle(points.at(-1));
  }
  let cableStart, cablePost, cableTip;
  let fenceStart, runwayStart, runwayTip, lightStart, post, sample, sampleTarget, trial, cityPreview;
  function cancelPosts() {
    lightStart = null;
    if (post) post.visible = false;
    cableStart = cableTip = null;
    if (cablePost) cablePost.visible = false;
  }
  function cancel() {
    if (tool === 'move') editor.cancel();
    released = null;
    showConnections(null);
    cancelPosts();
    mountainBrush.hide();
    grassBrush.hide();
    surface.hide();
    shore.clear();
    ferry.clear();
    docks.hide();
    lineStart = fenceStart = runwayStart = runwayTip = null;
    if (sample) {
      sample = null;
      if (trial || cityPreview) {
        traffic = cityPreview ?? trial.traffic;
        trial = cityPreview = null;
        world.visible = true;
        land.setRoadsVisible(roadsVisible);
        rebuild(false);
      } else {
        world.visible = true;
        land.setRoadsVisible(roadsVisible);
        rebuild();
      }
    }
    hideGhost();
    drag = roadStart = undefined;
    handle(null);
    trace.clear();
    notify('');
  }

  function rebuild(resetCars = true, terrain = true, source = town) {
    // Guided tours have their own layout and clock, including the pack's summer fallback.
    const layout = trial ? source : visibleTown(source, disabledPacks);
    if (!sample) visible = layout;
    applyScale(world, layout);
    if (!terrain) land.resizeShadows();
    if (terrain) {
      const active = trial?.routes ?? (sample ? null : routes);
      const start = enabled('winter') ? 0 : SUMMER_TIME;
      land.rebuild(layout, resetCars ? 0 : traffic.time, active?.elapsed ?? start, active);
      markSelection();
    }
    if (resetCars) traffic = new Traffic(layout, layout.cars);
    else if (terrain) traffic.syncRails(layout);
    if (!sample) {
      routes.sync(layout, traffic);
      if (tool === 'move') editor.sync(town, visible, land, traffic);
    } else {
      const preview = trial?.routes ?? new Services();
      if (!trial) preview.setPackFilter(enabled);
      preview.sync(layout, traffic);
    }
    updateStats(source);
  }
  function updateStats(source) {
    statsRevision = traffic.revision;
    stats = usageLabel(source, traffic.cars.length, traffic.cars.filter(c => c.id < 0).length);
  }
  function edit(next, resetCars = true, terrain = true) {
    const error = terrain && layoutError(next);
    if (error) return notify(error);
    history.push(town);
    if (history.length > 60) history.shift();
    future.length = 0;
    town = next;
    save();
    rebuild(resetCars, terrain);
    tone();
  }
  function undo() {
    if (shore.started && !drag) {
      shore.undo();
      surface.show('lake', shore.points);
      handle(shore.points.at(-1));
      notify('');
      return;
    }
    if (roadStart || drag || lightStart || runwayStart || fenceStart || cableStart || lineStart || ferry.pending) {
      cancel();
      return;
    }
    if (history.length) {
      future.push(town);
      town = history.pop();
      save();
      rebuild();
      tone(270);
    }
  }
  function redo() {
    cancel();
    if (future.length) {
      history.push(town);
      town = future.pop();
      save();
      rebuild();
      tone();
    }
  }
  function setPacks(ids) {
    if (sample) return;
    const next = packIds.filter(id => ids.includes(id));
    if (next.length === disabledPacks.length && next.every(id => !enabled(id))) return;
    cancel();
    disabledPacks = next;
    if (!wayEnabled(roadMode, next)) roadMode = 'plain';
    for (const id of Object.keys(models)) {
      const index = availableChoice(id, models[id], disabledPacks);
      if (index !== undefined) models[id] = index;
      else if (tool === id) tool = 'road';
    }
    routes.setPackFilter(enabled);
    const keepTraffic = syncPackTraffic(traffic, visible, visibleTown(town, disabledPacks));
    rebuild(!keepTraffic);
    tone(400);
  }
  function setTool(id) {
    if (variants[id] && availableChoice(id, models[id], disabledPacks) === undefined) return;
    cancel();
    if (tool === 'move') editor.close();
    selected = null;
    markSelection();
    tool = id;
    if (tool === 'move') editor.sync(town, visible, land, traffic);
    roadMode = 'plain';
    if ((id === 'edit' || id === 'move') && !roadsVisible) {
      roadsVisible = true;
      land.setRoadsVisible(true);
    }
    tone(350);
  }
  function choose(i) {
    if (!variants[tool]?.[i] || availableChoice(tool, i, disabledPacks) !== i) return;
    showConnections(null);
    hideGhost();
    cancelPosts();
    trace.clear();
    handle(null);
    surface.hide();
    mountainBrush.hide();
    grassBrush.hide();
    shore.clear();
    ferry.clear();
    docks.hide();
    lineStart = fenceStart = runwayStart = runwayTip = null;
    released = null;
    models[tool] = i;
    tone(395);
  }
  function pause() {
    paused = !paused;
    tone(paused ? 260 : 590);
  }
  let ghost, released;
  const ghostPaint = new T.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
  });
  const editor = moveMode(world, ghostPaint);
  function hideGhost() {
    turning.hide();
    if (!ghost) return;
    world.remove(ghost);
    ghost.geometry.dispose();
    ghost = null;
  }
  function trackside(p) {
    let hit = { d: Infinity };
    for (const { a, b } of railSegments(town)) {
      const at = project(p, a, b), d = distance(p, at);
      if (d < hit.d) hit = { at, d };
    }
    return hit;
  }
  function plot(p, hit) {
    const [type, variant] = current();
    if (type === 'rail') hit = trackside(p);
    if (type === 'harbor') hit = waterside(town, p);
    return { type, variant, ...p, yaw: hit.d < 5 ? Math.atan2(hit.at.x - p.x, hit.at.z - p.z) : 0 };
  }
  const cm = units => Math.round(units * metres(town) * 100) + ' cm';
  function runwayError(strip) {
    if (strip.length < MIN_RUNWAY) return 'Zu kurz · ab ' + cm(MIN_RUNWAY);
    if (strip.length > MAX_RUNWAY) return 'Zu lang · bis ' + cm(MAX_RUNWAY);
    return '';
  }
  function previewRunway(a, b) {
    const strip = runwayFrom(a, b), error = runwayError(strip);
    runwayTip = cm(strip.length) + ' · ' + (error || (strip.variant ? 'Jet' : 'Doppeldecker · Jet ab ' + cm(JET_RUNWAY)));
    if (!ghost) {
      const field = makeModel('airfield');
      field.remove(field.getObjectByName('plane'));
      ghost = batch(field);
      ghost.material = ghostPaint;
      ghost.castShadow = false;
      world.add(ghost);
    }
    ghost.position.set(strip.x, 0.02, strip.z);
    ghost.rotation.y = strip.yaw;
    ghost.scale.z = Math.max(0.01, strip.length / 8);
    ghostPaint.color.set(error ? 0xff4444 : 0xffffff);
  }
  function placeRunway(a, b) {
    hideGhost();
    runwayTip = null;
    if (!runwayStart && distance(a, b) < 0.36) {
      runwayStart = a;
      handle(a);
      return;
    }
    const strip = runwayFrom(runwayStart ?? a, b);
    const error = runwayError(strip);
    if (error) {
      if (runwayStart) handle(runwayStart);
      return notify(error);
    }
    if (town.items.length >= 200) return notify('Die Stadt ist voll.');
    const next = structuredClone(town);
    strip.id = next.serial++;
    next.items.push(strip);
    runwayStart = null;
    handle(null);
    edit(next, false);
    notify(strip.variant ? 'Landebahn für Jets und kleine Flugzeuge.' : 'Landebahn für kleine Flugzeuge.');
  }
  const isCable = () => current()?.[0] === 'alpine' && current()[1] === 3;
  function previewCable(points) {
    const path = cablePath(town, points);
    const error = addCablePath({ ...town }, points);
    cableTip = error || 'Seilbahn bauen · ' + (path.length - 1) + (path.length === 2 ? ' Abschnitt' : ' Abschnitte');
    preview(path, 0.09);
    const b = path.at(-1), a = path.at(-2);
    if (!a || !b) return hideGhost();
    if (!ghost) {
      ghost = batch(makeModel('alpine', 3));
      ghost.material = ghostPaint;
      ghost.castShadow = false;
      world.add(ghost);
    }
    ghost.position.set(b.x, heightAt(visible, b), b.z);
    ghost.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
    ghostPaint.color.set(error ? 0xff4444 : 0xffffff);
  }
  function placeCable(points, end) {
    hideGhost();
    cableTip = null;
    const start = snapCable(town, points[0]);
    if (!cableStart && points.length === 1 && distance(points[0], end) < 0.36) {
      if (!cablePost) {
        cablePost = batch(makeModel('alpine', 3));
        world.add(cablePost);
      }
      cablePost.position.set(start.x, heightAt(visible, start), start.z);
      cablePost.visible = !start.pair;
      cableStart = start;
      tone(335);
      return;
    }
    const next = structuredClone(town);
    const error = addCablePath(next, [...points, end]);
    if (error) return notify(error);
    cancelPosts();
    edit(next, false);
  }
  function paintGround(points) {
    const grass = paintingGrass();
    (grass ? grassBrush : mountainBrush).hide();
    const next = structuredClone(town);
    const error = grass ? addMeadow(next, points) : addTerrain(next, current()[1], points);
    if (error) return notify(error);
    edit(next, false);
  }
  function showFerry(p, start) {
    const plan = ferry.preview(town, p, start);
    docks.show(plan);
    if (plan.points) preview([plan.first.shore, ...plan.points, plan.second.shore], 0.54);
    else if (plan.first) preview([plan.first.shore, plan.first.berth], 1.18);
    else trace.clear();
    handle(plan.second?.shore ?? (plan.first && !ferry.pending ? plan.first.shore : p));
  }
  function showLine(points, p) {
    if (ferryTool()) return showFerry(p, points[0]);
    if (shipTool()) {
      const path = cargoPath(town, points[0], p);
      return preview(path || [points[0], p], 0.54);
    }
    if (trackTool()) return preview(railPath(town, current()[1], [...points, p]), RAIL_WIDTH);
    const kind = waterKind();
    const path = kind === 'river' ? riverPath(town, [...points, p]) : shore.preview(points, p);
    surface.show(kind, path, shore.points.length >= 3 || points.length >= 3);
    handle(kind === 'river' ? path.at(-1) : p);
  }
  function placeLine({ start, points }, p) {
    surface.hide();
    if (ferryTool()) {
      const { next, error } = ferry.finish(town, start, p);
      if (next) {
        docks.hide();
        return edit(next);
      }
      showFerry(null);
      if (error) return notify(error);
      return tone(335);
    }
    const kind = waterKind();
    if (kind === 'lake') {
      const path = shore.finish(points, p);
      if (!path) {
        surface.show(kind, shore.points);
        handle(shore.points.at(-1));
        return tone(335);
      }
      const next = structuredClone(town);
      const error = addWater(next, kind, path);
      if (error) {
        surface.show(kind, shore.points);
        return notify(error);
      }
      shore.clear();
      handle(null);
      return edit(next, false);
    }
    if (!lineStart && points.length === 1 && distance(start, p) < 0.36) {
      if (shipTool()) {
        if (!town.water?.length) return notify('Zeichne zuerst einen Fluss oder See.');
        if (hitWater(town, start) < 0) return notify('Beginne im Fluss oder See.');
      }
      lineStart = lineOrigin(start);
      handle(lineStart);
      tone(335);
      return;
    }
    const path = [...points, p];
    const next = structuredClone(town);
    let error;
    if (shipTool()) error = addFreighter(next, points[0], p);
    else if (kind) error = addWater(next, kind, path);
    else error = addRail(next, current()[1], path);
    if (error) {
      handle(lineStart);
      return notify(error);
    }
    lineStart = null;
    edit(next, trackTool());
    if (shipTool() && current()[1] === 1 && town === next) {
      const route = town.freighters.at(-1).points;
      if (!town.items.some(o => o.type === 'harbor' && o.variant === 2 &&
          Math.min(distance(o, route[0]), distance(o, route.at(-1))) <= 4.5))
        notify('Setze einen Hafenkran ans Ende der Route, damit der Frachter Ladung bekommt.');
    }
  }
  function placeFence(a, b) {
    if (!fenceStart && distance(a, b) < 0.36) {
      fenceStart = snapFence(town, a);
      handle(fenceStart);
      return notify('Wähle den zweiten Zaunpfosten.');
    }
    const next = structuredClone(town);
    if (next.fences?.length >= 200) return notify('200 Zaunstücke erreicht.');
    const error = addFence(next, fenceStart ?? a, b);
    if (error) {
      handle(fenceStart);
      return notify(error);
    }
    fenceStart = null;
    edit(next, false);
  }
  function hover(p) {
    if (drag) return;
    // Keep a newly rotated toy visible while the hand is still pointing at
    // it. Another pinch here can immediately stack a second toy.
    if (released && p && distance(released, p) < 0.3) return;
    released = null;
    if (!p || !validPoint(p) || sample) {
      showConnections(null);
      p = null;
    }
    if (tool === 'move') return editor.hover(p);
    const kind = joinKind();
    if (kind && p) {
      const start = kind === 'road' ? roadStart : lineStart;
      if (start) {
        if (kind === 'road') preview(roadStroke(town, [start, p]));
        else showLine([start], p);
      } else {
        surface.hide();
        trace.clear();
        handle(kind === 'road' ? null : p);
      }
      return showConnections(p, start ? [start] : []);
    }
    showConnections(null);
    if (paintingGrass()) return p ? grassBrush.show([p]) : grassBrush.hide();
    if (sculpting()) {
      if (p && validPoint(p)) mountainBrush.show(visible, current()[1], [p]);
      else mountainBrush.hide();
      return;
    }
    if (ferryTool()) return showFerry(p);
    if (lineTool()) {
      if (p && waterKind() === 'lake') return showLine([], p);
      if (p && lineStart) return showLine([lineStart], p);
      surface.hide();
      trace.clear();
      return handle(p ?? lineStart);
    }
    if (current()?.[0] === 'fence') {
      if (p && fenceStart) return preview([fenceStart, snapFence(town, p)], 0.15);
      trace.clear();
      return handle(p ? snapFence(town, p) : fenceStart);
    }
    if (roadStart) {
      trace.clear();
      return handle(snap(town, roadStart));
    }
    if (!p || !validPoint(p) || !current()) {
      if (cableStart) {
        trace.clear();
        handle(null);
        cableTip = null;
      }
      hideGhost();
      return;
    }
    if (isCable()) {
      if (cableStart) return previewCable([cableStart, p]);
      const mast = snapCable(town, p);
      if (mast.pair) {
        hideGhost();
        return handle(mast);
      }
      handle(null);
    }
    if (current()[0] === 'airfield') {
      if (runwayStart) return previewRunway(runwayStart, p);
      handle(p);
      return;
    }
    const hit = nearest(town, p),
      obj = plot(p, hit);
    const isCar = obj.type === 'car';
    if (ghost && obj.type === 'winter' && ghost.userData.season !== land.season) hideGhost();
    if (!ghost) {
      ghost = batch(makeModel(obj.type, obj.variant, land.season));
      ghost.userData.season = land.season;
      ghost.material = ghostPaint;
      ghost.castShadow = false;
      world.add(ghost);
    }
    if (trainTool()) {
      const plan = planTrain(town, p, obj.variant);
      const ok = typeof plan !== 'string', target = ok ? plan : p;
      ghost.position.set(target.x, 0.09, target.z);
      ghost.rotation.y = ok ? plan.yaw : 0;
      ghostPaint.color.set(ok ? 0xffffff : 0xff4444);
      return;
    }
    if ((obj.type === 'parking' && obj.variant === 0) || (obj.type === 'music' && obj.variant !== 5)) {
      const plan = obj.type === 'parking' ? planParking(town, p) : planNote(town, p, obj.variant);
      const ok = typeof plan !== 'string', target = ok ? plan : p;
      ghostPaint.color.set(ok ? 0xffffff : 0xff4444);
      ghost.position.set(target.x, 0.08, target.z);
      ghost.rotation.y = ok ? plan.yaw : 0;
      if (obj.type === 'music') ghost.scale.x = ok ? roadWidth(hit.edge) / roadWidth() : 1;
      return;
    }
    if (obj.type === 'alpine' && obj.variant === 1) {
      const draft = { ...visible, terrain: visible.terrain?.slice() };
      const ok = !addSummit(draft, obj);
      ghost.position.set(p.x, heightAt(draft, p) + 0.05, p.z);
      ghost.rotation.y = obj.yaw;
      ghostPaint.color.set(ok ? 0xffffff : 0xff4444);
      return;
    }
    const brush = obj.type === 'dig' && obj.variant === 1;
    const ok = brush ? town.items.some(o => o.type === 'dig' && o.variant === 0 && distance(p, o) <= 1.28) :
      isCar ? onRoad(hit, 0.31) : (!lightStart || fitsGarland(lightStart, obj));
    ghostPaint.color.set(ok ? 0xffffff : 0xff4444);
    ghost.position.set(p.x, 0.06 + (isCar ? 0 : heightAt(visible, p)), p.z);
    if (isCar && ok) {
      const dx = hit.b.x - hit.a.x,
        dz = hit.b.z - hit.a.z;
      const side = dx * (p.z - hit.at.z) - dz * (p.x - hit.at.x);
      const { direction } = profile(hit.edge);
      const backwards = direction === 'reverse' || (direction === 'both' && side < 0);
      const grade = gradeAt(town, hit);
      ghost.position.y += Math.max(0, grade.height);
      const pitch = grade.height > 0 ? Math.atan(grade.slope) * (backwards ? 1 : -1) : 0;
      ghost.rotation.set(pitch, Math.atan2(dx, dz) + (backwards ? Math.PI : 0), 0, 'YXZ');
    } else ghost.rotation.y = obj.yaw;
  }
  function place(p, yaw) {
    if (tool === 'edit') {
      const hit = nearest(town, p);
      selected = onRoad(hit, 0.12) ? { a: hit.edge.a, b: hit.edge.b } : null;
      markSelection();
      if (selected) tone(410);
      else notify('Wähle einen Straßenabschnitt.');
      return;
    }
    const next = structuredClone(town);
    if (tool === 'erase') {
      const car = traffic.cars.find((c) => !c.hidden && distance(c, p) < 0.64);
      if (car) {
        if (car.variant === GETAWAY) return;
        if (routes.fleet.home(car.id)) return notify('Entferne das zugehörige Gebäude, um dieses Fahrzeug zu entfernen.');
        traffic.remove(car.id);
        next.cars = next.cars.filter((c) => c.id !== car.id);
        return edit(next, false, false);
      }
      // A hidden toy must not intercept the eraser. A visible item's index
      // in the complete town can differ from its position in the view.
      const picked = pickToy(visible.items, land.animals, p);
      if (picked !== -1) {
        const i = town.items.indexOf(visible.items[picked]);
        const item = next.items[i];
        if (!removeCablePost(next, item)) removeToy(next, i);
        return edit(next, item.type === 'parking' && item.variant === 0);
      }
      const note = hitNote(visible, p);
      if (note >= 0) {
        next.notes.splice(note, 1);
        return edit(next, false);
      }
      const ferryIndex = hitFerry(visible, p);
      if (ferryIndex >= 0) {
        removeFerry(next, ferryIndex);
        return edit(next);
      }
      const ship = hitFreighter(visible, p);
      if (ship >= 0) {
        next.freighters.splice(ship, 1);
        return edit(next, false);
      }
      const fence = hitFence(visible, p);
      if (fence >= 0) {
        next.fences.splice(fence, 1);
        return edit(next, false);
      }
      const hit = nearest(next, p);
      if (visible.rails && removeTrain(next, p, traffic.rail)) return edit(next);
      const hill = hitTerrain(visible, p);
      if (hill >= 0) {
        next.terrain.splice(hill, 1);
        return edit(next, false);
      }
      if (visible.rails && (!onRoad(hit) || hit.edge.structure === 'tunnel') && removeRail(next, p)) return edit(next);
      const water = hitWater(next, p);
      if (water >= 0 && (!onRoad(hit) || hit.edge.structure === 'tunnel')) {
        next.water.splice(water, 1);
        return edit(next, false);
      }
      // A meadow is always the bottom layer, even if painted last.
      if (!onRoad(hit, 0.08)) {
        const stroke = hitMeadow(next, p);
        if (stroke < 0) return notify('Ziele auf ein Spielzeug, eine Strecke, ein Gewässer oder eine Wiese.');
        next.meadows.splice(stroke, 1);
        return edit(next, false);
      }
      next.edges.splice(next.edges.indexOf(hit.edge), 1);
      prune(next);
      pruneSignals(next);
      return edit(next);
    }
    const [type, variant] = current(),
      hit = nearest(town, p);
    if (trainTool()) {
      const error = addTrain(next, p, variant);
      if (error) return notify(error);
      return edit(next);
    }
    if (type === 'parking' && variant === 0) {
      const error = addParking(next, p);
      if (error) return notify(error);
      return edit(next);
    }
    if (type === 'music' && variant !== 5) {
      const note = planNote(next, p, variant);
      if (typeof note === 'string') return notify(note);
      (next.notes ??= []).push(note);
      next.serial++;
      edit(next, false);
      play(variant);
      return;
    }
    if (type === 'dig' && variant === 1) {
      const result = brushDig(next, p);
      if (result.error) return notify(result.error);
      edit(next, false);
      return notify(result.message);
    }
    if (type === 'car') {
      if (!onRoad(hit, 0.31)) return notify('Setze dein Auto auf eine Straße.');
      if (next.cars.length >= 32 || traffic.cars.length >= 32) return notify('Es sind schon 32 Autos unterwegs.');
      const car = { id: next.serial++, variant, ...p, deck: hit.edge.structure ?? 'ground' };
      next.cars.push(car);
      if (!traffic.add(car)) return notify('Hier ist es voll. Wähle eine andere Stelle.');
      edit(next, false, false);
    } else {
      const obj = plot(p, hit);
      if (next.items.length >= 200) return notify('Die Stadt ist voll.');
      if (Number.isFinite(yaw)) obj.yaw = yaw;
      if (type === 'lightPost') {
        if (next.items.length > 198) return notify('Eine Lichterkette braucht zwei freie Plätze.');
        if (!lightStart) {
          if (!post) {
            post = batch(makeModel('lightPost'));
            world.add(post);
          }
          post.visible = true;
          post.position.set(obj.x, heightAt(visible, obj), obj.z);
          lightStart = obj;
          return notify('Wähle den zweiten Pfosten. Rot heißt, er passt hier nicht.');
        }
        if (!addGarland(next, lightStart, obj)) return notify('Ändere den Abstand, bis die rote Markierung verschwindet.');
        cancelPosts();
        return edit(next, false);
      }
      if (type === 'rail' && trackside(p).d >= 3.5) notify('Für einen Halt braucht der Bahnhof ein Gleis in der Nähe.');
      else if (type === 'rail' && variant === 5 && !town.items.some(o => o.type === 'rail' && o.variant === 5))
        notify('Baue einen zweiten Güterbahnhof am selben Netz als Lieferziel.');
      if (type === 'depot' && variant === buildJob) {
        obj.supply = supplyLocation(town, obj);
        notify('Verbinde das markierte Lager mit dem Bauplatz. Drei Lieferungen bauen den Wolkenkratzer.', 5000);
      } else if (type === 'depot' && !access(town, obj)) {
        notify('Baue eine Straße in der Nähe, damit das Fahrzeug losfahren kann.');
      }
      if (isAnimal(obj) || ['dig', 'balloon', 'alpine', 'winter', 'music', 'depot'].includes(type)) obj.id = next.serial++;
      next.items.push(obj);
      if (type === 'alpine' && variant === 1) {
        const error = addSummit(next, obj);
        if (error) return notify(error);
      }
      edit(next, false);
      if (town !== next) return;
      if (type === 'winter' && variant === 0)
        notify(enabled('road-crew') ? 'Baue einen Betriebshof unter Dienste → Straßenpflege. Sein Räumwagen bringt im Winter schnelle Runden.' :
          'Die Rodelbahn läuft das ganze Jahr.');
      if (type === 'dig' && variant === 0) notify('Wähle den Pinsel und tippe auf das Sandfeld.');
      if (type === 'balloon' && variant < 3 && !town.items.some(o => o.type === 'balloon' && o.variant === 3))
        notify('Setze eine Landematte als Ziel für die Ballonpost.');
      if (type === 'alpine' && variant <= 1) {
        if (town.items.some(o => o.type === 'alpine' && o.variant === 1 - variant))
          notify('Die Bergrettung ist einsatzbereit.');
        else notify(variant ? 'Baue einen Heliport für die Rettung.' : 'Setze einen Gipfel für den ersten Einsatz.');
      }
    }
  }

  function turn(delta) {
    if (!ghost || drag?.yaw == null || !Number.isFinite(delta)) return;
    ghost.rotation.y = drag.yaw + delta;
    turning.show(ghost, ...current());
  }
  function down(p) {
    if (!validPoint(p)) return;
    notify('');
    if (tool === 'move') {
      if (editor.down(p)) drag = { editing: true };
      return;
    }
    if (rotatable(current())) {
      released = null;
      hover(p);
      drag = { start: p, yaw: ghost.rotation.y };
      turn(0);
      return true;
    }
    hideGhost();
    if (isCable() || sculpting() || paintingGrass()) {
      drag = { start: p, points: [cableStart ?? p] };
      return;
    }
    if (lineTool()) {
      drag = { start: p, points: [lineStart ?? p] };
      return;
    }
    drag = { start: p, points: [roadStart ?? p] };
    if (tool === 'road' && roadMode !== 'signal') handle(snap(town, roadStart ?? p));
  }
  function move(p) {
    if (drag?.editing) return editor.move(p);
    if (drag && lineTool()) {
      const { points } = drag;
      if (!lineStart && !shipTool() && distance(points.at(-1), p) > 0.25 && points.length < 170) points.push(p);
      showLine(points, p);
      if (!ferryTool()) showConnections(p, points);
      return;
    }
    if (drag && current()?.[0] === 'airfield') return previewRunway(runwayStart ?? drag.start, p);
    if (drag && (isCable() || sculpting() || paintingGrass())) {
      const { points } = drag;
      if (!cableStart && points.length < 200 && distance(points.at(-1), p) > 0.36) points.push(p);
      if (isCable()) return previewCable([...points, p]);
      if (paintingGrass()) return grassBrush.show([...points, p]);
      return mountainBrush.show(visible, current()[1], [...points, p]);
    }
    if (drag && current()?.[0] === 'fence')
      return preview([fenceStart ?? snapFence(town, drag.start), snapFence(town, p)], 0.15);
    if (!drag || tool !== 'road' || roadMode === 'signal') return;
    const q = p;
    if (roadMode === 'plain' && !roadStart && distance(q, drag.points.at(-1)) > 0.32 && drag.points.length < 170) drag.points.push(q);
    preview(roadStroke(town, [...drag.points, p]));
    showConnections(p, drag.points);
  }
  function up(p) {
    if (!drag) return;
    if (drag.editing) {
      drag = undefined;
      const error = editor.release(p, ({ next, resetCars, car }) => {
        if (car && !traffic.relocate(car)) {
          notify('Hier ist kein Platz für das Auto.');
          return false;
        }
        edit(next, resetCars, !car);
        return town === next;
      });
      if (error) notify(error);
      return;
    }
    const { start, points, yaw } = drag;
    drag = undefined;
    showConnections(null);
    if (yaw != null) {
      const orientation = ghost.rotation.y;
      hideGhost();
      released = start;
      return place(start, orientation);
    }
    trace.clear();
    handle(null);
    if (lineTool()) return placeLine({ start, points }, p);
    if (current()?.[0] === 'airfield') return placeRunway(start, p);
    if (current()?.[0] === 'fence') return placeFence(start, p);
    if (isCable()) return placeCable(points, p);
    if (sculpting() || paintingGrass()) return paintGround([...points, p]);
    if (tool !== 'road') return place(start);
    if (roadMode === 'signal') {
      const next = structuredClone(town);
      const error = toggleSignal(next, p);
      if (error) return notify(error);
      traffic.syncSignals(next.nodes);
      return edit(next, false);
    }
    if (!roadStart && distance(start, p) < 0.36 && points.length < 3) {
      roadStart = points[0];
      handle(snap(town, roadStart));
      tone(335);
      return;
    }
    const path = roadStroke(town, [...points, p]);
    const next = structuredClone(town);
    const error = roadEdit(next, path, roadMode, drawing);
    if (error) {
      handle(roadStart && snap(town, roadStart));
      return notify(error);
    }
    roadStart = null;
    edit(next);
  }
  const api = {
    down,
    turn,
    move,
    up,
    cancel,
    setTool,
    setPacks,
    choose,
    undo,
    redo,
    pause,
    notify,
    hover,
    unsupported,
    moveHit(raycaster) {
      if (tool === 'move' && !sample) return editor.hit(raycaster);
    },
    terrainHit(raycaster) {
      if (!visible.terrain?.length || sample || joinKind() || paintingGrass()) return;
      const ground = world.getObjectByName('terrain');
      return ground && raycaster.intersectObject(ground, false)[0]?.point;
    },
    resize(step) {
      const next = resized(town, step, traffic.cars);
      if (next === town) return;
      if (!validRails(next)) return notify('Für das Gleis oder den Bahnübergang fehlt Platz.');
      if (cableConflict(next)) return notify('Die Seilbahn braucht mehr Platz.');
      if (structureConflict(next)) return notify('Für die Rampen fehlt Platz.');
      cancel();
      edit(next);
    },
    roadMode(mode) {
      if (tool !== 'road' || !wayEnabled(mode, disabledPacks)) return;
      cancel();
      roadMode = mode;
      tone(395);
    },
    lanes() {
      configure('lanes');
    },
    direction() {
      configure('direction');
    },
    toggleSound() {
      sound = !sound;
      tone(625);
    },
    toggleRoads() {
      roadsVisible = !roadsVisible;
      land.setRoadsVisible(roadsVisible);
    },
    reset() {
      routes.clear();
      setTool('road');
      edit({ ...blank(), size: sizeOf(town) });
    },
    snapshot,
    previewCity(data) {
      cancel();
      cityPreview = traffic;
      sampleTarget = null;
      sample = data;
      land.setRoadsVisible(true);
      world.visible = false;
      rebuild(true, true, sample);
    },
    loadCity(data) {
      if (!save(data)) throw new Error('Speicher voll oder gesperrt. Stadt nicht geladen.');
      // The named record stays untouched. Only the working copy autosaves.
      sample = cityPreview = null;
      cancel();
      const { handleId: id, height: y, ...layout } = data;
      handleId = id ?? null;
      height = y ?? 0;
      if (tool === 'move') editor.close();
      tool = 'road';
      roadMode = 'plain';
      selected = null;
      town = layout;
      history.length = future.length = 0;
      paused = false;
      routes.clear();
      roadsVisible = world.visible = true;
      land.setRoadsVisible(true);
      rebuild();
    },
    previewSample(testPacks = false) {
      setTool('road');
      sampleTarget = null;
      if (testPacks) {
        // Only the renderer is shared. Never replace the player's layout,
        // driver positions, pause state, history, route progress or save.
        trial = { traffic, routes: new Services(), paused: false, running: false };
        const build = { harbor: harborTown, winter: winterTown, alpine: alpineTown }[testPacks] ?? showcase;
        // Tours still demonstrate the other packs, but always respect
        // the player's choice of year-round summer.
        const seasons = enabled('winter');
        trial.routes.setPackFilter(id => id !== 'winter' || seasons);
        sample = visibleTown(build(), seasons ? [] : ['winter']);
        if (testPacks === 'winter' && seasons) {
          trial.routes.elapsed = WINTER_TOUR_START;
          tone(395);
        }
      } else sample = { ...demo(), size: sizeOf(town) };
      land.setRoadsVisible(true);
      world.visible = false;
      rebuild(true, true, sample);
    },
    moveSample(target) {
      if (!sample) return;
      sampleTarget = target;
      sample.offset = sampleOffset(sample, target);
      world.visible = true;
      applyScale(world, sample);
    },
    scaleSample(step) {
      if (!sample) return;
      sample.size = clamp(sample.size + step * 5, MIN_SIZE, MAX_SIZE);
      if (sampleTarget) sample.offset = sampleOffset(sample, sampleTarget);
      applyScale(world, sample);
      land.resizeShadows();
    },
    toggleEvening() {
      if (trial) {
        sample.evening = !sample.evening;
        land.setEvening(sample.evening);
      } else {
        cancel();
        edit({ ...structuredClone(town), evening: !town.evening }, false);
      }
    },
    pauseTrial() {
      if (trial) trial.paused = !trial.paused;
    },
    placeSample() {
      if (cityPreview || !sample?.offset) return false;
      if (trial) {
        trial.running = true;
        return 'trial';
      }
      routes.clear();
      const next = sample;
      sample = null;
      roadsVisible = true;
      edit(next);
      return true;
    },
    begin() {
      disabledPacks = [];
      routes.setPackFilter(enabled);
      routes.clear();
      cancel();
      if (tool === 'move') editor.close();
      tool = 'road';
      roadMode = 'plain';
      drawing = profile();
      selected = null;
      models = defaultChoices();
      paused = false;
      saved = readSave();
      handleId = null;
      height = 0;
      town = { ...blank(), size: saved?.size ?? DEFAULT_SIZE };
      history.length = future.length = 0;
      roadsVisible = true;
      land.setRoadsVisible(true);
      rebuild();
      return saved;
    },
    restore() {
      if (!saved) return;
      const { handleId: id, height: y, ...layout } = saved;
      handleId = id || null;
      height = y || 0;
      selected = null;
      routes.clear();
      town = structuredClone(layout);
      history.length = future.length = 0;
      save();
      rebuild();
    },
    setHandle(id) {
      handleId = id;
      return save();
    },
    setHeight(y) {
      height = y;
      if (occupied(town)) save();
    },
    state: () => ({
      tool,
      ...profile(selection() || drawing),
      ...scaleControls(sample ?? town, selection() || drawing),
      selected: !!selection(),
      paused,
      roadsVisible,
      sound,
      message: $('toast').textContent,
      occupied: occupied(town),
      hasSave: occupied(saved),
      choices: models,
      disabledPacks,
      seasonId: land.season,
      season: seasonNames[land.season],
      trialTours: trial?.routes.completed,
      trialPaused: trial?.paused,
      stats: routes.completed ? stats + '   ·   Touren ' + routes.completed : stats,
      turning: drag?.yaw != null,
      moveTip: tool === 'move' && editor.tip,
      joinTip,
      roadStarted: !!roadStart,
      roadOrigin: roadStart,
      roadMode,
      minSpan: Math.ceil(MIN_STRUCTURE * metres(town) * 100) + ' cm',
      evening: !!(sample ?? town).evening,
      runwayTip: current()?.[0] === 'airfield' && (runwayTip ||
        ('Ziehe ' + cm(MIN_RUNWAY) + ' bis ' + cm(MAX_RUNWAY) + ' · Jet ab ' + cm(JET_RUNWAY))),
      cableTip: isCable() && (cableTip || (cableStart ? 'Setze den nächsten Mast.' :
        'Seilbahn ziehen oder Endmast verlängern · ab ' + cm(MIN_CABLE))),
      lineStarted: !!lineStart || shore.started || ferry.pending,
      ferryPending: ferry.pending,
      shoreTip: shore.tip,
      railTip: trackTool() && (lineStart ? 'Wähle das Ziel. Gelbes + verbindet Gleise.' :
        'Gleis ab ' + cm(MIN_TRACK) + ' · Am gelben + verlängern oder abzweigen.'),
      lightStarted: !!lightStart,
      undo: !!(history.length || shore.started || roadStart || lightStart || runwayStart || fenceStart || cableStart || lineStart || ferry.pending),
      redo: !!future.length,
    }),
  };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  land = landscape(world, sun);
  const updateXR = setupXR({
    renderer,
    scene,
    world: root,
    content: world,
    setDirection: land.setDirection,
    camera,
    button: $('xr'),
    api,
    materials: [...land.materials, ...docks.materials, pathMesh.material, ghostPaint, surface.material, mountainBrush.material, grassBrush.material],
  });
  let last = 0;
  renderer.setAnimationLoop((time) => {
    if (!renderer.xr.isPresenting) return;
    const dt = clamp((time - last) / 1000, 0, 0.1);
    last = time;
    updateXR();
    if (!traffic) return;
    if (root.visible && (trial ? trial.running && !trial.paused : !paused && !sample && !drag?.editing)) {
      const currentRoutes = trial?.routes ?? routes;
      traffic.update(dt);
      currentRoutes.step(dt, traffic);
      land.step(dt, currentRoutes.stops, currentRoutes.sites, traffic.time, currentRoutes.elapsed, currentRoutes);
    }
    if (traffic.revision !== statsRevision) updateStats(sample ?? town);
    land.showTraffic(traffic, play, editor.liftedCar);
    renderer.render(scene, camera);
    resetDepthUnpack(renderer.getContext());
  });
}
