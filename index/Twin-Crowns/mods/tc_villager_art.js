/* Shared low-poly villager rigs. The four body batches and four limb batches use the same instance pools. */
(() => {
  'use strict';

  // Material channels match the engine's livery shader.
  const SKIN = 0;
  const CLOTH = 1;
  const TROUSERS = 2;
  const HAIR = 3;
  const FIXED = 4;
  const LINEN = 0xd7c3a0;
  const LEATHER = 0x50392b;
  const BOOTS = 0x352622;
  const BRASS = 0xc19a5c;

  function outfit(variant, part, { box, cylinder, sphere, paint, merge, attribute }) {
    const pieces = [];
    const channels = [];
    function set(geometry, channel, color, x, y, z, yaw = 0, lean = 0) {
      if (lean) geometry.rotateZ(lean);
      if (yaw) geometry.rotateY(yaw);
      geometry.translate(x, y, z);
      paint(geometry, color);
      pieces.push(geometry);
      channels.push(channel);
    }
    function block(w, h, d, channel, color, x, y, z, lean = 0) {
      set(box(w, h, d), channel, color, x, y, z, 0, lean);
    }
    function ring(top, bottom, h, depth, channel, color, x, y, z, sides = 6, open = false) {
      const geometry = cylinder(top, bottom, h, sides, 1, open);
      geometry.rotateY(Math.PI / sides);
      geometry.scale(1, 1, depth);
      set(geometry, channel, color, x, y, z);
    }
    function oval(w, h, d, channel, color, x, y, z) {
      const geometry = sphere(1, 6, 4);
      geometry.scale(w, h, d);
      set(geometry, channel, color, x, y, z);
    }

    if (part === 'body') {
      // A long hem, tapered waist and broad shoulder line stay readable above the rooftops.
      ring(.164, variant === 1 ? .257 : .214, .187, .76, CLOTH, 0xc6b59e, 0, .45, 0);
      ring(.245, .159, .26, .68, CLOTH, 0xfff4dc, 0, .677, 0, 6, true);
      ring(.153, .246, .05, .7, CLOTH, 0xf4e5cb, 0, .831, 0);
      ring(.168, .174, .048, .79, FIXED, LEATHER, 0, .55, 0);
      block(.046, .037, .018, FIXED, BRASS, .025, .55, .129);
      block(.088, .105, .074, FIXED, 0x785537, -.143, .487, .084, -.13);
      ring(.07, .082, .082, .88, SKIN, 0xffffff, 0, .875, 0, 5, true);
      oval(.135, .157, .13, SKIN, 0xffffff, 0, 1.01, .005);
      block(.035, .043, .032, SKIN, 0xcda98d, 0, 1.009, .127);
      for (const side of [-1, 1]) {
        block(.024, .017, .013, FIXED, 0x302824, .057 * side, 1.035, .116);
      }
      block(.041, .012, .013, SKIN, 0x995f55, 0, .969, .109);

      if (variant === 0) {
        // Rolled felt cap and a pale turned collar.
        ring(.151, .16, .075, .93, HAIR, 0xffffff, 0, 1.112, -.008);
        ring(.128, .187, .082, .91, CLOTH, 0xa9aa89, 0, 1.158, -.01);
        block(.155, .036, .041, FIXED, LINEN, 0, .829, .107);
      } else if (variant === 1) {
        // Linen coif and work apron.
        ring(.129, .165, .093, .94, FIXED, LINEN, 0, 1.111, -.006);
        for (const side of [-1, 1]) {
          block(.042, .158, .132, FIXED, LINEN, .121 * side, 1.02, -.032, .09 * side);
        }
        block(.218, .227, .024, FIXED, 0xb19775, 0, .459, .145);
        block(.119, .133, .029, FIXED, LINEN, 0, .667, .136);
      } else if (variant === 2) {
        // Cropped hood over a wool mantle.
        oval(.174, .187, .148, CLOTH, 0xb8c3ab, 0, 1.041, -.049);
        ring(.115, .267, .105, .7, CLOTH, 0xb1bdab, 0, .807, 0);
        block(.034, .032, .023, FIXED, BRASS, .076, .797, .155);
      } else {
        // Parted hair, a short beard and a cross-body leather strap.
        ring(.105, .146, .088, .98, HAIR, 0xffffff, 0, 1.104, -.013);
        block(.193, .085, .076, HAIR, 0xc1b5a0, 0, 1.055, -.086);
        block(.128, .055, .045, HAIR, 0xc8b8a4, 0, .922, .075);
        block(.038, .278, .028, FIXED, LEATHER, .026, .695, .151, -.45);
      }
    } else if (part.startsWith('leg')) {
      const side = part === 'leg-left' ? -1 : 1;
      ring(.086, .068, .356, .92, TROUSERS, 0xffffff, .104 * side, -.181, 0, 5, true);
      block(.15, .13, .205, FIXED, BOOTS, .106 * side, -.405, .039);
    } else {
      const side = part === 'arm-left' ? -1 : 1;
      ring(.068, .048, .266, .98, CLOTH, 0xe2dec8, .217 * side, -.146, 0, 6, true);
      ring(.052, .049, .047, 1.05, FIXED, LINEN, .217 * side, -.284, 0, 5, true);
      block(.087, .085, .082, SKIN, 0xffffff, .217 * side, -.337, .006);
    }

    const geometry = merge(pieces);
    const channelValues = new Float32Array(geometry.attributes.position.count);
    let offset = 0;
    pieces.forEach((piece, index) => {
      const count = piece.attributes.position.count;
      channelValues.fill(channels[index], offset, offset + count);
      offset += count;
      piece.dispose();
    });
    geometry.setAttribute('aPart', attribute(channelValues));
    return geometry;
  }

  window.__tcVillagerArt = { outfit };
})();
