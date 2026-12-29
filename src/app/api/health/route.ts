import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      app: "pulse",
      dbConfigured: Boolean(process.env.DATABASE_URL),
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
