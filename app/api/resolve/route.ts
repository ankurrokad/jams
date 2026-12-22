import { NextResponse } from "next/server";
import { resolve } from "@/lib/youtube";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  try {
    return NextResponse.json(await resolve(q));
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Something went wrong." }, { status: 400 });
  }
}
