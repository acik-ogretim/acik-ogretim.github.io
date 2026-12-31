// Only verified, first-party video and audio transcripts. The raw sidecar is never returned.
import type { APIRoute, GetStaticPaths } from "astro";
import { canonicalDepartments, ortakHedefler } from "../../../../../lib/kanonik";
import { courseMediaWithTranscripts, hasTranscriptCandidate, transcriptFiles } from "../../../../../lib/ders-medyasi";

export const getStaticPaths = (async () => {
  const paths = [];
  const ortak = await ortakHedefler();
  for (const [scope] of await canonicalDepartments()) {
    const [uni, course] = scope.split("/");
    if (!uni || !course || !hasTranscriptCandidate(course) || (ortak.get(scope) && ortak.get(scope) !== course)) continue;
    const media = await courseMediaWithTranscripts(uni, course);
    for (const file of transcriptFiles(media)) paths.push({
      params: { university: uni, course, media: file.mediaId },
      props: { body: file.metin },
    });
  }
  return paths;
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response((props as { body: string }).body, { headers: { "Content-Type": "application/json" } });
