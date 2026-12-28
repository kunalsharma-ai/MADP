import type { EventDef } from '../types.js';
import { event, look, nth, on } from './make.js';

const n = (level: 1 | 2 | 3, ...a: [string, string, EventDef['rule'], string, string, EventDef['theme'], object?]) =>
  event('national', level, a[0], a[1], a[2], a[3], a[4], a[5], a[6]);

/** India, the United States and the United Kingdom have several days each; the other countries their national day. */
export const NATIONAL: EventDef[] = [
  // India
  n(1, 'india-independence-day', 'Independence Day (India)', on(8, 15), 'Happy Independence Day, {name}', 'Jai Hind. Freedom, in saffron, white and green.', look('#c2410c #166534 #1e3a8a #fff7ed', 'flag:IN chakra+kite', 'redfort', 'bunting', 'ribbons', 'chakra+kite', 'ribbons::3', 'kites::6', 'fall:marigold:9'), { in: 'IN', match: ['Independence Day'] }),
  n(1, 'india-republic-day', 'Republic Day (India)', on(1, 26), 'Happy Republic Day, {name}', 'We, the people. A day for the Constitution and the parade.', look('#1e3a8a #c2410c #15803d #eef4ff', 'chakra:spin flag/IN+jet', 'indiagate', 'hang:chakra', 'sweep', 'chakra', 'jets', 'beams::4', 'scatter:chakra:6'), { in: 'IN', match: ['Republic Day'] }),
  n(2, 'india-constitution-day', 'Constitution Day (India)', on(11, 26), 'Happy Constitution Day, {name}', 'Justice, liberty, equality, fraternity.', look('#7c4a12 #1e3a8a #d97706 #fdf6e3', 'scroll:unroll scales+chakra', 'columns', 'hang:seal', 'curtain', 'quill', 'script::4', 'orbit:chakra:3'), { in: 'IN' }),
  n(2, 'gandhi-jayanti', 'Gandhi Jayanti', on(10, 2), 'Remembering Bapu, {name}', 'Truth, simplicity and non-violence.', look('#8a5a2b #4b5563 #d6b27c #fbf5ea', 'charkha:spin roundglasses', 'fields', 'hang:cottonboll', 'thread', 'cottonboll', 'threads::3', 'drift:cottonboll:8'), { in: 'IN', tone: 'awareness', match: ['Mahatma Gandhi Jayanti', 'Gandhi Jayanti'] }),
  n(3, 'india-unity-day', 'National Unity Day (India)', on(10, 31), 'Happy National Unity Day, {name}', 'Many states, one country.', look('#c2410c #15803d #f59e0b #fff4e5', 'linkedhands:pulse chakra', 'hills', 'hang:linkedhands', 'part', 'linkedhands', 'net:linkedhands:9', 'ribbons::1'), { in: 'IN' }),
  n(2, 'india-childrens-day', "Children's Day (India)", on(11, 14), "Happy Children's Day, {name}", "Chacha Nehru's birthday, and everyone's excuse to play.", look('#db2777 #0891b2 #fbbf24 #fff0f7', 'toytrain:chug redrose+balloon', 'hills', 'hang:balloon', 'burst', 'balloon+redrose', 'drift:toytrain:1', 'rise:balloon:10', 'hop:blocks:4'), { in: 'IN' }),
  n(3, 'india-youth-day', 'National Youth Day (India)', on(1, 12), 'Happy National Youth Day, {name}', 'Arise, awake, and stop not till the goal is reached.', look('#c2410c #4338ca #fdba74 #fff7ed', 'torch:flicker openbook', 'mountains', 'hang:torch', 'rise', 'spark', 'embers::24', 'beams::5', 'sunrise'), { in: 'IN' }),
  n(3, 'india-teachers-day', "Teachers' Day (India)", on(9, 5), "Happy Teachers' Day, {name}", 'To everyone who ever made something click.', look('#166534 #92400e #fbbf24 #f1fbe9', 'blackboard:chalk openbook+redrose', 'campus', 'hang:chalk', 'chalk', 'chalk', 'script::3', 'fall:chalk:8'), { in: 'IN' }),
  n(3, 'india-engineers-day', "Engineers' Day (India)", on(9, 15), "Happy Engineers' Day, {name}", 'For the people who make things stand up.', look('#0f4c81 #b45309 #7dd3fc #e8f4ff', 'compass:draw gear+bridge', 'bridgeland', 'hang:gear', 'blueprint', 'gear', 'gears::5', 'blueprint'), { in: 'IN', to: ['consumer', 'professional', 'teen', 'admin'] }),
  n(3, 'india-science-day', 'National Science Day (India)', on(2, 28), 'Happy National Science Day, {name}', 'The day light was seen to scatter: the Raman effect.', look('#4338ca #0e7490 #a78bfa #eef2ff', 'prism:refract atom', 'none', 'hang:flask', 'rays', 'atom', 'prism', 'orbit:atom:5', 'helix'), { in: 'IN' }),
  n(3, 'kargil-vijay-diwas', 'Kargil Vijay Diwas', on(7, 26), 'We remember, {name}', 'In honour of those who served in the mountains.', look('#4b5320 #334155 #c9b37e #f4f1e6', 'eternalflame:flicker mountainflag', 'snowmountains', 'none', 'fade', 'mote', 'fog::3', 'embers::10'), { in: 'IN', tone: 'solemn' }),
  n(3, 'india-martyrs-day', "Martyrs' Day (India)", on(1, 30), 'We remember, {name}', 'Two minutes of quiet at eleven.', look('#57534e #7c2d12 #d6c3a3 #f7f3ec', 'shaheedlamp:flicker', 'none', 'none', 'fade', 'mote', 'embers::8', 'breath::2'), { in: 'IN', tone: 'solemn' }),
  n(3, 'india-sports-day', 'National Sports Day (India)', on(8, 29), 'Happy National Sports Day, {name}', "Major Dhyan Chand's birthday. Go and play something.", look('#0f766e #c2410c #facc15 #e6fffa', 'hockey:swing medal', 'stadium', 'hang:medal', 'sweep', 'medal', 'beams::6', 'hop:hockeyball:5'), { in: 'IN' }),
  // United States
  n(1, 'us-independence-day', 'Independence Day (US)', on(7, 4), 'Happy Fourth of July, {name}', 'Red, white, blue, and a sky full of noise.', look('#b91c1c #1e3a8a #f8fafc #ffe4e6', 'flag:US star5+libertybell', 'liberty', 'bunting', 'burst', 'star5+spark', 'fireworks:sphere:3', 'fireworks:ring:1', 'stars::26'), { in: 'US', match: ['Independence Day'] }),
  n(2, 'mlk-day', 'Martin Luther King Jr. Day', nth(1, 1, 3), 'Happy MLK Day, {name}', 'A day of service, and of dreams worth sharing.', look('#6b21a8 #92400e #f0abfc #faf5ff', 'microphone:speak dove', 'columns', 'hang:dove', 'rise', 'dove', 'rings::4', 'birds:dove:5'), { in: 'US', tone: 'awareness', match: ['Martin Luther King Jr. Day'] }),
  n(3, 'presidents-day', "Presidents' Day", nth(2, 1, 3), "Happy Presidents' Day, {name}", 'A long weekend with a little history.', look('#1e40af #991b1b #cbd5e1 #eff6ff', 'tophat:tip star5', 'columns', 'hang:rosette', 'curtain', 'star5', 'orbit:star5:13', 'ribbons::1'), { in: 'US', match: ["Presidents' Day"] }),
  n(2, 'memorial-day', 'Memorial Day', nth(5, 1, -1), 'We remember, {name}', 'With gratitude for those who gave everything.', look('#334155 #7f1d1d #cbd5e1 #f1f5f9', 'wreath:glow', 'graves', 'none', 'fade', 'mote', 'fog::2', 'fall:petal:4'), { in: 'US', tone: 'solemn', match: ['Memorial Day'] }),
  n(2, 'juneteenth', 'Juneteenth', on(6, 19), 'Happy Juneteenth, {name}', 'Freedom Day.', look('#b91c1c #14532d #facc15 #fff5e6', 'burststar:burst brokenchain', 'hills', 'bunting', 'burst', 'burststar', 'beams::6', 'scatter:burststar:8'), { in: 'US', match: ['Juneteenth'] }),
  n(2, 'us-labor-day', 'Labor Day', nth(9, 1, 1), 'Happy Labor Day, {name}', 'Tools down, grill on.', look('#1d4ed8 #b45309 #f87171 #eff6ff', 'hardhat:nod wrench+gear', 'skyline', 'hang:wrench', 'shutter', 'gear', 'gears::4', 'clouds::3'), { in: 'US CA', match: ['Labor Day', 'Labour Day'] }),
  n(2, 'veterans-day', 'Veterans Day', on(11, 11), 'Thank you, veterans', 'With respect for everyone who has served.', look('#1e3a5f #7f1d1d #b8a47a #eef2f7', 'servicemedal:glow star5', 'columns', 'none', 'fade', 'mote', 'ribbons::1', 'embers::8'), { in: 'US', tone: 'solemn', match: ['Veterans Day'] }),
  // United Kingdom and the Commonwealth
  n(2, 'remembrance-day', 'Remembrance Day', on(11, 11), 'Lest we forget', 'At the eleventh hour we remember them.', look('#991b1b #1c1917 #b91c1c #f7f1ee', 'poppy:sway', 'poppyfield', 'none', 'fade', 'poppypetal', 'fall:poppypetal:8', 'fog::2'), { in: 'GB CA AU NZ IE ZA BE FR', tone: 'solemn', match: ['Remembrance Day', 'Armistice Day'] }),
  n(3, 'st-georges-day', "St George's Day", on(4, 23), "Happy St George's Day, {name}", 'A red rose and a tired dragon.', look('#b91c1c #475569 #fca5a5 #fff5f5', 'shieldcross:shine redrose', 'castle', 'bunting', 'sweep', 'redrose', 'fall:petal:10', 'drift:pennon:3'), { in: 'GB' }),
  n(2, 'anzac-day', 'Anzac Day', on(4, 25), 'Lest we forget', 'We will remember them.', look('#5b4636 #7f1d1d #c8a97e #f6efe6', 'risingsun:rise poppy', 'coast', 'none', 'fade', 'mote', 'sunrise', 'waves::2'), { in: 'AU NZ', tone: 'solemn', match: ['Anzac Day', 'ANZAC Day'] }),
];

/** National days that are kept in one country: the flag is the centrepiece, the second motif and the ground are its own. */
const DAYS: [string, string, string, EventDef['rule'], string, string, string, string, string, string?][] = [
  // code, name, greeting, rule, palette, companion, land, trim, layers, match
  ['CA', 'Canada Day', 'Happy Canada Day', on(7, 1), '#b91c1c #7f1d1d #fca5a5 #fff5f5', 'maple', 'mountains', 'hang:mapleflag', 'fall:maple:14 fireworks:ring:2', 'Canada Day'],
  ['AU', 'Australia Day', 'Happy Australia Day', on(1, 26), '#15803d #1e3a8a #facc15 #fefce8', 'wattle', 'coast', 'hang:wattle', 'drift:wattle:14 waves::3', 'Australia Day'],
  ['NZ', 'Waitangi Day', 'Happy Waitangi Day', on(2, 6), '#1e3a5f #14532d #94a3b8 #eef4f8', 'koru', 'snowmountains', 'hang:koru', 'orbit:koru:6 clouds::4', 'Waitangi Day'],
  ['FR', 'Bastille Day', 'Joyeux 14 juillet', on(7, 14), '#1d4ed8 #b91c1c #e2e8f0 #eff6ff', 'cockade', 'paris', 'hang:cockade', 'fireworks:willow:3 jets', 'Bastille Day'],
  ['DE', 'German Unity Day', 'Alles Gute zum Tag der Deutschen Einheit', on(10, 3), '#92400e #18181b #facc15 #fffbeb', 'oak', 'gate', 'hang:oak', 'fall:oak:12 beams::4', 'German Unity Day'],
  ['IT', 'Republic Day (Italy)', 'Buona Festa della Repubblica', on(6, 2), '#15803d #991b1b #bbf7d0 #f0fdf4', 'laurel', 'colosseum', 'hang:laurel', 'jets drift:laurel:8', 'Republic Day'],
  ['ES', 'Fiesta Nacional', 'Feliz Fiesta Nacional', on(10, 12), '#b91c1c #92400e #facc15 #fff7ed', 'carnation', 'castle', 'hang:carnation', 'fall:carnation:11 orbit:star5:12', 'National Day of Spain'],
  ['PT', 'Portugal Day', 'Feliz Dia de Portugal', on(6, 10), '#166534 #b91c1c #facc15 #f0fdf4', 'caravel', 'coast', 'hang:azulejo', 'waves::4 float:caravel:2', 'Portugal Day'],
  ['NL', "King's Day", 'Fijne Koningsdag', { k: 'fixed', m: 4, d: 27 }, '#c2410c #1e3a8a #fb923c #fff7ed', 'orangetulip', 'windmills', 'hang:orangetulip', 'grass:orangetulip:24 confetti::12', "King's Day"],
  ['BE', 'Belgian National Day', 'Fijne nationale feestdag', on(7, 21), '#92400e #1c1917 #facc15 #fffbeb', 'waffle', 'market', 'hang:waffle', 'fireworks:chakri:2 fall:waffle:5', 'Belgian National Day'],
  ['CH', 'Swiss National Day', 'Alles Gute zum Bundesfeiertag', on(8, 1), '#b91c1c #334155 #fecaca #fff5f5', 'edelweiss', 'snowmountains', 'hang:paperlanternred', 'skylanterns:paperlanternred:8 fall:edelweiss:7', 'Swiss National Day'],
  ['SE', 'National Day of Sweden', 'Glad nationaldag', on(6, 6), '#1d4ed8 #a16207 #fde047 #eff6ff', 'bluebell', 'forest', 'hang:bluebell', 'grass:bluebell:22 beams::3', 'National Day of Sweden'],
  ['NO', 'Constitution Day (Norway)', 'Gratulerer med dagen', on(5, 17), '#b91c1c #1e3a8a #e2e8f0 #fff5f5', 'rosette', 'fjord', 'hang:rosette', 'waves::3 drift:rosette:7', 'Constitution Day'],
  ['DK', 'Constitution Day (Denmark)', 'God grundlovsdag', on(6, 5), '#b91c1c #57534e #fecdd3 #fff5f5', 'marguerite', 'harbour', 'hang:marguerite', 'fall:marguerite:11 clouds::3', 'Constitution Day'],
  ['FI', 'Independence Day (Finland)', 'Hyvää itsenäisyyspäivää', on(12, 6), '#1d4ed8 #1e293b #bfdbfe #f0f7ff', 'twocandles', 'pines', 'hang:twocandles', 'aurora::4 snow::34', 'Independence Day'],
  ['PL', 'Independence Day (Poland)', 'Wszystkiego dobrego', on(11, 11), '#b91c1c #475569 #fecaca #fff5f5', 'cornflower', 'market', 'hang:cornflower', 'ribbons::2 fall:cornflower:9', 'Independence Day'],
  ['GR', 'Independence Day (Greece)', 'Chronia polla', on(3, 25), '#1d4ed8 #0e7490 #dbeafe #f0f9ff', 'olive', 'parthenon', 'hang:olive', 'waves::4 drift:olive:9', 'Independence Day'],
  ['TR', 'Republic Day (Türkiye)', 'Cumhuriyet Bayramı kutlu olsun', on(10, 29), '#b91c1c #7f1d1d #fecaca #fff5f5', 'redtulip', 'domes', 'hang:redtulip', 'fireworks:ring:2 grass:redtulip:18', 'Republic Day'],
  ['UA', 'Independence Day (Ukraine)', 'Z Dnem Nezalezhnosti', on(8, 24), '#1d4ed8 #a16207 #fde047 #fefce8', 'sunflower', 'wheat', 'hang:sunflower', 'grass:sunflower:18 drift:wheat:6', 'Independence Day'],
  ['BR', 'Independence Day (Brazil)', 'Feliz Dia da Independência', on(9, 7), '#15803d #1e3a8a #facc15 #f0fdf4', 'toucan', 'rio', 'hang:hibiscus', 'birds:toucan:5 swirl:palmleaf:8', 'Independence Day'],
  ['MX', 'Independence Day (Mexico)', '¡Viva México!', on(9, 16), '#166534 #991b1b #fbbf24 #f0fdf4', 'cactus', 'pyramid', 'papel', 'fireworks:sphere:2 hop:maraca:3', 'Independence Day'],
  ['AR', 'Independence Day (Argentina)', 'Feliz Día de la Independencia', on(7, 9), '#0369a1 #92400e #fde68a #f0f9ff', 'sunofmay', 'mountains', 'hang:sunofmay', 'sunrise ribbons::2', 'Independence Day'],
  ['CO', 'Independence Day (Colombia)', 'Feliz Día de la Independencia', on(7, 20), '#a16207 #1e3a8a #b91c1c #fefce8', 'orchid', 'hills', 'hang:orchid', 'fall:orchid:9 swirl:butterfly:6', 'Independence Day'],
  ['CL', 'Fiestas Patrias (Chile)', 'Felices Fiestas Patrias', on(9, 18), '#b91c1c #1d4ed8 #e2e8f0 #f8fafc', 'copihue', 'snowmountains', 'hang:copihue', 'kites::5 fall:copihue:7', 'Independence Day'],
  ['PE', 'Independence Day (Peru)', 'Felices Fiestas Patrias', on(7, 28), '#b91c1c #9a3412 #fecaca #fff5f5', 'llama', 'pyramid', 'hang:pompom', 'hop:llama:2 drift:pompom:9', 'Independence Day'],
  ['JP', 'National Foundation Day (Japan)', 'Happy National Foundation Day', on(2, 11), '#be123c #44403c #fecdd3 #fff1f2', 'crane', 'fuji', 'hang:crane', 'birds:crane:6 clouds::3', 'National Foundation Day'],
  ['KR', 'Liberation Day (Korea)', 'Happy Gwangbokjeol', on(8, 15), '#1d4ed8 #be123c #f9a8d4 #f5f7ff', 'mugunghwa', 'hanok', 'hang:mugunghwa', 'swirl:mugunghwa:11 rings::2', 'Liberation Day'],
  ['CN', 'National Day (China)', 'Happy National Day', on(10, 1), '#b91c1c #991b1b #fde047 #fff7e6', 'peony', 'pagoda', 'hang:peony', 'fall:peony:10 beams::5', 'National Day'],
  ['SG', 'National Day (Singapore)', 'Happy National Day, Singapore', on(8, 9), '#be123c #6d28d9 #fecdd3 #fff1f2', 'vandaorchid', 'marina', 'hang:vandaorchid', 'jets fireworks:sphere:2', 'National Day'],
  ['MY', 'Merdeka Day (Malaysia)', 'Selamat Hari Merdeka', on(8, 31), '#b91c1c #1e3a8a #fde047 #fffbeb', 'hibiscus', 'twintowers', 'hang:hibiscus', 'swirl:hibiscus:10 beams::3', 'Malaysia\'s National Day'],
  ['ID', 'Independence Day (Indonesia)', 'Dirgahayu Republik Indonesia', on(8, 17), '#b91c1c #78350f #fecaca #fff5f5', 'batik', 'ricefields', 'hang:batik', 'grass:rice:26 orbit:batik:5', 'Indonesian Independence Day'],
  ['PH', 'Independence Day (Philippines)', 'Maligayang Araw ng Kalayaan', on(6, 12), '#1d4ed8 #b91c1c #fde047 #f5f7ff', 'sampaguita', 'coast', 'hang:parol', 'scatter:parol:8 fall:sampaguita:9', 'Independence Day'],
  ['VN', 'National Day (Vietnam)', 'Chúc mừng Quốc khánh', on(9, 2), '#b91c1c #166534 #fde047 #fff7e6', 'pinklotus', 'ricefields', 'hang:conicalhat', 'float:pinklotus:6 rise:star5:6', 'Vietnam National Day'],
  ['BD', 'Independence Day (Bangladesh)', 'Happy Independence Day', on(3, 26), '#166534 #b91c1c #86efac #f0fdf4', 'waterlily', 'river', 'hang:waterlily', 'float:waterlily:8 waves::3', 'Independence Day'],
  ['PK', 'Independence Day (Pakistan)', 'Jashn-e-Azadi Mubarak', on(8, 14), '#166534 #14532d #bbf7d0 #f0fdf4', 'jasmine', 'domes', 'hang:jasmine', 'swirl:jasmine:12 fireworks:chakri:1', 'Independence Day'],
  ['LK', 'Independence Day (Sri Lanka)', 'Happy Independence Day', on(2, 4), '#92400e #7f1d1d #fdba74 #fff7ed', 'elephant', 'temple', 'hang:bodhi', 'drift:elephant:1 fall:bodhi:8', 'Independence Day'],
  ['AE', 'Eid Al Etihad (UAE National Day)', 'Happy Eid Al Etihad', on(12, 2), '#166534 #991b1b #d1d5db #f0fdf4', 'falcon', 'burj', 'hang:geotile', 'birds:falcon:3 dunes::3', 'National Day'],
  ['SA', 'Saudi National Day', 'Happy Saudi National Day', on(9, 23), '#166534 #365314 #86efac #f0fdf4', 'palm', 'dunesland', 'hang:palmleaf', 'dunes::3 beams::5', 'Saudi National Day'],
  ['EG', 'Revolution Day (Egypt)', 'Happy Revolution Day', on(7, 23), '#b45309 #1c1917 #fbbf24 #fffbeb', 'papyrus', 'pyramids', 'hang:papyrus', 'dunes::2 sunrise', 'Revolution Day July 23'],
  ['QA', 'Qatar National Day', 'Happy Qatar National Day', on(12, 18), '#7f1d4e #44403c #f5d0e0 #fdf2f8', 'dhow', 'doha', 'hang:pearl', 'float:dhow:2 waves::3', 'Qatar National Day'],
  ['KW', 'National Day (Kuwait)', 'Happy National Day', on(2, 25), '#166534 #0e7490 #fca5a5 #f0fdfa', 'arfaj', 'watertowers', 'hang:arfaj', 'drift:arfaj:12 fireworks:sphere:1', 'National Day'],
  ['ZA', 'Freedom Day (South Africa)', 'Happy Freedom Day', on(4, 27), '#15803d #b91c1c #facc15 #f0fdf4', 'protea', 'tablemountain', 'hang:protea', 'swirl:protea:7 ribbons::3', 'Freedom Day'],
  ['NG', 'Independence Day (Nigeria)', 'Happy Independence Day', on(10, 1), '#166534 #713f12 #bbf7d0 #f0fdf4', 'talkingdrum', 'savanna', 'hang:adire', 'rings::4 hop:talkingdrum:3', 'Independence Day'],
  ['KE', 'Jamhuri Day (Kenya)', 'Happy Jamhuri Day', on(12, 12), '#b91c1c #14532d #d6d3d1 #fff5f5', 'maasaishield', 'savanna', 'hang:maasaibead', 'sunrise orbit:maasaibead:14', 'Jamhuri Day'],
  ['GH', 'Independence Day (Ghana)', 'Happy Independence Day', on(3, 6), '#a16207 #991b1b #15803d #fefce8', 'kente', 'coast', 'hang:kente', 'geometry::5 waves::2', 'Independence Day'],
  ['MA', 'Independence Day (Morocco)', 'Happy Independence Day', on(11, 18), '#991b1b #166534 #fcd34d #fff5f5', 'zellige', 'kasbah', 'hang:zellige', 'geometry::6 swing:fanous:3', 'Independence Day'],
];
const OPEN = ['ribbons', 'sweep', 'burst', 'curtain', 'rise', 'iris', 'part'];
for (const [i, [cc, name, greet, rule, pal, mate, land, trim, layers, match]] of DAYS.entries())
  NATIONAL.push(
    event(
      'national',
      1,
      `national-day-${cc.toLowerCase()}`,
      name,
      rule,
      `${greet}, {name}`,
      'Celebrating with everyone at home and far from it.',
      look(pal, cc === 'SA' ? `palmswords:sway ${mate}` : `flag:${cc} ${mate}`, land, trim, OPEN[i % OPEN.length]!, mate, ...layers.split(' ')),
      { in: cc, match: match ? [match] : [] },
    ),
  );
