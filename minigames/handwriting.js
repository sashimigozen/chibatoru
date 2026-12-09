const createHandwriting = (canvas, onChange) => {
  const ctx = canvas.getContext('2d');
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#111';
  ctx.fillStyle = '#111';
  let pointer = null;
  let lastPoint = null;
  let hasInk = false;

  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height
    };
  }
  canvas.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    lastPoint = point(event);
    ctx.beginPath();
    ctx.arc(lastPoint.x, lastPoint.y, ctx.lineWidth / 2, 0, 2 * Math.PI);
    ctx.fill();
    hasInk = true;
    onChange(true);
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer !== event.pointerId) return;
    const next = point(event);
    ctx.beginPath();
    ctx.moveTo(lastPoint.x, lastPoint.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    lastPoint = next;
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(eventName, event => {
      if (pointer === event.pointerId) pointer = null;
    });
  }
  return {
    clear() {
      if (pointer !== null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pointer = null;
      lastPoint = null;
      hasInk = false;
      onChange(false);
    },
    image() { return hasInk ? canvas.toDataURL() : ''; }
  };
};
