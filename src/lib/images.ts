import hackathonAiBanner from '../assets/images/hackathon_ai_banner_1797838080485.jpg';
import hackathonClimateBanner from '../assets/images/hackathon_climate_banner_1797838080661.jpg';
import hackathonFintechBanner from '../assets/images/hackathon_fintech_banner_1797838080948.jpg';
import heroStudioImage from '../assets/images/hero_hacksphere_studio_1797838079472.jpg';
import showcaseTeamImage from '../assets/images/showcase_team_collab_1797870073680.jpg';

export const HERO_STUDIO_IMAGE = heroStudioImage;
export const SHOWCASE_TEAM_IMAGE = showcaseTeamImage;
export const BANNER_AI_IMAGE = hackathonAiBanner;
export const BANNER_CLIMATE_IMAGE = hackathonClimateBanner;
export const BANNER_FINTECH_IMAGE = hackathonFintechBanner;

const BUNDLED_IMAGE_MAP: Record<string, string> = {
  '/src/assets/images/hackathon_ai_banner_1797838080485.jpg': hackathonAiBanner,
  '/src/assets/images/hackathon_climate_banner_1797838080661.jpg': hackathonClimateBanner,
  '/src/assets/images/hackathon_fintech_banner_1797838080948.jpg': hackathonFintechBanner,
  '/src/assets/images/hero_hacksphere_studio_1797838079472.jpg': heroStudioImage,
  '/src/assets/images/showcase_team_collab_1797870073680.jpg': showcaseTeamImage,
};

/**
 * Resolves legacy "/src/assets/images/..." paths saved in the database to
 * Vite-bundled hashed asset URLs so images load reliably across dev, published,
 * and static production builds. Leaves safe http(s) and relative paths intact.
 */
export function resolveAssetImageUrl(src?: string): string | undefined {
  if (!src) return undefined;
  const trimmed = src.trim();
  if (!trimmed) return undefined;
  if (BUNDLED_IMAGE_MAP[trimmed]) return BUNDLED_IMAGE_MAP[trimmed];
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('data:image/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return trimmed;
  return undefined;
}
