// What the shared Jellyfin client asks expo-device for: the name Jellyfin shows for this
// session (Dashboard → Devices, "Playing on ...").
const platform = navigator.userAgent.includes('Windows') ? 'Windows' : navigator.userAgent.includes('Linux') ? 'Linux' : 'Desktop';

export const deviceName: string | null = `Rakki on ${platform}`;
export const modelName: string | null = null;

/** The shared client asks whether this is a TV (Rakki for Google TV names itself as one). */
export const DeviceType = { UNKNOWN: 0, PHONE: 1, TABLET: 2, DESKTOP: 3, TV: 4 } as const;
export const deviceType: number | null = DeviceType.DESKTOP;
