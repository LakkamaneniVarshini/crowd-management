import { cookies } from "next/headers";
import { io, type Socket } from "socket.io-client";

const SOCKET_ORIGIN = "https://hiring-dev.internal.kloudspot.com";

export async function GET(request: Request) {
  const token = (await cookies()).get("cm_session")?.value;
  if (!token) return Response.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });

  const encoder = new TextEncoder();
  let socket: Socket | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          close();
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        socket?.disconnect();
        try { controller.close(); } catch { /* The browser may have already closed the stream. */ }
      };

      socket = io(SOCKET_ORIGIN, {
        path: "/socket.io",
        auth: { token },
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        timeout: 10000,
      });
      send("status", { connected: false });
      socket.on("connect", () => send("status", { connected: true }));
      socket.on("disconnect", () => send("status", { connected: false }));
      socket.on("connect_error", (error) => send("status", { connected: false, error: error.message }));
      socket.on("live_occupancy", (payload: unknown) => send("live_occupancy", payload));
      socket.on("alert", (payload: unknown) => send("alert", payload));

      heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 20000);
      request.signal.addEventListener("abort", close, { once: true });
    },
    cancel() {
      if (closed) return;
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      socket?.disconnect();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
