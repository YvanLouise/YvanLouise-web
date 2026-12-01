import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { musicPreviewKey } from "../../shared/src/lib/audioPlayback";
import type { PublicMedia, SiteContentFile } from "../../shared/src/types";

const runCommand = promisify(execFile);
const imageWidths = [160, 320, 640, 960, 1280];

function uploadFile(directory: string, url: string): string | undefined {
  const source = url.trim().replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i, "");
  const match = /^\/?uploads\/([^/?#]+)(?:[?#]|$)/i.exec(source);
  if (!match) return;
  try {
    const name = decodeURIComponent(match[1]);
    if (name === "." || name === ".." || /[\\/:\x00]/.test(name)) return;
    return path.join(directory, "uploads", name);
  } catch {
    return;
  }
}

async function emitMedia(outDir: string, bytes: Buffer, extension: string): Promise<string> {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 20);
  const url = `media/${hash}.${extension}`;
  await writeFile(path.join(outDir, url), bytes);
  return url;
}

async function imageVariants(file: string, outDir: string): Promise<PublicMedia["images"][string]> {
  const stat = await lstat(file);
  if (!stat.isFile()) return [];
  const original = sharp(file);
  const { pages, autoOrient } = await original.metadata();
  if (!autoOrient?.width || (pages ?? 1) > 1) return [];

  const variants: PublicMedia["images"][string] = [];
  const widths = new Set(imageWidths.map(width => Math.min(width, autoOrient.width)));
  for (const width of widths) {
    const bytes = await original.clone().autoOrient().resize({ width }).webp({ quality: 80 }).toBuffer();
    if (bytes.length < stat.size) variants.push({ url: await emitMedia(outDir, bytes, "webp"), width });
  }
  return variants;
}

export async function writePublicMedia(outDir: string, sourceDir: string, iconFile: string, warn: (message: string) => void): Promise<void> {
  const contentPath = path.join(outDir, "site-content.json");
  const content = JSON.parse((await readFile(contentPath, "utf8")).replace(/^\uFEFF/, "")) as SiteContentFile;
  const publicMedia: PublicMedia = { images: {}, audio: {} };
  await mkdir(path.join(outDir, "media"), { recursive: true });

  await Promise.all([48, 180].map(size =>
    sharp(iconFile).resize(size, size).png().toFile(path.join(outDir, `favicon-yl-${size}.png`))
  ));

  const imageUrls = [...new Set([
    content.siteSettings?.bannerImageUrl,
    content.siteSettings?.avatarImageUrl,
    ...(content.works ?? []).flatMap(work => [work.coverUrl, ...(work.galleryImages ?? [])])
  ].flatMap(url => url?.trim() ? [url.trim()] : []))];
  for (let offset = 0; offset < imageUrls.length; offset += 4) {
    await Promise.all(imageUrls.slice(offset, offset + 4).map(async url => {
      const file = uploadFile(sourceDir, url);
      if (!file || !/\.(png|jpe?g|webp|avif)$/i.test(file)) return;
      try {
        const variants = await imageVariants(file, outDir);
        if (variants.length) publicMedia.images[url] = variants;
      } catch {
        warn(`Using original image for ${path.basename(file)}`);
      }
    }));
  }

  const clips = content.siteSettings?.musicPreviewClips ?? [];
  if (clips.length) {
    const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
    const available = await runCommand(ffmpeg, ["-version"], { timeout: 5_000, windowsHide: true })
      .then(() => true, () => false);
    if (!available) warn("FFmpeg unavailable. Music previews will use the original audio.");

    if (available) {
      for (const clip of clips) {
        const file = uploadFile(sourceDir, clip.sourceUrl);
        const start = Math.max(0, clip.startTime);
        const duration = clip.endTime - start;
        if (!file || !/\.(flac|wav|mp3|m4a|aac|ogg|opus|webm)$/i.test(file)
          || !Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0 || duration > 180) continue;
        try {
          if (!(await lstat(file)).isFile()) continue;
          const { stdout } = await runCommand(ffmpeg, [
            "-nostdin", "-hide_banner", "-loglevel", "error",
            "-protocol_whitelist", "file,pipe", "-format_whitelist", "flac,wav,mp3,mov,aac,ogg,matroska,webm",
            "-ss", String(start), "-i", file,
            "-t", String(duration), "-map", "0:a:0", "-map_metadata", "-1",
            "-c:a", "libmp3lame", "-b:a", "160k", "-f", "mp3", "pipe:1"
          ], { encoding: "buffer", maxBuffer: 4 * 1024 * 1024, timeout: 30_000, windowsHide: true });
          if (stdout.length > 1024) publicMedia.audio[musicPreviewKey(clip)] = await emitMedia(outDir, stdout, "mp3");
        } catch {
          warn(`Using original audio for ${path.basename(file)}`);
        }
      }
    }
  }

  await writeFile(contentPath, JSON.stringify({ ...content, publicMedia }));
}
