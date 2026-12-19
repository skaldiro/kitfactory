import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import config from './app.config';
import tokens from './design/tokens.json';

// W3-06: the icons and splash rendered by scripts/make-app-icons.mjs.

function pngHeader(path: string) {
  const buf = readFileSync(join(__dirname, path));
  expect(buf.subarray(1, 4).toString()).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
}

const splash = (config.plugins ?? []).find(
  (plugin): plugin is [string, { image: string; backgroundColor: string; imageWidth: number }] =>
    Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
);

describe('app icon and splash', () => {
  it('uses a 1024 square iOS icon with no alpha channel (App Store rule)', () => {
    const icon = pngHeader(config.icon!);
    expect([icon.width, icon.height]).toEqual([1024, 1024]);
    expect(icon.colorType).toBe(2); // RGB, no alpha
  });

  it('builds the Android adaptive icon from a transparent case on a flare background', () => {
    const adaptive = config.android!.adaptiveIcon!;
    expect(adaptive.backgroundColor).toBe(tokens.color.flare);
    for (const path of [adaptive.foregroundImage!, adaptive.monochromeImage!]) {
      const png = pngHeader(path);
      expect(png.width).toBe(png.height);
      expect(png.width).toBeGreaterThanOrEqual(432);
      expect(png.colorType).toBe(6); // RGBA
    }
  });

  it('shows the tile on mist, the same ground as the first screen', () => {
    expect(splash).toBeDefined();
    const [, options] = splash!;
    expect(options.backgroundColor).toBe(tokens.color.mist);
    expect(config.backgroundColor).toBe(tokens.color.mist);
    const png = pngHeader(options.image);
    expect(png.width).toBe(png.height);
    expect(png.width).toBeGreaterThanOrEqual(options.imageWidth * 3);
  });

  it('points only at files that exist', () => {
    const adaptive = config.android!.adaptiveIcon!;
    const paths = [config.icon, adaptive.foregroundImage, adaptive.monochromeImage, config.web?.favicon, splash?.[1].image];
    for (const path of paths) expect(existsSync(join(__dirname, path!))).toBe(true);
  });
});

describe('platforms', () => {
  it('builds and publishes phones only: web is Later (decisions 9 and 12)', () => {
    expect(config.platforms).toEqual(['ios', 'android']);
  });

  it('uses com.kitmunk.app as the store identifier on both platforms (decision 41)', () => {
    // Never changes after the first store upload.
    expect(config.ios?.bundleIdentifier).toBe('com.kitmunk.app');
    expect(config.android?.package).toBe('com.kitmunk.app');
  });
});
