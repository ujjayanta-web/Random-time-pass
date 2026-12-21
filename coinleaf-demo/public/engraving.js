/* Fine-line printing, the kind on banknotes and cheques. */

const WAVE = 192; // the length of one wave on the leaf
const SLACK = WAVE / 4; // how far each set of waves can slide to either side

/** Clears a canvas, sizes it for the screen's sharpness and returns a pen for it. */
function prepare(canvas, width, height) {
  const sharp = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * sharp);
  canvas.height = Math.round(height * sharp);
  const pen = canvas.getContext('2d');
  pen.scale(sharp, sharp);
  return pen;
}

/** Colours what has been drawn, all in one go: far quicker than drawing every line with a gradient. */
function dye(pen, width, height, stops) {
  const ink = pen.createLinearGradient(0, 0, width, 0);
  for (const [at, colour] of stops) ink.addColorStop(at, colour);
  pen.globalCompositeOperation = 'source-in';
  pen.globalAlpha = 1;
  pen.fillStyle = ink;
  pen.fillRect(-SLACK, 0, width + 2 * SLACK, height);
}

/** Heights from 0 to 1 for a soft-edged shape, at half size. `paint` draws the shape with the pen it is given. */
function relief(width, height, softness, paint) {
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  // Only the shadow lands on the canvas: a blur that every browser can do.
  pen.shadowColor = '#000';
  pen.shadowBlur = softness;
  pen.shadowOffsetX = w * 2;
  pen.translate(-w * 2, 0);
  pen.scale(0.5, 0.5);
  paint(pen);
  const { data } = pen.getImageData(0, 0, w, h);
  return (x, y) => {
    const column = Math.round(x / 2);
    const row = Math.round(y / 2);
    return column < 0 || row < 0 || column >= w || row >= h ? 0 : data[(row * w + column) * 4 + 3] / 255;
  };
}

/**
 * The page behind everything. Level lines swell and rise over a bitcoin sign on
 * the left and a rupee sign on the right, as an engraver would show them.
 */
export function engraveField(canvas, { width, height, left, right }) {
  const pen = prepare(canvas, width, height);
  const middle = width / 2;
  const size = Math.max(360, Math.min(700, width * 0.5));

  const raised = relief(width, height, size / 60, (shape) => {
    shape.fillStyle = '#000';
    shape.font = `800 ${size}px Anek, sans-serif`;
    const base = 66 + size * 0.72;
    // Few fonts have a bitcoin sign, so it is built from a B and its four bars.
    const b = shape.measureText('B').width;
    const x = Math.min(middle - b * 1.02, width * 0.035);
    shape.fillText('B', x, base);
    for (const bar of [0.27, 0.5]) {
      shape.fillRect(x + b * bar, base - size * 0.72, size * 0.075, size * 0.12);
      shape.fillRect(x + b * bar, base - size * 0.02, size * 0.075, size * 0.1);
    }
    const r = shape.measureText('₹').width;
    shape.fillText('₹', Math.max(middle + r * 0.06, width * 0.965 - r), base);
  });

  const gap = 6;
  const lift = 9;
  for (let y = gap; y < height + lift; y += gap) {
    const top = [];
    const bottom = [];
    for (let x = 0; x <= width + 4; x += 4) {
      const up = raised(x, y);
      const thick = 0.45 + 1.35 * up;
      top.push([x, y - lift * up - thick]);
      bottom.push([x, y - lift * up + thick]);
    }
    pen.globalAlpha = Math.max(0, Math.min(1, (height - y) / 260)); // fades out down the page
    pen.beginPath();
    for (const [x, at] of top) pen.lineTo(x, at);
    for (const [x, at] of bottom.reverse()) pen.lineTo(x, at);
    pen.fill();
  }
  dye(pen, width, height, [[0.5, left], [0.5, right]]);
}

/**
 * The background of the leaf: two sets of waves that weave through each other,
 * changing colour from one side to the other. Each has a layer of its own, a
 * little wider than the leaf, so they can move without being drawn again.
 */
export function printLeaf(layers, { width, height, from, to }) {
  [1, -1].forEach((way, n) => {
    Object.assign(layers[n].style, { left: `${-SLACK}px`, width: `${width + 2 * SLACK}px`, height: `${height}px` });
    const pen = prepare(layers[n], width + 2 * SLACK, height);
    pen.translate(SLACK, 0);
    pen.lineWidth = 0.75;
    for (let y = -40; y < height + 40; y += 9) {
      pen.beginPath();
      for (let x = -SLACK; x <= width + SLACK + 8; x += 8) {
        const swell = 15 + 11 * Math.sin((x / width) * Math.PI * 2);
        pen.lineTo(x, y + way * swell * Math.sin((x / WAVE) * Math.PI * 2 + (y / 74) * way));
      }
      pen.stroke();
    }
    dye(pen, width, height, [[0.12, from], [0.88, to]]);
  });
}

/** Slides the two sets of waves past each other, so each amount gets a weave of its own. */
export function turnLeaf(layers, amount) {
  const along = ((Math.log10(1 + amount) * 0.54) % 1) * 2 - 1; // from -1 to 1
  layers[0].style.transform = `translateX(${along * SLACK}px)`;
  layers[1].style.transform = `translateX(${-along * SLACK}px)`;
}
