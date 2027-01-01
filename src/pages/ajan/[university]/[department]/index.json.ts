import type { APIRoute, GetStaticPaths } from "astro";
import { getUniversities } from "../../../../lib/api";
import { loadProgramData, pageDataResponse } from "../../../../lib/page-data";
export const getStaticPaths = (async () => (await getUniversities()).flatMap(uni => uni.departments.map(dept => ({ params: { university: uni.id, department: dept.id }, props: { uni, dept } })))) satisfies GetStaticPaths;
export const GET: APIRoute = async ({ props }) => {
  const { uni, dept } = props as Awaited<ReturnType<typeof getStaticPaths>>[number]["props"];
  return pageDataResponse(await loadProgramData(uni, dept));
};
