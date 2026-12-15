import { PenTool, Ruler, Scissors } from 'lucide-react';
import type { TailoringServiceDefinition } from '../data/serviceRegistry';

/**
 * Custom Lucide-matched cushion / pillowcase icon (24x24 grid, 2px rounded strokes).
 * Depicts a softly sculpted throw pillow with a clean centered textile seam detail
 * so it stays crisp from 14px mobile tabs up to 24px menu cards.
 */
export function PillowcaseIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Gently pinched decorative pillow silhouette */}
      <path d="M4.2 5.7C3.8 4.4 4.7 3.5 6 3.9c3.9 1.2 8.1 1.2 12 0 1.3-.4 2.2.5 1.8 1.8-1.2 3.9-1.2 8.7 0 12.6.4 1.3-.5 2.2-1.8 1.8-3.9-1.2-8.1-1.2-12 0-1.3.4-2.2-.5-1.8-1.8 1.2-3.9 1.2-8.7 0-12.6Z" />
      {/* Subtle tailored center seam / cushion detail */}
      <path d="M12 9 15 12 12 15 9 12Z" />
    </svg>
  );
}

export function ServiceIcon({
  name,
  className = 'w-5 h-5',
}: {
  name: TailoringServiceDefinition['icon'];
  className?: string;
}) {
  if (name === 'scissors') {
    return <Scissors className={className} />;
  }
  if (name === 'pillowcase') {
    return <PillowcaseIcon className={className} />;
  }
  if (name === 'wrench') {
    return <PenTool className={className} />;
  }
  return <Ruler className={className} />;
}
