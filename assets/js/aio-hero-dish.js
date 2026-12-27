/* Decorative motion layered over the original photograph; no extra media. */
(() => {
  'use strict';
  const sky = document.querySelector('[data-aio-hero-dish]');
  const photo = sky?.querySelector('img');
  const toggle = document.querySelector('[data-aio-hero-motion-toggle]');
  const label = toggle?.querySelector('span');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  if (!photo || !toggle || !label || media.matches || navigator.connection?.saveData) return;

  // A small, transparent overlay in the empty sky. Its clock is shared with the
  // dish, so pausing, leaving the viewport and hiding the tab also stop the show.
  function createNewYear() {
    const midnight = Date.parse('2027-01-01T00:00:00+01:00');
    const day = 86400000;
    const now = Date.now(), end = midnight + 2 * day;
    if (!(now >= midnight - 5 * day && now < end)) return;

    const layer = document.createElement('canvas');
    const ctx = layer.getContext('2d');
    if (!ctx) return;
    layer.className = 'ao-new-year-sky';
    layer.setAttribute('aria-hidden', 'true');
    Object.assign(layer.style, {
      position: 'absolute', display: 'block', top: '0', zIndex: '2', pointerEvents: 'none'
    });
    sky.append(layer);
    let width, height, radius, baseline;
    const words = sky.parentElement.querySelectorAll('h1 [data-evergreen]');
    const intro = sky.parentElement.querySelector('.aio-v2-hero-copy > p[data-evergreen]');

    function fit({left, w}) {
      const rect = photo.getBoundingClientRect();
      const mobile = photo.currentSrc.includes('orbit-aio-mobile.webp');
      let start = mobile ? 2 : rect.width * .415;
      if (!mobile) {
        const range = document.createRange();
        for (const word of words) {
          range.selectNodeContents(word);
          start = Math.max(start, range.getBoundingClientRect().right - rect.left + 8);
        }
      }
      // Stay left of the feed arm, even when object-fit crops a tablet image.
      const edge = Math.min(rect.width, left + w * (mobile ? .259 : .62));
      width = Math.min(edge - start, rect.height * (mobile ? .85 : .53));
      height = Math.min(rect.height * (mobile ? .81 : .57), width * 1.77);
      if (!mobile && intro) height = Math.min(height, intro.getBoundingClientRect().top - rect.top - 4);
      layer.hidden = width < 46 || height < 56;
      layer.style.display = layer.hidden ? 'none' : 'block';
      if (layer.hidden) return;
      layer.style.left = (start + (edge - start - width) / 2) + 'px';
      layer.style.width = width + 'px';
      layer.style.height = height + 'px';
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      layer.width = Math.ceil(width * ratio);
      layer.height = Math.ceil(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      radius = Math.min(width * .405, height * .305);
      baseline = height * .765;
    }

    function glint(x, y, size, alpha) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fff4d8';
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, r = k % 2 ? size * .18 : size;
        ctx.lineTo(x + Math.cos(a) * r * .78, y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Fixed directions and phases: no particle allocation or random flicker per frame.
    const sparks = Array.from({length: 74}, (_, i) => {
      const a = i * 2.39996, speed = .46 + .53 * ((i * 13) % 31) / 30;
      return {x: Math.cos(a) * speed, y: Math.sin(a) * speed, phase: i * 1.37};
    });
    function burst(t, x, y, size, tint, count) {
      if (t < -.82 || t > 2.65) return;
      if (t < 0) {
        const u = -t / .82;
        const px = x + size * (.19 * u + .045 * Math.sin(5 * u));
        const py = y + size * (u * .6 + u * u * 1.32);
        const trail = ctx.createLinearGradient(px, py, px, py + size * .46);
        trail.addColorStop(0, '#fff3cc');
        trail.addColorStop(1, '#ffb57800');
        ctx.globalAlpha = (1 - u * u) * .85;
        ctx.strokeStyle = trail;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px + 1, py + size * .18, px + size * .1, py + size * .46);
        ctx.stroke();
        glint(px, py, size * .065, 1 - u);
        return;
      }
      const age = t / 2.65;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
      glow.addColorStop(0, tint + '88');
      glow.addColorStop(.4, tint + '36');
      glow.addColorStop(1, tint + '00');
      ctx.globalAlpha = .8 * (1 - age) ** 3;
      ctx.fillStyle = glow;
      ctx.fillRect(x - size, y - size, size * 2, size * 2);
      const reach = 1 - Math.exp(-2.2 * t);
      const tail = 1 - Math.exp(-2.2 * Math.max(0, t * .72 - .21));
      const fall = .53 * age * age;
      ctx.lineWidth = Math.max(.82, size / 82);
      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const s = sparks[i], dx = size * s.x, dy = size * s.y;
        const px = x + dx * reach, py = y + dy * reach + size * fall;
        const light = (1 - age ** 1.5) * (.79 + .21 * Math.sin(s.phase + t * 7));
        ctx.globalAlpha = light * .83;
        ctx.strokeStyle = i % 4 ? tint : '#ffedb9';
        ctx.beginPath();
        ctx.moveTo(x + dx * tail, y + dy * tail + size * fall * .74);
        ctx.quadraticCurveTo(x + dx * (tail + reach) / 2, py - dy * (reach - tail) * .5 - size * fall * .14, px, py);
        ctx.stroke();
        ctx.globalAlpha = light;
        ctx.fillStyle = i % 3 ? '#fff4df' : tint;
        const dot = Math.max(1.3, size * .024) * (1 - age * .44);
        ctx.fillRect(px - dot / 2, py - dot / 2, dot, dot);
        if (i % 9 === 0) glint(px, py, Math.max(2, size * .049), light);
      }
      if (t < .67) glint(x, y, size * .15, 1 - t / .67);
    }

    function draw(time) {
      if (layer.hidden || !width) return;
      ctx.clearRect(0, 0, width, height);
      const middle = width / 2, high = height * .32;
      const cycle = time % 8.4;
      burst(cycle + .52, middle, high, radius, '#ffc477', 74);
      burst(cycle - 1.94, width * .31, high * .88, radius * .62, '#ff99a5', 44);
      burst(cycle - 2.49, width * .69, high * 1.14, radius * .69, '#ffe2ad', 52);
      burst(cycle - 4.5, middle, high, radius, '#ffa274', 74);
      burst(cycle - 6.28, width * .28, high, radius * .51, '#ffb2b8', 42);
      burst(cycle - 7.88, middle, high, radius, '#ffc477', 74);

      // Warm lettering, with a moving star tracing a shallow orbital arc.
      const fontSize = Math.min(width * .325, height * .23);
      ctx.font = 'italic ' + fontSize + 'px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.globalAlpha = .96;
      const foil = ctx.createLinearGradient(0, baseline - fontSize * .7, 0, baseline);
      foil.addColorStop(0, '#ffce8b');
      foil.addColorStop(.43, '#fff3d4');
      foil.addColorStop(1, '#ffa372');
      ctx.fillStyle = foil;
      ctx.shadowColor = '#ff996580';
      ctx.shadowBlur = 9;
      ctx.fillText('2027', middle, baseline, width * .79);
      ctx.shadowBlur = 0;
      const span = fontSize * 2.32, x = middle - span / 2, y = baseline + fontSize * .28;
      const line = ctx.createLinearGradient(x, y, x + span, y);
      line.addColorStop(0, '#ffad6e00');
      line.addColorStop(.48, '#ffd89f');
      line.addColorStop(1, '#ffad6e00');
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(middle, baseline, x + span, y - fontSize * .2);
      ctx.stroke();
      const p = (time % 4.2) / 4.2;
      glint(x + span * p, y - fontSize * p * (.56 - .36 * p), fontSize * .15, Math.sin(p * Math.PI));
    }

    const timer = setTimeout(() => {
      remove();
      show = undefined;
    }, end - now);
    function remove() {
      clearTimeout(timer);
      layer.remove();
    }
    return { fit, draw, remove };
  }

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
    uniform float glint;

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
      // Only the movable assembly tracks the sky. Follow the lower contour
      // of the reflector, leaving the mount, ground and planet in place.
      float base = 594. - .68 * max(0., p.x - 1372.);
      float area = smoothstep(1028., 1072., p.x) *
        (1. - smoothstep(1742., 1774., p.x)) *
        smoothstep(76., 107., p.y) * (1. - smoothstep(base - 22., base + 14., p.y));
      float dish = smoothstep(0., .0012, abs(tilt)) * area;
      vec2 lampDelta = (p - vec2(1567., 625.)) * vec2(.83, 1.);
      float lampR = length(lampDelta);
      float halo = (1. - smoothstep(1., 30., lampR));
      vec3 planet = planetGlow(p);
      if (dish < .005 && halo < .005 && length(planet) < .001) {
        gl_FragColor = vec4(0.); return;
      }

      vec2 arm = p - vec2(1530., 522.);
      float a = tilt;
      float c = cos(a), s = sin(a);
      vec2 moved = vec2(c * arm.x + s * arm.y, -s * arm.x + c * arm.y);
      vec2 src = clamp(uv + (moved - arm) / crop.zw, 0., 1.);
      vec3 color = texture2D(photo, src).rgb;

      float center = 1. - smoothstep(1., 16., lampR);
      color *= 1. - (1. - pulse) * center * .68;
      color += pulse * halo * halo * vec3(.39, .17, .035);
      // A warm specular glint at the feed when tracking settles. Sample in
      // the moving coordinates of the photo so the reflection stays attached.
      vec2 d = abs(moved + vec2(1530., 522.) - vec2(1277., 198.));
      float shine = max(0., 1. - length(d) / 52.);
      vec2 ray = max(vec2(0.), 1. - d / 22.);
      float line = ray.x * (1. - smoothstep(.2, 1.5, d.y)) +
                   ray.y * (1. - smoothstep(.2, 1.5, d.x));
      color += glint * (.48 * shine * shine * shine + .59 * line) * vec3(1., .64, .36);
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
  let show, redraw, align, elapsed = 0, last;
  function canPlay() { return !ended && visible && !paused && !document.hidden; }
  function stopClock() {
    cancelAnimationFrame(raf);
    raf = 0;
    last = undefined;
  }
  function stopDish() {
    if (!show) stopClock();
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
    show?.remove();
    show = undefined;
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
    toggle.dataset.paused = String(paused);
    toggle.title = label.textContent = paused ? 'Wznów animację grafiki' : 'Wstrzymaj animację grafiki';
    sync();
  }
  function frame(now) {
    raf = 0;
    if (!canPlay() || (!redraw && !show)) { last = undefined; return; }
    last ??= now;
    const dt = now - last;
    // The effect is slow; cap sustained painting at around 20–24 fps.
    if (dt >= 40) {
      elapsed += Math.min(dt, 180) / 1000;
      last = now;
      redraw?.(elapsed);
      show?.draw(elapsed);
    }
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    sky.dataset.aioSkyPlaying = String(canPlay());
    if (!canPlay()) { stopClock(); return; }
    if (!started) { void start(); return; }
    if ((redraw || show) && !raf) raf = requestAnimationFrame(frame);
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
    show?.fit(box);
    show?.draw(elapsed);
  }

  // One slow adjustment, a steady lock, then a soft return. Quintic easing
  // gives zero velocity and acceleration at both stops, without overshoot.
  function ease(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * t * (10 + t * (6 * t - 15));
  }
  function angle(time) {
    const t = time % 36;
    return .011 * (ease(t / 7) - ease((t - 17) / 8));
  }
  async function start() {
    if (!canPlay() || started) return;
    started = true;
    try {
      await photo.decode();
      if (ended || !photo.naturalWidth) { finish(); return; }
      stars.hidden = true;
      sky.append(stars);
      show = createNewYear();
      alignScene();
      if ('ResizeObserver' in window) {
        resize = new ResizeObserver(alignScene);
        resize.observe(photo);
      }
      photo.addEventListener('load', alignScene);
      toggle.addEventListener('click', change);
      toggle.title = label.textContent;
      toggle.hidden = stars.hidden;
      if (show) sync();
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
      const glint = gl.getUniformLocation(program, 'glint');
      let source = '';

      redraw = (time) => {
        gl.uniform1f(tilt, angle(time));
        gl.uniform1f(spin, (time % 74) * Math.PI * 2 / 74);
        const beat = .5 - .5 * Math.cos((time % 6) * Math.PI * 2 / 6);
        gl.uniform1f(pulse, .4 + .45 * beat);
        const t = time % 36;
        gl.uniform1f(glint, ease((t - 4.7) / 2.2) - ease((t - 7) / 3.3));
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
