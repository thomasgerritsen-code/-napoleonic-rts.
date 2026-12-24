// How much beauty a device gets. "auto" looks at the graphics chip.
const LOOKS = {
  laag: { share: 0.45, detail: false, fine: false, near: 170, grass: 0, shadow: 1024, realShade: false, mirror: false, post: false, samples: 0, effects: { smoke: 320, flames: 420, pool: 500, embers: 160 } },
  hoog: { share: 1, detail: true, fine: false, near: 250, grass: 9000, shadow: 2048, realShade: true, mirror: false, post: true, samples: 4, effects: { smoke: 700, flames: 900, pool: 900, embers: 420 } },
  max: { share: 1, detail: true, fine: true, near: 340, grass: 22000, shadow: 4096, realShade: true, mirror: true, post: true, samples: 4, effects: { smoke: 1100, flames: 1700, pool: 1300, embers: 900 } }
};

export function chooseLook(want, renderer, touch) {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), chip = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const soft = /swiftshader|llvmpipe|software|basic render/i.test(chip), modest = /intel|mali|adreno|powervr|vivante/i.test(chip) && !/arc/i.test(chip);
  let name = LOOKS[want] ? want : touch || soft ? 'laag' : modest ? 'hoog' : 'max';
  // Without room for half-float pictures or big textures the fine look cannot be drawn.
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) name = 'laag';
  else if (name === 'max' && renderer.capabilities.maxTextureSize < 4096) name = 'hoog';
  return { name, ...LOOKS[name], smooth: name !== 'laag' || !touch && want === 'laag' };
}
