export default function NotFound() {
  return (
    <div className="mx-auto my-10 max-w-md rounded-xl border border-stone-200 bg-white p-6 text-center shadow-sm">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="mt-1 text-sm text-stone-600">That page does not exist.</p>
      <a className="mt-3 inline-block text-sm text-basil-700 underline" href="/">Back to home</a>
    </div>
  );
}
