const inBrackets = (what: string) => (what ? ` (${what})` : '');

const en = {
  or: 'or',
  craftedOnlyBy: (who: string) => `Crafted only by: ${who}.`,
  proficiency: (tools: string) => `Proficiency with ${tools}`,
  atHand: (tools: string) => `${tools} in the inventory`,
  gameMasterTool: 'Proficiency with a tool that the GM determines. The sheet does not check it.',
  toolByKind: (tools: string) =>
    `Proficiency with ${tools}, depending on the kind of item. The sheet does not check which one fits.`,
  arcana: 'Proficiency in Arcana',
  arcanaOr: (tools: string) => `Proficiency in Arcana or with ${tools}`,
  prepared: (spell: string) => `${spell} prepared`,
  preparedOfLevel: (level: number) => (level === 0 ? 'A cantrip' : `A prepared level ${level} spell`),
  helper: (what: string) => `One other character can help. They need ${what}. The GM can allow more helpers.`,
  helperTool: 'proficiency with the same tool',
  helperMagic: 'proficiency in Arcana and with the same tool',
  materials: 'The GM determines whether the raw materials are available.',
  magicMaterials:
    'The GM determines whether the raw materials are available: the chance is 75 percent in a city and 25 percent in any other settlement. Without them, wait at least 7 days before you check again.',
  base: (name: string, price: string, without: string) =>
    `The cost includes ${price} for ${name}. If you craft that item yourself, you pay ${without} here.`,
  openBase: 'If the item incorporates a nonmagical item with a price, that price is added.',
  openTool: 'If the item is based on a nonmagical item, the tool for that item is allowed too. The GM decides.',
  everyDay: 'You need the spells prepared on every day of the work.',
  components:
    'You need the spell prepared on every day of the work, and its Material components at hand. Components that the spell consumes are used up when the scroll is complete.',
  bundle: (count: number, what: string) => `This is for ${count} pieces${inBrackets(what)}.`,
  otherBundle: (count: number, what: string, cost: string, days: number) =>
    `${count} pieces${inBrackets(what)} cost ${cost} and take ${days === 1 ? '1 day' : `${days} days`}.`,
};

export type CraftingTexts = typeof en;

const de: CraftingTexts = {
  or: 'oder',
  craftedOnlyBy: (who) => `Herstellbar nur durch: ${who}.`,
  proficiency: (tools) => `Übung im Umgang mit ${tools}`,
  atHand: (tools) => `${tools} im Inventar`,
  gameMasterTool: 'Übung im Umgang mit einem Werkzeug, das der SL bestimmt. Der Bogen prüft sie nicht.',
  toolByKind: (tools) => `Übung im Umgang mit ${tools}, je nach Art des Gegenstands. Der Bogen prüft nicht, welches passt.`,
  arcana: 'Übung in Arkane Kunde',
  arcanaOr: (tools) => `Übung in Arkane Kunde oder im Umgang mit ${tools}`,
  prepared: (spell) => `${spell} vorbereitet`,
  preparedOfLevel: (level) => (level === 0 ? 'Ein Zaubertrick' : `Ein vorbereiteter Zauber des ${level}. Grades`),
  helper: (what) => `Ein anderer Charakter kann helfen. Er braucht ${what}. Der SL kann mehr Helfer erlauben.`,
  helperTool: 'Übung im Umgang mit demselben Werkzeug',
  helperMagic: 'Übung in Arkane Kunde und im Umgang mit demselben Werkzeug',
  materials: 'Der SL bestimmt, ob die Rohmaterialien verfügbar sind.',
  magicMaterials:
    'Der SL bestimmt, ob die Rohmaterialien verfügbar sind: In einer Stadt beträgt die Chance 75 Prozent, in jeder anderen Siedlung 25 Prozent. Fehlen sie, warte mindestens sieben Tage, bevor du es erneut prüfst.',
  base: (name, price, without) =>
    `Die Kosten enthalten ${price} für: ${name}. Wenn du diesen Gegenstand selbst herstellst, zahlst du hier ${without}.`,
  openBase: 'Gehört zu dem Gegenstand ein nichtmagischer Gegenstand mit einem Preis, kommt dieser Preis dazu.',
  openTool:
    'Beruht der Gegenstand auf einem nichtmagischen Gegenstand, ist auch dessen Werkzeug erlaubt. Der SL entscheidet.',
  everyDay: 'Du musst die Zauber an jedem Tag der Arbeit vorbereitet haben.',
  components:
    'Du musst den Zauber an jedem Tag der Arbeit vorbereitet und seine Materialkomponenten zur Hand haben. Komponenten, die der Zauber verbraucht, sind erst mit der fertigen Schriftrolle verbraucht.',
  bundle: (count, what) => `Das gilt für ${count} Stück${inBrackets(what)}.`,
  otherBundle: (count, what, cost, days) =>
    `${count} Stück${inBrackets(what)} kosten ${cost} und dauern ${days === 1 ? 'einen Tag' : `${days} Tage`}.`,
};

export function craftingTexts(language: 'en' | 'de'): CraftingTexts {
  return language === 'de' ? de : en;
}

export function oneOf(names: readonly string[], { or }: CraftingTexts): string {
  if (names.length < 3) {
    return names.join(` ${or} `);
  }
  return `${names.slice(0, -1).join(', ')}${or === 'or' ? ',' : ''} ${or} ${names.at(-1)}`;
}
