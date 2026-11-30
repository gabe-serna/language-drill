import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { createZstdDecompress } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import yauzl from "yauzl";

export type SnapshotRecord = { kind: string; id: string; parent: string | null; payload: string };
const maxDatabaseBytes = 512 * 1024 * 1024;
const members = ["collection.anki2", "collection.anki21", "collection.anki21b"];

function fieldsOf(bytes: Uint8Array) {
  const fields = new Map<number, bigint | Uint8Array>();
  let offset = 0;
  function varint() {
    let value = 0n;
    for (let shift = 0n; shift < 70n && offset < bytes.length; shift += 7n) {
      const byte = bytes[offset++];
      value |= BigInt(byte & 127) << shift;
      if (byte < 128) return value;
    }
    throw new Error("Invalid Anki protobuf varint.");
  }
  while (offset < bytes.length) {
    const tag = Number(varint());
    const field = tag >>> 3;
    switch (tag & 7) {
      case 0: fields.set(field, varint()); break;
      case 1: offset += 8; break;
      case 2: {
        const length = Number(varint());
        if (length > bytes.length - offset) throw new Error("Truncated Anki protobuf field.");
        fields.set(field, bytes.subarray(offset, offset + length));
        offset += length;
        break;
      }
      case 5: offset += 4; break;
      default: throw new Error("Unsupported Anki protobuf field.");
    }
    if (!field || offset > bytes.length) throw new Error("Invalid Anki protobuf field.");
  }
  return fields;
}

function bounded(limit: number) {
  let size = 0;
  return new Transform({
    transform(chunk, _encoding, done) {
      size += chunk.length;
      if (size > limit) done(new Error("Anki package member exceeds the import size limit."));
      else done(null, chunk);
    },
  });
}

async function extractDatabase(path: string, target: string) {
  const zip = await yauzl.openPromise(path, { lazyEntries: true, autoClose: false });
  try {
    const entries = new Map();
    let hasMedia = false;
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName === "media") hasMedia = true;
      if (entry.fileName !== "meta" && !members.includes(entry.fileName)) continue;
      if (entries.has(entry.fileName)) throw new Error("Duplicate Anki package member.");
      entries.set(entry.fileName, entry);
    }
    let version = entries.has(members[1]) ? 2 : 1;
    const metadata = entries.get("meta");
    if (metadata) {
      if (metadata.uncompressedSize > 4096) throw new Error("Invalid Anki package metadata size.");
      const chunks = [];
      for await (const chunk of await zip.openReadStreamPromise(metadata)) chunks.push(chunk);
      version = Number(fieldsOf(Buffer.concat(chunks)).get(1));
    }
    const entry = entries.get(members[version - 1]);
    if (!entry || entry.uncompressedSize > maxDatabaseBytes) throw new Error("Unsupported or oversized Anki package.");
    const input = await zip.openReadStreamPromise(entry);
    const output = createWriteStream(target, { flags: "wx" });
    if (version === 3) await pipeline(input, createZstdDecompress(), bounded(maxDatabaseBytes), output);
    else await pipeline(input, bounded(maxDatabaseBytes), output);
    return { version, hasMediaManifest: hasMedia };
  } finally {
    zip.close();
  }
}

type Row = Record<string, any>;
function getId(value: unknown): string {
  if (typeof value === "bigint" || (typeof value === "string" && /^\d+$/.test(value))
      || (typeof value === "number" && Number.isSafeInteger(value))) return String(value);
  throw new Error("Invalid or imprecise Anki identifier.");
}

function encode(row: unknown) {
  return JSON.stringify(row, (_key, value) => {
    if (typeof value === "bigint") return String(value);
    if (value instanceof Uint8Array) return { base64: Buffer.from(value).toString("base64") };
    return value;
  });
}

const schedulingKeys = new Set([
  "creationOffset", "localOffset", "rollover", "schedVer", "sched2021", "dayLearnFirst",
  "learnAheadSecs", "newSpread", "collapseTime", "lastUnburied", "timeLim",
  "fsrs", "fsrsEnabled", "fsrsHealthCheck", "fsrsShortTermWithStepsEnabled", "fsrsReviewOrder", "loadBalancerEnabled",
  "applyAllParentLimits", "newCardsIgnoreReviewLimit", "nextPos",
]);

export async function readAnkiPackage(path: string, selectedNames: string[]) {
  if (!/\.(colpkg|apkg)$/i.test(path) || !selectedNames.length) throw new Error("Supply an Anki package and at least one deck.");
  const scratch = fileURLToPath(new URL("../.wrangler/", import.meta.url));
  await mkdir(scratch, { recursive: true });
  const temp = await mkdtemp(join(scratch, "anki-import-"));
  try {
    const file = join(temp, "collection.sqlite");
    const info = await extractDatabase(path, file);
    if (info.version === 3) {
      // Node's SQLite cannot register Anki's unicase collation. The queries below
      // filter or sort by numeric IDs only. Adjust schema declarations on the
      // disposable copy so SQLite can prepare them. The export is read-only.
      using scratch = new DatabaseSync(file, { allowExtension: false });
      scratch.enableDefensive(false);
      scratch.exec("PRAGMA trusted_schema = OFF; PRAGMA writable_schema = ON");
      scratch.prepare(`UPDATE sqlite_schema SET sql = replace(sql, 'COLLATE unicase', 'COLLATE NOCASE')
        WHERE instr(sql, 'COLLATE unicase') > 0`).run();
      scratch.exec("PRAGMA writable_schema = OFF");
    }
    using db = new DatabaseSync(file, { readOnly: true, defensive: true, allowExtension: false });
    db.exec("PRAGMA trusted_schema = OFF");
    function rows(sql: string, ...params: string[]): Iterable<Row> {
      const stmt = db.prepare(sql);
      stmt.setReadBigInts(true);
      return stmt.iterate(...params);
    }
    const [col] = rows("SELECT * FROM col");
    const schema = Number(col?.ver);
    const modern = info.version === 3 && schema === 18;
    if (!modern && !([1, 2].includes(info.version) && schema === 11)) {
      throw new Error("Unsupported Anki collection schema.");
    }
    const decks = modern ? [...rows("SELECT * FROM decks")] : Object.values<Row>(JSON.parse(col.decks));
    const presets = modern ? [...rows("SELECT * FROM deck_config")] : Object.values<Row>(JSON.parse(col.dconf));
    const types = modern ? [...rows("SELECT * FROM notetypes")] : Object.values<Row>(JSON.parse(col.models));
    const byId = (items: Row[]) => new Map(items.map(row => [getId(row.id), row]));
    const decksById = byId(decks);
    const presetsById = byId(presets);
    const typesById = byId(types);
    const names = new Map(decks.map(row => [getId(row.id), String(row.name).replaceAll("\x1f", "::")]));
    const selected = new Set<string>();
    for (const requested of selectedNames) {
      const prefix = requested.toLowerCase();
      const matches = [...names].filter(([, name]) => name.toLowerCase() === prefix || name.toLowerCase().startsWith(prefix + "::"));
      if (!matches.some(([, name]) => name.toLowerCase() === prefix)) throw new Error("A selected deck does not exist in the export.");
      matches.forEach(([id]) => selected.add(id));
    }

    const records: SnapshotRecord[] = [];
    const seen = new Set<string>();
    function add(kind: string, id: string, row: unknown, parent: string | null = null) {
      const key = kind + ":" + id;
      if (seen.has(key)) return;
      const payload = encode(row);
      if (Buffer.byteLength(payload) > 1_000_000) throw new Error("An Anki record exceeds the supported size.");
      records.push({ kind, id, parent, payload });
      seen.add(key);
    }
    function need(index: Map<string, Row>, id: string) {
      const row = index.get(id);
      if (!row) throw new Error("A required Anki relationship is missing from the export.");
      return row;
    }

    function addDeck(id: string) {
      if (seen.has("deck:" + id)) return;
      const row = need(decksById, id);
      const name = names.get(id)!;
      const parentName = name.slice(0, Math.max(0, name.lastIndexOf("::")));
      const parent = [...names].find(([, candidate]) => candidate === parentName)?.[0] ?? null;
      if (parent) addDeck(parent);
      const normal = modern ? fieldsOf(row.kind).get(1) : undefined;
      const preset = modern ? (normal instanceof Uint8Array ? getId(fieldsOf(normal).get(1) ?? 1n) : null)
        : row.dyn ? null : getId(row.conf ?? 1);
      if (preset) add("preset", preset, need(presetsById, preset));
      add("deck", id, { ...row, name, preset, selected: selected.has(id) }, parent);
    }
    selected.forEach(addDeck);

    for (const card of rows("SELECT * FROM cards ORDER BY id")) {
      const did = getId(card.did);
      const odid = getId(card.odid);
      if (!selected.has(did) && !selected.has(odid)) continue;
      const id = getId(card.id);
      const nid = getId(card.nid);
      addDeck(did);
      if (odid !== "0") addDeck(odid);
      if (!seen.has("note:" + nid)) {
        const [note] = rows("SELECT * FROM notes WHERE id = ?", nid);
        if (!note || typeof note.flds !== "string") throw new Error("Invalid or missing Anki note.");
        const mid = getId(note.mid);
        const type = need(typesById, mid);
        const fields = modern ? [...rows("SELECT * FROM fields WHERE ntid = ? ORDER BY ord", mid)] : type.flds;
        const templates = modern ? [...rows("SELECT * FROM templates WHERE ntid = ? ORDER BY ord", mid)] : type.tmpls;
        const values = note.flds.split("\x1f");
        if (!Array.isArray(fields) || values.length !== fields.length || fields.some((field, i) =>
          typeof field.name !== "string" || Number(field.ord ?? i) !== i) ||
          new Set(fields.map(field => field.name)).size !== fields.length) throw new Error("Anki note fields do not match the note type.");
        add("notetype", mid, { ...type, fields, templates });
        add("note", nid, { ...note, fields: Object.fromEntries(fields.map((field, i) => [field.name, values[i]])) }, mid);
      }
      add("card", id, card, nid);
      for (const review of rows("SELECT * FROM revlog WHERE cid = ? ORDER BY id", id)) {
        add("review", getId(review.id), review, id);
      }
    }
    const config = modern ? [...rows("SELECT * FROM config")].filter(row => schedulingKeys.has(row.key))
      : Object.fromEntries(Object.entries(JSON.parse(col.conf)).filter(([key]) => schedulingKeys.has(key)));
    const { decks: _decks, models: _models, dconf: _presets, tags: _tags, conf: _conf, ...collection } = col;
    add("settings", "collection", { ...collection, config });
    const reviewCount = records.filter(record => record.kind === "review").length;
    return { records, metadata: { ...info, schema, collectionKind: /\.colpkg$/i.test(path) ? "collection" : "deck",
      selectedDeckIds: [...selected].sort(), reviewCount, schedulingEvidence: reviewCount > 0 ||
        records.some(record => record.kind === "card" && Number(JSON.parse(record.payload).type) !== 0) } };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}


