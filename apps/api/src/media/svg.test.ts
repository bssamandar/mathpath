import { describe, expect, it } from 'vitest';
import { imageSize, isWebp } from './image';
import { sanitizeSvg } from './svg';

const clean = (s: string) => sanitizeSvg(Buffer.from(s));
const ok = (s: string) => {
  const r = clean(s);
  if (!r.ok) throw new Error(r.reason);
  return r;
};

describe('sanitizeSvg', () => {
  it('keeps a plain drawing and adds the namespace', () => {
    const r = ok(
      '<?xml version="1.0"?><svg viewBox="0 0 10 10"><title>Uchburchak</title><path d="M0 0 L10 0 L5 8 Z" fill="#2a6fdb" stroke-width="2"/></svg>',
    );
    expect(r.svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Uchburchak</title><path d="M0 0 L10 0 L5 8 Z" fill="#2a6fdb" stroke-width="2"/></svg>',
    );
    expect(r.removed).toEqual([]);
  });

  it('drops scripts, event handlers, foreign objects and external links, and says so', () => {
    const r = ok(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>alert(1)</script>' +
        '<foreignObject><div>hi</div></foreignObject>' +
        '<a href="https://evil.example"><rect width="1" height="1"/></a>' +
        '<image href="https://evil.example/x.png"/>' +
        '<rect width="5" height="5" onclick="x()" style="fill:red" fill="url(https://evil.example/#a)"/>' +
        '<use href="#ok"/><use href="https://evil.example/s.svg#a"/></svg>',
    );
    expect(r.svg).not.toMatch(/script|foreignObject|onload|onclick|evil|style|<a |<image|div/i);
    expect(r.svg).toContain('<use href="#ok"/>');
    expect(r.removed.length).toBeGreaterThanOrEqual(7);
  });

  it('refuses what is not safely readable', () => {
    for (const bad of [
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>',
      '<svg><![CDATA[x]]></svg>',
      '<svg><?php echo 1 ?></svg>',
      '<svg><g></svg>',
      '<svg><rect></g></svg>',
      '<html><body/></html>',
      '<svg><rect',
      'plain text',
      '<svg><text>&custom;</text></svg>',
    ]) {
      expect(clean(bad).ok, bad).toBe(false);
    }
    expect(sanitizeSvg(Buffer.from([0xff, 0xfe, 0x00]))).toMatchObject({ ok: false });
  });

  it('limits size, depth and element count', () => {
    expect(sanitizeSvg(Buffer.from('<svg/>' + ' '.repeat(100)), 50)).toMatchObject({ ok: false });
    expect(clean('<svg>' + '<g>'.repeat(30) + '</g>'.repeat(30) + '</svg>').ok).toBe(false);
    expect(clean('<svg>' + '<g/>'.repeat(5100) + '</svg>').ok).toBe(false);
  });

  it('keeps attribute values from smuggling code', () => {
    const r = ok(
      '<svg><rect width="1" height="1" fill="javascript:alert(1)" stroke="url(#g)" opacity="&amp;"/><text x="1" y="1">a &lt; b</text></svg>',
    );
    expect(r.svg).not.toContain('javascript');
    expect(r.svg).toContain('stroke="url(#g)"');
    expect(r.svg).toContain('a &lt; b');
    expect(r.removed).toContain('rect@fill');
  });

  it('is idempotent: sanitizing its own output changes nothing', () => {
    const once = ok(
      '<svg viewBox="0 0 4 4"><circle cx="2" cy="2" r="1" fill="red" onclick="x()"/></svg>',
    );
    const twice = ok(once.svg);
    expect(twice.svg).toBe(once.svg);
    expect(twice.removed).toEqual([]);
  });
});

describe('image headers', () => {
  it('reads PNG, JPEG and WebP sizes', () => {
    const png = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
    png.write('IHDR', 12, 'latin1');
    png.writeUInt32BE(640, 16);
    png.writeUInt32BE(480, 20);
    expect(imageSize('image/png', png)).toEqual({ width: 640, height: 480 });

    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0, 0, 0, 0, 0, 0, 0,
      0, 0,
    ]);
    expect(imageSize('image/jpeg', jpeg)).toEqual({ width: 640, height: 480 });

    const webp = Buffer.alloc(32);
    webp.write('RIFF', 0, 'latin1');
    webp.write('WEBP', 8, 'latin1');
    webp.write('VP8X', 12, 'latin1');
    webp.writeUIntLE(639, 24, 3);
    webp.writeUIntLE(479, 27, 3);
    expect(isWebp(webp)).toBe(true);
    expect(imageSize('image/webp', webp)).toEqual({ width: 640, height: 480 });
    expect(isWebp(Buffer.from('RIFFxxxxWAVE'))).toBe(false);
    expect(imageSize('image/png', Buffer.from('nope'))).toBeNull();
  });
});
