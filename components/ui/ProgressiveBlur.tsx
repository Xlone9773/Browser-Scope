import React, { useMemo } from 'react';
import {
  buildProgressiveBlurCssVars,
  resolveInterfaceMaterialState,
  supportsBackdropFilter,
  supportsProgressiveBlur,
  type InterfaceMaterial,
  type ProgressiveBlurDirection,
} from '../../utils/progressiveBlur';

export interface ProgressiveBlurProps {
  /** Surface material mode ('opaque' | 'backdrop' | 'progressive') */
  material?: InterfaceMaterial;
  /** Legacy boolean toggle (used when material is not explicitly passed) */
  enabled?: boolean;
  /** External override (e.g. global Disable Blur) forcing solid fallback */
  disabled?: boolean;
  /** Mask fade direction (default: 'to bottom') */
  direction?: ProgressiveBlurDirection;
  /** Base feathered backdrop blur in px (default: 0) */
  baseBlur?: number;
  /** Peak progressive backdrop blur in px (default: 14) */
  maxBlur?: number;
  /** Gradient mask solid stop (default: '46%') */
  maskStart?: string;
  /** Gradient mask transparent end stop strictly inside bounds (default: '98%') */
  maskEnd?: string;
  /** Surface tint opacity for contrast protection (default: 0.72) */
  overlayAlpha?: number;
  /** Additional classes for outer positioning wrapper */
  className?: string;
  /** Classes applied when falling back to opaque solid backing */
  fallbackClassName?: string;
  /** Classes applied in uniform backdrop-blur mode (defaults to fallbackClassName) */
  backdropClassName?: string;
}

export const ProgressiveBlur: React.FC<ProgressiveBlurProps> = ({
  material,
  enabled = true,
  disabled = false,
  direction = 'to bottom',
  baseBlur = 0,
  maxBlur = 14,
  maskStart = '46%',
  maskEnd = '98%',
  overlayAlpha = 0.72,
  className = '',
  fallbackClassName = '',
  backdropClassName,
}) => {
  const isBackdropSupported = useMemo(() => supportsBackdropFilter(), []);
  const isProgressiveSupported = useMemo(() => supportsProgressiveBlur(), []);

  const requestedMaterial: InterfaceMaterial =
    material ?? (enabled ? 'progressive' : 'opaque');

  const { effectiveMaterial } = resolveInterfaceMaterialState({
    isBackdropSupported,
    isProgressiveSupported,
    disableBlur: disabled,
    interfaceMaterial: requestedMaterial,
  });

  const cssVars = useMemo(
    () =>
      buildProgressiveBlurCssVars({
        direction,
        baseBlur,
        maxBlur,
        maskStart,
        maskEnd,
        overlayAlpha,
      }),
    [direction, baseBlur, maxBlur, maskStart, maskEnd, overlayAlpha],
  );

  if (effectiveMaterial === 'opaque') {
    return (
      <div
        aria-hidden="true"
        data-progressive-blur="fallback"
        data-surface-material="opaque"
        className={`pointer-events-none progressive-blur-fallback ${fallbackClassName} ${className}`.trim()}
      />
    );
  }

  if (effectiveMaterial === 'backdrop') {
    const resolvedBackdropClass = backdropClassName ?? fallbackClassName;
    return (
      <div
        aria-hidden="true"
        data-progressive-blur="backdrop"
        data-surface-material="backdrop"
        style={cssVars}
        className={`pointer-events-none progressive-blur-backdrop ${resolvedBackdropClass} ${className}`.trim()}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      data-progressive-blur="active"
      data-surface-material="progressive"
      style={cssVars}
      className={`pointer-events-none overflow-hidden ${className}`.trim()}
    >
      {baseBlur > 0 && <div className="absolute inset-0 progressive-blur-base" />}
      <div className="absolute inset-0 progressive-blur-feather" />
      <div className="absolute inset-0 progressive-blur-layer" />
      <div className="absolute inset-0 progressive-blur-scrim" />
    </div>
  );
};
