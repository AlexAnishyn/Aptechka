import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdfFromJpegPages, bytesToBase64 } from './pdfGenerator';

describe('pdfGenerator', () => {
  it('produces a valid PDF 1.4 binary structure with header, xref, and EOF', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages([{ jpegBytes: fakeJpeg, widthPx: 1240, heightPx: 1754 }]);

    const text = new TextDecoder('latin1').decode(pdf);
    assert.ok(text.startsWith('%PDF-1.4\n'), 'Must start with %PDF-1.4');
    assert.ok(text.includes('/Type /Catalog'), 'Must include Catalog object');
    assert.ok(text.includes('/Subtype /Image'), 'Must embed page image XObject');
    assert.ok(text.includes('/Filter /DCTDecode'), 'Must use JPEG DCTDecode filter');
    assert.ok(text.includes('xref\n'), 'Must include cross-reference table');
    assert.ok(text.trimEnd().endsWith('%%EOF'), 'Must end with %%EOF');

    const b64 = bytesToBase64(pdf);
    assert.ok(b64.length > 100);
  });
});
