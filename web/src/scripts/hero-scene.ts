// The hero: a phone running the app, with bank texts streaming past it and becoming filed rows.
// One smoothed scroll value (0..1) poses everything, so scrolling back up plays it in reverse.
import {
  ACESFilmicToneMapping, AmbientLight, Color, CustomBlending, DirectionalLight, DoubleSide, DynamicDrawUsage,
  ExtrudeGeometry, Group, InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, NoColorSpace, Object3D, OneFactor, OneMinusSrcAlphaFactor,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShaderMaterial, Shape, ShapeGeometry,
  SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer, CircleGeometry, type Texture,
} from 'three';

const ASPECT = 975 / 178;                       // a payment row in the app, in its own pixels
const SCREEN = { w: 1.575, h: 3.5, r: 0.2 };    // 9:20
const BEZEL = 0.055;
const FOV = 26;
const CAMERA_Z = 10;
const TAN = Math.tan((FOV * Math.PI) / 360);
const FAR_Z = -17, NEAR_Z = 7, LIGHT_LINE = -1.2; // texts turn into rows as they cross LIGHT_LINE

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function random(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const slabShared = /* glsl */ `
  const float A = ${ASPECT.toFixed(5)};
  const float PAD = 0.55;
  float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
`;

// Depth of field without a post-processing pass: each slab knows how far out of focus it is,
// softens its own outline and reads a blurrier mip of its texture.
const streamVertex = /* glsl */ `
  ${slabShared}
  attribute vec4 aInfo; // row in the atlas, opacity, filed 0..1, unused
  uniform float uFocus, uAperture;
  varying vec2 vP; varying vec4 vInfo; varying float vBlur; varying vec3 vN, vV;
  void main() {
    vP = position.xy * (vec2(A, 1.) + 2. * PAD);
    vec4 world = instanceMatrix * vec4(vP, 0., 1.);
    vec4 view = viewMatrix * world;
    vBlur = clamp(abs(-view.z - uFocus) * uAperture - .04, 0., 1.);
    vInfo = aInfo;
    vN = normalize(mat3(instanceMatrix) * vec3(0., 0., 1.));
    vV = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * view;
  }`;
const streamFragment = /* glsl */ `
  ${slabShared}
  uniform sampler2D uRows;
  varying vec2 vP; varying vec4 vInfo; varying float vBlur; varying vec3 vN, vV;
  vec2 cell(vec2 uv, float side) { return vec2((24. + uv.x * 975.) / 2048. + side * .5, 1. - (vInfo.x * 192. + 7. + (1. - uv.y) * 178.) / 1536.); }
  void main() {
    float sd = box(vP, vec2(A, 1.) * .5, .41);
    float aa = fwidth(sd);
    float soft = max(aa, vBlur * .42);
    float shape = 1. - smoothstep(-soft, soft, sd);
    if (shape < .004) discard;
    vec2 uv = clamp(vP / vec2(A, 1.) + .5, 0., 1.);
    float bias = vBlur * 5.5;
    vec3 n = gl_FrontFacing ? vN : -vN;
    vec3 r = reflect(-vV, n);
    float key = smoothstep(.8, 1., dot(r, normalize(vec3(.35, .55, .75))));
    float ink = texture2D(uRows, cell(uv, 0.), bias).r;
    vec3 rawCol = mix(vec3(.30, .44, .92) + key * .35, vec3(.93, .95, 1.), ink);
    float rawA = mix(.24 + key * .12, .92, ink * (1. - vBlur * .5));
    vec3 filedCol = texture2D(uRows, cell(uv, 1.), bias).rgb * mix(.80, 1., clamp(dot(n, normalize(vec3(.3, .8, .9))), 0., 1.));
    float front = vInfo.z * 1.3 - .15;
    float done = 1. - smoothstep(front - .05, front + .05, uv.x);
    vec3 col = mix(rawCol, filedCol, done);
    float a = mix(rawA, .97, done);
    float line = exp(-pow((uv.x - front) * 26., 2.)) * step(.001, vInfo.z) * step(vInfo.z, .999);
    float rim = (1. - smoothstep(0., aa * 1.6, abs(sd + aa))) * (1. - vBlur) * (1. - done);
    col = mix(col, vec3(1.), clamp(line * .9 + rim * .45, 0., 1.));
    a = clamp(a + line * .7 + rim * .35, 0., 1.);
    a *= shape * vInfo.y * mix(1., .62, vBlur);
    gl_FragColor = vec4(col * a, a);
  }`;

const slabVertex = /* glsl */ `
  ${slabShared}
  varying vec2 vP; varying vec3 vN, vV;
  void main() {
    vP = position.xy * (vec2(A, 1.) + 2. * PAD);
    vec4 world = modelMatrix * vec4(vP, 0., 1.);
    vN = normalize(mat3(modelMatrix) * vec3(0., 0., 1.));
    vV = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const slabFragment = /* glsl */ `
  ${slabShared}
  uniform sampler2D uText, uFiled;
  uniform float uRead, uAlpha;
  varying vec2 vP; varying vec3 vN, vV;
  void main() {
    float sd = box(vP, vec2(A, 1.) * .5, .41);
    float aa = fwidth(sd);
    float shape = 1. - smoothstep(-aa, aa, sd);
    if (shape < .004) discard;
    vec2 uv = clamp(vP / vec2(A, 1.) + .5, 0., 1.);
    vec3 col;
    vec3 n = gl_FrontFacing ? vN : -vN;
    vec3 r = reflect(-vV, n);
    float key = smoothstep(.72, 1., dot(r, normalize(vec3(.3, .6, .74))));
    if (gl_FrontFacing) {
      vec3 t = texture2D(uText, uv).rgb;
      vec3 base = mix(vec3(.085, .19, .56), vec3(.20, .38, .82), uv.x * .7 + (uv.y) * .3) + key * .18;
      float sweep = uRead * 1.25 - .12;
      float seen = 1. - smoothstep(sweep - .03, sweep + .03, uv.x);
      float picked = smoothstep(.15, .6, max(t.g, 0.)) * seen;
      float ink = clamp(t.r, 0., 1.);
      // ink inside a highlighted word sits on white, so it turns dark
      float near = smoothstep(.02, .5, texture2D(uText, uv, 4.).g) * seen;
      vec3 inkCol = mix(mix(vec3(1.), vec3(.66, .74, .98), uRead), vec3(.03, .09, .30), near);
      col = mix(mix(base, vec3(1.), picked), inkCol, ink);
      float line = exp(-pow((uv.x - sweep) * 60., 2.)) * smoothstep(0., .04, uRead) * (1. - smoothstep(.94, 1., uRead));
      col += line * vec3(.55, .7, 1.);
      float rim = 1. - smoothstep(0., aa * 1.8, abs(sd + aa));
      col = mix(col, vec3(.72, .82, 1.), rim * .55);
    } else {
      col = texture2D(uFiled, vec2(uv.x, 1. - uv.y)).rgb * mix(.82, 1., clamp(n.z * 1.1, 0., 1.)) ;
    }
    float a = shape * uAlpha;
    gl_FragColor = vec4(col * a, a);
  }`;
const shadowFragment = /* glsl */ `
  ${slabShared}
  uniform float uAlpha;
  varying vec2 vP; varying vec3 vN, vV;
  void main() {
    float sd = box(vP, vec2(A, 1.) * .5 - .12, .3);
    float a = (1. - smoothstep(-.34, .5, sd)) * uAlpha;
    gl_FragColor = vec4(vec3(.008, .02, .09) * a, a);
  }`;

const screenVertex = /* glsl */ `
  varying vec2 vUv; varying vec3 vN, vV;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.);
    vN = normalize(mat3(modelMatrix) * vec3(0., 0., 1.));
    vV = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const screenFragment = /* glsl */ `
  uniform sampler2D uHome, uList;
  uniform float uMix, uLanded, uDim;
  varying vec2 vUv; varying vec3 vN, vV;
  void main() {
    // the list pushes in from the right, as a screen change does in the app
    float edge = 1. - uMix;
    vec3 home = texture2D(uHome, vec2(min(vUv.x + uMix * .28, 1.), vUv.y)).rgb * (1. - uMix * .35);
    vec2 lu = vec2(max(vUv.x - edge, 0.), vUv.y);
    vec3 list = texture2D(uList, lu).rgb;
    float y = (1. - lu.y) * 2400.;
    float row = smoothstep(1094., 1100., y) * (1. - smoothstep(1280., 1288., y)) * step(.02, lu.x) * step(lu.x, .98);
    list = mix(list, vec3(.918, .923, .942), row * (1. - uLanded));
    vec3 col = mix(home, list, step(edge, vUv.x) * step(.0001, uMix));
    vec3 r = reflect(-vV, normalize(vN));
    float band = smoothstep(.16, .30, r.x + r.y * .45) * (1. - smoothstep(.46, .62, r.x + r.y * .45));
    float fres = pow(1. - clamp(dot(vN, vV), 0., 1.), 3.);
    col = col * uDim + band * .07 + fres * .22 * vec3(.6, .75, 1.);
    gl_FragColor = vec4(col, 1.);
  }`;

function roundedRect(w: number, h: number, r: number) {
  const s = new Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function studio(renderer: WebGLRenderer) {
  const room = new Scene();
  room.background = new Color('#070d24');
  const card = (color: string, power: number, pos: [number, number, number], size: [number, number]) => {
    const m = new Mesh(new PlaneGeometry(...size), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); room.add(m);
  };
  card('#eaf1ff', 5, [5, 7, 5], [8, 3]);
  card('#4f86ff', 5, [-8, 1, 2], [3, 10]);
  card('#c4d6ff', 4.5, [8, 1, -2], [3, 11]);
  card('#1c3fa8', 2, [0, -7, 3], [10, 5]);
  const pmrem = new PMREMGenerator(renderer);
  const map = pmrem.fromScene(room, 0.03).texture;
  pmrem.dispose();
  return map;
}

export interface HeroScene { frame(dt: number, p: number): void; resize(): void; dispose(): void }

export async function createHeroScene(canvas: HTMLCanvasElement, options: { reduced: boolean; onLost: () => void }): Promise<HeroScene> {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 60);
  const small = Math.min(innerWidth, innerHeight) < 600;

  const loader = new TextureLoader();
  const load = async (name: string): Promise<Texture> => {
    const t = await loader.loadAsync(`/3d/${name}.webp`);
    t.colorSpace = NoColorSpace;               // our shaders write display colours directly
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  const [rows, text, filedRow, home, list] = await Promise.all(['rows', 'text', 'filed-row', 'home', 'filed'].map(load));

  // ---- phone
  const phone = new Group();
  const bodyW = SCREEN.w + BEZEL * 2, bodyH = SCREEN.h + BEZEL * 2, depth = 0.1, bevel = 0.035;
  const body = new Mesh(
    new ExtrudeGeometry(roundedRect(bodyW - bevel * 0.6, bodyH - bevel * 0.6, SCREEN.r + BEZEL), { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 20 }),
    new MeshPhysicalMaterial({ color: '#8fa0cf', metalness: 1, roughness: 0.26, clearcoat: 0.4, clearcoatRoughness: 0.25 }),
  );
  body.position.z = -depth / 2;
  const face = depth / 2 + bevel;
  const glass = new Mesh(new ShapeGeometry(roundedRect(bodyW, bodyH, SCREEN.r + BEZEL), 20), new MeshPhysicalMaterial({ color: '#04060d', roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }));
  glass.position.z = face + 0.002;
  const screenGeo = new ShapeGeometry(roundedRect(SCREEN.w, SCREEN.h, SCREEN.r), 20);
  const pos = screenGeo.attributes.position, uv = screenGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / SCREEN.w + 0.5, pos.getY(i) / SCREEN.h + 0.5);
  const screenU = { uHome: { value: home }, uList: { value: list }, uMix: { value: 0 }, uLanded: { value: 0 }, uDim: { value: 1 } };
  const screen = new Mesh(screenGeo, new ShaderMaterial({ uniforms: screenU, vertexShader: screenVertex, fragmentShader: screenFragment }));
  screen.position.z = face + 0.006;
  const lens = new Mesh(new CircleGeometry(0.034, 24), new MeshBasicMaterial({ color: '#02030a' }));
  lens.position.set(0, SCREEN.h / 2 - 0.085, face + 0.009);
  const key = (y: number, h: number) => { const m = new Mesh(new ExtrudeGeometry(roundedRect(0.05, h, 0.02), { depth: 0.03, bevelEnabled: false }), body.material); m.rotation.y = Math.PI / 2; m.position.set(bodyW / 2 + 0.012, y, 0); return m; };
  phone.add(body, glass, screen, lens, key(0.62, 0.5), key(0.1, 0.28));
  scene.add(phone);
  scene.environment = studio(renderer);
  scene.environmentIntensity = 1.1;
  const sun = new DirectionalLight('#dbe7ff', 2.2); sun.position.set(4, 6, 7);
  const edgeLight = new DirectionalLight('#3f7bff', 5); edgeLight.position.set(-6, 2, -4);
  scene.add(sun, edgeLight, new AmbientLight('#26408f', 0.5));

  // ---- the stream
  const blend = { transparent: true, depthWrite: false, premultipliedAlpha: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: DoubleSide } as const;
  const COUNT = small ? 26 : 52;
  const rnd = random(41);
  const streamU = { uRows: { value: rows }, uFocus: { value: CAMERA_Z }, uAperture: { value: 0.062 } };
  const plane = new PlaneGeometry(1, 1);
  const info = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const streamGeo = plane.clone(); streamGeo.setAttribute('aInfo', info);
  const stream = new InstancedMesh(streamGeo, new ShaderMaterial({ uniforms: streamU, vertexShader: streamVertex, fragmentShader: streamFragment, ...blend }), COUNT);
  stream.instanceMatrix.setUsage(DynamicDrawUsage);
  stream.frustumCulled = false; stream.renderOrder = 2;
  scene.add(stream);
  const ROW_ORDER = [0, 5, 2, 4, 1, 6];          // the Chaayos row is kept for the slab we follow
  const parts = Array.from({ length: COUNT }, (_, i) => {
    // Paths keep clear of the headline on the left. Those heading up fade out early, below the menu.
    let a = 0;
    do { a = rnd() * Math.PI * 2; } while ((Math.cos(a) < -0.1 && Math.sin(a) > -0.6 && Math.sin(a) < 0.75) || (Math.cos(a) < 0.35 && Math.sin(a) < -0.96));
    return { a, high: Math.sin(a) > 0.2, start: (i + rnd() * 0.8) / COUNT, inner: 0.3 + rnd() * 0.4, outer: 0.95 + rnd() * 0.5, speed: 0.85 + rnd() * 0.3, row: ROW_ORDER[i % 6], rx: (rnd() - 0.5) * 0.7, ry: (rnd() - 0.5) * 0.9, rz: (rnd() - 0.5) * 0.5, phase: rnd() * 6.28, size: 0.25 + rnd() * 0.09, z: 0 };
  });
  const order = parts.map((_, i) => i);

  // ---- the slab we follow
  const slabU = { uText: { value: text }, uFiled: { value: filedRow }, uRead: { value: 0 }, uAlpha: { value: 1 } };
  const slab = new Mesh(plane, new ShaderMaterial({ uniforms: slabU, vertexShader: slabVertex, fragmentShader: slabFragment, ...blend }));
  const shadowU = { uAlpha: { value: 0.4 } };
  const shadow = new Mesh(plane, new ShaderMaterial({ uniforms: shadowU, vertexShader: slabVertex, fragmentShader: shadowFragment, ...blend }));
  slab.renderOrder = 4; shadow.renderOrder = 3; slab.frustumCulled = shadow.frustumCulled = false;
  scene.add(shadow, slab);

  // ---- sizing
  let ratio = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.75), halfW = 1, halfH = 1, wide = true, tallScale = 1, tallStart = 0, tallRest = 0;
  const words = [...(canvas.parentElement?.querySelectorAll<HTMLElement>('.say') ?? [])];
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;

    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    halfH = CAMERA_Z * TAN; halfW = halfH * camera.aspect; wide = camera.aspect > 0.95;
    if (!wide) {
      // On a tall screen the phone stays below the words of each step, however short the screen is.
      tallScale = Math.min(1, (halfW * 1.34) / bodyW, (halfH * 1.42) / bodyH);
      const under = (says: HTMLElement[]) => {
        const end = Math.max(0, ...says.map((s) => s.offsetTop + s.offsetHeight + 8));
        return halfH * (1 - (2 * end) / h) - (bodyH * tallScale) / 2;
      };
      tallStart = Math.min(-halfH * 0.47, under(words.slice(0, 1)));
      tallRest = Math.min(-halfH * 0.36, under(words.slice(1)));
    }
  }
  // Drop the sharpness when frames stay slow. It never climbs back, so it cannot flicker.
  let slow = 0, seen = 0;
  function watch(dt: number) {
    if (++seen < 50 || dt >= 0.05) return;
    slow = dt > 0.021 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 28 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.8); slow = 0; seen = 0; resize(); }
  }

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e: PointerEvent) => { if (e.pointerType !== 'touch') { pointer.tx = (e.clientX / innerWidth) * 2 - 1; pointer.ty = (e.clientY / innerHeight) * 2 - 1; } };
  const onLeave = () => { pointer.tx = pointer.ty = 0; };
  addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  const onLost = (e: Event) => { e.preventDefault(); options.onLost(); };
  canvas.addEventListener('webglcontextlost', onLost);

  const dummy = new Object3D(), target = new Vector3(), targetQ = new Quaternion(), flip = new Quaternion(), X = new Vector3(1, 0, 0), behind = new Vector3();
  let time = 7;                                   // a moment when the stream frames the phone well

  function frame(dt: number, p: number) {
    if (!options.reduced) time += dt;
    const k = 1 - Math.exp(-dt * 3);
    pointer.x += (pointer.tx - pointer.x) * k; pointer.y += (pointer.ty - pointer.y) * k;
    const mx = options.reduced ? 0 : pointer.x, my = options.reduced ? 0 : pointer.y;
    camera.position.set(mx * 0.55, -my * 0.35, CAMERA_Z);
    camera.lookAt(0, 0, 0);

    const aside = smooth(p, 0.12, 0.3) * (1 - smooth(p, 0.6, 0.76));   // the phone steps back while the text is read
    const face01 = smooth(p, 0.58, 0.78);                              // and turns to face you for the landing
    const sway = Math.sin(time * 0.5) * 0.025;

    // phone
    const px = wide ? halfW * 0.44 : 0;
    if (wide) {
      phone.position.set(px + aside * halfW * 0.3, -0.16, -aside * 3.4);
      phone.rotation.set(0.05 - face01 * 0.05 + my * 0.05, lerp(-0.5, -0.14, face01) - aside * 0.35 + sway + mx * 0.1, lerp(0.075, 0, face01));
      phone.scale.setScalar(1.06);
    } else {
      phone.position.set(aside * halfW * 0.3, lerp(tallStart, tallRest, smooth(p, 0.1, 0.3)) - aside * 0.2, -aside * 3.4);
      phone.rotation.set(0.04, lerp(-0.36, -0.06, face01) - aside * 0.35 + sway, lerp(0.06, 0, face01));
      phone.scale.setScalar(tallScale);
    }
    phone.updateMatrixWorld();
    screenU.uMix.value = smooth(p, 0.5, 0.64);
    screenU.uDim.value = 1 - aside * 0.45;
    const landed = smooth(p, 0.785, 0.8);
    screenU.uLanded.value = landed;

    // slab: floats by the phone → comes forward → is read → flips → lands on its row in the list
    const come = smooth(p, 0.1, 0.28), turn = smooth(p, 0.47, 0.6), land = smooth(p, 0.62, 0.79);
    const restW = wide ? 0.42 : (halfW * 1.6) / ASPECT, frontH = wide ? Math.min(0.66, (halfW * 1.02) / ASPECT) : (halfW * 1.78) / ASPECT;
    const startX = wide ? px - 0.98 : -halfW * 0.06, startY = wide ? -0.98 : -halfH * 0.6;
    const frontX = wide ? halfW * 0.4 : 0, frontY = wide ? 0.05 : -halfH * 0.14;
    const bob = Math.sin(time * 0.8) * 0.03 * (1 - land);
    slab.position.set(lerp(startX, frontX, come), lerp(startY, frontY, come) + bob, lerp(1.1, 1.0, come));
    slab.rotation.set(lerp(-0.1, 0, come), lerp(0.28, -0.1 * (1 - turn), come) + mx * 0.08, lerp(-0.08, 0, come));
    let size = lerp(restW, frontH * 0.9, come);
    flip.setFromAxisAngle(X, turn * Math.PI);
    slab.quaternion.multiply(flip);
    if (land > 0) {
      target.set(0, (0.5 - 1190 / 2400) * SCREEN.h, face + 0.012);
      phone.localToWorld(target);
      targetQ.copy(phone.quaternion).multiply(flip);
      const arc = Math.sin(land * Math.PI) * 0.5;
      slab.position.lerp(target, land); slab.position.z += arc;
      slab.quaternion.slerp(targetQ, land);
      size = lerp(size, (178 / 2400) * SCREEN.h * phone.scale.x, land);
    }
    slab.scale.setScalar(size);
    slabU.uRead.value = smooth(p, 0.29, 0.43);
    slabU.uAlpha.value = 1 - smooth(p, 0.8, 0.83);
    slab.visible = slabU.uAlpha.value > 0.01;
    shadow.visible = slab.visible;
    shadow.quaternion.copy(slab.quaternion); shadow.scale.copy(slab.scale);
    shadow.position.copy(slab.position).add(behind.set(-0.04, -0.16 * (1 - land * 0.8), -0.12 * (1 - land * 0.95)));
    shadowU.uAlpha.value = 0.42 * (1 - land * 0.7) * slabU.uAlpha.value * Math.abs(Math.cos(turn * Math.PI));

    // stream
    const quiet = 1 - aside * 0.72;
    const cx = wide ? 0.44 * camera.aspect : 0, cy = wide ? 0 : -0.34;
    const run = time * 0.021;
    for (const part of parts) {
      const t = (part.start + run * part.speed) % 1;
      part.z = lerp(FAR_Z, NEAR_Z, t);
    }
    order.sort((a, b) => parts[a].z - parts[b].z);
    order.forEach((id, slot) => {
      const q = parts[id], t = (q.z - FAR_Z) / (NEAR_Z - FAR_Z), view = (CAMERA_Z - q.z) * TAN;
      const r = lerp(q.inner, q.outer, t) * (wide ? 1 : 1.1);
      dummy.position.set((cx + Math.cos(q.a) * r * (wide ? 1.25 : 0.62)) * view, (cy + Math.sin(q.a) * r) * view + Math.sin(time * 0.4 + q.phase) * 0.06, q.z);
      dummy.rotation.set(q.rx + Math.sin(time * 0.3 + q.phase) * 0.08, q.ry + Math.cos(time * 0.24 + q.phase) * 0.1, q.rz);
      dummy.scale.setScalar(q.size * (wide ? 1 : 0.8));
      dummy.updateMatrix();
      stream.setMatrixAt(slot, dummy.matrix);
      const alpha = smooth(q.z, FAR_Z, -10) * (q.high ? (1 - smooth(q.z, -6, -2)) * (wide ? 1 : 0.4) : 1 - smooth(q.z, wide ? 1.4 : 0.2, wide ? 4.4 : 2.4)) * quiet;
      info.setXYZW(slot, q.row, alpha, smooth(q.z, LIGHT_LINE - 0.7, LIGHT_LINE + 0.9), 0);
    });
    stream.instanceMatrix.needsUpdate = true; info.needsUpdate = true;

    renderer.render(scene, camera);
    watch(dt);
  }

  resize();
  await renderer.compileAsync(scene, camera);
  frame(0, 0.7); frame(0, 0);                     // upload every texture before the first scroll

  return {
    frame, resize,
    dispose() {
      removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      renderer.dispose();
    },
  };
}
