import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import JSZip from 'jszip';
import { buildSubmissionsZip, submitToHackEvalAts } from '../src/lib/hackathonAts';

describe('HackEval submission packaging', () => {
  it('creates identifiable text submissions from participant-provided details only', async () => {
    const zipBuffer = await buildSubmissionsZip([{
      id: 'submission-123',
      project_title: 'Campus Guide',
      project_description: 'A searchable guide to campus services.',
      team_name: 'Team North',
      document_url: null,
      github_url: 'https://github.com/example/campus-guide',
      tech_stack: ['TypeScript'],
    }]);
    const archive = await JSZip.loadAsync(zipBuffer);
    const filename = Object.keys(archive.files).find((name) => name.endsWith('.txt'));

    assert.ok(filename?.startsWith('submission-123_'));
    assert.ok(filename);
    const file = archive.file(filename);
    assert.ok(file);
    const contents = await file.async('string');
    assert.match(contents, /A searchable guide to campus services\./);
    assert.doesNotMatch(contents, /Modular distributed client-server model|high throughput/);
  });

  it('surfaces evaluator outages instead of returning fabricated scores', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error('evaluator unavailable');
    };

    try {
      await assert.rejects(
        submitToHackEvalAts(Buffer.from('submission zip'), []),
        /evaluator unavailable/
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
