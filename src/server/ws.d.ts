declare module 'ws' {
  import type { EventEmitter } from 'node:events';
  import type { Server as HttpServer } from 'node:http';

  export type RawData = Buffer | ArrayBuffer | Buffer[];

  export class WebSocket extends EventEmitter {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readonly readyState: number;
    send(data: string | Buffer): void;
    ping(): void;
    terminate(): void;
    close(code?: number, data?: string): void;
  }

  export class WebSocketServer extends EventEmitter {
    constructor(options: {
      server?: HttpServer;
      path?: string;
      maxPayload?: number;
      verifyClient?: (info: { origin: string }) => boolean;
    });
    close(cb?: (err?: Error) => void): void;
  }
}
