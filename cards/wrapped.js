/* AI Wrapped: backgrounds, card motion and the player.
   One file drives both outputs, so the stills are the film's final frames:
   - stills:  index.html?format=story#3    shows card 3 at its end state
   - film:    index.html?format=story&play  plays every card in sequence (space pauses, arrows seek)
   - frame:   index.html?format=story&play&t=12.5   renders one moment, for frame capture
   Motion rules come from a frame-by-frame study of the original: hard 0.3s pushes, fades, counts that ease out. */

const Q = new URLSearchParams(location.search);
const STORY = Q.get('format') !== 'post';            // 9:16 is the default since 2026-12-08
const PLAY = Q.has('play');
const ONLY = Q.has('only') ? parseInt(Q.get('only'), 10) : 0;   // ?play&only=13 plays one card and holds it (the showcase's left phone)
const FIXED_T = Q.has('t') ? parseFloat(Q.get('t')) : null;
const PHONE = Q.get('format') === 'phone';         // an iPhone's own proportions (1179 x 2556), for the showcase's phone screens
const W = 1080, H = PHONE ? 2341 : STORY ? 1920 : 1350;
if (Q.get('z')) {                                   // the viewer zooms rather than scales, so text stays sharp
  document.documentElement.style.zoom = Q.get('z');
  if (parseFloat(Q.get('z')) < 0.6) document.documentElement.style.setProperty('--grain', '0');  // the SVG grain moirés when zoomed down; the shader's grain still shows, and exports keep both
}
document.documentElement.style.setProperty('--h', H + 'px');
if (STORY) document.documentElement.classList.add('story');
if (PHONE) document.documentElement.classList.add('phone');
if (PLAY) document.documentElement.classList.add('play');

/* ---------- palettes, listed from the outside of a shape in to its core ---------- */
const PAL = {
  A: ['#3c5d17', '#e0574f', '#6a63f2', '#93c8f8', '#e8f7ff', '#ffffff'], // top songs: green, red, blue, sky, white
  B: ['#3a24c4', '#6b5cf6', '#8fd3f2', '#4f8c1a', '#a9e3c4', '#f3c07a'], // ripples: purple glow, lavender, thin sky rim, green body, mint core, orange at the hottest
  C: ['#6e2620', '#d9503f', '#33cf6a', '#d8eaff', '#4a8fef', '#9fdcff'], // rainbow arcs
  D: ['#3d6e19', '#e34b4b', '#7a6cf3', '#c9c8ff', '#eefbff', '#66d9cf'], // tally swoosh, teal pockets in the white
  E: ['#2f7a1f', '#d9433d', '#6f5ef0', '#a89cff', '#ece6ff', '#ffffff'],
};
const SHAPES = { none: 0, rings: 1, swoosh: 2, top: 3, rainbow: 4, edge: 5, rays: 6, full: 7, art: 8, 'swoosh-top': 9, 'rings-top': 10, side: 11 };

/* ---------- background renderer: one shared WebGL canvas, copied into each card ---------- */
const FRAG = `
precision highp float;
uniform vec2 res; uniform float t; uniform float g; uniform float seed; uniform int shape; uniform vec3 pal[6]; uniform float gamt;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }   /* a hash without diagonal patterning */
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float smax(float a, float b, float k){ float h = clamp(0.5 + 0.5*(b-a)/k, 0.0, 1.0); return mix(a, b, h) + k*h*(1.0-h); }
/* a thick band along a segment: 1 on its centre line, falling evenly to 0 at width w, so the colour bands come out even */
float tube(vec2 p, vec2 a, vec2 b, float w, float wob, float lobe, float ph){
  vec2 ab = b - a; float h = clamp(dot(p-a, ab)/dot(ab, ab), 0.0, 1.0);
  vec2 n = normalize(vec2(-ab.y, ab.x));
  float d = dot(p - a, n) + wob*sin(h*7.0 + ph);
  float wl = w*(1.0 + lobe*sin(h*13.0 - ph*1.3));
  float reveal = smoothstep(g*1.25, g*1.25 - 0.25, h);           /* streams in from its start on entry */
  return (1.0 - abs(d)/wl) * reveal * 0.95;
}
float ring(vec2 p, vec2 c, float r, float w){ return 1.0 - abs(length(p - c) - r)/w; }

float field(vec2 p, float A){
  float tt = t + seed*10.0;
  vec2 warp = 0.018*vec2(noise(p*3.0 + tt*0.15), noise(p*3.0 + 9.0 - tt*0.15)) - 0.009;
  p += warp;
  if (shape == 1 || shape == 10) {          /* ripples: filled crescents, thick in the middle, tapering, bent; bigger and hotter towards the edge */
    float cy = A*0.5;
    bool lower = p.y > cy;
    if (shape == 10 && lower) return -1.0;
    float py = lower ? A - p.y : p.y;                                 /* the bottom stack mirrors the top */
    float sc = cy/1.08;                                               /* spacing measured on the reference, scaled to this frame */
    float h = -1.0;
    for (int k = 0; k < 5; k++) {
      float fk = float(k);                                            /* 0 = outermost */
      float dist = (0.90 - fk*0.125)*sc;                              /* distance from the centre */
      float a = 0.44 - fk*0.075;                                      /* half width */
      float b = 0.062 - fk*0.007;                                     /* half thickness */
      float amp = 1.02 - fk*0.13;
      float appear = clamp(g*2.4 - (4.0 - fk)*0.28, 0.0, 1.0);        /* inner ones appear first, like the reference */
      float dx = p.x - 0.5;
      float yc = cy - dist + 0.45*dx*dx + 0.022*sin(tt*1.1 + fk*0.9);   /* the ends bend away from the centre; each one drifts */
      float br = 1.0 + 0.07*sin(tt*1.3 + fk*1.7);                          /* and breathes */
      float L = length(vec2(dx/(a*br), (py - yc)/(b*br)));
      h = max(h, amp*appear*exp(-L*L*1.05));                          /* a hot core with a long soft glow */
    }
    return h;
  }
  if (shape == 2 || shape == 9) {          /* swoosh: a lumpy mass from the top-left; 2 adds a band rising at the bottom */
    float a = tube(p, vec2(-0.15, 0.20), vec2(1.05, -0.02), 0.12, 0.05, 0.55, tt*0.6);
    float m1 = 1.0 - length((p - vec2(0.12, 0.10))/vec2(0.30, 0.14));
    float m2 = 1.0 - length((p - vec2(0.62, 0.06))/vec2(0.26, 0.10));
    float top = smax(a, smax(m1, m2, 0.12)*g, 0.12)*0.95;
    if (shape == 9) return max(top, (1.0 - length((p - vec2(0.95, A + 0.05))/vec2(0.55, 0.30)))*0.20*g);   /* only a faint glow along the bottom */
    float b2 = tube(p, vec2(-0.05, A + 0.10), vec2(1.25, A - 0.55), 0.15, 0.05, 0.45, tt*0.5 + 2.0);
    return max(top, b2*0.95);
  }
  if (shape == 3) {                         /* top: a wavy band across the top with a few lobes */
    float a = tube(p, vec2(-0.15, 0.10), vec2(1.15, 0.16), 0.16, 0.06, 0.35, tt*0.5);
    float b = 1.0 - length((p - vec2(0.78, 0.02))/vec2(0.30, 0.16));
    float c = 1.0 - length((p - vec2(0.18, 0.04))/vec2(0.24, 0.13));
    return smax(smax(a, b*g, 0.15), c*g, 0.15)*0.92;
  }
  if (shape == 4) {                         /* rainbow: two big arcs from opposite corners */
    float a = ring(p, vec2(1.45, A + 0.32), 0.98 + 0.02*sin(tt*0.4), 0.17);
    float b = ring(p, vec2(-0.42, -0.82), 1.02 + 0.02*sin(tt*0.35 + 1.0), 0.15);
    float reveal = smoothstep(0.0, 1.0, g);
    return max(a, b)*1.06*reveal;
  }
  if (shape == 5) {                         /* edge: a soft glow round the frame */
    float d = min(p.y + 0.10*noise(vec2(p.x*2.5 + tt*0.2, 1.0)), A - p.y + 0.10*noise(vec2(p.x*2.5 - tt*0.2, 5.0)));
    float corner = 0.35 + 0.65*pow(abs(p.x - 0.5)*2.0, 1.5);
    return (1.0 - d/0.30)*0.52*corner*g;
  }
  if (shape == 6) {                         /* rays: streaks out from the centre */
    vec2 q = p - vec2(0.5, A*0.5); float r = length(q), ang = atan(q.y, q.x) + tt*0.05;
    float streak = pow(abs(sin(ang*4.0 + noise(vec2(ang*2.0, 0.0))*2.0)), 14.0);
    return smoothstep(0.42, 1.15, r/(0.55 + 0.45*g))*streak*1.0;
  }
  if (shape == 7) {                         /* full: a large dim field */
    float n = noise(p*1.8 + vec2(tt*0.05, 2.0)) + 0.5*noise(p*3.6 - tt*0.04);       /* a dim field over the whole card, like the reference's photo */
    float vig = smoothstep(0.22, 0.62, p.y)*smoothstep(A - 0.15, A - 0.70, p.y);     /* dark behind the title and the caption */
    return (0.03 + 0.30*n)*vig*g;
  }
  if (shape == 8) {                         /* art: banded swirls filling a square */
    float n = noise(p*2.2 + vec2(seed*7.0, 0.0)) + 0.5*noise(p*4.4 + 3.0);
    return 0.15 + 0.62*n;
  }
  if (shape == 11) {                        /* side (the 16:9 showcase): a lumpy mass filling the right third, a faint glow at the left */
    float a = tube(p, vec2(0.92, -0.10), vec2(0.80, A + 0.10), 0.20, 0.06, 0.45, tt*0.5);
    float m1 = 1.0 - length((p - vec2(1.02, A*0.30))/vec2(0.26, 0.22));
    float m2 = 1.0 - length((p - vec2(0.90, A*0.85))/vec2(0.22, 0.18));
    float m3 = 1.0 - length((p - vec2(0.70, A*0.05))/vec2(0.20, 0.10));
    float right = smax(smax(a, m1*g, 0.12), smax(m2, m3, 0.1)*g, 0.12);
    float left = tube(p, vec2(-0.30, A*0.82), vec2(0.36, A + 0.16), 0.09, 0.05, 0.5, tt*0.7)*0.20;   /* a faint wavy band at the bottom left */
    return max(right, left);
  }
  return -1.0;
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y)/res.x;
  float A = res.y/res.x;
  float v = field(p, A);
  /* organic variation inside each shape, so the core breaks into pockets like the reference */
  float fb = noise(p*2.6 + vec2(t*0.08, seed*5.0))*0.65 + noise(p*5.2 - t*0.06)*0.35;
  v = v*(0.88 + 0.24*fb);
  /* the grain gradient: each pixel's position along the colour ramp is nudged by noise,
     so neighbouring colours stipple into each other at every transition instead of blurring */
  float n = hash(floor(gl_FragCoord.xy) + seed*13.0) - 0.5;   /* the grain holds still and the colour moves through it, like print grain; noise that changed every frame made the video files several times larger */
  float x = v + n*0.14*gamt;
  vec3 col = vec3(0.102);
  col = mix(col, pal[0], smoothstep(0.03, 0.14, x)*0.92);
  col = mix(col, pal[1], smoothstep(0.13, 0.25, x));
  col = mix(col, pal[2], smoothstep(0.25, 0.38, x));
  col = mix(col, pal[3], smoothstep(0.38, 0.56, x));
  col = mix(col, pal[4], smoothstep(0.58, 0.78, x));
  col = mix(col, pal[5], smoothstep(0.90, 1.04, x));
  float light = clamp((col.r + col.g + col.b)/3.0 - 0.1, 0.0, 1.0);
  col += n*(0.045 + 0.12*light)*gamt;                            /* and a little brightness grain, most where there is light */
  gl_FragColor = vec4(col, 1.0);
}`;

const BG = window.AIW_BG = (() => {
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const u = { res: U('res'), t: U('t'), g: U('g'), seed: U('seed'), shape: U('shape'), pal: U('pal'), gamt: U('gamt') };
  const GRAIN = parseFloat(Q.get('z') || 1) < 0.6 ? 0.4 : 1.0;   // grain strength; a zoomed-down view would moiré at full strength
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return function draw(target, shape, pal, t, g, seed) {
    const w = target.width, h = target.height;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(u.res, w, h); gl.uniform1f(u.t, t); gl.uniform1f(u.g, g); gl.uniform1f(u.seed, seed);
    gl.uniform1i(u.shape, SHAPES[shape] || 0); gl.uniform1f(u.gamt, GRAIN); gl.uniform3fv(u.pal, (PAL[pal] || PAL.A).flatMap(rgb));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    target.getContext('2d').drawImage(cv, 0, 0);
  };
})();

/* ---------- easing ---------- */
const clamp01 = x => Math.max(0, Math.min(1, x));
const easeOut = x => 1 - Math.pow(1 - clamp01(x), 4);
const easeInOut = x => { x = clamp01(x); return x < .5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3)/2; };

/* ---------- card set-up ---------- */
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.5c.6 5.6 4.9 9.9 10.5 10.5-5.6.6-9.9 4.9-10.5 10.5C11.4 16.9 7.1 12.6 1.5 12 7.1 11.4 11.4 7.1 12 1.5z" fill="currentColor"/></svg>';
const cards = [...document.querySelectorAll('.card')];
const stills = cards.filter(c => !c.classList.contains('lead'));
let seed = 0.13;

function parseNum(txt) {
  const m = txt.trim().match(/^([^\d]*)([\d,]+(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const dec = (m[2].split('.')[1] || '').length;
  return { value: parseFloat(m[2].replace(/,/g, '')), dec, comma: m[2].includes(','), prefix: m[1], suffix: m[3] };
}
const fmt = (n, spec) => {
  const s = n.toFixed(spec.dec);
  const [i, d] = s.split('.');
  return spec.prefix + (spec.comma ? (+i).toLocaleString('en-AU') : i) + (d ? '.' + d : '') + spec.suffix;
};

cards.forEach(card => {
  card.seed = (seed += 0.37);
  if (card.dataset.shape && card.dataset.shape !== 'none') {
    const cv = document.createElement('canvas'); cv.className = 'thermal'; cv.width = W; cv.height = H; card.prepend(cv); card.bg = cv;
  } else {
    card.style.background = 'radial-gradient(120% 80% at 50% 110%, #3a2f7a 0%, #1d1b33 45%, #141418 100%)';
  }
  const foot = document.createElement('div'); foot.className = 'foot';
  foot.innerHTML = `<div class="url">${(window.WRAPPED && window.WRAPPED.footer) || 'github.com/Riu-F/ai-wrapped'}</div>`;   // the footer link comes from the data
  card.appendChild(foot);

  /* what appears, and when (local seconds). Every element fades in, no slide, like the reference. */
  const items = [];
  const kids = [...card.children].filter(el => !el.matches('canvas.thermal, .foot'));
  let at = 0.45;
  kids.forEach(el => {
    const start = el.dataset.at ? parseFloat(el.dataset.at) : at;
    const group = el.matches('ol, .deck, .sum') ? [...el.children] : el.querySelectorAll('ol').length ? [...el.querySelectorAll('ol > li')] : null;
    if (group && !el.matches('div:not(.deck):not(.sum)')) {
      group.forEach((c, j) => items.push({ el: c, at: start + j*0.12, rise: el.matches('.deck') ? 60 : 0 }));
      at = start + group.length*0.12 + 0.4;
    } else {
      items.push({ el, at: start, rise: el.matches('.tcard') ? 60 : 0 });
      at = start + 0.5;
    }
  });
  card.items = items;

  /* counters: the hero number, summary numbers, and anything marked data-count */
  card.counters = [...card.querySelectorAll('.hero:not([data-static]), .sum .big, [data-count]')].map(el => {
    const spec = parseNum(el.textContent); if (!spec) return null;
    const host = items.find(i => i.el === el || i.el.contains(el));
    return { el, spec, at: el.dataset.countAt ? parseFloat(el.dataset.countAt) : (host ? host.at : 0.5),
             dur: parseFloat(el.dataset.countDur || 2.4) };
  }).filter(Boolean);

  /* milestone words while the count runs, then the card's own label (only where data-milestones is set) */
  if (card.dataset.milestones) {
    card.ms = JSON.parse(card.dataset.milestones);
    card.msLabel = card.querySelector('.label'); card.msLabelText = card.msLabel.textContent;
  }
});

/* trading cards and art squares: built once, their art drawn once */
document.querySelectorAll('.tcard').forEach(el => {
  const d = JSON.parse(el.dataset.tc);
  el.innerHTML = `<div class="body"><canvas class="stars"></canvas><div class="portrait"></div>
    <div class="name foil">${d.name}</div><div class="divider"></div>
    <div class="stats"><div><div class="k">${d.k1}</div><div class="v">${d.v1}</div></div><div><div class="k">${d.k2}</div><div class="v">${d.v2}</div></div></div></div>
    <div class="strip foil"><div class="mk"></div><div class="vt yr">2026 AI WRAPPED</div><div class="vt rk">${d.rank}</div></div>`;
  /* the splatter: sparkles thrown from the top right to the bottom left, as on the reference */
  const s = el.querySelector('.stars'); s.width = 500; s.height = 660; const x = s.getContext('2d');
  let r = 7 + el.textContent.length; const rnd = () => (r = (r*16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) {
    const u = rnd(), off = (rnd() + rnd() + rnd() - 1.5)*0.55;           // along the diagonal, clustered near it
    const px = (1 - u)*500 + off*260, py = u*660 + off*200;
    const a = (0.25 + 0.75*rnd())*(1 - Math.abs(off)*1.2);
    if (a <= 0) continue;
    const z = rnd() < 0.06 ? 3.2 : 0.6 + rnd()*1.4;
    x.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
    if (z > 3) { x.fillRect(px - z*2, py - .5, z*4, 1); x.fillRect(px - .5, py - z*2, 1, z*4); }   // a few four-point glints
    else x.fillRect(px, py, z, z);
  }
});
/* August as a calendar: a cell per day, lit by how long Claude was working that day */
document.querySelectorAll('.cal').forEach(el => {
  const mins = el.dataset.days.split(',').map(Number), max = Math.max(...mins), start = +el.dataset.start;
  let html = ['M','T','W','T','F','S','S'].map(d => `<div class="dow">${d}</div>`).join('') + '<div></div>'.repeat(start);
  mins.forEach((m, i) => {
    const k = m / max;
    html += `<div class="day" style="background:color-mix(in srgb, var(--accent) ${Math.round(k*100)}%, transparent);color:${k > .45 ? '#141414' : 'var(--accent)'}">${i + 1}</div>`;
  });
  el.innerHTML = html;
});
document.querySelectorAll('[data-art]').forEach(el => { const cv = document.createElement('canvas'); cv.dataset.pal = el.dataset.art; el.prepend(cv); });
function drawArt() {
  document.querySelectorAll('canvas[data-pal]').forEach(cv => {
    const r = cv.parentElement.getBoundingClientRect(); const s = Math.max(r.width, 200);
    cv.width = Math.round(s); cv.height = Math.round(s * (r.height / r.width || 1));
    BG(cv, 'art', cv.dataset.pal, 3, 1, (seed += 0.71) % 1);
  });
}
document.querySelectorAll('.orb').forEach(el => {
  el.style.cssText = 'width:520px;height:520px;border-radius:50%;background:conic-gradient(from var(--spin,200deg),#f59bd0,#a5a2f6,#7fd0f5,#d2ee7b,#f5b14a,#f59bd0);box-shadow:inset -60px -80px 120px rgba(0,0,0,.55), inset 40px 50px 80px rgba(255,255,255,.35), 0 0 120px rgba(165,162,246,.35);mask:radial-gradient(circle at 50% 50%, #000 0 64%, transparent 64.5%), radial-gradient(circle,#000 0 36%,transparent 36.5%);mask-composite:exclude;-webkit-mask-composite:xor';
});

/* fit hero numbers to the column (from the final value, so the size never jumps while counting) */
function fitHeroes() {
  document.querySelectorAll('.hero').forEach(h => {
    const max = W - 2*96; let size = parseFloat(getComputedStyle(h).fontSize);
    while (h.scrollWidth > max && size > 80) { size -= 4; h.style.fontSize = size + 'px'; }
  });
}

/* ---------- one card at local time lt ---------- */
function renderCard(card, lt) {
  const g = easeOut(lt / 1.8);                                       // shapes grow in over ~1.8s
  if (card.bg) BG(card.bg, card.dataset.shape, card.dataset.pal, lt, g, card.seed);
  card.items.forEach(i => {
    const o = easeOut((lt - i.at) / 0.45);
    i.el.style.opacity = o;
    i.el.style.translate = i.rise ? `0 ${((1 - o)*i.rise).toFixed(1)}px` : '';   // translate, not transform, so a card's tilt survives
  });
  card.counters.forEach(c => {
    if (!c.final) c.final = c.el.textContent;
    const x = (lt - c.at) / c.dur;
    if (x >= 1) { c.el.textContent = c.final; return; }
    let v;
    if (card.ms && c.el.matches('.hero')) v = milestoneCount(card, c, lt);
    else v = c.spec.value < 20 ? c.spec.value * clamp01(x) * 1.0001 : c.spec.value * easeOut(x);   // small numbers tick evenly
    c.el.textContent = fmt(c.spec.dec ? v : Math.floor(v), c.spec);
  });
  if (card.ms) milestoneLabel(card, lt);
  card.querySelectorAll('[data-node]').forEach(n => {
    const host = card.items.find(i => i.el.contains(n)); const base = host ? host.at : 0.5;
    n.style.opacity = easeOut((lt - base - parseInt(n.dataset.node)*0.35) / 0.45);
  });
  card.querySelectorAll('.tcard').forEach(tc => tc.style.setProperty('--shine', lt >= 29 ? '38%' : (38 + 46*Math.sin(lt*0.8 - 1.2)).toFixed(1) + '%'));  // the glare drifts across the foil
  card.querySelectorAll('.orb').forEach(o => o.style.setProperty('--spin', (200 + lt*25) + 'deg'));
}

/* count with a pause at each milestone, like the reference's 500 / 2,000 / 10,000 */
function milestoneCount(card, c, lt) {
  const stops = card.ms.map(m => m[0]).filter(v => v > 0).concat([c.spec.value]);
  const seg = c.dur / stops.length, hold = 0.35;
  let x = lt - c.at, from = 0;
  for (const s of stops) {
    if (x < seg - hold) return from + (s - from)*easeInOut(x / (seg - hold));
    if (x < seg) return s;
    x -= seg; from = s;
  }
  return c.spec.value;
}
function milestoneLabel(card, lt) {
  const c = card.counters.find(k => k.el.matches('.hero')); if (!c) return;
  const word = card.querySelector('.ms-word'), unit = card.querySelector('.unit');
  const done = lt - (c.at + c.dur);
  if (done > 0.4) {                                                   // landed: the count's words fade, then the card's own label
    card.msLabel.textContent = card.msLabelText; c.el.style.color = '';
    const out = 1 - easeOut((done - 0.4) / 0.35);                     // the count's words leave first...
    if (word) word.style.opacity = out; if (unit) unit.style.opacity = out;
    card.msLabel.style.opacity = easeOut((done - 0.85) / 0.4);       // ...then the label comes in, so they never sit on top of each other
    return;
  }
  const v = parseFloat(c.el.textContent.replace(/[^\d.]/g, '')) || 0;
  let tier = card.ms[0]; card.ms.forEach(m => { if (v >= m[0]) tier = m; });
  card.msLabel.style.opacity = 0;                                     // while counting: the word above, the unit below, nothing on top
  c.el.style.color = tier[2];
  if (word) { word.textContent = tier[1]; word.style.color = tier[2]; word.style.opacity = easeOut((lt - c.at) / 0.4); }
  if (unit) { unit.style.color = tier[2]; unit.style.opacity = easeOut((lt - c.at) / 0.4); }
}

/* ---------- stills: one card at its end state ---------- */
const PUSH = 0.32;
function showStill() {
  const n = parseInt(location.hash.slice(1), 10);
  document.body.className = n ? 'single' : 'overview';
  stills.forEach((c, i) => { c.classList.toggle('on', i + 1 === n); if (!n || i + 1 === n) renderCard(c, 30); });
  cards.filter(c => c.classList.contains('lead')).forEach(c => c.classList.remove('on'));
}

/* ---------- film: every card in turn, pushed up from below ---------- */
const starts = []; let total = 0;
cards.forEach(c => { starts.push(total); total += parseFloat(c.dataset.dur || 5); });
let bar;
function renderFilm(T) {
  T = Math.max(0, Math.min(total - 0.001, T));
  let i = 0; while (i + 1 < cards.length && starts[i + 1] <= T) i++;
  const lt = T - starts[i], p = i === 0 ? 1 : easeOut(lt / PUSH);
  cards.forEach((c, k) => {
    const on = k === i || (k === i - 1 && i > 0 && lt < PUSH);
    c.style.display = on ? 'flex' : 'none';
  });
  cards[i].style.transform = `translateY(${(1 - p)*H}px)`;
  renderCard(cards[i], lt);
  if (i > 0 && lt < PUSH) { cards[i - 1].style.transform = `translateY(${-p*H}px)`; renderCard(cards[i - 1], T - starts[i - 1]); }
  bar.style.transform = `scaleX(${clamp01(lt / parseFloat(cards[i].dataset.dur || 5))})`;
}

function startFilm() {
  document.body.className = 'film';
  const track = document.createElement('div'); track.className = 'progress'; track.innerHTML = '<i></i>'; document.body.appendChild(track);
  bar = track.firstChild;
  if (ONLY) {                                                          // one card: its entrance, then it holds with the background still moving
    const c = stills[ONLY - 1];
    cards.forEach(k => { k.style.display = k === c ? 'flex' : 'none'; k.style.transform = ''; });
    track.style.display = 'none';
    window.FILM = { total, render: T => renderCard(c, Math.max(0, T)) };
  } else window.FILM = { total, render: renderFilm };
  if (FIXED_T !== null) { FILM.render(FIXED_T); document.body.dataset.ready = '1'; return; }
  let t0 = performance.now(), paused = false, at = 0;
  const seekCard = d => {                                                   // jump card to card
    let i = 0; while (i + 1 < cards.length && starts[i + 1] <= at) i++;
    i = Math.max(0, Math.min(cards.length - 1, i + d)); at = starts[i]; t0 = performance.now() - at*1000;
  };
  Object.assign(window.FILM, {
    toggle() { paused = !paused; t0 = performance.now() - at*1000; return paused; },
    next() { seekCard(1); }, prev() { seekCard(-1); }, restart() { at = 0; t0 = performance.now(); },
  });
  const loop = now => { if (!paused) at = (now - t0) / 1000; if (!ONLY) at %= total; FILM.render(at); requestAnimationFrame(loop); };   // one card never wraps, so it never restarts
  addEventListener('keydown', e => {
    if (e.key === ' ') FILM.toggle();
    if (e.key === 'ArrowRight') FILM.next();
    if (e.key === 'ArrowLeft') FILM.prev();
  });
  addEventListener('click', () => FILM.toggle());
  requestAnimationFrame(loop);
  document.body.dataset.ready = '1';                // the showcase waits for this before drawing its background
}

document.fonts.ready.then(() => {
  if (!cards.length) return;                       // loaded by the showcase only for its background renderer
  fitHeroes(); drawArt();
  if (PLAY) startFilm();
  else { showStill(); addEventListener('hashchange', showStill); document.body.dataset.ready = '1'; }
});
