import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { crc32, zstdCompressSync } from "node:zlib";

function zip(entries: [string, Buffer][]) {
  const members: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const filename = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    local.copy(central, 6, 4, 30);
    central.writeUInt32LE(offset, 42);
    offset += local.length + filename.length + data.length;
    members.push(local, filename, data);
    directory.push(central, filename);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...members, ...directory, end]);
}

export const fields = ["Vocabulary-Kanji", "Vocabulary-Kana", "Vocabulary-English", "Vocabulary-Pos", "Expression"];
export const mainValues = ["猫", "ねこ", "cat", "noun", "<b>猫</b>でした。"];
export const reviewId = 1700000000000;

export async function syntheticPackage(dir: string, version: 1 | 2 | 3) {
  const file = join(dir, "fixture-" + version + ".sqlite");
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      CREATE TABLE col (ver INTEGER, crt INTEGER, conf TEXT, decks TEXT, dconf TEXT, models TEXT);
      CREATE TABLE cards (id INTEGER PRIMARY KEY, nid INTEGER, did INTEGER, odid INTEGER, type INTEGER, queue INTEGER,
        due INTEGER, odue INTEGER, ivl INTEGER, data TEXT);
      CREATE TABLE notes (id INTEGER PRIMARY KEY, mid INTEGER, guid TEXT, flds TEXT);
      CREATE TABLE revlog (id INTEGER PRIMARY KEY, cid INTEGER, ease INTEGER);
      CREATE INDEX revlog_cid ON revlog(cid);
      INSERT INTO cards VALUES
        (1, 11, 3, 2, 2, 2, 100, 110, 21, '{"s":12.25,"d":4.5}'),
        (2, 12, 2, 0, 3, 1, 1700000000, 0, 5, '{}'),
        (3, 13, 2, 0, 2, -1, 100, 0, 30, '{}'),
        (4, 14, 4, 0, 2, 2, 100, 0, 35, '{}');
      INSERT INTO revlog VALUES (${reviewId}, 1, 3), (${reviewId + 1}, 1, 0), (${reviewId + 2}, 4, 4);
    `);
    const insert = db.prepare("INSERT INTO notes VALUES (?, 8, ?, ?)");
    for (const id of [11, 12, 13, 14]) {
      insert.run(id, "guid" + id, (id === 11 ? mainValues : ["犬", "いぬ", "dog", "noun", "[sound:dog.mp3]"]).join("\x1f"));
    }
    if (version === 3) {
      db.exec(`
        INSERT INTO col VALUES (18, 1699999999, '{}', '{}', '{}', '{}');
        CREATE TABLE decks (id INTEGER PRIMARY KEY, name TEXT, common BLOB, kind BLOB);
        INSERT INTO decks VALUES
          (1, 'Core 2000', x'', x'0a020807'),
          (2, 'Core 2000' || char(31) || 'Sub', x'', x'0a020807'),
          (3, 'Filtered', x'', x'1200'),
          (4, 'Unrelated', x'', x'0a020809');
        CREATE TABLE deck_config (id INTEGER PRIMARY KEY, name TEXT, config BLOB);
        INSERT INTO deck_config VALUES (7, 'Study', x'aa00'), (9, 'Other', x'bb00');
        CREATE TABLE config (key TEXT, val BLOB);
        INSERT INTO config VALUES ('fsrs', x'74727565'), ('curDeck', x'34');
        CREATE TABLE notetypes (id INTEGER PRIMARY KEY, name TEXT, config BLOB);
        INSERT INTO notetypes VALUES (8, 'Study', x'');
        CREATE TABLE fields (ntid INTEGER, ord INTEGER, name TEXT COLLATE NOCASE, config BLOB, PRIMARY KEY (ntid, ord)) WITHOUT ROWID;
        CREATE UNIQUE INDEX idx_fields_name_ntid ON fields (name, ntid);
        CREATE TABLE templates (ntid INTEGER, ord INTEGER, name TEXT COLLATE NOCASE, config BLOB, PRIMARY KEY (ntid, ord)) WITHOUT ROWID;
        CREATE UNIQUE INDEX idx_templates_name_ntid ON templates (name, ntid);
        INSERT INTO templates VALUES (8, 0, 'Front', x'');
      `);
      const field = db.prepare("INSERT INTO fields VALUES (8, ?, ?, x'')");
      fields.forEach((name, i) => field.run(i, name));
      db.enableDefensive(false);
      db.exec(`PRAGMA writable_schema = ON;
        UPDATE sqlite_schema SET sql = replace(sql, 'COLLATE NOCASE', 'COLLATE unicase')
          WHERE name IN ('fields', 'templates');
        PRAGMA writable_schema = OFF;`);
    } else {
      const decks = [{ id: 1, name: "Core 2000", conf: 7 }, { id: 2, name: "Core 2000::Sub", conf: 7 },
        { id: 3, name: "Filtered", dyn: 1 }, { id: 4, name: "Unrelated", conf: 9 }];
      const jsonMap = (rows: { id: number }[]) => JSON.stringify(Object.fromEntries(rows.map(row => [row.id, row])));
      db.prepare("INSERT INTO col VALUES (11, 1699999999, ?, ?, ?, ?)").run(
        '{"fsrs":true,"curDeck":4}', jsonMap(decks), jsonMap([{ id: 7 }, { id: 9 }]),
        jsonMap([{ id: 8, flds: fields.map((name, ord) => ({ name, ord })), tmpls: [] }]),
      );
    }
  } finally {
    db.close();
  }
  const sqlite = await readFile(file);
  const path = join(dir, version === 2 ? "synthetic.apkg" : "synthetic-" + version + ".colpkg");
  await writeFile(path, zip(version === 3
    ? [["meta", Buffer.from([8, 3])], ["collection.anki2", Buffer.from("compatibility placeholder")], ["collection.anki21b", zstdCompressSync(sqlite)]]
    : [[version === 1 ? "collection.anki2" : "collection.anki21", sqlite]]));
  return path;
}
