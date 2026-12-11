// Asking the Hotdesk server to do something (server/features/: hire, note, answer, …).

/** Asks the Hotdesk server to do something; rejects with its explanation if it will not. */
export async function post(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? res.statusText), { status: res.status });
  return data;
}
/** post() for something an older Hotdesk server may not know: then it says so in words (`what`: "hire", "take notes"). */
export async function ask(path, body, what) {
  try {
    return await post(path, body);
  } catch (err) {
    if (err.status === 404 && err.message === "not found") throw new Error(`This Hotdesk server cannot ${what} yet.`);
    throw err;
  }
}
