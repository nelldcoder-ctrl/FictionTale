const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const domain = require('../domain.js');
const projectData = require('./fixtures/project-data.cjs');

describe('story chapter parsing', () => {
  it('preserves chapter offsets, heading lengths, and word counts', () => {
    const source = 'Prologue text\n\n## Chapter 1: Arrival\nOne bright morning.\nChapter 2: Return\nThe end.';
    const chapters = domain.parseStoryChapters(source, {
      plainText: (line) => line.replace(/^#+\s*/, ''),
    });

    assert.deepEqual(chapters.map(({ title, start, headingLength, words }) => (
      { title, start, headingLength, words }
    )), [
      { title: 'Chapter 1: Arrival', start: 15, headingLength: 21, words: 3 },
      { title: 'Chapter 2: Return', start: 57, headingLength: 17, words: 2 },
    ]);
    assert.equal(chapters[0].end, chapters[1].start);
    assert.equal(chapters[1].end, source.length);
  });

  it('returns no chapters for ordinary prose', () => {
    assert.deepEqual(domain.parseStoryChapters('A short story without headings.'), []);
  });
});

describe('FictionCinema chapter matching', () => {
  it('uses stable chapter IDs when titles are duplicated or renamed', () => {
    const chapters = [
      { id: 'chapter-a', title: 'Prologue' },
      { id: 'chapter-b', title: 'A New Name' },
    ];
    const organization = [
      { chapterId: 'chapter-b', title: 'Old Name', scene: 'scene-b' },
      { chapterId: 'chapter-a', title: 'Prologue', scene: 'scene-a' },
    ];
    const result = domain.matchCinemaChapterRecords(chapters, organization);

    assert.deepEqual(result.matches.map((record) => record.scene), ['scene-a', 'scene-b']);
    assert.deepEqual(result.unmatchedChapters, []);
    assert.deepEqual(result.unmatchedRecords, []);
  });

  it('matches duplicate legacy titles by occurrence only when both sides are unambiguous in count', () => {
    const chapters = [{ title: 'Prologue' }, { title: '  prologue  ' }];
    const records = [
      { title: 'PROLOGUE', scene: 'first' },
      { title: 'Prologue', scene: 'second' },
    ];
    const result = domain.matchCinemaChapterRecords(chapters, records);

    assert.deepEqual(result.matches.map((record) => record.scene), ['first', 'second']);
    assert.deepEqual(result.unmatchedChapters, []);
  });

  it('leaves ambiguous unmatched legacy records unattached', () => {
    const result = domain.matchCinemaChapterRecords(
      [{ title: 'Prologue' }, { title: 'Prologue' }],
      [{ title: 'Prologue', scene: 'only-record' }],
    );

    assert.deepEqual(result.matches, [null, null]);
    assert.equal(result.unmatchedChapters.length, 2);
    assert.equal(result.unmatchedRecords.length, 1);
  });
});

describe('project backup image handling', () => {
  it('collects and deduplicates nested image sources with useful labels', () => {
    const images = domain.collectProjectBackupImages(projectData, domain.validImageSource);
    const bySource = new Map(images.map((image) => [image.source, image]));

    assert.equal(bySource.size, 3);
    assert.deepEqual([...bySource.get('https://assets.example.test/mira.webp').labels], [
      'characters.v1[0].gallery[1]',
      'characters.v1[0].gallery[2]',
    ]);
    assert.ok(bySource.has('https://assets.example.test/lantern.png'));
    assert.ok(bySource.has('data:image/png;base64,AA=='));
  });

  it('rewrites nested image fields, galleries, and markdown without changing other data', () => {
    const rewritten = domain.rewriteProjectBackupImages(projectData, new Map([
      ['https://assets.example.test/mira.webp', 'data:image/webp;base64,BA=='],
      ['https://assets.example.test/lantern.png', 'data:image/png;base64,CA=='],
    ]));

    assert.equal(rewritten['characters.v1'][0].gallery,
      'data:image/webp;base64,BA==\ndata:image/webp;base64,BA==');
    assert.equal(rewritten['stories.v1'][0].text,
      '## Chapter 1: Arrival\n\n![Lantern](data:image/png;base64,CA==)');
    assert.equal(rewritten['cinema-scenes.v1']['story-1'].chapters[0].scenes[0].blocks[0].text, 'Welcome.');
  });

  it('rejects non-string values in image fields', () => {
    assert.throws(
      () => domain.collectProjectBackupImages({ characters: [{ image: { url: 'bad' } }] }),
      /invalid image data/,
    );
  });
});

describe('image URL validation', () => {
  it('accepts supported image sources and rejects non-web protocols', () => {
    assert.equal(domain.validImageSource('data:image/png;base64,AA=='), true);
    assert.equal(domain.validImageSource('https://assets.example.test/image.png'), true);
    assert.equal(domain.validImageSource('http://assets.example.test/image.png'), true);
    assert.equal(domain.validImageSource('blob:https://example.test/id'), false);
    assert.equal(domain.validImageSource('javascript:alert(1)'), false);
    assert.equal(domain.validImageSource(undefined), false);
  });
});

describe('FictionCinema backup validation', () => {
  it('normalizes scene data while preserving chapter, scene, location, and block ordering', () => {
    const normalized = domain.normalizeCinemaSceneOrganization({
      projectId: 'project-from-record',
      storyId: 'story-from-record',
      chapters: [{
        id: 'chapter-id',
        title: '  Prologue  ',
        scenes: [
          { id: 'scene-later', title: 'Later', order: 2, locationId: 'location-2', blocks: [] },
          {
            id: 'scene-first',
            title: 'First',
            order: 1,
            locationId: 'location-1',
            blocks: [
              { id: 'block-later', type: 'dialogue', order: 2, text: 'Second' },
              { id: 'block-first', type: 'narration', order: 1, text: 'First' },
            ],
          },
        ],
      }],
    }, 'fallback-project', 'fallback-story');

    assert.equal(normalized.projectId, 'project-from-record');
    assert.equal(normalized.storyId, 'story-from-record');
    assert.equal(normalized.chapters[0].title, 'Prologue');
    assert.deepEqual(normalized.chapters[0].scenes.map(({ id, order }) => ({ id, order })), [
      { id: 'scene-first', order: 1 },
      { id: 'scene-later', order: 2 },
    ]);
    assert.equal(normalized.chapters[0].scenes[0].locationId, 'location-1');
    assert.deepEqual(normalized.chapters[0].scenes[0].blocks.map(({ id, order }) => ({ id, order })), [
      { id: 'block-first', order: 1 },
      { id: 'block-later', order: 2 },
    ]);
  });

  it('accepts valid scene organizations and rejects duplicate stable IDs', () => {
    assert.doesNotThrow(() => domain.validateProjectSceneBackup(projectData['cinema-scenes.v1']));
    const invalid = structuredClone(projectData['cinema-scenes.v1']);
    invalid['story-1'].chapters[0].scenes[0].blocks.push({
      ...invalid['story-1'].chapters[0].scenes[0].blocks[0],
      text: 'Duplicate ID',
    });

    assert.throws(() => domain.validateProjectSceneBackup(invalid), /invalid FictionCinema block details/);
  });

  it('continues to accept legacy organizations without version 3 identifiers', () => {
    assert.doesNotThrow(() => domain.validateProjectSceneBackup({
      'legacy-story': { chapters: [{ title: 'Chapter 1', scenes: [{ title: 'Scene 1' }] }] },
    }));
  });
});

describe('ZIP byte generation', () => {
  it('creates a valid store-only ZIP with the requested UTF-8 entries and content', () => {
    const bytes = domain.zipBytes([
      { name: 'index.html', content: '<h1>Story</h1>' },
      { name: 'assets/é.png', content: new Uint8Array([0, 1, 2, 255]) },
    ]);
    const archive = Buffer.from(bytes);
    const endOfDirectoryOffset = archive.length - 22;
    const centralDirectoryOffset = archive.readUInt32LE(endOfDirectoryOffset + 16);
    const entryCount = archive.readUInt16LE(endOfDirectoryOffset + 10);
    const extracted = new Map();
    let localOffset = 0;
    while (archive.readUInt32LE(localOffset) === 0x04034b50) {
      const method = archive.readUInt16LE(localOffset + 8);
      const size = archive.readUInt32LE(localOffset + 18);
      const nameLength = archive.readUInt16LE(localOffset + 26);
      const extraLength = archive.readUInt16LE(localOffset + 28);
      const nameStart = localOffset + 30;
      const contentStart = nameStart + nameLength + extraLength;
      const name = archive.subarray(nameStart, nameStart + nameLength).toString('utf8');
      extracted.set(name, archive.subarray(contentStart, contentStart + size));
      assert.equal(method, 0);
      assert.equal(archive.readUInt32LE(localOffset + 22), size);
      localOffset = contentStart + size;
    }

    assert.equal(localOffset, centralDirectoryOffset);
    assert.equal(archive.readUInt32LE(centralDirectoryOffset), 0x02014b50);
    assert.equal(entryCount, 2);
    assert.equal(extracted.get('index.html').toString('utf8'), '<h1>Story</h1>');
    assert.deepEqual([...extracted.get('assets/é.png')], [0, 1, 2, 255]);
  });
});
