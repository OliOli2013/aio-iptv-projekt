/* Decorative motion layered over the original photograph; no extra media. */
(() => {
  'use strict';
  const sky = document.querySelector('[data-aio-hero-dish]');
  const photo = sky?.querySelector('img');
  const toggle = document.querySelector('[data-aio-hero-motion-toggle]');
  const label = toggle?.querySelector('span');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  if (!photo || !toggle || !label || media.matches || navigator.connection?.saveData) return;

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
    uniform float spin;
    uniform float pulse;

    // Rotate cloud bands across a spherical surface, but keep the sunlit limb fixed.
    vec3 planetGlow(vec2 p) {
      vec2 n = (p - vec2(1660., 302.)) / 263.;
      float r2 = dot(n, n);
      if (p.y > 409. || p.x < 1540. || r2 > 1.025) return vec3(0.);
      // Mask against the foreground dish, including while it tilts.
      float behind = max(smoothstep(1741., 1779., p.x), 1. - smoothstep(81., 102., p.y));
      float edge = 1. - smoothstep(.96, 1.015, r2);
      float light = smoothstep(.16, .92, dot(n, vec2(.62, -.78)));
      float z = sqrt(max(.001, 1. - r2));
      float lon = atan(n.x, z) - spin;
      float lat = .90 * n.y + .24 * n.x;
      float bands = .5 + .27*sin(4.*lon + 26.*lat + .9*sin(2.*lon))
        + .15*cos(7.*lon - 18.*lat) + .08*sin(11.*lon + 41.*lat);
      return vec3(.145, .087, .069) * (bands - .27) * behind * edge * light;
    }

    void main() {
      // Both source crops use the same material coordinates (desktop pixels).
      vec2 p = crop.xy + uv * crop.zw;
      float area = smoothstep(1020., 1090., p.x) *
        (1. - smoothstep(1737., 1774., p.x)) *
        smoothstep(75., 117., p.y) * (1. - smoothstep(536., 581., p.y));
      float dish = abs(tilt) > .00006 ? smoothstep(.005, .42, area) : 0.;
      vec2 lampDelta = (p - vec2(1567., 625.)) * vec2(.83, 1.);
      float lampR = length(lampDelta);
      float halo = (1. - smoothstep(1., 30., lampR));
      vec3 planet = planetGlow(p);
      if (dish < .005 && halo < .005 && length(planet) < .001) {
        gl_FragColor = vec4(0.); return;
      }

      vec2 arm = p - vec2(1510., 541.);
      float a = tilt * area;
      float c = cos(a), s = sin(a);
      vec2 moved = vec2(c * arm.x + s * arm.y, -s * arm.x + c * arm.y);
      vec2 src = clamp(uv + (moved - arm) / crop.zw, 0., 1.);
      vec3 color = texture2D(photo, src).rgb;

      float center = 1. - smoothstep(1., 16., lampR);
      color *= 1. - (1. - pulse) * center * .68;
      color += pulse * halo * halo * vec3(.39, .17, .035);
      color += planet;
      gl_FragColor = vec4(clamp(color, 0., 1.), max(dish, max(smoothstep(0., .24, halo), smoothstep(.001, .008, length(planet)))));
    }`;

  // Positions on each original photo (the grids use half-resolution pixels),
  // clear of the dish, planet and horizon. Follow the actual object-fit crop.
  const starFields = {
    desktop: [[357,37], [456,46], [526,65], [595,48], [671,33], [713,62],
      [447,117], [524,152], [590,105], [483,196], [545,198], [422,166]],
    mobile: [[28,86], [67,99], [103,81], [140,95], [194,68], [231,71],
      [41,123], [86,144], [116,113], [50,178]]
  };
  const phases = [0.2, 4.7, 8.8, 1.7, 10.1, 6.4, 3.1, 11.6, 8.1, 5.4, 12.9, 2.7];
  const sizes = [8, 13, 9, 11, 8, 10, 10, 8, 12, 8, 10, 9];
  const stars = document.createElement('div');
  stars.className = 'ao-sky-stars';
  const points = [];
  for (let i = 0; i < phases.length; i++) {
    const star = document.createElement('i');
    star.style.setProperty('--ao-star-start', phases[i] + 's');
    star.style.setProperty('--ao-star-size', sizes[i] + 'px');
    stars.append(star);
    points.push(star);
  }

  let ended = false, started = false, visible = !('IntersectionObserver' in window);
  let paused = false, observer, resize, raf = 0, canvas, gl, texture, program, buffer;
  let redraw, align, elapsed = 0, last;
  function canPlay() { return !ended && visible && !paused && !document.hidden; }
  function stopClock() {
    cancelAnimationFrame(raf);
    raf = 0;
    last = undefined;
  }
  function stopDish() {
    stopClock();
    if (texture) gl.deleteTexture(texture);
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    texture = buffer = program = null;
    redraw = align = undefined;
    canvas?.remove();
  }
  function finish() {
    if (ended) return;
    ended = true;
    stopDish();
    stars.remove();
    delete sky.dataset.aioSkyPlaying;
    observer?.disconnect();
    resize?.disconnect();
    media.removeEventListener?.('change', reduce);
    document.removeEventListener('visibilitychange', sync);
    photo.removeEventListener('load', alignScene);
    toggle.removeEventListener('click', change);
    toggle.hidden = true;
  }
  function reduce(e) { if (e.matches) finish(); }
  function change() {
    paused = !paused;
    label.textContent = paused ? 'Wznów animację grafiki' : 'Wstrzymaj animację grafiki';
    sync();
  }
  function frame(now) {
    raf = 0;
    if (!canPlay() || !redraw) { last = undefined; return; }
    last ??= now;
    const dt = now - last;
    // The effect is slow; cap sustained painting at around 20–24 fps.
    if (dt >= 40) {
      elapsed += Math.min(dt, 180) / 1000;
      last = now;
      redraw(elapsed);
    }
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    sky.dataset.aioSkyPlaying = String(canPlay());
    if (!canPlay()) { stopClock(); return; }
    if (!started) { void start(); return; }
    if (redraw && !raf) raf = requestAnimationFrame(frame);
  }

  function positionFraction(value) {
    if (value === 'left' || value === 'top') return 0;
    if (value === 'right' || value === 'bottom') return 1;
    return value?.endsWith('%') ? Number.parseFloat(value) / 100 : .5;
  }

  function imageBox() {
    if (!photo.complete || !photo.naturalWidth) return;
    const rect = photo.getBoundingClientRect();
    const scale = Math.max(rect.width / photo.naturalWidth, rect.height / photo.naturalHeight);
    if (!(scale > 0)) return;
    const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
    const [x, y] = getComputedStyle(photo).objectPosition.split(' ');
    return {
      scale, w, h,
      left: (rect.width - w) * positionFraction(x),
      top: (rect.height - h) * positionFraction(y)
    };
  }
  function alignScene() {
    const box = imageBox();
    if (!box) return;
    const field = photo.currentSrc.includes('orbit-aio-mobile.webp') ? starFields.mobile :
      photo.currentSrc.includes('orbit-aio-hero.webp') ? starFields.desktop : [];
    points.forEach((star, i) => {
      const spot = field[i];
      star.hidden = !spot;
      if (!spot) return;
      star.style.left = (box.left + spot[0] * 2 * box.scale) + 'px';
      star.style.top = (box.top + spot[1] * 2 * box.scale) + 'px';
    });
    stars.hidden = !field.length;
    align?.(box);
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
    if (!canPlay() || started) return;
    started = true;
    try {
      await photo.decode();
      if (ended || !photo.naturalWidth) { finish(); return; }
      stars.hidden = true;
      sky.append(stars);
      alignScene();
      if ('ResizeObserver' in window) {
        resize = new ResizeObserver(alignScene);
        resize.observe(photo);
      }
      photo.addEventListener('load', alignScene);
      toggle.addEventListener('click', change);
      toggle.hidden = stars.hidden;
      canvas = document.createElement('canvas');
      canvas.className = 'ao-dish-motion';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener('webglcontextlost', stopDish, { once: true });
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false,
        stencil: false, premultipliedAlpha: false, powerPreference: 'low-power' });
      if (!gl) { stopDish(); return; }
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
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { stopDish(); return; }
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const pos = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0);
      const crop = gl.getUniformLocation(program, 'crop');
      const tilt = gl.getUniformLocation(program, 'tilt');
      const spin = gl.getUniformLocation(program, 'spin');
      const pulse = gl.getUniformLocation(program, 'pulse');
      let source = '';

      redraw = (time) => {
        gl.uniform1f(tilt, angle(time));
        gl.uniform1f(spin, (time % 34) * Math.PI * 2 / 34);
        const beat = .5 - .5 * Math.cos((time % 2.8) * Math.PI * 2 / 2.8);
        gl.uniform1f(pulse, .10 + .90 * Math.pow(beat, 1.45));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };

      align = ({w, h, left, top}) => {
        if (ended || !photo.complete || !photo.naturalWidth) return;
        if (photo.currentSrc !== source) {
          source = photo.currentSrc;
          const mobile = source.includes('orbit-aio-mobile.webp');
          if (!mobile && !source.includes('orbit-aio-hero.webp')) { finish(); return; }
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
          gl.uniform4f(crop, mobile ? 860 : 0, 0, mobile ? 1080 : 1942, 809);
        }
        Object.assign(canvas.style, {
          left: left + 'px', top: top + 'px',
          width: w + 'px', height: h + 'px'
        });
        const ratio = Math.min(1.35, devicePixelRatio || 1, 1500 / w, 880 / h);
        const iw = Math.max(1, Math.round(w * ratio));
        const ih = Math.max(1, Math.round(h * ratio));
        if (canvas.width !== iw || canvas.height !== ih) {
          canvas.width = iw;
          canvas.height = ih;
        }
        gl.viewport(0, 0, iw, ih);
        if (visible && !document.hidden) redraw(elapsed);
      };
      sky.insertBefore(canvas, stars);
      alignScene();
      sync();
    } catch (_) {
      // The photograph and CSS-based stars do not depend on WebGL.
      stopDish();
    }
  }

  media.addEventListener?.('change', reduce);
  document.addEventListener('visibilitychange', sync);
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= .12;
      sync();
    }, { threshold: .12 });
    observer.observe(sky);
  } else sync();
})();
