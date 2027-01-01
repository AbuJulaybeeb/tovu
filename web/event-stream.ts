import { readFetch } from './auth.js';

/**
 * Follows a server-sent event stream like `EventSource`, but as the signed-in person: the browser's
 * own version cannot send a session token. Reconnects until closed or refused.
 */
export class EventStream extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;

  readyState: number = EventStream.CONNECTING;
  onopen: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  private readonly controller = new AbortController();

  constructor(url: string) {
    super();
    void this.follow(url);
  }

  close(): void {
    this.readyState = EventStream.CLOSED;
    this.controller.abort();
  }

  private async follow(url: string): Promise<void> {
    while (this.readyState !== EventStream.CLOSED) {
      try {
        const res = await readFetch(url, { signal: this.controller.signal, headers: { Accept: 'text/event-stream' } });
        // The server said no, so asking again would not help.
        if (res.status >= 400 && res.status < 500) this.readyState = EventStream.CLOSED;
        else if (res.ok && res.body) await this.read(res.body);
      } catch {
        // Dropped: try again below.
      }
      if (this.controller.signal.aborted) return;
      if (this.readyState !== EventStream.CLOSED) this.readyState = EventStream.CONNECTING;
      this.emit('error');
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  private async read(body: ReadableStream<Uint8Array>): Promise<void> {
    this.readyState = EventStream.OPEN;
    this.emit('open');
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      const messages = buffer.split('\n\n');
      buffer = messages.pop() ?? '';
      for (const message of messages) {
        const type = message.match(/^event: (.+)$/m)?.[1];
        const data = message.match(/^data: (.*)$/m)?.[1];
        if (type && data !== undefined && !this.controller.signal.aborted) this.dispatchEvent(new MessageEvent(type, { data }));
      }
    }
  }

  private emit(type: 'open' | 'error'): void {
    const event = new Event(type);
    this.dispatchEvent(event);
    (type === 'open' ? this.onopen : this.onerror)?.(event);
  }
}
