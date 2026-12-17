// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/client";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { CHAT_ROOM, type ChatMessageBroadcast } from "@/lib/realtime/protocol";

const rt = vi.hoisted(() => ({
  connected: true,
  connects: 1,
  socket: { emit: vi.fn() },
  handlers: [] as Array<{ room: string | null; event: string; handler: (payload: unknown) => void }>,
  fire(room: string, event: string, payload: unknown) {
    for (const h of rt.handlers) {
      if (h.room === room && h.event === event) h.handler(payload);
    }
  },
  reset() {
    rt.handlers = [];
    rt.socket.emit.mockClear();
    rt.connected = true;
    rt.connects = 1;
  },
}));

vi.mock("@/components/realtime/realtime-provider", () => ({
  useRealtime: () => ({ socket: rt.socket, connected: rt.connected, connects: rt.connects }),
  useRealtimeConnects: () => rt.connects,
  useRealtimeEvent: (room: string | null, event: string, handler: (payload: unknown) => void) => {
    rt.handlers.push({ room, event, handler });
  },
  usePresence: () => null,
}));

import { GlobalChat } from "./GlobalChat";
import { openChatDraft } from "./draft";

const t = getDictionary("en");
const chatT = t.chat;

const fetchMock = vi.hoisted(() => vi.fn());

type JsonResponse = { ok: boolean; status: number; json: () => Promise<unknown> };
const jsonResponse = (body: unknown, status = 200): JsonResponse => ({
  ok: status < 400,
  status,
  json: async () => body,
});

const msg = (over: Partial<ChatMessageBroadcast> = {}): ChatMessageBroadcast => ({
  id: "m1",
  userId: "u2",
  content: "hello channel",
  createdAt: new Date().toISOString(),
  username: "ada",
  displayName: "Ada",
  avatarUrl: null,
  role: "player",
  ...over,
});

const renderChat = (isAuthenticated = true) =>
  render(
    <I18nProvider locale="en" t={t}>
      <GlobalChat isAuthenticated={isAuthenticated} currentUserId="me" />
    </I18nProvider>,
  );

const openDrawer = () => fireEvent.click(screen.getByRole("button", { name: chatT.title }));

const drawerIsOpen = () => document.querySelector('button[aria-expanded="true"]') !== null;

beforeEach(() => {
  rt.reset();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(Element.prototype, "scrollTo", { value: vi.fn(), writable: true });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("chat drafts from HQ", () => {
  const editor = () => screen.getByRole("textbox", { name: chatT.hint }) as HTMLTextAreaElement;
  const suggest = (text: string) => act(() => openChatDraft(text));
  const edit = (value: string) => fireEvent.change(editor(), { target: { value } });

  it("opens a focused, editable draft without transmitting a message or typing indicator", async () => {
    renderChat();
    suggest("  Any tips for the tower?  ");
    await waitFor(() => expect(document.activeElement).toBe(editor()));
    expect(editor().value).toBe("Any tips for the tower?");
    expect(rt.socket.emit).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/chat?limit=30", { cache: "no-store" });
    edit("Any spoiler-free tips for the tower?");
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: msg({ userId: "me" }) }));
    fireEvent.click(screen.getByRole("button", { name: chatT.send }));
    await waitFor(() => expect(editor().value).toBe(""));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ content: "Any spoiler-free tips for the tower?" });
  });

  it("ignores guests and whitespace, with nothing queued for another session", () => {
    const guest = renderChat(false);
    suggest("What a finish!");
    expect(drawerIsOpen()).toBe(false);
    guest.unmount();
    renderChat();
    suggest("  \n ");
    expect(drawerIsOpen()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((screen.getByPlaceholderText(chatT.placeholder) as HTMLTextAreaElement).value).toBe("");
  });

  it("leaves existing text alone until explicitly added and lets the runner dismiss a suggestion", async () => {
    renderChat();
    openDrawer();
    await waitFor(() => expect(document.activeElement).toBe(editor()));
    edit("Unsent text");
    rt.socket.emit.mockClear();
    fireEvent.keyDown(editor(), { key: "Escape" });
    suggest("New idea");
    expect(editor().value).toBe("Unsent text");
    fireEvent.click(screen.getByRole("button", { name: chatT.dismiss }));
    expect(screen.queryByText("New idea")).toBeNull();
    expect(editor().value).toBe("Unsent text");
    editor().blur();
    suggest("Useful tip");
    expect(document.activeElement).toBe(editor());
    fireEvent.click(screen.getByRole("button", { name: chatT.insert }));
    expect(editor().value).toBe("Unsent text\nUseful tip");
    expect(document.activeElement).toBe(editor());
    expect(rt.socket.emit).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the UTF-16 limit without splitting an emoji or clipping user input to append a suggestion", async () => {
    renderChat();
    const prefix = "A".repeat(999);
    suggest(prefix + "🏁");
    await waitFor(() => expect(document.activeElement).toBe(editor()));
    expect(fireEvent.touchMove(editor())).toBe(true);
    expect(editor().value).toBe(prefix);
    expect(screen.getByText(chatT.shortened)).toBeTruthy();
    suggest("B");
    expect(screen.getByText(chatT.noRoom)).toBeTruthy();
    const insert = screen.getByRole("button", { name: chatT.insert }) as HTMLButtonElement;
    expect(insert.disabled).toBe(true);
    edit(prefix.slice(1));
    expect(insert.disabled).toBe(false);
    fireEvent.click(insert);
    expect(editor().value).toBe(prefix.slice(1) + "\nB");
    expect(screen.queryByText(chatT.shortened)).toBeNull();
    expect(screen.queryByText(chatT.noRoom)).toBeNull();
  });

  it("does not erase a later edit or an incoming suggestion when a previous send completes", async () => {
    renderChat();
    suggest("First message");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    let resolve!: (response: JsonResponse) => void;
    fetchMock.mockImplementationOnce(() => new Promise<JsonResponse>((done) => { resolve = done; }));
    fireEvent.click(screen.getByRole("button", { name: chatT.send }));
    edit("New draft");
    suggest("Second idea");
    expect((screen.getByRole("button", { name: chatT.insert }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => resolve(jsonResponse({ message: msg({ userId: "me", content: "First message" }) })));
    expect(editor().value).toBe("New draft");
    fireEvent.click(screen.getByRole("button", { name: chatT.insert }));
    expect(editor().value).toBe("New draft\nSecond idea");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not save a suggestion between account sessions", async () => {
    const first = renderChat();
    suggest("Do not share this");
    await waitFor(() => expect(document.activeElement).toBe(editor()));
    first.unmount();
    suggest("No mounted drawer");
    renderChat();
    openDrawer();
    await waitFor(() => expect(document.activeElement).toBe(editor()));
    expect(editor().value).toBe("");
    expect(screen.queryByText(chatT.suggestion)).toBeNull();
  });
});

describe("GlobalChat", () => {
  it("opens the drawer and loads the first page from the API", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ messages: [msg()], hasMore: false, nextBefore: null }));
    renderChat();
    openDrawer();
    expect(drawerIsOpen()).toBe(true);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/chat?limit=30", { cache: "no-store" }));
    expect(await screen.findByText("hello channel")).toBeTruthy();
    expect(screen.getByText(format(chatT.messageCount, { count: "1" }))).toBeTruthy();
  });

  it("posts the typed message and clears the composer", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    renderChat();
    openDrawer();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const sent = msg({ id: "m2", userId: "me", content: "ping", username: "me", displayName: "Me" });
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: sent }));
    const textarea = screen.getByPlaceholderText(chatT.placeholder) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "ping" } });
    fireEvent.click(screen.getByRole("button", { name: chatT.send }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/chat");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ content: "ping" });
    await waitFor(() => expect((screen.getByPlaceholderText(chatT.placeholder) as HTMLTextAreaElement).value).toBe(""));
  });

  it("renders the login hint when the server rejects with 401", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    renderChat();
    openDrawer();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 401));
    const textarea = screen.getByPlaceholderText(chatT.placeholder);
    fireEvent.change(textarea, { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: chatT.send }));
    expect(await screen.findByText(chatT.loginHint)).toBeTruthy();
  });

  it("renders the rate-limit message on 429", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    renderChat();
    openDrawer();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 429));
    fireEvent.change(screen.getByPlaceholderText(chatT.placeholder), { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: chatT.send }));
    expect(await screen.findByText(chatT.rateLimited)).toBeTruthy();
  });

  it("disables the composer and points to login for guests", () => {
    renderChat(false);
    openDrawer();
    const textarea = screen.getByPlaceholderText(chatT.loginHint) as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(true);
    expect(screen.getByRole("link", { name: chatT.loginAction }).getAttribute("href")).toBe("/login");
  });

  it("raises an unread badge and alert for a message while closed", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    const { container } = renderChat();
    act(() => {
      rt.fire(CHAT_ROOM, "chat:message", msg({ id: "m9", content: "secret drop" }));
    });
    const badge = container.querySelector(".animate-chat-badge");
    expect(badge?.textContent).toBe("1");
    expect(screen.getAllByText("secret drop").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText(format(chatT.notifyAria, { name: "Ada", text: "secret drop" })));
    expect(drawerIsOpen()).toBe(true);
  });

  it("does not raise an alert card for its own message", () => {
    fetchMock.mockResolvedValue(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    renderChat();
    act(() => {
      rt.fire(CHAT_ROOM, "chat:message", msg({ id: "m10", userId: "me", content: "mine" }));
    });
    expect(screen.queryByLabelText(format(chatT.notifyAria, { name: "Ada", text: "mine" }))).toBeNull();
  });

  it("shows who is typing while the drawer is open", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    renderChat();
    openDrawer();
    act(() => {
      rt.fire(CHAT_ROOM, "chat:typing", { userId: "u3", username: "bob", displayName: "Bob" });
    });
    expect(screen.getByText(format(chatT.typingOne, { name: "Bob" }))).toBeTruthy();
  });

  it("emits a typing hint while composing", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    renderChat();
    openDrawer();
    fireEvent.change(screen.getByPlaceholderText(chatT.placeholder), { target: { value: "typing" } });
    expect(rt.socket.emit).toHaveBeenCalledWith("chat:typing");
  });

  it("reports the disconnected state when the socket is down", () => {
    rt.connected = false;
    fetchMock.mockResolvedValue(jsonResponse({ messages: [], hasMore: false, nextBefore: null }));
    renderChat();
    openDrawer();
    expect(screen.getByText(chatT.reconnecting)).toBeTruthy();
  });
});
