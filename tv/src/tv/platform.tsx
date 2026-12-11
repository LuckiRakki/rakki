// The TV pieces of React Native (react-native-tvos), in one place so the web preview
// (platform.web.tsx) can stand in for them.
export { TVFocusGuideView, useTVEventHandler, type HWEvent } from 'react-native';

/** A real TV build (focus moves with the remote's arrows). */
export const IS_TV = true;
