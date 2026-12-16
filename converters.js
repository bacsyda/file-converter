'use strict';
// Bảng định dạng + tham số FFmpeg. Thêm định dạng mới: sửa GROUPS và các bảng *_ARGS.

const GROUPS = [
  { id: 'image', label: 'Hình ảnh', enabled: true, formats: ['png', 'jpg', 'webp', 'bmp', 'tiff', 'ico', 'gif'] },
  { id: 'audio', label: 'Âm thanh', enabled: true, formats: ['mp3', 'wav', 'ogg', 'opus', 'm4a', 'flac'] },
  { id: 'video', label: 'Video', enabled: true, formats: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'wmv', 'flv'] },
  { id: 'document', label: 'Tài liệu', enabled: false, formats: [] },
  { id: 'ebook', label: 'EBook', enabled: false, formats: [] },
  { id: 'vector', label: 'Vector', enabled: false, formats: [] },
  { id: 'cad', label: 'CAD', enabled: false, formats: [] },
];

const ALIASES = { jpeg: 'jpg', jfif: 'jpg', tif: 'tiff', heif: 'heic' };
const IMAGE_IN = new Set(['png', 'jpg', 'webp', 'bmp', 'tiff', 'ico', 'heic']);
const AUDIO_IN = new Set(['mp3', 'wav', 'ogg', 'opus', 'm4a', 'flac', 'aac', 'wma']);
const VIDEO_IN = new Set(['mp4', 'webm', 'mov', 'avi', 'mkv', 'wmv', 'flv', 'mpeg', 'mpg', 'm4v', '3gp', 'ts']);

const IMG = new Set(GROUPS[0].formats);
const AUD = new Set(GROUPS[1].formats);
const VID = new Set(GROUPS[2].formats);

function normalize(ext) {
  ext = String(ext || '').toLowerCase().replace(/^\./, '');
  return ALIASES[ext] || ext;
}

// 'image' | 'gif' | 'audio' | 'video' | null (chưa hỗ trợ)
function kindOf(ext) {
  ext = normalize(ext);
  if (ext === 'gif') return 'gif';
  if (IMAGE_IN.has(ext)) return 'image';
  if (AUDIO_IN.has(ext)) return 'audio';
  if (VIDEO_IN.has(ext)) return 'video';
  return null;
}

function getGroups(ext) {
  ext = normalize(ext);
  const kind = kindOf(ext);
  let allowed = [];
  if (kind === 'image') allowed = [...IMG];
  else if (kind === 'gif') allowed = [...IMG, ...VID];
  else if (kind === 'audio') allowed = [...AUD];
  else if (kind === 'video') allowed = [...VID, ...AUD, 'gif'];
  const sameOk = kind === 'image' && ['jpg', 'png', 'webp'].includes(ext);
  const ok = new Set(allowed.filter((f) => f !== ext || sameOk));
  return GROUPS.map((g) => ({ ...g, formats: g.formats.filter((f) => ok.has(f)) }));
}

const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
const H264 = ['-vf', EVEN, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'];

const AUDIO_ARGS = {
  mp3: ['-c:a', 'libmp3lame', '-q:a', '2'],
  wav: ['-c:a', 'pcm_s16le'],
  ogg: ['-c:a', 'libvorbis', '-q:a', '5'],
  opus: ['-c:a', 'libopus', '-b:a', '128k'],
  m4a: ['-c:a', 'aac', '-b:a', '192k'],
  flac: ['-c:a', 'flac'],
};

const VIDEO_ARGS = {
  mp4: [...H264, '-movflags', '+faststart'],
  mov: [...H264],
  mkv: [...H264],
  webm: ['-vf', EVEN, '-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-pix_fmt', 'yuv420p', '-c:a', 'libopus'],
  avi: ['-vf', EVEN, '-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'libmp3lame', '-q:a', '4'],
  wmv: ['-vf', EVEN, '-c:v', 'wmv2', '-b:v', '2M', '-c:a', 'wmav2'],
  flv: ['-vf', EVEN, '-c:v', 'flv', '-q:v', '4', '-c:a', 'libmp3lame', '-ar', '44100'],
};

// Tham số đặt giữa "-i input" và file output.
function buildArgs(target, inExt) {
  target = normalize(target);
  const kind = kindOf(inExt);
  if (AUD.has(target)) return ['-vn', ...AUDIO_ARGS[target]];
  if (VID.has(target)) return VIDEO_ARGS[target];
  switch (target) {
    case 'gif':
      if (kind === 'video') {
        return ['-vf', 'fps=12,scale=480:-2:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse', '-loop', '0'];
      }
      return ['-frames:v', '1'];
    case 'webp':
      if (kind === 'gif') return ['-c:v', 'libwebp', '-loop', '0', '-quality', '80'];
      return ['-frames:v', '1', '-c:v', 'libwebp', '-quality', '90'];
    case 'jpg':
      return ['-frames:v', '1', '-q:v', '2'];
    case 'ico':
      return ['-frames:v', '1', '-vf', "scale='min(256,iw)':'min(256,ih)':force_original_aspect_ratio=decrease"];
    default: // png, bmp, tiff
      return ['-frames:v', '1'];
  }
}

// ---- Nén ảnh ----
const COMPRESSIBLE = new Set(['jpg', 'png', 'webp']);

function compressArgs(fmt, quality, maxSide) {
  const q = Math.min(95, Math.max(30, Math.round(Number(quality) || 75)));
  const m = Math.round(Number(maxSide)) || 0;
  const scale = m > 0 ? `scale='min(${m},iw)':'min(${m},ih)':force_original_aspect_ratio=decrease` : null;
  const vf = scale ? ['-vf', scale] : [];
  if (fmt === 'png') {
    if (q >= 95) return ['-frames:v', '1', ...vf, '-compression_level', '9', '-map_metadata', '-1'];
    const colors = q < 50 ? 64 : q < 75 ? 128 : 256;
    const chain = (scale ? scale + ',' : '') +
      `split[s0][s1];[s0]palettegen=max_colors=${colors}[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
    return ['-frames:v', '1', '-vf', chain, '-compression_level', '9', '-map_metadata', '-1'];
  }
  if (fmt === 'webp') {
    return ['-frames:v', '1', ...vf, '-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6', '-map_metadata', '-1'];
  }
  const qv = Math.min(31, Math.max(2, Math.round(2 + (95 - q) * 0.45)));
  return ['-frames:v', '1', ...vf, '-q:v', String(qv), '-huffman', 'optimal', '-map_metadata', '-1'];
}

module.exports = { GROUPS, normalize, kindOf, getGroups, buildArgs, compressArgs, COMPRESSIBLE };
