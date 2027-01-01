import type { APIRoute, GetStaticPaths } from "astro";
import { getUniversities } from "../../../lib/api";
import { pageDataResponse, universityData } from "../../../lib/page-data";
export const getStaticPaths = (async () => (await getUniversities()).map(uni => ({ params: { university: uni.id }, props: { uni } }))) satisfies GetStaticPaths;
export const GET: APIRoute = ({ props }) => pageDataResponse(universityData((props as Awaited<ReturnType<typeof getStaticPaths>>[number]["props"]).uni));
