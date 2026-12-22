export const TITLES = {
  farm: '{name} at the farm',
  colors: 'Color time!',
  numbers: 'Count with {name}!',
  body: 'Look at me!',
  actions: "Let's move!",
  food: 'Yummy time!',
  family: 'My family',
  clothes: 'Get dressed!',
  home: 'My home',
  toys: 'Play time!',
  nature: 'Nature walk',
  politeness: 'Kind words',
  emotions: 'How do you feel?',
  daily: 'My day',
  adjectives: 'Big and small',
  vehicles: "Let's go!",
  wild: 'At the zoo',
};

const TOOL_WORDS = new Set([
  'a', 'an', 'the', 'is', 'am', 'are', 'it', 'this', 'that', 'let', 'lets', 'count',
  'look', 'see', 'sees', 'what', 'do', 'does', 'you', 'we', 'can', 'how', 'many',
  'color', 'feel', 'like', 'likes', 'say', 'i', 'my', 'me', 'bye', 'foxy', 'name',
  'and', 'to', 'of', 'in', 'on', 'up', 'down', 'around', 'with', 'good', 'night',
]);

const NO_ARTICLE = new Set([
  'hair', 'teeth', 'feet', 'eyes', 'ears', 'arms', 'hands', 'legs',
  'water', 'milk', 'bread', 'cheese', 'juice', 'blocks', 'shoes', 'socks', 'rain',
]);

export function parseWords(curriculum) {
  const pattern = /w[23]?\(\s*'([^']+)'\s*,\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*,\s*'([^']+)'(?:\s*,\s*'([^']+)')?/g;
  return [...curriculum.matchAll(pattern)].map((match) => ({
    id: match[1],
    text: (match[2] ?? match[3]).replace(/\\(['"\\])/g, '$1'),
    theme: match[4],
    kind: match[5] ?? 'noun',
  }));
}

export function parseOptions(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!argument.startsWith('--')) continue;
    const equalIndex = argument.indexOf('=');
    if (equalIndex !== -1) {
      options[argument.slice(2, equalIndex)] = argument.slice(equalIndex + 1);
      continue;
    }
    const key = argument.slice(2);
    const value = args[index + 1];
    if (value !== undefined && !value.startsWith('--')) {
      options[key] = value;
      index += 1;
    } else {
      options[key] = true;
    }
  }
  return options;
}

export function tokenize(text) {
  return text.toLowerCase().replace(/[^a-z'\s-]/g, ' ').split(/\s+/).filter(Boolean).map((token) => token.replace(/'/g, ''));
}

export function createAllowed(words) {
  const allowed = new Set([...words.map((word) => word.id), ...TOOL_WORDS]);
  for (const word of words) {
    for (const token of tokenize(word.text)) allowed.add(token);
  }
  return allowed;
}

export function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function article(word) {
  if (NO_ARTICLE.has(word.id)) return word.text;
  return `${/^[aeiou]/i.test(word.text) ? 'an' : 'a'} ${word.text}`;
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function pageFor(word, name, random) {
  let text;
  let prompt;
  if (word.kind === 'color') {
    text = random() < 0.5 ? `Look! It is ${word.text}!` : `It is ${word.text}!`;
    prompt = 'What color?';
  } else if (word.kind === 'number') {
    text = `Let's count: ${word.text}!`;
    prompt = 'How many?';
  } else if (word.kind === 'verb') {
    text = `Let's ${word.text}!`;
    prompt = 'What can we do?';
  } else if (word.kind === 'adjective') {
    text = word.theme === 'emotions' || random() < 0.5 ? `${name} is ${word.text}!` : `It is ${word.text}!`;
    prompt = word.theme === 'emotions' ? 'How do you feel?' : 'What is it?';
  } else if (word.kind === 'chunk') {
    const chunk = capitalize(word.text);
    text = /[.!?]$/.test(chunk) ? chunk : `${chunk}!`;
    prompt = 'What do you say?';
  } else if (word.theme === 'food') {
    text = `${name} likes ${article(word)}.`;
    prompt = 'What do you like?';
  } else {
    text = `${random() < 0.5 ? 'Look! ' : ''}${name} sees ${article(word)}.`;
    prompt = 'What do you see?';
  }
  return { text, prompt };
}
