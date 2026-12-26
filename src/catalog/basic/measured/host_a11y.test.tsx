/**
 * Measured on `nsh 0.10.1` (2026-12-26), headless: which node of an `nsh/base`
 * host gets the accessibility props set on the host. `Button`, `Checkbox`,
 * `RadioGroup`, `Tabs` and `TextView` are the control themselves and get both the
 * description and what `accessibilityDescribedBy` names. `Slider`, `DatePicker`
 * and `TimeField` hand only the label and `accessibilityDescribedBy` to the
 * control inside them; their description stays on a role-less outer box, which
 * is not in the tree. `BasicSlider` and `BasicDateTimeInput` rely on this split:
 * the day a description reaches those controls, pass it to the host there too.
 */

import { expect, open, test, type AccessibilityNode } from "nsh/test";

/** The description of each labelled node, by label. */
function descriptions(
  root: AccessibilityNode | null,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const walk = (node: AccessibilityNode): void => {
    if (node.label) {
      out[node.label] = node.description ?? null;
    }
    node.children.forEach(walk);
  };
  if (root) {
    walk(root);
  }
  return out;
}

test("which nsh/base hosts put description and describedBy on the control", async () => {
  const app = await open("./host_a11y_app.tsx", { platform: "macos" });

  expect(descriptions(app.accessibility("id:root"))).toEqual({
    Root: null,
    "button label": "Own description",
    "checkbox label": "Own description",
    "slider label": null,
    "date label": null,
    "time label": null,
    "radiogroup label": "Own description",
    "radio label": null,
    "tabs label": "Own description",
    "textview label": "Own description",
    "described-button label": "Error text",
    "described-checkbox label": "Error text",
    "described-slider label": "Error text",
    "described-date label": "Error text",
    "described-time label": "Error text",
    // The radios take the focus, so they are described; the set keeps its own.
    "described-radiogroup label": "Own description",
    "described-radio label": "Error text",
    "described-tabs label": "Error text",
    "described-textview label": "Error text",
    "Plain label": "Plain description",
  });
  expect(app.accessibility("id:hidden-host")).toBeNull();
});
