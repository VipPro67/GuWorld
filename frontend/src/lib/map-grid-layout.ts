export interface MapGridLayoutInput {
  maxAllowedRadius: number;
  preferredRadius: number;
  containerWidth?: number;
}

export interface MapGridLayout {
  radius: number;
  diameter: number;
  maxContainerWidth: string;
  markerIconSizeClass: string;
  markerBadgePaddingClass: string;
  cellLabelSizeClass: string;
  compactBadges: boolean;
}

const MIN_MOBILE_CELL_PX = 48;

export function computeMapGridLayout({
  maxAllowedRadius,
  preferredRadius,
  containerWidth = 0,
}: MapGridLayoutInput): MapGridLayout {
  const safeMaxRadius = Math.max(2, maxAllowedRadius);
  const requestedRadius = Math.min(safeMaxRadius, Math.max(2, preferredRadius));

  let effectiveRadius = requestedRadius;
  if (containerWidth > 0 && containerWidth < 640) {
    const maxCells = Math.max(5, Math.floor(containerWidth / MIN_MOBILE_CELL_PX));
    const maxMobileRadius = Math.max(2, Math.floor((maxCells - 1) / 2));
    effectiveRadius = Math.min(requestedRadius, maxMobileRadius);
  }

  const diameter = effectiveRadius * 2 + 1;
  const maxContainerWidth =
    effectiveRadius <= 2 ? "max-w-[560px]" : effectiveRadius === 3 ? "max-w-[660px]" : "max-w-[760px]";
  const markerIconSizeClass = diameter <= 5 ? "h-4 w-4" : diameter <= 7 ? "h-3.5 w-3.5" : "h-3 w-3";
  const markerBadgePaddingClass = diameter <= 5 ? "p-1" : "p-0.5";
  const cellLabelSizeClass =
    diameter <= 5 ? "text-[10px]" : diameter <= 7 ? "text-[9px]" : diameter <= 9 ? "text-[8px]" : "text-[7px]";

  return {
    radius: effectiveRadius,
    diameter,
    maxContainerWidth,
    markerIconSizeClass,
    markerBadgePaddingClass,
    cellLabelSizeClass,
    compactBadges: containerWidth > 0 && containerWidth < 480 && diameter >= 7,
  };
}
