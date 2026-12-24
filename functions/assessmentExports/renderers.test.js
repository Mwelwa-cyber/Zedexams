/**
 * Renderer tests — model shape + real DOCX/PDF buffer generation.
 * Run: node functions/assessmentExports/renderers.test.js
 */

const assert = require("node:assert");
// These renderers need functions-only deps (docx / pdfkit). CI jobs that install
// only root deps can't load them, so require the modules under test through a
// guard and skip cleanly on MODULE_NOT_FOUND; local + deploy-firebase runs
// exercise it fully.
let renderModel; let renderDocx; let renderPdf;
try {
  renderModel = require("./renderModel");
  renderDocx = require("./renderDocx");
  renderPdf = require("./renderPdf");
} catch (err) {
  if (err && err.code === "MODULE_NOT_FOUND") {
    console.log("renderers: skipped (functions deps not installed)");
    process.exit(0);
  }
  throw err;
}
const {buildServerPaperModel, canonType, schemeAnswer} = renderModel;
const {buildAssessmentDocxBuffer} = renderDocx;
const {buildAssessmentPdfBuffer} = renderPdf;

const assessment = {
  createdBy: "t1", title: "End of Term Test", grade: "4", subject: "Mathematics",
  assessmentType: "end_of_term", term: "1", year: 2026,
  schoolName: "Lusaka Primary", motto: "Learn and Grow",
  coverInstructions: "Answer ALL questions in the spaces provided.",
  showNameField: true, showMarksField: true, duration: "1 hour",
};
const questions = [
  {order: 1, type: "mcq", text: "What is 2 + 2?", marks: 1, options: ["3", "4", "5"], correctAnswer: 1},
  {order: 2, type: "true_false", text: "The sun is a star.", marks: 1, correctAnswer: true},
  {order: 3, type: "short_answer", text: "Name a 2D shape.", marks: 2, correctAnswer: "circle"},
  {order: 4, type: "essay", text: "Explain the water cycle.", marks: 6, correctAnswer: "Evaporation, condensation, precipitation."},
  {order: 5, type: "structured", text: "Label the diagram.", marks: 4, imageUrl: "https://example.com/x.png"},
];

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

(async () => {
  // ── model ──────────────────────────────────────────────────
  await test("model builds a title, header and questions", () => {
    const m = buildServerPaperModel(assessment, questions, "paper");
    assert.match(m.title, /GRADE FOUR END OF TERM 1 TEST - 2026/);
    assert.ok(m.headerLines.includes("Lusaka Primary"));
    assert.strictEqual(m.blocks.filter((b) => b.kind === "question").length, 5);
    assert.strictEqual(m.totalMarks, 14);
  });

  await test("model collects image refs for diagram questions", () => {
    const m = buildServerPaperModel(assessment, questions, "paper");
    assert.strictEqual(m.imageRefs.length, 1);
    assert.strictEqual(m.imageRefs[0].url, "https://example.com/x.png");
  });

  await test("paper mode hides answers; scheme mode reveals them", () => {
    const paper = buildServerPaperModel(assessment, questions, "paper");
    const scheme = buildServerPaperModel(assessment, questions, "scheme");
    assert.ok(paper.blocks.filter((b) => b.kind === "question").every((b) => !b.answer));
    const mcq = scheme.blocks.find((b) => b.kind === "question" && b.n === 1);
    assert.match(mcq.answer, /B\. 4/);
    assert.ok(scheme.blocks.some((b) => b.kind === "schemeBanner"));
  });

  await test("canonType folds aliases", () => {
    assert.strictEqual(canonType({type: "tf"}), "true_false");
    assert.strictEqual(canonType({type: "structured"}), "diagram");
    assert.strictEqual(canonType({type: "long_answer"}), "essay");
  });

  await test("schemeAnswer resolves mcq / true_false", () => {
    assert.match(schemeAnswer({correctAnswer: 1, options: ["a", "b"]}, "mcq"), /B\. b/);
    // Lettered, as the studio prints it.
    assert.strictEqual(schemeAnswer({correctAnswer: true}, "true_false"), "A. True");
    assert.strictEqual(schemeAnswer({correctAnswer: 1, options: ["True", "False"]}, "true_false"), "B. False");
    assert.strictEqual(schemeAnswer({correctAnswer: ""}, "true_false"), "");
  });

  await test("a True/False question prints its two lettered choices", () => {
    const tf = buildServerPaperModel(assessment, questions, "paper").blocks.find((b) => b.n === 2);
    assert.deepStrictEqual(tf.options, ["True", "False"]);
  });

  await test("the marking key has no name line and no answer lines", () => {
    const key = buildServerPaperModel({...assessment, showClassField: true}, questions, "scheme");
    assert.deepStrictEqual([key.learnerFields.name, key.learnerFields.date, key.learnerFields.className], [false, false, false]);
    assert.ok(key.blocks.filter((b) => b.kind === "question").every((b) => b.answerLines === 0));
    const paper = buildServerPaperModel(assessment, questions, "paper");
    assert.strictEqual(paper.learnerFields.name, true);
    assert.strictEqual(paper.blocks.find((b) => b.n === 4).answerLines, 8);
  });

  // ── DOCX ───────────────────────────────────────────────────
  await test("DOCX buffer is a valid non-empty zip (PK header)", async () => {
    const buf = await buildAssessmentDocxBuffer(assessment, questions, {mode: "paper"});
    assert.ok(Buffer.isBuffer(buf) && buf.length > 1000);
    assert.strictEqual(buf.slice(0, 2).toString("ascii"), "PK");
  });

  await test("DOCX scheme mode renders without throwing", async () => {
    const buf = await buildAssessmentDocxBuffer(assessment, questions, {mode: "scheme", attribution: true});
    assert.ok(buf.length > 1000);
  });

  await test("DOCX handles a diagram-heavy paper with missing images (placeholder)", async () => {
    const many = Array.from({length: 40}, (_, i) => ({
      order: i + 1, type: "structured", text: `Q${i + 1}`, marks: 3, imageUrl: `https://x/${i}.png`,
    }));
    const buf = await buildAssessmentDocxBuffer(assessment, many, {mode: "paper", images: {}});
    assert.ok(buf.length > 1000);
  });

  await test("DOCX embeds a real PNG diagram (ImageRun) without throwing", async () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
      "base64");
    const q = [{order: 1, type: "structured", text: "See figure.", marks: 3, imageUrl: "https://x/fig.png"}];
    const buf = await buildAssessmentDocxBuffer(assessment, q, {mode: "paper", images: {"https://x/fig.png": {buffer: png}}});
    assert.ok(buf.length > 1000);
    assert.strictEqual(buf.slice(0, 2).toString("ascii"), "PK");
  });

  await test("a picture keeps its shape in Word", async () => {
    const {imagePixelSize, fitImage} = require("./imageSize");
    const png = Buffer.alloc(24);
    png.set([0x89, 0x50]); png.writeUInt32BE(800, 16); png.writeUInt32BE(1600, 20);
    assert.deepStrictEqual(imagePixelSize(png), {width: 800, height: 1600});
    assert.deepStrictEqual(fitImage(imagePixelSize(png), 360), {width: 180, height: 360});
    // JPEG: an APP0 segment, then the frame header.
    const jpg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC0, 0, 17, 8, 0x01, 0x90, 0x01, 0x90, 3, 0, 0]);
    assert.deepStrictEqual(imagePixelSize(jpg), {width: 400, height: 400});
    assert.deepStrictEqual(fitImage({width: 100, height: 50}, 360), {width: 100, height: 50});
    assert.strictEqual(imagePixelSize(Buffer.from("nope")), null);
  });

  await test("only our own bucket is read with the server's own access", async () => {
    const {fetchImages} = require("./imageFetch");
    const read = [];
    const storage = {bucket: (name = "examsprepzambia.firebasestorage.app") => ({name, file: (path) => ({
      async getMetadata() { return [{size: path === "big.png" ? 99e6 : 3}]; },
      async download() { read.push(`${name}/${path}`); return [Buffer.from("png")]; },
    })})};
    const url = (bucket, path) => `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${path}?alt=media`;
    const realFetch = global.fetch;
    const fetched = [];
    global.fetch = async (u) => { fetched.push(u); throw new Error("offline"); };
    try {
      const own = url("examsprepzambia.firebasestorage.app", "a.png");
      const out = await fetchImages([own, url("examsprepzambia.firebasestorage.app", "big.png"),
        url("someone-else", "b.png"), "http://169.254.169.254/x", "https://evil.example.com/x.png"], storage);
      assert.deepStrictEqual(Object.keys(out), [own]);
      assert.deepStrictEqual(read, ["examsprepzambia.firebasestorage.app/a.png"]);
      assert.deepStrictEqual(fetched, [url("someone-else", "b.png")]);
    } finally { global.fetch = realFetch; }
  });

  await test("a document saved as a JSON string prints its text, not its JSON", () => {
    const text = JSON.stringify({type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "Name a shape."}]}]});
    const m = buildServerPaperModel(assessment, [{order: 1, type: "short_answer", text, marks: 1}], "paper");
    assert.strictEqual(m.blocks.find((b) => b.kind === "question").text, "Name a shape.");
  });

  // ── PDF ────────────────────────────────────────────────────
  await test("PDF buffer is a valid non-empty PDF (%PDF header)", async () => {
    const buf = await buildAssessmentPdfBuffer(assessment, questions, {mode: "paper"});
    assert.ok(Buffer.isBuffer(buf) && buf.length > 500);
    assert.strictEqual(buf.slice(0, 4).toString("ascii"), "%PDF");
  });

  await test("PDF scheme mode + attribution renders without throwing", async () => {
    const buf = await buildAssessmentPdfBuffer(assessment, questions, {mode: "scheme", attribution: true});
    assert.ok(buf.length > 500);
  });

  console.log(`\nrenderers: ${passed} tests passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
