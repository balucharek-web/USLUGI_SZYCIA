import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Hexagon,
  ImagePlus,
  Magnet,
  Minus,
  Pencil,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';

export type SketchTool = 'shape' | 'line' | 'rect' | 'circle' | 'pen' | 'text';

type SketchPoint = { x: number; y: number };

type SketchOp =
  | { kind: 'pen'; points: SketchPoint[] }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'rect'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'circle'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'polygon'; points: SketchPoint[]; closed: boolean }
  | { kind: 'text'; x: number; y: number; text: string };

interface CustomSketchPadProps {
  /** Restored image from a saved project (photo or previously rendered sketch) */
  restoredImageUrl: string | null;
  /** Incrementing key to force a clean reset (e.g. when user clicks Wyczyść) */
  resetToken: number;
  /** Emits a crisp rasterized data URL whenever the sketch/photo changes, or null when empty */
  onChangeImage: (dataUrl: string | null) => void;
}

const CANVAS_W = 840;
const CANVAS_H = 640;
const GRID_STEP = 20;
const CLOSE_SNAP_RADIUS = 24;

function snapToGridPoint(pt: SketchPoint): SketchPoint {
  return {
    x: Math.max(0, Math.min(CANVAS_W, Math.round(pt.x / GRID_STEP) * GRID_STEP)),
    y: Math.max(0, Math.min(CANVAS_H, Math.round(pt.y / GRID_STEP) * GRID_STEP)),
  };
}

/** Gently aligns nearly-horizontal/vertical lines when freehand snapping is off */
function alignLineAngle(start: SketchPoint, end: SketchPoint, force45 = false): SketchPoint {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return end;
  const angle = Math.atan2(dy, dx);
  const step = Math.PI / 4; // 45 degrees
  const nearest = Math.round(angle / step) * step;
  const diff = Math.abs(angle - nearest);
  // Snap within ~4.5 degrees automatically, or always when Shift is held
  if (force45 || diff < 0.08) {
    return {
      x: Math.max(0, Math.min(CANVAS_W, start.x + Math.cos(nearest) * dist)),
      y: Math.max(0, Math.min(CANVAS_H, start.y + Math.sin(nearest) * dist)),
    };
  }
  return end;
}

function drawBlueprintGrid(ctx: CanvasRenderingContext2D, emphasizeIntersections: boolean) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Subtle minor grid (20px)
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = GRID_STEP; x < CANVAS_W; x += GRID_STEP) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, CANVAS_H);
  }
  for (let y = GRID_STEP; y < CANVAS_H; y += GRID_STEP) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(CANVAS_W, y + 0.5);
  }
  ctx.stroke();

  // Major grid lines (100px)
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  for (let x = 100; x < CANVAS_W; x += 100) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, CANVAS_H);
  }
  for (let y = 100; y < CANVAS_H; y += 100) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(CANVAS_W, y + 0.5);
  }
  ctx.stroke();

  // Subtle corner dots at major grid intersections when snap-to-grid is enabled (screen only)
  if (emphasizeIntersections) {
    ctx.fillStyle = '#cbd5e1';
    for (let x = 100; x < CANVAS_W; x += 100) {
      for (let y = 100; y < CANVAS_H; y += 100) {
        ctx.fillRect(x - 1, y - 1, 2.5, 2.5);
      }
    }
  }
  ctx.restore();
}

function drawSketchOp(ctx: CanvasRenderingContext2D, op: SketchOp, hasBgPhoto: boolean) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (op.kind === 'pen') {
    if (op.points.length === 0) {
      ctx.restore();
      return;
    }
    if (hasBgPhoto) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(op.points[0].x, op.points[0].y);
      for (let i = 1; i < op.points.length; i++) {
        ctx.lineTo(op.points[i].x, op.points[i].y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(op.points[0].x, op.points[0].y);
    if (op.points.length === 1) {
      ctx.lineTo(op.points[0].x + 0.5, op.points[0].y + 0.5);
    } else {
      for (let i = 1; i < op.points.length; i++) {
        ctx.lineTo(op.points[i].x, op.points[i].y);
      }
    }
    ctx.stroke();
  } else if (op.kind === 'line') {
    if (hasBgPhoto) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y1);
      ctx.lineTo(op.x2, op.y2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(op.x1, op.y1);
    ctx.lineTo(op.x2, op.y2);
    ctx.stroke();
  } else if (op.kind === 'rect') {
    const x = Math.min(op.x1, op.x2);
    const y = Math.min(op.y1, op.y2);
    const w = Math.abs(op.x2 - op.x1);
    const h = Math.abs(op.y2 - op.y1);
    if (hasBgPhoto) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 6.5;
      ctx.strokeRect(x, y, w, h);
    } else {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
      ctx.fillRect(x, y, w, h);
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
  } else if (op.kind === 'circle') {
    const cx = (op.x1 + op.x2) / 2;
    const cy = (op.y1 + op.y2) / 2;
    const rx = Math.abs(op.x2 - op.x1) / 2;
    const ry = Math.abs(op.y2 - op.y1) / 2;
    if (rx >= 1 && ry >= 1) {
      if (hasBgPhoto) {
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (op.kind === 'polygon') {
    if (op.points.length < 2) {
      ctx.restore();
      return;
    }
    const buildPath = () => {
      ctx.beginPath();
      ctx.moveTo(op.points[0].x, op.points[0].y);
      for (let i = 1; i < op.points.length; i++) {
        ctx.lineTo(op.points[i].x, op.points[i].y);
      }
      if (op.closed) ctx.closePath();
    };

    if (op.closed && !hasBgPhoto) {
      buildPath();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.6)';
      ctx.fill();
    }
    if (hasBgPhoto) {
      buildPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 6.5;
      ctx.stroke();
    }
    buildPath();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (op.kind === 'text') {
    ctx.font = '700 22px "DM Sans", ui-sans-serif, system-ui, sans-serif';
    const metrics = ctx.measureText(op.text);
    const padX = 8;
    const boxW = metrics.width + padX * 2;
    const boxH = 30;
    const boxX = Math.max(4, Math.min(CANVAS_W - boxW - 4, op.x - padX));
    const boxY = Math.max(4, Math.min(CANVAS_H - boxH - 4, op.y - 22));

    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'middle';
    ctx.fillText(op.text, boxX + padX, boxY + boxH / 2 + 1);
  }

  ctx.restore();
}

function drawInteractiveGuides(
  ctx: CanvasRenderingContext2D,
  shapePoints: SketchPoint[],
  initialAnchorPt: SketchPoint | null,
  hoverPt: SketchPoint | null,
  showSnapDot: boolean,
  isHoveringCloseTarget: boolean
) {
  ctx.save();

  const effectivePoints =
    shapePoints.length > 0 ? shapePoints : initialAnchorPt ? [initialAnchorPt] : [];

  // In-progress click-by-click or touch-dragged shape
  if (effectivePoints.length > 0) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (effectivePoints.length >= 2) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(effectivePoints[0].x, effectivePoints[0].y);
      for (let i = 1; i < effectivePoints.length; i++) {
        ctx.lineTo(effectivePoints[i].x, effectivePoints[i].y);
      }
      ctx.stroke();
    }

    // Rubber-band preview segment from last placed corner to active pointer/finger
    if (hoverPt) {
      const last = effectivePoints[effectivePoints.length - 1];
      const target = isHoveringCloseTarget ? effectivePoints[0] : hoverPt;
      if (Math.hypot(target.x - last.x, target.y - last.y) >= 3) {
        ctx.save();
        ctx.strokeStyle = isHoveringCloseTarget ? '#059669' : '#475569';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw placed vertices
    effectivePoints.forEach((pt, idx) => {
      const isStart = idx === 0;
      const highlightClose = isStart && effectivePoints.length >= 3 && isHoveringCloseTarget;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isStart ? (highlightClose ? 9.5 : 6.5) : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = isStart ? (highlightClose ? '#059669' : '#ecfdf5') : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = isStart ? '#059669' : '#0f172a';
      ctx.lineWidth = isStart ? 2.5 : 2;
      ctx.stroke();
    });
  }

  // Live snapped grid-point crosshair under cursor / active touch
  if (hoverPt && showSnapDot && !isHoveringCloseTarget) {
    ctx.strokeStyle = 'rgba(5, 150, 105, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(hoverPt.x - 10, hoverPt.y);
    ctx.lineTo(hoverPt.x + 10, hoverPt.y);
    ctx.moveTo(hoverPt.x, hoverPt.y - 10);
    ctx.lineTo(hoverPt.x, hoverPt.y + 10);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hoverPt.x, hoverPt.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#059669';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  ctx.restore();
}

export function CustomSketchPad({
  restoredImageUrl,
  resetToken,
  onChangeImage,
}: CustomSketchPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tool, setTool] = useState<SketchTool>('shape');
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [ops, setOps] = useState<SketchOp[]>([]);
  const [activeDraftOp, setActiveDraftOp] = useState<SketchOp | null>(null);
  const [draftShapePoints, setDraftShapePoints] = useState<SketchPoint[]>([]);
  const [shapeInitialAnchor, setShapeInitialAnchor] = useState<SketchPoint | null>(null);
  const [hoverPt, setHoverPt] = useState<SketchPoint | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [pendingTextPt, setPendingTextPt] = useState<SketchPoint | null>(null);
  const [pendingTextValue, setPendingTextValue] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);

  const isDrawingRef = useRef(false);
  const draftOpRef = useRef<SketchOp | null>(null);
  const isPlacingShapePtRef = useRef(false);
  const shapeInitialAnchorRef = useRef<SketchPoint | null>(null);
  const lastShapePointerPtRef = useRef<SketchPoint | null>(null);

  // Sync reset token
  useEffect(() => {
    setOps([]);
    setActiveDraftOp(null);
    setDraftShapePoints([]);
    setShapeInitialAnchor(null);
    shapeInitialAnchorRef.current = null;
    isPlacingShapePtRef.current = false;
    setHoverPt(null);
    setBgImage(null);
    setHasPhoto(false);
    setPendingTextPt(null);
    setPendingTextValue('');
    setPhotoError(null);
  }, [resetToken]);

  // Load restored image from saved project
  useEffect(() => {
    if (!restoredImageUrl) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setBgImage(img);
      setHasPhoto(true);
      setOps([]);
      setActiveDraftOp(null);
      setDraftShapePoints([]);
      setShapeInitialAnchor(null);
      shapeInitialAnchorRef.current = null;
    };
    img.src = restoredImageUrl;
    return () => {
      cancelled = true;
    };
  }, [restoredImageUrl]);

  const isHoveringCloseTarget =
    tool === 'shape' &&
    draftShapePoints.length >= 3 &&
    hoverPt !== null &&
    Math.hypot(hoverPt.x - draftShapePoints[0].x, hoverPt.y - draftShapePoints[0].y) <=
      CLOSE_SNAP_RADIUS;

  const redrawCanvas = useCallback(
    (
      currentOps: SketchOp[],
      draft: SketchOp | null,
      img: HTMLImageElement | null,
      options?: {
        forExport?: boolean;
        shapePoints?: SketchPoint[];
        initialAnchor?: SketchPoint | null;
        cursorPt?: SketchPoint | null;
        snapActive?: boolean;
        closeHighlight?: boolean;
      }
    ) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const forExport = options?.forExport ?? false;
      const snapActive = options?.snapActive ?? false;

      drawBlueprintGrid(ctx, !forExport && snapActive && !img);

      if (img) {
        const pad = 12;
        const maxW = CANVAS_W - pad * 2;
        const maxH = CANVAS_H - pad * 2;
        const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        const drawX = (CANVAS_W - drawW) / 2;
        const drawY = (CANVAS_H - drawH) / 2;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      }

      const photoActive = Boolean(img);
      for (const op of currentOps) {
        drawSketchOp(ctx, op, photoActive);
      }
      if (draft) {
        drawSketchOp(ctx, draft, photoActive);
      }

      if (!forExport) {
        drawInteractiveGuides(
          ctx,
          options?.shapePoints ?? [],
          options?.initialAnchor ?? null,
          options?.cursorPt ?? null,
          snapActive,
          options?.closeHighlight ?? false
        );
      }
    },
    []
  );

  useEffect(() => {
    redrawCanvas(ops, activeDraftOp, bgImage, {
      forExport: false,
      shapePoints: draftShapePoints,
      initialAnchor: shapeInitialAnchor,
      cursorPt: hoverPt,
      snapActive: snapToGrid && tool !== 'pen',
      closeHighlight: isHoveringCloseTarget,
    });
  }, [
    ops,
    activeDraftOp,
    bgImage,
    draftShapePoints,
    shapeInitialAnchor,
    hoverPt,
    snapToGrid,
    tool,
    isHoveringCloseTarget,
    redrawCanvas,
  ]);

  // Emit rasterized image whenever committed ops or background photo change
  const emitCanvasSnapshot = useCallback(
    (nextOps: SketchOp[], nextBg: HTMLImageElement | null) => {
      if (nextOps.length === 0 && !nextBg) {
        onChangeImage(null);
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) return;
      redrawCanvas(nextOps, null, nextBg, { forExport: true });
      try {
        const dataUrl = nextBg
          ? canvas.toDataURL('image/jpeg', 0.72)
          : canvas.toDataURL('image/png');
        onChangeImage(dataUrl);
      } catch {
        onChangeImage(null);
      } finally {
        redrawCanvas(nextOps, null, nextBg, {
          forExport: false,
          shapePoints: [],
          initialAnchor: null,
          cursorPt: null,
          snapActive: snapToGrid && tool !== 'pen',
          closeHighlight: false,
        });
      }
    },
    [onChangeImage, redrawCanvas, snapToGrid, tool]
  );

  const commitDraftShape = useCallback(
    (closed: boolean) => {
      if (draftShapePoints.length < 2) {
        setDraftShapePoints([]);
        return;
      }
      const shouldClose = closed && draftShapePoints.length >= 3;
      const nextOps: SketchOp[] = [
        ...ops,
        { kind: 'polygon', points: draftShapePoints, closed: shouldClose },
      ];
      setOps(nextOps);
      setDraftShapePoints([]);
      emitCanvasSnapshot(nextOps, bgImage);
    },
    [draftShapePoints, ops, bgImage, emitCanvasSnapshot]
  );

  // Keyboard shortcuts while building a click-by-click shape
  useEffect(() => {
    if (draftShapePoints.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDraftShapePoints([]);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        commitDraftShape(draftShapePoints.length >= 3);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setDraftShapePoints((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draftShapePoints, commitDraftShape]);

  // Pixel-accurate mapping accounting for object-contain letterboxing/pillarboxing
  const getCanvasPoint = (
    e: React.PointerEvent<HTMLCanvasElement>,
    applySnap: boolean
  ): SketchPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };

    const canvasAspect = CANVAS_W / CANVAS_H;
    const boxAspect = rect.width / rect.height;
    let renderW = rect.width;
    let renderH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (boxAspect > canvasAspect) {
      renderH = rect.height;
      renderW = renderH * canvasAspect;
      offsetX = (rect.width - renderW) / 2;
    } else {
      renderW = rect.width;
      renderH = renderW / canvasAspect;
      offsetY = (rect.height - renderH) / 2;
    }

    const raw: SketchPoint = {
      x: Math.max(0, Math.min(CANVAS_W, ((e.clientX - rect.left - offsetX) / renderW) * CANVAS_W)),
      y: Math.max(0, Math.min(CANVAS_H, ((e.clientY - rect.top - offsetY) / renderH) * CANVAS_H)),
    };
    return applySnap ? snapToGridPoint(raw) : raw;
  };

  const resolveShapePoint = (
    e: React.PointerEvent<HTMLCanvasElement>,
    anchor: SketchPoint | null
  ): SketchPoint => {
    const rawPt = getCanvasPoint(e, snapToGrid);
    if (!snapToGrid && anchor) {
      return alignLineAngle(anchor, rawPt, e.shiftKey);
    }
    return rawPt;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const shouldSnap = snapToGrid && tool !== 'pen';
    const pt = getCanvasPoint(e, shouldSnap);

    if (tool === 'text') {
      setPendingTextPt(pt);
      setPendingTextValue('');
      return;
    }

    if (tool === 'shape') {
      setPendingTextPt(null);
      e.currentTarget.setPointerCapture(e.pointerId);
      isPlacingShapePtRef.current = true;

      if (draftShapePoints.length === 0) {
        // Record initial touch/click anchor: tap adds 1 point, drag adds a full first segment!
        shapeInitialAnchorRef.current = pt;
        setShapeInitialAnchor(pt);
        lastShapePointerPtRef.current = pt;
        setHoverPt(pt);
      } else {
        // Preview the new segment live while user moves/drags finger; commit exact spot on release!
        const anchor = draftShapePoints[draftShapePoints.length - 1];
        const nextPt = resolveShapePoint(e, anchor);
        lastShapePointerPtRef.current = nextPt;
        setHoverPt(nextPt);
      }
      return;
    }

    setPendingTextPt(null);
    setDraftShapePoints([]);
    setShapeInitialAnchor(null);
    shapeInitialAnchorRef.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;

    let initialOp: SketchOp;
    if (tool === 'pen') {
      initialOp = { kind: 'pen', points: [pt] };
    } else if (tool === 'line') {
      initialOp = { kind: 'line', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    } else if (tool === 'rect') {
      initialOp = { kind: 'rect', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    } else {
      initialOp = { kind: 'circle', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    }
    draftOpRef.current = initialOp;
    setActiveDraftOp(initialOp);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'shape') {
      if (isPlacingShapePtRef.current) {
        e.preventDefault();
      }
      const anchor =
        draftShapePoints.length > 0
          ? draftShapePoints[draftShapePoints.length - 1]
          : shapeInitialAnchorRef.current;
      const nextPt = resolveShapePoint(e, anchor);
      lastShapePointerPtRef.current = nextPt;
      setHoverPt(nextPt);
      return;
    }

    const shouldSnap = snapToGrid && tool !== 'pen';
    const pt = getCanvasPoint(e, shouldSnap);

    if (!isDrawingRef.current) {
      setHoverPt(pt);
      return;
    }

    if (!draftOpRef.current) return;
    e.preventDefault();
    const cur = draftOpRef.current;

    let updated: SketchOp;
    if (cur.kind === 'pen') {
      const last = cur.points[cur.points.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2) return;
      updated = { kind: 'pen', points: [...cur.points, pt] };
    } else if (cur.kind === 'line') {
      const target = snapToGrid
        ? pt
        : alignLineAngle({ x: cur.x1, y: cur.y1 }, pt, e.shiftKey);
      updated = { kind: 'line', x1: cur.x1, y1: cur.y1, x2: target.x, y2: target.y };
    } else if (cur.kind === 'rect') {
      updated = { kind: 'rect', x1: cur.x1, y1: cur.y1, x2: pt.x, y2: pt.y };
    } else if (cur.kind === 'circle') {
      updated = { kind: 'circle', x1: cur.x1, y1: cur.y1, x2: pt.x, y2: pt.y };
    } else {
      return;
    }

    draftOpRef.current = updated;
    setActiveDraftOp(updated);
  };

  const finishDrawing = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPlacingShapePtRef.current) {
      isPlacingShapePtRef.current = false;
      const initialAnchor = shapeInitialAnchorRef.current;
      shapeInitialAnchorRef.current = null;
      setShapeInitialAnchor(null);

      const anchor =
        draftShapePoints.length > 0
          ? draftShapePoints[draftShapePoints.length - 1]
          : initialAnchor;
      const releasePt = e ? resolveShapePoint(e, anchor) : lastShapePointerPtRef.current;
      lastShapePointerPtRef.current = null;

      if (!releasePt) return;

      // Case 1: Starting a brand new shape
      if (draftShapePoints.length === 0 && initialAnchor) {
        if (Math.hypot(releasePt.x - initialAnchor.x, releasePt.y - initialAnchor.y) >= 8) {
          // User pressed and dragged out the first segment
          setDraftShapePoints([initialAnchor, releasePt]);
        } else {
          // User tapped to set the starting corner
          setDraftShapePoints([initialAnchor]);
        }
        if (e?.pointerType === 'touch') setHoverPt(null);
        return;
      }

      // Case 2: Closing the shape by tapping/dragging back onto the green start point
      if (
        draftShapePoints.length >= 3 &&
        Math.hypot(releasePt.x - draftShapePoints[0].x, releasePt.y - draftShapePoints[0].y) <=
          CLOSE_SNAP_RADIUS
      ) {
        commitDraftShape(true);
        if (e?.pointerType === 'touch') setHoverPt(null);
        return;
      }

      // Case 3: Placing the next corner where the finger/mouse was released
      const prev = draftShapePoints[draftShapePoints.length - 1];
      if (!prev || Math.hypot(releasePt.x - prev.x, releasePt.y - prev.y) >= 6) {
        setDraftShapePoints((pts) => [...pts, releasePt]);
      }
      if (e?.pointerType === 'touch') setHoverPt(null);
      return;
    }

    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const finished = draftOpRef.current;
    draftOpRef.current = null;
    setActiveDraftOp(null);

    if (!finished) return;
    if (
      (finished.kind === 'line' || finished.kind === 'rect' || finished.kind === 'circle') &&
      Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) < 4
    ) {
      return;
    }

    const nextOps = [...ops, finished];
    setOps(nextOps);
    emitCanvasSnapshot(nextOps, bgImage);
  };

  const handleDoubleClick = () => {
    if (tool === 'shape' && draftShapePoints.length >= 2) {
      commitDraftShape(draftShapePoints.length >= 3);
    }
  };

  const commitTextLabel = () => {
    const clean = pendingTextValue.trim().slice(0, 48);
    if (!pendingTextPt || !clean) {
      setPendingTextPt(null);
      setPendingTextValue('');
      return;
    }
    const nextOps: SketchOp[] = [
      ...ops,
      { kind: 'text', x: pendingTextPt.x, y: pendingTextPt.y, text: clean },
    ];
    setOps(nextOps);
    setPendingTextPt(null);
    setPendingTextValue('');
    emitCanvasSnapshot(nextOps, bgImage);
  };

  const handleUndo = () => {
    if (draftShapePoints.length > 0) {
      setDraftShapePoints((prev) => prev.slice(0, -1));
      return;
    }
    if (ops.length === 0) return;
    const nextOps = ops.slice(0, -1);
    setOps(nextOps);
    emitCanvasSnapshot(nextOps, bgImage);
  };

  const handleClearAll = () => {
    setOps([]);
    setActiveDraftOp(null);
    setDraftShapePoints([]);
    setShapeInitialAnchor(null);
    shapeInitialAnchorRef.current = null;
    isPlacingShapePtRef.current = false;
    setHoverPt(null);
    setBgImage(null);
    setHasPhoto(false);
    setPendingTextPt(null);
    setPendingTextValue('');
    setPhotoError(null);
    onChangeImage(null);
  };

  const handleRemovePhotoOnly = () => {
    setBgImage(null);
    setHasPhoto(false);
    setPhotoError(null);
    emitCanvasSnapshot(ops, null);
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const allowedImageTypes = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/heic',
      'image/heif',
    ]);
    if (!allowedImageTypes.has(file.type.toLowerCase())) {
      setPhotoError('Wybierz plik graficzny JPG, PNG, WEBP, GIF lub HEIC (pliki SVG nie są obsługiwane).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError('Zdjęcie jest zbyt duże (maksymalnie 10 MB).');
      return;
    }
    setPhotoError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        setBgImage(img);
        setHasPhoto(true);
        // Disable snap-to-grid by default over photos so user can trace freely (can still toggle ON)
        setSnapToGrid(false);
        emitCanvasSnapshot(ops, img);
      };
      img.onerror = () => {
        setPhotoError('Nie udało się odczytać wybranego zdjęcia.');
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const hasContent =
    ops.length > 0 || hasPhoto || draftShapePoints.length > 0 || Boolean(shapeInitialAnchor);

  const toolButtons: Array<{ id: SketchTool; label: string; title: string; icon: typeof Pencil }> = [
    {
      id: 'shape',
      label: 'Kształt',
      title: 'Kształt / Łamana — klikaj kolejne narożniki na siatce',
      icon: Hexagon,
    },
    { id: 'line', label: 'Linia', title: 'Prosta linia', icon: Minus },
    { id: 'rect', label: 'Prostokąt', title: 'Prostokąt', icon: Square },
    { id: 'circle', label: 'Okrąg', title: 'Okrąg / owal', icon: Circle },
    { id: 'pen', label: 'Ołówek', title: 'Rysowanie odręczne', icon: Pencil },
    { id: 'text', label: 'Tekst', title: 'Wstaw wymiar lub podpis', icon: Type },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-3 flex flex-col lg:h-full lg:min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 shrink-0">
        <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
          Szkic techniczny / zdjęcie
        </span>
        <div className="flex items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
            title="Wgraj zdjęcie z dysku lub telefonu (możesz po nim rysować wymiary)"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>{hasPhoto ? 'Zmień zdjęcie' : 'Zdjęcie'}</span>
          </button>
          {hasPhoto && (
            <button
              type="button"
              onClick={handleRemovePhotoOnly}
              className="min-h-[30px] px-1.5 py-1 text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
              title="Usuń wgrane zdjęcie (zostaw rysunek)"
              aria-label="Usuń zdjęcie"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact Drawing Toolbar */}
      <div className="flex items-center justify-between gap-1.5 py-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          {toolButtons.map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (tool === 'shape' && t.id !== 'shape' && draftShapePoints.length >= 2) {
                    commitDraftShape(false);
                  } else if (t.id !== 'shape') {
                    setDraftShapePoints([]);
                  }
                  setTool(t.id);
                  if (t.id !== 'text') setPendingTextPt(null);
                }}
                className={`min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
                title={t.title}
                aria-label={t.label}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden 2xl:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSnapToGrid((v) => !v)}
            className={`min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
              snapToGrid
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
            }`}
            title={
              snapToGrid
                ? 'Przyciąganie do siatki WŁĄCZONE (kliknij, aby wyłączyć)'
                : 'Przyciąganie do siatki WYŁĄCZONE (kliknij, aby włączyć)'
            }
            aria-pressed={snapToGrid}
          >
            <Magnet className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Siatka</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={ops.length === 0 && draftShapePoints.length === 0}
            className="min-h-[30px] inline-flex items-center justify-center px-2 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 rounded-md border border-slate-200 transition-colors"
            title="Cofnij ostatni element lub punkt"
            aria-label="Cofnij"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            disabled={!hasContent}
            className="min-h-[30px] inline-flex items-center justify-center px-2 py-1 text-xs text-slate-600 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-35 rounded-md border border-slate-200 transition-colors"
            title="Wyczyść cały szkic i zdjęcie"
            aria-label="Wyczyść szkic"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Click-by-Click Shape Controls (works cleanly on touch & mouse) */}
      {tool === 'shape' && draftShapePoints.length > 0 && (
        <div className="mb-2 flex items-center justify-between gap-1.5 bg-emerald-50/90 border border-emerald-200 rounded-lg px-2 py-1.5 shrink-0 flex-wrap">
          <span className="text-[11px] font-semibold text-emerald-900">
            Kształt: {draftShapePoints.length} pkt.
          </span>
          <div className="flex items-center gap-1">
            {draftShapePoints.length >= 3 && (
              <button
                type="button"
                onClick={() => commitDraftShape(true)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors"
              >
                <Check className="w-3 h-3" />
                <span>Zamknij</span>
              </button>
            )}
            {draftShapePoints.length >= 2 && (
              <button
                type="button"
                onClick={() => commitDraftShape(false)}
                className="px-2 py-1 text-[11px] font-semibold text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-md transition-colors"
              >
                Zakończ linię
              </button>
            )}
            <button
              type="button"
              onClick={() => setDraftShapePoints([])}
              className="p-1 text-emerald-700 hover:text-rose-700 rounded"
              title="Anuluj rysowany kształt"
              aria-label="Anuluj kształt"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Inline Text Stamp Input Bar (appears when clicking canvas with Text tool) */}
      {pendingTextPt && (
        <div className="mb-2 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1.5 shrink-0">
          <input
            type="text"
            autoFocus
            value={pendingTextValue}
            onChange={(e) => setPendingTextValue(e.target.value.slice(0, 48))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitTextLabel();
              } else if (e.key === 'Escape') {
                setPendingTextPt(null);
              }
            }}
            placeholder="Wpisz wymiar lub opis (np. 160 cm, zamek)..."
            className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-emerald-600"
          />
          <button
            type="button"
            onClick={commitTextLabel}
            className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
          >
            Wstaw
          </button>
          <button
            type="button"
            onClick={() => setPendingTextPt(null)}
            className="p-1 text-slate-400 hover:text-slate-700"
            aria-label="Anuluj tekst"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {photoError && (
        <div className="mb-2 px-2.5 py-1.5 text-[11px] bg-rose-50 border border-rose-200 text-rose-800 rounded-lg shrink-0">
          {photoError}
        </div>
      )}

      {/* Interactive Drawing Canvas */}
      <div className="relative aspect-[21/16] lg:aspect-auto lg:flex-1 lg:min-h-0 w-full border border-slate-300 rounded-lg overflow-hidden bg-white flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrawing}
          onPointerCancel={finishDrawing}
          onPointerLeave={() => {
            if (!isDrawingRef.current && !isPlacingShapePtRef.current) setHoverPt(null);
          }}
          onDoubleClick={handleDoubleClick}
          className={`w-full h-full object-contain touch-none select-none ${
            tool === 'text' ? 'cursor-text' : 'cursor-crosshair'
          }`}
        />

        {!hasContent && !pendingTextPt && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div className="bg-white/92 border border-slate-200 rounded-lg px-3 py-2 text-center max-w-[240px] shadow-2xs">
              <div className="text-xs font-semibold text-slate-700">
                Miejsce na szkic lub zdjęcie
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Klikaj lub przeciągaj kolejne narożniki na siatce, dodaj wymiary albo wgraj zdjęcie. Puste pole wydrukuje się jako kratka.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Footer Tip */}
      <div className="pt-2 text-[11px] text-slate-500 flex items-center justify-between gap-2 shrink-0">
        <span className="truncate">
          {tool === 'shape' && draftShapePoints.length >= 3
            ? 'Kliknij lub dociągnij do zielonego punktu, aby zamknąć'
            : tool === 'shape' && draftShapePoints.length > 0
              ? 'Kliknij lub przeciągnij do kolejnego narożnika'
              : tool === 'shape'
                ? 'Klikaj lub przeciągaj narożniki, aby narysować kształt'
                : tool === 'text'
                  ? 'Kliknij na planszy, aby wpisać wymiar'
                  : snapToGrid && tool !== 'pen'
                    ? 'Przyciąganie do siatki włączone'
                    : hasPhoto
                      ? 'Możesz dorysowywać wymiary na zdjęciu'
                      : 'Rysowanie swobodne (włącz magnes dla siatki)'}
        </span>
        {ops.length > 0 || hasPhoto ? (
          <span className="font-mono-num text-emerald-700 font-semibold whitespace-nowrap shrink-0">
            Gotowy do druku
          </span>
        ) : null}
      </div>
    </div>
  );
}
