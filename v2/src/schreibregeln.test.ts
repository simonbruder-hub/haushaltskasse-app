import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

/** Schweizer Schreibweise in allem, was die App zeigt, und im Code: «ss» statt des scharfen S, keine Gedankenstriche */
const v2 = fileURLToPath(new URL("..", import.meta.url));
const VERBOTEN = new RegExp(`[${String.fromCharCode(0xdf, 0x1e9e, 0x2013, 0x2014)}]`);
const dateien = ["src", "tests", "public", "scripts"].flatMap((o) => readdirSync(join(v2, o), { recursive: true, encoding: "utf8" }).map((d) => join(o, d)))
  .concat("index.html", "vite.config.ts", "README.md", "docs/UEBERGABE.md", "../CLAUDE.md").filter((d) => /\.(tsx?|m?js|css|html|webmanifest|md)$/.test(d) && !d.includes("gemeinsam/"));

test("kein scharfes S und keine Gedankenstriche", () => {
  const funde = dateien.flatMap((d) => readFileSync(join(v2, d), "utf8").split("\n").flatMap((z, i) => (VERBOTEN.test(z) ? [`${d}:${i + 1} ${z.trim().slice(0, 90)}`] : [])));
  expect(funde).toEqual([]);
});
