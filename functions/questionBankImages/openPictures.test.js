/**
 * Opening the picture copies that lost their key, against a small in-memory
 * bank and file store. Run: node functions/questionBankImages/openPictures.test.js
 */

const assert = require("node:assert");
const {LIMITS, openBankPictures} = require("./openPictures");

const B = "b.app";
const url = (path, token = "key") => `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
const own = (id, n = 1) => `question-bank-images/${id}/a1/${n}-1797192932557-standalone-4.jpg`;
const file = (token, contentType = "image/jpeg") => ({contentType, metadata: token ? {firebaseStorageDownloadTokens: token} : {}});
const bankRow = (q) => ({data: JSON.stringify(q)});

function fakeDb(store) {
  const docs = new Map(Object.entries(store));
  const list = (prefix) => [...docs.keys()].filter((p) => p.startsWith(`${prefix}/`) && !p.slice(prefix.length + 1).includes("/")).sort();
  const snap = (p) => ({id: p.split("/").pop(), path: p, exists: docs.has(p), data: () => docs.get(p)});
  const query = (prefix, keep = () => true, after = null, max = Infinity) => ({
    where: (f, _op, v) => query(prefix, (d) => d[f] > v, after, max),
    select: () => query(prefix, keep, after, max), orderBy: () => query(prefix, keep, after, max),
    startAfter: (d) => query(prefix, keep, d.path, max), limit: (n) => query(prefix, keep, after, n),
    doc: (id) => ({collection: (c) => query(`${prefix}/${id}/${c}`)}),
    get: async () => ({docs: list(prefix).filter((p) => keep(docs.get(p)) && (!after || p > after)).slice(0, max).map(snap)}),
  });
  return {docs, collection: (c) => query(c)};
}

function fakeBucket(files) {
  const store = new Map(Object.entries(files));
  // As Storage does: a folder's files a page at a time, each with its label.
  const getFiles = async ({prefix, pageToken = 0, ...query}) => {
    const all = [...store.keys()].filter((p) => p.startsWith(prefix)).sort();
    const page = all.slice(pageToken, pageToken + query.maxResults).map((name) => ({name, metadata: store.get(name)}));
    const next = pageToken + query.maxResults;
    return [page, next < all.length ? {prefix, pageToken: next, ...query} : null];
  };
  return {name: B, store, getFiles, file: (p) => ({
    async getMetadata() {
      if (!store.has(p)) throw Object.assign(new Error("No such object"), {code: 404});
      return [store.get(p)];
    },
    // As Storage does: the custom labels are added to those already there.
    async setMetadata({metadata, ...rest}) {
      const now = store.get(p);
      store.set(p, {...now, ...rest, metadata: {...now.metadata, ...metadata}});
    },
  })};
}

const ask = (db, bucket, action) => openBankPictures({db, bucket, data: {action}, documentId: "id"});
const none = {questions: 0, pictures: 0, gone: 0, failed: 0};
const tokenOf = (bucket, path) => bucket.store.get(path).metadata.firebaseStorageDownloadTokens;

const tests = {
  "looking counts and writes nothing": async () => {
    const db = fakeDb({
      "questionBank/a": bankRow({imageUrl: url(own("a")), optionMedia: [{imageUrl: url(own("a", 2))}, null]}),
      "questionBank/b": bankRow({imageUrl: url(own("b"))}),
      "questionBank/c": bankRow({imageUrl: url(own("c"))}),
      "questionBank/d": bankRow({text: "no picture"}),
      "questionBank/e": {data: "not json"},
    });
    const bucket = fakeBucket({[own("a")]: file(), [own("a", 2)]: file(), [own("b")]: file("key")});
    const before = JSON.stringify([...bucket.store]);
    assert.deepEqual(await ask(db, bucket, "look"), {bank: {questions: 1, pictures: 2, gone: 1, failed: 0}, papers: none});
    assert.equal(JSON.stringify([...bucket.store]), before);
  },

  "opening gives each file the key its link carries, and no question changes": async () => {
    const db = fakeDb({"questionBank/a": bankRow({imageUrl: url(own("a"), "k1"), passage: {imageUrl: url(own("a", 2), "k2")}})});
    const bucket = fakeBucket({[own("a")]: file("", "application/octet-stream"), [own("a", 2)]: file("", "image/png")});
    const rows = JSON.stringify([...db.docs]);
    assert.deepEqual((await ask(db, bucket, "open")).bank, {questions: 1, pictures: 2, gone: 0, failed: 0});
    assert.deepEqual([tokenOf(bucket, own("a")), tokenOf(bucket, own("a", 2))], ["k1", "k2"]);
    assert.deepEqual([...bucket.store.values()].map((f) => f.contentType), ["image/jpeg", "image/png"]);
    assert.equal(JSON.stringify([...db.docs]), rows);
    assert.deepEqual((await ask(db, bucket, "open")).bank, none, "a second time there is nothing left to do");
  },

  "a link cannot open a file outside the row's own folder, or change a key that is there": async () => {
    const secret = "assessment-images/t2/private.png";
    const db = fakeDb({
      "questionBank/a": bankRow({imageUrl: url(secret, "mine"), images: [{url: url(own("b"), "mine")}, {url: "https://example.com/x.png"}]}),
      "questionBank/b": bankRow({imageUrl: url(own("b"), "other")}),
    });
    const bucket = fakeBucket({[secret]: file(), [own("b")]: file("key")});
    assert.deepEqual((await ask(db, bucket, "open")).bank, none);
    assert.deepEqual([tokenOf(bucket, secret), tokenOf(bucket, own("b"))], [undefined, "key"]);
  },

  "a copied paper's pictures are opened too": async () => {
    const path = "assessment-images/t/copies/p2/1-a.png";
    const db = fakeDb({
      "assessments/p1": {createdBy: "t"}, "assessments/p1/questions/q": {imageUrl: url("assessment-images/t/a.png")},
      "assessments/p2": {createdBy: "t", copiedFrom: "p1"}, "assessments/p2/questions/q": {imageUrl: url(path, "k")},
    });
    const bucket = fakeBucket({[path]: file(), "assessment-images/t/a.png": file()});
    assert.deepEqual(await ask(db, bucket, "open"), {bank: none, papers: {questions: 1, pictures: 1, gone: 0, failed: 0}});
    assert.deepEqual([tokenOf(bucket, path), tokenOf(bucket, "assessment-images/t/a.png")], ["k", undefined]);
  },

  "every row is read, and one file that fails does not stop the rest": async () => {
    const ids = Array.from({length: LIMITS.page + 3}, (_, i) => `r${String(i).padStart(4, "0")}`);
    const db = fakeDb(Object.fromEntries(ids.map((id) => [`questionBank/${id}`, bankRow({imageUrl: url(own(id))})])));
    const bucket = fakeBucket(Object.fromEntries(ids.map((id) => [own(id), file()])));
    let asked = 0;
    const {getFiles} = bucket;
    bucket.getFiles = (q) => {
      asked += 1;
      return getFiles({...q, maxResults: 200});
    };
    const fileOf = bucket.file;
    bucket.file = (p) => (p === own("r0001") ? {setMetadata: async () => {
      throw new Error("busy");
    }} : fileOf(p));
    const warn = console.warn;
    console.warn = () => {};
    assert.deepEqual((await ask(db, bucket, "open")).bank, {questions: ids.length - 1, pictures: ids.length - 1, gone: 0, failed: 1});
    assert.equal(asked, 3, "the files are read from the folder's list, every page of it");
    console.warn = warn;
  },

  "anything else is refused": async () => {
    await assert.rejects(ask(fakeDb({}), fakeBucket({}), "delete"), RangeError);
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed += 1;
      console.log(`  ✗ ${name}\n    ${err.stack}`);
    }
  }
  if (failed) process.exit(1);
  console.log(`\nopen pictures: ${Object.keys(tests).length} passed`);
})();
