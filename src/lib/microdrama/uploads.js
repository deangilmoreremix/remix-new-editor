// Rules for the character photos and pictures a drama can use. The gateway (apps/microdrama/gateway/app.py)
// enforces the same ones.
export const MAX_UPLOADS = 3; // of each kind
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const NAME_MAX = 40;
// Where MuAPI's upload_file puts a file.
const HOSTS = ['cdn.muapi.ai', 'd3adwkbyhxyrtq.cloudfront.net'];
const NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_ .'-]*$/u;

export const fileError = (file) => {
  if (!UPLOAD_TYPES.includes(file.type)) return `${file.name}: use a JPG, PNG or WebP picture.`;
  if (file.size > MAX_UPLOAD_BYTES) return `${file.name} is larger than 10 MB. Use a smaller picture.`;
  return null;
};

export const isUploadUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && HOSTS.includes(u.hostname) && !u.port && !u.username && !u.password && url.length <= 2000;
  } catch { return false; }
};

/** Checks the { name, url } lists; returns a message for the user, or null. */
export function uploadsError(characters = [], images = []) {
  if (!Array.isArray(characters) || !Array.isArray(images) || characters.length > MAX_UPLOADS || images.length > MAX_UPLOADS) {
    return `Use up to ${MAX_UPLOADS} characters and ${MAX_UPLOADS} pictures.`;
  }
  const seen = new Set();
  for (const item of [...characters, ...images]) {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (!name) return 'Give every character and picture a name, or remove it.';
    if ([...name].length > NAME_MAX || !NAME.test(name)) return `"${name}": use up to ${NAME_MAX} letters, numbers, spaces, dots, apostrophes or hyphens.`;
    if (seen.has(name.toLowerCase())) return `"${name}" is used twice. Give each one a different name.`;
    seen.add(name.toLowerCase());
    if (!isUploadUrl(item.url)) return `"${name}" was not uploaded to MuAPI. Remove it and upload the picture again.`;
  }
  return null;
}

/** Only the two fields the server needs. */
export const uploadPayload = (list) => list.map(({ name, url }) => ({ name: name.trim(), url }));
