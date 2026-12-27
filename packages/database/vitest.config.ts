import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    pool: "forks",
    maxWorkers: 1,
    // PGlite is a large WebAssembly module: optimising it needs far more memory than the tests themselves.
    execArgv: ["--liftoff-only"],
  },
});
