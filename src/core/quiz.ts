/**
 * Quiz content and scoring for Trivia and Math Trivia: an original built-in question bank (categories × difficulty),
 * the team's own questions, generated arithmetic by difficulty, and time-based points. No DOM access.
 */
import { rollIndex, shuffled, type RoundQuestion } from './games';
import type { Difficulty } from './typing';
import type { TriviaQuestion } from './types';

export type { Difficulty };
export const QUIZ_DIFFICULTIES: [Difficulty | 'any', string][] = [['any', 'Any'], ['easy', 'Easy'], ['normal', 'Medium'], ['hard', 'Hard']];

/** [category, difficulty, question, correct answer, three wrong answers]. Options are shuffled when a round is built. */
type Row = [string, Difficulty, string, string, string, string, string];
const ROWS: Row[] = [
  ['Science', 'easy', 'What gas do plants take in from the air to make food?', 'Carbon dioxide', 'Oxygen', 'Nitrogen', 'Helium'],
  ['Science', 'easy', 'What is H₂O more commonly called?', 'Water', 'Salt', 'Hydrogen peroxide', 'Ammonia'],
  ['Science', 'easy', 'How many legs does an insect have?', 'Six', 'Eight', 'Four', 'Ten'],
  ['Science', 'easy', 'What force keeps us on the ground?', 'Gravity', 'Magnetism', 'Friction', 'Inertia'],
  ['Science', 'easy', 'At what temperature does water freeze, in Celsius?', '0°', '32°', '100°', '−10°'],
  ['Science', 'easy', 'Which organ pumps blood around the body?', 'Heart', 'Lungs', 'Liver', 'Kidneys'],
  ['Science', 'easy', 'At sea level, water boils at what temperature in Celsius?', '100°', '90°', '212°', '80°'],
  ['Science', 'normal', 'What is the chemical symbol for gold?', 'Au', 'Ag', 'Gd', 'Go'],
  ['Science', 'normal', 'Which part of a cell holds most of its DNA?', 'Nucleus', 'Membrane', 'Ribosome', 'Cytoplasm'],
  ['Science', 'normal', 'Which blood cells help fight infection?', 'White blood cells', 'Red blood cells', 'Platelets', 'Plasma'],
  ['Science', 'normal', 'What is the hardest natural substance?', 'Diamond', 'Quartz', 'Granite', 'Iron'],
  ['Science', 'normal', "What is the most abundant gas in Earth's atmosphere?", 'Nitrogen', 'Oxygen', 'Carbon dioxide', 'Argon'],
  ['Science', 'normal', 'Which vitamin does skin make in sunlight?', 'Vitamin D', 'Vitamin C', 'Vitamin A', 'Vitamin B12'],
  ['Science', 'hard', 'What is the atomic number of carbon?', '6', '8', '12', '14'],
  ['Science', 'hard', 'What is the SI unit of electrical resistance?', 'Ohm', 'Volt', 'Ampere', 'Watt'],
  ['Science', 'hard', 'Which element has the chemical symbol K?', 'Potassium', 'Krypton', 'Calcium', 'Phosphorus'],
  ['Science', 'hard', 'Roughly how fast does light travel in a vacuum?', '300,000 km/s', '30,000 km/s', '3,000 km/s', '3 million km/s'],

  ['Geography', 'easy', 'What is the largest ocean on Earth?', 'Pacific', 'Atlantic', 'Indian', 'Arctic'],
  ['Geography', 'easy', 'Which continent is Egypt in?', 'Africa', 'Asia', 'Europe', 'South America'],
  ['Geography', 'easy', 'What is the capital of France?', 'Paris', 'Lyon', 'Marseille', 'Nice'],
  ['Geography', 'easy', 'Which country is shaped like a boot?', 'Italy', 'Spain', 'Greece', 'Portugal'],
  ['Geography', 'easy', 'What is the capital of Japan?', 'Tokyo', 'Kyoto', 'Osaka', 'Seoul'],
  ['Geography', 'normal', 'Which river flows through Cairo?', 'Nile', 'Congo', 'Niger', 'Zambezi'],
  ['Geography', 'normal', 'What is the capital of Canada?', 'Ottawa', 'Toronto', 'Vancouver', 'Montreal'],
  ['Geography', 'normal', 'Which is the largest country by area?', 'Russia', 'Canada', 'China', 'United States'],
  ['Geography', 'normal', 'Mount Everest sits on the border of Nepal and which country?', 'China', 'India', 'Bhutan', 'Pakistan'],
  ['Geography', 'normal', 'What is the capital of Australia?', 'Canberra', 'Sydney', 'Melbourne', 'Perth'],
  ['Geography', 'normal', 'Which is the largest hot desert?', 'Sahara', 'Gobi', 'Kalahari', 'Atacama'],
  ['Geography', 'normal', 'What is the smallest country in the world by area?', 'Vatican City', 'Monaco', 'San Marino', 'Liechtenstein'],
  ['Geography', 'normal', 'Which river carries the most water in South America?', 'Amazon', 'Paraná', 'Orinoco', 'Magdalena'],
  ['Geography', 'normal', 'Which ocean lies between Africa and Australia?', 'Indian', 'Atlantic', 'Pacific', 'Southern'],
  ['Geography', 'hard', 'What is the capital of New Zealand?', 'Wellington', 'Auckland', 'Christchurch', 'Queenstown'],
  ['Geography', 'hard', 'Which African country has three capital cities?', 'South Africa', 'Nigeria', 'Kenya', 'Egypt'],
  ['Geography', 'hard', 'Lake Titicaca lies on the border of Peru and which country?', 'Bolivia', 'Chile', 'Ecuador', 'Colombia'],
  ['Geography', 'hard', 'What is the longest mountain range above sea level?', 'Andes', 'Rockies', 'Himalayas', 'Alps'],

  ['History', 'easy', 'Who was the first person to walk on the Moon?', 'Neil Armstrong', 'Buzz Aldrin', 'Yuri Gagarin', 'John Glenn'],
  ['History', 'easy', 'Which ancient people built the pyramids at Giza?', 'Egyptians', 'Romans', 'Greeks', 'Persians'],
  ['History', 'easy', 'Who was the first President of the United States?', 'George Washington', 'Abraham Lincoln', 'Thomas Jefferson', 'John Adams'],
  ['History', 'normal', 'In which year did World War II end?', '1945', '1939', '1918', '1950'],
  ['History', 'normal', 'Which empire built the Colosseum?', 'Roman', 'Greek', 'Ottoman', 'Byzantine'],
  ['History', 'normal', 'In which year did the Berlin Wall fall?', '1989', '1991', '1985', '1979'],
  ['History', 'normal', 'Which civilization built Machu Picchu?', 'Inca', 'Aztec', 'Maya', 'Olmec'],
  ['History', 'normal', 'Who was the first woman to win a Nobel Prize?', 'Marie Curie', 'Ada Lovelace', 'Rosalind Franklin', 'Florence Nightingale'],
  ['History', 'normal', 'Who developed the movable-type printing press in Europe?', 'Johannes Gutenberg', 'Isaac Newton', 'Galileo Galilei', 'Martin Luther'],
  ['History', 'hard', 'From which port did the Titanic begin its maiden voyage?', 'Southampton', 'Liverpool', 'Belfast', 'New York'],
  ['History', 'hard', 'In which year were the first modern Olympic Games held?', '1896', '1900', '1924', '1876'],
  ['History', 'hard', 'Whose expedition first sailed all the way around the world?', 'Ferdinand Magellan', 'Christopher Columbus', 'Vasco da Gama', 'James Cook'],
  ['History', 'hard', 'Which ship carried the Pilgrims to North America in 1620?', 'Mayflower', 'Santa María', 'Endeavour', 'Victoria'],

  ['Nature', 'easy', 'What is the largest animal on Earth?', 'Blue whale', 'Elephant', 'Giraffe', 'Great white shark'],
  ['Nature', 'easy', 'What do bees make?', 'Honey', 'Silk', 'Milk', 'Butter'],
  ['Nature', 'easy', 'How many legs does a spider have?', 'Eight', 'Six', 'Ten', 'Twelve'],
  ['Nature', 'easy', 'What is the fastest land animal?', 'Cheetah', 'Lion', 'Pronghorn', 'Greyhound'],
  ['Nature', 'easy', 'Which tree grows acorns?', 'Oak', 'Maple', 'Pine', 'Birch'],
  ['Nature', 'easy', 'What do giant pandas mostly eat?', 'Bamboo', 'Eucalyptus', 'Grass', 'Berries'],
  ['Nature', 'normal', 'What is a baby kangaroo called?', 'Joey', 'Cub', 'Kid', 'Calf'],
  ['Nature', 'normal', 'Which is the largest living bird?', 'Ostrich', 'Emu', 'Albatross', 'Condor'],
  ['Nature', 'normal', 'Which mammal can truly fly?', 'Bat', 'Flying squirrel', 'Sugar glider', 'Colugo'],
  ['Nature', 'normal', 'What do bees collect from flowers to make honey?', 'Nectar', 'Pollen', 'Sap', 'Dew'],
  ['Nature', 'hard', 'How many hearts does an octopus have?', 'Three', 'One', 'Two', 'Four'],
  ['Nature', 'hard', 'What is a group of crows called?', 'A murder', 'A flock', 'A pack', 'A parliament'],
  ['Nature', 'hard', 'Which continent has no native ants?', 'Antarctica', 'Australia', 'Europe', 'South America'],

  ['Space', 'easy', 'Which planet is known as the Red Planet?', 'Mars', 'Venus', 'Jupiter', 'Mercury'],
  ['Space', 'easy', 'How many planets are in our solar system?', 'Eight', 'Nine', 'Seven', 'Ten'],
  ['Space', 'easy', 'Which is the largest planet in our solar system?', 'Jupiter', 'Saturn', 'Neptune', 'Earth'],
  ['Space', 'easy', 'Which planet has the most famous rings?', 'Saturn', 'Jupiter', 'Uranus', 'Neptune'],
  ['Space', 'normal', 'What is the closest star to Earth?', 'The Sun', 'Proxima Centauri', 'Sirius', 'Polaris'],
  ['Space', 'normal', 'What is the name of our galaxy?', 'Milky Way', 'Andromeda', 'Triangulum', 'Whirlpool'],
  ['Space', 'normal', 'Which planet is closest to the Sun?', 'Mercury', 'Venus', 'Mars', 'Earth'],
  ['Space', 'normal', 'Who was the first human in space?', 'Yuri Gagarin', 'Neil Armstrong', 'Alan Shepard', 'Valentina Tereshkova'],
  ['Space', 'normal', "What do we call a space rock burning up in Earth's atmosphere?", 'Meteor', 'Comet', 'Nebula', 'Quasar'],
  ['Space', 'hard', 'Which planet spins on its side, tilted about 98°?', 'Uranus', 'Neptune', 'Saturn', 'Venus'],
  ['Space', 'hard', 'What is the hottest planet in our solar system?', 'Venus', 'Mercury', 'Mars', 'Jupiter'],
  ['Space', 'hard', 'Roughly how long does sunlight take to reach Earth?', '8 minutes', '8 seconds', '8 hours', '1 minute'],
  ['Space', 'hard', "What is Saturn's largest moon?", 'Titan', 'Europa', 'Ganymede', 'Enceladus'],

  ['Food', 'easy', 'What is the main ingredient of guacamole?', 'Avocado', 'Tomato', 'Pea', 'Cucumber'],
  ['Food', 'easy', 'Which country is famous for sushi?', 'Japan', 'China', 'Thailand', 'Korea'],
  ['Food', 'easy', 'Which fruit has its seeds on the outside?', 'Strawberry', 'Blueberry', 'Cherry', 'Grape'],
  ['Food', 'normal', 'What is the main ingredient in hummus?', 'Chickpeas', 'Lentils', 'Peas', 'Black beans'],
  ['Food', 'normal', 'Which nut is used to make marzipan?', 'Almond', 'Walnut', 'Peanut', 'Cashew'],
  ['Food', 'normal', 'Paella comes from which country?', 'Spain', 'Italy', 'Mexico', 'Portugal'],
  ['Food', 'normal', 'Pho is a noodle soup from which country?', 'Vietnam', 'Thailand', 'Laos', 'Cambodia'],
  ['Food', 'hard', 'Which spice comes from the stigmas of a crocus flower?', 'Saffron', 'Turmeric', 'Paprika', 'Cinnamon'],
  ['Food', 'hard', 'Which pastry is used for profiteroles?', 'Choux', 'Puff', 'Shortcrust', 'Filo'],

  ['Sports', 'easy', 'How many players does a soccer team have on the field?', '11', '9', '10', '12'],
  ['Sports', 'easy', 'How many rings are on the Olympic flag?', 'Five', 'Four', 'Six', 'Seven'],
  ['Sports', 'easy', 'In which sport do you score a touchdown?', 'American football', 'Soccer', 'Basketball', 'Baseball'],
  ['Sports', 'normal', 'How long is a marathon?', '42.195 km', '40 km', '26.2 km', '50 km'],
  ['Sports', 'normal', 'In tennis, what is a score of zero called?', 'Love', 'Nil', 'Zero', 'Duck'],
  ['Sports', 'normal', 'How many players per team are on a basketball court?', 'Five', 'Six', 'Seven', 'Four'],
  ['Sports', 'normal', 'Which country hosted the 2016 Summer Olympics?', 'Brazil', 'China', 'United Kingdom', 'Japan'],
  ['Sports', 'normal', 'In golf, what is one stroke under par called?', 'Birdie', 'Eagle', 'Bogey', 'Albatross'],
  ['Sports', 'normal', 'How many squares are on a chessboard?', '64', '32', '81', '100'],
  ['Sports', 'hard', 'How many points is the inner bullseye worth in darts?', '50', '25', '60', '100'],
  ['Sports', 'hard', 'In which country did judo begin?', 'Japan', 'China', 'Korea', 'Brazil'],

  ['Arts', 'easy', 'How many strings does a standard guitar have?', 'Six', 'Four', 'Five', 'Seven'],
  ['Arts', 'easy', 'Who wrote "Romeo and Juliet"?', 'William Shakespeare', 'Charles Dickens', 'Jane Austen', 'Mark Twain'],
  ['Arts', 'easy', 'How many musicians play in a quartet?', 'Four', 'Three', 'Five', 'Six'],
  ['Arts', 'easy', 'Which colour do you get by mixing blue and yellow paint?', 'Green', 'Purple', 'Orange', 'Brown'],
  ['Arts', 'normal', 'Who painted the Mona Lisa?', 'Leonardo da Vinci', 'Michelangelo', 'Raphael', 'Rembrandt'],
  ['Arts', 'normal', 'Who painted "The Starry Night"?', 'Vincent van Gogh', 'Claude Monet', 'Pablo Picasso', 'Salvador Dalí'],
  ['Arts', 'normal', 'How many keys does a standard piano have?', '88', '76', '96', '64'],
  ['Arts', 'normal', 'In music, what does "forte" mean?', 'Loud', 'Soft', 'Fast', 'Slow'],
  ['Arts', 'normal', 'What are the traditional primary colours of paint?', 'Red, yellow, blue', 'Red, green, blue', 'Orange, green, purple', 'Cyan, black, white'],
  ['Arts', 'hard', 'Who composed "The Four Seasons"?', 'Antonio Vivaldi', 'Johann Sebastian Bach', 'Wolfgang Amadeus Mozart', 'Ludwig van Beethoven'],
  ['Arts', 'hard', 'Who sculpted the marble statue of David in Florence (1501–1504)?', 'Michelangelo', 'Donatello', 'Bernini', 'Rodin'],

  ['Language', 'easy', 'How many letters are in the English alphabet?', '26', '24', '28', '25'],
  ['Language', 'easy', 'What is the opposite of "ancient"?', 'Modern', 'Old', 'Antique', 'Historic'],
  ['Language', 'easy', 'Which punctuation mark ends a question?', 'Question mark', 'Full stop', 'Comma', 'Colon'],
  ['Language', 'normal', 'A word that means the same as another is a…', 'Synonym', 'Antonym', 'Homonym', 'Acronym'],
  ['Language', 'normal', 'Which language has the most native speakers?', 'Mandarin Chinese', 'English', 'Spanish', 'Hindi'],
  ['Language', 'normal', 'A word that reads the same backwards, like "level", is a…', 'Palindrome', 'Anagram', 'Oxymoron', 'Onomatopoeia'],
  ['Language', 'hard', 'What does "e.g." stand for?', 'For example', 'That is', 'And so on', 'Note well'],

  ['Technology', 'easy', 'What does "www" stand for in a web address?', 'World Wide Web', 'World Web Window', 'Wide Web World', 'Web World Wide'],
  ['Technology', 'easy', 'Which company develops the Android operating system?', 'Google', 'Apple', 'Microsoft', 'Samsung'],
  ['Technology', 'normal', 'What does "CPU" stand for?', 'Central Processing Unit', 'Computer Power Unit', 'Central Program Utility', 'Core Processing Unit'],
  ['Technology', 'normal', 'How many bits are in a byte?', '8', '4', '16', '10'],
  ['Technology', 'normal', 'What does "RAM" stand for?', 'Random Access Memory', 'Read And Modify', 'Rapid Action Memory', 'Run Any Module'],
  ['Technology', 'normal', 'What does "QR" in QR code stand for?', 'Quick Response', 'Quality Read', 'Quick Read', 'Queue Record'],
  ['Technology', 'hard', 'What is the binary number 101 in decimal?', '5', '3', '6', '101'],
  ['Technology', 'hard', 'What does "HTTP" stand for?', 'HyperText Transfer Protocol', 'High Transfer Text Process', 'Hyperlink Text Transmission Path', 'Home Tool Transfer Protocol'],
  ['Technology', 'hard', 'Who is often called the first computer programmer?', 'Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Charles Babbage'],
];

export interface BankQuestion { category: string; difficulty: Difficulty; question: string; options: [string, string, string, string]; answer: 0 }
export const BANK: readonly BankQuestion[] = ROWS.map(([category, difficulty, question, a, b, c, d]) => ({ category, difficulty, question, options: [a, b, c, d], answer: 0 }));
export const BANK_CATEGORIES = [...new Set(BANK.map(q => q.category))].sort();

/** Question with its options shuffled so the answer moves between slots. */
function mix(q: { category: string; question: string; options: readonly string[]; answer: number }, rand: (n: number) => number): RoundQuestion {
  const order = shuffled([0, 1, 2, 3], rand);
  return { category: q.category, question: q.question, options: order.map(i => q.options[i]!), answer: order.indexOf(q.answer) };
}

export interface TriviaOptions { category: string; difficulty: Difficulty | 'any'; length: number; team: readonly TriviaQuestion[]; builtIn: boolean }

/** Categories available for a trivia round: built-in ones (when used) plus the team's own. */
export const triviaCats = (team: readonly TriviaQuestion[], builtIn: boolean) =>
  ['Mixed', ...[...new Set([...(builtIn ? BANK_CATEGORIES : []), ...team.map(q => q.category)])].sort()];

/** Builds a trivia round from the built-in bank and the team's questions (team questions have no difficulty, so they count as any). */
export function buildTrivia(o: TriviaOptions, rand: (n: number) => number = rollIndex): RoundQuestion[] {
  const pick = (c: string) => o.category === 'Mixed' || c === o.category;
  const fromBank = o.builtIn ? BANK.filter(q => pick(q.category) && (o.difficulty === 'any' || q.difficulty === o.difficulty)) : [];
  const fromTeam = o.team.filter(q => pick(q.category));
  // Team questions first, so a team's own bank always shows up in its rounds.
  const team = shuffled(fromTeam, rand).slice(0, o.length);
  const rest = shuffled(fromBank, rand).slice(0, o.length - team.length);
  return shuffled([...team, ...rest], rand).map(q => mix(q, rand));
}

/* ------------------------------------------------------------------ */
/* Math Trivia                                                         */
/* ------------------------------------------------------------------ */

const between = (lo: number, hi: number, rand: (n: number) => number) => lo + rand(hi - lo + 1);

/** One arithmetic question at a difficulty. Wrong options are near misses, all distinct and non-negative. */
export function mathAt(level: Difficulty, rand: (n: number) => number = rollIndex): RoundQuestion {
  let text: string, answer: number;
  const kind = rand(level === 'easy' ? 2 : 4);
  if (level === 'easy') {
    const a = between(2, 12, rand), b = between(1, 9, rand);
    [text, answer] = kind === 0 ? [`${a} + ${b}`, a + b] : [`${a + b} − ${b}`, a];
  } else if (level === 'normal') {
    const a = between(3, 12, rand), b = between(3, 12, rand), c = between(11, 69, rand), d = between(11, 29, rand);
    [text, answer] = kind === 0 ? [`${a} × ${b}`, a * b] : kind === 1 ? [`${a * b} ÷ ${b}`, a] : kind === 2 ? [`${c} + ${d}`, c + d] : [`${c + d} − ${d}`, c];
  } else {
    const a = between(12, 39, rand), b = between(3, 9, rand), p = [10, 20, 25, 50, 75][rand(5)]!, n = between(2, 16, rand) * 20, s = between(11, 19, rand);
    [text, answer] = kind === 0 ? [`${a} × ${b}`, a * b] : kind === 1 ? [`${p}% of ${n}`, (p * n) / 100] : kind === 2 ? [`${s}²`, s * s] : [`${a * b} ÷ ${b}`, a];
  }
  const spread = level === 'easy' ? [1, 2, 3] : level === 'normal' ? [1, 2, 10] : [2, 10, 11];
  const wrong = new Set<number>();
  for (const d of shuffled([...spread, ...spread.map(x => -x)], rand)) { const v = answer + d; if (v >= 0 && v !== answer) wrong.add(v); if (wrong.size === 3) break; }
  for (let k = 4; wrong.size < 3; k++) wrong.add(answer + k);
  const options = shuffled([answer, ...wrong], rand);
  return { category: 'Math', question: `${text} = ?`, options: options.map(n => n.toLocaleString('en-US')), answer: options.indexOf(answer) };
}

export function buildMath(level: Difficulty | 'any', length: number, rand: (n: number) => number = rollIndex): RoundQuestion[] {
  const out: RoundQuestion[] = [], seen = new Set<string>();
  const levels: Difficulty[] = ['easy', 'normal', 'hard'];
  for (let n = 0; out.length < length && n < length * 30; n++) {
    // "Any" ramps up: the first third easy, then medium, then hard.
    const at = level === 'any' ? levels[Math.min(2, Math.floor((out.length * 3) / Math.max(1, length)))]! : level;
    const q = mathAt(at, rand);
    if (!seen.has(q.question)) { seen.add(q.question); out.push(q); }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

/** Points for an answer: 100 for a correct answer, up to 50 more for speed, and 25 for every answer in a streak of three or more. */
export function answerPoints(correct: boolean, msLeft: number, msTotal: number, streak: number): number {
  if (!correct) return 0;
  const speed = msTotal > 0 ? Math.round(50 * Math.max(0, Math.min(1, msLeft / msTotal))) : 0;
  return 100 + speed + (streak >= 3 ? 25 : 0);
}
