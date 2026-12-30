// Build the TypeScript entry points alongside their browser- and Node-facing
// .mjs imports. JS dependencies are read for inference but never overwritten.
import ts from 'typescript';
import fs from 'node:fs';

const config = ts.getParsedCommandLineOfConfigFile("tsconfig.json", {}, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic(d) { throw new Error(String(d.messageText)); },
});
const program = ts.createProgram(config.fileNames, config.options);
const diagnostics = [...config.errors, ...ts.getPreEmitDiagnostics(program)];
if (diagnostics.length) {
  process.stderr.write(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: ts.sys.getCurrentDirectory,
    getCanonicalFileName: p => p,
    getNewLine: () => ts.sys.newLine,
  }));
  process.exit(1);
}
const result = program.emit(undefined, (_, text, _bom, _onError, sources) => {
  const source = sources?.[0];
  if (!source || source.isDeclarationFile || !source.fileName.endsWith(".mts")) return;
  const output = source.fileName.slice(0, -4) + ".mjs";
  fs.writeFileSync(output, text);
  if (text.startsWith("#!")) fs.chmodSync(output, 0o755);
});
if (result.emitSkipped) throw new Error("TypeScript emit failed");
