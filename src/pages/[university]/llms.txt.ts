import type { APIRoute, GetStaticPaths } from "astro";
import { getUniversities } from "../../lib/api";
import { pageDataPath, pageDataText, textDataResponse, universityData } from "../../lib/page-data";
export const getStaticPaths = (async () => (await getUniversities()).map(uni => ({ params: { university: uni.id }, props: { uni } }))) satisfies GetStaticPaths;
export const GET: APIRoute = ({ props }) => {
  const { uni } = props as Awaited<ReturnType<typeof getStaticPaths>>[number]["props"];
  return textDataResponse(pageDataText(universityData(uni), pageDataPath(uni.id), "/llms.txt"));
};
