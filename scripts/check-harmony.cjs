const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../apps/harmony');
let count = 0;
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (['dist', 'build', 'oh_modules', '.hvigor', '.idea', '.preview'].includes(entry.name)) continue;
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(target);
    else if (/\.json5?$/.test(target)) { JSON.parse(fs.readFileSync(target, 'utf8')); count++; }
  }
}
walk(root);
const bundle = fs.readFileSync(path.join(root, 'entry/src/main/ets/generated/market.js'), 'utf8');
const source = ts.createSourceFile('market.js', bundle, ts.ScriptTarget.ES2020, true, ts.ScriptKind.JS);
if (source.parseDiagnostics.length) throw new Error('Harmony shared JS bundle has syntax errors');
if (source.statements.some(statement => ts.isImportDeclaration(statement) || (ts.isExportDeclaration(statement) && statement.moduleSpecifier))) throw new Error('Harmony JS bundle contains unresolved imports');
const declaration = fs.readFileSync(path.join(root, 'entry/src/main/ets/generated/market.d.ts'), 'utf8');
if (/\b(?:import|from)\s*[('"{*]/.test(declaration)) throw new Error('Harmony declarations must be self-contained');
if (/CPG_READ_KEY|CPG_INDEX_URL|X-Etf-Note-Key|process\.env|node:http|react-native/.test(bundle)) throw new Error('Non-public or platform-specific dependency in Harmony bundle');
console.log(`Harmony: ${count} JSON/JSON5 files and shared JS bundle validated. This command does not compile native ArkTS/HAP; run DevEco separately.`);
