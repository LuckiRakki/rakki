// Rakki TV's version, for the Jellyfin client's "Rakki <version>" header and Settings → About.
// The TV app has no over-the-air updates: a new version is a new .apk (tv/README.md).
import Constants from 'expo-constants';

export function appVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** Which workflow run built this .apk (stamped by tv.yml), if any. */
export function buildStamp(): { update: number | null; commit: string | null } {
  const build = (Constants.expoConfig?.extra as { build?: { update?: unknown; commit?: unknown } } | undefined)?.build;
  return {
    update: typeof build?.update === 'number' ? build.update : null,
    commit: typeof build?.commit === 'string' ? build.commit : null,
  };
}

export interface UpdateInfo {
  enabled: boolean;
  channel: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
  createdAt: Date | null;
  embedded: boolean;
}

export async function getUpdateInfo(): Promise<UpdateInfo> {
  return { enabled: false, channel: null, runtimeVersion: null, updateId: null, createdAt: null, embedded: true };
}

export async function checkForUpdate(_quiet = true): Promise<void> {}
