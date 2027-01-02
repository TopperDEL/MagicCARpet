import { alpineTown } from './alpine-town.js';
import { WINTER_TOUR_START, seasonNames, snowCover } from './seasons.js';
import { winterTown } from './winter-town.js';
import { score } from './instruments.js';
import { harborTown } from './harbor-town.js';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { showcase } from './showcase.js';
import { landscape } from './land.js';
import { Traffic } from './traffic.js';
import { Services } from './services.js';

// The tour owns its layout, simulation clock and renderer. It never opens a
// room session or reads or updates the player's city.
function makeTour(dialog, renderer) {
  const canvas = renderer.domElement;
  const message = dialog.querySelector('p');
  const season = dialog.querySelector('.tour-season');
  const evening = dialog.querySelector('.evening-toggle');
  const [pause, , minus, plus, reset] = dialog.querySelectorAll('.tour-bar button');
  const scene = new T.Scene();
  const world = new T.Group();
  const sun = new T.DirectionalLight(0xffefd7, 2.24);
  sun.position.set(-72, 104, 49);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.normalBias = 0.021;
  sun.shadow.bias = -0.00015;
  world.add(sun, sun.target, new T.HemisphereLight(0xfffaff, 0xd1d3da, 1.94));
  scene.add(world);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const tour = dialog.querySelector('select');
  const music = dialog.querySelector('.tour-music');
  const playNote = score();
  let audio;
  const play = (pad, car) => {
    if (music.getAttribute('aria-pressed') === 'true') playNote(audio, pad, car);
  };
  function soundHint() {
    return music.hidden || music.getAttribute('aria-pressed') === 'true'
      ? 'Jedes Auto spielt die Melodie der bunten Klangfelder.'
      : 'Aktiviere den Ton, um die Musikstraße zu hören.';
  }
  music.onclick = () => {
    audio ??= new AudioContext();
    audio.resume();
    const enabled = music.getAttribute('aria-pressed') !== 'true';
    music.setAttribute('aria-pressed', String(enabled));
    music.textContent = enabled ? 'Ton an' : 'Ton aus';
    message.textContent = soundHint();
  };
  let town, traffic, routes;
  // The game can attach XR depth uniforms to its own batch material.
  const paint = new T.MeshLambertMaterial({ vertexColors: true });
  const land = landscape(world, sun, paint);
  function selectTown() {
    const snow = tour.value === 'winter';
    const build = { harbor: harborTown, winter: winterTown, alpine: alpineTown }[tour.value] ?? showcase;
    town = build();
    music.hidden = !snow || !window.AudioContext;
    routes = new Services();
    routes.crime.inBounds = p => Math.abs(p.x) < 17.2 && Math.abs(p.z) < 13.7;
    if (snow) routes.elapsed = WINTER_TOUR_START;
    town.evening = evening.getAttribute('aria-pressed') === 'true';
    message.textContent = tour.value === 'alpine' ? 'Verfolge die Gondel vom Tal bis zum Gipfel.' :
      snow ? soundHint() : tour.value === 'harbor' ?
      'Beobachte, wie die Fähre die Autos zum anderen Ufer bringt.' :
      'Ziehe zum Drehen. Mit zwei Fingern kannst du zoomen und verschieben.';
    traffic = new Traffic(town, town.cars);
    routes.sync(town, traffic);
    land.rebuild(town, 0, routes.elapsed, routes);
    land.showTraffic(traffic);
    world.traverse(obj => {
      if (obj.material === land.materials[0]) obj.material = paint;
    });
  }
  selectTown();

  // Bevelled play board. Its top sits just below the road and shadow layers.
  const board = new T.MeshLambertMaterial();
  const grass = new T.Color(0xb9db7a), snowy = new T.Color(0xe4f3ff);
  for (const [y, paint] of [[-0.31, board], [-0.73, new T.MeshLambertMaterial({ color: 0xf3bd70 })]]) {
    const slab = new T.Mesh(
      new RoundedBoxGeometry(35, 0.57, 28, 3, 0.28),
      paint,
    );
    slab.position.y = y;
    slab.renderOrder = -10; // Draw the board before the meadow underlay.
    world.add(slab);
  }

  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 160);
  const view = new OrbitControls(camera, canvas);
  view.minZoom = 0.75;
  view.maxZoom = 5;
  view.minPolarAngle = 0.16;
  view.maxPolarAngle = 1.31;
  view.rotateSpeed = 0.65;
  const center = new T.Vector3(0, 0.8, 0);
  view.cursor.copy(center);
  view.maxTargetRadius = 14;
  view.screenSpacePanning = false;
  function home() {
    const angle = canvas.clientWidth < canvas.clientHeight ? -1.35 : -0.3;
    view.target.copy(center);
    camera.position.set(45 * Math.sin(angle), 42, 45 * Math.cos(angle));
    camera.zoom = 1;
    view.update();
    frameBoard();
  }
  function frameBoard() {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const angle = view.getAzimuthalAngle(), tilt = view.getPolarAngle();
    const s = Math.abs(Math.sin(angle)), c = Math.abs(Math.cos(angle));
    const x = 17.5 * c + 14 * s, z = 17.5 * s + 14 * c;
    const half = Math.max(x / aspect, z * Math.cos(tilt) + 2.4 * Math.sin(tilt)) * 1.045;
    camera.right = half * aspect;
    camera.left = -camera.right;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    if (paused) draw();
  }
  function zoom(factor) {
    camera.zoom = T.MathUtils.clamp(camera.zoom * factor, view.minZoom, view.maxZoom);
    frameBoard();
  }
  function rotate(horizontal, vertical) {
    const orbit = new T.Spherical().setFromVector3(camera.position.clone().sub(view.target));
    orbit.theta += horizontal;
    orbit.phi += vertical;
    camera.position.setFromSpherical(orbit).add(view.target);
    view.update();
  }

  let paused = false, previous, frame;
  function draw() {
    if (!dialog.open || document.hidden) return;
    board.color.copy(grass).lerp(snowy, snowCover(routes.seasonTime()));
    const label = seasonNames[land.season];
    if (season.textContent !== label) season.textContent = label;
    land.showTraffic(traffic, play);
    renderer.render(scene, camera);
  }
  function animate(now) {
    if (!dialog.open || document.hidden || paused) return;
    const dt = T.MathUtils.clamp((now - previous) / 1000, 0, 0.1);
    previous = now;
    traffic.update(dt);
    routes.step(dt, traffic);
    land.step(dt, routes.stops, routes.sites, traffic.time, routes.elapsed, routes);
    draw();
    frame = requestAnimationFrame(animate);
  }
  function sync() {
    cancelAnimationFrame(frame);
    if (!dialog.open || document.hidden) return;
    if (paused) return draw();
    previous = performance.now();
    frame = requestAnimationFrame(animate);
  }
  function resize() {
    if (!dialog.open || !canvas.clientWidth || !canvas.clientHeight) return;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    frameBoard();
  }
  view.addEventListener('change', frameBoard);
  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  dialog.onclose = sync;
  tour.onchange = () => {
    selectTown();
    home();
    sync();
  };
  evening.onclick = () => {
    town.evening = !town.evening;
    land.setEvening(town.evening);
    evening.setAttribute('aria-pressed', String(town.evening));
    canvas.classList.toggle('evening', town.evening);
    if (paused) draw();
  };
  pause.onclick = () => {
    paused = !paused;
    pause.textContent = paused ? 'Weiter' : 'Pause';
    sync();
  };
  plus.onclick = () => zoom(1.25);
  minus.onclick = () => zoom(0.8);
  reset.onclick = home;
  canvas.onkeydown = event => {
    switch (event.key) {
      case 'ArrowLeft': rotate(0.2, 0); break;
      case 'ArrowRight': rotate(-0.2, 0); break;
      case 'ArrowUp': rotate(0, -0.1); break;
      case 'ArrowDown': rotate(0, 0.1); break;
      case '-': zoom(0.8); break;
      case '+': zoom(1.25); break;
      case 'Home': home(); break;
      case ' ': pause.click(); break;
      default: return;
    }
    event.preventDefault();
  };
  home();
  return () => { resize(); sync(); };
}

export function setupTour() {
  const dialog = document.getElementById('town-tour');
  let start;
  document.getElementById('show-town').onclick = () => {
    if (start) {
      dialog.showModal();
      return start();
    }
    dialog.innerHTML = `
      <div class="tour-header">
        <h2>Probefahrt</h2>
        <select aria-label="Stadt für die Probefahrt">
          <option value="town">Stadtfest</option>
          <option value="harbor">Hafeninsel</option>
          <option value="winter">Winterdorf</option>
          <option value="alpine">Alpenbahn</option>
        </select>
        <button class="evening-toggle" aria-pressed="false">Abendlicht</button>
        <button aria-label="Schließen" autofocus>×</button>
      </div>
      <div class="tour-board">
        <canvas tabindex="0" aria-label="Stadtansicht mit Maus oder Pfeiltasten drehen"></canvas>
        <span class="tour-season"></span>
      </div>
      <div class="tour-bar">
        <p>Ziehe zum Drehen. Mit zwei Fingern kannst du zoomen und verschieben.</p>
        <button>Pause</button>
        <button class="tour-music" hidden aria-pressed="false">Ton aus</button>
        <button aria-label="Verkleinern">−</button>
        <button aria-label="Vergrößern">+</button>
        <button aria-label="Ansicht zurücksetzen" title="Ansicht zurücksetzen">↺</button>
      </div>`;
    dialog.querySelector('[aria-label="Schließen"]').onclick = () => dialog.close();
    dialog.showModal();
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas: dialog.querySelector('canvas'), alpha: true, antialias: true });
    } catch {
      dialog.querySelector('canvas').replaceWith('Für die Probefahrt braucht dein Browser WebGL 2.');
      dialog.querySelector('.tour-bar').remove();
      return;
    }
    start = makeTour(dialog, renderer);
    start();
  };
}
