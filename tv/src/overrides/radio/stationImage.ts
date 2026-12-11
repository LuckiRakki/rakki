// Station pictures are files saved on the phone; the TV shows SUB/WAVE's cover for what's on air,
// or the radio icon (same as the desktop).
export const stationImagesSupported = false;

export function stationImageUri(_name: string | undefined): string | undefined {
  return undefined;
}

export async function pickStationImage(_stationId: string): Promise<string | null> {
  return null;
}

export function deleteStationImage(_name: string | undefined) {}
