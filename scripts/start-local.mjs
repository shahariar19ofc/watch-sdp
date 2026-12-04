import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
if (!fs.existsSync(next)) {
  console.error("Install the project dependencies first. See README.md.");
  process.exit(1);
}
const prod = fs.existsSync(path.join(root, ".next", "BUILD_ID"));
const args = prod ? ["start"] : ["dev", "--webpack"];
const child = spawn(
  process.execPath,
  [next, ...args, "-H", "127.0.0.1", "-p", process.env.PORT || "3000"],
  { cwd: root, stdio: "inherit" },
);
child.on("exit", (code) => process.exit(code ?? 0));
