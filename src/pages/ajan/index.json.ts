import type { APIRoute } from "astro";
import { getUniversities } from "../../lib/api";
import { pageDataResponse, siteData } from "../../lib/page-data";
export const GET: APIRoute = async () => pageDataResponse(siteData(await getUniversities()));
