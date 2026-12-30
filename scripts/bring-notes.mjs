// Copies the notes that Kelly marked "publish: true" from the private vault into this public repository.
//
//   node scripts/bring-notes.mjs <vault folder>           shows what would happen, changes nothing
//   node scripts/bring-notes.mjs <vault folder> --write   does it, if no page has a problem
//
// Everything in this repository is public, also files that the website doesn't show. So a note that isn't
// marked never gets here, not even its title, and one problem stops the whole run.
import { createHash } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, dirname, extname, join, posix, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const FOLDERS = ["courses", "experiences", "papers", "projects", "thinking-logs", "weeks"]
// The pages that aren't notes: the vault's "website" folder holds them under names that are easy to find.
export const SITE_PAGES = { "website/home.md": "index.md", "website/about.md": "about.md" }
for (const folder of FOLDERS) SITE_PAGES[`website/${folder}.md`] = `${folder}/index.md`

// Decides how a page looks. "undated" and "section" hide dates that would mean nothing to a reader.
function look(page, dated) {
  if (page === "index.md") return "home"
  if (/^(experiences|projects)\//.test(page) || page === "about.md") return "undated"
  return page.endsWith("/index.md") ? "section" : dated ? "" : "undated"
}
const KEEP = ["title", "date", "type", "topic", "authors", "year", "link", "peer_reviewed", "tags", "description", "publish"]
const PICTURES = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]
const PROBLEMS = [
  [/[\w.+-]+@[\w-]+\.[\w.-]*\w/, "an email address"],
  [/(?<![\d/.])(?:\+\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/, "a phone number"],
  [/(?:drive|docs)\.google\.com|icloud\.com|larksuite\.com|claude\.ai/i, "a private link"],
  [/file:\/\/|\/Users\/|obsidian:\/\//i, "a link to a file on your computer"],
  [/yumin/i, "a mention of Yumin Edu, so check it for participants"],
]

const hash = (data) => createHash("sha256").update(data).digest("hex").slice(0, 16)

function walk(root, dir = "") {
  if (!existsSync(join(root, dir))) return []
  return readdirSync(join(root, dir)).filter((name) => !name.startsWith(".")).sort().flatMap((name) => {
    const path = posix.join(dir, name)
    const stat = lstatSync(join(root, path))
    if (stat.isSymbolicLink()) return []
    return stat.isDirectory() ? walk(root, path) : [path]
  })
}

function split(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text.replace(/^\uFEFF/, ""))
  return match ? { head: match[1], body: text.replace(/^\uFEFF/, "").slice(match[0].length) } : { head: "", body: text }
}

// Top-level properties, each with the lines that belong to it.
function properties(head) {
  const found = []
  for (const line of head.split(/\r?\n/)) {
    const key = /^([\w-]+)[ \t]*:/.exec(line)?.[1]
    if (key) found.push({ key, lines: [line] })
    else if (found.length) found.at(-1).lines.push(line)
  }
  return found
}
const value = (props, key) => props.filter((p) => p.key === key).map((p) => p.lines.join("\n").replace(/^[^:]*:/, "").replace(/\s#.*$/, "").trim())

// Phone photos carry the place where they were taken. Keeps only the orientation, so that photos aren't sideways.
export function withoutPhotoData(data) {
  if (data[0] !== 0xff || data[1] !== 0xd8) return data
  const parts = [data.subarray(0, 2)]
  let orientation = 1, at = 2
  while (at + 4 <= data.length && data[at] === 0xff && data[at + 1] !== 0xda) {
    const marker = data[at + 1], end = at + 2 + data.readUInt16BE(at + 2)
    const part = data.subarray(at, end)
    if (marker === 0xe1 && part.toString("latin1", 4, 10) === "Exif\0\0") {
      const tiff = part.subarray(10), little = tiff.toString("latin1", 0, 2) === "II"
      const u16 = (i) => (i + 2 > tiff.length ? 0 : little ? tiff.readUInt16LE(i) : tiff.readUInt16BE(i))
      const start = tiff.length < 8 ? 0 : little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4)
      for (let n = 0; n < u16(start); n++) if (u16(start + 2 + n * 12) === 0x0112) orientation = u16(start + 10 + n * 12)
    }
    // Keep what is needed to draw the picture: no Exif, XMP, IPTC, comments or other extras.
    if (!(marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee) && marker !== 0xfe) parts.push(part)
    at = end
  }
  if (orientation > 1 && orientation < 9)
    parts.splice(1, 0, Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]))
  // iPhone photos can have a second picture with its own data after the first one, so stop at the end mark.
  const stop = data.indexOf(Buffer.from([0xff, 0xd9]), at)
  return Buffer.concat([...parts, stop < 0 ? data.subarray(at) : data.subarray(at, stop + 2)])
}

export function plan(vault, content, manifest = {}, today = new Date().toLocaleDateString("en-CA")) {
  const files = walk(vault)
  const notes = [], unsure = [], problems = [], warnings = []
  for (const path of files.filter((f) => f.endsWith(".md") && !f.startsWith("templates/"))) {
    const { head, body } = split(readFileSync(join(vault, path), "utf8"))
    const props = properties(head)
    const marks = value(props, "publish")
    if (marks.length === 1 && marks[0] === "true") {
      const page = SITE_PAGES[path] ?? (FOLDERS.includes(path.split("/")[0]) ? path : undefined)
      if (page && !SITE_PAGES[path] && /(^|\/)index\.md$/i.test(page)) problems.push(`${path}: can't be called index.md`)
      else if (page) notes.push({ path, page, props, body })
      else problems.push(`${path}: is marked, but only notes in ${FOLDERS.join(", ")} and the pages of the website folder can go online`)
    } else if (marks.length > 1 || (marks.length === 1 && !["false", ""].includes(marks[0]))) {
      unsure.push(`${path}: "publish: ${marks.join(", ")}" is neither true nor false, so it stays private`)
    }
  }
  const published = new Map(notes.map((n) => [n.path, n.page.slice(0, -3)]))
  const out = new Map()

  // Obsidian finds a link by its full path or by its file name alone.
  const find = (target, from, wanted) => {
    const clean = decodeURIComponent(target.split("#")[0].trim())
    const names = wanted === "note" && !clean.endsWith(".md") ? [`${clean}.md`] : [clean]
    for (const name of names)
      for (const path of [posix.normalize(name), posix.normalize(posix.join(posix.dirname(from), name))]) if (files.includes(path)) return path
    const same = files.filter((f) => basename(f) === basename(names[0]) && !names[0].includes("/"))
    return same.length === 1 ? same[0] : undefined
  }

  for (const { path, page: site, props, body } of notes) {
    const say = (text) => problems.push(`${path}: ${text}`)
    // A page made in Obsidian often has no title property. Its file name is the title that Kelly sees there.
    const titled = value(props, "title")[0]?.replace(/["']/g, "")
    if (path.startsWith("papers/") && value(props, "status")[0] !== "read") say(`its status is "${value(props, "status")[0] ?? ""}", not "read"`)
    const picture = (target) => {
      const file = find(target, path, "file")
      if (!file) return say(`the picture "${target}" wasn't found`)
      const data = withoutPhotoData(readFileSync(join(vault, file)))
      if (!/\.jpe?g$/i.test(file) && /eXIf|EXIF|<x:xmpmeta/.test(data.toString("latin1"))) return say(`the picture ${file} may hold the place where it was taken. Export it as a JPEG`)
      out.set(file, { from: file, data })
      warnings.push(`${path}: shows the picture ${file}. Look at it before it goes online`)
      return file
    }
    let text = body.replace(/%%[\s\S]*?%%/g, "").replace(/<!--[\s\S]*?-->/g, "")
    if (/%%|<!--/.test(text)) say("has a hidden comment that never ends")
    text = text.replace(/(!?)\[\[([^\]|]+)(?:\\?\|([^\]]*))?\]\]/g, (whole, embed, target, label) => {
      const isNote = !/\.\w{2,5}$/.test(target.split("#")[0]) || target.split("#")[0].endsWith(".md")
      if (embed && isNote) return say(`shows another note inside it (${target}). Copy the part you want instead`), ""
      if (!isNote) {
        if (!embed || !PICTURES.includes(extname(target.split("#")[0]).toLowerCase())) return say(`links to the file ${target}, which can't go online`), ""
        const file = picture(target)
        return file ? `![[${file}${label ? `|${label}` : ""}]]` : ""
      }
      if (target.startsWith("#")) return whole
      const note = find(target, path, "note")
      const shown = label || basename(target.split("#")[0])
      if (note && published.has(note)) return `[[${published.get(note)}${target.includes("#") ? `#${target.split("#").slice(1).join("#")}` : ""}|${shown}]]`
      warnings.push(`${path}: the link to a private note is now plain text, "${shown}"`)
      return shown
    })
    text = text.replace(/(!?)\[([^\]]*)\]\(\s*<?([^)>\s]+)>?([^)]*)\)/g, (whole, embed, label, target, rest) => {
      if (/^(https?:|mailto:|#)/i.test(target)) {
        if (embed) warnings.push(`${path}: shows a picture from another website, ${target}`)
        return whole
      }
      if (embed) {
        const file = picture(target)
        return file ? `![${label}](/${encodeURI(file)}${rest})` : ""
      }
      const note = find(target, path, "note")
      if (note && published.has(note)) return `[[${published.get(note)}|${label}]]`
      if (!note) return say(`links to the file ${target}, which can't go online`), label
      warnings.push(`${path}: the link to a private note is now plain text, "${label}"`)
      return label
    })
    const kept = props.filter((p) => KEEP.includes(p.key) && (titled || p.key !== "title"))
    if (!titled) kept.unshift({ lines: [`title: ${JSON.stringify(basename(path, ".md"))}`] })
    // Without a date the site would show the day of its last update, so remember the day the page first went online.
    let dated = value(props, "date")[0]?.replace(/["']/g, "")
    if (!dated) {
      const before = existsSync(join(content, site)) ? value(properties(split(readFileSync(join(content, site), "utf8")).head), "date")[0] : undefined
      const old = kept.findIndex((p) => p.key === "date")
      if (old >= 0) kept.splice(old, 1)
      kept.push({ lines: [`date: ${before || today}`] })
    }
    const style = look(site, dated)
    if (style) kept.push({ lines: [`cssclasses: [${style}]`] })
    const page = `---\n${kept.flatMap((p) => p.lines).join("\n")}\n---\n${text.startsWith("\n") ? "" : "\n"}${text}`
    for (const [pattern, name] of PROBLEMS) {
      const hit = pattern.exec(page)
      if (!hit) continue
      const line = `${path}: has ${name} ("${hit[0]}")`
      if (name.startsWith("a mention")) warnings.push(line)
      else problems.push(line)
    }
    out.set(site, { from: path, data: Buffer.from(page) })
  }

  const added = [], changed = []
  for (const [path, item] of out) {
    const now = join(content, path)
    if (!existsSync(now)) added.push(path)
    else if (!manifest[path]) problems.push(`${path}: the website already has its own page with this name`)
    else if (hash(readFileSync(now)) !== manifest[path]) problems.push(`${path}: was edited on the website itself. Bring that edit into the vault first`)
    else if (hash(item.data) !== manifest[path]) changed.push(path)
  }
  if (manifest["index.md"] && !out.has("index.md")) problems.push("website/home.md: is missing or not marked, and the website needs its home page")
  const removed = Object.keys(manifest).filter((path) => !out.has(path))
  return { out, added, changed, removed, problems, warnings, unsure }
}

export function write(result, content) {
  if (result.problems.length) throw new Error("There are problems, so nothing was changed")
  for (const path of result.removed) rmSync(join(content, path), { force: true })
  const manifest = {}
  for (const [path, item] of [...result.out].sort(([a], [b]) => a.localeCompare(b))) {
    mkdirSync(dirname(join(content, path)), { recursive: true })
    writeFileSync(join(content, path), item.data)
    manifest[path] = hash(item.data)
  }
  return manifest
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const vault = process.argv.slice(2).find((a) => !a.startsWith("--"))
  if (!vault || !existsSync(join(vault, "README.md"))) {
    console.error("Give the vault folder, such as: node scripts/bring-notes.mjs ../learning-notes")
    process.exit(2)
  }
  const site = resolve(dirname(fileURLToPath(import.meta.url)), "..")
  const content = join(site, "content"), record = join(site, "notes-on-site.json")
  const result = plan(resolve(vault), content, existsSync(record) ? JSON.parse(readFileSync(record, "utf8")) : {})
  const list = (title, items) => items.length && console.log(`\n${title}\n${items.map((i) => `  - ${i}`).join("\n")}`)
  list("New on the website:", result.added)
  list("Changed since last time (read these again):", result.changed)
  list("Taken off the website (older versions stay in the repository's history):", result.removed)
  list("Not sure:", result.unsure)
  list("Look at these:", result.warnings)
  list("PROBLEMS, nothing is copied until they are fixed:", result.problems)
  if (![result.added, result.changed, result.removed].some((l) => l.length)) console.log("\nNo notes to add, change or take off.")
  if (result.problems.length) process.exit(1)
  if (process.argv.includes("--write")) {
    writeFileSync(record, `${JSON.stringify(write(result, content), null, 2)}\n`)
    console.log("\nCopied.")
  } else console.log("\nThis was only a preview. Add --write to copy.")
}
