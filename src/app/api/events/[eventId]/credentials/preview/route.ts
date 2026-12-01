import { z } from "zod";
import { generateBadgePdf } from "@/lib/badges/pdf";
import { getCurrentSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const eventIdSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: RouteContext<"/api/events/[eventId]/credentials/preview">
) {
  const session = await getCurrentSession();
  if (!session) return new Response("Não autenticado.", { status: 401 });
  if (session.role !== "super_adm" && session.role !== "organizador") {
    return new Response("Sem permissão.", { status: 403 });
  }

  const { eventId } = await context.params;
  if (!eventIdSchema.safeParse(eventId).success) {
    return new Response("Evento inválido.", { status: 400 });
  }

  const admin = createAdminClient();
  const [{ data: event }, { data: eventDays }, { data: settings }] = await Promise.all([
    admin.from("events").select("id, name, location, details, event_logo_path").eq("id", eventId).maybeSingle(),
    admin.from("event_days").select("date").eq("event_id", eventId).order("date", { ascending: true }),
    admin.from("event_badge_settings").select("*").eq("event_id", eventId).maybeSingle(),
  ]);

  if (!event) return new Response("Evento não encontrado.", { status: 404 });
  if (!eventDays?.length) return new Response("Evento sem datas configuradas.", { status: 400 });

  try {
    const bytes = await generateBadgePdf(admin, {
      event: {
        id: event.id,
        name: event.name,
        location: event.location,
        details: event.details,
        eventLogoPath: event.event_logo_path,
        dates: eventDays.map((day) => day.date),
      },
      participants: [{
        fullName: "Daniel Jesus",
        participantNumber: "9668",
        qrSlug: "PREVIEW",
        categoryLabel: settings?.participant_label ?? "PARTICIPANTE",
      }],
      settings,
    });

    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="previa-credencial.pdf"',
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (error) {
    return new Response(error instanceof Error ? error.message : "Falha ao gerar a prévia.", { status: 400 });
  }
}
