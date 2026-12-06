import type {
  ArenaSheetData,
  LoadedArenaSheet,
  LoadedSpriteSheet,
  SpriteSheetData,
} from "./types";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    image.src = src;
  });
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  return (await response.json()) as T;
}

function resolveSiblingUrl(jsonUrl: string, imageFile: string): string {
  const slash = jsonUrl.lastIndexOf("/");
  const base = slash >= 0 ? jsonUrl.slice(0, slash + 1) : "";
  return `${base}${imageFile}`;
}

export async function loadSpriteSheet(
  jsonUrl: string
): Promise<LoadedSpriteSheet> {
  const data = await fetchJson<SpriteSheetData>(jsonUrl);
  const image = await loadImage(resolveSiblingUrl(jsonUrl, data.image));
  return { data, image };
}

export async function loadArenaSheet(
  jsonUrl: string
): Promise<LoadedArenaSheet> {
  const data = await fetchJson<ArenaSheetData>(jsonUrl);
  const image = await loadImage(resolveSiblingUrl(jsonUrl, data.image));
  return { data, image };
}
