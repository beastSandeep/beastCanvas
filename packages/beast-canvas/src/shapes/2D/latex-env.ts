// Must run before any `mathjax-full` module so `components/version.js`
// skips its Node-only `eval('require')` fallback in browser ESM runtimes.
const g = globalThis as { PACKAGE_VERSION?: string };
if (typeof g.PACKAGE_VERSION === "undefined") {
  g.PACKAGE_VERSION = "3.2.1";
}
