/**
 * Measured on `nsh 0.10.0` (2026-12-16), headless: an `nsh/base` component host
 * keeps a view accessibilityDescription and accessibilityElementsHidden
 * (`ComponentHostProps` now includes them), as a plain `<View>`/`<Text>` does.
 * `buildViewAccessibilityProps` keeps its transparent `<View>` wrapper since
 * removing it is not forced by this upgrade.
 */

import { expect, open, test } from "nsh/test";

test("nsh/base component hosts keep description and hidden", async () => {
  const app = await open("./host_a11y_app.tsx", { platform: "macos" });

  const host = app.accessibility("id:host");
  expect(host).toMatchObject({ role: "button", label: "Host label" });
  expect(host?.description).toBe("Host description");
  expect(app.accessibility("id:hidden-host")).toBeNull();

  const plain = app.accessibility("id:plain");
  expect(plain).toMatchObject({
    label: "Plain label",
    description: "Plain description",
  });
});
