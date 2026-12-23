import { randomBytes, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const account = process.argv[2] ?? "north";
if (!["north", "west", "viewer"].includes(account))
  throw Error("Choose north, west or viewer");
const dir = join(process.cwd(), ".nudgelark", "codes");
await mkdir(dir, { recursive: true, mode: 0o700 });
const code = randomBytes(32).toString("hex");
await writeFile(
  join(dir, createHash("sha256").update(code).digest("hex")),
  account,
  { flag: "wx", mode: 0o600 },
);
console.log(
  "Local " + account + " · single use · expires in five minutes\n" + code,
);
