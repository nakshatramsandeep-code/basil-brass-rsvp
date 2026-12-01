"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", padding: 24 }}>
        <h1>Something went wrong</h1>
        <p>Please try again.</p>
        <button onClick={reset}>Retry</button>
      </body>
    </html>
  );
}
