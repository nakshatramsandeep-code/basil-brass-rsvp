"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto my-10 max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
      <h1 className="text-lg font-semibold text-red-800">Something went wrong</h1>
      <p className="mt-1 text-sm text-stone-600">The page hit an unexpected problem. Nothing was lost - try again.</p>
      <button onClick={reset} className="mt-4 rounded-lg bg-basil-600 px-4 py-2 text-sm font-semibold text-white hover:bg-basil-700">Try again</button>
      <div className="mt-3"><a className="text-sm text-basil-700 underline" href="/">Back to home</a></div>
    </div>
  );
}
