import EventView from "@/components/EventView";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <EventView id={decodeURIComponent(id)} />
    </div>
  );
}
