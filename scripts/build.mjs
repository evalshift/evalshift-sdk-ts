// Build dist/esm and dist/cjs from one set of sources, and mark each with its module type.
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
for (const [project, dir, type] of [
  ["tsconfig.esm.json", "dist/esm", "module"],
  ["tsconfig.cjs.json", "dist/cjs", "commonjs"],
]) {
  const { status } = spawnSync(
    process.execPath,
    ["node_modules/typescript/bin/tsc", "-p", project],
    {
      stdio: "inherit",
    },
  );
  if (status !== 0) process.exit(status ?? 1);
  writeFileSync(`${dir}/package.json`, `${JSON.stringify({ type })}\n`);
}
