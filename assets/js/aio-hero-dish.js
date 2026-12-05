/* One short, local motion pass over the existing photograph. No extra media. */
(() => {
  'use strict';
  const sky = document.querySelector('[data-aio-hero-dish]');
  const photo = sky?.querySelector('img');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  if (!photo || media.matches || navigator.connection?.saveData) return;

  const vertex = `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = vec2(position.x * .5 + .5, .5 - position.y * .5);
      gl_Position = vec4(position, 0., 1.);
    }`;
  const fragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 uv;
    uniform sampler2D photo;
    uniform vec4 crop;
    uniform float tilt;
    void main() {
      // Both source crops use the same material coordinates (desktop pixels).
      vec2 p = crop.xy + uv * crop.zw;
      float area = smoothstep(1020., 1090., p.x) *
        (1. - smoothstep(1737., 1774., p.x)) *
        smoothstep(75., 117., p.y) * (1. - smoothstep(536., 581., p.y));
      if (area < .005) { gl_FragColor = vec4(0.); return; }
      vec2 arm = p - vec2(1510., 541.);
      float a = tilt * area;
      float c = cos(a), s = sin(a);
      vec2 moved = vec2(c * arm.x + s * arm.y, -s * arm.x + c * arm.y);
      vec2 src = clamp(uv + (moved - arm) / crop.zw, 0., 1.);
      gl_FragColor = vec4(texture2D(photo, src).rgb, smoothstep(.005, .42, area));
    }`;

  let ended = false, running = false, visibility, raf = 0, canvas, gl, texture, program, buffer;
  let resize;
  function finish() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    visibility?.disconnect();
    resize?.disconnect();
    media.removeEventListener?.('change', reduce);
    document.removeEventListener('visibilitychange', hide);
    if (gl) {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
    canvas?.remove();
  }
  function reduce(e) { if (e.matches) finish(); }
  function hide() { if (document.hidden && running) finish(); }

  function positionFraction(value) {
    if (value === 'left' || value === 'top') return 0;
    if (value === 'right' || value === 'bottom') return 1;
    return value?.endsWith('%') ? Number.parseFloat(value) / 100 : .5;
  }

  // Tilt, pause briefly, then settle back at the original position.
  const keyframes = [[0, 0], [1.65, .054], [2.12, .054], [3.42, -.026], [4.5, 0]];
  function angle(time) {
    for (let i = 1; i < keyframes.length; i++) {
      const [end, b] = keyframes[i];
      if (time <= end) {
        const [start, a] = keyframes[i - 1];
        const f = (1 - Math.cos(Math.PI * (time - start) / (end - start))) / 2;
        return a + (b - a) * f;
      }
    }
    return 0;
  }
  async function start() {
    if (ended || running || document.hidden) return;
    running = true;
    try {
      await photo.decode();
      if (ended || document.hidden || !photo.naturalWidth) { finish(); return; }
      const source = photo.currentSrc;
      const mobile = source.includes('orbit-aio-mobile.webp');
      if (!mobile && !source.includes('orbit-aio-hero.webp')) { finish(); return; }

      canvas = document.createElement('canvas');
      canvas.className = 'ao-dish-motion';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener('webglcontextlost', finish, { once: true });
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false,
        stencil: false, premultipliedAlpha: false, powerPreference: 'low-power' });
      if (!gl) { finish(); return; }
      function compile(type, code) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader);
          throw new Error('Unsupported dish animation');
        }
        return shader;
      }
      const vs = compile(gl.VERTEX_SHADER, vertex);
      const fs = compile(gl.FRAGMENT_SHADER, fragment);
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { finish(); return; }
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const pos = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0);
      gl.uniform4f(gl.getUniformLocation(program, 'crop'),
        mobile ? 860 : 0, 0, mobile ? 1080 : 1942, 809);
      const tilt = gl.getUniformLocation(program, 'tilt');

      function align() {
        if (photo.currentSrc !== source) { finish(); return; }
        const rect = photo.getBoundingClientRect();
        const scale = Math.max(rect.width / photo.naturalWidth, rect.height / photo.naturalHeight);
        if (!(scale > 0)) { finish(); return; }
        const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
        const [x, y] = getComputedStyle(photo).objectPosition.split(' ');
        Object.assign(canvas.style, {
          left: (rect.width - w) * positionFraction(x) + 'px',
          top: (rect.height - h) * positionFraction(y) + 'px',
          width: w + 'px', height: h + 'px'
        });
        const ratio = Math.min(1.35, devicePixelRatio || 1, 1600 / w, 960 / h);
        canvas.width = Math.max(1, Math.round(w * ratio));
        canvas.height = Math.max(1, Math.round(h * ratio));
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      align();
      if (ended) return;
      sky.append(canvas);
      if ('ResizeObserver' in window) {
        resize = new ResizeObserver(align);
        resize.observe(photo);
      }
      let begin, last = -Infinity;
      function frame(now) {
        if (ended || document.hidden || photo.currentSrc !== source) { finish(); return; }
        begin ??= now;
        const elapsed = (now - begin) / 1000;
        if (elapsed >= 4.5) { finish(); return; }
        // The slow mechanical motion does not need 60 paints per second.
        if (now - last >= 29) {
          gl.uniform1f(tilt, angle(elapsed));
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          last = now;
        }
        raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);
    } catch (_) {
      // The unmodified photo stays visible on browsers without WebGL.
      finish();
    }
  }

  media.addEventListener?.('change', reduce);
  document.addEventListener('visibilitychange', hide);
  if ('IntersectionObserver' in window) {
    visibility = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void start();
      else if (running) finish();
    }, { threshold: .12 });
    visibility.observe(sky);
  } else void start();
})();
