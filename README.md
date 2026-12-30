# Kelly Chang's website

The source of Kelly's website. Its address follows the repository's name: `hanqian258.github.io` is served at https://hanqian258.github.io, and any other name at `https://hanqian258.github.io/<name>/`. **Everything in this repository is public,** including older versions of each file.

**Edit every page in Obsidian, not here.** All of `content/` is copied from Kelly's private vault, and an edit made here stops the next update.

| In the vault | On the website |
| --- | --- |
| `website/home.md`, `website/about.md` | Home and About me |
| `website/courses.md`, `experiences.md`, `papers.md`, `projects.md`, `thinking-logs.md` | The text at the top of each section |
| `courses/`, `experiences/`, `papers/`, `projects/`, `thinking-logs/`, `weeks/` | The pages of each section |

| Here | What |
| --- | --- |
| `notes-on-site.json` | What was copied, so that changes are noticed |
| `quartz.config.yaml`, `quartz/` | Name, colors, fonts, the home page picture and the links at the bottom |

On the home page, the first paragraph is shown large and the first list in two columns.

## Put a note online

1. In Obsidian, set the note's `publish` to `true`.
2. Run `node scripts/bring-notes.mjs <vault folder>`. It lists what is new, changed or taken off, and changes nothing.
3. Read each page it lists. Look for other people's names, unpublished lab results, graded work, and figures or long quotes from papers. The script can't recognize those.
4. Run it again with `--write`, then commit and push to `main`. The site updates by itself.

Photos lose their hidden data, such as the place where they were taken.

The script stops on an email address, phone number, private link, missing picture, or paper that isn't marked as read.

To take a note offline, set `publish` back to `false` and do the same. Its old text stays in this repository's history.

## Add the Substack

Add `Substack: https://NAME.substack.com` under the footer's `links` in `quartz.config.yaml`, and a line to `website/home.md` in the vault.

## How it works

[Quartz](https://quartz.jzhao.xyz) turns the Markdown pages into a website, and GitHub Pages hosts it. The version is pinned in `.github/workflows/deploy.yml`.
