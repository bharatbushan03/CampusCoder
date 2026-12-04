import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getImageDimensions, renderCertificateSvg } from '../src/lib/certificateGenerator';

function pngHeader(width: number, height: number) {
  const buffer = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

describe('certificate template rendering', () => {
  it('reads PNG dimensions and places an escaped recipient name on the template', () => {
    const template = pngHeader(1600, 900);
    assert.deepEqual(getImageDimensions(template, 'image/png'), { width: 1600, height: 900 });

    const rendered = renderCertificateSvg(template, 'image/png', 'A & <B>', {
      name_x: 50,
      name_y: 60,
      name_font_size_percent: 4,
      name_color: '#112233',
    }).toString('utf8');

    assert.match(rendered, /x="800" y="540"/);
    assert.match(rendered, /A &amp; &lt;B&gt;/);
    assert.match(rendered, /fill="#112233"/);
  });

  it('reads dimensions from a JPEG frame header', () => {
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8,
      0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    ]);
    assert.deepEqual(getImageDimensions(jpeg, 'image/jpeg'), { width: 200, height: 100 });
  });

  it('rejects malformed image content', () => {
    assert.throws(() => getImageDimensions(Buffer.from('not an image'), 'image/png'));
    assert.throws(() => getImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 'image/jpeg'));
  });
});
