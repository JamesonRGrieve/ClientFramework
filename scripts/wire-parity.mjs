// SPDX-License-Identifier: AGPL-3.0-or-later
// Wire parity (P1, ZC Extensions) of the extension packages' zod schemas against the
// server's OpenAPI 3.1 document. Every exported zod object in packages/*/dist (but zephyrex) is
// turned into JSON Schema (zod 4's toJSONSchema) and matched to the server component whose
// properties it overlaps most (a name hint breaks ties). Per matched field it reports: a field the
// client reads that the server never names, a type the two disagree on, a null the server may send
// that the client rejects, a field the client requires that the server may leave out, and enum
// values on one side only. Server fields the client never reads are counted, and listed in the JSON.
//
// A pins file settles schemas the matcher would pair wrongly: "<package>/<SchemaName>" names the
// server component to compare with, or null when the route's response has no declared model (the
// schema is then listed as pinned, with no findings). A pin to a component this OpenAPI document
// lacks (the server's response model not landed yet) is listed once as "pinned, not in this
// OpenAPI" and skipped: compared with an empty schema, every field would read as client-only.
//
// Usage (from anywhere, plain Node 24):
//   node wire-parity.mjs <openapi.json> <job root> <out.json> [pins.json] > report.md
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const [openapiPath, root, outPath, pinsPath] = process.argv.slice(2);
if (!openapiPath || !root || !outPath) {
  console.error('usage: node wire-parity.mjs <openapi.json> <job root> <out.json> [pins.json]');
  process.exit(2);
}
const MIN_SCORE = 0.6;
const requireFromRoot = createRequire(join(root, 'package.json'));
const { z } = await import(pathToFileURL(requireFromRoot.resolve('zod')).href);

const openapi = JSON.parse(readFileSync(openapiPath, 'utf8'));
/** "<package>/<SchemaName>" to a server component name, or null for a response with no model. */
const pins = pinsPath ? JSON.parse(readFileSync(pinsPath, 'utf8')) : {};
const components = openapi.components?.schemas ?? {};
const refName = (ref) => ref.split('/').at(-1);
const resolve = (schema) => (schema?.$ref ? (components[refName(schema.$ref)] ?? {}) : (schema ?? {}));

/** The JSON Schema type of one enum value. */
const enumValueType = (value) => {
  if (value === null) {
    return 'null';
  }
  return typeof value === 'number' ? 'number' : 'string';
};

/** The types a $ref allows: its enum's, or its target's (a ref already followed reads as an object). */
function refTypes(ref, seen) {
  const name = refName(ref);
  if (seen.has(name)) {
    return new Set(['object']);
  }
  const target = components[name];
  return target?.enum ? new Set(target.enum.map(enumValueType)) : typesOf(target, new Set([...seen, name]));
}

/** The JSON Schema types a schema allows ("null" included), with object refs named. */
function typesOf(schema, seen = new Set()) {
  if (schema === undefined || schema === null || schema === true) {
    return new Set(['any']);
  }
  if (schema.$ref) {
    return refTypes(schema.$ref, seen);
  }
  const out = new Set();
  const branches = ['anyOf', 'oneOf', 'allOf'].flatMap((key) => (Array.isArray(schema[key]) ? schema[key] : []));
  for (const branch of branches) {
    for (const type of typesOf(branch, seen)) {
      out.add(type);
    }
  }
  for (const type of schema.type === undefined ? [] : [schema.type].flat()) {
    out.add(type === 'integer' ? 'number' : type);
  }
  if (schema.const !== undefined) {
    out.add(schema.const === null ? 'null' : typeof schema.const);
  }
  for (const value of schema.enum ?? []) {
    out.add(enumValueType(value));
  }
  if (schema.nullable === true) {
    out.add('null');
  }
  return out.size === 0 ? new Set(['any']) : out;
}

/** The enum values a schema allows, or null when it is not an enum. */
function enumOf(schema, seen = new Set()) {
  if (!schema) {
    return null;
  }
  if (schema.$ref) {
    const name = refName(schema.$ref);
    return seen.has(name) ? null : enumOf(components[name], new Set([...seen, name]));
  }
  if (Array.isArray(schema.enum)) {
    return schema.enum.filter((v) => v !== null);
  }
  for (const key of ['anyOf', 'oneOf']) {
    if (Array.isArray(schema[key])) {
      const all = schema[key].map((s) => enumOf(s, seen)).filter((e) => e !== null);
      if (all.length > 0) {
        return all.flat();
      }
    }
  }
  return null;
}

/** Every .js file under `dir`. */
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith('.js') ? [path] : [];
  });
}

// zod 4 keeps a schema's definition under `_zod`, its own name, on every flavour of the library.
// eslint-disable-next-line no-underscore-dangle -- zod's API, not a private name of this script
const isZodObject = (value) => value?._zod?.def?.type === 'object';

const clients = [];
const importErrors = [];
const skipped = [];
const packageFiles = [];
for (const pkg of readdirSync(join(root, 'packages')).sort()) {
  const dist = join(root, 'packages', pkg, 'dist');
  if (pkg === 'zephyrex' || !statSync(join(root, 'packages', pkg)).isDirectory()) {
    continue;
  }
  try {
    packageFiles.push(...walk(dist).map((file) => ({ pkg, file })));
  } catch {
    importErrors.push({ pkg, file: 'dist', error: 'no dist' });
  }
}
// Every module loads at once; one that fails to load is listed, not fatal.
const loaded = await Promise.all(
  packageFiles.map(({ pkg, file }) =>
    import(pathToFileURL(file).href).then(
      (mod) => ({ pkg, file, mod }),
      (error) => ({ pkg, file, error }),
    ),
  ),
);
for (const { pkg, file, mod, error } of loaded) {
  if (error !== undefined) {
    importErrors.push({ pkg, file: relative(root, file), error: String(error).slice(0, 200) });
    continue;
  }
  // Zod schemas the module declares but does not export: outside this check, listed for coverage.
  const declared = [...readFileSync(file, 'utf8').matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*z\s*\./g)].map(
    (m) => m[1],
  );
  for (const name of declared) {
    if (!(name in mod)) {
      skipped.push({ pkg, file: relative(root, file), name });
    }
  }
  for (const [name, value] of Object.entries(mod)) {
    if (!isZodObject(value)) {
      continue;
    }
    let json;
    try {
      json = z.toJSONSchema(value, { io: 'output', unrepresentable: 'any' });
    } catch (toJsonError) {
      importErrors.push({ pkg, file: `${relative(root, file)}#${name}`, error: String(toJsonError).slice(0, 200) });
      continue;
    }
    clients.push({ pkg, file: relative(root, file), name, json });
  }
}

// The client schemas parse responses, so only components a response body can carry are candidates:
// those reachable through $ref from any operation's response schema. Request models (the __Search
// filters, whose fields are filter objects, and __Update / __Create bodies) share field names with
// the read models and would otherwise win matches they have no business winning.
function refsIn(node, out) {
  if (Array.isArray(node)) {
    for (const child of node) {
      refsIn(child, out);
    }
  } else if (node !== null && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') {
        out.add(refName(value));
      } else {
        refsIn(value, out);
      }
    }
  }
  return out;
}
const responseComponents = new Set();
{
  const queue = [];
  for (const item of Object.values(openapi.paths ?? {})) {
    for (const operation of Object.values(item ?? {})) {
      if (operation?.responses) {
        queue.push(...refsIn(operation.responses, new Set()));
      }
    }
  }
  while (queue.length > 0) {
    const name = queue.pop();
    if (!responseComponents.has(name)) {
      responseComponents.add(name);
      queue.push(...refsIn(components[name], new Set()));
    }
  }
}
const REQUEST_MODEL = /__(Search|Update|Create)$|-Input$/;
const serverObjects = Object.entries(components)
  .map(([name, schema]) => ({ name, schema, props: Object.keys(schema.properties ?? {}) }))
  .filter((c) => c.props.length > 0 && responseComponents.has(c.name) && !REQUEST_MODEL.test(c.name));

const base = (name) => name.replace(/Schema$/, '').toLowerCase();
function bestMatch(client) {
  const props = Object.keys(client.json.properties ?? {});
  const key = `${client.pkg}/${client.name}`;
  if (key in pins) {
    const name = pins[key];
    if (name === null) {
      return { pinned: true, server: null, score: 0, coverage: 0 };
    }
    if (!(name in components)) {
      return { pinned: true, server: null, missing: name, score: 0, coverage: 0 };
    }
    const server = { name, schema: components[name] ?? {}, props: Object.keys(components[name]?.properties ?? {}) };
    const shared = props.filter((p) => server.props.includes(p)).length;
    return { pinned: true, server, score: 1, coverage: shared / props.length };
  }
  let best = null;
  for (const server of serverObjects) {
    const shared = props.filter((p) => server.props.includes(p)).length;
    if (shared === 0) {
      continue;
    }
    const union = new Set([...props, ...server.props]).size;
    const hint = server.name.toLowerCase().includes(base(client.name)) ? 0.2 : 0;
    const output = /-Input$/.test(server.name) ? -0.05 : 0;
    const score = shared / props.length + 0.1 * (shared / union) + hint + output;
    if (best === null || score > best.score) {
      best = { server, score, coverage: shared / props.length };
    }
  }
  return best;
}

const findings = [];
const report = [];
for (const client of clients) {
  const match = bestMatch(client);
  const props = client.json.properties ?? {};
  const clientRequired = new Set(client.json.required ?? []);
  if (match?.missing !== undefined) {
    report.push({ ...client, match: match.missing, coverage: 0, pinned: 'pinned, not in this OpenAPI', unmatched: true });
    continue;
  }
  if (match?.pinned && match.server === null) {
    report.push({ ...client, match: null, coverage: 0, pinned: 'no response model', unmatched: true });
    continue;
  }
  if (match === null || (!match.pinned && match.coverage < MIN_SCORE)) {
    report.push({ ...client, match: match?.server.name ?? null, coverage: match?.coverage ?? 0, unmatched: true });
    continue;
  }
  const server = match.server.schema;
  const serverRequired = new Set(server.required ?? []);
  const rows = [];
  for (const [field, schema] of Object.entries(props)) {
    const theirs = server.properties?.[field];
    if (theirs === undefined) {
      rows.push({ field, kind: 'client-only', detail: 'the client reads a field the server never names' });
      continue;
    }
    const mine = typesOf(schema);
    const sent = typesOf(theirs);
    const mineNonNull = [...mine].filter((t) => t !== 'null');
    const sentNonNull = [...sent].filter((t) => t !== 'null');
    if (!mine.has('any') && !sent.has('any') && !sentNonNull.every((t) => mineNonNull.includes(t))) {
      rows.push({ field, kind: 'type', detail: `server ${[...sent].join('|')}, client ${[...mine].join('|')}` });
    }
    if (sent.has('null') && !mine.has('null') && !mine.has('any')) {
      rows.push({ field, kind: 'null', detail: 'the server may send null; the client rejects it' });
    }
    if (clientRequired.has(field) && !serverRequired.has(field) && !('default' in theirs)) {
      rows.push({ field, kind: 'required', detail: 'the client requires it; the server may leave it out' });
    }
    const e1 = enumOf(schema);
    const e2 = enumOf(resolve(theirs)) ?? enumOf(theirs);
    if (e1 !== null && e2 !== null) {
      const onlyServer = e2.filter((v) => !e1.includes(v));
      const onlyClient = e1.filter((v) => !e2.includes(v));
      if (onlyServer.length > 0) {
        rows.push({ field, kind: 'enum', detail: `server values the client rejects: ${onlyServer.join(', ')}` });
      }
      if (onlyClient.length > 0) {
        rows.push({ field, kind: 'enum-extra', detail: `client values the server never sends: ${onlyClient.join(', ')}` });
      }
    }
  }
  const unread = Object.keys(server.properties ?? {}).filter((p) => !(p in props));
  report.push({
    ...client,
    match: match.server.name,
    coverage: match.coverage,
    pinned: match.pinned ? 'pinned' : undefined,
    rows,
    unread,
  });
  findings.push(
    ...rows.map((row) => ({ pkg: client.pkg, file: client.file, schema: client.name, server: match.server.name, ...row })),
  );
}

// The JSON lists each client schema without its converted JSON Schema, which is only the matcher's input.
const withoutJson = (entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'json'));
writeFileSync(
  outPath,
  JSON.stringify(
    { openapi: openapi.info ?? null, clients: report.map(withoutJson), findings, skipped, importErrors },
    null,
    2,
  ),
);

const line = (cells) => `| ${cells.join(' | ')} |`;
console.log(`# P1: zod schemas against ${openapi.info?.title ?? 'the server'} ${openapi.info?.version ?? ''}\n`);
console.log(
  `Client object schemas: ${clients.length}; server response objects: ${serverObjects.length} of ${Object.keys(components).length} components; matched: ${report.filter((r) => !r.unmatched).length}; findings: ${findings.length}; import problems: ${importErrors.length}.\n`,
);
console.log('## Findings\n');
console.log(line(['Package', 'Schema', 'Server component', 'Field', 'Kind', 'Detail']));
console.log(line(['---', '---', '---', '---', '---', '---']));
for (const f of findings) {
  console.log(line([f.pkg, `${f.file}#${f.schema}`, f.server, f.field, f.kind, f.detail]));
}
console.log('\n## Unmatched client schemas (no server component shares 60% of their fields)\n');
console.log(line(['Package', 'Schema', 'Best candidate', 'Coverage']));
console.log(line(['---', '---', '---', '---']));
for (const r of report.filter((x) => x.unmatched)) {
  const candidate =
    r.pinned === 'pinned, not in this OpenAPI'
      ? `${r.match} (${r.pinned})`
      : r.pinned
        ? `(pinned: ${r.pinned})`
        : (r.match ?? '-');
  console.log(line([r.pkg, `${r.file}#${r.name}`, candidate, r.coverage.toFixed(2)]));
}
console.log('\n## Matches (for review: a wrong match makes its findings noise)\n');
console.log(line(['Package', 'Schema', 'Server component', 'Coverage', 'Server fields unread']));
console.log(line(['---', '---', '---', '---', '---']));
for (const r of report.filter((x) => !x.unmatched)) {
  const component = r.pinned ? `${r.match} (pinned)` : r.match;
  console.log(line([r.pkg, `${r.file}#${r.name}`, component, r.coverage.toFixed(2), String(r.unread.length)]));
}
console.log(`\n## Not checked: zod schemas declared but not exported (${String(skipped.length)})\n`);
console.log(line(['Package', 'File', 'Schema']));
console.log(line(['---', '---', '---']));
for (const s of skipped) {
  console.log(line([s.pkg, s.file, s.name]));
}
if (importErrors.length > 0) {
  console.log('\n## Import problems\n');
  for (const e of importErrors) {
    console.log(`- ${e.pkg} ${e.file}: ${e.error}`);
  }
}
