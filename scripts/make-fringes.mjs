// Draws the home page picture: light from two slits, computed from the sum of two circular waves.
// Each dot's size is the time-averaged intensity at that point.  Run: node scripts/make-fringes.mjs
import { writeFileSync } from "node:fs"
const W = 1200, H = 420, step = 12, wavelength = 30, gap = 132, slitX = 70
const k = (2 * Math.PI) / wavelength
let path = ""
for (let y = step / 2; y < H; y += step)
  for (let x = slitX + 24; x < W; x += step) {
    const r1 = Math.hypot(x - slitX, y - (H - gap) / 2), r2 = Math.hypot(x - slitX, y - (H + gap) / 2)
    const a = 1 / Math.sqrt(r1), b = 1 / Math.sqrt(r2)
    const intensity = (a * a + b * b + 2 * a * b * Math.cos(k * (r1 - r2))) / (a + b) ** 2
    const r = +(intensity * step * 0.47).toFixed(1)
    if (r >= 0.4) path += `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
  }
const top = (H - gap) / 2, bottom = (H + gap) / 2, slit = 11
path += `M${slitX - 4} 0h8v${top - slit}h-8zM${slitX - 4} ${top + slit}h8v${gap - 2 * slit}h-8zM${slitX - 4} ${bottom + slit}h8v${H - bottom - slit}h-8z`
for (let x = 6; x < slitX - 10; x += wavelength / 1.5) path += `M${x} 0h3v${H}h-3z`
path = path.replace(/\d+\.\d{2,}/g, (n) => String(+(+n).toFixed(1)))
writeFileSync(new URL("../quartz/static/fringes.svg", import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><path d="${path}"/></svg>`)
