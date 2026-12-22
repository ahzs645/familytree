/**
 * The people of a flat layout as the graph the 3D stage reads: the same people,
 * linked by the families they share, and with `siblings` also the brothers and
 * sisters of the person it is about. The stage places them itself.
 */
import type { FamilyModel, Person } from '@/data/family';
import type { TreeLayout, TreeNode } from './layout';

export interface StagePerson {
  id: string;
  person: { recordName: string; fullName: string; gender: number; birthDate: string; deathDate: string };
  /** Relatives who are not shown: they get a plus sign. */
  more: { parents: number; families: number };
}

export interface StageGraph {
  rootId: string;
  nodes: StagePerson[];
  families: { id: string; parents: string[]; children: string[] }[];
}

const GENDER: Record<Person['sex'], number> = { male: 0, female: 1, unknown: 2 };

/** The card that stands for a person when a marriage between cousins shows them twice. */
function cardsByPerson(layout: TreeLayout) {
  const cards = new Map<string, TreeNode>();
  for (const node of layout.nodes) {
    const known = cards.get(node.personId);
    if (!known || (!known.up && node.up) || (!known.down && node.down)) {
      cards.set(node.personId, known ? { ...known, up: known.up ?? node.up, down: known.down ?? node.down } : node);
    }
  }
  return cards;
}

export function stageGraph(model: FamilyModel, layout: TreeLayout, rootId: string, siblings = false): StageGraph {
  const cards: Map<string, Pick<TreeNode, 'up' | 'down'>> = cardsByPerson(layout);
  if (siblings) {
    for (const family of model.parentFamilies(rootId)) {
      if (!family.partners.some((parent) => cards.has(parent))) continue;
      for (const child of family.children) if (!cards.has(child)) cards.set(child, {});
    }
  }
  const nodes: StagePerson[] = [];
  const families = new Map<string, StageGraph['families'][number]>();
  for (const [id, card] of cards) {
    const person = model.person(id);
    if (!person) continue;
    nodes.push({
      id,
      person: { recordName: id, fullName: person.name, gender: GENDER[person.sex], birthDate: person.birth, deathDate: person.death },
      more: { parents: card.up && !card.up.open ? 1 : 0, families: card.down && !card.down.open ? 1 : 0 },
    });
    for (const family of [...model.ownFamilies(id), ...model.parentFamilies(id)]) {
      if (families.has(family.id)) continue;
      const parents = family.partners.filter((partner) => cards.has(partner));
      const children = family.children.filter((child) => cards.has(child));
      // One person alone is no family to draw.
      if (parents.length && parents.length + children.length > 1) families.set(family.id, { id: family.id, parents, children });
    }
  }
  return { rootId, nodes, families: [...families.values()] };
}

/** The card and side a plus or minus sign belongs to. */
export function signOf(layout: TreeLayout, personId: string, side: 'older' | 'younger') {
  const toggle = side === 'older' ? 'up' : 'down';
  const node = layout.nodes.find((entry) => entry.personId === personId && entry[toggle]);
  return node ? { node, side: toggle } as const : null;
}
