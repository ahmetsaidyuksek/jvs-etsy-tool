"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import type { ProfileLinkDTO } from "@/lib/mockup-library/matching";
import {
  UploadError,
  autoMatchProfile,
  getProfileLinks,
  linkMockupsToProfile,
  moveProfileLink,
  setLinkColorValue,
  setLinkPrimary,
  unlinkMockupFromProfile,
} from "@/lib/mockup-library/service";

export type LinkResult<T = { links: ProfileLinkDTO[]; added?: number }> = { ok: true; data: T } | { ok: false; error: string };

const id64 = z.string().min(1).max(64);
const colorValue = z.string().trim().min(1).max(100);

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof UploadError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: fallback };
}

function refresh(profileId: string) {
  revalidatePath(`/profiles/${profileId}`);
  revalidatePath("/mockup-templates");
  revalidatePath("/mockup");
}

async function done(profileId: string, added?: number): Promise<LinkResult> {
  refresh(profileId);
  return { ok: true, data: { links: await getProfileLinks(profileId), added } };
}

/** Mockup'lari profilin bir rengine baglar (color = null: renk varyasyonu olmayan profil, "Whole product"). */
export async function linkMockupsAction(profileId: string, color: string | null, mockupIds: string[]): Promise<LinkResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ profileId: id64, color: colorValue.nullable(), mockupIds: z.array(id64).min(1).max(500) }).safeParse({ profileId, color, mockupIds });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    const added = await linkMockupsToProfile(p.data.profileId, p.data.mockupIds, p.data.color);
    return await done(p.data.profileId, added);
  } catch (err) {
    return fail(err, "Could not link the mockups.");
  }
}

/** "Match automatically": adı profil rengiyle aynı olan (büyük/küçük harf duyarsız) bağlı olmayan mockup'ları bağlar. */
export async function autoMatchAction(profileId: string, colors: string[]): Promise<LinkResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ profileId: id64, colors: z.array(colorValue).max(200) }).safeParse({ profileId, colors });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    const added = await autoMatchProfile(p.data.profileId, p.data.colors);
    return await done(p.data.profileId, added);
  } catch (err) {
    return fail(err, "Automatic matching failed.");
  }
}

export async function unlinkMockupAction(profileId: string, mockupId: string): Promise<LinkResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ profileId: id64, mockupId: id64 }).safeParse({ profileId, mockupId });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    await unlinkMockupFromProfile(p.data.profileId, p.data.mockupId);
    return await done(p.data.profileId);
  } catch (err) {
    return fail(err, "Could not remove the link.");
  }
}

/** Bağlantıyı başka bir profil rengine atar (null: mockup rengi adı). */
export async function setLinkColorAction(profileId: string, mockupId: string, color: string | null): Promise<LinkResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ profileId: id64, mockupId: id64, color: colorValue.nullable() }).safeParse({ profileId, mockupId, color });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    await setLinkColorValue(p.data.profileId, p.data.mockupId, p.data.color);
    return await done(p.data.profileId);
  } catch (err) {
    return fail(err, "Could not assign a color.");
  }
}

export async function moveLinkAction(profileId: string, mockupId: string, dir: "up" | "down"): Promise<LinkResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ profileId: id64, mockupId: id64, dir: z.enum(["up", "down"]) }).safeParse({ profileId, mockupId, dir });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    await moveProfileLink(p.data.profileId, p.data.mockupId, p.data.dir);
    return await done(p.data.profileId);
  } catch (err) {
    return fail(err, "Could not change the order.");
  }
}

/** "Primary image" işareti (profil + renk başına en fazla bir tane; yeni ana, aynı renkteki eskisini kaldırır). */
export async function setLinkPrimaryAction(profileId: string, mockupId: string, primary: boolean): Promise<LinkResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ profileId: id64, mockupId: id64, primary: z.boolean() }).safeParse({ profileId, mockupId, primary });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    await setLinkPrimary(p.data.profileId, p.data.mockupId, p.data.primary);
    return await done(p.data.profileId);
  } catch (err) {
    return fail(err, "Could not change the primary image.");
  }
}
