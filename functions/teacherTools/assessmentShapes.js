/**
 * assessmentShapes — the maths/graph subset of the deterministic SVG diagram
 * catalog (src/curriculum/diagrams/diagramCatalog.js) that the assessment AI is
 * allowed to request as an EXACT figure (kind "shape" / "shape_options").
 *
 * Why a separate allowlist instead of importing the catalog?
 *   The catalog is an ESM module under src/ (browser app + tests). Cloud
 *   Functions are a separate CommonJS package; pulling a src/ ESM file into the
 *   functions bundle is awkward. So we keep a small CommonJS mirror of just the
 *   keys + param names the model needs, and a test (assessmentShapes.test.js)
 *   asserts every key + field here still exists in the real catalog so the two
 *   never drift.
 *
 * Only maths-relevant entries are exposed — shapes, solids, graphs, Venn,
 * number lines and mappings. Science/geography/organiser diagrams stay on the
 * raster (drawn-picture) path.
 */

// key -> { params: [field names], desc: short usage hint for the prompt }
const SHAPE_LIBRARY = {
  // 2-D shapes
  triangle: {params: ["a", "b", "c", "cap"], desc: "triangle with vertex labels a,b,c"},
  righttriangle: {params: ["a", "b", "c", "cap"], desc: "right-angled triangle"},
  square: {params: ["side", "cap"], desc: "square with a side label"},
  rectangle: {params: ["l", "w", "cap"], desc: "rectangle with length l and width w labels"},
  parallelogram: {params: ["base", "side", "cap"], desc: "parallelogram with base and slant-side labels"},
  parallelogramh: {params: ["base", "height", "cap"], desc: "parallelogram with base and a dashed perpendicular height (use for area = base × height)"},
  trapezium: {params: ["top", "bottom", "height", "cap"], desc: "trapezium with top, bottom and height labels"},
  rhombus: {params: ["side", "cap"], desc: "rhombus with a side label"},
  pentagon: {params: ["cap"], desc: "regular pentagon"},
  hexagon: {params: ["cap"], desc: "regular hexagon"},
  circle: {params: ["center", "radius", "cap"], desc: "circle with centre and radius labels"},
  angle: {params: ["label", "cap"], desc: "a single marked angle"},
  triangleangle: {params: ["angle", "a", "b", "cc", "cap"], desc: "triangle with one angle marked (e.g. angle 'c'); a/b/cc are optional vertex labels"},
  clockface: {params: ["hour", "minute", "cap"], desc: "analogue clock face showing a time; set hour (1-12) and minute (0-59). Use for telling/reading the time."},
  protractor: {params: ["angle", "cap"], desc: "an angle drawn on a protractor and measured in degrees; set 'angle' to its size, e.g. 60. Use for measuring/naming angles."},
  // 3-D solids
  cube: {params: ["side", "cap"], desc: "cube with a side label"},
  cuboid: {params: ["l", "w", "h", "cap"], desc: "cuboid with length, width and height labels (use for volume)"},
  cylinder: {params: ["r", "h", "cap"], desc: "cylinder with radius and height labels"},
  cone: {params: ["r", "h", "cap"], desc: "cone with radius and height labels"},
  sphere: {params: ["r", "cap"], desc: "sphere with a radius label"},
  pyramid: {params: ["l", "w", "h", "notToScale", "cap"], desc: "rectangular-based pyramid drawn in the TRUE proportions of its measurements, with a dashed perpendicular height (use for volume/surface-area questions)"},
  frustum: {params: ["l", "w", "tl", "tw", "h", "notToScale", "cap"], desc: "frustum of a rectangular pyramid: base l x w, smaller top tl x tw centred over it, dashed height — the top MUST be smaller than the base"},
  // graphs & number work
  numberline: {params: ["min", "max", "step", "highlight", "cap"], desc: "number line from min to max in steps; highlight marks one value"},
  numberlinejump: {params: ["min", "max", "step", "jumps", "cap"], desc: "number line showing integer jumps for add/subtract; jumps like \"-3>2,2>5\" (each draws a +/- hop arc). Use for integer arithmetic."},
  coordgrid: {params: ["range", "cap"], desc: "Cartesian coordinate grid, axes from -range to +range"},
  fractionbar: {params: ["parts", "shaded", "cap"], desc: "fraction bar split into 'parts' with 'shaded' shaded"},
  barchart: {params: ["labels", "values", "cap"], desc: "bar chart; labels and values are comma lists"},
  piechart: {params: ["labels", "values", "cap"], desc: "pie chart; labels and values are comma lists"},
  linegraph: {params: ["labels", "values", "cap"], desc: "line graph; x labels and y values are comma lists"},
  // sets & relations
  venn2: {params: ["a", "b", "cap"], desc: "two-set Venn diagram with set names A and B"},
  venn3: {params: ["a", "b", "c", "cap"], desc: "three-set Venn diagram"},
  vennelements: {params: ["a", "b", "onlyA", "both", "onlyB", "outside", "cap"], desc: "two-set Venn with elements placed in each region (comma lists): onlyA, both (A∩B), onlyB, outside"},
  mapping: {params: ["left", "right", "links", "cap"], desc: "mapping/relation diagram; left & right are comma lists, links like '1>2,2>3' (1-based rows)"},

  // ── Secondary mathematics (Forms 1-4 / Grade 12) ──────────────────────────
  // Every one of these is COMPUTED from its parameters, so the figure is
  // mathematically true: the image of a rotation, the turning point of a
  // plotted quadratic and an ogive's quartiles are all correct by
  // construction. Give the parameters and let the figure do the geometry —
  // never describe a diagram in prose and hope.
  circletheorem: {params: ["centre", "points", "joins", "angles", "tangent", "notToScale", "cap"], desc: "circle-theorem figure (angle at the centre, same segment, cyclic quadrilateral, tangent, alternate segment). points 'A@160,B@60,C@300' places each point at that many degrees anticlockwise from the 3 o'clock position; joins 'O-A,A-B' draws chords and radii (O is the centre); angles 'AOC=110,ABC=x' marks an angle at the middle letter; tangent 'C:T,U' adds the tangent at C with its ends named"},
  bearings: {params: ["legs", "unit", "notToScale", "cap"], desc: "bearings journey drawn on true bearings with a north line at each turning point; legs 'A>B,060,8;B>C,135,6' is from>to, three-figure bearing, distance"},
  elevation: {params: ["angle", "mode", "observer", "object", "base", "height", "notToScale", "cap"], desc: "angle of elevation or depression, drawn at its true size; mode is 'elevation' or 'depression'"},
  labelledtriangle: {params: ["a", "b", "c", "angleA", "angleB", "angleC", "sideAB", "sideBC", "sideCA", "notToScale", "cap"], desc: "triangle for sine/cosine-rule questions; numeric angles are drawn at their true size, and any label may be a symbol such as x"},
  functiongraph: {params: ["fn", "xMin", "xMax", "yMin", "yMax", "show", "notToScale", "cap"], desc: "a function plotted exactly from its equation; fn like 'y = x^2 - 2x - 3', 'y = 2x + 1' or 'y = 6/x' (polynomials to a cubic, and the reciprocal — no brackets or other functions); show 'roots,turning,yintercept' marks those points with their coordinates"},
  transformation: {params: ["object", "type", "by", "objectLabel", "imageLabel", "xMin", "xMax", "yMin", "yMax", "notToScale", "cap"], desc: "object and its computed image on a grid; object '(1,1),(4,1),(1,3)'; type translation|reflection|rotation|enlargement|shear|stretch; by 'translation 3,-2' / 'reflection y=x' / 'rotation 90,0,0' (angle,centre; positive is anticlockwise) / 'enlargement 2,0,0' (factor,centre) / 'shear x,2' / 'stretch y,3'"},
  vectordiagram: {params: ["vectors", "grid", "xMin", "xMax", "yMin", "yMax", "notToScale", "cap"], desc: "directed line segments; vectors 'a:(0,0)>(4,2),b:(4,2)>(6,-2)' is name:from>to"},
  histogram: {params: ["boundaries", "frequencies", "density", "xLabel", "yLabel", "notToScale", "cap"], desc: "histogram from a grouped frequency table; boundaries '0,10,20,30' and one frequency per class. Set density 'yes' for frequency density when the classes have unequal widths"},
  frequencypolygon: {params: ["boundaries", "frequencies", "xLabel", "yLabel", "notToScale", "cap"], desc: "frequency polygon through the class midpoints, closing to zero at each end"},
  ogive: {params: ["boundaries", "frequencies", "readOff", "xLabel", "yLabel", "notToScale", "cap"], desc: "cumulative frequency curve; readOff 'median,quartiles' draws the read-off lines at the true interpolated positions"},
  travelgraph: {params: ["points", "xLabel", "yLabel", "shade", "notToScale", "cap"], desc: "distance-time or speed-time graph; points '0,0;1,60;2.5,60;4,0' is time,value in time order. shade 'yes' fills the area under the graph for area-under-graph questions"},
  linearprogramming: {params: ["constraints", "shade", "regionLabel", "xMin", "xMax", "yMin", "yMax", "notToScale", "cap"], desc: "feasible region from inequalities; constraints 'x+y<=6,2x+y<=8,x>=0,y>=0'. Strict inequalities get a dashed boundary automatically; shade 'unwanted' (exam convention) or 'wanted'"},
  earthgeometry: {params: ["points", "showParallels", "showMeridians", "notToScale", "cap"], desc: "latitude and longitude sketch on a globe; points 'P:60N,20E;Q:60N,80E' — points on the same parallel are drawn at the same height"},
  venn3elements: {params: ["a", "b", "c", "onlyA", "onlyB", "onlyC", "aAndB", "aAndC", "bAndC", "all", "outside", "notToScale", "cap"], desc: "three-set Venn with all seven regions written in, plus the outside — use this rather than venn3 when a question needs A∩B∩C"},
};

/**
 * EARLY YEARS figures (Baby Class, Nursery, Reception) — the activity sheets
 * those papers are made of, from functions/shared/assessment/
 * earlyYearsDiagramsCore.js. Kept OUT of SHAPE_LIBRARY so the reference block
 * every paper's prompt carries is unchanged; only an early-childhood paper is
 * told about them (earlyYearsDirective below), but the schema accepts them on
 * any paper so a teacher's own request is never silently dropped.
 */
const EARLY_PICTURES = "apple, ball, star, heart, sun, moon, fish, tree, house, flower, cup, car, pencil, leaf, egg, carrot, banana, book, chair, cat, dog, bird, stone, key, circle, square, triangle, rectangle, oval";
const EARLY_YEARS_SHAPES = {
  early_trace_lines: {params: ["kinds", "cap"], desc: "dotted lines to trace; kinds is a comma list in order from: straight, slant, zigzag, wavy, loops, curves, steps"},
  early_trace_text: {params: ["text", "copies", "size", "cap"], desc: "dotted letters, numbers or short words to trace on writing lines; text like 'a b c' or '1 2 3'; copies 1-6; size big|medium"},
  early_number_chart: {params: ["from", "to", "cols", "hide", "cap"], desc: "number chart; hide '3, 7, 12-15' leaves empty boxes for the child to fill (missing numbers), or 'all' for an empty chart"},
  early_count: {params: ["picture", "count", "box", "cap"], desc: "a group of pictures to count with an answer box; count 1-20"},
  early_picture_sum: {params: ["picture", "first", "sign", "second", "cap"], desc: "picture addition/subtraction: pictures + pictures = empty box; first/second 0-10; sign + or -"},
  early_pattern: {params: ["items", "shown", "blanks", "cap"], desc: "repeating pattern with empty boxes for what comes next; items is the repeating part as a comma list of pictures or numbers"},
  early_draw_boxes: {params: ["labels", "height", "cap"], desc: "labelled empty boxes for the child to draw in; labels is a comma list"},
  early_picture: {params: ["picture", "size", "label", "cap"], desc: "one large picture (to name, colour or talk about)"},
  early_picture_row: {params: ["pictures", "letters", "cap"], desc: "a row of pictures to circle the right one; pictures like 'ball:big, ball:small' or 'cat, dog, cup'; letters yes|no"},
};

const SHAPE_KEYS = new Set([...Object.keys(SHAPE_LIBRARY), ...Object.keys(EARLY_YEARS_SHAPES)]);

function isAllowedShape(key) {
  return typeof key === "string" && SHAPE_KEYS.has(key);
}

function isEarlyYearsShape(key) {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(EARLY_YEARS_SHAPES, key);
}

/**
 * Coerce an AI-supplied params object to a safe string map: known shape values
 * are arbitrary short strings (labels / comma lists / numbers-as-text). We keep
 * any keys (the catalog ignores unknown ones and fills defaults), but clamp the
 * count and each value's length, and stringify everything.
 */
function clampShapeParams(raw) {
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (n >= 12) break;
    if (typeof k !== "string" || !k) continue;
    if (v === null || v === undefined) continue;
    out[k.slice(0, 40)] = String(v).slice(0, 200);
    n += 1;
  }
  return out;
}

/** Compact reference block injected into the prompt so the model knows the keys. */
function shapeLibraryReference() {
  return Object.entries(SHAPE_LIBRARY)
      .map(([key, {params, desc}]) => `  - ${key} — ${desc} (params: ${params.join(", ")})`)
      .join("\n");
}

/**
 * The early-years authoring block — added to the band rules for an
 * early-childhood paper only. It names the figures, and says how an oral item
 * is written, because these papers are mostly pictures and things said aloud.
 */
function earlyYearsDirective() {
  const keys = Object.entries(EARLY_YEARS_SHAPES)
      .map(([key, {params, desc}]) => `  - ${key} — ${desc} (params: ${params.join(", ")})`)
      .join("\n");
  return [
    "EARLY YEARS FIGURES — this paper is for young children, so tracing, counting, picture sums, " +
      "patterns, missing numbers and drawing tasks MUST use these exact figures as the question's " +
      "visual: {kind:\"shape\", libraryKey:\"...\", params:{...}}. The figure IS the work area — " +
      "do not also ask for written lines. Pictures available: " + EARLY_PICTURES + ". Any other " +
      "word is printed as a word in a box, so prefer these.",
    keys,
    "Examples — tracing: {kind:\"shape\", libraryKey:\"early_trace_text\", params:{text:\"a b c d\"}}. " +
      "\"How many balls?\": {kind:\"shape\", libraryKey:\"early_count\", params:{picture:\"ball\", count:\"4\"}}. " +
      "\"Add\": {kind:\"shape\", libraryKey:\"early_picture_sum\", params:{picture:\"apple\", first:\"2\", sign:\"+\", second:\"3\"}}. " +
      "Missing numbers: {kind:\"shape\", libraryKey:\"early_number_chart\", params:{from:\"1\", to:\"20\", cols:\"10\", hide:\"4, 9, 13, 18\"}}.",
    "ORAL ITEMS — a task the child answers by speaking or doing (count aloud, say the sounds, " +
      "name the colours, hop on one leg) sets \"oral\": true and puts the exact words the teacher " +
      "says in \"teacherScript\" (e.g. \"Point to each number and count aloud from 1 to 20.\"). " +
      "The teacher ticks it; nothing is written. Every item that is not oral still gets a " +
      "\"teacherScript\" when the child cannot read its instruction alone.",
    "RULES FOR THIS LEVEL:",
    "- A question whose wording mentions a picture, a shape or something \"below\" MUST carry a " +
      "visual. Use an early_* figure; for any other picture (a body part, an animal, a fruit not " +
      "in the list) use {kind:\"stem_figure\", prompt:\"a simple black line drawing of …\"}. A " +
      "colouring task needs the thing to colour: early_picture for one thing, early_picture_row " +
      "or early_draw_boxes for several. Never write \"Colour the circle\" without printing it.",
    "- The children cannot write words. Never ask them to write a name, a word or a sentence. " +
      "They circle, tick, colour, trace, draw, match, or write a NUMBER in a box. A naming task " +
      "(\"What is this?\") is an oral item.",
    "- early_pattern prints EMPTY boxes for what comes next, so its instruction is \"Draw what " +
      "comes next\" — never \"Colour the shape that comes next\".",
    "- A section's title and instruction must fit EVERY question in it. Group the questions by " +
      "what the child does (Circle the answer / Trace and draw / Count / Listen and answer), or " +
      "title the section \"Answer all the questions\". Never \"Circle the correct answer\" over " +
      "tracing or counting.",
    "- The cover instructions are one short sentence. Never put Name, Date or Total marks in " +
      "them — the paper already prints those lines.",
  ].join("\n");
}

module.exports = {
  SHAPE_LIBRARY,
  EARLY_YEARS_SHAPES,
  isEarlyYearsShape,
  earlyYearsDirective,
  isAllowedShape,
  clampShapeParams,
  shapeLibraryReference,
};
