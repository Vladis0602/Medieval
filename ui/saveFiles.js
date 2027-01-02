// Saved games as files, as the player meets them (D-348): handing one to the browser to keep. What is in a file, and
// reading one: storage/saveFile.js.

import { fileName, packSave } from "../storage/saveFile.js";
import { VERSION } from "./releases.js";

/**
 * Let the browser keep a save as a file. Where it goes, or whether it asks first, is the browser's choice.
 * @param {{head: any, game: any}} save @returns {Promise<string>} the file's name
 */
export async function keepAsFile(save, page = document) {
  const name = fileName(save.head);
  const url = URL.createObjectURL(await packSave(save, VERSION));
  const link = page.createElement("a");
  link.href = url;
  link.download = name;
  page.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // a slow phone may still be reading it
  return name;
}
