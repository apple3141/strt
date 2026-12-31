/*
 * Alberi – biomes: purely cosmetic styles for the board.
 *
 * Every biome has a background for each of the (up to 10) regions and is
 * switched on by the class `biome-<id>` on <body> (a biome with a `base` also
 * gets the class of that one); index.html holds the CSS
 * for what is planted, the dots and the colours of each biome. The chosen
 * biome is a setting of the player, saved in the browser (not part of links).
 *
 * The pixel textures and figures are drawn here (original pixel art).
 *
 * The file works in the browser (as the global object `AlberiBiomes`) and in
 * Node.js (via require); drawing textures needs a browser.
 */
(function (root) {
  'use strict';

  const CLASSIC_COLORS = [
    '#f4b6b6', '#b6d7f4', '#c8e6b0', '#f9e2a6', '#d9c2ef',
    '#f7c9a8', '#a8e6df', '#e8b9d9', '#d6d6a5', '#c4c9f2',
  ];

  // Ten patterns for black & white, each still easy to tell apart.
  const BW_PATTERNS = [
    '#ffffff',
    '#d9d9d9',
    'repeating-linear-gradient(45deg, #fff 0 4px, #bdbdbd 4px 6px)',
    'repeating-linear-gradient(-45deg, #fff 0 4px, #8c8c8c 4px 5px)',
    'radial-gradient(circle, #7a7a7a 1.4px, #fff 1.6px) 0 0 / 7px 7px',
    'repeating-conic-gradient(#e6e6e6 0 25%, #fff 0 50%) 0 0 / 12px 12px',
    'repeating-linear-gradient(0deg, #fff 0 4px, #a6a6a6 4px 5px)',
    'repeating-linear-gradient(90deg, #f2f2f2 0 4px, #9e9e9e 4px 5px)',
    'repeating-linear-gradient(45deg, transparent 0 5px, #b0b0b0 5px 6px), ' +
      'repeating-linear-gradient(-45deg, #fff 0 5px, #b0b0b0 5px 6px)',
    '#ededed',
  ];

  // Abstract: loud colours, chosen for the largest possible distance between any
  // two of them and to white (which stands for ruled-out cells in this biome).
  const ABSTRACT_COLORS = [
    '#ff00ff', '#00ff00', '#0080ff', '#ffc000', '#ff4040',
    '#0000c0', '#008000', '#804000', '#00c0c0', '#800040',
  ];

  // Space: dark nebula colours with a few stars on top.
  const STARS =
    'radial-gradient(1px 1px at 20% 30%, #fff 50%, transparent 51%), ' +
    'radial-gradient(1px 1px at 70% 60%, #dfe6ff 50%, transparent 51%), ' +
    'radial-gradient(1.5px 1.5px at 45% 85%, #fff 50%, transparent 51%), ' +
    'radial-gradient(1px 1px at 85% 15%, #fff 50%, transparent 51%)';
  const SPACE_COLORS = [
    '#2b3a8c', '#5a2a82', '#11606e', '#7a2b55', '#2f6b3a',
    '#6b4a1e', '#3d2a7a', '#1e4f7a', '#6e2a2a', '#4a4a6e',
  ];

  const BIOMES = [
    { id: 'classic', name: 'Classic', colors: CLASSIC_COLORS },
    { id: 'meadow', name: 'Meadow', colors: CLASSIC_COLORS },
    {
      id: 'spring',
      name: 'Spring',
      colors: [
        '#f9d5e5', '#d5f0c9', '#fdf3c4', '#cde7f7', '#e8d5f5',
        '#ffe1c9', '#c9f0e8', '#f7c6d0', '#e0f0b8', '#d9dcf7',
      ],
    },
    {
      id: 'summer',
      name: 'Summer',
      colors: [
        '#ffe08a', '#9be3a8', '#8fd3ff', '#ffb38a', '#f7a8c4',
        '#c5e88a', '#ffd0a1', '#a8e0e0', '#e6c3ff', '#fff09a',
      ],
    },
    {
      id: 'autumn',
      name: 'Autumn',
      colors: [
        '#e9a86b', '#c9b27a', '#f2c879', '#b88a6a', '#e6b89c',
        '#a9b86e', '#f0d0a0', '#d4805a', '#e8c39e', '#c99a8b',
      ],
    },
    {
      id: 'winter',
      name: 'Winter',
      colors: [
        '#dbe9f6', '#bcd3ec', '#f2f5f9', '#cdd3f0', '#cdeeee',
        '#e4dcf2', '#b3d4e6', '#e8eef2', '#c6e2f2', '#d7dfe8',
      ],
    },
    { id: 'bw', name: 'Black & white', colors: BW_PATTERNS },
    {
      id: 'space',
      name: 'Space',
      colors: SPACE_COLORS.map(function (color) {
        return STARS + ', ' + color;
      }),
    },
    { id: 'abstract', name: 'Abstract', colors: ABSTRACT_COLORS },
    // Like Abstract; finished rows and columns are removed from the view (see index.html).
    { id: 'reduce', name: 'Reduce', colors: ABSTRACT_COLORS, base: 'abstract' },
    { id: 'pixel', name: 'Pixel blocks', colors: null }, // textures, drawn on first use
  ];

  const DEFAULT_BIOME = 'classic';
  const STORAGE_KEY = 'alberi-biome';

  function find(id) {
    return (
      BIOMES.find(function (biome) {
        return biome.id === id;
      }) || null
    );
  }

  /** The saved biome, or the default one. */
  function load(storage) {
    try {
      const id = storage.getItem(STORAGE_KEY);
      if (find(id)) return id;
    } catch (error) {
      // No storage: default biome.
    }
    return DEFAULT_BIOME;
  }

  function save(storage, id) {
    try {
      storage.setItem(STORAGE_KEY, id);
      return true;
    } catch (error) {
      return false;
    }
  }

  // --- Pixel art ---

  /** Small deterministic random numbers, so the textures look the same every time. */
  function createRng(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  const TEXTURE_SIZE = 16;

  // Each texture: base colours (picked at random per pixel) and extra details.
  const TEXTURES = [
    { name: 'grass', colors: ['#5fa83a', '#549c31', '#6cb844', '#4b8f2b'] },
    { name: 'dirt', colors: ['#8b5a2b', '#7a4e25', '#9c6a3a', '#6e4420'] },
    { name: 'sand', colors: ['#e8d68a', '#dcc878', '#f0e09a', '#d6c070'] },
    { name: 'stone', colors: ['#8d8d8d', '#7d7d7d', '#9b9b9b', '#858585'], cracks: '#5f5f5f' },
    { name: 'water', colors: ['#3f76e4', '#3769d6', '#4a82ee'], waves: '#7fa8f5' },
    { name: 'planks', colors: ['#b8945f', '#ad8954', '#c29e69'], planks: '#7d5f35' },
    { name: 'snow', colors: ['#f4f8fb', '#e9f0f6', '#ffffff'] },
    { name: 'brick', colors: ['#a8473a', '#9a3f33', '#b55245'], bricks: '#cbbcae' },
    { name: 'clay', colors: ['#d08a5a', '#c47e4f', '#d99666'] },
    { name: 'crystal', colors: ['#8e62c9', '#7f55b8', '#a275dc'], shine: '#d9c2ff' },
  ];

  function paintTexture(texture, seed) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TEXTURE_SIZE;
    const g = canvas.getContext('2d');
    const random = createRng(seed);
    for (let y = 0; y < TEXTURE_SIZE; y++) {
      for (let x = 0; x < TEXTURE_SIZE; x++) {
        g.fillStyle = texture.colors[Math.floor(random() * texture.colors.length)];
        g.fillRect(x, y, 1, 1);
      }
    }
    const dot = function (color, x, y) {
      g.fillStyle = color;
      g.fillRect(x, y, 1, 1);
    };
    if (texture.cracks) {
      for (let i = 0; i < 14; i++) dot(texture.cracks, Math.floor(random() * 16), Math.floor(random() * 16));
    }
    if (texture.waves) {
      for (const y of [3, 8, 13]) {
        for (let x = 0; x < 16; x++) if ((x + y) % 6 < 3) dot(texture.waves, x, y + ((x >> 1) % 2));
      }
    }
    if (texture.planks) {
      for (const y of [3, 7, 11, 15]) for (let x = 0; x < 16; x++) dot(texture.planks, x, y);
      [[5, 0], [12, 4], [2, 8], [9, 12]].forEach(function ([x, y]) {
        for (let i = 0; i < 3; i++) dot(texture.planks, x, y + i);
      });
    }
    if (texture.bricks) {
      for (const y of [3, 7, 11, 15]) for (let x = 0; x < 16; x++) dot(texture.bricks, x, y);
      for (let row = 0; row < 4; row++) {
        const offset = row % 2 ? 4 : 0;
        for (const x of [offset, offset + 8]) for (let i = 0; i < 3; i++) dot(texture.bricks, x % 16, row * 4 + i);
      }
    }
    if (texture.shine) {
      [[3, 3], [4, 4], [10, 5], [11, 6], [6, 11], [7, 12], [13, 12]].forEach(function ([x, y]) {
        dot(texture.shine, x, y);
      });
    }
    return canvas.toDataURL();
  }

  /** Pixel art from rows of characters; `palette` maps characters to colours ('.' = empty). */
  function pixelSvg(rows, palette) {
    let rects = '';
    rows.forEach(function (row, y) {
      for (let x = 0; x < row.length; x++) {
        const color = palette[row[x]];
        if (color) rects += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + color + '"/>';
      }
    });
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + rows[0].length + ' ' + rows.length +
      '" shape-rendering="crispEdges">' + rects + '</svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }

  // A little explorer with a hat – planted instead of trees in "Pixel blocks".
  const FIGURE = pixelSvg(
    [
      '...hhhh...',
      '..hhhhhh..',
      '.HHHHHHHH.',
      '...ssss...',
      '...sese...',
      '...ssss...',
      '..tttttt..',
      '.stttttts.',
      '.stttttts.',
      '..tbbbbt..',
      '...pp.pp..',
      '...pp.pp..',
      '...kk.kk..',
    ],
    { h: '#8a5a2b', H: '#6b4420', s: '#f1c27d', e: '#2b2b2b', t: '#2a9d8f', b: '#6b4420', p: '#3a4a8c', k: '#3b2a1a' }
  );

  // A small flower, used instead of the dots in "Pixel blocks".
  const FLOWER = pixelSvg(
    ['.r.', 'ryr', '.r.', '.g.', 'gg.'],
    { r: '#e8505b', y: '#f9c74f', g: '#2f7d32' }
  );

  let pixelColors = null;

  /** The region backgrounds of a biome (CSS values). */
  function regionBackgrounds(id) {
    const biome = find(id) || find(DEFAULT_BIOME);
    if (biome.id !== 'pixel') return biome.colors;
    if (!pixelColors) {
      pixelColors = TEXTURES.map(function (texture, index) {
        return 'url(' + paintTexture(texture, 101 + index * 7) + ') 0 0 / 100% 100%';
      });
    }
    return pixelColors;
  }

  /** Switches the page to a biome: the class on <body> and the images its CSS uses. */
  function apply(id) {
    const biome = find(id) || find(DEFAULT_BIOME);
    BIOMES.forEach(function (b) {
      document.body.classList.toggle('biome-' + b.id, b.id === biome.id || b.id === biome.base);
    });
    document.body.style.setProperty('--pixel-figure', FIGURE);
    document.body.style.setProperty('--pixel-flower', FLOWER);
    return biome.id;
  }

  const AlberiBiomes = {
    BIOMES: BIOMES,
    DEFAULT_BIOME: DEFAULT_BIOME,
    STORAGE_KEY: STORAGE_KEY,
    find: find,
    load: load,
    save: save,
    regionBackgrounds: regionBackgrounds,
    apply: apply,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AlberiBiomes;
  } else {
    root.AlberiBiomes = AlberiBiomes;
  }
})(this);
