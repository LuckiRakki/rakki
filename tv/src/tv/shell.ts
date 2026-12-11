// Which part of the browse screen is showing (the rail's sections), and whether the rail has
// focus (then a page that appears under it mustn't take focus away from it).
import { createContext, useContext } from 'react';
import { create } from 'zustand';

export type Section = 'search' | 'home' | 'library' | 'radio' | 'settings';

export const useShell = create<{ section: Section; railFocused: boolean; setSection(s: Section): void }>((set) => ({
  section: 'home',
  railFocused: false,
  setSection: (section) => set({ section }),
}));

/** False inside a page that's kept but hidden (browse screen): nothing there asks for focus. */
export const PageShown = createContext(true);
export const usePageShown = () => useContext(PageShown);
