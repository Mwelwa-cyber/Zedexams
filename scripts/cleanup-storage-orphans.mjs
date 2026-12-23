import { loadAdminSdk } from './lib/adminSdk.mjs'
import fs from "node:fs";
import {bankRowPaths, documentStoragePaths, LIVE_REF_SOURCES} from "./lib/liveImageRefs.mjs";
import {confirmByTyping} from "./lib/confirmPrompt.mjs";
const admin = await loadAdminSdk()

const DEFAULT_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.GCLOUD_PROJECT ||
  "examsprepzambia";

const DEFAULT_BUCKET =
  process.env.FIREBASE_STORAGE_BUCKET ||
  "examsprepzambia.firebasestorage.app";

const TRACKED_PREFIXES = [
  "quiz-images/",
  "lesson-images/",
  "lesson-presentations/",
];

function parseArgs(argv) {
  const args = {
    apply: false,
    yes: false,
    // A picture is uploaded before the quiz or lesson showing it is saved, so
    // a young file with no document is somebody's work in progress.
    minAgeDays: 7,
    help: false,
    projectId: DEFAULT_PROJECT_ID,
    bucket: DEFAULT_BUCKET,
    prefixes: [...TRACKED_PREFIXES],
  };

  for (let index = 2; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") {
      args.apply = true;
      continue;
    }
    if (arg === "--yes") {
      args.yes = true;
      continue;
    }
    if (arg === "--min-age-days" && argv[index + 1]) {
      const days = Number(argv[index + 1]);
      if (!Number.isFinite(days) || days < 1) {
        throw new Error("--min-age-days must be 1 or more");
      }
      args.minAgeDays = days;
      index += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      args.help = true;
      continue;
    }
    if (arg === "--project" && argv[index + 1]) {
      args.projectId = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg === "--bucket" && argv[index + 1]) {
      args.bucket = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg === "--prefix" && argv[index + 1]) {
      args.prefixes = argv[index + 1]
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => (value.endsWith("/") ? value : `${value}/`));
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return args;
}

function printHelp() {
  console.log(`Usage:
  node scripts/cleanup-storage-orphans.mjs [--apply] [--project <id>] [--bucket <bucket>] [--prefix <csv>] [--min-age-days <n>] [--yes]

What it does:
  - reads every Firestore document that can show a picture
  - extracts referenced Firebase Storage paths
  - lists files in Storage under tracked prefixes
  - reports orphaned files not referenced by Firestore and at least 7 days old
  - deletes them only when --apply is passed and you type DELETE (or pass --yes)

Defaults:
  project: ${DEFAULT_PROJECT_ID}
  bucket:  ${DEFAULT_BUCKET}
  prefixes: ${TRACKED_PREFIXES.join(", ")}

Credentials:
  This script uses firebase-admin, so local runs need Application Default Credentials
  or a service account, for example via GOOGLE_APPLICATION_CREDENTIALS.
`);
}

function ensureFirebaseConfigFileExists() {
  if (!fs.existsSync(".firebaserc")) {
    console.warn("Warning: .firebaserc was not found in the current working directory.");
  }
}

/**
 * Every path a document still shows. The collections and the reading are the
 * orphan audit's own (lib/liveImageRefs.mjs), so the two tools cannot disagree
 * about which picture is live: this one used to read lessons, quizzes and
 * questions only, and a picture kept alive by a question-bank row was deleted.
 */
async function loadReferencedPaths() {
  const db = admin.getFirestore();
  const referencedPaths = new Set();
  let documents = 0;
  const read = async (query, pathsOf) => {
    const snap = await query.get();
    documents += snap.size;
    snap.forEach((docSnap) => {
      for (const path of pathsOf(docSnap.data())) referencedPaths.add(path);
    });
  };

  const {questionGroups, parentCollections, bankCollections, otherCollections, otherGroups} =
    LIVE_REF_SOURCES;
  for (const name of bankCollections) {
    await read(db.collection(name), (row) => bankRowPaths(row, null));
  }
  for (const name of [...parentCollections, ...otherCollections]) {
    await read(db.collection(name), documentStoragePaths);
  }
  for (const group of [...questionGroups, ...otherGroups]) {
    await read(db.collectionGroup(group), documentStoragePaths);
  }

  return {referencedPaths, documents};
}

async function listFilesForPrefix(bucket, prefix) {
  const files = [];
  let pageToken;

  do {
    const [pageFiles, , response] = await bucket.getFiles({
      prefix,
      autoPaginate: false,
      pageToken,
    });
    files.push(...pageFiles);
    pageToken = response?.nextPageToken;
  } while (pageToken);

  return files;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 100 || unitIndex === 0 ? 0 : 2)} ${units[unitIndex]}`;
}

function buildFileRecord(file) {
  const size = Number(file.metadata?.size || 0);
  return {
    path: file.name,
    size,
    created: file.metadata?.timeCreated || "",
    updated: file.metadata?.updated || "",
    file,
  };
}

async function deleteFiles(orphanedFiles) {
  let deletedCount = 0;
  let deletedBytes = 0;

  for (const orphan of orphanedFiles) {
    await orphan.file.delete();
    deletedCount += 1;
    deletedBytes += orphan.size;
    console.log(`Deleted ${orphan.path}`);
  }

  return {deletedCount, deletedBytes};
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    return;
  }

  ensureFirebaseConfigFileExists();

  admin.initializeApp({
    projectId: args.projectId,
    storageBucket: args.bucket,
  });

  const storageBucket = admin.getStorage().bucket(args.bucket);

  console.log(`Project: ${args.projectId}`);
  console.log(`Bucket: ${args.bucket}`);
  console.log(`Mode: ${args.apply ? "LIVE DELETE" : "DRY RUN"}`);
  console.log(`Prefixes: ${args.prefixes.join(", ")}`);
  console.log("");

  const {referencedPaths, documents} = await loadReferencedPaths();
  console.log(`Scanned Firestore docs: ${documents}`);
  console.log(`Referenced storage paths found: ${referencedPaths.size}`);
  console.log("");

  const allFiles = [];
  for (const prefix of args.prefixes) {
    const files = await listFilesForPrefix(storageBucket, prefix);
    console.log(`Listed ${files.length} files under ${prefix}`);
    allFiles.push(...files.map(buildFileRecord));
  }

  const cutoffMs = Date.now() - args.minAgeDays * 24 * 60 * 60 * 1000;
  const orphanedFiles = allFiles
    // A file whose date cannot be read is kept, never assumed old.
    .filter((item) => !referencedPaths.has(item.path) && Date.parse(item.created) < cutoffMs)
    .sort((a, b) => b.size - a.size);

  const totalBytes = allFiles.reduce((sum, item) => sum + item.size, 0);
  const orphanedBytes = orphanedFiles.reduce((sum, item) => sum + item.size, 0);

  console.log("");
  console.log(`Tracked files in bucket: ${allFiles.length} (${formatBytes(totalBytes)})`);
  console.log(`Orphaned files: ${orphanedFiles.length} (${formatBytes(orphanedBytes)})`);

  if (!orphanedFiles.length) {
    console.log("");
    console.log("No orphaned files found.");
    return;
  }

  console.log("");
  console.log("Largest orphaned files:");
  orphanedFiles.slice(0, 20).forEach((item) => {
    console.log(
      `  ${formatBytes(item.size).padStart(8)}  ${item.updated || item.created || "unknown-date"}  ${item.path}`,
    );
  });

  if (!args.apply) {
    console.log("");
    console.log("Dry run only. Re-run with --apply to delete these orphaned files.");
    return;
  }

  if (!args.yes && !(await confirmByTyping(
    `About to delete ${orphanedFiles.length} files from gs://${args.bucket}. There is no undo.`))) {
    console.log("Nothing deleted.");
    return;
  }

  console.log("");
  const {deletedCount, deletedBytes} = await deleteFiles(orphanedFiles);
  console.log("");
  console.log(`Deleted ${deletedCount} files and freed ${formatBytes(deletedBytes)}.`);
}

main().catch((error) => {
  console.error("");
  console.error("Storage cleanup failed.");
  console.error(error?.stack || error?.message || error);
  process.exit(1);
});
