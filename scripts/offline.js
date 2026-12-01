import { readFile, writeFile } from "node:fs/promises";
let page = await readFile("dist/index.html", "utf8");
const script = page.match(/<script[^>]*src="([^"]+)"[^>]*><\/script>/);
const css = page.match(/<link[^>]*href="([^"]+\.css)"[^>]*>/);
const js = await readFile("dist/" + script[1], "utf8");
const style = await readFile("dist/" + css[1], "utf8");
page = page
  .replace(script[0], "")
  .replace(css[0], () => "<style>" + style + "</style>")
  .replace(/<link rel="manifest"[^>]+>/, "")
  .replace(
    "</body>",
    () =>
      '<script type="module">' +
      js.replace(/<\/script/gi, "<\\/script") +
      "</script></body>",
  );
await writeFile("dist/fieldbook.html", page);
