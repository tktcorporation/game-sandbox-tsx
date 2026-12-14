// One opaque guest identity per browser. The public id is computed by the Worker.
function guest() {
  let key = localStorage.getItem("dusk.guest");
  if (!key) {
    key = crypto.randomUUID();
    localStorage.setItem("dusk.guest", key);
  }
  return key;
}

async function api(action, body) {
  const response = await fetch("/api/dusk/" + action, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-Dusk-Guest": guest() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok || !response.headers.get("Content-Type")?.includes("application/json")) {
    throw Error("Dusk " + action + " (" + response.status + ")");
  }
  return response.json();
}

export const publish = (specs, version) => api("publish", { specs, version });
export const opponents = () => api("opponents");
export const inbox = () => api("inbox");
export const report = ({ id, version }, record) => api("report", { id, version, record });
