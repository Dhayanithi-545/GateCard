// The six themed collections of the museum. Editorial, fixed in code.
export interface Room {
  id: string;
  title: string;
  /** One-line wall text. */
  blurb: string;
  /** Longer curator's note. */
  note: string;
  /** Static open brief: a prompt for contributors with no date attached. */
  brief: string;
  hall: string;
}

export const ROOMS: Room[] = [
  {
    id: 'useful-impossibilities',
    title: 'Useful impossibilities',
    hall: 'Hall I',
    blurb: 'Ideas that fail honestly, and teach exactly why.',
    note: 'A respectable home for the machines physics refuses. Every exhibit here names the law or limit that closes its gate, so rejection becomes a lesson rather than a fight.',
    brief: 'Pick a famous impossible device from fiction. Which gate closes first, and what is the nearest thing that is actually possible?',
  },
  {
    id: 'near-future-tools',
    title: 'Near-future tools',
    hall: 'Hall II',
    blurb: 'Lab results that are one good engineer away from a shelf.',
    note: 'Inventions whose science is published and whose gates are open or ajar. The open question is engineering: cost, durability, scale.',
    brief: 'Find a lab result from the last ten years and design the first boring, useful product built on it.',
  },
  {
    id: 'climate-inventions',
    title: 'Climate inventions',
    hall: 'Hall III',
    blurb: 'Water, heat and carbon, handled with less energy.',
    note: 'Devices that cool, collect water or save energy using passive physics. Where a figure comes from a lab rather than a field, the card says so.',
    brief: 'Design something that saves energy without a battery or a screen.',
  },
  {
    id: 'everyday-life-redesigned',
    title: 'Everyday life redesigned',
    hall: 'Hall IV',
    blurb: 'Ordinary objects, asked to do one more thing.',
    note: 'Doormats, roads and washing machines, re-imagined. The energy budgets here are small on purpose: many everyday ideas fail on arithmetic, not imagination.',
    brief: 'Choose an object you touch every day. What would it do if it had one extra job, and does the energy budget allow it?',
  },
  {
    id: 'wild-engineering',
    title: 'Wild engineering',
    hall: 'Hall V',
    blurb: 'Civilisation-scale structures, measured honestly.',
    note: 'Tunnels through the planet and cables to orbit. The physics often works; the materials, money and risk usually do not, yet.',
    brief: 'Propose a megastructure and find the single number that decides whether it can stand.',
  },
  {
    id: 'ideas-worth-prototyping',
    title: 'Ideas worth prototyping',
    hall: 'Hall VI',
    blurb: 'Small, testable, and waiting for a workbench.',
    note: 'Every exhibit here lists the smallest experiment that would teach something. If you build one, propose a correction with your results and we will link it.',
    brief: 'Take any card in this hall, run its smallest experiment, and report what happened, even if it failed.',
  },
];

export const ROOM_IDS = ROOMS.map((r) => r.id);
export const roomById = (id: string) => ROOMS.find((r) => r.id === id);
