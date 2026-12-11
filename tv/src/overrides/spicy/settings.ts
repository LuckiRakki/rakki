// Spicy Lyrics' tunables on a TV: the same as the phone's, except unlit lines aren't blurred by
// their distance from the sung one. That blur draws every line on screen through a blur filter
// on every frame, which is most of the lyrics' cost, and TV chips are slower than phones. (Still
// customizable in the lyrics style, like on the phone.)
import { SPICY_DEFAULTS as PHONE, type SpicySettings } from '../../../../src/spicy/settings';

export type { SpicySettings };

export const SPICY_DEFAULTS: SpicySettings = { ...PHONE, lineBlurEnabled: false };
