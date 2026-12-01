// Loaded before every test file (vitest.config.js, `setupFiles`).
//
// Why (1 Dec 2026): the screen tests render the whole station (App.jsx, one very
// large component). When the full suite runs, several test files and often other
// work on the same PC share it, and a render can take seconds. With the testing
// library's default of 1 second to wait for something on screen (`findBy…`,
// `waitFor`), different screen tests failed on different runs although nothing
// was wrong: "expected 0 to be 1" on a count not drawn yet, or a test out of time.
//
// So a wait for something on screen may take up to 10 seconds. A test that is
// really broken still fails; it only takes longer to say so. Only files that run
// in a browser (`// @vitest-environment jsdom`) have a `document`; the Node tests
// are left alone.
if (typeof document !== "undefined") {
  const { configure } = await import("@testing-library/dom");
  configure({ asyncUtilTimeout: 10000 });
}
