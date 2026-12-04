export type CertificateImageType = 'image/png' | 'image/jpeg';

export type CertificatePlacement = {
  name_x: number;
  name_y: number;
  name_font_size_percent: number;
  name_color: string;
};

export function getImageDimensions(buffer: Buffer, mimeType: CertificateImageType) {
  if (mimeType === 'image/png') {
    if (buffer.length < 24 || buffer.toString('hex', 0, 8) !== '89504e470d0a1a0a') {
      throw new Error('Invalid PNG template image.');
    }
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw new Error('Invalid JPEG template image.');
  }

  const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    while (buffer[offset] === 0xff) offset += 1;
    const marker = buffer[offset];
    offset += 1;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || offset + 1 >= buffer.length) break;

    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) break;
    if (frameMarkers.has(marker)) {
      return {
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5),
      };
    }
    offset += segmentLength;
  }

  throw new Error('Could not read the JPEG template dimensions.');
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function renderCertificateSvg(
  template: Buffer,
  mimeType: CertificateImageType,
  recipientName: string,
  placement: CertificatePlacement
) {
  const { width, height } = getImageDimensions(template, mimeType);
  if (!width || !height || width > 10000 || height > 10000) {
    throw new Error('Certificate template dimensions are not supported.');
  }

  const x = (width * placement.name_x) / 100;
  const y = (height * placement.name_y) / 100;
  const fontSize = (width * placement.name_font_size_percent) / 100;
  const image = template.toString('base64');

  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image href="data:${mimeType};base64,${image}" width="${width}" height="${height}" preserveAspectRatio="none"/><text x="${x}" y="${y}" fill="${placement.name_color}" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" text-anchor="middle" dominant-baseline="middle">${escapeXml(recipientName)}</text></svg>`,
    'utf8'
  );
}
