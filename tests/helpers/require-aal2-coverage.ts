import ts from "typescript";

// Static analysis behind tests/app/require-aal2-coverage.test.ts: which entry points of the app
// (pages, route handlers, server actions) never call requireAal2(). It reads the syntax tree, so
// a call inside a comment or a string does not count.
//
// It checks that the call is there, not where it is or whether it is reached: a call after the
// data has been read passes. The boundary stays RLS (§3.4); this catches the forgotten check.
// Whatever it cannot read (a re-export, a server action declared elsewhere) counts as unprotected.

export type SourceInput = { path: string; source: string };

// Shared components that make the check for the page that renders them, with their own file:
// the test requires that file to call requireAal2() too.
export type GuardComponents = Record<string, string>;

const SESSION_MODULE = "@/lib/core/session";
const CHECK = "requireAal2";
const HTTP_METHODS = new Set([
  ...["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"],
]);

const isPage = (path: string) =>
  /(^|\/)(page|default)\.(tsx|ts|jsx|js)$/.test(path);
const isRoute = (path: string) => /(^|\/)route\.(ts|js|tsx|jsx)$/.test(path);

// Every entry point that is not protected: "path" for a page, "path#name" for a route handler or
// a server action.
export function unprotectedEntryPoints(
  files: SourceInput[],
  guards: GuardComponents = {},
): string[] {
  return files.flatMap((file) => entryPoints(file, guards));
}

function entryPoints(
  { path, source }: SourceInput,
  guards: GuardComponents,
): string[] {
  const file = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    /x$/.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const imported = importedNames(file);
  const checks = (node: ts.Node) => callsCheck(node, imported);
  const found: string[] = [];

  if (isPage(path) && !checks(file) && !rendersGuard(file, imported, guards)) {
    found.push(path);
  }
  const serverFile = hasDirective(file.statements, "use server");
  if (serverFile || isRoute(path)) {
    for (const { name, body } of exportedValues(file)) {
      // route.ts may export its configuration too, but only the methods answer requests.
      if (!serverFile && name !== "*" && !HTTP_METHODS.has(name)) continue;
      if (!body || !checks(body)) found.push(`${path}#${name}`);
    }
  }
  // Server actions written inside a component: "use server" as first line of the function.
  const visit = (node: ts.Node) => {
    if (
      ts.isFunctionLike(node) &&
      "body" in node &&
      node.body &&
      ts.isBlock(node.body) &&
      hasDirective(node.body.statements, "use server") &&
      !checks(node.body)
    ) {
      found.push(`${path}#${functionName(node)}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function hasDirective(
  statements: ts.NodeArray<ts.Statement>,
  directive: string,
): boolean {
  for (const statement of statements) {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isStringLiteral(statement.expression)
    ) {
      return false;
    }
    if (statement.expression.text === directive) return true;
  }
  return false;
}

// Local name → "module#exported name".
function importedNames(file: ts.SourceFile): Map<string, string> {
  const names = new Map<string, string>();
  for (const statement of file.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const { name, propertyName } of bindings.elements) {
      names.set(
        name.text,
        `${statement.moduleSpecifier.text}#${(propertyName ?? name).text}`,
      );
    }
  }
  return names;
}

// Only the real one: a function with the same name from another module does not count.
function callsCheck(root: ts.Node, imported: Map<string, string>): boolean {
  let found = false;
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      imported.get(node.expression.text) === `${SESSION_MODULE}#${CHECK}`
    ) {
      found = true;
    }
    if (!found) ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

function rendersGuard(
  root: ts.Node,
  imported: Map<string, string>,
  guards: GuardComponents,
): boolean {
  let found = false;
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(node.tagName)
    ) {
      const name = node.tagName.text;
      const origin = imported.get(name);
      if (
        origin !== undefined &&
        Object.hasOwn(guards, name) &&
        origin === `@/${guards[name].replace(/\.tsx$/, "")}#${name}`
      ) {
        found = true;
      }
    }
    if (!found) ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

// The exported values of a file with the code behind each one; no body = it cannot be read here
// (re-export, imported value, call that returns a function).
function exportedValues(
  file: ts.SourceFile,
): { name: string; body: ts.Node | null }[] {
  const declared = new Map<string, ts.Node | null>();
  const exported: { name: string; body: ts.Node | null }[] = [];
  const functionOf = (node: ts.Expression | undefined) =>
    node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))
      ? node
      : null;

  for (const statement of file.statements) {
    const modifiers = ts.canHaveModifiers(statement)
      ? (ts.getModifiers(statement) ?? [])
      : [];
    const isExported = modifiers.some(
      ({ kind }) => kind === ts.SyntaxKind.ExportKeyword,
    );
    if (ts.isFunctionDeclaration(statement)) {
      const name = statement.name?.text ?? "default";
      // An overload signature has no body: the implementation comes with the same name.
      if (!statement.body) continue;
      declared.set(name, statement.body);
      if (isExported) exported.push({ name, body: statement.body });
    } else if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList
        .declarations) {
        if (!ts.isIdentifier(name)) {
          if (isExported) exported.push({ name: name.getText(), body: null });
          continue;
        }
        const body = functionOf(initializer);
        declared.set(name.text, body);
        if (isExported) exported.push({ name: name.text, body });
      }
    } else if (ts.isExportAssignment(statement)) {
      const { expression } = statement;
      exported.push({
        name: "default",
        body: ts.isIdentifier(expression)
          ? (declared.get(expression.text) ?? null)
          : functionOf(expression),
      });
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      const { exportClause, moduleSpecifier } = statement;
      if (!exportClause || !ts.isNamedExports(exportClause)) {
        exported.push({ name: "*", body: null });
        continue;
      }
      for (const { name, propertyName, isTypeOnly } of exportClause.elements) {
        if (isTypeOnly) continue;
        exported.push({
          name: name.text,
          body: moduleSpecifier
            ? null
            : (declared.get((propertyName ?? name).text) ?? null),
        });
      }
    }
  }
  return exported;
}

function functionName(node: ts.SignatureDeclaration): string {
  if (node.name) return node.name.getText();
  const { parent } = node;
  if (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) {
    return parent.name.getText();
  }
  return "(anonymous)";
}
