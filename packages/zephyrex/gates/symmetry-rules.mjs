// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * What the coverage-symmetry gate counts. One fixed list for every app (operator, 2026-11-20:
 * "Fixed exclusions"), so no app can widen it on its own.
 */

/**
 * Directories never walked: the app router, installs and build output, generated code, test setup
 * (`__tests__`) and story fixtures (`stories`), none of which has anything of its own to unit-test.
 */
export const SKIP_DIRS = new Set(['app', 'node_modules', 'dist', '__generated__', '__tests__', 'stories']);
export const STORY_RE = /\.stories\.(ts|tsx|mdx|js|jsx)$/;
export const TEST_RE = /\.test\.(ts|tsx|js|jsx)$/;
export const SOURCE_RE = /\.(ts|tsx)$/;

// Next.js root convention files (proxy/middleware/instrumentation) are not
// reusable components and get no story/test, same as the app/ dir (see §8).
const CONVENTION_RE = /(^|\/)(proxy|middleware|instrumentation)\.(ts|tsx)$/;
/** Type declarations and config files: nothing in them runs to be tested. */
const UNTESTABLE_RE = /(\.d\.ts|\.config\.ts)$/;

/**
 * Whether a file the walk found is a source that should have a test (and, if .tsx, a story).
 * @param {string} path
 * @returns {boolean}
 */
export function isMeasuredSource(path) {
  return (
    SOURCE_RE.test(path) &&
    !STORY_RE.test(path) &&
    !TEST_RE.test(path) &&
    !CONVENTION_RE.test(path) &&
    !UNTESTABLE_RE.test(path)
  );
}

const hasDeclare = (ts, statement) => statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword) ?? false;

/** An import or export that names only types: `import type`, `export type`, or every specifier `type`. */
function namesOnlyTypes(ts, statement) {
  if (ts.isImportDeclaration(statement)) {
    const clause = statement.importClause;
    if (clause === undefined) {
      return false;
    }
    if (clause.isTypeOnly || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) {
      return true;
    }
    const bindings = clause.namedBindings;
    return (
      clause.name === undefined &&
      bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      bindings.elements.length > 0 &&
      bindings.elements.every((element) => element.isTypeOnly)
    );
  }
  if (ts.isExportDeclaration(statement)) {
    const clause = statement.exportClause;
    return (
      statement.isTypeOnly ||
      (clause !== undefined &&
        ts.isNamedExports(clause) &&
        clause.elements.length > 0 &&
        clause.elements.every((element) => element.isTypeOnly))
    );
  }
  return false;
}

/**
 * Why a source has nothing of its own to unit-test, read from its syntax (never from its name):
 * 'type-only' when every statement is a type alias, an interface, an import or export of types only,
 * or an ambient (`declare`) declaration; 'barrel' when every statement is one of those or an import
 * or re-export, and there is at least one re-export; otherwise null. One runtime statement (a
 * variable, a function, a class, an enum, a call, a default export, a bare side-effect import) makes
 * it null, so it still counts. A directive prologue ('use client') is allowed.
 * @param {typeof import('typescript')} ts
 * @param {string} path
 * @param {string} text
 * @returns {'barrel' | 'type-only' | null}
 */
export function runtimeFree(ts, path, text) {
  const kind = path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, kind);
  let prologue = true;
  let reexports = false;
  for (const statement of file.statements) {
    if (prologue && ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression)) {
      continue;
    }
    prologue = false;
    if (
      ts.isEmptyStatement(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      hasDeclare(ts, statement) ||
      namesOnlyTypes(ts, statement)
    ) {
      continue;
    }
    if (ts.isExportDeclaration(statement)) {
      reexports = true;
      continue;
    }
    if (ts.isImportDeclaration(statement) && statement.importClause !== undefined) {
      continue;
    }
    return null;
  }
  return reexports ? 'barrel' : 'type-only';
}
