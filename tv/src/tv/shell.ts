// Which part of the browse screen is showing (the tabs across the top), and whether the tabs have
// focus (then a page that appears under them mustn't take focus away).
import { createContext, useContext } from 'react';
import { create } from 'zustand';

export type Section = 'search' | 'home' | 'library' | 'radio' | 'settings';

/** The tabs in order (pages slide in from the side they're on). */
export const SECTIONS: Section[] = ['search', 'home', 'library', 'radio', 'settings'];

export const useShell = create<{
  section: Section;
  navFocused: boolean;
  /** The player is open: the browse screen behind it lets go of its pages (memory). */
  playerOpen: boolean;
  setSection(s: Section): void;
}>((set) => ({
  section: 'home',
  navFocused: false,
  playerOpen: false,
  setSection: (section) => set({ section }),
}));

/** False inside a page that's kept but hidden (browse screen): nothing there asks for focus. */
export const PageShown = createContext(true);
export const usePageShown = () => useContext(PageShown);
