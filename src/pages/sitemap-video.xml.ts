import type { APIRoute } from "astro";
import { xmlYaniti } from "../lib/site-haritasi";
import { videoSitemapXml, watchVideos } from "../lib/video-watch";
export const GET: APIRoute = async ({site}) => xmlYaniti(videoSitemapXml(site, (await watchVideos()).values()));
