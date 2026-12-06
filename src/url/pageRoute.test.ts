import { pageRoute } from "./pageRoute";

it("keeps page flags, empty values and repeated parameters distinct", () => {
  expect(pageRoute("#/path?flag&empty=&tag=one&tag&tag=&tag=two#section")).toEqual({
    flag: true,
    empty: "",
    tag: ["one", true, "", "two"],
  });
  expect(pageRoute("#/path")).toEqual({});
});

it("decodes escaped keys and values and handles malformed escapes like $location.search()", () => {
  expect(pageRoute("#?first+name=a%26b&value=x=y&%XX=no&bad=%XX&bad=yes")).toEqual({
    "first name": "a&b",
    value: "x=y",
    bad: [undefined, "yes"],
  });
});
