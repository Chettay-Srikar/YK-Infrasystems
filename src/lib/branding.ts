export const YK_LOGO_PATH = '/yk-infra-logo.jpg' as const
export const YK_LOGO_NATURAL_WIDTH = 804
export const YK_LOGO_NATURAL_HEIGHT = 466
export const YK_LOGO_ASPECT_RATIO = YK_LOGO_NATURAL_WIDTH / YK_LOGO_NATURAL_HEIGHT

export function getYkLogoWidthForHeight(heightPx: number): number {
  return Math.round(heightPx * YK_LOGO_ASPECT_RATIO)
}
