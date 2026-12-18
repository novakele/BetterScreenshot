import { describe, expect, it } from "vitest";

import {
  formatGraphql,
  formatJson,
  formatMarkup,
  prettify,
} from "../src/pretty";

describe("formatJson", () => {
  it("indents objects and arrays", () => {
    expect(formatJson('{"a":1,"b":[1,2],"c":{"d":null}}')).toBe(
      '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ],\n  "c": {\n    "d": null\n  }\n}',
    );
  });
  it("keeps every character of values: big numbers, escapes, key order", () => {
    const text = '{"z":12345678901234567890,"a":"caf\\u00e9 \\"x\\"","m":1.50}';
    const out = formatJson(text);
    expect(out).toContain("12345678901234567890");
    expect(out).toContain('"caf\\u00e9 \\"x\\""');
    expect(out).toContain("1.50");
    expect(out.indexOf('"z"')).toBeLessThan(out.indexOf('"a"'));
    expect(out.replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  });
  it("keeps empty objects and arrays on one line", () => {
    expect(formatJson('{"a":{},"b":[ ]}')).toBe('{\n  "a": {},\n  "b": []\n}');
  });
  it("leaves strings with brackets and commas alone", () => {
    expect(formatJson('{"a":"x,{y}[z]:"}')).toBe('{\n  "a": "x,{y}[z]:"\n}');
  });
  it("breaks a GraphQL query into lines inside its string", () => {
    const out = formatJson(
      '{"operationName":"Q","query":"query Q { a b { c } }","variables":{}}',
    );
    expect(out).toBe(
      '{\n  "operationName": "Q",\n  "query": "query Q {\n    a\n    b {\n      c\n    }\n  }",\n  "variables": {}\n}',
    );
  });
});

describe("formatGraphql", () => {
  it("puts one field per line and keeps arguments, aliases and spreads", () => {
    expect(
      formatGraphql(
        'query Orders($id: ID!) { me: user(id: $id, kind: "a b") { name ...Rest orders @include(if: true) { id } ... on Admin { role } } }',
      ),
    ).toBe(
      [
        "query Orders($id: ID!) {",
        '  me: user(id: $id, kind: "a b") {',
        "    name",
        "    ...Rest",
        "    orders @include(if: true) {",
        "      id",
        "    }",
        "    ... on Admin {",
        "      role",
        "    }",
        "  }",
        "}",
      ].join("\n"),
    );
  });
  it("formats fragments", () => {
    expect(formatGraphql("fragment F on T { kind name }")).toBe(
      "fragment F on T {\n  kind\n  name\n}",
    );
  });
});

describe("formatMarkup", () => {
  it("puts one tag per line, indented, with text on its tag's line", () => {
    expect(
      formatMarkup(
        "<html><body><h1>Hi</h1><table><tr><td>1</td><td>2</td></tr></table><br></body></html>",
      ),
    ).toBe(
      [
        "<html>",
        "  <body>",
        "    <h1>Hi</h1>",
        "    <table>",
        "      <tr>",
        "        <td>1</td>",
        "        <td>2</td>",
        "      </tr>",
        "    </table>",
        "    <br>",
        "  </body>",
        "</html>",
      ].join("\n"),
    );
  });
  it("keeps tags inside text on the text's line, with its spaces", () => {
    expect(
      formatMarkup(
        "<div><h1>No results for <script>alert(1)</script></h1><p>Hello <b>big</b> world, <a href=x>more</a>.</p></div>",
      ),
    ).toBe(
      "<div>\n  <h1>No results for <script>alert(1)</script></h1>\n  <p>Hello <b>big</b> world, <a href=x>more</a>.</p>\n</div>",
    );
  });
  it("keeps scripts as they are", () => {
    const script = "<script>if (a<b && c>d) { x() }</script>";
    expect(formatMarkup(`<div>${script}</div>`)).toBe(
      `<div>\n  ${script}\n</div>`,
    );
  });
  it("indents a script that has several lines, and keeps pre as it is", () => {
    expect(
      formatMarkup(
        "<div><script>\r\n  a();\r\n    b();\r\n</script><pre>x\n  y</pre></div>",
      ),
    ).toBe(
      "<div>\n  <script>\n    a();\n    b();\n  </script>\n  <pre>x\n  y</pre>\n</div>",
    );
  });
  it("handles a doctype, comments, self-closing tags and inputs", () => {
    expect(
      formatMarkup(
        '<!DOCTYPE html><div><!-- c --><input type="hidden" value="x" /><img src=a></div>',
      ),
    ).toBe(
      '<!DOCTYPE html>\n<div>\n  <!-- c -->\n  <input type="hidden" value="x" />\n  <img src=a>\n</div>',
    );
  });
  it("formats XML", () => {
    expect(formatMarkup('<?xml version="1.0"?><a><b>1</b><c/></a>')).toBe(
      '<?xml version="1.0"?>\n<a>\n  <b>1</b>\n  <c/>\n</a>',
    );
  });
});

describe("prettify", () => {
  it("formats JSON and says so", () => {
    expect(prettify('{"a":1}', "application/json")).toEqual({
      kind: "formatted",
      text: '{\n  "a": 1\n}',
      note: "[body formatted]",
    });
  });
  it("says when a JSON body cannot be formatted", () => {
    expect(prettify('{"a":', "application/json")).toEqual({
      kind: "invalid",
      note: "[not formatted: invalid JSON]",
    });
  });
  it("leaves forms, text and already formatted bodies alone", () => {
    expect(prettify("a=1&b=2", "application/x-www-form-urlencoded").kind).toBe(
      "unchanged",
    );
    expect(prettify("hello", "text/plain").kind).toBe("unchanged");
    expect(prettify('{\n  "a": 1\n}', "application/json").kind).toBe(
      "unchanged",
    );
  });
  it("formats HTML", () => {
    expect(
      prettify("<p><b>x</b></p>", "text/html; charset=utf-8"),
    ).toMatchObject({
      kind: "formatted",
      text: "<p>\n  <b>x</b>\n</p>",
    });
  });
});
