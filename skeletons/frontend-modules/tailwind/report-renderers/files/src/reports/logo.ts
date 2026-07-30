/**
 * Optional logo for generated documents — fully self-contained (no binary asset).
 *
 * Paste your organization's logo as a base64-encoded PNG into `LOGO_BASE64`
 * (the raw base64, no `data:image/png;base64,` prefix) and set `LOGO_ASPECT_RATIO`
 * to its width/height. Leave `LOGO_BASE64` empty to omit the logo: the docx/pdf
 * renderers wrap logo loading in try/catch and simply skip it when unavailable.
 */

// Raw base64 of a PNG logo (no data-URI prefix). Empty = no logo.
export const LOGO_BASE64 = '';

// Logo width / height, used to size the image without distortion.
export const LOGO_ASPECT_RATIO = 172 / 55;

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function getLogoBase64(): Promise<string> {
  if (!LOGO_BASE64) throw new Error('No logo configured');
  return LOGO_BASE64;
}

export async function getLogoArrayBuffer(): Promise<ArrayBuffer> {
  if (!LOGO_BASE64) throw new Error('No logo configured');
  return base64ToArrayBuffer(LOGO_BASE64);
}
