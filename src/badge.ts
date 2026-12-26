import type { MarketItem } from "./market";

// Local category colors and initials keep the app independent of game art.
const hues = { herbs: 157, enchanting: 272, leather: 26, cloth: 217, consumables: 345, ammo: 48 };
export function badge(item: MarketItem) {
  const letters = item.name
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const hue = hues[item.category] + (Number(item.id) % 14);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(${hue},48%,21%)"/><text x="30" y="39" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="23" fill="hsl(${hue},82%,78%)">${letters}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
