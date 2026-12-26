import herbs from './herbs.json';
import materials from './materials.json';

export const categories = {
  herbs: 'Herbs',
  enchanting: 'Enchanting',
  leather: 'Leather',
  cloth: 'Cloth',
  consumables: 'Consumables',
  ammo: 'Hunter Ammo',
} as const;
export type Category = keyof typeof categories;
export const categoryKeys = Object.keys(categories) as Category[];
export const pathFor = (slug: Category) =>
  slug === 'herbs' ? '/herbwatch' : '/herbwatch/' + slug;
export const isMaterial = (slug: string): slug is keyof typeof materials =>
  Object.hasOwn(materials, slug);

const catalog: Record<Category, Record<string, (number | string)[][]>> = {
  herbs: { Herbs: herbs },
  ...materials,
};
export const list = categoryKeys.flatMap((category) =>
  Object.entries(catalog[category]).flatMap(([group, entries]) =>
    entries.map(([id, name]) => ({
      id: String(id),
      name: String(name),
      category,
      group,
    })),
  ),
);
export const groupsFor = (category: Category) => Object.keys(catalog[category]);
