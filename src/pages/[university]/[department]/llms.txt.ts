import type { APIRoute, GetStaticPaths } from "astro";
import { getUniversities } from "../../../lib/api";
import { loadProgramData, pageDataPath, pageDataText, pageTextPath, textDataResponse } from "../../../lib/page-data";
export const getStaticPaths = (async () => (await getUniversities()).flatMap(uni => uni.departments.map(dept => ({ params: { university: uni.id, department: dept.id }, props: { uni, dept } })))) satisfies GetStaticPaths;
export const GET: APIRoute = async ({ props }) => {
  const { uni, dept } = props as Awaited<ReturnType<typeof getStaticPaths>>[number]["props"];
  return textDataResponse(pageDataText(await loadProgramData(uni, dept), pageDataPath(uni.id, dept.id), pageTextPath(`/${uni.id}/`)));
};
