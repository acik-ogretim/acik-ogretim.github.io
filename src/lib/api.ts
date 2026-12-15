import { haftalardanUniteler } from './unite-basligi';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { courseSchema, questionSchema, universitySchema } from './schemas';
import type { Course, Department, Question, University } from './types';
import { soruTanitiminiTemizle } from './soru-tanitimi';

const DATA_DIR = path.resolve(process.cwd(), 'data');

/**
 * Validates and transforms a list of items using the provided schema.
 * Using z.ZodTypeAny to avoid complex generic issues with Zod's internal input/output types.
 */
function validateList<T>(data: any, schema: z.ZodTypeAny): T[] {
    if (!Array.isArray(data)) return [];
    return data.map(item => {
        const result = schema.safeParse(item);
        if (result.success) return result.data as T;
        return null;
    }).filter((item): item is T => item !== null);
}

/**
 * Preview builds only: ONIZLEME_BOLUMLERI="auzef/cocuk-gelisimi,anadolu-aof/adalet" keeps just those
 * departments, so page heads, sitemaps and llms.txt can be checked locally without the full (2 GB) build.
 * Unset in CI, so the published site always has every department.
 */
export function onizlemeSuz(list: University[], secim = typeof process === 'undefined' ? undefined : process.env.ONIZLEME_BOLUMLERI): University[] {
    if (!secim) return list;
    const istenen = new Set(secim.split(',').map(s => s.trim()).filter(Boolean));
    return list
        .map(u => ({ ...u, departments: (u.departments || []).filter(d => istenen.has(`${u.id}/${d.id}`)) }))
        .filter(u => u.departments.length > 0);
}

export async function getUniversities(): Promise<University[]> {
    try {
        const content = await fs.readFile(path.join(DATA_DIR, 'universities.json'), 'utf-8');
        const data = JSON.parse(content);
        const list = validateList<University>(data, universitySchema);
        // Fixture universities (test-*) exist for unit tests only; keep them out of the published site.
        const yayin = import.meta.env?.PROD ? list.filter(u => !u.id.startsWith('test-')) : list;
        return onizlemeSuz(yayin);
    } catch (e) {
        console.error('Error loading universities:', e);
        return [];
    }
}

export async function getDepartments(uniId: string): Promise<Department[]> {
    const unis = await getUniversities();
    const uni = unis.find(u => u.id === uniId);
    return uni?.departments || [];
}

export async function getCourses(uniId: string, deptId: string): Promise<Course[]> {
    try {
        const filePath = path.join(DATA_DIR, 'courses', uniId, `${deptId}.json`);
        const content = await fs.readFile(filePath, 'utf-8');
        const data = JSON.parse(content);
        return validateList<Course>(data, courseSchema);
    } catch {
        return [];
    }
}

export async function getQuestions(uniId: string, courseId: string): Promise<Question[]> {
    try {
        const filePath = path.join(DATA_DIR, 'questions', uniId, `${courseId}.json`);
        const content = await fs.readFile(filePath, 'utf-8');
        const data = JSON.parse(content);
        return validateList<Question>(data, questionSchema).map((soru) => ({
            ...soru,
            text: soruTanitiminiTemizle(soru.text),
            ...(soru.bookQuote ? { bookQuote: soruTanitiminiTemizle(soru.bookQuote) } : {}),
        }));
    } catch {
        return [];
    }
}

/** Course ids whose question file (directly or via shared `ortak` target) has at least one question. */
export async function soruluDersIdleri(uniId: string, courses: Course[], eslesme?: ReadonlyMap<string, string>): Promise<Set<string>> {
    const dolu = new Set<string>();
    for (const c of courses) {
        const adaylar = [c.id];
        const ortakId = eslesme?.get(`${uniId}/${c.id}`);
        if (ortakId && ortakId !== c.id) adaylar.push(ortakId);
        for (const id of adaylar) {
            const filePath = path.join(DATA_DIR, 'questions', uniId, `${id}.json`);
            try {
                const st = await fs.stat(filePath);
                // "[]" with whitespace is a few bytes; a single question is far larger
                if (st.size > 16) {
                    dolu.add(c.id);
                    break;
                }
            } catch {
                // no file: try next candidate
            }
        }
    }
    return dolu;
}

/** Courses whose question file has at least one question (used by sitemaps and canonical course indexing). */
export async function sorusuOlanDersler(uniId: string, courses: Course[], eslesme?: ReadonlyMap<string, string>): Promise<Course[]> {
    const dolu = await soruluDersIdleri(uniId, courses, eslesme);
    return courses.filter(c => dolu.has(c.id));
}


/** Official course content collected from the university (syllabus link, units/topics, years taught).
 *  Written by acik-ogretim-mcp `scripts/fetcher/ders_icerik_yaz.py`; absent for courses without a source. */
export interface DersIcerik {
    kod: string;
    url?: string;
    amac?: string;
    icerik?: string;
    kaynaklar?: string;
    konular?: { no: number; baslik: string }[];
    ciktilar?: string[];
    konu_kaynagi?: string | null;
    yillar?: (string | number)[];
    son_yil?: string | number;
    guncel?: boolean;
}

/** Numbered topic tree of the course book (data/konular/<uni>/<course>.json), written by acik-ogretim-mcp konu_esle. */
export interface KitapKonu { no: string; baslik: string; duzey: number; sayfa: number; alt: KitapKonu[] }
export interface KitapUnite { unite: number; baslik: string; bolumler: string[]; pdf?: string; konular: KitapKonu[] }
export async function getKitapKonulari(uniId: string, courseId: string): Promise<KitapUnite[]> {
    try {
        const raw = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'konular', uniId, `${courseId}.json`), 'utf-8'));
        return Array.isArray(raw.uniteler) ? raw.uniteler : [];
    } catch {
        return [];
    }
}

/** Existing study-room package still points at the superseded AUZEF final material. */
export function eskiCalismaOdasi(uniId: string, courseId: string): boolean {
    return uniId === 'auzef' && (courseId === 'cocuk-gelisimi-uygulamalari-i' || courseId === 'ilkokula-hazirlik');
}

/** Original course notes, when available for the current curriculum. */
export async function getDersOzetleri(uniId: string, courseId: string): Promise<{ unite: number; baslik: string; ozet: string }[]> {
    try {
        const raw = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'ozetler', uniId, `${courseId}.json`), 'utf-8'));
        return Array.isArray(raw.uniteler) ? raw.uniteler.filter((u: {unite?: unknown; baslik?: unknown; ozet?: unknown} | null) =>
            u !== null && Number.isInteger(u.unite) && typeof u.baslik === 'string' && typeof u.ozet === 'string') : [];
    } catch {
        return [];
    }
}

const kitapUniteOnbellek = new Map<string, Record<string, string[]>>();

/** Book unit titles in order (data/kitap-uniteleri/<uni>.json, keyed by course code), e.g. from Anadolu eKampüs. */
export async function getKitapUniteAdlari(uniId: string, courseCode: string | undefined): Promise<string[]> {
    if (!courseCode) return [];
    if (!kitapUniteOnbellek.has(uniId)) {
        try {
            const d = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'kitap-uniteleri', `${uniId}.json`), 'utf-8'));
            kitapUniteOnbellek.set(uniId, d.dersler ?? {});
        } catch {
            kitapUniteOnbellek.set(uniId, {});
        }
    }
    return kitapUniteOnbellek.get(uniId)?.[courseCode] ?? [];
}

/** Dersin toplam ünite sayısı: kitap ünite dosyasındaki uniteSayisi (kitabı tam bilinmeyen dersler, ör. GİT411U 8) ya da ünite listesinin uzunluğu. */
export async function getToplamUnite(uniId: string, courseCode: string | undefined): Promise<number> {
    if (!courseCode) return 0;
    try {
        const d = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'kitap-uniteleri', `${uniId}.json`), 'utf-8'));
        return d.uniteSayisi?.[courseCode] ?? d.dersler?.[courseCode]?.length ?? 0;
    } catch {
        return 0;
    }
}

export async function getDersIcerik(uniId: string, courseId: string): Promise<DersIcerik | null> {
    try {
        const filePath = path.join(DATA_DIR, 'ders-icerik', uniId, `${courseId}.json`);
        const icerik = JSON.parse(await fs.readFile(filePath, 'utf-8')) as DersIcerik;
        // Weekly plans include exam/review weeks: drop them so topic numbers match book units
        if (icerik.konular) icerik.konular = haftalardanUniteler(icerik.konular);
        return icerik;
    } catch {
        return null;
    }
}

