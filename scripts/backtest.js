import { readFileSync } from "node:fs";
const data = JSON.parse(
  readFileSync(new URL("../data/nfl-2026.json", import.meta.url)),
);
let examples = 0,
  three = 0,
  season = 0,
  last = 0;
for (const p of data.players) {
  const history = [];
  for (const g of p.games) {
    if (!Number.isFinite(g.ppr)) continue;
    if (history.length >= 3) {
      const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
      three += Math.abs(mean(history.slice(-3)) - g.ppr);
      season += Math.abs(mean(history) - g.ppr);
      last += Math.abs(history.at(-1) - g.ppr);
      examples++;
    }
    history.push(g.ppr);
  }
}
console.log({
  season: data.season,
  examples,
  meanAbsoluteErrorPpr: {
    previousThree: +(three / examples).toFixed(2),
    seasonToDate: +(season / examples).toFixed(2),
    previousGame: +(last / examples).toFixed(2),
  },
});
