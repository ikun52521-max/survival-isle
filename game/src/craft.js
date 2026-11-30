// Inventory and crafting for Survival Isle. Gathering fills the pack;
// crafting spends it. Every recipe is a small, legible trade: wood and
// stone become fire, shelter, light and, at the end, rescue.

export const RECIPES = [
  {
    id: 'campfire',
    name: 'Campfire',
    key: '1',
    cost: { wood: 5, stone: 3 },
    blurb: 'Warmth + cook meat. Keeps the cold and the wolves back.',
  },
  {
    id: 'shelter',
    name: 'Shelter',
    key: '2',
    cost: { wood: 8, stone: 4 },
    blurb: 'Sleep safe: restores health through the night.',
  },
  {
    id: 'torch',
    name: 'Torch',
    key: '3',
    cost: { wood: 2 },
    blurb: 'Carried light. Wolves keep their distance.',
  },
  {
    id: 'spear',
    name: 'Spear',
    key: '4',
    cost: { wood: 3, stone: 2 },
    blurb: 'Long reach, double damage. The axe is a tool; this is a weapon.',
  },
  {
    id: 'beacon',
    name: 'Rescue Beacon',
    key: '5',
    cost: { wood: 10, stone: 5 },
    blurb: 'A signal fire on the high ground. Light it and survive to dawn.',
  },
];

export const ITEM_NAMES = {
  wood: 'Wood',
  stone: 'Stone',
  berry: 'Berries',
  meat: 'Raw Meat',
  cooked: 'Cooked Meat',
  fish: 'Fish',
};

export function emptyInventory() {
  return { wood: 0, stone: 0, berry: 0, meat: 0, cooked: 0, fish: 0 };
}

export function canAfford(inv, cost) {
  return Object.entries(cost).every(([item, n]) => (inv[item] ?? 0) >= n);
}

export function payCost(inv, cost) {
  for (const [item, n] of Object.entries(cost)) inv[item] -= n;
}

export function costText(cost) {
  return Object.entries(cost)
    .map(([item, n]) => `${n} ${ITEM_NAMES[item] ?? item}`)
    .join(' + ');
}
