'use strict';
// Bảng định dạng, định tuyến công cụ (FFmpeg / LibreOffice / Calibre) và tham số FFmpeg.
// Thêm định dạng mới: sửa GROUPS, các bảng *_ARGS và routeTable().

const GROUPS = [
  { id: 'image', label: 'Hình ảnh', formats: ['png', 'jpg', 'webp', 'avif', 'bmp', 'tiff', 'ico', 'gif', 'tga', 'pcx', 'jp2', 'ppm'] },
  { id: 'audio', label: 'Âm thanh', formats: ['mp3', 'wav', 'ogg', 'opus', 'm4a', 'flac', 'aac', 'aiff', 'wma', 'ac3', 'mp2', 'amr', 'mka'] },
  { id: 'video', label: 'Video', formats: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'wmv', 'flv', 'mpeg', '3gp', 'm4v', 'ts', 'ogv', 'swf'] },
  { id: 'document', label: 'Tài liệu', formats: ['pdf', 'docx', 'doc', 'odt', 'rtf', 'txt', 'html'] },
  { id: 'ebook', label: 'EBook', formats: ['epub', 'mobi', 'azw3', 'fb2', 'pdb', 'lrf', 'rb', 'snb', 'tcr'] },
  { id: 'vector', label: 'Vector', formats: [], soon: true },
  { id: 'cad', label: 'CAD', formats: [], soon: true },
];
const fmts = (id) => GROUPS.find((g) => g.id === id).formats;
const IMG = fmts('image'), AUD = fmts('audio'), VID = fmts('video'), DOC = fmts('document'), EBK = fmts('ebook');

const TOOL_LABEL = { libreoffice: 'LibreOffice', calibre: 'Calibre' };

const ALIASES = { jpeg: 'jpg', jfif: 'jpg', tif: 'tiff', heif: 'heic', mpg: 'mpeg', aif: 'aiff', htm: 'html', oga: 'ogg' };
const INPUTS = {
  image: ['png', 'jpg', 'webp', 'bmp', 'tiff', 'ico', 'heic', 'avif', 'tga', 'pcx', 'jp2', 'ppm'],
  gif: ['gif'],
  audio: ['mp3', 'wav', 'ogg', 'opus', 'm4a', 'flac', 'aac', 'aiff', 'wma', 'ac3', 'mp2', 'amr', 'mka', 'au', 'caf'],
  video: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'wmv', 'flv', 'mpeg', '3gp', '3g2', 'm4v', 'ts', 'ogv', 'swf', 'vob', 'f4v', 'mts', 'm2ts'],
  doc: ['doc', 'docx', 'dot', 'dotx', 'docm', 'odt', 'ott', 'rtf', 'txt', 'html', 'sxw', 'abw', 'wpd'],
  ebook: ['epub', 'mobi', 'azw', 'azw3', 'fb2', 'lit', 'lrf', 'pdb', 'rb', 'snb', 'tcr', 'htmlz'],
  pdf: ['pdf'],
};
const SAME_OK = new Set(['jpg', 'png', 'webp']);                 // cho nén ảnh cùng định dạng
const LO_IMG_IN = new Set(['png', 'jpg', 'bmp', 'tiff', 'gif', 'webp']); // ảnh -> PDF qua LibreOffice
const CAL_FROM_DOC = new Set(['docx', 'odt', 'rtf', 'txt', 'html']);     // Calibre đọc được các loại này

function normalize(ext) {
  ext = String(ext || '').toLowerCase().replace(/^\./, '');
  return ALIASES[ext] || ext;
}

// 'image' | 'gif' | 'audio' | 'video' | 'doc' | 'ebook' | 'pdf' | null
function kindOf(ext) {
  ext = normalize(ext);
  for (const [k, list] of Object.entries(INPUTS)) if (list.includes(ext)) return k;
  return null;
}

// Danh sách {target, tool} có thể chuyển từ một định dạng nguồn.
function routeTable(ext) {
  ext = normalize(ext);
  const kind = kindOf(ext);
  const out = [];
  const add = (list, tool) => {
    for (const t of list) {
      if (t === ext && !(tool === 'ffmpeg' && kind === 'image' && SAME_OK.has(ext))) continue;
      out.push({ target: t, tool });
    }
  };
  if (kind === 'image') add(IMG, 'ffmpeg');
  else if (kind === 'gif') add([...IMG, ...VID], 'ffmpeg');
  else if (kind === 'audio') add(AUD, 'ffmpeg');
  else if (kind === 'video') add([...VID, ...AUD, 'gif'], 'ffmpeg');
  else if (kind === 'doc') { add(DOC, 'libreoffice'); if (CAL_FROM_DOC.has(ext)) add(EBK, 'calibre'); }
  else if (kind === 'ebook') { add(EBK, 'calibre'); add(['pdf', 'docx', 'txt', 'rtf'], 'calibre'); }
  else if (kind === 'pdf') { add(EBK, 'calibre'); add(['txt', 'docx', 'rtf'], 'calibre'); }
  if ((kind === 'image' || kind === 'gif') && LO_IMG_IN.has(ext)) out.push({ target: 'pdf', tool: 'libreoffice' });
  return out;
}

function toolFor(ext, target) {
  const r = routeTable(ext).find((x) => x.target === normalize(target));
  return r ? r.tool : null;
}

// tools: { libreoffice: bool, calibre: bool } (phát hiện ở tiến trình chính)
function getGroups(ext, tools = {}) {
  const rt = routeTable(ext);
  return GROUPS.map((g) => {
    if (g.soon) return { id: g.id, label: g.label, enabled: false, note: 'Sắp có', needs: [], formats: [] };
    const possible = rt.filter((r) => g.formats.includes(r.target));
    const avail = possible.filter((r) => r.tool === 'ffmpeg' || tools[r.tool]);
    const needs = [...new Set(possible.filter((r) => r.tool !== 'ffmpeg' && !tools[r.tool]).map((r) => r.tool))];
    const blocked = possible.length > 0 && avail.length === 0;
    return {
      id: g.id, label: g.label, enabled: true,
      note: blocked ? 'Cần cài ' + needs.map((n) => TOOL_LABEL[n]).join(' hoặc ') : '',
      needs: blocked ? needs : [],
      formats: g.formats.filter((f) => avail.some((r) => r.target === f)),
    };
  });
}

// ---------- Tham số FFmpeg ----------
const IMG_SET = new Set(IMG), AUD_SET = new Set(AUD), VID_SET = new Set(VID);
const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
const H264 = ['-vf', EVEN, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'];

const AUDIO_ARGS = {
  mp3: ['-c:a', 'libmp3lame', '-q:a', '2'],
  wav: ['-c:a', 'pcm_s16le'],
  ogg: ['-c:a', 'libvorbis', '-q:a', '5'],
  opus: ['-c:a', 'libopus', '-b:a', '128k'],
  m4a: ['-c:a', 'aac', '-b:a', '192k'],
  flac: ['-c:a', 'flac'],
  aac: ['-c:a', 'aac', '-b:a', '192k'],
  aiff: ['-c:a', 'pcm_s16be'],
  wma: ['-c:a', 'wmav2', '-b:a', '160k'],
  ac3: ['-c:a', 'ac3', '-b:a', '192k'],
  mp2: ['-c:a', 'mp2', '-b:a', '192k'],
  amr: ['-c:a', 'libopencore_amrnb', '-ar', '8000', '-ac', '1', '-b:a', '12.2k'],
  mka: ['-c:a', 'libopus', '-b:a', '128k'],
};

const VIDEO_ARGS = {
  mp4: [...H264, '-movflags', '+faststart'],
  mov: [...H264],
  mkv: [...H264],
  m4v: [...H264],
  '3gp': [...H264],
  ts: [...H264],
  webm: ['-vf', EVEN, '-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-pix_fmt', 'yuv420p', '-c:a', 'libopus'],
  avi: ['-vf', EVEN, '-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'libmp3lame', '-q:a', '4'],
  wmv: ['-vf', EVEN, '-c:v', 'wmv2', '-b:v', '2M', '-c:a', 'wmav2'],
  flv: ['-vf', EVEN, '-c:v', 'flv', '-q:v', '4', '-c:a', 'libmp3lame', '-ar', '44100'],
  mpeg: ['-vf', EVEN, '-c:v', 'mpeg2video', '-q:v', '4', '-c:a', 'mp2', '-b:a', '192k'],
  ogv: ['-vf', EVEN, '-c:v', 'libtheora', '-q:v', '7', '-c:a', 'libvorbis', '-q:a', '5'],
  swf: ['-vf', EVEN, '-c:v', 'flv', '-q:v', '4', '-c:a', 'libmp3lame', '-ar', '44100'],
};

// Tham số đặt giữa "-i input" và file output (chỉ cho các đích do FFmpeg xử lý).
function buildArgs(target, inExt) {
  target = normalize(target);
  const kind = kindOf(inExt);
  if (AUD_SET.has(target)) return ['-vn', ...AUDIO_ARGS[target]];
  if (VID_SET.has(target)) return VIDEO_ARGS[target];
  switch (target) {
    case 'gif':
      if (kind === 'video') {
        return ['-vf', 'fps=12,scale=480:-2:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse', '-loop', '0'];
      }
      return ['-frames:v', '1'];
    case 'webp':
      if (kind === 'gif') return ['-c:v', 'libwebp', '-loop', '0', '-quality', '80'];
      return ['-frames:v', '1', '-c:v', 'libwebp', '-quality', '90'];
    case 'avif':
      return ['-frames:v', '1', '-c:v', 'libaom-av1', '-crf', '28', '-b:v', '0', '-cpu-used', '6', '-still-picture', '1', '-pix_fmt', 'yuv420p'];
    case 'jpg':
      return ['-frames:v', '1', '-q:v', '2'];
    case 'ico':
      return ['-frames:v', '1', '-vf', "scale='min(256,iw)':'min(256,ih)':force_original_aspect_ratio=decrease"];
    default: // png, bmp, tiff, tga, pcx, jp2, ppm
      return ['-frames:v', '1'];
  }
}

// ---------- Nén ảnh ----------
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

// ---------- LibreOffice / Calibre ----------
const LO_FILTER = {
  pdf: 'pdf:writer_pdf_Export', docx: 'docx:MS Word 2007 XML', doc: 'doc:MS Word 97', odt: 'odt:writer8',
  rtf: 'rtf:Rich Text Format', txt: 'txt:Text (encoded):UTF8', html: 'html:XHTML Writer File:UTF8',
};
// Tham số dòng lệnh LibreOffice (chưa gồm đường dẫn file vào/ra)
function loArgs(target, inExt) {
  const kind = kindOf(inExt);
  const filter = kind === 'image' || kind === 'gif' ? 'pdf:draw_pdf_Export' : LO_FILTER[target];
  const pre = normalize(inExt) === 'html' ? ['--infilter=HTML (StarWriter)'] : [];
  return { pre, filter };
}

module.exports = {
  GROUPS, normalize, kindOf, routeTable, toolFor, getGroups, buildArgs,
  compressArgs, COMPRESSIBLE, loArgs, TOOL_LABEL,
};
