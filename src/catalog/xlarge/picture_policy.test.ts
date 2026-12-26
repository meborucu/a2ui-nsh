import { expect, test } from "nsh/test";
import { pictureSources } from "./Image";
import { qrPictureUrl } from "./QrCode";
import { resolveXlargeOptions } from "./context";

const remote = "https://images.example/p.png";
const local = "asset:/p.png";

test("direct remote pictures require approval and a refusal is final", () => {
  let calls = 0;
  const resolve = () => { calls++; return local; };
  expect(pictureSources(remote, resolve)[0]!.url).toBeUndefined();
  expect(qrPictureUrl(remote)).toBeUndefined();
  expect(calls).toBe(0);
});

test("the host can restrict direct and resolved pictures to one origin", () => {
  const { allowRemoteImage } = resolveXlargeOptions({
    allowRemoteImage: (url) => url.origin === "https://images.example",
  });
  const other = "https://other.example/p.png";
  const sources = pictureSources([remote, other, "id", local], () => other, allowRemoteImage);
  expect(sources.map((s) => s.url)).toEqual([remote, undefined, undefined, local]);
  expect(qrPictureUrl(remote, allowRemoteImage)).toBe(remote);
  expect(qrPictureUrl(other, allowRemoteImage)).toBeUndefined();
  expect(qrPictureUrl("http://images.example/p", allowRemoteImage)).toBeUndefined();
  expect(qrPictureUrl("<svg/>", allowRemoteImage)?.startsWith("data:image/")).toBe(true);
  expect(qrPictureUrl(remote, () => { throw new Error("unavailable"); })).toBeUndefined();
});
