import { readFileSync } from "node:fs";

const { name, version } = JSON.parse(readFileSync("package.json", "utf8"));
if (
  name !== "evalshift-sdk" ||
  process.argv[2] !== `v${version}` ||
  !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)
) {
  throw new Error("Tag must match the evalshift-sdk package version");
}
console.log(`channel=${version.includes("-") ? "next" : "latest"}`);
