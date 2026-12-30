export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

export async function api(path: string, data?: object, signal?: AbortSignal) {
  const response = await fetch(
    `/api/v1/${path}`,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { signal },
  );
  if (
    response.status === 401 &&
    !path.startsWith("auth/") &&
    path !== "session"
  )
    location.reload();
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}
