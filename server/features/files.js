// Dropped and pasted files. A browser does not reveal where a dropped file lives, so the page
// sends its bytes and herdr-core writes them beside the terminal (`terminal.put`, on the
// terminal's own machine, in a folder that goes when the terminal does). The path comes back
// for the page to type, as Herdr types the path of a file dropped on its window.
//
//   POST /api/put?id=<terminal>&name=<file name>     body: the raw bytes     ->  { path }
const LIMIT = 8 * 1024 * 1024; // what terminal.put takes: "at most 8 MB per put"

/**
 * A plain file name: no folders, no control characters, not hidden, not endless. herdr-core
 * cleans names as well (it turns spaces into underscores and adds -2 when the name is taken).
 */
export function safeName(value) {
  let name = String(value ?? "").normalize("NFC");
  name = name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
  name = name.replace(/[\u0000-\u001f\u007f]/g, "").trim().replace(/^\.+/, "");
  if (name.length > 120) {
    const dot = name.lastIndexOf(".");
    const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : "";
    name = name.slice(0, 120 - ext.length) + ext;
  }
  return name || "file";
}

export default function install(ctx) {
  ctx.route("POST /api/put", async (req, res, url) => {
    const id = url.searchParams.get("id");
    if (!ctx.known(id)) {
      req.resume(); // let the upload run out instead of cutting the connection under it
      return ctx.json(res, 404, { error: "no such terminal" });
    }
    const name = safeName(url.searchParams.get("name"));
    const tooLarge = () => ctx.json(res, 413, { error: "That file is larger than 8 MB, which is the most a terminal takes." });
    // Said up front when the browser gives the size: readBytes cuts the connection once the
    // limit is passed, and then no answer gets through.
    if (Number(req.headers["content-length"]) > LIMIT) {
      req.resume();
      return tooLarge();
    }
    let bytes;
    try {
      bytes = await ctx.readBytes(req, LIMIT);
    } catch (err) {
      if (err.status === 413) return tooLarge();
      throw err;
    }
    if (ctx.DEMO) return ctx.json(res, 200, { path: ctx.core.put(id, name, bytes) });
    const put = await ctx.core.request("terminal.put", { terminal: id, name, data: bytes.toString("base64") }, 60_000);
    return ctx.json(res, 200, { path: put.path });
  });
}
