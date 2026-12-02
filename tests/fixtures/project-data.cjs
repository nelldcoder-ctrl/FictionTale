module.exports = {
  'characters.v1': [
    {
      id: 'character-1',
      name: 'Mira',
      image: 'data:image/png;base64,AA==',
      gallery: 'https://assets.example.test/mira.webp\nhttps://assets.example.test/mira.webp',
    },
  ],
  'stories.v1': [
    {
      id: 'story-1',
      title: 'The Lantern',
      text: '## Chapter 1: Arrival\n\n![Lantern](https://assets.example.test/lantern.png)',
    },
  ],
  'cinema-scenes.v1': {
    'story-1': {
      version: 3,
      chapters: [{
        id: 'chapter-id-1',
        title: 'Prologue',
        scenes: [{
          id: 'scene-id-1',
          title: 'At the gate',
          order: 1,
          blocks: [{
            id: 'block-id-1',
            type: 'dialogue',
            order: 1,
            text: 'Welcome.',
            characterId: 'character-1',
          }],
        }],
      }],
    },
  },
};
