import { buildTemplate } from "@/lib/template";
import { safe } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = safe(async () => {
  const buf = await buildTemplate(true);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="basil-brass-guest-list-template.xlsx"',
    },
  });
});
