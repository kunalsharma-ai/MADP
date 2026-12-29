import { blend, dot, glow, rgba, rnd, TAU, wrap, type Stage, canvas, drawShapes } from './draw.js';
import { sheet, type Palette } from './motifs.js';

/**
 * Buildings and trees the scenes stand on, in the drawing language of motif-art.ts, foot at y 100.
 * a is the wall, b the shade, c the lit windows, d the light edge.
 */
export const LANDMARKS = sheet(`
tower|a R(30,8,40,92,1)|c R(37,16,7,6,0) R(50,16,7,6,0) R(37,30,7,6,0) R(50,44,7,6,0) R(37,58,7,6,0) R(50,58,7,6,0) R(37,74,7,6,0)
block|b R(12,38,76,62,1)|c R(20,46,9,7,0) R(38,46,9,7,0) R(56,46,9,7,0) R(20,62,9,7,0) R(56,62,9,7,0) R(72,62,9,7,0) R(38,78,9,7,0)
spire|a P(36,100,40,30,48,20,50,-6,52,20,60,30,64,100)|c R(46,40,8,5,0) R(46,54,8,5,0) R(46,68,8,5,0)
glass|a P(24,100,24,24,76,8,76,100)|-1.5c L(24,40,76,28) L(24,58,76,48) L(24,76,76,68) L(50,16,50,100)
cottage|a P(8,52,50,20,92,52)|b R(16,50,68,50,0)|c R(28,62,14,14,1) R(60,62,14,14,1)|a R(45,72,12,28,1) R(68,22,9,22,0)
hut|a P(4,58,50,18,96,58)|b R(18,56,64,44,0)|c R(42,68,16,32,7)
temple|a P(50,-6,56,8,64,34,70,60,74,100,26,100,30,60,36,34,44,8)|b P(16,46,20,64,24,100,6,100,10,64) P(84,46,90,64,94,100,76,100,80,64)|-2d L(34,40,66,40) L(31,56,69,56) L(28,74,72,74)|c R(43,78,14,22,6)|-2c L(50,-6,50,-16)|c P(50,-18,64,-13,50,-8)
goldtemple|c M30 40Q28 24 50 14Q72 24 70 40Z|c R(48,4,4,12,1)|c R(20,40,60,28,1)|a R(10,68,80,32,1)|b R(26,48,8,20,4) R(46,48,8,20,4) R(66,48,8,20,4)|c R(20,76,9,24,4) R(45,76,10,24,4) R(71,76,9,24,4) M18 40Q18 32 25 30Q32 32 32 40Z M68 40Q68 32 75 30Q82 32 82 40Z
dome|a M20 56Q14 28 50 12Q86 28 80 56Z|a R(18,54,64,46,0)|c R(48,-2,4,14,1)|c M42 100V80Q42 70 50 66Q58 70 58 80V100Z|b R(22,60,56,4,0)
minaret|b R(42,18,16,82,1) R(37,34,26,5,1) R(38,62,24,4,1)|a M40 18Q40 6 50 -4Q60 6 60 18Z|c R(47,44,6,10,3)
pagoda|a P(6,40,18,30,82,30,94,40) P(2,68,16,56,84,56,98,68) P(20,14,50,-2,80,14)|b R(26,14,48,17,0) R(22,40,56,17,0) R(18,68,64,32,0)|c R(42,44,16,10,1) R(42,78,16,22,1)|-2c L(50,-2,50,-14)
hanok|a M0 52Q18 48 28 32H72Q82 48 100 52L96 58H4Z|b R(12,58,76,42,0)|c R(22,66,14,20,0) R(43,66,14,34,0) R(64,66,14,20,0)
torii|r R(18,24,8,76,1) R(74,24,8,76,1) R(14,38,72,6,1)|r M4 14Q50 24 96 14L94 24Q50 32 6 24Z
thaitemple|c P(50,-14,53,14,47,14)|a P(50,8,74,42,26,42) P(50,24,90,64,10,64)|b R(20,64,60,36,0)|c R(28,72,8,28,3) R(46,70,8,30,3) R(64,72,8,28,3)|-2c L(50,8,90,64) L(50,8,10,64)
gateway|a R(4,30,92,16,1) R(16,18,68,14,1)|a R(4,44,16,56,0) R(80,44,16,56,0) R(32,44,8,56,0) R(60,44,8,56,0)|-2d L(4,46,96,46)
indiagate|a R(16,14,68,18,1) R(22,4,56,11,1)|a M16 32H84V100H64V62Q64 44 50 44Q36 44 36 62V100H16Z|d/60 R(16,30,68,3,0)|c R(46,0,8,5,1)
redfort|a R(0,52,100,48,0)|b R(30,30,14,70,0) R(56,30,14,70,0)|a M28 30Q28 20 37 16Q46 20 46 30Z M54 30Q54 20 63 16Q72 20 72 30Z|c M44 100V74Q50 60 56 74V100Z|a P(0,52,4,44,8,52) P(12,52,16,44,20,52) P(80,52,84,44,88,52) P(92,52,96,44,100,52)|d R(44,44,12,6,3)
liberty|a R(34,72,32,28,1) R(28,92,44,8,0)|c/90 M42 72Q38 50 42 34H56Q62 52 58 72Z|c/90 O(49,26,8)|-6c L(56,38,66,8)|c P(60,-2,72,-2,68,10,64,10) P(38,18,42,8,46,16,49,6,52,16,56,8,60,18)|o M66 -14Q74 -6 66 -2Q58 -6 66 -14Z
castle|a R(14,44,72,56,0) R(4,24,20,76,0) R(76,24,20,76,0)|a P(2,24,14,4,26,24) P(74,24,86,4,98,24)|b R(38,30,24,70,0) P(34,30,50,10,66,30)|c R(10,36,7,11,3) R(82,36,7,11,3) R(46,44,8,12,4) M42 100V80Q50 70 58 80V100Z
campus|a P(20,40,50,20,80,40)|b R(4,52,92,48,0) R(22,40,56,60,0)|c R(28,48,6,40,0) R(40,48,6,40,0) R(54,48,6,40,0) R(66,48,6,40,0) R(8,62,8,12,0) R(84,62,8,12,0)|a R(47,2,6,20,0)|r P(53,2,68,6,53,10)
parthenon|a P(4,34,50,12,96,34) R(6,34,88,8,0) R(2,92,96,8,0)|b R(10,42,9,50,0) R(26,42,9,50,0) R(42,42,9,50,0) R(58,42,9,50,0) R(74,42,9,50,0) R(84,42,7,50,0)
colosseum|a M4 100V46Q50 28 96 40V100Z|b M10 100V84Q14 76 18 84V100Z M26 100V82Q30 74 34 82V100Z M42 100V81Q46 73 50 81V100Z M58 100V81Q62 73 66 81V100Z M74 100V82Q78 74 82 82V100Z M10 72V60Q14 53 18 60V72Z M26 70V56Q30 49 34 56V70Z M42 69V54Q46 47 50 54V69Z M58 69V54Q62 47 66 54V69Z M74 70V55Q78 48 82 55V70Z
pyramid|a P(50,20,108,100,-8,100)|b P(50,20,108,100,60,100)
steppyramid|a P(0,100,8,86,92,86,100,100) P(12,84,20,70,80,70,88,84) P(24,68,32,54,68,54,76,68)|a R(38,36,24,18,0)|b R(44,54,12,46,0)|c R(46,40,8,14,0)
eiffel|a M46 0H54L58 44L70 100H58Q50 74 42 100H30L42 44Z|d/60 R(38,44,24,4,0) R(33,68,34,4,0)|-1.5d L(44,30,56,40) L(56,30,44,40)
burj|a P(48,-20,52,-20,56,30,62,30,62,56,70,56,70,100,30,100,30,72,38,72,38,42,44,42)|-1.5c L(50,-10,50,100)
sail|a M34 100Q28 34 62 6Q86 60 70 100Z|-1.5c L(46,34,70,34) L(38,58,76,58) L(35,80,74,80)
twintowers|a P(28,-10,33,20,40,30,42,100,14,100,16,30,23,20) P(72,-10,77,20,84,30,86,100,58,100,60,30,67,20)|b R(40,50,20,5,0)|-1.5c L(18,40,38,40) L(17,58,40,58) L(62,40,82,40) L(60,58,83,58) L(16,78,40,78) L(60,78,85,78)
marina|a R(8,30,16,70,1) R(42,30,16,70,1) R(76,30,16,70,1)|c M0 30Q50 14 104 26L98 32H4Z|-1.5c L(12,46,20,46) L(12,62,20,62) L(46,46,54,46) L(46,62,54,62) L(80,46,88,46) L(80,62,88,62)
watertower|b P(44,100,47,46,53,46,56,100)|c O(50,32,20)|-3a M30 32H70 M33 22H67 M33 42H67|b R(49,0,2,14,0)
harbourbridge|-5a M0 70Q50 -10 100 70|-3a L(0,74,100,74) L(14,52,14,74) L(28,38,28,74) L(42,31,42,74) L(58,31,58,74) L(72,38,72,74) L(86,52,86,74)|a R(0,58,8,42,0) R(92,58,8,42,0)
operahouse|d M2 100Q14 62 40 52Q38 84 24 100Z M24 100Q34 50 66 38Q64 80 48 100Z M52 100Q62 60 92 52Q90 84 76 100Z|b R(0,94,100,6,0)
windmill|b P(38,40,62,40,70,100,30,100)|a M36 40Q50 20 64 40Z|c R(45,62,10,12,1)
factory|b P(4,100,4,58,28,44,28,58,52,44,52,58,76,44,76,100)|a R(80,14,12,86,0)|c R(12,72,10,8,0) R(32,72,10,8,0) R(52,72,10,8,0)
hospital|b R(10,34,80,66,2)|a R(34,14,32,22,2)|w R(47,17,6,16,0) R(42,22,16,6,0)|c R(18,44,10,9,1) R(38,44,10,9,1) R(56,44,10,9,1) R(74,44,8,9,1) R(18,62,10,9,1) R(74,62,8,9,1) R(42,74,16,26,1)
bank|a P(4,36,50,8,96,36) R(4,90,92,10,0)|b R(12,38,12,52,0) R(34,38,12,52,0) R(56,38,12,52,0) R(76,38,12,52,0)|c O(50,26,6)
shopfront|b R(6,38,88,62,1)|a P(4,22,96,22,100,42,0,42)|c R(14,52,30,30,1) R(66,52,20,48,1)|d/60 P(18,22,32,22,32,42,16,42) P(48,22,62,22,64,42,48,42) P(78,22,92,22,96,42,80,42)
greenhouse|b/80 P(8,50,50,24,92,50,92,100,8,100)|-2d L(50,24,50,100) L(8,50,92,50) L(29,38,29,100) L(71,38,71,100)
shelf|b R(2,6,96,94,1)|a R(8,14,8,24,0) R(26,12,7,26,0) R(44,16,10,22,0) R(66,12,8,26,0) R(10,48,10,24,0) R(36,46,8,26,0) R(58,50,10,22,0) R(78,46,8,26,0)|c R(17,18,8,20,0) R(35,16,8,22,0) R(56,18,8,20,0) R(76,14,9,24,0) R(22,50,8,22,0) R(46,52,9,20,0) R(70,50,7,22,0)|d R(2,38,96,4,0) R(2,72,96,4,0)
rack|b R(22,6,56,94,2)|-1.5d L(28,20,72,20) L(28,34,72,34) L(28,48,72,48) L(28,62,72,62) L(28,76,72,76)|c O(32,27,2) O(38,27,2) O(32,41,2) O(38,55,2) O(32,69,2) O(38,69,2) O(32,83,2)
desk|a R(4,66,92,7,1) R(10,72,6,28,0) R(84,72,6,28,0)|b R(32,30,38,28,2) R(47,58,8,8,0)|c R(36,34,30,20,1)
flasks|a R(0,84,100,16,0)|c/80 P(22,40,30,40,30,56,42,84,10,84,22,56)|b/90 R(56,36,12,48,5)|d/80 O(82,70,14)|a R(79,46,6,14,0)
frame|c R(12,20,76,56,1)|b R(18,26,64,44,0)|d/60 P(22,68,42,40,56,58,64,48,78,68)
tentland|a P(50,30,98,100,2,100)|c/80 P(50,52,64,100,36,100)|-2d L(50,30,50,14)|r P(50,14,64,19,50,24)
bigtop|a P(50,12,96,54,4,54)|b R(12,54,76,46,0)|d/50 P(50,12,64,54,36,54) R(36,54,28,46,0)|r P(50,-2,66,4,50,10)
curtain|r/85 M0 -60H34Q30 40 10 100H0Z M66 -60H100V100H90Q70 40 66 -60Z|a R(0,92,100,8,0)
stand|b P(0,100,0,58,100,40,100,100)|-2d/60 L(0,70,100,54) L(0,82,100,70)|a R(84,0,4,42,0) R(76,-4,20,10,1)|c D(86,1,0,0,0) O(80,1,2.4) O(86,1,2.4) O(92,1,2.4)
cross|a R(43,48,14,52,2) R(28,60,44,12,2)
grave|b M26 100V62Q26 42 50 42Q74 42 74 62V100Z
altar|a R(2,78,96,22,0) R(16,58,68,22,0) R(30,38,40,22,0)|o O(12,74,5) O(24,55,5) O(76,55,5) O(88,74,5) O(36,35,5) O(64,35,5)|c R(46,20,8,18,1)
gravestones|b M8 100V72Q8 60 20 60Q32 60 32 72V100Z M44 100V78Q44 68 54 68Q64 68 64 78V100Z M74 100V66Q74 56 84 56Q94 56 94 66V100Z
bridgetower|a R(22,4,9,96,0) R(69,4,9,96,0) R(22,18,56,6,0) R(22,46,56,6,0)|b R(-10,72,120,7,0)|-2d M-10 60Q18 40 26 6 M74 6Q82 40 110 60
minehead|a P(30,100,46,20,54,20,70,100,62,100,50,40,38,100)|-3d O(50,18,11)
pinetree|a P(50,8,72,42,28,42) P(50,28,82,68,18,68) P(50,50,90,92,10,92)|b R(45,90,10,10,0)
roundtree|a O(50,38,30) O(28,54,20) O(72,54,20)|b R(45,62,10,38,0)
fruittree|a O(50,38,30) O(28,54,20) O(72,54,20)|b R(45,62,10,38,0)|c O(38,30,4) O(60,26,4) O(30,54,4) O(68,52,4) O(50,48,4)
palmtree|-6b M50 100Q56 60 48 34|a M48 34Q20 8 4 32Q30 24 48 36Z M48 34Q78 4 96 30Q70 24 48 36Z M48 34Q34 -2 14 8Q36 14 48 36Z M48 34Q62 -4 84 8Q60 12 48 36Z M48 34Q30 38 20 60Q36 42 50 36Z M48 34Q72 38 78 60Q62 42 48 36Z
acacia|-6b M50 100Q48 70 40 50 M50 78Q58 60 66 48|a E(50,40,46,12) E(38,30,28,9)
baretree|-5b L(50,100,50,44) L(50,64,28,38) L(50,56,74,30) L(50,44,40,16) L(50,44,62,14)
bamboostalk|-7a L(34,100,34,-20)|-5b L(60,100,60,-10)|-2d L(30,76,38,76) L(30,50,38,50) L(30,24,38,24) L(57,64,63,64) L(57,34,63,34)|a M36 40Q60 34 66 14Q42 20 36 40Z M62 60Q84 54 90 36Q68 42 62 60Z
poplar|a E(50,46,14,46)|b R(47,88,6,12,0)
saguaro|a R(42,30,16,70,8) R(20,48,11,26,5) R(22,64,24,9,4) R(70,42,11,24,5) R(54,58,24,9,4)
boatland|b M10 80H90Q82 100 68 100H30Q16 100 10 80Z|d M48 14Q78 50 74 76H48Z M42 26Q22 56 20 76H42Z
coralrock|a M10 100Q14 60 26 74Q30 40 42 70Q50 30 58 68Q72 44 74 76Q88 64 92 100Z|-4c L(30,70,24,46) L(58,66,64,40)
rocket2|w M50 6Q66 28 62 76H38Q34 28 50 6Z|r P(38,58,24,86,38,78) P(62,58,76,86,62,78)|b R(70,10,8,90,0) R(62,30,10,4,0) R(62,56,10,4,0)|c O(50,36,6)
lander|c P(30,60,70,60,76,82,24,82)|b R(36,40,28,20,4)|-4b L(28,82,16,100) L(72,82,84,100)|-3d L(50,40,50,26)
chessking|a P(30,92,40,50,60,50,70,92) R(24,90,52,10,2) P(34,50,28,28,72,28,66,50) R(46,6,8,22,0) R(40,12,20,7,0)
chessrook|b P(32,92,38,50,62,50,68,92) R(26,90,48,10,2) P(28,24,38,24,38,32,45,32,45,24,55,24,55,32,62,32,62,24,72,24,68,50,32,50)
colosscolumn|a R(40,24,20,70,0) R(32,16,36,9,1) R(32,92,36,8,1)|-1.5d L(46,26,46,92) L(54,26,54,92)
beaconland|d P(40,100,44,34,56,34,60,100)|r P(42.6,56,57.4,56,58.4,72,41.6,72)|a R(42,20,16,15,1) P(40,20,50,10,60,20)|c R(45,23,10,9,0)
garagecar|a M4 82Q6 66 26 64L38 46H66L80 64Q96 66 96 82Z|c P(34,62,42,50,52,50,52,62) P(56,62,56,50,64,50,72,62)|b O(26,84,11) O(76,84,11)
mortarjar|b R(2,14,96,6,0) R(2,52,96,6,0) R(2,90,96,10,0)|c/80 R(10,26,14,26,4) R(44,28,16,24,4) R(78,24,12,28,4) R(24,64,14,26,4) R(62,62,16,28,4)|a R(27,30,12,22,3) R(64,32,10,20,3) R(8,66,12,24,3) R(44,66,12,24,3) R(82,64,10,26,3)
`);

type Place = [name: string, at: number, size: number];
type Base =
  | 'none'
  | 'flat'
  | 'hills'
  | 'peaks'
  | 'snow'
  | 'dunes'
  | 'water'
  | 'rows'
  | 'floor'
  | 'soil'
  | 'sea'
  | 'city'
  | 'cloud'
  | 'lava';
/** base ground, landmarks `name@where*size` (where 0-100 across, size as share of the scene's height), extra field motif. */
const L = (base: Base, places = '', extra?: string): { base: Base; places: Place[]; extra?: string } => ({
  base,
  places: places
    ? places.split(' ').map((p) => {
        const [name, rest] = p.split('@') as [string, string];
        const [at, size] = rest.split('*');
        return [name, Number(at), Number(size ?? 40) / 100] as Place;
      })
    : [],
  ...(extra ? { extra } : {}),
});

/** Where each scene stands. */
export const LANDS: Record<string, { base: Base; places: Place[]; extra?: string }> = {
  none: L('none'),
  backwater: L(
    'water',
    'palmtree@6*62 palmtree@14*48 hut@30*28 palmtree@44*54 palmtree@93*66 palmtree@99*50',
  ),
  bamboogrove: L(
    'flat',
    'bamboostalk@4*80 bamboostalk@12*64 bamboostalk@28*56 bamboostalk@46*68 bamboostalk@90*78 bamboostalk@97*86',
  ),
  bank: L('floor', 'bank@16*46 bank@52*40 tower@38*52 glass@94*60'),
  books: L('floor', 'shelf@7*62 shelf@22*62 shelf@37*62 shelf@52*62 shelf@67*62 shelf@82*62 shelf@97*62'),
  bridgeland: L('water', 'bridgetower@18*70 bridgetower@50*70 bridgetower@94*70'),
  burj: L('dunes', 'burj@52*84 tower@40*34 glass@60*38 spire@32*42 sail@92*52 tower@22*28 block@8*20'),
  campus: L('hills', 'campus@44*48 roundtree@14*34 roundtree@26*28 roundtree@94*38'),
  castle: L('hills', 'castle@46*56 pinetree@16*30 pinetree@24*24 pinetree@94*34'),
  chessboard: L('floor', 'chessrook@10*36 chessking@24*50 chessrook@50*34 chessking@94*46'),
  clouds: L('cloud'),
  coast: L('water', 'palmtree@5*60 beaconland@40*50 boatland@56*22 palmtree@95*62'),
  colosseum: L('flat', 'colosseum@42*44 poplar@16*42 poplar@21*36 poplar@92*46 poplar@97*38'),
  columns: L(
    'floor',
    'colosscolumn@5*78 colosscolumn@20*78 colosscolumn@35*78 colosscolumn@50*78 colosscolumn@97*78',
  ),
  datacentre: L('floor', 'rack@5*60 rack@15*60 rack@25*60 rack@35*60 rack@45*60 rack@55*60 rack@95*60'),
  desert: L('dunes', 'saguaro@12*34 saguaro@48*22 saguaro@95*38'),
  doha: L('water', 'sail@20*44 tower@30*50 spire@38*58 glass@46*46 burj@54*54 tower@92*44 spire@97*56'),
  domes: L('flat', 'dome@14*40 minaret@24*56 dome@42*46 minaret@54*62 dome@95*42 minaret@87*54'),
  dunesland: L('dunes', 'palmtree@10*38 palmtree@16*28 tentland@44*22 palmtree@95*42'),
  factory: L('flat', 'factory@14*40 factory@34*46 factory@54*38 factory@95*48'),
  fields: L('rows', 'hut@24*24 roundtree@40*30 roundtree@94*36'),
  fjord: L('snow', 'cottage@36*20 cottage@43*17 boatland@54*18'),
  forest: L(
    'hills',
    'pinetree@5*56 pinetree@13*46 pinetree@22*60 pinetree@32*44 pinetree@42*54 pinetree@52*40 pinetree@90*58 pinetree@97*66',
  ),
  fuji: L('snow', 'torii@42*30 pinetree@94*34'),
  gallery: L('floor', 'frame@12*40 frame@32*48 frame@52*38 frame@96*42'),
  garage: L('floor', 'garagecar@24*30 garagecar@50*26 shopfront@94*42'),
  garden: L('hills', 'fruittree@10*42 roundtree@30*30 fruittree@48*34 fruittree@95*46'),
  gate: L('flat', 'gateway@42*50 roundtree@16*32 roundtree@94*36'),
  goldentemple: L('water', 'goldtemple@44*48 dome@14*30 dome@95*32'),
  graves: L(
    'flat',
    'cross@6*20 cross@14*20 cross@22*20 cross@30*20 cross@38*20 cross@46*20 cross@54*20 cross@90*20 cross@97*20',
  ),
  graveyard: L('hills', 'gravestones@14*26 baretree@30*62 gravestones@46*24 baretree@95*56'),
  hanok: L('peaks', 'hanok@16*28 hanok@36*34 hanok@55*26 pinetree@95*40'),
  harbour: L('water', 'harbourbridge@20*46 operahouse@46*32 tower@92*42 glass@97*50'),
  hills: L('hills', 'roundtree@12*28 roundtree@19*22 roundtree@46*24 roundtree@95*32'),
  hospital: L('flat', 'hospital@28*46 block@48*32 roundtree@12*30 roundtree@95*34'),
  indiagate: L('flat', 'indiagate@44*56 roundtree@14*32 roundtree@24*26 roundtree@66*24 roundtree@95*34'),
  kasbah: L('dunes', 'block@14*32 minaret@26*56 dome@38*34 block@50*30 palmtree@95*50'),
  lab: L('floor', 'flasks@16*36 flasks@50*32 mortarjar@34*50 flasks@96*38'),
  lake: L('water', 'pinetree@6*40 pinetree@13*32 cottage@42*20 pinetree@94*42'),
  lavenderfield: L('rows', 'cottage@36*24 poplar@16*42 poplar@94*48', 'lavender'),
  liberty: L('water', 'liberty@42*66 tower@12*40 glass@19*50 spire@26*58 tower@92*46 glass@97*38'),
  marina: L('water', 'marina@42*50 tower@16*46 glass@23*56 spire@30*50 tower@95*48'),
  market: L('flat', 'bigtop@10*34 shopfront@28*34 bigtop@46*30 shopfront@95*36'),
  marsh: L('water', 'baretree@14*38 acacia@44*34 baretree@95*42', 'reed'),
  moonland: L('lava', 'lander@34*24 rocket2@52*50'),
  mountains: L('peaks', 'pinetree@8*30 pinetree@15*24 pinetree@46*26 pinetree@95*34'),
  mustard: L('rows', 'hut@34*24 roundtree@14*32 roundtree@95*36', 'mustard'),
  ocean: L('water', 'boatland@26*24 boatland@52*16'),
  office: L('floor', 'desk@14*38 desk@34*38 desk@54*38 desk@96*38'),
  ofrenda: L('floor', 'altar@34*48 altar@8*30 altar@96*34'),
  orchard: L('rows', 'fruittree@6*42 fruittree@18*36 fruittree@31*42 fruittree@44*34 fruittree@94*44'),
  pagoda: L('hills', 'pagoda@40*58 pagoda@16*36 torii@55*24 pinetree@95*36'),
  paris: L('flat', 'eiffel@42*76 cottage@16*26 block@26*24 block@56*24 cottage@95*30'),
  parthenon: L('hills', 'parthenon@42*42 poplar@16*40 poplar@22*32 poplar@95*44'),
  pharmacy: L('floor', 'mortarjar@10*54 mortarjar@28*54 mortarjar@46*54 mortarjar@96*54'),
  pines: L(
    'snow',
    'pinetree@4*52 pinetree@11*40 cottage@24*24 pinetree@34*46 cottage@46*20 pinetree@54*34 pinetree@91*50 pinetree@97*60',
  ),
  poppyfield: L('rows', 'roundtree@40*24 roundtree@95*30', 'poppy'),
  pyramid: L('hills', 'steppyramid@42*48 palmtree@14*42 saguaro@24*26 palmtree@95*46'),
  pyramids: L('dunes', 'pyramid@16*42 pyramid@38*58 pyramid@56*32 palmtree@95*44'),
  redfort: L('flat', 'redfort@40*52 redfort@10*32 roundtree@22*24 dome@95*40'),
  ricefields: L('rows', 'hut@20*24 palmtree@36*48 hut@48*20 palmtree@95*52', 'rice'),
  rio: L('peaks', 'boatland@36*22 palmtree@8*50 palmtree@52*38 palmtree@95*56'),
  river: L('water', 'hut@14*22 roundtree@24*30 temple@44*42 roundtree@95*34'),
  savanna: L('flat', 'acacia@14*42 acacia@38*30 hut@52*20 acacia@95*48'),
  seabed: L('sea', 'coralrock@10*30 coralrock@34*22 coralrock@52*28 coralrock@95*36', 'coral'),
  seaparted: L('sea', '', undefined),
  skyline: L('city'),
  snowmountains: L('snow', 'pinetree@14*24 pinetree@95*28'),
  soilcut: L('soil', '', 'sprout'),
  stadium: L('rows', 'stand@8*48 stand@24*48 stand@40*48 stand@56*48 stand@95*48'),
  stage: L('floor', 'curtain@6*64 curtain@97*64'),
  tablemountain: L('water', 'block@18*18 tower@26*24 cottage@34*16'),
  teagarden: L('rows', 'hut@36*22 roundtree@12*28 roundtree@95*32', 'tealeaf'),
  temple: L('hills', 'temple@38*62 temple@14*38 temple@54*34 roundtree@95*34'),
  tents: L('flat', 'bigtop@12*42 tentland@28*30 bigtop@44*48 bigtop@96*44'),
  thaitemple: L('hills', 'thaitemple@40*56 thaitemple@14*36 palmtree@54*42 palmtree@95*50'),
  twintowers: L('hills', 'twintowers@42*76 tower@18*38 glass@26*46 tower@57*36 palmtree@95*46'),
  village: L('hills', 'cottage@10*30 hut@21*26 cottage@33*34 roundtree@44*26 cottage@54*26 cottage@95*32'),
  watertowers: L('flat', 'watertower@18*48 watertower@30*62 watertower@42*52 dome@54*26 watertower@95*56'),
  wheat: L('rows', 'hut@38*22 windmill@14*40 roundtree@95*30', 'wheat'),
  windmills: L('rows', 'windmill@16*48 windmill@36*36 windmill@52*28 windmill@95*46', 'tulip'),
};

const kept = new Map<string, HTMLCanvasElement>();
/** Paints the ground and everything standing on it, once per size. Water and sails are left to moveLand. */
export function drawLand(s: Stage, name: string) {
  const land = LANDS[name];
  if (!land || land.base === 'none') return;
  const [w, h] = [Math.round(s.w), Math.round(s.h)];
  const key = `${name}|${w}x${h}|${s.dpr}|${s.pal.join('')}|${s.front}|${s.dark}`;
  let pic = kept.get(key);
  if (!pic) {
    if (kept.size > 6) kept.delete(kept.keys().next().value!);
    pic = canvas(w * s.dpr, h * s.dpr);
    const c = pic.getContext('2d')!;
    c.scale(s.dpr, s.dpr);
    still({ ...s, c, w, h }, name, land);
    kept.set(key, pic);
  }
  s.c.drawImage(pic, 0, 0, s.w, s.h);
}
/** The part of a landscape that moves, for the canvas that is drawn again and again. */
export function moveLand(s: Stage, name: string) {
  const land = LANDS[name];
  if (land) moving(s, land);
}

function still(s: Stage, name: string, land: (typeof LANDS)[string]) {
  const { c, w, h, pal } = s;
  // On the dark banner the land is a deep silhouette; behind a light page it is a pale one.
  const deep = s.dark ? blend(pal[1], '#0b1020', 0.55) : blend(pal[1], '#ffffff', 0.56);
  const mid = s.dark ? blend(pal[1], '#0b1020', 0.32) : blend(pal[1], '#ffffff', 0.46);
  const far = blend(s.dark ? pal[1] : blend(pal[1], '#ffffff', 0.72), s.dark ? pal[0] : pal[3], 0.3);
  const tones: Palette = [
    mid,
    deep,
    s.dark ? pal[2] : blend(pal[2], '#ffffff', 0.45),
    blend(pal[3], mid, 0.25),
  ];
  const ground = (y: number, amp: number, len: number, off: number, colour: string, rough = 0) => {
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w + 8; x += 8)
      c.lineTo(
        x,
        h * y - Math.sin(x / len + off) * h * amp - Math.sin(x / (len * 0.37) + off * 2) * h * amp * rough,
      );
    c.lineTo(w, h);
    c.fill();
  };
  const ridge = (y: number, tall: number, step: number, seed: number, colour: string, cap?: string) => {
    for (let i = -1; i * step < w + step; i++) {
      const [x, top] = [
        i * step + rnd(i + 9, seed) * step * 0.4,
        h * (y - tall * (0.6 + rnd(i + 9, seed + 1) * 0.6)),
      ];
      const half = step * (0.75 + rnd(i + 9, seed + 2) * 0.35);
      c.fillStyle = colour;
      c.beginPath();
      c.moveTo(x - half, h);
      c.lineTo(x, top);
      c.lineTo(x + half, h);
      c.fill();
      if (cap) {
        const drop = (h - top) * 0.3;
        c.fillStyle = cap;
        c.beginPath();
        c.moveTo(x, top);
        const k = half * 0.3;
        for (const [dx, dy] of [
          [k, 1],
          [k * 0.45, 0.72],
          [0, 1.1],
          [-k * 0.45, 0.7],
          [-k, 1],
        ] as const)
          c.lineTo(x + dx, top + drop * dy);
        c.fill();
      }
    }
  };
  switch (land.base) {
    case 'hills':
      ground(0.76, 0.06, 150, 1, far, 0.3);
      ground(0.86, 0.045, 210, 3, deep, 0.2);
      break;
    case 'peaks':
      ridge(0.86, 0.36, 190, 3, far);
      ground(0.88, 0.03, 180, 2, deep, 0.3);
      break;
    case 'snow':
      ridge(0.9, 0.44, 230, 5, far, s.dark ? '#eef4ff' : '#ffffff');
      ground(0.88, 0.03, 200, 2, s.dark ? blend(pal[3], '#dbe7f5', 0.6) : '#ffffff', 0.3);
      break;
    case 'dunes':
      ground(0.76, 0.07, 190, 1, blend(far, pal[2], 0.35));
      ground(0.87, 0.05, 240, 4, blend(deep, pal[2], 0.28));
      break;
    case 'rows': {
      ground(0.8, 0.025, 260, 1, far);
      ground(0.87, 0.01, 300, 2, deep);
      c.strokeStyle = rgba(pal[2], 0.24);
      c.lineWidth = 2;
      for (let i = -14; i <= 14; i++) {
        c.beginPath();
        c.moveTo(w * 0.5 + i * w * 0.05, h * 0.88);
        c.lineTo(w * 0.5 + i * w * 0.14, h);
        c.stroke();
      }
      break;
    }
    case 'soil':
      ground(0.62, 0.02, 200, 1, '#4d7c0f');
      ground(0.65, 0.02, 200, 1, '#6b4423');
      ground(0.8, 0.03, 160, 2, '#4a2f18');
      for (let i = 0; i < 40; i++)
        dot(c, rnd(i, 1) * w, h * (0.72 + rnd(i, 2) * 0.28), 2 + rnd(i, 3) * 4, rgba('#c89058', 0.5));
      break;
    case 'sea':
      ground(0.9, 0.03, 130, 1, blend(deep, pal[2], 0.25), 0.4);
      break;
    case 'floor':
      c.fillStyle = deep;
      c.fillRect(0, h * 0.87, w, h);
      c.fillStyle = rgba(pal[3], 0.22);
      c.fillRect(0, h * 0.87, w, 2);
      break;
    case 'lava':
      ground(0.86, 0.02, 160, 1, s.dark ? '#9aa3b2' : '#dfe4ec', 0.6);
      for (let i = 0; i < 16; i++) {
        c.fillStyle = 'rgba(30,41,59,0.2)';
        c.beginPath();
        c.ellipse(
          rnd(i, 1) * w,
          h * (0.9 + rnd(i, 2) * 0.09),
          10 + rnd(i, 3) * 24,
          3 + rnd(i, 3) * 5,
          0,
          0,
          TAU,
        );
        c.fill();
      }
      break;
    case 'city':
      for (let layer = 0; layer < 2; layer++)
        for (let x = 0, i = 0; x < w; i++) {
          const bw = h * (0.09 + rnd(i, layer + 1) * 0.1);
          const bh = h * ((layer ? 0.14 : 0.26) + rnd(i, layer + 3) * (layer ? 0.24 : 0.36));
          c.fillStyle = layer ? deep : far;
          c.fillRect(x, h - bh, bw, bh);
          if (rnd(i, 7) > 0.7) c.fillRect(x + bw / 2 - 1, h - bh - h * 0.07, 2, h * 0.07);
          if (layer) {
            c.fillStyle = rgba(tones[2], 0.85);
            for (let wy = h - bh + 7; wy < h - 6; wy += 10)
              for (let wx = x + 5; wx < x + bw - 6; wx += 9)
                if (rnd(wx * 3.1 + wy, i) > 0.52) c.fillRect(wx, wy, 3.6, 4.6);
          }
          x += bw + (layer ? 1 : 0);
        }
      break;
    case 'flat':
      ground(0.83, 0.012, 280, 1, far);
      ground(0.88, 0.008, 320, 2, deep);
      break;
    case 'cloud':
    case 'water':
    case 'none':
  }
  if (name === 'seaparted')
    for (const side of [-1, 1]) {
      c.fillStyle = rgba(blend(pal[0], pal[3], 0.25), 0.6);
      c.beginPath();
      const at = w * 0.76 + side * h * 0.62;
      c.moveTo(at, h * 0.92);
      for (let y = 0.92; y > 0.1; y -= 0.06)
        c.lineTo(at + side * (Math.sin(y * 22) * 9 + (0.92 - y) * h * 0.16), h * y);
      c.lineTo(side < 0 ? 0 : w, h * 0.2);
      c.lineTo(side < 0 ? 0 : w, h * 0.92);
      c.fill();
    }
  if (name === 'tablemountain') {
    c.fillStyle = far;
    c.beginPath();
    for (const [x, y] of [
      [0.05, 1],
      [0.14, 0.44],
      [0.17, 0.36],
      [0.5, 0.36],
      [0.54, 0.46],
      [0.68, 1],
    ] as const)
      c.lineTo(w * x, h * y);
    c.fill();
  }
  const foot = { water: 0.86, lava: 0.88, snow: 0.9, floor: 0.88, sea: 0.92 }[land.base as string] ?? 0.9;
  // On a narrow screen only every other landmark has room.
  const show = w < 620 ? land.places.filter((_, i) => i % 2 === 0) : land.places;
  for (const [mark, at, size] of show) {
    const shapes = LANDMARKS.get(mark);
    if (!shapes) continue;
    const px = Math.min(h * size * 1.15, w * 0.34);
    c.save();
    c.translate((at / 100) * w - px / 2, h * foot - px + 2);
    c.scale(px / 100, px / 100);
    c.globalAlpha = s.front ? 1 : 0.7;
    drawShapes(c, shapes, tones);
    c.restore();
  }
  if (land.extra) {
    const n = Math.round(w / 34);
    for (let i = 0; i < n; i++) {
      const size = 22 + rnd(i, 2) * 16;
      const pic = s.sprite(land.extra, size);
      if (pic)
        c.drawImage(
          pic,
          ((i + rnd(i, 1)) / n) * w - size / 2,
          h - size * (0.75 + rnd(i, 3) * 0.3),
          size,
          size,
        );
    }
  }
}

function moving(s: Stage, land: (typeof LANDS)[string]) {
  const { c, w, h, pal } = s;
  if (land.base === 'water') {
    const sea = blend(pal[1], s.dark ? pal[0] : '#ffffff', s.dark ? 0.2 : 0.72);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = rgba(blend(sea, s.dark ? '#0b1020' : pal[3], i * 0.18), 0.92);
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w + 14; x += 14)
        c.lineTo(x, h * (0.855 + i * 0.045) + Math.sin(x / (52 + i * 14) + s.t * (0.7 - i * 0.12) + i) * 3);
      c.lineTo(w, h);
      c.fill();
    }
    c.fillStyle = rgba(pal[3], 0.4);
    for (let i = 0; i < w / 60; i++)
      c.fillRect(
        wrap(rnd(i, 1) * w + Math.sin(s.t * 0.5 + i) * 12, w),
        h * (0.89 + rnd(i, 2) * 0.1),
        10 + rnd(i, 3) * 20,
        1.6,
      );
  }
  if (land.base === 'cloud')
    for (let i = 0; i < 12; i++)
      glow(
        c,
        (i / 11) * w + Math.sin(s.t * 0.2 + i) * 20,
        h * (1 + (i % 2) * 0.05),
        h * 0.34,
        blend(pal[3], '#ffffff', 0.55),
        0.55,
      );
  if (land.places.some(([m]) => m === 'windmill'))
    for (const [i, [mark, at, size]] of land.places.entries()) {
      if (mark !== 'windmill' || (w < 620 && i % 2)) continue;
      const px = Math.min(h * size * 1.15, w * 0.34);
      c.save();
      c.translate((at / 100) * w, h * 0.9 - px * 0.68);
      c.rotate(s.t * 0.5 + at);
      c.fillStyle = rgba(pal[3], s.front ? 0.9 : 0.5);
      for (let j = 0; j < 4; j++) {
        c.rotate(Math.PI / 2);
        c.fillRect(-1, 0, 2, px * 0.46);
        c.fillRect(1, px * 0.08, px * 0.09, px * 0.36);
      }
      c.restore();
    }
}
