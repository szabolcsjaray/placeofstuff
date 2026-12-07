import { Stuff } from './stuff.js';
import { Location } from './location.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const STORAGE_KEY = 'placeofstuff.state';
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
camera.up.set(0, 0, -1);
camera.position.set(15, 60, 15);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enableRotate = false;
controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
controls.target.set(15, 0, 15);
controls.update();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const sceneContent = new THREE.Group();
scene.add(sceneContent);
const placeMeshes = new Map();
const groundGrid = new THREE.GridHelper(30, 30, 0x7293b5, 0x46617f);
groundGrid.material.transparent = true;
groundGrid.material.opacity = 0.24;
groundGrid.position.set(15, 0, 15);
scene.add(groundGrid);
const findStuffInput = document.getElementById('findStuffInput');
const addPlaceBtn = document.getElementById('addPlaceBtn');
const placeSelect = document.getElementById('placeSelect');
const placePanel = document.getElementById('placePanel');
const placeDetailSection = document.getElementById('placeDetailSection');
const placeDetailContent = document.getElementById('placeDetailContent');
const closePlaceDetailBtn = document.getElementById('closePlaceDetailBtn');
const deletePlaceBtn = document.getElementById('deletePlaceBtn');
const savePlaceBtn = document.getElementById('savePlaceBtn');
const placeCreationSection = document.getElementById('placeCreationSection');
const placeCreationTitle = document.getElementById('placeCreationTitle');
const placeCreationNote = document.querySelector('.place-creation .unit-note');
const placeNameField = document.getElementById('placeNameField');
const placeNameInput = document.getElementById('placeNameInput');
const placeSplitField = document.getElementById('placeSplitField');
const placeSplitCountInput = document.getElementById('placeSplitCountInput');
const placeGeometryFields = document.getElementById('placeGeometryFields');
const placeWidthInput = document.getElementById('placeWidthInput');
const placeDepthInput = document.getElementById('placeDepthInput');
const placeHeightInput = document.getElementById('placeHeightInput');
const createPlaceBtn = document.getElementById('createPlaceBtn');
const cancelPlaceBtn = document.getElementById('cancelPlaceBtn');
const placePlacementStatus = document.getElementById('placePlacementStatus');

const state = {
  places: [],
  items: [],
  placeDraftOrigin: null,
  placeDraftCorner: null,
  placeSplitParent: null,
  placeSideView: false,
  cameraTransition: null
};

const CAMERA_TRANSITION_DURATION = 700;

controls.addEventListener('start', () => {
  state.cameraTransition = null;
});

function clonePoint(point = { x: 0, y: 0, z: 0 }) {
  return { x: point.x ?? 0, y: point.y ?? 0, z: point.z ?? 0 };
}

function transitionCameraTo(position, target, up, far = camera.far) {
  if (far > camera.far) {
    camera.far = far;
    camera.updateProjectionMatrix();
  }
  state.cameraTransition = {
    startedAt: performance.now(),
    startPosition: camera.position.clone(),
    startTarget: controls.target.clone(),
    startUp: camera.up.clone().normalize(),
    endPosition: position.clone(),
    endTarget: target.clone(),
    endUp: up.clone().normalize()
  };
}

function setPlaceSideView(isSideView) {
  if (state.placeSideView === isSideView) {
    return;
  }
  state.placeSideView = isSideView;
  render();
}

function updateCameraTransition() {
  const transition = state.cameraTransition;
  if (!transition) {
    controls.update();
    return;
  }

  const progress = Math.min((performance.now() - transition.startedAt) / CAMERA_TRANSITION_DURATION, 1);
  const easedProgress = progress < 0.5
    ? 4 * progress ** 3
    : 1 - Math.pow(-2 * progress + 2, 3) / 2;
  camera.position.lerpVectors(transition.startPosition, transition.endPosition, easedProgress);
  controls.target.lerpVectors(transition.startTarget, transition.endTarget, easedProgress);
  camera.up.lerpVectors(transition.startUp, transition.endUp, easedProgress).normalize();
  controls.update();
  if (progress === 1) {
    state.cameraTransition = null;
  }
}

function createEmptyState() {
  return { places: [], items: [] };
}

function hydrateState(snapshot) {
  const source = snapshot && typeof snapshot === 'object' ? snapshot : createEmptyState();
  const basePlaces = Array.isArray(source.places) ? source.places : [];
  const byName = new Map();

  const places = basePlaces.map((placeData) => {
    const place = new Location.Place({
      name: placeData?.name ?? '',
      parent: null,
      coordinates: {
        bottomLeft: clonePoint(placeData?.coordinates?.bottomLeft),
        topRightFar: clonePoint(placeData?.coordinates?.topRightFar)
      },
      childPlaces: [],
      items: [],
      color: placeData?.color ?? '#4aa3ff',
      verticallyDivided: placeData?.verticallyDivided ?? false,
      frontSide: placeData?.frontSide ?? 'south'
    });

    byName.set(place.name, place);
    return place;
  });

  places.forEach((place, index) => {
    const placeData = basePlaces[index];
    if (!placeData) {
      return;
    }

    const parentName = placeData.parent;
    if (parentName && byName.has(parentName)) {
      place.parent = byName.get(parentName);
    }

    place.childPlaces = (placeData.childPlaces || [])
      .map((childName) => byName.get(childName))
      .filter(Boolean);
  });

  const items = (Array.isArray(source.items) ? source.items : []).map((itemData) => {
    const location = itemData?.location ? byName.get(itemData.location) || null : null;
    const item = new Stuff.Item(itemData?.name ?? '', location);
    item.x = itemData?.x ?? 0;
    item.y = itemData?.y ?? 0;
    item.z = itemData?.z ?? 0;

    if (location) {
      location.items.push(item);
    }

    return item;
  });

  return { places, items };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createEmptyState();
    }

    const parsed = JSON.parse(raw);
    return hydrateState(parsed);
  } catch (error) {
    console.warn('Could not load state from localStorage', error);
    return createEmptyState();
  }
}

function serializeState() {
  return {
    places: state.places.map((place) => ({
      name: place.name,
      parent: place.parent ? place.parent.name : null,
      coordinates: {
        bottomLeft: clonePoint(place.coordinates.bottomLeft),
        topRightFar: clonePoint(place.coordinates.topRightFar)
      },
      childPlaces: place.childPlaces.map((child) => child.name),
      items: place.items.map((item) => item.name),
      color: place.color,
      verticallyDivided: place.verticallyDivided,
      frontSide: place.frontSide
    })),
    items: state.items.map((item) => ({
      name: item.name,
      location: item.location ? item.location.name : null,
      x: item.x ?? 0,
      y: item.y ?? 0,
      z: item.z ?? 0
    }))
  };
}

function persistState() {
  try {
    const serializable = serializeState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch (error) {
    console.warn('Could not save state to localStorage', error);
  }
}

function getItemRenderTarget(item) {
  if (item.location) {
    const place = item.location;
    const bottom = place.coordinates.bottomLeft;
    const top = place.coordinates.topRightFar;
    const centerX = bottom.x + (top.x - bottom.x) / 2;
    const centerY = bottom.y + (top.y - bottom.y) / 2;
    return {
      x: centerX + (item.x ?? 0),
      y: centerY + (item.y ?? 0),
      z: (place.coordinates.bottomLeft.z ?? 0) + (item.z ?? 0)
    };
  }

  return {
    x: item.x ?? 0,
    y: item.y ?? 0,
    z: item.z ?? 0
  };
}

function getPlacementBounds() {
  const selectedPlace = state.places.find((place) => place.name === placeSelect.value);
  if (!selectedPlace) {
    return { left: 0, top: 0, right: 30, bottom: 30 };
  }
  const first = selectedPlace.coordinates.bottomLeft;
  const second = selectedPlace.coordinates.topRightFar;
  return {
    left: Math.min(first.x, second.x),
    top: Math.min(first.y, second.y),
    right: Math.max(first.x, second.x),
    bottom: Math.max(first.y, second.y)
  };
}

function constrainPlacementPoint(point) {
  const bounds = getPlacementBounds();
  return {
    x: Math.max(bounds.left, Math.min(bounds.right, point.x)),
    y: Math.max(bounds.top, Math.min(bounds.bottom, point.y))
  };
}

function resizeRenderer() {
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) {
    return;
  }
  renderer.setSize(bounds.width, bounds.height, false);
  camera.aspect = bounds.width / bounds.height;
  camera.updateProjectionMatrix();
}

function setPointerRay(event) {
  const bounds = canvas.getBoundingClientRect();
  pointer.set(
    ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
    -((event.clientY - bounds.top) / bounds.height) * 2 + 1
  );
  raycaster.setFromCamera(pointer, camera);
}

function getGroundPoint(event) {
  setPointerRay(event);
  const placeHit = raycaster.intersectObjects(Array.from(placeMeshes.values()), false)[0];
  const point = placeHit
    ? placeHit.point
    : raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3());
  return point ? { x: point.x, y: point.z } : null;
}

function createLabel(text, width) {
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 512;
  labelCanvas.height = 96;
  const context = labelCanvas.getContext('2d');
  context.font = '600 46px Segoe UI, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = 'rgba(7, 12, 19, 0.78)';
  context.fillRect(4, 8, 504, 80);
  context.fillStyle = '#edf6ff';
  context.fillText(text, 256, 48, 480);

  const texture = new THREE.CanvasTexture(labelCanvas);
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(Math.max(0.8, Math.min(width, text.length * 0.12)), 0.22, 1);
  sprite.renderOrder = 2;
  return sprite;
}

function addBox(parent, { x, y, z, width, height, depth, color, opacity, name, selected = false }) {
  const geometry = new THREE.BoxGeometry(width, Math.max(height, 0.02), depth);
  const boxColor = new THREE.Color(color);
  const material = new THREE.MeshBasicMaterial({
    color: boxColor,
    transparent: true,
    opacity: selected ? Math.max(opacity, 0.16) : opacity,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y + Math.max(height, 0.02) / 2, z);
  mesh.userData.name = name;
  parent.add(mesh);

  const edges = new THREE.EdgesGeometry(geometry);
  const frame = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: boxColor }));
  frame.position.copy(mesh.position);
  parent.add(frame);

  return mesh;
}

function addPlace(place) {
  const left = Math.min(place.coordinates.bottomLeft.x, place.coordinates.topRightFar.x);
  const right = Math.max(place.coordinates.bottomLeft.x, place.coordinates.topRightFar.x);
  const near = Math.min(place.coordinates.bottomLeft.y, place.coordinates.topRightFar.y);
  const far = Math.max(place.coordinates.bottomLeft.y, place.coordinates.topRightFar.y);
  const width = Math.max(right - left, 0.02);
  const depth = Math.max(far - near, 0.02);
  const bottomHeight = place.coordinates.bottomLeft.z ?? 0;
  const height = Math.max((place.coordinates.topRightFar.z ?? 0) - bottomHeight, 0);
  const mesh = addBox(sceneContent, {
    x: left + width / 2,
    y: bottomHeight,
    z: near + depth / 2,
    width,
    height,
    depth,
    color: place.color,
    opacity: 0.07,
    name: place.name,
    selected: placeSelect.value === place.name
  });
  mesh.userData.place = place;
  placeMeshes.set(place, mesh);

  const isVerticalShelf = Boolean(place.parent?.verticallyDivided && place.parent.childPlaces.includes(place));
  if (state.placeSideView === isVerticalShelf) {
    const label = createLabel(place.name, width);
    label.position.set(left + width / 2, bottomHeight + height / 2, near + depth / 2);
    sceneContent.add(label);
  }
}

function addItemMesh(item) {
  const query = findStuffInput.value.trim().toLowerCase();
  const matched = query && item.name.toLowerCase().includes(query);
  const color = matched ? '#ffd76b' : '#90e6ff';
  const point = getItemRenderTarget(item);
  const size = 0.35;
  addBox(sceneContent, {
    x: point.x,
    y: Math.max(point.z, 0),
    z: point.y,
    width: size,
    height: size,
    depth: size,
    color,
    opacity: 0.1,
    name: item.name,
    selected: Boolean(matched)
  });
  const label = createLabel(item.name, size + 0.7);
  label.position.set(point.x, Math.max(point.z, 0) + size + 0.2, point.y);
  sceneContent.add(label);
}

function disposeSceneContent() {
  for (const object of sceneContent.children) {
    object.traverse((child) => {
      if (child.geometry) {
        child.geometry.dispose();
      }
      if (child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          if (material.map) {
            material.map.dispose();
          }
          material.dispose();
        }
      }
    });
  }
  sceneContent.clear();
  placeMeshes.clear();
}

function render() {
  disposeSceneContent();
  for (const place of state.places) {
    addPlace(place);
  }

  if (state.placeDraftOrigin) {
    const dimensions = getCreationDimensions();
    const corner = state.placeDraftCorner || {
      x: state.placeDraftOrigin.x + dimensions.width,
      y: state.placeDraftOrigin.y + dimensions.depth
    };
    const left = Math.min(state.placeDraftOrigin.x, corner.x);
    const near = Math.min(state.placeDraftOrigin.y, corner.y);
    const width = Math.max(Math.abs(corner.x - state.placeDraftOrigin.x), 0.1);
    const depth = Math.max(Math.abs(corner.y - state.placeDraftOrigin.y), 0.1);
    addBox(sceneContent, {
      x: left + width / 2,
      y: 0,
      z: near + depth / 2,
      width,
      height: dimensions.height,
      depth,
      color: '#8ee3ad',
      opacity: 0.12,
      name: 'New place'
    });
    const draftLabel = createLabel('New place', width);
    draftLabel.position.set(left + width / 2, dimensions.height + 0.28, near + depth / 2);
    sceneContent.add(draftLabel);
  }

  for (const item of state.items) {
    addItemMesh(item);
  }
}

function getCreationDimensions() {
  return {
    width: Math.max(0.1, Number.parseFloat(placeWidthInput.value) || 0.1),
    depth: Math.max(0.1, Number.parseFloat(placeDepthInput.value) || 0.1),
    height: Math.max(0, Number.parseFloat(placeHeightInput.value) || 0)
  };
}

function showPlaceCreation() {
  const selectedPlace = state.places.find((place) => place.name === placeSelect.value);
  state.placeSplitParent = selectedPlace?.verticallyDivided && !selectedPlace.childPlaces.length
    ? selectedPlace
    : null;
  const placePanelWasHidden = placePanel.classList.contains('hidden');
  placePanel.classList.remove('hidden');
  placeCreationSection.classList.remove('hidden');
  controls.enabled = false;
  canvas.parentElement.classList.add('is-placing');
  state.placeDraftOrigin = null;
  state.placeDraftCorner = null;
  placeNameInput.value = '';
  placeWidthInput.value = '4';
  placeDepthInput.value = '3';
  placeHeightInput.value = '2.5';
  placeSplitCountInput.value = '3';
  placeNameField.classList.toggle('hidden', Boolean(state.placeSplitParent));
  placeGeometryFields.classList.toggle('hidden', Boolean(state.placeSplitParent));
  placeSplitField.classList.toggle('hidden', !state.placeSplitParent);
  placeCreationTitle.textContent = state.placeSplitParent ? 'Divide the place' : 'Define the space';
  placeCreationNote.textContent = state.placeSplitParent
    ? 'Choose how many equal-height sections to create from top to bottom.'
    : 'All measurements are in meters. Click the 3D scene to place a corner, then drag to set the opposite corner.';
  placePlacementStatus.textContent = state.placeSplitParent
    ? `Ready to divide ${state.placeSplitParent.name} into equal-height parts.`
    : 'Click the map to place the first corner.';
  render();
  if (state.placeSplitParent) {
    focusPlaceFrontSide(state.placeSplitParent);
  }
  if (placePanelWasHidden) {
    resizeRenderer();
    if (state.placeSplitParent) {
      focusPlaceFrontSide(state.placeSplitParent);
    } else {
      focusAllScene();
    }
  }
  if (state.placeSplitParent) {
    placeSplitCountInput.focus();
  } else {
    placeNameInput.focus();
  }
}

function hidePlaceCreation() {
  placeCreationSection.classList.add('hidden');
  controls.enabled = true;
  canvas.parentElement.classList.remove('is-placing');
  state.placeDraftOrigin = null;
  state.placeDraftCorner = null;
  state.placeSplitParent = null;
  placePanel.classList.toggle(
    'hidden',
    !state.places.some((place) => place.name === placeSelect.value)
  );
  render();
}

function createPlace() {
  if (state.placeSplitParent) {
    createVerticalSubPlaces(state.placeSplitParent);
    return;
  }
  if (!state.placeDraftOrigin) {
    placePlacementStatus.textContent = 'Click the map to place the first corner.';
    canvas.focus();
    return;
  }
  const dimensions = getCreationDimensions();
  const requestedName = placeNameInput.value.trim();
  const name = requestedName || `Place ${state.places.length + 1}`;
  if (state.places.some((place) => place.name.toLowerCase() === name.toLowerCase())) {
    placeNameInput.setCustomValidity('Choose a unique place name.');
    placeNameInput.reportValidity();
    return;
  }
  placeNameInput.setCustomValidity('');
  const count = state.places.length;
  const parent = state.places.find((place) => place.name === placeSelect.value) || null;
  const palette = ['#59c1ff', '#8ee3ad', '#f6c85f', '#d8a0ff', '#ff93a6'];
  const place = new Location.Place({
    name,
    parent,
    coordinates: {
      bottomLeft: {
        x: Math.min(state.placeDraftOrigin.x, state.placeDraftCorner.x),
        y: Math.min(state.placeDraftOrigin.y, state.placeDraftCorner.y),
        z: 0
      },
      topRightFar: {
        x: Math.max(state.placeDraftOrigin.x, state.placeDraftCorner.x),
        y: Math.max(state.placeDraftOrigin.y, state.placeDraftCorner.y),
        z: dimensions.height
      }
    },
    color: palette[count % palette.length]
  });

  state.places.push(place);
  if (parent) {
    parent.childPlaces.push(place);
  }
  refreshPlaceSelect();
  placeSelect.value = name;
  focusSelectedPlace();
  renderPlaceDetail();
  persistState();
  render();
  hidePlaceCreation();
}

function createVerticalSubPlaces(parent) {
  const count = Number.parseInt(placeSplitCountInput.value, 10);
  const bottomHeight = parent.coordinates.bottomLeft.z ?? 0;
  const topHeight = parent.coordinates.topRightFar.z ?? 0;
  const totalHeight = topHeight - bottomHeight;
  if (!Number.isInteger(count) || count < 2 || totalHeight <= 0) {
    placePlacementStatus.textContent = 'Set a positive height for the place before dividing it.';
    return;
  }

  const names = Array.from({ length: count }, (_, index) => `${parent.name}-${index + 1}`);
  const conflictingName = names.find((name) =>
    state.places.some((place) => place !== parent && place.name.toLowerCase() === name.toLowerCase())
  );
  if (conflictingName) {
    placePlacementStatus.textContent = `Cannot divide the place because "${conflictingName}" already exists.`;
    return;
  }

  const palette = ['#59c1ff', '#8ee3ad', '#f6c85f', '#d8a0ff', '#ff93a6'];
  const first = parent.coordinates.bottomLeft;
  const second = parent.coordinates.topRightFar;
  const left = Math.min(first.x, second.x);
  const right = Math.max(first.x, second.x);
  const near = Math.min(first.y, second.y);
  const far = Math.max(first.y, second.y);
  const sectionHeight = totalHeight / count;

  const children = names.map((name, index) => {
    const sectionTop = topHeight - index * sectionHeight;
    const sectionBottom = index === count - 1
      ? bottomHeight
      : sectionTop - sectionHeight;
    return new Location.Place({
      name,
      parent,
      coordinates: {
        bottomLeft: { x: left, y: near, z: sectionBottom },
        topRightFar: { x: right, y: far, z: sectionTop }
      },
      color: palette[index % palette.length]
    });
  });

  parent.childPlaces.push(...children);
  state.places.push(...children);
  refreshPlaceSelect();
  placeSelect.value = parent.name;
  renderPlaceDetail();
  persistState();
  render();
  hidePlaceCreation();
}

function focusPlaceFrontSide(place) {
  const first = place.coordinates.bottomLeft;
  const second = place.coordinates.topRightFar;
  const left = Math.min(first.x, second.x);
  const right = Math.max(first.x, second.x);
  const near = Math.min(first.y, second.y);
  const far = Math.max(first.y, second.y);
  const bottomHeight = first.z ?? 0;
  const topHeight = second.z ?? 0;
  const width = Math.max(right - left, 0.1);
  const depth = Math.max(far - near, 0.1);
  const height = Math.max(topHeight - bottomHeight, 0.1);
  const target = new THREE.Vector3((left + right) / 2, (bottomHeight + topHeight) / 2, (near + far) / 2);
  const sideDirections = {
    north: new THREE.Vector3(0, 0, -1),
    south: new THREE.Vector3(0, 0, 1),
    east: new THREE.Vector3(1, 0, 0),
    west: new THREE.Vector3(-1, 0, 0)
  };
  const direction = sideDirections[place.frontSide] || sideDirections.south;
  const sideWidth = place.frontSide === 'east' || place.frontSide === 'west' ? depth : width;
  const distance = Math.max(sideWidth, height, 1) * 2.8;

  setPlaceSideView(true);
  transitionCameraTo(
    target.clone().addScaledVector(direction, distance),
    target,
    new THREE.Vector3(0, 1, 0),
    distance * 2
  );
}

function returnToTopViewFromShelfClick(event) {
  setPointerRay(event);
  const intersections = raycaster.intersectObjects(Array.from(placeMeshes.values()), false);
  const clickedShelf = intersections
    .map((intersection) => intersection.object.userData.place)
    .find((place) => place && place.childPlaces.length === 0);

  if (clickedShelf) {
    placeSelect.value = clickedShelf.name;
    renderPlaceDetail();
  }
  focusSelectedPlace(true);
  render();
}

function focusSelectedPlace(forceTopView = false) {
  const place = state.places.find((candidate) => candidate.name === placeSelect.value);
  if (!place) {
    return;
  }
  if (!forceTopView && place.verticallyDivided && place.childPlaces.length) {
    focusPlaceFrontSide(place);
    return;
  }
  const left = Math.min(place.coordinates.bottomLeft.x, place.coordinates.topRightFar.x);
  const right = Math.max(place.coordinates.bottomLeft.x, place.coordinates.topRightFar.x);
  const near = Math.min(place.coordinates.bottomLeft.y, place.coordinates.topRightFar.y);
  const far = Math.max(place.coordinates.bottomLeft.y, place.coordinates.topRightFar.y);
  const height = Math.max((place.coordinates.topRightFar.z ?? 0) - (place.coordinates.bottomLeft.z ?? 0), 0);
  const width = Math.max(right - left, 0.1);
  const depth = Math.max(far - near, 0.1);
  const target = new THREE.Vector3((left + right) / 2, 0, (near + far) / 2);
  const distance = Math.max(width, depth, height, 1) * 2.8;
  setPlaceSideView(false);
  transitionCameraTo(
    target.clone().add(new THREE.Vector3(0, distance, 0)),
    target,
    new THREE.Vector3(0, 0, -1)
  );
}

function focusAllScene() {
  const bounds = new THREE.Box3().setFromObject(sceneContent);
  if (bounds.isEmpty()) {
    bounds.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(30, 0, 30));
  }

  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const fitFov = Math.min(verticalFov, horizontalFov);
  const distance = (sphere.radius / Math.sin(fitFov / 2)) * 1.15;

  setPlaceSideView(false);
  transitionCameraTo(
    sphere.center.clone().add(new THREE.Vector3(0, distance, 0)),
    sphere.center,
    new THREE.Vector3(0, 0, -1),
    distance * 2
  );
}

function getScenePoint(event) {
  const point = getGroundPoint(event);
  return point ? {
    x: Math.max(0, Math.min(30, point.x)),
    y: Math.max(0, Math.min(30, point.y))
  } : null;
}

function isPointInsidePlacementBounds(point) {
  const bounds = getPlacementBounds();
  const tolerance = 0.01;
  return point.x >= bounds.left - tolerance && point.x <= bounds.right + tolerance &&
    point.y >= bounds.top - tolerance && point.y <= bounds.bottom + tolerance;
}

function updateDimensionsFromMap(event) {
  const scenePoint = getScenePoint(event);
  if (!scenePoint) {
    return;
  }
  const point = constrainPlacementPoint(scenePoint);
  state.placeDraftCorner = point;
  placeWidthInput.value = Math.max(0.1, Math.abs(point.x - state.placeDraftOrigin.x)).toFixed(1);
  placeDepthInput.value = Math.max(0.1, Math.abs(point.y - state.placeDraftOrigin.y)).toFixed(1);
  render();
}

function selectPlaceAtPoint(point) {
  if (!point) {
    return;
  }
  const overlappingPlaces = state.places.filter((place) => {
    const left = Math.min(place.coordinates.bottomLeft.x, place.coordinates.topRightFar.x);
    const right = Math.max(place.coordinates.bottomLeft.x, place.coordinates.topRightFar.x);
    const near = Math.min(place.coordinates.bottomLeft.y, place.coordinates.topRightFar.y);
    const far = Math.max(place.coordinates.bottomLeft.y, place.coordinates.topRightFar.y);
    return point.x >= left && point.x <= right && point.y >= near && point.y <= far;
  });

  if (!overlappingPlaces.length) {
    placeSelect.value = '';
    renderPlaceDetail();
    render();
    return;
  }

  const currentIndex = overlappingPlaces.findIndex((place) => place.name === placeSelect.value);
  const nextPlace = overlappingPlaces[(currentIndex + 1) % overlappingPlaces.length];
  placeSelect.value = nextPlace.name;
  focusSelectedPlace();
  renderPlaceDetail();
  render();
}

function getSelectedPlaceFrontSide(event) {
  const place = state.places.find((candidate) => candidate.name === placeSelect.value);
  if (!place || !place.verticallyDivided || place.childPlaces.length) {
    return null;
  }

  const mesh = placeMeshes.get(place);
  if (!mesh) {
    return null;
  }
  setPointerRay(event);
  const intersection = raycaster.intersectObject(mesh)[0];
  if (intersection && intersection.face) {
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const normal = intersection.face.normal.clone().applyMatrix3(normalMatrix).normalize();
    if (Math.abs(normal.x) > 0.9) {
      return normal.x > 0 ? 'east' : 'west';
    }
    if (Math.abs(normal.z) > 0.9) {
      return normal.z > 0 ? 'south' : 'north';
    }
  }

  const point = intersection?.point ||
    raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3());
  if (!point) {
    return null;
  }

  const first = place.coordinates.bottomLeft;
  const second = place.coordinates.topRightFar;
  const left = Math.min(first.x, second.x);
  const right = Math.max(first.x, second.x);
  const near = Math.min(first.y, second.y);
  const far = Math.max(first.y, second.y);
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.height) {
    return null;
  }
  const worldUnitsPerPixel = 2 * camera.position.distanceTo(point) *
    Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / bounds.height;
  const width = Math.max(right - left, 0.02);
  const depth = Math.max(far - near, 0.02);
  const xTolerance = Math.min(Math.max(worldUnitsPerPixel * 16, 0.02), width * 0.25);
  const zTolerance = Math.min(Math.max(worldUnitsPerPixel * 16, 0.02), depth * 0.25);
  const sideDistances = [
    { side: 'west', distance: Math.abs(point.x - left), tolerance: xTolerance },
    { side: 'east', distance: Math.abs(point.x - right), tolerance: xTolerance },
    { side: 'north', distance: Math.abs(point.z - near), tolerance: zTolerance },
    { side: 'south', distance: Math.abs(point.z - far), tolerance: zTolerance }
  ];
  const nearestSide = sideDistances
    .filter(({ distance, tolerance }) => distance <= tolerance)
    .sort((a, b) => a.distance - b.distance)[0];

  return nearestSide?.side ?? null;
}

function refreshPlaceSelect() {
  const currentValue = placeSelect.value;
  placeSelect.innerHTML = '<option value="">Select a place</option>' +
    state.places.map((place) => `<option value="${place.name}">${place.name}</option>`).join('');

  if (state.places.some((place) => place.name === currentValue)) {
    placeSelect.value = currentValue;
  }

  if (!placeSelect.value && state.places.length) {
    placeSelect.value = state.places[0].name;
  }
}

function renderPlaceDetail() {
  const selectedName = placeSelect.value;
  const place = state.places.find((candidate) => candidate.name === selectedName);

  if (!place) {
    placeDetailSection.classList.add('hidden');
    placePanel.classList.toggle('hidden', placeCreationSection.classList.contains('hidden'));
    deletePlaceBtn.classList.add('hidden');
    deletePlaceBtn.hidden = true;
    placeDetailContent.innerHTML = '';
    return;
  }

  const parentName = place.parent ? place.parent.name : 'None';
  const childNames = place.childPlaces.length ? place.childPlaces.map((child) => child.name).join(', ') : 'None';
  const itemNames = place.items.length ? place.items.map((item) => item.name).join(', ') : 'None';
  const canChangeDivision = place.childPlaces.length === 0;
  const width = Math.abs(place.coordinates.topRightFar.x - place.coordinates.bottomLeft.x);
  const depth = Math.abs(place.coordinates.topRightFar.y - place.coordinates.bottomLeft.y);
  const height = (place.coordinates.topRightFar.z ?? 0) - (place.coordinates.bottomLeft.z ?? 0);

  placePanel.classList.remove('hidden');
  placeDetailSection.classList.remove('hidden');
  deletePlaceBtn.classList.remove('hidden');
  deletePlaceBtn.hidden = false;
  placeDetailContent.innerHTML = `
    <div><strong>Name:</strong> ${place.name}</div>
    <div><strong>Parent:</strong> ${parentName}</div>
    <div class="place-dimension-fields">
      <div class="field"><label for="detailWidthInput">Width (x), m</label><input id="detailWidthInput" type="number" value="${width}" readonly></div>
      <div class="field"><label for="detailDepthInput">Depth (y), m</label><input id="detailDepthInput" type="number" value="${depth}" readonly></div>
      <div class="field"><label for="detailHeightInput">Height (z), m</label><input id="detailHeightInput" type="number" min="0" step="0.1" value="${height}"></div>
    </div>
    <div class="place-division-field">
      <label><input id="detailVerticallyDividedInput" type="checkbox" ${place.verticallyDivided ? 'checked' : ''} ${canChangeDivision ? '' : 'disabled'}> Vertically divided</label>
      <span>${place.verticallyDivided ? `Front side: ${place.frontSide}. Click a place side on the map to change it.` : 'Set this first to choose a front side.'}</span>
    </div>
    <div><strong>Child places:</strong> ${childNames}</div>
    <div><strong>Items:</strong> ${itemNames}</div>
  `;
}

function savePlaceDimensions() {
  const place = state.places.find((candidate) => candidate.name === placeSelect.value);
  if (!place) {
    return;
  }
  const height = Math.max(0, Number.parseFloat(document.getElementById('detailHeightInput').value) || 0);
  const verticallyDividedInput = document.getElementById('detailVerticallyDividedInput');
  place.coordinates.topRightFar.z = (place.coordinates.bottomLeft.z ?? 0) + height;
  if (place.childPlaces.length === 0 && verticallyDividedInput) {
    place.verticallyDivided = verticallyDividedInput.checked;
  }
  renderPlaceDetail();
  persistState();
  render();
}

function closePlaceDetail() {
  placeSelect.value = '';
  placeDetailSection.classList.add('hidden');
  placePanel.classList.toggle('hidden', placeCreationSection.classList.contains('hidden'));
  deletePlaceBtn.classList.add('hidden');
  deletePlaceBtn.hidden = true;
  placeDetailContent.innerHTML = '';
  render();
}

function deleteSelectedPlace() {
  const selectedName = placeSelect.value;
  const placeIndex = state.places.findIndex((place) => place.name === selectedName);
  if (placeIndex < 0) {
    return;
  }

  if (!window.confirm(`Delete ${selectedName}?`)) {
    return;
  }

  const [place] = state.places.splice(placeIndex, 1);
  if (place.parent) {
    place.parent.childPlaces = place.parent.childPlaces.filter((child) => child !== place);
  }
  for (const child of place.childPlaces) {
    child.parent = null;
  }
  for (const item of place.items) {
    item.location = null;
  }
  refreshPlaceSelect();
  placeSelect.value = '';
  renderPlaceDetail();
  render();
  persistState();
}

Object.assign(state, loadState());

addPlaceBtn.addEventListener('click', showPlaceCreation);
createPlaceBtn.addEventListener('click', createPlace);
cancelPlaceBtn.addEventListener('click', hidePlaceCreation);
for (const input of [placeWidthInput, placeDepthInput, placeHeightInput]) {
  input.addEventListener('input', render);
}
canvas.addEventListener('pointerdown', (event) => {
  if (placeCreationSection.classList.contains('hidden') || state.placeSplitParent) {
    return;
  }
  const point = getScenePoint(event);
  if (!point) {
    return;
  }
  if (!isPointInsidePlacementBounds(point)) {
    placePlacementStatus.textContent = 'Choose the first corner inside the selected place.';
    return;
  }
  state.placeDraftOrigin = point;
  state.placeDraftCorner = state.placeDraftOrigin;
  canvas.setPointerCapture(event.pointerId);
  placePlacementStatus.textContent = 'Drag to set the opposite corner. Release when the size is right.';
  render();
});
canvas.addEventListener('pointermove', (event) => {
  if (state.placeDraftOrigin && canvas.hasPointerCapture(event.pointerId)) {
    updateDimensionsFromMap(event);
  }
});
canvas.addEventListener('pointerup', (event) => {
  if (placeCreationSection.classList.contains('hidden') ||
      !state.placeDraftOrigin ||
      !canvas.hasPointerCapture(event.pointerId)) {
    return;
  }
  updateDimensionsFromMap(event);
  canvas.releasePointerCapture(event.pointerId);
  placePlacementStatus.textContent = 'Size set. Enter a name and create the place.';
});
canvas.addEventListener('pointercancel', (event) => {
  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
});
canvas.addEventListener('click', (event) => {
  if (!placeCreationSection.classList.contains('hidden') || event.button !== 0) {
    return;
  }
  if (state.placeSideView) {
    returnToTopViewFromShelfClick(event);
    return;
  }
  const frontSide = getSelectedPlaceFrontSide(event);
  if (frontSide) {
    const selectedPlace = state.places.find((place) => place.name === placeSelect.value);
    selectedPlace.frontSide = frontSide;
    persistState();
    renderPlaceDetail();
    render();
    return;
  }
  selectPlaceAtPoint(getScenePoint(event));
});
placeSelect.addEventListener('change', () => {
  focusSelectedPlace();
  renderPlaceDetail();
  render();
});
closePlaceDetailBtn.addEventListener('click', closePlaceDetail);
deletePlaceBtn.addEventListener('click', deleteSelectedPlace);
savePlaceBtn.addEventListener('click', savePlaceDimensions);
findStuffInput.addEventListener('input', render);
window.addEventListener('beforeunload', persistState);
refreshPlaceSelect();
renderPlaceDetail();
render();
new ResizeObserver(resizeRenderer).observe(canvas);
resizeRenderer();
focusAllScene();
renderer.setAnimationLoop(() => {
  updateCameraTransition();
  renderer.render(scene, camera);
});
