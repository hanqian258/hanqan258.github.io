import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { plan, withoutPhotoData, write } from "../scripts/bring-notes.mjs"

function setup(files) {
  const root = mkdtempSync(join(tmpdir(), "notes-"))
  const vault = join(root, "vault"), content = join(root, "content")
  mkdirSync(content)
  const put = (path, text) => {
    mkdirSync(dirname(join(vault, path)), { recursive: true })
    writeFileSync(join(vault, path), text)
  }
  for (const [path, text] of Object.entries(files)) put(path, text)
  return { vault, content, put, read: (p) => readFileSync(join(content, p), "utf8") }
}
const note = (body, publish = "true", more = "") => `---\ntitle: "A"\n${more}publish: ${publish}\n---\n\n${body}\n`

test("only a clear 'publish: true' is copied", () => {
  const s = setup({
    "courses/yes.md": note("hello"),
    "courses/no.md": note("secret", "false"),
    "courses/maybe.md": note("secret", "yes"),
    "courses/quoted.md": note("secret", '"true"'),
    "courses/none.md": "no properties, publish: true",
    "courses/body.md": "---\ntitle: A\n---\n\npublish: true\n",
    "courses/nested.md": "---\ntitle: A\nx:\n  publish: true\n---\nsecret",
    "courses/twice.md": "---\ntitle: A\npublish: true\npublish: false\n---\nsecret",
    "templates/page.md": note("template"),
  })
  const r = plan(s.vault, s.content)
  assert.deepEqual([...r.out.keys()], ["courses/yes.md"])
  assert.equal(r.unsure.length, 3)
  assert.deepEqual(r.problems, [])
})

test("private properties and hidden comments are left out", () => {
  const s = setup({ "papers/a.md": note("open %%hidden one%% text <!-- hidden two -->", "true", 'status: read\npdf: "https://drive.google.com/x"\nweek: "w"\nauthors:\n  - "Ann"\n') })
  const r = plan(s.vault, s.content)
  assert.deepEqual(r.problems, [])
  write(r, s.content)
  const page = s.read("papers/a.md")
  assert.doesNotMatch(page, /hidden|drive|status|week/)
  assert.match(page, /authors:\n  - "Ann"/)
})

test("contact details, private links and unread papers stop the run", () => {
  for (const [path, body] of [
    ["courses/a.md", "write to ann@example.com"],
    ["courses/a.md", "call (555) 010-1234"],
    ["courses/a.md", "[here](https://drive.google.com/file/d/1)"],
    ["courses/a.md", "never closed %% secret"],
    ["courses/a.md", "[[scan.pdf]]"],
    ["courses/a.md", "![[missing.png]]"],
    ["courses/a.md", "![[b]]"],
    ["papers/a.md", "I have not read this"],
    ["other/a.md", "wrong folder"],
  ]) {
    const s = setup({ [path]: note(body), "courses/b.md": note("secret", "false") })
    const r = plan(s.vault, s.content)
    assert.ok(r.problems.length, body)
    assert.throws(() => write(r, s.content), /nothing was changed/)
    assert.equal(existsSync(join(s.content, path)), false)
  }
})

test("a DOI, an arXiv number and an equation are not phone numbers", () => {
  const s = setup({ "courses/a.md": note("https://doi.org/10.1038/s41534-019-0140-4 arXiv:2507.06587 $h = 6.626 \\times 10^{-34}$ 2026-12-29") })
  assert.deepEqual(plan(s.vault, s.content).problems, [])
})

test("links work between public notes and don't reveal private ones", () => {
  const s = setup({
    "courses/a.md": note("[[b|see B]] [[c]] [[2026-private-plan|my plan]] [plain](c.md) ![[pic.png|300]]"),
    "courses/b.md": note("b"),
    "courses/c.md": note("c", "false"),
    "courses/2026-private-plan.md": note("p", "false"),
    "attachments/pic.png": "picture",
    "attachments/other.png": "other picture",
  })
  const r = plan(s.vault, s.content)
  assert.deepEqual(r.problems, [])
  write(r, s.content)
  const page = s.read("courses/a.md")
  assert.match(page, /\[\[courses\/b\|see B\]\] c my plan plain !\[\[attachments\/pic\.png\|300\]\]/)
  assert.doesNotMatch(page, /2026-private-plan/)
  assert.equal(existsSync(join(s.content, "attachments/other.png")), false)
})

test("the second run: changed, edited on the site, and unpublished", () => {
  const s = setup({ "courses/a.md": note("one"), "courses/b.md": note("two") })
  const record = write(plan(s.vault, s.content), s.content)
  let r = plan(s.vault, s.content, record)
  assert.deepEqual([r.added, r.changed, r.removed], [[], [], []])

  s.put("courses/a.md", note("one, changed"))
  s.put("courses/b.md", note("two", "false"))
  r = plan(s.vault, s.content, record)
  assert.deepEqual([r.changed, r.removed], [["courses/a.md"], ["courses/b.md"]])
  const next = write(r, s.content)
  assert.equal(existsSync(join(s.content, "courses/b.md")), false)

  writeFileSync(join(s.content, "courses/a.md"), "edited here")
  assert.match(plan(s.vault, s.content, next).problems[0], /edited on the website/)
})

test("a note can't replace one of the site's own pages", () => {
  const s = setup({ "website/other.md": note("x"), "experiences/mine.md": note("new"), "courses/index.md": note("new") })
  mkdirSync(join(s.content, "experiences"))
  writeFileSync(join(s.content, "experiences/mine.md"), "own page")
  assert.equal(plan(s.vault, s.content).problems.length, 3)
})

test("a page made in Obsidian gets its file name as title", () => {
  const s = setup({
    "courses/Fall 2026 Courses & Thoughts.md": "---\npublish: true\n---\nThis semester",
    "courses/Empty title.md": '---\ntitle: ""\npublish: true\n---\ntext',
    "courses/New page.md": "No properties yet",
  })
  const r = plan(s.vault, s.content)
  assert.deepEqual(r.problems, [])
  write(r, s.content)
  assert.match(s.read("courses/Fall 2026 Courses & Thoughts.md"), /^---\ntitle: "Fall 2026 Courses & Thoughts"\npublish: true\ndate: \d{4}-\d\d-\d\d\ncssclasses: \[undated\]\n---\n/)
  assert.equal(s.read("courses/Empty title.md").match(/title:/g).length, 1)
  assert.equal(existsSync(join(s.content, "courses/New page.md")), false)
})

test("photos lose their place and other data, but keep the orientation", () => {
  const exif = Buffer.concat([Buffer.from("Exif\0\0II*\0", "latin1"), Buffer.from([8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]), Buffer.from("GPS 37.87")])
  const segment = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, 0, body.length + 2]), body])
  const picture = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe1, exif), segment(0xfe, Buffer.from("comment")), segment(0xdb, Buffer.from("table")), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]), Buffer.from("GPS second")])
  const clean = withoutPhotoData(picture)
  assert.doesNotMatch(clean.toString("latin1"), /GPS|comment/)
  assert.match(clean.toString("latin1"), /table/)
  assert.equal(clean[31], 6)
})

test("the website folder holds the home page, about page and section pages", () => {
  const s = setup({
    "website/home.md": note("**[[website/courses|Courses]]** [[website/about|me]] [[projects/x|X]]"),
    "website/about.md": note("me"),
    "website/courses.md": note("intro"),
    "projects/x.md": note("back [[website/home|home]]"),
  })
  const r = plan(s.vault, s.content)
  assert.deepEqual(r.problems, [])
  const record = write(r, s.content)
  assert.deepEqual(Object.keys(record).sort(), ["about.md", "courses/index.md", "index.md", "projects/x.md"])
  assert.match(s.read("index.md"), /cssclasses: \[home\][\s\S]*\*\*\[\[courses\/index\|Courses\]\]\*\* \[\[about\|me\]\] \[\[projects\/x\|X\]\]/)
  assert.match(s.read("projects/x.md"), /\[\[index\|home\]\]/)

  s.put("website/home.md", note("oops", "false"))
  assert.match(plan(s.vault, s.content, record).problems[0], /needs its home page/)
})

test("a page without a date keeps the day it first went online", () => {
  const s = setup({ "courses/a.md": note("one", "true", "date:\n") })
  const record = write(plan(s.vault, s.content, {}, "2026-12-30"), s.content)
  const later = plan(s.vault, s.content, record, "2027-02-01")
  assert.deepEqual(later.changed, [])
  assert.equal(s.read("courses/a.md").match(/date:.*/g).join(), "date: 2026-12-30")
})
