import { randomInt } from "node:crypto";

// Readable recovery keys: two adjectives, a football position and four digits,
// e.g. "swift-golden-linebacker-4821". 256 × 255 × 32 × 10,000 ≈ 2^34
// combinations; failed attempts are also limited per address in server.js.
export const ADJECTIVES = `
able agile alert amber ample apt ardent atomic avid azure blazing bold brave
breezy bright brisk broad calm candid canny cheery chief chill civic classic
clean clear clever close clutch cobalt cool cosmic cozy crafty crimson crisp
curious daring dashing deft devoted driven dusky dynamic eager early earnest
easy electric elite emerald epic even exact fabled fair faithful famous fancy
fast fearless fervent fiery fine firm first fit fleet flying fond frank free
fresh friendly frosty full gallant gentle giant gifted glad gleaming global
glowing golden good grand grateful great green gritty gutsy hardy hearty
heroic honest hopeful humble icy ideal indigo iron ivory jade jaunty jolly
jovial joyful jumbo keen kind kinetic large lasting lavish leafy lemon light
limber lively lofty loud loyal lucid lucky lunar magic major marble mellow
merry mighty mint misty modern modest mossy mystic nifty nimble noble north
novel oaken ocean olive open optimal orange patient peak peppy perfect pine
plucky plush polar polished prime proper proud prudent punchy pure quick quiet
quirky radiant rapid rare ready regal robust rocky rowdy royal ruby rugged
rustic sage sandy savvy scarlet secure serene sharp shining silent silver
simple sincere sleek slick smart smooth snappy snowy solar solid sonic speedy
spirited spry stable stark steady steel stellar sterling stoic stormy stout
strong sturdy subtle sunny super supreme sure swift tactful tall thrifty tidy
timely topaz tough tranquil true trusty turbo twin ultra upbeat urban valiant
vast velvet vibrant violet vital vivid warm west whole wild wily windy wise
witty worthy young zany zealous zesty
`.trim().split(/\s+/);

export const POSITIONS = `
quarterback halfback fullback tailback runningback receiver flanker slotback
tightend wideout lineman tackle guard center snapper linebacker cornerback
safety nickelback dimeback defender rusher endrusher nosetackle kicker punter
holder returner gunner blocker captain coach
`.trim().split(/\s+/);

const pick = (list) => list[randomInt(list.length)];

export function recoveryKey() {
  let first = pick(ADJECTIVES), second = pick(ADJECTIVES);
  while (second === first) second = pick(ADJECTIVES);
  const digits = String(randomInt(10000)).padStart(4, "0");
  return `${first}-${second}-${pick(POSITIONS)}-${digits}`;
}

// Accept any case and spaces or underscores in place of hyphens. Older keys
// are lowercase hex, which this leaves unchanged.
export const normalizeKey = (code) =>
  code.trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
