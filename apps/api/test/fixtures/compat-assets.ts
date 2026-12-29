/**
 * Test assets for the chapter 5, 11, 12 and 13 component checks (Codex QA
 * item 8). Written for the tests, not content: they are never imported into
 * a real database.
 */
const bi = (a: string) => ({ 'uz-Latn': a, ru: a });
type Asset = Record<string, unknown>;

export const PROBES: Record<string, Asset> = {
  'ch5 geometry_3d counted (fixed answer)': {
    component: 'geometry_3d',
    mode: 'answer',
    prompt: bi('Nechta kub?'),
    config: {
      cubes: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      view: 'isometric',
    },
    expectedAnswer: { value: 4 },
  },
  'ch5 drag_drop': {
    component: 'drag_drop',
    mode: 'explore',
    config: {
      items: [
        { id: 'a', text: bi('1 l') },
        { id: 'b', text: bi('1 ml') },
      ],
      targets: [
        { id: 'big', text: bi('Katta'), itemIds: ['a'] },
        { id: 'small', text: bi('Kichik'), itemIds: ['b'] },
      ],
    },
  },
  'ch5 matching_pairs': {
    component: 'matching_pairs',
    mode: 'explore',
    config: {
      pairs: [
        { left: bi('1 l'), right: bi('1000 ml') },
        { left: bi('1 m³'), right: bi('1000 l') },
      ],
    },
  },
  'ch5 cube_volume cm3': {
    component: 'cube_volume',
    mode: 'answer',
    config: { length: 3, width: 2, height: 4, unit: 'cm' },
    expectedAnswer: { value: 24, unit: 'cm3' },
  },
  'ch5 cube_volume m3': {
    component: 'cube_volume',
    mode: 'answer',
    config: { length: 3, width: 2, height: 4, unit: 'm' },
    expectedAnswer: { value: 24, unit: 'm3' },
  },
  'ch5 liquid_volume ml': {
    component: 'liquid_volume',
    mode: 'answer',
    config: { shape: 'beaker', capacity: 1000, filled: 600, unit: 'ml', ticks: 10 },
    expectedAnswer: { value: 600, unit: 'ml' },
  },
  'ch5 liquid_volume l': {
    component: 'liquid_volume',
    mode: 'answer',
    config: { shape: 'cylinder', capacity: 5, filled: 3, unit: 'l', ticks: 5 },
    expectedAnswer: { value: 3, unit: 'l' },
  },
  'ch5 unit_conversion l to ml': {
    component: 'unit_conversion',
    mode: 'answer',
    config: { quantity: 'volume', from: 'l', to: 'ml', value: 3 },
    expectedAnswer: { value: 3000, unit: 'ml' },
  },
  'ch5 unit_conversion dm3 to l': {
    component: 'unit_conversion',
    mode: 'answer',
    config: { quantity: 'volume', from: 'dm3', to: 'l', value: 2 },
    expectedAnswer: { value: 2, unit: 'l' },
  },
  'ch5 unit_conversion m3 to cm3': {
    component: 'unit_conversion',
    mode: 'answer',
    config: { quantity: 'volume', from: 'm3', to: 'cm3', value: 1 },
    expectedAnswer: { value: 1000000, unit: 'cm3' },
  },
  'ch11 angle_explorer showMeasure false': {
    component: 'angle_explorer',
    mode: 'explore',
    config: { angle: 40, showMeasure: false },
  },
  'ch11 angle_relationships unknown hidden': {
    component: 'angle_relationships',
    mode: 'answer',
    config: { relation: 'supplementary', angle: 130, showMeasure: true },
    expectedAnswer: { value: 50, unit: 'degree' },
  },
  'ch12 ordering without variables': {
    component: 'number_line',
    mode: 'answer',
    config: { min: 0, max: 10, ticks: 10 },
    responseSpec: {
      type: 'ordering',
      items: [
        { id: 'one', text: bi('1') },
        { id: 'two', text: bi('2') },
        { id: 'three', text: bi('3') },
      ],
    },
  },
  'ch12 triangle construction by base and height': {
    component: 'geometry_constructor',
    mode: 'explore',
    config: {
      shape: 'triangle',
      points: [
        [0, 0],
        [5, 0],
        [2, 4],
      ],
      tolerance: 0.1,
      match: 'conditions',
      conditions: { base: 5, height: 4 },
    },
  },
  'ch13 parametric geometry_constructor /points': {
    component: 'geometry_constructor',
    mode: 'explore',
    prompt: bi('Asosi {b}, balandligi {h}'),
    config: {
      shape: 'parallelogram',
      points: [
        [0, 0],
        [4, 0],
        [5, 3],
        [1, 3],
      ],
      tolerance: 0.1,
    },
    variables: { b: { int: [3, 6] }, h: { int: [2, 4] } },
    bindings: [
      { path: '/points/1/0', expr: 'b' },
      { path: '/points/2/0', expr: 'b + 1' },
      { path: '/points/2/1', expr: 'h' },
      { path: '/points/3/1', expr: 'h' },
    ],
    responseSpec: { type: 'geometry_construction' },
  },
  'ch13 polygon_angles constant /sides=4, sum, single_choice': {
    component: 'polygon_angles',
    mode: 'answer',
    config: { kind: 'sum', sides: 5 },
    variables: { a: { choice: [1, 2] } },
    bindings: [{ path: '/sides', expr: '4' }],
    responseSpec: {
      type: 'single_choice',
      options: [
        { id: 'three-sixty', text: bi('360°'), correctWhen: 'a > 0' },
        { id: 'one-eighty', text: bi('180°'), correctWhen: 'a < 0' },
      ],
    },
  },
  'ch13 quadrilateral_explorer sliders': {
    component: 'quadrilateral_explorer',
    mode: 'explore',
    config: { shape: 'trapezoid', base: 8, height: 4, offset: 2, topBase: 4 },
    bindings: [
      { path: '/height', expr: 'h' },
      { path: '/topBase', expr: 't' },
    ],
    explore: {
      parameters: [
        { name: 'h', label: bi('Balandlik'), min: 1, max: 6, step: 1, initial: 4 },
        { name: 't', label: bi('Yuqori asos'), min: 2, max: 6, step: 1, initial: 4 },
      ],
      readouts: [{ label: bi('Yuza'), expr: '(8 + t) * h / 2', decimals: 1 }],
    },
  },
  'ch13 rhombus construction': {
    component: 'geometry_constructor',
    mode: 'explore',
    config: {
      shape: 'rhombus',
      points: [
        [0, 0],
        [5, 0],
        [8, 4],
        [3, 4],
      ],
      tolerance: 0.1,
    },
  },
  'ch13 trapezoid construction': {
    component: 'geometry_constructor',
    mode: 'explore',
    config: {
      shape: 'trapezoid',
      points: [
        [0, 0],
        [6, 0],
        [5, 3],
        [1, 3],
      ],
      tolerance: 0.1,
    },
  },
};
