/* ============================================================================
   PORTALS PRESENTATION - 2D CANVAS ANIMATION ENGINE (animations.js)
   Renders S2, S3, S4, and S5 diagrams at 60 FPS on HiDPI 1080x750 canvases
   with exponential damping, exact 2D ray/half-plane clipping, and auto-pause.
   Strict 7-bit ASCII only.
   ============================================================================ */

(function () {
  'use strict';

  const W = 1080;
  const H = 750;
  const MAX_DT = 0.05;
  const REDUCED_MOTION = new URLSearchParams(window.location.search).get('reduced') === '1';

  const COL = {
    bg: '#ffffff',
    grid: '#eef0f5',
    roomBg: '#fafbfe',
    ink: '#050505',
    dim: '#444444',
    rule: '#c6c8d0',
    accent: '#00186b',
    blue: '#0780a3',
    orange: '#d4570f',
    red: '#b52a1f',
    darkCard: '#141926',
    l1: '#3d7dff',
    l2: '#3ddc6a',
    l3: '#ffd23d',
    l4: '#ff4dd6',
    l5: '#ff5c4d',
  };

  const LEVEL_COLS = [COL.l1, COL.l2, COL.l3, COL.l4, COL.l5];
  const FONT_SANS = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif';
  const FONT_MONO = '"JetBrains Mono", Consolas, ui-monospace, monospace';

  // Preload screenshots used in S2 Step 4 and S3 Step 4 (redraw if active when loaded; src assigned at bottom after init)
  const imgPortalOn = new Image();
  imgPortalOn.onload = () => { if (ENGINES[activeSlideId]) renderActiveFrame(0); };
  const imgObliqueOff = new Image();
  imgObliqueOff.onload = () => { if (ENGINES[activeSlideId]) renderActiveFrame(0); };

  // ---- Math & Geometry Helpers --------------------------------------------
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function damp(cur, target, speed, dt) {
    if (REDUCED_MOTION) return target;
    return cur + (target - cur) * (1 - Math.exp(-speed * dt));
  }

  // Intersect ray O + t*D (t > 0) with segment A..B (u in [0, 1])
  function raySegment(ox, oy, dx, dy, ax, ay, bx, by) {
    const sx = bx - ax;
    const sy = by - ay;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-7) return null;
    const qpx = ax - ox;
    const qpy = ay - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t > 0 && u >= -1e-4 && u <= 1 + 1e-4) {
      return { t: t, u: clamp(u, 0, 1), x: ox + t * dx, y: oy + t * dy };
    }
    return null;
  }

  // Nearest intersection of ray O + t*D against a convex/axis-aligned box [x0,y0,x1,y1]
  function rayBox(ox, oy, dx, dy, x0, y0, x1, y1) {
    const edges = [
      [x0, y0, x1, y0],
      [x1, y0, x1, y1],
      [x1, y1, x0, y1],
      [x0, y1, x0, y0],
    ];
    let best = null;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const hit = raySegment(ox, oy, dx, dy, e[0], e[1], e[2], e[3]);
      if (hit && hit.t > 1e-3 && (!best || hit.t < best.t)) {
        best = hit;
      }
    }
    return best;
  }

  // Sutherland-Hodgman half-plane clip: keeps points where (X - P) . N >= 0
  function clipPolyHalfPlane(poly, px, py, nx, ny) {
    if (!poly || poly.length < 3) return [];
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const da = (a.x - px) * nx + (a.y - py) * ny;
      const db = (b.x - px) * nx + (b.y - py) * ny;
      if (da >= 0) {
        out.push(a);
        if (db < 0) {
          const t = da / (da - db);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      } else if (db >= 0) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  }

  // ---- Shared Drawing Primitives ------------------------------------------
  function roundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function fillPoly(ctx, poly) {
    if (!poly || poly.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.fill();
  }

  function strokePoly(ctx, poly) {
    if (!poly || poly.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.stroke();
  }

  // Subtle 40px architectural grid over pure white
  function drawGrid(ctx) {
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = COL.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 40; x < W; x += 40) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = 40; y < H; y += 40) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();
  }

  // Vector callout pill with projector-legible typography
  function drawPill(ctx, text, cx, cy, opts) {
    const o = opts || {};
    const size = o.fontSize || 22;
    const font = (o.weight || '700') + ' ' + size + 'px ' + (o.mono ? FONT_MONO : FONT_SANS);
    ctx.save();
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    const px = o.padX != null ? o.padX : 14;
    const ph = o.height || (size + 14);
    const w = tw + px * 2;
    const x = o.align === 'left' ? cx : o.align === 'right' ? cx - w : cx - w * 0.5;
    const y = cy - ph * 0.5;

    if (o.shadow) {
      ctx.shadowColor = 'rgba(5, 5, 5, 0.14)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
    }
    roundedRectPath(ctx, x, y, w, ph, o.radius || 8);
    ctx.fillStyle = o.bg || '#ffffff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    if (o.border) {
      ctx.strokeStyle = o.border;
      ctx.lineWidth = o.borderWidth || 2.5;
      ctx.stroke();
    }
    ctx.fillStyle = o.fg || COL.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w * 0.5, cy + 1);
    ctx.restore();
  }

  function drawArrowhead(ctx, x, y, angle, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.52);
    ctx.lineTo(-size, size * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Top-down camera icon facing `angle` (0 rad = +X right)
  function drawCamera(ctx, x, y, angle, bodyColor, lensColor, scale) {
    const s = scale || 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(s, s);
    roundedRectPath(ctx, -19, -16, 30, 32, 6);
    ctx.fillStyle = bodyColor;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(11, -8);
    ctx.lineTo(24, -15);
    ctx.lineTo(24, 15);
    ctx.lineTo(11, 8);
    ctx.closePath();
    ctx.fillStyle = lensColor || bodyColor;
    ctx.fill();
    ctx.restore();
  }

  // Object-fit: cover helper for drawing preloaded JPEG screenshots inside canvas
  function drawImageCover(ctx, img, x, y, w, h) {
    if (!img || !img.complete || img.naturalWidth === 0) {
      ctx.fillStyle = COL.darkCard;
      ctx.fillRect(x, y, w, h);
      return;
    }
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale;
    const sh = h / scale;
    const sx = (iw - sw) * 0.5;
    const sy = (ih - sh) * 0.5;
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  // Cached diagonal hatch pattern for GPU-clipped regions
  let hatchRedPattern = null;
  function getRedHatch(ctx) {
    if (hatchRedPattern) return hatchRedPattern;
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 16;
    pCanvas.height = 16;
    const pCtx = pCanvas.getContext('2d');
    pCtx.strokeStyle = 'rgba(181, 42, 31, 0.45)';
    pCtx.lineWidth = 3;
    pCtx.beginPath();
    pCtx.moveTo(-4, 16);
    pCtx.lineTo(16, -4);
    pCtx.moveTo(0, 20);
    pCtx.lineTo(20, 0);
    pCtx.stroke();
    hatchRedPattern = ctx.createPattern(pCanvas, 'repeat');
    return hatchRedPattern;
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function stepTowards(cur, target, rate, dt) {
    if (cur < target) return Math.min(target, cur + rate * dt);
    if (cur > target) return Math.max(target, cur - rate * dt);
    return cur;
  }

  // ==========================================================================
  // SLIDE S2: NO HOLE IN THE WALL
  // ==========================================================================
  const S2 = {
    step: 0,
    walkRaw: 0,
    trailFade: 0,
    camAlpha: 0,
    arcRaw: 0,
    swayAmp: 0,
    swayPhase: 0,
    cardAlpha: 0,
    tetherFlow: 0,
    flyRaw: 0,
    shotRaw: 0,
    knotSpin: 0,

    setStep(step, instant) {
      this.step = step;
      if (step <= 1 && !instant) {
        // Keep initial sway entry clean from center when arriving at Step 2
        this.swayPhase = 0;
      }
      if (instant || REDUCED_MOTION) {
        this.walkRaw = step >= 1 ? 1 : 0;
        this.trailFade = 0;
        this.camAlpha = step >= 2 ? 1 : 0;
        this.arcRaw = step >= 2 ? 1 : 0;
        this.swayAmp = step >= 2 ? (step === 4 ? 0.55 : 1) : 0;
        this.cardAlpha = step >= 3 ? 1 : 0;
        this.flyRaw = step >= 4 ? 1 : 0;
        this.shotRaw = step >= 4 ? 1 : 0;
        if (step <= 1 || step === 4) this.swayPhase = 0;
      }
    },

    update(dt) {
      const s = this.step;
      const walkGoal = s >= 1 ? 1 : 0;
      this.walkRaw = stepTowards(this.walkRaw, walkGoal, 1.25, dt);
      const isWalking = s <= 1 && Math.abs(this.walkRaw - walkGoal) > 0.015;
      this.trailFade = damp(this.trailFade, isWalking ? 1 : 0, isWalking ? 14 : (s >= 2 ? 9.0 : 4.2), dt);
      this.camAlpha = damp(this.camAlpha, s >= 2 ? 1 : 0, 7.5, dt);
      this.arcRaw = stepTowards(this.arcRaw, s >= 2 ? 1 : 0, 1.45, dt);

      const targetSway = s >= 2 ? (s === 4 ? 0.55 : 1) : 0;
      this.swayAmp = damp(this.swayAmp, targetSway, 4.5, dt);
      this.cardAlpha = damp(this.cardAlpha, s >= 3 ? 1 : 0, 7.5, dt);

      if (s >= 4) {
        this.flyRaw = stepTowards(this.flyRaw, 1, 1.65, dt);
        const shotGoal = this.flyRaw >= 0.62 ? 1 : 0;
        this.shotRaw = stepTowards(this.shotRaw, shotGoal, 1.9, dt);
      } else {
        this.shotRaw = stepTowards(this.shotRaw, 0, 3.2, dt);
        if (this.shotRaw <= 0.35) {
          this.flyRaw = stepTowards(this.flyRaw, 0, 2.0, dt);
        }
      }

      if (this.swayAmp > 0.01 && !REDUCED_MOTION) {
        this.swayPhase += dt * 1.95;
      }
      if (s === 3 && !REDUCED_MOTION) {
        this.tetherFlow = (this.tetherFlow + dt * 1.15) % 1;
      }
      if (!REDUCED_MOTION) {
        this.knotSpin += dt * 1.35;
      }
    },

    draw(ctx) {
      drawGrid(ctx);

      const walkT = easeInOutCubic(this.walkRaw);
      const arcT = easeInOutCubic(this.arcRaw);
      const flyT = easeInOutCubic(this.flyRaw);
      const shotT = easeInOutCubic(this.shotRaw);

      // Room geometry: 440x440 Chamber 1 on left half, leaving clear right zones
      const rx = 52, ry = 152, rs = 440;
      const rx2 = rx + rs, ry2 = ry + rs;
      const paX0 = 165, paX1 = 285, paMid = 225; // Blue portal on north wall (y = 152)
      const pbY0 = 400, pbY1 = 520, pbMid = 460; // Orange portal on east wall (x = 492)

      // Room floor & subtle inner grid
      ctx.fillStyle = COL.roomBg;
      ctx.fillRect(rx, ry, rs, rs);
      ctx.strokeStyle = '#e5e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = rx + 44; gx < rx2; gx += 44) {
        ctx.moveTo(gx, ry);
        ctx.lineTo(gx, ry2);
      }
      for (let gy = ry + 44; gy < ry2; gy += 44) {
        ctx.moveTo(rx, gy);
        ctx.lineTo(rx2, gy);
      }
      ctx.stroke();

      // Props positioned clear of walking path AND inside Camera 2's FOV
      const knotX = 365, knotY = 395;
      ctx.save();
      ctx.translate(knotX, knotY);
      ctx.rotate(this.knotSpin);
      ctx.strokeStyle = COL.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 13, Math.PI / 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 13, -Math.PI / 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const blueBoxX = 115, blueBoxY = 290;
      ctx.fillStyle = COL.l1;
      ctx.strokeStyle = COL.ink;
      ctx.lineWidth = 2.5;
      ctx.fillRect(blueBoxX - 18, blueBoxY - 18, 36, 36);
      ctx.strokeRect(blueBoxX - 18, blueBoxY - 18, 36, 36);

      const yellowBoxX = 315, yellowBoxY = 515;
      ctx.fillStyle = COL.l3;
      ctx.fillRect(yellowBoxX - 18, yellowBoxY - 18, 36, 36);
      ctx.strokeRect(yellowBoxX - 18, yellowBoxY - 18, 36, 36);

      // Smooth curved walking path: (195, 510) -> ctrl (192, 390) -> (225, 272)
      const w0x = 195, w0y = 510;
      const wCx = 192, wCy = 390;
      const w1x = paMid, w1y = 272;
      const wInv = 1 - walkT;
      const baseX = wInv * wInv * w0x + 2 * wInv * walkT * wCx + walkT * walkT * w1x;
      const baseY = wInv * wInv * w0y + 2 * wInv * walkT * wCy + walkT * walkT * w1y;
      const baseAngle = lerp(-Math.PI * 0.45, -Math.PI * 0.5, walkT);

      // Gentle lockstep strafe + natural inward counter-pan toward doorway
      const swayDx = Math.sin(this.swayPhase) * 32 * this.swayAmp;
      const swayAng = -Math.sin(this.swayPhase) * 0.16 * this.swayAmp;
      const plX = baseX + swayDx;
      const plY = baseY;
      const plAngle = baseAngle + swayAng;

      // Rigid-body Camera 2 pose behind Orange Portal (Portal.mapMatrix)
      const uOffset = plX - paMid;
      const depthFromA = plY - ry;
      const camX = rx2 + depthFromA;
      const camY = pbMid - uOffset;
      const camAngle = plAngle - Math.PI * 0.5; // -PI points West into Chamber 1

      // Step 1: Curved walking trail visible while moving, fades cleanly once stopped
      if (walkT > 0.01 && this.trailFade > 0.02) {
        const q0x = lerp(w0x, wCx, walkT), q0y = lerp(w0y, wCy, walkT);
        ctx.save();
        ctx.globalAlpha *= this.trailFade;
        ctx.strokeStyle = COL.accent;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([8, 7]);
        ctx.beginPath();
        ctx.moveTo(w0x, w0y);
        ctx.quadraticCurveTo(q0x, q0y, baseX, baseY);
        ctx.stroke();
        ctx.restore();
      }

      // Gentle gaze indicator fading seamlessly into Portal A sight wedge
      const idleAlpha = 1 - clamp(walkT / 0.55, 0, 1);
      if (idleAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha *= idleAlpha * 0.48;
        ctx.translate(plX, plY);
        ctx.rotate(plAngle);
        ctx.fillStyle = 'rgba(7, 128, 163, 0.24)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(82, -32);
        ctx.lineTo(82, 32);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Player sight wedge clipped strictly to Blue Portal panel
      const wedgeAlpha = clamp((walkT - 0.1) / 0.45, 0, 1);
      if (wedgeAlpha > 0.02) {
        const doorLit = flyT > 0.65 ? clamp((flyT - 0.65) / 0.35, 0, 1) : 0;
        ctx.save();
        ctx.globalAlpha *= wedgeAlpha;
        const wedge = [
          { x: plX, y: plY },
          { x: paX0, y: ry },
          { x: paX1, y: ry },
        ];
        ctx.fillStyle = doorLit > 0.05
          ? 'rgba(7, 128, 163, ' + lerp(0.18, 0.28, doorLit) + ')'
          : 'rgba(7, 128, 163, 0.18)';
        fillPoly(ctx, wedge);
        ctx.strokeStyle = COL.blue;
        ctx.lineWidth = lerp(2.5, 3.5, doorLit);
        ctx.beginPath();
        ctx.moveTo(plX, plY);
        ctx.lineTo(paX0, ry);
        ctx.moveTo(plX, plY);
        ctx.lineTo(paX1, ry);
        ctx.stroke();
        ctx.restore();
      }

      // Step 2+: Camera 2 orange FOV clipped strictly through Orange Portal
      if (this.camAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha *= this.camAlpha;

        // Behind wall: dashed orange rays to Orange Portal edges
        ctx.strokeStyle = 'rgba(212, 87, 15, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(camX, camY);
        ctx.lineTo(rx2, pbY0);
        ctx.moveTo(camX, camY);
        ctx.lineTo(rx2, pbY1);
        ctx.stroke();
        ctx.setLineDash([]);

        // Inside room: exact half-plane clipping of room rectangle against Camera 2's portal-edge rays
        const dTopX = rx2 - camX;
        const dTopY = pbY0 - camY;
        const dBotX = rx2 - camX;
        const dBotY = pbY1 - camY;

        const orientToPortal = (dx, dy) => {
          let nx = -dy;
          let ny = dx;
          if ((rx2 - camX) * nx + (pbMid - camY) * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
          return [nx, ny];
        };

        const [ntx, nty] = orientToPortal(dTopX, dTopY);
        const [nbx, nby] = orientToPortal(dBotX, dBotY);
        let roomPoly = [
          { x: rx, y: ry },
          { x: rx2, y: ry },
          { x: rx2, y: ry2 },
          { x: rx, y: ry2 },
        ];
        roomPoly = clipPolyHalfPlane(roomPoly, camX, camY, ntx, nty);
        roomPoly = clipPolyHalfPlane(roomPoly, camX, camY, nbx, nby);

        if (roomPoly.length >= 3) {
          ctx.fillStyle = 'rgba(212, 87, 15, 0.16)';
          fillPoly(ctx, roomPoly);
        }

        const hitTop = rayBox(rx2, pbY0, dTopX, dTopY, rx, ry, rx2, ry2);
        const hitBot = rayBox(rx2, pbY1, dBotX, dBotY, rx, ry, rx2, ry2);
        if (hitTop && hitBot) {
          ctx.strokeStyle = COL.orange;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(rx2, pbY0);
          ctx.lineTo(hitTop.x, hitTop.y);
          ctx.moveTo(rx2, pbY1);
          ctx.lineTo(hitBot.x, hitBot.y);
          ctx.stroke();
        }

        // Smooth 60fps continuous De Casteljau transfer arc from Blue Portal to Camera 2
        if (arcT > 0.02) {
          const a0x = paMid + 72, a0y = ry - 26;
          const a1x = 515, a1y = 68;
          const a2x = camX, a2y = camY - 26;
          const q0x = lerp(a0x, a1x, arcT), q0y = lerp(a0y, a1y, arcT);
          const q1x = lerp(a1x, a2x, arcT), q1y = lerp(a1y, a2y, arcT);
          const endX = lerp(q0x, q1x, arcT), endY = lerp(q0y, q1y, arcT);

          ctx.save();
          ctx.globalAlpha *= (1 - shotT * 0.7);
          ctx.strokeStyle = COL.dim;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(a0x, a0y);
          ctx.quadraticCurveTo(q0x, q0y, endX, endY);
          ctx.stroke();
          ctx.setLineDash([]);

          const headAng = Math.atan2(endY - q0y, endX - q0x);
          drawArrowhead(ctx, endX, endY, headAng, 12, COL.dim);

          if (arcT > 0.55) {
            ctx.save();
            ctx.globalAlpha *= clamp((arcT - 0.55) / 0.35, 0, 1);
            drawPill(ctx, 'copied angle', 435, 76, {
              bg: '#ffffff',
              border: COL.rule,
              fg: COL.dim,
              fontSize: 20,
            });
            ctx.restore();
          }
          ctx.restore();
        }

        drawCamera(ctx, camX, camY, camAngle, COL.orange, COL.orange, 1.05);
        drawPill(ctx, 'Camera 2', camX + 82, camY, {
          bg: '#fff6f0',
          border: COL.orange,
          fg: '#a84306',
          fontSize: 21,
        });
        ctx.restore();
      }

      // Room walls with openings at Blue & Orange Portals
      ctx.strokeStyle = COL.ink;
      ctx.lineWidth = 8;
      ctx.lineCap = 'square';
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(paX0, ry);
      ctx.moveTo(paX1, ry);
      ctx.lineTo(rx2, ry);
      ctx.lineTo(rx2, pbY0);
      ctx.moveTo(rx2, pbY1);
      ctx.lineTo(rx2, ry2);
      ctx.lineTo(rx, ry2);
      ctx.lineTo(rx, ry);
      ctx.stroke();

      // Glow behind Blue Portal once texture lands on it in Step 4
      if (flyT > 0.72) {
        const g = clamp((flyT - 0.72) / 0.28, 0, 1);
        ctx.save();
        ctx.globalAlpha = g * 0.35;
        ctx.fillStyle = COL.blue;
        ctx.fillRect(paX0 - 6, ry - 14, paX1 - paX0 + 12, 28);
        ctx.restore();
      }

      // Portal panels
      ctx.fillStyle = COL.blue;
      ctx.fillRect(paX0, ry - 7, paX1 - paX0, 14);
      ctx.fillStyle = COL.orange;
      ctx.fillRect(rx2 - 7, pbY0, 14, pbY1 - pbY0);

      drawPill(ctx, 'BLUE PORTAL', paMid, 96, {
        bg: '#eef9fc',
        border: COL.blue,
        fg: '#055e78',
        fontSize: 21,
      });
      drawPill(ctx, 'ORANGE PORTAL', rx2 + 95, 562, {
        bg: '#fff6f0',
        border: COL.orange,
        fg: '#a84306',
        fontSize: 21,
      });

      // Player camera body + label
      drawCamera(ctx, plX, plY, plAngle, COL.ink, COL.blue, 1.05);
      drawPill(ctx, 'You', plX + 48, plY + 32, {
        bg: '#ffffff',
        border: COL.ink,
        fg: COL.ink,
        fontSize: 21,
      });

      // Step 3 -> 4: Live texture card with real 1-point perspective of Camera 2's view
      if (this.cardAlpha > 0.02) {
        const dockFade = flyT > 0.75 ? 1 - clamp((flyT - 0.75) / 0.25, 0, 1) : 1;
        const cAlpha = this.cardAlpha * dockFade;
        if (cAlpha > 0.02) {
          const cardW = lerp(356, 132, flyT);
          const cardH = lerp(246, 46, flyT);
          const startX = 640, startY = 56 + (1 - this.cardAlpha) * 20;
          const endX = paMid - cardW * 0.5, endY = ry - cardH * 0.5;
          const arcLift = Math.sin(flyT * Math.PI) * 55;
          const cardX = lerp(startX, endX, flyT);
          const cardY = lerp(startY, endY, flyT) - arcLift;

          ctx.save();
          ctx.globalAlpha = cAlpha;

          // Tether & live packet flowing from Camera 2 to texture card during Step 3
          if (flyT < 0.15) {
            const tx0 = camX, ty0 = camY - 22;
            const tx1 = startX + 180, ty1 = startY + cardH;
            ctx.save();
            ctx.globalAlpha *= 1 - flyT / 0.15;
            ctx.strokeStyle = COL.accent;
            ctx.lineWidth = 2.5;
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(tx0, ty0);
            ctx.lineTo(tx1, ty1);
            ctx.stroke();
            ctx.setLineDash([]);

            const px = lerp(tx0, tx1, this.tetherFlow);
            const py = lerp(ty0, ty1, this.tetherFlow);
            ctx.fillStyle = COL.accent;
            ctx.beginPath();
            ctx.arc(px, py, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          ctx.shadowColor = 'rgba(0, 24, 107, 0.18)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
          roundedRectPath(ctx, cardX, cardY, cardW, cardH, 10);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = COL.accent;
          ctx.lineWidth = 4;
          ctx.stroke();

          // Real perspective view computed from Camera 2's live pose
          const vx = cardX + 12;
          const vy = cardY + 12;
          const vw = Math.max(8, cardW - 24);
          const vh = Math.max(8, cardH - lerp(56, 20, flyT));

          ctx.save();
          roundedRectPath(ctx, vx, vy, vw, vh, 6);
          ctx.clip();
          ctx.fillStyle = '#151925';
          ctx.fillRect(vx, vy, vw, vh);

          // Camera basis vectors in 2D top-down space (right = (-fy, fx))
          const fVecX = Math.cos(camAngle), fVecY = Math.sin(camAngle);
          const rVecX = -fVecY, rVecY = fVecX;
          const focal = vw * 0.72;
          const horY = vy + vh * 0.45;

          const projPt = (wx, wy, hOff) => {
            const dx = wx - camX, dy = wy - camY;
            const z = dx * fVecX + dy * fVecY;
            const u = dx * rVecX + dy * rVecY;
            if (z <= 20) return null;
            return {
              x: vx + vw * 0.5 + (u / z) * focal,
              y: horY + (hOff / z) * focal,
              z: z,
            };
          };

          const flL = projPt(rx, ry2, 115) || { x: vx, y: vy + vh * 0.6 };
          const flR = projPt(rx, ry, 115) || { x: vx + vw, y: vy + vh * 0.6 };
          ctx.fillStyle = '#252f46';
          ctx.beginPath();
          ctx.moveTo(vx, vy + vh);
          ctx.lineTo(flL.x, flL.y);
          ctx.lineTo(flR.x, flR.y);
          ctx.lineTo(vx + vw, vy + vh);
          ctx.closePath();
          ctx.fill();

          const backTopL = horY - (flL.y - horY);
          const backTopR = horY - (flR.y - horY);
          ctx.fillStyle = '#21293d';
          fillPoly(ctx, [
            { x: vx, y: vy },
            { x: flL.x, y: backTopL },
            { x: flL.x, y: flL.y },
            { x: vx, y: vy + vh },
          ]);
          fillPoly(ctx, [
            { x: flR.x, y: backTopR },
            { x: vx + vw, y: vy },
            { x: vx + vw, y: vy + vh },
            { x: flR.x, y: flR.y },
          ]);
          ctx.fillStyle = '#1b2132';
          fillPoly(ctx, [
            { x: flL.x, y: backTopL },
            { x: flR.x, y: backTopR },
            { x: flR.x, y: flR.y },
            { x: flL.x, y: flL.y },
          ]);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(flL.x, backTopL); ctx.lineTo(flL.x, flL.y);
          ctx.moveTo(flR.x, backTopR); ctx.lineTo(flR.x, flR.y);
          ctx.moveTo(flL.x, flL.y); ctx.lineTo(flR.x, flR.y);
          ctx.stroke();

          const props = [
            { kind: 'box', wx: blueBoxX, wy: blueBoxY, col: COL.l1, sz: 38, h: 115 },
            { kind: 'box', wx: yellowBoxX, wy: yellowBoxY, col: COL.l3, sz: 38, h: 115 },
            { kind: 'knot', wx: knotX, wy: knotY, sz: 54, h: 25 },
          ];
          const drawn = props
            .map(p => ({ p: p, pt: projPt(p.wx, p.wy, p.h) }))
            .filter(item => item.pt !== null)
            .sort((a, b) => b.pt.z - a.pt.z);

          drawn.forEach(({ p, pt }) => {
            const scSize = (p.sz / pt.z) * focal;
            if (p.kind === 'box') {
              ctx.fillStyle = p.col;
              ctx.fillRect(pt.x - scSize * 0.5, pt.y - scSize, scSize, scSize);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
              ctx.lineWidth = 1.5;
              ctx.strokeRect(pt.x - scSize * 0.5, pt.y - scSize, scSize, scSize);
            } else {
              ctx.save();
              ctx.translate(pt.x, pt.y);
              ctx.rotate(this.knotSpin);
              ctx.strokeStyle = '#62d6f7';
              ctx.lineWidth = Math.max(2, scSize * 0.14);
              ctx.beginPath();
              ctx.ellipse(0, 0, scSize * 0.55, scSize * 0.24, 0.45, 0, Math.PI * 2);
              ctx.stroke();
              ctx.beginPath();
              ctx.ellipse(0, 0, scSize * 0.55, scSize * 0.24, -0.45, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
          });
          ctx.restore();

          if (flyT < 0.55) {
            ctx.save();
            ctx.globalAlpha *= 1 - flyT / 0.55;
            ctx.fillStyle = COL.accent;
            ctx.font = '700 ' + Math.round(lerp(21, 15, flyT)) + 'px ' + FONT_MONO;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('LIVE TEXTURE', cardX + cardW * 0.5, cardY + cardH - 22);
            ctx.restore();
          }

          ctx.restore();
        }
      }

      // Step 4: Crisp 16:9 engine screenshot cleanly on upper-right, linked to Blue Portal
      if (shotT > 0.02) {
        const fx = 556;
        const fy = 42 + (1 - shotT) * 14;
        const fw = 492;
        const fh = 277;

        ctx.save();
        ctx.globalAlpha = shotT;

        ctx.strokeStyle = COL.blue;
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(paX1 + 6, ry);
        ctx.quadraticCurveTo(420, 128, fx - 4, fy + fh * 0.48);
        ctx.stroke();
        ctx.setLineDash([]);
        drawArrowhead(ctx, fx - 4, fy + fh * 0.48, 0.08, 12, COL.blue);

        ctx.shadowColor = 'rgba(5, 5, 5, 0.18)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        roundedRectPath(ctx, fx, fy, fw, fh, 12);
        ctx.fillStyle = '#000000';
        ctx.fill();
        ctx.shadowColor = 'transparent';

        ctx.save();
        roundedRectPath(ctx, fx, fy, fw, fh, 12);
        ctx.clip();
        drawImageCover(ctx, imgPortalOn, fx, fy, fw, fh);
        ctx.restore();

        roundedRectPath(ctx, fx, fy, fw, fh, 12);
        ctx.strokeStyle = COL.blue;
        ctx.lineWidth = 5;
        ctx.stroke();

        drawPill(ctx, 'In the engine: blue doorway view', fx + fw * 0.5, fy + fh + 26, {
          bg: '#eef9fc',
          border: COL.blue,
          fg: '#055e78',
          fontSize: 20,
        });
        ctx.restore();
      }
    },
  };

  // ==========================================================================
  // SLIDE S3: THE WALL PROBLEM (OBLIQUE NEAR-PLANE CLIPPING)
  // ==========================================================================
  const S3 = {
    step: 0,
    raysAlpha: 0,
    planeAlpha: 0,
    obliqueT: 0,
    wipeAlpha: 0,
    wipePos: 0,

    setStep(step, instant) {
      this.step = step;
      if (instant || REDUCED_MOTION) {
        this.raysAlpha = step >= 1 ? 1 : 0;
        this.planeAlpha = step >= 2 ? 1 : 0;
        this.obliqueT = step >= 3 ? 1 : 0;
        this.wipeAlpha = step >= 4 ? 1 : 0;
        this.wipePos = step >= 4 ? 1 : 0;
      }
    },

    update(dt) {
      const s = this.step;
      this.raysAlpha = damp(this.raysAlpha, s >= 1 ? 1 : 0, 7.0, dt);
      this.planeAlpha = damp(this.planeAlpha, s >= 2 ? 1 : 0, 7.0, dt);
      this.obliqueT = damp(this.obliqueT, s >= 3 ? 1 : 0, 4.5, dt);
      this.wipeAlpha = damp(this.wipeAlpha, s >= 4 ? 1 : 0, 7.0, dt);
      this.wipePos = damp(this.wipePos, s >= 4 ? 1 : 0, 4.2, dt);
    },

    draw(ctx) {
      drawGrid(ctx);

      const camX = 140;
      const camY = 510;
      const camAng = (-22 * Math.PI) / 180; // -22 deg up-right
      const wallX = 540;
      const portY0 = 260;
      const portY1 = 420;
      const portMidY = 340;
      const decoyX0 = 383;
      const decoyX1 = 417;
      const decoyY0 = 200;
      const decoyY1 = 520;

      // Far frustum rays extending from Camera 2 through portal bounds into the room
      const dTopX = wallX - camX;
      const dTopY = portY0 - camY;
      const dBotX = wallX - camX;
      const dBotY = portY1 - camY;
      const farX = 990;
      const farTopY = camY + dTopY * ((farX - camX) / dTopX);
      const farBotY = camY + dBotY * ((farX - camX) / dBotX);

      // Moving near plane interpolated via obliqueT: 0 -> 1
      const stdDist = 135;
      const stdX = camX + Math.cos(camAng) * stdDist;
      const stdY = camY + Math.sin(camAng) * stdDist;

      const planeX = lerp(stdX, wallX, this.obliqueT);
      const planeY = lerp(stdY, portMidY, this.obliqueT);
      const planeAng = lerp(camAng, 0, this.obliqueT); // Rotates from -22 deg to 0 deg (vertical)
      const normX = Math.cos(planeAng);
      const normY = Math.sin(planeAng);

      // Full frustum polygon behind + inside room
      const fullFrustum = [
        { x: camX, y: camY },
        { x: farX, y: farTopY },
        { x: farX, y: farBotY },
      ];

      // Split frustum against moving near plane
      const clippedWedge = this.planeAlpha > 0.05
        ? clipPolyHalfPlane(fullFrustum, planeX, planeY, -normX, -normY)
        : [];

      if (this.wipeAlpha < 0.98) {
        ctx.save();
        ctx.globalAlpha = 1 - this.wipeAlpha;

        // Hatched GPU-discarded wedge behind the moving near plane
        if (clippedWedge.length >= 3 && this.obliqueT > 0.03) {
          ctx.save();
          ctx.globalAlpha *= clamp(this.obliqueT * 1.4, 0, 1);
          ctx.fillStyle = getRedHatch(ctx);
          fillPoly(ctx, clippedWedge);
          ctx.restore();
        }

        // Room props to the right of the wall
        ctx.fillStyle = COL.l1;
        ctx.strokeStyle = COL.ink;
        ctx.lineWidth = 2.5;
        ctx.fillRect(745, 165, 44, 44);
        ctx.strokeRect(745, 165, 44, 44);

        ctx.fillStyle = COL.l3;
        ctx.fillRect(865, 255, 48, 48);
        ctx.strokeRect(865, 255, 48, 48);

        drawPill(ctx, 'Room kept', 835, 372, {
          bg: '#ffffff',
          border: COL.rule,
          fg: COL.ink,
          fontSize: 22,
        });

        // Faint optical axis line
        ctx.strokeStyle = COL.rule;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(camX, camY);
        ctx.lineTo(camX + Math.cos(camAng) * 860, camY + Math.sin(camAng) * 860);
        ctx.stroke();
        ctx.setLineDash([]);

        // Outer frustum bounds
        ctx.strokeStyle = COL.ink;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(camX, camY);
        ctx.lineTo(farX, farTopY);
        ctx.moveTo(camX, camY);
        ctx.lineTo(farX, farBotY);
        ctx.stroke();

        // Red decoy rectangle split live against the moving near plane!
        const decoyPoly = [
          { x: decoyX0, y: decoyY0 },
          { x: decoyX1, y: decoyY0 },
          { x: decoyX1, y: decoyY1 },
          { x: decoyX0, y: decoyY1 },
        ];
        if (this.planeAlpha > 0.05) {
          const decoyBehind = clipPolyHalfPlane(decoyPoly, planeX, planeY, -normX, -normY);
          const decoyAhead = clipPolyHalfPlane(decoyPoly, planeX, planeY, normX, normY);
          if (decoyBehind.length >= 3) {
            ctx.save();
            ctx.fillStyle = 'rgba(181, 42, 31, 0.16)';
            fillPoly(ctx, decoyBehind);
            ctx.strokeStyle = 'rgba(181, 42, 31, 0.65)';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([7, 6]);
            strokePoly(ctx, decoyBehind);
            ctx.restore();
          }
          if (decoyAhead.length >= 3) {
            ctx.fillStyle = COL.red;
            fillPoly(ctx, decoyAhead);
          }
        } else {
          ctx.fillStyle = COL.red;
          fillPoly(ctx, decoyPoly);
        }

        drawPill(ctx, 'RED DECOY', 456, 158, {
          bg: '#fff3f2',
          border: COL.red,
          fg: COL.red,
          fontSize: 22,
        });

        // Step 1+: Cast 5 sight rays from Camera 2 toward portal; clip live against decoy vs moving plane!
        let raysBlockedCount = 0;
        if (this.raysAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha *= this.raysAlpha;
          for (let i = 0; i < 5; i++) {
            const frac = (i + 0.5) / 5;
            const targetY = lerp(portY0 + 8, portY1 - 8, frac);
            const rdx = wallX - camX;
            const rdy = targetY - camY;
            const len = Math.hypot(rdx, rdy);
            const ux = rdx / len;
            const uy = rdy / len;

            // Where does this ray hit the decoy's left edge (x = decoyX0)?
            const tDecoy = (decoyX0 - camX) / ux;
            // Where does this ray hit the moving near plane?
            const denom = ux * normX + uy * normY;
            const tPlane = this.planeAlpha > 0.05 && Math.abs(denom) > 1e-5
              ? ((planeX - camX) * normX + (planeY - camY) * normY) / denom
              : -1;

            const isDecoyClipped = tPlane >= tDecoy;
            if (!isDecoyClipped) raysBlockedCount++;

            const tEnd = isDecoyClipped ? (farX - camX) / ux : tDecoy;
            const ex = camX + ux * tEnd;
            const ey = camY + uy * tEnd;

            ctx.strokeStyle = isDecoyClipped ? 'rgba(7, 128, 163, 0.72)' : COL.red;
            ctx.lineWidth = isDecoyClipped ? 2.5 : 3.5;
            ctx.beginPath();
            ctx.moveTo(camX, camY);
            ctx.lineTo(ex, ey);
            ctx.stroke();

            if (!isDecoyClipped) {
              ctx.fillStyle = COL.red;
              ctx.beginPath();
              ctx.arc(ex, ey, 6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }

        // Wall with real opening + Orange Exit Portal
        ctx.fillStyle = COL.ink;
        ctx.fillRect(wallX - 7, 75, 14, portY0 - 75);
        ctx.fillRect(wallX - 7, portY1, 14, 675 - portY1);
        ctx.fillStyle = COL.orange;
        ctx.fillRect(wallX - 7, portY0, 14, portY1 - portY0);

        drawPill(ctx, 'EXIT PORTAL', wallX + 94, 464, {
          bg: '#fff6f0',
          border: COL.orange,
          fg: '#a84306',
          fontSize: 22,
        });

        // Camera 2 tilted at -22 deg
        drawCamera(ctx, camX, camY, camAng, COL.orange, COL.orange, 1.1);
        drawPill(ctx, 'Camera 2', camX - 24, camY + 56, {
          bg: '#fff6f0',
          border: COL.orange,
          fg: '#a84306',
          fontSize: 22,
        });

        // Moving near-plane line + label
        if (this.planeAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha *= this.planeAlpha;
          ctx.translate(planeX, planeY);
          ctx.rotate(planeAng);
          ctx.strokeStyle = COL.accent;
          ctx.lineWidth = 6;
          ctx.setLineDash([12, 8]);
          ctx.beginPath();
          ctx.moveTo(0, -135);
          ctx.lineTo(0, 135);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          const lblText = this.obliqueT > 0.6 ? 'tilted onto doorway' : 'standard cutoff plane';
          const lblX = lerp(planeX + 20, wallX + 128, this.obliqueT);
          const lblY = lerp(planeY - 165, 128, this.obliqueT);
          drawPill(ctx, lblText, lblX, lblY, {
            bg: '#eef2ff',
            border: COL.accent,
            fg: COL.accent,
            fontSize: 22,
          });
        }

        if (this.obliqueT > 0.55) {
          ctx.save();
          ctx.globalAlpha *= (this.obliqueT - 0.55) / 0.45;
          drawPill(ctx, 'clipped away', 340, 610, {
            bg: '#fff3f2',
            border: COL.red,
            fg: COL.red,
            fontSize: 22,
          });
          ctx.restore();
        }

        // Intuitive 4x4 Camera Projection Matrix card (top-left) showing live Row 3 edit
        const mx = 24, my = 24, mw = 340, mh = 224;
        const planeShown = this.planeAlpha > 0.25;
        const row3Edited = this.obliqueT >= 0.15;

        ctx.save();
        ctx.shadowColor = 'rgba(5, 5, 5, 0.1)';
        ctx.shadowBlur = 12;
        roundedRectPath(ctx, mx, my, mw, mh, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = row3Edited ? COL.accent : planeShown ? 'rgba(0, 24, 107, 0.45)' : COL.rule;
        ctx.lineWidth = row3Edited ? 3 : 2.5;
        ctx.stroke();

        // Card title + live status pill
        ctx.fillStyle = COL.ink;
        ctx.font = '700 19px ' + FONT_SANS;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('Camera Matrix', mx + 14, my + 24);

        const badgeText = row3Edited ? 'Row 3 tilted' : planeShown ? 'Row 3 flat' : '4 x 4 lens';
        drawPill(ctx, badgeText, mx + mw - 12, my + 24, {
          align: 'right',
          bg: row3Edited ? COL.accent : planeShown ? '#eef2ff' : '#eef0f5',
          border: planeShown && !row3Edited ? COL.accent : null,
          borderWidth: 1.5,
          fg: row3Edited ? '#ffffff' : planeShown ? COL.accent : COL.dim,
          fontSize: 15,
          height: 26,
          padX: 10,
          radius: 6,
        });

        ctx.strokeStyle = '#eceef4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(mx + 12, my + 44);
        ctx.lineTo(mx + mw - 12, my + 44);
        ctx.stroke();

        // Brackets [ ... ] enclosing the 4x4 grid
        const bx0 = mx + 86, bx1 = mx + mw - 14;
        const by0 = my + 50, by1 = my + 174;
        ctx.strokeStyle = row3Edited ? COL.accent : COL.dim;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx0 + 7, by0); ctx.lineTo(bx0, by0); ctx.lineTo(bx0, by1); ctx.lineTo(bx0 + 7, by1);
        ctx.moveTo(bx1 - 7, by0); ctx.lineTo(bx1, by0); ctx.lineTo(bx1, by1); ctx.lineTo(bx1 - 7, by1);
        ctx.stroke();

        const rowNames = ['Width', 'Height', 'Cutoff', 'Persp.'];
        const colX = [bx0 + 30, bx0 + 90, bx0 + 150, bx0 + 210];
        const c0Str = this.obliqueT > 0.02 ? ('+' + lerp(0, 0.37, this.obliqueT).toFixed(2)) : '0.00';
        const c2Str = lerp(-1.00, -0.93, this.obliqueT).toFixed(2);
        const c3Str = lerp(-0.20, -3.80, this.obliqueT).toFixed(2);
        const gridVals = [
          ['1.4', '0', '0', '0'],
          ['0', '1.4', '0', '0'],
          [c0Str, '0', c2Str, c3Str],
          ['0', '0', '-1', '0'],
        ];

        for (let r = 0; r < 4; r++) {
          const ryLine = my + 66 + r * 30;
          const isRow3 = r === 2;

          if (isRow3 && (planeShown || row3Edited)) {
            roundedRectPath(ctx, mx + 8, ryLine - 13, mw - 16, 26, 6);
            ctx.fillStyle = row3Edited ? 'rgba(0, 24, 107, 0.12)' : 'rgba(0, 24, 107, 0.06)';
            ctx.fill();
            if (row3Edited) {
              ctx.strokeStyle = 'rgba(0, 24, 107, 0.35)';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
          }

          ctx.fillStyle = (isRow3 && (planeShown || row3Edited)) ? COL.accent : COL.dim;
          ctx.font = (isRow3 ? '700' : '600') + ' 16px ' + FONT_SANS;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(rowNames[r], mx + 14, ryLine);

          for (let c = 0; c < 4; c++) {
            const val = gridVals[r][c];
            const isAnimatedCell = isRow3 && row3Edited && (c === 0 || c === 3);
            if (isAnimatedCell) {
              roundedRectPath(ctx, colX[c] - 27, ryLine - 11, 54, 22, 4);
              ctx.fillStyle = c === 0 ? 'rgba(7, 128, 163, 0.18)' : 'rgba(0, 24, 107, 0.16)';
              ctx.fill();
            }

            if (isAnimatedCell) {
              ctx.fillStyle = c === 0 ? '#055e78' : COL.accent;
            } else if (isRow3 && (planeShown || row3Edited)) {
              ctx.fillStyle = val === '0' ? 'rgba(0, 24, 107, 0.4)' : COL.accent;
            } else {
              ctx.fillStyle = val === '0' ? 'rgba(68, 68, 68, 0.35)' : COL.dim;
            }
            ctx.font = ((isRow3 && (planeShown || row3Edited)) ? '700' : '600') + ' 16px ' + FONT_MONO;
            ctx.textAlign = 'center';
            ctx.fillText(val, colX[c], ryLine + 1);
          }
        }

        // Plain-English takeaway footer
        ctx.strokeStyle = '#eceef4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(mx + 12, my + 182);
        ctx.lineTo(mx + mw - 12, my + 182);
        ctx.stroke();

        const footerText = row3Edited
          ? 'Row 3 edits tilt & push cutoff to door'
          : planeShown
            ? 'Row 3 controls the near cutoff (flat)'
            : 'Rows 1-4 map 3D view onto the screen';
        ctx.fillStyle = (planeShown || row3Edited) ? COL.accent : COL.dim;
        ctx.font = ((planeShown || row3Edited) ? '700' : '600') + ' 15px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(footerText, mx + mw * 0.5, my + 203);
        ctx.restore();

        // Bottom-right PORTAL OUTPUT inset synced to plane crossing decoy
        const ox = 720, oy = 510, ow = 320, oh = 205;
        ctx.save();
        ctx.shadowColor = 'rgba(5, 5, 5, 0.14)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;
        roundedRectPath(ctx, ox, oy, ow, oh, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = COL.ink;
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = COL.ink;
        ctx.font = '700 22px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PORTAL VIEW', ox + ow * 0.5, oy + 24);

        const ivx = ox + 16, ivy = oy + 44, ivw = ow - 32, ivh = oh - 60;
        ctx.save();
        roundedRectPath(ctx, ivx, ivy, ivw, ivh, 6);
        ctx.clip();

        // Draw clean room scene inside inset
        ctx.fillStyle = COL.darkCard;
        ctx.fillRect(ivx, ivy, ivw, ivh);
        ctx.fillStyle = '#252f46';
        ctx.beginPath();
        ctx.moveTo(ivx, ivy + ivh);
        ctx.lineTo(ivx + 52, ivy + 82);
        ctx.lineTo(ivx + ivw - 52, ivy + 82);
        ctx.lineTo(ivx + ivw, ivy + ivh);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = COL.l1;
        ctx.fillRect(ivx + 62, ivy + 50, 36, 36);
        ctx.fillStyle = COL.l3;
        ctx.fillRect(ivx + 178, ivy + 64, 40, 40);

        // Red occlusion curtain synced to how many sight rays are still blocked
        const blockedRatio = this.raysAlpha > 0.02 ? (raysBlockedCount / 5) : 0;
        if (blockedRatio > 0.01) {
          ctx.fillStyle = COL.red;
          ctx.fillRect(ivx, ivy, ivw * blockedRatio, ivh);
        }

        if (this.raysAlpha > 0.25) {
          const isClean = blockedRatio < 0.25;
          drawPill(ctx, isClean ? 'CLEAR VIEW' : 'BLOCKED', ivx + ivw * 0.5, ivy + ivh - 24, {
            bg: isClean ? '#eef9fc' : 'rgba(5, 5, 5, 0.78)',
            fg: isClean ? COL.accent : '#ffffff',
            fontSize: 20,
            height: 30,
          });
        }
        ctx.restore();
        ctx.restore();

        ctx.restore();
      }

      // Step 4: Full-canvas before/after wipe between c1-oblique-off.jpg and c1-portal.jpg
      if (this.wipeAlpha > 0.02) {
        const fx = 24, fy = 24, fw = W - 48, fh = H - 88;
        const barX = fx + fw * this.wipePos;

        ctx.save();
        ctx.globalAlpha = this.wipeAlpha;

        // Left / Before: Oblique OFF
        ctx.save();
        roundedRectPath(ctx, fx, fy, fw, fh, 10);
        ctx.clip();
        drawImageCover(ctx, imgObliqueOff, fx, fy, fw, fh);

        // Right / After: Oblique ON clipped dynamically to wipe bar
        ctx.save();
        ctx.beginPath();
        ctx.rect(fx, fy, barX - fx, fh);
        ctx.clip();
        drawImageCover(ctx, imgPortalOn, fx, fy, fw, fh);
        ctx.restore();

        // Wipe divider line
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(barX - 2.5, fy, 5, fh);
        ctx.strokeStyle = COL.ink;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(barX - 2.5, fy, 5, fh);
        ctx.restore();

        roundedRectPath(ctx, fx, fy, fw, fh, 10);
        ctx.strokeStyle = COL.rule;
        ctx.lineWidth = 3;
        ctx.stroke();

        if (this.wipePos < 0.85) {
          drawPill(ctx, 'Clipping OFF (O)', fx + 126, fy + 38, {
            bg: 'rgba(5, 5, 5, 0.85)',
            fg: '#ffffff',
            fontSize: 22,
          });
        }
        if (this.wipePos > 0.2) {
          drawPill(ctx, 'Clipping ON (O)', fx + fw - 120, fy + 38, {
            bg: COL.accent,
            fg: '#ffffff',
            fontSize: 22,
          });
        }

        drawPill(ctx, 'With clipping on, anything behind the exit doorway disappears', W * 0.5, fy + fh + 32, {
          bg: '#ffffff',
          border: COL.rule,
          fg: COL.ink,
          fontSize: 22,
        });
        ctx.restore();
      }
    },
  };

  // ==========================================================================
  // SLIDE S4: PORTALS INSIDE PORTALS (RECURSIVE CORRIDOR + RENDER WAVE)
  // ==========================================================================
  const S4 = {
    step: 0,
    nestLvl: 1,
    waveAlpha: 0,
    waveTime: 0,
    previewAlpha: 0,
    previewTime: 0,
    liveDepth: 5,

    setStep(step, instant) {
      this.step = step;
      if (step === 2) this.waveTime = 0;
      if (step === 3) this.previewTime = 0;

      if (instant || REDUCED_MOTION) {
        this.nestLvl = step === 0 ? 1 : step === 3 ? 3 : 5;
        this.waveAlpha = step === 2 ? 1 : 0;
        this.previewAlpha = step === 3 ? 1 : 0;
        this.liveDepth = step === 3 ? 3 : step === 0 ? 1 : 5;
        if (step === 3) this.previewTime = 3.0;
      }
    },

    update(dt) {
      const s = this.step;
      const targetNest = s === 0 ? 1 : 5;
      this.nestLvl = damp(this.nestLvl, targetNest, 5.2, dt);
      this.waveAlpha = damp(this.waveAlpha, s === 2 ? 1 : 0, 6.0, dt);
      this.previewAlpha = damp(this.previewAlpha, s === 3 ? 1 : 0, 6.5, dt);

      if (s === 2) {
        this.waveTime = (this.waveTime + dt) % 2.8;
      }

      if (s === 3) {
        this.previewTime += dt;
        // Cycle 1 -> 3 -> 5 -> 3 then hold cleanly on 3 (default)
        let targetDepth = 3;
        if (!REDUCED_MOTION) {
          if (this.previewTime < 0.8) targetDepth = 1;
          else if (this.previewTime < 1.65) targetDepth = 3;
          else if (this.previewTime < 2.65) targetDepth = 5;
          else targetDepth = 3;
        }
        this.liveDepth = damp(this.liveDepth, targetDepth, 8.5, dt);
      } else {
        this.liveDepth = damp(this.liveDepth, targetNest, 7.0, dt);
      }
    },

    draw(ctx) {
      drawGrid(ctx);

      // Perspective corridor frame rects converging toward vanishing point (660, 290)
      const frames = [];
      const vpX = 660;
      const vpY = 290;
      const baseX = 270;
      const baseY = 66;
      const baseW = 540;
      const baseH = 505;
      for (let i = 0; i < 5; i++) {
        const sc = Math.pow(0.69, i);
        const w = baseW * sc;
        const h = baseH * sc;
        const cx = lerp(vpX - w * 0.5, baseX, sc);
        const cy = lerp(vpY - h * 0.5, baseY, sc);
        frames.push({ x: cx, y: cy, w: w, h: h, col: LEVEL_COLS[i], lvl: i + 1 });
      }

      // Compute continuous wave phase (0..6: L5->L4->L3->L2->L1->Screen)
      const wavePhase = this.waveAlpha > 0.05 ? (this.waveTime / 2.8) * 6.0 : -1;

      // Left column: depth keys 1..5
      const activeKey = Math.round(clamp(this.liveDepth, 1, 5));
      for (let i = 0; i < 5; i++) {
        const kx = 46;
        const ky = 105 + i * 96;
        const ks = 72;
        const lvl = i + 1;
        const isLit = this.step === 3 && activeKey === lvl;
        const scale = isLit ? 1.1 : 1.0;

        ctx.save();
        ctx.translate(kx + ks * 0.5, ky + ks * 0.5);
        ctx.scale(scale, scale);
        roundedRectPath(ctx, -ks * 0.5, -ks * 0.5, ks, ks, 12);
        ctx.fillStyle = isLit ? LEVEL_COLS[i] : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = LEVEL_COLS[i];
        ctx.lineWidth = 5;
        ctx.stroke();

        ctx.fillStyle = isLit ? (lvl === 1 ? '#ffffff' : COL.ink) : COL.ink;
        ctx.font = '700 32px ' + FONT_MONO;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(lvl), 0, 2);
        ctx.restore();

        if (this.step === 3 && lvl === 3 && (REDUCED_MOTION || this.previewTime > 2.6 || this.liveDepth < 3.15 && this.previewTime > 2.2)) {
          drawPill(ctx, 'default', kx + ks + 62, ky + ks * 0.5, {
            bg: '#fff9e6',
            border: COL.l3,
            fg: '#805b00',
            fontSize: 22,
          });
        }
      }

      // Draw outer -> inner corridor frames
      for (let i = 0; i < 5; i++) {
        const f = frames[i];
        const openAlpha = clamp(this.nestLvl - i, 0, 1);
        if (openAlpha <= 0.02) continue;

        // Dim levels deeper than liveDepth in Step 3
        const depthMaskAlpha = this.step === 3
          ? (i + 1 <= Math.round(this.liveDepth) ? 1 : 0.16)
          : 1;

        const frameAlpha = openAlpha * depthMaskAlpha;
        const sc = 0.88 + 0.12 * openAlpha;

        ctx.save();
        ctx.globalAlpha = frameAlpha;
        ctx.translate(f.x + f.w * 0.5, f.y + f.h * 0.5);
        ctx.scale(sc, sc);
        ctx.translate(-(f.x + f.w * 0.5), -(f.y + f.h * 0.5));

        // Interior chamber floor/walls + silhouette pillar so corridor has depth
        roundedRectPath(ctx, f.x, f.y, f.w, f.h, 8);
        if (i === 4) {
          ctx.fillStyle = '#1b1d26';
          ctx.fill();
        } else {
          ctx.fillStyle = '#f8f9fc';
          ctx.fill();
          ctx.save();
          ctx.clip();
          // Floor trapezoid + side pillar silhouettes
          ctx.fillStyle = '#e8ecf4';
          ctx.beginPath();
          ctx.moveTo(f.x, f.y + f.h);
          ctx.lineTo(f.x + f.w * 0.18, f.y + f.h * 0.72);
          ctx.lineTo(f.x + f.w * 0.82, f.y + f.h * 0.72);
          ctx.lineTo(f.x + f.w, f.y + f.h);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = 'rgba(5, 5, 5, 0.08)';
          ctx.fillRect(f.x + f.w * 0.06, f.y + f.h * 0.22, f.w * 0.06, f.h * 0.65);
          ctx.fillRect(f.x + f.w * 0.88, f.y + f.h * 0.22, f.w * 0.06, f.h * 0.65);
          ctx.restore();
        }

        // Glow intensity when bottom-up render wave hits this level (idx 4=L5 .. 0=L1)
        let waveGlow = 0;
        if (wavePhase >= 0) {
          const hitStage = 4 - i; // L5 is stage 0, L1 is stage 4
          const dist = Math.abs(wavePhase - hitStage);
          waveGlow = clamp(1 - dist / 0.85, 0, 1);
        }

        if (waveGlow > 0.02) {
          roundedRectPath(ctx, f.x - 4, f.y - 4, f.w + 8, f.h + 8, 10);
          ctx.strokeStyle = f.col;
          ctx.lineWidth = 14 + waveGlow * 8;
          ctx.globalAlpha = frameAlpha * waveGlow * 0.35;
          ctx.stroke();
          ctx.globalAlpha = frameAlpha;
        }

        // Crisp colored doorway border
        roundedRectPath(ctx, f.x, f.y, f.w, f.h, 8);
        ctx.strokeStyle = f.col;
        ctx.lineWidth = Math.max(4, 14 - i * 2.2);
        ctx.stroke();

        // Level badge L1..L5
        if (i < 4) {
          ctx.fillStyle = f.col;
          ctx.font = '700 ' + Math.max(18, 26 - i * 2) + 'px ' + FONT_MONO;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText('L' + (i + 1), f.x + 14, f.y + 12);
        } else {
          ctx.fillStyle = COL.l5;
          ctx.font = '700 22px ' + FONT_MONO;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('L5', f.x + f.w * 0.5, f.y + f.h * 0.38);
          ctx.fillStyle = '#ffffff';
          ctx.font = '600 16px ' + FONT_SANS;
          ctx.fillText('stops here', f.x + f.w * 0.5, f.y + f.h * 0.62);
        }

        ctx.restore();
      }

      // YOUR SCREEN output bar at bottom
      const monX = 420, monY = 626, monW = 240, monH = 74;
      const monGlow = wavePhase >= 4.2 ? clamp(1 - Math.abs(wavePhase - 5) / 0.9, 0, 1) : 0;
      roundedRectPath(ctx, monX, monY, monW, monH, 10);
      ctx.fillStyle = monGlow > 0.05 ? 'rgba(0, 24, 107, ' + (0.15 + monGlow * 0.25) + ')' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = monGlow > 0.05 ? COL.accent : COL.ink;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = COL.ink;
      ctx.fillRect(monX + monW * 0.5 - 35, monY + monH, 70, 8);
      ctx.font = '700 22px ' + FONT_SANS;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('YOUR SCREEN', monX + monW * 0.5, monY + monH * 0.5);

      // Step 2: Texture-arrow packet flowing outward along L5 -> L4 -> L3 -> L2 -> L1 -> Screen
      if (this.waveAlpha > 0.05 && wavePhase >= 0) {
        ctx.save();
        ctx.globalAlpha = this.waveAlpha;

        const stageIdx = Math.min(4, Math.floor(wavePhase));
        const localT = clamp(wavePhase - stageIdx, 0, 1);
        const pts = [
          { x: frames[4].x + frames[4].w * 0.5, y: frames[4].y + frames[4].h * 0.5, col: COL.l5 },
          { x: frames[3].x + 30, y: frames[3].y + frames[3].h * 0.5, col: COL.l4 },
          { x: frames[2].x + 32, y: frames[2].y + frames[2].h * 0.5, col: COL.l3 },
          { x: frames[1].x + 36, y: frames[1].y + frames[1].h * 0.5, col: COL.l2 },
          { x: frames[0].x + 42, y: frames[0].y + frames[0].h * 0.5, col: COL.l1 },
          { x: monX + monW * 0.5, y: monY, col: COL.accent },
        ];
        const fromPt = pts[stageIdx];
        const toPt = pts[stageIdx + 1];
        const px = lerp(fromPt.x, toPt.x, localT);
        const py = lerp(fromPt.y, toPt.y, localT);
        const ang = Math.atan2(toPt.y - fromPt.y, toPt.x - fromPt.x);

        // Glowing packet & crisp directional arrow
        ctx.strokeStyle = fromPt.col;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(fromPt.x, fromPt.y);
        ctx.lineTo(px, py);
        ctx.stroke();

        roundedRectPath(ctx, px - 14, py - 14, 28, 28, 6);
        ctx.fillStyle = fromPt.col;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
        drawArrowhead(ctx, toPt.x, toPt.y, ang, 12, fromPt.col);

        // Live status pill at top-right cleanly above L1 frame (y = 66)
        const stageNames = ['L5', 'L4', 'L3', 'L2', 'L1', 'Screen'];
        const label = 'Order: ' + stageNames.join(' -> ') + '  [' + stageNames[Math.min(5, Math.round(wavePhase))] + ']';
        drawPill(ctx, label, W - 26, 28, {
          align: 'right',
          bg: '#eef2ff',
          border: COL.accent,
          fg: COL.accent,
          mono: true,
          fontSize: 20,
        });
        ctx.restore();
      }
    },
  };

  // ==========================================================================
  // SLIDE S5: TEST THE WHOLE PATH (SWEPT SEGMENT + 15 CM PORTAL BOX)
  // ==========================================================================
  const S5 = {
    step: 0,
    sweepT: 0,
    boxT: 0,
    boxOsc: 0,

    setStep(step, instant) {
      this.step = step;
      if (instant || REDUCED_MOTION) {
        this.sweepT = step >= 1 ? 1 : 0;
        this.boxT = step >= 2 ? 1 : 0;
        this.boxOsc = 0;
      } else if (step === 1) {
        this.sweepT = 0; // Start fresh dot travel when stepping into Step 1
      }
    },

    update(dt) {
      const s = this.step;
      if (s >= 1) {
        this.sweepT = clamp(this.sweepT + dt * 0.95, 0, 1);
      } else {
        this.sweepT = damp(this.sweepT, 0, 8.0, dt);
      }

      this.boxT = damp(this.boxT, s >= 2 ? 1 : 0, 4.5, dt);
      if (s >= 2 && this.boxT > 0.85 && !REDUCED_MOTION) {
        this.boxOsc += dt * 2.2;
      } else {
        this.boxOsc = damp(this.boxOsc, 0, 6.0, dt);
      }
    },

    draw(ctx) {
      drawGrid(ctx);

      // ----- PANEL A: SWEPT SEGMENT TEST (y = 20..360) -----
      const alphaA = this.step === 2 ? 0.62 : 1.0;
      ctx.save();
      ctx.globalAlpha = alphaA;

      roundedRectPath(ctx, 24, 20, W - 48, 336, 12);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      ctx.strokeStyle = COL.rule;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = COL.accent;
      ctx.font = '700 22px ' + FONT_SANS;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('A. STEP CROSSING CHECK', 48, 52);

      // Wall & cyan doorway along z = 0 (y = 195)
      const zY = 195;
      const doorX0 = 400, doorX1 = 700;
      ctx.fillStyle = COL.ink;
      ctx.fillRect(54, zY - 6, doorX0 - 54, 12);
      ctx.fillRect(doorX1, zY - 6, 1026 - doorX1, 12);
      ctx.fillStyle = COL.blue;
      ctx.fillRect(doorX0, zY - 6, doorX1 - doorX0, 12);

      ctx.fillStyle = COL.dim;
      ctx.font = '600 22px ' + FONT_MONO;
      ctx.fillText('z = 0', 54, zY - 26);
      ctx.fillText('front (z > 0)', 720, zY - 26);
      ctx.fillText('behind (z < 0)', 720, zY + 32);

      // Hit path p0 -> p1
      const p0x = 480, p0y = 84;
      const p1x = 650, p1y = 304;
      const tHit = (zY - p0y) / (p1y - p0y); // 0.5045
      const hitX = lerp(p0x, p1x, tHit);

      // Dotted perpendicular offsets z0 & z1
      ctx.strokeStyle = COL.rule;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p0x, zY);
      ctx.moveTo(p1x, p1y);
      ctx.lineTo(p1x, zY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = COL.dim;
      ctx.textAlign = 'right';
      ctx.fillText('z0', p0x - 10, (p0y + zY) * 0.5);
      ctx.textAlign = 'left';
      ctx.fillText('z1', p1x + 10, (p1y + zY) * 0.5);

      // p0 dot
      ctx.fillStyle = COL.accent;
      ctx.beginPath();
      ctx.arc(p0x, p0y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 22px ' + FONT_MONO;
      ctx.fillText('p0', p0x + 16, p0y);

      if (this.sweepT > 0.01) {
        const curX = lerp(p0x, p1x, this.sweepT);
        const curY = lerp(p0y, p1y, this.sweepT);

        // Drawn segment p0 -> current dot
        ctx.strokeStyle = COL.accent;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p0x, p0y);
        ctx.lineTo(curX, curY);
        ctx.stroke();

        // Moving player dot
        ctx.fillStyle = COL.accent;
        ctx.beginPath();
        ctx.arc(curX, curY, 10, 0, Math.PI * 2);
        ctx.fill();

        // Golden intersection ring pops at exact frame dot crosses z = 0
        if (this.sweepT >= tHit) {
          const pop = clamp((this.sweepT - tHit) / 0.14, 0, 1);
          ctx.save();
          ctx.translate(hitX, zY);
          ctx.scale(pop, pop);
          ctx.fillStyle = COL.l3;
          ctx.strokeStyle = COL.ink;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          drawPill(ctx, 't = z0 / (z0 - z1)  ->  TELEPORT', 1036, 108, {
            align: 'right',
            bg: '#eef2ff',
            border: COL.accent,
            fg: COL.accent,
            mono: true,
            fontSize: 20,
          });
        }

        if (this.sweepT >= 0.96) {
          ctx.fillStyle = COL.accent;
          ctx.font = '700 22px ' + FONT_MONO;
          ctx.textAlign = 'left';
          ctx.fillText('p1', p1x + 16, p1y + 4);
        }

        // Parallel Miss path on left hitting the solid wall
        const m0x = 140, m0y = 82;
        const m1x = 240, m1y = 300;
        const tWall = (zY - m0y) / (m1y - m0y);
        const missCurT = Math.min(this.sweepT, tWall);
        const mx = lerp(m0x, m1x, missCurT);
        const my = lerp(m0y, m1y, missCurT);

        ctx.fillStyle = COL.red;
        ctx.beginPath();
        ctx.arc(m0x, m0y, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = COL.red;
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 7]);
        ctx.beginPath();
        ctx.moveTo(m0x, m0y);
        ctx.lineTo(mx, my);
        ctx.stroke();
        ctx.setLineDash([]);

        if (this.sweepT >= tWall) {
          const wallXHit = lerp(m0x, m1x, tWall);
          ctx.strokeStyle = COL.red;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(wallXHit - 11, zY - 11);
          ctx.lineTo(wallXHit + 11, zY + 11);
          ctx.moveTo(wallXHit + 11, zY - 11);
          ctx.lineTo(wallXHit - 11, zY + 11);
          ctx.stroke();

          drawPill(ctx, 'hit wall instead', 200, 290, {
            bg: '#fff3f2',
            border: COL.red,
            fg: COL.red,
            fontSize: 20,
          });
        }
      }
      ctx.restore();

      // ----- PANEL B: 15 CM PORTAL BOX (y = 382..730) -----
      const alphaB = this.step === 2 ? 1.0 : 0.62;
      ctx.save();
      ctx.globalAlpha = alphaB;

      roundedRectPath(ctx, 24, 382, W - 48, 348, 12);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.fill();
      ctx.strokeStyle = this.step === 2 ? COL.accent : COL.rule;
      ctx.lineWidth = this.step === 2 ? 2.5 : 2;
      ctx.stroke();

      ctx.fillStyle = COL.accent;
      ctx.font = '700 22px ' + FONT_SANS;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('B. 15 CM DOORWAY BOX', 48, 412);

      const frontX = 500;
      const boxW = 125;
      const boxY0 = 510;
      const boxY1 = 640;
      const boxMidY = (boxY0 + boxY1) * 0.5;

      // Wall with real notch opening behind front threshold
      ctx.fillStyle = 'rgba(5, 5, 5, 0.72)';
      ctx.fillRect(frontX, 464, boxW + 25, boxY0 - 464);
      ctx.fillRect(frontX, boxY1, boxW + 25, 686 - boxY1);

      // Camera glides forward so near plane oscillates cleanly across frontX = 500 (488..540)
      const camBaseX = lerp(335, 448, this.boxT) + Math.sin(this.boxOsc) * 26 * this.boxT;
      const nearPlaneOffset = 66;
      const nearX = camBaseX + nearPlaneOffset; // Crosses frontX = 500 cleanly!
      const isFrontClipped = nearX > frontX;

      // Translucent camera frustum extending from near plane into room
      ctx.fillStyle = 'rgba(0, 24, 107, 0.1)';
      ctx.beginPath();
      ctx.moveTo(nearX, boxMidY - 26);
      ctx.lineTo(740, 446);
      ctx.lineTo(740, 704);
      ctx.lineTo(nearX, boxMidY + 26);
      ctx.closePath();
      ctx.fill();

      // 15 cm recessed box interior + 3 inner cyan faces
      ctx.fillStyle = isFrontClipped ? 'rgba(7, 128, 163, 0.24)' : 'rgba(7, 128, 163, 0.13)';
      ctx.fillRect(frontX, boxY0, boxW, boxY1 - boxY0);

      ctx.strokeStyle = COL.blue;
      ctx.lineWidth = isFrontClipped ? 9 : 6;
      ctx.beginPath();
      ctx.moveTo(frontX, boxY0);
      ctx.lineTo(frontX + boxW, boxY0);
      ctx.lineTo(frontX + boxW, boxY1);
      ctx.lineTo(frontX, boxY1);
      ctx.stroke();

      // Front face: solid cyan normally, dashed red when near plane crosses past frontX!
      ctx.save();
      if (isFrontClipped) {
        ctx.strokeStyle = COL.red;
        ctx.lineWidth = 6;
        ctx.setLineDash([10, 8]);
      } else {
        ctx.strokeStyle = COL.blue;
        ctx.lineWidth = 8;
      }
      ctx.beginPath();
      ctx.moveTo(frontX, boxY0);
      ctx.lineTo(frontX, boxY1);
      ctx.stroke();
      ctx.restore();

      // Dimension label "15 cm"
      ctx.fillStyle = COL.blue;
      ctx.font = '700 22px ' + FONT_MONO;
      ctx.textAlign = 'center';
      ctx.fillText('15 cm', frontX + boxW * 0.5, boxMidY - 12);
      ctx.strokeStyle = COL.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(frontX + 10, boxMidY + 14);
      ctx.lineTo(frontX + boxW - 10, boxMidY + 14);
      ctx.stroke();

      // Camera & dashed vertical near plane
      drawCamera(ctx, camBaseX, boxMidY, 0, COL.accent, '#3a4a99', 1.05);
      ctx.strokeStyle = COL.accent;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(nearX, 466);
      ctx.lineTo(nearX, 686);
      ctx.stroke();
      ctx.setLineDash([]);

      drawPill(ctx, 'near plane', nearX, 444, {
        bg: '#eef2ff',
        border: COL.accent,
        fg: COL.accent,
        fontSize: 20,
      });

      if (isFrontClipped) {
        drawPill(ctx, 'front edge clipped', frontX - 18, 706, {
          align: 'right',
          bg: '#fff3f2',
          border: COL.red,
          fg: COL.red,
          fontSize: 20,
        });
      }

      if (this.step === 2) {
        // Two-line crisp callout card neatly fitted inside x=665..1035
        const cxBox = 668, cyBox = boxMidY - 40, cwBox = 364, chBox = 80;
        roundedRectPath(ctx, cxBox, cyBox, cwBox, chBox, 10);
        ctx.fillStyle = '#eef9fc';
        ctx.fill();
        ctx.strokeStyle = COL.blue;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = COL.ink;
        ctx.font = '700 20px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Side walls keep showing', cxBox + cwBox * 0.5, cyBox + 25);
        ctx.fillText('the live doorway view', cxBox + cwBox * 0.5, cyBox + 55);
      }

      ctx.restore();
    },
  };

  // ==========================================================================
  // ENGINE CONTROLLER & RAF AUTO-PAUSE
  // ==========================================================================
  const ENGINES = {
    S2: { id: 'canvas-s2', scene: S2 },
    S3: { id: 'canvas-s3', scene: S3 },
    S4: { id: 'canvas-s4', scene: S4 },
    S5: { id: 'canvas-s5', scene: S5 },
  };

  let activeSlideId = null;
  let isPaused = false;
  let rafId = 0;
  let lastTime = 0;

  function ensureCanvasSize(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(W * dpr);
    const targetH = Math.round(H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function renderActiveFrame(dt) {
    const entry = ENGINES[activeSlideId];
    if (!entry) return;
    const canvas = document.getElementById(entry.id);
    if (!canvas) return;
    const ctx = ensureCanvasSize(canvas);
    entry.scene.update(dt);
    entry.scene.draw(ctx);
  }

  function tick(now) {
    rafId = 0;
    if (isPaused || document.hidden || !ENGINES[activeSlideId]) return;
    const dt = lastTime ? Math.min((now - lastTime) / 1000, MAX_DT) : 0.016;
    lastTime = now;
    renderActiveFrame(dt);
    rafId = window.requestAnimationFrame(tick);
  }

  function syncLoop() {
    const shouldRun = !REDUCED_MOTION && Boolean(ENGINES[activeSlideId]) && !isPaused && !document.hidden;
    if (shouldRun && !rafId) {
      lastTime = 0;
      rafId = window.requestAnimationFrame(tick);
    } else if (!shouldRun && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  document.addEventListener('visibilitychange', syncLoop);
  window.addEventListener('resize', () => {
    if (ENGINES[activeSlideId]) renderActiveFrame(0);
  });

  window.DeckAnims = {
    set(slideId, step, instant) {
      activeSlideId = slideId;
      const entry = ENGINES[slideId];
      if (entry) {
        entry.scene.setStep(step || 0, !!instant);
        renderActiveFrame(0);
      }
      syncLoop();
    },

    setPaused(paused) {
      isPaused = !!paused;
      syncLoop();
    },
  };

  imgPortalOn.src = 'assets/c1-portal.jpg';
  imgObliqueOff.src = 'assets/c1-oblique-off.jpg';
})();
