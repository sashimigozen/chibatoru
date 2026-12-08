const maxBytes = 150000;
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function isInk(png) {
  return png.length >= 24 && png.length <= maxBytes && png.subarray(0, 8).equals(signature)
    && png.readUInt32BE(16) > 0 && png.readUInt32BE(16) <= 1000
    && png.readUInt32BE(20) > 0 && png.readUInt32BE(20) <= 500;
}

function answerInk(value) {
  if (typeof value !== 'string' || value.length > maxBytes * 4 / 3 + 24
    || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return '';
  return isInk(Buffer.from(value.slice(22), 'base64')) ? value : '';
}

module.exports = { answerInk };
