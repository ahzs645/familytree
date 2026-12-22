/** Replaces lib/treeLibrary.js for the core's backup naming helper. */
import { activeTreeName } from '../data/treeLibrary';

export async function getActiveTreeName(): Promise<string> {
  return activeTreeName();
}
