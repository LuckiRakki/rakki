// The TV has no photos to pick from: pictures are changed in the phone or desktop app.
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export interface PickedImage {
  base64: () => Promise<string>;
  mime: string;
  size: number;
}

export async function pickImage(): Promise<PickedImage | null> {
  return null;
}
