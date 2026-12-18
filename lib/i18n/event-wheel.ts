import type { Locale } from "./config";
import { getDictionary } from "./dictionaries";

/** Snapshot the text in the language the player used to spin. */
export function wheelTasks(locale: Locale) {
  return Object.entries(getDictionary(locale).iee.wheelTasks).map(([key, task]) => ({ key, ...task }));
}
