import assert from "node:assert/strict";
import test from "node:test";
import { createAperturePort } from "./aperturePort.ts";

type Call = { path: string; init: RequestInit | undefined };

interface HarnessOptions {
  token?: boolean;
  busy?: boolean;
  response?: (call: Call) => Response | Promise<Response>;
}

function createHarness(options: HarnessOptions = {}) {
  const calls: Call[] = [];
  const toasts: { message: string; type?: string }[] = [];
  const logs: string[] = [];
  const errors: (string | null)[] = [];
  const inventory: unknown[] = [];
  const actions: string[] = [];
  let refreshed = 0;

  const port = createAperturePort({
    backendUrl: "http://backend",
    hasToken: () => options.token ?? true,
    beginAction: (key) => {
      actions.push(`begin:${key}`);
      return options.busy ? false : true;
    },
    endAction: (key) => actions.push(`end:${key}`),
    setError: (message) => errors.push(message),
    toast: (message, type) => toasts.push({ message, type }),
    log: (message) => logs.push(message),
    applyInventory: (data) => inventory.push(data),
    fetch: async (input, init) => {
      const call = { path: String(input), init };
      calls.push(call);
      return options.response ? options.response(call) : jsonResponse(200, { message: "ok" });
    },
  });

  const mutation = {
    path: "/api/immortal-aperture/test",
    fallbackError: "fallback error",
    refresh: async () => {
      refreshed += 1;
    },
  };

  return {
    port,
    mutation,
    calls,
    toasts,
    logs,
    errors,
    inventory,
    actions,
    refreshed: () => refreshed,
  };
}

function jsonResponse(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), { status });
}

test("does nothing without a session token", async () => {
  const h = createHarness({ token: false });
  assert.equal(await h.port.run(h.mutation), false);
  assert.equal(h.calls.length, 0);
  assert.deepEqual(h.actions, []);
});

test("a failing guard skips the lock and the request", async () => {
  const h = createHarness();
  const ok = await h.port.run({ ...h.mutation, guard: () => false });
  assert.equal(ok, false);
  assert.equal(h.calls.length, 0);
  assert.deepEqual(h.actions, []);
});

test("a held action lock skips the request", async () => {
  const h = createHarness({ busy: true });
  assert.equal(await h.port.run(h.mutation), false);
  assert.equal(h.calls.length, 0);
  assert.deepEqual(h.actions, ["begin:aperture"]);
});

test("success surfaces the server message, logs, applies inventory and refreshes", async () => {
  const h = createHarness({
    response: () => jsonResponse(200, { message: "Đã xong", items: [{ id: "x" }] }),
  });
  const ok = await h.port.run({
    ...h.mutation,
    success: { toast: (data) => data.message, log: "Đã xong.", inventory: true, toastType: "info" },
  });
  assert.equal(ok, true);
  assert.deepEqual(h.errors, [null]);
  assert.deepEqual(h.toasts, [{ message: "Đã xong", type: "info" }]);
  assert.deepEqual(h.logs, ["Đã xong."]);
  assert.equal(h.inventory.length, 1);
  assert.equal(h.refreshed(), 1);
  assert.deepEqual(h.actions, ["begin:aperture", "end:aperture"]);
});

test("request body is sent as JSON and omitted for bodyless calls", async () => {
  const h = createHarness();
  await h.port.run({ ...h.mutation, body: { value: 3 } });
  await h.port.run({ ...h.mutation, method: "DELETE" });

  assert.deepEqual(h.calls[0].init?.headers, { "Content-Type": "application/json" });
  assert.equal(h.calls[0].init?.body, JSON.stringify({ value: 3 }));
  assert.equal(h.calls[0].init?.method, "POST");
  assert.equal(h.calls[1].init?.method, "DELETE");
  assert.equal(h.calls[1].init?.body, undefined);
  assert.equal(h.calls[1].init?.headers, undefined);
});

test("a server error falls back to the action error text and stores it", async () => {
  const h = createHarness({ response: () => jsonResponse(400, {}) });
  assert.equal(await h.port.run(h.mutation), false);
  assert.deepEqual(h.errors, [null, "fallback error"]);
  assert.deepEqual(h.toasts, [{ message: "fallback error", type: "error" }]);
  assert.equal(h.refreshed(), 0);
  assert.deepEqual(h.actions, ["begin:aperture", "end:aperture"]);
});

test("errorPolicy preserve keeps the previous state error", async () => {
  const h = createHarness({ response: () => jsonResponse(409, { error: "Không thể" }) });
  await h.port.run({ ...h.mutation, errorPolicy: "preserve" });
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.toasts, [{ message: "Không thể", type: "error" }]);
});

test("errorPolicy toast-only clears the error but does not record the failure", async () => {
  const h = createHarness({ response: () => jsonResponse(400, { error: "Không thể" }) });
  await h.port.run({ ...h.mutation, errorPolicy: "toast-only" });
  assert.deepEqual(h.errors, [null]);
  assert.deepEqual(h.toasts, [{ message: "Không thể", type: "error" }]);
});

test("silentResponseFailure suppresses the server error toast but not transport errors", async () => {
  const server = createHarness({ response: () => jsonResponse(400, { error: "Không thể" }) });
  await server.port.run({ ...server.mutation, errorPolicy: "toast-only", silentResponseFailure: true });
  assert.deepEqual(server.toasts, []);

  const transport = createHarness({
    response: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  await transport.port.run({ ...transport.mutation, errorPolicy: "toast-only", silentResponseFailure: true });
  assert.deepEqual(transport.toasts, [{ message: "Failed to fetch", type: "error" }]);
});

test("a transport failure is reported with the action's network message", async () => {
  const h = createHarness({
    response: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  await h.port.run({ ...h.mutation, errorPolicy: "preserve", networkError: "Lỗi hệ thống" });
  assert.deepEqual(h.toasts, [{ message: "Lỗi hệ thống", type: "error" }]);
});

test("onSuccess runs before refresh and a refresh failure is handled", async () => {
  const order: string[] = [];
  const h = createHarness();

  const ok = await h.port.run({
    ...h.mutation,
    success: { toast: "ok" },
    onSuccess: () => {
      order.push("onSuccess");
    },
    refresh: async () => {
      order.push("refresh");
    },
  });
  assert.equal(ok, true);
  assert.deepEqual(order, ["onSuccess", "refresh"]);

  const failureHarness = createHarness({
    response: () => jsonResponse(200, { message: "ok" }),
  });
  const failure = await failureHarness.port.run({
    ...failureHarness.mutation,
    refresh: async () => {
      throw new Error("reload failed");
    },
  });
  assert.equal(failure, false);
  assert.deepEqual(failureHarness.toasts, [{ message: "reload failed", type: "error" }]);
  assert.deepEqual(failureHarness.actions, ["begin:aperture", "end:aperture"]);
});
