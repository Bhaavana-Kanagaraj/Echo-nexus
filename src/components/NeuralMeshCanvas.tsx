import { useEffect, useRef } from 'react';

interface MeshNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  depth: number;
}

interface NeuralMeshCanvasProps {
  className?: string;
}

export function NeuralMeshCanvas({ className = '' }: NeuralMeshCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;

    const pointer = {
      x: -9999,
      y: -9999,
      active: false,
      targetOffsetX: 0,
      targetOffsetY: 0,
      offsetX: 0,
      offsetY: 0,
    };

    const nodes: MeshNode[] = [];

    function seedNodes(w: number, h: number) {
      nodes.length = 0;
      const area = w * h;
      const count = Math.max(36, Math.min(72, Math.round(area / 15500)));
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (i % 5) * 0.43;
        const speed = 0.14 + (i % 7) * 0.04;
        nodes.push({
          x: ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * w,
          y: ((Math.sin(i * 78.233) * 19341.123) % 1 + 1) % 1 * h,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: i % 6 === 0 ? 3.1 : i % 3 === 0 ? 2.2 : 1.5,
          phase: i * 0.65,
          depth: 0.4 + (i % 5) * 0.15,
        });
      }
    }

    function resize() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      seedNodes(width, height);
    }

    function handlePointerMove(e: PointerEvent) {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active =
        pointer.x >= 0 &&
        pointer.y >= 0 &&
        pointer.x <= rect.width &&
        pointer.y <= rect.height;

      if (pointer.active) {
        const nx = (pointer.x / rect.width - 0.5) * 2;
        const ny = (pointer.y / rect.height - 0.5) * 2;
        pointer.targetOffsetX = nx * 18;
        pointer.targetOffsetY = ny * 14;
      } else {
        pointer.targetOffsetX = 0;
        pointer.targetOffsetY = 0;
      }
    }

    function handlePointerLeave() {
      pointer.active = false;
      pointer.targetOffsetX = 0;
      pointer.targetOffsetY = 0;
    }

    resize();

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resize();
            if (prefersReducedMotion) drawFrame(0);
          })
        : null;
    observer?.observe(canvas);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    canvas.addEventListener('pointerleave', handlePointerLeave);

    function drawFrame(timeMs: number) {
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Smooth pointer parallax easing
      pointer.offsetX += (pointer.targetOffsetX - pointer.offsetX) * 0.06;
      pointer.offsetY += (pointer.targetOffsetY - pointer.offsetY) * 0.06;

      // Ambient deep-violet geometric glow layers
      const glowA = ctx.createRadialGradient(
        width * 0.55 + pointer.offsetX * 0.8,
        height * 0.52 + pointer.offsetY * 0.8,
        10,
        width * 0.55,
        height * 0.52,
        Math.max(width, height) * 0.65,
      );
      glowA.addColorStop(0, 'rgba(124, 58, 237, 0.22)');
      glowA.addColorStop(0.45, 'rgba(79, 70, 229, 0.10)');
      glowA.addColorStop(1, 'rgba(9, 10, 15, 0)');
      ctx.fillStyle = glowA;
      ctx.fillRect(0, 0, width, height);

      const linkDist = Math.min(185, Math.max(125, width * 0.2));
      const linkDistSq = linkDist * linkDist;

      // Update node positions when motion is allowed
      if (!prefersReducedMotion) {
        for (const node of nodes) {
          node.x += node.vx;
          node.y += node.vy;

          if (node.x < -16) node.x = width + 16;
          if (node.x > width + 16) node.x = -16;
          if (node.y < -16) node.y = height + 16;
          if (node.y > height + 16) node.y = -16;

          if (pointer.active) {
            const dx = node.x - pointer.x;
            const dy = node.y - pointer.y;
            const distSq = dx * dx + dy * dy;
            const influenceRadius = 170;
            if (distSq > 4 && distSq < influenceRadius * influenceRadius) {
              const dist = Math.sqrt(distSq);
              const force = (1 - dist / influenceRadius) * 0.32;
              node.x += (dx / dist) * force;
              node.y += (dy / dist) * force;
            }
          }
        }
      }

      const renderCoords = nodes.map((n) => ({
        x: n.x + pointer.offsetX * n.depth,
        y: n.y + pointer.offsetY * n.depth,
        radius: n.radius,
        phase: n.phase,
      }));

      // Build neighbor adjacency list for edges & low-poly translucent triangles
      const neighbors: number[][] = Array.from({ length: renderCoords.length }, () => []);
      for (let i = 0; i < renderCoords.length; i++) {
        const a = renderCoords[i];
        for (let j = i + 1; j < renderCoords.length; j++) {
          const b = renderCoords[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          if (dx * dx + dy * dy <= linkDistSq) {
            neighbors[i].push(j);
          }
        }
      }

      // Draw translucent low-poly triangles first
      for (let i = 0; i < renderCoords.length; i++) {
        const a = renderCoords[i];
        const adj = neighbors[i];
        if (adj.length < 2) continue;

        for (let m = 0; m < adj.length; m++) {
          const j = adj[m];
          const b = renderCoords[j];
          for (let n = m + 1; n < adj.length; n++) {
            const k = adj[n];
            const c = renderCoords[k];
            const dxBC = b.x - c.x;
            const dyBC = b.y - c.y;
            if (dxBC * dxBC + dyBC * dyBC <= linkDistSq) {
              const cx = (a.x + b.x + c.x) / 3;
              const cy = (a.y + b.y + c.y) / 3;
              let boost = 0;
              if (pointer.active) {
                const pd = Math.hypot(cx - pointer.x, cy - pointer.y);
                if (pd < 210) boost = (1 - pd / 210) * 0.11;
              }
              const shimmer = prefersReducedMotion
                ? 0.045
                : 0.035 + 0.025 * Math.sin(timeMs * 0.0009 + i * 0.7);
              const fillAlpha = Math.min(0.18, shimmer + boost);

              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.lineTo(c.x, c.y);
              ctx.closePath();
              ctx.fillStyle =
                (i + j) % 2 === 0
                  ? `rgba(124, 58, 237, ${fillAlpha})`
                  : `rgba(99, 102, 241, ${fillAlpha * 0.85})`;
              ctx.fill();
            }
          }
        }
      }

      // Draw plexus lines
      ctx.lineWidth = 1;
      for (let i = 0; i < renderCoords.length; i++) {
        const a = renderCoords[i];
        for (const j of neighbors[i]) {
          const b = renderCoords[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          let alpha = (1 - dist / linkDist) * 0.38;

          if (pointer.active) {
            const mx = (a.x + b.x) * 0.5;
            const my = (a.y + b.y) * 0.5;
            const pd = Math.hypot(mx - pointer.x, my - pointer.y);
            if (pd < 190) {
              alpha = Math.min(0.78, alpha + (1 - pd / 190) * 0.42);
            }
          }

          ctx.strokeStyle = `rgba(167, 139, 250, ${alpha})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Draw glowing pointer connections
      if (pointer.active) {
        for (const p of renderCoords) {
          const dist = Math.hypot(p.x - pointer.x, p.y - pointer.y);
          if (dist < 165) {
            const alpha = (1 - dist / 165) * 0.52;
            ctx.strokeStyle = `rgba(196, 181, 253, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(pointer.x, pointer.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }
        }
      }

      // Draw glowing purple/violet dots
      for (const p of renderCoords) {
        const pulse = prefersReducedMotion ? 1 : 0.85 + 0.15 * Math.sin(timeMs * 0.002 + p.phase);
        let nearMouse = 0;
        if (pointer.active) {
          const d = Math.hypot(p.x - pointer.x, p.y - pointer.y);
          if (d < 160) nearMouse = 1 - d / 160;
        }

        const haloRadius = p.radius * (3.2 + nearMouse * 2.2);
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloRadius);
        halo.addColorStop(0, `rgba(167, 139, 250, ${0.42 * pulse + nearMouse * 0.35})`);
        halo.addColorStop(1, 'rgba(139, 92, 246, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, haloRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = nearMouse > 0.25 ? '#EDE9FE' : '#C4B5FD';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (1 + nearMouse * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    if (prefersReducedMotion) {
      drawFrame(0);
    } else {
      const tick = (now: number) => {
        drawFrame(now);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`w-full h-full block pointer-events-auto ${className}`}
    />
  );
}
