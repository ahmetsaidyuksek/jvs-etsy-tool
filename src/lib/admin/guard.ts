import "server-only";
import { cookies, headers } from "next/headers";
import {
  ADMIN_COOKIE,
  ADMIN_MAX_AGE,
  signAdminToken,
  verifyAdminToken,
} from "./session";

export async function isAdminAuthed(): Promise<boolean> {
  // Istek basligindan okunur: bir server action'dan sonraki yeniden cizimde cookies() Next dev'de
  // InvariantError verebiliyor; ham Cookie basligi her durumda guvenli.
  const header = (await headers()).get("cookie") ?? "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === ADMIN_COOKIE) {
      return verifyAdminToken(part.slice(i + 1).trim());
    }
  }
  return false;
}

export async function createAdminSession(): Promise<void> {
  const token = signAdminToken();
  if (!token) throw new Error("Admin configuration missing");
  const store = await cookies();
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: true, // localhost'ta da tarayicilar secure cerezini kabul eder
    path: "/admin",
    maxAge: ADMIN_MAX_AGE,
  });
}

export async function deleteAdminSession(): Promise<void> {
  const store = await cookies();
  store.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: true,
    path: "/admin",
    maxAge: 0,
  });
}
