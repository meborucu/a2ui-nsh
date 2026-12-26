/**
 * The root `App.tsx` on a real target: `nsh run .` opens it, and an entry
 * that never calls `mount` leaves an empty screen and prints no error.
 */

import { describe, expect, open, test } from "nsh/test";
import { A2UI_PROTOCOL_VERSION } from "../../src/index";

describe("root App.tsx", () => {
  test("draws the library name and protocol version", async () => {
    const app = await open("../../App.tsx", {});
    expect(app.texts()).toEqual([`a2ui-nsh ${A2UI_PROTOCOL_VERSION}`]);
  });
});
