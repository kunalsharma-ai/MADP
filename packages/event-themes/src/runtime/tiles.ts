import { blend } from './draw.js';
import { paintOf, sheet, type Palette } from './motifs.js';

/**
 * The shapes a dashboard's icons sit in. The icon itself stays the one people know, so a menu keeps its meaning;
 * the shape around it, its colours and the small drawing on its edge belong to the event.
 * Same language as motif-art.ts: a is the body, c the detail. The middle stays free for the icon.
 */
export const TILES = sheet(`
plain|a R(3,3,94,94,26)
bauble|c R(40,-2,20,14,4)|a O(50,54,45)|-3c/70 M8 44Q50 62 92 44
burst|a S(50,50,52,40,12)
balloon|-3c M50 90Q44 98 52 104|a P(42,96,58,96,50,84)|a E(50,46,46,46)
gift|c M50 12Q24 -10 20 6Q22 18 50 14Z M50 12Q76 -10 80 6Q78 18 50 14Z|a R(5,12,90,86,14)|c/85 R(5,20,90,7,0)
star8|a S(50,50,54,42,8)|-2c/80 O(50,50,39)
star6|a S(50,50,55,38,6)
diya|c M50 -10Q64 4 50 16Q36 4 50 -10Z|a M1 28Q50 14 99 28Q98 98 50 98Q2 98 1 28Z|-3c/80 M5 34Q50 22 95 34
coin|a O(50,50,48)|-3c/85 O(50,50,42)
lotus|c F(50,46,8,54,36,22)|a F(50,50,8,52,40)|a O(50,50,39)
sun|c S(50,50,53,41,16)|a O(50,50,41)
splat|a M50 3Q62 10 66 13Q82 1 88 17Q86 29 92 37Q104 48 94 58Q86 66 92 80Q90 97 72 91Q62 86 56 96Q46 104 38 92Q30 86 18 92Q3 88 9 72Q14 62 4 54Q-5 42 8 33Q16 27 10 15Q17 0 34 11Q42 12 50 3Z|c O(98,20,5) O(4,96,5) O(97,95,4)
shield|a M50 0L94 13V48Q93 83 50 100Q7 83 6 48V13Z|-2.5c/80 M50 8L87 19V48Q86 77 50 92Q14 77 13 48V19Z
mirror|c D(50,50,45,6,14)|a O(50,50,42)
flower|a D(50,50,29,23,6) O(50,50,36)
flame|a M50 -4Q74 18 86 42Q100 74 76 92Q50 106 24 92Q0 74 14 42Q24 50 28 38Q36 18 50 -4Z
rosette|c P(28,70,18,106,36,97,46,106,52,76) P(72,70,82,106,64,97,54,106,48,76)|a S(50,48,48,41,14)
feather|-4c M50 92V108|a M50 -2Q96 22 93 58Q88 96 50 98Q12 96 7 58Q4 22 50 -2Z|-2c/60 L(50,84,50,98)
drop|a M50 -4Q94 42 93 62Q88 99 50 99Q12 99 7 62Q6 42 50 -4Z
arch|a M6 98V46Q6 20 50 -2Q94 20 94 46V98Z|-2.5c/80 M14 98V48Q14 27 50 8Q86 27 86 48V98
lantern|c R(36,-5,28,10,3) R(36,95,28,10,3)|a M26 4H74Q100 22 100 50Q100 78 74 96H26Q0 78 0 50Q0 22 26 4Z|-2c/50 M22 8Q8 50 22 92 M78 8Q92 50 78 92
egg|a M50 -2Q90 20 92 60Q88 99 50 99Q12 99 8 60Q10 20 50 -2Z|-3c/80 L(14,82,26,88,38,82,50,88,62,82,74,88,86,82)
mask|c F(88,14,3,34,14,50)|a M3 20Q28 6 50 18Q72 6 97 20Q104 64 80 86Q62 96 50 84Q38 96 20 86Q-4 64 3 20Z
leaf|a M97 3Q102 60 80 82Q50 106 20 82Q-2 56 12 30Q36 1 97 3Z|-4c/90 L(20,82,4,99)
pouch|a P(28,14,18,-3,36,5,50,-5,64,5,82,-3,72,14)|a M30 20Q0 48 7 80Q16 99 50 99Q84 99 93 80Q100 48 70 20Z|c R(26,12,48,8,4)
strip|a R(12,-4,76,106,8)|c O(50,4,4)
clover|-6a M52 74Q52 94 64 104|a O(50,28,27) O(27,58,27) O(73,58,27) O(50,50,30)
pumpkin|n R(44,-6,12,18,4)|a E(28,54,26,42) E(72,54,26,42) E(50,54,34,44)
heart|a H(50,53,56)
wheel|a O(50,50,49)|-2.5c/90 O(50,50,42)|c D(50,50,42,2.6,24)
globe|a O(50,50,47)|-2.5c/80 E(50,50,58,14)|a O(50,50,37)
cross|a R(21,0,58,100,16) R(0,21,100,58,16)
cloud|a O(26,60,26) O(74,60,26) O(48,40,36) R(14,52,72,36,18)
disc|a O(50,50,49)|-1.5c/70 O(50,50,44) O(50,50,39)
gear|a R(41,-3,18,106,5) R(-3,41,106,18,5) P(11,24,24,11,89,76,76,89) P(76,11,89,24,24,89,11,76) O(50,50,43)
hex|a P(50,-2,95,24,95,76,50,102,5,76,5,24)|-2.5c/70 P(50,7,87,29,87,71,50,93,13,71,13,29)
page|a M10 -2H70L92 20V102H10Z|c P(70,-2,92,20,70,20)
`);

/** A tile as an SVG string: the body runs from a lighter to the full fill, so a white icon always reads on it. */
export function tileSvg(name: string, fill: string, detail: string): string {
  const pal: Palette = [fill, fill, detail, detail];
  const body = (TILES.get(name) ?? TILES.get('plain')!)
    .map((s) => {
      const colour = s.paint === 'a' ? 'url(#g)' : paintOf(s.paint, pal);
      return `<path ${s.line ? `fill="none" stroke="${colour}" stroke-width="${s.line}" stroke-linecap="round"` : `fill="${colour}"`}${s.alpha < 1 ? ` opacity="${s.alpha}"` : ''} d="${s.d}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -8 112 116"><defs><linearGradient id="g" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="${blend(fill, '#ffffff', 0.16)}"/><stop offset=".7" stop-color="${fill}"/></linearGradient></defs>${body}</svg>`;
}
