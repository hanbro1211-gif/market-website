import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { processAsset, recoverUploads } from "@/inngest/functions";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 300;
const handlers = serve({ client: inngest, functions: [processAsset, recoverUploads] });
const enabled = () => process.env.MEDIA_STORAGE_PROVIDER !== "supabase" && process.env.MEDIA_WORKER_ENABLED === "true" && Boolean(process.env.INNGEST_SIGNING_KEY);
const unavailable = () => new NextResponse("Media processing runs on the dedicated worker.", { status: 503 });
export const GET = (req: NextRequest, ctx: unknown) => enabled() ? handlers.GET(req, ctx) : unavailable();
export const POST = (req: NextRequest, ctx: unknown) => enabled() ? handlers.POST(req, ctx) : unavailable();
export const PUT = (req: NextRequest, ctx: unknown) => enabled() ? handlers.PUT(req, ctx) : unavailable();
