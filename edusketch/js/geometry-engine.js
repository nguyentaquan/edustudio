/**
 * EduSketch Geometry Engine (Offline 0ms)
 * Nguyên tắc cốt lõi: Người dùng vẽ tay gì -> Tinh chỉnh đúng hình đó chuẩn Toán học.
 * Tuyệt đối KHÔNG tự ý thêm chữ cái, ký hiệu hay chi tiết người dùng chưa vẽ.
 */
window.GeometryEngine = (function () {
  const DEG = Math.PI / 180;

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function pathLength(pts) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
    return len;
  }

  function bbox(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return {
      minX, minY, maxX, maxY,
      w: maxX - minX,
      h: maxY - minY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      diag: Math.hypot(maxX - minX, maxY - minY)
    };
  }

  function pointToSegmentDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return { d: dist(p, a), proj: { x: a.x, y: a.y }, t: 0 };
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const proj = { x: a.x + t * dx, y: a.y + t * dy };
    return { d: dist(p, proj), proj, t };
  }

  function rdp(pts, eps) {
    if (pts.length <= 2) return pts.slice();
    let maxD = 0, idx = 0;
    const a = pts[0], b = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = pointToSegmentDist(pts[i], a, b).d;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) {
      const left = rdp(pts.slice(0, idx + 1), eps);
      const right = rdp(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [a, b];
  }

  function resample(pts, step = 4) {
    if (pts.length < 2) return pts.slice();
    const out = [pts[0]];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      let prev = pts[i - 1], curr = pts[i];
      let d = dist(prev, curr);
      while (acc + d >= step && d > 1e-4) {
        const remain = step - acc;
        const ratio = remain / d;
        const np = { x: prev.x + ratio * (curr.x - prev.x), y: prev.y + ratio * (curr.y - prev.y) };
        out.push(np);
        prev = np;
        d = dist(prev, curr);
        acc = 0;
      }
      acc += d;
    }
    if (dist(out[out.length - 1], pts[pts.length - 1]) > 1) {
      out.push(pts[pts.length - 1]);
    }
    return out;
  }

  function angleBetween(a, b, c) {
    const v1x = a.x - b.x, v1y = a.y - b.y;
    const v2x = c.x - b.x, v2y = c.y - b.y;
    const m1 = Math.hypot(v1x, v1y), m2 = Math.hypot(v2x, v2y);
    if (m1 < 1e-5 || m2 < 1e-5) return 180;
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
    return Math.acos(cos) / DEG;
  }

  function segAngle(a, b) {
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  function snapAxisLine(a, b, degTol = 7) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return [a, b];
    const ang = Math.atan2(dy, dx) / DEG;
    const targets = [0, 45, 90, 135, 180, -45, -90, -135, -180];
    for (const t of targets) {
      if (Math.abs(ang - t) <= degTol) {
        const rad = t * DEG;
        return [
          { x: a.x, y: a.y },
          { x: a.x + Math.cos(rad) * len, y: a.y + Math.sin(rad) * len }
        ];
      }
    }
    return [a, b];
  }

  // Segment-segment intersection helper (for snapping to axis origin O, diagonals, etc.)
  function segIntersection(a, b, c, d) {
    const r = { x: b.x - a.x, y: b.y - a.y };
    const s = { x: d.x - c.x, y: d.y - c.y };
    const denom = r.x * s.y - r.y * s.x;
    if (Math.abs(denom) < 1e-5) return null;
    const qp = { x: c.x - a.x, y: c.y - a.y };
    const t = (qp.x * s.y - qp.y * s.x) / denom;
    const u = (qp.x * r.y - qp.y * r.x) / denom;
    if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
      return { x: a.x + t * r.x, y: a.y + t * r.y };
    }
    return null;
  }

  // Extract snap targets (vertices, intersections, midpoints, circle centers, edges) from existing objects
  function collectSnapTargets(objects) {
    const vertices = [];
    const midpoints = [];
    const segments = [];
    for (const obj of objects) {
      if (obj.type === 'line' || obj.type === 'arrow') {
        vertices.push(obj.p1, obj.p2);
        midpoints.push({ x: (obj.p1.x + obj.p2.x) / 2, y: (obj.p1.y + obj.p2.y) / 2 });
        segments.push([obj.p1, obj.p2]);
      } else if (obj.type === 'polygon' || obj.type === 'polyline') {
        const pts = obj.points;
        for (let i = 0; i < pts.length; i++) {
          vertices.push(pts[i]);
          const next = i + 1 < pts.length ? pts[i + 1] : (obj.type === 'polygon' ? pts[0] : null);
          if (next) {
            midpoints.push({ x: (pts[i].x + next.x) / 2, y: (pts[i].y + next.y) / 2 });
            segments.push([pts[i], next]);
          }
        }
      } else if (obj.type === 'circle' || obj.type === 'ellipse') {
        vertices.push({ x: obj.cx, y: obj.cy });
      }
    }
    // Add line intersections (e.g. coordinate origin O between Ox and Oy) as high-priority snap vertices
    const maxSegs = Math.min(segments.length, 40);
    for (let i = 0; i < maxSegs; i++) {
      for (let j = i + 1; j < maxSegs; j++) {
        const inter = segIntersection(segments[i][0], segments[i][1], segments[j][0], segments[j][1]);
        if (inter) vertices.push(inter);
      }
    }
    return { vertices, midpoints, segments };
  }

  function snapPoint(p, targets, vRadius = 18, mRadius = 14, eRadius = 11) {
    let best = null, bestD = Infinity;
    for (const v of targets.vertices) {
      const d = dist(p, v);
      if (d < vRadius && d < bestD) { bestD = d; best = { x: v.x, y: v.y, kind: 'vertex' }; }
    }
    if (best) return best;
    for (const m of targets.midpoints) {
      const d = dist(p, m);
      if (d < mRadius && d < bestD) { bestD = d; best = { x: m.x, y: m.y, kind: 'midpoint' }; }
    }
    if (best) return best;
    for (const [a, b] of targets.segments) {
      const res = pointToSegmentDist(p, a, b);
      if (res.d < eRadius && res.d < bestD) { bestD = res.d; best = { x: res.proj.x, y: res.proj.y, kind: 'edge' }; }
    }
    return best || { x: p.x, y: p.y, kind: 'none' };
  }

  // Merge vertices that are very close in a closed polygon
  function cleanClosedPolygon(pts, minEdge) {
    let verts = pts.slice();
    if (verts.length > 2 && dist(verts[0], verts[verts.length - 1]) < minEdge * 1.35) {
      verts[0] = {
        x: (verts[0].x + verts[verts.length - 1].x) / 2,
        y: (verts[0].y + verts[verts.length - 1].y) / 2
      };
      verts.pop();
    }
    let changed = true;
    while (changed && verts.length > 3) {
      changed = false;
      for (let i = 0; i < verts.length; i++) {
        const prev = verts[(i - 1 + verts.length) % verts.length];
        const curr = verts[i];
        const next = verts[(i + 1) % verts.length];
        const ang = angleBetween(prev, curr, next);
        if (ang > 158 || dist(curr, next) < minEdge) {
          verts.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    return verts;
  }

  function refineTriangle(verts) {
    const pts = verts.map(p => ({ x: p.x, y: p.y }));
    // 1. Snap nearly horizontal/vertical longest/bottom edge
    let bestEdge = -1, bestDev = 7;
    for (let i = 0; i < 3; i++) {
      const a = pts[i], b = pts[(i + 1) % 3];
      const ang = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) / DEG);
      const devH = Math.min(ang, Math.abs(180 - ang));
      const devV = Math.abs(90 - ang);
      if (devH < bestDev) { bestDev = devH; bestEdge = i; }
      else if (devV < bestDev) { bestDev = devV; bestEdge = i; }
    }
    if (bestEdge >= 0) {
      const i = bestEdge, j = (i + 1) % 3;
      const a = pts[i], b = pts[j];
      const ang = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) / DEG);
      if (Math.min(ang, Math.abs(180 - ang)) < 7) {
        const avgY = (a.y + b.y) / 2;
        pts[i].y = avgY; pts[j].y = avgY;
      } else if (Math.abs(90 - ang) < 7) {
        const avgX = (a.x + b.x) / 2;
        pts[i].x = avgX; pts[j].x = avgX;
      }
    }

    // 2. Check if any angle is close to 90° (right triangle)
    let rightIdx = -1, rightDiff = 7.5;
    for (let i = 0; i < 3; i++) {
      const a = pts[(i + 2) % 3], b = pts[i], c = pts[(i + 1) % 3];
      const diff = Math.abs(angleBetween(a, b, c) - 90);
      if (diff < rightDiff) { rightDiff = diff; rightIdx = i; }
    }
    if (rightIdx >= 0) {
      // Project one leg perpendicular to the other from right vertex B
      const b = pts[rightIdx];
      const a = pts[(rightIdx + 2) % 3];
      const c = pts[(rightIdx + 1) % 3];
      const ux = a.x - b.x, uy = a.y - b.y;
      const uLen = Math.hypot(ux, uy);
      const cLen = dist(b, c);
      if (uLen > 5 && cLen > 5) {
        // Choose perpendicular direction closest to B->C
        const n1 = { x: -uy / uLen, y: ux / uLen };
        const n2 = { x: uy / uLen, y: -ux / uLen };
        const vx = c.x - b.x, vy = c.y - b.y;
        const dot1 = n1.x * vx + n1.y * vy;
        const n = dot1 >= 0 ? n1 : n2;
        pts[(rightIdx + 1) % 3] = { x: b.x + n.x * cLen, y: b.y + n.y * cLen };
      }
      return { points: pts, label: 'Tam giác vuông' };
    }

    // 3. Check equilateral / isosceles gentle snap
    const d01 = dist(pts[0], pts[1]), d12 = dist(pts[1], pts[2]), d20 = dist(pts[2], pts[0]);
    const avg = (d01 + d12 + d20) / 3;
    if (Math.abs(d01 - avg) / avg < 0.08 && Math.abs(d12 - avg) / avg < 0.08 && Math.abs(d20 - avg) / avg < 0.08) {
      // Snap equilateral keeping base horizontal if near horizontal
      const baseA = pts[0], baseB = pts[1], apex = pts[2];
      const baseLen = dist(baseA, baseB);
      const mid = { x: (baseA.x + baseB.x) / 2, y: (baseA.y + baseB.y) / 2 };
      const ux = (baseB.x - baseA.x) / baseLen, uy = (baseB.y - baseA.y) / baseLen;
      const nx = -uy, ny = ux;
      const side = (apex.x - mid.x) * nx + (apex.y - mid.y) * ny >= 0 ? 1 : -1;
      const h = baseLen * Math.sqrt(3) / 2;
      pts[2] = { x: mid.x + side * nx * h, y: mid.y + side * ny * h };
      return { points: pts, label: 'Tam giác đều' };
    }

    // Check isosceles (2 sides within 6%)
    const pairs = [[0, 1, 2], [1, 2, 0], [2, 0, 1]]; // [apex, b1, b2]
    for (const [ap, b1, b2] of pairs) {
      const s1 = dist(pts[ap], pts[b1]), s2 = dist(pts[ap], pts[b2]);
      if (Math.abs(s1 - s2) / Math.max(s1, s2) < 0.065) {
        const baseLen = dist(pts[b1], pts[b2]);
        if (baseLen > 5) {
          const mid = { x: (pts[b1].x + pts[b2].x) / 2, y: (pts[b1].y + pts[b2].y) / 2 };
          const ux = (pts[b2].x - pts[b1].x) / baseLen, uy = (pts[b2].y - pts[b1].y) / baseLen;
          const nx = -uy, ny = ux;
          const projH = (pts[ap].x - mid.x) * nx + (pts[ap].y - mid.y) * ny;
          pts[ap] = { x: mid.x + nx * projH, y: mid.y + ny * projH };
          return { points: pts, label: 'Tam giác cân' };
        }
      }
    }

    return { points: pts, label: 'Tam giác' };
  }

  function refineQuad(verts) {
    const pts = verts.map(p => ({ x: p.x, y: p.y }));
    const angles = [0, 1, 2, 3].map(i => angleBetween(pts[(i + 3) % 4], pts[i], pts[(i + 1) % 4]));
    const rightCount = angles.filter(a => Math.abs(a - 90) < 13).length;

    // Axis-aligned rectangle / square check
    if (rightCount >= 3) {
      const b = bbox(pts);
      // Determine dominant rotation of edge 0->1
      const ang0 = segAngle(pts[0], pts[1]) / DEG;
      const nearAxis = [0, 90, 180, -90, -180].some(t => Math.abs(ang0 - t) < 12);
      if (nearAxis) {
        const ratio = Math.max(b.w, b.h) / Math.max(1, Math.min(b.w, b.h));
        if (ratio < 1.14) {
          const side = (b.w + b.h) / 2;
          const half = side / 2;
          return {
            points: [
              { x: b.cx - half, y: b.cy - half },
              { x: b.cx + half, y: b.cy - half },
              { x: b.cx + half, y: b.cy + half },
              { x: b.cx - half, y: b.cy + half }
            ],
            label: 'Hình vuông'
          };
        }
        return {
          points: [
            { x: b.minX, y: b.minY },
            { x: b.maxX, y: b.minY },
            { x: b.maxX, y: b.maxY },
            { x: b.minX, y: b.maxY }
          ],
          label: 'Hình chữ nhật'
        };
      }
    }

    // Check parallelogram (opposite edges roughly parallel and equal)
    const v01 = { x: pts[1].x - pts[0].x, y: pts[1].y - pts[0].y };
    const v32 = { x: pts[2].x - pts[3].x, y: pts[2].y - pts[3].y };
    const v12 = { x: pts[2].x - pts[1].x, y: pts[2].y - pts[1].y };
    const v03 = { x: pts[3].x - pts[0].x, y: pts[3].y - pts[0].y };

    function vecParallelDeg(u, v) {
      const mu = Math.hypot(u.x, u.y), mv = Math.hypot(v.x, v.y);
      if (mu < 1 || mv < 1) return 90;
      const cos = Math.min(1, Math.abs(u.x * v.x + u.y * v.y) / (mu * mv));
      return Math.acos(cos) / DEG;
    }

    const par02 = vecParallelDeg(v01, v32) < 10;
    const par13 = vecParallelDeg(v12, v03) < 10;
    if (par02 && par13) {
      // Snap edge 0->1 horizontal if close
      const angH = Math.abs(Math.atan2(v01.y, v01.x) / DEG);
      if (Math.min(angH, Math.abs(180 - angH)) < 8) {
        const y0 = (pts[0].y + pts[1].y) / 2;
        pts[0].y = y0; pts[1].y = y0;
      }
      // Make p2 = p3 + (p1 - p0)
      pts[2] = { x: pts[3].x + (pts[1].x - pts[0].x), y: pts[3].y + (pts[1].y - pts[0].y) };
      return { points: pts, label: 'Hình bình hành' };
    }

    // Trapezoid (1 pair parallel)
    if (par02) {
      const angH = Math.abs(Math.atan2(v01.y, v01.x) / DEG);
      if (Math.min(angH, Math.abs(180 - angH)) < 8) {
        const yTop = (pts[0].y + pts[1].y) / 2;
        const yBot = (pts[2].y + pts[3].y) / 2;
        pts[0].y = yTop; pts[1].y = yTop;
        pts[2].y = yBot; pts[3].y = yBot;
      }
      return { points: pts, label: 'Hình thang' };
    }
    if (par13) {
      const angH = Math.abs(Math.atan2(v12.y, v12.x) / DEG);
      if (Math.min(angH, Math.abs(180 - angH)) < 8) {
        const yA = (pts[1].y + pts[2].y) / 2;
        const yB = (pts[0].y + pts[3].y) / 2;
        pts[1].y = yA; pts[2].y = yA;
        pts[0].y = yB; pts[3].y = yB;
      }
      return { points: pts, label: 'Hình thang' };
    }

    return { points: pts, label: 'Tứ giác' };
  }

  /**
   * Main recognizer: converts a raw pointer stroke into a clean mathematical shape
   * OR leaves it as smooth freehand ink if it looks like handwriting / symbol.
   */
  function recognizeStroke(rawPts, style, existingObjects, autoShapeEnabled) {
    const base = {
      id: 'obj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      color: style.color,
      width: style.width,
      dashed: !!style.dashed,
      arrow: style.arrow || 'none',
      rawPoints: rawPts.map(p => ({ x: p.x, y: p.y }))
    };

    if (!autoShapeEnabled || rawPts.length < 2) {
      return { ...base, type: 'freehand', points: simplifyFreehand(rawPts), label: 'Nét viết tay' };
    }

    const box = bbox(rawPts);
    const len = pathLength(rawPts);

    // Very small strokes are almost always handwriting, dots, letters, accents, tick marks -> KEEP FREEHAND!
    if (box.diag < 32 && len < 55) {
      return { ...base, type: 'freehand', points: simplifyFreehand(rawPts), label: 'Ký hiệu / chữ viết tay' };
    }

    const targets = collectSnapTargets(existingObjects);
    const start = rawPts[0], end = rawPts[rawPts.length - 1];
    const endDist = dist(start, end);
    const isClosed = endDist < Math.max(26, box.diag * 0.24) && len > box.diag * 2.1;

    // 1. STRAIGHT LINE check (open stroke)
    if (!isClosed) {
      let maxDev = 0;
      for (const p of rawPts) {
        const d = pointToSegmentDist(p, start, end).d;
        if (d > maxDev) maxDev = d;
      }
      const straightness = maxDev / Math.max(1, endDist);
      const lengthRatio = len / Math.max(1, endDist);
      if (endDist >= 30 && straightness < 0.075 && lengthRatio < 1.12) {
        let s1 = snapPoint(start, targets);
        let s2 = snapPoint(end, targets);
        let p1 = { x: s1.x, y: s1.y }, p2 = { x: s2.x, y: s2.y };
        // Snap axis only if at least one end didn't snap to a fixed geometry point
        if (s1.kind === 'none' || s2.kind === 'none') {
          if (s1.kind === 'none' && s2.kind !== 'none') {
            const [q2, q1] = snapAxisLine(p2, p1, 6.5);
            p1 = q1; p2 = q2;
          } else {
            [p1, p2] = snapAxisLine(p1, p2, 6.5);
          }
        }
        const arrowMode = style.arrow || 'none';
        const lbl = arrowMode === 'both' ? 'Mũi tên 2 đầu' : (arrowMode === 'end' ? 'Trục / Mũi tên' : 'Đoạn thẳng');
        return { ...base, type: 'line', p1, p2, arrow: arrowMode, label: lbl };
      }

      // 2. Open 2-segment stroke: Single-stroke Arrow OR Right-angle symbol OR Angle
      const simpOpen = rdp(rawPts, Math.max(6, box.diag * 0.06));
      if (simpOpen.length === 3) {
        const ang = angleBetween(simpOpen[0], simpOpen[1], simpOpen[2]);
        const l1 = dist(simpOpen[0], simpOpen[1]);
        const l2 = dist(simpOpen[1], simpOpen[2]);

        // 2a. Single-stroke Arrow (long straight shaft + short acute hook at tip, e.g. quick axis draw)
        if (l1 >= 50 && l2 >= 10 && l2 <= Math.min(42, l1 * 0.36) && ang >= 10 && ang <= 62) {
          let tipIdx = 0, minTipD = Infinity;
          for (let i = 0; i < rawPts.length; i++) {
            const d = dist(rawPts[i], simpOpen[1]);
            if (d < minTipD) { minTipD = d; tipIdx = i; }
          }
          let maxShaftDev = 0;
          for (let i = 0; i <= tipIdx; i++) {
            const d = pointToSegmentDist(rawPts[i], simpOpen[0], simpOpen[1]).d;
            if (d > maxShaftDev) maxShaftDev = d;
          }
          if (maxShaftDev / l1 < 0.08) {
            let s1 = snapPoint(simpOpen[0], targets);
            let s2 = snapPoint(simpOpen[1], targets);
            let p1 = { x: s1.x, y: s1.y }, p2 = { x: s2.x, y: s2.y };
            if (s1.kind === 'none' || s2.kind === 'none') {
              [p1, p2] = snapAxisLine(p1, p2, 7.5);
            }
            return { ...base, type: 'line', p1, p2, arrow: 'end', label: 'Trục / Mũi tên' };
          }
        }
        // Small L-mark (~90 deg) -> crisp right-angle symbol
        if (box.diag >= 16 && box.diag <= 62 && Math.abs(ang - 90) <= 22 && Math.min(l1, l2) / Math.max(l1, l2) > 0.45) {
          const [a, b] = snapAxisLine(simpOpen[1], simpOpen[0], 12);
          const u1x = b.x - a.x, u1y = b.y - a.y;
          const m = (l1 + l2) / 2;
          const len1 = Math.hypot(u1x, u1y) || 1;
          const d1 = { x: u1x / len1, y: u1y / len1 };
          const n1 = { x: -d1.y, y: d1.x };
          const n2 = { x: d1.y, y: -d1.x };
          const v2 = { x: simpOpen[2].x - simpOpen[1].x, y: simpOpen[2].y - simpOpen[1].y };
          const d2 = (n1.x * v2.x + n1.y * v2.y) >= 0 ? n1 : n2;
          const corner = simpOpen[1];
          const pA = { x: corner.x + d1.x * m, y: corner.y + d1.y * m };
          const pC = { x: corner.x + d2.x * m, y: corner.y + d2.y * m };
          return { ...base, type: 'polyline', points: [pA, corner, pC], label: 'Ký hiệu góc vuông' };
        }
        // Larger crisp angle (>= 55px) with two straight rays
        if (box.diag > 62 && ang >= 18 && ang <= 160 && Math.min(l1, l2) >= 28) {
          // Verify both segments are fairly straight
          let maxD = 0;
          for (const p of rawPts) {
            const d = Math.min(
              pointToSegmentDist(p, simpOpen[0], simpOpen[1]).d,
              pointToSegmentDist(p, simpOpen[1], simpOpen[2]).d
            );
            if (d > maxD) maxD = d;
          }
          if (maxD / box.diag < 0.065) {
            const sp0 = snapPoint(simpOpen[0], targets);
            const sp1 = snapPoint(simpOpen[1], targets);
            const sp2 = snapPoint(simpOpen[2], targets);
            return {
              ...base,
              type: 'polyline',
              points: [{ x: sp0.x, y: sp0.y }, { x: sp1.x, y: sp1.y }, { x: sp2.x, y: sp2.y }],
              label: 'Đường gấp khúc / Góc'
            };
          }
        }
      }

      // Otherwise keep as smooth freehand handwriting!
      return { ...base, type: 'freehand', points: simplifyFreehand(rawPts), label: 'Nét viết tay' };
    }

    // ==================== CLOSED SHAPES ====================
    // 3. CIRCLE / ELLIPSE test first
    const rs = resample(rawPts, 5);
    let sumX = 0, sumY = 0;
    for (const p of rs) { sumX += p.x; sumY += p.y; }
    const cx = sumX / rs.length, cy = sumY / rs.length;
    const rx = box.w / 2, ry = box.h / 2;
    const aspect = Math.max(rx, ry) / Math.max(1, Math.min(rx, ry));

    // Normalized ellipse radial error
    let normErrSum = 0;
    for (const p of rs) {
      const nx = (p.x - box.cx) / Math.max(1, rx);
      const ny = (p.y - box.cy) / Math.max(1, ry);
      const rNorm = Math.hypot(nx, ny);
      normErrSum += Math.abs(rNorm - 1);
    }
    const meanEllipseErr = normErrSum / rs.length;

    // Also compute polygon fit to distinguish circle from square/triangle
    const eps = Math.max(8, box.diag * 0.055);
    let polyVerts = cleanClosedPolygon(rdp(rs, eps), Math.max(14, box.diag * 0.1));

    // Check polygonal deviation
    function polyMaxError(points, verts) {
      let sum = 0;
      for (const p of points) {
        let best = Infinity;
        for (let i = 0; i < verts.length; i++) {
          const d = pointToSegmentDist(p, verts[i], verts[(i + 1) % verts.length]).d;
          if (d < best) best = d;
        }
        sum += best;
      }
      return sum / points.length / Math.max(1, box.diag);
    }

    const polyErr = polyVerts.length >= 3 ? polyMaxError(rs, polyVerts) : 1;

    // If ellipse fits significantly well and polygon has >= 5 vertices OR ellipse error beats triangle/quad error
    const isCircleLike = meanEllipseErr < 0.145 && (polyVerts.length >= 5 || (polyVerts.length === 4 && meanEllipseErr < 0.095 && polyErr > 0.032));
    if (isCircleLike && box.diag >= 36) {
      if (aspect < 1.32) {
        const r = (rx + ry) / 2;
        const cSnap = snapPoint({ x: box.cx, y: box.cy }, targets, 14, 10, 0);
        return { ...base, type: 'circle', cx: cSnap.x, cy: cSnap.y, r, label: 'Đường tròn' };
      } else {
        return { ...base, type: 'ellipse', cx: box.cx, cy: box.cy, rx, ry, label: 'Hình elip (đáy hình không gian)' };
      }
    }

    // 4. POLYGONS (Triangle, Quad, Pentagon, Hexagon)
    if (polyVerts.length === 3 && polyErr < 0.055) {
      const snapped = polyVerts.map(v => {
        const s = snapPoint(v, targets);
        return { x: s.x, y: s.y };
      });
      const refined = refineTriangle(snapped);
      return { ...base, type: 'polygon', points: refined.points, label: refined.label };
    }

    if (polyVerts.length === 4 && polyErr < 0.055) {
      const snapped = polyVerts.map(v => {
        const s = snapPoint(v, targets);
        return { x: s.x, y: s.y };
      });
      const refined = refineQuad(snapped);
      return { ...base, type: 'polygon', points: refined.points, label: refined.label };
    }

    if ((polyVerts.length === 5 || polyVerts.length === 6) && polyErr < 0.045) {
      const snapped = polyVerts.map(v => {
        const s = snapPoint(v, targets);
        return { x: s.x, y: s.y };
      });
      return {
        ...base,
        type: 'polygon',
        points: snapped,
        label: polyVerts.length === 5 ? 'Ngũ giác' : 'Lục giác'
      };
    }

    // Fallback: keep faithful smooth freehand
    return { ...base, type: 'freehand', points: simplifyFreehand(rawPts), label: 'Nét viết tay' };
  }

  function simplifyFreehand(pts) {
    if (pts.length <= 3) return pts.map(p => ({ x: p.x, y: p.y }));
    return rdp(pts, 1.2);
  }

  function hitTest(obj, p, tol = 14) {
    if (obj.type === 'line' || obj.type === 'arrow') {
      return pointToSegmentDist(p, obj.p1, obj.p2).d <= tol;
    }
    if (obj.type === 'polygon' || obj.type === 'polyline') {
      const pts = obj.points;
      const count = obj.type === 'polygon' ? pts.length : pts.length - 1;
      for (let i = 0; i < count; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (pointToSegmentDist(p, a, b).d <= tol) return true;
      }
      return false;
    }
    if (obj.type === 'circle') {
      const d = dist(p, { x: obj.cx, y: obj.cy });
      return Math.abs(d - obj.r) <= tol || d <= tol;
    }
    if (obj.type === 'ellipse') {
      const nx = (p.x - obj.cx) / Math.max(1, obj.rx);
      const ny = (p.y - obj.cy) / Math.max(1, obj.ry);
      const rNorm = Math.hypot(nx, ny);
      return Math.abs(rNorm - 1) * Math.min(obj.rx, obj.ry) <= tol;
    }
    if (obj.type === 'freehand') {
      for (let i = 1; i < obj.points.length; i++) {
        if (pointToSegmentDist(p, obj.points[i - 1], obj.points[i]).d <= tol) return true;
      }
      return obj.points.length === 1 && dist(p, obj.points[0]) <= tol;
    }
    if (obj.type === 'svgOverlay' || obj.type === 'mathText') {
      return p.x >= obj.x && p.x <= obj.x + obj.w && p.y >= obj.y && p.y <= obj.y + obj.h;
    }
    return false;
  }

  function getHandles(obj) {
    if (obj.type === 'line' || obj.type === 'arrow') return [obj.p1, obj.p2];
    if (obj.type === 'polygon' || obj.type === 'polyline') return obj.points;
    if (obj.type === 'circle') return [{ x: obj.cx, y: obj.cy }, { x: obj.cx + obj.r, y: obj.cy }];
    if (obj.type === 'ellipse') return [{ x: obj.cx, y: obj.cy }, { x: obj.cx + obj.rx, y: obj.cy }, { x: obj.cx, y: obj.cy + obj.ry }];
    return [];
  }

  function moveObject(obj, dx, dy) {
    if (obj.type === 'line' || obj.type === 'arrow') {
      obj.p1.x += dx; obj.p1.y += dy;
      obj.p2.x += dx; obj.p2.y += dy;
    } else if (obj.type === 'polygon' || obj.type === 'polyline' || obj.type === 'freehand') {
      for (const pt of obj.points) { pt.x += dx; pt.y += dy; }
    } else if (obj.type === 'circle' || obj.type === 'ellipse') {
      obj.cx += dx; obj.cy += dy;
    } else if (obj.type === 'svgOverlay' || obj.type === 'mathText') {
      obj.x += dx; obj.y += dy;
    }
  }

  function moveHandle(obj, idx, x, y, otherObjects) {
    const targets = collectSnapTargets(otherObjects);
    const s = snapPoint({ x, y }, targets, 15, 11, 9);
    if (obj.type === 'line' || obj.type === 'arrow') {
      if (idx === 0) { obj.p1.x = s.x; obj.p1.y = s.y; }
      else { obj.p2.x = s.x; obj.p2.y = s.y; }
    } else if (obj.type === 'polygon' || obj.type === 'polyline') {
      obj.points[idx].x = s.x; obj.points[idx].y = s.y;
    } else if (obj.type === 'circle') {
      if (idx === 0) { obj.cx = s.x; obj.cy = s.y; }
      else { obj.r = Math.max(10, dist({ x: obj.cx, y: obj.cy }, { x, y })); }
    } else if (obj.type === 'ellipse') {
      if (idx === 0) { obj.cx = s.x; obj.cy = s.y; }
      else if (idx === 1) { obj.rx = Math.max(10, Math.abs(x - obj.cx)); }
      else { obj.ry = Math.max(10, Math.abs(y - obj.cy)); }
    }
  }

  return {
    recognizeStroke,
    hitTest,
    getHandles,
    moveObject,
    moveHandle,
    bbox,
    dist
  };
})();
