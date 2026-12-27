// The swimmer: Daily Joy's drawn animals, floating in a swim ring on your water.
// Everything is SVG text, so it looks the same on every phone and needs no pictures to load.
// Swimmer.draw({ kind, mood }) is the animal in its ring (the waterline is at y 166), Swimmer.head(kind) is just the head.
var Swimmer = (function () {
  'use strict';

  function el(d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '"' + (extra || '') + '/>'; }
  function oval(x, y, rx, ry, fill, extra) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' + (extra || '') + '/>'; }
  function box(x, y, w, h, r, fill, extra) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + fill + '"' + (extra || '') + '/>'; }
  function line(d, c, w) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
  function both(s) { return s + '<g transform="matrix(-1 0 0 1 200 0)">' + s + '</g>'; }   // the same on the other side

  // ---------- The animals ----------
  // The head is centred on 100,98 and the top of it is at y 56. ears go behind the head, face goes on it.
  var KINDS = {
    '🐱': { main: '#f7a94b', dark: '#e2872a', light: '#fff1dc',
      ears: both(el('M58 84 L56 40 Q57 34 63 38 L92 60 Z', '#f7a94b') + el('M63 72 L62 48 L80 61 Z', '#ffc9c4')),
      face: line('M100 57 V71 M88 59 L90 69 M112 59 L110 69', '#e2872a', 5) + oval(100, 116, 21, 14, '#fff1dc') + both(line('M66 112 L47 108 M66 118 L48 121', '#c9742a', 2.4)),
      tail: line('M130 160 Q168 160 160 126', '#f7a94b', 13), nose: '#f0728a' },
    '🐶': { main: '#d79a62', dark: '#8f5a34', light: '#fff0dd',
      ears: '', over: both(el('M66 62 Q42 60 43 96 Q45 122 58 118 Q70 110 70 78 Z', '#8f5a34')),
      face: oval(82, 92, 15, 18, '#b9794a') + oval(100, 115, 25, 18, '#fff0dd'),
      tail: line('M130 158 Q154 154 156 134', '#d79a62', 13), nose: '#4a2f22', bigNose: true, tongue: true },
    '🐰': { main: '#f3ecf7', dark: '#d9cbe4', light: '#ffffff',
      ears: both(el('M70 70 Q52 8 72 6 Q92 6 92 62 Z', '#f3ecf7') + el('M75 60 Q64 18 73 16 Q84 18 84 58 Z', '#ffc3d3')),
      face: oval(100, 116, 19, 13, '#ffffff'), tail: oval(136, 160, 13, 13, '#ffffff'), nose: '#f0728a', teeth: true },
    '🦊': { main: '#f2783c', dark: '#c9531d', light: '#fff4e8',
      ears: both(el('M57 86 L48 36 Q49 28 57 33 L94 60 Z', '#f2783c') + el('M48 36 Q49 28 57 33 L64 38 L51 52 Z', '#5a3426') + el('M61 70 L59 48 L78 62 Z', '#fff4e8')),
      face: el('M55 104 Q74 98 88 110 Q100 120 112 110 Q126 98 145 104 Q138 140 100 140 Q62 140 55 104 Z', '#fff4e8'),
      tail: line('M128 162 Q172 166 168 128', '#f2783c', 22) + oval(168, 124, 11, 13, '#fff4e8'), nose: '#5a3426' },
    '🐼': { main: '#ffffff', dark: '#3a3644', light: '#ffffff', limbs: '#3a3644',
      ears: both(oval(64, 62, 17, 17, '#3a3644')),
      face: both('<ellipse cx="80" cy="98" rx="14" ry="17" transform="rotate(24 80 98)" fill="#3a3644"/>'), eyes: '#ffffff', tail: '', nose: '#3a3644' },
    '🐥': { main: '#ffd54a', dark: '#f2b01e', light: '#fff0b3', limbs: '#ffc62e', feet: '#f58a2e',
      ears: '', top: line('M100 58 Q96 44 88 42 M100 58 Q102 42 110 40', '#f2b01e', 5),
      face: '', tail: '', beak: true },
    '🦄': { main: '#fbf3ff', dark: '#e2cdf4', light: '#ffffff',
      ears: both(el('M66 74 L62 44 Q64 38 70 42 L88 60 Z', '#fbf3ff') + el('M70 64 L68 50 L79 60 Z', '#ffc3e0')),
      top: el('M91 60 L100 20 L109 60 Z', '#ffcf4d') + line('M94 50 L107 45 M96 39 L105 35', '#f2a93b', 3) +
        el('M108 58 Q134 50 146 76 Q156 104 146 128 Q138 116 140 104 Q128 100 130 86 Q116 82 108 58 Z', '#ff9ed2') + el('M124 62 Q148 66 150 98 Q142 92 138 80 Q128 76 124 62 Z', '#a99bff'),
      face: oval(100, 118, 25, 15, '#ffe3f1'), tail: line('M130 160 Q160 162 158 132', '#ff9ed2', 13) + line('M134 166 Q168 172 168 146', '#a99bff', 7), nose: '#e58ab8', nostrils: true },
    '🐢': { main: '#8ed16f', dark: '#5fae4a', light: '#f6edc4', shell: true,
      ears: '', face: both(oval(68, 82, 5, 4, '#74bf58')) + oval(100, 66, 7, 4, '#74bf58'), tail: '', nose: '', nostrils: true }
  };

  var PARTY = el('M74 66 L100 14 L126 66 Q100 54 74 66 Z', '#a855f7') + line('M83 48 L112 38 M78 60 L120 52', '#ffd34d', 5) + oval(100, 14, 8, 8, '#ff7eb0');
  var NAMES = { '🐱': 'Kitten', '🐶': 'Puppy', '🐰': 'Bunny', '🦊': 'Fox', '🐼': 'Panda', '🐥': 'Chick', '🦄': 'Unicorn', '🐢': 'Turtle' };

  function head(k, mood) {
    var s = k.ears + oval(100, 98, 47, 42, k.main) + (k.face || '') + (k.over || '') + (k.top || '');
    var sleepy = mood === 'sleepy', happy = mood === 'happy' || mood === 'party';
    // eyes
    var ey = 97, dark = k.eyes || '#3a2a33';
    s += '<g class="p-eyes">';
    if (sleepy) s += both(line('M73 98 Q80 104 87 98', dark, 4));
    else if (happy) s += both(line('M73 100 Q80 91 87 100', dark, 4.4));
    else s += both(oval(80, ey, k.eyes ? 6 : 7, k.eyes ? 7 : 8.6, dark) + oval(k.eyes ? 81 : 82.4, ey - 3, k.eyes ? 2.6 : 2.7, k.eyes ? 3 : 2.7, k.eyes ? '#3a2a33' : '#fff'));
    s += '</g>';
    s += both(oval(65, 111, 7.5, 5, '#ff8fa3', ' fill-opacity=".55"'));
    // nose and mouth
    if (k.beak) s += el('M86 108 Q100 98 114 108 Q100 124 86 108 Z', '#f58a2e') + line('M88 108.5 Q100 113 112 108.5', '#cf6a17', 2);
    else {
      if (k.nose && !k.nostrils) s += k.bigNose ? oval(100, 107, 8, 6, k.nose) : el('M94 106 H106 Q104 113 100 113 Q96 113 94 106 Z', k.nose);
      if (k.nostrils) s += both(oval(94, 112, 2, 2.6, k.nose || '#4c8a3a'));
      if (k.tongue && !sleepy) s += el('M94 119 H106 V126 Q100 134 94 126 Z', '#ff7f93');
      if (k.teeth) s += box(96, 118, 8, 8, 2, '#fff', ' stroke="#d9cbe4" stroke-width="1"');
      s += line(k.nostrils ? 'M91 120 Q100 128 109 120' : 'M91 116 Q95.500 121 100 115 Q104.500 121 109 116', k.eyes ? '#3a3644' : '#5a3a3f', 2.8);
    }
    return '<g class="p-head">' + s + (mood === 'party' ? PARTY : '') + '</g>';
  }
  function ring(front) {   // the back half goes behind the animal, the front half over it
    var d = front ? 'M44 160 A56 17 0 0 0 156 160' : 'M44 160 A56 17 0 0 1 156 160';
    return '<path d="' + d + '" fill="none" stroke="' + (front ? '#ff5d8f' : '#d83a70') + '" stroke-width="21" stroke-linecap="round"/>' +
      '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="21" stroke-dasharray="17 22" stroke-dashoffset="' + (front ? -14 : -10) + '" stroke-opacity="' + (front ? 1 : .8) + '"/>' +
      (front ? line('M52 158 A50 13 0 0 0 100 172', 'rgba(255,255,255,.45)', 3) : '');
  }
  var OPEN = '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" viewBox="';
  return {
    names: NAMES,
    head: function (kind) { return OPEN + '26 4 148 148">' + head(KINDS[kind] || KINDS['🐱']) + '</svg>'; },
    draw: function (o) {
      var k = KINDS[o.kind] || KINDS['🐱'], limbs = k.limbs || k.main;
      return OPEN + '24 2 152 190">' + ring(false) + (k.shell ? oval(100, 146, 44, 26, '#8a6a3f') : '') +
        oval(100, 150, 33, 28, k.main) + oval(100, 154, 21, 20, k.light) + ring(true) +
        both('<g class="p-arm"><ellipse cx="62" cy="150" rx="9" ry="18" transform="rotate(38 62 150)" fill="' + limbs + '"/></g>') + head(k, o.mood) + '</svg>';
    }
  };
})();
