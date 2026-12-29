import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const markupCharacters = new Set(["&", "<", ">", '"', "'", "`"]);
const entity = "&(?:amp|lt|gt|quot|apos|#[0-9]+|#x[a-f0-9]+);";
const onlyEntities = new RegExp(`^(?:${entity})(?:\\|(?:${entity}))*$`, "i");
const forbidden = [];

function checkFile(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const [search, replacement] = node.arguments;
      if ((method === "replace" || method === "replaceAll") && search && replacement && ts.isStringLiteralLike(replacement)) {
        const pattern = ts.isRegularExpressionLiteral(search)
          ? search.text.slice(1, search.text.lastIndexOf("/"))
          : ts.isStringLiteralLike(search) ? search.text : "";
        const value = replacement.text;
        const encodesMarkup = markupCharacters.has(pattern) && onlyEntities.test(value);
        const decodesMarkup = onlyEntities.test(pattern) && markupCharacters.has(value);
        const escapesPattern = ts.isRegularExpressionLiteral(search) && value === "\\$&";
        if (encodesMarkup || decodesMarkup || escapesPattern) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
          forbidden.push(`${file}:${line + 1}`);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

function checkDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) checkDirectory(file);
    else if (/\.[cm]?[jt]sx?$/.test(file)) checkFile(file);
  }
}

const targets = process.argv.slice(2);
for (const path of targets.length ? targets : ["src", "scripts"]) {
  if (statSync(path).isDirectory()) checkDirectory(path);
  else checkFile(path);
}
if (forbidden.length) {
  console.error("Use he for markup entities and the platform or an existing library for regular expressions.");
  for (const location of forbidden) console.error(location);
  process.exitCode = 1;
}
